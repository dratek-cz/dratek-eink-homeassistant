"""Widget bindings on an automatic refresh: sources, drawing through the real overlay compositor, limits."""
from __future__ import annotations

import ast
import importlib
import json
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import meteoradar_fakes as F  # noqa: E402
from PIL import Image  # noqa: E402

MODS = F.load_package()
render = MODS.render
svg_render = importlib.import_module("dratek_eink.svg_render")
ROOT = Path(__file__).resolve().parents[1]
AUTOMATION = ROOT / "custom_components" / "dratek_eink" / "automation.py"

STATE = {"sensor.t": {"state": "23.4", "attributes": {"unit_of_measurement": "°C", "friendly_name": "Venku"}, "last_changed": 1795185000.0}}


def binding(widget="big_value", entity="sensor.t", x=10, y=8, w=120, h=60, palette="bwr", **extra):
    slots = {"value": {"entityId": entity}} if entity else {}
    return {"id": "w1", "type": "widget", "widget": widget, "props": {}, "slots": slots, "palette": palette, "lang": "cs", "x": x, "y": y, "w": w, "h": h, "fallback": "{}", **extra}


def binding_sources():
    tree = ast.parse(AUTOMATION.read_text(encoding="utf-8"))
    fn = next(n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name == "_binding_sources")
    ns: dict = {"ALL_ATTRIBUTES_SOURCE": "*", "Any": object}
    exec(compile(ast.Module([fn], []), "automation", "exec"), ns)
    return ns["_binding_sources"]


class WidgetBinding(unittest.TestCase):
    def test_sources_include_slot_entities(self):
        src = binding_sources()(binding())
        self.assertEqual(src, {("sensor.t", "")})
        b = binding()
        b["slots"]["x"] = {"entityId": "sensor.u", "attribute": "temperature"}
        self.assertIn(("sensor.u", "temperature"), binding_sources()(b))

    def test_graphic_binding_and_slot_svg(self):
        self.assertTrue(render._svg_graphic_binding(binding()))
        svg = render._svg_graphic_slot(binding(), json.dumps(STATE))
        self.assertTrue(svg.startswith('<svg x="10" y="8" width="120" height="60"'))
        self.assertIn("23,4", svg)

    def test_unavailable_and_garbage_values_never_raise(self):
        for value in ("not json", "[]", "{}", json.dumps({"sensor.t": {"state": "unavailable"}})):
            svg = render._svg_graphic_slot(binding(), value)
            self.assertIn("<svg", svg)
        self.assertEqual(render._svg_graphic_slot(binding(widget="nope"), "{}").count("Widget?"), 1)

    @unittest.skipUnless(svg_render.render_available(), "resvg missing")
    def test_overlay_draws_inside_box_only_and_in_palette(self):
        for palette, allowed in (("bw", {(0, 0, 0), (255, 255, 255)}), ("bwr", {(0, 0, 0), (255, 255, 255), (220, 20, 12)})):
            layer = render._svg_overlay([binding(palette=palette), binding(widget="ring_gauge", x=140, y=10, w=90, h=90, palette=palette)], {"w1": json.dumps(STATE)}, 296, 128, False, palette=palette)
            self.assertIsNotNone(layer)
            box = layer.getbbox()
            self.assertIsNotNone(box)
            self.assertGreaterEqual(box[0], 10)
            self.assertLessEqual(box[2], 230)
            quant = render.quantize_to_palette(Image.alpha_composite(Image.new("RGBA", layer.size, (255, 255, 255, 255)), layer), palette)
            colors = {c for _n, c in quant.getcolors(100000)}
            self.assertTrue(colors <= allowed, colors)

    @unittest.skipUnless(svg_render.render_available(), "resvg missing")
    def test_many_widgets_stay_fast(self):
        import time
        many = [binding(x=(i % 10) * 28, y=(i // 10) * 12, w=28, h=12) | {"id": f"w{i}"} for i in range(60)]
        start = time.time()
        layer = render._svg_overlay(many, {}, 296, 128, False, palette="bwr")
        self.assertIsNotNone(layer)
        self.assertLess(time.time() - start, 8)


if __name__ == "__main__":
    unittest.main()
