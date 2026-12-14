"""Structured progress and log levels for queued transfers (observation only).

Nothing in here sends anything or changes the transfer protocol. The transfer
code (transfer.py, the gateway firmware relayed by gateway.py, and the virtual
displays) already describes every step as a text line. The queue hands each of
those lines to :func:`observe_log_line`, which keeps ``job["progress"]`` up to
date *in memory only*:

    {
      "phase": "prepare" | "connect" | "transfer" | "finish",
      "phase_index": 0..3,
      "blocks_done": int, "blocks_total": int | None,
      "percent": int | None,              # 0..100, None until the block count is known
      "bytes_done": int | None, "bytes_total": int | None,
      "block_size": int | None,           # payload bytes per block, when known
      "first_block_at": float | None,     # first block seen, for the rate estimate
      "first_block_done": int | None,
      "updated_at": float,                # time.time()
    }

The panel receives it with the rest of the job (the queue snapshot sends whole
job dicts), and still falls back to reading the log when it is missing.

The module also decides at which level a step is written to home-assistant.log
(:class:`StepLogLevels`). That is independent of the job log, which always keeps
every line for the panel and the downloadable protocol.

It deliberately imports nothing from Home Assistant so it can be tested alone.
"""

from __future__ import annotations

import logging
import re
import time
from typing import Any

PHASES = ("prepare", "connect", "transfer", "finish")
_RANK = {name: index for index, name in enumerate(PHASES)}

# "Display accepted block 11/40 (27%)." (gateway), "Display acknowledged block
# 3/40 (7%)." (local Bluetooth, virtual displays), "Bluetooth queued block ...",
# "Final block handed off block 40/40 (100%)."
_BLOCK_RE = re.compile(
    r"^(?:Display accepted|Display acknowledged|Bluetooth queued|Final block handed off)"
    r"\s+block\s+(\d+)\s*/\s*(\d+)(?:\s*\((\d+)\s*%\))?",
    re.IGNORECASE,
)
_PAYLOAD_RE = re.compile(r"^Payload size:\s*(\d+)\s*bytes", re.IGNORECASE)
_PAYLOAD_LOADED_RE = re.compile(r"^Payload\s+(\d+)\s+bytes loaded", re.IGNORECASE)
# gateway: "Block size 244, payload 9472 bytes, blocks 40."
# local:   "Block size: 244. Payload: 9472 bytes, 40 blocks."
_BLOCK_SIZE_RE = re.compile(
    r"^Block size:?\s*(\d+)[,.]\s*payload:?\s*(\d+)\s*bytes,?\s*(?:blocks\s+(\d+)|(\d+)\s+blocks)",
    re.IGNORECASE,
)
_SIMULATING_RE = re.compile(r"^Simulating\s+(\d+)\s+blocks", re.IGNORECASE)
_RESUMING_RE = re.compile(r"resuming the prepared transfer at block\s+(\d+)\s*/\s*(\d+)", re.IGNORECASE)
# A new attempt starts again from the connection. Attempt 1 is the normal path.
_ATTEMPT_RE = re.compile(r"^(?:Transfer attempt|BLE connect attempt)\s+(\d+)\s*/\s*\d+", re.IGNORECASE)
_RESET_RE = re.compile(
    r"^(?:Retrying |Gateway upload attempt \d+/\d+ failed|Bluetooth connection slot)", re.IGNORECASE
)

_PHASE_RULES: tuple[tuple[re.Pattern[str], str], ...] = (
    (
        re.compile(
            r"^(?:Display confirmed|Full-screen image transfer completed|Partial image transfer completed|"
            r"Bluetooth released|Payload released|Gateway transfer job completed|Gateway transfer finished|"
            r"Transfer completed|Simulation finished|All image blocks were handed off)",
            re.IGNORECASE,
        ),
        "finish",
    ),
    (re.compile(r"^(?:Transfer mode|Display is resuming)", re.IGNORECASE), "transfer"),
    (
        re.compile(
            r"^(?:Connecting to|BLE connect attempt|Trying direct|Using service|Requesting block size|"
            r"Block size)",
            re.IGNORECASE,
        ),
        "connect",
    ),
    (
        re.compile(
            r"^(?:Packing|Payload size|Streaming binary|Gateway accepted transfer job|Transfer job .* started|"
            r"Payload \d+ bytes loaded|Largest free memory)",
            re.IGNORECASE,
        ),
        "prepare",
    ),
)


def _blank(now: float) -> dict[str, Any]:
    return {
        "phase": "prepare",
        "phase_index": 0,
        "blocks_done": 0,
        "blocks_total": None,
        "percent": None,
        "bytes_done": None,
        "bytes_total": None,
        "block_size": None,
        "first_block_at": None,
        "first_block_done": None,
        "updated_at": round(now, 3),
    }


def start_progress(job: dict[str, Any], now: float | None = None) -> dict[str, Any]:
    """Begin (or restart, for a new attempt) the progress of a job."""
    progress = _blank(time.time() if now is None else now)
    job["progress"] = progress
    return progress


def _set_phase(progress: dict[str, Any], phase: str, *, force: bool = False) -> None:
    if force or _RANK[phase] >= _RANK.get(progress.get("phase"), 0):
        progress["phase"] = phase
        progress["phase_index"] = _RANK[phase]


def _recompute_bytes(progress: dict[str, Any]) -> None:
    total = progress.get("bytes_total")
    total_blocks = progress.get("blocks_total")
    done = progress.get("blocks_done") or 0
    if not total or not total_blocks:
        progress["bytes_done"] = None
        return
    block_size = progress.get("block_size")
    if block_size and block_size > 4:
        progress["bytes_done"] = min(total, done * (block_size - 4))
    else:
        progress["bytes_done"] = min(total, round(total * done / total_blocks))


def observe_log_line(job: dict[str, Any], message: Any, now: float | None = None) -> bool:
    """Update ``job["progress"]`` from one transfer log line.

    Returns True when the progress changed. Unknown lines are ignored. Only
    memory is touched; nothing is written to storage here.
    """
    line = str(message or "").strip()
    if not line:
        return False
    stamp = time.time() if now is None else now
    progress = job.get("progress")
    if not isinstance(progress, dict):
        progress = _blank(stamp)
    before = dict(progress)

    block = _BLOCK_RE.match(line)
    if block:
        done, total = int(block.group(1)), int(block.group(2))
        if total > 0:
            done = max(0, min(done, total))
            if progress.get("first_block_at") is None or done < (progress.get("blocks_done") or 0):
                progress["first_block_at"] = round(stamp, 3)
                progress["first_block_done"] = done
            progress["blocks_done"] = done
            progress["blocks_total"] = total
            percent = int(block.group(3)) if block.group(3) is not None else round(100 * done / total)
            progress["percent"] = max(0, min(100, percent))
            _recompute_bytes(progress)
            _set_phase(progress, "transfer")
    else:
        size = _BLOCK_SIZE_RE.match(line)
        reset = _RESET_RE.match(line)
        attempt = _ATTEMPT_RE.match(line)
        resuming = _RESUMING_RE.search(line)
        if reset or (attempt and int(attempt.group(1)) > 1):
            # A new attempt: keep what is known about the payload, drop the
            # counts of the previous one.
            progress["blocks_done"] = 0
            progress["percent"] = 0 if progress.get("blocks_total") else None
            progress["bytes_done"] = 0 if progress.get("bytes_total") and progress.get("blocks_total") else None
            progress["first_block_at"] = None
            progress["first_block_done"] = None
            _set_phase(progress, "connect", force=True)
        elif size:
            progress["block_size"] = int(size.group(1))
            progress["bytes_total"] = int(size.group(2))
            progress["blocks_total"] = int(size.group(3) or size.group(4))
            _recompute_bytes(progress)
            progress["percent"] = round(100 * (progress.get("blocks_done") or 0) / progress["blocks_total"]) if progress["blocks_total"] else None
            _set_phase(progress, "connect")
        elif resuming:
            done, total = max(0, int(resuming.group(1)) - 1), int(resuming.group(2))
            if total > 0:
                progress["blocks_done"] = min(done, total)
                progress["blocks_total"] = total
                progress["percent"] = round(100 * progress["blocks_done"] / total)
                _recompute_bytes(progress)
                progress["first_block_at"] = round(stamp, 3)
                progress["first_block_done"] = progress["blocks_done"]
            _set_phase(progress, "transfer")
        else:
            payload = _PAYLOAD_RE.match(line) or _PAYLOAD_LOADED_RE.match(line)
            simulating = _SIMULATING_RE.match(line)
            if payload and not progress.get("bytes_total"):
                progress["bytes_total"] = int(payload.group(1))
            elif simulating:
                progress["blocks_total"] = int(simulating.group(1))
                progress["percent"] = 0
                _recompute_bytes(progress)
            for rule, phase in _PHASE_RULES:
                if rule.match(line):
                    _set_phase(progress, phase)
                    break
            if (
                progress.get("phase") == "finish"
                and progress.get("blocks_total")
                and re.match(r"^(?:Display confirmed|Full-screen|Partial image transfer completed)", line, re.IGNORECASE)
            ):
                # The display confirmed the whole image.
                progress["blocks_done"] = progress["blocks_total"]
                progress["percent"] = 100
                _recompute_bytes(progress)

    if progress == before and isinstance(job.get("progress"), dict):
        return False
    progress["updated_at"] = round(stamp, 3)
    job["progress"] = progress
    return True


def finish_progress(job: dict[str, Any], ok: bool, now: float | None = None) -> None:
    """Final state of a job. On success the bar ends at 100 %."""
    progress = job.get("progress")
    if not isinstance(progress, dict):
        return
    stamp = time.time() if now is None else now
    if ok:
        _set_phase(progress, "finish", force=True)
        if progress.get("blocks_total"):
            if int(progress.get("blocks_done") or 0) < int(progress["blocks_total"]):
                progress["blocks_acked"] = int(progress.get("blocks_done") or 0)
            progress["blocks_done"] = progress["blocks_total"]
            progress["percent"] = 100
            _recompute_bytes(progress)
    progress["updated_at"] = round(stamp, 3)


# ------------------------------------------------------------------ log level --

_ERROR_RE = re.compile(r"^(?:Transfer failed:|Gateway send failed:|Traceback)", re.IGNORECASE)
# Real problems only: failures, retries, timeouts, refusals, missing hardware.
_PROBLEM_RE = re.compile(
    r"fail|error|timed out|timeout|retr(?:y|ying)|could not|unavailable|rejected|refus|"
    r"not responding|did not|does not|exceed|invalid|unreachable|not answering|disconnect|"
    r"missing|temporarily|has not been seen|cancel|lost the|fallback|update the gateway|"
    r"firmware .* required",
    re.IGNORECASE,
)
_NOISE_RE = re.compile(r"^Notification:", re.IGNORECASE)


class StepLogLevels:
    """Level for each line written to home-assistant.log (one instance per job run).

    Real problems stay WARNING (ERROR for a final failure). Ordinary steps are
    INFO; the per-block lines are DEBUG except at every 25 % and at the end.
    This only chooses the level of the Home Assistant log line; the job log
    shown in the panel is filled separately and keeps every line.
    """

    STEP = 25

    def __init__(self) -> None:
        self._bucket = 0

    def level(self, message: Any) -> int:
        line = str(message or "").strip()
        if _ERROR_RE.match(line):
            return logging.ERROR
        block = _BLOCK_RE.match(line)
        if block:
            done, total = int(block.group(1)), int(block.group(2))
            percent = int(block.group(3)) if block.group(3) is not None else (round(100 * done / total) if total else 0)
            bucket = min(percent, 100) // self.STEP
            if bucket < self._bucket:  # a new attempt started over
                self._bucket = 0
            if done >= total or bucket > self._bucket:
                self._bucket = bucket
                return logging.INFO
            return logging.DEBUG
        if _NOISE_RE.match(line):
            return logging.DEBUG
        if _PROBLEM_RE.search(line):
            return logging.WARNING
        return logging.INFO
