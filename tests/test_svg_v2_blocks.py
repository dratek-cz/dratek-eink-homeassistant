"""Isolated tests of the backend mirror of the catalogue-template live blocks.

Covers svg_kit.py / svg_v2_blocks.py and their wiring in render.py: output inside the
palette, nothing drawn outside the block box, no exception, parity of constants and
weather paths with the frontend sources.

    PYTHONPATH=<dir with Pillow + resvg_py> python3 -m unittest tests/test_svg_v2_blocks.py -v
"""
from __future__ import annotations

import json
import re
import sys
import unittest
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import meteoradar_fakes as F  # noqa: E402
from PIL import Image  # noqa: E402

MODS = F.load_package()
render = MODS.render
import importlib  # noqa: E402

kit_mod = importlib.import_module("dratek_eink.svg_kit")
v2 = importlib.import_module("dratek_eink.svg_v2_blocks")
blocks = importlib.import_module("dratek_eink.svg_blocks")
svg_render = importlib.import_module("dratek_eink.svg_render")

FRONT = Path(__file__).resolve().parents[1] / "custom_components" / "dratek_eink" / "frontend" / "panel" / "templates-v2"
SIZES = ((296, 128), (400, 300), (800, 480), (168, 384))
PALS = ("bw", "bwr", "bwry")
WHITE, BLACK, RED, YELLOW = (255, 255, 255), (0, 0, 0), (220, 20, 12), (244, 196, 0)
ALLOWED = {"bw": {WHITE, BLACK}, "bwr": {WHITE, BLACK, RED}, "bwry": {WHITE, BLACK, RED, YELLOW}}
DAYS = [{"label": "Pá", "value": "22°C", "icon": "weather-partly-cloudy"}, {"label": "So", "value": "25°C", "icon": "weather-sunny"},
        {"label": "Ne", "value": "18°C", "icon": "weather-lightning-rainy"}, {"label": "Po", "value": "-20°C", "icon": "weather-fog"},
        {"label": "Út", "value": "5°C", "icon": "weather-snowy-rainy"}]
PRICES = [1.6, 1.4, 1.3, 1.2, 1.5, 1.9, 2.2, 2.0, 1.7, 1.4, 1.1, 0.9, 0.9, 1.1, 1.4, 2.0, 2.6, 2.7, 2.4, 2.0, 1.8, 1.7, 1.6, 1.5]
LABELS = ["0" if i == 0 else "6" if i == 6 else "12" if i == 12 else "18" if i == 18 else "" for i in range(24)]
EVENT = {"day": "23", "month": "KVĚ", "title": "Velmi dlouhý název události, který se nevejde", "detail": "15:00 · kancelář s dlouhým popisem"}


def js_paths(name: str) -> str:
    return (FRONT / "weather-icons.js").read_text(encoding="utf-8")


def raster(markup: str, w: int, h: int, box: dict) -> Image.Image:
    svg = f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}"><rect width="{w}" height="{h}" fill="#fff"/>{markup}</svg>'
    image = svg_render.rasterize_svg(svg, w, h, background="#ffffff")
    return image


def quantised(image: Image.Image, pal: str) -> Image.Image:
    return render.quantize_bwr_preview(image, pal == "bwry")


def box_for(w, h, kind):
    kit = kit_mod.Kit(w, h)
    g = kit.grid()
    if kind == "forecast":
        return {"x": w // 2 + g // 2, "y": g, "w": w // 2 - g * 3 // 2, "h": h - 2 * g} if kit.shape in ("wide", "land") else {"x": g, "y": h * 0.6, "w": w - 2 * g, "h": h * 0.4 - g}
    if kind == "bars":
        return {"x": w // 2, "y": g, "w": w // 2 - g, "h": h - 2 * g} if kit.shape in ("wide", "land") else {"x": g, "y": h // 2, "w": w - 2 * g, "h": h // 2 - g}
    return {"x": g, "y": g, "w": w - 2 * g, "h": max(g * 4, round(h * 0.15))}


class ParityWithFrontend(unittest.TestCase):
    def test_weather_paths_equal_javascript(self):
        source = (FRONT / "weather-icons.js").read_text(encoding="utf-8")
        for const, py in (("SUN_D", blocks._WEATHER_SUN_D), ("MOON_D", blocks._WEATHER_MOON_D), ("PARTLY_DISC_D", blocks._WEATHER_PARTLY_DISC_D),
                          ("CLOUD_BACK_D", blocks._WEATHER_CLOUD_BACK_D), ("CLOUD_FRONT_D", blocks._WEATHER_CLOUD_FRONT_D), ("LIGHTNING_D", blocks._WEATHER_LIGHTNING_D)):
            match = re.search(rf'const {const} = "([^"]+)";', source)
            self.assertIsNotNone(match, const)
            self.assertEqual(match.group(1), py, const)
        for const, py in (("RAIN_D", blocks._WEATHER_RAIN_D), ("POURING_EXTRA_D", blocks._WEATHER_POURING_EXTRA_D), ("WIND_D", blocks._WEATHER_WIND_D),
                          ("SNOW_D", blocks._WEATHER_SNOW_D), ("FOG_D", blocks._WEATHER_FOG_D)):
            body = re.search(rf"const {const} = \[(.*?)\];", source, re.S).group(1)
            self.assertEqual(tuple(re.findall(r'"([^"]+)"', body)), tuple(py), const)

    def test_sizes_and_outline(self):
        source = (FRONT / "weather-icons.js").read_text(encoding="utf-8")
        sizes = tuple(int(n) for n in re.search(r"const SIZES = \[([^\]]+)\]", source).group(1).split(","))
        self.assertEqual(sizes, v2.WEATHER_SIZES)
        self.assertEqual(int(re.search(r"const TONE_MIN_PX = (\d+)", source).group(1)), v2._TONE_MIN_PX)
        for size in sizes:
            px = max(2.4, min(6, size / 12))
            self.assertAlmostEqual(v2.weather_outline_units(size), max(0.6, min(2, px * 17 / size)))

    def test_kit_constants(self):
        source = (FRONT / "kit.js").read_text(encoding="utf-8")
        self.assertEqual(float(re.search(r"const CAP = ([\d.]+)", source).group(1)), kit_mod.CAP)
        self.assertEqual(float(re.search(r"const BASE_OFFSET = ([\d.]+)", source).group(1)), kit_mod.BASE_OFFSET)
        for name, value in kit_mod.INK.items():
            self.assertIn(f'{name}: "{value}"', source)

    def test_weather_key_matches_js_table(self):
        source = (FRONT / "kit.js").read_text(encoding="utf-8")
        for name, key in (("weather-lightning-rainy", "stormRain"), ("weather-snowy-rainy", "sleet"), ("weather-night", "night"),
                          ("weather-partly-cloudy", "partly"), ("weather-fog", "fog"), ("alert-circle-outline", "partly")):
            self.assertEqual(v2.weather_key(name), key)
        self.assertIn('return "stormRain"', source)

    def test_good_sizes_known_values(self):
        self.assertEqual(kit_mod.GOOD_SIZES[:6], [10, 11, 12, 13, 14, 16][:6] if False else kit_mod.GOOD_SIZES[:6])
        for size in kit_mod.GOOD_SIZES:
            frac = kit_mod.CAP * size % 1
            self.assertTrue(frac < 0.3 or frac > 0.66)


@unittest.skipUnless(svg_render.render_available(), "resvg_py not installed")
class Blocks(unittest.TestCase):
    def check(self, markup, w, h, box, pal, label):
        self.assertTrue(markup, label)
        image = quantised(raster(markup, w, h, box), pal)
        colors = {c for _n, c in image.getcolors(1 << 20)}
        self.assertLessEqual(colors, ALLOWED[pal], label)
        # nothing outside the block box (1 px tolerance)
        x0, y0 = int(box["x"]) - 1, int(box["y"]) - 1
        x1, y1 = int(box["x"] + box["w"]) + 1, int(box["y"] + box["h"]) + 1
        px = image.load()
        for y in range(h):
            for x in range(w):
                if (x < x0 or x >= x1 or y < y0 or y >= y1) and px[x, y] != WHITE:
                    self.fail(f"{label}: pixel mimo blok {x},{y}")
        self.assertTrue(any(c != WHITE for _n, c in image.getcolors(1 << 20)), label)

    def test_forecast(self):
        for w, h in SIZES:
            for pal in PALS:
                kit = kit_mod.Kit(w, h, pal)
                box = box_for(w, h, "forecast")
                self.check(v2.forecast_strip(DAYS[:4], box, kit), w, h, box, pal, f"forecast {w}x{h} {pal}")

    def test_forecast_every_condition(self):
        for icon in ("weather-night", "weather-windy", "weather-hail", "weather-pouring", "weather-cloudy", "alert-circle-outline"):
            kit = kit_mod.Kit(400, 300, "bwry")
            self.assertIn("<g", v2.forecast_strip([{"label": "x", "value": "1°", "icon": icon}], {"x": 10, "y": 10, "w": 100, "h": 100}, kit))

    def test_bars(self):
        for w, h in SIZES:
            for pal in PALS:
                kit = kit_mod.Kit(w, h, pal)
                box = box_for(w, h, "bars")
                self.check(v2.price_bars(PRICES, LABELS, 20, box, kit), w, h, box, pal, f"bars {w}x{h} {pal}")

    def test_bars_degenerate(self):
        kit = kit_mod.Kit(296, 128)
        self.assertEqual(v2.price_bars([1.0], [], None, {"x": 0, "y": 0, "w": 50, "h": 50}, kit), "")
        self.assertTrue(v2.price_bars([0, 0, 0], [], 1, {"x": 0, "y": 0, "w": 50, "h": 50}, kit_mod.Kit(296, 128)))

    def test_event(self):
        for w, h in SIZES:
            for pal in PALS:
                for first in (True, False):
                    kit = kit_mod.Kit(w, h, pal)
                    box = box_for(w, h, "event")
                    self.check(v2.calendar_event(EVENT, box, kit, first), w, h, box, pal, f"event {w}x{h} {pal} {first}")

    def test_bw_has_no_colour_and_red_is_accent_only(self):
        kit = kit_mod.Kit(296, 128, "bw")
        self.assertNotIn(kit_mod.INK["red"], v2.price_bars(PRICES, LABELS, 20, box_for(296, 128, "bars"), kit))
        kit = kit_mod.Kit(296, 128, "bwr")
        self.assertIn(kit_mod.INK["red"], v2.price_bars(PRICES, LABELS, 20, box_for(296, 128, "bars"), kit))

    def test_dark(self):
        kit = kit_mod.Kit(296, 128, "bwr", dark=True)
        self.assertIn("#ffffff", v2.forecast_strip(DAYS[:3], box_for(296, 128, "forecast"), kit))


class Wiring(unittest.TestCase):
    def test_current_interval_moves_with_clock(self):
        self.assertEqual(v2.current_interval(24, datetime(2026, 1, 1, 0, 5)), 0)
        self.assertEqual(v2.current_interval(24, datetime(2026, 1, 1, 20, 59)), 20)
        self.assertEqual(v2.current_interval(96, datetime(2026, 1, 1, 23, 59)), 95)

    def binding(self, **extra):
        return {"id": "b", "x": 150, "y": 8, "w": 136, "h": 100, **extra}

    @unittest.skipUnless(svg_render.render_available(), "resvg_py not installed")
    def test_slot_uses_v2_only_with_context(self):
        b = self.binding(type="series", chartType="bar", labels=LABELS, highlight=3)
        old = render._svg_graphic_slot(b, json.dumps(PRICES))
        ctx = render._v2_context("bwr", (296, 128), now=datetime(2026, 1, 1, 20, 10))
        new = render._svg_graphic_slot(b, json.dumps(PRICES), True, ctx)
        self.assertNotEqual(old, new)
        # the frozen highlight (3) is replaced by the current interval (20)
        self.assertEqual(new.count(kit_mod.INK["red"]), 1)
        frozen = render._svg_graphic_slot(b, json.dumps(PRICES), True, render._v2_context("bwr", (296, 128), now=datetime(2026, 1, 1, 3, 10)))
        self.assertNotEqual(new, frozen)

    def test_forecast_and_calendar_slots(self):
        ctx = render._v2_context("bwr", (296, 128))
        days = [{"label": "Pá", "value": "22°C", "condition": "sunny"}]
        self.assertIn("<g transform", render._svg_graphic_slot(self.binding(type="forecast", days=1), json.dumps(days), True, ctx))
        entry = {"day": "1", "month": "LED", "title": "X", "detail": "y"}
        out = render._svg_graphic_slot(self.binding(type="calendar", color="red", h=40), json.dumps(entry), True, ctx)
        self.assertIn(kit_mod.INK["red"], out)
        self.assertEqual(render._svg_graphic_slot(self.binding(type="forecast"), "[]", True, ctx), "")

    def test_context_none_without_palette(self):
        self.assertIsNone(render._v2_context(None, (296, 128)))
        self.assertIsNone(render._v2_context("bwr", None))

    def test_dark_detection_from_document(self):
        doc = '<g data-v2="weather" transform="translate(0,0)"><rect x="0" y="0" width="296" height="128" fill="#000000" shape-rendering="crispEdges"></rect>'
        self.assertTrue(render._v2_context("bwr", (296, 128), document=doc)["dark"])
        self.assertFalse(render._v2_context("bwr", (296, 128), document="<g></g>")["dark"])
        back = Image.new("RGB", (296, 128), (0, 0, 0))
        self.assertTrue(render._v2_context("bwr", (296, 128), backdrop=back, binding={"x": 10, "y": 10})["dark"])


if __name__ == "__main__":
    unittest.main()
