"""The meteoradar websocket command bounds its render sizes (audit B-08).

voluptuous is not installed outside Home Assistant, so the schema is built with
a recording stand-in and the bounds are read from it.
"""

from __future__ import annotations

import sys
import types
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from audit_helpers import COMPONENT, load_assigns  # noqa: E402


def _fake_vol():
    fake = types.SimpleNamespace()
    fake.All = lambda *items: ("All", items)
    fake.Range = lambda **kwargs: ("Range", kwargs)
    return fake


class RenderSizeTests(unittest.TestCase):
    def test_size_validator_has_a_sane_range(self):
        scope = load_assigns("ws_meteoradar.py", ["MAX_RENDER_SIDE", "_SIZE"], {"vol": _fake_vol()})
        kind, items = scope["_SIZE"]
        self.assertEqual("All", kind)
        bounds = dict(next(item[1] for item in items if isinstance(item, tuple) and item[0] == "Range"))
        self.assertGreaterEqual(bounds["min"], 1)
        self.assertEqual(scope["MAX_RENDER_SIDE"], bounds["max"])
        self.assertLessEqual(bounds["max"], 8192)

    def test_every_size_field_uses_it(self):
        source = (COMPONENT / "ws_meteoradar.py").read_text(encoding="utf-8")
        for field in ('"width"', '"height"', 'Optional("sidebar_width")', 'Optional("sidebar_height")'):
            line = next(line for line in source.splitlines() if field in line and ":" in line)
            self.assertTrue(line.rstrip().endswith("_SIZE,"), line)


if __name__ == "__main__":
    unittest.main()
