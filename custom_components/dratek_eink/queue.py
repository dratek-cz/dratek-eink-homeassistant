from __future__ import annotations

import asyncio
from contextlib import asynccontextmanager
from datetime import datetime
import logging
import time
import uuid
from collections import deque
from collections.abc import Awaitable, Callable
from typing import Any

from homeassistant.core import HomeAssistant
from homeassistant.helpers.storage import Store

from .const import DOMAIN, PANEL_VERSION
from .display_locks import (
    LOCK_ERROR_CODE,
    LOCK_ERROR_TEXT,
    LOCK_OVERRIDE,
    async_is_display_locked,
)
from .radio import async_radio_slot
from .routing import GATEWAY_MAX_SLOTS, SLOT_LEASE, route_capacity, route_preference_key, route_rssi
from .transfer_progress import StepLogLevels, finish_progress, observe_log_line, start_progress
from .virtual_displays import VIRTUAL_TRANSPORT_NAME, is_virtual_address

_LOGGER = logging.getLogger(__name__)

QUEUE_STORE_KEY = "dratek_eink.transfer_queue"
QUEUE_STORE_VERSION = 1
QUEUE_DATA_KEY = "transfer_queue"
HISTORY_LIMIT = 100
# A checkpoint failure deliberately retries with a fully confirmed stream.
# Large 400x300 panels can need more than four minutes on slow BlueZ adapters,
# so the outer safety net must cover that reliable fallback as well.
TRANSFER_JOB_TIMEOUT_SECONDS = 600
AUTOMATIC_BLUETOOTH_RETRY_DELAY_SECONDS = 20
OFFLINE_BACKOFF_SECONDS = 60  # 60s backoff for unreachable/failed displays
# A gateway that just failed on its own account is deprioritised for this long
# when another gateway also hears the display. Longer than the display backoff
# because an out-of-heap ESP32 needs more than one cycle to recover.
GATEWAY_BACKOFF_SECONDS = 180
# ...and the window doubles for each further failure without a success in
# between, up to this ceiling.
#
# A flat 180 s was not enough, measured on a real 24-minute broadcast:
#
#     gateway        succeeded  failed
#     192.168.1.129          7       0
#     192.168.1.130         11       0
#     192.168.1.159          0      49
#     192.168.1.188         29       4
#
# One gateway took 49 attempts and completed none of them, while two others
# were writing displays without a single failure and were handed 7 and 11 jobs
# between them. A fixed window let the dead one back into rotation every three
# minutes for the whole run, and each return cost a display its place in the
# queue - the box was unreachable about a quarter of the time, in bursts far
# longer than the backoff.
#
# Doubling puts a gateway that keeps failing out of the way after a few
# attempts rather than fifty, and one success clears the count completely, so a
# gateway that recovers is used again immediately. This only ever changes
# *preference*: _select_gateway_route's second pass still allows a backed-off
# gateway, so a display that nothing else can hear is never stranded.
GATEWAY_BACKOFF_MAX_SECONDS = 1800
LEGACY_COMPLETION_TIMEOUT_MARKER = "waiting for the display to confirm the completed refresh"
# What both transports log when the controller acknowledges the whole image.
INTERRUPTED_BY_RESTART_ERROR = (
    "Transfer interrupted by a Home Assistant restart; the display may show a partly "
    "written image. The complete image is sent again on the next write."
)
DISPLAY_RECEIPT_CONFIRMED_MARKER = "Display confirmed that the complete image was received."
RETRYABLE_BLUETOOTH_ERROR_MARKERS = (
    "available connection slot",
    "no backend with an available",
    "temporarily unavailable",
    "le-connection-abort",
)
# How long a manual upload may sit in the queue waiting for a display that is
# not answering. A display can be out of range, asleep behind a closed door, or
# simply between advertisements for a long time, and the useful behaviour is
# the one a print queue has: hold the job, write it when the device comes back,
# and let the user cancel it in the meantime. A day is long enough to cover an
# overnight or a weekend away and short enough that a job for a display that
# was taken down for good does not sit in the queue forever.
DISPLAY_WAIT_MAX_SECONDS = 24 * 60 * 60
# How often a waiting job re-attempts on its own. Discovery wakes it the moment
# the display is heard (async_notify_display_seen), so this is only the floor
# for the case where nothing is scanning - an automatic refresh may not be
# configured for this display at all.
DISPLAY_WAIT_POLL_SECONDS = 60
# How long finished jobs may wait before the history file is rewritten.
#
# The store is the whole history with every log line in it - about 140 kB once a
# shelf of a hundred displays has been through it - and it used to be rewritten
# in full as each individual job finished. A shelf-wide send finishes a job
# every few seconds, so that was a hundred full serialise-and-write cycles for
# one run, each one bigger than the last. The file only has to end up correct,
# not be correct after every single job.
HISTORY_SAVE_DEBOUNCE_SECONDS = 3
# Errors that mean the transfer never reached the display, so nothing was
# half-written and re-attempting later is safe. Deliberately narrow: an error
# raised part way through a stream means the display *was* there and something
# else went wrong, and quietly re-queueing that would hide a real fault.
DISPLAY_UNREACHABLE_ERROR_MARKERS = (
    "could not connect to the display",
    "display_unreachable",
    "never seen by any scanner",
    "device with address",
    "was not found",
    "not advertising",
    "out of bluetooth range",
)
# The gateway reports every BLE failure as ble_transfer_failed. Its own log
# says whether a connection was ever established, and only the failure to
# connect at all qualifies as "the display is not there".
GATEWAY_CONNECT_FAILURE_MARKER = "BLE connection failed after retries."

TransferRunner = Callable[[Callable[[str], None]], Awaitable[dict[str, Any]]]
GatewayRunnerFactory = Callable[[dict[str, Any]], TransferRunner]
# What a waiting job calls to ask for its transport again: returns
# (resource, transport_type, transport_name, runner), or None to keep the
# one it already has.
RouteRebinder = Callable[[], Awaitable[tuple[str, str, str, TransferRunner] | None]]
GATEWAY_FALLBACK_MIN_RSSI_DBM = -80.0


def gateway_resource(route: dict[str, Any]) -> str:
    """The queue resource one gateway route has to serialise on.

    Keyed by the endpoint the transfer is actually sent to, not by the id of the
    stored record naming it. Two records can point at one ESP32 - a gateway
    added by hand and the same box later found over mDNS, or one that took over
    another's address at a DHCP renewal - and keying by id gave each of them its
    own lock. The queue then ran two transfers at once against a single radio,
    which is exactly the "Connection reset by peer", exhausted-heap and failed
    BLE-connect pattern a queue log shows in that state.

    A module function rather than a method, because the pinned-gateway paths in
    ws_sending.py, ws_gateways.py and automation.py all have to derive the same
    key and none of them should be reaching into the queue to do it.

    Falls back to the id when a caller supplies no endpoint, so a route from
    somewhere that does not know the host still serialises against itself.
    """
    endpoint = str(route.get("endpoint") or route.get("host") or "").strip().lower()
    if endpoint:
        return f"gateway@{endpoint}"
    return f"gateway:{str(route.get('id') or '')}"


def gateway_transport_name(route: dict[str, Any]) -> str:
    """The name a queue row shows for one gateway, and which box it means.

    Two gateways can carry the same stored name - auto-named while they briefly
    reported the same hostname, or named alike by hand - and then the queue
    reads as one radio writing two displays at once. It is not: they serialise
    correctly on separate locks, keyed by endpoint. Only the label collided,
    which is worse than it sounds, because the one thing a queue row has to
    answer is which piece of hardware is busy.
    """
    name = str(route.get("name") or route.get("host") or "DRATEK eInk gateway").strip()
    endpoint = str(route.get("endpoint") or route.get("host") or "").strip()
    host = endpoint.split(":")[0].strip()
    if host and host not in name:
        return f"{name} ({host})"
    return name or "DRATEK eInk gateway"


class SlotLock:
    """A lock with ``capacity`` holders instead of one.

    Quacks like ``asyncio.Lock`` (``locked`` / ``acquire`` / ``release``), which
    is all the queue ever asks of a resource, so a capacity of one behaves
    exactly as the plain lock did: an ESP32 gateway, the local adapter and an
    unknown gateway are one slot each.

    ``locked()`` is true when no slot is free, so the queue's "free, so taking
    it cannot suspend" test-and-take stays atomic: taking a free slot never
    awaits. Waiters are served first come, first served, and a slot handed to a
    waiter is counted as taken at the moment of the hand-over, so a newcomer
    cannot overtake a job that has been waiting (no starvation).

    Shrinking the capacity never evicts a running transfer: ``locked()`` simply
    stays true until enough holders have finished. Growing it wakes waiters.
    """

    def __init__(self, capacity: int = 1) -> None:
        self.capacity = max(1, int(capacity))
        self.in_use = 0
        self._waiters: deque[asyncio.Future[None]] = deque()

    def locked(self) -> bool:
        return self.in_use >= self.capacity

    @property
    def free_slots(self) -> int:
        return max(0, self.capacity - self.in_use)

    def set_capacity(self, capacity: int) -> None:
        self.capacity = max(1, int(capacity))
        self._wake()

    async def acquire(self) -> bool:
        if not self.locked() and not self._waiters:
            self.in_use += 1
            return True
        future: asyncio.Future[None] = asyncio.get_running_loop().create_future()
        self._waiters.append(future)
        try:
            await future
        except BaseException:
            if future.done() and not future.cancelled():
                # The slot was handed over just as this waiter was cancelled.
                self.release()
            else:
                try:
                    self._waiters.remove(future)
                except ValueError:
                    pass
            raise
        return True

    def release(self) -> None:
        if self.in_use <= 0:
            raise RuntimeError("Slot released more often than it was taken.")
        self.in_use -= 1
        self._wake()

    def _wake(self) -> None:
        while self._waiters and not self.locked():
            future = self._waiters.popleft()
            if future.done():
                continue
            self.in_use += 1
            future.set_result(None)


class SlotLease:
    """One attempt's claim on a slot, which the runner may hand back while it waits.

    A Raspberry Pi gateway can park a job (display not answering, adapter down,
    too many large displays): the job then holds none of the Pi's slots, so
    holding ours for the whole wait would only keep other displays out. The
    runner calls ``pause`` when the Pi parks the job and ``resume`` when it goes
    on; ``resume`` queues for the slot like any newcomer (first come, first
    served), so nobody is overtaken and nobody starves. The per-display lock
    and cancellation are untouched: a cancelled resume leaves the lease
    released, and ``release`` only gives back what is held.
    """

    def __init__(self, lock: "asyncio.Lock | SlotLock", notify: Callable[[], Awaitable[None]]) -> None:
        self.lock = lock
        self.held = True
        self.pauses = 0
        self._notify = notify
        self._timeout: Any = None
        self._paused_at = 0.0

    @property
    def paused(self) -> bool:
        return not self.held

    def bind_timeout(self, timeout: Any) -> None:
        """The attempt's safety timeout; time spent paused is not counted against it."""
        self._timeout = timeout

    async def pause(self) -> None:
        if not self.held:
            return
        self.held = False
        self.pauses += 1
        self._paused_at = time.monotonic()
        self.lock.release()
        await self._notify()

    async def resume(self) -> None:
        if self.held:
            return
        await self.lock.acquire()
        self.held = True
        if self._timeout is not None and self._paused_at:
            try:
                when = self._timeout.when()
                if when is not None:
                    self._timeout.reschedule(when + (time.monotonic() - self._paused_at))
            except Exception:  # the timeout may already be over; nothing to extend
                pass

    def release(self) -> bool:
        if not self.held:
            return False
        self.held = False
        self.lock.release()
        return True


class TransferQueue:
    """Serialize transfers per Bluetooth transport and retain recent results."""

    def __init__(self, hass: HomeAssistant) -> None:
        self.hass = hass
        self._store = None
        self._jobs: list[dict[str, Any]] = []
        self._locks: dict[str, asyncio.Lock | SlotLock] = {}
        # How many writes one resource may carry at once, as last reported by
        # the routes that named it. Absent means one: an ESP32 gateway, the
        # local adapter, or a gateway that never said otherwise.
        self._capacities: dict[str, int] = {}
        self._device_locks: dict[str, asyncio.Lock] = {}
        self._manual_pending: dict[str, int] = {}
        self._automatic_tasks: dict[str, tuple[str, asyncio.Task[Any]]] = {}
        self._background_tasks: set[asyncio.Task[Any]] = set()
        self._job_tasks: dict[str, asyncio.Task[Any]] = {}
        self._preempted_jobs: set[str] = set()
        self._last_finish_at: dict[str, float] = {}
        self._last_failure_at: dict[str, float] = {}
        # Keyed by resource ("gateway:<id>"), not by display: a gateway that
        # cannot start transfers is a property of that gateway, and every
        # display it serves would otherwise be punished for it individually.
        self._gateway_failure_at: dict[str, float] = {}
        # Consecutive gateway-side failures per resource, cleared by a success.
        self._gateway_failure_streak: dict[str, int] = {}
        # One event per display, set by discovery when that display is actually
        # heard. A manual upload held for an unreachable display waits on it,
        # so it goes out as soon as the display is back instead of on the next
        # poll tick.
        self._display_seen_events: dict[str, asyncio.Event] = {}
        # Signalled whenever a radio is handed back, so a job waiting for one to
        # come free wakes the moment it does rather than on a poll.
        self._route_release = asyncio.Condition()
        self._load_lock = asyncio.Lock()

        self._save_lock = asyncio.Lock()
        # The pending coalesced history write, if one is already scheduled.
        self._save_pending: asyncio.Task[None] | None = None
        self._loaded = False
        # Last finished job's outcome, surfaced by sensor.py's transfer device.
        self.last_transfer_diagnostic: dict[str, Any] | None = None

    def _history_store(self) -> Store:
        if self._store is None:
            self._store = Store(self.hass, QUEUE_STORE_VERSION, QUEUE_STORE_KEY)
        return self._store

    async def _ensure_loaded(self) -> None:
        if self._loaded:
            return
        async with self._load_lock:
            if self._loaded:
                return
            data = await self._history_store().async_load()
            jobs = data.get("jobs", []) if isinstance(data, dict) else []
            repaired_history = False
            self._jobs = []
            for stored_job in jobs:
                if not isinstance(stored_job, dict):
                    continue
                job = dict(stored_job)
                if job.get("status") in {"queued", "writing"}:
                    # The task that was carrying this job died with the previous
                    # process. Left as "writing" it looked like an unfinished
                    # transfer for ever (and never as the half-sent image it
                    # may really have been). It is a failure, said plainly; the
                    # next refresh writes the complete image again.
                    job["status"] = "failed"
                    job["error"] = INTERRUPTED_BY_RESTART_ERROR
                    job["finished_at"] = int(time.time())
                    job["confirmed"] = False
                    job["log"] = [*list(job.get("log") or []), INTERRUPTED_BY_RESTART_ERROR][-80:]
                    repaired_history = True
                if (
                    job.get("status") == "failed"
                    and LEGACY_COMPLETION_TIMEOUT_MARKER in str(job.get("error") or "").lower()
                ):
                    job["status"] = "succeeded"
                    job["error"] = ""
                    job["log"] = [
                        *list(job.get("log") or []),
                        "The complete payload was sent; missing final confirmation was treated as accepted.",
                    ][-80:]
                    repaired_history = True
                self._jobs.append(job)
            self._jobs = self._jobs[-HISTORY_LIMIT:]
            self._loaded = True
            if repaired_history:
                await self._save_history()

    async def async_submit(
        self,
        *,
        resource: str,
        transport_type: str,
        transport_name: str,
        address: str,
        operation: str,
        runner: TransferRunner,
        wait_for_completion: bool = True,
        rebind: RouteRebinder | None = None,
        retry_budget: int = 0,
        attempt: int = 1,
        capacity: int | None = None,
    ) -> dict[str, Any]:
        await self._ensure_loaded()
        if capacity is not None:
            self._note_capacity(resource, capacity)
        normalized_address = address.upper()
        # Last line of defence for the display lock (display_locks.py): the
        # websocket commands refuse earlier, this catches any other caller. The
        # lock protects the display's content against *other* content; the
        # automatic refresh of what is already on it ("entity_update") keeps
        # running. A retry (attempt > 1) continues work that was accepted while
        # the display was still open, and a send the user explicitly confirmed
        # (override_lock) passes.
        if (
            attempt == 1
            and operation != "entity_update"
            and not LOCK_OVERRIDE.get()
            and await async_is_display_locked(self.hass, normalized_address)
        ):
            return {
                "ok": False,
                "address": normalized_address,
                "error": LOCK_ERROR_TEXT,
                "error_code": LOCK_ERROR_CODE,
                "log": [],
            }
        if is_virtual_address(normalized_address):
            # Virtual test display (virtual_displays.py): the write is simulated,
            # so it gets a private resource instead of the local radio slot or a
            # real gateway's lock, and no route is ever chosen for it.
            resource = f"virtual:{normalized_address}"
            transport_type = "gateway"
            transport_name = VIRTUAL_TRANSPORT_NAME
            rebind = None
        job = {
            "id": uuid.uuid4().hex[:12],
            "resource": resource,
            "transport_type": transport_type,
            "transport_name": transport_name,
            "address": normalized_address,
            "operation": operation,
            "status": "queued",
            "created_at": int(time.time()),
            "started_at": None,
            "transfer_started_at": None,
            "finished_at": None,
            "error": "",
            "log": [],
            # True until _hold_route binds a real radio to it.
            "route_pending": rebind is not None,
            # How many more times this work may be put back at the end of the
            # queue if it fails, and which attempt this job is. Both travel
            # with the job so the queue tab can say "2. pokus" rather than
            # showing what looks like a duplicate entry.
            "retry_budget": max(0, int(retry_budget)),
            "attempt": max(1, int(attempt)),
        }
        if job["attempt"] > 1:
            job["log"].append(
                f"{job['attempt']}. pokus - predchozi zapis do tohoto displeje selhal."
            )

        manual = operation != "entity_update"
        if manual:
            self._last_failure_at.pop(normalized_address, None)
        else:
            skip_reason = self._automatic_skip_reason(
                normalized_address, transport_type=transport_type
            )
            if skip_reason:
                self._jobs.append(job)
                self._prune()
                return await self._skip_automatic_update(job, skip_reason)

        self._jobs.append(job)
        self._prune()
        if manual:
            self._manual_pending[normalized_address] = self._manual_pending.get(normalized_address, 0) + 1
            self._discard_automatic_updates(normalized_address)
        else:
            current_task = asyncio.current_task()
            if current_task is not None:
                self._automatic_tasks[normalized_address] = (job["id"], current_task)
        async def run_job_once() -> dict[str, Any]:
            # A manual upload to a display that is simply not answering is held
            # rather than failed: the queue keeps it, re-attempts it when the
            # display is heard again (or once a minute regardless), and the
            # user can drop it with the queue's own cancel button the whole
            # time it is waiting. Only the manual path does this - an automatic
            # refresh that missed its display has its own next tick, and piling
            # held jobs up for it would put an hour-old image on the panel.
            #
            # The wait sits out here rather than inside _execute on purpose:
            # _run holds this display's device lock and _execute wraps each
            # attempt in the 600s transfer timeout, and a job waiting for a
            # display must hold neither.
            # Never for a caller that is waiting on the result: the websocket
            # "send text" command awaits its job, and holding that for a day
            # would hang the call rather than queue anything. The uploads this
            # is for - a design sent to a display - are all submitted with
            # wait_for_completion=False and report back through the queue tab.
            may_wait = manual and not wait_for_completion
            deadline = time.time() + DISPLAY_WAIT_MAX_SECONDS if may_wait else 0.0
            try:
                while True:
                    result = await self._run(job, runner, rebind)
                    if job.get("status") != "failed" or not may_wait:
                        self._clear_waiting_state(job)
                        return result
                    if not self._is_display_unreachable_result(job, result):
                        self._clear_waiting_state(job)
                        return result
                    if not await self._wait_for_display(job, deadline):
                        job["status"] = "failed"
                        job["error"] = (
                            "Displej se neozval, dokud úloha čekala ve frontě."
                        )
                        job["finished_at"] = int(time.time())
                        self._clear_waiting_state(job)
                        await self._save_history()
                        return result
                    job["log"].append(
                        "Display is not answering; the upload stays in the queue "
                        "and will be written as soon as it is back."
                    )
                    job["log"] = job["log"][-80:]
                    # No re-binding needed here any more: the next attempt
                    # chooses its route when it comes up, like every other one.
            except asyncio.CancelledError:
                if not manual and job["id"] in self._preempted_jobs:
                    return await self._skip_automatic_update(
                        job,
                        "Automatic update cancelled because a manual upload took priority.",
                    )
                if job.get("status") == "queued":
                    # Nothing physical happened yet (_execute never ran, or the
                    # job was waiting for its display), so a user-initiated
                    # cancel (async_cancel_job) can finish this job cleanly
                    # instead of leaving it stuck as "queued" forever. A job
                    # already "writing" never reaches here - async_cancel_job
                    # refuses those, matching the same rule
                    # _preempt_automatic_update follows for the same reason.
                    waiting = bool(job.get("waiting_for_display"))
                    self._clear_waiting_state(job)
                    return await self._skip_automatic_update(
                        job,
                        "Upload waiting for the display cancelled by user."
                        if waiting
                        else "Transfer cancelled by user before it started.",
                    )
                raise
            finally:
                if manual:
                    pending = self._manual_pending.get(normalized_address, 1) - 1
                    if pending > 0:
                        self._manual_pending[normalized_address] = pending
                    else:
                        self._manual_pending.pop(normalized_address, None)
                else:
                    active = self._automatic_tasks.get(normalized_address)
                    if active and active[0] == job["id"]:
                        self._automatic_tasks.pop(normalized_address, None)
                    self._preempted_jobs.discard(job["id"])

        async def resubmit() -> None:
            """Put this same work back, at the end of the queue."""
            await self.async_submit(
                resource=resource,
                transport_type=transport_type,
                transport_name=transport_name,
                address=address,
                operation=operation,
                runner=runner,
                # Never awaited, whatever the original caller asked for. A
                # caller that waited for the first attempt is waiting for a
                # result it can show now; the retry belongs to the queue.
                wait_for_completion=False,
                rebind=rebind,
                retry_budget=job["retry_budget"] - 1,
                attempt=job["attempt"] + 1,
                capacity=capacity,
            )

        async def process_job() -> dict[str, Any]:
            result = await run_job_once()
            await self._requeue_if_it_failed(job, resubmit)
            return result

        if wait_for_completion:
            return await process_job()

        task = self.hass.async_create_task(
            process_job(),
            f"{DOMAIN} transfer {job['id']}",
        )
        self._background_tasks.add(task)
        task.add_done_callback(self._background_tasks.discard)
        self._job_tasks[job["id"]] = task
        task.add_done_callback(lambda _task, job_id=job["id"]: self._job_tasks.pop(job_id, None))
        return {
            "ok": True,
            "queued": True,
            "address": normalized_address,
            "log": ["Transfer added to queue."],
            "queue_job_id": job["id"],
            "queue_status": "queued",
        }

    async def async_submit_gateway_routes(
        self,
        *,
        routes: list[dict[str, Any]],
        address: str,
        operation: str,
        runner_factory: GatewayRunnerFactory,
        wait_for_completion: bool = True,
        rebind: RouteRebinder | None = None,
        retry_budget: int = 0,
    ) -> dict[str, Any]:
        """Choose a gateway atomically and submit one transfer through it.

        The strongest observed route is preferred.  If it already has a queued
        or writing job, the strongest free alternative is used only while its
        RSSI is still acceptable.  Otherwise the job deliberately queues on the
        strongest gateway instead of risking a weak, unreliable connection.

        There is no suspension point between choosing a route and appending its
        job in ``async_submit`` (``_ensure_loaded`` is already satisfied), so two
        concurrent websocket requests cannot both mistake the same gateway for
        free before either reservation becomes visible.
        """
        await self._ensure_loaded()
        route = self._select_gateway_route(routes)
        if route is None:
            return {
                "ok": False,
                "address": address.upper(),
                "error": "No gateway currently receives this display.",
                "log": [],
            }
        # A job that chooses its radio at dispatch must not claim one now.
        #
        # The route picked here is only a fallback for a chooser that fails, and
        # a placeholder for the lock key - _hold_route asks again when the
        # transfer actually comes up. Showing this one in the queue said the
        # decision had already been taken, which is exactly what it must not
        # say: every row of a hundred appeared pre-assigned within a second of
        # being queued, while the real choice was still minutes away.
        gateway_name = (
            "Trasa se určí při zápisu" if rebind is not None
            else gateway_transport_name(route)
        )
        return await self.async_submit(
            resource=gateway_resource(route),
            transport_type="gateway",
            transport_name=gateway_name,
            address=address,
            operation=operation,
            runner=runner_factory(route),
            wait_for_completion=wait_for_completion,
            rebind=rebind,
            retry_budget=retry_budget,
        )

    @asynccontextmanager
    async def _hold_route(self, job, bind, fallback_runner):
        """Hold one radio for one attempt, chosen when the attempt starts.

        The transport used to be decided when the job was queued. On a shelf
        that queues a hundred displays in one burst, every one of those
        decisions was taken inside the same few seconds, from one snapshot of
        which gateway was free - so the whole shelf was dealt out before a
        single transfer had finished, and nothing afterwards could move a job to
        a radio that had since gone idle. A gateway standing next to the
        displays could sit out the entire run because it happened to look busy
        during that one second.

        Now the choice is made here, when the job is actually next in line. Ask
        which route is best *now*; if that radio is free, take it; otherwise
        wait for any radio to be handed back and ask again.
        """
        lock, runner = await self._acquire_route(job, bind, fallback_runner)

        async def notify() -> None:
            async with self._route_release:
                self._route_release.notify_all()

        lease = SlotLease(lock, notify)
        token = SLOT_LEASE.set(lease)
        try:
            yield runner
        finally:
            SLOT_LEASE.reset(token)
            lease.release()
            # Whoever is waiting can now re-ask. Notifying under the condition
            # is what makes the wait below a wait and not a poll.
            async with self._route_release:
                self._route_release.notify_all()

    async def _acquire_route(self, job, bind, fallback_runner):
        if bind is None:
            lock = self._slot_lock(job["resource"])
            await lock.acquire()
            return lock, fallback_runner

        previous = str(job.get("resource") or "")
        while True:
            # Outside the condition: choosing a route talks to the gateways, and
            # holding the condition across that would serialise every dispatch
            # in the queue behind one scan.
            bound = None
            try:
                bound = await bind()
            except Exception as exc:
                job["log"].append(f"Could not choose a route: {exc}")
                job["log"] = job["log"][-80:]

            resource = bound[0] if bound else str(job.get("resource") or "")
            async with self._route_release:
                lock = self._slot_lock(resource)
                if not lock.locked():
                    # Free, so this cannot suspend - which is what makes the
                    # test-and-take atomic against every other waiter.
                    await lock.acquire()
                    runner = fallback_runner
                    if bound:
                        resource, transport_type, transport_name, runner = bound
                        job["resource"] = resource
                        job["transport_type"] = transport_type
                        job["transport_name"] = transport_name
                        job["route_pending"] = False
                        if previous and previous != resource:
                            job["log"].append(
                                f"Route chosen when the transfer came up: {transport_name}."
                            )
                            job["log"] = job["log"][-80:]
                    job["route_pending"] = False
                    return lock, runner
                await self._route_release.wait()

    def _note_capacity(self, resource: str, capacity: Any) -> int:
        """Record how many writes this resource may carry at once (1..10)."""
        try:
            slots = int(capacity)
        except (TypeError, ValueError):
            slots = 1
        slots = max(1, min(GATEWAY_MAX_SLOTS, slots))
        if not str(resource).startswith("gateway"):
            slots = 1  # the local adapter and virtual displays are one at a time
        if slots == 1:
            self._capacities.pop(resource, None)
        else:
            self._capacities[resource] = slots
        lock = self._locks.get(resource)
        if isinstance(lock, SlotLock):
            lock.set_capacity(slots)
        return slots

    def capacity_of(self, resource: str) -> int:
        return self._capacities.get(resource, 1)

    def _slot_lock(self, resource: str) -> asyncio.Lock | SlotLock:
        lock = self._locks.get(resource)
        if lock is None:
            lock = SlotLock(self.capacity_of(resource))
            self._locks[resource] = lock
        elif isinstance(lock, SlotLock) and lock.capacity != self.capacity_of(resource):
            lock.set_capacity(self.capacity_of(resource))
        return lock

    def _active_on(self, resource: str) -> int:
        return sum(
            1 for job in self._jobs
            if job.get("resource") == resource and self._is_active_job(job)
        )

    def free_slots(self, resource: str) -> int:
        """Slots of this gateway no queued or running job has claimed."""
        return max(0, self.capacity_of(resource) - self._active_on(resource))

    def _select_gateway_route(
        self, routes: list[dict[str, Any]]
    ) -> dict[str, Any] | None:
        """Return strongest free acceptable route, or queue on the least loaded.

        "Free" means a slot is unclaimed: a Raspberry Pi gateway with ten slots
        is free until ten jobs are active on it, an ESP32 until one is. The
        slot count is learned here from every route offered (a gateway that
        shrinks its capacity is noticed on the next choice).
        """
        for route in routes:
            if str(route.get("id") or ""):
                self._note_capacity(gateway_resource(route), route_capacity(route))
        ranked = sorted(
            (route for route in routes if str(route.get("id") or "")),
            # routing.route_preference_key is the single definition of this
            # order, shared with the scheduler and the connection map so all
            # three name the same gateway.
            key=route_preference_key,
            reverse=True,
        )
        if not ranked:
            return None
        # Two passes: a gateway that just failed on its own account is only
        # considered once every healthy alternative has been ruled out. Pure
        # ordering - a lone gateway in backoff is still used, because skipping
        # it entirely would strand a display that nothing else can hear.
        for allow_backed_off in (False, True):
            for route in ranked:
                if self._route_rssi(route) < GATEWAY_FALLBACK_MIN_RSSI_DBM:
                    continue
                resource = gateway_resource(route)
                if not allow_backed_off and self._is_gateway_backing_off(resource):
                    continue
                if self.free_slots(resource) > 0:
                    return route
        # Every acceptable gateway is already busy, so this job is going to
        # wait whatever we choose - but not on the same gateway as everything
        # else. Falling through to the strongest route put a hundred-display
        # broadcast entirely onto one ESP32 while the second sat idle beside it:
        # each submit asked the same question a moment apart, saw the same
        # strongest gateway, and queue depth was never part of the answer.
        # Shortest line first, and the preference order above breaks the ties,
        # so two equally loaded gateways still resolve to the stronger one.
        depth: dict[str, int] = {}
        for job in self._jobs:
            if self._is_active_job(job):
                resource = str(job.get("resource") or "")
                depth[resource] = depth.get(resource, 0) + 1
        for allow_backed_off in (False, True):
            candidates = [
                route
                for route in ranked
                if self._route_rssi(route) >= GATEWAY_FALLBACK_MIN_RSSI_DBM
                and (
                    allow_backed_off
                    or not self._is_gateway_backing_off(gateway_resource(route))
                )
            ]
            # min() is stable, so an untouched gateway keeps its ranked place.
            # Load is per slot: ten waiting on a ten-slot gateway is a shorter
            # line than three waiting on an ESP32.
            if candidates:
                return min(
                    candidates,
                    key=lambda route: depth.get(gateway_resource(route), 0)
                    / self.capacity_of(gateway_resource(route)),
                )
        return ranked[0]

    def _gateway_backoff_window(self, resource: str) -> float:
        """How long this gateway stays deprioritised, given its failure streak."""
        streak = max(1, self._gateway_failure_streak.get(resource, 1))
        # Doubling, but computed with a shift rather than 2 ** streak so a long
        # streak cannot produce an enormous intermediate number.
        window = GATEWAY_BACKOFF_SECONDS * float(1 << min(streak - 1, 16))
        return min(window, float(GATEWAY_BACKOFF_MAX_SECONDS))

    def _is_gateway_backing_off(self, resource: str) -> bool:
        """True while a gateway is still recovering from its own failure."""
        failed_at = self._gateway_failure_at.get(resource)
        if failed_at is None:
            return False
        if time.monotonic() - failed_at < self._gateway_backoff_window(resource):
            return True
        self._gateway_failure_at.pop(resource, None)
        self._gateway_failure_streak.pop(resource, None)
        return False

    @staticmethod
    def _route_rssi(route: dict[str, Any]) -> float:
        return route_rssi(route)

    def _preempt_automatic_update(self, address: str) -> None:
        active = self._automatic_tasks.get(address)
        if not active:
            return
        job_id, task = active
        if task.done():
            return
        self._preempted_jobs.add(job_id)
        job = next((j for j in self._jobs if j.get("id") == job_id), None)
        if job and job.get("status") == "writing":
            # An active physical BLE/gateway transfer is mid-flight.
            # Abrupt task cancellation cuts the connection mid-block, leaving
            # the e-ink display controller frozen in RECEIVE state.
            # Mark it so no new retry attempt starts, but let the active attempt
            # finish cleanly so the BLE slot is freed.
            return
        task.cancel()

    def _discard_automatic_updates(self, address: str) -> None:
        """Remove every pending automatic job when a manual upload takes priority."""
        for job in list(self._jobs):
            if (
                job.get("address") != address
                or job.get("operation") != "entity_update"
                or not self._is_active_job(job)
            ):
                continue
            job_id = str(job.get("id") or "")
            self._preempted_jobs.add(job_id)
            # Never tear down a physical transfer in the middle of a block. It
            # may finish, but the queued manual job owns the display next and
            # _manual_pending prevents any replacement automatic job.
            if job.get("status") == "writing":
                continue
            task = self._job_tasks.get(job_id)
            if task is not None and not task.done():
                task.cancel()
        # Covers a wait-for-completion automatic task, which is not registered
        # in _job_tasks.
        self._preempt_automatic_update(address)


    async def _run(
        self, job: dict[str, Any], runner: TransferRunner, bind: "RouteRebinder | None" = None
    ) -> dict[str, Any]:
        device_lock = self._device_locks.setdefault(job["address"], asyncio.Lock())
        async with device_lock:
            if self._should_skip_automatic_update(job):
                return await self._skip_automatic_update(job)
            return await self._execute(job, runner, bind)

    async def _execute(
        self, job: dict[str, Any], runner: TransferRunner, bind: "RouteRebinder | None" = None
    ) -> dict[str, Any]:
        job["started_at"] = int(time.time())
        # Set only from a result that explicitly says the gateway - not the
        # display - is what failed. An exception escaping the runner is left
        # False: that is the local Bluetooth path, where the display is the
        # only thing that can have gone wrong.
        gateway_side_failure = False

        step_levels = StepLogLevels()

        def add_log(message: str) -> None:
            # The job log (shown in the panel, exported as the protocol) always
            # keeps every line. Only the level of the Home Assistant log line
            # depends on what the line says: steps are INFO, per-block lines
            # DEBUG, and only real problems stay WARNING/ERROR.
            job["log"].append(str(message))
            job["log"] = job["log"][-80:]
            # In-memory progress for the panel; no storage write per block.
            try:
                observe_log_line(job, message)
            except Exception:  # observation must never disturb a transfer
                _LOGGER.debug("Progress tracking skipped a log line", exc_info=True)
            _LOGGER.log(step_levels.level(message), "[%s] %s", job["address"], message)

        skipped: dict[str, Any] | None = None

        async def run_attempt(log_line: Callable[[str], None]) -> dict[str, Any]:
            """Hold the transport lock, then the radio, for one attempt only.

            An automatic retry waits out a Bluetooth cooldown between attempts. If
            that wait happened while the transport lock was held, every other
            other; see radio.py for why that matters even though the two paths
            are otherwise independent.
            """
            nonlocal skipped
            waiting_since = time.monotonic()
            async with self._hold_route(job, bind, runner) as active_runner:
                queued_for = time.monotonic() - waiting_since
                job["status"] = "writing"
                if self._should_skip_automatic_update(job):
                    skipped = await self._skip_automatic_update(job)
                    return skipped
                start_progress(job)
                # A shelf-wide send puts every display on one gateway at once,
                # and that gateway writes them one at a time. Saying so turns
                # "nothing happened for ten minutes" into a queue position.
                if queued_for >= 5:
                    log_line(
                        f"Waited {queued_for:.0f}s for {job.get('resource') or 'the transport'} "
                        "to finish the display in front of this one."
                    )
                # The safety timeout starts HERE, not when the job was picked
                # up. It exists to cut a transfer that has hung mid-stream - but
                # it used to wrap the wait for this lock as well, so a job that
                # was merely queued behind others spent its whole budget
                # standing still and was failed without one write attempted.
                # Sending to a hundred displays through a single gateway, which
                # needs ten to twenty seconds each, therefore killed everything
                # past the first ten minutes of the queue: 43 of 100 in the run
                # that found this, all failing at exactly 600s after creation
                # with nothing in their log but the routing line.
                #
                # Each attempt gets its own budget for the same reason: a retry
                # is a fresh transfer, not the tail of the one that timed out.
                #
                # Nothing bounds the wait above, deliberately. A queued job is
                # not stuck, it is Nth in line behind a radio that can only do
                # one display at a time, and the honest answer is to wait.
                job["started_at"] = int(time.time())
                job["transfer_started_at"] = job["started_at"]
                # Each ESP32 gateway owns its own BLE adapter and its resource
                # lock already guarantees one display per gateway.  Only the
                # local Home Assistant adapter needs the process-wide radio
                # slot; serialising independent gateways here prevented the
                # parallel transfers the gateway pool is meant to provide.
                if job.get("transport_type") == "gateway":
                    async with asyncio.timeout(TRANSFER_JOB_TIMEOUT_SECONDS) as budget:
                        lease = SLOT_LEASE.get()
                        if lease is not None:
                            lease.bind_timeout(budget)
                        return await active_runner(log_line)
                async with async_radio_slot(self.hass):
                    # Re-stamped: the radio slot is another queue, and waiting
                    # in it is not transfer time either.
                    job["started_at"] = int(time.time())
                    job["transfer_started_at"] = job["started_at"]
                    async with asyncio.timeout(TRANSFER_JOB_TIMEOUT_SECONDS):
                        return await active_runner(log_line)

        normalized_address = job["address"].upper()
        last_finish = self._last_finish_at.get(normalized_address)
        if last_finish is not None:
            cooldown = 15.0 if int(job.get("sdk_type") or 0) in {75, 264, 267, 270} or int(job.get("payload_size") or 0) >= 20000 else 6.0
            elapsed = time.monotonic() - last_finish
            wait_time = cooldown - elapsed
            if wait_time > 0:
                add_log(f"Waiting {wait_time:.1f}s for physical e-ink screen refresh to complete...")
                await asyncio.sleep(wait_time)

        try:
            result = await self._run_with_automatic_bluetooth_retry(job, run_attempt, add_log)
            if skipped is not None:
                # _skip_automatic_update already finalised the job and saved it.
                return skipped
            for line in result.get("log", []):
                if line not in job["log"]:
                    add_log(line)
            if result.get("ok") is False:
                job["status"] = "failed"
                job["error"] = str(result.get("error") or "Prenos selhal.")
                gateway_side_failure = bool(result.get("gateway_side"))
            else:
                job["status"] = "succeeded"
                job["confirmed"] = self._display_confirmed_receipt(job)
                finish_progress(job, True)
                acked = (job.get("progress") or {}).get("blocks_acked")
                if acked is not None and not job["confirmed"]:
                    # finish_progress fills the bar to 100 % on success; this is
                    # what was really observed, so an unconfirmed "success" that
                    # saw only part of the blocks can be told from a clean one.
                    add_log(
                        f"Warning: the transfer was reported as finished but only {acked}/"
                        f"{job['progress'].get('blocks_total')} blocks were observed and the "
                        "display did not confirm the complete image."
                    )
        except asyncio.CancelledError:
            # CancelledError derives from BaseException, not Exception, so it
            # used to sail straight past the handler below with the job still
            # marked "writing". _prune keeps every "queued"/"writing" job
            # forever, and _automatic_skip_reason treats any of them as an
            # active transfer for that display - so one cancelled job merged
            # away every automatic update for that address for the rest of the
            # session. That is what made automatic updates fire exactly once
            # and then go quiet: async_set_config cancels the refresh task on
            # every manual upload, which is the common way to hit this.
            #
            # Finalised synchronously and without awaiting the history write:
            # this task is already cancelled, and another await here can be
            # interrupted again before the status is corrected. The next job to
            # finish persists it, and what actually matters - that this display
            # no longer looks busy - is in memory immediately.
            add_log("Transfer cancelled.")
            job["status"] = "failed"
            job["error"] = "Transfer cancelled."
            job["finished_at"] = int(time.time())
            self._prune()
            raise
        except Exception as exc:  # BLE and network stacks expose platform errors
            if isinstance(exc, TimeoutError):
                last_step = next(
                    (line for line in reversed(job["log"]) if not line.startswith("Transfer failed:")),
                    "no transfer progress was recorded",
                )
                error = (
                    f"Transfer exceeded the {TRANSFER_JOB_TIMEOUT_SECONDS}s safety timeout. "
                    f"Last step: {last_step}"
                )
            else:
                error = str(exc).strip()
            if not error:
                error = (
                    f"{type(exc).__name__}: Bluetooth transfer failed without "
                    "a platform error message."
                )
            add_log(f"Transfer failed: {error}")
            job["status"] = "failed"
            job["error"] = error
            result = {"ok": False, "address": job["address"], "error": error, "log": list(job["log"])}
        finally:
            # The cooldown this stamps exists to wait out a physical e-ink
            # refresh ("Waiting Ns for physical e-ink screen refresh to
            # complete" above). A skipped job never wrote anything, so arming
            # it there made the next real transfer sit out six to fifteen
            # seconds for a refresh that never happened.
            # The same reasoning covers a transfer that never reached the
            # display at all: no controller was woken, so there is no refresh
            # to sit out, and arming it made the retry that follows - a held
            # upload going out the moment the display is heard again - pause
            # six to fifteen seconds for nothing.
            # Judged from the job alone: `result` is not bound on every path
            # out of the try above (a cancellation can land before it is
            # assigned), and reading it here would mask the original error
            # with a NameError.
            never_reached_display = job.get("status") == "failed" and (
                self._is_display_unreachable_result(job, {})
            )
            if job.get("status") != "skipped" and not never_reached_display:
                self._last_finish_at[normalized_address] = time.monotonic()
            if job.get("status") == "failed" and job.get("error") != "Transfer cancelled.":
                if gateway_side_failure:
                    # The gateway ran out of heap, restarted, or dropped the
                    # upload - the display was never contacted and is very
                    # probably fine. Marking it unreachable here armed the
                    # offline backoff, which then skipped the Home Assistant
                    # Bluetooth fallback that automation.py submits straight
                    # afterwards, so one sick gateway silently stopped every
                    # write to every display it served. Back off the gateway
                    # instead.
                    failed_resource = str(job.get("resource") or "")
                    self._gateway_failure_at[failed_resource] = time.monotonic()
                    self._gateway_failure_streak[failed_resource] = (
                        self._gateway_failure_streak.get(failed_resource, 0) + 1
                    )
                else:
                    self._last_failure_at[normalized_address] = time.monotonic()
            elif job.get("status") == "succeeded":
                self._last_failure_at.pop(normalized_address, None)
                # One success clears the streak as well as the timestamp, so a
                # gateway that comes back is trusted again straight away.
                self._gateway_failure_at.pop(str(job.get("resource") or ""), None)
                self._gateway_failure_streak.pop(str(job.get("resource") or ""), None)

        job["finished_at"] = int(time.time())
        result["queue_job_id"] = job["id"]
        result["queue_status"] = job["status"]
        self._prune()
        # Coalesced: a hundred displays finishing in one run must not mean a
        # hundred full rewrites of the history file. See _save_history_soon.
        self._save_history_soon()
        # Live visibility into the transfer block specifically, separate from
        # the scheduler-side diagnostics in automation.py - lets "the schedule
        # fired but nothing reached the display" and "nothing ever got
        # scheduled at all" be told apart at a glance instead of only from a
        # queue-log export after the fact. Read by sensor.py's "Přenos do
        # zařízení" device.
        self.last_transfer_diagnostic = {
            "finished_at": datetime.fromtimestamp(job["finished_at"]).isoformat(),
            "address": job.get("address"),
            "status": job.get("status"),
            "operation": job.get("operation"),
            "transport_name": job.get("transport_name"),
            "error": job.get("error") or "",
            "confirmed": job.get("confirmed"),
            "route_pending": bool(job.get("route_pending")),
        }
        return result


    async def _requeue_if_it_failed(
        self, job: dict[str, Any], resubmit: Callable[[], Awaitable[None]]
    ) -> None:
        """Send a failed job to the back of the queue, if it has budget left.

        Opt-in, per submission, because "try it again later" is only the right
        answer when something is going to write the whole shelf anyway. A
        broadcast is exactly that: a hundred displays, written one at a time
        over half an hour, where a single display losing its radio for ten
        seconds is ordinary and having to hunt for it afterwards is not.

        The back of the queue, not the front, and that is the whole point. A
        display that just failed is the least likely one to succeed if it is
        retried immediately - its radio is busy, or the gateway serving it is
        backing off, or the panel is mid-refresh. By the time ninety other
        displays have been written, all three have had time to pass. It also
        means one unreachable display can never stall the shelf behind it.
        """
        if job.get("status") != "failed":
            return
        if job.get("retry_budget", 0) <= 0:
            return
        # A user who cancelled this does not want it back. Cancellation before
        # the write starts finishes as "skipped" and never reaches here; a
        # cancellation mid-write is this exact message.
        if job.get("error") == "Transfer cancelled.":
            return
        if job["id"] not in {existing.get("id") for existing in self._jobs}:
            # Cleared from the queue while it was running.
            return
        job["log"].append(
            "Zarazeno znovu na konec fronty; zbyva pokusu: "
            f"{job['retry_budget'] - 1}."
        )
        job["log"] = job["log"][-80:]
        try:
            await resubmit()
        except Exception as exc:  # never let a retry break the finished job
            job["log"].append(f"Znovuzarazeni do fronty se nezdarilo: {exc}")
            job["log"] = job["log"][-80:]
        await self._save_history()

    async def _run_with_automatic_bluetooth_retry(
        self,
        job: dict[str, Any],
        runner: TransferRunner,
        add_log: Callable[[str], None],
    ) -> dict[str, Any]:
        """Give automatic BLE updates one cooldown retry before failing the job."""
        try:
            return await runner(add_log)
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            if not self._is_retryable_automatic_bluetooth_error(job, exc):
                raise

            add_log(
                "Bluetooth connection slot is temporarily unavailable. "
                f"Automatic update will retry in {AUTOMATIC_BLUETOOTH_RETRY_DELAY_SECONDS} seconds."
            )
            job["status"] = "queued"
            await asyncio.sleep(AUTOMATIC_BLUETOOTH_RETRY_DELAY_SECONDS)
            job["status"] = "writing"
            add_log("Retrying automatic update after the Bluetooth cooldown.")
            return await runner(add_log)

    # ------------------------------------------------ waiting for a display ---

    def _is_display_unreachable_result(self, job: dict[str, Any], result: dict[str, Any]) -> bool:
        """True when the transfer failed because the display never answered.

        Narrow on purpose. A job is only held for later if nothing was written:
        the local path never got a connection, or the gateway said so in its
        own log. Anything that failed part way through a stream is a real
        failure and is reported as one.
        """
        if job.get("error") == "Transfer cancelled.":
            return False
        error = str(result.get("error") or job.get("error") or "").lower()
        if not error:
            return False
        if result.get("gateway_side"):
            # The gateway itself is what failed - out of heap, restarted, lost
            # the upload. The display was never involved, and ws_sending.py
            # already falls back to another route for this. Not our case.
            return False
        if any(marker in error for marker in DISPLAY_UNREACHABLE_ERROR_MARKERS):
            return True
        log = " ".join(str(line) for line in job.get("log", []))
        return GATEWAY_CONNECT_FAILURE_MARKER in log

    def _display_seen_event(self, address: str) -> asyncio.Event:
        return self._display_seen_events.setdefault(address.upper(), asyncio.Event())

    def async_notify_display_seen(self, address: str) -> None:
        """Wake any job waiting for this display.

        Called by discovery whenever a display is actually heard, so a held job
        goes out within a second of the display coming back rather than on the
        next poll tick.
        """
        event = self._display_seen_events.get(str(address or "").upper())
        if event is not None:
            event.set()

    async def _wait_for_display(self, job: dict[str, Any], deadline: float) -> bool:
        """Hold a job until the display is heard again, or the deadline passes.

        Returns False when the job should be failed for good. The job goes back
        to "queued" while it waits, which is what makes it show in the queue as
        pending work and what keeps async_cancel_job able to drop it - the
        cancellation lands in the sleep below and process_job finalises it.
        """
        remaining = deadline - time.time()
        if remaining <= 0:
            return False
        address = str(job.get("address") or "").upper()
        event = self._display_seen_event(address)
        event.clear()
        job["status"] = "queued"
        job["waiting_for_display"] = True
        job["waiting_since"] = job.get("waiting_since") or int(time.time())
        job["waiting_until"] = int(deadline)
        job["finished_at"] = None
        job["error"] = ""
        try:
            await asyncio.wait_for(
                event.wait(),
                timeout=min(DISPLAY_WAIT_POLL_SECONDS, remaining),
            )
        except TimeoutError:
            pass
        return time.time() < deadline

    @staticmethod
    def _clear_waiting_state(job: dict[str, Any]) -> None:
        job.pop("waiting_for_display", None)
        job.pop("waiting_since", None)
        job.pop("waiting_until", None)

    @staticmethod
    def _is_retryable_automatic_bluetooth_error(job: dict[str, Any], exc: Exception) -> bool:
        error = str(exc).lower()
        return any(marker in error for marker in RETRYABLE_BLUETOOTH_ERROR_MARKERS)


    def _should_skip_automatic_update(self, job: dict[str, Any]) -> bool:
        return job.get("operation") == "entity_update" and bool(
            self._automatic_skip_reason(
                job["address"],
                exclude_job_id=job.get("id"),
                transport_type=job.get("transport_type"),
            )
        )

    @staticmethod
    def _display_confirmed_receipt(job: dict[str, Any]) -> bool:
        """Did the display itself say it got the whole image?

        "Succeeded" used to mean two different things depending on which radio
        carried the job. A gateway transfer waits for the controller's 05 08
        packet and reports what it heard. The local Home Assistant adapter
        hands its blocks to the OS stack, which reports them written whether or
        not the display took them, and the optional confirmation is treated as
        accepted when it never arrives - correct for the transfer, but not
        something to present as proof the panel was painted.

        In the shelf-wide send that exposed this, 43 of 43 gateway transfers
        confirmed and 0 of 13 local ones did, while the queue drew all 56
        identically. That is the whole of "the queue says it went out and the
        display is blank", so the answer travels with the job instead of being
        recoverable only by reading the log by eye.
        """
        log = " ".join(str(line) for line in job.get("log") or [])
        return DISPLAY_RECEIPT_CONFIRMED_MARKER in log

    def _is_active_job(self, job: dict[str, Any]) -> bool:
        """True while a job can still be doing something physical.

        A job whose task died without finalising it would otherwise stay
        "active" forever - _prune never drops active jobs - and quietly merge
        away every later automatic update for that display. _execute finalises
        a cancelled job itself now, so this is only the backstop for a runner
        that dies some other way; the job's own timeout is the yardstick, since
        nothing legitimate outlives it.
        """
        if job.get("status") not in {"queued", "writing"}:
            return False
        started = job.get("transfer_started_at")
        if started:
            return time.time() - float(started) <= TRANSFER_JOB_TIMEOUT_SECONDS + 60
        # No transfer yet: the job is waiting for its transport. That is not a
        # stall, it is standing in line behind a radio that writes one display
        # at a time - and on a shelf-wide send that line is long. Timing the
        # wait out declared every job past ten minutes of backlog dead, which
        # is exactly backwards: the ones furthest back have waited longest and
        # are the most valid.
        #
        # So the yardstick here is whether the job is still being worked on at
        # all. A live task means a real place in the queue; no task means the
        # runner died some other way, or the job was restored from history
        # after a restart - the zombie this backstop exists for, which would
        # otherwise wedge its display for the whole session.
        task = self._job_tasks.get(str(job.get("id")))
        return task is not None and not task.done()

    def _is_local_device_in_range(self, address: str) -> bool:
        """Return True if HA's Bluetooth scanner has recently seen this address."""
        if not self.hass:
            return True
        try:
            from homeassistant.components import bluetooth

            ble_device = bluetooth.async_ble_device_from_address(
                self.hass, address, connectable=True
            )
            if ble_device is not None:
                return True
            ble_device = bluetooth.async_ble_device_from_address(
                self.hass, address, connectable=False
            )
            return ble_device is not None
        except Exception:
            return True

    def _automatic_skip_reason(
        self,
        address: str,
        exclude_job_id: str | None = None,
        transport_type: str | None = None,
    ) -> str:
        if self._manual_pending.get(address, 0) > 0:
            return "Automatic update skipped because a manual upload is pending."
        if any(
            job.get("id") != exclude_job_id
            and job.get("address") == address
            and self._is_active_job(job)
            for job in self._jobs
        ):
            return "Automatic update merged because this display already has an active transfer."

        last_failure = self._last_failure_at.get(address)
        if last_failure is not None:
            elapsed = time.monotonic() - last_failure
            if elapsed < OFFLINE_BACKOFF_SECONDS:
                remaining = int(OFFLINE_BACKOFF_SECONDS - elapsed)
                return (
                    f"Automatic update skipped: display is unreachable or failed recently "
                    f"({int(elapsed)}s ago; backing off for {remaining}s)."
                )

        if transport_type != "gateway" and not self._is_local_device_in_range(address):
            return (
                "Automatic update skipped: display is out of Bluetooth range or powered off "
                "(no BLE advertisements detected)."
            )

        return ""

    async def _skip_automatic_update(self, job: dict[str, Any], message: str | None = None) -> dict[str, Any]:
        now = int(time.time())
        message = message or self._automatic_skip_reason(
            job["address"],
            exclude_job_id=job.get("id"),
            transport_type=job.get("transport_type"),
        )
        message = message or "Automatic update skipped because a newer transfer takes priority."
        job["status"] = "skipped"
        job["started_at"] = now
        job["finished_at"] = now
        job["log"] = [message]
        result = {
            "ok": True,
            "skipped": True,
            "address": job["address"],
            "log": list(job["log"]),
            "queue_job_id": job["id"],
            "queue_status": job["status"],
        }
        self._prune()
        await self._save_history()
        return result

    def async_forget_failures(self, addresses: set[str], resources: set[str]) -> None:
        """Drop the backoffs a gateway that was out of order has earned others."""
        for address in addresses:
            self._last_failure_at.pop(str(address).upper(), None)
        for resource in resources:
            self._gateway_failure_at.pop(resource, None)
            self._gateway_failure_streak.pop(resource, None)

    def _prune(self) -> None:
        # A job that outlived its own timeout without finalising is counted with
        # the completed ones here, so it ages out of history instead of being
        # kept forever as "active" (see _is_active_job).
        active = [job for job in self._jobs if self._is_active_job(job)]
        completed = [job for job in self._jobs if not self._is_active_job(job)]
        self._jobs = completed[-HISTORY_LIMIT:] + active
        # These dictionaries used to remember every display and gateway ever
        # seen, even after its final history entry had aged out. Keep state only
        # for resources that are still represented by the bounded queue.
        retained_addresses = {
            str(job.get("address") or "").upper() for job in self._jobs
        }
        retained_resources = {
            str(job.get("resource") or "") for job in self._jobs
        }
        self._device_locks = {
            key: lock for key, lock in self._device_locks.items()
            if key in retained_addresses or lock.locked()
        }
        self._locks = {
            key: lock for key, lock in self._locks.items()
            if key in retained_resources or lock.locked() or getattr(lock, "in_use", 0)
        }
        self._capacities = {
            key: value for key, value in self._capacities.items() if key in self._locks
            or key in retained_resources
        }
        self._last_finish_at = {
            key: value for key, value in self._last_finish_at.items()
            if key in retained_addresses
        }
        self._last_failure_at = {
            key: value for key, value in self._last_failure_at.items()
            if key in retained_addresses
        }
        self._gateway_failure_at = {
            key: value for key, value in self._gateway_failure_at.items()
            if key in retained_resources
        }
        # After _gateway_failure_at, not before: the streak is meaningless
        # without the timestamp it is measured from, and filtering it against
        # the unpruned dict would leave counts behind for gateways whose
        # timestamp had just been dropped.
        self._gateway_failure_streak = {
            key: value
            for key, value in self._gateway_failure_streak.items()
            if key in self._gateway_failure_at
        }

    def _save_history_soon(self) -> None:
        """Ask for a history write, without paying for one per caller.

        Callers that must land now (a restart repair, an explicit clear) still
        use _save_history directly; this is for the finish-a-job path, which on
        a shelf-wide send runs a hundred times in a few minutes.
        """
        pending = self._save_pending
        if pending is not None and not pending.done():
            return

        async def flush() -> None:
            try:
                await asyncio.sleep(HISTORY_SAVE_DEBOUNCE_SECONDS)
            except asyncio.CancelledError:
                # Shutting down mid-wait: write what we have rather than lose it.
                await self._save_history()
                raise
            await self._save_history()

        task = self.hass.async_create_task(flush(), f"{DOMAIN} queue history save")
        self._save_pending = task
        self._background_tasks.add(task)
        task.add_done_callback(self._background_tasks.discard)

    async def async_flush(self) -> None:
        """Write a coalesced history save that is still waiting (stop / unload).

        The debounced task would otherwise be cancelled or abandoned with the
        finished jobs of the last few seconds unwritten.
        """
        pending = self._save_pending
        if self._loaded and pending is not None and not pending.done():
            await self._save_history()

    async def _save_history(self) -> None:
        async with self._save_lock:
            completed = [job for job in self._jobs if job.get("status") not in {"queued", "writing"}]
            await self._history_store().async_save(
                {"jobs": completed[-HISTORY_LIMIT:]}
            )

    def async_cancel_job(self, job_id: str) -> bool:
        """Cancel a job that has not started writing yet.

        Only "queued" jobs are eligible - the same rule _preempt_automatic_update
        follows: once _execute has flipped a job to "writing", a physical
        BLE/gateway transfer may be mid-block, and abruptly cancelling it would
        leave the display's controller frozen instead of just failing cleanly.
        Cancelling here just interrupts a job still waiting for its device/
        transport lock, which is always safe - nothing has been sent yet.
        """
        job = next((j for j in self._jobs if j.get("id") == job_id), None)
        if job is None or job.get("status") != "queued":
            return False
        task = self._job_tasks.get(job_id)
        if task is None or task.done():
            return False
        task.cancel()
        return True

    async def async_clear_completed(self) -> None:
        await self._ensure_loaded()
        self._jobs = [job for job in self._jobs if job.get("status") in {"queued", "writing"}]
        await self._save_history()

    async def async_snapshot(self, include_logs: bool = True) -> dict[str, Any]:
        """The queue as the panel shows it.

        ``include_logs`` exists because the log lines are almost all of the
        weight: a hundred jobs carrying up to eighty lines each is around 140 kB
        of JSON, and the panel polls this once a second while anything is
        running - from whichever tab it is on, including tabs that cannot show a
        log. Those polls ask for the jobs without them and get a tenth of the
        payload; the queue tab, and the log export, still ask for everything.
        """
        await self._ensure_loaded()
        jobs = sorted(self._jobs, key=lambda job: job.get("created_at", 0), reverse=True)
        if not include_logs:
            # log_lines keeps the count visible, so the panel can still show
            # that there is a log to open without carrying its text around.
            jobs = [
                {**job, "log": [], "log_lines": len(job.get("log") or [])}
                for job in jobs
            ]
        # From self._jobs, not from the possibly log-stripped copy above.
        skipped_jobs = [job for job in self._jobs if job.get("status") == "skipped"]
        skipped_reasons = list({job["log"][0] for job in skipped_jobs if job.get("log")})
        skipped_devices = list({job.get("address", "") for job in skipped_jobs if job.get("address")})
        return {
            "backend_version": PANEL_VERSION,
            "jobs": jobs,
            "queued": sum(job.get("status") == "queued" for job in jobs),
            "writing": sum(job.get("status") == "writing" for job in jobs),
            "succeeded": sum(job.get("status") == "succeeded" for job in jobs),
            "failed": sum(job.get("status") == "failed" for job in jobs),
            "skipped": len(skipped_jobs),
            "skipped_reasons": skipped_reasons,
            "skipped_devices": skipped_devices,
        }


def get_transfer_queue(hass: HomeAssistant) -> TransferQueue:
    domain_data = hass.data.setdefault(DOMAIN, {})
    queue = domain_data.get(QUEUE_DATA_KEY)
    if queue is None:
        queue = TransferQueue(hass)
        domain_data[QUEUE_DATA_KEY] = queue
    return queue
