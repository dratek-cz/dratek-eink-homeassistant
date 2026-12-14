"""Wiring checks for the central automatic-write management page."""

from pathlib import Path
import unittest


ROOT = Path(__file__).resolve().parents[1]
COMPONENT = ROOT / "custom_components" / "dratek_eink"
FRONTEND = COMPONENT / "frontend"


class AutomationManagementUiTests(unittest.TestCase):
    def test_main_navigation_groups_automations_with_the_queue(self) -> None:
        # The flat tab bar was replaced by sections with a sub-navigation:
        # Displeje, Odesílání (Fronta + Automatické aktualizace), Připojení, Pokročilé.
        source = (FRONTEND / "panel" / "panel-navigation.mixin.js").read_text(
            encoding="utf-8"
        )
        sections = source[source.index("NAV_SECTIONS = ["):source.index("export const SUB_NAV")]
        positions = [
            sections.index('id: "devices"'),
            sections.index('id: "automation"'),
            sections.index('id: "connection"'),
            sections.index('id: "advanced"'),
        ]
        self.assertEqual(positions, sorted(positions))
        self.assertIn('tabs: ["queue", "automations"]', sections)
        sub = source[source.index("export const SUB_NAV"):]
        self.assertLess(sub.index('tab: "queue"'), sub.index('tab: "automations"'))
        self.assertLess(sub.index('tab: "automations"'), sub.index('tab: "gateways"'))

    def test_frontend_calls_list_update_pause_and_delete_commands(self) -> None:
        source = (FRONTEND / "panel" / "panel-automations.mixin.js").read_text(
            encoding="utf-8"
        )
        for command in (
            "dratek_eink/automations/list",
            "dratek_eink/automations/update_enabled",
            "dratek_eink/automations/update_interval",
            "dratek_eink/automations/delete",
        ):
            with self.subTest(command=command):
                self.assertIn(f'"{command}"', source)

    def test_overview_does_not_expose_render_payload_fields(self) -> None:
        source = (COMPONENT / "automation.py").read_text(encoding="utf-8")
        method = source[source.index("    async def async_list_configs("):]
        method = method[:method.index("    async def async_set_refresh_trigger_mode(")]
        self.assertNotIn('"base_image":', method)
        self.assertNotIn('"svg_template":', method)

    def test_image_cycles_are_identified_in_the_automation_overview(self) -> None:
        backend = (COMPONENT / "automation.py").read_text(encoding="utf-8")
        frontend = (FRONTEND / "panel" / "panel-automations.mixin.js").read_text(
            encoding="utf-8"
        )
        self.assertIn('"image_cycle_count":', backend)
        self.assertIn("automation.image_cycle_count", frontend)
        self.assertIn("Obrázky v cyklu", frontend)

    def test_cards_prioritize_preview_interval_delete_and_expandable_entities(self) -> None:
        frontend = (FRONTEND / "panel" / "panel-automations.mixin.js").read_text(
            encoding="utf-8"
        )
        styles = (FRONTEND / "panel" / "panel-studio-theme.js").read_text(
            encoding="utf-8"
        )
        self.assertIn("this._renderDevicePreview(device", frontend)
        self.assertIn('class="auto-thumb"', frontend)
        self.assertIn("this._renderRefreshChips(automation, busy)", frontend)
        self.assertIn('<details class="au-adv">', frontend)
        self.assertIn("Napojené hodnoty", frontend)
        self.assertIn("data-automation-delete", frontend)
        self.assertIn("data-automation-enabled", frontend)
        self.assertIn(".auto-card.is-paused", styles)
        self.assertIn(".auto-card .au-adv", styles)


if __name__ == "__main__":
    unittest.main()
