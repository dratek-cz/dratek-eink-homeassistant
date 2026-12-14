"""Isolated tests for the no-mDNS network fallback (no Home Assistant needed).

Run:  PYTHONPATH=<dir with aiohttp> python3 -m unittest tests/test_network_fallback.py -v

Home Assistant, Pillow and the heavy sibling modules are replaced by stubs; the
integration package is loaded without executing its __init__.
"""

from __future__ import annotations

import asyncio
import importlib
import logging
import sys
import types
import unittest
from pathlib import Path
from unittest import mock

try:
    from aiohttp import web
except ModuleNotFoundError:  # pragma: no cover - depends on the environment
    web = None

# gateway.py imports aiohttp at module level and the discovery tests start a real
# aiohttp server, so none of these can run where aiohttp is missing (this NAS has
# no pip). They are skipped there, and run wherever aiohttp is installed.
NEEDS_AIOHTTP = unittest.skipIf(web is None, "aiohttp is not installed in this environment")

PKG_DIR = Path(__file__).resolve().parents[1] / "custom_components" / "dratek_eink"


def _stub(name: str, **attrs) -> types.ModuleType:
    module = types.ModuleType(name)
    module.__dict__.update(attrs)
    sys.modules[name] = module
    return module


def _load_package():
    for key in [k for k in sys.modules if k == "dratek_eink" or k.startswith("dratek_eink.")]:
        del sys.modules[key]
    package = types.ModuleType("dratek_eink")
    package.__path__ = [str(PKG_DIR)]
    sys.modules["dratek_eink"] = package
    # Heavy siblings that gateway.py imports at module level.
    for name, attrs in {
        "quicklz": {},
        "render": {
            "pack_bwr_image": None,
            "pack_bwr_region": None,
            "packing_description": None,
        },
        "discovery": {"resolve_raw_type": None},
    }.items():
        module = _stub(f"dratek_eink.{name}", **attrs)
        setattr(package, name, module)
    _stub("PIL", Image=types.SimpleNamespace())
    sys.modules["PIL.Image"] = sys.modules["PIL"].Image
    _stub("homeassistant")
    _stub("homeassistant.core", HomeAssistant=object)
    _stub("homeassistant.helpers")
    _stub("homeassistant.helpers.storage", Store=object)
    return package


# The stand-ins above replace Pillow and Home Assistant for the whole process.
# Put back whatever was there before, so tests that run after this module in one
# "unittest discover" still get the real Pillow.
_STUBBED_ROOTS = ("PIL", "homeassistant", "dratek_eink")
_modules_before: dict[str, types.ModuleType] = {}


def _stubbed_modules() -> dict[str, types.ModuleType]:
    return {
        key: module
        for key, module in list(sys.modules.items())
        if any(key == root or key.startswith(root + ".") for root in _STUBBED_ROOTS)
    }


def setUpModule():
    _modules_before.clear()
    _modules_before.update(_stubbed_modules())


def tearDownModule():
    for key in _stubbed_modules():
        if key not in _modules_before:
            del sys.modules[key]
    sys.modules.update(_modules_before)


class FakeHass:
    def __init__(self):
        self.data = {}
        self.tasks = []

    def async_create_task(self, coro):
        task = asyncio.ensure_future(coro)
        self.tasks.append(task)
        return task


def _set_ha_session(factory):
    _stub("homeassistant.helpers.aiohttp_client", async_get_clientsession=factory)


@NEEDS_AIOHTTP
class SessionFallbackTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        _load_package()
        self.mod = importlib.import_module("dratek_eink.http_session")
        self.hass = FakeHass()

    async def asyncTearDown(self):
        await self.mod.async_close_session(self.hass)

    async def test_ha_session_failure_uses_threaded_resolver_fallback_and_reuses_it(self):
        calls = []

        def broken(hass):
            calls.append(1)
            raise OSError(98, "Address in use")

        _set_ha_session(broken)
        with self.assertLogs("dratek_eink.http_session", level="DEBUG") as logs:
            first = self.mod.async_get_session(self.hass)
            second = self.mod.async_get_session(self.hass)
            third = self.mod.async_get_session(self.hass)
        import aiohttp

        self.assertIs(first, second)
        self.assertIs(second, third)
        self.assertFalse(first.closed)
        self.assertIsInstance(first.connector._resolver, aiohttp.ThreadedResolver)
        # HA session was tried once, not on every call.
        self.assertEqual(len(calls), 1)
        warnings = [r for r in logs.records if r.levelno == logging.WARNING]
        self.assertEqual(len(warnings), 1)
        self.assertIn("5353", warnings[0].getMessage())
        self.assertIn("záložní", warnings[0].getMessage())

    async def test_no_log_spam_over_many_calls_and_failures(self):
        _set_ha_session(mock.Mock(side_effect=OSError(98, "Address in use")))
        with self.assertLogs("dratek_eink.http_session", level="DEBUG") as logs:
            for _ in range(50):
                self.mod.async_get_session(self.hass)
            self.mod.mark_mdns_unavailable(self.hass, OSError("again"))
        self.assertEqual(sum(r.levelno >= logging.WARNING for r in logs.records), 1)

    async def test_ha_session_retried_after_interval_and_fallback_released(self):
        ha_session = object()
        state = {"fail": True, "calls": 0}

        def factory(hass):
            state["calls"] += 1
            if state["fail"]:
                raise OSError(98, "Address in use")
            return ha_session

        _set_ha_session(factory)
        fallback = self.mod.async_get_session(self.hass)
        self.assertEqual(state["calls"], 1)
        state["fail"] = False
        # Within the window: still the fallback, HA not asked again.
        self.assertIs(self.mod.async_get_session(self.hass), fallback)
        self.assertEqual(state["calls"], 1)
        # After the window: HA session is tried again and wins.
        with mock.patch.object(self.mod, "_now", return_value=self.mod._now() + self.mod.RETRY_SECONDS + 1):
            self.assertIs(self.mod.async_get_session(self.hass), ha_session)
        self.assertEqual(state["calls"], 2)
        await asyncio.gather(*self.hass.tasks)
        self.assertTrue(fallback.closed)
        self.assertIs(self.mod.async_get_session(self.hass), ha_session)

    async def test_ha_session_success_is_untouched(self):
        ha_session = object()
        factory = mock.Mock(return_value=ha_session)
        _set_ha_session(factory)
        self.assertIs(self.mod.async_get_session(self.hass), ha_session)
        self.assertIs(self.mod.async_get_session(self.hass), ha_session)
        factory.assert_called_with(self.hass)  # called with hass only
        self.assertIsNone(self.mod._state(self.hass)["session"])
        self.assertIsNone(self.mod._state(self.hass)["failed_at"])
        self.assertTrue(self.mod.mdns_available(self.hass))

    async def test_close_session(self):
        _set_ha_session(mock.Mock(side_effect=OSError(98, "x")))
        session = self.mod.async_get_session(self.hass)
        await self.mod.async_close_session(self.hass)
        self.assertTrue(session.closed)
        await self.mod.async_close_session(self.hass)  # idempotent
        # A new one is built on demand afterwards.
        self.assertIsNot(self.mod.async_get_session(self.hass), session)

    async def test_mdns_flag_expires(self):
        self.mod.mark_mdns_unavailable(self.hass, "x")
        self.assertFalse(self.mod.mdns_available(self.hass))
        with mock.patch.object(self.mod, "_now", return_value=self.mod._now() + self.mod.RETRY_SECONDS + 1):
            self.assertTrue(self.mod.mdns_available(self.hass))


@NEEDS_AIOHTTP
class GatewayAddressingTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        _load_package()
        _set_ha_session(lambda hass: object())
        self.gw = importlib.import_module("dratek_eink.gateway")
        self.hass = FakeHass()

    def _gateway(self, host="gw.local", ip="192.168.0.230", gateway_id="dratek-eink-gateway-aa"):
        return {
            "id": "1",
            "host": host,
            "gateway_id": gateway_id,
            "status": {"ok": True, "ip": ip, "gateway_id": gateway_id},
        }

    def test_last_known_ip_url(self):
        f = self.gw._last_known_ip_base_url
        self.assertEqual(f(self._gateway()), "http://192.168.0.230")
        self.assertEqual(f(self._gateway(host="gw.local:8080")), "http://192.168.0.230:8080")
        self.assertIsNone(f(self._gateway(host="192.168.0.5")))  # already an IP
        self.assertIsNone(f(self._gateway(ip="")))
        self.assertIsNone(f(self._gateway(ip="0.0.0.0")))
        self.assertIsNone(f({"host": "gw.local"}))

    async def test_hostname_failure_falls_back_to_last_ip(self):
        seen = []

        async def probe(hass, base_url):
            seen.append(base_url)
            if "gw.local" in base_url:
                return {"ok": False, "message": "Cannot connect to host gw.local"}
            return {"ok": True, "gateway_id": "dratek-eink-gateway-aa", "ip": "192.168.0.230"}

        with mock.patch.object(self.gw, "_async_probe_gateway_url", probe):
            result = await self.gw.async_gateway_status(self.hass, self._gateway())
        self.assertTrue(result["ok"])
        self.assertEqual(seen, ["http://gw.local", "http://192.168.0.230"])

    async def test_fallback_ip_rejected_when_other_gateway_has_it(self):
        async def probe(hass, base_url):
            if "gw.local" in base_url:
                return {"ok": False, "message": "boom"}
            return {"ok": True, "gateway_id": "dratek-eink-gateway-OTHER"}

        with mock.patch.object(self.gw, "_async_probe_gateway_url", probe):
            result = await self.gw.async_gateway_status(self.hass, self._gateway())
        self.assertFalse(result["ok"])
        self.assertEqual(result["message"], "boom")

    async def test_working_hostname_is_not_changed(self):
        seen = []

        async def probe(hass, base_url):
            seen.append(base_url)
            return {"ok": True, "gateway_id": "x"}

        with mock.patch.object(self.gw, "_async_probe_gateway_url", probe):
            await self.gw.async_gateway_status(self.hass, self._gateway())
        self.assertEqual(seen, ["http://gw.local"])

    async def test_busy_and_ip_hosts_do_not_retry(self):
        seen = []

        async def probe(hass, base_url):
            seen.append(base_url)
            return {"ok": False, "busy": True} if "gw.local" in base_url else {"ok": False, "message": "no"}

        with mock.patch.object(self.gw, "_async_probe_gateway_url", probe):
            await self.gw.async_gateway_status(self.hass, self._gateway())
            await self.gw.async_gateway_status(self.hass, self._gateway(host="10.0.0.9"))
        self.assertEqual(seen, ["http://gw.local", "http://10.0.0.9"])


@NEEDS_AIOHTTP
class DiscoveryFallbackTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        _load_package()
        _set_ha_session(lambda hass: object())
        zc = _stub("homeassistant.components.zeroconf")

        async def broken_instance(hass):
            raise OSError(98, "Address in use")

        zc.async_get_instance = broken_instance
        _stub("homeassistant.components")
        sys.modules["homeassistant.components"].zeroconf = zc
        _stub("zeroconf", ServiceStateChange=object)
        _stub("zeroconf.asyncio", AsyncServiceBrowser=object, AsyncServiceInfo=object)
        self.gw = importlib.import_module("dratek_eink.gateway")
        self.hass = FakeHass()

    async def test_mdns_down_gives_subnet_result_with_note_and_no_traceback(self):
        found = [{"name": "gw", "host": "192.168.0.230", "gateway_id": "dratek-eink-gateway-aa"}]
        scan = mock.AsyncMock(return_value=found)
        with mock.patch("dratek_eink.subnet_scan.async_scan_subnets", scan), self.assertLogs(
            "dratek_eink", level="DEBUG"
        ) as logs:
            first = await self.gw.async_discover_gateways_ex(self.hass)
            second = await self.gw.async_discover_gateways_ex(self.hass)
        self.assertEqual(first["method"], "subnet")
        self.assertTrue(first["ok"])
        self.assertEqual(first["discovered"], found)
        self.assertIn("mDNS", first["note"])
        self.assertIn("mDNS", first["note_en"])
        self.assertEqual(second["method"], "subnet")
        self.assertEqual(sum(r.levelno >= logging.WARNING for r in logs.records), 1)
        self.assertFalse(any(r.exc_info for r in logs.records))

    async def test_background_discovery_returns_empty_without_raising_or_scanning(self):
        scan = mock.AsyncMock()
        with mock.patch("dratek_eink.subnet_scan.async_scan_subnets", scan):
            self.assertEqual(await self.gw.async_discover_gateways(self.hass, 1), [])
            self.assertEqual(await self.gw.async_discover_gateways(self.hass, 1), [])
        scan.assert_not_called()

    async def test_scan_failure_returns_readable_error(self):
        with mock.patch("dratek_eink.subnet_scan.async_scan_subnets", mock.AsyncMock(side_effect=RuntimeError("x"))):
            result = await self.gw.async_discover_gateways_ex(self.hass)
        self.assertFalse(result["ok"])
        self.assertIn("ručně", result["error"])
        self.assertIn("manually", result["error_en"])

    async def test_working_mdns_unchanged(self):
        async def fake_mdns(hass, seconds):
            return [{"host": "1.2.3.4"}]

        scan = mock.AsyncMock()
        with mock.patch.object(self.gw, "_async_discover_mdns", fake_mdns), mock.patch(
            "dratek_eink.subnet_scan.async_scan_subnets", scan
        ):
            result = await self.gw.async_discover_gateways_ex(self.hass)
            plain = await self.gw.async_discover_gateways(self.hass)
        self.assertEqual(result["method"], "mdns")
        self.assertEqual(result["note"], "")
        self.assertEqual(result["discovered"], [{"host": "1.2.3.4"}])
        self.assertEqual(plain, [{"host": "1.2.3.4"}])
        scan.assert_not_called()


GATEWAY_PAYLOAD = {
    "ok": True,
    "gateway_id": "dratek-eink-gateway-a1b2c3",
    "hostname": "dratek-gw",
    "firmware": "0.1.76-gateway",
    "chip": "esp32s3",
    "ip": "127.0.0.1",
    "uptime_ms": 1234,
    "free_heap": 100000,
    "ota_supported": True,
    "wifi_rssi": -55,
}


@NEEDS_AIOHTTP
class SubnetScanTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        _load_package()
        self.scan = importlib.import_module("dratek_eink.subnet_scan")
        self.hits = []
        self.inflight = 0
        self.max_inflight = 0
        self.delay = 0.0
        self.method_seen = []

        async def status(request):
            self.method_seen.append(request.method)
            self.hits.append(request.path)
            self.inflight += 1
            self.max_inflight = max(self.max_inflight, self.inflight)
            try:
                if self.delay:
                    await asyncio.sleep(self.delay)
                return web.json_response(self.payload)
            finally:
                self.inflight -= 1

        self.payload = dict(GATEWAY_PAYLOAD)
        app = web.Application()
        app.router.add_get("/api/status", status)
        self.runner = web.AppRunner(app)
        await self.runner.setup()
        site = web.TCPSite(self.runner, "127.0.0.1", 0)
        await site.start()
        self.port = site._server.sockets[0].getsockname()[1]
        import aiohttp

        self.session = aiohttp.ClientSession()

    async def asyncTearDown(self):
        await self.session.close()
        await self.runner.cleanup()

    async def _scan(self, **kw):
        return await self.scan.async_scan_subnets(
            None, session=self.session, targets=["127.0.0.1"], port=self.port, **kw
        )

    async def test_identifies_gateway_in_discovery_format(self):
        found = await self._scan()
        self.assertEqual(len(found), 1)
        item = found[0]
        self.assertEqual(item["host"], "127.0.0.1")
        self.assertEqual(item["port"], self.port)
        self.assertEqual(item["gateway_id"], GATEWAY_PAYLOAD["gateway_id"])
        self.assertEqual(item["firmware"], "0.1.76-gateway")
        self.assertEqual(item["chip"], "esp32s3")
        self.assertTrue(item["ota_supported"])
        for key in ("name", "host", "port", "gateway_id", "firmware", "chip", "ota_supported", "server"):
            self.assertIn(key, item)
        self.assertEqual(self.method_seen, ["GET"])
        self.assertEqual(self.hits, ["/api/status"])

    async def test_ignores_foreign_answers(self):
        foreign = [
            {"ok": True, "status": "running"},
            {"gateway_id": "someone-else-1", "firmware": "1", "chip": "x", "uptime_ms": 1, "free_heap": 1},
            {"gateway_id": "dratek-eink-gateway-x", "firmware": "1"},  # incomplete
            ["a", "list"],
            "text",
            None,
        ]
        for payload in foreign:
            self.payload = payload
            self.assertEqual(await self._scan(), [], payload)

    async def test_ignores_non_json_and_non_200(self):
        app = web.Application()
        app.router.add_get("/api/status", lambda r: web.Response(text="<html>router</html>"))
        runner = web.AppRunner(app)
        await runner.setup()
        site = web.TCPSite(runner, "127.0.0.1", 0)
        await site.start()
        port = site._server.sockets[0].getsockname()[1]
        try:
            self.assertEqual(
                await self.scan.async_scan_subnets(None, session=self.session, targets=["127.0.0.1"], port=port), []
            )
        finally:
            await runner.cleanup()

    async def test_oversized_body_rejected(self):
        self.payload = {**GATEWAY_PAYLOAD, "pad": "x" * (self.scan.MAX_BODY_BYTES + 10)}
        self.assertEqual(await self._scan(), [])

    async def test_closed_port_and_timeout(self):
        # Closed port: connection refused is simply "nothing here".
        found = await self.scan.async_scan_subnets(
            None, session=self.session, targets=["127.0.0.1"], port=1, timeout=0.5
        )
        self.assertEqual(found, [])
        # Slow host: gives up after the short timeout.
        self.delay = 1.5
        import time

        started = time.monotonic()
        self.assertEqual(await self._scan(timeout=0.3), [])
        self.assertLess(time.monotonic() - started, 1.2)

    async def test_concurrency_limit(self):
        self.delay = 0.05
        targets = ["127.0.0.1"] * 20  # same server, 20 probes
        await self.scan.async_scan_subnets(
            None, session=self.session, targets=targets, port=self.port, concurrency=4
        )
        self.assertEqual(len(self.hits), 20)
        self.assertLessEqual(self.max_inflight, 4)
        self.assertGreaterEqual(self.max_inflight, 2)

    async def test_max_addresses_limit(self):
        await self.scan.async_scan_subnets(
            None, session=self.session, targets=["127.0.0.1"] * 50, port=self.port, max_addresses=7
        )
        self.assertEqual(len(self.hits), 7)

    async def test_event_loop_not_blocked(self):
        self.delay = 0.3
        ticks = 0

        async def ticker():
            nonlocal ticks
            while True:
                await asyncio.sleep(0.02)
                ticks += 1

        task = asyncio.ensure_future(ticker())
        await self._scan()
        task.cancel()
        self.assertGreater(ticks, 5)


class PlanTargetsTests(unittest.TestCase):
    def setUp(self):
        _load_package()
        self.scan = importlib.import_module("dratek_eink.subnet_scan")

    def test_private_24_excludes_own_ip_and_network_addresses(self):
        t = self.scan.plan_targets([("192.168.0.10", 24, "eth0", True)])
        self.assertEqual(len(t), 253)
        self.assertNotIn("192.168.0.10", t)
        self.assertNotIn("192.168.0.0", t)
        self.assertNotIn("192.168.0.255", t)

    def test_wide_networks_are_clamped_to_22_and_total_capped(self):
        t = self.scan.plan_targets([("10.1.2.3", 8, "eth0", True)])
        self.assertLessEqual(len(t), 1024)
        self.assertEqual(len(t), 1021)  # /22 hosts minus own address
        self.assertTrue(all(a.startswith("10.1.") for a in t))
        many = self.scan.plan_targets(
            [("192.168.0.10", 24, "a", True), ("192.168.1.10", 22, "b", False), ("172.16.0.5", 22, "c", False)]
        )
        self.assertEqual(len(many), 1024)
        self.assertEqual(len(self.scan.plan_targets([("10.0.0.1", 24, "e", True)], max_addresses=10)), 10)

    def test_skips_public_virtual_loopback_and_garbage(self):
        t = self.scan.plan_targets(
            [
                ("8.8.8.8", 24, "eth0", True),
                ("127.0.0.1", 8, "lo", False),
                ("172.17.0.1", 16, "docker0", False),
                ("100.66.79.108", 10, "tailscale0", False),
                ("169.254.1.1", 16, "eth1", False),
                ("not-an-ip", 24, "eth2", False),
            ]
        )
        self.assertEqual(t, [])

    def test_default_adapter_first_and_small_networks_kept(self):
        t = self.scan.plan_targets([("10.0.0.5", 24, "eth1", False), ("192.168.5.20", 28, "eth0", True)])
        self.assertTrue(t[0].startswith("192.168.5."))
        self.assertEqual(len([a for a in t if a.startswith("192.168.5.")]), 13)

    def test_signature(self):
        self.assertTrue(self.scan.is_gateway_status(GATEWAY_PAYLOAD))
        self.assertFalse(self.scan.is_gateway_status({"gateway_id": "x"}))


if __name__ == "__main__":
    unittest.main()
