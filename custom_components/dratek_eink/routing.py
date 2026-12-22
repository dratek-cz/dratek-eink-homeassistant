"""Pure helpers for deciding which transport may own a display."""

from __future__ import annotations

from contextvars import ContextVar
from typing import Any

from .const import LOCAL_ROUTE_ID


def paths_allowed_by_gateway_lock(
    paths: list[dict[str, Any]], selected_gateway_id: str
) -> list[dict[str, Any]]:
    """Return only paths that belong to a display's manual route lock.

    An empty selection means automatic routing and therefore keeps every
    measured path.  A manual selection is exclusive: observations reported by
    another gateway must not make that gateway treat the display as its own.
    """
    selected = str(selected_gateway_id or "").strip()
    if not selected:
        return list(paths)
    if selected == LOCAL_ROUTE_ID:
        return [path for path in paths if path.get("type") == "local"]
    return [
        path
        for path in paths
        if path.get("type") == "gateway"
        and str(path.get("id") or path.get("gateway_id") or "") == selected
    ]


def route_rssi(path: dict[str, Any]) -> float:
    """Signal strength as a sortable number; an unreadable reading sorts last."""
    try:
        return float(path.get("rssi"))
    except (TypeError, ValueError):
        return -999.0


def route_preference_key(path: dict[str, Any]) -> tuple[bool, float]:
    """Sort key for choosing between transports - use with ``reverse=True``.

    A path measured in the current scan beats one carried forward from the
    discovery cache even when the retained reading is numerically stronger;
    RSSI only decides between paths of equal freshness.

    This rule existed in three separate copies - the transfer queue's
    ``_select_gateway_route``, the scheduler's ``_async_gateway_routes``, and
    the connection map - and the map's copy had drifted: it ignored RSSI
    entirely and took whichever gateway happened to come first in the store.
    The map could therefore name a different gateway than the one that would
    actually carry the write.
    """
    return (not bool(path.get("temporarily_unseen")), route_rssi(path))


# --- gateway kinds and slot capacity ----------------------------------------

PRO_CHIP = "dratekpro"
# The most writes one gateway may carry at once. Ten is the highest concurrency
# measured on one Raspberry Pi 3 adapter, not a promise about every adapter.
GATEWAY_MAX_SLOTS = 10

# Raspberry Pi job phases in which the job is only waiting (status "queued") and
# holds none of the Pi's slots: the display did not answer and is being retried
# later, the adapter is down, or it is a large display over the Pi's limit for
# large displays. While the Pi reports one of these, Home Assistant hands its own
# slot back too (see queue.SlotLease) so the wait does not starve other displays.
PRO_PARKED_PHASES = frozenset({"deferred_unreachable", "waiting_adapter", "waiting_large"})

# The slot lease of the transfer attempt running in the current task, if the
# queue created one. The gateway runner reads it; it is None outside the queue.
SLOT_LEASE: ContextVar[Any] = ContextVar("dratek_eink_slot_lease", default=None)


def normalize_chip(value: Any) -> str:
    """A gateway chip as one comparable key.

    ESP gateways report "esp32" / "esp32s3" and are returned lower-cased and
    otherwise untouched. Every spelling of the Raspberry Pi gateway
    ("dratekpro", "DRATEK-PRO", "dratek_pro", "Dratek Pro") becomes
    ``dratekpro``.
    """
    text = str(value or "").strip().lower()
    squashed = "".join(ch for ch in text if ch.isalnum())
    if squashed == PRO_CHIP:
        return PRO_CHIP
    return text


def is_pro_chip(value: Any) -> bool:
    return normalize_chip(value) == PRO_CHIP


def _positive_int(value: Any) -> int | None:
    if isinstance(value, bool):
        return None
    try:
        number = int(value)
    except (TypeError, ValueError):
        return None
    return number if number > 0 else None


def route_capacity(route: dict[str, Any]) -> int:
    """How many writes may run through this route at once.

    An ESP32 gateway, a route that does not say what it is, and a Raspberry Pi
    gateway that has not reported its ``max_parallel`` all stay at one. Only a
    gateway that identified itself as DRATEK Gateway PRO *and* advertised a
    number gets more, and never more than GATEWAY_MAX_SLOTS.
    """
    if not is_pro_chip(route.get("chip")):
        return 1
    advertised = _positive_int(route.get("max_parallel"))
    if advertised is None:
        advertised = _positive_int(route.get("capacity"))
    if advertised is None:
        return 1
    return min(advertised, GATEWAY_MAX_SLOTS)
