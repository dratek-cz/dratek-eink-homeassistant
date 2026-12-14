"""Custom element icons: bitmap bombs are refused before decoding (audit B-04)."""

from __future__ import annotations

import base64
import io
import sys
import unittest
from pathlib import Path

from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
from audit_helpers import load_defs  # noqa: E402


def _png(width, height):
    buffer = io.BytesIO()
    Image.new("RGBA", (width, height), (0, 0, 0, 0)).save(buffer, format="PNG")
    return base64.b64encode(buffer.getvalue()).decode("ascii")


class IconImageTests(unittest.TestCase):
    def setUp(self):
        import base64 as b64, io as iomod

        self.normalize = load_defs(
            "ws_custom_elements.py",
            ["_normalized_icon_image"],
            {"base64": b64, "io": iomod, "Image": Image},
        )["_normalized_icon_image"]

    def test_normal_icon_is_resized_into_a_png_data_url(self):
        result = self.normalize(_png(600, 300))
        self.assertTrue(result.startswith("data:image/png;base64,"))
        decoded = Image.open(io.BytesIO(base64.b64decode(result.split(",", 1)[1])))
        self.assertLessEqual(max(decoded.size), 512)

    def test_declared_size_bomb_is_refused(self):
        with self.assertRaises(ValueError):
            self.normalize(_png(8000, 8000))  # 64 MP, a few KB on the wire

    def test_empty_stays_empty_and_garbage_is_a_value_error(self):
        self.assertEqual("", self.normalize(""))
        with self.assertRaises(ValueError):
            self.normalize(base64.b64encode(b"nope").decode())


if __name__ == "__main__":
    unittest.main()
