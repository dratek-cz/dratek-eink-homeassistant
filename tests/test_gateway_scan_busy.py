"""A gateway answering HTTP 409 to a scan is busy, not broken (audit B-03)."""

from __future__ import annotations

import asyncio
import contextlib
import logging
import sys
import time
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from audit_helpers import load_defs


class _Response:
    def __init__(self, status, payload):
        self.status = status
        self._payload = payload

    async def json(self, content_type=None):
        return self._payload

    async def __aenter__(self):
        return self

    async def __aexit__(self, *exc):
        return False


class _Session:
    def __init__(self, responses):
        self.responses = list(responses)
        self.urls = []

    def get(self, url, timeout=None):
        self.urls.append(url)
        return self.responses.pop(0)


def _load(session):
    gateway = {"id": "g1", "host": "gw.local"}

    async def load_gateways(_hass):
        return [gateway]

    @contextlib.asynccontextmanager
    async def lock(_hass, _url):
        yield

    def http_lock(hass, url):
        return lock(hass, url)

    scope = load_defs(
        "gateway.py",
        ["_GatewayBusy", "_report_scan", "async_scan_gateway"],
        {
            "async_load_gateways": load_gateways,
            "async_get_session": lambda _hass: session,
            "_gateway_base_url": lambda _g: "http://gw.local",
            "_last_known_ip_base_url": lambda _g: "http://10.0.0.5",
            "_gateway_http_lock": http_lock,
            "DEFAULT_TIMEOUT": 8,
            "_LOGGER": logging.getLogger("test_gateway_scan_busy"),
            "Any": object,
            "dict": dict,
            "time": time,
            "DOMAIN": "dratek_eink",
            "HomeAssistant": object,
        },
    )
    return scope["async_scan_gateway"]


class GatewayScanBusyTests(unittest.TestCase):
    def test_409_is_busy_and_the_other_address_is_not_tried(self):
        session = _Session([_Response(409, {"error": "busy"})])
        result = asyncio.run(_load(session)(object(), "g1", 8))
        self.assertFalse(result["ok"])
        self.assertTrue(result["busy"])
        self.assertEqual([], result["devices"])
        self.assertEqual(1, len(session.urls))

    def test_a_non_object_reply_is_an_error_result_not_an_exception(self):
        session = _Session([_Response(200, [1, 2]), _Response(200, "x")])
        result = asyncio.run(_load(session)(object(), "g1", 8))
        self.assertFalse(result["ok"])
        self.assertNotIn("busy", result)

    def test_devices_that_are_not_a_list_are_ignored(self):
        session = _Session([_Response(200, {"devices": None})])
        result = asyncio.run(_load(session)(object(), "g1", 8))
        self.assertTrue(result["ok"])
        self.assertEqual([], result["devices"])

    def test_a_good_reply_passes_through(self):
        session = _Session([_Response(200, {"devices": [{"address": "AA"}], "device_count": 1})])
        result = asyncio.run(_load(session)(object(), "g1", 8))
        self.assertEqual([{"address": "AA"}], result["devices"])


if __name__ == "__main__":
    unittest.main()
