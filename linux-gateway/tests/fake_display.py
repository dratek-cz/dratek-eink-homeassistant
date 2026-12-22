"""A bleak-client look-alike that behaves like the display's control protocol."""

from __future__ import annotations

import math
from types import SimpleNamespace

CONTROL = "0000fef1-0000-1000-8000-00805f9b34fb"
WRITE = "0000fef2-0000-1000-8000-00805f9b34fb"


def char(uuid: str, *properties: str):
    return SimpleNamespace(uuid=uuid, properties=list(properties))


class FakeDisplayClient:
    def __init__(
        self,
        *,
        block_size: int = 244,
        write_props=("write", "write-without-response"),
        streaming: bool = True,
        answer_block_size: bool = True,
        events: list | None = None,
    ) -> None:
        self.block_size = block_size
        self.streaming = streaming
        self.answer_block_size = answer_block_size
        self.is_connected = True
        self.mtu_size = 247
        self.control = char(CONTROL, "write", "notify")
        self.write_char = char(WRITE, *write_props)
        self.services = [SimpleNamespace(uuid="0000fef0-0000-1000-8000-00805f9b34fb", characteristics=[self.control, self.write_char])]
        self.handler = None
        self.events = events if events is not None else []
        self.control_writes: list[bytes] = []
        self.block_writes: list[tuple[int, bytes, bool]] = []   # index, chunk, response flag
        self.blocks: dict[int, bytes] = {}
        self.expected_len = 0
        self.total_blocks = 0

    # --- bleak surface used by the transfer ---------------------------------------
    async def start_notify(self, char_, handler):
        self.handler = handler

    async def stop_notify(self, char_):
        return None

    async def write_gatt_char(self, char_, data, response=None):
        data = bytes(data)
        if char_ is self.control:
            self.events.append(("control", data[0]))
            self.control_writes.append(data)
            self._control(data)
        else:
            index = int.from_bytes(data[:4], "little")
            self.events.append(("block", index))
            self.block_writes.append((index, data[4:], bool(response)))
            self.blocks[index] = data[4:]
            self._block(index)

    # --- display side ----------------------------------------------------------------
    def _notify(self, data: bytes) -> None:
        self.handler(None, bytearray(data))

    def _control(self, data: bytes) -> None:
        command = data[0]
        if command == 1 and self.answer_block_size:
            self._notify(bytes([1]) + self.block_size.to_bytes(2, "little") + bytes([0]))
        elif command == 2:
            self.expected_len = int.from_bytes(data[1:5], "little")
            self.total_blocks = math.ceil(self.expected_len / (self.block_size - 4))
            self._notify(bytes([2, 0]))
        elif command == 0x60:
            self._notify(bytes([0x60, 0]))
        elif command == 3:
            self._notify(bytes([5, 0]) + (0).to_bytes(4, "little"))

    def _block(self, index: int) -> None:
        last = self.total_blocks - 1
        if index == last:
            self._notify(bytes([5, 8]) + bytes(4))
        elif not self.streaming:
            self._notify(bytes([5, 0]) + (index + 1).to_bytes(4, "little"))

    def received(self) -> bytes:
        return b"".join(self.blocks[i] for i in sorted(self.blocks))
