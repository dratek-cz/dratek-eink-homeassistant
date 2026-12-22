"""Real BLE radio: bleak on BlueZ (D-Bus), one owner of each connection.

``bleak`` is imported when the radio is created, never at module import, so the
scheduler, API and tests run on machines without Bluetooth libraries.

Life cycle of a connection (``_session``): exactly one coroutine - the job's own
- creates the client, connects, yields it to the transfer and disconnects it in
``finally``, shielded against cancellation. Nothing else touches the client.
Connection set-up is serialised across jobs (BlueZ creates one LE connection at
a time and the prototype connected the group sequentially); the writes of the
connected displays then run concurrently.
"""

from __future__ import annotations

import asyncio
import contextlib
import logging
import time
from collections.abc import AsyncIterator

from .advertisement import advertisement_entry
from .config import Config
from .errors import AdapterUnavailable, ConnectTimeout, DeviceNotFound, RadioError, TransferFailed
from .scheduler import RadioContext, TransferRequest
from .transfer import DEFAULT_TIMING, DratekTransfer, Timing

_LOGGER = logging.getLogger(__name__)

CONNECT_TIMEOUT = 10.0
DISCONNECT_HISTORY_LIMIT = 256
REFRESH_TIMEOUT = 4.0
REFRESH_PARALLEL = 2
_ADAPTER_MARKERS = (
    "turned off", "no bluetooth adapter", "notready", "not ready", "org.freedesktop.dbus",
    "org.bluez.error.failed: no such", "adapter", "rfkill", "powered off",
)
_NOT_FOUND_MARKERS = ("was not found", "not found", "never seen", "does not exist", "unknown (")
_TRANSIENT_MARKERS = (
    "available connection slot", "temporarily unavailable", "le-connection-abort", "not connected",
    "could not connect", "timeout", "timed out", "in progress", "connection abort", "disconnected",
)


def classify_connect_error(exc: BaseException) -> RadioError:
    """Map a bleak/BlueZ failure on connect to the scheduler's vocabulary."""
    if isinstance(exc, RadioError):
        return exc
    text = f"{type(exc).__name__}: {exc}".lower()
    if isinstance(exc, (TimeoutError, asyncio.TimeoutError)) or any(m in text for m in _TRANSIENT_MARKERS):
        return ConnectTimeout(str(exc) or "connection attempt timed out")
    if any(m in text for m in _NOT_FOUND_MARKERS):
        return DeviceNotFound(str(exc) or "display not found")
    if any(m in text for m in _ADAPTER_MARKERS):
        return AdapterUnavailable(str(exc))
    return ConnectTimeout(str(exc) or type(exc).__name__)


class BleakRadio:
    def __init__(self, cfg: Config, timing: Timing = DEFAULT_TIMING, connect_timeout: float = CONNECT_TIMEOUT) -> None:
        import bleak  # noqa: PLC0415 - deliberately lazy

        self._bleak = bleak
        self._cfg = cfg
        self._timing = timing
        self._connect_timeout = connect_timeout
        self._connect_lock = asyncio.Lock()
        self._devices: dict[str, tuple[object, float]] = {}
        # One targeted scan per address at a time: concurrent jobs for the same
        # MAC share it, and at most REFRESH_PARALLEL scans run at once so a
        # burst of lost displays cannot turn into a scanning storm.
        self._refreshing: dict[str, asyncio.Future] = {}
        self._refresh_slots = asyncio.Semaphore(REFRESH_PARALLEL)
        self.refresh_timeout = REFRESH_TIMEOUT
        self.refreshes = 0
        self._last_disconnect: dict[str, float] = {}
        self._powered = True
        self.ble_initialized = False
        self._probe_task: asyncio.Task | None = None
        self._stopping = False

    # --- health ---------------------------------------------------------------------
    async def start(self) -> None:
        self._probe_task = asyncio.create_task(self._probe_loop(), name="dratek-adapter-probe")

    async def stop(self) -> None:
        self._stopping = True
        if self._probe_task:
            self._probe_task.cancel()
            await asyncio.gather(self._probe_task, return_exceptions=True)

    def adapters(self) -> list[dict]:
        return [{"id": self._cfg.adapter, "powered": self._powered}]

    def _mark_down(self, reason: str) -> None:
        if self._powered:
            _LOGGER.warning("Bluetooth adapter %s unavailable: %s", self._cfg.adapter, reason)
        self._powered = False

    async def _probe_loop(self) -> None:
        while not self._stopping:
            await asyncio.sleep(5)
            if self._powered:
                continue
            try:
                async with self._bleak.BleakScanner(adapter=self._cfg.adapter):
                    await asyncio.sleep(0.5)
            except Exception:
                continue
            self._powered = True
            self.ble_initialized = True
            _LOGGER.info("Bluetooth adapter %s is back", self._cfg.adapter)

    # --- scanning ---------------------------------------------------------------------
    async def scan(self, seconds: float) -> list[dict]:
        seen: dict[str, dict] = {}

        def on_advert(device, adv) -> None:
            entry = advertisement_entry(device.address, adv.local_name or device.name, adv.rssi, dict(adv.manufacturer_data))
            seen[entry["address"]] = entry
            self._devices[entry["address"]] = (device, time.monotonic())

        try:
            async with self._bleak.BleakScanner(on_advert, adapter=self._cfg.adapter):
                await asyncio.sleep(seconds)
        except Exception as exc:
            # A scanner that cannot start or run is an adapter problem.
            self._mark_down(str(exc))
            raise AdapterUnavailable(str(exc)) from exc
        self.ble_initialized = True
        return sorted(seen.values(), key=lambda e: -(e.get("rssi") or -999))

    def forget_device(self, address: str) -> None:
        """Drop the cached BLE record: BlueZ may have removed the device already."""
        self._devices.pop(address, None)

    async def _device_for(self, address: str):
        cached = self._devices.get(address)
        if cached and time.monotonic() - cached[1] <= self._cfg.device_cache_max_age:
            return cached[0]
        # Stale, dropped or unknown record: refresh with a short targeted scan.
        # Never called while the connect lock is held, so the scan does not
        # delay the other displays' connections.
        pending = self._refreshing.get(address)
        if pending is None:
            pending = asyncio.get_running_loop().create_future()
            self._refreshing[address] = pending
            try:
                pending.set_result(await self._refresh_device(address))
            except BaseException as exc:
                # Sharers must not see the owner's cancellation as their own.
                pending.set_exception(
                    ConnectTimeout("device scan was interrupted") if isinstance(exc, asyncio.CancelledError) else exc
                )
                pending.exception()  # mark retrieved when nobody else waits
                raise
            finally:
                self._refreshing.pop(address, None)
            return pending.result()
        return await asyncio.shield(pending)

    async def _refresh_device(self, address: str):
        self.refreshes += 1
        async with self._refresh_slots:
            try:
                device = await self._bleak.BleakScanner.find_device_by_address(
                    address, timeout=self.refresh_timeout, adapter=self._cfg.adapter
                )
            except Exception as exc:
                error = classify_connect_error(exc)
                if isinstance(error, AdapterUnavailable):
                    self._mark_down(str(exc))
                raise error from exc
        if device is None:
            raise DeviceNotFound(f"{address} was not found by the adapter")
        self._devices[address] = (device, time.monotonic())
        return device

    # --- connection owner -------------------------------------------------------------
    @contextlib.asynccontextmanager
    async def _session(self, address: str, ctx: RadioContext) -> AsyncIterator[object]:
        loop = asyncio.get_running_loop()
        last = self._last_disconnect.get(address)
        if last is not None:
            wait = self._cfg.reconnect_interval - (loop.time() - last)
            if wait > 0:
                ctx.report("waiting_reconnect", 0, 0)
                await asyncio.sleep(wait)
        # Resolve the BLE record first, outside the connect lock.
        try:
            if self._devices.get(address) is None or not self._cache_fresh(address):
                ctx.report("scanning", 0, 0)
            device = await self._device_for(address)
        except RadioError as exc:
            if isinstance(exc, DeviceNotFound):
                self.forget_device(address)
            raise
        ctx.report("waiting_connect", 0, 0)
        client = None
        async with self._connect_lock:
            ctx.report("connecting", 0, 0)
            try:
                # Plain BleakClient: the retry connector helper can acquire the
                # write file descriptor and make explicit GATT writes fail.
                client = self._bleak.BleakClient(device, timeout=self._connect_timeout)
                await asyncio.wait_for(client.connect(), self._connect_timeout + 2)
            except asyncio.CancelledError:
                await self._disconnect(client, address)
                raise
            except Exception as exc:
                await self._disconnect(client, address)
                error = classify_connect_error(exc)
                if isinstance(error, AdapterUnavailable):
                    self._mark_down(str(exc))
                else:
                    # The remembered record may be what failed (BlueZ drops
                    # devices on its own); the next attempt scans for it again.
                    self.forget_device(address)
                raise error from exc
        try:
            ctx.on_connected()
            yield client
        finally:
            await self._disconnect(client, address)

    def _cache_fresh(self, address: str) -> bool:
        cached = self._devices.get(address)
        return bool(cached) and time.monotonic() - cached[1] <= self._cfg.device_cache_max_age

    async def _disconnect(self, client, address: str) -> None:
        if client is not None:
            try:
                async with asyncio.timeout(self._timing.teardown_operation):
                    await asyncio.shield(client.disconnect())
            except (Exception, asyncio.CancelledError) as exc:  # teardown must not mask the real error
                _LOGGER.debug("disconnect of %s raised %r", address, exc)
        self._last_disconnect[address] = asyncio.get_running_loop().time()
        if len(self._last_disconnect) > DISCONNECT_HISTORY_LIMIT:
            oldest = min(self._last_disconnect, key=self._last_disconnect.get)
            self._last_disconnect.pop(oldest, None)

    async def send(self, request: TransferRequest, ctx: RadioContext) -> None:
        async with self._session(request.address, ctx) as client:
            transfer = DratekTransfer(ctx.log, ctx.report, self._timing, ctx.checkpoint)
            try:
                await transfer.send_prepared(
                    client,
                    request.payload,
                    sdk_type=request.sdk_type,
                    software_version=request.software_version,
                    vendor_framed=request.vendor_framed,
                    partial=request.partial,
                )
            except asyncio.CancelledError:
                raise
            except RadioError:
                raise
            except Exception as exc:
                raise TransferFailed(str(exc) or type(exc).__name__) from exc
