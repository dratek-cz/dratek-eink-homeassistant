"""Guards the manifest rules that hassfest enforces in the HACS validation run."""

from __future__ import annotations

import json
from pathlib import Path
import re
import unittest


COMPONENT = Path(__file__).resolve().parents[1] / "custom_components" / "dratek_eink"
MANIFEST = json.loads((COMPONENT / "manifest.json").read_text(encoding="utf-8"))

# Packages shipped (and pinned) by Home Assistant itself. hassfest rejects them
# in the requirements of a custom integration.
CORE_PACKAGES = {"pillow", "zeroconf", "pyserial", "aiohttp", "voluptuous", "pyyaml", "cryptography", "numpy"}


def _package_name(requirement: str) -> str:
    return re.split(r"[<>=!~\[ ;]", requirement, maxsplit=1)[0].strip().lower()


class ManifestTests(unittest.TestCase):
    def test_requirements_do_not_repeat_home_assistant_dependencies(self):
        listed = {_package_name(item) for item in MANIFEST.get("requirements", [])}
        self.assertEqual(listed & CORE_PACKAGES, set())

    def test_imported_core_components_are_declared(self):
        declared = set(MANIFEST.get("dependencies", [])) | set(MANIFEST.get("after_dependencies", []))
        declared.add(MANIFEST["domain"])
        # Platforms of this integration and keys hassfest already treats as
        # declared (discovery matchers).
        declared |= {key for key in ("zeroconf", "bluetooth", "ssdp", "dhcp", "usb") if key in MANIFEST}
        used = set()
        for path in COMPONENT.rglob("*.py"):
            used |= set(re.findall(r"homeassistant\.components\.([a-z_]+)", path.read_text(encoding="utf-8")))
        # Platform modules and helpers of the integration's own domain are fine.
        used.discard(MANIFEST["domain"])
        # Entity platforms need no dependency entry.
        platforms = {"sensor", "binary_sensor", "camera"}
        missing = sorted(used - declared - platforms)
        self.assertEqual(missing, [])


if __name__ == "__main__":
    unittest.main()
