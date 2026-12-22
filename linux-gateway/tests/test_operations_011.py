"""0.1.1: stale BLE records, short retries, large displays, no starvation.

Reproduces what the real run showed (24 jobs, 15 retried, 2 failed, four
800x480 displays) against the simulators, and pins the fixes.
"""

from __future__ import annotations

import asyncio
import resource
import sys
import time
import tracemalloc
import types
import unittest
from unittest import mock

from dratek_gateway.config import Config
from dratek_gateway.errors import DeviceNotFound
from dratek_gateway.jobs import FAILED, SUCCEEDED

from .helpers import upload_request
from .simulator import FakeRadio, TempState, mac, make_config, make_service, payload_for, wait_until
from .test_radio import context, make_fake_bleak, make_radio, request

LARGE = 96000          # 800 x 480, two planes (419 blocks)
SMALL = 9472           # 296 x 128, two planes (40 blocks)


async def finish_all(service, ids, timeout=60.0):
    await wait_until(lambda: all(service.scheduler.jobs[i].status in (SUCCEEDED, FAILED) for i in ids), timeout)


class ConfigDefaults(unittest.TestCase):
    def test_defaults_and_env(self):
        cfg = Config.from_env({})
        self.assertEqual((cfg.max_attempts, cfg.defer_backoff, cfg.device_cache_max_age), (4, (5.0, 15.0, 30.0), 30.0))
        self.assertEqual((cfg.max_parallel_large, cfg.large_payload_bytes), (3, 40000))
        cfg = Config.from_env({
            "DRATEK_GATEWAY_DEFER_BACKOFF": "1, 2;3", "DRATEK_GATEWAY_MAX_ATTEMPTS": "6",
            "DRATEK_GATEWAY_MAX_PARALLEL_LARGE": "2", "DRATEK_GATEWAY_DEVICE_CACHE_MAX_AGE": "12",
        })
        self.assertEqual((cfg.defer_backoff, cfg.max_attempts, cfg.max_parallel_large, cfg.device_cache_max_age),
                         ((1.0, 2.0, 3.0), 6, 2, 12.0))
        junk = Config.from_env({"DRATEK_GATEWAY_DEFER_BACKOFF": "x,y", "DRATEK_GATEWAY_MAX_PARALLEL_LARGE": "99"})
        self.assertEqual(junk.defer_backoff, (5.0, 15.0, 30.0))
        self.assertEqual(junk.max_parallel_large, 10, "never above the total ceiling")


class StaleRecord(unittest.IsolatedAsyncioTestCase):
    async def test_failed_connect_drops_the_record_and_the_retry_scans_for_it(self):
        module, log = make_fake_bleak(dict, connect_error=TimeoutError("connect timed out"))
        radio = make_radio(module)
        await radio.scan(0.01)
        with self.assertRaises(Exception):
            await radio.send(request(), context()[0])
        self.assertNotIn("02:00:00:00:00:01", radio._devices)
        self.assertEqual(log.found, [])
        ctx, phases = context()
        with self.assertRaises(Exception):
            await radio.send(request(), ctx)
        self.assertEqual(log.found, ["02:00:00:00:00:01"], "second attempt refreshed the record first")
        self.assertIn("scanning", phases)

    async def test_not_found_forgets_the_record(self):
        module, log = make_fake_bleak(dict, known=())
        radio = make_radio(module)
        radio._devices["02:00:00:00:00:01"] = (object(), time.monotonic())
        radio._cfg.device_cache_max_age = 0.0     # stale at once -> scan -> not found
        with self.assertRaises(DeviceNotFound):
            await radio.send(request(), context()[0])
        self.assertNotIn("02:00:00:00:00:01", radio._devices)

    async def test_concurrent_refreshes_of_one_mac_share_one_scan_and_do_not_hold_the_connect_lock(self):
        module, log = make_fake_bleak(dict)
        radio = make_radio(module)
        gate = asyncio.Event()
        scanner = module.BleakScanner
        original = scanner.find_device_by_address
        locked_during_scan = []

        async def slow_find(address, timeout=None, adapter=None):
            locked_during_scan.append(radio._connect_lock.locked())
            await gate.wait()
            return await original(address, timeout, adapter)

        scanner.find_device_by_address = staticmethod(slow_find)
        tasks = [asyncio.create_task(radio._device_for("02:00:00:00:00:01")) for _ in range(5)]
        await asyncio.sleep(0.02)
        gate.set()
        devices = await asyncio.gather(*tasks)
        self.assertEqual(radio.refreshes, 1)
        self.assertEqual(len({id(d) for d in devices}), 1)
        self.assertEqual(locked_during_scan, [False])

    async def test_a_refresh_of_one_display_does_not_delay_another_connection(self):
        addresses = ["02:00:00:00:00:01", "02:00:00:00:00:02"]
        module, log = make_fake_bleak(dict, known=tuple(addresses))
        radio = make_radio(module)
        await radio.scan(0.01)
        radio._devices.pop(addresses[0])               # first display's record is gone
        gate = asyncio.Event()
        original = module.BleakScanner.find_device_by_address

        async def slow_find(address, timeout=None, adapter=None):
            await gate.wait()
            return await original(address, timeout, adapter)

        module.BleakScanner.find_device_by_address = staticmethod(slow_find)
        slow = asyncio.create_task(radio.send(request(addresses[0]), context()[0]))
        await asyncio.sleep(0.01)
        started = time.monotonic()
        await radio.send(request(addresses[1]), context()[0])   # connects while the scan is pending
        self.assertLess(time.monotonic() - started, 1.0)
        self.assertFalse(slow.done())
        gate.set()
        await slow


class RetryAndQueue(unittest.IsolatedAsyncioTestCase):
    async def test_unreachable_display_goes_to_the_back_and_does_not_block(self):
        with TempState() as state:
            radio = FakeRadio()
            radio.flaky[mac(1)] = 2
            service = await make_service(state, radio, defer_backoff=(0.05, 0.05, 0.05), max_attempts=4)
            try:
                for i in range(1, 6):
                    await service.api.handle(upload_request(mac(i), payload_for(i), job_id=f"j{i}"))
                await finish_all(service, [f"j{i}" for i in range(1, 6)])
                jobs = service.scheduler.jobs
                self.assertTrue(all(jobs[f"j{i}"].status == SUCCEEDED for i in range(1, 6)))
                self.assertEqual(jobs["j1"].attempts, 3)
                self.assertEqual(radio.connect_attempts[mac(1)], 3)
                order = list(service.scheduler.completed_order)
                self.assertEqual(order[-1], "j1", "the absent display finishes last, the others did not wait")
                self.assertGreater(jobs["j1"].seq, jobs["j5"].seq, "moved behind everything queued earlier")
            finally:
                await service.stop()

    async def test_capacity_freed_by_a_deferral_is_used_at_once(self):
        with TempState() as state:
            radio = FakeRadio(transfer_delay=0.05)
            for i in range(10):
                radio.absent[mac(i)] = 1               # ten absent displays fill all slots, fail at once
            service = await make_service(state, radio, defer_backoff=(2.0,), max_attempts=3, batch_window=0.0)
            try:
                for i in range(10):
                    await service.api.handle(upload_request(mac(i), payload_for(i), job_id=f"a{i}"))
                for i in range(10, 20):
                    await service.api.handle(upload_request(mac(i), payload_for(i), job_id=f"b{i}"))
                started = time.monotonic()
                await finish_all(service, [f"b{i}" for i in range(10, 20)], timeout=1.9)
                self.assertLess(time.monotonic() - started, 1.9, "healthy displays never waited out the 2 s backoff")
            finally:
                await service.stop()


class LargeDisplays(unittest.IsolatedAsyncioTestCase):
    async def test_four_large_and_twenty_small_respect_the_large_limit_and_nobody_starves(self):
        tracemalloc.start()
        rss_before = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
        with TempState() as state:
            radio = FakeRadio(transfer_delay=0.5)
            for i in range(4, 8):                      # some of the large ones flake
                radio.flaky[mac(i)] = 1
            service = await make_service(state, radio, max_pending=40, defer_backoff=(0.05, 0.1, 0.2), max_attempts=4)
            try:
                started = time.perf_counter()
                seen = {"large": 0, "waiting": 0, "mixed": False}

                async def monitor():
                    while True:
                        c = service.scheduler.counts()
                        seen["large"] = max(seen["large"], c["active_large"])
                        seen["waiting"] = max(seen["waiting"], sum(
                            1 for j in service.scheduler.jobs.values() if j.phase == "waiting_large"))
                        if c["active_large"] and c["active_transfers"] > c["active_large"]:
                            seen["mixed"] = True
                        await asyncio.sleep(0.005)

                watcher = asyncio.create_task(monitor())
                ids = []
                for i in range(4):                     # large first: they must not block the small ones
                    ids.append(f"L{i}")
                    await service.api.handle(upload_request(mac(100 + i), payload_for(i, LARGE), job_id=f"L{i}"))
                for i in range(20):
                    ids.append(f"S{i}")
                    await service.api.handle(upload_request(mac(i), payload_for(i, SMALL), job_id=f"S{i}"))
                await finish_all(service, ids)
                elapsed = time.perf_counter() - started
                watcher.cancel()
                self.assertEqual(seen["large"], 3)
                self.assertEqual(seen["waiting"], 1, "the fourth large display waited without a slot")
                self.assertTrue(seen["mixed"], "small displays ran beside the large ones")
                jobs = service.scheduler.jobs
                self.assertTrue(all(jobs[i].status == SUCCEEDED for i in ids), [(i, jobs[i].status, jobs[i].error) for i in ids])
                self.assertLessEqual(radio.max_large_concurrent, 3)
                self.assertLessEqual(radio.max_concurrent, 10)
                self.assertGreaterEqual(radio.max_concurrent, 6)
                self.assertEqual(service.scheduler.counts()["active_transfers"], 0)
                self.assertLess(elapsed, 15)
                rss = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
                heap = tracemalloc.get_traced_memory()[1] / 2**20
                print(f"\n[simulation 0.1.1] 4 large + 20 small: {elapsed:.2f} s wall, "
                      f"peak large {radio.max_large_concurrent}, peak total {radio.max_concurrent}, "
                      f"heap {heap:.1f} MiB, RSS +{(rss - rss_before) // 1024} MiB")
            finally:
                await service.stop()
                tracemalloc.stop()

    async def test_status_exposes_the_new_fields_and_old_ones_stay(self):
        with TempState() as state:
            service = await make_service(state)
            try:
                status = service.api._full_status()
                self.assertEqual(status["max_parallel_large"], 3)
                self.assertIn("active_large", status)
                for key in ("max_parallel", "current_capacity", "queued", "deferred", "adapters"):
                    self.assertIn(key, status)
                self.assertEqual(status["max_parallel"], 10)
            finally:
                await service.stop()

    async def test_large_limit_is_part_of_the_total_not_on_top_of_it(self):
        with TempState() as state:
            radio = FakeRadio(transfer_delay=0.1)
            service = await make_service(state, radio, max_parallel=4, max_parallel_large=3)
            try:
                ids = [f"L{i}" for i in range(8)]
                for i, job_id in enumerate(ids):
                    await service.api.handle(upload_request(mac(i), payload_for(i, LARGE), job_id=job_id))
                await finish_all(service, ids)
                self.assertLessEqual(radio.max_concurrent, 4)
                self.assertLessEqual(radio.max_large_concurrent, 3)
            finally:
                await service.stop()


if __name__ == "__main__":
    unittest.main()
