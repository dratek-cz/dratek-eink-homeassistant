"""Scan coordination: one radio scan serves every concurrent caller.

The panel, the integration's background discovery and the router can all ask
for a scan within the same few seconds. Each of them used to start its own
8-second scan. Here a running scan is shared, a fresh enough result is served
from cache (labelled with its age) and nothing scans while display transfers
are using the radio.
"""

from __future__ import annotations

import asyncio
import time
from collections.abc import Callable

from .errors import ApiError

MAX_REMEMBERED_DEVICES = 2000


class ScanCoordinator:
    def __init__(
        self,
        radio,
        *,
        cache_ttl: float,
        max_seconds: int,
        busy: Callable[[], bool],
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self._radio = radio
        self._ttl = cache_ttl
        self._max_seconds = max_seconds
        self._busy = busy
        self._clock = clock
        self._known: dict[str, dict] = {}
        self._last: dict | None = None
        self._inflight: asyncio.Task | None = None
        self.radio_scans = 0
        self.last_scan_started: float | None = None

    # --- lookup used for upload metadata -------------------------------------
    def lookup(self, address: str) -> dict | None:
        return self._known.get((address or "").upper())

    def last_scan_age(self) -> float | None:
        return None if self._last is None else round(self._clock() - self._last["at"], 3)

    async def scan(self, seconds: int | float = 8, *, fresh: bool = False) -> dict:
        seconds = max(1, min(self._max_seconds, int(seconds)))
        now = self._clock()
        if self._inflight is not None and not self._inflight.done():
            result = await asyncio.shield(self._inflight)
            return self._shape(result, cached=False, merged=True)
        if self._last is not None and not fresh and now - self._last["at"] <= self._ttl:
            return self._shape(self._last, cached=True, merged=False)
        if self._busy():
            # A scan would compete with running transfers for the radio.
            if self._last is not None:
                return self._shape(self._last, cached=True, merged=False, stale=True)
            raise ApiError(409, "gateway_busy", "Display transfers are using the radio and no scan is cached yet.")
        self._inflight = asyncio.create_task(self._do_scan(seconds))
        result = await asyncio.shield(self._inflight)
        return self._shape(result, cached=False, merged=False)

    async def _do_scan(self, seconds: int) -> dict:
        self.radio_scans += 1
        self.last_scan_started = self._clock()
        devices = await self._radio.scan(seconds)
        at = self._clock()
        for entry in devices:
            if entry.get("dratek"):
                self._known[entry["address"]] = {**entry, "seen": at}
        if len(self._known) > MAX_REMEMBERED_DEVICES:
            for address in sorted(self._known, key=lambda a: self._known[a]["seen"])[: len(self._known) - MAX_REMEMBERED_DEVICES]:
                del self._known[address]
        self._last = {"devices": devices, "at": at, "seconds": seconds}
        return self._last

    def _shape(self, result: dict, *, cached: bool, merged: bool, stale: bool = False) -> dict:
        age = round(self._clock() - result["at"], 3)
        return {
            "scan_seconds": result["seconds"],
            "device_count": len(result["devices"]),
            "devices": result["devices"],
            "cached": cached,
            "merged": merged,
            "stale": stale,
            "cache_age_seconds": 0.0 if not cached and not merged else age,
        }
