"""Writes virtual-displays.json for the panel harness from the real virtual_displays.py.

The harness mock answers dratek_eink/virtual_displays/* and the scan with this
data, so the panel is tested against exactly what the backend would return.
Needs no Home Assistant: only const.py, discovery.py and virtual_displays.py are loaded.
"""
import importlib.util
import json
import os
import sys
import types

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "custom_components", "dratek_eink"))
package = types.ModuleType("dratek_eink")
package.__path__ = [ROOT]
sys.modules["dratek_eink"] = package
for name in ("const", "palettes", "discovery", "virtual_displays"):
    spec = importlib.util.spec_from_file_location(f"dratek_eink.{name}", os.path.join(ROOT, f"{name}.py"))
    module = importlib.util.module_from_spec(spec)
    sys.modules[f"dratek_eink.{name}"] = module
    spec.loader.exec_module(module)
vd = sys.modules["dratek_eink.virtual_displays"]
catalog = [
    {key: entry[key] for key in ("address", "default_name", "model", "width", "height", "palette", "sdk_type", "scenario", "scenario_label", "scenario_note")}
    for entry in vd.catalog_entries()
]
out = os.path.join(os.path.dirname(__file__), "virtual-displays.json")
with open(out, "w", encoding="utf-8") as handle:
    json.dump({"devices": vd.build_virtual_displays(0), "catalog": catalog}, handle, ensure_ascii=False, indent=1)
print("wrote", out, len(catalog))
