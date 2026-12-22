"""mDNS advertisement of the gateway. ``zeroconf`` is imported when started."""

from __future__ import annotations

import logging
import socket

from .const import CHIP_FAMILY, MDNS_SERVICE_TYPE, SERVICE_VERSION

_LOGGER = logging.getLogger(__name__)


def build_txt_properties(gateway_id: str, hostname: str, model: str) -> dict[str, str]:
    """TXT records. Public information only - never the pairing token."""
    return {
        "id": gateway_id,
        "name": hostname,
        "fw": SERVICE_VERSION,
        "chip": CHIP_FAMILY,
        "ota": "0",
        "auth": "token",
        "model": model or "DRATEK Gateway PRO",
    }


def instance_name(hostname: str) -> str:
    return f"{hostname}.{MDNS_SERVICE_TYPE}"


class MdnsAdvertiser:
    def __init__(self, gateway_id: str, hostname: str, model: str, port: int, addresses_provider=None) -> None:
        self.properties = build_txt_properties(gateway_id, hostname, model)
        self._hostname = hostname
        self._port = port
        self._addresses_provider = addresses_provider or _local_ipv4_addresses
        self._zc = None
        self._info = None
        self.started = False

    async def start(self) -> None:
        try:
            from zeroconf import ServiceInfo
            from zeroconf.asyncio import AsyncZeroconf
        except ImportError:
            _LOGGER.warning("zeroconf is not installed; the gateway will not be discoverable by mDNS")
            return
        addresses = [socket.inet_aton(a) for a in self._addresses_provider()]
        if not addresses:
            _LOGGER.warning("no IPv4 address found; mDNS advertisement skipped")
            return
        self._info = ServiceInfo(
            MDNS_SERVICE_TYPE,
            instance_name(self._hostname),
            addresses=addresses,
            port=self._port,
            properties={k: v.encode() for k, v in self.properties.items()},
            server=f"{self._hostname}.local.",
        )
        self._zc = AsyncZeroconf()
        await self._zc.async_register_service(self._info)
        self.started = True

    async def stop(self) -> None:
        if self._zc is not None:
            try:
                if self._info is not None:
                    await self._zc.async_unregister_service(self._info)
            finally:
                await self._zc.async_close()
            self._zc = None
            self.started = False


def _local_ipv4_addresses() -> list[str]:
    try:
        sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        try:
            sock.connect(("203.0.113.1", 9))  # UDP connect only selects a route; nothing is sent
            return [sock.getsockname()[0]]
        finally:
            sock.close()
    except OSError:
        return []
