"""The Wi-Fi template has to hand over a network name and a password.

Three separate failures shared the same page:

1. The four-colour theme painted a yellow plate behind the QR symbol. A scanner
   reads the code by thresholding the image, so the one thing it needs is a
   clean quiet zone - and on a three-colour panel that plate fell back to red.
2. The network name and the password shared one row, side by side, so anything
   past about a dozen characters lost its end to an ellipsis. A Wi-Fi password
   with its end cut off is not a shorter password, it is the wrong one.
3. On a landscape tag neither value appeared at all: they were squeezed into a
   15px footer strip beside a code that left most of the panel empty.
"""

from __future__ import annotations

import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
COMPONENT = ROOT / "custom_components" / "dratek_eink"
PANEL = COMPONENT / "frontend" / "panel"
TEMPLATE = PANEL / "templates-v2" / "wifi.js"
SVG = PANEL / "panel-template-svg.mixin.js"


class QrCodeHasNoFrameTests(unittest.TestCase):
    def setUp(self) -> None:
        self.svg = SVG.read_text(encoding="utf-8")

    def test_the_theme_no_longer_paints_the_code(self) -> None:
        self.assertNotIn('row.qr.accent = "yellow"', self.svg)

    def test_the_block_draws_only_a_quiet_zone_and_the_modules(self) -> None:
        block = self.svg[self.svg.index("_blockQr(row, box) {"):]
        block = block[: block.index("\n  },")]
        self.assertNotIn("YELLOW", block)
        self.assertNotIn("frame", block.replace("frameX", "").replace("frameY", "").replace("frameSize", ""))
        # White quiet zone, black modules, nothing else.
        self.assertIn('fill="#ffffff"', block)
        self.assertIn('fill="${BLACK}" shape-rendering="crispEdges"', block)


class CredentialsAreOnThePageTests(unittest.TestCase):
    def setUp(self) -> None:
        self.template = TEMPLATE.read_text(encoding="utf-8")

    def test_every_shape_shows_both_values(self) -> None:
        # The v2 template draws the code and two fields on every shape: the
        # landscape tag puts them side by side in one branch, every other shape
        # stacks them under the code in the other.
        for label, value in (("SÍŤ", "ssid"), ("HESLO", "pass")):
            self.assertEqual(2, len(re.findall(rf'"{label}", {value},', self.template)), label)
        wide = self.template[self.template.index('c.shape === "wide"'):self.template.index("} else {")]
        self.assertIn("drawQr(left)", wide)
        self.assertIn("rows(right, [1, 1], g)", wide)

    def test_each_value_gets_a_line_of_its_own(self) -> None:
        # Side by side, a name and a password share the width and both lose
        # their ends. One field per value, each with its own row, is the point.
        self.assertEqual(4, len(re.findall(r"\bfield\(\w+(?:\[\d\])?, ", self.template)))
        self.assertNotIn("split:", self.template)

    def test_a_value_is_shrunk_and_wrapped_before_it_could_be_cut(self) -> None:
        # A password with its end cut off is the wrong password: the field wraps
        # to two lines and steps the font down until the widest line fits.
        self.assertIn("c.wrap(value || \"–\", size, rect.w, 2)", self.template)
        self.assertIn("widest <= rect.w", self.template)
        self.assertIn("maxW: rect.w", self.template)


class StatClampTests(unittest.TestCase):
    """_blockStat keeps a too-long value inside its box."""

    def setUp(self) -> None:
        self.svg = SVG.read_text(encoding="utf-8")

    def test_a_value_that_does_not_fit_is_centred_and_clamped_to_the_box(self) -> None:
        self.assertIn("const clamped = span(fontSize) > room + 0.5;", self.svg)
        self.assertIn('anchor: clamped ? "middle" : "start"', self.svg)
        self.assertIn("...(clamped ? { maxWidth: box.w, minSize: 8.5 } : {})", self.svg)

    def test_a_clamped_value_shrinks_before_it_is_cut(self) -> None:
        # 8.5, not the builder's default 10: for a password, smaller-but-whole
        # beats bigger-with-the-end-missing.
        clamp_block = self.svg[self.svg.index("const clamped = span(fontSize)"):]
        clamp_block = clamp_block[: clamp_block.index("}));")]
        self.assertIn("minSize: 8.5", clamp_block)


if __name__ == "__main__":
    unittest.main()
