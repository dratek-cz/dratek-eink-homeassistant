"""Design images from the websocket are size-checked before they are decoded (audit B-04)."""

from __future__ import annotations

import asyncio
import base64
import importlib.util
import io
import unittest
from pathlib import Path

from PIL import Image

_PATH = Path(__file__).parents[1] / "custom_components" / "dratek_eink" / "design_image.py"
_SPEC = importlib.util.spec_from_file_location("dratek_design_image_test", _PATH)
assert _SPEC and _SPEC.loader
design_image = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(design_image)


def _png(width, height, color=(255, 255, 255)):
    buffer = io.BytesIO()
    Image.new("RGB", (width, height), color).save(buffer, format="PNG")
    return base64.b64encode(buffer.getvalue()).decode("ascii")


class DecodeDesignImageTests(unittest.TestCase):
    def test_plain_and_data_url_forms_decode(self):
        encoded = _png(16, 8)
        self.assertEqual((16, 8), design_image.decode_design_image(encoded).size)
        self.assertEqual(
            (16, 8),
            design_image.decode_design_image("data:image/png;base64," + encoded).size,
        )

    def test_a_huge_declared_size_is_refused_before_pixels_are_decoded(self):
        # Highly compressible: tiny file, 9000 x 9000 declared pixels.
        encoded = _png(9000, 9000)
        self.assertLess(len(encoded), 1_000_000)
        with self.assertRaises(ValueError):
            design_image.decode_design_image(encoded)

    def test_garbage_is_a_value_error(self):
        with self.assertRaises(ValueError):
            design_image.decode_design_image(base64.b64encode(b"not an image").decode())
        with self.assertRaises(ValueError):
            design_image.decode_design_image("%%%", validate=True)

    def test_async_variant_runs_in_the_executor(self):
        calls = []

        class Hass:
            async def async_add_executor_job(self, func, *args):
                calls.append(func)
                return func(*args)

        image = asyncio.run(design_image.async_decode_design_image(Hass(), _png(4, 4)))
        self.assertEqual((4, 4), image.size)
        self.assertEqual(1, len(calls))


if __name__ == "__main__":
    unittest.main()
