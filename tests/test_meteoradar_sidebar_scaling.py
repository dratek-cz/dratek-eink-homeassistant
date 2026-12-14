"""Regression tests for the responsive Meteoradar layout in the panel.

The backend sidebar/footer drawing that used to live in render.py
(_draw_radar_sidebar, _draw_radar_footer, radar_sidebar_width) was replaced by
meteoradar_render.py, whose text block and layout are covered by
test_meteoradar_render.py; only the panel-side mirror of the layout is pinned here.
"""

from __future__ import annotations

from pathlib import Path
import unittest


ROOT = Path(__file__).resolve().parents[1]
COMPONENT = ROOT / "custom_components" / "dratek_eink"
SVG_MIXIN = COMPONENT / "frontend" / "panel" / "panel-template-svg.mixin.js"
RADAR_TEMPLATE = COMPONENT / "frontend" / "panel" / "templates" / "radar.js"


class LayoutMirrorTests(unittest.TestCase):
    def setUp(self) -> None:
        self.js = SVG_MIXIN.read_text(encoding="utf-8")

    def test_layout_helper_mirrors_the_backend_layout(self) -> None:
        # Portrait: headline block on top, map below. Landscape: headline left,
        # map right. The numbers are checked against meteoradar_render.radar_layout
        # in test_meteoradar_render.py; here the shape of the helper is pinned.
        self.assertIn("_radarBlockLayout(width, height) {", self.js)
        self.assertIn("if (w < h * 0.9) {", self.js)
        self.assertIn("return { portrait: true, tier, mapW: w, mapH, forecastW: w, forecastH: Math.max(1, h - mapH) };", self.js)
        self.assertIn("return { portrait: false, tier, mapW, mapH: h, forecastW: Math.max(1, w - mapW), forecastH: h };", self.js)

    def test_map_bitmap_fills_its_entire_slot(self) -> None:
        radar_block = self.js[self.js.index("_blockRadarMap(row, box)") :]
        radar_block = radar_block[:radar_block.index("_blockBoardTwoLine")]
        self.assertIn('data-radar-part="map"', radar_block)
        self.assertNotIn('preserveAspectRatio="xMidYMid meet"', radar_block)
        self.assertIn('preserveAspectRatio="none"', radar_block)

    def test_radar_owns_the_exact_full_panel_rectangle(self) -> None:
        template = RADAR_TEMPLATE.read_text(encoding="utf-8")
        self.assertIn("radarMap: true", template)
        self.assertIn("pixelPerfect: true", template)
        self.assertIn("rows[0]?.radarMap", self.js)
        self.assertIn("const box = { x: 0, y: 0, w: width, h: height", self.js)

    def test_palette_and_target_size_reach_the_map_renderer(self) -> None:
        source = (COMPONENT / "render.py").read_text(encoding="utf-8")
        call = source[source.index("radar_img = await async_render_meteoradar(") :][:700]
        self.assertIn("preserve_yellow=preserve_yellow,", call)
        self.assertIn("target_width=width,", call)
        self.assertIn("target_height=height", call)


if __name__ == "__main__":
    unittest.main()
