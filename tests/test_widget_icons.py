"""Every icon a widget can draw (defaults, lookup tables, literals) exists in the built-in set widgets/icons.json."""
from __future__ import annotations

import json
import re
import unittest
from pathlib import Path

DIR = Path(__file__).resolve().parents[1] / "custom_components" / "dratek_eink" / "frontend" / "widgets"
NAME = re.compile(r"^[a-z0-9]+(-[a-z0-9]+)+$")


class WidgetIcons(unittest.TestCase):
    def test_all_widget_icons_exist(self):
        icons = json.loads((DIR / "icons.json").read_text(encoding="utf-8"))
        self.assertGreaterEqual(len(icons), 150)
        used: set[str] = set()
        for file in DIR.glob("*.json"):
            if file.name in ("icons.json", "index.json"):
                continue
            spec = json.loads(file.read_text(encoding="utf-8"))
            for definition in (spec.get("props") or {}).values():
                if definition.get("type") == "icon":
                    used.add(str(definition.get("default")))
            text = json.dumps(spec, ensure_ascii=False)
            for table in re.findall(r"lookup\([^,]+, '([^']*)', '[^']*'\)", text):
                for pair in table.split(";"):
                    value = pair.split("=")[-1]
                    if NAME.match(value) and ("weather-" in table or "shield" in table or "lock" in table):
                        used.add(value)
            for match in re.finditer(r"\"name\": \"[^\"]*'([a-z0-9-]+)'[^\"]*\"", text):
                used.add(match.group(1))
            for match in re.finditer(r"[?:] '([a-z]+-[a-z0-9-]+)'", text):
                used.add(match.group(1))
        missing = sorted(name for name in used if NAME.match(name) and name not in icons)
        self.assertEqual(missing, [])
        self.assertGreater(len(used), 20)


if __name__ == "__main__":
    unittest.main()
