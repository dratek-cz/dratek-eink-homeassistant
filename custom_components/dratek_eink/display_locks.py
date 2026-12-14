"""Persisted per-display content locks shared by every send path.

A lock protects what is on a display from being replaced: bulk sends skip it,
and the websocket commands, the service and the transfer queue refuse new
content with ``display_locked`` unless the caller explicitly passes
``override_lock`` (the panel does that only after the user confirmed "Unlock
and send"). The automatic refresh of the content that is already on the display
keeps running - a locked display still shows current values.

The lock is deliberately a separate record, not a field inside a display draft:
it has to be readable synchronously by the automation without loading the
(large) project store, it survives a draft being deleted or replaced, and a
missing record simply means "unlocked", so no migration is needed. It is not
the route lock of ``gateway_preferences`` - that one pins a radio, this one
pins the content.
"""

from __future__ import annotations

import contextvars
import logging
import time
from typing import Any

from homeassistant.core import HomeAssistant
from homeassistant.helpers.storage import Store

from .const import DOMAIN

_LOGGER = logging.getLogger(__name__)

STORE_KEY = "dratek_eink.display_locks"
STORE_VERSION = 1
STORE_DATA_KEY = "display_locks_store"
CACHE_DATA_KEY = "display_locks_cache"
ANNOUNCED_DATA_KEY = "display_locks_announced"
LOCK_ERROR_CODE = "display_locked"
LOCK_ERROR_TEXT = "Displej je zamčený proti změně obsahu. Nejdřív ho odemkněte."
# One request may touch at most this many displays (a shelf is ~100).
MAX_LOCK_ADDRESSES = 300

# Set by async_reject_if_locked when the caller passed ``override_lock: true``,
# so the transfer queue (the last line of defence) lets that one request through
# without every call site having to thread the flag down. Each websocket
# command runs in its own task, so the value never leaks into another request.
LOCK_OVERRIDE: contextvars.ContextVar[bool] = contextvars.ContextVar(
    "dratek_eink_lock_override", default=False
)


def normalize_display_locks(value: Any) -> dict[str, int]:
    """Normalize stored locks to {ADDRESS: locked_at_unix}; junk is dropped."""
    source = value.get("locks") if isinstance(value, dict) else None
    if not isinstance(source, dict):
        return {}
    result: dict[str, int] = {}
    for address, since in source.items():
        key = str(address or "").strip().upper()
        if not key:
            continue
        result[key] = int(since) if isinstance(since, (int, float)) and not isinstance(since, bool) else 0
    return result


def normalize_lock_addresses(value: Any, limit: int = MAX_LOCK_ADDRESSES) -> list[str]:
    """Upper-case, strip, de-duplicate (order kept) and drop empty addresses."""
    seen: dict[str, None] = {}
    for item in value if isinstance(value, (list, tuple)) else []:
        key = str(item or "").strip().upper()
        if key and len(key) <= 64:
            seen.setdefault(key, None)
    return list(seen)[:limit]


def _store(hass: HomeAssistant) -> Store:
    domain_data = hass.data.setdefault(DOMAIN, {})
    store = domain_data.get(STORE_DATA_KEY)
    if store is None:
        store = Store(hass, STORE_VERSION, STORE_KEY)
        domain_data[STORE_DATA_KEY] = store
    return store


async def async_load_display_locks(hass: HomeAssistant) -> dict[str, int]:
    """Load the locks once; later calls are served from the shared cache."""
    domain_data = hass.data.setdefault(DOMAIN, {})
    cached = domain_data.get(CACHE_DATA_KEY)
    if isinstance(cached, dict):
        return dict(cached)
    try:
        locks = normalize_display_locks(await _store(hass).async_load())
    except Exception:  # a corrupt file must not stop sending; = nothing locked
        _LOGGER.exception("Display locks could not be loaded; treating all displays as unlocked.")
        locks = {}
    domain_data[CACHE_DATA_KEY] = locks
    return dict(locks)


async def async_is_display_locked(hass: HomeAssistant, address: Any) -> bool:
    key = str(address or "").strip().upper()
    if not key or not isinstance(getattr(hass, "data", None), dict):
        return False  # no usable hass (e.g. a bare mock): nothing can be locked
    return key in await async_load_display_locks(hass)


async def async_locked_addresses(hass: HomeAssistant, addresses: Any) -> list[str]:
    """The subset of ``addresses`` that is locked, normalized, order kept."""
    locks = await async_load_display_locks(hass)
    return [item for item in normalize_lock_addresses(addresses) if item in locks]


async def async_set_display_locks(
    hass: HomeAssistant, addresses: Any, locked: bool
) -> dict[str, Any]:
    """Lock or unlock displays; returns the addresses that really changed."""
    wanted = normalize_lock_addresses(addresses)
    locks = await async_load_display_locks(hass)
    changed: list[str] = []
    now = int(time.time())
    for address in wanted:
        if locked and address not in locks:
            locks[address] = now
            changed.append(address)
        elif not locked and address in locks:
            locks.pop(address)
            changed.append(address)
    if changed:
        await _store(hass).async_save({"locks": locks})
        hass.data.setdefault(DOMAIN, {})[CACHE_DATA_KEY] = dict(locks)
        announced = hass.data.setdefault(DOMAIN, {}).setdefault(ANNOUNCED_DATA_KEY, set())
        for address in changed:
            announced.discard(address)
    return {"addresses": wanted, "changed": changed, "locked": bool(locked)}


def note_lock_skip(hass: HomeAssistant, address: Any) -> bool:
    """True only the first time a locked display is skipped (log once, no spam)."""
    key = str(address or "").strip().upper()
    announced = hass.data.setdefault(DOMAIN, {}).setdefault(ANNOUNCED_DATA_KEY, set())
    if key in announced:
        return False
    announced.add(key)
    return True


async def async_reject_if_locked(
    hass: HomeAssistant,
    connection: Any,
    msg: dict[str, Any],
    address: Any,
) -> bool:
    """Answer a websocket command with ``display_locked`` when it must not run.

    Returns True when the request was rejected (the caller just returns).
    ``override_lock: true`` in the message is the user's confirmed override.
    """
    if msg.get("override_lock") is True:
        LOCK_OVERRIDE.set(True)
        return False
    if not await async_is_display_locked(hass, address):
        return False
    connection.send_error(msg["id"], LOCK_ERROR_CODE, LOCK_ERROR_TEXT)
    return True
