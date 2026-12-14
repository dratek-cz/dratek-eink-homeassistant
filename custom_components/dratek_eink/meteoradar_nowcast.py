"""Pure "when and how hard will it rain at home" logic for the Meteoradar template.

No network, no Home Assistant: everything here takes already-downloaded data
(RainViewer radar tiles decoded to Pillow images, an Open-Meteo answer parsed to
plain lists) and returns plain dicts, so it is unit-testable offline.
meteoradar.py does the fetching and caching and calls into this module.

Sources, in the order the state prefers them
    1. RainViewer ``radar.nowcast`` frames - sampled at the home pixel (RainViewer
       currently publishes none, so this is normally skipped).
    2. Open-Meteo ``minutely_15`` precipitation at the home position - the
       timeline of "when and how much" (a weather MODEL with radar assimilation).
    3. Radar advection: the motion of the echoes between the last two RainViewer
       frames, extrapolated as a frozen field - a rough fallback when Open-Meteo
       is unreachable.
RainViewer ``radar.past`` (the latest frame) decides "is it raining right now at
home", provides the map, the distance of the nearest echo and its bearing.

Lightning is NOT measured anywhere. The storm state comes only from a weather
model code (WMO 95/96/99 with precipitation) or from a weather.* entity of Home
Assistant reporting lightning; it never carries a distance.
"""

from __future__ import annotations

import math
from collections import deque
from typing import Any, Iterable

from PIL import Image, ImageChops, ImageStat

# Intensity levels (mm/h): weak < 2.5, medium 2.5 .. 7.6, strong > 7.6.
WEAK_MAX = 2.5
MEDIUM_MAX = 7.6
WET_MIN_RATE = 0.1          # mm/h; Open-Meteo reports in 0.1 mm per 15 min steps
HORIZON_MIN = 120           # how far ahead the template speaks
REPRESENTATIVE_RATE = {1: 1.0, 2: 4.5, 3: 10.0}   # mm/h stand-in for a radar level
STORM_CODES = (95, 96, 99)
STORM_HA_CONDITIONS = ("lightning", "lightning-rainy")
SNOW_HA_CONDITIONS = ("snowy", "snowy-rainy")

# Radar field geometry: native RainViewer zoom-6 pixels around home.
FIELD_RADIUS_KM = 100
MIN_BLOB_PX = 8             # echoes smaller than this are noise (about 5 km2)


def rate_to_level(rate: float) -> int:
    """0 dry, 1 weak, 2 medium, 3 strong for a rate in mm/h."""
    try:
        rate = float(rate)
    except (TypeError, ValueError):
        return 0
    if not math.isfinite(rate) or rate < WET_MIN_RATE:
        return 0
    if rate < WEAK_MAX:
        return 1
    if rate <= MEDIUM_MAX:
        return 2
    return 3


# ---------------------------------------------------------------------------
# RainViewer "Universal Blue" pixels -> level
# ---------------------------------------------------------------------------
# Colour table: https://www.rainviewer.com/api/color-schemes.html (dBZ -> RGBA).
#   <  15 dBZ : translucent beige (alpha 0x49..0xbe)   - drizzle / clutter, ignored
#   15..28 dBZ: opaque light to mid blue               - weak     (< 2.5 mm/h)
#   29..34 dBZ: opaque dark blue, G <= 0x5b            - medium
#   35..36 dBZ: yellow (G 0xee, 0xe0)                  - medium   (5.6 .. 6.8 mm/h)
#   >= 37 dBZ : orange .. red .. maroon .. pink/white  - strong   (> 7.6 mm/h)
# Rates use Marshall-Palmer Z = 200 R^1.6.
_PIXEL_LEVEL: dict[int, int] = {}


def classify_pixel(r: int, g: int, b: int, a: int) -> int:
    """Precipitation level (0..3) of one RainViewer Universal Blue pixel."""
    if a < 250:
        return 0
    key = (r << 16) | (g << 8) | b
    cached = _PIXEL_LEVEL.get(key)
    if cached is not None:
        return cached
    if b > r:                      # the blue family: 15..34 dBZ
        level = 2 if g <= 95 else 1
    else:                          # yellow .. red .. pink
        level = 2 if (g >= 215 and r >= 240 and b < 60) else 3
    if len(_PIXEL_LEVEL) < 4096:
        _PIXEL_LEVEL[key] = level
    return level


def levels_from_rgba(image: Image.Image) -> Image.Image:
    """'L' image of levels 0..3 from an RGBA radar crop."""
    rgba = image.convert("RGBA")
    raw = rgba.tobytes()
    out = bytearray(len(raw) // 4)
    classify = classify_pixel
    index = 0
    for offset in range(0, len(raw), 4):
        if raw[offset + 3] >= 250:
            out[index] = classify(raw[offset], raw[offset + 1], raw[offset + 2], 255)
        index += 1
    return Image.frombytes("L", rgba.size, bytes(out))


def levels_fine_from_rgba(image: Image.Image) -> Image.Image:
    """'L' image of fine levels 0..5 from an RGBA radar view (fast: PIL channel maths only).

    1 light blue, 2 mid blue, 3 dark blue or yellow, 4 orange, 5 red / pink / white.
    Folding 1-2 -> 1, 3 -> 2, 4-5 -> 3 gives exactly ``classify_pixel``.
    """
    from PIL import ImageChops

    r, g, b, a = image.convert("RGBA").split()
    opaque = a.point(lambda v: 255 if v >= 250 else 0)
    blue = ImageChops.multiply(ImageChops.subtract(b, r).point(lambda v: 255 if v > 0 else 0), opaque)
    warm = ImageChops.subtract(opaque, blue)
    g_ge96 = g.point(lambda v: 255 if v >= 96 else 0)
    g_ge145 = g.point(lambda v: 255 if v >= 145 else 0)
    g_le95 = ImageChops.invert(g_ge96)
    pink = b.point(lambda v: 255 if v >= 128 else 0)
    yellow = ImageChops.multiply(
        ImageChops.multiply(r.point(lambda v: 255 if v >= 240 else 0), g.point(lambda v: 255 if v >= 215 else 0)),
        b.point(lambda v: 255 if v < 60 else 0),
    )
    out = Image.new("L", image.size, 0)
    out.paste(5, mask=warm)
    out.paste(4, mask=ImageChops.multiply(warm, g_ge96))
    out.paste(5, mask=ImageChops.multiply(warm, pink))
    out.paste(3, mask=ImageChops.multiply(warm, yellow))
    out.paste(1, mask=blue)
    out.paste(2, mask=ImageChops.multiply(blue, ImageChops.invert(g_ge145)))
    out.paste(3, mask=ImageChops.multiply(blue, g_le95))
    return out


def _blue_dbz_lut() -> list[int]:
    """G channel of the blue family (about one shade per dBZ, G 221 .. 71) -> dBZ * 4 (15 .. 34 dBZ)."""
    return [int(round(4 * (15.0 + 19.0 * max(0.0, min(1.0, (221 - g) / 150.0))))) for g in range(256)]


def _warm_dbz_lut() -> list[int]:
    """G channel of yellow -> orange -> red (G 238 .. 0) -> dBZ * 4 (35 .. 52 dBZ)."""
    return [int(round(4 * (35.0 + 17.0 * max(0.0, min(1.0, (238 - g) / 238.0))))) for g in range(256)]


def intensity_from_rgba(image: Image.Image) -> Image.Image:
    """'L' image of the radar intensity as dBZ * 4 (0 = no echo) from an RGBA radar view.

    The RainViewer "Universal Blue" scale is ordered by intensity: ~20 blue shades for 15..34 dBZ
    (lighter = weaker), then yellow, orange, red, maroon, and pink / white for the hardest echoes.
    The colour is ordered along that scale, so the result is a fine gradient, not 3-5 levels.
    PIL channel maths only (fast), same opaque / blue / warm split as ``levels_fine_from_rgba``.
    """
    r, g, b, a = image.convert("RGBA").split()
    opaque = a.point(lambda v: 255 if v >= 250 else 0)
    blue = ImageChops.multiply(ImageChops.subtract(b, r).point(lambda v: 255 if v > 0 else 0), opaque)
    warm = ImageChops.subtract(opaque, blue)
    pink = ImageChops.multiply(warm, b.point(lambda v: 255 if v >= 128 else 0))
    maroon = ImageChops.multiply(warm, r.point(lambda v: 255 if v < 190 else 0))
    out = Image.new("L", image.size, 0)
    out.paste(g.point(_warm_dbz_lut()), mask=warm)
    out.paste(216, mask=maroon)
    out.paste(220, mask=pink)
    out.paste(g.point(_blue_dbz_lut()), mask=blue)
    return out


def fold_fine_levels(image: Image.Image) -> Image.Image:
    """Fine levels 0..5 -> the classic 0..3."""
    return image.point([0, 1, 1, 2, 3, 3] + [3] * 250)


def remove_small_blobs(mask: bytearray, width: int, height: int, min_px: int) -> None:
    """Zero every 8-connected group of non-zero cells smaller than ``min_px``."""
    if min_px <= 1:
        return
    seen = bytearray(width * height)
    for start in range(width * height):
        if not mask[start] or seen[start]:
            continue
        seen[start] = 1
        group = [start]
        queue = deque([start])
        while queue:
            cell = queue.popleft()
            cy, cx = divmod(cell, width)
            for ny in (cy - 1, cy, cy + 1):
                if ny < 0 or ny >= height:
                    continue
                for nx in (cx - 1, cx, cx + 1):
                    if nx < 0 or nx >= width:
                        continue
                    n = ny * width + nx
                    if mask[n] and not seen[n]:
                        seen[n] = 1
                        group.append(n)
                        queue.append(n)
        if len(group) < min_px:
            for cell in group:
                mask[cell] = 0


def clean_levels(levels: Image.Image, min_px: int = MIN_BLOB_PX) -> Image.Image:
    """Drop speckle: a level survives only where a blob of >= min_px cells carries it."""
    width, height = levels.size
    raw = bytearray(levels.tobytes())
    result = bytearray(len(raw))
    for level in (1, 2, 3):
        mask = bytearray(1 if value >= level else 0 for value in raw)
        remove_small_blobs(mask, width, height, min_px)
        for i, value in enumerate(mask):
            if value:
                result[i] = level
    return Image.frombytes("L", levels.size, bytes(result))


def km_per_pixel(latitude: float, zoom: int = 6, tile_size: int = 512) -> float:
    """Ground size of one Web Mercator pixel at this latitude."""
    return 40075.017 * math.cos(math.radians(latitude)) / (tile_size * (2 ** zoom))


# ---------------------------------------------------------------------------
# Field summaries
# ---------------------------------------------------------------------------
def field_center(field: Image.Image) -> tuple[int, int]:
    return field.width // 2, field.height // 2


def home_level(field: Image.Image, radius_px: int = 1) -> int:
    """Strongest level within ~1 px (0.8 km) of home."""
    cx, cy = field_center(field)
    best = 0
    for y in range(max(0, cy - radius_px), min(field.height, cy + radius_px + 1)):
        for x in range(max(0, cx - radius_px), min(field.width, cx + radius_px + 1)):
            best = max(best, field.getpixel((x, y)))
    return best


def nearest_echo(field: Image.Image, scale_km: float, min_level: int = 1) -> tuple[float, float] | None:
    """(distance km, bearing degrees clockwise from north) of the nearest echo."""
    width, height = field.size
    cx, cy = field_center(field)
    raw = field.tobytes()
    best = None
    best_d2 = None
    for index, value in enumerate(raw):
        if value >= min_level:
            y, x = divmod(index, width)
            d2 = (x - cx) ** 2 + (y - cy) ** 2
            if best_d2 is None or d2 < best_d2:
                best_d2 = d2
                best = (x, y)
    if best is None:
        return None
    dx = best[0] - cx
    dy = best[1] - cy
    distance = math.hypot(dx, dy) * scale_km
    bearing = (math.degrees(math.atan2(dx, -dy)) + 360.0) % 360.0
    return distance, bearing


def estimate_motion(old: Image.Image, new: Image.Image, minutes: float, scale_km: float) -> tuple[float, float] | None:
    """Echo motion between two level fields as (east, north) km/h, or None.

    Brute-force shift search on a 2x reduced copy (Pillow only, no numpy), then a
    +-1 px refinement at full size. Rejected when either frame has too little
    rain to track, when nothing matches better than "no motion" by a margin, or
    when the result is meteorologically absurd (> 120 km/h).
    """
    if minutes <= 0 or old.size != new.size:
        return None
    weight = 80
    a_full = old.point(lambda v: v * weight)
    b_full = new.point(lambda v: v * weight)
    width, height = a_full.size
    if ImageStat.Stat(b_full.point(lambda v: 255 if v else 0)).sum[0] / 255 < 40:
        return None
    if ImageStat.Stat(a_full.point(lambda v: 255 if v else 0)).sum[0] / 255 < 40:
        return None

    def sad(a: Image.Image, b: Image.Image, dx: int, dy: int) -> float:
        # new[y, x] ~ old[y - dy, x - dx]
        w, h = a.size
        box_new = (max(0, dx), max(0, dy), w + min(0, dx), h + min(0, dy))
        box_old = (max(0, -dx), max(0, -dy), w + min(0, -dx), h + min(0, -dy))
        area = (box_new[2] - box_new[0]) * (box_new[3] - box_new[1])
        if area < (w * h) // 3:
            return float("inf")
        diff = ImageChops.difference(b.crop(box_new), a.crop(box_old))
        return ImageStat.Stat(diff).sum[0] / area

    # Max plausible displacement: 120 km/h over `minutes`.
    limit_px = int(min(width // 3, math.ceil(120.0 * minutes / 60.0 / scale_km)))
    half = max(2, limit_px // 2)
    a_small = a_full.reduce(2)
    b_small = b_full.reduce(2)
    best = (float("inf"), 0, 0)
    baseline = sad(a_small, b_small, 0, 0)
    for dy in range(-half, half + 1):
        for dx in range(-half, half + 1):
            value = sad(a_small, b_small, dx, dy)
            if value < best[0] - 1e-9 or (abs(value - best[0]) <= 1e-9 and dx * dx + dy * dy < best[1] ** 2 + best[2] ** 2):
                best = (value, dx, dy)
    cx, cy = best[1] * 2, best[2] * 2
    best_full = (float("inf"), cx, cy)
    for dy in range(cy - 2, cy + 3):
        for dx in range(cx - 2, cx + 3):
            value = sad(a_full, b_full, dx, dy)
            if value < best_full[0]:
                best_full = (value, dx, dy)
    base_full = sad(a_full, b_full, 0, 0)
    if not math.isfinite(best_full[0]) or not math.isfinite(base_full):
        return None
    if (best_full[1] or best_full[2]) and best_full[0] > base_full * 0.85:
        return None                      # not clearly better than "stood still"
    _, dx, dy = best_full
    east = dx * scale_km * 60.0 / minutes
    north = -dy * scale_km * 60.0 / minutes
    if math.hypot(east, north) > 120.0:
        return None
    return east, north


def flow_field(
    old: Image.Image, new: Image.Image, minutes: float, km_per_px: float, *,
    max_work: int = 360, block: int = 18, stride: int = 14,
) -> list[tuple[float, float, float, float]] | None:
    """Local motion of the echoes between two level rasters of the SAME window.

    -> [(x, y, east km/h, north km/h)], x/y in pixels of ``new``; None when no
    reliable motion can be told (dry, noise, ambiguous). Block matching on a
    reduced copy (Pillow only): every window with enough rain is shifted over the
    older frame, the shift with the smallest difference wins, sub-pixel by a
    parabola. Windows are dropped when the match is not clearly better than "it
    stood still" or than the average candidate, or when they disagree with their
    neighbours (vector median), so a patch of noise never makes an arrow.
    """
    if minutes <= 0 or km_per_px <= 0 or old.size != new.size or min(new.size) < 2 * block:
        return None
    factor = max(1, int(math.ceil(max(new.size) / float(max_work))))
    weight = 40
    a = old.point(lambda v: min(255, v * weight))
    b = new.point(lambda v: min(255, v * weight))
    if factor > 1:
        a, b = a.reduce(factor), b.reduce(factor)
    width, height = b.size
    work_km = km_per_px * factor
    reach = int(min(10, math.ceil(90.0 * minutes / 60.0 / work_km)))
    if reach < 1 or width < 2 * block or height < 2 * block:
        return None
    area = block * block
    found: list[tuple[int, int, float, float]] = []
    for y in range(reach, height - block - reach + 1, stride):
        for x in range(reach, width - block - reach + 1, stride):
            target = b.crop((x, y, x + block, y + block))
            wet_new = sum(1 for v in target.tobytes() if v)
            if wet_new < 0.08 * area:
                continue
            table: dict[tuple[int, int], float] = {}
            for dy in range(-reach, reach + 1):
                for dx in range(-reach, reach + 1):
                    ref = a.crop((x - dx, y - dy, x - dx + block, y - dy + block))
                    table[(dx, dy)] = ImageStat.Stat(ImageChops.difference(target, ref)).sum[0] / area
            best = min(table, key=lambda k: (table[k], k[0] * k[0] + k[1] * k[1]))
            still = table[(0, 0)]
            mean = sum(table.values()) / len(table)
            if best == (0, 0) or table[best] > 0.8 * still or table[best] > 0.75 * mean:
                continue
            if abs(best[0]) == reach or abs(best[1]) == reach:
                continue                                  # at the edge of the search: not a minimum
            sub = [0.0, 0.0]
            for axis in (0, 1):
                lo = table.get((best[0] - 1, best[1]) if axis == 0 else (best[0], best[1] - 1))
                hi = table.get((best[0] + 1, best[1]) if axis == 0 else (best[0], best[1] + 1))
                mid = table[best]
                if lo is not None and hi is not None and lo + hi - 2 * mid > 1e-9:
                    sub[axis] = max(-0.5, min(0.5, 0.5 * (lo - hi) / (lo + hi - 2 * mid)))
            dx, dy = best[0] + sub[0], best[1] + sub[1]
            east = dx * work_km * 60.0 / minutes
            north = -dy * work_km * 60.0 / minutes
            if math.hypot(east, north) > 120.0:
                continue
            found.append((x + block // 2, y + block // 2, east, north))
    if len(found) < 3:
        return None
    # vector median of the neighbourhood: windows that disagree with it are noise
    radius = 2.6 * stride
    kept: list[tuple[float, float, float, float]] = []
    for px, py, east, north in found:
        near = [(e, n) for qx, qy, e, n in found if math.hypot(qx - px, qy - py) <= radius]
        if len(near) < 2:
            continue
        med_e = sorted(e for e, _n in near)[len(near) // 2]
        med_n = sorted(n for _e, n in near)[len(near) // 2]
        if math.hypot(east - med_e, north - med_n) > max(12.0, 0.5 * math.hypot(med_e, med_n)):
            continue
        kept.append((float(px * factor), float(py * factor), east, north))
    return kept if len(kept) >= 3 else None


def flow_at(
    cells: list[tuple[float, float, float, float]] | None, x: float, y: float, sigma: float,
    min_weight: float = 0.45,
) -> tuple[float, float] | None:
    """Smooth (east, north) km/h at a point: gaussian-weighted mean of nearby cells, or None."""
    if not cells or sigma <= 0:
        return None
    total = east = north = 0.0
    for cx, cy, e, n in cells:
        d2 = ((cx - x) ** 2 + (cy - y) ** 2) / (sigma * sigma)
        if d2 > 9.0:
            continue
        w = math.exp(-d2)
        total += w
        east += w * e
        north += w * n
    if total < min_weight:
        return None
    return east / total, north / total


def advection_steps(
    field: Image.Image, motion: tuple[float, float], scale_km: float, frame_ts: float,
    horizon_min: int = HORIZON_MIN + 30, step_min: int = 5,
) -> list[tuple[float, float, float]]:
    """Frozen-field extrapolation sampled at home: [(start_ts, end_ts, rate mm/h)].

    Stops where the upstream point leaves the field (the horizon beyond is then
    simply unknown, not dry).
    """
    cx, cy = field_center(field)
    east, north = motion
    steps: list[tuple[float, float, float]] = []
    for minute in range(0, horizon_min + 1, step_min):
        shift_east = east * minute / 60.0
        shift_north = north * minute / 60.0
        px = cx - shift_east / scale_km
        py = cy + shift_north / scale_km
        ix, iy = int(round(px)), int(round(py))
        if ix < 1 or iy < 1 or ix >= field.width - 1 or iy >= field.height - 1:
            break
        level = max(
            field.getpixel((ix + ox, iy + oy)) for ox in (-1, 0, 1) for oy in (-1, 0, 1)
        )
        steps.append((
            frame_ts + minute * 60.0,
            frame_ts + (minute + step_min) * 60.0,
            REPRESENTATIVE_RATE.get(level, 0.0),
        ))
    return steps


def summarize_field(
    field: Image.Image, frame_ts: float, scale_km: float, previous: Image.Image | None = None,
    previous_ts: float | None = None,
) -> dict[str, Any]:
    """Everything the state needs from one cleaned radar level field."""
    near = nearest_echo(field, scale_km)
    motion = None
    if previous is not None and previous_ts is not None and frame_ts > previous_ts:
        try:
            motion = estimate_motion(previous, field, (frame_ts - previous_ts) / 60.0, scale_km)
        except Exception:
            motion = None
    summary: dict[str, Any] = {
        "time": frame_ts,
        "home_level": home_level(field),
        "nearest_km": None if near is None else near[0],
        "nearest_bearing": None if near is None else near[1],
        "motion": motion,
        "advection": [],
    }
    if motion is not None:
        summary["advection"] = advection_steps(field, motion, scale_km, frame_ts)
    return summary


# ---------------------------------------------------------------------------
# Open-Meteo
# ---------------------------------------------------------------------------
def parse_open_meteo(data: object) -> dict[str, Any] | None:
    """Slots and wind from an Open-Meteo answer requested with timezone=UTC.

    -> {"slots": [(start_ts, rate mm/h, weather_code, snowy)], "wind": (kmh, from_deg) | None}
    or None when nothing usable came back.
    """
    from datetime import datetime, timezone

    if not isinstance(data, dict):
        return None
    block = data.get("minutely_15")
    if not isinstance(block, dict):
        return None
    times = block.get("time")
    precip = block.get("precipitation")
    if not isinstance(times, list) or not isinstance(precip, list) or not times:
        return None
    codes = block.get("weather_code") if isinstance(block.get("weather_code"), list) else []
    snow = block.get("snowfall") if isinstance(block.get("snowfall"), list) else []
    slots: list[tuple[float, float, int, bool]] = []
    for index, (stamp, value) in enumerate(zip(times, precip)):
        try:
            start = datetime.fromisoformat(str(stamp)).replace(tzinfo=timezone.utc).timestamp()
            amount = float(value)
        except (TypeError, ValueError):
            continue            # null (model gap) or garbage: leave a hole, never invent 0
        if not math.isfinite(amount) or amount < 0:
            continue
        try:
            code = int(codes[index]) if index < len(codes) and codes[index] is not None else 0
        except (TypeError, ValueError):
            code = 0
        try:
            snowfall_cm = float(snow[index]) if index < len(snow) and snow[index] is not None else 0.0
        except (TypeError, ValueError):
            snowfall_cm = 0.0
        # Open-Meteo: snowfall (cm) / 7 = water equivalent in mm.
        snowy = amount > 0 and (snowfall_cm / 7.0) >= 0.5 * amount
        slots.append((start, amount * 4.0, code, snowy))     # 15 min -> mm/h
    if not slots:
        return None
    wind = None
    current = data.get("current")
    if isinstance(current, dict):
        try:
            speed = float(current.get("wind_speed_10m"))
            direction = float(current.get("wind_direction_10m"))
            if math.isfinite(speed) and math.isfinite(direction):
                wind = (max(0.0, speed), direction % 360.0)
        except (TypeError, ValueError):
            wind = None
    return {"slots": slots, "wind": wind}


# ---------------------------------------------------------------------------
# The state
# ---------------------------------------------------------------------------
COMPASS = ("N", "NE", "E", "SE", "S", "SW", "W", "NW")


def compass_key(bearing: float) -> str:
    return COMPASS[int(((bearing % 360.0) + 22.5) // 45) % 8]


def _episode(slots: Iterable[tuple[float, float, float]], now: float, horizon_end: float) -> dict[str, Any] | None:
    """First wet period at/after ``now`` from [(start, end, rate)] slots.

    One dry slot between wet ones does not end the period (showers flicker).
    -> {"start", "end" (None: still wet at the end of the data), "peak_rate"}
    """
    ordered = sorted((s for s in slots if s[1] > now and s[0] < horizon_end), key=lambda s: s[0])
    first = None
    for index, (start, end, rate) in enumerate(ordered):
        if rate >= WET_MIN_RATE:
            first = index
            break
    if first is None:
        return None
    start = max(ordered[first][0], now)
    end = ordered[first][1]
    peak = ordered[first][2]
    gap = 0
    last_wet_end = end
    previous_end = end
    for start_i, end_i, rate in ordered[first + 1:]:
        if start_i - previous_end > 60:      # a hole in the data
            break
        previous_end = end_i
        if rate >= WET_MIN_RATE:
            peak = max(peak, rate)
            last_wet_end = end_i
            gap = 0
        else:
            gap += 1
            if gap >= 2 or end_i - last_wet_end > 1200:
                break
    open_end = last_wet_end >= ordered[-1][1] - 1 and ordered[-1][2] >= WET_MIN_RATE
    return {
        "start": start,
        "end": None if open_end else last_wet_end,
        "peak_rate": peak,
        "first_slot_start": ordered[first][0],
    }


def compute_nowcast(
    now: float,
    open_meteo: dict[str, Any] | None,
    radar: dict[str, Any] | None,
    *,
    ha_condition: str = "",
    radar_nowcast: list[tuple[float, int]] | None = None,
    radar_max_age_s: float = 30 * 60,
) -> dict[str, Any]:
    """The whole answer the template shows.

    ``radar`` is a summarize_field() dict (or None), ``open_meteo`` a
    parse_open_meteo() dict (or None), ``radar_nowcast`` [(ts, level)] samples at
    home from RainViewer's own nowcast frames (usually empty).
    Never raises on missing data: with neither source the state is ``nodata``.
    """
    horizon_end = now + HORIZON_MIN * 60
    radar_ok = bool(radar) and (now - float(radar.get("time") or 0)) <= radar_max_age_s
    om_slots = (open_meteo or {}).get("slots") or []
    om_ok = bool(om_slots) and max(s[0] for s in om_slots) + 900 > now
    result: dict[str, Any] = {
        "state": "nodata", "eta_min": None, "start": None, "end": None, "end_open": False,
        "peak_level": 0, "peak_rate": 0.0, "nearest_km": None, "nearest_dir": None,
        "arrive_from": None, "kind": "rain", "radar_time": None, "radar_ok": radar_ok,
        "om_ok": om_ok, "source": None, "horizon_min": 0, "wind": (open_meteo or {}).get("wind"),
        "storm_basis": None, "motion": None,
    }
    if radar_ok:
        result["radar_time"] = radar["time"]
        result["nearest_km"] = radar.get("nearest_km")
        if radar.get("nearest_bearing") is not None:
            result["nearest_dir"] = compass_key(radar["nearest_bearing"])
        result["motion"] = radar.get("motion")
    if not radar_ok and not om_ok:
        return result

    # --- timeline slots from the preferred source ---------------------------
    slots: list[tuple[float, float, float]] = []
    source = None
    if radar_nowcast and len(radar_nowcast) >= 3:
        for ts, level in sorted(radar_nowcast):
            slots.append((ts - 300, ts + 300, REPRESENTATIVE_RATE.get(int(level), 0.0)))
        if slots and slots[-1][1] > now + 20 * 60:
            source = "nowcast"
        else:
            slots = []
    if source is None and om_ok:
        slots = [(s[0], s[0] + 900, s[1]) for s in om_slots]
        source = "open-meteo"
    if source is None and radar_ok and radar.get("advection"):
        slots = [tuple(step) for step in radar["advection"]]
        source = "advection"
    result["source"] = source
    covered_until = max((s[1] for s in slots), default=now)
    result["horizon_min"] = int(max(0, min(HORIZON_MIN, (covered_until - now) / 60)))
    # two hours in eight 15-minute buckets for the portrait timeline: (start, level | None)
    bucket_start = (now // 900) * 900
    timeline = []
    for index in range(8):
        b0, b1 = bucket_start + index * 900, bucket_start + (index + 1) * 900
        if not slots or b0 >= covered_until:
            timeline.append((b0, None))
            continue
        rates = [s[2] for s in slots if s[0] < b1 and s[1] > b0]
        timeline.append((b0, rate_to_level(max(rates)) if rates else 0))
    result["timeline"] = timeline
    result["timeline_start"] = bucket_start

    # --- precipitation kind -------------------------------------------------
    kind = "snow" if ha_condition in SNOW_HA_CONDITIONS else "rain"
    wet_om = [s for s in om_slots if s[1] >= WET_MIN_RATE and s[0] + 900 > now]
    if wet_om:
        kind = "snow" if min(wet_om, key=lambda s: s[0])[3] else "rain"
    result["kind"] = kind

    # --- right now ----------------------------------------------------------
    if radar_ok:
        now_level = int(radar.get("home_level") or 0)
    else:
        current = next((s for s in slots if s[0] <= now < s[1]), None)
        now_level = rate_to_level(current[2]) if current else 0
    raining_now = now_level > 0

    episode = _episode(slots, now, horizon_end)

    # --- storm: model code or Home Assistant, never invented ------------------
    storm_eta = None
    if ha_condition in STORM_HA_CONDITIONS:
        storm_eta = 0.0
        result["storm_basis"] = "ha"
    else:
        for start, rate, code, _snow in om_slots:
            if code in STORM_CODES and rate >= WET_MIN_RATE and start + 900 > now and start < now + 60 * 60:
                storm_eta = max(0.0, (start - now) / 60.0)
                result["storm_basis"] = "model"
                break

    if raining_now:
        result["state"] = "now"
        result["peak_level"] = now_level
        if episode is not None and episode["start"] - now <= 900:
            result["peak_level"] = max(now_level, rate_to_level(episode["peak_rate"]))
            result["peak_rate"] = episode["peak_rate"]
            result["end"] = episode["end"]
            result["end_open"] = episode["end"] is None
            result["start"] = now
        else:
            result["end_open"] = False
        result["eta_min"] = 0
    elif episode is not None:
        result["state"] = "coming"
        result["start"] = episode["start"]
        result["end"] = episode["end"]
        result["end_open"] = episode["end"] is None
        result["peak_rate"] = episode["peak_rate"]
        result["peak_level"] = rate_to_level(episode["peak_rate"])
        # A forecast slot that is already wet while the radar shows dry at home:
        # the rain is about to start, never "in 0 minutes".
        result["eta_min"] = max(5, int(math.ceil((episode["start"] - now) / 60.0 - 1e-6)))
    else:
        result["state"] = "none"

    if storm_eta is not None and (raining_now or episode is not None or result["storm_basis"] == "ha"):
        result["state"] = "storm"
        result["eta_min"] = int(round(storm_eta))
        if result["peak_level"] == 0:
            result["peak_level"] = max(now_level, 1)

    # --- where from -----------------------------------------------------------
    motion = result["motion"]
    if motion is not None and math.hypot(*motion) >= 5.0:
        # echoes move TOWARD (east, north); they arrive FROM the opposite side
        bearing_from = (math.degrees(math.atan2(-motion[0], -motion[1])) + 360.0) % 360.0
        result["arrive_from"] = compass_key(bearing_from)
    elif result["nearest_dir"] and (result["nearest_km"] or 999) <= 80:
        result["arrive_from"] = result["nearest_dir"]
    elif result["wind"] and result["wind"][0] >= 5.0:
        result["arrive_from"] = compass_key(result["wind"][1])
    return result
