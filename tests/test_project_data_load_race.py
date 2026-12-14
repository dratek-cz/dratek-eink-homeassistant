"""Concurrent first loads of the project data share one dict (audit B-09)."""

from __future__ import annotations

import asyncio
import sys
import types
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from audit_helpers import load_assigns, load_defs  # noqa: E402


class _Store:
    needs_migration = False

    def __init__(self):
        self.loads = 0

    async def async_load(self):
        self.loads += 1
        await asyncio.sleep(0.01)
        return {"projects": []}


class LoadRaceTests(unittest.TestCase):
    def test_two_callers_get_the_same_object_and_one_disk_read(self):
        store = _Store()

        async def prefs(_hass):
            await asyncio.sleep(0.01)
            return {}

        async def save_prefs(*_args):
            return {}

        consts = load_assigns(
            "ws_shared.py",
            ["PROJECT_DATA_CACHE_KEY", "PROJECT_LOAD_LOCK_KEY", "MIGRATION_SAVE_DELAY"],
        )
        scope = load_defs(
            "ws_shared.py",
            ["_load_project_data", "_load_project_data_locked"],
            {
                **consts,
                "DOMAIN": "dratek_eink",
                "asyncio": asyncio,
                "Any": object,
                "dict": dict,
                "_project_store": lambda _hass: store,
                "normalize_project_data": lambda raw: {
                    "projects": [], "device_gateway_preferences": {}
                },
                "async_load_gateway_preferences": prefs,
                "_save_gateway_preferences": save_prefs,
            },
        )
        hass = types.SimpleNamespace(data={})

        async def run():
            return await asyncio.gather(
                scope["_load_project_data"](hass), scope["_load_project_data"](hass)
            )

        first, second = asyncio.run(run())
        self.assertIs(first, second)
        self.assertEqual(1, store.loads)


if __name__ == "__main__":
    unittest.main()
