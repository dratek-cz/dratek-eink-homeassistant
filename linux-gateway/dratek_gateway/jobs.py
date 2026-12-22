"""Job record and its persistence.

Metadata lives in ``jobs.json`` (replaced atomically), payload bytes of jobs
that are not finished in ``payloads/<id>.bin``. Both are written with fsync
before a job is acknowledged, so an accepted job survives a power cut.
"""

from __future__ import annotations

import itertools
import json
import os
import re
import threading
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

JOB_ID_RE = re.compile(r"^[A-Za-z0-9_-]{1,64}$")
MAC_RE = re.compile(r"^(?:[0-9A-F]{2}:){5}[0-9A-F]{2}$")

QUEUED, RUNNING, CANCELLING, SUCCEEDED, FAILED = "queued", "running", "cancelling", "succeeded", "failed"
TERMINAL = frozenset({SUCCEEDED, FAILED})
MAX_LOG_LINES = 60


def normalize_mac(value: str) -> str | None:
    mac = str(value or "").strip().upper().replace("-", ":")
    if not MAC_RE.match(mac) or mac in {"00:00:00:00:00:00", "FF:FF:FF:FF:FF:FF"}:
        return None
    return mac


@dataclass(eq=False)
class Job:
    id: str
    address: str
    digest: str                      # sha256 over payload and parameters
    size: int
    sdk_type: int | None = None
    raw_type: int | None = None
    vendor_framed: bool | None = None
    software_version: int = 0
    partial: tuple[int, int, int, int, int] | None = None
    status: str = QUEUED
    phase: str = "queued"
    error: str = ""
    created_at: float = field(default_factory=time.time)
    updated_at: float = field(default_factory=time.time)
    started_at: float = 0.0
    finished_at: float = 0.0
    last_block: int = 0
    total_blocks: int = 0
    attempts: int = 0
    seq: int = 0
    retry_at: float = 0.0            # wall clock; 0 = eligible now
    restored: bool = False
    cancel_requested: bool = False
    capacity_refunds: int = 0
    log: list[str] = field(default_factory=list)
    # runtime only
    payload: bytes | None = field(default=None, repr=False)
    ready_mono: float = 0.0          # monotonic time the job became eligible
    not_before: float = 0.0          # monotonic

    def add_log(self, line: str) -> None:
        self.log.append(str(line))
        if len(self.log) > MAX_LOG_LINES:
            del self.log[: len(self.log) - MAX_LOG_LINES]

    def to_record(self) -> dict[str, Any]:
        return {
            "id": self.id, "address": self.address, "digest": self.digest, "size": self.size,
            "sdk_type": self.sdk_type, "raw_type": self.raw_type,
            "vendor_framed": self.vendor_framed, "software_version": self.software_version,
            "partial": list(self.partial) if self.partial else None,
            "status": self.status, "phase": self.phase, "error": self.error,
            "created_at": self.created_at, "updated_at": self.updated_at,
            "started_at": self.started_at, "finished_at": self.finished_at,
            "last_block": self.last_block, "total_blocks": self.total_blocks,
            "attempts": self.attempts, "seq": self.seq, "retry_at": self.retry_at,
            "log": self.log[-MAX_LOG_LINES:],
        }

    @classmethod
    def from_record(cls, rec: dict[str, Any]) -> "Job":
        partial = rec.get("partial")
        return cls(
            id=rec["id"], address=rec["address"], digest=rec["digest"], size=int(rec["size"]),
            sdk_type=rec.get("sdk_type"), raw_type=rec.get("raw_type"),
            vendor_framed=rec.get("vendor_framed"),
            software_version=int(rec.get("software_version") or 0),
            partial=tuple(partial) if partial else None,
            status=rec.get("status", QUEUED), phase=rec.get("phase", "queued"),
            error=rec.get("error", ""), created_at=rec.get("created_at", time.time()),
            updated_at=rec.get("updated_at", time.time()), started_at=rec.get("started_at", 0.0),
            finished_at=rec.get("finished_at", 0.0), last_block=int(rec.get("last_block", 0)),
            total_blocks=int(rec.get("total_blocks", 0)), attempts=int(rec.get("attempts", 0)),
            seq=int(rec.get("seq", 0)), retry_at=float(rec.get("retry_at", 0.0)),
            log=list(rec.get("log", [])), restored=True,
        )


class JobStore:
    """Synchronous, atomic, fsynced storage. Callers run it in a thread."""

    def __init__(self, state_dir: Path) -> None:
        self.dir = Path(state_dir)
        self.payload_dir = self.dir / "payloads"
        self.jobs_file = self.dir / "jobs.json"
        self.payload_dir.mkdir(parents=True, exist_ok=True)

    _counter = itertools.count()

    @classmethod
    def _atomic_write(cls, path: Path, data: bytes) -> None:
        # Unique name: a cancelled caller can leave a writer thread running.
        tmp = path.with_name(f"{path.name}.{os.getpid()}.{threading.get_ident()}.{next(cls._counter)}.tmp")
        fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        try:
            with os.fdopen(fd, "wb") as handle:
                handle.write(data)
                handle.flush()
                os.fsync(handle.fileno())
        except BaseException:
            try:
                os.unlink(tmp)
            except OSError:
                pass
            raise
        os.replace(tmp, path)

    def save_payload(self, job_id: str, payload: bytes) -> None:
        self._atomic_write(self.payload_dir / f"{job_id}.bin", payload)

    def load_payload(self, job_id: str) -> bytes | None:
        try:
            return (self.payload_dir / f"{job_id}.bin").read_bytes()
        except OSError:
            return None

    def delete_payload(self, job_id: str) -> None:
        try:
            (self.payload_dir / f"{job_id}.bin").unlink()
        except OSError:
            pass

    def save_jobs(self, records: list[dict[str, Any]], next_seq: int) -> None:
        blob = json.dumps({"version": 1, "next_seq": next_seq, "jobs": records}, separators=(",", ":"))
        self._atomic_write(self.jobs_file, blob.encode())

    def load_jobs(self) -> tuple[list[dict[str, Any]], int]:
        try:
            data = json.loads(self.jobs_file.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return [], 0
        if not isinstance(data, dict) or not isinstance(data.get("jobs"), list):
            return [], 0
        return [r for r in data["jobs"] if isinstance(r, dict) and "id" in r], int(data.get("next_seq", 0))

    def orphan_payloads(self, keep: set[str]) -> list[str]:
        return [p.stem for p in self.payload_dir.glob("*.bin") if p.stem not in keep]
