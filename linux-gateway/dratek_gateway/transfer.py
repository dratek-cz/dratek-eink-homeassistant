"""BLE transfer of an already prepared payload to one DRATEK eInk display.

Derived from the integration's transfer code. Differences that matter:

* The caller owns the connection. ``send_prepared`` receives a connected client
  and never connects, disconnects or retries; the radio layer is the only owner
  of the connection life cycle.
* The payload is final. Packing, orientation, QuickLZ framing and the choice of
  full or partial update were already made by Home Assistant; nothing here
  converts the bytes again. ``vendor_framed`` only tells the flow control
  whether the stream is the vendor QuickLZ one.
* No Home Assistant and no Pillow import. Timings are injectable so a simulator
  can run the protocol at a fraction of real time.
"""

from __future__ import annotations

import asyncio
import logging
import math
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from typing import Any

from .const import CONTROL_CHARS, PACED_LARGE_STREAM_SDK_TYPES, WRITE_ACK_SDK_TYPES, WRITE_CHARS

_LOGGER = logging.getLogger(__name__)

FULL_REFRESH_MODE = 0x01
MAX_BLOCK_REQUEST_RETRIES = 5


@dataclass(frozen=True, slots=True)
class Timing:
    """Protocol timeouts and pacing in seconds (defaults are the prototype's)."""

    final_block_response: float = 2
    mtu_negotiation: float = 4
    block_request: float = 12
    optional_completion: float = 2
    unconfirmed_write_drain: float = 20
    large_display_completion: float = 60
    gatt_operation: float = 8
    teardown_operation: float = 5
    stream_write_delay: float = 0.04
    large_stream_write_delay: float = 0.10
    settle_delay: float = 0.4
    block_size_response: float = 4
    prepare_response: float = 10

    def scaled(self, factor: float) -> "Timing":
        return Timing(**{k: getattr(self, k) * factor for k in self.__slots__})


DEFAULT_TIMING = Timing()


def _next_block(data: bytes, block_size: int, block_number: int) -> bytes:
    chunk_size = block_size - 4
    start = block_number * chunk_size
    end = min(len(data), start + chunk_size)
    return int(block_number).to_bytes(4, "little") + data[start:end]


def _format_bytes(data: bytes, limit: int = 80) -> str:
    text = data[:limit].hex(" ").upper()
    if len(data) > limit:
        text += f" ... ({len(data)} bytes)"
    return text


class DratekTransfer:
    """One transfer over one connected client."""

    def __init__(
        self,
        log: Callable[[str], None] | None = None,
        progress: Callable[[str, int, int], None] | None = None,
        timing: Timing = DEFAULT_TIMING,
        checkpoint: Callable[[], Awaitable[None]] | None = None,
    ) -> None:
        # Awaited once, right before the first command that changes what the
        # display holds, so the caller can make "writing started" durable.
        self._checkpoint = checkpoint
        self._log = log or _LOGGER.debug
        self._progress = progress or (lambda phase, last, total: None)
        self.t = timing

    def log(self, message: str) -> None:
        self._log(message)

    async def send_prepared(
        self,
        client: Any,
        payload: bytes,
        *,
        sdk_type: int,
        software_version: int,
        vendor_framed: bool = False,
        partial: tuple[int, int, int, int, int] | None = None,
    ) -> None:
        """Write final ``payload`` bytes to a connected display.

        ``partial`` is (x, y, width, height, clear_screen); the payload is then
        the region's packed planes. Raises on any failure; success means the
        display handed back its completion confirmation or, for controllers
        known not to send one, that every block was handed off.
        """
        self._progress("negotiating", 0, 0)
        responses: asyncio.Queue[bytes] = asyncio.Queue()
        loop = asyncio.get_running_loop()

        def notify_handler(_sender, data) -> None:
            packet = bytes(data)
            self.log(f"Notification: {packet.hex(' ').upper()}")
            loop.call_soon_threadsafe(responses.put_nowait, packet)

        if not client.is_connected:
            raise RuntimeError("Could not connect to the display.")

        service_uuid, control_char, write_char = self._find_transfer_chars(client)
        if not control_char or not write_char:
            raise RuntimeError("DRATEK eInk transfer characteristics were not found.")

        self.log(f"Using service {service_uuid}")
        await self._start_notify(client, control_char, notify_handler)
        await self._negotiate_mtu(client)
        write_notify_enabled = False
        if "notify" in write_char.properties or "indicate" in write_char.properties:
            try:
                await self._start_notify(client, write_char, notify_handler)
                write_notify_enabled = True
            except Exception as exc:
                self.log(f"Optional write characteristic notification setup skipped: {exc}")
        try:
            await asyncio.sleep(self.t.settle_delay)

            block_size = await self._request_block_size(client, control_char, responses)
            if block_size < 8:
                raise RuntimeError(f"Invalid block size reported by display: {block_size}")

            total_blocks = math.ceil(len(payload) / (block_size - 4))
            self.log(f"Block size: {block_size}. Payload: {len(payload)} bytes, {total_blocks} blocks.")
            self._progress("transferring", 0, total_blocks)
            if self._checkpoint is not None:
                await self._checkpoint()

            if partial is not None:
                await self._write_partial_position(client, control_char, responses, partial)

            # Refresh type 0 maps to command byte 1 on software-129
            # controllers and causes a full-screen refresh. Partial refreshes
            # use a separate 0x60 area command before this packet.
            # The vendor packet is always eight bytes.  The two reserved
            # trailing bytes are not optional: software-129 controllers can
            # accept a shortened six-byte command and receive every image
            # block (including the final 05 08 notification) without ever
            # starting the physical e-paper refresh.
            command = (
                bytes([2])
                + len(payload).to_bytes(4, "little")
                + bytes([FULL_REFRESH_MODE, 0x00, 0x00])
            )
            await self._write_char(client, control_char, command, "prepare update")
            await self._wait_for_response(responses, 2, ok_values={0}, label="screen update prepare")

            self._clear_queue(responses)
            await self._write_char(client, control_char, bytes([3]), "start process")
            response = await self._wait_for_next_transfer_response(
                responses,
                timeout=self.t.block_request,
            )
            request_counts: dict[int, int] = {}
            sent_blocks: set[int] = set()
            confirmed_blocks: set[int] = set()
            if len(response) >= 6 and response[0] == 5 and response[1] == 0:
                resume_block = int.from_bytes(response[2:6], "little")
                sent_blocks.update(range(min(resume_block, total_blocks)))
                confirmed_blocks.update(range(min(resume_block, total_blocks)))
                if resume_block:
                    self.log(
                        f"Display is resuming the prepared transfer at block "
                        f"{resume_block + 1}/{total_blocks}."
                    )
            # Picksmart has two transfer implementations selected by bit 0x80
            # of the software-version byte in manufacturer data. New firmware
            # streams the remaining blocks after the first [05 00] request and
            # advances on each GATT write callback. Legacy firmware advances
            # after each control-point notification and ignores its block index
            # after the initial request.
            streaming_mode = bool(int(software_version or 0) & 0x80)
            if streaming_mode and "write" not in write_char.properties:
                self.log("Display does not expose acknowledged block writes; using unconfirmed fallback stream.")
            # Use acknowledged writes for the small SDK 46/51 controllers.
            # SDK 46 can silently ignore an unconfirmed stream even after
            # every block has been queued by Home Assistant. Requiring
            # responses for every streaming model makes BlueZ wait about
            # 2.5 seconds per block (17 minutes for a 96 kB 800x480 image).
            # Other models use their write-without-response characteristic,
            # paced below and kept connected during the drain interval.
            # A framed payload changes what a dropped block costs. Raw planes
            # survive one: the display draws a corrupt strip and refreshes
            # anyway. The vendor stream does not - every block after the lost
            # one decodes against the wrong state, so it normally takes the ATT
            # response as its flow control. The known large software-129
            # controllers are the exception: BlueZ needs roughly 2.5 seconds
            # for every acknowledged write, so a 419-block image exceeds the
            # queue's 10-minute safety timeout. Those controllers support the
            # paced write-without-response stream below and use an acknowledged
            # final block as the delivery fence.
            # BlueZ may expose the SDK 299/315 image characteristic only as
            # `write`, even though the controller accepts GATT Write Commands
            # and the official client and ESP32 gateway both stream them. The
            # old property check therefore selected acknowledged writes for
            # all 419 blocks and needed about 19 minutes on Home Assistant.
            # Treat either advertised write capability as sufficient for these
            # known controllers; the final acknowledged block and 05 08
            # completion notification still prove delivery before disconnect.
            write_properties = set(write_char.properties)
            paced_large_stream = (
                streaming_mode
                and int(sdk_type) in PACED_LARGE_STREAM_SDK_TYPES
                and bool({"write", "write-without-response"} & write_properties)
            )
            if paced_large_stream and "write-without-response" not in write_properties:
                self.log(
                    "BlueZ did not advertise write-without-response for this large "
                    "display; using its known paced command stream compatibility."
                )
            require_gatt_response = (
                (
                    "write" in write_char.properties
                    and int(sdk_type) in WRITE_ACK_SDK_TYPES
                )
                or (
                    "write-without-response" not in write_properties
                    and not paced_large_stream
                )
                or (
                    vendor_framed
                    and "write" in write_char.properties
                    and not paced_large_stream
                )
            )


            write_mode = (
                "display-acknowledged GATT flow control"
                if require_gatt_response
                else "paced write-without-response with a final GATT fence"
                if paced_large_stream
                else "display-notification flow control"
            )
            self.log(
                f"Transfer mode: {'streaming' if streaming_mode else 'notification-paced legacy'}, "
                f"block writes: {write_mode} (software version {int(software_version or 0)})."
            )

            if len(response) < 6 or response[0] != 5 or response[1] != 0:
                raise RuntimeError(f"Invalid first image-block request: {response.hex(' ').upper()}")
            next_block = int.from_bytes(response[2:6], "little")

            while True:
                if next_block >= total_blocks:
                    raise RuntimeError(f"Display requested invalid block {next_block}/{total_blocks}")
                request_counts[next_block] = request_counts.get(next_block, 0) + 1
                if request_counts[next_block] > MAX_BLOCK_REQUEST_RETRIES:
                    raise RuntimeError(
                        f"Display requested block {next_block} more than "
                        f"{MAX_BLOCK_REQUEST_RETRIES} times."
                    )

                end_block = total_blocks if streaming_mode else next_block + 1
                for block_number in range(next_block, end_block):
                    # SDK 299/315 advertises acknowledged writes, but its
                    # software-129 controller never answers periodic fences
                    # while an image stream is active. Keep regular blocks
                    # unconfirmed and pace the 96 kB stream instead; otherwise
                    # block 16 always times out with response=yes.
                    # The large software-129 controller does not tolerate
                    # acknowledged writes throughout the stream, but it does
                    # need the final write to act as a delivery fence before
                    # it commits the image buffer and refreshes the panel.
                    # Keep every regular block paced and unconfirmed, then
                    # request an ATT response only for the final block.
                    large_display_final_fence = (
                        paced_large_stream
                        and not require_gatt_response
                        and "write" in write_properties
                        and block_number == total_blocks - 1
                    )
                    block_requires_response = (
                        require_gatt_response or large_display_final_fence
                    )
                    final_response_missing = False
                    try:
                        block_data = _next_block(payload, block_size, block_number)
                        await self._write_image_block(
                            client,
                            write_char,
                            block_data,
                            block_number,
                            require_response=block_requires_response,
                            operation_timeout=(
                                self.t.final_block_response
                                if block_requires_response
                                and streaming_mode
                                and block_number == total_blocks - 1
                                else self.t.gatt_operation
                            ),
                            write_delay=(
                                self.t.large_stream_write_delay
                                if streaming_mode
                                and int(sdk_type) in PACED_LARGE_STREAM_SDK_TYPES
                                else self.t.stream_write_delay
                            ),
                        )
                    except TimeoutError:
                        confirmed_flow_complete = (
                            require_gatt_response
                            and len(confirmed_blocks) == total_blocks - 1
                        )
                        final_fence_handed_off = (
                            large_display_final_fence
                            and block_number == total_blocks - 1
                        )
                        if (
                            not streaming_mode
                            or block_number != total_blocks - 1
                            or not (
                                confirmed_flow_complete
                                or final_fence_handed_off
                            )
                        ):
                            raise
                        # Several Picksmart controllers consume the final block
                        # and start refreshing but fail to return the ATT response.
                        # Repeating it would append duplicate image bytes. Treat
                        # only this terminal ambiguity as delivered, then still
                        # wait below for the vendor completion packet.
                        final_response_missing = True
                        self.log(
                            "The display did not return the final GATT response, "
                            "but the complete payload was handed to the controller; "
                            "waiting for the refresh confirmation."
                        )
                    else:
                        if block_requires_response:
                            confirmed_blocks.add(block_number)
                    sent_blocks.add(block_number)
                    self._progress("transferring", len(sent_blocks), total_blocks)
                    if block_number == 0 or block_number % 10 == 0 or len(sent_blocks) == total_blocks:
                        percent = int((len(sent_blocks) / total_blocks) * 100)
                        if final_response_missing:
                            delivery = "Final block handed off"
                        elif block_requires_response:
                            delivery = "Display acknowledged"
                        else:
                            delivery = "Bluetooth queued"
                        self.log(
                            f"{delivery} block {block_number + 1}/{total_blocks} "
                            f"({percent}%)."
                        )

                if len(sent_blocks) == total_blocks:
                    require_refresh_confirmation = (
                        streaming_mode
                        and int(sdk_type) in PACED_LARGE_STREAM_SDK_TYPES
                    )
                    completion_timeout = (
                        self.t.large_display_completion
                        if require_refresh_confirmation
                        else self.t.optional_completion
                        if require_gatt_response
                        else self.t.unconfirmed_write_drain
                    )
                    if require_refresh_confirmation:
                        self.log(
                            "All image blocks were handed off; keeping Bluetooth open "
                            f"for up to {completion_timeout} seconds until the display "
                            "confirms the physical refresh with 05 08."
                        )
                    try:
                        response = await self._wait_for_next_transfer_response(
                            responses,
                            timeout=completion_timeout,
                        )
                    except TimeoutError:
                        if require_refresh_confirmation:
                            self.log(
                                "All image blocks were delivered to the display controller; "
                                f"no optional 05 08 confirmation packet received within {completion_timeout}s "
                                "(treated as accepted)."
                            )
                            break
                        self.log(
                            "All image blocks were handed off and the Bluetooth connection "
                            "was kept open for the controller; no optional 05 08 "
                            "confirmation was sent."
                        )
                        break
                    if len(response) >= 2 and response[1] == 8:
                        self.log("Display confirmed that the complete image was received.")
                        break
                    # A late explicit request is a retransmission request. New
                    # firmware streams forward again, matching the vendor SDK.
                    next_block = int.from_bytes(response[2:6], "little")
                    sent_blocks = {b for b in sent_blocks if b < next_block}
                    confirmed_blocks = {b for b in confirmed_blocks if b < next_block}
                    self.log(
                        f"Display requested retransmission from block "
                        f"{next_block + 1}/{total_blocks}."
                    )
                    continue

                response = await self._wait_for_next_transfer_response(
                    responses,
                    timeout=self.t.block_request,
                )
                if len(response) >= 2 and response[1] == 8:
                    raise RuntimeError(
                        f"Display ended transfer after only {len(sent_blocks)}/{total_blocks} blocks."
                    )
                # The legacy vendor client uses the requested index only for
                # the first block. Every later notification advances exactly
                # one block, even when its payload repeats index zero.
                next_block += 1

            if len(sent_blocks) != total_blocks:
                raise RuntimeError(
                    f"Display ended transfer after only {len(sent_blocks)}/{total_blocks} blocks."
                )
            self.log(
                "Partial image transfer completed; releasing Bluetooth."
                if partial is not None
                else "Full-screen image transfer completed; releasing Bluetooth."
            )
        finally:
            if write_notify_enabled:
                await self._stop_notify(client, write_char)
            await self._stop_notify(client, control_char)


    @staticmethod
    def _is_transient_connection_error(exc: Exception) -> bool:
        message = str(exc).lower()
        if "never seen by any scanner" in message or "unknown (" in message:
            return False
        return any(
            marker in message
            for marker in (
                "available connection slot",
                "temporarily unavailable",
                "le-connection-abort",
                "device with address",
                "not connected",
                "could not connect",
            )
        )

    def _find_transfer_chars(self, client):
        fallback_control = None
        fallback_write = None
        for service in client.services:
            control_char = None
            write_char = None
            for char in service.characteristics:
                uuid = char.uuid.lower()
                if uuid in CONTROL_CHARS:
                    control_char = char
                    fallback_control = fallback_control or char
                elif uuid in WRITE_CHARS:
                    write_char = char
                    fallback_write = fallback_write or char
            if control_char and write_char:
                return service.uuid, control_char, write_char
        return "-", fallback_control, fallback_write

    async def _negotiate_mtu(self, client) -> None:
        """Request the large MTU used by the official Picksmart client on BlueZ."""
        mtu_size = int(getattr(client, "mtu_size", 0) or 0)
        if mtu_size >= 100:
            self.log(f"Negotiated ATT MTU: {mtu_size} bytes.")
            return

        backend = getattr(client, "_backend", None)
        acquire_mtu = getattr(backend, "_acquire_mtu", None)
        if callable(acquire_mtu):
            try:
                async with asyncio.timeout(self.t.mtu_negotiation):
                    await acquire_mtu()
            except Exception as exc:  # private BlueZ hook differs by Bleak version
                err_msg = str(exc).strip()
                self.log(
                    f"Explicit MTU negotiation was unavailable{f' ({err_msg})' if err_msg else ''}; "
                    "continuing with the MTU selected by BlueZ."
                )

        mtu_size = int(getattr(client, "mtu_size", 0) or 0)
        if mtu_size > 0 and mtu_size <= 64:
            self.log(
                f"Negotiated ATT MTU: {mtu_size} bytes. "
                "Warning: Low MTU will cause BlueZ packet fragmentation and slow down transfer."
            )
        else:
            self.log(f"Negotiated ATT MTU: {mtu_size or 'unknown'} bytes.")

    async def _start_notify(
        self,
        client,
        char,
        handler: Callable[[Any, Any], None],
        operation_timeout: float | None = None,
    ) -> None:
        if operation_timeout is None:
            operation_timeout = self.t.gatt_operation
        async with asyncio.timeout(operation_timeout):
            await client.start_notify(char, handler)

    async def _stop_notify(
        self,
        client,
        char,
        operation_timeout: float | None = None,
    ) -> None:
        """Best-effort unsubscribe; a hang here must not outlast disconnect() itself."""
        if operation_timeout is None:
            operation_timeout = self.t.teardown_operation
        try:
            async with asyncio.timeout(operation_timeout):
                await client.stop_notify(char)
        except Exception as exc:
            self.log(f"Notification cleanup for {char} raised {exc}; continuing.")

    async def _write_char(
        self,
        client,
        char,
        data: bytes,
        label: str,
        response: bool | None = None,
        operation_timeout: float | None = None,
    ) -> None:
        if response is None:
            response = "write" in char.properties
        # Per-block logging forces needless queue/history and frontend work in
        # the hottest transfer loop. Progress is reported every ten blocks.
        if not label.startswith("block "):
            self.log(f"Write {label}: {_format_bytes(data)}")
        if operation_timeout is None:
            operation_timeout = self.t.gatt_operation
        try:
            async with asyncio.timeout(operation_timeout):
                await client.write_gatt_char(char, data, response=response)
        except TimeoutError as exc:
            raise TimeoutError(
                f"GATT write timed out during {label} "
                f"(response={'yes' if response else 'no'})."
            ) from exc

    async def _write_image_block(
        self,
        client,
        write_char,
        data: bytes,
        block_number: int,
        *,
        require_response: bool,
        operation_timeout: float | None = None,
        write_delay: float | None = None,
    ) -> None:
        if write_delay is None:
            write_delay = self.t.stream_write_delay
        try:
            await self._write_char(
                client,
                write_char,
                data,
                f"block {block_number}",
                response=require_response,
                operation_timeout=operation_timeout,
            )
            if not require_response:
                await asyncio.sleep(write_delay)
            else:
                await asyncio.sleep(0.005)
        except Exception as exc:
            if isinstance(exc, TimeoutError):
                raise
            raise RuntimeError(f"Image block {block_number} write failed: {exc}") from exc

    async def _request_block_size(self, client, control_char, responses: asyncio.Queue[bytes]) -> int:
        attempts: list[bool] = []
        if "write" in control_char.properties:
            attempts.append(True)
        if "write-without-response" in control_char.properties:
            attempts.append(False)
        attempts.extend([True, False])

        used: set[bool] = set()
        for response_mode in attempts:
            if response_mode in used:
                continue
            used.add(response_mode)
            self._clear_queue(responses)
            await self._write_char(client, control_char, bytes([1]), "block size request", response=response_mode)
            try:
                return await self._wait_for_block_size(responses, timeout=self.t.block_size_response)
            except TimeoutError:
                self.log("No block-size response; retrying...")
        raise TimeoutError("Timed out waiting for block size response.")

    async def _write_partial_position(
        self,
        client,
        control_char,
        responses: asyncio.Queue[bytes],
        partial: tuple[int, int, int, int, int],
    ) -> None:
        x, y, width, height, clear_screen = partial
        payload = (
            bytes([0x60])
            + x.to_bytes(4, "little", signed=False)
            + y.to_bytes(4, "little", signed=False)
            + width.to_bytes(4, "little", signed=False)
            + height.to_bytes(4, "little", signed=False)
            + clear_screen.to_bytes(4, "little", signed=False)
        )
        self._clear_queue(responses)
        self.log(f"Partial update area: x={x}, y={y}, width={width}, height={height}, clear={clear_screen}.")
        await self._write_char(client, control_char, payload, "partial update area")
        await self._wait_for_response(responses, 0x60, ok_values={0}, label="partial update area")

    async def _wait_for_block_size(self, responses: asyncio.Queue[bytes], timeout: float | None = None) -> int:
        timeout = self.t.prepare_response if timeout is None else timeout
        deadline = asyncio.get_running_loop().time() + timeout
        while asyncio.get_running_loop().time() < deadline:
            try:
                remaining = max(0, deadline - asyncio.get_running_loop().time())
                data = await asyncio.wait_for(responses.get(), remaining)
            except TimeoutError:
                break
            if len(data) >= 3 and data[0] == 1:
                return int.from_bytes(data[1:3], "little")
        raise TimeoutError("Timed out waiting for block size response.")

    async def _wait_for_response(
        self,
        responses: asyncio.Queue[bytes],
        prefix: int,
        ok_values: set[int] | None = None,
        label: str = "response",
        timeout: float | None = None,
    ) -> bytes:
        timeout = self.t.prepare_response if timeout is None else timeout
        deadline = asyncio.get_running_loop().time() + timeout
        while asyncio.get_running_loop().time() < deadline:
            try:
                remaining = max(0, deadline - asyncio.get_running_loop().time())
                data = await asyncio.wait_for(responses.get(), remaining)
            except TimeoutError:
                break
            if data and data[0] == prefix:
                if ok_values is None or (len(data) > 1 and data[1] in ok_values):
                    return data
                raise RuntimeError(f"Display rejected {label}: {data.hex(' ').upper()}")
        raise TimeoutError(f"Timed out waiting for {label}.")

    async def _wait_for_next_transfer_response(
        self,
        responses: asyncio.Queue[bytes],
        timeout: float | None = None,
    ) -> bytes:
        timeout = self.t.block_request if timeout is None else timeout
        deadline = asyncio.get_running_loop().time() + timeout
        while asyncio.get_running_loop().time() < deadline:
            try:
                remaining = max(0, deadline - asyncio.get_running_loop().time())
                data = await asyncio.wait_for(responses.get(), remaining)
            except TimeoutError:
                break
            if not data or data[0] != 5:
                continue
            if len(data) > 1 and data[1] == 8:
                return data
            if len(data) >= 6 and data[1] == 0:
                return data
        raise TimeoutError("Timed out waiting for transfer response.")

    @staticmethod
    def _clear_queue(responses: asyncio.Queue[bytes]) -> None:
        while not responses.empty():
            try:
                responses.get_nowait()
            except asyncio.QueueEmpty:
                break