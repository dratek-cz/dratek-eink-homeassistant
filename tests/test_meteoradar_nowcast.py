"""Isolated tests of the Meteoradar nowcast maths (no Home Assistant, no network).

    PYTHONPATH=<dir with Pillow> python3 -m unittest tests/test_meteoradar_nowcast.py -v
"""
from __future__ import annotations

import sys
import unittest
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import meteoradar_fakes as F  # noqa: E402
import random  # noqa: E402
from PIL import Image, ImageDraw  # noqa: E402

MODS = F.load_package()
nc = MODS.nowcast

NOW = 1800000600.0


def om(slots, wind=(10.0, 270.0)):
    """slots: [(offset_min, mm_per_15min, code, snowy)] relative to NOW, 15 min each."""
    return {
        "slots": [(NOW + off * 60, mm * 4.0, code, snowy) for off, mm, code, snowy in slots],
        "wind": wind,
    }


def dry_om(n=10):
    return om([(-5 + 15 * i, 0.0, 3, False) for i in range(n)])


class Thresholds(unittest.TestCase):
    def test_levels(self):
        for rate, level in ((0.0, 0), (0.09, 0), (0.1, 1), (2.49, 1), (2.5, 2), (7.6, 2), (7.61, 3), (40, 3)):
            self.assertEqual(nc.rate_to_level(rate), level, rate)

    def test_garbage_is_dry(self):
        for value in (None, "x", float("nan"), float("inf") * 0, -3):
            self.assertEqual(nc.rate_to_level(value), 0)

    def test_pixel_classification(self):
        cases = {
            (136, 221, 238, 255): 1,     # 15 dBZ light blue
            (0, 163, 224, 255): 1,       # 20 dBZ
            (0, 98, 149, 255): 1,        # 28 dBZ (about 2.2 mm/h)
            (0, 91, 142, 255): 2,        # 29 dBZ
            (0, 71, 104, 255): 2,        # 34 dBZ
            (255, 238, 0, 255): 2,       # 35 dBZ yellow
            (255, 224, 0, 255): 2,       # 36 dBZ
            (255, 210, 0, 255): 3,       # 37 dBZ
            (255, 68, 0, 255): 3,        # 45 dBZ
            (193, 0, 0, 255): 3,         # 49 dBZ
            (255, 170, 255, 255): 3,     # 55 dBZ
            (206, 192, 135, 150): 0,     # translucent beige clutter (9 dBZ)
            (0, 0, 0, 0): 0,
        }
        for pixel, level in cases.items():
            self.assertEqual(nc.classify_pixel(*pixel), level, pixel)

    def test_marshall_palmer_boundaries(self):
        """The colour cut-offs sit where 2.5 and 7.6 mm/h are (Z = 200 R^1.6)."""
        def dbz(rate):
            import math
            return 10 * math.log10(200 * rate ** 1.6)
        self.assertAlmostEqual(dbz(2.5), 29.4, delta=0.3)
        self.assertAlmostEqual(dbz(7.6), 37.2, delta=0.3)


class RadarFrames(unittest.TestCase):
    def test_levels_from_rgba_and_cleaning(self):
        image = Image.new("RGBA", (40, 40), (0, 0, 0, 0))
        draw = ImageDraw.Draw(image)
        draw.rectangle([5, 5, 20, 20], fill=F.WEAK_RGBA)
        draw.rectangle([10, 10, 15, 15], fill=F.STRONG_RGBA)
        image.putpixel((35, 35), F.MEDIUM_RGBA)                  # one lonely pixel = noise
        draw.rectangle([30, 5, 38, 8], fill=F.NOISE_RGBA)        # clutter
        levels = nc.levels_from_rgba(image)
        self.assertEqual(levels.getpixel((6, 6)), 1)
        self.assertEqual(levels.getpixel((12, 12)), 3)
        self.assertEqual(levels.getpixel((33, 6)), 0)
        cleaned = nc.clean_levels(levels)
        self.assertEqual(cleaned.getpixel((35, 35)), 0)
        self.assertEqual(cleaned.getpixel((12, 12)), 3)

    def test_nearest_echo_distance_and_bearing(self):
        field = Image.new("L", (101, 101), 0)
        field.putpixel((50 - 10, 50), 1)       # 10 px west
        scale = 0.8
        distance, bearing = nc.nearest_echo(field, scale)
        self.assertAlmostEqual(distance, 8.0, places=3)
        self.assertAlmostEqual(bearing, 270.0, places=3)
        self.assertEqual(nc.compass_key(bearing), "W")
        self.assertIsNone(nc.nearest_echo(Image.new("L", (11, 11), 0), scale))

    def test_motion_is_recovered(self):
        scale = 0.8
        old = Image.new("L", (200, 200), 0)
        new = Image.new("L", (200, 200), 0)
        for image, offset in ((old, 0), (new, 12)):          # moved 12 px east in 10 min
            d = ImageDraw.Draw(image)
            d.ellipse([40 + offset, 80, 70 + offset, 104], fill=2)
            d.ellipse([110 + offset, 40, 126 + offset, 60], fill=1)
            d.ellipse([60 + offset, 130, 90 + offset, 150], fill=3)
        east, north = nc.estimate_motion(old, new, 10.0, scale)
        self.assertAlmostEqual(east, 12 * scale * 6, delta=6)        # about 58 km/h
        self.assertAlmostEqual(north, 0, delta=6)

    def test_motion_needs_rain_and_gain(self):
        empty = Image.new("L", (120, 120), 0)
        self.assertIsNone(nc.estimate_motion(empty, empty, 10, 0.8))
        self.assertIsNone(nc.estimate_motion(empty, empty, 0, 0.8))
        different_size = Image.new("L", (60, 60), 0)
        self.assertIsNone(nc.estimate_motion(empty, different_size, 10, 0.8))

    def test_advection_stops_at_field_edge(self):
        field = Image.new("L", (101, 101), 0)
        steps = nc.advection_steps(field, (60.0, 0.0), 0.8, 1000.0, horizon_min=150)
        self.assertTrue(steps)
        self.assertLess(len(steps), 31)          # 60 km/h over 150 min leaves a +-40 km field


class OpenMeteo(unittest.TestCase):
    def test_parse(self):
        base = datetime(2027, 1, 15, 8, 0, tzinfo=timezone.utc)
        data = {
            "minutely_15": {
                "time": ["2027-01-15T08:00", "2027-01-15T08:15", "2027-01-15T08:30", "2027-01-15T08:45"],
                "precipitation": [0.0, 0.4, None, 1.0],
                "snowfall": [0.0, 2.8, 0.0, 0.0],
                "weather_code": [3, 71, 3, 95],
            },
            "current": {"wind_speed_10m": 12.5, "wind_direction_10m": 450},
        }
        parsed = nc.parse_open_meteo(data)
        slots = parsed["slots"]
        self.assertEqual(len(slots), 3)                         # the null slot is a hole, not a zero
        self.assertEqual(slots[0][0], base.timestamp())
        self.assertAlmostEqual(slots[1][1], 1.6)                # 0.4 mm / 15 min = 1.6 mm/h
        self.assertTrue(slots[1][3])                            # 2.8 cm snow = 0.4 mm water
        self.assertFalse(slots[2][3])
        self.assertEqual(slots[2][2], 95)
        self.assertEqual(parsed["wind"], (12.5, 90.0))

    def test_garbage(self):
        for bad in (None, [], "x", {}, {"minutely_15": 3}, {"minutely_15": {"time": [], "precipitation": []}},
                    {"minutely_15": {"time": ["nope"], "precipitation": [1]}},
                    {"minutely_15": {"time": ["2027-01-15T08:00"], "precipitation": [-4]}}):
            self.assertIsNone(nc.parse_open_meteo(bad), bad)


class States(unittest.TestCase):
    def radar(self, home=0, near=None, bearing=None, motion=None, age=120, advection=()):
        return {"time": NOW - age, "home_level": home, "nearest_km": near, "nearest_bearing": bearing,
                "motion": motion, "advection": list(advection)}

    def test_coming(self):
        result = nc.compute_nowcast(NOW, om([(-5, 0, 3, False), (10, 0, 3, False), (25, 1.0, 61, False), (40, 3.0, 61, False),
                                             (55, 0.2, 61, False), (70, 0, 3, False), (85, 0, 3, False), (100, 0, 3, False)]),
                                    self.radar(near=16.0, bearing=270.0, motion=(55.0, 0.0)))
        self.assertEqual(result["state"], "coming")
        self.assertEqual(result["eta_min"], 25)
        self.assertEqual(result["peak_level"], 3)               # 3 mm / 15 min = 12 mm/h
        self.assertAlmostEqual(result["start"], NOW + 25 * 60)
        self.assertAlmostEqual(result["end"], NOW + 70 * 60)
        self.assertEqual(result["arrive_from"], "W")
        self.assertEqual(result["nearest_dir"], "W")
        self.assertEqual(result["source"], "open-meteo")
        self.assertFalse(result["end_open"])

    def test_now_uses_radar_over_forecast(self):
        result = nc.compute_nowcast(NOW, om([(-5, 0, 3, False), (10, 0, 3, False)]), self.radar(home=2))
        self.assertEqual(result["state"], "now")
        self.assertEqual(result["peak_level"], 2)
        result = nc.compute_nowcast(NOW, om([(-5, 0.6, 61, False), (10, 0.6, 61, False), (25, 0, 3, False)]), self.radar(home=0))
        self.assertEqual(result["state"], "coming")          # radar dry at home, current slot wet: about to start
        self.assertEqual(result["eta_min"], 5)

    def test_now_end_time(self):
        result = nc.compute_nowcast(NOW, om([(-5, 1.0, 61, False), (10, 1.0, 61, False), (25, 0, 3, False), (40, 0, 3, False), (55, 0, 3, False)]),
                                    self.radar(home=2))
        self.assertEqual(result["state"], "now")
        self.assertAlmostEqual(result["end"], NOW + 25 * 60)
        self.assertFalse(result["end_open"])
        result = nc.compute_nowcast(NOW, om([(-5 + 15 * i, 1.0, 61, False) for i in range(10)]), self.radar(home=2))
        self.assertTrue(result["end_open"])

    def test_none_and_horizon(self):
        result = nc.compute_nowcast(NOW, dry_om(), self.radar(near=52.0, bearing=225.0))
        self.assertEqual(result["state"], "none")
        self.assertEqual(result["nearest_dir"], "SW")
        self.assertGreaterEqual(result["horizon_min"], 100)

    def test_beyond_horizon_is_dry(self):
        result = nc.compute_nowcast(NOW, om([(-5 + 15 * i, 0.0 if i < 9 else 2.0, 3, False) for i in range(10)]), self.radar())
        self.assertEqual(result["state"], "none")           # rain at +130 min is outside the 2 h promise

    def test_storm_from_model_code_needs_rain(self):
        result = nc.compute_nowcast(NOW, om([(-5, 0, 3, False), (10, 0, 3, False), (25, 3.0, 95, False), (40, 3.0, 95, False)]), self.radar())
        self.assertEqual(result["state"], "storm")
        self.assertEqual(result["storm_basis"], "model")
        self.assertEqual(result["eta_min"], 25)
        # thunder code without any precipitation is NOT a storm
        result = nc.compute_nowcast(NOW, om([(-5, 0, 95, False), (10, 0, 95, False), (25, 0, 95, False)]), self.radar())
        self.assertEqual(result["state"], "none")

    def test_storm_from_home_assistant(self):
        result = nc.compute_nowcast(NOW, dry_om(), self.radar(), ha_condition="lightning-rainy")
        self.assertEqual(result["state"], "storm")
        self.assertEqual(result["storm_basis"], "ha")
        self.assertEqual(result["eta_min"], 0)

    def test_no_lightning_distance_exists(self):
        result = nc.compute_nowcast(NOW, dry_om(), self.radar(), ha_condition="lightning")
        self.assertNotIn("lightning_km", result)
        self.assertNotIn("storm_km", result)

    def test_nodata(self):
        self.assertEqual(nc.compute_nowcast(NOW, None, None)["state"], "nodata")
        stale = self.radar(age=31 * 60)
        self.assertEqual(nc.compute_nowcast(NOW, None, stale)["state"], "nodata")
        self.assertFalse(nc.compute_nowcast(NOW, None, stale)["radar_ok"])
        expired = om([(-300, 0.0, 3, False), (-285, 0.0, 3, False)])
        self.assertEqual(nc.compute_nowcast(NOW, expired, None)["state"], "nodata")

    def test_open_meteo_only(self):
        result = nc.compute_nowcast(NOW, om([(-5, 0, 3, False), (10, 0, 3, False), (25, 1.0, 61, False), (40, 0, 3, False)]), None)
        self.assertEqual(result["state"], "coming")
        self.assertFalse(result["radar_ok"])
        self.assertIsNone(result["nearest_km"])
        self.assertEqual(result["arrive_from"], "W")           # wind fallback

    def test_radar_only_advection_fallback(self):
        steps = [(NOW - 120 + 300 * i, NOW - 120 + 300 * (i + 1), 0.0 if i < 6 else 4.5) for i in range(30)]
        result = nc.compute_nowcast(NOW, None, self.radar(near=30.0, bearing=270.0, motion=(50.0, 0.0), advection=steps))
        self.assertEqual(result["state"], "coming")
        self.assertEqual(result["source"], "advection")
        self.assertIn(result["eta_min"], (26, 27, 28))
        self.assertEqual(result["peak_level"], 2)

    def test_radar_only_without_motion_does_not_invent_eta(self):
        result = nc.compute_nowcast(NOW, None, self.radar(near=20.0, bearing=90.0))
        self.assertEqual(result["state"], "none")
        self.assertIsNone(result["eta_min"])
        self.assertEqual(result["horizon_min"], 0)

    def test_nowcast_frames_preferred(self):
        samples = [(NOW + 600 * i, 0 if i < 2 else 2) for i in range(1, 7)]
        result = nc.compute_nowcast(NOW, dry_om(), self.radar(), radar_nowcast=samples)
        self.assertEqual(result["source"], "nowcast")
        self.assertEqual(result["state"], "coming")
        self.assertEqual(result["eta_min"], 15)               # frame at +20 min covers +15..+25
        # fewer than three frames are not trusted
        result = nc.compute_nowcast(NOW, dry_om(), self.radar(), radar_nowcast=samples[:2])
        self.assertEqual(result["source"], "open-meteo")

    def test_snow_kind(self):
        result = nc.compute_nowcast(NOW, om([(-5, 0, 3, False), (10, 0, 3, False), (25, 1.0, 71, True)]), self.radar())
        self.assertEqual(result["kind"], "snow")
        self.assertEqual(nc.compute_nowcast(NOW, dry_om(), self.radar(), ha_condition="snowy")["kind"], "snow")
        self.assertEqual(nc.compute_nowcast(NOW, dry_om(), self.radar())["kind"], "rain")

    def test_flicker_does_not_end_rain(self):
        slots = om([(-5, 0, 3, False), (10, 1.0, 61, False), (25, 0, 3, False), (40, 1.0, 61, False), (55, 0, 3, False), (70, 0, 3, False)])
        result = nc.compute_nowcast(NOW, slots, self.radar())
        self.assertAlmostEqual(result["end"], NOW + 55 * 60)      # one dry slot in between is bridged


def echo_scene(shift, size=(1000, 800)):
    """Synthetic echoes (seeded blobs with a stronger core), moved by ``shift`` pixels."""
    rnd = random.Random(5)
    image = Image.new("L", size, 0)
    draw = ImageDraw.Draw(image)
    for _ in range(22):
        x, y, r, level = rnd.randint(100, 900), rnd.randint(100, 700), rnd.randint(25, 70), rnd.randint(1, 4)
        draw.ellipse([x + shift[0] - r, y + shift[1] - r * 0.7, x + shift[0] + r, y + shift[1] + r * 0.7], fill=level)
        draw.ellipse([x + shift[0] - r // 2, y + shift[1] - r * 0.3, x + shift[0] + r // 2, y + shift[1] + r * 0.3], fill=level + 1)
    return image


class FlowFieldTests(unittest.TestCase):
    def test_known_shift_is_recovered(self):
        # 20 px east and 10 px north in 30 min at 1.5 km/px = 60 km/h east, 30 km/h north
        cells = nc.flow_field(echo_scene((0, 0)), echo_scene((20, -10)), 30.0, 1.5)
        self.assertIsNotNone(cells)
        self.assertGreaterEqual(len(cells), 10)
        east = sorted(c[2] for c in cells)[len(cells) // 2]
        north = sorted(c[3] for c in cells)[len(cells) // 2]
        self.assertAlmostEqual(east, 60.0, delta=6.0)
        self.assertAlmostEqual(north, 30.0, delta=6.0)

    def test_two_regions_with_different_motion_stay_different(self):
        old, new = echo_scene((0, 0)), echo_scene((0, 0))
        left_old, left_new = echo_scene((0, 0)), echo_scene((16, 0))
        for image, source, box in ((old, left_old, (0, 0, 500, 800)), (new, left_new, (0, 0, 500, 800))):
            image.paste(source.crop(box), box)
        right_new = echo_scene((-16, 0))
        new.paste(right_new.crop((500, 0, 1000, 800)), (500, 0))
        cells = nc.flow_field(old, new, 30.0, 1.5)
        self.assertIsNotNone(cells)
        west = [c[2] for c in cells if c[0] < 380]
        east = [c[2] for c in cells if c[0] > 620]
        self.assertTrue(west and east)
        self.assertGreater(sum(west) / len(west), 20.0)
        self.assertLess(sum(east) / len(east), -20.0)

    def test_dry_or_unchanged_gives_nothing(self):
        dry = Image.new("L", (1000, 800), 0)
        self.assertIsNone(nc.flow_field(dry, dry, 30.0, 1.5))
        still = echo_scene((0, 0))
        self.assertIsNone(nc.flow_field(still, still.copy(), 30.0, 1.5))     # nothing moved: no arrows
        self.assertIsNone(nc.flow_field(dry, echo_scene((0, 0)), 30.0, 1.5))   # appeared from nowhere
        self.assertIsNone(nc.flow_field(still, still, 0.0, 1.5))
        self.assertIsNone(nc.flow_field(still, Image.new("L", (10, 10), 0), 30.0, 1.5))

    def test_noise_does_not_make_arrows(self):
        rnd = random.Random(1)
        def noise():
            image = Image.new("L", (1000, 800), 0)
            px = image.load()
            for _ in range(60000):
                px[rnd.randrange(1000), rnd.randrange(800)] = 1
            return image
        cells = nc.flow_field(noise(), noise(), 30.0, 1.5)
        self.assertTrue(cells is None or len(cells) <= 3)

    def test_stable_for_same_input(self):
        a = nc.flow_field(echo_scene((0, 0)), echo_scene((14, 6)), 30.0, 1.5)
        b = nc.flow_field(echo_scene((0, 0)), echo_scene((14, 6)), 30.0, 1.5)
        self.assertEqual(a, b)

    def test_flow_at_is_smooth_and_needs_neighbours(self):
        cells = [(100.0, 100.0, 40.0, 0.0), (140.0, 100.0, 50.0, 10.0)]
        east, north = nc.flow_at(cells, 120.0, 100.0, 60.0)
        self.assertAlmostEqual(east, 45.0, places=3)
        self.assertAlmostEqual(north, 5.0, places=3)
        self.assertIsNone(nc.flow_at(cells, 900.0, 900.0, 60.0))
        self.assertIsNone(nc.flow_at(None, 0.0, 0.0, 60.0))


if __name__ == "__main__":
    unittest.main()
