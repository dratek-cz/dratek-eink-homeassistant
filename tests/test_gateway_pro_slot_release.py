"""A job the Raspberry Pi parks does not hold a Home Assistant slot while it waits.

Before 1.1.1-beta.2 the queue kept one SlotLock slot for the whole polling loop
of a Pi job - including the seconds a display sat in ``deferred_unreachable`` on
the Pi, which itself holds no Pi slot for it. With four absent displays and a
capacity of ten that is four slots of ten doing nothing.

Pinned here: pausing hands the slot to the next waiter at once, resuming queues
first come first served behind whoever already waits, cancellation never leaks a
slot or lets one be taken twice, the per-display lock is kept, and nobody starves.
"""

from __future__ import annotations

import asyncio
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from test_gateway_pro_queue import (  # noqa: E402
    ROUTING, Meter, SharedQueueCase, _mac, _pro_route, queue_module,
)
from test_gateway_failure_isolation import _make_queue  # noqa: E402

SlotLease = queue_module.SlotLease


class LeaseTests(unittest.IsolatedAsyncioTestCase):
    async def test_pause_frees_the_slot_for_the_next_waiter_and_resume_queues_fairly(self):
        lock = queue_module.SlotLock(1)
        await lock.acquire()

        async def notify():
            return None

        lease = SlotLease(lock, notify)
        waiter = asyncio.create_task(lock.acquire())
        await asyncio.sleep(0)
        await lease.pause()
        await asyncio.wait_for(waiter, 1)            # the waiter got the slot at once
        self.assertTrue(lease.paused)
        resume = asyncio.create_task(lease.resume())
        await asyncio.sleep(0.01)
        self.assertFalse(resume.done(), "nothing free: resume waits its turn")
        lock.release()                                # the waiter finishes
        await asyncio.wait_for(resume, 1)
        self.assertTrue(lease.held)
        self.assertTrue(lease.release())
        self.assertEqual(lock.in_use, 0)

    async def test_cancelled_resume_leaks_nothing_and_release_is_idempotent(self):
        lock = queue_module.SlotLock(1)
        await lock.acquire()

        async def notify():
            return None

        lease = SlotLease(lock, notify)
        await lease.pause()
        await lock.acquire()                          # somebody else took it
        resume = asyncio.create_task(lease.resume())
        await asyncio.sleep(0.01)
        resume.cancel()
        with self.assertRaises(asyncio.CancelledError):
            await resume
        self.assertFalse(lease.release(), "never held again, nothing to give back")
        lock.release()
        self.assertEqual(lock.in_use, 0)
        await asyncio.wait_for(lock.acquire(), 1)     # still usable, no phantom waiter

    async def test_pause_twice_and_release_while_paused_are_harmless(self):
        lock = queue_module.SlotLock(2)
        await lock.acquire()

        async def notify():
            return None

        lease = SlotLease(lock, notify)
        await lease.pause()
        await lease.pause()
        self.assertEqual(lock.in_use, 0)
        self.assertFalse(lease.release())
        self.assertEqual(lock.in_use, 0)


class QueueIntegrationTests(SharedQueueCase):
    async def _submit(self, queue, count, runner_for, start=0):
        return await self.submit_many(queue, count, [_pro_route()], runner_for, start=start)

    async def test_parked_jobs_let_the_rest_of_the_queue_through(self):
        queue = _make_queue()
        meter = Meter()
        parked = {_mac(i) for i in range(10)}          # ten absent displays = the whole capacity
        wake = asyncio.Event()
        order: list[str] = []

        def runner_for(address, _route):
            async def run(_log):
                lease = ROUTING.SLOT_LEASE.get()
                self.assertIsNotNone(lease)
                if address in parked:
                    await lease.pause()
                    await wake.wait()
                    await lease.resume()
                meter.enter(address)
                order.append(address)
                await asyncio.sleep(0.005)
                meter.leave(address)
                return {"ok": True}
            return run

        # 10 parked + 10 normal: without the release the normal ones could never start.
        tasks = await self._submit(queue, 20, runner_for)
        for _ in range(200):
            await asyncio.sleep(0.01)
            if len(order) >= 10:
                break
        self.assertEqual(len(order), 10, "the ten normal displays finished while ten were parked")
        self.assertFalse(parked & set(order))
        wake.set()
        await asyncio.gather(*tasks)
        self.assertEqual(sorted(order), sorted(_mac(i) for i in range(20)))
        self.assertTrue(all(job["status"] == "succeeded" for job in queue._jobs))
        lock = queue._locks[queue_module.gateway_resource(_pro_route())]
        self.assertEqual(lock.in_use, 0, "every slot came back")
        self.assertLessEqual(meter.peak, 10)

    async def test_resume_never_exceeds_capacity_and_nobody_starves(self):
        queue = _make_queue()
        inside = 0
        peak = 0
        done: list[str] = []

        def runner_for(address, _route):
            async def run(_log):
                nonlocal inside, peak
                lease = ROUTING.SLOT_LEASE.get()
                for _ in range(2):                      # park twice, as a flaky display would
                    await lease.pause()
                    await asyncio.sleep(0.002)
                    await lease.resume()
                    inside += 1
                    peak = max(peak, inside)
                    await asyncio.sleep(0.002)
                    inside -= 1
                done.append(address)
                return {"ok": True}
            return run

        tasks = await self._submit(queue, 60, runner_for)
        await asyncio.wait_for(asyncio.gather(*tasks), 30)
        self.assertEqual(len(done), 60)
        self.assertLessEqual(peak, 10, "resuming never overbooks the gateway")
        lock = queue._locks[queue_module.gateway_resource(_pro_route())]
        self.assertEqual(lock.in_use, 0)

    async def test_cancelling_a_parked_job_releases_without_double_release(self):
        queue = _make_queue()
        entered = asyncio.Event()

        def runner_for(address, _route):
            async def run(_log):
                lease = ROUTING.SLOT_LEASE.get()
                await lease.pause()
                entered.set()
                await asyncio.sleep(30)
                return {"ok": True}
            return run

        tasks = await self._submit(queue, 1, runner_for)
        await asyncio.wait_for(entered.wait(), 2)
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)
        lock = queue._locks[queue_module.gateway_resource(_pro_route())]
        self.assertEqual(lock.in_use, 0)

    async def test_the_display_lock_is_kept_while_the_slot_is_paused(self):
        queue = _make_queue()
        address = _mac(7)
        flags: dict[str, bool] = {}

        def runner_for(_address, _route):
            async def run(_log):
                lease = ROUTING.SLOT_LEASE.get()
                await lease.pause()
                flags["device_locked"] = queue._device_locks[address].locked()
                await lease.resume()
                return {"ok": True}
            return run

        await asyncio.gather(*await self._submit(queue, 1, lambda a, r: runner_for(a, r), start=7))
        self.assertTrue(flags["device_locked"])


if __name__ == "__main__":
    unittest.main()
