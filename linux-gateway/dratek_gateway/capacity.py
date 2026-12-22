"""Adaptive limit of simultaneous display connections.

The limit starts at the ceiling (never above the verified ten). Connection
attempts that time out while other connections are open point at the adapter
rather than at one absent display; two of those in a row shrink the limit.
Running transfers are never touched - the limit only gates new connections.
After a quiet period with successful connections the limit grows back one step
at a time.
"""

from __future__ import annotations


class CapacityController:
    def __init__(
        self,
        ceiling: int,
        floor: int = 1,
        *,
        recover_after: float = 30.0,
        cooldown: float = 8.0,
        successes_to_recover: int = 3,
        timeouts_to_shrink: int = 2,
    ) -> None:
        self.configured_ceiling = int(ceiling)
        self.ceiling = int(ceiling)
        self.floor = max(1, min(int(floor), self.ceiling))
        self.current = self.ceiling
        self._recover_after = recover_after
        self._cooldown = cooldown
        self._successes_needed = successes_to_recover
        self._timeouts_needed = timeouts_to_shrink
        self._consecutive_timeouts = 0
        self._successes = 0
        self._last_shrink = float("-inf")
        self._last_timeout = float("-inf")
        self._last_grow = float("-inf")
        self.reductions = 0
        self.history: list[tuple[float, int]] = []

    # --- adapter availability -------------------------------------------------
    def set_radio_available(self, available: bool, now: float) -> None:
        """Zero capacity while no adapter is usable; come back gradually."""
        if not available:
            if self.ceiling != 0:
                self.ceiling = 0
                self._set(0, now)
            return
        if self.ceiling == 0:
            self.ceiling = self.configured_ceiling
            # After an outage restart from the floor, not from the old value.
            self._set(self.floor, now)
            self._last_grow = now
            self._successes = 0

    # --- feedback ---------------------------------------------------------------
    def on_connect_ok(self) -> None:
        self._consecutive_timeouts = 0
        self._successes += 1

    def on_connect_timeout(self, other_connections: int, now: float) -> bool:
        """Record a timed-out connection attempt.

        Returns True when the timeout may be the adapter's doing (other
        connections were open), so the caller need not count it against the
        display.
        """
        self._last_timeout = now
        if other_connections < 2:
            # One display not answering while the adapter is nearly idle says
            # nothing about the adapter.
            self._consecutive_timeouts = 0
            return False
        self._consecutive_timeouts += 1
        if self._consecutive_timeouts >= self._timeouts_needed and now - self._last_shrink >= self._cooldown:
            self._consecutive_timeouts = 0
            self._successes = 0
            self._last_shrink = now
            target = max(self.floor, min(self.current - 1, int(self.current * 0.7)))
            if target < self.current:
                self.reductions += 1
                self._set(target, now)
        return True

    def tick(self, now: float) -> bool:
        """Grow back one step when things have been quiet. True if it changed."""
        if self.current >= self.ceiling or self.ceiling == 0:
            return False
        quiet_since = max(self._last_shrink, self._last_timeout, self._last_grow)
        if now - quiet_since >= self._recover_after and self._successes >= self._successes_needed:
            self._last_grow = now
            self._successes = 0
            self._set(self.current + 1, now)
            return True
        return False

    def next_tick_in(self, now: float) -> float | None:
        if self.current >= self.ceiling or self.ceiling == 0:
            return None
        quiet_since = max(self._last_shrink, self._last_timeout, self._last_grow)
        return max(0.0, quiet_since + self._recover_after - now)

    def _set(self, value: int, now: float) -> None:
        self.current = max(0, min(value, self.ceiling))
        self.history.append((now, self.current))
        del self.history[:-100]
