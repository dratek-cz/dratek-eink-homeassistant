"""A send of a template with bound values must leave an enabled automatic update."""

from __future__ import annotations

import ast
import asyncio
from pathlib import Path
import sys
import unittest
import uuid

sys.path.insert(0, str(Path(__file__).resolve().parent))

from websocket_sources import find_top_level_function

ROOT = Path(__file__).resolve().parents[1]
PANEL = ROOT / "custom_components" / "dratek_eink" / "frontend" / "panel"
ADDRESS = "FF:FF:92:85:04:02"


class Manager:
    def __init__(self):
        self.saved = {}
        self.cleared = []

    def _encode_base_image(self, _image):
        return "data:image/png;base64,AAAA"

    async def async_set_config(self, address, config):
        if config is None:
            self.cleared.append(address)
            self.saved.pop(address, None)
        else:
            self.saved[address] = dict(config)


class Hass:
    def __init__(self):
        self.data = {}


def _namespace(manager, project=None):
    funcs = [
        find_top_level_function(name)
        for name in ("_clear_previous_entity_automation", "_install_entity_automation", "_activate_entity_automation")
    ]
    module = ast.Module(body=funcs, type_ignores=[])
    ast.fix_missing_locations(module)

    async def load_project_data(_hass):
        return project or {"device_gateway_preferences": {}}

    ns = {
        "Any": object,
        "HomeAssistant": object,
        "DOMAIN": "dratek_eink",
        "LOCAL_ROUTE_ID": "local",
        "PENDING_AUTOMATIONS_KEY": "pending_entity_automations",
        "uuid": uuid,
        "get_entity_auto_update_manager": lambda _hass: manager,
        "_load_project_data": load_project_data,
    }
    exec(compile(module, "ws_shared.py", "exec"), ns)
    return ns


def _weather(**extra):
    config = {
        "enabled": True,
        "bindings": [{"id": "template-weather-0-teplota", "type": "text", "entity_id": "weather.forecast_domov", "entity_attribute": "temperature"}],
        "template_ids": ["weather"],
        "refresh_interval_seconds": 600,
        "refresh_trigger_mode": "both",
    }
    config.update(extra)
    return config


class AutomaticUpdateAfterSendTests(unittest.TestCase):
    def test_send_with_bindings_creates_enabled_update_after_confirmed_write(self):
        manager = Manager()
        ns = _namespace(manager)
        hass = Hass()

        async def run():
            prepared = await ns["_install_entity_automation"](hass, ADDRESS, _weather(), svg_template="<svg/>")
            self.assertIsNotNone(prepared)
            self.assertEqual({}, manager.saved, "must stay dormant until the write is confirmed")
            self.assertTrue(await ns["_activate_entity_automation"](hass, ADDRESS, prepared))
            return prepared

        asyncio.run(run())
        saved = manager.saved[ADDRESS]
        self.assertTrue(saved["enabled"])
        self.assertEqual(600, saved["refresh_interval_seconds"])
        self.assertEqual("both", saved["refresh_trigger_mode"])
        self.assertEqual(1, len(saved["bindings"]))

    def test_user_interval_and_mode_are_kept(self):
        manager = Manager()
        ns = _namespace(manager)
        hass = Hass()

        async def run():
            prepared = await ns["_install_entity_automation"](
                hass, ADDRESS, _weather(refresh_interval_seconds=1800, refresh_trigger_mode="change_only"))
            await ns["_activate_entity_automation"](hass, ADDRESS, prepared)

        asyncio.run(run())
        self.assertEqual(1800, manager.saved[ADDRESS]["refresh_interval_seconds"])
        self.assertEqual("change_only", manager.saved[ADDRESS]["refresh_trigger_mode"])

    def test_static_template_has_no_automation(self):
        manager = Manager()
        ns = _namespace(manager)
        hass = Hass()
        prepared = asyncio.run(ns["_install_entity_automation"](hass, ADDRESS, None))
        self.assertIsNone(prepared)
        self.assertEqual([ADDRESS], manager.cleared)
        self.assertEqual({}, manager.saved)

    def test_a_newer_send_wins_over_an_older_one(self):
        manager = Manager()
        ns = _namespace(manager)
        hass = Hass()

        async def run():
            old = await ns["_install_entity_automation"](hass, ADDRESS, _weather())
            new = await ns["_install_entity_automation"](hass, ADDRESS, _weather(refresh_interval_seconds=900))
            self.assertFalse(await ns["_activate_entity_automation"](hass, ADDRESS, old))
            self.assertTrue(await ns["_activate_entity_automation"](hass, ADDRESS, new))

        asyncio.run(run())
        self.assertEqual(900, manager.saved[ADDRESS]["refresh_interval_seconds"])

    def test_the_display_lock_does_not_stop_the_record_from_being_made(self):
        for name in ("_install_entity_automation", "_activate_entity_automation"):
            text = ast.unparse(find_top_level_function(name))
            self.assertNotIn("lock", text.lower(), name)

    def test_old_backend_without_keep_automation_still_works(self):
        text = (ROOT / "custom_components" / "dratek_eink" / "ws_sending.py").read_text(encoding="utf-8")
        self.assertIn('vol.Optional("keep_automation", default=False): bool', text)
        # The panel sends the key only when set and retries without it when it is rejected.
        devices = (PANEL / "panel-devices.mixin.js").read_text(encoding="utf-8")
        self.assertIn("withKeep && payload.keep_automation === true", devices)
        self.assertIn("extra keys not allowed", devices)

    def test_cancelling_automations_needs_an_explicit_request(self):
        text = (ROOT / "custom_components" / "dratek_eink" / "ws_devices.py").read_text(encoding="utf-8")
        self.assertIn('vol.Optional("cancel_automations", default=False): bool', text)
        sending = (PANEL / "panel-dratek-send.mixin.js").read_text(encoding="utf-8")
        self.assertIn("cancel_automations: !!cancelAuto", sending)

    def test_panel_refreshes_automations_after_a_send_and_reports_failures(self):
        queue = (PANEL / "panel-queue.mixin.js").read_text(encoding="utf-8")
        self.assertIn("_loadAutomations?.(false)", queue)
        inspector = (PANEL / "panel-inspector.mixin.js").read_text(encoding="utf-8")
        self.assertNotIn("if (!this._automations) this._loadAutomations();", inspector)
        detail = (PANEL / "panel-display-detail.mixin.js").read_text(encoding="utf-8")
        self.assertIn("Odeslání proběhlo, ale automatické aktualizace se nepodařilo zapnout", detail)
        self.assertIn("Zkusit znovu zapnout", detail)


if __name__ == "__main__":
    unittest.main()
