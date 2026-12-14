"""Isolated tests for the display-draft storage (no Home Assistant needed).

Run:  python3 -m unittest tests/test_draft_store.py -v

Home Assistant is replaced by stubs (a Store that keeps its "disk" as JSON text,
websocket decorators that return the handler); the integration package is loaded
without running its __init__. Covers: light list shape, load returning full data,
debounced save without data loss (simulated stop), lossless migration of old /
empty / corrupted / very large data, sent_template_config placeholders being
resolved, virtual displays.
"""

from __future__ import annotations

import asyncio
import copy
import importlib
import json
import os
import sys
import tempfile
import types
import unittest
from pathlib import Path

PKG_DIR = Path(__file__).resolve().parents[1] / "custom_components" / "dratek_eink"

# The tests below put stub modules (homeassistant.*, voluptuous) into sys.modules.
# Remember what was there before the first change and put it back afterwards, so
# other test modules that run in the same process (e.g. test_meteoradar_fetch) do
# not pick up half-built stubs.
STORE_KEY = "dratek_eink.projects"
_MISSING = object()
_TOUCHED: dict[str, object] = {}


def _remember(name: str) -> None:
    if name not in _TOUCHED:
        _TOUCHED[name] = sys.modules.get(name, _MISSING)


def tearDownModule() -> None:
    for name in [key for key in sys.modules if key == "dratek_eink" or key.startswith("dratek_eink.")]:
        sys.modules.pop(name, None)
    for name, original in _TOUCHED.items():
        if original is _MISSING:
            sys.modules.pop(name, None)
        else:
            sys.modules[name] = original
    _TOUCHED.clear()


class FakeDisk:
    """Shared by all stores of one fake hass: key -> JSON text, plus write counters."""

    def __init__(self, directory: str) -> None:
        self.directory = directory
        self.files: dict[str, str] = {}
        self.writes: dict[str, int] = {}
        self.pending: dict[str, object] = {}


def _stub(name: str, **attrs) -> types.ModuleType:
    _remember(name)
    module = types.ModuleType(name)
    module.__dict__.update(attrs)
    sys.modules[name] = module
    return module


class FakeHass:
    def __init__(self, disk: FakeDisk) -> None:
        self.disk = disk
        self.data: dict = {}

    async def async_add_executor_job(self, func, *args):
        return func(*args)


def build_package(pkg_dir: Path = PKG_DIR):
    """Load the integration package from pkg_dir with Home Assistant stubbed out."""
    for key in [k for k in sys.modules if k == "dratek_eink" or k.startswith("dratek_eink.")]:
        _remember(key)
        del sys.modules[key]

    class Store:
        def __init__(self, hass, version, key, *args, **kwargs):
            self.hass = hass
            self.version = version
            self.key = key

        @property
        def path(self):
            return os.path.join(self.hass.disk.directory, self.key)

        async def async_load(self):
            text = self.hass.disk.files.get(self.key)
            if text is None:
                return None
            return json.loads(text)["data"]

        def _write(self, data):
            disk = self.hass.disk
            text = json.dumps({"version": self.version, "key": self.key, "data": data})
            disk.files[self.key] = text
            disk.writes[self.key] = disk.writes.get(self.key, 0) + 1
            with open(self.path, "w") as handle:
                handle.write(text)

        async def async_save(self, data):
            self.hass.disk.pending.pop(self.key, None)
            self._write(data)

        def async_delay_save(self, data_func, delay=0):
            self.hass.disk.pending[self.key] = (data_func, delay)

    def passthrough(*_a, **_k):
        return lambda func: func

    ws_api = types.SimpleNamespace(
        require_admin=lambda func: func,
        websocket_command=passthrough,
        async_response=lambda func: func,
        ActiveConnection=object,
    )
    _stub("homeassistant")
    _stub("homeassistant.components", websocket_api=ws_api)
    _stub("homeassistant.core", HomeAssistant=object, callback=lambda func: func)
    _stub("homeassistant.helpers")
    _stub("homeassistant.helpers.storage", Store=Store)
    _stub("voluptuous", Optional=lambda key: key)

    package = types.ModuleType("dratek_eink")
    package.__path__ = [str(pkg_dir)]
    _remember("dratek_eink")
    sys.modules["dratek_eink"] = package

    async def no_preview(*_a, **_k):
        return None

    async def no_previews(*_a, **_k):
        return {}

    _stub("dratek_eink.automation", get_entity_auto_update_manager=lambda hass: None)
    _stub(
        "dratek_eink.display_preview",
        async_display_preview=no_preview,
        async_load_display_previews=no_previews,
    )
    shared = importlib.import_module("dratek_eink.ws_shared")
    projects = importlib.import_module("dratek_eink.ws_projects")
    return shared, projects


class Connection:
    def __init__(self) -> None:
        self.result = None
        self.error = None

    def send_result(self, _id, result):
        self.result = result

    def send_error(self, _id, code, message):
        self.error = (code, message)


def make_image(seed: int, size: int) -> str:
    chunk = f"{seed:04d}ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"
    return "data:image/png;base64," + (chunk * (size // len(chunk) + 1))[:size]


def make_draft(address: str, seed: int = 1, size: int = 100_000, sent_copy: bool = True) -> dict:
    """Draft shaped like the real one: images repeated in library/variants/sent copy."""
    bwr, bwry, source = make_image(seed, size), make_image(seed + 1, size), make_image(seed + 2, size * 4)
    config = {
        "assignments": ["radar"],
        "selected_primary": "radar",
        "bindings": {"a": "sensor.x"},
        "options": {"sale": True},
        "image_library": [
            {"id": "img-1", "name": "x", "source": source, "src": bwr, "variants": {"bwr": bwr, "bwry": bwry}}
        ],
        "custom_image_data": bwr,
        "custom_image_source": source,
        "custom_image_variants": {"bwr": bwr, "bwry": bwry},
    }
    draft = {
        "version": 1,
        "name": "Sablona",
        "device_address": address,
        "orientation": "landscape",
        "width": 296,
        "height": 128,
        "variables": {"v": "1"},
        "objects": [{"type": "text", "text": "ahoj"}],
        "template_config": config,
        "updated_at": 1,
    }
    if sent_copy:
        draft["sent_template_config"] = copy.deepcopy(config)
    return draft


def make_raw_store(count: int = 3, size: int = 100_000, extra: dict | None = None) -> dict:
    drafts = {}
    for index in range(count):
        address = f"AA:BB:CC:DD:EE:{index:02X}"
        drafts[address] = make_draft(address, seed=index * 10, size=size)
    raw = {
        "projects": [],
        "device_drafts": drafts,
        "device_names": {"AA:BB:CC:DD:EE:00": "Kuchyn"},
        "device_gateway_preferences": {},
        "custom_elements": [],
        "user_templates": [],
    }
    raw.update(extra or {})
    return raw


class Env:
    """One fake HA instance on a fake disk, with freshly built integration modules."""

    def __init__(self, test: unittest.TestCase, raw=None, pkg_dir: Path = PKG_DIR, disk=None) -> None:
        if disk is None:
            tmp = tempfile.TemporaryDirectory()
            test.addCleanup(tmp.cleanup)
            disk = FakeDisk(tmp.name)
            if raw is not None:
                disk.files[STORE_KEY] = json.dumps({"version": 1, "key": STORE_KEY, "data": raw})
                with open(os.path.join(tmp.name, STORE_KEY), "w") as handle:
                    handle.write(disk.files[STORE_KEY])
        self.disk = disk
        self.hass = FakeHass(disk)
        self.shared, self.projects = build_package(pkg_dir)

    def call(self, handler, **msg):
        conn = Connection()
        asyncio.run(self._run(handler, conn, msg))
        return conn

    async def _run(self, handler, conn, msg):
        await handler(self.hass, conn, {"id": 1, **msg})

    def fire_delayed(self):
        """Time passes: run the delayed write like the Store timer would."""
        for key, (func, _delay) in list(self.disk.pending.items()):
            del self.disk.pending[key]
            store = self.hass.data["dratek_eink"]["project_store"]
            store._write(func())

    def stop(self):
        """EVENT_HOMEASSISTANT_STOP / unload."""
        asyncio.run(self.shared.async_flush_project_store(self.hass))

    def disk_data(self):
        return json.loads(self.disk.files[STORE_KEY])["data"]


LONG = 2048


def long_strings(value, skip_preview=True):
    found = []
    stack = [value]
    while stack:
        item = stack.pop()
        if isinstance(item, str):
            if len(item) >= LONG:
                found.append(item)
        elif isinstance(item, dict):
            stack.extend(v for k, v in item.items() if not (skip_preview and k == "preview_image"))
        elif isinstance(item, list):
            stack.extend(item)
    return found


class DraftStoreTests(unittest.TestCase):
    def test_list_light_shape_is_safe(self):
        env = Env(self, make_raw_store())
        full = env.call(env.projects.websocket_list_device_drafts).result["drafts"]
        light = env.call(env.projects.websocket_list_device_drafts_light).result["drafts"]
        self.assertEqual(set(full), set(light))
        self.assertGreater(len(json.dumps(full)), 20 * len(json.dumps(light)))
        for address, draft in light.items():
            self.assertTrue(draft["_light"])
            self.assertGreater(draft["_omitted_bytes"], 0)
            self.assertEqual(long_strings(draft), [])
            # same keys + structure the cards read (assignments, bindings, options, ...)
            self.assertEqual(draft["template_config"]["assignments"], ["radar"])
            self.assertEqual(draft["template_config"]["options"], {"sale": True})
            self.assertIn("sent_template_config", draft)
            self.assertEqual(draft["name"], full[address]["name"])
        # the old list command is untouched (full data, no flags)
        self.assertNotIn("_light", next(iter(full.values())))
        # the store itself was not changed by listing
        self.assertEqual(env.disk.writes.get(STORE_KEY, 0), 0)

    def test_small_drafts_are_listed_unchanged(self):
        raw = make_raw_store(count=1, size=100)
        env = Env(self, raw)
        light = env.call(env.projects.websocket_list_device_drafts_light).result["drafts"]
        draft = next(iter(light.values()))
        self.assertNotIn("_light", draft)
        self.assertEqual(draft["template_config"], next(iter(raw["device_drafts"].values()))["template_config"])

    def test_load_returns_full_data(self):
        raw = make_raw_store()
        env = Env(self, raw)
        address = "AA:BB:CC:DD:EE:01"
        draft = env.call(env.projects.websocket_load_device_draft, address=address).result["draft"]
        expected = raw["device_drafts"][address]
        for key in ("template_config", "sent_template_config", "objects", "variables"):
            self.assertEqual(draft[key], expected[key])
        self.assertNotIn("_light", draft)
        self.assertNotIn("_blobs", draft)

    def test_save_is_debounced_and_flushed_on_stop(self):
        env = Env(self, make_raw_store())
        address = "AA:BB:CC:DD:EE:01"
        draft = env.call(env.projects.websocket_load_device_draft, address=address).result["draft"]
        for index in range(5):
            draft = copy.deepcopy(draft)
            draft["name"] = f"edit {index}"
            conn = env.call(env.projects.websocket_save_device_draft, address=address, draft=draft)
            self.assertEqual(conn.result["draft"]["name"], f"edit {index}")
        # nothing written synchronously; one delayed write pending
        self.assertEqual(env.disk.writes.get(STORE_KEY, 0), 0)
        self.assertIn(STORE_KEY, env.disk.pending)
        # simulated stop before the timer fired: no data lost
        env.stop()
        self.assertEqual(env.disk.writes[STORE_KEY], 1)
        self.assertEqual(env.disk.pending, {})
        reloaded = Env(self, disk=env.disk)
        data = asyncio.run(reloaded.shared._load_project_data(reloaded.hass))
        self.assertEqual(data["device_drafts"][address]["name"], "edit 4")
        self.assertEqual(
            data["device_drafts"][address]["sent_template_config"],
            draft["sent_template_config"],
        )
        # other displays untouched
        raw = make_raw_store()
        other = "AA:BB:CC:DD:EE:02"
        self.assertEqual(data["device_drafts"][other]["template_config"], raw["device_drafts"][other]["template_config"])

    def test_delayed_write_via_timer_and_flush_is_idempotent(self):
        env = Env(self, make_raw_store())
        address = "AA:BB:CC:DD:EE:00"
        draft = env.call(env.projects.websocket_load_device_draft, address=address).result["draft"]
        draft["name"] = "later"
        env.call(env.projects.websocket_save_device_draft, address=address, draft=draft)
        env.fire_delayed()
        self.assertEqual(env.disk.writes[STORE_KEY], 1)
        env.stop()  # nothing pending -> no second write
        self.assertEqual(env.disk.writes[STORE_KEY], 1)
        self.assertEqual(env.disk_data()["device_drafts"][address]["name"], "later")

    def test_immediate_save_includes_pending_draft(self):
        env = Env(self, make_raw_store())
        address = "AA:BB:CC:DD:EE:00"
        draft = env.call(env.projects.websocket_load_device_draft, address=address).result["draft"]
        draft["name"] = "pending"
        env.call(env.projects.websocket_save_device_draft, address=address, draft=draft)
        data = asyncio.run(env.shared._load_project_data(env.hass))
        data["device_names"][address] = "Nove jmeno"
        asyncio.run(env.shared._project_store(env.hass).async_save(data))
        self.assertEqual(env.disk.pending, {})
        stored = env.disk_data()
        self.assertEqual(stored["device_names"][address], "Nove jmeno")
        reloaded = Env(self, disk=env.disk)
        again = asyncio.run(reloaded.shared._load_project_data(reloaded.hass))
        self.assertEqual(again["device_drafts"][address]["name"], "pending")

    def test_migration_is_lossless_and_shrinks_the_file(self):
        raw = make_raw_store(count=4)
        env = Env(self, raw)
        original_bytes = len(env.disk.files[STORE_KEY])
        data = asyncio.run(env.shared._load_project_data(env.hass))
        # in-memory form identical to the legacy data
        self.assertEqual(data["device_drafts"], raw["device_drafts"])
        self.assertTrue(os.path.exists(os.path.join(env.disk.directory, STORE_KEY + ".pre-compact")))
        self.assertIn(STORE_KEY, env.disk.pending)
        env.fire_delayed()
        stored = env.disk_data()
        self.assertEqual(stored["storage_format"], 2)
        self.assertLess(len(env.disk.files[STORE_KEY]), original_bytes * 0.6)
        for draft in stored["device_drafts"].values():
            self.assertIn("_blobs", draft)
        # second generation reads the compact form and gets exactly the old data
        reloaded = Env(self, disk=env.disk)
        again = asyncio.run(reloaded.shared._load_project_data(reloaded.hass))
        self.assertEqual(again["device_drafts"], raw["device_drafts"])
        for key in ("device_names", "projects", "custom_elements", "user_templates"):
            self.assertEqual(again[key], data[key])
        self.assertNotIn("storage_format", again)
        # nothing left to migrate -> no new write is scheduled by a plain load
        self.assertEqual(reloaded.disk.pending, {})
        # the pre-compact copy is the byte-identical old file and is not overwritten later
        backup = Path(env.disk.directory, STORE_KEY + ".pre-compact").read_text()
        self.assertEqual(json.loads(backup)["data"], raw)

    def test_migration_edge_cases_keep_data(self):
        weird = {
            "AA:00": {"device_address": "AA:00"},  # empty-ish
            "AA:01": "not a dict",
            "AA:02": {"device_address": "AA:02", "_blobs": "garbage", "template_config": {"x": "@blob:" + "0" * 20 + ".5"}},
            "AA:03": {"device_address": "AA:03", "_blobs": {"@blob:" + "a" * 20 + ".9": "zzz"}, "t": "@blob:" + "b" * 20 + ".9"},
            "AA:04": {"device_address": "AA:04", "t": "@blob:literal text the user typed", "a": make_image(1, 5000), "b": make_image(1, 5000)},
            "AA:05": make_draft("AA:05"),
        }
        raw = make_raw_store(count=0, extra={"device_drafts": weird})
        env = Env(self, raw)
        data = asyncio.run(env.shared._load_project_data(env.hass))
        loaded = data["device_drafts"]
        # whatever the normaliser did before, nothing new is lost: compare against the legacy path
        from dratek_eink.project_storage import normalize_project_data  # noqa: E402

        self.assertEqual(loaded, normalize_project_data(copy.deepcopy(raw))["device_drafts"])
        env.fire_delayed() if env.disk.pending else None
        env.stop()
        reloaded = Env(self, disk=env.disk)
        again = asyncio.run(reloaded.shared._load_project_data(reloaded.hass))
        self.assertEqual(again["device_drafts"], loaded)

    def test_empty_and_corrupted_stores(self):
        for raw in (None, {}, {"device_drafts": None}, {"device_drafts": []}, {"device_drafts": "x"}, {"projects": 5}):
            with self.subTest(raw=raw):
                env = Env(self, raw)
                data = asyncio.run(env.shared._load_project_data(env.hass))
                self.assertIsInstance(data["device_drafts"], dict)
                env.stop()

    def test_very_large_records(self):
        raw = make_raw_store(count=1, size=6_000_000)  # ~ 6 MB x 6 copies, one display
        env = Env(self, raw)
        data = asyncio.run(env.shared._load_project_data(env.hass))
        env.fire_delayed()
        reloaded = Env(self, disk=env.disk)
        again = asyncio.run(reloaded.shared._load_project_data(reloaded.hass))
        self.assertEqual(again["device_drafts"], data["device_drafts"])
        light = env.call(env.projects.websocket_list_device_drafts_light).result["drafts"]
        self.assertLess(len(json.dumps(light)), 5000)

    def test_light_draft_roundtrip_through_save_resolves_placeholders(self):
        raw = make_raw_store()
        env = Env(self, raw)
        address = "AA:BB:CC:DD:EE:01"
        light = env.call(env.projects.websocket_list_device_drafts_light).result["drafts"][address]
        light = copy.deepcopy(light)
        light["name"] = "renamed from a light copy"
        conn = env.call(
            env.projects.websocket_save_device_draft, address=address, draft=light, light_response=True
        )
        self.assertIsNone(conn.error)
        self.assertTrue(conn.result["partial"])
        self.assertLess(len(json.dumps(conn.result)), 2000)
        env.stop()
        reloaded = Env(self, disk=env.disk)
        data = asyncio.run(reloaded.shared._load_project_data(reloaded.hass))
        stored = data["device_drafts"][address]
        expected = raw["device_drafts"][address]
        self.assertEqual(stored["name"], "renamed from a light copy")
        self.assertEqual(stored["template_config"], expected["template_config"])
        self.assertEqual(stored["sent_template_config"], expected["sent_template_config"])
        self.assertNotIn("_light", stored)
        self.assertNotIn("_omitted_bytes", stored)

    def test_unresolvable_placeholder_is_rejected_not_stored(self):
        env = Env(self, make_raw_store())
        address = "AA:BB:CC:DD:EE:01"
        draft = {"name": "x", "template_config": {"custom_image_data": "@blob:" + "f" * 20 + ".777"}}
        conn = env.call(env.projects.websocket_save_device_draft, address=address, draft=draft)
        self.assertEqual(conn.error[0], "draft_placeholder_unresolved")
        data = asyncio.run(env.shared._load_project_data(env.hass))
        self.assertNotEqual(data["device_drafts"][address].get("name"), "x")

    def test_sent_template_config_survives_edit_of_template_config(self):
        """Snapshot must stay the *sent* config after the working config diverges."""
        env = Env(self, make_raw_store())
        address = "AA:BB:CC:DD:EE:00"
        draft = env.call(env.projects.websocket_load_device_draft, address=address).result["draft"]
        sent_before = copy.deepcopy(draft["sent_template_config"])
        draft["template_config"]["custom_image_data"] = make_image(99, 50_000)  # new working image
        draft["template_config"]["image_library"] = []
        env.call(env.projects.websocket_save_device_draft, address=address, draft=draft)
        env.stop()
        reloaded = Env(self, disk=env.disk)
        stored = asyncio.run(reloaded.shared._load_project_data(reloaded.hass))["device_drafts"][address]
        self.assertEqual(stored["sent_template_config"], sent_before)
        self.assertEqual(stored["template_config"]["image_library"], [])
        self.assertEqual(stored["template_config"]["custom_image_data"], draft["template_config"]["custom_image_data"])

    def test_virtual_displays_drafts(self):
        address = "VR:TU:AL:00:00:01"
        raw = make_raw_store(count=1)
        raw["device_drafts"][address] = make_draft(address, seed=77)
        env = Env(self, raw)
        light = env.call(env.projects.websocket_list_device_drafts_light).result["drafts"]
        self.assertIn(address, light)
        self.assertTrue(light[address]["_light"])
        loaded = env.call(env.projects.websocket_load_device_draft, address=address).result["draft"]
        self.assertEqual(loaded["template_config"], raw["device_drafts"][address]["template_config"])
        env.call(env.projects.websocket_save_device_draft, address=address, draft=loaded)
        env.stop()
        reloaded = Env(self, disk=env.disk)
        again = asyncio.run(reloaded.shared._load_project_data(reloaded.hass))
        self.assertEqual(again["device_drafts"][address]["template_config"], raw["device_drafts"][address]["template_config"])

    def test_pure_helpers(self):
        from dratek_eink import draft_store as ds

        draft = make_draft("AA:BB")
        compact = ds.compact_draft(draft)
        self.assertIn("_blobs", compact)
        self.assertEqual(ds.expand_draft(compact), draft)
        self.assertIs(ds.compact_draft(compact), compact)  # idempotent
        small = {"a": "x" * 100, "b": "x" * 100}
        self.assertIs(ds.compact_draft(small), small)
        missing = {"_blobs": {}, "t": "@blob:" + "1" * 20 + ".3"}
        self.assertEqual(ds.expand_draft(missing), missing)


if __name__ == "__main__":
    unittest.main()
