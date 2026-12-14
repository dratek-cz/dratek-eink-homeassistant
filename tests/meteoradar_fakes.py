"""Model data and fake services for the Meteoradar tests and the offline renders.

No Home Assistant, no network: a FakeSession answers the very URLs meteoradar.py
requests (RainViewer index + tiles, Open-Meteo) from a small weather SCENARIO, so
the real fetch -> classify -> compute -> render chain runs end to end on invented
weather. Used by tests/test_meteoradar_*.py and
design-proposal/meteoradar-v2/build/render_real.py.
"""

from __future__ import annotations

import importlib
import io
import json
import math
import sys
import types
from datetime import datetime, timezone
from pathlib import Path

from PIL import Image

PKG_DIR = Path(__file__).resolve().parents[1] / "custom_components" / "dratek_eink"

# Universal Blue colours of three representative dBZ values (see color-schemes table)
WEAK_RGBA = (0, 163, 224, 255)       # 20 dBZ
MEDIUM_RGBA = (0, 85, 136, 255)      # 30 dBZ
STRONG_RGBA = (255, 170, 0, 255)     # 40 dBZ
NOISE_RGBA = (206, 192, 135, 150)    # 9 dBZ drizzle clutter (must be ignored)

LEVEL_RGBA = {1: WEAK_RGBA, 2: MEDIUM_RGBA, 3: STRONG_RGBA}


_LOADED = None


def load_package():
    """Import the integration modules without Home Assistant (stub package + stub session).

    Idempotent: test modules run in one process share one set of modules (and one fake session).
    """
    global _LOADED
    if _LOADED is not None:
        return _LOADED
    for key in [k for k in sys.modules if k == "dratek_eink" or k.startswith("dratek_eink.")]:
        del sys.modules[key]
    package = types.ModuleType("dratek_eink")
    package.__path__ = [str(PKG_DIR)]
    sys.modules["dratek_eink"] = package
    session_module = types.ModuleType("dratek_eink.http_session")
    session_module.CURRENT = {"session": None, "calls": 0}

    def async_get_session(hass):            # the one accessor the radar code must use
        session_module.CURRENT["calls"] += 1
        return session_module.CURRENT["session"]

    session_module.async_get_session = async_get_session
    sys.modules["dratek_eink.http_session"] = session_module
    for name in ("homeassistant", "homeassistant.core", "homeassistant.components", "homeassistant.components.camera"):
        sys.modules.setdefault(name, types.ModuleType(name))
    sys.modules["homeassistant.core"].HomeAssistant = object
    modules = types.SimpleNamespace(
        render=importlib.import_module("dratek_eink.render"),
        meteoradar=importlib.import_module("dratek_eink.meteoradar"),
        nowcast=importlib.import_module("dratek_eink.meteoradar_nowcast"),
        mrender=importlib.import_module("dratek_eink.meteoradar_render"),
        session=session_module,
    )
    _LOADED = modules
    return modules


# ---------------------------------------------------------------------------
# Scenarios: blobs are (east km, north km, rx, ry, peak mm/h, rotation deg)
# ---------------------------------------------------------------------------
THRESHOLDS = (0.3, 2.5, 7.6)

FAR = [(-150, 36, 26, 12, 5, 20), (-118, -72, 22, 12, 2.5, 0), (104, -62, 18, 10, 1.5, 0), (150, 70, 16, 9, 2, 20)]

SCENARIOS: dict[str, dict] = {
    "coming": {
        "blobs": [(-33, 5, 11, 8, 14, 15), (-18, -41, 10, 7, 1.6, 0), (44, 34, 8, 6, 6, -20), (-62, 26, 18, 9, 1.0, 30)] + FAR,
        "velocity": (55.0, 0.0),
        "om": [(20, 62, 3.0)],             # wet from +20 min to +62 min, peak 3 mm / 15 min = 12 mm/h
        "code": 61,
    },
    "none": {
        "blobs": [(-76, -46, 13, 9, 4, 20), (52, 52, 7, 5, 1.4, 0), (104, -62, 14, 9, 1.5, 0), (-150, 28, 20, 12, 5, 0)],
        "velocity": (30.0, 0.0),
        "om": [],
        "code": 3,
    },
    "now": {
        "blobs": [(-4, 3, 13, 9, 9, 10), (30, 26, 10, 7, 3, 0), (-40, -36, 9, 7, 1.3, 0), (-18, 22, 8, 6, 2.0, 0)] + FAR,
        "velocity": (30.0, 0.0),
        "om": [(-10, 25, 1.0)],
        "code": 61,
    },
    "storm": {
        "blobs": [(-36.8, 4, 8, 6.5, 30, 12), (-50, 2, 13, 8, 3, 10), (-22, -38, 9, 7, 1.6, 0), (48, 36, 8, 6, 5, -20)] + FAR,
        "velocity": (55.0, 0.0),
        "om": [(25, 70, 3.0)],
        "code": 95,
    },
}


def scene_rate(blobs, x_km: float, y_km: float) -> float:
    xw = x_km + 2.5 * math.sin(y_km / 9.0 + 1.0)
    yw = y_km + 2.5 * math.sin(x_km / 11.0)
    total = 0.0
    for cx, cy, rx, ry, peak, rot in blobs:
        th = math.radians(rot)
        c, s = math.cos(th), math.sin(th)
        u = (xw - cx) * c + (yw - cy) * s
        v = -(xw - cx) * s + (yw - cy) * c
        total += peak * math.exp(-(u * u / (rx * rx) + v * v / (ry * ry)))
    return total


def rate_level(rate: float) -> int:
    return 3 if rate >= THRESHOLDS[2] else 2 if rate >= THRESHOLDS[1] else 1 if rate >= THRESHOLDS[0] else 0


def shifted(blobs, east_km: float, north_km: float):
    return [(cx + east_km, cy + north_km, rx, ry, pk, rot) for cx, cy, rx, ry, pk, rot in blobs]


# ---------------------------------------------------------------------------
# Fake HTTP session
# ---------------------------------------------------------------------------
class FakeResponse:
    def __init__(self, status: int, body: bytes):
        self.status = status
        self._body = body

        class _Content:
            async def iter_chunked(_self, size):
                for i in range(0, len(body), size):
                    yield body[i:i + size]

        self.content = _Content()

    async def __aenter__(self):
        return self

    async def __aexit__(self, *exc):
        return False


class FakeSession:
    """Answers RainViewer + Open-Meteo requests from a scenario; counts every request."""

    def __init__(self, scenario: dict, now: float, geo_for, *, fail: set[str] | None = None, index_extra: dict | None = None,
                 host: str = "https://tilecache.rainviewer.com", om_override=None):
        self.scenario = scenario
        self.now = now
        self.geo_for = geo_for          # () -> nowcast_crop_geometry(lat, lon)
        self.fail = fail or set()       # {"index", "tiles", "om"}
        self.requests: list[str] = []
        self.index_extra = index_extra or {}
        self.host = host
        self.om_override = om_override
        self.frame_times = [now - 130 - 600, now - 130]
        self.paths = ["/v2/radar/aaaa1111", "/v2/radar/bbbb2222"]

    def get(self, url, timeout=None, **kwargs):
        self.requests.append(url)
        if "weather-maps.json" in url:
            if "index" in self.fail:
                return FakeResponse(503, b"")
            radar = {
                "past": [{"time": int(t), "path": p} for t, p in zip(self.frame_times, self.paths)],
                "nowcast": self.index_extra.get("nowcast", []),
            }
            return FakeResponse(200, json.dumps({"version": "2.0", "generated": int(self.now), "host": self.host, "radar": radar}).encode())
        if "open-meteo" in url:
            if "om" in self.fail:
                return FakeResponse(500, b"oops")
            return FakeResponse(200, json.dumps(self.om_override if self.om_override is not None else self.open_meteo_answer()).encode())
        if "/512/6/" in url or "/512/" in url:
            if "tiles" in self.fail:
                return FakeResponse(404, b"")
            return FakeResponse(200, self.tile_png(url))
        return FakeResponse(404, b"")

    # -- Open-Meteo ----------------------------------------------------------
    def open_meteo_answer(self) -> dict:
        sc = self.scenario
        base = int(self.now // 900) * 900 - 900            # one past slot, as requested (past_minutely_15=1)
        times, precip, codes, snow = [], [], [], []
        for i in range(11):
            start = base + i * 900
            amount = 0.0
            for begin, end, peak in sc["om"]:
                b, e = self.now + begin * 60, self.now + end * 60
                if start + 900 > b and start < e:
                    amount = max(amount, peak)
            times.append(datetime.fromtimestamp(start, timezone.utc).strftime("%Y-%m-%dT%H:%M"))
            precip.append(amount)
            codes.append(sc.get("code", 3) if amount > 0 else 3)
            snow.append(0.0)
        return {
            "minutely_15": {"time": times, "precipitation": precip, "weather_code": codes, "snowfall": snow},
            "current": {"wind_speed_10m": 18.0, "wind_direction_10m": 270},
        }

    # -- RainViewer tiles ----------------------------------------------------
    def tile_png(self, url: str) -> bytes:
        if "/512/6/" not in url:                      # other zooms (full-map views): an empty tile
            buffer = io.BytesIO()
            Image.new("RGBA", (512, 512), (0, 0, 0, 0)).save(buffer, format="PNG")
            return buffer.getvalue()
        parts = url.split("/512/6/")[1].split("/")
        tile_x, tile_y = int(parts[0]), int(parts[1])
        frame_index = self.paths.index(next(p for p in self.paths if p in url)) if any(p in url for p in self.paths) else 1
        age_min = (self.now - 130 - self.frame_times[frame_index]) / 60.0 + 0.0
        vx, vy = self.scenario["velocity"]
        # an older frame has the rain further back (upstream)
        blobs = shifted(self.scenario["blobs"], -vx * (self.frame_times[1] - self.frame_times[frame_index]) / 3600.0,
                        -vy * (self.frame_times[1] - self.frame_times[frame_index]) / 3600.0)
        geo = self.geo_for()
        scale = geo["scale"]
        hx, hy = geo["home_px"]
        image = Image.new("RGBA", (512, 512), (0, 0, 0, 0))
        px = image.load()
        step = 2                                    # model field is smooth: evaluate every 2nd pixel
        for j in range(0, 512, step):
            y_km = -((tile_y * 512 + j) - hy) * scale
            if abs(y_km) > 135:
                continue
            for i in range(0, 512, step):
                x_km = ((tile_x * 512 + i) - hx) * scale
                if abs(x_km) > 135:
                    continue
                level = rate_level(scene_rate(blobs, x_km, y_km))
                if level:
                    color = LEVEL_RGBA[level]
                    for dj in range(step):
                        for di in range(step):
                            px[i + di, j + dj] = color
        buffer = io.BytesIO()
        image.save(buffer, format="PNG")
        return buffer.getvalue()


class FakeState:
    def __init__(self, entity_id: str, state: str):
        self.entity_id = entity_id
        self.state = state
        self.attributes = {}


class FakeHass:
    class _Config:
        latitude = 50.04
        longitude = 15.78
        time_zone = "Europe/Prague"

    def __init__(self, weather_state: str = "cloudy", with_weather: bool = True):
        self.config = self._Config()
        self.weather_state = weather_state
        self.with_weather = with_weather
        outer = self

        class _States:
            def async_all(self, domain=None):
                if outer.with_weather and domain in (None, "weather"):
                    return [FakeState("weather.home", outer.weather_state)]
                return []

        self.states = _States()
        self.executor_jobs = 0

    async def async_add_executor_job(self, func, *args):
        self.executor_jobs += 1
        return func(*args)


def make_session(mods, scenario_name: str, now: float, **kwargs) -> FakeSession:
    scenario = SCENARIOS[scenario_name]
    hass = FakeHass()
    geo = lambda: mods.meteoradar.nowcast_crop_geometry(hass.config.latitude, hass.config.longitude)  # noqa: E731
    return FakeSession(scenario, now, geo, **kwargs)
