"""Switching the designer between wide and narrow must not stretch the elements.

Reported from a customer's portrait template: the selection handles of a QR
code were a thin tall strip beside the code itself, and everything else on the
canvas was just as far off. Elements are stored as percentages of the canvas,
and the viewport switch changed the canvas without touching them, so a box that
was 47x41 px on the wide 296x128 panel became 20x95 px on the narrow 128x296 one.
"""

from __future__ import annotations

import json
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest


ROOT = Path(__file__).resolve().parents[1]
PANEL = ROOT / "custom_components" / "dratek_eink" / "frontend" / "panel"

_SCRIPT = """
import { devicesMixin } from %(devices)s;
const qr = { id: "qr", type: "qr", x: 30, y: 20, w: 16, h: 36, fontSize: 18, strokeWidth: 3 };
const wide = { id: "bar", type: "barcode", x: 5, y: 70, w: 90, h: 20 };
const panel = { ...devicesMixin, _templateEditorElements: [qr, wide] };
const px = (element, size) => [element.w / 100 * size.width, element.h / 100 * size.height];
panel._reflowTemplateEditorElements("wide", "narrow");
const narrow = { width: 128, height: 296 };
const [first, second] = panel._templateEditorElements;
const out = {
  qr: px(first, narrow), qrCentre: [first.x + first.w / 2, first.y + first.h / 2],
  bar: px(second, narrow), barBox: [second.x, second.y, second.w, second.h],
  fontSize: first.fontSize,
};
const before = JSON.stringify(panel._templateEditorElements);
panel._reflowTemplateEditorElements("narrow", "narrow");
out.sameViewportUnchanged = JSON.stringify(panel._templateEditorElements) === before;
panel._reflowTemplateEditorElements("narrow", "wide");
out.roundTrip = px(panel._templateEditorElements[0], { width: 296, height: 128 });
console.log(JSON.stringify(out));
"""


_TURN_SCRIPT = """
import { devicesMixin } from %(devices)s;
// The template was first saved as a landscape design (design_orientation) and
// has since been switched to portrait in the designer.
const template = { id: "user-template-a", user_created: true, design_orientation: "landscape", orientation: "landscape", designer_viewport: "wide" };
const panel = {
  ...devicesMixin,
  _selectedDisplayTemplateId: "user-template-a",
  _selectedTemplateCanvasSlot: "primary",
  _templateDesignerViewport: "narrow",
  _templateEditorStates: {},
};
const out = {
  editorNarrowOnPortraitSurface: panel._userTemplateQuarterTurn(template, "portrait"),
  editorNarrowOnLandscapeDisplay: panel._userTemplateQuarterTurn(template, "landscape"),
};
panel._templateDesignerViewport = "wide";
out.editorWideOnLandscapeSurface = panel._userTemplateQuarterTurn(template, "landscape");
// A template that is not the one open in the editor follows its own stored viewport.
const other = { id: "user-template-b", user_created: true, design_orientation: "landscape", designer_viewport: "narrow" };
out.otherNarrowOnPortrait = panel._userTemplateQuarterTurn(other, "portrait");
out.otherNarrowOnLandscape = panel._userTemplateQuarterTurn(other, "landscape");
console.log(JSON.stringify(out));
"""


@unittest.skipUnless(shutil.which("node"), "node is required")
class DesignerViewportReflowTests(unittest.TestCase):
    def test_elements_keep_their_pixel_shape_when_the_canvas_turns(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            script = Path(tmp) / "run.mjs"
            script.write_text(
                _SCRIPT % {"devices": json.dumps((PANEL / "panel-devices.mixin.js").as_uri())},
                encoding="utf-8",
            )
            out = subprocess.run(
                ["node", str(script)], capture_output=True, text=True, check=True, timeout=30
            ).stdout
        result = json.loads(out.strip().splitlines()[-1])
        # 16% x 36% of 296x128 is 47.4 x 46.1 px and stays that on 128x296.
        self.assertAlmostEqual(47.36, result["qr"][0], delta=0.5)
        self.assertAlmostEqual(46.08, result["qr"][1], delta=0.5)
        # The centre stays where it was, relative to the canvas.
        self.assertAlmostEqual(38.0, result["qrCentre"][0], delta=0.1)
        self.assertAlmostEqual(38.0, result["qrCentre"][1], delta=0.1)
        # An element wider than the narrow canvas shrinks, keeping its aspect.
        self.assertLessEqual(result["bar"][0], 128.01)
        self.assertAlmostEqual((90 / 100 * 296) / (20 / 100 * 128), result["bar"][0] / result["bar"][1], delta=0.05)
        self.assertGreaterEqual(result["barBox"][0], 0)
        self.assertLessEqual(result["barBox"][0] + result["barBox"][2], 100.01)
        self.assertEqual(18, result["fontSize"])
        self.assertTrue(result["sameViewportUnchanged"])
        # And back again, the QR code is the size it was.
        self.assertAlmostEqual(47.36, result["roundTrip"][0], delta=0.6)
        self.assertAlmostEqual(46.08, result["roundTrip"][1], delta=0.6)

    def test_the_canvas_is_not_turned_on_top_of_the_viewport_it_was_authored_in(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            script = Path(tmp) / "run.mjs"
            script.write_text(
                _TURN_SCRIPT % {"devices": json.dumps((PANEL / "panel-devices.mixin.js").as_uri())},
                encoding="utf-8",
            )
            out = subprocess.run(
                ["node", str(script)], capture_output=True, text=True, check=True, timeout=30
            ).stdout
        result = json.loads(out.strip().splitlines()[-1])
        # Open in the narrow viewport, shown on a portrait surface: no turn. The
        # stored design_orientation said landscape and used to force one.
        self.assertEqual(0, result["editorNarrowOnPortraitSurface"])
        self.assertEqual(0, result["editorWideOnLandscapeSurface"])
        # Showing a portrait-authored design on a landscape display still turns it.
        self.assertNotEqual(0, result["editorNarrowOnLandscapeDisplay"])
        self.assertEqual(0, result["otherNarrowOnPortrait"])
        self.assertNotEqual(0, result["otherNarrowOnLandscape"])

    def test_saving_records_the_orientation_of_the_viewport_the_elements_live_in(self) -> None:
        source = (PANEL / "panel-devices.mixin.js").read_text(encoding="utf-8")
        self.assertIn(
            'design_orientation: viewport === "narrow" || viewport === "large-portrait" ? "portrait" : "landscape",',
            source,
        )

    def test_the_viewport_buttons_reflow_before_the_viewport_changes(self) -> None:
        # The old viewport buttons in panel-inspector.mixin.js were dead code (no
        # element rendered them) and are gone; the editor v3 viewport switch
        # (_e3SetViewport) is the only caller and must keep the same order.
        source = (PANEL / "panel-editor-v3.mixin.js").read_text(encoding="utf-8")
        reflow = source.index("this._reflowTemplateEditorElements?.(")
        switch = source.index("this._templateDesignerViewport = viewport;")
        remember = source.index("this._rememberActiveTemplateEditorState?.();", switch)
        self.assertLess(reflow, switch)
        self.assertLess(switch, remember)


if __name__ == "__main__":
    unittest.main()
