"""Byte-for-byte conformance of the shared transfer code (no hardware)."""

from __future__ import annotations

import asyncio
import unittest

from dratek_gateway import quicklz
from dratek_gateway.transfer import DEFAULT_TIMING, DratekTransfer, _next_block

from .fake_display import FakeDisplayClient
from .simulator import SDK46_PAYLOAD_BYTES, payload_for

FAST = DEFAULT_TIMING.scaled(0.001)


async def run_transfer(client, payload, *, sdk_type=46, software_version=0x81, vendor_framed=False, partial=None, checkpoint=None, timing=FAST):
    progress = []
    logs = []
    transfer = DratekTransfer(logs.append, lambda *a: progress.append(a), timing, checkpoint)
    await transfer.send_prepared(
        client, payload, sdk_type=sdk_type, software_version=software_version,
        vendor_framed=vendor_framed, partial=partial,
    )
    return progress, logs


class ByteConformance(unittest.IsolatedAsyncioTestCase):
    async def test_plain_payload_arrives_unchanged_sdk46(self):
        payload = payload_for(1)
        self.assertEqual(len(payload), SDK46_PAYLOAD_BYTES)
        client = FakeDisplayClient()
        progress, _ = await run_transfer(client, payload)
        self.assertEqual(client.received(), payload)
        self.assertEqual(client.total_blocks, 40)                       # 9 472 B in 240 B chunks
        self.assertEqual(sorted(client.blocks), list(range(40)))
        # The wire format of every block is index (4 bytes LE) + chunk.
        for index, chunk, _ in client.block_writes:
            self.assertEqual(_next_block(payload, 244, index), index.to_bytes(4, "little") + chunk)
        # Prepare command is the full eight bytes with the raw length of THIS payload.
        prepare = [w for w in client.control_writes if w[0] == 2][0]
        self.assertEqual(prepare, bytes([2]) + len(payload).to_bytes(4, "little") + bytes([1, 0, 0]))
        self.assertEqual(progress[-1][0:3], ("transferring", 40, 40))

    async def test_vendor_framed_payload_is_sent_exactly_as_given(self):
        raw = payload_for(2)
        framed = quicklz.frame_payload(raw, 46)
        self.assertGreater(len(framed), len(raw))
        client = FakeDisplayClient(write_props=("write",))
        await run_transfer(client, framed, vendor_framed=True)
        self.assertEqual(client.received(), framed)                     # not framed a second time
        prepare = [w for w in client.control_writes if w[0] == 2][0]
        self.assertEqual(int.from_bytes(prepare[1:5], "little"), len(framed))
        self.assertTrue(all(response for _, _, response in client.block_writes))

    async def test_vendor_framing_selects_acknowledged_writes(self):
        """A dropped block ruins a vendor stream, so it takes the ATT response."""
        raw = payload_for(3)
        framed = quicklz.frame_payload(raw, 40)
        both = ("write", "write-without-response")
        plain = FakeDisplayClient(write_props=both)
        await run_transfer(plain, raw, sdk_type=40, vendor_framed=False)
        self.assertFalse(any(r for _, _, r in plain.block_writes))
        framed_client = FakeDisplayClient(write_props=both)
        await run_transfer(framed_client, framed, sdk_type=40, vendor_framed=True)
        self.assertTrue(all(r for _, _, r in framed_client.block_writes))
        self.assertEqual(framed_client.received(), framed)
        self.assertEqual(plain.received(), raw)

    async def test_large_paced_stream_acknowledges_only_the_last_block(self):
        payload = payload_for(4, 4000)
        client = FakeDisplayClient()
        await run_transfer(client, payload, sdk_type=299)
        flags = [r for _, _, r in sorted(client.block_writes)]
        self.assertFalse(any(flags[:-1]))
        self.assertTrue(flags[-1])
        self.assertEqual(client.received(), payload)

    async def test_legacy_notification_paced_mode(self):
        payload = payload_for(5, 1000)
        client = FakeDisplayClient(streaming=False, write_props=("write-without-response",))
        await run_transfer(client, payload, software_version=0x01)
        self.assertEqual(client.received(), payload)
        self.assertEqual([i for i, _, _ in client.block_writes], list(range(client.total_blocks)))

    async def test_partial_region_writes_area_command_before_data(self):
        payload = payload_for(6, 64 * 16 * 2 // 8)
        client = FakeDisplayClient()
        await run_transfer(client, payload, partial=(8, 16, 64, 16, 0))
        commands = [w[0] for w in client.control_writes]
        self.assertLess(commands.index(0x60), commands.index(2))
        area = [w for w in client.control_writes if w[0] == 0x60][0]
        self.assertEqual(
            area,
            bytes([0x60]) + (8).to_bytes(4, "little") + (16).to_bytes(4, "little")
            + (64).to_bytes(4, "little") + (16).to_bytes(4, "little") + (0).to_bytes(4, "little"),
        )
        self.assertEqual(client.received(), payload)

    async def test_checkpoint_runs_once_before_anything_is_written_to_the_display(self):
        events: list = []
        client = FakeDisplayClient(events=events)

        async def checkpoint():
            events.append(("checkpoint", 0))

        await run_transfer(client, payload_for(7, 500), checkpoint=checkpoint)
        kinds = [e[0] for e in events]
        self.assertEqual(kinds.count("checkpoint"), 1)
        first_state_change = next(i for i, e in enumerate(events) if e == ("control", 2))
        self.assertLess(kinds.index("checkpoint"), first_state_change)
        self.assertEqual(events[kinds.index("checkpoint") - 1], ("control", 1))   # right after block-size query


class Failures(unittest.IsolatedAsyncioTestCase):
    async def test_silent_display_times_out_instead_of_hanging(self):
        client = FakeDisplayClient(answer_block_size=False)
        started = asyncio.get_running_loop().time()
        with self.assertRaises(TimeoutError):
            await run_transfer(client, payload_for(8, 300), timing=DEFAULT_TIMING.scaled(0.002))
        self.assertLess(asyncio.get_running_loop().time() - started, 2)
        self.assertEqual(client.block_writes, [])

    async def test_disconnected_client_is_refused(self):
        client = FakeDisplayClient()
        client.is_connected = False
        with self.assertRaises(RuntimeError):
            await run_transfer(client, payload_for(9, 300))

    async def test_cancellation_propagates_and_stops_writing(self):
        client = FakeDisplayClient()
        blocked = asyncio.Event()
        original = client.write_gatt_char

        async def slow_write(char_, data, response=None):
            if bytes(data)[:1] == bytes([3]):
                blocked.set()
                await asyncio.sleep(30)
            await original(char_, data, response)

        client.write_gatt_char = slow_write
        task = asyncio.create_task(run_transfer(client, payload_for(10, 300)))
        await asyncio.wait_for(blocked.wait(), 5)
        task.cancel()
        with self.assertRaises(asyncio.CancelledError):
            await task
        self.assertEqual(client.block_writes, [])


if __name__ == "__main__":
    unittest.main()
