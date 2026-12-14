"""One place that hands out the HTTP client session, with a network fallback.

Home Assistant's shared aiohttp session builds its DNS resolver on top of the
zeroconf instance (HassAsyncDNSResolver). On a machine where UDP port 5353 is
taken by another process (Docker host network next to Avahi, a second mDNS
stack, a VLAN without multicast, ...) zeroconf cannot start, so the very first
``async_get_clientsession(hass)`` raises ``OSError: [Errno 98]`` and keeps
raising it on every call - and every attempt makes zeroconf log another error.

This integration talks to gateways by IP address and to a few internet
services; it needs no mDNS. So when the shared session cannot be created we use
a private session with the plain system resolver (getaddrinfo) instead, remember
that the shared one failed, and only try it again after a while.

When Home Assistant's session works, it is returned untouched.
"""

from __future__ import annotations

import logging
import time
from typing import Any

from .const import DOMAIN

_LOGGER = logging.getLogger(__name__)

STATE_KEY = "http_session_state"
# How long to trust "the shared session is broken" before trying it again.
RETRY_SECONDS = 600

MDNS_WARNING = (
    "HA zeroconf není dostupný (port 5353 obsazen?) – DRATEK eInk používá "
    "záložní síťový režim (systémové DNS, hledání gatewayí skenem sítě). "
    "Další podrobnosti jen na úrovni debug."
)


def _state(hass: Any) -> dict[str, Any]:
    domain_data = hass.data.setdefault(DOMAIN, {})
    return domain_data.setdefault(
        STATE_KEY,
        {"failed_at": None, "session": None, "warned": False, "mdns_failed_at": None},
    )


def _now() -> float:
    return time.monotonic()


def _recently(stamp: float | None) -> bool:
    return stamp is not None and (_now() - stamp) < RETRY_SECONDS


def warn_once(hass: Any, reason: object) -> None:
    """Log the human sentence once at WARNING, everything else at debug."""
    state = _state(hass)
    if not state["warned"]:
        state["warned"] = True
        _LOGGER.warning("%s (%s)", MDNS_WARNING, _short(reason))
    else:
        _LOGGER.debug("Network fallback still active: %s", _short(reason))


def _short(reason: object) -> str:
    text = str(reason).strip()
    return f"{type(reason).__name__}: {text}" if isinstance(reason, BaseException) else text


def mdns_available(hass: Any) -> bool:
    """False for RETRY_SECONDS after zeroconf was found unusable."""
    return not _recently(_state(hass)["mdns_failed_at"])


def mark_mdns_unavailable(hass: Any, reason: object) -> None:
    state = _state(hass)
    state["mdns_failed_at"] = _now()
    warn_once(hass, reason)


def mark_mdns_available(hass: Any) -> None:
    _state(hass)["mdns_failed_at"] = None


def _build_fallback_session() -> Any:
    # Imported here so modules that only need the pure helpers (and tests with
    # a tiny Home Assistant stub) do not need aiohttp at import time.
    import aiohttp

    # ThreadedResolver = socket.getaddrinfo in an executor: no mDNS socket.
    connector = aiohttp.TCPConnector(
        resolver=aiohttp.ThreadedResolver(),
        limit=100,
        limit_per_host=10,
        ttl_dns_cache=300,
    )
    return aiohttp.ClientSession(
        connector=connector,
        timeout=aiohttp.ClientTimeout(total=60, connect=10),
        headers={"User-Agent": "HomeAssistant-DRATEK-eInk"},
    )


def _fallback_session(hass: Any) -> Any:
    state = _state(hass)
    session = state["session"]
    if session is None or session.closed:
        session = _build_fallback_session()
        state["session"] = session
    return session


def async_get_session(hass: Any) -> Any:
    """Return a usable aiohttp session; never raises because of zeroconf."""
    state = _state(hass)
    if _recently(state["failed_at"]):
        return _fallback_session(hass)
    try:
        from homeassistant.helpers.aiohttp_client import async_get_clientsession

        session = async_get_clientsession(hass)
    except Exception as exc:  # OSError(98) from zeroconf, ImportError, ...
        state["failed_at"] = _now()
        mark_mdns_unavailable(hass, exc)
        return _fallback_session(hass)
    if state["failed_at"] is not None:
        state["failed_at"] = None
        _LOGGER.info("Home Assistant HTTP session works again; leaving fallback mode.")
        _release_fallback(hass)
    return session


def _release_fallback(hass: Any) -> None:
    """Close the private session once the shared one is back (best effort)."""
    state = _state(hass)
    session, state["session"] = state["session"], None
    if session is not None and not session.closed:
        try:
            hass.async_create_task(session.close())
        except Exception:  # pragma: no cover - only if hass is shutting down
            pass


async def async_close_session(hass: Any) -> None:
    """Close the private session (unload / Home Assistant stop)."""
    domain_data = hass.data.get(DOMAIN)
    if not isinstance(domain_data, dict):
        return
    state = domain_data.get(STATE_KEY)
    if not isinstance(state, dict):
        return
    session, state["session"] = state.get("session"), None
    if session is not None and not session.closed:
        await session.close()
