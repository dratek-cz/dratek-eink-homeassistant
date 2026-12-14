"""Isolated tests of the Meteoradar drawing: all states x sizes x palettes, sharp text.

No Home Assistant, no network; Pillow only (the render pipeline functions of render.py
are exercised through a fake hass and a fake HTTP session).

    PYTHONPATH=<dir with Pillow> python3 -m unittest tests/test_meteoradar_render.py -v
"""
from __future__ import annotations

import asyncio
import base64
import io
import json
import shutil
import subprocess
import sys
import unittest
from datetime import timedelta, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import meteoradar_fakes as F  # noqa: E402
from PIL import Image  # noqa: E402

MODS = F.load_package()
mrender = MODS.mrender
nc = MODS.nowcast
render = MODS.render

NOW = 1800000600.0
TZ = timezone(timedelta(hours=1))
WHITE, BLACK, RED = (255, 255, 255), (0, 0, 0), (220, 20, 12)
YELLOW = (244, 196, 0)
PALETTE_COLORS = {"bw": {WHITE, BLACK}, "bwr": {WHITE, BLACK, RED}, "bwry": {WHITE, BLACK, RED, YELLOW}}
SIZES = ((296, 128), (400, 300), (800, 480), (168, 384))
STATES = ("coming", "none", "now", "storm", "nodata", "snow")


def data_for(state: str) -> dict:
    base = {"radar_ok": True, "om_ok": True, "radar_time": NOW - 120, "horizon_min": 120, "wind": (18.0, 270.0),
            "nearest_km": 16.0, "nearest_dir": "W", "arrive_from": "W", "kind": "rain", "peak_level": 3, "storm_basis": None}
    if state == "coming":
        base.update(state="coming", eta_min=20, start=NOW + 20 * 60, end=NOW + 62 * 60)
    elif state == "snow":
        base.update(state="coming", eta_min=35, start=NOW + 35 * 60, end=None, end_open=True, kind="snow", peak_level=1)
    elif state == "none":
        base.update(state="none", nearest_km=52.0, nearest_dir="SW", arrive_from=None, peak_level=0)
    elif state == "now":
        base.update(state="now", eta_min=0, end=NOW + 25 * 60, peak_level=2)
    elif state == "storm":
        base.update(state="storm", eta_min=25, storm_basis="model", start=NOW + 25 * 60, end=NOW + 70 * 60)
    else:
        base = {"state": "nodata", "radar_ok": False, "om_ok": False}
    return base


def model_field(kind: str = "coming"):
    """A cleaned level field made from the shared model scene (no network)."""
    geo = MODS.meteoradar.nowcast_crop_geometry(50.04, 15.78)
    scale, half = geo["scale"], geo["half"]
    blobs = F.SCENARIOS["coming" if kind in ("coming", "snow", "storm") else kind]["blobs"]
    size = 2 * half + 1
    image = Image.new("L", (size, size), 0)
    px = image.load()
    for j in range(0, size, 2):
        for i in range(0, size, 2):
            level = F.rate_level(F.scene_rate(blobs, (i - half) * scale, (half - j) * scale))
            if level:
                for dj in (0, 1):
                    for di in (0, 1):
                        if i + di < size and j + dj < size:
                            px[i + di, j + dj] = level
    return nc.clean_levels(image), scale


FIELDS: dict = {}


def field_for(kind):
    if kind not in FIELDS:
        FIELDS[kind] = model_field(kind)
    return FIELDS[kind]


def compose(size, state, palette, **opts):
    w, h = size
    lay = mrender.radar_layout(w, h)
    data = data_for(state)
    field, scale = field_for(state) if data.get("radar_ok") else (None, None)
    text = mrender.render_text_block(lay["text_w"], lay["text_h"], data, palette=palette, tz=TZ, tier=lay["tier"], now=NOW, **opts.get("text", {}))
    amap = mrender.render_map_block(lay["map_w"], lay["map_h"], data, field, scale, (50.04, 15.78), palette=palette, tz=TZ, tier=lay["tier"], **opts.get("map", {}))
    canvas = Image.new("RGB", (w, h), WHITE)
    if lay["portrait"]:
        canvas.paste(text, (0, 0))
        canvas.paste(amap, (0, lay["text_h"]))
    else:
        canvas.paste(text, (0, 0))
        canvas.paste(amap, (lay["text_w"], 0))
    return canvas, text, amap, lay


def colors(image):
    return {c for _n, c in image.getcolors(maxcolors=1 << 20)}


class EveryCombination(unittest.TestCase):
    def test_states_sizes_palettes(self):
        for size in SIZES:
            for state in STATES:
                for palette in ("bw", "bwr", "bwry"):
                    with self.subTest(size=size, state=state, palette=palette):
                        canvas, text, amap, lay = compose(size, state, palette)
                        self.assertEqual(canvas.size, size)
                        self.assertEqual(text.size, (lay["text_w"], lay["text_h"]))
                        self.assertEqual(amap.size, (lay["map_w"], lay["map_h"]))
                        used = colors(canvas)
                        self.assertTrue(used <= PALETTE_COLORS[palette], used - PALETTE_COLORS[palette])
                        if palette == "bw":
                            self.assertNotIn(RED, used)
                        self.assertGreater(len(used), 1)          # never a blank picture

    def test_layout_blocks_tile_the_slot(self):
        for w, h in ((296, 128), (400, 300), (800, 480), (168, 384), (250, 122), (200, 200), (480, 800), (640, 384), (128, 296), (152, 152), (64, 32)):
            lay = mrender.radar_layout(w, h)
            if lay["portrait"]:
                self.assertEqual(lay["text_h"] + lay["map_h"], h)
                self.assertEqual((lay["text_w"], lay["map_w"]), (w, w))
            else:
                self.assertEqual(lay["text_w"] + lay["map_w"], w)
                self.assertEqual((lay["text_h"], lay["map_h"]), (h, h))
            self.assertGreaterEqual(min(lay["text_w"], lay["text_h"], lay["map_w"], lay["map_h"]), 1)

    def test_odd_and_tiny_sizes_do_not_raise(self):
        for w, h in ((1, 1), (8, 8), (40, 30), (64, 32), (120, 60), (152, 152), (250, 122), (200, 200), (1024, 600), (1872, 1404)):
            lay = mrender.radar_layout(w, h)
            for state in STATES:
                text = mrender.safe_text_block(lay["text_w"], lay["text_h"], data_for(state), tz=TZ)
                amap = mrender.safe_map_block(lay["map_w"], lay["map_h"], data_for(state), None, None, None, tz=TZ)
                self.assertEqual(text.size, (max(8, lay["text_w"]), max(8, lay["text_h"])))
                self.assertEqual(amap.size, (max(8, lay["map_w"]), max(8, lay["map_h"])))


class SharpText(unittest.TestCase):
    def test_text_is_two_colours_only(self):
        for size in (10, 11, 12, 13, 14, 16, 18, 20, 22, 24, 28, 32, 36, 40, 48, 56, 64, 72):
            image = Image.new("RGB", (900, 120), WHITE)
            mrender.draw_text(image, 4, 90, "Déšť za 20 min – Příští Žluťoučký kůň ÚĎ čřž 0123456789 km/h %°", size)
            self.assertEqual(colors(image), {WHITE, BLACK}, size)

    def test_white_on_red_band_has_no_blend(self):
        for size in ((296, 128), (800, 480)):
            canvas, *_ = compose(size, "storm", "bwr")
            self.assertTrue(colors(canvas) <= PALETTE_COLORS["bwr"])

    def test_no_text_pixel_is_grey_anywhere(self):
        for size in SIZES:
            for state in STATES:
                canvas, text, _amap, _lay = compose(size, state, "bwry")
                for _n, (r, g, b) in text.getcolors(maxcolors=1 << 20):
                    self.assertIn((r, g, b), PALETTE_COLORS["bwry"])

    def test_every_character_has_a_glyph(self):
        table = mrender._glyph_table()
        used = set()
        for lang in ("cs", "en"):
            for state in STATES:
                data = data_for(state)
                words = mrender.state_texts(data, lang, TZ, NOW, last_radar_time=NOW - 3000)
                for key in ("h1", "h2", "d1", "d2"):
                    used |= set(words[key])
            used |= set("".join(mrender.LEGEND_NAMES[lang]))
        used |= set("Radar ? 0123456789 bez dat Okolí 50 km Area")
        for size, glyphs in table.items():
            missing = sorted(ch for ch in used if ch not in glyphs)
            self.assertEqual(missing, [], f"size {size}")

    def test_czech_marks_are_drawn_on_small_sizes(self):
        """The hand-drawn caron/acute/ring must show above the letters (hinting alone would fuse them)."""
        for size in (10, 11, 12, 14, 16):
            plain = Image.new("RGB", (40, 30), WHITE)
            marked = Image.new("RGB", (40, 30), WHITE)
            mrender.draw_text(plain, 2, 24, "sz", size)
            mrender.draw_text(marked, 2, 24, "šž", size)
            self.assertNotEqual(plain.tobytes(), marked.tobytes())
            ink_rows = lambda im: [y for y in range(im.height) if any(im.getpixel((x, y)) == BLACK for x in range(im.width))]  # noqa: E731
            self.assertLess(min(ink_rows(marked)), min(ink_rows(plain)), size)

    def test_unknown_characters_and_sizes_do_not_crash(self):
        image = Image.new("RGB", (200, 60), WHITE)
        mrender.draw_text(image, 2, 40, "日本語 ☃ ñ", 11)
        mrender.draw_text(image, 2, 40, "abc", 9999)
        mrender.draw_text(image, 2, 40, "abc", 1)
        self.assertEqual(mrender.text_width("", 24), 0)

    def test_fit_text_shrinks_then_clips(self):
        text, size = mrender.fit_text("Příštích 2 h sucho a ještě mnohem delší věta", 24, 120)
        self.assertLessEqual(mrender.text_width(text, size), 120)
        self.assertTrue(text.endswith("...") or size < 24)


class Levels(unittest.TestCase):
    def test_three_levels_have_three_looks(self):
        size = (60, 40)
        looks = {}
        for level in (1, 2, 3):
            image = Image.new("RGB", size, WHITE)
            full = Image.new("L", size, 255)
            empty = Image.new("L", size, 0)
            mrender.paint_levels(image, {1: full, 2: full if level >= 2 else empty, 3: full if level >= 3 else empty}, (0, 0), 1, "bwr")
            looks[level] = image
        weak = looks[1]
        red = sum(1 for y in range(40) for x in range(60) if weak.getpixel((x, y)) == RED)
        self.assertEqual(red, 60 * 40 // 4)                          # regular 2x2 raster: exactly 1 pixel in 4
        for y in range(0, 40, 2):
            for x in range(0, 60, 2):
                self.assertEqual(weak.getpixel((x, y)), RED)         # ... on a fixed lattice
                self.assertEqual(weak.getpixel((x + 1, y)), WHITE)
                self.assertEqual(weak.getpixel((x, y + 1)), WHITE)
        self.assertEqual(colors(looks[2]), {RED})                    # medium: solid red
        strong = looks[3]
        self.assertEqual(colors(strong), {RED, BLACK})               # strong: red with a black outline
        self.assertEqual(strong.getpixel((0, 0)), BLACK)
        self.assertEqual(strong.getpixel((30, 20)), RED)

    def test_bw_levels_use_patterns_not_red(self):
        size = (40, 40)
        results = []
        for level in (1, 2, 3):
            image = Image.new("RGB", size, WHITE)
            full = Image.new("L", size, 255)
            empty = Image.new("L", size, 0)
            mrender.paint_levels(image, {1: full, 2: full if level >= 2 else empty, 3: full if level >= 3 else empty}, (0, 0), 1, "bw")
            self.assertTrue(colors(image) <= {WHITE, BLACK})
            results.append(sum(1 for y in range(40) for x in range(40) if image.getpixel((x, y)) == BLACK))
        self.assertEqual(results, [400, 800, 1600])                  # 25 %, 50 %, 100 % ink

    def test_scaled_raster_keeps_proportions(self):
        image = Image.new("RGB", (60, 60), WHITE)
        full = Image.new("L", (60, 60), 255)
        empty = Image.new("L", (60, 60), 0)
        mrender.paint_levels(image, {1: full, 2: empty, 3: empty}, (0, 0), 2, "bwr")
        self.assertEqual(sum(1 for y in range(60) for x in range(60) if image.getpixel((x, y)) == RED), 60 * 60 // 4)

    def test_map_has_no_speckle(self):
        _canvas, _t, amap, _lay = compose((296, 128), "coming", "bwr")
        mask = Image.new("L", amap.size, 0)
        for y in range(amap.height):
            for x in range(amap.width):
                if amap.getpixel((x, y)) == RED:
                    mask.putpixel((x, y), 255)
        # every red pixel belongs to a cluster of decent size once the 2x2 raster is bridged
        from PIL import ImageFilter
        grown = mask.filter(ImageFilter.MaxFilter(3))
        flags = bytearray(1 if v else 0 for v in grown.tobytes())
        nc.remove_small_blobs(flags, grown.width, grown.height, 1)
        pixels = sum(flags)
        before = bytearray(flags)
        nc.remove_small_blobs(flags, grown.width, grown.height, 12)
        self.assertEqual(sum(flags), pixels)                          # nothing smaller than 12 px survived to be removed


class Texts(unittest.TestCase):
    def words(self, state, lang="cs"):
        return mrender.state_texts(data_for(state), lang, TZ, NOW, last_radar_time=NOW - 3000)

    def test_czech_states(self):
        w = self.words("coming")
        self.assertEqual((w["h1"], w["h2"]), ("Déšť", "za 20 min"))
        self.assertEqual(w["d1"], "Až silný déšť, od západu")
        self.assertEqual(w["d2"], "09:30–10:12, 16 km daleko")
        w = self.words("none")
        self.assertEqual((w["h1"], w["h2"]), ("Bez", "srážek"))
        self.assertEqual(w["d1"], "Příštích 2 h sucho")
        self.assertEqual(w["d2"], "Nejbližší déšť 52 km JZ")
        w = self.words("now")
        self.assertEqual((w["h1"], w["h2"]), ("Právě", "prší"))
        self.assertEqual(w["d1"], "Střední déšť do 09:35")
        self.assertEqual(w["d2"], "ustává asi za 25 min")
        w = self.words("storm")
        self.assertEqual((w["h1"], w["h2"]), ("Bouřka", "za 25 min"))
        self.assertTrue(w["band"])
        self.assertEqual(w["d2"], "Podle předpovědi počasí")
        w = self.words("nodata")
        self.assertEqual((w["h1"], w["h2"]), ("Data", "nedostupná"))
        self.assertEqual(w["d1"], "Poslední snímek 08:20")
        self.assertFalse(w["legend"])
        w = self.words("snow")
        self.assertEqual((w["h1"], w["h2"]), ("Sníh", "za 35 min"))
        self.assertIn("sníh", w["d1"])

    def test_storm_never_claims_a_distance(self):
        for lang in ("cs", "en"):
            w = self.words("storm", lang)
            self.assertNotRegex(" ".join((w["h1"], w["h2"], w["d1"], w["d2"])), r"\d+ ?km")

    def test_english(self):
        self.assertEqual((self.words("coming", "en")["h1"], self.words("coming", "en")["h2"]), ("Rain", "in 20 min"))
        self.assertEqual((self.words("none", "en")["h1"], self.words("none", "en")["h2"]), ("No", "rain"))
        self.assertEqual((self.words("nodata", "en")["h1"], self.words("nodata", "en")["h2"]), ("Data", "unavailable"))
        self.assertEqual(self.words("storm", "en")["h1"], "Storm")

    def test_long_eta_uses_hours(self):
        data = data_for("coming")
        data["eta_min"] = 85
        words = mrender.state_texts(data, "cs", TZ, NOW)
        self.assertEqual(words["h2"], "za 1 h 25 min")
        data["eta_min"] = 7
        self.assertEqual(mrender.state_texts(data, "cs", TZ, NOW)["h2"], "za 7 min")


class FailureProofing(unittest.TestCase):
    GARBAGE = ({"state": 5}, {"state": "coming", "eta_min": "soon", "start": "x", "end": object(), "peak_level": None},
               {"state": "none", "nearest_km": "far", "nearest_dir": "Q"}, {"state": "banana"}, {}, None, [])

    def test_garbage_data_never_raises_and_never_blanks(self):
        for data in self.GARBAGE:
            for size in SIZES:
                lay = mrender.radar_layout(*size)
                text = mrender.safe_text_block(lay["text_w"], lay["text_h"], data, tz=TZ)
                amap = mrender.safe_map_block(lay["map_w"], lay["map_h"], data, "not an image", 1.0, (50.0, 15.0), tz=TZ)
                self.assertGreater(len(colors(text)), 1, (data, size))
                self.assertGreater(len(colors(amap)), 1, (data, size))
                self.assertTrue(colors(text) <= PALETTE_COLORS["bwr"])
                self.assertTrue(colors(amap) <= PALETTE_COLORS["bwr"])

    def test_garbage_falls_back_to_the_nodata_message(self):
        lay = mrender.radar_layout(296, 128)
        shown = mrender.safe_text_block(lay["text_w"], lay["text_h"], {"state": 5}, tz=TZ, tier=0)
        expected = mrender.safe_text_block(lay["text_w"], lay["text_h"], mrender.NODATA, tz=TZ, tier=0)
        # state 5 is not a known state -> "Data nedostupná" looks identical to the real nodata column
        words = mrender.state_texts({"state": 5}, "cs", TZ)
        self.assertEqual((words["h1"], words["h2"]), ("Data", "nedostupná"))
        self.assertEqual(expected.size, shown.size)

    def test_wrong_field_type_gives_nodata_map(self):
        amap = mrender.safe_map_block(118, 128, data_for("coming"), Image.new("L", (3, 3), 1), 0.0, (50.0, 15.0), tz=TZ)
        self.assertEqual(amap.size, (118, 128))

    def test_hostile_text_widths(self):
        data = data_for("coming")
        data["arrive_from"] = "NW"
        data["nearest_km"] = 123456789.0
        data["start"], data["end"] = NOW, NOW + 10 ** 7
        for size in SIZES:
            lay = mrender.radar_layout(*size)
            image = mrender.render_text_block(lay["text_w"], lay["text_h"], data, tz=TZ, tier=lay["tier"], now=NOW)
            self.assertEqual(image.size, (lay["text_w"], lay["text_h"]))


class BackendChain(unittest.IsolatedAsyncioTestCase):
    """The real render.py entry points (what ws_meteoradar and the automation call)."""

    def setUp(self):
        self.mr = MODS.meteoradar
        self._time = self.mr.time

        class Clock:
            @staticmethod
            def time():
                return NOW

            @staticmethod
            def monotonic():
                return 5000.0

        self.mr.time = Clock
        self._render_time = render.time
        render.time = Clock
        self.mr.reset_nowcast_cache()

    def tearDown(self):
        self.mr.time = self._time
        render.time = self._render_time
        self.mr.reset_nowcast_cache()

    @staticmethod
    def decode(url):
        self_check = url.startswith("data:image/png;base64,")
        assert self_check, url[:40]
        return Image.open(io.BytesIO(base64.b64decode(url.split(",", 1)[1]))).convert("RGB")

    async def blocks(self, scenario, size, palette, fail=None, **kwargs):
        self.mr.reset_nowcast_cache()
        MODS.session.CURRENT["session"] = F.make_session(MODS, scenario, NOW, fail=fail or set())
        hass = F.FakeHass()
        lay = mrender.radar_layout(*size)
        text = await render.async_render_meteoradar_sidebar_data_url(hass, lay["text_w"], lay["text_h"], palette=palette, tier=lay["tier"])
        amap = await render.async_render_camera_binding_data_url(hass, "camera.meteoradar", lay["map_w"], lay["map_h"], palette=palette, tier=lay["tier"], **kwargs)
        return self.decode(text), self.decode(amap), lay

    async def test_pipeline_all_states_and_palettes(self):
        for size in ((296, 128), (400, 300), (800, 480), (168, 384)):
            for scenario in ("coming", "none", "now", "storm"):
                for palette in ("bw", "bwr", "bwry"):
                    text, amap, lay = await self.blocks(scenario, size, palette, show_wind=(palette == "bwr"))
                    self.assertEqual(text.size, (lay["text_w"], lay["text_h"]))
                    self.assertEqual(amap.size, (lay["map_w"], lay["map_h"]))
                    for image in (text, amap):
                        self.assertTrue(colors(image) <= PALETTE_COLORS[palette], (size, scenario, palette))

    async def test_pipeline_survives_dead_sources(self):
        text, amap, lay = await self.blocks("coming", (296, 128), "bwr", fail={"index", "tiles", "om"})
        words = mrender.state_texts(mrender.NODATA, "cs", TZ)
        self.assertEqual(text.size, (lay["text_w"], lay["text_h"]))
        reference = mrender.render_text_block(lay["text_w"], lay["text_h"], mrender.NODATA, tz=TZ, tier=0)
        # same headline ("Data nedostupná") as the pure nodata column (ignoring the last-frame line)
        top = text.crop((0, 0, lay["text_w"], 60)).tobytes()
        self.assertEqual(top, reference.crop((0, 0, lay["text_w"], 60)).tobytes())
        self.assertGreater(len(colors(amap)), 1)

    async def test_pipeline_survives_hass_without_config(self):
        class Broken:
            config = None
            states = None

            async def async_add_executor_job(self, func, *args):
                return func(*args)

        MODS.session.CURRENT["session"] = None
        text = await render.async_render_meteoradar_sidebar_data_url(Broken(), 296 - 118, 128, palette="bwr")
        amap = await render.async_render_camera_binding_data_url(Broken(), "camera.meteoradar", 118, 128, palette="bwr")
        self.assertEqual(self.decode(text).size, (178, 128))
        self.assertEqual(self.decode(amap).size, (118, 128))

    async def test_map_switches(self):
        a = await self.blocks("coming", (296, 128), "bwr", show_precipitation=True)
        b = await self.blocks("coming", (296, 128), "bwr", show_precipitation=False)
        self.assertIn(RED, colors(a[1]))
        self.assertNotIn(RED, colors(b[1]))
        c = await self.blocks("coming", (296, 128), "bwr", show_wind=True)
        d = await self.blocks("coming", (296, 128), "bwr", show_wind=False)
        self.assertNotEqual(c[1].tobytes(), d[1].tobytes())

    async def test_countries(self):
        for country in ("cz", "sk", "de", "at", "pl", "eu", "xx"):
            _t, amap, _l = await self.blocks("none", (400, 300), "bwr", country=country)
            self.assertGreater(len(colors(amap)), 1)

    async def test_language_switch(self):
        self.mr.reset_nowcast_cache()
        MODS.session.CURRENT["session"] = F.make_session(MODS, "coming", NOW)
        hass = F.FakeHass()
        cs = await render.async_render_meteoradar_sidebar_data_url(hass, 178, 128, palette="bwr", tier=0, language="cs")
        en = await render.async_render_meteoradar_sidebar_data_url(hass, 178, 128, palette="bwr", tier=0, language="en")
        self.assertNotEqual(cs, en)


@unittest.skipUnless(shutil.which("node"), "node is not installed")
class JsLayoutParity(unittest.TestCase):
    def test_python_and_panel_layout_agree(self):
        panel = Path(__file__).resolve().parents[1] / "custom_components" / "dratek_eink" / "frontend" / "panel" / "panel-template-svg.mixin.js"
        sizes = [(296, 128), (400, 300), (800, 480), (168, 384), (250, 122), (200, 200), (480, 800), (640, 384), (128, 296), (152, 152), (64, 32), (1024, 600), (101, 233)]
        script = (
            f'const mod = await import({json.dumps(panel.as_uri())});'
            "const mix = mod.templateSvgMixin; const out = [];"
            f"for (const [w,h] of {json.dumps(sizes)}) out.push(mix._radarBlockLayout.call(mix,w,h));"
            "console.log(JSON.stringify(out));"
        )
        done = subprocess.run(["node", "--input-type=module", "-e", script], capture_output=True, text=True, timeout=60)
        self.assertEqual(done.returncode, 0, done.stderr)
        js = json.loads(done.stdout.strip().splitlines()[-1])
        for (w, h), layout in zip(sizes, js):
            py = mrender.radar_layout(w, h)
            self.assertEqual(
                (py["portrait"], py["tier"], py["map_w"], py["map_h"], py["text_w"], py["text_h"]),
                (layout["portrait"], layout["tier"], layout["mapW"], layout["mapH"], layout["forecastW"], layout["forecastH"]),
                (w, h),
            )


if __name__ == "__main__":
    unittest.main()
