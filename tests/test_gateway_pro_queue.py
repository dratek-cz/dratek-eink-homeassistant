"""DRATEK Gateway PRO: how many writes the queue may hand to one gateway.

An ESP32 gateway writes one display at a time and so does every gateway the
queue knows nothing about. A Raspberry Pi gateway advertises ``max_parallel`` and
the queue may hand it that many at once - never more than ten, which is the
highest concurrency measured on one adapter, not a promise about every adapter.

What this pins:

* the ceiling (10 for PRO, 1 for ESP and for anything unidentified);
* that Home Assistant really hands ten jobs over before the first has finished;
* that three hundred requests all complete, in order, without starving anybody;
* one MAC is never written twice at the same moment, across gateways;
* slots are released on success, error, timeout and cancellation;
* a capacity that shrinks while jobs run never evicts them;
* route choice still honours RSSI, backoff and - new - free slots.
"""

from __future__ import annotations

import asyncio
import sys
import time
import tracemalloc
import types
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from test_gateway_failure_isolation import queue_module, _make_queue  # noqa: E402

ROUTING = sys.modules[queue_module.__name__.rsplit(".", 1)[0] + ".routing"]
SlotLock = queue_module.SlotLock


def _mac(index: int) -> str:
    return f"FF:FF:00:00:{index // 256:02X}:{index % 256:02X}"


def _pro_route(name="pi", rssi=-60, max_parallel=10, **extra):
    return {
        "id": name,
        "name": name,
        "endpoint": f"192.168.1.{abs(hash(name)) % 200 + 20}:8080",
        "rssi": rssi,
        "chip": "dratekpro",
        "max_parallel": max_parallel,
        **extra,
    }


def _esp_route(name="esp", rssi=-50, **extra):
    return {
        "id": name,
        "name": name,
        "endpoint": f"192.168.1.{abs(hash(name)) % 200 + 20}",
        "rssi": rssi,
        "chip": "esp32s3",
        **extra,
    }


class Meter:
    """Counts how many runners are inside their write at once."""

    def __init__(self) -> None:
        self.now = 0
        self.peak = 0
        self.per_address: dict[str, int] = {}
        self.overlap_on_one_address = 0

    def enter(self, address: str) -> None:
        self.now += 1
        self.peak = max(self.peak, self.now)
        count = self.per_address.get(address, 0) + 1
        self.per_address[address] = count
        if count > 1:
            self.overlap_on_one_address += 1

    def leave(self, address: str) -> None:
        self.now -= 1
        self.per_address[address] -= 1


class CapacityRuleTests(unittest.TestCase):
    def test_esp_and_unknown_gateways_stay_at_one(self):
        capacity = ROUTING.route_capacity
        self.assertEqual(capacity({"chip": "esp32"}), 1)
        self.assertEqual(capacity({"chip": "esp32s3", "max_parallel": 8}), 1)
        self.assertEqual(capacity({}), 1)
        self.assertEqual(capacity({"max_parallel": 10}), 1, "no chip means no promise")

    def test_pro_follows_what_it_advertises_up_to_ten(self):
        capacity = ROUTING.route_capacity
        self.assertEqual(capacity({"chip": "dratekpro", "max_parallel": 4}), 4)
        self.assertEqual(capacity({"chip": "dratekpro", "max_parallel": 10}), 10)
        self.assertEqual(capacity({"chip": "dratekpro", "max_parallel": 64}), 10)

    def test_pro_without_a_usable_number_is_one(self):
        capacity = ROUTING.route_capacity
        for value in (None, 0, -3, "x", True, 0.0):
            with self.subTest(value=value):
                self.assertEqual(capacity({"chip": "dratekpro", "max_parallel": value}), 1)

    def test_every_spelling_of_the_pro_chip_is_recognised(self):
        for spelling in ("dratekpro", "DRATEKPRO", "dratek-pro", "Dratek_Pro", " DRATEK PRO "):
            with self.subTest(spelling=spelling):
                self.assertEqual(
                    ROUTING.route_capacity({"chip": spelling, "max_parallel": 6}), 6
                )
        self.assertEqual(ROUTING.normalize_chip("ESP32S3"), "esp32s3")

    def test_the_queue_clamps_whatever_it_is_told(self):
        queue = _make_queue()
        self.assertEqual(queue._note_capacity("gateway@a", 99), 10)
        self.assertEqual(queue._note_capacity("gateway@a", 0), 1)
        self.assertEqual(queue._note_capacity("local", 5), 1, "the local adapter is one at a time")


class SlotLockTests(unittest.IsolatedAsyncioTestCase):
    async def test_capacity_one_behaves_like_a_lock(self):
        lock = SlotLock(1)
        await lock.acquire()
        self.assertTrue(lock.locked())
        waiter = asyncio.create_task(lock.acquire())
        await asyncio.sleep(0)
        self.assertFalse(waiter.done())
        lock.release()
        await asyncio.wait_for(waiter, 1)
        self.assertTrue(lock.locked())

    async def test_taking_a_free_slot_never_suspends(self):
        lock = SlotLock(3)
        for _ in range(3):
            coro = lock.acquire()
            with self.assertRaises(StopIteration):
                coro.send(None)  # finished without ever yielding to the loop
        self.assertTrue(lock.locked())

    async def test_waiters_are_served_in_order(self):
        lock = SlotLock(2)
        await lock.acquire()
        await lock.acquire()
        order: list[int] = []

        async def wait(index):
            await lock.acquire()
            order.append(index)

        tasks = [asyncio.create_task(wait(i)) for i in range(6)]
        await asyncio.sleep(0)
        for _ in range(6):
            lock.release()
            await asyncio.sleep(0)
        await asyncio.gather(*tasks)
        self.assertEqual(order, list(range(6)))

    async def test_a_cancelled_waiter_does_not_leak_a_slot(self):
        lock = SlotLock(1)
        await lock.acquire()
        waiter = asyncio.create_task(lock.acquire())
        await asyncio.sleep(0)
        waiter.cancel()
        with self.assertRaises(asyncio.CancelledError):
            await waiter
        lock.release()
        self.assertEqual(lock.in_use, 0)
        await asyncio.wait_for(lock.acquire(), 1)

    async def test_shrinking_never_evicts_and_growing_wakes_waiters(self):
        lock = SlotLock(5)
        for _ in range(5):
            await lock.acquire()
        lock.set_capacity(2)
        self.assertEqual(lock.in_use, 5)
        self.assertTrue(lock.locked(), "over capacity counts as full")
        waiter = asyncio.create_task(lock.acquire())
        await asyncio.sleep(0)
        for _ in range(3):
            lock.release()
        await asyncio.sleep(0)
        self.assertFalse(waiter.done(), "still two running on a capacity of two")
        lock.release()
        await asyncio.wait_for(waiter, 1)
        lock.set_capacity(10)
        self.assertFalse(lock.locked())


def _asyncio_with_short_pauses():
    """queue.py's own asyncio, except that its multi-second pauses last 10 ms.

    The 6 s e-ink refresh pause between two writes to one display is real and
    would make a test of *locking* spend a minute sitting it out. Only the
    queue module sees this; the tests' own asyncio is untouched.
    """
    shim = types.ModuleType("asyncio")
    shim.__dict__.update(asyncio.__dict__)
    real_sleep = asyncio.sleep

    async def sleep(delay, *args, **kwargs):
        return await real_sleep(min(delay, 0.01), *args, **kwargs)

    shim.sleep = sleep
    return shim


class SharedQueueCase(unittest.IsolatedAsyncioTestCase):
    def setUp(self) -> None:
        self._poll = queue_module.DISPLAY_WAIT_POLL_SECONDS
        queue_module.DISPLAY_WAIT_POLL_SECONDS = 0.02
        self._asyncio = queue_module.asyncio
        queue_module.asyncio = _asyncio_with_short_pauses()

    def tearDown(self) -> None:
        queue_module.DISPLAY_WAIT_POLL_SECONDS = self._poll
        queue_module.asyncio = self._asyncio

    async def submit_many(self, queue, count, routes, runner_for, *, rebind_for=None, start=0):
        tasks = []
        for index in range(start, start + count):
            address = _mac(index)
            submitted = await queue.async_submit_gateway_routes(
                routes=routes,
                address=address,
                operation="design",
                runner_factory=lambda route, address=address: runner_for(address, route),
                wait_for_completion=False,
                rebind=rebind_for(address) if rebind_for else None,
            )
            self.assertIs(submitted.get("queued"), True, submitted)
            tasks.append(queue._job_tasks[submitted["queue_job_id"]])
        return tasks


class TenJobsBeforeTheFirstFinishesTests(SharedQueueCase):
    async def test_ten_are_in_flight_together_and_an_eleventh_waits(self):
        queue = _make_queue()
        meter = Meter()
        release = asyncio.Event()

        def runner_for(address, _route):
            async def run(_log):
                meter.enter(address)
                try:
                    await release.wait()
                finally:
                    meter.leave(address)
                return {"ok": True}
            return run

        tasks = await self.submit_many(queue, 12, [_pro_route()], runner_for)
        for _ in range(100):
            await asyncio.sleep(0.01)
            if meter.now == 10:
                break
        self.assertEqual(meter.now, 10, "all ten slots were handed over before any job finished")
        await asyncio.sleep(0.1)
        self.assertEqual(meter.now, 10, "the eleventh and twelfth are not started")
        release.set()
        await asyncio.gather(*tasks)
        self.assertEqual(meter.peak, 10)
        self.assertTrue(all(job["status"] == "succeeded" for job in queue._jobs))

    async def test_an_esp_gateway_still_gets_exactly_one(self):
        queue = _make_queue()
        meter = Meter()

        def runner_for(address, _route):
            async def run(_log):
                meter.enter(address)
                await asyncio.sleep(0.005)
                meter.leave(address)
                return {"ok": True}
            return run

        tasks = await self.submit_many(queue, 15, [_esp_route()], runner_for)
        await asyncio.gather(*tasks)
        self.assertEqual(meter.peak, 1)

    async def test_a_pro_that_never_reported_its_slots_is_one(self):
        queue = _make_queue()
        meter = Meter()
        route = _pro_route()
        route.pop("max_parallel")

        def runner_for(address, _route):
            async def run(_log):
                meter.enter(address)
                await asyncio.sleep(0.003)
                meter.leave(address)
                return {"ok": True}
            return run

        await asyncio.gather(*await self.submit_many(queue, 6, [route], runner_for))
        self.assertEqual(meter.peak, 1)

    async def test_the_pinned_path_takes_the_same_capacity(self):
        # ws_sending / ws_gateways / automation submit a pinned gateway straight
        # to async_submit with capacity=; it must reach the same slot pool.
        queue = _make_queue()
        meter = Meter()
        route = _pro_route(max_parallel=4)
        resource = queue_module.gateway_resource(route)

        def runner(address):
            async def run(_log):
                meter.enter(address)
                await asyncio.sleep(0.01)
                meter.leave(address)
                return {"ok": True}
            return run

        tasks = []
        for index in range(20):
            address = _mac(index)
            submitted = await queue.async_submit(
                resource=resource, transport_type="gateway", transport_name="pi",
                address=address, operation="design", runner=runner(address),
                wait_for_completion=False, capacity=ROUTING.route_capacity(route),
            )
            tasks.append(queue._job_tasks[submitted["queue_job_id"]])
        await asyncio.gather(*tasks)
        self.assertEqual(meter.peak, 4)


class ThreeHundredRequestsTests(SharedQueueCase):
    async def test_three_hundred_complete_at_ten_a_time_without_starving_anyone(self):
        queue = _make_queue()
        meter = Meter()
        started: list[str] = []
        waited: dict[str, float] = {}
        t0 = time.monotonic()

        def runner_for(address, _route):
            async def run(_log):
                started.append(address)
                waited[address] = time.monotonic() - t0
                meter.enter(address)
                await asyncio.sleep(0.004)
                meter.leave(address)
                return {"ok": True}
            return run

        tracemalloc.start()
        try:
            tasks = await self.submit_many(queue, 300, [_pro_route()], runner_for)
            await asyncio.wait_for(asyncio.gather(*tasks), 60)
            _current, peak = tracemalloc.get_traced_memory()
        finally:
            tracemalloc.stop()
        elapsed = time.monotonic() - t0

        succeeded = [job for job in queue._jobs if job["status"] == "succeeded"]
        self.assertEqual(len(started), 300)
        self.assertEqual(len(set(started)), 300, "no display was written twice")
        self.assertEqual(meter.peak, 10)
        self.assertEqual(len(succeeded), queue_module.HISTORY_LIMIT, "history keeps the last hundred")
        self.assertEqual(queue._locks[queue_module.gateway_resource(_pro_route())].in_use, 0)
        # First come, first served: the slot pool hands out in submission order.
        self.assertEqual(started, [_mac(i) for i in range(300)])
        # Ten at a time is ~30 waves; serial would be ~300 steps.
        self.assertLess(elapsed, 30)
        self.assertLess(peak, 60 * 1024 * 1024, f"queue memory peaked at {peak / 1e6:.1f} MB")
        print(f"\n[300 jobs, 10 slots] {elapsed:.2f}s, peak {peak / 1e6:.1f} MB, "
              f"max concurrent {meter.peak}, last start at {max(waited.values()):.2f}s")

    async def test_three_hundred_with_dispatch_time_routing_all_complete(self):
        # The path the panel uses: every job asks again for the best radio when
        # it comes up. With two gateways of different kinds the ceiling holds
        # on each one separately.
        queue = _make_queue()
        meter_pro, meter_esp = Meter(), Meter()
        routes = [_pro_route("pi", rssi=-62), _esp_route("esp", rssi=-48)]
        counts = {"pi": 0, "esp": 0}

        def runner_for(address, route):
            meter = meter_pro if route["id"] == "pi" else meter_esp

            async def run(_log):
                counts[route["id"]] += 1
                meter.enter(address)
                await asyncio.sleep(0.003)
                meter.leave(address)
                return {"ok": True}
            return run

        def rebind_for(address):
            async def rebind():
                route = queue._select_gateway_route(routes)
                return (
                    queue_module.gateway_resource(route), "gateway",
                    queue_module.gateway_transport_name(route), runner_for(address, route),
                )
            return rebind

        t0 = time.monotonic()
        tasks = await self.submit_many(queue, 300, routes, runner_for, rebind_for=rebind_for)
        await asyncio.wait_for(asyncio.gather(*tasks), 90)
        elapsed = time.monotonic() - t0

        self.assertEqual(counts["pi"] + counts["esp"], 300)
        self.assertLessEqual(meter_pro.peak, 10)
        self.assertEqual(meter_esp.peak, 1)
        self.assertGreater(counts["pi"], counts["esp"], "ten slots out-carry one")
        self.assertGreater(counts["esp"], 0, "the stronger ESP is still used")
        self.assertTrue(all(job["status"] == "succeeded" for job in queue._jobs))
        print(f"\n[300 jobs, dispatch routing] {elapsed:.2f}s, pi={counts['pi']} esp={counts['esp']}")


class OneMacOneWriteTests(SharedQueueCase):
    async def test_the_same_display_is_never_written_twice_at_once_across_gateways(self):
        queue = _make_queue()
        meter = Meter()
        routes = [_pro_route("pi-a"), _pro_route("pi-b", rssi=-61)]

        def runner_for(address, _route):
            async def run(_log):
                meter.enter(address)
                await asyncio.sleep(0.01)
                meter.leave(address)
                return {"ok": True}
            return run

        def rebind_for(address):
            async def rebind():
                route = queue._select_gateway_route(routes)
                return (
                    queue_module.gateway_resource(route), "gateway", route["name"],
                    runner_for(address, route),
                )
            return rebind

        tasks = []
        for _ in range(8):  # eight requests for one MAC, plus other traffic
            tasks += await self.submit_many(queue, 1, routes, runner_for, rebind_for=rebind_for, start=0)
        tasks += await self.submit_many(queue, 20, routes, runner_for, rebind_for=rebind_for, start=1)
        await asyncio.gather(*tasks)
        self.assertEqual(meter.overlap_on_one_address, 0)
        self.assertGreaterEqual(meter.peak, 2, "other displays still ran in parallel")

    async def test_a_waiting_duplicate_does_not_hold_a_slot(self):
        queue = _make_queue()
        release = asyncio.Event()
        running: list[str] = []

        def runner_for(address, _route):
            async def run(_log):
                running.append(address)
                await release.wait()
                return {"ok": True}
            return run

        route = _pro_route(max_parallel=2)
        first = await self.submit_many(queue, 1, [route], runner_for, start=0)
        dup = await self.submit_many(queue, 1, [route], runner_for, start=0)
        other = await self.submit_many(queue, 1, [route], runner_for, start=1)
        await asyncio.sleep(0.1)
        # Slot 1: the first write. Slot 2 must still be free for another MAC.
        self.assertEqual(sorted(running), [_mac(0), _mac(1)])
        release.set()
        await asyncio.gather(*first, *dup, *other)


class SlotsAreAlwaysGivenBackTests(SharedQueueCase):
    def _slot_in_use(self, queue, route):
        lock = queue._locks.get(queue_module.gateway_resource(route))
        return lock.in_use if lock else 0

    async def test_error_timeout_and_exception_release_the_slot(self):
        queue = _make_queue()
        route = _pro_route(max_parallel=3)
        original = queue_module.TRANSFER_JOB_TIMEOUT_SECONDS
        queue_module.TRANSFER_JOB_TIMEOUT_SECONDS = 0.05
        outcomes = []

        def runner_for(address, _route):
            index = int(address[-2:], 16)

            async def run(_log):
                if index % 3 == 0:
                    return {"ok": False, "error": "ble_transfer_failed", "gateway_side": False}
                if index % 3 == 1:
                    raise RuntimeError("adapter vanished")
                await asyncio.sleep(5)  # exceeds the safety timeout
                return {"ok": True}
            return run

        try:
            tasks = await self.submit_many(queue, 9, [route], runner_for)
            await asyncio.wait_for(asyncio.gather(*tasks, return_exceptions=True), 30)
        finally:
            queue_module.TRANSFER_JOB_TIMEOUT_SECONDS = original
        outcomes = {job["status"] for job in queue._jobs}
        self.assertEqual(outcomes, {"failed"})
        self.assertEqual(self._slot_in_use(queue, route), 0, "every failure gave its slot back")

    async def test_cancelling_a_waiting_job_leaves_the_others_running(self):
        queue = _make_queue()
        route = _pro_route(max_parallel=2)
        release = asyncio.Event()
        done: list[str] = []

        def runner_for(address, _route):
            async def run(_log):
                await release.wait()
                done.append(address)
                return {"ok": True}
            return run

        tasks = await self.submit_many(queue, 5, [route], runner_for)
        await asyncio.sleep(0.05)
        cancelled = next(j for j in queue._jobs if j["address"] == _mac(4))
        self.assertEqual(cancelled["status"], "queued")
        queue._job_tasks[cancelled["id"]].cancel()
        await asyncio.sleep(0.05)
        release.set()
        await asyncio.gather(*tasks, return_exceptions=True)
        self.assertEqual(sorted(done), [_mac(i) for i in range(4)])
        self.assertEqual(self._slot_in_use(queue, route), 0)

    async def test_cancelling_a_running_job_frees_its_slot_for_the_next(self):
        queue = _make_queue()
        route = _pro_route(max_parallel=1)
        gate = asyncio.Event()
        second_ran = asyncio.Event()

        def runner_for(address, _route):
            async def run(_log):
                if address == _mac(0):
                    await gate.wait()
                else:
                    second_ran.set()
                return {"ok": True}
            return run

        first_task, second_task = await self.submit_many(queue, 2, [route], runner_for)
        await asyncio.sleep(0.05)
        self.assertFalse(second_ran.is_set())
        first_task.cancel()
        await asyncio.wait_for(second_ran.wait(), 2)
        await asyncio.gather(first_task, second_task, return_exceptions=True)
        self.assertEqual(self._slot_in_use(queue, route), 0)


class CapacityShrinksWhileJobsRunTests(SharedQueueCase):
    async def test_running_jobs_finish_and_new_ones_respect_the_smaller_ceiling(self):
        queue = _make_queue()
        meter = Meter()
        gate = asyncio.Event()
        phase = {"late": False}
        peak_after_shrink = {"value": 0}

        def runner_for(address, _route):
            async def run(_log):
                meter.enter(address)
                if phase["late"]:
                    peak_after_shrink["value"] = max(peak_after_shrink["value"], meter.now)
                else:
                    await gate.wait()
                await asyncio.sleep(0.01)
                meter.leave(address)
                return {"ok": True}
            return run

        big = _pro_route(max_parallel=10)
        first = await self.submit_many(queue, 10, [big], runner_for)
        await asyncio.sleep(0.05)
        self.assertEqual(meter.now, 10)
        # The adapter lost capacity (timeouts on the Pi): the next status says 3.
        small = _pro_route(max_parallel=3)
        queue._select_gateway_route([small])
        phase["late"] = True
        more = await self.submit_many(queue, 12, [small], runner_for, start=10)
        await asyncio.sleep(0.05)
        self.assertEqual(meter.now, 10, "the ten that were running are not evicted")
        gate.set()
        await asyncio.wait_for(asyncio.gather(*first, *more), 30)
        self.assertEqual(queue.capacity_of(queue_module.gateway_resource(small)), 3)
        self.assertLessEqual(peak_after_shrink["value"], 10)
        # Once the first ten were done, no more than three ran together.
        late_meter = Meter()
        meter2 = late_meter

        def runner2(address, _route):
            async def run(_log):
                meter2.enter(address)
                await asyncio.sleep(0.01)
                meter2.leave(address)
                return {"ok": True}
            return run

        await asyncio.gather(*await self.submit_many(queue, 12, [small], runner2, start=40))
        self.assertEqual(late_meter.peak, 3)


class RouteChoiceTests(unittest.TestCase):
    def _busy(self, queue, resource, count):
        for index in range(count):
            queue._jobs.append(
                {
                    "id": f"{resource}-{index}", "resource": resource,
                    "transport_type": "gateway", "status": "writing",
                    "transfer_started_at": time.time(), "address": _mac(index),
                }
            )

    def test_a_pro_with_free_slots_beats_a_busy_stronger_esp(self):
        queue = _make_queue()
        esp, pro = _esp_route("esp", rssi=-45), _pro_route("pi", rssi=-65)
        self._busy(queue, queue_module.gateway_resource(esp), 1)
        self._busy(queue, queue_module.gateway_resource(pro), 7)
        self.assertEqual(queue._select_gateway_route([esp, pro])["id"], "pi")

    def test_the_stronger_signal_wins_while_both_have_room(self):
        queue = _make_queue()
        esp, pro = _esp_route("esp", rssi=-45), _pro_route("pi", rssi=-65)
        self.assertEqual(queue._select_gateway_route([pro, esp])["id"], "esp")

    def test_a_full_pro_is_not_free_and_the_shortest_line_is_chosen(self):
        queue = _make_queue()
        esp, pro = _esp_route("esp", rssi=-45), _pro_route("pi", rssi=-65, max_parallel=4)
        self._busy(queue, queue_module.gateway_resource(esp), 3)
        self._busy(queue, queue_module.gateway_resource(pro), 5)
        # 5 jobs on 4 slots is a shorter line (1.25 each) than 3 on 1 slot.
        self.assertEqual(queue._select_gateway_route([esp, pro])["id"], "pi")

    def test_too_weak_routes_are_still_refused(self):
        queue = _make_queue()
        weak = _pro_route("pi", rssi=-95)
        strong_esp = _esp_route("esp", rssi=-70)
        self.assertEqual(queue._select_gateway_route([weak, strong_esp])["id"], "esp")

    def test_a_gateway_in_backoff_is_only_used_when_nothing_else_will(self):
        queue = _make_queue()
        sick, healthy = _pro_route("sick", rssi=-40), _esp_route("ok", rssi=-70)
        queue._gateway_failure_at[queue_module.gateway_resource(sick)] = time.monotonic()
        queue._gateway_failure_streak[queue_module.gateway_resource(sick)] = 1
        self.assertEqual(queue._select_gateway_route([sick, healthy])["id"], "ok")
        self.assertEqual(queue._select_gateway_route([sick])["id"], "sick")

    def test_free_slots_counts_what_is_actually_claimed(self):
        queue = _make_queue()
        pro = _pro_route("pi", max_parallel=6)
        queue._select_gateway_route([pro])
        resource = queue_module.gateway_resource(pro)
        self._busy(queue, resource, 4)
        self.assertEqual(queue.free_slots(resource), 2)


if __name__ == "__main__":
    unittest.main()
