"""DRATEK Gateway PRO in gateway.py: identity, probe, upload, cancel, discovery.

The gateway is a Raspberry Pi service, not an ESP32. What changes for Home
Assistant is checked here against a scripted fake of that service (contract:
linux-gateway/README.md):

* the chip ``dratekpro`` is recognised in every spelling, and a gateway stored
  by an older release (no chip, no new fields) keeps behaving as an ESP32;
* the probe carries the new fields, an ESP32 answer has the same shape with
  empty values, and the pairing token travels only as a header;
* an ESP32 keeps its one-request-at-a-time lock, a PRO never holds a lock for a
  whole transfer, and two PRO uploads really overlap;
* the multipart payload is byte-for-byte what the packers produced - plain and
  vendor-framed - with sdk_type and vendor_framed always sent;
* connecting counts towards the watchdog (progress, not a fixed 180 s), a full
  Pi is waited for (409 queue_full + Retry-After), and a cancelled waiter
  cancels exactly its own job on the Pi;
* the same Pi is one gateway however it is found, and a DHCP move is not a
  second gateway;
* flashing, Wi-Fi provisioning and OTA are refused for it on the backend.
"""

from __future__ import annotations

import asyncio
import importlib.util
import sys
import time
import types
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
COMPONENT = ROOT / "custom_components" / "dratek_eink"
PACKAGE = "dratek_gateway_pro_test"

sys.path.insert(0, str(Path(__file__).resolve().parent))
from _public_compat import load_real_const, restores_modules  # noqa: E402


# Left in sys.modules on purpose: gateway.py imports siblings lazily at call time.
@restores_modules("aiohttp")
def _load() -> dict[str, types.ModuleType]:
    package = types.ModuleType(PACKAGE)
    package.__path__ = [str(COMPONENT)]
    sys.modules[PACKAGE] = package

    homeassistant = types.ModuleType("homeassistant")
    core = types.ModuleType("homeassistant.core")
    core.HomeAssistant = object
    helpers = types.ModuleType("homeassistant.helpers")
    storage = types.ModuleType("homeassistant.helpers.storage")
    storage.Store = object
    aiohttp_client = types.ModuleType("homeassistant.helpers.aiohttp_client")
    aiohttp_client.async_get_clientsession = lambda _hass: None
    sys.modules.update(
        {
            "homeassistant": homeassistant,
            "homeassistant.core": core,
            "homeassistant.helpers": helpers,
            "homeassistant.helpers.storage": storage,
            "homeassistant.helpers.aiohttp_client": aiohttp_client,
        }
    )
    const = load_real_const(f"{PACKAGE}.const", COMPONENT)
    sys.modules[const.__name__] = const
    render = types.ModuleType(f"{PACKAGE}.render")
    render.pack_bwr_image = lambda *_a, **_k: b""
    render.pack_bwr_region = lambda *_a, **_k: b""
    render.packing_description = lambda *_a, **_k: "SDK type stub"
    sys.modules[render.__name__] = render

    loaded = {}
    for name in ("gateway", "gateway_watchdog", "subnet_scan", "routing"):
        spec = importlib.util.spec_from_file_location(f"{PACKAGE}.{name}", COMPONENT / f"{name}.py")
        assert spec and spec.loader
        module = importlib.util.module_from_spec(spec)
        sys.modules[spec.name] = module
        spec.loader.exec_module(module)
        loaded[name] = module
    return loaded


MODULES = _load()
GATEWAY = MODULES["gateway"]
WATCHDOG = MODULES["gateway_watchdog"]
SUBNET = MODULES["subnet_scan"]

ADDRESS = "FF:FF:94:20:10:78"
TOKEN = "s3cret-pairing-token-0123456789"
_REAL_SLEEP = asyncio.sleep

PRO_STATUS = {
    "ok": True,
    "gateway_id": "pro-7f3a9c",
    "hostname": "dratek-gateway",
    "firmware": "0.1.0",
    "service_version": "0.1.0",
    "chip": "dratekpro",
    "platform": "linux",
    "model": "Raspberry Pi 3 Model B",
    "ble_initialized": True,
    "ota_supported": False,
    "partial_update": False,
    "auth_required": True,
    "authorized": True,
    "max_parallel": 10,
    "current_capacity": 10,
    "capacity_reduced": False,
    "max_pending": 40,
    "active_transfers": 4,
    "queued": 6,
    "adapters": [{"id": "hci0", "powered": True, "capacity": 10}],
    "radio_state": "ok",
    "last_error": "",
    "last_scan_age_seconds": 12,
}
ESP_STATUS = {
    "gateway_id": "dratek-eink-gateway-aabbcc",
    "hostname": "dratek-eink-gateway",
    "firmware": "0.1.76-gateway",
    "chip": "esp32s3",
    "ip": "192.168.1.130",
    "uptime_ms": 1000,
    "free_heap": 100000,
}


class FakeResponse:
    def __init__(self, status, payload, headers=None):
        self.status = status
        self._payload = payload
        self.headers = headers or {}

    async def json(self, content_type=None):
        return self._payload

    async def read(self):
        return b""

    async def __aenter__(self):
        return self

    async def __aexit__(self, *_exc):
        return False


class FakeSession:
    """Routes every request to ``handler(method, url, data) -> (status, payload[, headers])``."""

    def __init__(self, handler):
        self.handler = handler
        self.calls: list[tuple[str, str, object, dict | None]] = []

    def _request(self, method, url, data=None, headers=None, **_kw):
        self.calls.append((method, url, data, headers))
        result = self.handler(method, url, data)
        if asyncio.iscoroutine(result):
            result = asyncio.ensure_future(result)

        class Ctx:
            async def __aenter__(self_inner):
                value = result
                if asyncio.isfuture(value):
                    value = await value
                return FakeResponse(*value)

            async def __aexit__(self_inner, *_exc):
                return False

        return Ctx()

    def get(self, url, **kw):
        return self._request("GET", url, **kw)

    def post(self, url, data=None, **kw):
        return self._request("POST", url, data=data, **kw)


def _hass():
    return SimpleNamespace(
        data={},
        async_add_executor_job=lambda func, *a: _run_inline(func, *a),
        async_create_task=lambda coro, *a, **k: asyncio.ensure_future(coro),
    )


async def _run_inline(func, *args):
    return func(*args)


async def _fast_sleep(_delay, *args, **kwargs):
    await _REAL_SLEEP(0.001)


class Patched:
    """Points gateway.py at a fake session and an in-memory store."""

    def __init__(self, gateways, handler, raw_type=0x4000):
        self.gateways = gateways
        self.session = FakeSession(handler)
        self.raw_type = raw_type
        self.stack = []

    def __enter__(self):
        module = GATEWAY

        async def load(_hass):
            return self.gateways

        async def save(_hass, items):
            self.gateways[:] = items

        patches = [
            mock.patch.object(module, "async_get_session", lambda _hass: self.session),
            mock.patch.object(module, "async_load_gateways", load),
            mock.patch.object(module, "async_save_gateways", save),
            mock.patch.object(module, "resolve_raw_type", lambda _hass, _addr: self.raw_type),
            mock.patch.object(module.asyncio, "sleep", _fast_sleep),
        ]
        for patch in patches:
            patch.start()
        self.stack = patches
        return self

    def __exit__(self, *_exc):
        for patch in reversed(self.stack):
            patch.stop()
        return False


def _pro_record(**extra):
    return {
        "id": "rec-pro",
        "name": "Sklad",
        "host": "192.168.1.190:8080",
        "gateway_id": PRO_STATUS["gateway_id"],
        "token": TOKEN,
        "status": {"checked_at": 1, **PRO_STATUS, "ip": "192.168.1.190"},
        **extra,
    }


def _image():
    from PIL import Image

    return Image.new("RGB", (296, 128), "white")


class IdentityTests(unittest.TestCase):
    def test_every_spelling_resolves_to_one_chip(self):
        for spelling in ("dratekpro", "DRATEKPRO", "DRATEK-PRO", "dratek_pro", "Dratek Pro"):
            with self.subTest(spelling=spelling):
                self.assertEqual(GATEWAY.gateway_chip({"status": {"chip": spelling}}), "dratekpro")
                self.assertTrue(GATEWAY.is_pro_gateway({"chip": spelling}))

    def test_a_discovery_result_without_a_probe_is_still_recognised(self):
        self.assertTrue(GATEWAY.is_pro_gateway({"discovery": {"chip": "dratekpro"}}))

    def test_esp_chips_are_untouched(self):
        self.assertEqual(GATEWAY.gateway_chip({"status": {"chip": "ESP32S3"}}), "esp32s3")
        self.assertFalse(GATEWAY.is_pro_gateway({"status": {"chip": "esp32"}}))

    def test_a_gateway_stored_by_an_older_release_is_an_esp_with_one_slot(self):
        old = {"id": "x", "name": "dilna", "host": "192.168.1.130",
               "status": {"ok": True, "chip": "esp32", "firmware": "0.1.60-gateway", "ip": "192.168.1.130"}}
        bare = {"id": "y", "name": "new", "host": "dratek.local"}  # never probed
        for gateway in (old, bare):
            with self.subTest(gateway=gateway["id"]):
                self.assertFalse(GATEWAY.is_pro_gateway(gateway))
                self.assertEqual(GATEWAY.gateway_capacity(gateway), 1)
                fields = GATEWAY.gateway_route_fields(gateway)
                self.assertEqual(fields["capacity"], 1)
                self.assertNotIn("max_parallel", fields)
                self.assertIsNone(GATEWAY.gateway_auth_headers(gateway))
        self.assertEqual(GATEWAY.gateway_payload_limit(old), 98 * 1024, "legacy ESP limit stays")

    def test_pro_capacity_comes_from_what_it_reported(self):
        record = _pro_record()
        self.assertEqual(GATEWAY.gateway_capacity(record), 10)
        record["status"]["max_parallel"] = 4
        record["status"]["current_capacity"] = 4
        self.assertEqual(GATEWAY.gateway_capacity(record), 4)
        record["status"]["max_parallel"] = 99
        record["status"]["current_capacity"] = None
        self.assertEqual(GATEWAY.gateway_capacity(record), 10)
        record["status"]["max_parallel"] = None
        record["status"]["adapters"] = [{"id": "hci0", "powered": True, "capacity": 6}]
        self.assertEqual(GATEWAY.gateway_capacity(record), 6)
        record["status"]["adapters"] = [{"id": "hci0", "powered": False, "capacity": 6}]
        self.assertEqual(GATEWAY.gateway_capacity(record), 1, "no powered adapter, no promise")

    def test_a_capacity_the_service_reduced_is_followed(self):
        record = _pro_record()
        record["status"].update(max_parallel=10, current_capacity=3, capacity_reduced=True)
        self.assertEqual(GATEWAY.gateway_capacity(record), 3)
        self.assertEqual(GATEWAY.gateway_route_fields(record)["capacity"], 3)

    def test_the_route_carries_chip_and_capacity_for_the_queue(self):
        fields = GATEWAY.gateway_route_fields(_pro_record())
        self.assertEqual(fields["chip"], "dratekpro")
        self.assertEqual(fields["capacity"], 10)
        self.assertEqual(fields["platform"], "linux")

    def test_the_stored_port_survives_a_probed_address(self):
        self.assertEqual(GATEWAY.gateway_send_endpoint(_pro_record()), "192.168.1.190:8080")

    def test_an_esp_endpoint_is_unchanged(self):
        record = {"host": "192.168.1.130", "status": {"ok": True, "ip": "192.168.1.130", "checked_at": 5}}
        self.assertEqual(GATEWAY.gateway_send_endpoint(record), "192.168.1.130")

    def test_the_panel_never_receives_the_token(self):
        shown = GATEWAY.public_gateway(_pro_record())
        self.assertNotIn("token", shown)
        self.assertTrue(shown["has_token"])
        self.assertNotIn(TOKEN, repr(shown))
        self.assertFalse(GATEWAY.public_gateway({"id": "x"})["has_token"])

    def test_the_token_is_a_header_for_a_pro_only(self):
        self.assertEqual(GATEWAY.gateway_auth_headers(_pro_record()), {"Authorization": f"Bearer {TOKEN}"})
        esp = {"id": "e", "token": "x", "status": {"chip": "esp32"}}
        self.assertIsNone(GATEWAY.gateway_auth_headers(esp))
        unpaired = _pro_record()
        unpaired.pop("token")
        self.assertIsNone(GATEWAY.gateway_auth_headers(unpaired))

    def test_the_device_registry_names_the_product(self):
        captured = {}

        class Registry:
            def async_get_or_create(self, **kw):
                captured.update(kw)

        dr = types.ModuleType("homeassistant.helpers.device_registry")
        dr.async_get = lambda _hass: Registry()
        with mock.patch.dict(sys.modules, {"homeassistant.helpers.device_registry": dr}):
            with mock.patch.object(sys.modules["homeassistant.helpers"], "device_registry", dr, create=True):
                GATEWAY.async_register_gateway_device(_hass(), "entry", _pro_record())
        self.assertEqual(captured["model"], "Raspberry Pi 3 Model B")
        self.assertEqual(captured["identifiers"], {("dratek_eink", "gateway:pro-7f3a9c")})
        self.assertEqual(captured["hw_version"], "DRATEKPRO")
        self.assertNotIn(TOKEN, repr(captured))


class ProbeTests(unittest.IsolatedAsyncioTestCase):
    async def _probe(self, payload, url="http://192.168.1.190:8080", token="", status=200):
        hass = _hass()
        with Patched([], lambda m, u, d: (status, payload)) as patched:
            result = await GATEWAY._async_probe_gateway_url(hass, url, token)
        return hass, result, patched.session

    async def test_the_new_fields_reach_the_stored_status(self):
        _h, result, _s = await self._probe(PRO_STATUS)
        self.assertTrue(result["ok"])
        self.assertEqual(result["chip"], "dratekpro")
        self.assertEqual(result["platform"], "linux")
        self.assertEqual(result["model"], "Raspberry Pi 3 Model B")
        self.assertEqual(result["max_parallel"], 10)
        self.assertEqual(result["current_capacity"], 10)
        self.assertEqual(result["active_transfers"], 4)
        self.assertEqual(result["queued"], 6)
        self.assertEqual(result["service_version"], "0.1.0")
        self.assertEqual(result["radio_state"], "ok")
        self.assertTrue(result["authorized"])
        self.assertEqual(result["adapters"], [{"id": "hci0", "powered": True, "capacity": 10}])
        gateway = {}
        self.assertTrue(GATEWAY._remember_gateway_status(gateway, result))
        self.assertEqual(gateway["status"]["max_parallel"], 10)
        self.assertEqual(gateway["gateway_id"], "pro-7f3a9c")

    async def test_an_esp_answer_has_the_same_shape_with_empty_values(self):
        _h, result, _s = await self._probe(ESP_STATUS, "http://192.168.1.130")
        for key in ("platform", "model", "max_parallel", "active_transfers", "queued",
                    "service_version", "radio_state", "authorized"):
            self.assertIsNone(result[key], key)
        self.assertEqual(result["adapters"], [])
        self.assertEqual(result["chip"], "esp32s3")
        self.assertEqual(result["firmware"], "0.1.76-gateway")

    async def test_hostile_values_are_reduced_to_numbers_and_short_text(self):
        evil = dict(PRO_STATUS, max_parallel=1_000_000, current_capacity=99, active_transfers=-3,
                    queued="x" * 50, model="<script>" * 40, radio_state="<b>", last_error="e" * 900,
                    adapters=[{"id": "x" * 99, "powered": 1}, "junk", {"powered": True}]
                    + [{"id": f"h{i}"} for i in range(30)])
        _h, result, _s = await self._probe(evil)
        self.assertEqual(result["max_parallel"], 10)
        self.assertEqual(result["current_capacity"], 10)
        self.assertIsNone(result["active_transfers"])
        self.assertIsNone(result["queued"])
        self.assertIsNone(result["radio_state"])
        self.assertLessEqual(len(result["model"]), 80)
        self.assertLessEqual(len(result["last_error"]), 200)
        self.assertLessEqual(len(result["adapters"]), 8)
        self.assertEqual(len(result["adapters"][0]["id"]), 32)

    async def test_the_token_is_sent_as_a_header_and_never_in_the_url(self):
        _h, _result, session = await self._probe(PRO_STATUS, token=TOKEN)
        method, url, _data, headers = session.calls[0]
        self.assertEqual(headers, {"Authorization": f"Bearer {TOKEN}"})
        self.assertNotIn(TOKEN, url)
        _h, _result, session = await self._probe(PRO_STATUS)
        self.assertIsNone(session.calls[0][3])

    async def test_a_rejected_token_is_its_own_answer_not_offline(self):
        _h, result, _s = await self._probe({"error": "unauthorized"}, token="wrong", status=401)
        self.assertFalse(result["ok"])
        self.assertTrue(result["unauthorized"])
        self.assertNotIn("wrong", repr(result))
        gateway = {"status": {"ok": True, "chip": "dratekpro"}}
        GATEWAY._remember_gateway_status(gateway, result)
        self.assertTrue(gateway["status"]["unauthorized"])
        self.assertEqual(gateway["status"]["chip"], "dratekpro", "identity is kept")

    async def test_an_unpaired_pi_answers_identity_only_and_is_known_as_unauthorized(self):
        identity = {"ok": True, "gateway_id": "pro-7f3a9c", "hostname": "dratek-gateway", "firmware": "0.1.0",
                    "chip": "dratekpro", "platform": "linux", "ota_supported": False,
                    "auth_required": True, "authorized": False}
        _h, result, _s = await self._probe(identity)
        self.assertTrue(result["ok"])
        self.assertFalse(result["authorized"])
        self.assertTrue(result["auth_required"])
        self.assertIsNone(result["max_parallel"])

    async def test_the_token_is_not_offered_to_a_different_address_before_identity_is_checked(self):
        gateway = {"id": "r", "host": "dratek-gateway.local", "gateway_id": "pro-7f3a9c", "token": TOKEN,
                   "status": {"ok": True, "chip": "dratekpro", "ip": "192.168.1.190"}}
        seen: list[tuple[str, object]] = []

        def handler(method, url, data):
            return (200, PRO_STATUS) if "192.168.1.190" in url else (500, {})

        with Patched([], handler) as patched:
            # make the first (name) probe fail so the fallback address is tried
            result = await GATEWAY.async_gateway_status(_hass(), gateway)
        self.assertTrue(result["ok"])
        for _method, url, _data, headers in patched.session.calls:
            seen.append((url, headers))
        by_url = [(u, h) for u, h in seen if "192.168.1.190" in u]
        self.assertIsNone(by_url[0][1], "identity first, without the token")
        self.assertEqual(by_url[-1][1], {"Authorization": f"Bearer {TOKEN}"})

    async def test_a_pro_is_not_serialised_and_an_esp_still_is(self):
        hass, _r, _s = await self._probe(PRO_STATUS)
        key_pro = "http://192.168.1.190:8080"
        self.assertIsNot(GATEWAY._gateway_http_lock(hass, key_pro), GATEWAY._gateway_http_lock(hass, key_pro))
        with Patched([], lambda m, u, d: (200, ESP_STATUS)):
            await GATEWAY._async_probe_gateway_url(hass, "http://192.168.1.130")
        self.assertIs(
            GATEWAY._gateway_http_lock(hass, "http://192.168.1.130"),
            GATEWAY._gateway_http_lock(hass, "HTTP://192.168.1.130/"),
        )

    async def test_a_box_that_stops_being_a_pro_goes_back_to_the_lock(self):
        hass, _r, _s = await self._probe(PRO_STATUS)
        with Patched([], lambda m, u, d: (200, ESP_STATUS)):
            await GATEWAY._async_probe_gateway_url(hass, "http://192.168.1.190:8080")
        url = "http://192.168.1.190:8080"
        self.assertIs(GATEWAY._gateway_http_lock(hass, url), GATEWAY._gateway_http_lock(hass, url))

    async def test_a_busy_esp_is_still_reported_busy_rather_than_offline(self):
        hass = _hass()
        lock = GATEWAY._gateway_http_lock(hass, "http://192.168.1.130")
        await lock.acquire()
        original = GATEWAY.GATEWAY_BUSY_WAIT_SECONDS
        GATEWAY.GATEWAY_BUSY_WAIT_SECONDS = 0.05
        try:
            with Patched([], lambda m, u, d: (200, ESP_STATUS)):
                result = await GATEWAY._async_probe_gateway_url(hass, "http://192.168.1.130")
        finally:
            GATEWAY.GATEWAY_BUSY_WAIT_SECONDS = original
            lock.release()
        self.assertTrue(result.get("busy"))


class TokenStorageTests(unittest.IsolatedAsyncioTestCase):
    async def test_add_and_set_token_store_it_and_clear_removes_it(self):
        stored: list[dict] = []

        class L:
            async def __aenter__(self):
                return self

            async def __aexit__(self, *_e):
                return False

        with Patched(stored, lambda *a: (200, {})), mock.patch.object(GATEWAY, "_gateway_store_lock", lambda _h: L()):
            added = await GATEWAY.async_add_gateway(_hass(), "Pi", "192.168.1.190:8080", TOKEN)
            self.assertEqual(stored[0]["token"], TOKEN)
            await GATEWAY.async_set_gateway_token(_hass(), added["id"], "")
            self.assertNotIn("token", stored[0])
            await GATEWAY.async_set_gateway_token(_hass(), added["id"], "new-token")
            self.assertEqual(stored[0]["token"], "new-token")
            for bad in ("has space", "x" * 300, "new\nline", "čeština"):
                with self.subTest(bad=bad), self.assertRaises(ValueError):
                    await GATEWAY.async_set_gateway_token(_hass(), added["id"], bad)
            self.assertIsNone(await GATEWAY.async_set_gateway_token(_hass(), "missing", "t"))

    def test_the_token_is_nowhere_in_a_url_or_a_log_call_of_gateway_py(self):
        source = (COMPONENT / "gateway.py").read_text(encoding="utf-8")
        for line in source.splitlines():
            lowered = line.lower()
            if "token" in lowered and ("add_log(" in lowered or "_logger" in lowered or "start_url" in lowered):
                self.assertNotIn("gateway.get(\"token\")", lowered)
                self.assertNotIn("{token}", lowered.replace("bearer {token}", ""))


class UploadTests(unittest.IsolatedAsyncioTestCase):
    def _handler(self, polls, state=None, upload_failures=None, record=None):
        state = state if state is not None else {}
        counter = iter(range(10_000))
        failures = list(upload_failures or [])

        def handler(method, url, data):
            if "/api/transfer/upload" in url:
                state["upload"] = (url, data)
                if failures:
                    return failures.pop(0)
                return 202, {"job_id": f"job{next(counter)}", "status": "queued", "queue_position": 0}
            if "/api/transfer/status" in url:
                step = state.setdefault("poll", 0)
                state["poll"] = step + 1
                return 200, polls[min(step, len(polls) - 1)]
            if "/api/transfer/cancel" in url:
                state.setdefault("cancelled", []).append(url)
                return 200, {"ok": True, "status": "cancelled", "restart_required": False}
            return 200, PRO_STATUS

        return handler

    async def _send(self, gateways, handler, raw_type=0x4000, software_version=129, **kw):
        hass = _hass()
        payload = bytes(range(256)) * 37  # 9472 bytes, the 296x128 plane size
        with Patched(gateways, handler, raw_type) as patched:
            with mock.patch.object(GATEWAY, "pack_bwr_image", lambda *a, **k: payload):
                result = await GATEWAY.async_send_gateway_payload(
                    hass, gateways[0]["id"], ADDRESS, 46, _image(),
                    software_version=software_version, **kw,
                )
        return result, patched, payload

    async def test_a_plain_payload_is_posted_byte_for_byte_with_its_metadata(self):
        state: dict = {}
        result, patched, payload = await self._send(
            [_pro_record()], self._handler([{"status": "succeeded", "log": []}], state), raw_type=0x4000
        )
        self.assertTrue(result["ok"], result)
        url, form = state["upload"]
        self.assertTrue(url.startswith("http://192.168.1.190:8080/api/transfer/upload?"))
        for part in (f"address={ADDRESS.replace(':', '%3A')}", "software_version=129",
                     f"size={len(payload)}", "id=", "sdk_type=46", "vendor_framed=0", "raw_type=16384"):
            self.assertIn(part, url)
        self.assertNotIn(TOKEN, url)
        field = form._fields[0]
        self.assertEqual(field[0]["name"], "payload")
        self.assertEqual(field[0]["filename"], "display.bin")
        self.assertEqual(bytes(field[2]), payload)
        for _m, call_url, _d, headers in patched.session.calls:
            self.assertEqual(headers, {"Authorization": f"Bearer {TOKEN}"}, call_url)

    async def test_a_vendor_framed_payload_is_framed_exactly_once_and_says_so(self):
        quicklz = GATEWAY.quicklz
        payload = bytes(range(256)) * 37
        expected = quicklz.frame_payload(payload, 46)
        state: dict = {}
        # raw_type without the 0x4000 raw-data flag: the display wants the stream.
        result, _p, _pl = await self._send(
            [_pro_record()], self._handler([{"status": "succeeded", "log": []}], state), raw_type=0x0001
        )
        self.assertTrue(result["ok"], result)
        url, form = state["upload"]
        sent = bytes(form._fields[0][2])
        self.assertEqual(sent, expected)
        self.assertNotEqual(sent, payload)
        self.assertIn(f"size={len(expected)}", url)
        self.assertIn("vendor_framed=1", url)
        self.assertIn("sdk_type=46", url)

    async def test_an_unknown_raw_type_sends_no_raw_type_but_still_the_framing_flag(self):
        state: dict = {}
        result, *_ = await self._send(
            [_pro_record()], self._handler([{"status": "succeeded", "log": []}], state), raw_type=None
        )
        self.assertTrue(result["ok"], result)
        url = state["upload"][0]
        self.assertNotIn("raw_type=", url)
        self.assertIn("vendor_framed=0", url)

    async def test_an_esp_upload_is_exactly_what_it_was(self):
        state: dict = {}
        esp = {"id": "rec-esp", "host": "192.168.1.130", "status": {"ok": True, **ESP_STATUS}}
        result, patched, _pl = await self._send(
            [esp], self._handler([{"status": "succeeded", "log": []}], state), raw_type=0x0001
        )
        self.assertTrue(result["ok"], result)
        url = state["upload"][0]
        self.assertNotIn("sdk_type=", url)
        self.assertNotIn("vendor_framed", url)
        self.assertNotIn("raw_type", url)
        self.assertTrue(all(call[3] is None for call in patched.session.calls), "no auth header for an ESP")

    async def test_the_job_log_shows_connecting_before_the_first_block(self):
        polls = [
            {"status": "queued", "phase": "queued", "log": []},
            {"status": "running", "phase": "connecting", "log": []},
            {"status": "running", "phase": "transferring", "last_block": 12, "total_blocks": 40, "log": []},
            {"status": "succeeded", "phase": "done", "last_block": 40, "total_blocks": 40, "log": []},
        ]
        logs: list[str] = []
        result, *_ = await self._send([_pro_record()], self._handler(polls), log_callback=logs.append)
        self.assertTrue(result["ok"], result)
        text = "\n".join(logs)
        self.assertIn("Waiting on the gateway service for a free Bluetooth slot.", text)
        self.assertIn("Connecting to the display through the gateway service.", text)
        self.assertIn("Display accepted block 12/40 (30%).", text)
        self.assertLess(text.index("Connecting to the display"), text.index("block 12/40"))

    async def test_connecting_counts_as_progress_so_a_slow_connect_is_not_a_timeout(self):
        original = (GATEWAY.PRO_STALL_SECONDS, GATEWAY.PRO_MAX_TRANSFER_SECONDS)
        GATEWAY.PRO_STALL_SECONDS = 0.15
        GATEWAY.PRO_MAX_TRANSFER_SECONDS = 30
        try:
            polls = [{"status": "running", "phase": "connecting", "log": [f"attempt {i}"] * i} for i in range(1, 400)]
            polls.append({"status": "succeeded", "phase": "done", "log": ["x"] * 400})
            inner = self._handler(polls)

            def slow(method, url, data):
                if "/api/transfer/status" in url:
                    time.sleep(0.002)
                return inner(method, url, data)

            result, *_ = await self._send([_pro_record()], slow)
        finally:
            GATEWAY.PRO_STALL_SECONDS, GATEWAY.PRO_MAX_TRANSFER_SECONDS = original
        self.assertTrue(result["ok"], result)

    async def test_a_stalled_connect_times_out_and_cancels_only_its_own_job(self):
        original = GATEWAY.PRO_STALL_SECONDS
        GATEWAY.PRO_STALL_SECONDS = 0.1
        state: dict = {}
        try:
            polls = [{"status": "running", "phase": "connecting", "log": []}]
            result, *_ = await self._send([_pro_record()], self._handler(polls, state))
        finally:
            GATEWAY.PRO_STALL_SECONDS = original
        self.assertFalse(result["ok"])
        self.assertEqual(result["error"], "gateway_transfer_timeout")
        self.assertTrue(result["gateway_side"])
        self.assertEqual(len(state["cancelled"]), 1)
        self.assertIn("/api/transfer/cancel?id=job", state["cancelled"][0])
        text = "\n".join(result["log"])
        self.assertIn("phase connecting", text)
        self.assertNotIn("restart is", text.lower())

    async def test_a_parked_job_hands_its_ha_slot_back_and_takes_one_when_it_goes_on(self):
        class Lease:
            def __init__(self):
                self.paused = False
                self.events = []

            async def pause(self):
                self.paused = True
                self.events.append("pause")

            async def resume(self):
                self.paused = False
                self.events.append("resume")

        lease = Lease()
        polls = [
            {"status": "queued", "phase": "queued", "log": []},
            {"status": "queued", "phase": "deferred_unreachable", "log": []},
            {"status": "queued", "phase": "deferred_unreachable", "log": []},
            {"status": "queued", "phase": "waiting_large", "log": []},
            {"status": "running", "phase": "connecting", "log": []},
            {"status": "succeeded", "phase": "done", "log": []},
        ]
        token = GATEWAY.SLOT_LEASE.set(lease)
        try:
            logs: list[str] = []
            result, *_ = await self._send([_pro_record()], self._handler(polls), log_callback=logs.append)
        finally:
            GATEWAY.SLOT_LEASE.reset(token)
        self.assertTrue(result["ok"], result)
        self.assertEqual(lease.events, ["pause", "resume"], "one pause for the whole parked stretch")
        self.assertIn("releasing the Home Assistant transfer slot", "\n".join(logs))

    async def test_a_job_that_finishes_while_parked_does_not_wait_for_a_slot_again(self):
        class Lease:
            paused = False
            events = []

            async def pause(self):
                self.paused = True
                self.events.append("pause")

            async def resume(self):
                raise AssertionError("a finished job must not queue for a slot")

        lease = Lease()
        polls = [
            {"status": "queued", "phase": "waiting_adapter", "log": []},
            {"status": "failed", "phase": "failed", "error": "display_unreachable", "log": []},
        ]
        token = GATEWAY.SLOT_LEASE.set(lease)
        try:
            result, *_ = await self._send([_pro_record()], self._handler(polls))
        finally:
            GATEWAY.SLOT_LEASE.reset(token)
        self.assertFalse(result["ok"])
        self.assertEqual(result["error"], "display_unreachable")
        self.assertEqual(lease.events, ["pause"])

    async def test_an_esp_never_touches_the_lease(self):
        class Lease:
            paused = False

            async def pause(self):
                raise AssertionError("ESP has no parked phases")

            resume = pause

        token = GATEWAY.SLOT_LEASE.set(Lease())
        try:
            polls = [{"status": "queued", "phase": "deferred_unreachable", "log": []},
                     {"status": "succeeded", "phase": "done", "log": []}]
            result, *_ = await self._send([_pro_record(chip="esp32s3", status={"chip": "esp32s3"})], self._handler(polls))
        finally:
            GATEWAY.SLOT_LEASE.reset(token)
        self.assertIsNotNone(result)

    async def test_the_pi_error_codes_are_classified(self):
        for code, gateway_side in (
            ("ble_transfer_failed", False), ("display_unreachable", False),
            ("queue_timeout", True), ("radio_unavailable", True),
            ("gateway_transfer_lost_after_restart", True), ("gateway_transfer_timeout", True),
            ("transfer_cancelled", True),
        ):
            with self.subTest(code=code):
                polls = [{"status": "failed", "error": code, "phase": "connecting", "log": ["boom"]}]
                result, *_ = await self._send([_pro_record()], self._handler(polls))
                self.assertFalse(result["ok"])
                self.assertEqual(result["error"], code)
                self.assertEqual(result["gateway_side"], gateway_side)

    async def test_an_unknown_job_after_a_pi_restart_is_reported_as_lost(self):
        def handler(method, url, data):
            if "upload" in url:
                return 202, {"job_id": "j1", "status": "queued"}
            return 404, {"error": "transfer_job_not_found"}

        result, *_ = await self._send([_pro_record()], handler)
        self.assertEqual(result["error"], "gateway_transfer_lost_after_restart")

    async def test_a_cancelled_waiter_cancels_its_job_on_the_pi(self):
        state: dict = {}
        polls = [{"status": "running", "phase": "transferring", "last_block": 1, "total_blocks": 40, "log": []}]
        hass = _hass()
        with Patched([_pro_record()], self._handler(polls, state)) as patched:
            with mock.patch.object(GATEWAY, "pack_bwr_image", lambda *a, **k: b"\x01" * 100):
                task = asyncio.ensure_future(
                    GATEWAY.async_send_gateway_payload(hass, "rec-pro", ADDRESS, 46, _image())
                )
                for _ in range(200):
                    await _REAL_SLEEP(0.005)
                    if state.get("poll", 0) >= 2:
                        break
                task.cancel()
                with self.assertRaises(asyncio.CancelledError):
                    await task
                await _REAL_SLEEP(0.05)
        self.assertEqual(len(state.get("cancelled", [])), 1)
        cancels = [c for c in patched.session.calls if "/cancel" in c[1]]
        self.assertEqual(cancels[0][3], {"Authorization": f"Bearer {TOKEN}"})

    async def test_a_full_pi_is_waited_for_with_its_retry_after_not_failed(self):
        waits: list[float] = []

        async def record_sleep(delay, *a, **k):
            waits.append(delay)
            await _REAL_SLEEP(0.001)

        full = (409, {"error": "gateway_busy", "queue_full": True}, {"Retry-After": "7"})
        state: dict = {}
        logs: list[str] = []
        handler = self._handler([{"status": "succeeded", "log": []}], state, upload_failures=[full, full])
        with mock.patch.object(GATEWAY.asyncio, "sleep", record_sleep):
            hass = _hass()
            with Patched([_pro_record()], handler) as patched:
                with mock.patch.object(GATEWAY, "pack_bwr_image", lambda *a, **k: b"\x01" * 100), \
                        mock.patch.object(GATEWAY.asyncio, "sleep", record_sleep):
                    result = await GATEWAY.async_send_gateway_payload(
                        hass, "rec-pro", ADDRESS, 46, _image(), log_callback=logs.append
                    )
        self.assertTrue(result["ok"], result)
        self.assertEqual(waits.count(7.0), 2)
        self.assertEqual(sum("no free transfer slot" in line for line in logs), 2)

    async def test_hard_refusals_are_not_retried(self):
        cases = [
            (401, {"error": "unauthorized"}, "gateway_unauthorized"),
            (429, {"error": "too_many_attempts"}, "gateway_locked_out"),
            (400, {"error": "payload_size_mismatch"}, "payload_size_mismatch"),
            (413, {"error": "payload_too_large"}, "payload_too_large"),
            (409, {"error": "job_id_conflict"}, "job_id_conflict"),
        ]
        for status, body, error in cases:
            with self.subTest(error=error):
                state: dict = {}
                handler = self._handler([{"status": "succeeded", "log": []}], state, upload_failures=[(status, body)])
                result, patched, _pl = await self._send([_pro_record()], handler)
                self.assertFalse(result["ok"])
                self.assertEqual(result["error"], error)
                uploads = [c for c in patched.session.calls if "/upload" in c[1]]
                self.assertEqual(len(uploads), 1, "no blind retry")

    async def test_an_old_service_gets_a_service_message_not_a_reflash_hint(self):
        def handler(method, url, data):
            return (404, {"error": "not_found"}) if "upload" in url else (200, PRO_STATUS)

        result, *_ = await self._send([_pro_record()], handler)
        self.assertEqual(result["error"], "gateway_firmware_update_required")
        text = "\n".join(result["log"])
        self.assertIn("Raspberry Pi", text)
        self.assertNotIn("Reflash", text)

    async def test_two_pro_transfers_overlap_while_an_esp_pair_cannot(self):
        async def run(record, fast):
            gate = asyncio.Event()
            uploads: list[str] = []
            open_requests = {"now": 0, "peak": 0}

            async def handler(method, url, data):
                open_requests["now"] += 1
                open_requests["peak"] = max(open_requests["peak"], open_requests["now"])
                try:
                    if "/api/transfer/upload" in url:
                        uploads.append(url)
                        await _REAL_SLEEP(0.03)
                        return 202, {"job_id": f"j{len(uploads)}"}
                    if "/api/transfer/status" in url:
                        if len(uploads) >= 2:
                            gate.set()
                        await (gate.wait() if fast else _REAL_SLEEP(0))
                        return 200, {"status": "succeeded", "log": []}
                    return 200, PRO_STATUS
                finally:
                    open_requests["now"] -= 1

            hass = _hass()
            with Patched([record], handler):
                with mock.patch.object(GATEWAY, "pack_bwr_image", lambda *a, **k: b"\x01" * 50):
                    await asyncio.wait_for(
                        asyncio.gather(
                            GATEWAY.async_send_gateway_payload(hass, record["id"], "FF:FF:00:00:00:01", 46, _image()),
                            GATEWAY.async_send_gateway_payload(hass, record["id"], "FF:FF:00:00:00:02", 46, _image()),
                        ),
                        10,
                    )
            return open_requests["peak"]

        esp = {"id": "rec-esp", "host": "192.168.1.130", "status": {"ok": True, **ESP_STATUS}}
        self.assertEqual(await run(esp, fast=False), 1, "an ESP32 sees one request at a time")
        self.assertGreaterEqual(await run(_pro_record(), fast=True), 2, "a PRO sees overlapping requests")


class ScanTests(unittest.IsolatedAsyncioTestCase):
    async def test_scan_sends_the_token_and_keeps_the_esp_structure(self):
        body = {"device_count": 1, "devices": [{"address": ADDRESS, "name": "d", "rssi": -60, "dratek": True,
                "manufacturer_data": "5053aabb", "raw_type": 16384, "sdk_type": 46, "cached": True}]}
        with Patched([_pro_record()], lambda m, u, d: (200, body)) as patched:
            result = await GATEWAY.async_scan_gateway(_hass(), "rec-pro", 8)
        self.assertTrue(result["ok"])
        self.assertEqual(result["devices"][0]["address"], ADDRESS)
        method, url, _d, headers = patched.session.calls[0]
        self.assertTrue(url.startswith("http://192.168.1.190:8080/api/scan?seconds=8"))
        self.assertEqual(headers, {"Authorization": f"Bearer {TOKEN}"})

    async def test_a_busy_pi_without_cache_is_busy_not_broken(self):
        with Patched([_pro_record()], lambda m, u, d: (409, {"error": "gateway_busy"})):
            result = await GATEWAY.async_scan_gateway(_hass(), "rec-pro", 8)
        self.assertTrue(result.get("busy"))

    async def test_a_disabled_adapter_is_reported_as_an_error(self):
        with Patched([_pro_record()], lambda m, u, d: (503, {"error": "adapter_unavailable"})):
            result = await GATEWAY.async_scan_gateway(_hass(), "rec-pro", 8)
        self.assertFalse(result["ok"])
        self.assertEqual(result["devices"], [])


class DiscoveryTests(unittest.IsolatedAsyncioTestCase):
    async def _upsert(self, stored, **kwargs):
        class L:
            async def __aenter__(self):
                return self

            async def __aexit__(self, *_e):
                return False

        with Patched(stored, lambda *a: (200, {})), mock.patch.object(GATEWAY, "_gateway_store_lock", lambda _h: L()):
            return await GATEWAY.async_upsert_discovered_gateway(_hass(), **kwargs)

    async def test_the_same_pi_found_twice_is_stored_once(self):
        stored: list[dict] = []
        for _ in range(3):
            await self._upsert(stored, gateway_id="pro-7f3a9c", name="dratek-gateway", host="192.168.1.190",
                               port=8080, firmware="0.1.0", chip="dratekpro", model="Raspberry Pi 3 Model B", auth="token")
        self.assertEqual(len(stored), 1)
        self.assertEqual(stored[0]["host"], "192.168.1.190:8080")
        self.assertEqual(stored[0]["discovery"]["chip"], "dratekpro")
        self.assertEqual(stored[0]["discovery"]["auth"], "token")
        self.assertTrue(GATEWAY.is_pro_gateway(stored[0]))

    async def test_a_dhcp_change_moves_the_record_and_keeps_its_name_identity_and_token(self):
        stored: list[dict] = []
        first = await self._upsert(stored, gateway_id="pro-7f3a9c", name="dratek-gateway",
                                   host="192.168.1.190", port=8080, chip="dratekpro")
        first["name"] = "Sklad"
        first["token"] = TOKEN
        record_id = first["id"]
        await self._upsert(stored, gateway_id="pro-7f3a9c", name="dratek-gateway",
                           host="192.168.1.77", port=8080, chip="DRATEK-PRO")
        self.assertEqual(len(stored), 1)
        self.assertEqual(stored[0]["id"], record_id)
        self.assertEqual(stored[0]["name"], "Sklad")
        self.assertEqual(stored[0]["token"], TOKEN)
        self.assertEqual(stored[0]["host"], "192.168.1.77:8080")
        self.assertEqual(stored[0]["discovery"]["chip"], "dratekpro")

    async def test_the_moved_pi_is_written_to_its_new_address_not_the_probed_old_one(self):
        stored = [_pro_record()]
        stored[0]["status"]["checked_at"] = 100
        await self._upsert(stored, gateway_id="pro-7f3a9c", name="x", host="192.168.1.77", port=8080, chip="dratekpro")
        self.assertEqual(GATEWAY.gateway_send_endpoint(stored[0]), "192.168.1.77:8080")

    async def test_a_pi_added_by_hand_and_then_found_is_one_gateway(self):
        stored = [{"id": "manual", "name": "Sklad", "host": "192.168.1.190:8080", "token": TOKEN,
                   "status": {"ok": True, **PRO_STATUS}}]
        result = await self._upsert(stored, gateway_id="pro-7f3a9c", name="dratek-gateway",
                                    host="192.168.1.190", port=8080, chip="dratekpro")
        self.assertEqual(len(stored), 1)
        self.assertEqual(result["id"], "manual")
        self.assertEqual(result["gateway_id"], "pro-7f3a9c")
        self.assertEqual(result["token"], TOKEN)

    async def test_a_pi_and_an_esp_are_two_gateways(self):
        stored: list[dict] = []
        await self._upsert(stored, gateway_id="pro-7f3a9c", name="pi", host="192.168.1.190", port=8080, chip="dratekpro")
        await self._upsert(stored, gateway_id="dratek-eink-gateway-aabbcc", name="esp", host="192.168.1.130", chip="esp32s3")
        self.assertEqual(len(stored), 2)

    async def test_the_pairing_token_is_not_part_of_what_a_discovery_stores(self):
        stored: list[dict] = []
        await self._upsert(stored, gateway_id="pro-7f3a9c", name="pi", host="192.168.1.190", port=8080, chip="dratekpro", auth="token")
        self.assertNotIn("token", {k for item in stored for k in item})

    def test_a_probe_of_a_pi_is_accepted_by_the_subnet_scan(self):
        self.assertTrue(SUBNET.is_gateway_status(PRO_STATUS))
        self.assertTrue(SUBNET.is_gateway_status(ESP_STATUS | {"gateway_id": "dratek-eink-gateway-1", "firmware": "x"}))
        self.assertFalse(SUBNET.is_gateway_status(dict(PRO_STATUS, platform="windows")))
        self.assertFalse(SUBNET.is_gateway_status(dict(PRO_STATUS, gateway_id="")))
        self.assertFalse(SUBNET.is_gateway_status({"gateway_id": "pro-1", "firmware": "1", "chip": "esp32"}))

    def test_the_mdns_resolver_reads_auth_and_model_from_the_txt_record(self):
        source = (COMPONENT / "gateway.py").read_text(encoding="utf-8")
        self.assertIn('properties.get("auth", "") == "token"', source)
        self.assertIn('"model": properties.get("model", "")', source)
        flow = (COMPONENT / "config_flow.py").read_text(encoding="utf-8")
        self.assertIn('"auth": str(properties.get("auth") or "")', flow)


class EspOnlyOperationsAreRefusedTests(unittest.IsolatedAsyncioTestCase):
    async def test_ota_is_refused_for_a_pro(self):
        hass = _hass()
        with Patched([_pro_record()], lambda *a: (200, {})):
            with self.assertRaises(ValueError) as caught:
                await GATEWAY.async_start_gateway_ota(hass, "rec-pro", "0.1.76-gateway")
        self.assertIn("Raspberry Pi", str(caught.exception))
        self.assertNotIn(GATEWAY.OTA_JOBS_KEY, hass.data, "no OTA job was created")

    async def test_flashing_is_refused_for_a_pro(self):
        hass = _hass()
        with self.assertRaises(ValueError):
            await GATEWAY.async_flash_gateway(hass, "/dev/ttyUSB0", "ssid", "pw", "host", "dratekpro")
        with self.assertRaises(ValueError):
            await GATEWAY.async_start_flash_gateway(hass, "/dev/ttyUSB0", "ssid", "pw", "host", "DRATEK-PRO")
        self.assertNotIn(GATEWAY.FLASH_JOBS_KEY, hass.data)

    def test_the_flash_profiles_never_list_it(self):
        self.assertNotIn("dratekpro", GATEWAY.FLASH_PROFILES)

    def test_the_websocket_layer_answers_not_supported_and_never_returns_the_token(self):
        source = (COMPONENT / "ws_gateways.py").read_text(encoding="utf-8")
        self.assertEqual(source.count('"not_supported"'), 3)
        self.assertNotIn('{"gateway": gateway}', source)
        self.assertNotIn('{"gateways": gateways}', source)
        self.assertIn("public_gateway(", source)


class WatchdogTests(unittest.TestCase):
    def test_a_pi_with_running_or_queued_jobs_is_busy(self):
        self.assertEqual(WATCHDOG.busy_reason({"transfer_status": "idle", "active_transfers": 2}), "transfer_running")
        self.assertEqual(WATCHDOG.busy_reason({"active_transfers": 0, "queued": 3}), "transfer_running")
        self.assertEqual(WATCHDOG.busy_reason({"transfer_status": "idle", "active_transfers": 0, "queued": 0}), "")
        self.assertEqual(WATCHDOG.busy_reason(ESP_STATUS), "")
        self.assertEqual(WATCHDOG.busy_reason({"active_transfers": True}), "", "a boolean is not a count")

    def test_the_esp_restart_machinery_leaves_a_pi_alone(self):
        self.assertTrue(WATCHDOG.is_pro_gateway(_pro_record()))
        self.assertFalse(WATCHDOG.is_pro_gateway({"status": {"chip": "esp32s3"}}))
        self.assertFalse(WATCHDOG.is_pro_gateway({"id": "old"}))
        source = (COMPONENT / "gateway_watchdog.py").read_text(encoding="utf-8")
        self.assertIn("if is_pro_gateway(gateway):", source)
        self.assertIn('raise ManualRestartError("not_supported")', source)


if __name__ == "__main__":
    unittest.main()
