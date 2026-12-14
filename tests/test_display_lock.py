"""Zámek displeje: displej se nikdy nepřekreslí, dokud není odemčen.

Home Assistant tu není nainstalovaný, proto se moduly nenačítají celé: z každého
se vykonají jen potřebné definice nad zástupnými objekty (jako v audit_helpers).
"""

from __future__ import annotations

import ast
import asyncio
import contextvars
import logging
import re
import sys
import types
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from audit_helpers import COMPONENT, load_method  # noqa: E402
from websocket_sources import websocket_source  # noqa: E402


class FakeStore:
    """Jeden "disk" sdílený mezi instancemi: simuluje restart Home Assistantu."""

    disk: dict = {}

    def __init__(self, hass, version, key):
        self.key = key

    async def async_load(self):
        return FakeStore.disk.get(self.key)

    async def async_save(self, data):
        FakeStore.disk[self.key] = {"locks": dict(data["locks"])} if "locks" in data else data


def _load_lock_module():
    source = (COMPONENT / "display_locks.py").read_text(encoding="utf-8")
    source = "\n".join(
        line for line in source.splitlines()
        if not line.startswith(("from homeassistant", "from .const"))
    )
    scope = {
        "__name__": "display_locks_under_test",
        "Store": FakeStore,
        "HomeAssistant": object,
        "DOMAIN": "dratek_eink",
    }
    exec(compile(source, "display_locks.py", "exec"), scope)
    return scope


LK = _load_lock_module()


def new_hass():
    """Čerstvý hass = restart: prázdná cache, ale stejný FakeStore.disk."""
    return types.SimpleNamespace(data={})


class Connection:
    def __init__(self):
        self.errors = []
        self.results = []

    def send_error(self, msg_id, code, text):
        self.errors.append((msg_id, code, text))

    def send_result(self, msg_id, result):
        self.results.append((msg_id, result))


def run(coro):
    return asyncio.run(coro)


class LockStorageTests(unittest.TestCase):
    def setUp(self):
        FakeStore.disk = {}

    def test_old_data_without_the_record_means_unlocked(self):
        hass = new_hass()
        self.assertFalse(run(LK["async_is_display_locked"](hass, "AA:BB:CC:DD:EE:FF")))
        self.assertEqual({}, run(LK["async_load_display_locks"](hass)))

    def test_junk_in_the_store_is_unlocked_not_a_crash(self):
        for junk in ("text", 5, [1], {"locks": "x"}, {"locks": []}, {"other": 1}):
            FakeStore.disk = {"dratek_eink.display_locks": junk}
            self.assertEqual({}, run(LK["async_load_display_locks"](new_hass())), junk)

    def test_lock_survives_a_restart_and_unlock_is_persistent_too(self):
        hass = new_hass()
        result = run(LK["async_set_display_locks"](hass, ["aa:bb:cc:dd:ee:ff"], True))
        self.assertEqual(["AA:BB:CC:DD:EE:FF"], result["changed"])
        restarted = new_hass()
        self.assertTrue(run(LK["async_is_display_locked"](restarted, "AA:BB:CC:DD:EE:FF")))
        self.assertTrue(run(LK["async_is_display_locked"](restarted, " aa:bb:cc:dd:ee:ff ")))
        run(LK["async_set_display_locks"](restarted, ["AA:BB:CC:DD:EE:FF"], False))
        self.assertFalse(run(LK["async_is_display_locked"](new_hass(), "AA:BB:CC:DD:EE:FF")))

    def test_repeating_a_lock_changes_nothing(self):
        hass = new_hass()
        run(LK["async_set_display_locks"](hass, ["AA:BB:CC:DD:EE:01"], True))
        again = run(LK["async_set_display_locks"](hass, ["AA:BB:CC:DD:EE:01"], True))
        self.assertEqual([], again["changed"])
        none = run(LK["async_set_display_locks"](hass, ["AA:BB:CC:DD:EE:02"], False))
        self.assertEqual([], none["changed"])

    def test_normalizer_dedupes_and_limits(self):
        norm = LK["normalize_lock_addresses"]
        self.assertEqual(["A", "B"], norm([" a ", "A", "", None, "b"]))
        self.assertEqual([], norm("not a list"))
        self.assertEqual(300, len(norm([f"X{i}" for i in range(1000)])))

    def test_locked_subset_keeps_order(self):
        hass = new_hass()
        run(LK["async_set_display_locks"](hass, ["B", "D"], True))
        self.assertEqual(["B", "D"], run(LK["async_locked_addresses"](hass, ["a", "b", "c", "d"])))

    def test_skip_is_announced_once_until_the_lock_changes(self):
        hass = new_hass()
        note = LK["note_lock_skip"]
        self.assertTrue(note(hass, "AA"))
        self.assertFalse(note(hass, "AA"))
        self.assertFalse(note(hass, "aa"))
        run(LK["async_set_display_locks"](hass, ["AA"], True))
        self.assertTrue(note(hass, "AA"))


class RejectTests(unittest.TestCase):
    def setUp(self):
        FakeStore.disk = {}

    def test_locked_display_is_refused_with_display_locked(self):
        hass, conn = new_hass(), Connection()
        run(LK["async_set_display_locks"](hass, ["AA:BB:CC:DD:EE:FF"], True))
        refused = run(LK["async_reject_if_locked"](hass, conn, {"id": 7}, "aa:bb:cc:dd:ee:ff"))
        self.assertTrue(refused)
        self.assertEqual("display_locked", conn.errors[0][1])
        self.assertEqual(7, conn.errors[0][0])

    def test_unlocked_display_passes(self):
        conn = Connection()
        self.assertFalse(run(LK["async_reject_if_locked"](new_hass(), conn, {"id": 1}, "AA")))
        self.assertEqual([], conn.errors)

    def test_override_passes_and_lets_the_queue_through(self):
        hass, conn = new_hass(), Connection()
        run(LK["async_set_display_locks"](hass, ["AA"], True))

        async def go():
            self.assertFalse(LK["LOCK_OVERRIDE"].get())
            refused = await LK["async_reject_if_locked"](hass, conn, {"id": 1, "override_lock": True}, "AA")
            return refused, LK["LOCK_OVERRIDE"].get()

        # každý příkaz běží ve vlastním kontextu (task), jako ve Home Assistantu
        refused, flag = contextvars.copy_context().run(lambda: asyncio.run(go()))
        self.assertFalse(refused)
        self.assertTrue(flag)
        self.assertFalse(LK["LOCK_OVERRIDE"].get(), "příznak nesmí uniknout do dalšího požadavku")

    def test_override_must_be_exactly_true(self):
        hass, conn = new_hass(), Connection()
        run(LK["async_set_display_locks"](hass, ["AA"], True))
        for value in ("true", 1, None):
            self.assertTrue(run(LK["async_reject_if_locked"](hass, conn, {"id": 1, "override_lock": value}, "AA")))


class AutomationTests(unittest.TestCase):
    def setUp(self):
        FakeStore.disk = {}

    def test_the_automatic_refresh_is_not_stopped_by_the_lock(self):
        # The lock protects a display's content against *other* content. The
        # automatic refresh of what is already on it ("entity_update") keeps
        # running, so _async_refresh does not look at the lock at all; the
        # queue is where manual writes are stopped and where entity_update is
        # let through (see test_queue_is_the_last_line_of_defence).
        source = (COMPONENT / "automation.py").read_text(encoding="utf-8")
        start = source.index("    async def _async_refresh(self, address")
        body = source[start:source.index("\n    async def ", start + 10)]
        self.assertNotIn("async_is_display_locked", body)
        self.assertIn('operation="entity_update"', body)
        queue = (COMPONENT / "queue.py").read_text(encoding="utf-8")
        self.assertIn('and operation != "entity_update"', queue)

    def test_a_locked_display_is_announced_once(self):
        hass = new_hass()
        self.assertTrue(LK["note_lock_skip"](hass, "AA"))
        self.assertFalse(LK["note_lock_skip"](hass, "aa"))
        self.assertTrue(LK["note_lock_skip"](hass, "BB"))
        # Unlocking forgets the announcement, so a later lock is logged again.
        run(LK["async_set_display_locks"](hass, ["AA"], True))
        run(LK["async_set_display_locks"](hass, ["AA"], False))
        self.assertTrue(LK["note_lock_skip"](hass, "AA"))


class WebsocketLayerTests(unittest.TestCase):
    SOURCE = websocket_source()

    def _handler(self, name):
        for path in sorted(COMPONENT.glob("ws_*.py")):
            for node in ast.parse(path.read_text(encoding="utf-8")).body:
                if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)) and node.name == name:
                    return node, ast.unparse(node)
        raise AssertionError(name)

    def test_every_send_path_refuses_a_locked_display(self):
        for name in (
            "websocket_send_design", "websocket_commit_design_upload",
            "websocket_send_partial_design", "websocket_send_text", "websocket_send_gateway_design",
        ):
            node, text = self._handler(name)
            self.assertIn("async_reject_if_locked", text, name)
            self.assertIn("override_lock", self.SOURCE)
            decorators = " ".join(ast.unparse(d) for d in node.decorator_list)
            self.assertIn("override_lock", decorators, f"{name}: schéma musí povolit override_lock")

    def test_the_lock_is_checked_before_anything_is_changed(self):
        for name, marker in (
            ("websocket_send_design", "_clear_previous_entity_automation"),
            ("websocket_send_text", "_clear_previous_entity_automation"),
            ("websocket_send_partial_design", "_clear_previous_entity_automation"),
            ("websocket_send_gateway_design", "_clear_previous_entity_automation"),
            ("websocket_commit_design_upload", "uploads.pop"),
        ):
            _node, text = self._handler(name)
            self.assertLess(text.index("async_reject_if_locked"), text.index(marker), name)

    def test_queue_is_the_last_line_of_defence(self):
        source = (COMPONENT / "queue.py").read_text(encoding="utf-8")
        start = source.index("async def async_submit(")
        body = source[start:start + 2500]
        self.assertIn("attempt == 1", body)
        self.assertIn("LOCK_OVERRIDE.get()", body)
        self.assertIn('"error_code": LOCK_ERROR_CODE', body)

    def test_text_service_refuses_a_locked_display(self):
        source = (COMPONENT / "__init__.py").read_text(encoding="utf-8")
        start = source.index("async def handle_send_text")
        body = source[start:start + 1800]
        self.assertIn("async_is_display_locked(hass, address)", body)
        self.assertLess(body.index("async_is_display_locked"), body.index("async_set_config"))

    def test_keep_automation_only_skips_the_clearing_on_request(self):
        _node, text = self._handler("websocket_commit_design_upload")
        self.assertIn("keep_automation", ast.unparse(_node.decorator_list[-1]) + " ".join(ast.unparse(d) for d in _node.decorator_list))
        self.assertIn("keep_automation = bool(msg.get('keep_automation'))", text)
        self.assertIn("if not keep_automation:", text)

    def test_new_commands_are_registered(self):
        registration = (COMPONENT / "websocket.py").read_text(encoding="utf-8")
        for name in ("websocket_set_device_lock", "websocket_get_device_locks", "websocket_broadcast_prepare"):
            self.assertGreaterEqual(registration.count(name), 2, name)

    def test_scan_reports_the_lock(self):
        self.assertIn('device["locked"] = lock_key in display_locks', self.SOURCE)


class FakeQueue:
    def __init__(self, jobs):
        self.jobs = jobs
        self.cancelled = []

    async def async_snapshot(self, include_logs=True):
        return {"jobs": self.jobs}

    def async_cancel_job(self, job_id):
        self.cancelled.append(job_id)
        return True


class DevicesCommandsTests(unittest.TestCase):
    """set_lock a broadcast_prepare: skutečné tělo handleru nad zástupnými objekty."""

    def setUp(self):
        FakeStore.disk = {}
        source = (COMPONENT / "ws_devices.py").read_text(encoding="utf-8")
        tree = ast.parse(source)
        wanted = {"_is_valid_display_address", "_split_addresses", "_real_colour_display", "websocket_set_device_lock",
                  "websocket_get_device_locks", "websocket_broadcast_prepare"}
        body = []
        for node in tree.body:
            if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)) and node.name in wanted:
                node.decorator_list = []
                body.append(node)
            if isinstance(node, ast.Assign) and any(
                isinstance(t, ast.Name) and t.id in ("_ADDRESS_RE", "_VIRTUAL_ADDRESS_RE", "BULK_FEATURES") for t in node.targets
            ):
                body.append(node)
        self.queue = FakeQueue([
            {"id": "j1", "address": "AA:BB:CC:DD:EE:01", "status": "queued"},
            {"id": "j2", "address": "AA:BB:CC:DD:EE:01", "status": "writing"},
            {"id": "j3", "address": "AA:BB:CC:DD:EE:02", "status": "queued"},
            {"id": "j4", "address": "AA:BB:CC:DD:EE:09", "status": "queued"},
        ])
        self.cleared = []
        manager_self = self

        class Manager:
            _configs = {"AA:BB:CC:DD:EE:01": {}, "AA:BB:CC:DD:EE:02": {}}

            async def async_initialize(self):
                pass

            async def async_set_config(self, address, config):
                manager_self.cleared.append(address)

        self.scope = {
            "re": re, "Any": object, "HomeAssistant": object,
            "vol": types.SimpleNamespace(All=lambda *a: None, Length=lambda **k: None),
            "MAX_LOCK_ADDRESSES": 300,
            "normalize_lock_addresses": LK["normalize_lock_addresses"],
            "async_load_display_locks": LK["async_load_display_locks"],
            "async_locked_addresses": LK["async_locked_addresses"],
            "async_set_display_locks": LK["async_set_display_locks"],
            "is_virtual_address": lambda a: str(a).upper().startswith("VR:TU:AL:"),
            "palette_info": lambda sdk: {"palette": "bwrgby" if sdk == 9999 else "bwr"},
            "DISCOVERY_CACHE_KEY": "dratek_eink.discovery_cache",
            "get_transfer_queue": lambda hass: self.queue,
            "get_entity_auto_update_manager": lambda hass: Manager(),
        }
        self.scope["_ADDRESS_LIST"] = None
        exec(compile("from __future__ import annotations\n" + ast.unparse(ast.Module(body=body, type_ignores=[])), "ws_devices", "exec"), self.scope)

    def test_set_lock_and_get_locks(self):
        hass, conn = new_hass(), Connection()
        run(self.scope["websocket_set_device_lock"](hass, conn, {
            "id": 1, "addresses": ["aa:bb:cc:dd:ee:01", "AA:BB:CC:DD:EE:02"], "locked": True}))
        self.assertEqual(["AA:BB:CC:DD:EE:01", "AA:BB:CC:DD:EE:02"], conn.results[0][1]["changed"])
        run(self.scope["websocket_get_device_locks"](hass, conn, {"id": 2}))
        self.assertEqual(2, len(conn.results[1][1]["locks"]))
        run(self.scope["websocket_set_device_lock"](hass, conn, {"id": 3, "address": "AA:BB:CC:DD:EE:01", "locked": False}))
        self.assertEqual(["AA:BB:CC:DD:EE:01"], conn.results[2][1]["changed"])
        self.assertEqual(["AA:BB:CC:DD:EE:02"], list(conn.results[2][1]["locks"]))

    def test_set_lock_rejects_bad_input_without_exceptions(self):
        for msg in ({"id": 1, "locked": True}, {"id": 1, "address": "nonsense", "locked": True},
                    {"id": 1, "addresses": ["AA:BB:CC:DD:EE:01", "x"], "locked": True}):
            conn = Connection()
            run(self.scope["websocket_set_device_lock"](new_hass(), conn, msg))
            self.assertTrue(conn.errors, msg)
        self.assertEqual({}, FakeStore.disk, "chybný požadavek nic neuloží")

    def test_virtual_addresses_are_valid(self):
        valid = self.scope["_is_valid_display_address"]
        self.assertTrue(valid("VR:TU:AL:01"))
        self.assertTrue(valid("AA:BB:CC:DD:EE:FF"))
        self.assertFalse(valid("AA:BB:CC:DD:EE"))
        self.assertFalse(valid("../etc"))

    def test_broadcast_skips_locked_and_invalid_and_cancels_only_accepted_queued(self):
        hass, conn = new_hass(), Connection()
        run(LK["async_set_display_locks"](hass, ["AA:BB:CC:DD:EE:02"], True))
        run(self.scope["websocket_broadcast_prepare"](hass, conn, {
            "id": 5, "cancel_automations": True,
            "addresses": ["AA:BB:CC:DD:EE:01", "aa:bb:cc:dd:ee:02", "bad", "AA:BB:CC:DD:EE:01"]}))
        result = conn.results[0][1]
        self.assertEqual(["AA:BB:CC:DD:EE:01"], result["accepted"])
        self.assertEqual(["AA:BB:CC:DD:EE:02"], result["skipped_locked"])
        self.assertEqual(["BAD"], result["invalid"])
        self.assertEqual(["j1"], self.queue.cancelled, "ne zapisující se, ne zamčený, ne cizí displej")
        self.assertEqual(1, result["cancelled_jobs"])
        self.assertEqual(["AA:BB:CC:DD:EE:01"], self.cleared, "automatika zamčeného displeje zůstává")

    def test_broadcast_accepts_displays_with_content_and_virtual_ones_but_not_real_colour_ones(self):
        hass, conn = new_hass(), Connection()
        hass.data["dratek_eink.discovery_cache"] = {
            "AA:BB:CC:DD:EE:01": {"palette": "bwr", "sent_template_ids": ["weather"], "sdk_type": 1},
            "AA:BB:CC:DD:EE:02": {"palette": "bwrgby"},
            "AA:BB:CC:DD:EE:03": {"sdk_type": 9999},
            "VR:TU:AL:00:00:09": {"palette": "bwrgbyo"},
        }
        run(self.scope["websocket_broadcast_prepare"](hass, conn, {
            "id": 1, "cancel_automations": False,
            "addresses": ["AA:BB:CC:DD:EE:01", "AA:BB:CC:DD:EE:02", "AA:BB:CC:DD:EE:03", "VR:TU:AL:00:00:09", "VR:TU:AL:00:00:01"]}))
        result = conn.results[0][1]
        self.assertEqual(["AA:BB:CC:DD:EE:01", "VR:TU:AL:00:00:09", "VR:TU:AL:00:00:01"], result["accepted"])
        self.assertEqual(["AA:BB:CC:DD:EE:02", "AA:BB:CC:DD:EE:03"], result["skipped_unsupported"])
        self.assertEqual([], result["skipped_locked"])

    def test_broadcast_keeps_automations_unless_asked(self):
        conn = Connection()
        run(self.scope["websocket_broadcast_prepare"](new_hass(), conn, {
            "id": 5, "cancel_automations": False, "addresses": ["AA:BB:CC:DD:EE:01"]}))
        self.assertEqual([], self.cleared)
        self.assertEqual([], conn.results[0][1]["cleared_automations"])

    def test_broadcast_with_only_locked_displays_touches_nothing(self):
        hass, conn = new_hass(), Connection()
        run(LK["async_set_display_locks"](hass, ["AA:BB:CC:DD:EE:01"], True))
        run(self.scope["websocket_broadcast_prepare"](hass, conn, {
            "id": 5, "cancel_automations": True, "addresses": ["AA:BB:CC:DD:EE:01"]}))
        self.assertEqual([], conn.results[0][1]["accepted"])
        self.assertEqual([], self.queue.cancelled)
        self.assertEqual([], self.cleared)


if __name__ == "__main__":
    unittest.main()
