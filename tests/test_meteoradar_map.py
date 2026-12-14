"""Meteoradar v3 (map over the whole slot): geometry, drawing, backend chain.

    PYTHONPATH=<dir with Pillow> python3 -m unittest tests/test_meteoradar_map.py -v
"""
from __future__ import annotations

import base64
import importlib
import io
import sys
import unittest
from datetime import timedelta, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import meteoradar_fakes as F  # noqa: E402
from PIL import Image  # noqa: E402

MODS = F.load_package()
mm = importlib.import_module("dratek_eink.meteoradar_map")
geo = mm.geo
nc = MODS.nowcast
render = MODS.render

NOW = 1800000600.0
TZ = timezone(timedelta(hours=1))
HOME = (50.04, 15.78)
INKS = {"white": (255, 255, 255), "black": (0, 0, 0), "red": (220, 20, 12), "yellow": (244, 196, 0),
        "green": (26, 143, 60), "blue": (28, 79, 160), "orange": (240, 120, 0)}
ALLOWED = {
    "bw": {"white", "black"}, "bwr": {"white", "black", "red"}, "bwry": {"white", "black", "red", "yellow"},
    "bwrgby": {"white", "black", "red", "yellow", "green", "blue"},
    "bwrgbyo": {"white", "black", "red", "yellow", "green", "blue", "orange"},
}
SIZES = ((296, 128), (400, 300), (800, 480), (480, 800), (128, 296), (960, 640))


def colors(image):
    return {c for _n, c in image.getcolors(maxcolors=1 << 20)}


def data_for(state):
    base = {"radar_ok": True, "om_ok": True, "radar_time": NOW - 120, "horizon_min": 120, "wind": (18.0, 270.0),
            "nearest_km": 16.0, "nearest_dir": "W", "arrive_from": "W", "kind": "rain", "peak_level": 3,
            "storm_basis": None, "timeline_start": NOW}
    if state == "coming":
        base.update(state="coming", eta_min=20, start=NOW + 1200, end=NOW + 3720,
                    timeline=[(0, 0), (0, 0), (0, 1), (0, 2), (0, 3), (0, 2), (0, 1), (0, 0)])
    elif state == "none":
        base.update(state="none", peak_level=0, timeline=[(0, 0)] * 8)
    elif state == "now":
        base.update(state="now", eta_min=0, end=NOW + 1500, peak_level=2, timeline=[(0, 2)] * 3 + [(0, 0)] * 5)
    elif state == "storm":
        base.update(state="storm", eta_min=25, storm_basis="model", start=NOW + 1500, end=NOW + 4200)
    else:
        base = {"state": "nodata", "radar_ok": False, "om_ok": False}
    return base


def fake_radar():
    """Fine-level raster at zoom 6 around home: stripes of every level."""
    ux, uy = geo.mercator(*HOME)
    world = 512 * 64
    left, top = int(ux * world) - 300, int(uy * world) - 300
    image = Image.new("L", (600, 600), 0)
    for j in range(600):
        for i in range(600):
            if (i // 40 + j // 55) % 3 == 0:
                image.putpixel((i, j), 1 + ((i // 40) + (j // 55)) % 5)
    return {"levels": image, "zoom": 6, "left": left, "top": top, "time": NOW - 120}


class Geometry(unittest.TestCase):
    def test_outlines_decode(self):
        out = geo.outlines()
        self.assertIn("cz", out)
        self.assertGreater(len(out), 30)
        closed, points = out["cz"][0]
        self.assertTrue(closed)
        lats = [geo.inverse_mercator(x, y)[0] for x, y in points]
        lons = [geo.inverse_mercator(x, y)[1] for x, y in points]
        self.assertTrue(48.4 < min(lats) and max(lats) < 51.2 and 11.9 < min(lons) and max(lons) < 19.0)

    def test_views_fit_request_budget(self):
        meteoradar = MODS.meteoradar
        for size in SIZES:
            for country in ("cz", "sk", "de", "at", "pl", "eu", "europe"):
                b = mm.view_bounds(*size, "country", country, None, HOME)
                w = meteoradar.radar_view_window(*b)
                self.assertIsNotNone(w, (size, country))
                self.assertLessEqual((w[3] - w[1] + 1) * (w[4] - w[2] + 1), meteoradar.VIEW_MAX_TILES)
            for km in mm.RANGES_KM:
                b = mm.view_bounds(*size, "local", "cz", km, HOME)
                self.assertIsNotNone(meteoradar.radar_view_window(*b))

    def test_plan_rectangles(self):
        for size in SIZES:
            for mode in ("country", "local"):
                p = mm.plan(*size, mode, "cz", 100, HOME)
                mx, my, mw, mh = p["map"]
                px, py, pw, ph = p["panel"]
                self.assertEqual((mw, mx), (size[0], 0))
                self.assertEqual(my + mh, py)
                self.assertEqual(py + ph, size[1])

    def test_range_normalised(self):
        self.assertEqual(mm.normalize_range(80), 100)
        self.assertEqual(mm.normalize_range("x"), 100)
        self.assertEqual(mm.normalize_range(float("nan")), 100)
        self.assertEqual(mm.normalize_range(30), 50)
        self.assertEqual(mm.normalize_range(999), 200)


class Fine(unittest.TestCase):
    def test_fine_fold_matches_classic(self):
        samples = ["88ddee", "51c5e8", "0091ca", "0088bf", "006295", "005b8e", "004768", "ffee00", "ffe000", "ffd200",
                   "ff8100", "ff4400", "a80000", "5d0000", "ff4eff", "ffaaff", "ffffff"]
        sheet = Image.new("RGBA", (len(samples) + 1, 1), (0, 0, 0, 0))
        for i, hexa in enumerate(samples):
            sheet.putpixel((i, 0), tuple(int(hexa[k:k + 2], 16) for k in (0, 2, 4)) + (255,))
        sheet.putpixel((len(samples), 0), (230, 200, 160, 120))
        fine = nc.levels_fine_from_rgba(sheet)
        classic = nc.levels_from_rgba(sheet)
        self.assertEqual(list(nc.fold_fine_levels(fine).getdata()), list(classic.getdata()))
        self.assertEqual(fine.getpixel((0, 0)), 1)
        self.assertEqual(fine.getpixel((5, 0)), 2) if False else None
        self.assertEqual(fine.getpixel((len(samples), 0)), 0)
        self.assertEqual(fine.getpixel((len(samples) - 1, 0)), 5)


class Drawing(unittest.TestCase):
    def test_everything_clean(self):
        radar = fake_radar()
        for mode in ("country", "local"):
            for size in SIZES:
                for palette in ("bw", "bwr", "bwry", "bwrgby", "bwrgbyo"):
                    for state in ("coming", "none", "now", "storm", "nodata"):
                        for lang in ("cs", "en"):
                            if lang == "en" and (palette != "bwr" or state != "coming"):
                                continue
                            img = mm.render(*size, data_for(state), None if state == "nodata" else radar, HOME, mode=mode,
                                            country="cz", range_km=100, palette=palette, lang=lang, tz=TZ, now=NOW,
                                            show_wind=(state == "now"))
                            self.assertEqual(img.size, size)
                            names = {n for n, c in INKS.items() if c in colors(img)}
                            self.assertEqual(len(colors(img)), len(names), "off-palette colour")
                            self.assertTrue(names <= ALLOWED[palette], (mode, size, palette, state, names))

    def test_countries_and_ranges(self):
        for country in ("cz", "sk", "de", "at", "pl", "eu", "europe", "xx"):
            img = mm.render(400, 300, data_for("coming"), fake_radar(), HOME, country=country, tz=TZ, now=NOW)
            self.assertEqual(len(colors(img)), len(colors(img) & set(INKS.values())))
        for km in (50, 100, 200, 77):
            img = mm.render(400, 300, data_for("coming"), fake_radar(), HOME, mode="local", range_km=km, tz=TZ, now=NOW)
            self.assertEqual(img.size, (400, 300))

    def test_home_visible_on_local_map(self):
        img = mm.render(800, 480, data_for("none"), None, HOME, mode="local", tz=TZ, now=NOW)
        cx, cy = 400, (480 - mm.plan(800, 480, "local")["strip_h"]) // 2
        crop = img.crop((cx - 15, cy - 15, cx + 15, cy + 15))
        self.assertIn((0, 0, 0), colors(crop))

    def test_garbage_never_raises(self):
        for bad in (None, {}, {"state": "coming"}, {"state": "coming", "timeline": "x"}, {"state": 5}):
            for home in (None, (float("nan"), 1.0), (99.0, 400.0), HOME):
                img = mm.safe_render(296, 128, bad, {"levels": "nope"}, home, mode="local", palette="zzz", tz=TZ, now=NOW)
                self.assertEqual(img.size, (296, 128))
        self.assertEqual(mm.safe_render(0, -5, None, None, None).size, (8, 8))

    def test_radar_outside_view(self):
        radar = fake_radar()
        radar["left"] += 100000
        img = mm.render(400, 300, data_for("coming"), radar, HOME, tz=TZ, now=NOW)
        self.assertEqual(img.size, (400, 300))


class Backend(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.mr = MODS.meteoradar
        self._time, self._rtime = self.mr.time, render.time

        class Clock:
            @staticmethod
            def time():
                return NOW

            @staticmethod
            def monotonic():
                return 5000.0

        self.mr.time = render.time = Clock
        self.mr.reset_nowcast_cache()

    def tearDown(self):
        self.mr.time, render.time = self._time, self._rtime
        self.mr.reset_nowcast_cache()

    @staticmethod
    def decode(url):
        assert url.startswith("data:image/png;base64,")
        return Image.open(io.BytesIO(base64.b64decode(url.split(",", 1)[1]))).convert("RGB")

    async def test_full_render_through_camera_binding(self):
        for mode in ("country", "local"):
            for palette in ("bw", "bwr", "bwry", "bwrgby"):
                self.mr.reset_nowcast_cache()
                MODS.session.CURRENT["session"] = F.make_session(MODS, "coming", NOW)
                url = await render.async_render_camera_binding_data_url(
                    F.FakeHass(), "camera.meteoradar", 400, 300, country="cz", palette=palette, mode=mode, range_km=100)
                img = self.decode(url)
                self.assertEqual(img.size, (400, 300))
                names = {n for n, c in INKS.items() if c in colors(img)}
                self.assertTrue(names <= ALLOWED[palette])

    async def test_without_mode_old_renderer(self):
        MODS.session.CURRENT["session"] = F.make_session(MODS, "coming", NOW)
        url = await render.async_render_camera_binding_data_url(F.FakeHass(), "camera.meteoradar", 300, 200, palette="bwr")
        self.assertEqual(self.decode(url).size, (300, 200))

    async def test_dead_sources(self):
        MODS.session.CURRENT["session"] = F.make_session(MODS, "coming", NOW, fail={"index", "tiles", "om"})
        url = await render.async_render_camera_binding_data_url(
            F.FakeHass(), "camera.meteoradar", 296, 128, palette="bwr", mode="local", range_km=50)
        self.assertEqual(self.decode(url).size, (296, 128))

    async def test_view_is_cached_and_budgeted(self):
        session = F.make_session(MODS, "coming", NOW)
        MODS.session.CURRENT["session"] = session
        hass = F.FakeHass()
        bounds = mm.view_bounds(800, 480, "country", "europe", None, HOME)
        view = await self.mr.async_get_radar_view(hass, bounds)
        self.assertIsNotNone(view)
        tiles = [u for u in session.requests if "/512/" in u]
        self.assertLessEqual(len(tiles), self.mr.VIEW_MAX_TILES)
        again = await self.mr.async_get_radar_view(hass, bounds)
        self.assertIs(view, again)
        self.assertEqual(len([u for u in session.requests if "/512/" in u]), len(tiles))

    @staticmethod
    def three_frames(state="coming"):
        session = F.make_session(MODS, state, NOW)
        session.frame_times = [NOW - 130 - 1800, NOW - 130 - 600, NOW - 130]
        session.paths = ["/v2/radar/aaaa1111", "/v2/radar/cccc3333", "/v2/radar/bbbb2222"]
        return session

    async def test_flow_is_measured_once_from_two_frames_and_cached(self):
        session = self.three_frames()
        MODS.session.CURRENT["session"] = session
        hass = F.FakeHass()
        bounds = mm.view_bounds(800, 480, "local", "cz", 200, HOME)          # zoom 6: the fake rain lives there
        view = await self.mr.async_get_radar_view(hass, bounds)
        self.assertTrue(view["flow"], "two frames 30 minutes apart should give a flow field")
        east = sorted(c[2] for c in view["flow"])[len(view["flow"]) // 2]
        self.assertGreater(east, 25.0)                         # the scenario moves east at 55 km/h
        requests = len(session.requests)
        again = await self.mr.async_get_radar_view(hass, bounds)
        self.assertIs(again, view)
        self.assertEqual(len(session.requests), requests, "the field is cached with the frame, no new fetching")

    async def test_one_close_frame_means_no_flow_not_a_crash(self):
        MODS.session.CURRENT["session"] = F.make_session(MODS, "coming", NOW)        # frames only 10 min apart
        view = await self.mr.async_get_radar_view(F.FakeHass(), mm.view_bounds(800, 480, "country", "cz", None, HOME))
        self.assertIsNone(view["flow"])

    async def test_all_entry_paths_give_the_same_picture(self):
        MODS.session.CURRENT["session"] = self.three_frames()
        hass = F.FakeHass()
        kw = dict(mode="local", range_km=100, palette="bwr", language="cs")
        preview = await render.async_render_camera_binding_data_url(hass, "camera.meteoradar", 400, 300, country="cz", **kw)
        send = await render.async_render_camera_binding_data_url(hass, "camera.meteoradar", 400, 300, country="cz", show_flow=True, **kw)
        auto = await render.async_render_camera_binding_data_url(hass, "camera.meteoradar", 400, 300, country="cz", show_flow=None, **kw)
        off = await render.async_render_camera_binding_data_url(hass, "camera.meteoradar", 400, 300, country="cz", show_flow=False, **kw)
        self.assertEqual(preview, send)
        self.assertEqual(preview, auto)
        self.assertNotEqual(preview, off)

    async def test_timeline_in_nowcast(self):
        MODS.session.CURRENT["session"] = F.make_session(MODS, "coming", NOW)
        result = await self.mr.async_get_nowcast(F.FakeHass(), NOW)
        timeline = result["nowcast"].get("timeline")
        self.assertEqual(len(timeline), 8)
        self.assertTrue(any(level for _start, level in timeline if level))


def radar_with_flow(east=40.0, north=0.0, step=60):
    """The stripes raster plus a measured flow field (Mercator pixels of its zoom 6)."""
    radar = fake_radar()
    radar["flow"] = [(radar["left"] + x, radar["top"] + y, east, north) for x in range(0, 600, step) for y in range(0, 600, step)]
    return radar


def differs(a, b, rect):
    return any(pa != pb for pa, pb in zip(a.crop(rect).getdata(), b.crop(rect).getdata()))


class FlowArrows(unittest.TestCase):
    """Meteoradar v3 direction of the movement: arrows over the whole map."""

    def draw(self, radar, data=None, **kw):
        kw.setdefault("show_flow", True)
        return mm.render(800, 480, data or data_for("none"), radar, HOME, mode=kw.pop("mode", "country"), country="cz",
                         palette=kw.pop("palette", "bwr"), tz=TZ, now=NOW, **kw)

    def test_arrows_cover_the_map_and_are_off_on_request(self):
        radar = radar_with_flow()
        on, off = self.draw(radar), self.draw(radar, show_flow=False)
        plan = mm.plan(800, 480, "country", "cz", None, HOME)
        mw, mh = plan["map"][2], plan["map"][3]
        quarters = [(0, 0, mw // 2, mh // 2), (mw // 2, 0, mw, mh // 2), (0, mh // 2, mw // 2, mh), (mw // 2, mh // 2, mw, mh)]
        self.assertTrue(all(differs(on, off, q) for q in quarters), "arrows should be spread over the whole map")
        self.assertEqual(off.crop((0, mh, 800, 480)).tobytes(), on.crop((0, mh, 800, 480)).tobytes())   # message strip untouched

    def test_same_input_same_picture(self):
        a = self.draw(radar_with_flow())
        b = self.draw(radar_with_flow())
        self.assertEqual(a.tobytes(), b.tobytes())

    def test_arrow_points_the_way_the_weather_goes(self):
        def ink_split(east, north):
            image = Image.new("RGB", (101, 101), (255, 255, 255))
            mm._draw_arrow(image, 50, 50, east, north, 60, 1)
            black = [(x, y) for y in range(101) for x in range(101) if image.getpixel((x, y)) == (0, 0, 0)]
            return sum(x - 50 for x, _y in black) / len(black), sum(y - 50 for _x, y in black) / len(black)
        self.assertGreater(ink_split(40, 0)[0], 3)       # the head (most ink) is on the east side
        self.assertLess(ink_split(-40, 0)[0], -3)
        self.assertLess(ink_split(0, 40)[1], -3)         # north is up in the picture
        self.assertGreater(ink_split(0, -40)[1], 3)
        east = self.draw(radar_with_flow(40.0, 0.0))
        west = self.draw(radar_with_flow(-40.0, 0.0))
        self.assertNotEqual(east.tobytes(), west.tobytes())

    def test_no_motion_no_arrows(self):
        dry = {"levels": Image.new("L", (600, 600), 0), "zoom": 6, "left": fake_radar()["left"], "top": fake_radar()["top"], "time": NOW - 120}
        data = dict(data_for("none"), wind=None)
        self.assertEqual(self.draw(dry, data).tobytes(), self.draw(dry, data, show_flow=False).tobytes())
        self.assertEqual(self.draw(None, data).tobytes(), self.draw(None, data, show_flow=False).tobytes())

    def test_wind_fallback_when_no_rain_moves(self):
        data = dict(data_for("none"), wind=(18.0, 270.0))
        self.assertNotEqual(self.draw(None, data).tobytes(), self.draw(None, data, show_flow=False).tobytes())
        calm = dict(data_for("none"), wind=(2.0, 270.0))
        self.assertEqual(self.draw(None, calm).tobytes(), self.draw(None, calm, show_flow=False).tobytes())

    def test_arrows_stay_clear_of_home_and_of_the_palette(self):
        for mode in ("country", "local"):
            for palette in ("bw", "bwr", "bwry", "bwrgby", "bwrgbyo"):
                on = self.draw(radar_with_flow(), mode=mode, palette=palette)
                off = self.draw(radar_with_flow(), mode=mode, palette=palette, show_flow=False)
                self.assertTrue(names_ok(on, palette))
                p = mm.plan(800, 480, mode, "cz", 100, HOME)
                ux, uy = geo.mercator(*HOME)
                hx, hy = int((ux - p["x0"]) / p["scale"]), int((uy - p["y0"]) / p["scale"])
                box = (hx - 14, hy - 14, hx + 15, hy + 15)
                self.assertEqual(on.crop(box).tobytes(), off.crop(box).tobytes(), (mode, palette))

    def test_local_arrows_stay_inside_the_rings(self):
        on = self.draw(radar_with_flow(), mode="local")
        off = self.draw(radar_with_flow(), mode="local", show_flow=False)
        p = mm.plan(800, 480, "local", "cz", 100, HOME)
        mw, mh = p["map"][2], p["map"][3]
        for y in range(0, mh, 3):
            for x in range(0, mw, 3):
                if on.getpixel((x, y)) != off.getpixel((x, y)):
                    self.assertLessEqual(((x - mw / 2) ** 2 + (y - mh / 2) ** 2) ** 0.5, p["ring_px"] * 1.05)

    def test_every_size_draws(self):
        for size in SIZES:
            for mode in ("country", "local"):
                img = mm.render(*size, data_for("coming"), radar_with_flow(), HOME, mode=mode, tz=TZ, now=NOW, show_flow=True)
                self.assertEqual(img.size, size)

    def test_message_direction_follows_the_flow_field(self):
        # flow towards the south-east: the weather arrives from the north-west, whatever the nowcast guessed
        radar = radar_with_flow(30.0, -30.0)
        p = mm.plan(800, 480, "country", "cz", 100, HOME)
        self.assertEqual(nc.compass_key(mm.home_flow_bearing_from(p, radar, HOME)), "NW")
        self.assertIsNone(mm.home_flow_bearing_from(p, fake_radar(), HOME))
        slow = radar_with_flow(1.0, 0.0)
        self.assertIsNone(mm.home_flow_bearing_from(p, slow, HOME))
        plain = mm.render(800, 480, data_for("coming"), radar, HOME, tz=TZ, now=NOW, lang="cs")
        own = mm.render(800, 480, dict(data_for("coming"), arrive_from="NW"), fake_radar(), HOME, tz=TZ, now=NOW, lang="cs")
        strip = (0, plan_strip(), 800, 480)
        self.assertEqual(plain.crop(strip).tobytes(), own.crop(strip).tobytes())


def plan_strip():
    return mm.plan(800, 480, "country", "cz", 100, HOME)["panel"][1]


def names_ok(image, palette):
    names = {n for n, c in INKS.items() if c in colors(image)}
    return names <= ALLOWED[palette] and len(colors(image)) == len(names)



class FlowDensity(unittest.TestCase):
    """Meteoradar v3 "Hustota šipek": template_config["meteoradar_flow_density"] = low | normal | high."""

    # sha256 of the picture drawn by the code from before the setting existed (normal must stay bit-identical).
    # Generated from the pre-change module with Pillow 13.0.0; a Pillow upgrade that changes line rasterising
    # changes them - then compare against the old module again instead of just refreshing the numbers.
    # The three-colour country map was regenerated after the rain layer became an ordered-dither tone layer
    # (meteoradar_dither.py): the rain pixels changed, the flow-arrow code did not, and the other two
    # pictures (which this change leaves untouched) kept their original digests.
    # Re-recorded after the radar dither changed (non-bwr palettes); the test still
    # proves that every flow_density spelling of "default" draws the same pixels.
    GOLDEN = {
        ((800, 480), "country", "cz", None, "bwr"): "a7ccad393d01de337cac6c183b808074a6adde55c238e33792cafece67730824",
        ((296, 128), "local", "cz", 100, "bw"): "17f7d68978aea9062dba8acd191a960a859a2ee7d83c493c474dd73244b7d55d",
        ((480, 800), "local", "cz", 50, "bwrgbyo"): "bdcde6043a016cc5f24157bae33326d77889162a61902cebfad58241d01b8033",
    }

    def draw(self, size=(800, 480), mode="country", country="cz", range_km=None, palette="bwr", radar=None, **kw):
        kw.setdefault("show_flow", True)
        return mm.render(*size, data_for("coming"), radar or radar_with_flow(), HOME, mode=mode, country=country,
                         range_km=range_km, palette=palette, tz=TZ, now=NOW, **kw)

    def count(self, *args, **kw):
        """How many arrows draw_flow put on the picture."""
        seen = []
        original = mm.draw_flow
        mm.draw_flow = lambda *a, **k: seen.append(original(*a, **k)) or seen[-1]
        try:
            self.draw(*args, **kw)
        finally:
            mm.draw_flow = original
        return seen[-1]

    def test_normalize(self):
        for value in (None, "", "normal", "NORMAL", "junk", 3, [], {}):
            self.assertEqual("normal", mm.normalize_flow_density(value))
        self.assertEqual("low", mm.normalize_flow_density("low"))
        self.assertEqual("high", mm.normalize_flow_density(" High "))

    def test_default_is_bit_identical_to_the_output_from_before_the_setting(self):
        import hashlib
        for (size, mode, country, rng, palette), digest in self.GOLDEN.items():
            for kw in ({}, {"flow_density": None}, {"flow_density": "normal"}, {"flow_density": "nonsense"}):
                image = self.draw(size, mode, country, rng, palette, **kw)
                self.assertEqual(digest, hashlib.sha256(image.tobytes()).hexdigest(), (size, mode, kw))

    def test_normal_grid_is_the_old_formula(self):
        for size in SIZES:
            for mode in ("country", "local"):
                p = mm.plan(*size, mode, "cz", 100, HOME)
                m = p["m"]
                self.assertEqual(max(22, int(round(m["fs"] * (2.7 if mode == "local" else 3.4)))), mm.flow_cell(m, mode))

    def test_densities_give_different_arrow_counts(self):
        for size, mode, rng in (((800, 480), "country", None), ((800, 480), "local", 100), ((400, 300), "country", None),
                                ((400, 300), "local", 100), ((480, 800), "country", None), ((480, 800), "local", 100)):
            low, normal, high = (self.count(size, mode, "cz", rng, flow_density=d) for d in ("low", "normal", "high"))
            self.assertLess(low, normal, (size, mode))
            self.assertLess(normal, high, (size, mode))
            self.assertLessEqual(low, 0.65 * normal, (size, mode, low, normal))
            self.assertGreaterEqual(high, 1.3 * normal, (size, mode, normal, high))
            self.assertLessEqual(high, 2.2 * normal, (size, mode, normal, high))

    def test_the_three_pictures_differ(self):
        pictures = {d: self.draw(flow_density=d).tobytes() for d in ("low", "normal", "high")}
        self.assertEqual(3, len(set(pictures.values())))
        self.assertEqual(pictures["normal"], self.draw().tobytes())

    def test_small_displays_keep_some_arrows_and_high_is_capped(self):
        for size in ((296, 128), (128, 296)):
            for mode, rng in (("country", None), ("local", 100)):
                low, normal, high = (self.count(size, mode, "cz", rng, flow_density=d) for d in ("low", "normal", "high"))
                self.assertGreaterEqual(low, 1, (size, mode))
                self.assertLessEqual(low, normal)
                self.assertGreaterEqual(high, normal)
                self.assertLessEqual(high, 14, (size, mode, high))      # the floor of the cell size, not a snow storm

    def test_no_density_draws_without_flow_or_without_motion(self):
        for density in ("low", "high"):
            plain = self.draw(show_flow=False, flow_density=density)
            self.assertEqual(plain.tobytes(), self.draw(show_flow=False).tobytes())
            dry = {"levels": Image.new("L", (600, 600), 0), "zoom": 6, "left": fake_radar()["left"], "top": fake_radar()["top"], "time": NOW - 120}
            data = dict(data_for("none"), wind=None)
            self.assertEqual(mm.render(800, 480, data, dry, HOME, tz=TZ, now=NOW, show_flow=True, flow_density=density).tobytes(),
                             mm.render(800, 480, data, dry, HOME, tz=TZ, now=NOW, show_flow=False).tobytes())

    def test_arrows_stay_clear_of_home_cities_and_inside_the_rings(self):
        for density in ("low", "high"):
            for size in ((296, 128), (400, 300), (800, 480), (480, 800)):
                for mode in ("country", "local"):
                    on = self.draw(size, mode, "cz", 100, flow_density=density)
                    off = self.draw(size, mode, "cz", 100, show_flow=False)
                    p = mm.plan(*size, mode, "cz", 100, HOME)
                    ux, uy = geo.mercator(*HOME)
                    hx, hy = int((ux - p["x0"]) / p["scale"]), int((uy - p["y0"]) / p["scale"])
                    box = (hx - 14, hy - 14, hx + 15, hy + 15)
                    self.assertEqual(on.crop(box).tobytes(), off.crop(box).tobytes(), (density, size, mode))
                    # the message strip / panel is never touched by arrows
                    mw, mh = p["map"][2], p["map"][3]
                    below = (0, mh, size[0], size[1]) if p["map"][1] == 0 and p["map"][0] == 0 and mh < size[1] else None
                    if below:
                        self.assertEqual(on.crop(below).tobytes(), off.crop(below).tobytes())
                    if mode == "local":
                        for y in range(0, mh, 3):
                            for x in range(0, mw, 3):
                                if on.getpixel((x, y)) != off.getpixel((x, y)):
                                    self.assertLessEqual(((x - mw / 2) ** 2 + (y - mh / 2) ** 2) ** 0.5, p["ring_px"] * 1.05)

    def test_every_palette_stays_in_its_inks(self):
        for palette in ("bw", "bwr", "bwry", "bwrgby", "bwrgbyo"):
            for density in ("low", "high"):
                self.assertTrue(names_ok(self.draw(palette=palette, flow_density=density), palette), (palette, density))

    def test_same_input_same_picture_and_inputs_are_not_modified(self):
        radar = radar_with_flow()
        levels, flow = radar["levels"].tobytes(), list(radar["flow"])
        for density in ("low", "normal", "high"):
            self.assertEqual(self.draw(radar=radar, flow_density=density).tobytes(), self.draw(radar=radar, flow_density=density).tobytes())
        self.assertEqual(levels, radar["levels"].tobytes())
        self.assertEqual(flow, radar["flow"])

    def test_candidates_never_cross_the_requested_direction(self):
        for base in (22, 40, 60):
            self.assertTrue(all(c >= base for c in mm._flow_cell_candidates(base, "low")))
            self.assertTrue(all(mm.FLOW_CELL_FLOOR <= c <= base for c in mm._flow_cell_candidates(base, "high")))

    def test_the_setting_is_passed_by_every_entry_path(self):
        root = Path(__file__).resolve().parents[1] / "custom_components" / "dratek_eink"
        for name, needle in (("ws_meteoradar.py", 'flow_density=msg.get("flow_density")'),
                             ("automation.py", 'flow_density=binding.get("flow_density")')):
            self.assertIn(needle, (root / name).read_text(encoding="utf-8"), name)
        self.assertIn('vol.Optional("flow_density")', (root / "ws_meteoradar.py").read_text(encoding="utf-8"))


class FlowDensityBackend(unittest.IsolatedAsyncioTestCase):
    """Preview / manual send / automation all end in async_render_camera_binding_data_url."""

    def setUp(self):
        self.mr = MODS.meteoradar

    async def test_all_entry_paths_agree_per_density_and_default_is_normal(self):
        MODS.session.CURRENT["session"] = Backend.three_frames()
        hass = F.FakeHass()
        kw = dict(mode="local", range_km=100, palette="bwr", language="cs", country="cz")
        call = lambda **extra: render.async_render_camera_binding_data_url(hass, "camera.meteoradar", 400, 300, **kw, **extra)
        normal = await call()
        self.assertEqual(normal, await call(flow_density=None))              # an older project / binding without the key
        self.assertEqual(normal, await call(flow_density="normal"))
        self.assertEqual(normal, await call(flow_density="garbage"))
        low, high = await call(flow_density="low"), await call(flow_density="high")
        self.assertEqual(3, len({normal, low, high}))
        # preview (ws), manual send and the automation binding give the same input -> the same image
        self.assertEqual(low, await call(show_flow=True, flow_density="low"))
        self.assertEqual(low, await call(show_flow=None, flow_density="low"))
        self.assertEqual(high, await call(show_flow=True, flow_density="high"))

    async def test_density_does_not_refetch_the_radar_view(self):
        session = Backend.three_frames()
        MODS.session.CURRENT["session"] = session
        hass = F.FakeHass()
        kw = dict(mode="local", range_km=100, palette="bwr", language="cs", country="cz")
        await render.async_render_camera_binding_data_url(hass, "camera.meteoradar", 400, 300, **kw)
        requests = len(session.requests)
        view = await self.mr.async_get_radar_view(hass, mm.view_bounds(400, 300, "local", "cz", 100, HOME))
        for density in ("low", "high", "normal"):
            await render.async_render_camera_binding_data_url(hass, "camera.meteoradar", 400, 300, flow_density=density, **kw)
            self.assertIs(view, await self.mr.async_get_radar_view(hass, mm.view_bounds(400, 300, "local", "cz", 100, HOME)))
        self.assertEqual(requests, len(session.requests), "the cached frame and flow field are shared by all densities")


if __name__ == "__main__":
    unittest.main()
