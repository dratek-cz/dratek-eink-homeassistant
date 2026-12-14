"""QR generator: identical to qrcode-generator.js for ASCII input, JS twin (qr.js) identical to the Python one."""
from __future__ import annotations

import importlib
import json
import shutil
import subprocess
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import meteoradar_fakes as F  # noqa: E402

F.load_package()
qr = importlib.import_module("dratek_eink.qr_code")
ROOT = Path(__file__).resolve().parents[1]
ASCII = [["https://dratek.cz", "M"], ["WIFI:T:WPA;S:Domov;P:heslo123;;", "M"], ["A", "L"], ["x" * 120, "M"], ["https://example.com/a/very/long/path?with=query&and=more&stuff=1234567890abcdefghij", "L"], ["BEGIN:VCARD", "Q"], ["1234567890" * 5, "H"]]
UNICODE = [["Příliš žluťoučký kůň", "M"], ["日本語テスト", "L"]]


@unittest.skipUnless(shutil.which("node"), "node missing")
class Qr(unittest.TestCase):
    def test_matches_reference_library(self):
        proc = subprocess.run(["node", str(ROOT / "tests" / "qr_lib_matrix.mjs")], input=json.dumps({"items": ASCII}), capture_output=True, text=True, timeout=60)
        self.assertEqual(proc.returncode, 0, proc.stderr[-500:])
        for (text, level), ref in zip(ASCII, json.loads(proc.stdout)):
            self.assertEqual(qr.make_matrix(text, level), ref, text[:30])

    def test_js_twin_matches_python(self):
        items = ASCII + UNICODE + [["h" * 300, "M"]]
        script = "import {makeMatrix} from '%s/custom_components/dratek_eink/frontend/widgets/qr.js';const i=%s;console.log(JSON.stringify(i.map(([t,l])=>makeMatrix(t,l))));" % (ROOT, json.dumps(items))
        proc = subprocess.run(["node", "--input-type=module", "-e", script], capture_output=True, text=True, timeout=60)
        self.assertEqual(proc.returncode, 0, proc.stderr[-500:])
        for (text, level), js in zip(items, json.loads(proc.stdout)):
            self.assertEqual(qr.make_matrix(text, level), js, text[:30])

    def test_too_long_is_none_and_deterministic(self):
        self.assertIsNone(qr.make_matrix("h" * 300, "M"))
        self.assertEqual(qr.make_matrix("abc"), qr.make_matrix("abc"))


if __name__ == "__main__":
    unittest.main()
