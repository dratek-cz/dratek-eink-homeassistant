"""Find DRATEK gateways by asking the local subnets, without mDNS.

Used only when the user explicitly searches for a gateway and Home Assistant's
zeroconf is not usable. Every probe is a single read-only ``GET /api/status``;
nothing is ever written to any host. A host counts as a DRATEK gateway only if
its answer carries the gateway firmware's signature (see ``is_gateway_status``),
so other devices that happen to answer on port 80 are ignored.
"""

from __future__ import annotations

import asyncio
import ipaddress
import json
import logging
import re
import socket
from typing import Any

from .routing import is_pro_chip

_LOGGER = logging.getLogger(__name__)

MAX_ADDRESSES = 1024
CONCURRENCY = 64
PROBE_TIMEOUT_SECONDS = 0.8
MAX_BODY_BYTES = 16384
# Hard stop for the whole sweep, independent of the per-host timeout.
TOTAL_TIMEOUT_SECONDS = 45
# Widest network we walk: a /22 (1024 addresses) around our own address.
WIDEST_PREFIX = 22
GATEWAY_ID_PREFIX = "dratek-eink-gateway"

# Virtual / tunnel interfaces that never hold a gateway.
_SKIP_ADAPTER = re.compile(
    r"^(lo|docker|br-|veth|virbr|vmnet|vboxnet|tun|tap|tailscale|zt|wg|cni|flannel|podman)",
    re.IGNORECASE,
)


def is_gateway_status(payload: Any) -> bool:
    """True only for the answer of the DRATEK gateway firmware's /api/status."""
    if not isinstance(payload, dict):
        return False
    gateway_id = payload.get("gateway_id")
    if (
        is_pro_chip(payload.get("chip"))
        and str(payload.get("platform") or "").strip().lower() == "linux"
    ):
        # DRATEK Gateway PRO is a Raspberry Pi service: its id is not an ESP
        # one and it reports no heap, but it names itself unambiguously.
        return (
            isinstance(gateway_id, str)
            and bool(gateway_id.strip())
            and isinstance(payload.get("firmware"), str)
        )
    return (
        isinstance(gateway_id, str)
        and gateway_id.startswith(GATEWAY_ID_PREFIX)
        and isinstance(payload.get("firmware"), str)
        and isinstance(payload.get("chip"), str)
        and "uptime_ms" in payload
        and "free_heap" in payload
    )


def _socket_local_ipv4() -> list[tuple[str, int, str, bool]]:
    """Last resort: the address the OS would use to reach the outside."""
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as sock:
            sock.connect(("192.0.2.1", 9))  # UDP connect sends nothing
            return [(sock.getsockname()[0], 24, "default", True)]
    except OSError:
        return []


async def async_local_interfaces(hass: Any) -> list[tuple[str, int, str, bool]]:
    """(address, prefix, adapter name, is_default) for our IPv4 interfaces."""
    found: list[tuple[str, int, str, bool]] = []
    try:
        from homeassistant.components.network import async_get_adapters

        for adapter in await async_get_adapters(hass):
            if adapter.get("enabled") is False:
                continue
            name = str(adapter.get("name") or "")
            for item in adapter.get("ipv4") or []:
                address = str(item.get("address") or "")
                prefix = int(item.get("network_prefix") or 24)
                found.append((address, prefix, name, bool(adapter.get("default"))))
    except Exception as exc:  # helper missing in old HA / tests
        _LOGGER.debug("Network adapters unavailable (%s); using the socket fallback.", exc)
    if not found:
        found = _socket_local_ipv4()
    return found


def plan_targets(
    interfaces: list[tuple[str, int, str, bool]], max_addresses: int = MAX_ADDRESSES
) -> list[str]:
    """Addresses to probe: private networks only, at most ``max_addresses``."""
    own: set[str] = set()
    networks: list[ipaddress.IPv4Network] = []
    for address, prefix, name, is_default in sorted(interfaces, key=lambda i: not i[3]):
        try:
            ip = ipaddress.IPv4Address(address)
        except ValueError:
            continue
        own.add(str(ip))
        if _SKIP_ADAPTER.match(name or "") or not ip.is_private:
            continue
        if ip.is_loopback or ip.is_link_local:
            continue
        prefix = max(WIDEST_PREFIX, min(30, int(prefix)))
        network = ipaddress.ip_network(f"{ip}/{prefix}", strict=False)
        if network not in networks:
            networks.append(network)
    targets: list[str] = []
    seen: set[str] = set()
    for network in networks:
        for host in network.hosts():
            text = str(host)
            if text in own or text in seen:
                continue
            seen.add(text)
            targets.append(text)
            if len(targets) >= max_addresses:
                return targets
    return targets


async def _probe(session: Any, host: str, port: int, timeout: float) -> dict[str, Any] | None:
    import aiohttp

    netloc = host if port == 80 else f"{host}:{port}"
    try:
        async with session.get(
            f"http://{netloc}/api/status",
            timeout=aiohttp.ClientTimeout(total=timeout),
            allow_redirects=False,
        ) as response:
            if response.status != 200:
                return None
            raw = await response.content.read(MAX_BODY_BYTES + 1)
    except (aiohttp.ClientError, asyncio.TimeoutError, OSError):
        return None
    if len(raw) > MAX_BODY_BYTES:
        return None
    try:
        payload = json.loads(raw.decode("utf-8", errors="strict"))
    except ValueError:
        return None
    if not is_gateway_status(payload):
        return None
    return {
        "name": str(payload.get("hostname") or payload["gateway_id"]),
        "host": host,
        "port": port,
        "gateway_id": payload["gateway_id"],
        "firmware": payload["firmware"],
        "chip": payload["chip"],
        "ota_supported": bool(payload.get("ota_supported")),
        "server": "",
        "wifi_rssi": payload.get("wifi_rssi"),
    }


async def async_scan_subnets(
    hass: Any,
    *,
    session: Any = None,
    targets: list[str] | None = None,
    port: int = 80,
    max_addresses: int = MAX_ADDRESSES,
    concurrency: int = CONCURRENCY,
    timeout: float = PROBE_TIMEOUT_SECONDS,
) -> list[dict[str, Any]]:
    """Probe the local subnets and return gateways in the mDNS result format."""
    if session is None:
        from .http_session import async_get_session

        session = async_get_session(hass)
    if targets is None:
        targets = plan_targets(await async_local_interfaces(hass), max_addresses)
    targets = list(targets)[: max(0, int(max_addresses))]
    if not targets:
        return []
    gate = asyncio.Semaphore(max(1, int(concurrency)))

    async def one(host: str) -> dict[str, Any] | None:
        async with gate:
            return await _probe(session, host, port, timeout)

    tasks = [asyncio.ensure_future(one(host)) for host in targets]
    done, pending = await asyncio.wait(tasks, timeout=TOTAL_TIMEOUT_SECONDS)
    for task in pending:
        task.cancel()
    if pending:
        _LOGGER.debug("Subnet scan hit the %s s limit.", TOTAL_TIMEOUT_SECONDS)
        await asyncio.gather(*pending, return_exceptions=True)
    results = [t.result() for t in done if not t.cancelled() and t.exception() is None]
    unique: dict[str, dict[str, Any]] = {}
    for item in results:
        if item:
            unique.setdefault(item["gateway_id"], item)
    return sorted(unique.values(), key=lambda g: tuple(int(p) for p in g["host"].split(".")))
