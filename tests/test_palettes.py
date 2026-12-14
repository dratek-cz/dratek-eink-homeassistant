"""Tests for the extended palettes (palettes.py + quantize_to_palette in render.py).

Runs without Home Assistant: the package __init__ is bypassed with a stub package,
so only Pillow is needed.   PYTHONPATH=<dir with PIL> python3 tests/test_palettes.py
(also collectable by pytest).
"""
import importlib
import sys
import types
from pathlib import Path

PKG = Path(__file__).resolve().parent.parent / "custom_components" / "dratek_eink"


def _load():
    if "dratek_eink" not in sys.modules:
        stub = types.ModuleType("dratek_eink")
        stub.__path__ = [str(PKG)]
        sys.modules["dratek_eink"] = stub
    return importlib.import_module("dratek_eink.render"), importlib.import_module("dratek_eink.palettes")


render, palettes = _load()
from PIL import Image  # noqa: E402


def _gradient(width=96, height=64):
    image = Image.new("RGB", (width, height))
    px = image.load()
    for y in range(height):
        for x in range(width):
            px[x, y] = ((x * 255) // (width - 1), (y * 255) // (height - 1), ((x * 7 + y * 13) * 3) % 256)
    return image


def _colors(image):
    return {color for _count, color in image.getcolors(maxcolors=1 << 20)}


def _master(key):
    return {palettes.INK_MASTER[name] for name in palettes.PALETTES[key]}


def test_every_output_pixel_is_a_palette_ink():
    sample = _gradient()
    for key in palettes.PALETTES:
        for dither in (False, True):
            used = _colors(render.quantize_to_palette(sample, key, dither=dither))
            assert used <= _master(key), (key, dither, used - _master(key))


def test_pure_inks_map_to_themselves():
    for key in ("bwrgby", "bwrgbyo"):
        for name in palettes.PALETTES[key]:
            rgb = palettes.INK_MASTER[name]
            out = render.quantize_to_palette(Image.new("RGB", (4, 4), rgb), key)
            assert _colors(out) == {rgb}, (key, name, _colors(out))


def test_nominal_colors_pick_the_expected_ink():
    cases = {
        (0, 160, 70): "green", (30, 90, 200): "blue", (250, 210, 10): "yellow",
        (230, 30, 20): "red", (245, 245, 245): "white", (20, 20, 20): "black",
        (128, 128, 128): "black", (150, 220, 160): "white",
    }
    for rgb, expected in cases.items():
        out = render.quantize_to_palette(Image.new("RGB", (2, 2), rgb), "bwrgby")
        assert _colors(out) == {palettes.INK_MASTER[expected]}, (rgb, expected, _colors(out))
    out = render.quantize_to_palette(Image.new("RGB", (2, 2), (240, 120, 0)), "bwrgbyo")
    assert _colors(out) == {palettes.INK_MASTER["orange"]}
    # without an orange pigment the same pixel falls back to red (legacy rule)
    out = render.quantize_to_palette(Image.new("RGB", (2, 2), (240, 120, 0)), "bwrgby")
    assert _colors(out) == {palettes.INK_MASTER["red"]}


def test_legacy_palettes_are_unchanged():
    sample = _gradient()
    assert render.quantize_to_palette(sample, "bwr").tobytes() == render.quantize_bwr_preview(sample).tobytes()
    assert render.quantize_to_palette(sample, "bwry").tobytes() == render.quantize_bwr_preview(sample, True).tobytes()


def test_six_colour_keeps_bwry_where_no_green_or_blue():
    sample = _gradient()
    six = render.quantize_to_palette(sample, "bwrgby")
    bwry = render.quantize_to_palette(sample, "bwry")
    extra = {palettes.INK_MASTER["green"], palettes.INK_MASTER["blue"]}
    for a, b in zip(six.get_flattened_data() if hasattr(six, "get_flattened_data") else six.getdata(), bwry.get_flattened_data() if hasattr(bwry, "get_flattened_data") else bwry.getdata()):
        assert a == b or a in extra


def test_send_palette_never_exceeds_what_can_be_packed():
    for sdk in (4408, 4412, 4514, 4556, 4610, 4684):
        assert palettes.send_palette(sdk) == "bwr"
    assert palettes.palette_info(4412) == {"palette": "bwrgby", "palette_assumed": False, "palette_send": "bwr"}
    assert palettes.palette_info(4408)["palette"] == "bwrgbyo"
    assert palettes.palette_info(4514)["palette_assumed"] is True
    assert palettes.send_palette(51) == "bwr" and palettes.send_palette(46) == "bwry"
    assert palettes.send_palette(40) == "bw"


def test_packers_untouched_for_the_296x128_bwr_display():
    # sdk 51 (the user's display): the send path must still pack two 296*128/8 planes
    sample = _gradient(296, 128)
    sample = render.quantize_to_palette(sample, "bwr")
    assert len(render.pack_bwr_image(51, sample)) == 2 * 296 * 128 // 8


def test_js_quantizer_matches_python():
    """Same classification in the browser (panel-palettes.js) and render.py."""
    import json, random, shutil, subprocess, tempfile
    node = shutil.which("node")
    if not node:
        print("skip: node not found")
        return
    rng = random.Random(7)
    pixels = [(rng.randrange(256), rng.randrange(256), rng.randrange(256)) for _ in range(40000)]
    # plus the awkward corners: antialiased mixes of every master ink with white/black
    masters = list(palettes.INK_MASTER.values())
    for a in masters:
        for b in ((255, 255, 255), (0, 0, 0)) + tuple(masters):
            for t in range(0, 11):
                pixels.append(tuple((a[i] * t + b[i] * (10 - t)) // 10 for i in range(3)))
    image = Image.new("RGB", (len(pixels), 1))
    image.putdata(pixels)
    with tempfile.NamedTemporaryFile(suffix=".rgb") as handle:
        handle.write(image.tobytes()); handle.flush()
        script = Path(__file__).resolve().parent / "palette_parity.mjs"
        result = json.loads(subprocess.check_output([node, str(script), handle.name]))
    for key in ("bwrgby", "bwrgbyo"):
        expected = [",".join(map(str, p)) for p in (render.quantize_to_palette(image, key).get_flattened_data() if hasattr(image, "get_flattened_data") else render.quantize_to_palette(image, key).getdata())]
        bad = [(pixels[i], expected[i], result[key][i]) for i in range(len(pixels)) if expected[i] != result[key][i]]
        assert not bad, (key, len(bad), bad[:5])


if __name__ == "__main__":
    for name, fn in sorted(globals().items()):
        if name.startswith("test_") and callable(fn):
            fn()
            print("ok", name)
