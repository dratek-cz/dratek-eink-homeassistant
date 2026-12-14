"""Transit cache stays bounded; HTTP responses are always released (audit B-05)."""

from __future__ import annotations

import asyncio
import importlib.util
import types
import unittest
from pathlib import Path

_PATH = Path(__file__).parents[1] / "custom_components" / "dratek_eink" / "transit.py"
_SPEC = importlib.util.spec_from_file_location("dratek_transit_cache_test", _PATH)
assert _SPEC and _SPEC.loader
transit = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(transit)


class CacheTests(unittest.TestCase):
    def test_cache_never_exceeds_its_cap(self):
        hass = types.SimpleNamespace(data={})
        for index in range(transit.CACHE_MAX_ENTRIES * 3):
            transit._cache_put(hass, ("search", str(index), 8), 900, [index])
        cache = transit._cache(hass)
        self.assertLessEqual(len(cache), transit.CACHE_MAX_ENTRIES)
        # The newest entry survives, the oldest was dropped.
        self.assertIn(("search", str(transit.CACHE_MAX_ENTRIES * 3 - 1), 8), cache)
        self.assertNotIn(("search", "0", 8), cache)

    def test_expired_entries_go_first(self):
        hass = types.SimpleNamespace(data={})
        transit._cache_put(hass, ("keep",), 900, 1)
        for index in range(transit.CACHE_MAX_ENTRIES - 2):
            transit._cache_put(hass, ("old", index), -1, 1)
        transit._cache_put(hass, ("new1",), 900, 1)
        transit._cache_put(hass, ("new2",), 900, 1)
        cache = transit._cache(hass)
        self.assertIn(("keep",), cache)
        self.assertIn(("new2",), cache)


class _Response:
    def __init__(self, status, payload, tracker):
        self.status = status
        self._payload = payload
        self._tracker = tracker

    async def json(self):
        if isinstance(self._payload, Exception):
            raise self._payload
        return self._payload

    async def __aenter__(self):
        return self

    async def __aexit__(self, *exc):
        self._tracker.append("released")
        return False


class ReleaseTests(unittest.TestCase):
    def _run(self, status, payload):
        """Run transit._get_json against a fake session; returns (tracker, result|exc)."""
        import sys

        tracker = []
        session = types.SimpleNamespace(
            get=lambda *a, **k: _Response(status, payload, tracker)
        )
        module = types.ModuleType("dratek_eink_stub.http_session")
        module.async_get_session = lambda _hass: session
        package = types.ModuleType("dratek_eink_stub")
        package.__path__ = []
        sys.modules["dratek_eink_stub"] = package
        sys.modules["dratek_eink_stub.http_session"] = module
        previous = transit.__package__
        transit.__package__ = "dratek_eink_stub"
        try:
            try:
                outcome = asyncio.run(transit._get_json(object(), "/x", {}))
            except transit.TransitError as err:
                outcome = err
            return tracker, outcome
        finally:
            transit.__package__ = previous
            sys.modules.pop("dratek_eink_stub", None)
            sys.modules.pop("dratek_eink_stub.http_session", None)

    def test_error_status_with_unreadable_body_still_releases(self):
        tracker, outcome = self._run(500, ValueError("not json"))
        self.assertIsInstance(outcome, transit.TransitError)
        self.assertEqual(["released"], tracker)

    def test_ok_response_returns_payload(self):
        tracker, outcome = self._run(200, {"a": 1})
        self.assertEqual({"a": 1}, outcome)
        self.assertEqual(["released"], tracker)


if __name__ == "__main__":
    unittest.main()
