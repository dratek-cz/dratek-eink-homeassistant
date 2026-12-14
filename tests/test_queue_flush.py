"""The transfer queue writes its coalesced history on stop/unload (audit B-06)."""

from __future__ import annotations

import asyncio
import sys
import types
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from audit_helpers import load_method  # noqa: E402


class QueueFlushTests(unittest.TestCase):
    def setUp(self):
        self.flush = load_method("queue.py", "TransferQueue", "async_flush")

    def _queue(self, loaded, pending):
        saves = []

        async def save():
            saves.append(1)

        return types.SimpleNamespace(_loaded=loaded, _save_pending=pending, _save_history=save), saves

    def test_pending_save_is_written_now(self):
        async def run():
            pending = asyncio.ensure_future(asyncio.sleep(10))
            queue, saves = self._queue(True, pending)
            try:
                await self.flush(queue)
            finally:
                pending.cancel()
            return saves

        self.assertEqual([1], asyncio.run(run()))

    def test_nothing_pending_or_not_loaded_writes_nothing(self):
        async def run():
            done = asyncio.ensure_future(asyncio.sleep(0))
            await done
            first, saves_a = self._queue(True, done)
            second, saves_b = self._queue(True, None)
            third, saves_c = self._queue(False, done)
            for queue in (first, second, third):
                await self.flush(queue)
            return saves_a, saves_b, saves_c

        self.assertEqual(([], [], []), asyncio.run(run()))


if __name__ == "__main__":
    unittest.main()
