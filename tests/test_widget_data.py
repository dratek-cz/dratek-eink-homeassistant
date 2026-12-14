"""Widget data providers: Python x JavaScript identical rows, date arithmetic, robustness."""
from __future__ import annotations

import importlib
import json
import shutil
import subprocess
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import meteoradar_fakes as F  # noqa: E402

F.load_package()
wd = importlib.import_module("dratek_eink.widget_data")
ROOT = Path(__file__).resolve().parents[1]
NOW = {"y": 2026, "mo": 11, "d": 20, "h": 14, "mi": 37}
FORECAST = [
    {"datetime": "2026-11-20T23:00:00+00:00", "temperature": 7.26, "templow": 1.04, "condition": "rainy", "precipitation_probability": 64.5},
    {"datetime": "2026-11-22T12:00:00Z", "temperature": "9", "condition": "cloudy"},
    {"datetime": "2026-11-23", "temperature": None}, {"bad": 1}, "junk",
]
EVENTS = [
    {"summary": "Zubař", "start": "2026-11-21T08:30:00+01:00", "end": "2026-11-21T09:00:00+01:00", "location": "Praha"},
    {"summary": "Narozeniny Eva", "start": "2026-11-25", "end": "2026-11-26"},
    {"summary": "Dnes dopoledne", "start": "2026-11-20T09:00:00+01:00", "end": "2026-11-20T10:00:00+01:00"},
    {"summary": "Dovolená", "start": "2026-11-18", "end": "2026-11-23"},
    {"summary": "Včera", "start": "2026-11-18", "end": "2026-11-19"},
    {"summary": "Odpoledne", "start": "2026-11-20T16:00:00+01:00", "end": "2026-11-20T17:00:00+01:00"},
    {"start": "nonsense"},
]
TRANSIT = [{"line": "22", "destination": "Nádraží", "minutes": 3, "departure": "14:40", "realtime": True, "kind": "tram"}, {"line": "", "minutes": None}, "x"]
PRICES = {"2026-11-20T00:00:00+01:00": 2.5, "2026-11-20T01:00:00+01:00": 2.1, "2026-11-21T00:00:00+01:00": 3.3, "friendly_name": "Ceny"}
PRICES2 = {"today_prices": [1.5, "2.5", None, {"value": 3}, {"price": 4}], "x": 1}
OFFSET = 60


def py_results():
    return [wd.normalize_forecast(FORECAST, OFFSET, 5), wd.normalize_calendar(EVENTS, NOW, OFFSET, 6), wd.normalize_transit(TRANSIT, 4),
            wd.price_series(PRICES, NOW, OFFSET), wd.price_series(PRICES2, NOW, OFFSET), wd.price_series({}, NOW, OFFSET),
            wd.local_fields("2026-03-29T01:30:00-05:00", OFFSET), wd.local_fields("2026-12-31T23:30:00Z", OFFSET)]


class Data(unittest.TestCase):
    @unittest.skipUnless(shutil.which("node"), "node missing")
    def test_js_twin_identical(self):
        script = "import * as d from '%s/custom_components/dratek_eink/frontend/widgets/data.js';" % ROOT
        script += "const F=%s,E=%s,T=%s,P=%s,P2=%s,N=%s,O=%d;" % (json.dumps(FORECAST), json.dumps(EVENTS), json.dumps(TRANSIT), json.dumps(PRICES), json.dumps(PRICES2), json.dumps(NOW), OFFSET)
        script += "console.log(JSON.stringify([d.normalizeForecast(F,O,5),d.normalizeCalendar(E,N,O,6),d.normalizeTransit(T,4),d.priceSeries(P,N,O),d.priceSeries(P2,N,O),d.priceSeries({},N,O),d.localFields('2026-03-29T01:30:00-05:00',O),d.localFields('2026-12-31T23:30:00Z',O)]));"
        proc = subprocess.run(["node", "--input-type=module", "-e", script], capture_output=True, text=True, timeout=30)
        self.assertEqual(proc.returncode, 0, proc.stderr[-800:])
        self.assertEqual(json.loads(proc.stdout), json.loads(json.dumps(py_results())))

    def test_values(self):
        forecast, events, transit, prices, prices2, empty, f1, f2 = py_results()
        self.assertEqual(forecast[0]["wd"], 5)  # 23:00 UTC + 1 h = Saturday 21st 00:00 local
        self.assertEqual((forecast[0]["d"], forecast[0]["h"]), (21, 0))
        self.assertEqual(forecast[0]["temp"], 7.3)
        self.assertEqual([e["title"] for e in events], ["Dovolená", "Odpoledne", "Zubař", "Narozeniny Eva"])
        self.assertEqual(events[0]["days"], 0)
        self.assertEqual(events[-1]["days"], 5)
        self.assertEqual(transit[0]["min"], 3)
        self.assertEqual(prices, [2.5, 2.1])
        self.assertEqual(prices2, [1.5, 2.5, 3.0, 4.0])
        self.assertEqual(empty, [])
        self.assertEqual((f2["y"], f2["mo"], f2["d"], f2["h"], f2["mi"]), (2027, 1, 1, 0, 30))
        self.assertEqual(wd.weekday(wd.days_from_civil(2026, 11, 20)), 4)  # Friday

    def test_fetch_is_safe_without_service(self):
        import asyncio

        class Hass:
            class services:
                @staticmethod
                async def async_call(*_a, **_k):
                    raise RuntimeError("no service")
        self.assertIsNone(asyncio.run(wd.fetch_forecast(Hass, "weather.x", "daily", 60, 5)))
        self.assertIsNone(asyncio.run(wd.fetch_calendar(Hass, "calendar.x", NOW, 60, 5)))


if __name__ == "__main__":
    unittest.main()
