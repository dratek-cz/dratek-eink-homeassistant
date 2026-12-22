"""Pairing token, rate limiting of wrong guesses, stable gateway identity.

The token is generated once on the Pi and stored in a file readable only by the
service user. It is shown on the Pi's console (``dratek-gateway show-token``)
and typed into Home Assistant once. It is accepted only in the Authorization
header (``Bearer``) or ``X-Dratek-Token``; never from the URL, and it is never
written to the log, to mDNS TXT records or to any API answer.
"""

from __future__ import annotations

import hashlib
import hmac
import os
import re
import secrets
import time
import uuid
from collections import deque
from collections.abc import Mapping
from pathlib import Path


class TokenStore:
    def __init__(self, path: Path) -> None:
        self._path = Path(path)
        self._digest: bytes = b""
        self._load_or_create()

    def _load_or_create(self) -> None:
        try:
            token = self._path.read_text(encoding="utf-8").strip()
        except FileNotFoundError:
            token = ""
        if len(token) < 16:
            token = self._write_new()
        self._digest = hashlib.sha256(token.encode()).digest()

    def _write_new(self) -> str:
        token = secrets.token_urlsafe(24)
        self._path.parent.mkdir(parents=True, exist_ok=True)
        tmp = self._path.with_suffix(".tmp")
        fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            handle.write(token + "\n")
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(tmp, self._path)
        return token

    def read_token(self) -> str:
        """For the console command only."""
        return self._path.read_text(encoding="utf-8").strip()

    def rotate(self) -> str:
        token = self._write_new()
        self._digest = hashlib.sha256(token.encode()).digest()
        return token

    def verify(self, candidate: str | None) -> bool:
        # Comparing fixed-length digests keeps the comparison constant-time
        # regardless of what length the caller sent.
        probe = hashlib.sha256((candidate or "").encode()).digest()
        return hmac.compare_digest(probe, self._digest)

    def __repr__(self) -> str:  # never leak through logging of the object
        return "TokenStore(<hidden>)"


def extract_token(headers: Mapping[str, str]) -> str | None:
    lowered = {k.lower(): v for k, v in headers.items()}
    auth = lowered.get("authorization", "")
    if auth[:7].lower() == "bearer ":
        return auth[7:].strip()
    return lowered.get("x-dratek-token") or None


class AuthLimiter:
    """Locks a client address out for a while after repeated wrong tokens."""

    def __init__(self, max_failures: int = 10, window: float = 60.0, lockout: float = 30.0, clock=time.monotonic) -> None:
        self._max = max_failures
        self._window = window
        self._lockout = lockout
        self._clock = clock
        self._failures: dict[str, deque[float]] = {}
        self._locked_until: dict[str, float] = {}

    def locked(self, client: str) -> bool:
        until = self._locked_until.get(client)
        if until is None:
            return False
        if self._clock() >= until:
            del self._locked_until[client]
            return False
        return True

    def record_failure(self, client: str) -> None:
        now = self._clock()
        events = self._failures.setdefault(client, deque())
        events.append(now)
        while events and now - events[0] > self._window:
            events.popleft()
        if len(events) >= self._max:
            self._locked_until[client] = now + self._lockout
            events.clear()
        if len(self._failures) > 1024:  # bound memory against address churn
            self._failures.pop(next(iter(self._failures)))

    def record_success(self, client: str) -> None:
        self._failures.pop(client, None)


def stable_gateway_id(state_dir: Path, machine_id_path: str = "/etc/machine-id") -> str:
    """One identity per Pi, independent of IP address and of service reinstalls.

    Derived from the machine id when readable (the value itself is hashed, so
    the id says nothing about the machine); otherwise a random id persisted in
    the state directory.
    """
    state_dir = Path(state_dir)
    stored = state_dir / "gateway_id"
    try:
        value = stored.read_text(encoding="utf-8").strip()
        if re.fullmatch(r"pro-[0-9a-f]{12}", value):
            return value
    except FileNotFoundError:
        pass
    try:
        machine = Path(machine_id_path).read_text(encoding="utf-8").strip()
    except OSError:
        machine = ""
    if machine:
        value = "pro-" + hashlib.sha256(("dratek-gateway:" + machine).encode()).hexdigest()[:12]
    else:
        value = "pro-" + uuid.uuid4().hex[:12]
    state_dir.mkdir(parents=True, exist_ok=True)
    stored.write_text(value + "\n", encoding="utf-8")
    return value
