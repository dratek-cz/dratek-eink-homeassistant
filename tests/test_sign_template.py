"""The "Cedule" sign rendering and its successor, the v2 "label" template.

templates/sign.js is gone (id "sign" is aliased to "v2_label"), but the sign block
in the SVG renderer, the option-default rule and the manual-only settings page it
introduced are still used. What can silently break them is pinned here: a declared
option default must reach the drawing (a board that arrives blank until its one
setting is found reads as broken), and the glyph has to be fetched even though its
name is typed by the user rather than written into a template file.
"""

from __future__ import annotations

from pathlib import Path
import re
import unittest


ROOT = Path(__file__).resolve().parents[1]
PANEL = ROOT / "custom_components" / "dratek_eink" / "frontend" / "panel"
TEMPLATES = PANEL / "templates"


class SignReplacedByLabelTests(unittest.TestCase):
    """The department sign (templates/sign.js) was replaced by the v2 "label" template.

    Saved displays and drafts that still carry the id "sign" are migrated on
    load (templates/aliases.js), so the old tile can be gone without breaking them.
    """

    def setUp(self) -> None:
        self.aliases = (TEMPLATES / "aliases.js").read_text(encoding="utf-8")
        self.label = (PANEL / "templates-v2" / "label.js").read_text(encoding="utf-8")
        self.v2_index = (PANEL / "templates-v2" / "index.js").read_text(encoding="utf-8")

    def test_the_old_sign_template_file_is_gone_and_aliased(self) -> None:
        self.assertFalse((TEMPLATES / "sign.js").exists())
        self.assertIn('sign: { to: "v2_label", vars: { 0: 0, 1: 1, 2: 3 }, options: {} },', self.aliases)

    def test_the_successor_is_registered_and_needs_no_integration(self) -> None:
        self.assertIn('import * as label from "./label.js";', self.v2_index)
        self.assertIn('id: "v2_label"', self.label)
        self.assertIn("manualOnly: true", self.label)
        self.assertIn("integrations: []", self.label)

    def test_the_default_glyph_is_one_the_offline_harness_has(self) -> None:
        # Any MDI name works in Home Assistant, but the default must also draw in
        # the test harness, whose icon set is the curated one built from these files.
        default = re.search(r'icon:\s*v\(0,\s*"([a-z0-9-]+)"\)', self.label)
        if default is None:
            self.skipTest("the label template names its glyph elsewhere")
        paths = (ROOT / "tests" / "vendor" / "mdi" / "paths.js").read_text(encoding="utf-8")
        self.assertIn(f'"{default.group(1)}"', paths)


class SignOptionDefaultTests(unittest.TestCase):
    """A declared default has to reach both the reading and the checkbox."""

    def setUp(self) -> None:
        self.devices = (PANEL / "panel-devices.mixin.js").read_text(encoding="utf-8")

    def test_the_state_falls_back_to_the_declared_default(self) -> None:
        self.assertIn("_templateOptionDefault(template, option) {", self.devices)
        self.assertIn("if (!entity) return this._templateOptionDefault(template, option);", self.devices)
        self.assertIn("return spec?.[3] === true;", self.devices)

    def test_an_option_without_a_default_is_unchanged(self) -> None:
        # price:sale must keep starting off - it means "a promotion is running".
        price = (TEMPLATES / "price.js").read_text(encoding="utf-8")
        option = re.search(r'options:\s*\[\[(.*?)\]\]', price, re.S)
        self.assertIsNotNone(option)
        self.assertNotIn("true", option.group(1))


class SignBlockTests(unittest.TestCase):
    def setUp(self) -> None:
        self.svg = (PANEL / "panel-template-svg.mixin.js").read_text(encoding="utf-8")

    def test_the_row_is_dispatched(self) -> None:
        self.assertIn("if (row.sign) return this._blockSign(row, box);", self.svg)
        self.assertIn("_blockSign(row, box) {", self.svg)

    def test_the_glyph_is_fetched_even_though_the_user_names_it(self) -> None:
        # Every other row names its icon in a template file, so the warm-up sees
        # it. This one does not exist until someone types it into the settings.
        self.assertIn(
            "if (row.sign?.icon && !WEATHER_ICON_TO_CONDITION.has(row.sign.icon)) names.add(row.sign.icon);",
            self.svg,
        )

    def test_the_plate_follows_the_panel_s_own_inks(self) -> None:
        block = self.svg[self.svg.index("_blockSign(row, box) {"):]
        block = block[: block.index("\n  },")]
        # The plate ink is its own function: _templateInk would turn a yellow
        # plate red on a three-colour panel, which is right for a thin graphic
        # detail and wrong for an area the size of half the sign.
        self.assertIn("this._signPlateInk(sign.plate)", block)
        ink = self.svg[self.svg.index("_signPlateInk(plate) {"):]
        ink = ink[: ink.index("\n  },")]
        self.assertIn("this._displaySupportsYellow?.() ? YELLOW : BLACK", ink)
        # "white" is bare paper, not a fifth pigment.
        self.assertIn('if (choice === "white" || choice === "none") return "";', ink)

    def test_the_name_takes_the_board_when_the_plate_is_off(self) -> None:
        block = self.svg[self.svg.index("_blockSign(row, box) {"):]
        block = block[: block.index("\n  },")]
        # Two different type sizes, not one size with a gap where the icon was.
        self.assertIn("box.h * (withIcon ? 0.42 : 0.56)", block)
        self.assertIn("textWidth = Math.max(1, w - plate);", block)


class SignTranslationTests(unittest.TestCase):
    """The panel is authored in Czech and translated at runtime."""

    def setUp(self) -> None:
        self.i18n = (PANEL / "panel-i18n.mixin.js").read_text(encoding="utf-8")

    def test_the_catalog_title_and_switch_are_translated(self) -> None:
        for czech in ("Cedule s ikonou", "Zobrazit ikonu", "Nákupní oddělení"):
            with self.subTest(czech=czech):
                self.assertIn(f'"{czech}":', self.i18n)


class SignLayoutTests(unittest.TestCase):
    """Edge to edge, wrapped by word, in whichever colour the user picked."""

    def setUp(self) -> None:
        self.svg = (PANEL / "panel-template-svg.mixin.js").read_text(encoding="utf-8")

    def test_the_board_owns_the_whole_panel(self) -> None:
        # The stacked layout insets every row by ~3.5% of the panel. On a sign
        # that is a white margin around a coloured plate, which reads as a badly
        # cut sticker; pixelPerfect is the existing escape hatch for a block
        # that owns its own page.
        self.assertIn("rows[0]?.sign", self.svg)
        block = self.svg[self.svg.index("_blockSign(row, box) {"):]
        block = block[: block.index("\n  },")]
        # …and it bleeds like a band, so a slot layout cannot re-inset it.
        self.assertIn("const x = box.fullX === undefined ? box.x : box.fullX;", block)
        self.assertIn("const w = box.fullW === undefined ? box.w : box.fullW;", block)

    def test_there_is_no_frame(self) -> None:
        block = self.svg[self.svg.index("_blockSign(row, box) {"):]
        block = block[: block.index("\n  },")]
        self.assertNotIn("stroke=", block)

    def test_the_name_wraps_between_words(self) -> None:
        self.assertIn("_signTextLines(text, maxWidth, maxHeight, ceiling, bold) {", self.svg)
        wrap = self.svg[self.svg.index("_signTextLines(text, maxWidth, maxHeight, ceiling, bold) {"):]
        wrap = wrap[: wrap.index("\n  },")]
        # Split on whitespace, then fill greedily - never mid-word, which is
        # what _svgText's own ellipsis clip does.
        self.assertIn(".split(/\\s+/)", wrap)
        self.assertIn("this._svgTextWidth(candidate, size, bold) > maxWidth", wrap)
        # Shrinking is the fallback, not the first move.
        self.assertIn("size -= 1", wrap)

    def test_the_glyph_contrasts_with_whatever_plate_was_picked(self) -> None:
        block = self.svg[self.svg.index("_blockSign(row, box) {"):]
        block = block[: block.index("\n  },")]
        # White on black or red, black on yellow or on bare paper. Anything else
        # is a glyph the panel prints as a smudge.
        self.assertIn('const glyphInk = plateInk && plateInk !== YELLOW ? "#ffffff" : BLACK;', block)


class SignSettingsUiTests(unittest.TestCase):
    """Two fields and a swatch row, not a wall of entity pickers."""

    def setUp(self) -> None:
        self.devices = (PANEL / "panel-devices.mixin.js").read_text(encoding="utf-8")
        self.inspector = (PANEL / "panel-inspector.mixin.js").read_text(encoding="utf-8")
        self.label = (PANEL / "templates-v2" / "label.js").read_text(encoding="utf-8")

    def test_the_icon_slot_offers_the_designer_s_own_gallery(self) -> None:
        # One list for both, so a sign built in the settings dialog and one built
        # by dropping an icon element in the designer can be made to match.
        self.assertIn("const TEMPLATE_ICON_CHOICES = [", self.devices)
        self.assertIn("const iconNames = TEMPLATE_ICON_CHOICES;", self.devices)
        self.assertIn("_renderTemplateIconChoices(bindingKey, current) {", self.devices)
        self.assertIn('data-template-icon-choice=', self.devices)

    def test_a_gallery_pick_is_stored_like_a_typed_one(self) -> None:
        self.assertIn("this._displayTemplateBindings[bindingKey] = `literal:${icon}`;", self.inspector)

    def test_the_colour_slot_offers_every_ink_and_nothing_else(self) -> None:
        self.assertIn("const TEMPLATE_PLATE_CHOICES = [", self.devices)
        for value in ("yellow", "red", "black", "white"):
            with self.subTest(ink=value):
                self.assertIn(f'["{value}"', self.devices)

    def test_a_template_that_binds_nothing_hides_the_entity_pickers(self) -> None:
        self.assertIn("manualOnly: true", self.label)
        # (the settings page moved to panel-template-settings.mixin.js)
        settings = (PANEL / "panel-template-settings.mixin.js").read_text(encoding="utf-8")
        self.assertIn("const manualOnly = isIcon || isPlate || !!template?.manualOnly;", settings)
        self.assertIn('const picker = manualOnly ? "" : `<ha-selector data-template-entity-picker=', settings)


class StaticDesignAutomationTests(unittest.TestCase):
    """A design with nothing bound must not leave the old automation running."""

    def setUp(self) -> None:
        self.devices = (PANEL / "panel-devices.mixin.js").read_text(encoding="utf-8")

    def test_sending_a_static_design_clears_the_automation(self) -> None:
        # The stale automation still holds the previous design's artwork, so the
        # next state change repaints the display with it - a sign sent over a
        # weather panel turned back into the weather panel.
        self.assertIn("if (!payload.automation) {", self.devices)
        self.assertIn(
            'await this._hass.callWS({ type: "dratek_eink/automations/delete", address: device.address });',
            self.devices,
        )


if __name__ == "__main__":
    unittest.main()
