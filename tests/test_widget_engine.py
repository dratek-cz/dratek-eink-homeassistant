"""Widget interpreter: parity JS x Python (identical SVG strings), unit tests, error states.

    PYTHONPATH=<pylib> python3 -m unittest tests/test_widget_engine.py -v
"""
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
eng = importlib.import_module("dratek_eink.widget_engine")
specs_mod = importlib.import_module("dratek_eink.widget_specs")
svg_text = importlib.import_module("dratek_eink.svg_text")

ROOT = Path(__file__).resolve().parents[1]
SIZES = ((56, 32), (96, 48), (148, 64), (296, 128), (160, 160), (400, 300), (168, 100), (60, 120), (800, 480))
PALS = ("bw", "bwr", "bwry", "color")
THEMES = ("simple", "contrast", "bold", "dark")
NOW = specs_mod.SAMPLE_NOW
STATES = {
    "sensor.t": {"state": "23.456", "attributes": {"unit_of_measurement": "°C", "friendly_name": "Teplota venku"}, "last_changed": NOW["ts"] - 400},
    "sensor.big": {"state": "12345.6", "attributes": {"unit_of_measurement": "W", "friendly_name": "Výkon"}, "last_changed": NOW["ts"] - 90000},
    "sensor.off": {"state": "unavailable", "attributes": {"friendly_name": "Mrtvý"}},
    "sensor.neg": {"state": "-3.04", "attributes": {"unit_of_measurement": "°C"}},
    "sensor.hist": {"state": "21", "attributes": {"unit_of_measurement": "kWh", "friendly_name": "Historie"}, "series": [3.1, 4.2, 4.0, 5.5, 7.25, 6.0, 2.2, 8.9, 9.1, 7.7, 6.4, 5.0]},
    "sensor.flat": {"state": "5", "attributes": {}, "series": [5, 5, 5, 5]},
    "weather.x": {"state": "rainy", "attributes": {"temperature": 7.4, "temperature_unit": "°C", "humidity": 88, "wind_speed": 14.2, "wind_speed_unit": "km/h", "friendly_name": "Domov"},
                  "items": [{"wd": 5, "d": 21, "mo": 11, "h": 0, "temp": 7.3, "low": 1.0, "cond": "rainy", "precip": 65}, {"wd": 6, "d": 22, "mo": 11, "h": 12, "temp": -2.5, "low": None, "cond": "snowy", "precip": None}, {"wd": 0, "d": 23, "mo": 11, "h": 12, "temp": 11.0, "low": 4.0, "cond": "unknown-cond", "precip": 0}]},
    "calendar.x": {"state": "off", "attributes": {"friendly_name": "Rodina"}, "items": [
        {"days": 0, "allday": False, "d": 20, "mo": 11, "wd": 4, "h": 16, "mi": 5, "title": "Velmi dlouhý název události který se nevejde do řádku", "loc": ""},
        {"days": 1, "allday": True, "d": 21, "mo": 11, "wd": 5, "h": 0, "mi": 0, "title": "Příliš žluťoučký kůň", "loc": "Praha"}, {"days": 12, "allday": True, "d": 2, "mo": 12, "wd": 2, "h": 0, "mi": 0, "title": "Mikuláš", "loc": ""}]},
    "transit:Z123": {"state": "unknown", "attributes": {}, "items": [{"line": "22", "dest": "Nádraží", "min": 0, "clock": "14:40", "rt": True, "kind": "tram"}, {"line": "X1", "dest": "", "min": None, "clock": "14:55", "rt": False, "kind": ""}]},
    "sensor.price": {"state": "3.1", "attributes": {"unit_of_measurement": "EUR/MWh", "friendly_name": "Burza"}, "series": [90.5, 80.1, 75.0, 70.2, 85.4, 120.3, 180.9, 210.0, 190.6, 150.2, 130.8, 110.0]},
    "timer.a": {"state": "active", "attributes": {"finishes_at": "2026-11-20T15:20:00+01:00", "duration": "1:00:00", "remaining": "0:42:10", "friendly_name": "Pračka"}},
    "timer.p": {"state": "paused", "attributes": {"duration": "0:10:00", "remaining": "0:04:30", "friendly_name": "Pečení"}},
    "timer.i": {"state": "idle", "attributes": {"duration": "0:10:00"}},
    "binary_sensor.d": {"state": "on", "attributes": {"friendly_name": "Okno"}},
    "binary_sensor.e": {"state": "off", "attributes": {"friendly_name": "Dveře"}},
}


def cases():
    out = []
    for wid, spec in specs_mod.load_specs().items():
        first = next(iter(spec["slots"]), None)
        for (w, h) in SIZES:
            for pal in PALS:
                out.append({"widget": wid, "element": {"props": {}}, "ctx": {"w": w, "h": h, "pal": pal, "preview": True, "now": NOW}})
        for theme in THEMES:
            for pal in PALS:
                out.append({"widget": wid, "element": {"props": {"theme": theme}}, "ctx": {"w": 148, "h": 64, "pal": pal, "preview": True, "now": NOW}})
        if first:
            for eid in STATES:
                for tone in ("hi", "lo"):
                    element = {"props": {"tone": tone, "warn": 20, "bad": 30}, "bindings": {first: {"entityId": eid, "decimals": 1}}}
                    out.append({"widget": wid, "element": element, "ctx": {"w": 148, "h": 64, "pal": "bwry", "states": STATES, "now": NOW}})
            if wid == "chart":
                for kind in ("line", "area", "bars"):
                    for eid in ("sensor.hist", "sensor.flat", "sensor.t"):
                        out.append({"widget": wid, "element": {"props": {"kind": kind}, "bindings": {first: {"entityId": eid}}}, "ctx": {"w": 200, "h": 96, "pal": "color", "states": STATES, "now": NOW}})
            out.append({"widget": wid, "element": {"bindings": {first: {"entityId": "sensor.missing"}}}, "ctx": {"w": 100, "h": 50, "pal": "bw", "states": STATES, "now": NOW, "lang": "en"}})
    out.extend(extra_cases())
    return out


def extra_cases():
    out = []
    def add(widget, props, bindings, w, h, pal="color", lang="cs"):
        out.append({"widget": widget, "element": {"props": props, "bindings": bindings}, "ctx": {"w": w, "h": h, "pal": pal, "states": STATES, "now": NOW, "lang": lang}})
    for w, h in ((120, 64), (296, 100), (200, 200), (60, 120)):
        for pal in ("bw", "bwr", "color"):
            for mode in ("daily", "hourly"):
                add("forecast", {"mode": mode, "count": 3}, {"fc": {"entityId": "weather.x"}}, w, h, pal)
            add("forecast", {}, {"fc": {"entityId": "weather.missing"}}, w, h, pal, "en")
            add("weather_now", {}, {"cond": {"entityId": "weather.x"}}, w, h, pal)
            for wid in ("calendar_today", "birthdays"):
                add(wid, {"count": 3}, {"ev": {"entityId": "calendar.x"}}, w, h, pal)
                add(wid, {}, {"ev": {"entityId": "calendar.none"}}, w, h, pal, "en")
            add("departures", {}, {"board": {"entityId": "transit:Z123"}}, w, h, pal)
            add("spot_price", {"decimals": 1}, {"price": {"entityId": "sensor.price"}}, w, h, pal)
            add("spot_price", {}, {"price": {"entityId": "sensor.t"}}, w, h, pal)
            for ent in ("timer.a", "timer.p", "timer.i", "timer.none"):
                add("timer_state", {}, {"t": {"entityId": ent}}, w, h, pal)
            add("openings", {"k1": "window"}, {"d1": {"entityId": "binary_sensor.d"}, "d2": {"entityId": "binary_sensor.e"}}, w, h, pal)
            add("list_values", {"rows": 4}, {"v1": {"entityId": "sensor.t"}, "v3": {"entityId": "sensor.big", "decimals": 0}}, w, h, pal)
            add("countdown", {"date": "2027-02-29", "alert": 400}, {}, w, h, pal)
            add("countdown", {"date": "2026-11-19"}, {}, w, h, pal, "en")
    for kind, props in (("url", {"text": "https://dratek.cz/čau?x=1&y=2"}), ("wifi", {"ssid": "My;Net:\\1", "password": "p,a\\ss", "sec": "WPA"}), ("wifi", {"ssid": "x" * 200}), ("url", {"text": "", "level": "H"})):
        for w, h in ((64, 64), (120, 120), (296, 128), (300, 90)):
            add("qr_code", {"kind": kind, "label": "Wi-Fi host", **props}, {}, w, h, "bw")
    return out


class Parity(unittest.TestCase):
    @unittest.skipUnless(shutil.which("node"), "node missing")
    def test_js_and_python_render_identical_svg(self):
        batch = cases()
        proc = subprocess.run(["node", str(ROOT / "tests" / "widgets_node_render.mjs")], input=json.dumps({"cases": batch}), capture_output=True, text=True, timeout=120)
        self.assertEqual(proc.returncode, 0, proc.stderr[-2000:])
        js = json.loads(proc.stdout)
        self.assertEqual(len(js), len(batch))
        specs = specs_mod.load_specs()
        bad = []
        for case, svg_js in zip(batch, js):
            svg_py = eng.render_widget(specs[case["widget"]], case["element"], case["ctx"])
            if svg_py != svg_js:
                bad.append((case["widget"], case["ctx"]["w"], case["ctx"]["h"], case["ctx"]["pal"], case["element"].get("props")))
        self.assertFalse(bad, f"{len(bad)} of {len(batch)} differ, first: {bad[:3]}")
        self.assertTrue(all("Chyba widgetu" not in s for s in js), "a catalogue widget fell back to the error widget")

    @unittest.skipUnless(shutil.which("node"), "node missing")
    def test_text_width_table_matches(self):
        samples = ["", "Ahoj světe", "WWW iii 123 %", "Příliš žluťoučký kůň", "ÁČŘŽ — –", "21,5"]
        script = "import {textWidth} from '%s/custom_components/dratek_eink/frontend/widgets/engine.js';" % ROOT
        script += "const s=%s;console.log(JSON.stringify(s.flatMap(t=>[textWidth(t,13,true),textWidth(t,17,false)])));" % json.dumps(samples)
        proc = subprocess.run(["node", "--input-type=module", "-e", script], capture_output=True, text=True, timeout=30)
        self.assertEqual(proc.returncode, 0, proc.stderr)
        got = json.loads(proc.stdout)
        # The widget interpreter measures "…" and "–" wider than the shared table (both sides).
        want = [v for t in samples for v in (eng.svg_text_width(t, 13, True), eng.svg_text_width(t, 17, False))]
        for a, b in zip(got, want):
            self.assertAlmostEqual(a, b, places=6)


class History(unittest.TestCase):
    def test_history_requests_from_binding(self):
        req = specs_mod.history_requests({"widget": "chart", "props": {"range": "168", "points": 7}, "slots": {"series": {"entityId": "sensor.x"}}})
        self.assertEqual(req, [{"slot": "series", "entity": "sensor.x", "attribute": "", "hours": 168, "points": 7, "agg": "max", "daily": True}])
        self.assertEqual(specs_mod.history_requests({"widget": "chart", "props": {}, "slots": {}}), [])
        self.assertEqual(specs_mod.history_requests({"widget": "big_value", "props": {}, "slots": {"value": {"entityId": "sensor.x"}}}), [])

    def test_chart_variants_draw_and_survive_missing_series(self):
        spec = specs_mod.load_specs()["chart"]
        for kind in ("line", "area", "bars"):
            svg = eng.render_widget(spec, {"props": {"kind": kind}, "bindings": {"series": {"entityId": "sensor.hist"}}}, {"w": 200, "h": 96, "pal": "bwr", "states": STATES})
            self.assertNotIn("Chyba widgetu", svg)
            # line and area are one <path> each (the interpreter draws no <polyline>/<polygon>), bars are <rect>s
            self.assertIn("<rect" if kind == "bars" else "<path", svg)
        none = eng.render_widget(spec, {"bindings": {"series": {"entityId": "sensor.t"}}}, {"w": 200, "h": 96, "pal": "bw", "states": STATES})
        self.assertNotIn("<path", none)
        self.assertIn("Bez dat", none)


class NewWidgets(unittest.TestCase):
    def draw(self, wid, props, bindings, w=296, h=128, pal="bwr", lang="cs"):
        return eng.render_widget(specs_mod.load_specs()[wid], {"props": props, "bindings": bindings}, {"w": w, "h": h, "pal": pal, "states": STATES, "now": NOW, "lang": lang})

    def test_timer_minutes_and_states(self):
        self.assertIn(">43<", self.draw("timer_state", {}, {"t": {"entityId": "timer.a"}}))
        self.assertIn(">5<", self.draw("timer_state", {}, {"t": {"entityId": "timer.p"}}))
        self.assertIn("Nečinný", self.draw("timer_state", {}, {"t": {"entityId": "timer.i"}}))
        self.assertIn("Idle", self.draw("timer_state", {}, {"t": {"entityId": "timer.i"}}, lang="en"))

    def test_qr_is_drawn_and_too_long_falls_back(self):
        self.assertIn("<path", self.draw("qr_code", {"text": "https://dratek.cz"}, {}, 120, 120, "bw"))
        self.assertIn("Příliš dlouhé", self.draw("qr_code", {"text": "x" * 400}, {}, 120, 120, "bw"))

    def test_partially_bound_list_hides_unbound_rows(self):
        svg = self.draw("openings", {}, {"d1": {"entityId": "binary_sensor.d"}})
        self.assertIn("Okno", svg)
        self.assertNotIn("Garáž", svg)

    def test_countdown_math(self):
        self.assertIn(">34<", self.draw("countdown", {"date": "2026-12-24"}, {}))  # from 2026-11-20
        self.assertIn(">Dnes<", self.draw("countdown", {"date": "2026-11-20"}, {}))

    def test_forecast_uses_items_and_hours(self):
        svg = self.draw("forecast", {"mode": "hourly", "count": 3}, {"fc": {"entityId": "weather.x"}}, 296, 100)
        self.assertIn("0 h", svg)
        self.assertIn("-3°", svg.replace("−", "-"))


class Expressions(unittest.TestCase):
    def ev(self, source, **scope):
        scope.setdefault("lang", "cs")
        return eng.ev(source, scope)

    def test_arithmetic_and_logic(self):
        self.assertEqual(self.ev("1 + 2 * 3"), 7)
        self.assertEqual(self.ev("10 / 0"), 0)
        self.assertEqual(self.ev("a ? 'y' : 'n'", a=0), "n")
        self.assertIs(self.ev("1 && 'x'"), True)
        self.assertEqual(self.ev("'a' + 1"), "a1")
        self.assertEqual(self.ev("missing + 1"), 1)
        self.assertEqual(self.ev("clamp(15, 0, 10)"), 10)
        self.assertEqual(self.ev("len([1,2,3])"), 3)

    def test_number_format(self):
        self.assertEqual(eng.nf(21.5), "21,5")
        self.assertEqual(eng.nf(22.0), "22")
        self.assertEqual(eng.nf(12345.6, 0), "12 346")
        self.assertEqual(eng.nf(-0.04, 1), "0,0")
        self.assertEqual(eng.nf(3.14159, 2, "en"), "3.14")
        self.assertEqual(eng.nf(None), "–")

    def test_wrap_and_truncate(self):
        lines = eng.wrap_text("Dlouhý text který se musí zalomit do více řádků", 80, 12, True, 2)
        self.assertEqual(len(lines), 2)
        self.assertTrue(lines[-1].endswith("…"))
        self.assertTrue(svg_text.svg_text_width(eng.trunc_text("Velmi dlouhý popisek", 50, 12), 12, True) <= 50.5)

    def test_bad_expression_raises(self):
        with self.assertRaises(eng.WidgetError):
            eng.parse_expression("1 +")
        with self.assertRaises(eng.WidgetError):
            eng.ev("nofn(1)", {})


class Resilience(unittest.TestCase):
    def test_broken_spec_gives_error_widget(self):
        svg = eng.render_widget({"id": "x", "draw": [{"t": "text", "text": "((", "x": 0}]}, {}, {"w": 100, "h": 40})
        self.assertIn("Chyba widgetu", svg)
        svg = eng.render_widget({"id": "x", "draw": [{"t": "nonsense"}]}, {}, {"w": 100, "h": 40})
        self.assertIn("Chyba widgetu", svg)

    def test_unknown_widget_and_loop_limit(self):
        self.assertIn("Widget?", specs_mod.render_element({"widget": "nope"}, {"w": 50, "h": 30}))
        spec = {"id": "loop", "draw": [{"t": "for", "n": 100, "children": [{"t": "for", "n": 100, "children": [{"t": "rect", "w": 1, "h": 1}]}]}]}
        self.assertIn("Chyba widgetu", eng.render_widget(spec, {}, {"w": 50, "h": 50}))

    def test_unavailable_entity_shows_dash(self):
        spec = specs_mod.load_specs()["big_value"]
        svg = eng.render_widget(spec, {"bindings": {"value": {"entityId": "sensor.off"}}}, {"w": 148, "h": 64, "pal": "bwr", "states": STATES})
        self.assertIn(">–<", svg)

    def test_deterministic_and_cached(self):
        el = {"widget": "big_value", "props": {}}
        ctx = {"w": 148, "h": 64, "pal": "bwr", "preview": True}
        self.assertEqual(specs_mod.render_element(el, ctx), specs_mod.render_element(el, ctx))

    def test_nothing_drawn_outside_box_is_clipped(self):
        for spec in specs_mod.load_specs().values():
            svg = eng.render_widget(spec, {}, {"w": 56, "h": 32, "pal": "bwr", "preview": True, "now": NOW})
            self.assertIn('overflow="hidden"', svg)


if __name__ == "__main__":
    unittest.main()
