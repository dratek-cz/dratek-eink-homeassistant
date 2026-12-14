"""Isolated tests of the Meteoradar data layer: sources, fallbacks, cache, limits.

Runs the real meteoradar.py fetch code against a fake HTTP session that answers the
RainViewer / Open-Meteo URLs from a model weather scenario (tests/meteoradar_fakes.py).
No Home Assistant, no network.

    PYTHONPATH=<dir with Pillow> python3 -m unittest tests/test_meteoradar_fetch.py -v
"""
from __future__ import annotations

import asyncio
import re
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import meteoradar_fakes as F  # noqa: E402

MODS = F.load_package()
mr = MODS.meteoradar
NOW = 1800000600.0


class Clock:
    """Stands in for the `time` module inside meteoradar.py (never touches asyncio's clock)."""

    def __init__(self, wall: float = NOW):
        self.wall = wall
        self.mono = 1000.0

    def time(self):
        return self.wall

    def monotonic(self):
        return self.mono

    def advance(self, seconds: float):
        self.wall += seconds
        self.mono += seconds


class Base(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.clock = Clock()
        self._real_time = mr.time
        mr.time = self.clock
        mr.reset_nowcast_cache()
        MODS.session.CURRENT["calls"] = 0

    def tearDown(self):
        mr.time = self._real_time
        mr.reset_nowcast_cache()

    def session(self, scenario="coming", **kwargs):
        s = F.make_session(MODS, scenario, NOW, **kwargs)
        MODS.session.CURRENT["session"] = s
        return s

    async def nowcast(self, hass=None):
        return await mr.async_get_nowcast(hass or F.FakeHass(), now=self.clock.time())


class HappyPath(Base):
    async def test_all_sources_combine(self):
        s = self.session()
        result = await self.nowcast()
        nowcast = result["nowcast"]
        self.assertEqual(nowcast["state"], "coming")
        self.assertEqual(nowcast["source"], "open-meteo")
        self.assertEqual(nowcast["eta_min"], 20)
        self.assertEqual(nowcast["peak_level"], 3)
        self.assertTrue(nowcast["radar_ok"] and nowcast["om_ok"])
        self.assertAlmostEqual(nowcast["nearest_km"], 16, delta=3)
        self.assertEqual(nowcast["arrive_from"], "W")
        self.assertAlmostEqual(nowcast["motion"][0], 55.0, delta=8)       # estimated from two frames
        self.assertIsNotNone(result["field"])
        self.assertEqual(result["field"].size[0], result["field"].size[1])
        self.assertGreater(MODS.session.CURRENT["calls"], 0)             # went through http_session

    async def test_request_budget_and_cache(self):
        s = self.session()
        await self.nowcast()
        first = list(s.requests)
        tiles = [u for u in first if "/512/" in u]
        self.assertEqual(len([u for u in first if "weather-maps.json" in u]), 1)
        self.assertEqual(len([u for u in first if "open-meteo" in u]), 1)
        self.assertLessEqual(len(tiles), 8)                              # 2 frames x at most 4 tiles
        self.assertLessEqual(len(first), 10)
        # displays refreshing right after each other cost nothing
        for _ in range(5):
            await self.nowcast()
        self.assertEqual(s.requests, first)
        # after the index TTL only the (cheap) index is asked again; same frames -> no tiles, Open-Meteo still cached
        self.clock.advance(mr.NOWCAST_INDEX_TTL_S + 1)
        await self.nowcast()
        added = s.requests[len(first):]
        self.assertEqual([("weather-maps.json" in u) for u in added], [True])
        # after the Open-Meteo TTL it is refetched once
        self.clock.advance(mr.OPEN_METEO_TTL_S + 1)
        await self.nowcast()
        added = s.requests[len(first):]
        self.assertEqual(len([u for u in added if "open-meteo" in u]), 1)
        self.assertEqual(len([u for u in added if "/512/" in u]), 0)

    async def test_new_frame_fetches_only_new_tiles(self):
        s = self.session()
        await self.nowcast()
        before = len(s.requests)
        self.clock.advance(mr.NOWCAST_INDEX_TTL_S + 1)
        s.paths = [s.paths[1], "/v2/radar/cccc3333"]           # one new frame, one carried over
        s.frame_times = [s.frame_times[1], s.frame_times[1] + 600]
        await self.nowcast()
        new_tiles = [u for u in s.requests[before:] if "/512/" in u]
        self.assertTrue(new_tiles)
        self.assertTrue(all("cccc3333" in u for u in new_tiles))
        self.assertLessEqual(len(new_tiles), 4)

    async def test_concurrent_displays_share_one_fetch(self):
        s = self.session()
        results = await asyncio.gather(*(self.nowcast() for _ in range(6)))
        self.assertEqual(len({r["nowcast"]["state"] for r in results}), 1)
        self.assertEqual(len([u for u in s.requests if "open-meteo" in u]), 1)
        self.assertEqual(len([u for u in s.requests if "weather-maps.json" in u]), 1)

    async def test_field_cache_is_bounded(self):
        s = self.session()
        for n in range(8):
            self.clock.advance(mr.NOWCAST_INDEX_TTL_S + 1)
            s.paths = [f"/v2/radar/old{n:04d}", f"/v2/radar/new{n:04d}"]
            s.frame_times = [NOW - 130 - 600 + n * 600, NOW - 130 + n * 600]
            await self.nowcast()
        self.assertLessEqual(len(mr._nowcast_state["fields"]), mr.MAX_FIELD_CACHE)

    async def test_demo_precipitation_stays_off(self):
        self.assertIs(mr.DEMO_PRECIPITATION, False)

    async def test_uses_the_integration_session_helper(self):
        source = Path(mr.__file__).read_text(encoding="utf-8")
        self.assertNotIn("async_get_clientsession", source)
        self.assertIn("async_get_session", source)


class SourceFailures(Base):
    async def test_open_meteo_down_radar_still_gives_an_answer(self):
        s = self.session(fail={"om"})
        nowcast = (await self.nowcast())["nowcast"]
        self.assertFalse(nowcast["om_ok"])
        self.assertTrue(nowcast["radar_ok"])
        self.assertEqual(nowcast["source"], "advection")
        self.assertEqual(nowcast["state"], "coming")
        self.assertTrue(10 <= nowcast["eta_min"] <= 40, nowcast["eta_min"])    # the weak edge reaches home before the core

    async def test_radar_down_open_meteo_still_gives_an_answer(self):
        self.session(fail={"tiles"})
        result = await self.nowcast()
        self.assertFalse(result["nowcast"]["radar_ok"])
        self.assertIsNone(result["field"])
        self.assertEqual(result["nowcast"]["state"], "coming")
        self.assertEqual(result["nowcast"]["source"], "open-meteo")
        self.session(fail={"index"})
        mr.reset_nowcast_cache()
        result = await self.nowcast()
        self.assertEqual(result["nowcast"]["state"], "coming")
        self.assertFalse(result["nowcast"]["radar_ok"])

    async def test_everything_down_is_nodata_and_not_hammered(self):
        s = self.session(fail={"index", "tiles", "om"})
        result = await self.nowcast()
        self.assertEqual(result["nowcast"]["state"], "nodata")
        self.assertIsNone(result["field"])
        count = len(s.requests)
        self.assertLessEqual(count, 3)
        for _ in range(5):
            await self.nowcast()
        self.assertEqual(len(s.requests), count)                   # failure TTL: no retry storm
        self.clock.advance(mr.NOWCAST_FAILURE_TTL_S + 1)
        await self.nowcast()
        self.assertGreater(len(s.requests), count)                 # ... but it does retry later

    async def test_recovery_after_outage(self):
        s = self.session(fail={"index", "tiles", "om"})
        self.assertEqual((await self.nowcast())["nowcast"]["state"], "nodata")
        s.fail = set()
        self.clock.advance(mr.NOWCAST_FAILURE_TTL_S + 1)
        self.assertEqual((await self.nowcast())["nowcast"]["state"], "coming")

    async def test_stale_data_is_used_then_dropped(self):
        s = self.session()
        self.assertEqual((await self.nowcast())["nowcast"]["state"], "coming")
        s.fail = {"index", "tiles", "om"}
        self.clock.advance(mr.OPEN_METEO_TTL_S + 1)                # caches expired, sources dead
        nowcast = (await self.nowcast())["nowcast"]
        self.assertTrue(nowcast["om_ok"] or nowcast["radar_ok"])    # last good answer bridges the outage
        self.clock.advance(2 * 60 * 60)                             # hours later nothing is trustworthy
        self.assertEqual((await self.nowcast())["nowcast"]["state"], "nodata")

    async def test_garbage_answers_never_raise(self):
        s = self.session(om_override={"minutely_15": "banana"})
        nowcast = (await self.nowcast())["nowcast"]
        self.assertFalse(nowcast["om_ok"])
        self.assertTrue(nowcast["radar_ok"])


class Safety(Base):
    async def test_foreign_tile_host_is_refused(self):
        s = self.session(host="https://evil.example.com")
        nowcast = (await self.nowcast())["nowcast"]
        self.assertEqual([u for u in s.requests if "evil.example.com" in u], [])
        self.assertFalse(nowcast["radar_ok"])
        self.assertTrue(nowcast["om_ok"])

    async def test_oversized_tile_is_rejected(self):
        s = self.session()
        original = s.tile_png
        s.tile_png = lambda url: b"\0" * (mr.MAX_TILE_BYTES + 10)
        nowcast = (await self.nowcast())["nowcast"]
        self.assertFalse(nowcast["radar_ok"])
        self.assertTrue(nowcast["om_ok"])

    async def test_undecodable_tile_is_rejected(self):
        s = self.session()
        s.tile_png = lambda url: b"not a png"
        nowcast = (await self.nowcast())["nowcast"]
        self.assertFalse(nowcast["radar_ok"])

    async def test_tile_geometry_is_small_everywhere(self):
        for lat, lon in ((50.04, 15.78), (0.0, 0.0), (-33.9, 151.2), (64.1, -21.9), (69.6, 18.9), (35.7, 139.7), (50.0, 179.9), (50.0, -179.9)):
            geo = mr.nowcast_crop_geometry(lat, lon)
            self.assertLessEqual(len(geo["tx"]) * len(geo["ty"]), 4, (lat, lon))
            self.assertLessEqual(geo["size"], 521)

    async def test_nowcast_frames_are_sampled_and_capped(self):
        frames = [{"time": int(NOW) + 600 * (i + 1), "path": f"/v2/radar/nc{i:04d}"} for i in range(12)]
        s = self.session(index_extra={"nowcast": frames})
        nowcast = (await self.nowcast())["nowcast"]
        nc_tiles = [u for u in s.requests if "/nc0" in u]
        self.assertEqual(len(nc_tiles), mr.MAX_NOWCAST_FRAMES)       # one tile per frame, capped
        self.assertEqual(nowcast["state"] in ("coming", "now", "none", "storm"), True)

    async def test_no_weather_entity_is_fine(self):
        self.session()
        nowcast = (await self.nowcast(F.FakeHass(with_weather=False)))["nowcast"]
        self.assertEqual(nowcast["state"], "coming")

    async def test_home_assistant_lightning_gives_storm(self):
        self.session("none")
        nowcast = (await self.nowcast(F.FakeHass("lightning")))["nowcast"]
        self.assertEqual(nowcast["state"], "storm")
        self.assertEqual(nowcast["storm_basis"], "ha")


class Scenarios(Base):
    async def test_each_scenario(self):
        expected = {"coming": "coming", "none": "none", "now": "now", "storm": "storm"}
        for name, state in expected.items():
            mr.reset_nowcast_cache()
            self.session(name)
            nowcast = (await self.nowcast())["nowcast"]
            self.assertEqual(nowcast["state"], state, name)


if __name__ == "__main__":
    unittest.main()
