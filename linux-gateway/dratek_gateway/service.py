"""Wiring of the service and its command line."""

from __future__ import annotations

import argparse
import asyncio
import logging
import signal
import sys

from .api import GatewayApi
from .config import Config
from .const import SERVICE_VERSION
from .jobs import JobStore
from .mdns import MdnsAdvertiser, _local_ipv4_addresses
from .scan import ScanCoordinator
from .scheduler import Scheduler
from .security import TokenStore, stable_gateway_id

_LOGGER = logging.getLogger("dratek_gateway")


class Service:
    """Everything that runs, built from a config and a radio."""

    def __init__(self, cfg: Config, radio, *, with_mdns: bool = False) -> None:
        cfg.state_dir.mkdir(parents=True, exist_ok=True)
        self.cfg = cfg
        self.radio = radio
        self.gateway_id = stable_gateway_id(cfg.state_dir)
        self.tokens = TokenStore(cfg.state_dir / "token")
        self.store = JobStore(cfg.state_dir)
        self.scheduler: Scheduler
        self.scan = ScanCoordinator(
            radio, cache_ttl=cfg.scan_cache_ttl, max_seconds=cfg.scan_max_seconds,
            busy=lambda: bool(self.scheduler._active),
        )
        self.scheduler = Scheduler(cfg, radio, self.store, lookup=self.scan.lookup)
        self.mdns = MdnsAdvertiser(self.gateway_id, cfg.hostname, cfg.model, cfg.port) if with_mdns else None
        self.api = GatewayApi(
            cfg, self.gateway_id, self.scheduler, self.scan, self.tokens, radio,
            ip_provider=lambda: (_local_ipv4_addresses() or [None])[0],
            mdns_started=lambda: bool(self.mdns and self.mdns.started),
        )
        self._runner = None

    async def start(self, *, http: bool = True) -> None:
        if hasattr(self.radio, "start"):
            await self.radio.start()
        await self.scheduler.start()
        if http:
            from .httpd import serve

            self._runner = await serve(self.api, self.cfg.host, self.cfg.port)
        if self.mdns is not None:
            try:
                await self.mdns.start()
            except Exception:
                _LOGGER.exception("mDNS could not be started; continuing without it")

    async def stop(self) -> None:
        if self.mdns is not None:
            await self.mdns.stop()
        if self._runner is not None:
            await self._runner.cleanup()
        await self.scheduler.stop()
        if hasattr(self.radio, "stop"):
            await self.radio.stop()


async def _run(cfg: Config) -> None:
    from .radio import BleakRadio

    service = Service(cfg, BleakRadio(cfg), with_mdns=cfg.mdns)
    await service.start()
    _LOGGER.info("DRATEK Gateway PRO %s listening on %s:%s (id %s)", SERVICE_VERSION, cfg.host, cfg.port, service.gateway_id)
    stop = asyncio.Event()
    loop = asyncio.get_running_loop()
    for sig in (signal.SIGTERM, signal.SIGINT):
        loop.add_signal_handler(sig, stop.set)
    await stop.wait()
    await service.stop()


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="dratek-gateway")
    sub = parser.add_subparsers(dest="command")
    sub.add_parser("run", help="run the service (default)")
    sub.add_parser("show-token", help="print the pairing token (for typing into Home Assistant)")
    sub.add_parser("rotate-token", help="create and print a new pairing token")
    sub.add_parser("version", help="print the version")
    args = parser.parse_args(argv)
    cfg = Config.from_env()
    command = args.command or "run"
    if command == "version":
        print(SERVICE_VERSION)
        return 0
    if command in ("show-token", "rotate-token"):
        cfg.state_dir.mkdir(parents=True, exist_ok=True)
        tokens = TokenStore(cfg.state_dir / "token")
        print(tokens.rotate() if command == "rotate-token" else tokens.read_token())
        return 0
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
    try:
        asyncio.run(_run(cfg))
    except KeyboardInterrupt:
        pass
    return 0


if __name__ == "__main__":
    sys.exit(main())
