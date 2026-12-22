"""Queue, parallelism, persistence and failure handling against the simulator."""

from __future__ import annotations

import asyncio
import json
import resource
import shutil
import time
import tracemalloc
import unittest

from dratek_gateway.errors import ApiError
from dratek_gateway.jobs import FAILED, QUEUED, SUCCEEDED

from .helpers import get_request, submit_many, upload_request, upload_with_retry
from .simulator import FakeRadio, TempState, mac, make_service, payload_for, wait_until


async def finish_all(service, ids, timeout=60.0):
    await wait_until(lambda: all(service.scheduler.jobs[i].status in (SUCCEEDED, FAILED) for i in ids), timeout)


class ThreeHundredRequests(unittest.IsolatedAsyncioTestCase):
    async def test_300_requests_respect_ceiling_without_starvation(self):
        tracemalloc.start()
        rss_before = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
        with TempState() as state:
            radio = FakeRadio(hw_limit=10, transfer_delay=0.1)
            service = await make_service(state, radio, max_pending=40)
            try:
                started = time.perf_counter()
                requests = [upload_request(mac(i), payload_for(i), job_id=f"job{i:04d}") for i in range(300)]
                responses = await submit_many(service.api, requests, workers=8)
                self.assertTrue(all(r.status == 202 for r in responses))
                ids = [r.body["job_id"] for r in responses]
                self.assertLessEqual(service.scheduler.pending, 40)
                await finish_all(service, ids)
                elapsed = time.perf_counter() - started
                jobs = service.scheduler.jobs
                self.assertEqual(sum(jobs[i].status == SUCCEEDED for i in ids), 300)
                self.assertEqual(len(radio.writes), 300)
                self.assertEqual(len({a for a, _ in radio.writes}), 300)
                # Ceiling: never more than ten connections, and ten were reached.
                self.assertLessEqual(radio.max_concurrent, 10)
                self.assertEqual(service.scheduler.peak_active, 10)
                self.assertEqual(radio.max_per_address, 1)
                # Every display got exactly its own bytes.
                expected = {mac(i): payload_for(i) for i in range(300)}
                self.assertTrue(all(expected[a] == p for a, p in radio.writes))
                # No starvation: nothing was deferred, so start order is arrival order.
                # (Eight callers race each other to be accepted, so compare with
                # acceptance order, which is the seq the gateway assigned.)
                seqs = [jobs[i].seq for i in service.scheduler.start_order]
                self.assertEqual(seqs, sorted(seqs))
                wait_ranks = [jobs[i].seq - n for n, i in enumerate(service.scheduler.start_order)]
                self.assertEqual(max(wait_ranks), 0)
                # Everything is released again.
                self.assertEqual(service.scheduler.counts()["active_transfers"], 0)
                self.assertEqual(radio.connections, set())
            finally:
                await service.stop()
        _, peak = tracemalloc.get_traced_memory()
        tracemalloc.stop()
        rss_after = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
        print(
            f"\n[simulation] 300 jobs, ceiling 10: {elapsed:.2f} s wall, "
            f"peak Python heap {peak / 1024 / 1024:.1f} MiB (tracemalloc), "
            f"max RSS {rss_after / 1024:.0f} MiB (was {rss_before / 1024:.0f} MiB before the test)"
        )

    async def test_ten_jobs_can_be_handed_over_before_the_first_finishes(self):
        with TempState() as state:
            radio = FakeRadio()
            radio.hold = {mac(i): asyncio.Event() for i in range(12)}
            service = await make_service(state, radio)
            try:
                for index in range(12):
                    response = await service.api.handle(upload_request(mac(index), payload_for(index), job_id=f"j{index}"))
                    self.assertEqual(response.status, 202)
                await wait_until(lambda: len(radio.sent_requests) == 10)
                counts = service.scheduler.counts()
                self.assertEqual(counts["active_transfers"], 10)
                self.assertEqual(counts["queued"], 2)
                self.assertEqual(counts["transferring"], 10)
                status = (await service.api.handle(get_request("/api/status", self._token(service)))).body
                self.assertEqual((status["max_parallel"], status["active_transfers"], status["queued"]), (10, 10, 2))
                for event in radio.hold.values():
                    event.set()
                await finish_all(service, [f"j{i}" for i in range(12)])
                self.assertEqual(radio.max_concurrent, 10)
            finally:
                await service.stop()

    @staticmethod
    def _token(service):
        return service.tokens.read_token()

    async def test_ceiling_cannot_be_configured_above_ten(self):
        with TempState() as state:
            service = await make_service(state, FakeRadio(), max_parallel=64)
            try:
                self.assertEqual(service.scheduler.capacity.current, 10)
            finally:
                await service.stop()

    async def test_single_label_is_sent_on_its_own_within_the_batch_window(self):
        with TempState() as state:
            radio = FakeRadio()
            service = await make_service(state, radio, batch_window=0.2)
            try:
                started = time.perf_counter()
                await service.api.handle(upload_request(mac(1), payload_for(1), job_id="solo"))
                await finish_all(service, ["solo"])
                self.assertLess(time.perf_counter() - started, 1.5)
                self.assertEqual(len(radio.writes), 1)
            finally:
                await service.stop()

    async def test_duplicate_mac_is_serialised_and_both_jobs_run_in_order(self):
        with TempState() as state:
            radio = FakeRadio(transfer_delay=0.25)
            service = await make_service(state, radio)
            try:
                for index, job_id in enumerate(["first", "second", "third"]):
                    await service.api.handle(upload_request(mac(7), payload_for(index), job_id=job_id))
                for index in range(20, 26):
                    await service.api.handle(upload_request(mac(index), payload_for(index), job_id=f"other{index}"))
                await finish_all(service, ["first", "second", "third"] + [f"other{i}" for i in range(20, 26)])
                self.assertEqual(radio.max_per_address, 1)
                same = [p for a, p in radio.writes if a == mac(7)]
                self.assertEqual(same, [payload_for(0), payload_for(1), payload_for(2)])
                # The others did not wait for the third write to the same display.
                self.assertEqual(radio.max_concurrent, 7)
            finally:
                await service.stop()


class FailureHandling(unittest.IsolatedAsyncioTestCase):
    async def test_lost_http_answer_resubmission_gives_the_same_job(self):
        with TempState() as state:
            radio = FakeRadio()
            service = await make_service(state, radio)
            try:
                request = upload_request(mac(5), payload_for(5), job_id="lost-answer")
                first = await service.api.handle(request)
                again = await service.api.handle(request)     # the 202 never arrived, caller repeats
                self.assertEqual(first.body["job_id"], again.body["job_id"])
                self.assertTrue(again.body["duplicate"])
                await finish_all(service, ["lost-answer"])
                after = await service.api.handle(request)      # even after it finished
                self.assertEqual(after.status, 202)
                self.assertTrue(after.body["duplicate"])
                self.assertEqual(len(radio.writes), 1)
                changed = upload_request(mac(5), payload_for(6), job_id="lost-answer")
                conflict = await service.api.handle(changed)
                self.assertEqual((conflict.status, conflict.body["error"]), (409, "job_id_conflict"))
            finally:
                await service.stop()

    async def test_absent_display_is_deferred_then_succeeds_and_does_not_block_others(self):
        with TempState() as state:
            radio = FakeRadio()
            radio.absent[mac(1)] = 1          # misses the first attempt only
            service = await make_service(state, radio)
            try:
                for index in range(1, 9):
                    await service.api.handle(upload_request(mac(index), payload_for(index), job_id=f"j{index}"))
                await finish_all(service, [f"j{i}" for i in range(1, 9)])
                jobs = service.scheduler.jobs
                self.assertTrue(all(jobs[f"j{i}"].status == SUCCEEDED for i in range(1, 9)))
                self.assertEqual(jobs["j1"].attempts, 2)
                self.assertEqual(radio.connect_attempts[mac(1)], 2)
                self.assertTrue(any("not reachable" in line for line in jobs["j1"].log))
            finally:
                await service.stop()

    async def test_display_that_never_answers_fails_after_bounded_attempts(self):
        with TempState() as state:
            radio = FakeRadio()
            radio.absent[mac(9)] = None
            service = await make_service(state, radio, max_attempts=3)
            try:
                ids = ["gone"] + [f"ok{i}" for i in range(12)]
                await service.api.handle(upload_request(mac(9), payload_for(9), job_id="gone"))
                for i in range(12):
                    await service.api.handle(upload_request(mac(100 + i), payload_for(i), job_id=f"ok{i}"))
                await finish_all(service, ids)
                gone = service.scheduler.jobs["gone"]
                self.assertEqual((gone.status, gone.error), (FAILED, "display_unreachable"))
                self.assertEqual(radio.connect_attempts[mac(9)], 3)
                self.assertTrue(all(service.scheduler.jobs[f"ok{i}"].status == SUCCEEDED for i in range(12)))
            finally:
                await service.stop()

    async def test_transfer_failure_is_reported_without_touching_other_jobs(self):
        with TempState() as state:
            radio = FakeRadio()
            radio.fail_write.add(mac(3))
            service = await make_service(state, radio)
            try:
                for index in (1, 2, 3, 4):
                    await service.api.handle(upload_request(mac(index), payload_for(index), job_id=f"j{index}"))
                await finish_all(service, ["j1", "j2", "j3", "j4"])
                jobs = service.scheduler.jobs
                self.assertEqual((jobs["j3"].status, jobs["j3"].error), (FAILED, "ble_transfer_failed"))
                self.assertEqual([jobs[f"j{i}"].status for i in (1, 2, 4)], [SUCCEEDED] * 3)
                token = service.tokens.read_token()
                body = (await service.api.handle(get_request("/api/transfer/status", token, id="j3"))).body
                self.assertEqual((body["status"], body["ok"], body["error"]), ("failed", False, "ble_transfer_failed"))
            finally:
                await service.stop()

    async def test_adapter_outage_requeues_and_capacity_returns_gradually(self):
        with TempState() as state:
            radio = FakeRadio(transfer_delay=0.2)
            service = await make_service(state, radio, recover_after=0.15)
            try:
                ids = [f"j{i}" for i in range(14)]
                for index, job_id in enumerate(ids):
                    await service.api.handle(upload_request(mac(index), payload_for(index), job_id=job_id))
                await wait_until(lambda: service.scheduler.counts()["transferring"] >= 3)
                radio.powered = False                       # adapter disappears mid-transfer
                await wait_until(lambda: service.scheduler.capacity.current == 0)
                token = service.tokens.read_token()
                status = (await service.api.handle(get_request("/api/status", token))).body
                self.assertEqual(status["radio_state"], "unavailable")
                self.assertFalse(status["adapters"][0]["powered"])
                self.assertEqual(status["adapters"][0]["capacity"], 0)
                await asyncio.sleep(0.3)
                # Nobody was failed because of the outage.
                self.assertFalse(any(service.scheduler.jobs[i].status == FAILED for i in ids))
                radio.powered = True
                await wait_until(lambda: service.scheduler.capacity.current >= 1)
                await finish_all(service, ids)
                self.assertEqual(sum(service.scheduler.jobs[i].status == SUCCEEDED for i in ids), 14)
                history = [value for _, value in service.scheduler.capacity.history]
                self.assertIn(0, history)
                # Came back from the floor step by step, not straight to ten.
                after_zero = history[history.index(0) + 1:]
                self.assertEqual(after_zero[0], 1)
            finally:
                await service.stop()

    async def test_capacity_shrinks_at_runtime_and_grows_back(self):
        with TempState() as state:
            radio = FakeRadio(transfer_delay=0.12)
            service = await make_service(state, radio, recover_after=0.08, max_attempts=3, defer_backoff=(0.02, 0.05))
            try:
                ids = []
                async def feed(start, count):
                    requests = [upload_request(mac(i), payload_for(i), job_id=f"c{i}") for i in range(start, start + count)]
                    await submit_many(service.api, requests, workers=8)
                    ids.extend(r.query["id"] for r in requests)
                await feed(0, 30)
                radio.hw_limit = 6                           # the adapter can suddenly hold fewer
                await feed(30, 90)
                await finish_all(service, ids)
                jobs = service.scheduler.jobs
                self.assertEqual([jobs[i].status for i in ids].count(SUCCEEDED), 120, [jobs[i].error for i in ids if jobs[i].status == FAILED])
                capacity = service.scheduler.capacity
                self.assertGreaterEqual(capacity.reductions, 1)
                self.assertLess(min(v for _, v in capacity.history), 10)
                # Running transfers were never cancelled to shrink: every job succeeded in one go.
                radio.hw_limit = 10
                index = 1000
                for _ in range(60):
                    if capacity.current == capacity.ceiling:
                        break
                    await feed(index, 6)
                    index += 6
                    await finish_all(service, ids)
                self.assertEqual(capacity.current, capacity.ceiling)
            finally:
                await service.stop()


class CancelAndRestart(unittest.IsolatedAsyncioTestCase):
    async def test_cancel_one_running_and_one_queued_job_leaves_the_rest_alone(self):
        with TempState() as state:
            radio = FakeRadio()
            radio.hold = {mac(i): asyncio.Event() for i in range(12)}
            service = await make_service(state, radio)
            token = service.tokens.read_token()
            try:
                for index in range(12):
                    await service.api.handle(upload_request(mac(index), payload_for(index), job_id=f"j{index}"))
                await wait_until(lambda: len(radio.sent_requests) == 10)
                running = await service.api.handle(get_request("/api/transfer/cancel", token, id="j3"))
                self.assertEqual(running.body["status"], "cancelling")
                queued = await service.api.handle(get_request("/api/transfer/cancel", token, id="j11"))
                self.assertEqual(queued.body["status"], "cancelled")
                await wait_until(lambda: service.scheduler.jobs["j3"].status == FAILED)
                self.assertEqual(service.scheduler.jobs["j3"].error, "transfer_cancelled")
                self.assertIn(mac(3), radio.disconnects)              # the connection was released
                for event in radio.hold.values():
                    event.set()
                rest = [f"j{i}" for i in range(11) if i != 3]
                await finish_all(service, rest)
                self.assertTrue(all(service.scheduler.jobs[i].status == SUCCEEDED for i in rest))
                self.assertEqual(service.scheduler.jobs["j11"].error, "transfer_cancelled")
                self.assertNotIn(mac(11), [a for a, _ in radio.writes])
                again = await service.api.handle(get_request("/api/transfer/cancel", token, id="j3"))
                self.assertTrue(again.body["already_finished"])
                unknown = await service.api.handle(get_request("/api/transfer/cancel", token, id="nope"))
                self.assertEqual(unknown.status, 404)
            finally:
                await service.stop()

    async def test_restart_restores_queue_and_does_not_repeat_unknown_writes(self):
        with TempState() as state, TempState() as snapshot:
            radio = FakeRadio()
            radio.hold = {mac(i): asyncio.Event() for i in range(10)}
            first = await make_service(state, radio, max_pending=40)
            try:
                for index in range(15):
                    await first.api.handle(upload_request(mac(index), payload_for(index), job_id=f"r{index}"))
                await wait_until(lambda: len(radio.sent_requests) == 10)
                await first.scheduler._persist()
                # Power cut: what is on disk right now is all a restart gets.
                crashed = snapshot / "state"
                shutil.copytree(state, crashed)
            finally:
                for event in radio.hold.values():
                    event.set()
                await first.stop()

            radio2 = FakeRadio()
            second = await make_service(crashed, radio2, max_pending=40)
            try:
                jobs = second.scheduler.jobs
                lost = [f"r{i}" for i in range(10)]
                waiting = [f"r{i}" for i in range(10, 15)]
                for job_id in lost:
                    self.assertEqual((jobs[job_id].status, jobs[job_id].error), (FAILED, "gateway_transfer_lost_after_restart"))
                await finish_all(second, waiting)
                self.assertTrue(all(jobs[i].status == SUCCEEDED and jobs[i].restored for i in waiting))
                # Only the five that had not started were written; nothing was repeated blindly.
                self.assertEqual(sorted(a for a, _ in radio2.writes), sorted(mac(i) for i in range(10, 15)))
                # Identity of jobs and of the gateway survived.
                token = second.tokens.read_token()
                body = (await second.api.handle(get_request("/api/transfer/status", token, id="r4"))).body
                self.assertEqual(body["error"], "gateway_transfer_lost_after_restart")
                body = (await second.api.handle(get_request("/api/transfer/status", token, id="r12"))).body
                self.assertEqual(body["status"], "succeeded")
                again = await second.api.handle(upload_request(mac(12), payload_for(12), job_id="r12"))
                self.assertTrue(again.body["duplicate"])
            finally:
                await second.stop()

    async def test_gateway_id_and_token_survive_restart(self):
        with TempState() as state:
            one = await make_service(state, FakeRadio())
            gateway_id, token = one.gateway_id, one.tokens.read_token()
            await one.stop()
            two = await make_service(state, FakeRadio())
            try:
                self.assertEqual((two.gateway_id, two.tokens.read_token()), (gateway_id, token))
            finally:
                await two.stop()

    async def test_state_file_never_contains_the_token(self):
        with TempState() as state:
            service = await make_service(state, FakeRadio())
            try:
                await service.api.handle(upload_request(mac(1), payload_for(1), job_id="x1"))
                await finish_all(service, ["x1"])
                token = service.tokens.read_token()
                blob = (state / "jobs.json").read_text()
                json.loads(blob)
                self.assertNotIn(token, blob)
            finally:
                await service.stop()

    async def test_queue_full_answers_busy_and_stays_bounded(self):
        with TempState() as state:
            radio = FakeRadio()
            radio.hold = {mac(i): asyncio.Event() for i in range(60)}
            service = await make_service(state, radio, max_pending=12)
            try:
                statuses = []
                for index in range(20):
                    response = await service.api.handle(upload_request(mac(index), payload_for(index), job_id=f"q{index}"))
                    statuses.append(response.status)
                self.assertEqual(statuses.count(202), 12)
                self.assertEqual(statuses.count(409), 8)
                self.assertEqual(service.scheduler.pending, 12)
            finally:
                for event in radio.hold.values():
                    event.set()
                await service.stop()


if __name__ == "__main__":
    unittest.main()
