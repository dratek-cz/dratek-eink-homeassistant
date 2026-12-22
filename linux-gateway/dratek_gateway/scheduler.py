"""Bounded job queue with controlled parallelism.

Home Assistant keeps the one big queue. This scheduler accepts a limited number
of jobs, starts at most ``capacity`` connections at a time, keeps one lock per
display address and persists every accepted job so that a restart neither loses
nor blindly repeats a write.

Nothing here imports Bluetooth, HTTP or mDNS code; it talks to a ``Radio``.
"""

from __future__ import annotations

import asyncio
import bisect
import logging
import time
from collections import deque
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from typing import Protocol

from .capacity import CapacityController
from .config import Config
from .errors import (
    AdapterUnavailable,
    ApiError,
    ConnectTimeout,
    DeviceNotFound,
    QueueFull,
    TransferFailed,
)
from .jobs import CANCELLING, FAILED, QUEUED, RUNNING, SUCCEEDED, TERMINAL, Job, JobStore
from .quicklz import needs_vendor_framing

_LOGGER = logging.getLogger(__name__)

MAX_CAPACITY_REFUNDS = 3
DEFAULT_SOFTWARE_VERSION = 0x81  # streaming mode, as the integration defaults


@dataclass(slots=True)
class TransferRequest:
    address: str
    payload: bytes
    sdk_type: int
    raw_type: int | None
    vendor_framed: bool
    software_version: int
    partial: tuple[int, int, int, int, int] | None = None


@dataclass(slots=True)
class RadioContext:
    report: Callable[[str, int, int], None]      # phase, blocks done, total blocks
    log: Callable[[str], None]
    checkpoint: Callable[[], Awaitable[None]]    # await before the first write to the display
    on_connected: Callable[[], None]             # connection established (capacity feedback)


class Radio(Protocol):
    async def send(self, request: TransferRequest, ctx: RadioContext) -> None: ...
    def adapters(self) -> list[dict]: ...
    async def scan(self, seconds: float) -> list[dict]: ...


class Scheduler:
    def __init__(
        self,
        cfg: Config,
        radio: Radio,
        store: JobStore,
        lookup: Callable[[str], dict | None] | None = None,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self.cfg = cfg
        self.radio = radio
        self.store = store
        self._lookup = lookup or (lambda address: None)
        self._clock = clock
        self.capacity = CapacityController(
            cfg.max_parallel, cfg.min_parallel,
            recover_after=cfg.recover_after, cooldown=cfg.shrink_cooldown,
        )
        self.jobs: dict[str, Job] = {}
        self._queued: list[Job] = []
        self._active: dict[str, Job] = {}
        self._active_macs: set[str] = set()
        self._tasks: dict[str, asyncio.Task] = {}
        self._wake = asyncio.Event()
        self._loop_task: asyncio.Task | None = None
        self._stopping = False
        self._next_seq = 0
        self._gen = 0
        self._saved_gen = 0
        self._persist_lock = asyncio.Lock()
        self._bg: set[asyncio.Task] = set()
        self.peak_active = 0
        self.completed_order: deque[str] = deque(maxlen=2000)
        self.start_order: deque[str] = deque(maxlen=2000)
        self.last_error = ""

    # ------------------------------------------------------------------ life cycle
    async def start(self) -> None:
        await self._restore()
        self._loop_task = asyncio.create_task(self._dispatch_loop(), name="dratek-dispatch")

    async def stop(self) -> None:
        self._stopping = True
        self._wake.set()
        if self._loop_task:
            self._loop_task.cancel()
            await asyncio.gather(self._loop_task, return_exceptions=True)
        for task in list(self._tasks.values()):
            task.cancel()
        await asyncio.gather(*self._tasks.values(), *self._bg, return_exceptions=True)
        await self._persist()

    # ------------------------------------------------------------------ restore
    async def _restore(self) -> None:
        records, next_seq = await asyncio.to_thread(self.store.load_jobs)
        self._next_seq = next_seq
        now = self._clock()
        for rec in records:
            try:
                job = Job.from_record(rec)
            except (KeyError, TypeError, ValueError):
                continue
            self._next_seq = max(self._next_seq, job.seq + 1)
            if job.status in TERMINAL:
                self.jobs[job.id] = job
                continue
            payload = await asyncio.to_thread(self.store.load_payload, job.id)
            if payload is None or len(payload) != job.size:
                self._fail_now(job, "gateway_transfer_lost_after_restart", "Payload was not found after restart.")
                self.jobs[job.id] = job
                continue
            if job.status in (RUNNING, CANCELLING) and job.phase in ("writing", "transferring", "completing"):
                # The display may have received part of the image or all of it.
                # Nothing on this side can tell, so do not repeat it silently:
                # report the loss and let Home Assistant decide.
                self._fail_now(
                    job, "gateway_transfer_lost_after_restart",
                    "Gateway restarted while the image was being written; the display state is unknown.",
                )
                self.jobs[job.id] = job
                await asyncio.to_thread(self.store.delete_payload, job.id)
                continue
            # Nothing had been written to the display yet: safe to queue again.
            job.payload = payload
            job.status = QUEUED
            job.phase = "queued"
            job.cancel_requested = False
            job.ready_mono = now
            job.not_before = 0.0
            job.add_log("Restored after restart; no data had been written yet.")
            self.jobs[job.id] = job
            bisect.insort(self._queued, job, key=lambda j: j.seq)
        for orphan in await asyncio.to_thread(self.store.orphan_payloads, set(self.jobs)):
            await asyncio.to_thread(self.store.delete_payload, orphan)
        await self._persist()

    def _fail_now(self, job: Job, error: str, line: str = "") -> None:
        job.status = FAILED
        job.error = error
        job.phase = "failed"
        job.finished_at = job.updated_at = time.time()
        job.payload = None
        job.cancel_requested = False
        if line:
            job.add_log(line)

    # ------------------------------------------------------------------ persistence
    async def _persist(self) -> None:
        self._gen += 1
        mine = self._gen
        async with self._persist_lock:
            if self._saved_gen >= mine:
                return  # a save that started after our change already covered it
            covered = self._gen
            records = [j.to_record() for j in sorted(self.jobs.values(), key=lambda j: j.seq)]
            await asyncio.shield(asyncio.to_thread(self.store.save_jobs, records, self._next_seq))
            self._saved_gen = covered

    def _persist_soon(self) -> None:
        task = asyncio.create_task(self._persist())
        self._bg.add(task)
        task.add_done_callback(self._bg.discard)

    # ------------------------------------------------------------------ submit / query
    @property
    def pending(self) -> int:
        return len(self._queued) + len(self._active)

    async def submit(
        self,
        *,
        job_id: str,
        address: str,
        payload: bytes,
        digest: str,
        sdk_type: int | None,
        raw_type: int | None,
        vendor_framed: bool | None,
        software_version: int,
        partial: tuple[int, int, int, int, int] | None,
    ) -> tuple[Job, bool]:
        existing = self.jobs.get(job_id)
        if existing is not None:
            if existing.digest != digest:
                raise ApiError(409, "job_id_conflict", "This id was already used for different content.")
            return existing, False
        if self.pending >= self.cfg.max_pending:
            raise QueueFull()
        job = Job(
            id=job_id, address=address, digest=digest, size=len(payload), sdk_type=sdk_type,
            raw_type=raw_type, vendor_framed=vendor_framed, software_version=software_version,
            partial=partial, seq=self._next_seq,
        )
        self._next_seq += 1
        job.payload = payload
        job.ready_mono = self._clock()
        job.add_log(f"Accepted {len(payload)} bytes for {address}.")
        # Visible to a repeated request at once; durable before we answer.
        self.jobs[job_id] = job
        bisect.insort(self._queued, job, key=lambda j: j.seq)
        try:
            await asyncio.to_thread(self.store.save_payload, job_id, payload)
            await self._persist()
        except OSError as exc:
            self._drop(job)
            raise ApiError(500, "state_storage_failed", f"Could not store the job: {exc.strerror or exc}") from exc
        self._wake.set()
        return job, True

    def _drop(self, job: Job) -> None:
        self.jobs.pop(job.id, None)
        if job in self._queued:
            self._queued.remove(job)

    def get(self, job_id: str) -> Job | None:
        return self.jobs.get(job_id)

    def queue_position(self, job: Job) -> int | None:
        if job.status != QUEUED or job not in self._queued:
            return None
        return self._queued.index(job) + 1

    def counts(self) -> dict[str, int]:
        now = self._clock()
        active = list(self._active.values())
        transferring = sum(1 for j in active if j.phase in ("writing", "transferring", "completing"))
        deferred = sum(1 for j in self._queued if j.not_before > now)
        return {
            "active_transfers": len(active),
            "transferring": transferring,
            "connecting": len(active) - transferring,
            "queued": len(self._queued),
            "deferred": deferred,
            "pending": len(active) + len(self._queued),
            "active_large": sum(1 for j in active if self.is_large(j)),
            "queued_large": sum(1 for j in self._queued if self.is_large(j)),
        }

    # ------------------------------------------------------------------ cancel
    async def cancel(self, job_id: str) -> tuple[Job | None, str]:
        job = self.jobs.get(job_id)
        if job is None:
            return None, "not_found"
        if job.status in TERMINAL:
            return job, "already_finished"
        if job in self._queued:
            self._queued.remove(job)
            job.cancel_requested = True
            self._fail_now(job, "transfer_cancelled", "Queued transfer cancelled before Bluetooth started.")
            job.phase = "cancelled_before_start"
            await asyncio.to_thread(self.store.delete_payload, job.id)
            await self._persist()
            self._wake.set()
            return job, "cancelled"
        task = self._tasks.get(job_id)
        job.cancel_requested = True
        job.status = CANCELLING
        job.add_log("Cancellation requested; releasing the Bluetooth connection.")
        if task:
            task.cancel()
        return job, "cancelling"

    # ------------------------------------------------------------------ dispatch
    async def _dispatch_loop(self) -> None:
        while not self._stopping:
            self._wake.clear()
            try:
                delay = self._dispatch_once()
            except Exception:  # never let a bug stop the queue
                _LOGGER.exception("dispatch failed")
                delay = 1.0
            try:
                await asyncio.wait_for(self._wake.wait(), timeout=max(0.01, delay))
            except TimeoutError:
                pass

    def _radio_available(self) -> bool:
        adapters = self.radio.adapters()
        return any(a.get("powered") for a in adapters) if adapters else False

    def _dispatch_once(self) -> float:
        now = self._clock()
        self.capacity.set_radio_available(self._radio_available(), now)
        self.capacity.tick(now)
        next_wake = 1.0
        grow_in = self.capacity.next_tick_in(now)
        if grow_in is not None:
            next_wake = min(next_wake, grow_in + 0.01)
        self._expire_queued()

        free = self.capacity.current - len(self._active)
        eligible: list[Job] = []
        macs = set(self._active_macs)
        large_room = self.cfg.max_parallel_large - self._active_large()
        for job in self._queued:
            if job.not_before > now:
                next_wake = min(next_wake, job.not_before - now)
                continue
            if job.address in macs:
                continue
            if self.is_large(job):
                # Large displays have their own, smaller limit. A large job that
                # has to wait neither takes a slot nor blocks the small ones
                # behind it (and does not reserve its MAC either).
                if large_room <= 0:
                    if job.phase == "queued":
                        job.phase = "waiting_large"
                    continue
                large_room -= 1
            macs.add(job.address)
            eligible.append(job)
        if free <= 0 or not eligible:
            return next_wake
        if not self._active:
            # Idle: give a burst a moment to arrive so it connects as a group.
            # Never longer than batch_window, and a single job just goes.
            waited = now - min(job.ready_mono for job in eligible)
            if len(eligible) < free and waited < self.cfg.batch_window:
                return min(next_wake, self.cfg.batch_window - waited)
        for job in eligible[:free]:
            self._start(job)
        return next_wake

    def is_large(self, job: Job) -> bool:
        return job.size >= self.cfg.large_payload_bytes

    def _active_large(self) -> int:
        return sum(1 for j in self._active.values() if self.is_large(j))

    def _expire_queued(self) -> None:
        wall = time.time()
        expired = [j for j in self._queued if wall - j.created_at > self.cfg.queue_max_age]
        for job in expired:
            self._queued.remove(job)
            error = "radio_unavailable" if self.capacity.ceiling == 0 else "queue_timeout"
            self._fail_now(job, error, "Job waited too long in the gateway queue.")
            self._release_payload(job)
        if expired:
            self._persist_soon()

    def _release_payload(self, job: Job) -> None:
        job.payload = None
        task = asyncio.create_task(asyncio.to_thread(self.store.delete_payload, job.id))
        self._bg.add(task)
        task.add_done_callback(self._bg.discard)

    def _start(self, job: Job) -> None:
        self._queued.remove(job)
        self._active[job.id] = job
        self._active_macs.add(job.address)
        self.peak_active = max(self.peak_active, len(self._active))
        self.start_order.append(job.id)
        job.status = RUNNING
        job.phase = "connecting"
        job.attempts += 1
        job.started_at = job.started_at or time.time()
        job.updated_at = time.time()
        job.last_block = job.total_blocks = 0
        task = asyncio.create_task(self._run(job), name=f"dratek-job-{job.id}")
        self._tasks[job.id] = task

    # ------------------------------------------------------------------ one job
    def _resolve(self, job: Job) -> TransferRequest:
        entry = self._lookup(job.address) or {}
        sdk = job.sdk_type
        raw = job.raw_type
        if raw is None:
            raw = entry.get("raw_type")
        if sdk is None:
            sdk = entry.get("sdk_type")
        if sdk is None:
            job.add_log("SDK type unknown for this display; using generic flow control.")
            sdk = 0
        elif entry.get("sdk_type") is not None and int(entry["sdk_type"]) != int(sdk):
            job.add_log(
                f"Warning: request says SDK type {sdk}, the last scan saw {entry['sdk_type']}. "
                "Using the request."
            )
        framed = job.vendor_framed
        if framed is None:
            framed = needs_vendor_framing(raw) if raw is not None else False
            job.add_log(
                "Framing taken from the advertised type." if raw is not None
                else "Advertised type unknown; payload treated as not vendor-framed."
            )
        sw = job.software_version or entry.get("sw") or DEFAULT_SOFTWARE_VERSION
        return TransferRequest(
            address=job.address, payload=job.payload or b"", sdk_type=int(sdk),
            raw_type=raw, vendor_framed=bool(framed), software_version=int(sw), partial=job.partial,
        )

    async def _run(self, job: Job) -> None:
        outcome = "failed"
        error = "ble_transfer_failed"
        detail = ""
        connected_reported = False

        def report(phase: str, last: int, total: int) -> None:
            job.phase = phase
            job.last_block = last
            job.total_blocks = total or job.total_blocks
            job.updated_at = time.time()

        def log(line: str) -> None:
            job.add_log(line)

        async def checkpoint() -> None:
            job.phase = "writing"
            job.updated_at = time.time()
            await self._persist()

        def on_connected() -> None:
            nonlocal connected_reported
            connected_reported = True
            self.capacity.on_connect_ok()

        try:
            request = self._resolve(job)
            ctx = RadioContext(report, log, checkpoint, on_connected)
            await asyncio.wait_for(self.radio.send(request, ctx), self.cfg.job_timeout)
            outcome = "ok"
        except asyncio.CancelledError:
            if job.cancel_requested:
                outcome, error = "failed", "transfer_cancelled"
            elif self._stopping:
                outcome = "shutdown"
            else:
                raise
        except (ConnectTimeout, DeviceNotFound) as exc:
            outcome, detail = "unreachable", str(exc) or type(exc).__name__
            if isinstance(exc, ConnectTimeout):
                adapter_may_be_to_blame = self.capacity.on_connect_timeout(
                    max(0, len(self._active) - 1), self._clock()
                )
                if adapter_may_be_to_blame and job.capacity_refunds < MAX_CAPACITY_REFUNDS:
                    # Not the display's fault, so it does not use up an attempt
                    # (bounded, so an absent display still ends as failed).
                    job.capacity_refunds += 1
                    job.attempts = max(0, job.attempts - 1)
        except AdapterUnavailable as exc:
            outcome, detail = "adapter", str(exc) or "adapter unavailable"
        except TimeoutError:
            outcome, error, detail = "failed", "gateway_transfer_timeout", "Job exceeded its time limit."
        except TransferFailed as exc:
            outcome, error, detail = "failed", "ble_transfer_failed", str(exc) or "transfer failed"
        except Exception as exc:  # unexpected radio bug: fail the job, keep the service
            _LOGGER.exception("job %s crashed", job.id)
            outcome, error, detail = "failed", "ble_transfer_failed", f"{type(exc).__name__}: {exc}"
        finally:
            self._active.pop(job.id, None)
            self._active_macs.discard(job.address)
            self._tasks.pop(job.id, None)

        now = self._clock()
        if outcome == "ok":
            job.status, job.phase, job.error = SUCCEEDED, "done", ""
            job.last_block = job.total_blocks
            job.finished_at = time.time()
            job.add_log("Transfer completed.")
            job.payload = None
            self.completed_order.append(job.id)
        elif outcome == "unreachable":
            job.add_log(f"Display not reachable (attempt {job.attempts}/{self.cfg.max_attempts}): {detail}")
            if job.attempts < self.cfg.max_attempts and not job.cancel_requested:
                backoff = self.cfg.defer_backoff[min(max(0, job.attempts - 1), len(self.cfg.defer_backoff) - 1)]
                # An absent display goes to the back of the line so it cannot
                # delay displays that are answering.
                job.seq = self._next_seq
                self._next_seq += 1
                self._requeue(job, backoff, "deferred_unreachable", now)
            else:
                self._fail_now(job, "display_unreachable")
        elif outcome == "adapter":
            self.last_error = detail
            job.attempts = max(0, job.attempts - 1)  # not the display's fault
            job.add_log(f"Bluetooth adapter unavailable: {detail}")
            self._requeue(job, 2.0, "waiting_adapter", now)
        elif outcome == "shutdown":
            if job.phase in ("writing", "transferring", "completing"):
                self._fail_now(job, "gateway_transfer_lost_after_restart", "Gateway stopped during the transfer.")
            else:
                self._requeue(job, 0.0, "queued", now)
                job.attempts = max(0, job.attempts - 1)
        else:
            if error == "transfer_cancelled":
                job.add_log("Transfer cancelled.")
            else:
                self.last_error = detail
                job.add_log(f"Transfer failed: {detail}")
            self._fail_now(job, error)
        if job.status in TERMINAL:
            self._release_payload(job)
            self._purge_finished()
        try:
            await self._persist()
        except OSError:
            _LOGGER.exception("could not persist job state")
        self._wake.set()

    def _requeue(self, job: Job, delay: float, phase: str, now: float) -> None:
        job.status = QUEUED
        job.phase = phase
        job.cancel_requested = False
        job.not_before = now + delay
        job.ready_mono = job.not_before
        job.retry_at = time.time() + delay
        job.updated_at = time.time()
        job.last_block = job.total_blocks = 0
        bisect.insort(self._queued, job, key=lambda j: j.seq)

    def _purge_finished(self) -> None:
        finished = [j for j in self.jobs.values() if j.status in TERMINAL]
        cutoff = time.time() - self.cfg.keep_finished_seconds
        finished.sort(key=lambda j: j.finished_at)
        excess = max(0, len(finished) - self.cfg.keep_finished)
        for index, job in enumerate(finished):
            if index < excess or job.finished_at < cutoff:
                self.jobs.pop(job.id, None)
