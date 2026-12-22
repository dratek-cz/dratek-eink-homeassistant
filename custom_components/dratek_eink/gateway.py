from __future__ import annotations

import asyncio
import hashlib
import json
import functools
import logging
import queue
import tempfile
import threading
from pathlib import Path
import re
import socket
import subprocess
import sys
import time
import uuid
from typing import Any
from urllib.parse import quote

from aiohttp import FormData
from homeassistant.core import HomeAssistant
from homeassistant.helpers.storage import Store
from PIL import Image

from . import quicklz
from .const import DOMAIN
from .discovery import resolve_raw_type
from .http_session import (
    async_get_session,
    mark_mdns_available,
    mark_mdns_unavailable,
    mdns_available,
)
from .render import pack_bwr_image, pack_bwr_region, packing_description
from .routing import GATEWAY_MAX_SLOTS, PRO_CHIP, PRO_PARKED_PHASES, SLOT_LEASE, is_pro_chip, normalize_chip, route_capacity

_LOGGER = logging.getLogger(__name__)

GATEWAY_STORE_KEY = "dratek_eink.gateways"
GATEWAY_STORE_VERSION = 1
DEFAULT_TIMEOUT = 8
# How long a status probe waits for the gateway's own HTTP lock before giving
# up and reporting "busy" rather than queueing. Short on purpose: this is the
# request the panel's online/offline dot is drawn from.
GATEWAY_BUSY_WAIT_SECONDS = 3
# How long to wait before asking a gateway that just failed to answer a second
# time. Long enough for a single dropped frame to be past, short enough that
# the monitor sweep does not visibly stall.
GATEWAY_RETRY_DELAY_SECONDS = 1.5
DISCOVERY_SERVICE = "_dratek-eink-gateway._tcp.local."
# A DRATEK Gateway PRO that is holding all the jobs it accepts answers 429/503
# to an upload; wait for a slot rather than failing the display.
PRO_NOT_FLASHABLE_MESSAGE = (
    "DRATEK Gateway PRO is a service on a Raspberry Pi. It cannot be flashed over USB, "
    "set up over Web Serial, given Wi-Fi settings or updated over the air like an ESP32; "
    "update the service on the Pi instead."
)
PRO_QUEUE_FULL_RETRIES = 12
PRO_QUEUE_FULL_WAIT_SECONDS = 5
# A transfer through a Raspberry Pi gateway is judged by progress, not by one
# fixed budget: scanning and connecting (several seconds per display, longer
# when ten connect at once) count as progress, a transfer that reports nothing
# new for this long is stalled, and nothing runs longer than the hard limit.
PRO_STALL_SECONDS = 150
PRO_MAX_TRANSFER_SECONDS = 600
FIRMWARE_DIR = Path(__file__).parent / "firmware"
FLASH_JOBS_KEY = "dratek_eink_flash_jobs"
OTA_JOBS_KEY = "dratek_eink_ota_jobs"
ESPTOOL_FLASH_BAUD = "115200"
# Clear NVS and OTA metadata in the same write operation as the firmware.
NVS_ERASE_OFFSET = 0x9000
NVS_ERASE_SIZE = 0x7000
FLASH_PART_ORDER = ("bootloader", "partitions", "app")
FLASH_PROFILES = {
    "esp32": {
        "label": "ESP32 / ESP32-WROOM",
        "chip": "esp32",
        "files": {
            "bootloader": (0x1000, FIRMWARE_DIR / "dratek-eink-gateway-esp32-bootloader.bin"),
            "partitions": (0x8000, FIRMWARE_DIR / "dratek-eink-gateway-esp32-partitions.bin"),
            "app": (0x10000, FIRMWARE_DIR / "dratek-eink-gateway-esp32.bin"),
        },
    },
    "esp32s3": {
        "label": "ESP32-S3",
        "chip": "esp32s3",
        "files": {
            "bootloader": (0x0, FIRMWARE_DIR / "dratek-eink-gateway-esp32s3-bootloader.bin"),
            "partitions": (0x8000, FIRMWARE_DIR / "dratek-eink-gateway-esp32s3-partitions.bin"),
            "app": (0x10000, FIRMWARE_DIR / "dratek-eink-gateway-esp32s3.bin"),
        },
    },
}


# The chip an ESP32 application image was built for, as the second-stage
# bootloader reads it: byte 0 is the 0xE9 magic and bytes 12-13 are the chip id
# in the extended header. Writing an image with the wrong id into an OTA slot
# and then booting it is not a failed update - it is a chip that cannot start,
# and the only way back is a cable.
ESP_IMAGE_MAGIC = 0xE9
ESP_IMAGE_CHIP_IDS = {
    "esp32": 0x0000,
    "esp32s2": 0x0002,
    "esp32c3": 0x0005,
    "esp32s3": 0x0009,
}


def esp_image_chip(image: bytes) -> str:
    """Which chip this application image is for, read from the image itself.

    Empty for anything that is not a recognisable ESP32 application image, so
    callers can refuse rather than guess.
    """
    if len(image) < 14 or image[0] != ESP_IMAGE_MAGIC:
        return ""
    chip_id = int.from_bytes(image[12:14], "little")
    for name, value in ESP_IMAGE_CHIP_IDS.items():
        if value == chip_id:
            return name
    return ""


def _gateway_store(hass: HomeAssistant) -> Store:
    return Store(hass, GATEWAY_STORE_VERSION, GATEWAY_STORE_KEY)


async def async_load_gateways(hass: HomeAssistant) -> list[dict[str, Any]]:
    data = await _gateway_store(hass).async_load()
    if not isinstance(data, dict):
        return []
    gateways = data.get("gateways", [])
    return gateways if isinstance(gateways, list) else []


async def async_save_gateways(hass: HomeAssistant, gateways: list[dict[str, Any]]) -> None:
    await _gateway_store(hass).async_save({"gateways": gateways})


def _gateway_store_lock(hass: HomeAssistant) -> asyncio.Lock:
    """Serialises read-modify-write on the gateway store - and nothing else.

    Every hold has to be short. This lock is what every panel action takes to
    add, rename or delete a gateway, so anything slow underneath it is felt
    directly as an unresponsive gateway page. Network probing takes
    _gateway_probe_lock instead.
    """
    return hass.data.setdefault(DOMAIN, {}).setdefault(
        "gateway_refresh_lock", asyncio.Lock()
    )


def _gateway_probe_lock(hass: HomeAssistant) -> asyncio.Lock:
    """Serialises the slow part: status polls plus the mDNS discovery sweep.

    Held for tens of seconds when a gateway is unreachable, so it is kept
    strictly separate from the store lock. Its only job is to stop two monitor
    cycles - or a monitor cycle and a panel refresh - from sweeping at once.
    """
    return hass.data.setdefault(DOMAIN, {}).setdefault(
        "gateway_probe_lock", asyncio.Lock()
    )


def _http_lock_key(base_url: str) -> str:
    return str(base_url or "").strip().lower().removeprefix("http://").rstrip("/")


def _note_gateway_http_kind(hass: HomeAssistant, base_url: str, chip: Any) -> None:
    """Remember whether the box at this address may be asked several things at once."""
    parallel: set[str] = hass.data.setdefault(DOMAIN, {}).setdefault(
        "gateway_http_parallel", set()
    )
    key = _http_lock_key(base_url)
    if is_pro_chip(chip):
        parallel.add(key)
    else:
        parallel.discard(key)


def _gateway_http_lock(hass: HomeAssistant, base_url: str) -> asyncio.Lock:
    """One HTTP request at a time, per gateway box.

    The ESP32 runs the synchronous Arduino WebServer: it serves one connection
    at a time and does not queue the rest. Measured against three live
    gateways - probe them one at a time and every answer comes back in about
    100 ms; let two callers overlap and the box stops answering *entirely*, for
    as long as requests keep arriving. It recovers only once they stop.

    Nothing here used to coordinate. The monitor's status sweep, the route
    lookup's BLE scan, a transfer upload and that transfer's own once-a-second
    progress poll could all be in flight at the same box at once, and a
    shelf-wide send made that the normal state. What the panel then showed was
    a gateway that is powered on, answering pings, and marked offline - because
    every status poll spent its whole eight-second timeout waiting on a box
    that was busy being asked four things at once. An OTA upload queued behind
    the same jam never got served either.

    So this is not a fairness lock, it is the hardware's actual capability
    written down. It is held per request and never across a whole operation: a
    transfer's progress polls take it for a few milliseconds each, so a status
    probe can still get in between them.

    Keyed by address, so two stored records pointing at one box share a lock
    only when they spell the address the same way - the same limitation
    gateway_send_endpoint documents, and the reason that function exists.
    """
    locks: dict[str, asyncio.Lock] = hass.data.setdefault(DOMAIN, {}).setdefault(
        "gateway_http_locks", {}
    )
    key = str(base_url or "").strip().lower().removeprefix("http://").rstrip("/")
    if key in hass.data[DOMAIN].get("gateway_http_parallel", ()):
        # A DRATEK Gateway PRO is an aiohttp service on a Raspberry Pi, not the
        # synchronous ESP32 WebServer: it answers several requests at once, and
        # a status probe must never queue behind another request's upload. A
        # private lock keeps every call site below unchanged while serialising
        # nothing.
        return asyncio.Lock()
    lock = locks.get(key)
    if lock is None:
        lock = asyncio.Lock()
        locks[key] = lock
    return lock


# A bare "host" or "host:port" - a name, an IPv4 literal, or a bracketed IPv6
# literal. Deliberately no userinfo, no path, no query: every gateway request
# is built as f"http://{host}/api/...", so anything richer than this would be
# attacker-chosen URL structure rather than an address.
_HOST_PATTERN = re.compile(
    r"^(?:"
    r"\[[0-9A-Fa-f:.]{2,45}\]"
    r"|[A-Za-z0-9](?:[A-Za-z0-9._-]{0,253}[A-Za-z0-9])?"
    r")(?::(?P<port>\d{1,5}))?$"
)


def _normalize_host(host: str) -> str:
    """Reduce user or discovery input to a bare host, dropping any URL tail.

    Everything from the first path, query or fragment character is cut. Without
    that, a stored host of "10.0.0.1/admin?x=" was interpolated straight into
    f"http://{host}/api/status", which turned every status poll into a request
    for a URL the caller chose - a way to reach hosts and paths from Home
    Assistant's network position that the caller could not reach directly.
    """
    host = str(host or "").strip()
    host = host.removeprefix("http://").removeprefix("https://")
    return re.split(r"[/?#]", host, maxsplit=1)[0].strip()


def _validated_host(host: str) -> str:
    """Normalise a caller-supplied gateway address, or reject it.

    _normalize_host alone cannot be trusted for stored configuration: it drops
    a URL tail but still passes through "user@evil", spaces or an empty string.
    This is the gate on the way into the store, so every later f"http://{host}"
    is built from something that is only ever an address.
    """
    normalized = _normalize_host(host)
    if not normalized:
        raise ValueError("Gateway address cannot be empty.")
    match = _HOST_PATTERN.match(normalized)
    if match is None:
        raise ValueError(
            f"{host!r} is not a valid gateway address. "
            "Expected a host name or IP address, optionally with :port."
        )
    port = match.group("port")
    if port is not None and not 1 <= int(port) <= 65535:
        raise ValueError(f"Gateway port {port} is outside the range 1-65535.")
    return normalized


def _gateway_base_url(gateway: dict[str, Any]) -> str:
    host = _normalize_host(gateway.get("host", ""))
    return f"http://{host}"


def _looks_like_ip(host: str) -> bool:
    try:
        socket.inet_aton(host)
    except OSError:
        return False
    return host.count(".") == 3


def gateway_send_endpoint(gateway: dict[str, Any]) -> str:
    """The bare address a transfer to this gateway is sent to.

    A probed IP is preferred over the stored host, because the host may be an
    mDNS name that this machine cannot resolve while the gateway itself
    answered on an address a moment ago - but only while it is still the same
    address. _remember_gateway_status deliberately keeps the last successful
    status (IP included) through a failed probe so a gateway does not vanish
    from routing, and mDNS updates `host` on a DHCP renewal without touching
    that status. The two then disagree, and sends followed the older of them:
    the queue reserved one gateway and the bytes went to whichever box now
    holds the previous address. A queue log showing one gateway name streaming
    to two different IPs within the same minute is this.

    So the probe only wins while nothing newer contradicts it.
    """
    status = gateway.get("status") if isinstance(gateway.get("status"), dict) else {}
    status_ip = _normalize_host(str(status.get("ip") or ""))
    host = _normalize_host(gateway.get("host", ""))
    if status.get("ok") and _looks_like_ip(status_ip):
        host_without_port = host.split(":", 1)[0]
        probed_at = int(status.get("checked_at") or 0)
        moved_at = int(gateway.get("discovered_at") or 0)
        # Same address, or the probe is not older than the last time discovery
        # rewrote the host. Otherwise the stored host is the newer fact.
        if status_ip == host_without_port or probed_at >= moved_at:
            # Keep the stored port: the Raspberry Pi gateway does not have to
            # listen on 80, and the probed address is only an IP.
            _name, _sep, port = host.partition(":")
            if port and ":" not in status_ip:
                return f"{status_ip}:{port}"
            return status_ip
    return host


async def async_gateway_route(hass: HomeAssistant, gateway_id: str) -> dict[str, Any] | None:
    """One stored gateway as the route shape the queue and runners expect.

    The pinned-gateway paths used to build this by hand as
    ``{"id": gateway_id, "name": "DRATEK eInk gateway"}`` - a placeholder label
    with no endpoint. Two things followed. The queue could only key its lock on
    the id, which is the stored record rather than the radio; and every job that
    took a pinned route was filed in the queue log under that placeholder
    instead of the gateway's real name, which is why a log can show transfers
    from a gateway nobody ever named that.
    """
    stored = str(gateway_id or "").strip()
    if not stored:
        return None
    for gateway in await async_load_gateways(hass):
        if str(gateway.get("id") or "") != stored:
            continue
        return {
            "id": stored,
            "name": str(gateway.get("name") or gateway.get("host") or "DRATEK eInk gateway"),
            "endpoint": gateway_send_endpoint(gateway),
            "rssi": None,
            **gateway_route_fields(gateway),
        }
    return None


def _gateway_send_base_url(gateway: dict[str, Any]) -> str:
    return f"http://{gateway_send_endpoint(gateway)}"


async def async_set_gateway_token(
    hass: HomeAssistant, gateway_id: str, token: str
) -> dict[str, Any] | None:
    """Store (or clear, with an empty string) the pairing token of one gateway."""
    cleaned = str(token or "").strip()
    if len(cleaned) > 256 or any(ch.isspace() or ord(ch) < 33 or ord(ch) > 126 for ch in cleaned):
        raise ValueError("The pairing token must be one short line of printable characters.")
    async with _gateway_store_lock(hass):
        gateways = await async_load_gateways(hass)
        gateway = next((item for item in gateways if item.get("id") == gateway_id), None)
        if gateway is None:
            return None
        if cleaned:
            gateway["token"] = cleaned
        else:
            gateway.pop("token", None)
        gateway["updated_at"] = int(time.time())
        await async_save_gateways(hass, gateways)
        return gateway


async def async_add_gateway(
    hass: HomeAssistant, name: str, host: str, token: str = ""
) -> dict[str, Any]:
    async with _gateway_store_lock(hass):
        gateways = await async_load_gateways(hass)
        normalized_host = _validated_host(host)
        gateway_id = str(uuid.uuid4())
        now = int(time.time())
        gateway = {
            "id": gateway_id,
            "name": str(name or "DRATEK eInk gateway").strip(),
            "host": normalized_host,
            "created_at": now,
            "updated_at": now,
            "status": {"ok": None, "message": "Zatim neovereno."},
        }
        cleaned_token = str(token or "").strip()
        if cleaned_token:
            if len(cleaned_token) > 256 or any(ord(ch) < 33 or ord(ch) > 126 for ch in cleaned_token):
                raise ValueError("The pairing token must be one short line of printable characters.")
            gateway["token"] = cleaned_token
        gateways = [item for item in gateways if item.get("host") != normalized_host]
        gateways.append(gateway)
        await async_save_gateways(hass, gateways)
        return gateway


async def async_upsert_discovered_gateway(
    hass: HomeAssistant,
    *,
    gateway_id: str,
    name: str,
    host: str,
    port: int = 80,
    firmware: str = "",
    chip: str = "",
    model: str = "",
    auth: str = "",
) -> dict[str, Any]:
    """Insert an mDNS gateway or refresh its address without duplicating it."""
    stable_id = str(gateway_id or "").strip()
    if not stable_id:
        raise ValueError("Discovered gateway did not advertise a stable id.")
    bare_host = _normalize_host(host)
    stored_host = bare_host if int(port or 80) == 80 else f"{bare_host}:{int(port)}"
    stored_host = _validated_host(stored_host)
    now = int(time.time())
    async with _gateway_store_lock(hass):
        gateways = await async_load_gateways(hass)
        gateway = next(
            (
                item
                for item in gateways
                if _gateway_matches_discovery(
                    item, {"gateway_id": stable_id, "host": bare_host}
                )
            ),
            None,
        )
        if gateway is None:
            gateway = {
                "id": str(uuid.uuid4()),
                "gateway_id": stable_id,
                "name": str(name or stable_id).strip(),
                "host": stored_host,
                "created_at": now,
                "status": {"ok": None, "message": "Nalezeno automaticky přes mDNS."},
            }
            gateways.append(gateway)
        else:
            # Keep a user-selected display name, but follow DHCP address changes.
            gateway["host"] = stored_host
            gateway["gateway_id"] = stable_id
        # Following an address change can move this gateway onto an address
        # another record already claims - the box that used to be there was
        # renumbered, or the same gateway was once added by hand as well. Two
        # records for one ESP32 is not a cosmetic duplicate: routing counts them
        # as two radios and writes to both at once. async_add_gateway has always
        # de-duplicated on insert; this is the same rule on update.
        #
        # The stale record is dropped rather than merged, and only when it is
        # certain to be stale: it must not carry a different advertised
        # gateway_id, since two genuinely different gateways behind one NAT
        # address would share a host legitimately.
        gateways = [
            item
            for item in gateways
            if item is gateway
            or _normalize_host(item.get("host", "")).lower() != _normalize_host(stored_host).lower()
            or str(item.get("gateway_id") or "").strip() not in ("", stable_id)
        ]
        gateway["discovered_at"] = now
        gateway["updated_at"] = now
        gateway["discovery"] = {
            "firmware": str(firmware or ""),
            "chip": normalize_chip(chip),
            **({"model": str(model)[:80]} if model else {}),
            **({"auth": str(auth)[:16]} if auth else {}),
        }
        await async_save_gateways(hass, gateways)
        return gateway


def async_register_gateway_device(
    hass: HomeAssistant, config_entry_id: str, gateway: dict[str, Any]
) -> None:
    """Expose one stored gateway as a first-class Home Assistant device."""
    from homeassistant.helpers import device_registry as dr

    status = gateway.get("status") if isinstance(gateway.get("status"), dict) else {}
    discovery = (
        gateway.get("discovery")
        if isinstance(gateway.get("discovery"), dict)
        else {}
    )
    stable_id = str(
        gateway.get("gateway_id") or status.get("gateway_id") or gateway.get("id") or ""
    ).strip()
    if not stable_id:
        return
    host = _normalize_host(str(status.get("ip") or gateway.get("host") or ""))
    chip = str(status.get("chip") or discovery.get("chip") or "").upper()
    firmware = str(status.get("firmware") or discovery.get("firmware") or "")
    pro = is_pro_gateway(gateway)
    if pro:
        chip = "DRATEKPRO"
    registry = dr.async_get(hass)
    registry.async_get_or_create(
        config_entry_id=config_entry_id,
        identifiers={(DOMAIN, f"gateway:{stable_id}")},
        name=str(gateway.get("name") or status.get("hostname") or stable_id),
        manufacturer="DRATEK.CZ",
        model=(
            str(status.get("model") or "DRATEK Gateway PRO") if pro else "DRATEK eInk Gateway"
        ),
        hw_version=chip or None,
        sw_version=firmware or None,
        configuration_url=f"http://{host}" if host else None,
    )


async def async_delete_gateway(hass: HomeAssistant, gateway_id: str) -> bool:
    async with _gateway_store_lock(hass):
        gateways = await async_load_gateways(hass)
        next_gateways = [item for item in gateways if item.get("id") != gateway_id]
        await async_save_gateways(hass, next_gateways)
        return len(next_gateways) != len(gateways)


async def async_rename_gateway(hass: HomeAssistant, gateway_id: str, name: str) -> dict[str, Any] | None:
    normalized_name = str(name or "").strip()
    if not normalized_name:
        raise ValueError("Gateway name cannot be empty.")
    async with _gateway_store_lock(hass):
        gateways = await async_load_gateways(hass)
        for gateway in gateways:
            if gateway.get("id") != gateway_id:
                continue
            gateway["name"] = normalized_name
            gateway["updated_at"] = int(time.time())
            await async_save_gateways(hass, gateways)
            return gateway
        return None


def _count_or_none(value: Any) -> int | None:
    if isinstance(value, bool):
        return None
    try:
        number = int(value)
    except (TypeError, ValueError):
        return None
    return number if number >= 0 else None


def _clean_adapters(value: Any) -> list[dict[str, Any]]:
    """The adapter list a Raspberry Pi gateway reports, reduced to known fields."""
    if not isinstance(value, list):
        return []
    adapters: list[dict[str, Any]] = []
    for item in value[:8]:
        if not isinstance(item, dict):
            continue
        adapter_id = str(item.get("id") or "").strip()[:32]
        if not adapter_id:
            continue
        adapters.append(
            {
                "id": adapter_id,
                "powered": bool(item.get("powered")),
                "capacity": _count_or_none(item.get("capacity")),
            }
        )
    return adapters


def _probe_pro_fields(payload: dict[str, Any]) -> dict[str, Any]:
    """Fields only a DRATEK Gateway PRO (Raspberry Pi service) reports.

    Always present in a probe result, None / empty for an ESP32, so a stored
    status has one shape whatever kind of box answered.
    """
    max_parallel = _count_or_none(payload.get("max_parallel"))
    current = _count_or_none(payload.get("current_capacity"))
    radio = str(payload.get("radio_state") or "").strip().lower()
    return {
        "service_version": str(payload.get("service_version") or "").strip()[:40] or None,
        "current_capacity": min(current, GATEWAY_MAX_SLOTS) if current is not None else None,
        "capacity_reduced": bool(payload.get("capacity_reduced")),
        "max_pending": _count_or_none(payload.get("max_pending")),
        "radio_state": radio if radio in ("ok", "degraded", "unavailable") else None,
        "last_error": str(payload.get("last_error") or "").strip()[:200] or None,
        "last_scan_age_seconds": _count_or_none(payload.get("last_scan_age_seconds")),
        "auth_required": bool(payload.get("auth_required")),
        # Without a token the service answers with its identity only.
        "authorized": payload.get("authorized") if isinstance(payload.get("authorized"), bool) else None,
        "platform": str(payload.get("platform") or "").strip().lower()[:24] or None,
        "model": str(payload.get("model") or "").strip()[:80] or None,
        "max_parallel": min(max_parallel, GATEWAY_MAX_SLOTS) if max_parallel else None,
        "active_transfers": _count_or_none(payload.get("active_transfers")),
        "queued": _count_or_none(payload.get("queued")),
        "adapters": _clean_adapters(payload.get("adapters")),
    }


async def _async_probe_gateway_url(
    hass: HomeAssistant, base_url: str, token: str = ""
) -> dict[str, Any]:
    """Ask one exact address what it is.

    Split out of async_gateway_status so a caller that is about to write to a
    specific URL can confirm what is listening *there*, rather than trust a
    status read from whichever address the stored record happened to resolve
    to. The OTA update needs that: reading the chip family from one box and
    writing an application image into another is a gateway that no longer boots.
    """
    session = async_get_session(hass)
    url = f"{base_url}/api/status"
    # Bounded, unlike every other caller's wait. A status probe is the one
    # request whose answer decides whether the panel calls this gateway online,
    # and a gateway that is mid-transfer or mid-OTA holds the lock for as long
    # as that takes. Queueing behind it would report a working gateway as
    # offline minutes later, and would hold the monitor's own sweep - and with
    # it every panel action - for just as long. "Busy" is its own answer.
    lock = _gateway_http_lock(hass, base_url)
    try:
        await asyncio.wait_for(lock.acquire(), timeout=GATEWAY_BUSY_WAIT_SECONDS)
    except (TimeoutError, asyncio.TimeoutError):
        return {
            "ok": False,
            "busy": True,
            "message": "Gateway is busy with another request.",
            "checked_at": int(time.time()),
        }
    headers = {"Authorization": f"Bearer {token}"} if token else None
    try:
        async with session.get(url, timeout=DEFAULT_TIMEOUT, headers=headers) as response:
            payload = await response.json(content_type=None)
            if response.status == 401:
                return {
                    "ok": False,
                    "unauthorized": True,
                    "message": "Gateway rejected the pairing token.",
                    "checked_at": int(time.time()),
                }
            if response.status >= 400:
                raise RuntimeError(f"HTTP {response.status}")
            if not isinstance(payload, dict):
                # Anything at this address that answers JSON but is not a
                # gateway - a list, a bare string, null - used to reach the
                # payload.get() calls below and raise AttributeError from
                # outside this handler, instead of being reported as simply
                # not a gateway.
                raise RuntimeError("Address did not answer with a gateway status object.")
    except Exception as exc:
        # aiohttp's TimeoutError and ServerDisconnectedError both stringify to
        # "", and every caller that falls back on `message or "..."` then prints
        # its own guess. That is how a gateway answering pings, and answering
        # this very endpoint a second later, was reported as "Gateway is
        # offline." - a diagnosis nobody made, standing in for a blank.
        return {
            "ok": False,
            "message": str(exc).strip() or type(exc).__name__,
            "checked_at": int(time.time()),
        }
    finally:
        lock.release()

    _note_gateway_http_kind(hass, base_url, payload.get("chip"))
    return {
        "ok": True,
        "message": "Online",
        "checked_at": int(time.time()),
        "gateway_id": payload.get("gateway_id"),
        "hostname": payload.get("hostname"),
        "firmware": payload.get("firmware"),
        "chip": payload.get("chip"),
        **_probe_pro_fields(payload),
        "ip": payload.get("ip"),
        "mac": payload.get("mac"),
        "wifi_rssi": payload.get("wifi_rssi"),
        "wifi_power_save": payload.get("wifi_power_save"),
        "wifi_disconnect_count": payload.get("wifi_disconnect_count"),
        "last_wifi_disconnect_ms": payload.get("last_wifi_disconnect_ms"),
        "uptime_ms": payload.get("uptime_ms"),
        "free_heap": payload.get("free_heap"),
        "minimum_free_heap": payload.get("minimum_free_heap"),
        "largest_free_block": payload.get("largest_free_block"),
        "reset_reason": payload.get("reset_reason"),
        "mdns_started": payload.get("mdns_started"),
        "ble_initialized": payload.get("ble_initialized"),
        "transfer_status": payload.get("transfer_status"),
        "transfer_job_id": payload.get("transfer_job_id"),
        "ota_supported": payload.get("ota_supported"),
        "ota_status": payload.get("ota_status"),
        "ota_error": payload.get("ota_error"),
        "ota_bytes_written": payload.get("ota_bytes_written"),
        "ota_expected_size": payload.get("ota_expected_size"),
        "partial_update": bool(payload.get("partial_update")),
        "max_upload_payload_bytes": payload.get("max_upload_payload_bytes"),
        "flash_payload_staging": bool(payload.get("flash_payload_staging")),
        "firmware_size": payload.get("firmware_size"),
        "flash_size": payload.get("flash_size"),
        "running_partition_size": payload.get("running_partition_size"),
        "update_partition_size": payload.get("update_partition_size"),
    }


def _last_known_ip_base_url(gateway: dict[str, Any]) -> str | None:
    """Base URL of the last IP this gateway answered from, if the host is a name.

    A stored ".local" (or any other) host name needs mDNS or DNS to resolve, and
    either may be out of order on this machine. A successful status probe
    records the gateway's own IP, so that IP is the next best way to reach it.
    None when the host already is an IP or no IP is known yet.
    """
    host = _normalize_host(gateway.get("host", ""))
    name, _, port = host.partition(":")
    if not name or _looks_like_ip(name):
        return None
    status = gateway.get("status") if isinstance(gateway.get("status"), dict) else {}
    ip = _normalize_host(str(status.get("ip") or ""))
    if not _looks_like_ip(ip) or ip == "0.0.0.0":
        return None
    return f"http://{ip}:{port}" if port else f"http://{ip}"


async def async_gateway_status(hass: HomeAssistant, gateway: dict[str, Any]) -> dict[str, Any]:
    # Sent to the address stored for this very gateway, whatever its chip is
    # known to be yet: an unpaired Pi only becomes known as one by answering.
    token = str(gateway.get("token") or "").strip()
    result = await (
        _async_probe_gateway_url(hass, _gateway_base_url(gateway), token)
        if token
        else _async_probe_gateway_url(hass, _gateway_base_url(gateway))
    )
    if result.get("ok") or result.get("busy") or result.get("unauthorized"):
        return result
    # The host name did not answer (typically: it cannot be resolved without
    # mDNS). Try the last IP we saw it on - but only accept the answer if it is
    # still the same gateway, since DHCP may have given that IP to another box.
    fallback_url = _last_known_ip_base_url(gateway)
    if fallback_url is None:
        return result
    # Asked without the token: DHCP may have given that address to another box,
    # and a pairing token is only ever shown to the gateway it belongs to.
    second = await _async_probe_gateway_url(hass, fallback_url)
    if not second.get("ok"):
        return result
    known_id = str(gateway.get("gateway_id") or "").strip()
    if known_id and str(second.get("gateway_id") or "").strip() not in ("", known_id):
        return result
    if token and known_id and str(second.get("gateway_id") or "").strip() == known_id:
        second = await _async_probe_gateway_url(hass, fallback_url, token)
        if not second.get("ok"):
            return result
    _LOGGER.debug(
        "Gateway %s answered on its last known address %s, not on %s.",
        gateway.get("id"), fallback_url, gateway.get("host"),
    )
    return second


def _remember_gateway_status(gateway: dict[str, Any], status: dict[str, Any]) -> bool:
    """Apply a probe without forgetting the gateway after a transient failure."""
    previous = gateway.get("status") if isinstance(gateway.get("status"), dict) else {}
    # A gateway that could not be asked was not found to be down. Reporting it
    # offline is how a box that is busy writing a shelf of displays - the exact
    # moment it is most obviously working - ends up greyed out in the panel.
    if status.get("busy"):
        return bool(previous.get("ok"))
    if status.get("ok"):
        gateway["status"] = status
        gateway["last_seen_at"] = int(status.get("checked_at") or time.time())
        stable_id = str(status.get("gateway_id") or gateway.get("gateway_id") or "").strip()
        if stable_id:
            gateway["gateway_id"] = stable_id
        return True

    # Keep the last successful identity, IP and firmware data. Only availability
    # fields are replaced, so one lost HTTP response cannot make a configured
    # gateway disappear from routing or prevent mDNS from matching it again.
    gateway["status"] = {
        **previous,
        "ok": False,
        "message": status.get("message") or "Gateway is temporarily unavailable.",
        "checked_at": int(status.get("checked_at") or time.time()),
        "unauthorized": bool(status.get("unauthorized")),
    }
    return False


def _gateway_matches_discovery(
    gateway: dict[str, Any], discovered: dict[str, Any]
) -> bool:
    status = gateway.get("status") if isinstance(gateway.get("status"), dict) else {}
    stored_id = str(gateway.get("gateway_id") or status.get("gateway_id") or "").strip()
    discovered_id = str(discovered.get("gateway_id") or "").strip()
    if stored_id and discovered_id:
        return stored_id == discovered_id

    stored_hosts = {
        _normalize_host(value).lower()
        for value in (gateway.get("host"), status.get("ip"), status.get("hostname"))
        if _normalize_host(value)
    }
    discovered_hosts = {
        _normalize_host(value).lower()
        for value in (discovered.get("host"), discovered.get("server"))
        if _normalize_host(value)
    }
    return bool(stored_hosts & discovered_hosts)


async def _async_refresh_gateway_set(
    hass: HomeAssistant, gateways: list[dict[str, Any]]
) -> None:
    if not gateways:
        return
    statuses = await asyncio.gather(
        *(async_gateway_status(hass, gateway) for gateway in gateways),
        return_exceptions=True,
    )
    unavailable: list[dict[str, Any]] = []
    for gateway, result in zip(gateways, statuses, strict=False):
        status = (
            result
            if isinstance(result, dict)
            else {"ok": False, "message": str(result), "checked_at": int(time.time())}
        )
        if not _remember_gateway_status(gateway, status):
            unavailable.append(gateway)
        gateway["updated_at"] = int(time.time())

    if not unavailable:
        return

    # One lost packet is not a verdict.
    #
    # These gateways share one 2.4 GHz band with each other and with the shelf
    # of displays they serve, and each ESP32 shares a single radio between its
    # Wi-Fi and its BLE. Measured on the shelf: an idle gateway loses well
    # under 1% of pings, but the instant every gateway is scanned at once it is
    # one lost packet on every one of them - together. A sweep that asks once
    # every 30 seconds and believes the answer turns that into every gateway
    # going dark at the same moment, which drops them all out of routing and
    # sends the whole shelf to Home Assistant's own adapter.
    #
    # Asking again costs one request, and only for a gateway that already
    # failed. Discovery below stays as the second line: it is for a gateway
    # that genuinely moved, not for a dropped frame.
    await asyncio.sleep(GATEWAY_RETRY_DELAY_SECONDS)
    second_look = await asyncio.gather(
        *(async_gateway_status(hass, gateway) for gateway in unavailable),
        return_exceptions=True,
    )
    still_missing: list[dict[str, Any]] = []
    for gateway, result in zip(unavailable, second_look, strict=False):
        status = (
            result
            if isinstance(result, dict)
            else {"ok": False, "message": str(result), "checked_at": int(time.time())}
        )
        if _remember_gateway_status(gateway, status):
            gateway["updated_at"] = int(time.time())
        else:
            still_missing.append(gateway)
    unavailable = still_missing
    if not unavailable:
        return

    try:
        discovered = await async_discover_gateways(hass, seconds=4)
    except Exception:
        return

    recovered: list[dict[str, Any]] = []
    for gateway in unavailable:
        match = next(
            (item for item in discovered if _gateway_matches_discovery(gateway, item)),
            None,
        )
        if not match:
            continue
        host = _normalize_host(match.get("host") or match.get("server") or "")
        if host:
            gateway["host"] = host
        stable_id = str(match.get("gateway_id") or "").strip()
        if stable_id:
            gateway["gateway_id"] = stable_id
        recovered.append(gateway)

    if recovered:
        retry_statuses = await asyncio.gather(
            *(async_gateway_status(hass, gateway) for gateway in recovered),
            return_exceptions=True,
        )
        for gateway, result in zip(recovered, retry_statuses, strict=False):
            status = (
                result
                if isinstance(result, dict)
                else {"ok": False, "message": str(result), "checked_at": int(time.time())}
            )
            _remember_gateway_status(gateway, status)
            gateway["updated_at"] = int(time.time())


# What a probe is allowed to write back. Everything else in a stored record -
# its name above all - belongs to the user and has to survive a probe that
# raced with an edit.
_PROBE_OWNED_FIELDS = ("status", "last_seen_at", "gateway_id", "host", "updated_at")


async def _async_merge_probe_results(
    hass: HomeAssistant, probed: list[dict[str, Any]]
) -> list[dict[str, Any]]:
    """Fold probe results into whatever the store holds now, then save.

    Probing deliberately runs without the store lock, so the store may have
    changed underneath it. Saving the probed copies wholesale would undo a
    rename made meanwhile and resurrect a gateway deleted meanwhile; matching
    on id and copying only _PROBE_OWNED_FIELDS does neither.
    """
    by_id = {str(item.get("id")): item for item in probed if item.get("id")}
    async with _gateway_store_lock(hass):
        current = await async_load_gateways(hass)
        for gateway in current:
            result = by_id.get(str(gateway.get("id")))
            if result is None:
                continue
            for field in _PROBE_OWNED_FIELDS:
                if field in result:
                    gateway[field] = result[field]
        await async_save_gateways(hass, current)
        return current


async def async_refresh_gateway(hass: HomeAssistant, gateway_id: str) -> dict[str, Any] | None:
    async with _gateway_store_lock(hass):
        gateways = await async_load_gateways(hass)
    gateway = next((item for item in gateways if item.get("id") == gateway_id), None)
    if not gateway:
        return None
    async with _gateway_probe_lock(hass):
        await _async_refresh_gateway_set(hass, [gateway])
        merged = await _async_merge_probe_results(hass, [gateway])
    return next((item for item in merged if item.get("id") == gateway_id), None)


async def async_refresh_all_gateways(hass: HomeAssistant) -> list[dict[str, Any]]:
    # One unreachable gateway costs a status timeout, then a 4s discovery
    # sweep, then a retry - tens of seconds of network I/O, on a 30s monitor
    # interval. Holding the store lock across all of it meant add / rename /
    # delete from the panel queued behind the monitor for most of every cycle,
    # which is what made the gateway page look frozen. The store lock is now
    # taken twice, briefly, with the probing in between.
    async with _gateway_store_lock(hass):
        gateways = await async_load_gateways(hass)
    async with _gateway_probe_lock(hass):
        await _async_refresh_gateway_set(hass, gateways)
        return await _async_merge_probe_results(hass, gateways)


JOB_HISTORY_LIMIT = 20
# An unfinished job that has not reported anything for this long lost its task
# (it was cancelled or crashed) and no longer blocks a new one.
JOB_STALE_SECONDS = 15 * 60
_JOB_FINAL_STATES = frozenset({"done", "failed", "succeeded"})


def _active_job(jobs: dict[str, dict[str, Any]], gateway_id: str) -> dict[str, Any] | None:
    """The still-running job for this gateway, if any (stale ones do not count)."""
    now = time.time()
    for job in jobs.values():
        if (
            job.get("gateway_id") == gateway_id
            and job.get("status") not in _JOB_FINAL_STATES
            and now - float(job.get("updated_at") or 0) < JOB_STALE_SECONDS
        ):
            return job
    return None


def _prune_jobs(jobs: dict[str, dict[str, Any]], limit: int = JOB_HISTORY_LIMIT) -> None:
    """Drop the oldest finished jobs so the in-memory history stays bounded."""
    finished = [
        (float(job.get("created_at") or 0), job_id)
        for job_id, job in jobs.items()
        if job.get("status") in _JOB_FINAL_STATES
    ]
    for _created, job_id in sorted(finished)[: max(0, len(finished) - limit)]:
        jobs.pop(job_id, None)


async def async_start_gateway_ota(
    hass: HomeAssistant,
    gateway_id: str,
    expected_version: str,
) -> dict[str, Any] | None:
    gateways = await async_load_gateways(hass)
    gateway = next((item for item in gateways if item.get("id") == gateway_id), None)
    if not gateway:
        return None
    if is_pro_gateway(gateway):
        raise ValueError(PRO_NOT_FLASHABLE_MESSAGE)

    jobs = hass.data.setdefault(OTA_JOBS_KEY, {})
    # Two firmware uploads to one gateway at once would corrupt the update
    # partition; a second request (double click, second browser tab) joins the
    # running job instead of starting another.
    running = _active_job(jobs, gateway_id)
    if running is not None:
        return running
    _prune_jobs(jobs)
    job_id = uuid.uuid4().hex
    job: dict[str, Any] = {
        "job_id": job_id,
        "gateway_id": gateway_id,
        "status": "queued",
        "progress": 0,
        "ok": None,
        "error": "",
        "log": ["OTA update queued."],
        "created_at": int(time.time()),
        "updated_at": int(time.time()),
    }
    jobs[job_id] = job

    def update(status: str, progress: int, message: str = "") -> None:
        job["status"] = status
        job["progress"] = progress
        job["updated_at"] = int(time.time())
        if message:
            job["log"].append(message)

    async def runner() -> None:
        try:
            update("preparing", 5, "Reading gateway status and selecting the correct firmware image.")
            # "Busy" must never be a reason to refuse an update.
            #
            # Busy here does not mean the gateway is doing something - it means
            # this integration is already holding that gateway's HTTP lock. An
            # earlier upload that hung holds it for its whole timeout, so a
            # second attempt was told the box was busy while the box itself was
            # answering /api/status in a tenth of a second. The update then
            # refused, which is the one thing it must not do: the upload takes
            # that same lock anyway and will simply queue behind whatever holds
            # it.
            #
            # The probe is only here to read the chip family. When it cannot,
            # the stored one - written by the last successful probe - is the
            # answer, and the image is still checked against it below. Firmware
            # 0.1.70 and newer refuses a wrong image itself, before writing a
            # byte, so the chip guard does not rest on this probe alone.
            status = {}
            for attempt in range(3):
                status = await async_gateway_status(hass, gateway)
                if status.get("ok") or not status.get("busy"):
                    break
                if attempt == 0:
                    update("preparing", 5, "Gateway is busy; waiting for a turn.")
                await asyncio.sleep(2)
            if not status.get("ok") and status.get("busy"):
                stored = gateway_chip(gateway)
                if not stored:
                    raise RuntimeError(
                        "Gateway is busy and its chip family is not known yet. "
                        "Open the Gateways page once so it can be read, then retry."
                    )
                update(
                    "preparing",
                    5,
                    f"Gateway is busy; going ahead with its known chip ({stored}).",
                )
                status = {"ok": True, "chip": stored, "ota_supported": True}
            elif not status.get("ok"):
                raise RuntimeError(status.get("message") or "Gateway did not answer.")

            # One address for the whole update, and it is the address the bytes
            # will actually go to.
            #
            # The status probe resolved the stored host and the upload resolved
            # gateway_send_endpoint, which deliberately prefers a freshly probed
            # IP over that host - the two disagree exactly when an mDNS name and
            # a DHCP lease have drifted apart, which is the case this whole
            # module already carries a long comment about for transfers. For a
            # transfer that misroutes an image. Here it reads the chip family
            # from one box and writes an application image into another, and on
            # a mixed ESP32 / ESP32-S3 shelf that is a chip that no longer
            # boots. So the endpoint is resolved once, before anything is read.
            gateway_with_status = dict(gateway)
            gateway_with_status["status"] = status
            base_url = _gateway_send_base_url(gateway_with_status)
            confirm = await _async_probe_gateway_url(hass, base_url)
            if confirm.get("ok"):
                status = confirm
            elif confirm.get("busy"):
                # Same reasoning as above: our own lock, not the gateway's
                # business. Keep what we already know about the chip.
                _LOGGER.warning(
                    "[%s] Could not confirm the endpoint before the update - this "
                    "integration is holding its HTTP lock. Continuing with the "
                    "chip family already on record.",
                    base_url,
                )
            else:
                raise RuntimeError(
                    f"{base_url} did not answer the confirmation probe: "
                    f"{confirm.get('message') or 'no response'}"
                )
            if not status.get("ota_supported"):
                raise RuntimeError("Gateway firmware does not support OTA yet. Flash version 0.1.38 once over USB.")

            chip = str(status.get("chip") or "")
            profile = FLASH_PROFILES.get(chip)
            if not profile:
                raise RuntimeError(f"Unsupported or unknown gateway chip: {chip or 'unknown'}")
            firmware_path = profile["files"]["app"][1]
            if not firmware_path.exists():
                raise RuntimeError(f"Bundled OTA image is missing: {firmware_path.name}")

            firmware = await hass.async_add_executor_job(firmware_path.read_bytes)
            # The image says which chip it is for; the gateway says which chip
            # it is. They have to agree, and neither of them is the file name.
            image_chip = esp_image_chip(firmware)
            if image_chip != chip:
                raise RuntimeError(
                    f"{firmware_path.name} is an image for {image_chip or 'an unrecognised chip'}, "
                    f"but {base_url} is {chip}. Refusing to write it - flashing the wrong "
                    "architecture leaves a gateway that only a cable can recover."
                )
            firmware_md5 = hashlib.md5(firmware, usedforsecurity=False).hexdigest()
            partition_size = int(status.get("update_partition_size") or 0)
            if partition_size and len(firmware) > partition_size:
                raise RuntimeError(
                    f"Firmware has {len(firmware)} bytes but the OTA partition has only {partition_size} bytes."
                )
            job["chip"] = chip
            job["firmware_size"] = len(firmware)
            job["target_version"] = expected_version
            update(
                "uploading",
                20,
                f"Uploading {firmware_path.name} ({len(firmware)} bytes, MD5 {firmware_md5}).",
            )

            poll_gateway = dict(gateway)
            if status.get("ip"):
                poll_gateway["host"] = status["ip"]
            session = async_get_session(hass)
            form = FormData()
            form.add_field(
                "firmware",
                firmware,
                filename=firmware_path.name,
                content_type="application/octet-stream",
            )
            upload_url = f"{base_url}/api/ota/upload?size={len(firmware)}&md5={firmware_md5}"
            # 90 s, not the 300 it briefly was.
            #
            # A working upload finishes in seconds - verified on hardware, the
            # whole 1.1 MB through in one go. The long timeout was chosen while
            # throughput was still the suspected problem, and it turned every
            # hung attempt into five minutes during which this gateway's HTTP
            # lock was held and every status probe on it answered "busy". A
            # generous ceiling on the healthy case is worth far less than
            # releasing the box promptly when something goes wrong.
            async with _gateway_http_lock(hass, base_url), session.post(
                upload_url, data=form, timeout=90
            ) as response:
                result = await response.json(content_type=None)
                if response.status >= 400 or not result.get("ok"):
                    raise RuntimeError(result.get("error") or f"Gateway returned HTTP {response.status}.")

            update("restarting", 80, "Firmware verified by gateway. Waiting for restart and version check.")
            await asyncio.sleep(3)
            deadline = time.monotonic() + 75
            last_error = ""
            while time.monotonic() < deadline:
                await asyncio.sleep(2)
                refreshed = await async_gateway_status(hass, poll_gateway)
                if refreshed.get("ok"):
                    reported_version = str(refreshed.get("firmware") or "")
                    if reported_version == expected_version:
                        async with _gateway_store_lock(hass):
                            current_gateways = await async_load_gateways(hass)
                            current_gateway = next(
                                (
                                    item
                                    for item in current_gateways
                                    if item.get("id") == gateway_id
                                ),
                                None,
                            )
                            if current_gateway:
                                _remember_gateway_status(current_gateway, refreshed)
                                current_gateway["updated_at"] = int(time.time())
                                await async_save_gateways(hass, current_gateways)
                        job["reported_version"] = reported_version
                        job["ok"] = True
                        job["completed_at"] = int(time.time())
                        update("done", 100, f"Gateway is online with firmware {reported_version}.")
                        return
                    last_error = f"Gateway came back with unexpected firmware {reported_version or 'unknown'}."
                else:
                    last_error = str(refreshed.get("message") or "Gateway is restarting.")

            raise RuntimeError(last_error or "Gateway did not return after OTA update.")
        except Exception as exc:
            job["ok"] = False
            job["error"] = str(exc)
            # str() on aiohttp's disconnect and timeout errors is empty, so
            # the log said "OTA update failed:" and stopped. Name the class
            # when the message is missing.
            reason = str(exc).strip() or type(exc).__name__
            update("failed", int(job.get("progress") or 0), f"OTA update failed: {reason}")

    hass.async_create_task(runner())
    return job


def async_get_gateway_ota_job(hass: HomeAssistant, job_id: str) -> dict[str, Any] | None:
    return hass.data.setdefault(OTA_JOBS_KEY, {}).get(job_id)


class _GatewayBusy(Exception):
    """The gateway answered HTTP 409: it is busy with another job."""


def _report_scan(
    hass: HomeAssistant,
    gateway_id: str,
    seconds: int,
    payload: dict[str, Any],
    elapsed: float,
    devices: list[Any],
) -> None:
    """Tell the watchdog how a scan went (see gateway_watchdog.py)."""
    observer = getattr(hass, "data", {}).get(DOMAIN, {}).get("gateway_scan_observer")
    if not callable(observer):
        return
    declared = payload.get("device_count")
    count = max(len(devices), declared if isinstance(declared, int) else 0)
    addresses = [
        str(item.get("address")) for item in devices
        if isinstance(item, dict) and item.get("address")
    ]
    try:
        observer(gateway_id, seconds, payload.get("scan_seconds"), elapsed, count, addresses)
    except Exception:  # watching must never break a scan
        _LOGGER.debug("Gateway scan observer failed", exc_info=True)


def _report_transfer(
    hass: HomeAssistant, gateway_id: str, address: str, ok: bool, error: str = "", log: Any = ()
) -> None:
    """Tell the watchdog how a transfer job on the gateway ended."""
    observer = getattr(hass, "data", {}).get(DOMAIN, {}).get("gateway_transfer_observer")
    if not callable(observer):
        return
    try:
        observer(gateway_id, address, ok, error, list(log or ()))
    except Exception:  # watching must never break a transfer
        _LOGGER.debug("Gateway transfer observer failed", exc_info=True)


async def async_scan_gateway(hass: HomeAssistant, gateway_id: str, seconds: int = 8) -> dict[str, Any] | None:
    gateways = await async_load_gateways(hass)
    gateway = next((item for item in gateways if item.get("id") == gateway_id), None)
    if not gateway:
        return None

    session = async_get_session(hass)
    seconds_n = max(1, min(30, int(seconds)))
    # Pairing token of a Raspberry Pi gateway, as a header and nowhere else.
    scan_token = str(gateway.get("token") or "").strip()
    scan_headers = {"Authorization": f"Bearer {scan_token}"} if scan_token else None
    base_urls = [_gateway_base_url(gateway)]
    fallback_url = _last_known_ip_base_url(gateway)
    if fallback_url:
        base_urls.append(fallback_url)
    try:
        for index, base_url in enumerate(base_urls):
            url = f"{base_url}/api/scan?seconds={seconds_n}"
            try:
                async with _gateway_http_lock(hass, base_url):
                    # Timed from the moment the gateway is ours, so waiting for
                    # the lock is never mistaken for scanning.
                    started = time.monotonic()
                    async with session.get(
                        url, timeout=max(DEFAULT_TIMEOUT, seconds_n + 5),
                        # Only when there is a token to send, so an ESP32 request
                        # is byte for byte what it always was.
                        **({"headers": scan_headers} if scan_headers and index == 0 else {}),
                    ) as response:
                        if response.status == 409:
                            # The gateway is already scanning or transferring and
                            # refuses a second job. That is "busy", not a broken
                            # reply: the same box answers the same on its other
                            # address, so do not try that one either.
                            raise _GatewayBusy()
                        payload = await response.json(content_type=None)
                        if response.status >= 400:
                            raise RuntimeError(f"HTTP {response.status}")
                        if not isinstance(payload, dict):
                            raise RuntimeError("Gateway scan did not answer with an object.")
                    elapsed = time.monotonic() - started
                break
            except _GatewayBusy:
                raise
            except Exception:
                if index == len(base_urls) - 1:
                    raise
    except _GatewayBusy:
        _LOGGER.debug("[%s] Gateway is busy (HTTP 409); scan skipped this cycle.", gateway_id)
        return {
            "ok": False,
            "busy": True,
            "error": "Gateway is busy with another request.",
            "devices": [],
        }
    except Exception as exc:
        # Loudly, because this used to be the quietest possible failure: a
        # gateway whose reply could not be parsed reported no devices, and
        # routing read that as a gateway that hears nothing. Firmware before
        # 0.1.74 truncates this response when it hears enough displays to push
        # it past the largest free block on the heap, so the gateways standing
        # closest to the shelf were the ones that vanished.
        _LOGGER.warning(
            "[%s] Gateway scan could not be read (%s: %s); it will offer no new "
            "routes this cycle. Firmware 0.1.74 streams this response instead of "
            "buffering it, which is what truncated it.",
            gateway_id, type(exc).__name__, exc,
        )
        return {"ok": False, "error": str(exc).strip() or type(exc).__name__, "devices": []}

    devices = payload.get("devices", [])
    if not isinstance(devices, list):
        devices = []
    declared = payload.get("device_count")
    if isinstance(declared, int) and declared > len(devices):
        _LOGGER.warning(
            "[%s] Gateway said it heard %d devices but only %d arrived; the reply "
            "was cut short. Update to firmware 0.1.74.",
            gateway_id, declared, len(devices),
        )
    _report_scan(hass, gateway_id, seconds_n, payload, elapsed, devices)
    return {
        "ok": True,
        "gateway_id": gateway_id,
        "devices": devices,
        "raw": payload,
        "elapsed_seconds": round(elapsed, 3),
    }


# Errors the gateway firmware itself reports when it never got as far as
# talking to the display. transfer_task_start_failed is xTaskCreate() failing
# for want of heap: the gateway accepted the upload, buffered the payload, and
# then could not spawn its 12 kB transfer task. The display was never involved
# and must not be blamed for it - see TransferQueue._execute.
GATEWAY_SIDE_JOB_ERRORS = frozenset(
    {
        "transfer_task_start_failed",
        "gateway_transfer_lost_after_restart",
        "gateway_firmware_update_required",
        "gateway_transfer_timeout",
        "transfer_watchdog_timeout",
        "transfer_cancelled",
        # Raspberry Pi service: it, not the display, could not do the job.
        "queue_timeout",
        "radio_unavailable",
        "gateway_unauthorized",
        "gateway_locked_out",
        "gateway_busy",
    }
)


# Legacy limits used only when an older gateway does not advertise its own
# ceiling. Firmware 0.1.60 and newer stages oversized uploads in its inactive
# OTA partition and reports a larger limit through /api/status.
GATEWAY_MAX_UPLOAD_BYTES = {
    "esp32": 98 * 1024,
    "esp32s3": 128 * 1024,
}


def gateway_chip(gateway: dict[str, Any]) -> str:
    """This gateway's chip family, as last reported by /api/status.

    A probed gateway keeps it under "status" (see _remember_gateway_status);
    one that is still only a discovery result carries it at the top level.
    Empty when neither has been seen yet.
    """
    status = gateway.get("status") if isinstance(gateway.get("status"), dict) else {}
    discovery = gateway.get("discovery") if isinstance(gateway.get("discovery"), dict) else {}
    chip = str(status.get("chip") or gateway.get("chip") or discovery.get("chip") or "").strip().lower()
    # Every spelling of the Raspberry Pi gateway ("DRATEK-PRO", "dratek_pro")
    # is one chip; ESP chips are only lower-cased.
    if "".join(ch for ch in chip if ch.isalnum()) == "dratekpro":
        return "dratekpro"
    return chip


def is_pro_gateway(gateway: dict[str, Any] | None) -> bool:
    """True for a DRATEK Gateway PRO (Raspberry Pi service), false for any ESP32.

    Also false for a record that has never been probed and carries no chip:
    a stored gateway from an older release is an ESP32 until it says otherwise.
    """
    if not isinstance(gateway, dict):
        return False
    return gateway_chip(gateway) == PRO_CHIP


def gateway_route_fields(gateway: dict[str, Any]) -> dict[str, Any]:
    """The few facts about a gateway the queue needs on every route it is given."""
    status = gateway.get("status") if isinstance(gateway.get("status"), dict) else {}
    fields: dict[str, Any] = {"chip": gateway_chip(gateway)}
    if is_pro_gateway(gateway):
        fields["platform"] = str(status.get("platform") or "linux")
        fields["max_parallel"] = _count_or_none(status.get("max_parallel")) or _adapter_slots(
            status.get("adapters")
        )
    fields["capacity"] = gateway_capacity(gateway)
    return fields


def _adapter_slots(adapters: Any) -> int | None:
    total = sum(
        item.get("capacity") or 0
        for item in adapters or ()
        if isinstance(item, dict) and item.get("powered")
    )
    return total or None


def gateway_auth_headers(gateway: dict[str, Any] | None) -> dict[str, str] | None:
    """The pairing token of a DRATEK Gateway PRO as a request header.

    Only ever a header: never part of a URL, an mDNS record or a log line. None
    for an ESP32 and for a Pi that has not been paired.
    """
    if not isinstance(gateway, dict) or not is_pro_gateway(gateway):
        return None
    token = str(gateway.get("token") or "").strip()
    return {"Authorization": f"Bearer {token}"} if token else None


def public_gateway(gateway: dict[str, Any]) -> dict[str, Any]:
    """A stored gateway as it may be shown to the panel: everything but the token."""
    shown = {key: value for key, value in gateway.items() if key != "token"}
    shown["has_token"] = bool(str(gateway.get("token") or "").strip())
    return shown


def gateway_capacity(gateway: dict[str, Any]) -> int:
    """How many displays may be written through this gateway at once.

    One for every ESP32 and for a record whose kind is unknown; for a DRATEK
    Gateway PRO what it advertised, never more than GATEWAY_MAX_SLOTS.
    """
    if not is_pro_gateway(gateway):
        return 1
    status = gateway.get("status") if isinstance(gateway.get("status"), dict) else {}
    advertised = _count_or_none(status.get("max_parallel")) or _adapter_slots(status.get("adapters"))
    # The service lowers current_capacity itself after repeated timeouts and
    # raises it again step by step; follow it rather than the nominal ceiling.
    current = _count_or_none(status.get("current_capacity"))
    if current and advertised:
        advertised = min(advertised, current)
    return route_capacity({"chip": PRO_CHIP, "max_parallel": advertised})


def gateway_payload_limit(gateway_or_chip: dict[str, Any] | str | None) -> int | None:
    """The largest payload this gateway can take, or None when it is unknown.

    New firmware advertises the real ceiling. A chip name still resolves to
    the conservative legacy limit for compatibility with stored gateways and
    callers that have not yet received a fresh status response.
    """
    if isinstance(gateway_or_chip, dict):
        status = (
            gateway_or_chip.get("status")
            if isinstance(gateway_or_chip.get("status"), dict)
            else {}
        )
        advertised = status.get("max_upload_payload_bytes") or gateway_or_chip.get(
            "max_upload_payload_bytes"
        )
        try:
            if int(advertised) > 0:
                return int(advertised)
        except (TypeError, ValueError):
            pass
        chip = gateway_chip(gateway_or_chip)
    else:
        chip = str(gateway_or_chip or "").strip().lower()
    return GATEWAY_MAX_UPLOAD_BYTES.get(chip)


def _cancel_pro_job_in_background(
    hass: HomeAssistant, base_url: str, job_id: str, headers: dict[str, str] | None = None
) -> None:
    """Tell a Raspberry Pi gateway to drop one job whose waiter has been cancelled.

    The transfer runs on the Pi, so cancelling the Home Assistant task alone
    would leave it writing a display that nobody waits for - and holding one of
    the Pi's slots. Fire and forget: the task being cancelled cannot await it.
    Only that one job is cancelled; the Pi keeps serving the others.
    """

    async def cancel() -> None:
        try:
            session = async_get_session(hass)
            async with _gateway_http_lock(hass, base_url), session.post(
                f"{base_url}/api/transfer/cancel?id={quote(job_id, safe='')}", timeout=8,
                headers=headers,
            ) as response:
                await response.read()
        except Exception:  # the job may already be finished or the Pi gone
            _LOGGER.debug("Cancelling Pi gateway job %s failed", job_id, exc_info=True)

    try:
        hass.async_create_task(cancel())
    except Exception:  # never let cleanup replace the cancellation itself
        _LOGGER.debug("Could not schedule the Pi gateway cancel", exc_info=True)


_PRO_PHASE_TEXT = {
    "queued": "Waiting on the gateway service for a free Bluetooth slot.",
    "scanning": "Gateway service is refreshing its view of the display.",
    "connecting": "Connecting to the display through the gateway service.",
}


def _log_pro_phase(add_log: Any, data: dict[str, Any], remote_logged: bool) -> None:
    """Say once, in the job log, which phase a Pi gateway job entered.

    Phrased to be recognised by transfer_progress (a "Connecting to ..." line is
    the connect phase), so the panel shows progress before the first block.
    """
    phase = str(data.get("phase") or "").strip().lower()
    text = _PRO_PHASE_TEXT.get(phase)
    if text and not remote_logged:
        add_log(text if phase != "connecting" else "Connecting to the display through the gateway service.")
    elif phase in ("transferring", "writing_block") and not remote_logged:
        _log_pro_blocks(add_log, data)


def _log_pro_blocks(add_log: Any, data: dict[str, Any]) -> None:
    done = _count_or_none(data.get("last_block"))
    total = _count_or_none(data.get("total_blocks"))
    if done is None or not total:
        return
    done = min(done, total)
    add_log(f"Display accepted block {done}/{total} ({int(done * 100 / total)}%).")


def _exception_message(exc: BaseException) -> str:
    """Readable text for exceptions whose str() is empty.

    aiohttp raises ServerDisconnectedError() with no message at all, so
    str(exc) is "". Code that decided "did this fail?" by the truthiness of
    that string therefore read a hard disconnect as success and carried on
    with an empty response body - which is how a dropped upload used to
    surface as the bare KeyError 'job_id' several lines further down.
    """
    message = str(exc).strip()
    return message or type(exc).__name__


async def async_send_gateway_payload(
    hass: HomeAssistant,
    gateway_id: str,
    address: str,
    sdk_type: int,
    image: Image.Image,
    transform: str | None = None,
    orientation: str | None = None,
    software_version: int | None = None,
    log_callback: Any = None,
    partial: tuple[int, int, int, int] | None = None,
) -> dict[str, Any] | None:
    from .virtual_displays import async_simulate_transfer, is_virtual_address

    if is_virtual_address(address):
        # Virtual test display: simulated, no gateway is contacted.
        return await async_simulate_transfer(
            address, sdk_type, image.size, log_callback, partial=bool(partial)
        )
    gateways = await async_load_gateways(hass)
    gateway = next((item for item in gateways if item.get("id") == gateway_id), None)
    if not gateway:
        return None

    log: list[str] = []

    def add_log(message: str) -> None:
        line = str(message)
        log.append(line)
        if callable(log_callback):
            log_callback(line)

    try:
        add_log(f"Packing image {image.width}x{image.height} for SDK type {sdk_type}.")
        payload = await hass.async_add_executor_job(
            pack_bwr_region if partial else pack_bwr_image,
            *([image] if partial else [sdk_type, image, transform, orientation]),
        )
        raw_type = resolve_raw_type(hass, address)
        vendor_framed = False
        # Which packer ran, on every send. A display given the wrong one still
        # accepts the payload and prints it, so the failure looks like a broken
        # panel rather than a mismatched type.
        if not partial:
            add_log(packing_description(sdk_type))
        if raw_type is None:
            add_log(
                "Display has not been seen advertising, so its payload framing is "
                "unknown; sending the packed planes unframed."
            )
        elif quicklz.needs_vendor_framing(raw_type):
            # Without the 0x4000 raw-data flag the display expects the vendor's
            # QuickLZ stream. Fed the planes raw it acknowledges every block and
            # then refreshes nothing.
            framed = quicklz.frame_payload(payload, sdk_type)
            add_log(
                f"Advertised type {raw_type} does not set the 0x4000 raw-data flag; "
                f"framing {len(payload)} bytes as the vendor stream ({len(framed)} bytes)."
            )
            payload = framed
            vendor_framed = True
        add_log(f"Payload size: {len(payload)} bytes.")

        # Prefer the limit reported by current firmware. Legacy gateways fall
        # back to their conservative chip limit and still produce a useful
        # upgrade error before a payload they cannot stage reaches the wire.
        chip = gateway_chip(gateway)
        payload_limit = gateway_payload_limit(gateway)
        if payload_limit is not None and len(payload) > payload_limit:
            add_log(
                f"Payload is {len(payload)} bytes but this {chip or 'unknown'} gateway accepts at "
                f"most {payload_limit}. Update the gateway firmware to enable flash-backed "
                "large-payload staging, or use another route."
            )
            return {
                "ok": False,
                "error": "payload_exceeds_gateway_limit",
                "log": log,
                "gateway_side": True,
            }

        session = async_get_session(hass)
        base_url = _gateway_send_base_url(gateway)
        pro = is_pro_gateway(gateway)
        headers = gateway_auth_headers(gateway)
        # A Raspberry Pi gateway runs several transfers at once, so the
        # one-request-at-a-time lock that protects an ESP32 must not be held
        # against it (see _gateway_http_lock).
        _note_gateway_http_kind(hass, base_url, chip)
        request_id = uuid.uuid4().hex[:16]
        start_url = (
            f"{base_url}/api/transfer/upload?address={quote(address, safe='')}"
            f"&id={request_id}"
            f"&software_version={int(software_version or 0)}"
            f"&size={len(payload)}"
        )
        if pro:
            # The service needs to know how the bytes were prepared; it must
            # never guess and so never frames or converts them a second time.
            start_url += f"&sdk_type={int(sdk_type)}&vendor_framed={1 if vendor_framed else 0}"
            if raw_type is not None:
                start_url += f"&raw_type={int(raw_type)}"
        if partial:
            x, y, width, height = partial
            start_url += f"&partial=1&x={x}&y={y}&width={width}&height={height}"
        add_log(f"Streaming binary transfer job to gateway {base_url.removeprefix('http://')}.")
        data: dict[str, Any] = {}
        upload_error = ""
        upload_failed = False
        attempt = 0
        queue_full_waits = 0
        queue_full_wait = float(PRO_QUEUE_FULL_WAIT_SECONDS)
        while attempt < 2:
            attempt += 1
            queue_full = False
            try:
                form = FormData()
                form.add_field(
                    "payload",
                    payload,
                    filename="display.bin",
                    content_type="application/octet-stream",
                )
                async with _gateway_http_lock(hass, base_url), session.post(
                    start_url,
                    data=form,
                    timeout=30,
                    headers=headers,
                ) as response:
                    data = await response.json(content_type=None)
                    if response.status == 404:
                        return {
                            "ok": False,
                            "error": "gateway_firmware_update_required",
                            "log": log
                            + [
                                "The gateway service does not support transfer uploads. "
                                "Update the DRATEK Gateway PRO service on the Raspberry Pi."
                                if pro
                                else "Gateway firmware 0.1.33 or newer is required. Reflash the ESP32 gateway."
                            ],
                            "raw": data,
                            "gateway_side": True,
                        }
                    if pro and response.status == 401:
                        return {
                            "ok": False,
                            "error": "gateway_unauthorized",
                            "log": log + ["The gateway service rejected the pairing token."],
                            "gateway_side": True,
                        }
                    if pro and response.status == 429:
                        return {
                            "ok": False,
                            "error": "gateway_locked_out",
                            "log": log + ["The gateway service is refusing requests after wrong tokens."],
                            "gateway_side": True,
                        }
                    if (
                        pro
                        and response.status == 409
                        and (data.get("queue_full") or data.get("error") == "gateway_busy")
                        and queue_full_waits < PRO_QUEUE_FULL_RETRIES
                    ):
                        # The Pi is holding all the jobs it may hold. That is
                        # not a failure of the gateway or of the display: wait
                        # for a slot and offer the same job again.
                        queue_full_waits += 1
                        try:
                            queue_full_wait = max(
                                1.0, min(60.0, float(response.headers.get("Retry-After")))
                            )
                        except (AttributeError, TypeError, ValueError):
                            queue_full_wait = float(PRO_QUEUE_FULL_WAIT_SECONDS)
                        add_log(
                            "Gateway service has no free transfer slot; "
                            f"waiting ({queue_full_waits}/{PRO_QUEUE_FULL_RETRIES})."
                        )
                        queue_full = True
                    elif response.status >= 400 or not data.get("job_id"):
                        error = data.get("error") or f"HTTP {response.status}"
                        return {
                            "ok": False,
                            "error": error,
                            "log": log,
                            "raw": data,
                            "gateway_side": True,
                        }
                if queue_full:
                    attempt -= 1
                    await asyncio.sleep(queue_full_wait)
                    continue
                upload_error = ""
                upload_failed = False
                break
            except Exception as exc:
                upload_failed = True
                upload_error = _exception_message(exc)
                add_log(f"Gateway upload attempt {attempt}/2 failed: {upload_error}")
                if attempt < 2:
                    await asyncio.sleep(2)
                    try:
                        async with _gateway_http_lock(hass, base_url), session.get(
                            f"{base_url}/api/status", timeout=8, headers=headers
                        ) as status_response:
                            status_data = await status_response.json(content_type=None)
                        add_log(
                            "Gateway status after disconnect: "
                            f"reset={status_data.get('reset_reason', '?')}, "
                            f"uptime={status_data.get('uptime_ms', '?')} ms, "
                            f"heap={status_data.get('free_heap', '?')}, "
                            f"BLE={status_data.get('ble_initialized', '?')}."
                        )
                    except Exception as status_exc:
                        add_log(
                            "Gateway status after disconnect is unavailable: "
                            f"{_exception_message(status_exc)}"
                        )
                    add_log("Retrying the same idempotent transfer job.")
        # Keyed on the flag, not on the message: an exception that stringifies
        # to "" is still a failure, and falling through to data["job_id"] on the
        # empty dict below is what produced the bare KeyError 'job_id'.
        if upload_failed:
            return {
                "ok": False,
                "error": upload_error or "Gateway closed the connection during the upload.",
                "log": log,
                "gateway_side": True,
            }

        job_id = str(data["job_id"])
        add_log(
            f"Gateway accepted transfer job {job_id}; "
            f"free heap {data.get('free_heap', '?')} bytes."
        )
        status_url = f"{base_url}/api/transfer/status?id={quote(job_id, safe='')}"
        started_polling = time.monotonic()
        deadline = started_polling + (PRO_STALL_SECONDS if pro else 180)
        hard_deadline = started_polling + PRO_MAX_TRANSFER_SECONDS
        progress_mark: tuple[Any, ...] | None = None
        seen_log_lines = 0
        poll_errors = 0
        final_data: dict[str, Any] = {}

        while time.monotonic() < deadline:
            try:
                await asyncio.sleep(1)
            except asyncio.CancelledError:
                if pro:
                    _cancel_pro_job_in_background(hass, base_url, job_id, headers)
                raise
            try:
                async with _gateway_http_lock(hass, base_url), session.get(
                    status_url, timeout=10, headers=headers
                ) as response:
                    final_data = await response.json(content_type=None)
                    if response.status == 404:
                        add_log("Gateway lost the transfer job, most likely because it restarted.")
                        return {
                            "ok": False,
                            "error": "gateway_transfer_lost_after_restart",
                            "log": log,
                            "raw": final_data,
                            "gateway_side": True,
                        }
                    if response.status >= 400:
                        raise RuntimeError(final_data.get("error") or f"HTTP {response.status}")
                poll_errors = 0
            except asyncio.CancelledError:
                if pro:
                    _cancel_pro_job_in_background(hass, base_url, job_id, headers)
                raise
            except Exception as exc:
                poll_errors += 1
                if poll_errors == 1 or poll_errors % 5 == 0:
                    add_log(f"Gateway status temporarily unavailable ({poll_errors}): {exc}")
                continue

            remote_log = final_data.get("log", []) or []
            new_lines = remote_log[seen_log_lines:]
            for line in new_lines:
                add_log(str(line))
            seen_log_lines = len(remote_log)
            status = final_data.get("status")
            if pro:
                mark = (
                    final_data.get("phase"), final_data.get("last_block"),
                    status, len(remote_log),
                )
                if mark != progress_mark:
                    if progress_mark is None or mark[0] != progress_mark[0]:
                        _log_pro_phase(add_log, final_data, bool(new_lines))
                    elif mark[1] != progress_mark[1] and not new_lines:
                        _log_pro_blocks(add_log, final_data)
                    progress_mark = mark
                    # Any movement - queued, connecting, a block - restarts the
                    # stall clock, so the connection phase is part of the budget
                    # instead of silently eating it.
                    deadline = min(hard_deadline, time.monotonic() + PRO_STALL_SECONDS)
            lease = SLOT_LEASE.get() if pro else None
            if lease is not None and status in ("queued", "running", "cancelling"):
                parked = status == "queued" and str(final_data.get("phase") or "") in PRO_PARKED_PHASES
                if parked and not lease.paused:
                    add_log(
                        "The gateway service is holding this display back "
                        f"({final_data.get('phase')}); releasing the Home Assistant transfer slot meanwhile."
                    )
                    await lease.pause()
                elif not parked and lease.paused:
                    resume_started = time.monotonic()
                    try:
                        await lease.resume()
                    except asyncio.CancelledError:
                        _cancel_pro_job_in_background(hass, base_url, job_id, headers)
                        raise
                    # Waiting for our turn is not a stall of the transfer.
                    hard_deadline += time.monotonic() - resume_started
                    deadline = min(hard_deadline, time.monotonic() + PRO_STALL_SECONDS)
            if status == "succeeded":
                add_log("Gateway transfer job completed successfully.")
                break
            if status == "failed":
                error = final_data.get("error") or "ble_transfer_failed"
                _report_transfer(hass, gateway_id, address, False, str(error), remote_log)
                return {
                    "ok": False,
                    "error": error,
                    "log": log,
                    "raw": final_data,
                    # ble_transfer_failed really is the display refusing to
                    # answer; the errors listed in GATEWAY_SIDE_JOB_ERRORS never
                    # reached it at all.
                    "gateway_side": error in GATEWAY_SIDE_JOB_ERRORS,
                }
        else:
            phase = str(final_data.get("phase") or "unknown")
            last_block = final_data.get("last_block", "?")
            total_blocks = final_data.get("total_blocks", "?")
            add_log(
                "Timed out waiting for the gateway transfer job "
                f"at phase {phase}, block {last_block}/{total_blocks}."
            )
            _report_transfer(
                hass, gateway_id, address, False, "gateway_transfer_timeout",
                final_data.get("log"),
            )
            # The HTTP poll timing out does not cancel a synchronous GATT write
            # already running on the ESP32. Current firmware disconnects BLE
            # and schedules its own restart here; older firmware returns 404,
            # which remains a useful upgrade diagnostic instead of silently
            # leaving the gateway wedged forever.
            cancel_url = (
                f"{base_url}/api/transfer/cancel?id={quote(job_id, safe='')}"
            )
            try:
                async with _gateway_http_lock(hass, base_url), session.post(
                    cancel_url, timeout=8, headers=headers
                ) as response:
                    cancel_data = await response.json(content_type=None)
                    if response.status in {200, 202} and cancel_data.get("ok") is not False:
                        if pro:
                            add_log(
                                "Gateway accepted transfer cancellation; the Raspberry Pi "
                                "service releases the Bluetooth slot without a restart."
                            )
                        else:
                            add_log(
                                "Gateway accepted transfer cancellation; waiting for "
                                "BLE disconnect and automatic recovery restart."
                            )
                            await asyncio.sleep(2)
                    elif response.status == 404:
                        add_log(
                            "Gateway firmware does not support transfer cancellation; "
                            "update its firmware to enable automatic recovery."
                        )
                    else:
                        add_log(
                            "Gateway rejected transfer cancellation: "
                            f"{cancel_data.get('error') or f'HTTP {response.status}'}"
                        )
            except Exception as cancel_exc:
                add_log(
                    "Gateway cancellation response was unavailable; it may already "
                    f"be restarting: {_exception_message(cancel_exc)}"
                )
            return {
                "ok": False,
                "error": "gateway_transfer_timeout",
                "log": log,
                "raw": final_data,
                "gateway_side": True,
            }
    except Exception as exc:
        message = _exception_message(exc)
        add_log(f"Gateway send failed: {message}")
        return {"ok": False, "error": message, "log": log, "gateway_side": True}

    add_log("Gateway transfer finished.")
    _report_transfer(hass, gateway_id, address, True)
    return {"ok": True, "gateway_id": gateway_id, "address": address, "log": log}


class MdnsUnavailable(RuntimeError):
    """Home Assistant's zeroconf cannot be used here (port 5353 taken, no multicast, ...)."""


MDNS_NOTE_CS = (
    "mDNS (zeroconf) v Home Assistantu není dostupný, proto jsem síť prohledal "
    "přímo (sken místní podsítě)."
)
MDNS_NOTE_EN = (
    "mDNS (zeroconf) is not available in Home Assistant, so the local subnet "
    "was scanned directly instead."
)


async def async_discover_gateways(hass: HomeAssistant, seconds: int = 10) -> list[dict[str, Any]]:
    """mDNS discovery as a plain list; never raises when zeroconf is unusable.

    Used by the background monitor, which must not trigger a subnet scan: when
    mDNS is down this quietly returns nothing (and is skipped for a while, so
    zeroconf is not asked to open its socket again on every 30 s sweep).
    """
    if not mdns_available(hass):
        return []
    try:
        found = await _async_discover_mdns(hass, seconds)
    except MdnsUnavailable as exc:
        mark_mdns_unavailable(hass, exc.__cause__ or exc)
        return []
    mark_mdns_available(hass)
    return found


async def async_discover_gateways_ex(hass: HomeAssistant, seconds: int = 10) -> dict[str, Any]:
    """User-requested search: mDNS if it works, otherwise a subnet scan.

    Returns {"ok", "method": "mdns" | "subnet", "note", "note_en", "discovered"}.
    """
    if mdns_available(hass):
        try:
            found = await _async_discover_mdns(hass, seconds)
        except MdnsUnavailable as exc:
            mark_mdns_unavailable(hass, exc.__cause__ or exc)
        else:
            mark_mdns_available(hass)
            return {"ok": True, "method": "mdns", "note": "", "note_en": "", "discovered": found}

    from .subnet_scan import async_scan_subnets

    try:
        found = await async_scan_subnets(hass)
    except Exception as exc:
        _LOGGER.debug("Subnet scan failed: %s: %s", type(exc).__name__, exc)
        return {
            "ok": False,
            "method": "subnet",
            "error": "Hledání gatewayí se nepodařilo: mDNS není dostupný a sken sítě selhal. "
            "Zadejte adresu gatewaye ručně.",
            "error_en": "Gateway search failed: mDNS is unavailable and the network scan failed. "
            "Enter the gateway address manually.",
            "note": MDNS_NOTE_CS,
            "note_en": MDNS_NOTE_EN,
            "discovered": [],
        }
    return {
        "ok": True,
        "method": "subnet",
        "note": MDNS_NOTE_CS,
        "note_en": MDNS_NOTE_EN,
        "discovered": found,
    }


async def _async_discover_mdns(hass: HomeAssistant, seconds: int = 10) -> list[dict[str, Any]]:
    try:
        from homeassistant.components.zeroconf import async_get_instance
        from zeroconf import ServiceStateChange
        from zeroconf.asyncio import AsyncServiceBrowser, AsyncServiceInfo

        aiozc = await async_get_instance(hass)
        zc = getattr(aiozc, "zeroconf", aiozc)
    except Exception as exc:
        raise MdnsUnavailable(f"zeroconf is not available: {exc}") from exc

    found: dict[str, dict[str, Any]] = {}
    pending: set[asyncio.Task[None]] = set()

    async def resolve(service_type: str, name: str) -> None:
        info = AsyncServiceInfo(service_type, name)
        if not await info.async_request(zc, timeout=3000):
            return
        addresses = info.parsed_addresses()
        if not addresses:
            return
        properties = {
            key.decode(errors="ignore"): value.decode(errors="ignore")
            for key, value in (info.properties or {}).items()
        }
        found[name] = {
            "name": name.removesuffix("." + DISCOVERY_SERVICE),
            "host": addresses[0],
            "port": info.port,
            "gateway_id": properties.get("id", ""),
            "firmware": properties.get("fw", ""),
            "chip": properties.get("chip", ""),
            "ota_supported": properties.get("ota", "") == "1",
            "auth_required": properties.get("auth", "") == "token",
            "model": properties.get("model", ""),
            "server": str(info.server or "").rstrip("."),
        }

    def resolver_finished(task: asyncio.Task[None]) -> None:
        pending.discard(task)
        if not task.cancelled():
            task.exception()

    def on_service_state_change(
        zeroconf: Any,
        service_type: str,
        name: str,
        state_change: ServiceStateChange,
    ) -> None:
        del zeroconf
        if state_change not in (ServiceStateChange.Added, ServiceStateChange.Updated):
            return
        task = hass.async_create_task(resolve(service_type, name))
        pending.add(task)
        task.add_done_callback(resolver_finished)

    try:
        browser = AsyncServiceBrowser(
            zc,
            DISCOVERY_SERVICE,
            handlers=[on_service_state_change],
        )
    except Exception as exc:
        raise MdnsUnavailable(f"zeroconf browser failed: {exc}") from exc
    try:
        await asyncio.sleep(max(1, min(15, seconds)))
    finally:
        await browser.async_cancel()
        if pending:
            await asyncio.gather(*pending, return_exceptions=True)
    return list(found.values())


def _is_flashable_serial_device(device: str, vid: int | None = None, pid: int | None = None) -> bool:
    """Exclude built-in Linux UARTs which cannot be an attached USB ESP board."""
    normalized = str(device or "").strip().lower().replace("\\", "/")
    if not normalized:
        return False
    # "/dev/serial/by-id/../../sda" starts with an allowed prefix but names
    # something else entirely.
    if ".." in normalized.split("/"):
        return False
    if normalized.startswith("com") and normalized[3:].isdigit():
        return True
    if vid is not None or pid is not None:
        return True
    return normalized.startswith(
        (
            "/dev/ttyusb",
            "/dev/ttyacm",
            "/dev/serial/by-id/",
            "/dev/cu.usb",
            "/dev/cu.wchusb",
            "/dev/cu.slab_usb",
        )
    )


_PROTECTED_SERIAL_MARKERS = ("smlight", "slzb-06")


def _serial_port_rejection(port: str) -> str | None:
    """Why a caller-supplied serial port must not be opened, or None.

    The flash path has always refused built-in UARTs and the SMLIGHT Zigbee
    coordinator; the status and Wi-Fi commands opened whatever string the
    websocket client sent, so they could talk to a Zigbee dongle or any other
    device node. They now apply the same two checks.
    """
    protection = _serial_port_protection_reason_for_device(port)
    if protection:
        return protection
    if not _is_flashable_serial_device(port):
        return (
            f"Port {port or '(none)'} is not a USB serial device. "
            "Select /dev/ttyACM*, /dev/ttyUSB*, or a USB device path."
        )
    return None


def _serial_port_protection_reason(port: Any) -> str | None:
    """Protect known non-gateway USB devices from accidental firmware writes."""
    identity = " ".join(
        str(getattr(port, field, "") or "")
        for field in ("device", "name", "description", "hwid", "manufacturer", "product")
    ).lower()
    if any(marker in identity for marker in _PROTECTED_SERIAL_MARKERS):
        return (
            "Port patří zařízení SMLIGHT SLZB-06, nikoli DRATEK gatewayi. "
            "Jeho firmware nelze z této integrace přepsat."
        )
    return None


def _serial_port_protection_reason_for_device(device: str) -> str | None:
    """Look up protection metadata for one currently attached serial device."""
    try:
        from serial.tools import list_ports
    except Exception:
        return None
    normalized = str(device or "").strip().lower()
    for port in list_ports.comports():
        if str(port.device or "").strip().lower() == normalized:
            return _serial_port_protection_reason(port)
    return None


def _list_serial_ports_sync() -> list[dict[str, Any]]:
    try:
        from serial.tools import list_ports
    except Exception as exc:
        raise RuntimeError(f"pyserial is not available: {exc}") from exc
    ports = []
    for port in list_ports.comports():
        if not _is_flashable_serial_device(port.device, port.vid, port.pid):
            continue
        protection_reason = _serial_port_protection_reason(port)
        ports.append({
            "device": port.device,
            "name": port.name,
            "description": port.description,
            "hwid": port.hwid,
            "manufacturer": port.manufacturer,
            "vid": port.vid,
            "pid": port.pid,
            "flashable": protection_reason is None,
            "warning": protection_reason,
        })
    return sorted(
        ports,
        key=lambda port: (
            not port["flashable"],
            port.get("vid") is None and port.get("pid") is None,
            str(port.get("device") or ""),
        ),
    )


async def async_list_serial_ports(hass: HomeAssistant) -> list[dict[str, Any]]:
    return await hass.async_add_executor_job(_list_serial_ports_sync)


def _safe_log_line(line: str, password: str) -> str:
    return line.replace(password, "********") if password else line


def _extract_json_object(text: str) -> dict[str, Any] | None:
    start = text.find("{")
    while start >= 0:
        depth = 0
        in_string = False
        escaped = False
        for index in range(start, len(text)):
            char = text[index]
            if escaped:
                escaped = False
                continue
            if char == "\\":
                escaped = True
                continue
            if char == '"':
                in_string = not in_string
                continue
            if in_string:
                continue
            if char == "{":
                depth += 1
            elif char == "}":
                depth -= 1
                if depth == 0:
                    candidate = text[start : index + 1]
                    try:
                        payload = json.loads(candidate)
                    except json.JSONDecodeError:
                        break
                    return payload if isinstance(payload, dict) else None
        start = text.find("{", start + 1)
    return None


def _safe_network_hostname(hostname: str) -> str:
    value = str(hostname or "").strip().lower().replace("_", "-")
    safe = []
    previous_dash = False
    for char in value:
        valid = char.isalnum() or char == "-"
        next_char = char if valid else "-"
        if next_char == "-":
            if previous_dash:
                continue
            previous_dash = True
        else:
            previous_dash = False
        safe.append(next_char)
    normalized = "".join(safe).strip("-")
    return (normalized or "dratek-eink-gateway")[:63].strip("-") or "dratek-eink-gateway"


def _open_serial_without_reset(serial_module: Any, port: str, timeout: float = 0.5) -> Any:
    """Open a gateway serial port without deliberately toggling its reset lines."""
    ser = serial_module.Serial()
    ser.port = port
    ser.baudrate = 115200
    ser.timeout = timeout
    ser.write_timeout = 3
    ser.dsrdtr = False
    ser.rtscts = False
    ser.dtr = False
    ser.rts = False
    ser.open()
    return ser


# Physical aliases (/dev/serial/by-id and /dev/ttyUSB) share one lock.
_SERIAL_LOCKS: dict[str, Any] = {}
_SERIAL_LOCKS_GUARD = threading.Lock()


def _exclusive_serial(operation):
    @functools.wraps(operation)
    def wrapped(port, *args, **kwargs):
        key = str(Path(port).resolve()).casefold()
        with _SERIAL_LOCKS_GUARD:
            lock = _SERIAL_LOCKS.setdefault(key, threading.Lock())
        if not lock.acquire(blocking=False):
            result = {"ok": False, "error": "USB port is busy with another operation.", "log": []}
            job = kwargs.get("job") or (args[4] if len(args) > 4 else None)
            if job is not None:
                job.update(result, status="failed")
            return result
        try:
            return operation(port, *args, **kwargs)
        finally:
            lock.release()
    return wrapped


def _provision_wifi_over_serial(
    port: str,
    ssid: str,
    password: str,
    hostname: str,
    add_log: Any,
    timeout_seconds: int = 60,
) -> bool:
    """Retry opens and commands after reboot, without resetting the application."""
    import serial

    payload = json.dumps({"cmd": "wifi", "ssid": ssid, "password": password,
                          "hostname": _safe_network_hostname(hostname)},
                         ensure_ascii=False, separators=(",", ":")) + "\n"
    deadline = time.monotonic() + timeout_seconds
    attempts = 0
    while time.monotonic() < deadline:
        try:
            with _open_serial_without_reset(serial, port) as ser:
                next_send_at = time.monotonic() + 1
                pending = ""
                while time.monotonic() < deadline:
                    now = time.monotonic()
                    if now >= next_send_at:
                        attempts += 1
                        add_log(f"Sending Wi-Fi configuration (attempt {attempts}).")
                        ser.write(payload.encode("utf-8"))
                        ser.flush()
                        next_send_at = now + 4
                    pending += ser.readline().decode(errors="replace")
                    while "\n" in pending:
                        line, pending = pending.split("\n", 1)
                        add_log(_safe_log_line(line.strip(), password))
                        response = _extract_json_object(line)
                        if response and response.get("ok") is True and response.get("message") == "wifi_config_saved":
                            return True
                    pending = pending[-8192:]
        except (OSError, serial.SerialException) as exc:
            add_log(_safe_log_line(f"Waiting for USB after reboot: {exc}", password))
            time.sleep(0.5)
    return False


def _run_esptool(command: list[str], add_log: Any, timeout: float = 300) -> int:
    """Drain output on a reader thread so a silent child cannot defeat the timeout."""
    with subprocess.Popen(command, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                          text=True, encoding="utf-8", errors="replace", bufsize=1) as proc:
        lines: queue.Queue = queue.Queue()
        def read_output():
            try:
                for line in proc.stdout:
                    lines.put(line)
            finally:
                lines.put(None)
        reader = threading.Thread(target=read_output, daemon=True)
        reader.start()
        deadline = time.monotonic() + timeout
        try:
            while True:
                remaining = deadline - time.monotonic()
                if remaining <= 0:
                    raise TimeoutError("Firmware upload timed out. Check the USB connection.")
                try:
                    line = lines.get(timeout=min(0.25, remaining))
                except queue.Empty:
                    continue
                if line is None:
                    return proc.wait(timeout=max(0.01, deadline - time.monotonic()))
                if line.strip():
                    add_log(line.strip())
        finally:
            if proc.poll() is None:
                proc.kill()
            proc.wait()
            reader.join(timeout=2)


def _is_esptool_transport_failure(output: str) -> bool:
    """Return whether esptool failed because its serial transport was interrupted."""
    normalized = output.lower()
    return any(reason in normalized for reason in (
        "write timeout",
        "packet content transfer stopped",
        "serial exception",
        "invalid head of packet",
        "no more data to read from the serial port",
        "device disconnected",
        "could not open port",
    ))


def _friendly_esptool_error(detail: str, port: str, selected_chip: str) -> str:
    """Explain a detected chip mismatch without esptool's ambiguous wording."""
    mismatch = re.search(r"this chip is\s+([^,]+),\s+not\s+([^.]+)", detail, re.IGNORECASE)
    if mismatch:
        detected = mismatch.group(1).strip()
        return (
            f"Na portu {port} byl rozpoznán čip {detected}, ale je vybrán firmware "
            f"{selected_chip}. Vyberte port připojené desky nebo správný typ desky."
        )
    return detail


@_exclusive_serial
def _flash_gateway_sync(
    port: str,
    ssid: str,
    password: str,
    hostname: str,
    chip: str,
    job: dict[str, Any] | None = None,
) -> dict[str, Any]:
    log: list[str] = [] if job is None else job["log"]

    def add_log(line: str) -> None:
        log.append(_safe_log_line(line, password))
        if job is not None:
            job["updated_at"] = int(time.time())

    if job is not None:
        job["status"] = "running"
        job["ok"] = None
    profile = FLASH_PROFILES.get(chip)
    if profile is None or not ssid or len(ssid.encode("utf-8")) > 32 or len(password.encode("utf-8")) > 64:
        error = "Select a supported ESP board and enter valid Wi-Fi credentials (SSID up to 32 bytes, password up to 64 bytes)."
        if job is not None:
            job.update(status="failed", ok=False, error=error)
        return {"ok": False, "error": error, "log": log}
    protection_reason = _serial_port_protection_reason_for_device(port)
    if protection_reason:
        add_log(protection_reason)
        if job is not None:
            job.update(status="failed", ok=False, error=protection_reason)
        return {"ok": False, "error": protection_reason, "log": log}
    if not _is_flashable_serial_device(port):
        error = (
            f"Port {port or '(none)'} is not a USB serial device suitable for flashing. "
            "Connect the ESP directly to the Home Assistant machine and select "
            "/dev/ttyACM*, /dev/ttyUSB*, or a USB device path."
        )
        add_log(error)
        if job is not None:
            job["status"] = "failed"
            job["ok"] = False
            job["error"] = error
        return {"ok": False, "error": error, "log": log}
    files = profile["files"]
    missing = [str(path.name) for _offset, path in files.values() if not path.exists()]
    if missing:
        if job is not None:
            job["status"] = "failed"
            job["ok"] = False
            job["error"] = "missing_firmware_binary"
        return {
            "ok": False,
            "error": "missing_firmware_binary",
            "log": [
                "Firmware binary is not bundled in this installation yet.",
                "Missing: " + ", ".join(missing),
                "Build firmware/dratek-eink-gateway and place binaries into custom_components/dratek_eink/firmware.",
            ],
        }

    add_log(f"Flashing {profile['label']} firmware and clearing old Wi-Fi/OTA settings in one session...")
    try:
        with tempfile.TemporaryDirectory(prefix="dratek-flash-") as directory:
            erased = Path(directory) / "reset-settings.bin"
            erased.write_bytes(b"\xff" * NVS_ERASE_SIZE)
            command = [sys.executable, "-u", "-m", "esptool", "--chip", profile["chip"],
                       "--port", port, "--baud", ESPTOOL_FLASH_BAUD,
                       "--after", "hard-reset", "write-flash", "-z"]
            parts = [files[key] for key in FLASH_PART_ORDER] + [(NVS_ERASE_OFFSET, erased)]
            for offset, path in sorted(parts):
                command.extend([hex(offset), str(path)])
            code = _run_esptool(command, add_log)
            output = "\n".join(log)
            if code != 0 and _is_esptool_transport_failure(output):
                add_log("USB transfer interrupted. Retrying once at 57600 baud using the ROM loader.")
                command[command.index("--baud") + 1] = "57600"
                command.insert(command.index("write-flash"), "--no-stub")
                time.sleep(1)
                code = _run_esptool(command, add_log, timeout=480)
            if code != 0:
                detail = next((line for line in reversed(log) if any(word in line.lower()
                              for word in ("fatal", "error", "failed", "wrong chip"))), "See USB upload log.")
                detail = _friendly_esptool_error(detail, port, profile["label"])
                raise RuntimeError(f"esptool ({code}): {detail}")
    except Exception as exc:
        error = _safe_log_line(str(exc), password)
        if job is not None:
            job.update(status="failed", ok=False, error=error)
        return {"ok": False, "error": error, "log": log}

    if job is not None:
        job.update(status="provisioning", firmware_flashed=True)
    add_log("Firmware flashed. Sending Wi-Fi configuration over serial...")
    try:
        if _provision_wifi_over_serial(port, ssid, password, hostname, add_log):
            if job is not None:
                job["status"] = "done"
                job["ok"] = True
                job["completed_at"] = int(time.time())
            return {"ok": True, "firmware_flashed": True, "log": log}
    except Exception as exc:
        if job is not None:
            job["status"] = "failed"
            job["ok"] = False
            job["error"] = _safe_log_line(f"Wi-Fi provisioning failed: {exc}", password)
        return {"ok": False, "firmware_flashed": True, "error": _safe_log_line(f"Wi-Fi provisioning failed: {exc}", password), "log": log}

    error = (
        "Firmware was flashed successfully, but the ESP32 did not acknowledge "
        "the Wi-Fi configuration over serial. Press RESET once (without BOOT), then use Wi-Fi only; no reflash is needed."
    )
    if job is not None:
        job["status"] = "failed"
        job["ok"] = False
        job["error"] = error
    return {"ok": False, "firmware_flashed": True, "error": error, "log": log}


async def async_flash_gateway(
    hass: HomeAssistant,
    port: str,
    ssid: str,
    password: str,
    hostname: str,
    chip: str = "esp32",
) -> dict[str, Any]:
    if is_pro_chip(chip):
        raise ValueError(PRO_NOT_FLASHABLE_MESSAGE)
    return await hass.async_add_executor_job(_flash_gateway_sync, port, ssid, password, hostname, chip)


async def async_start_flash_gateway(
    hass: HomeAssistant,
    port: str,
    ssid: str,
    password: str,
    hostname: str,
    chip: str = "esp32",
) -> dict[str, Any]:
    if is_pro_chip(chip):
        raise ValueError(PRO_NOT_FLASHABLE_MESSAGE)
    jobs = hass.data.setdefault(FLASH_JOBS_KEY, {})
    _prune_jobs(jobs)
    job_id = str(uuid.uuid4())
    job = {
        "job_id": job_id,
        "status": "queued",
        "ok": None,
        "error": "",
        "log": ["Flash job queued."],
        "created_at": int(time.time()),
        "updated_at": int(time.time()),
    }
    jobs[job_id] = job

    async def runner() -> None:
        await hass.async_add_executor_job(_flash_gateway_sync, port, ssid, password, hostname, chip, job)

    hass.async_create_task(runner())
    return job


def async_get_flash_job(hass: HomeAssistant, job_id: str) -> dict[str, Any] | None:
    return hass.data.setdefault(FLASH_JOBS_KEY, {}).get(job_id)


@_exclusive_serial
def _serial_gateway_command_sync(
    port: str,
    command: dict[str, Any],
    password: str = "",
    read_seconds: int = 8,
    continue_after_json: bool = False,
) -> dict[str, Any]:
    log: list[str] = []
    result_payload: dict[str, Any] | None = None
    rejection = _serial_port_rejection(port)
    if rejection:
        return {"ok": False, "error": rejection, "log": log}
    try:
        import serial

        with _open_serial_without_reset(serial, port) as ser:
            serialized_command = json.dumps(command) + "\n" if command else ""
            deadline = time.time() + max(1, min(20, read_seconds))
            next_send_at = time.time() + (1.0 if command else read_seconds + 1)
            while time.time() < deadline:
                now = time.time()
                if serialized_command and now >= next_send_at:
                    ser.write(serialized_command.encode())
                    ser.flush()
                    next_send_at = now + 2
                line = ser.readline().decode(errors="ignore").strip()
                if line:
                    log.append(_safe_log_line(line, password))
                    payload = _extract_json_object(line)
                    if payload is not None:
                        result_payload = payload
                        if not continue_after_json:
                            return {"ok": bool(payload.get("ok", True)), "payload": payload, "log": log}
    except Exception as exc:
        return {"ok": False, "error": str(exc), "log": log}
    if result_payload is not None:
        return {"ok": bool(result_payload.get("ok", True)), "payload": result_payload, "log": log}
    return {"ok": False, "error": "No JSON response from ESP32 over serial.", "log": log}


async def async_serial_gateway_status(hass: HomeAssistant, port: str) -> dict[str, Any]:
    return await hass.async_add_executor_job(
        _serial_gateway_command_sync,
        port,
        {"cmd": "status"},
        "",
        12,
        True,
    )


async def async_serial_gateway_wifi(
    hass: HomeAssistant,
    port: str,
    ssid: str,
    password: str,
    hostname: str,
) -> dict[str, Any]:
    return await hass.async_add_executor_job(
        _serial_wifi_sync, port, ssid, password, hostname,
    )


@_exclusive_serial
def _serial_wifi_sync(port: str, ssid: str, password: str, hostname: str) -> dict[str, Any]:
    log: list[str] = []
    rejection = _serial_port_rejection(port)
    if rejection:
        return {"ok": False, "log": log, "error": rejection}
    try:
        ok = _provision_wifi_over_serial(port, ssid, password, hostname, log.append)
        return {"ok": ok, "log": log, "error": "" if ok else "ESP did not acknowledge Wi-Fi settings. Press RESET without BOOT and retry Wi-Fi only."}
    except Exception as exc:
        return {"ok": False, "log": log, "error": _safe_log_line(str(exc), password)}
