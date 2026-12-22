"""Simulated radio and displays. No Bluetooth, no network, no sockets.

``FakeRadio`` stands in for the BLE layer at the scheduler boundary and models
what the hardware showed: connections are created one at a time, the adapter
refuses connections beyond ``hw_limit`` (the attempt then times out), displays
can be absent, and the adapter can disappear. ``FakeDisplayClient`` stands in
for a bleak client and speaks the display's control protocol, so the transfer
code can be checked byte for byte.
"""

from __future__ import annotations

import asyncio
import tempfile
from collections import defaultdict
from pathlib import Path

from dratek_gateway.config import Config
from dratek_gateway.errors import AdapterUnavailable, ConnectTimeout, DeviceNotFound
from dratek_gateway.scheduler import RadioContext, TransferRequest
from dratek_gateway.service import Service

SDK46_PAYLOAD_BYTES = 9472  # 296 x 128, two planes - the size seen on the bench


def mac(index: int) -> str:
    """Synthetic addresses in the locally administered 02:00:00 range."""
    return "02:00:00:%02X:%02X:%02X" % ((index >> 16) & 255, (index >> 8) & 255, index & 255)


def payload_for(index: int, size: int = SDK46_PAYLOAD_BYTES) -> bytes:
    seed = (index * 2654435761) & 0xFFFFFFFF
    block = seed.to_bytes(4, "little") * 16
    return (block * (size // len(block) + 1))[:size]


class FakeRadio:
    def __init__(
        self,
        *,
        connect_delay: float = 0.003,
        transfer_delay: float = 0.03,
        hw_limit: int = 10,
        scan_delay: float = 0.05,
    ) -> None:
        self.connect_delay = connect_delay
        self.transfer_delay = transfer_delay
        self.hw_limit = hw_limit
        self.scan_delay = scan_delay
        self.powered = True
        self.connect_lock = asyncio.Lock()
        self.connections: set[str] = set()
        self.max_concurrent = 0
        self.max_per_address = 0
        self.per_address: dict[str, int] = defaultdict(int)
        self.absent: dict[str, int | None] = {}     # address -> failures left (None = forever)
        self.hold: dict[str, asyncio.Event] = {}    # block inside the write phase until set
        self.in_write: dict[str, asyncio.Event] = {}
        self.writes: list[tuple[str, bytes]] = []
        self.sent_requests: list[TransferRequest] = []
        self.disconnects: list[str] = []
        self.connect_attempts: dict[str, int] = defaultdict(int)
        self.scans = 0
        self.fail_write: set[str] = set()
        self.large_bytes = 40000                     # what counts as a large display here
        self.large_now = 0
        self.max_large_concurrent = 0
        self.flaky: dict[str, int] = {}             # address -> connects that fail before one works
        self.devices: list[dict] = []

    def adapters(self) -> list[dict]:
        return [{"id": "hci0", "powered": self.powered}]

    async def scan(self, seconds: float) -> list[dict]:
        self.scans += 1
        await asyncio.sleep(self.scan_delay)
        if not self.powered:
            raise AdapterUnavailable("adapter off")
        return list(self.devices)

    async def send(self, request: TransferRequest, ctx: RadioContext) -> None:
        address = request.address
        if not self.powered:
            raise AdapterUnavailable("adapter off")
        ctx.report("waiting_connect", 0, 0)
        async with self.connect_lock:
            ctx.report("connecting", 0, 0)
            self.connect_attempts[address] += 1
            await asyncio.sleep(self.connect_delay)
            if not self.powered:
                raise AdapterUnavailable("adapter off")
            if address in self.absent:
                left = self.absent[address]
                if left is None or left > 0:
                    if left is not None:
                        self.absent[address] = left - 1
                    raise DeviceNotFound(f"{address} not found")
            if self.flaky.get(address, 0) > 0:
                self.flaky[address] -= 1
                raise DeviceNotFound(f"{address} not found")
            if len(self.connections) >= self.hw_limit:
                await asyncio.sleep(self.connect_delay * 3)
                raise ConnectTimeout("no free connection slot")
            self.connections.add(address)
            if len(request.payload) >= self.large_bytes:
                self.large_now += 1
                self.max_large_concurrent = max(self.max_large_concurrent, self.large_now)
            self.per_address[address] += 1
            self.max_concurrent = max(self.max_concurrent, len(self.connections))
            self.max_per_address = max(self.max_per_address, self.per_address[address])
        try:
            ctx.on_connected()
            ctx.report("negotiating", 0, 0)
            await ctx.checkpoint()
            ctx.report("transferring", 0, 40)
            self.sent_requests.append(request)
            if address in self.in_write:
                self.in_write[address].set()
            if address in self.hold:
                await self.hold[address].wait()
            steps = 4
            for step in range(1, steps + 1):
                await asyncio.sleep(self.transfer_delay / steps)
                if not self.powered:
                    raise AdapterUnavailable("adapter vanished during the transfer")
                ctx.report("transferring", step * 10, 40)
            if address in self.fail_write:
                from dratek_gateway.errors import TransferFailed

                raise TransferFailed("display stopped answering")
            self.writes.append((address, request.payload))
            ctx.report("transferring", 40, 40)
        finally:
            if len(request.payload) >= self.large_bytes and address in self.connections:
                self.large_now -= 1
            self.connections.discard(address)
            self.per_address[address] -= 1
            self.disconnects.append(address)


def make_config(state_dir: Path, **overrides) -> Config:
    base = dict(
        state_dir=state_dir, hostname="test-gateway", model="Raspberry Pi (simulated)",
        batch_window=0.05, defer_backoff=(0.05, 0.1), recover_after=0.3, shrink_cooldown=0.1,
        max_attempts=3, job_timeout=20.0, scan_cache_ttl=0.5, mdns=False, require_token=False,
    )
    base.update(overrides)
    return Config(**base)


class TempState:
    """A throw-away state directory."""

    def __enter__(self) -> Path:
        self._tmp = tempfile.TemporaryDirectory(prefix="dratek-gw-test-")
        return Path(self._tmp.name)

    def __exit__(self, *exc) -> None:
        self._tmp.cleanup()


async def make_service(state_dir: Path, radio: FakeRadio | None = None, **overrides) -> Service:
    service = Service(make_config(state_dir, **overrides), radio or FakeRadio())
    await service.start(http=False)
    return service


async def wait_until(predicate, timeout: float = 30.0, step: float = 0.01) -> None:
    deadline = asyncio.get_running_loop().time() + timeout
    while not predicate():
        if asyncio.get_running_loop().time() > deadline:
            raise AssertionError("condition not reached in time")
        await asyncio.sleep(step)
