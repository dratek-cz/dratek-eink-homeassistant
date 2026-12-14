"""Automatic refreshes must always send a whole picture and say so when they cannot.

A live block that came back empty (weather forecast of an unavailable entity, a
camera frame that did not arrive) used to be drawn as nothing, so the display got
a template with a blank strip - "only half of the template was sent". These tests
pin the behaviour that replaced it, plus the bookkeeping around interrupted
transfers. Nothing is planted in sys.modules.
"""

from __future__ import annotations

import asyncio
import base64
import importlib.util
import io
import json
import time
import sys
import types
import unittest
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any

from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
from audit_helpers import COMPONENT, load_defs, load_method  # noqa: E402

LOGGER = types.SimpleNamespace(
    warning=lambda *a, **k: None,
    info=lambda *a, **k: None,
    exception=lambda *a, **k: None,
    debug=lambda *a, **k: None,
)
WEEKDAYS = ("PO", "UT", "ST", "CT", "PA", "SO", "NE")
BASE_NS = {"Any": Any, "json": json, "timedelta": timedelta, "_LOGGER": LOGGER}


def _helpers():
    ns = dict(BASE_NS, _current_local_datetime=lambda: datetime(2026, 11, 20, 12), _WEEKDAY_ABBR_CS=WEEKDAYS)
    return load_defs("automation.py", ["_forecast_value_usable", "_placeholder_forecast"], ns)


def _manager(helpers):
    ns = dict(BASE_NS, **helpers)
    manager = types.SimpleNamespace()
    manager._restore_live_values = types.MethodType(
        load_method("automation.py", "EntityAutoUpdateManager", "_restore_live_values", ns), manager
    )
    manager._camera_from_base_image = lambda config, binding: None
    return manager


def _png(size=(10, 10), color=(0, 0, 0)) -> str:
    buffer = io.BytesIO()
    Image.new("RGB", size, color).save(buffer, format="PNG")
    return "data:image/png;base64," + base64.b64encode(buffer.getvalue()).decode()


class ForecastNeverEmptyTests(unittest.TestCase):
    def setUp(self):
        self.helpers = _helpers()
        self.manager = _manager(self.helpers)
        self.binding = {"id": "f", "type": "forecast", "days": 4, "fallback": ""}

    def test_usable_means_a_non_empty_list_of_days(self):
        usable = self.helpers["_forecast_value_usable"]
        self.assertTrue(usable('[{"label":"PO","value":"5"}]'))
        for bad in ("", "[]", "nonsense", None, "{}", "[1,2]"):
            self.assertFalse(usable(bad), bad)

    def test_empty_forecast_without_history_draws_placeholder_days(self):
        values = {"f": "[]"}
        self.manager._restore_live_values("A", {}, [self.binding], values)
        days = json.loads(values["f"])
        self.assertEqual(4, len(days))
        self.assertTrue(all(day["label"] for day in days))

    def test_empty_forecast_keeps_the_last_good_one_even_after_a_restart(self):
        good = json.dumps([{"label": "PO", "condition": "sunny", "value": "7C"}] * 4)
        config: dict = {}
        self.manager._restore_live_values("A", config, [self.binding], {"f": good})
        # same process: remembered in memory
        values = {"f": ""}
        self.manager._restore_live_values("A", config, [self.binding], values)
        self.assertEqual(good, values["f"])
        # new process: only the stored config is left
        fresh = _manager(self.helpers)
        values = {}
        fresh._restore_live_values("A", config, [self.binding], values)
        self.assertEqual(good, values["f"])

    def test_the_stored_fallback_beats_a_placeholder(self):
        fallback = json.dumps([{"label": "ST", "condition": "rainy", "value": "3C"}])
        binding = dict(self.binding, fallback=fallback)
        values = {}
        self.manager._restore_live_values("A", {}, [binding], values)
        self.assertEqual(fallback, values["f"])


class CameraKeepsLastPictureTests(unittest.TestCase):
    def test_missing_frame_reuses_the_previous_one(self):
        manager = _manager(_helpers())
        binding = {"id": "c", "type": "camera"}
        first = _png()
        manager._restore_live_values("A", {}, [binding], {"c": first})
        values = {}
        manager._restore_live_values("A", {}, [binding], values)
        self.assertEqual(first, values["c"])

    def test_a_small_camera_block_is_not_guessed_from_the_stored_image(self):
        method = load_method("automation.py", "EntityAutoUpdateManager", "_camera_from_base_image", dict(BASE_NS))
        decode = lambda value: Image.new("RGB", (100, 100), "white")
        encode = lambda image: "data:image/png;base64,AAAA"
        owner = types.SimpleNamespace(_decode_base_image=decode, _encode_base_image=encode)
        self.assertEqual("data:image/png;base64,AAAA", method(owner, {"base_image": "x"}, {"w": 100, "h": 100}))
        self.assertIsNone(method(owner, {"base_image": "x"}, {"w": 20, "h": 20}))


class RenderSurvivesABrokenLiveBlockTests(unittest.TestCase):
    def test_a_raising_forecast_does_not_abort_the_other_blocks(self):
        helpers = _helpers()
        captured = {}

        async def boom(*_a, **_k):
            raise RuntimeError("weather service down")

        def render(base, svg, clean, bindings, values, *_rest):
            captured.update(values)
            return Image.new("RGB", (4, 4), "white")

        async def run():
            ns = dict(
                helpers,
                _async_forecast_days=boom,
                render_automatic_refresh_image=render,
                _radar_palette_for_sdk=lambda _c: "bw",
                _current_local_datetime=lambda: datetime(2026, 11, 20, 12),
                asyncio=asyncio,
                time=__import__("time"),
                BWRY_CODES=set(),
            )
            owner = types.SimpleNamespace()
            owner.hass = types.SimpleNamespace(
                async_add_executor_job=lambda fn, *a: _done(fn(*a))
            )
            owner._current_binding_values = lambda address, bindings: {"t": "23 C"}
            owner._restore_live_values = types.MethodType(
                load_method("automation.py", "EntityAutoUpdateManager", "_restore_live_values", dict(BASE_NS, **helpers)), owner
            )
            owner._camera_from_base_image = lambda config, binding: None
            method = load_method("automation.py", "EntityAutoUpdateManager", "async_render_preview", ns)
            config = {
                "bindings": [
                    {"id": "t", "type": "text"},
                    {"id": "f", "type": "forecast", "entity_id": "weather.x", "days": 3},
                ]
            }
            return await method(owner, "A", config)

        async def _done(value):
            return value

        image = asyncio.run(run())
        self.assertEqual((4, 4), image.size)
        self.assertEqual("23 C", captured["t"])
        self.assertEqual(3, len(json.loads(captured["f"])))


class UnsentRefreshIsRetriedTests(unittest.TestCase):
    def _manager(self):
        calls = []
        ns = dict(
            BASE_NS,
            UNSENT_RETRY_LIMIT=3,
            UNSENT_RETRY_DELAY_SECONDS=90,
            UNSENT_STREAK_RESET_SECONDS=3600,
            UNSENT_WARNING_INTERVAL_SECONDS=3600,
            time=time,
            callback=lambda f: f,
            async_call_later=lambda hass, delay, action: calls.append(delay),
        )
        manager = types.SimpleNamespace(hass=object(), _schedule_refresh=lambda address: None)
        for name in ("_retry_if_unsent", "_schedule_unsent_refresh", "_cancel_unsent_timer"):
            setattr(
                manager,
                name,
                types.MethodType(load_method("automation.py", "EntityAutoUpdateManager", name, ns), manager),
            )
        manager._unsent_blocked_by_gateway = lambda address: False
        return manager, calls

    def test_skipped_and_failed_results_are_retried_a_bounded_number_of_times(self):
        manager, calls = self._manager()
        for _ in range(4):
            manager._retry_if_unsent("A", {"ok": True, "skipped": True})
        # bounded, with a growing back-off between the attempts
        self.assertEqual([90, 180, 360], calls)

    def test_success_resets_the_counter(self):
        manager, calls = self._manager()
        manager._retry_if_unsent("A", {"ok": False, "error": "x"})
        manager._retry_if_unsent("A", {"ok": True})
        manager._retry_if_unsent("A", {"ok": False})
        self.assertEqual(2, len(calls))
        self.assertEqual(1, manager._unsent_retries["A"]["attempt"])

    def test_nothing_is_scheduled_for_unchanged_or_locked(self):
        manager, calls = self._manager()
        manager._retry_if_unsent("A", {"ok": True, "unchanged": True})
        manager._retry_if_unsent("A", {"ok": True, "locked": True})
        manager._retry_if_unsent("A", None)
        self.assertEqual([], calls)


class RestartLeavesNoWritingJobTests(unittest.TestCase):
    def test_interrupted_jobs_become_failed_with_a_message(self):
        message = "interrupted"
        saved = []

        class Store:
            async def async_load(self):
                return {
                    "jobs": [
                        {"id": "1", "status": "writing", "log": ["Packing"], "operation": "design"},
                        {"id": "2", "status": "queued", "log": [], "operation": "entity_update"},
                        {"id": "3", "status": "succeeded", "log": [], "confirmed": True},
                    ]
                }

        async def run():
            owner = types.SimpleNamespace(
                _loaded=False,
                _load_lock=asyncio.Lock(),
                _history_store=lambda: Store(),
                _jobs=[],
            )

            async def save():
                saved.append(1)

            owner._save_history = save
            ns = dict(
                BASE_NS,
                time=__import__("time"),
                LEGACY_COMPLETION_TIMEOUT_MARKER="never-matches",
                INTERRUPTED_BY_RESTART_ERROR=message,
                HISTORY_LIMIT=100,
            )
            await load_method("queue.py", "TransferQueue", "_ensure_loaded", ns)(owner)
            return owner._jobs

        jobs = asyncio.run(run())
        by_id = {job["id"]: job for job in jobs}
        for key in ("1", "2"):
            self.assertEqual("failed", by_id[key]["status"])
            self.assertEqual(message, by_id[key]["error"])
            self.assertFalse(by_id[key]["confirmed"])
        self.assertEqual("succeeded", by_id["3"]["status"])
        self.assertTrue(saved, "the repaired history must be written back")

    def test_the_constant_exists_in_the_real_module(self):
        load_defs  # noqa: B018 - keep import used
        source = (COMPONENT / "queue.py").read_text(encoding="utf-8")
        self.assertIn("INTERRUPTED_BY_RESTART_ERROR =", source)


class ProgressKeepsWhatWasObservedTests(unittest.TestCase):
    def _module(self):
        spec = importlib.util.spec_from_file_location("tp_under_test", COMPONENT / "transfer_progress.py")
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        return module

    def test_finishing_ok_records_how_many_blocks_were_really_seen(self):
        tp = self._module()
        job = {"progress": {"phase": "blocks", "blocks_done": 12, "blocks_total": 40, "block_size": 244, "bytes_total": 9472}}
        tp.finish_progress(job, True)
        self.assertEqual(40, job["progress"]["blocks_done"])
        self.assertEqual(12, job["progress"]["blocks_acked"])

    def test_a_complete_observation_adds_no_warning_field(self):
        tp = self._module()
        job = {"progress": {"phase": "blocks", "blocks_done": 40, "blocks_total": 40, "block_size": 244, "bytes_total": 9472}}
        tp.finish_progress(job, True)
        self.assertNotIn("blocks_acked", job["progress"])


if __name__ == "__main__":
    unittest.main()
