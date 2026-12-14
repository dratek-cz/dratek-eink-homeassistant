"""Meteoradar, third design: the MAP is the hero and fills the whole slot.

Two kinds of one picture (``mode``):

* ``country`` - the chosen country (or Central Europe / Europe) as large as the
  slot allows: its outline heavy, the neighbours thin right up to the edge,
  radar precipitation across the whole map, home marker, a few orientation cities.
* ``local``   - the surroundings of home: home in the centre, two labelled range
  rings (25/50, 50/100 or 100/200 km), borders and nearby towns.

Landscape: map on top, one narrow strip below it with the message ("Déšť za
20 min") and its detail. Portrait: map on top at full width, below it the
message and a two-hour precipitation timeline. The radar time and the intensity
legend are small tags in map corners chosen so they cover neither home nor the
chosen country.

Everything is drawn in exact master inks without antialiasing (baked bitmap
font, unsmoothed shapes), so the picture is already palette-clean: bw / bwr /
bwry / bwrgby / bwrgbyo. The precipitation is the fine radar intensity,
error-diffused (Floyd-Steinberg, as for pictures) onto the display's ink ladder -
see meteoradar_dither.py; borders, rings, labels and arrows are drawn over it.

Pure Pillow + stdlib; no Home Assistant, no numpy.
"""

from __future__ import annotations

import math
from datetime import tzinfo
from typing import Any

from PIL import Image, ImageChops, ImageDraw, ImageFilter

from . import meteoradar_dither as dither
from . import meteoradar_geo as geo
from . import meteoradar_nowcast as nc
from . import meteoradar_render as mr

WHITE = (255, 255, 255)
BLACK = (0, 0, 0)
RED = (220, 20, 12)
YELLOW = (244, 196, 0)
GREEN = (26, 143, 60)
BLUE = (28, 79, 160)
ORANGE = (240, 120, 0)

RANGES_KM = (50, 100, 200)
DEFAULT_RANGE_KM = 100
TILE_SIZE = 512

# Precipitation looks per palette, weakest first: (first fine level, style, ink, second ink).
# Fine levels 1..5 come from meteoradar_nowcast.classify_fine (1-2 weak, 3 medium, 4-5 strong).
RAMPS: dict[str, tuple[tuple[int, str, tuple[int, int, int], tuple[int, int, int] | None], ...]] = {
    "bw": ((1, "dots", BLACK, None), (3, "checker", BLACK, None), (4, "solid", BLACK, None)),
    "bwr": ((1, "dots", RED, None), (3, "solid", RED, None), (4, "outline", RED, None)),
    "bwry": ((1, "solid", YELLOW, None), (3, "checker", RED, YELLOW), (4, "solid", RED, None), (5, "outline", RED, None)),
    "bwrgby": ((1, "solid", BLUE, None), (2, "solid", GREEN, None), (3, "solid", YELLOW, None),
               (4, "checker", RED, YELLOW), (5, "solid", RED, None)),
    "bwrgbyo": ((1, "solid", BLUE, None), (2, "solid", GREEN, None), (3, "solid", YELLOW, None),
                (4, "solid", ORANGE, None), (5, "solid", RED, None)),
}


def normalize_palette(palette: str | None) -> str:
    key = str(palette or "bwr").lower()
    return key if key in RAMPS else "bwr"


def normalize_mode(mode: str | None) -> str:
    return "local" if str(mode or "").lower() == "local" else "country"


def normalize_range(value: Any) -> int:
    try:
        number = float(value)
    except (TypeError, ValueError):
        return DEFAULT_RANGE_KM
    if not math.isfinite(number):
        return DEFAULT_RANGE_KM
    return min(RANGES_KM, key=lambda km: abs(km - number))


def _accent(palette: str) -> tuple[int, int, int]:
    return BLACK if palette == "bw" else RED


def _water(palette: str) -> tuple[int, int, int]:
    """Ink of the rain drop / snowflake pictogram."""
    if palette == "bw":
        return BLACK
    return BLUE if palette in ("bwrgby", "bwrgbyo") else RED


# ---------------------------------------------------------------------------
# Layout
# ---------------------------------------------------------------------------
def metrics(width: int, height: int) -> dict[str, Any]:
    """Line weights and type sizes for a slot; ``ref`` is its limiting side."""
    portrait = width < height * 0.9
    ref = width if portrait else min(width, height)
    if ref < 176:
        fs, hu = 10, 1
    elif ref < 250:
        fs, hu = 11, 1
    elif ref < 340:
        fs, hu = 12, 2
    elif ref < 440:
        fs, hu = 14, 2
    elif ref < 560:
        fs, hu = 16, 2
    elif ref < 900:
        fs, hu = 20, 3
    else:
        fs, hu = 28, 4
    return {
        "portrait": portrait, "ref": ref, "fs": fs, "hu": hu,
        "u": 1 if ref < 340 else 2 if ref < 900 else 3,            # raster cell of the rain patterns
        "thin": 1 if ref < 560 else 2 if ref < 1000 else 3,        # neighbours, rings, plates
        "thick": 2 if ref < 250 else 3 if ref < 560 else 4 if ref < 1000 else 6,   # the chosen country
        "rule": 1 if ref < 176 else 2 if ref < 560 else 3 if ref < 1000 else 4,
    }


def plan(
    width: int, height: int, mode: str = "country", country: str = "cz", range_km: Any = DEFAULT_RANGE_KM,
    home: tuple[float, float] | None = None,
) -> dict[str, Any]:
    """Rectangles of the slot and the map view (unit Mercator origin + scale per pixel)."""
    width, height = max(8, int(width)), max(8, int(height))
    mode = normalize_mode(mode)
    m = metrics(width, height)
    ref = m["ref"]
    view_name = geo.view_key(country)
    box = geo.view_box(view_name)
    if m["portrait"]:
        if mode == "local":
            map_h = min(int(height * 0.56), int(width * 1.35))
        else:
            aspect = (box[2] - box[0]) / max(1e-9, box[3] - box[1])
            map_h = int(round(width / aspect + width * 0.22))
            map_h = max(int(height * 0.40), min(int(height * 0.56), map_h))
        map_h = max(24, min(height - 8, map_h))
        map_rect = (0, 0, width, map_h)
        panel = (0, map_h, width, height - map_h)
        strip_h = 0
    else:
        if ref < 150:
            strip_h = 24
        elif ref < 176:
            strip_h = 26
        else:
            strip_h = int(round(ref * 0.125))
        strip_h = max(12, min(strip_h, height // 3))
        map_rect = (0, 0, width, height - strip_h)
        panel = (0, height - strip_h, width, strip_h)
    mw, mh = map_rect[2], map_rect[3]
    range_km = normalize_range(range_km)
    ring_px = 0.0
    if mode == "local":
        ring_px = max(8.0, 0.44 * min(mw, mh))
        lat = float(home[0]) if home else 50.0
        scale = range_km * geo.unit_per_km(lat) / ring_px
        cx, cy = geo.mercator(home[0], home[1]) if home else geo.mercator(50.0, 15.0)
    else:
        pad = max(m["thick"] + 3, int(round(min(mw, mh) * 0.055)))
        scale = max((box[2] - box[0]) / max(8, mw - 2 * pad), (box[3] - box[1]) / max(8, mh - 2 * pad))
        cx, cy = (box[0] + box[2]) / 2.0, (box[1] + box[3]) / 2.0
    x0, y0 = cx - mw / 2.0 * scale, cy - mh / 2.0 * scale
    north, west = geo.inverse_mercator(x0, y0)
    south, east = geo.inverse_mercator(x0 + mw * scale, y0 + mh * scale)
    return {
        "width": width, "height": height, "mode": mode, "country": view_name, "range_km": range_km,
        "m": m, "map": map_rect, "panel": panel, "strip_h": strip_h, "ring_px": ring_px,
        "x0": x0, "y0": y0, "scale": scale, "bounds": (north, west, south, east),
    }


def view_bounds(width: int, height: int, mode: str, country: str, range_km: Any, home: tuple[float, float] | None) -> tuple[float, float, float, float]:
    """(north, west, south, east) the radar has to cover for this slot."""
    return plan(width, height, mode, country, range_km, home)["bounds"]


# ---------------------------------------------------------------------------
# Small drawing helpers
# ---------------------------------------------------------------------------
def _intersects(a: tuple[int, int, int, int], b: tuple[int, int, int, int]) -> bool:
    return a[0] < b[2] and b[0] < a[2] and a[1] < b[3] and b[1] < a[3]


def _text_halo(image: Image.Image, x: int, baseline: int, text: str, size: int, color=BLACK, halo=WHITE, spread: int = 1) -> None:
    for dx in range(-spread, spread + 1):
        for dy in range(-spread, spread + 1):
            if dx or dy:
                mr.draw_text(image, x + dx, baseline + dy, text, size, halo)
    mr.draw_text(image, x, baseline, text, size, color)


def _cap(size: int) -> int:
    """Height of a capital letter of the baked font at ``size``."""
    return int(round(mr.font_size(size) * 0.72))


def _pattern(kind: str, width: int, height: int, u: int) -> Image.Image:
    return mr._pattern(kind, width, height, u)


def _erode(mask: Image.Image, size: int) -> Image.Image:
    width, height = mask.size
    padded = Image.new("L", (width + 2 * size, height + 2 * size), 0)
    padded.paste(mask, (size, size))
    return padded.filter(ImageFilter.MinFilter(size | 1)).crop((size, size, size + width, size + height))


def paint_ramp(image: Image.Image, masks: list[Image.Image], origin: tuple[int, int], u: int, palette: str) -> None:
    """Paint nested masks (``masks[k]`` = step k or stronger) with the palette's ramp."""
    ramp = RAMPS[palette]
    ox, oy = origin
    for (_first, style, ink, second), mask in zip(ramp, masks):
        width, height = mask.size
        if style == "dots":
            image.paste(ink, (ox, oy), ImageChops.multiply(mask, _pattern("dots", width, height, u)))
        elif style == "checker":
            if second is not None:
                image.paste(second, (ox, oy), mask)
            else:
                image.paste(WHITE, (ox, oy), mask)
            image.paste(ink, (ox, oy), ImageChops.multiply(mask, _pattern("checker", width, height, u)))
        else:
            image.paste(ink, (ox, oy), mask)
            if style == "outline":
                edge = ImageChops.subtract(mask, _erode(mask, 2 * u + 1))
                image.paste(BLACK, (ox, oy), edge)


def _swatch(image: Image.Image, x: int, y: int, w: int, h: int, step: int, u: int, palette: str) -> None:
    ramp = RAMPS[palette]
    full, empty = Image.new("L", (w, h), 255), Image.new("L", (w, h), 0)
    paint_ramp(image, [full if k <= step else empty for k in range(len(ramp))], (x, y), u, palette)
    ImageDraw.Draw(image).rectangle([x, y, x + w - 1, y + h - 1], outline=BLACK, width=1)


# ---------------------------------------------------------------------------
# Precipitation masks
# ---------------------------------------------------------------------------
def precipitation_masks(radar: dict[str, Any] | None, p: dict[str, Any], palette: str) -> list[Image.Image] | None:
    """Clean 0/255 masks of the map rectangle, one per ramp step (nested), or None."""
    if not radar or not isinstance(radar.get("levels"), Image.Image):
        return None
    levels: Image.Image = radar["levels"]
    if levels.mode != "L":
        levels = levels.convert("L")
    world = TILE_SIZE * (2 ** int(radar.get("zoom", 6)))
    mw, mh = p["map"][2], p["map"][3]
    ratio = p["scale"] * world                         # source pixels per map pixel
    sx0 = p["x0"] * world - float(radar.get("left", 0))
    sy0 = p["y0"] * world - float(radar.get("top", 0))
    sx1, sy1 = sx0 + mw * ratio, sy0 + mh * ratio
    pad_l = max(0, int(math.ceil(-sx0)) + 1)
    pad_t = max(0, int(math.ceil(-sy0)) + 1)
    pad_r = max(0, int(math.ceil(sx1 - levels.width)) + 1)
    pad_b = max(0, int(math.ceil(sy1 - levels.height)) + 1)
    if pad_l or pad_t or pad_r or pad_b:
        if max(pad_l, pad_t, pad_r, pad_b) > 8192:
            return None
        canvas = Image.new("L", (levels.width + pad_l + pad_r, levels.height + pad_t + pad_b), 0)
        canvas.paste(levels, (pad_l, pad_t))
        levels = canvas
        sx0, sx1, sy0, sy1 = sx0 + pad_l, sx1 + pad_l, sy0 + pad_t, sy1 + pad_t
    crop_box = (max(0, int(math.floor(sx0)) - 2), max(0, int(math.floor(sy0)) - 2),
                min(levels.width, int(math.ceil(sx1)) + 2), min(levels.height, int(math.ceil(sy1)) + 2))
    source = levels.crop(crop_box)
    box = (sx0 - crop_box[0], sy0 - crop_box[1], sx1 - crop_box[0], sy1 - crop_box[1])
    u = p["m"]["u"]
    up = 1.0 / max(1e-6, ratio)
    masks: list[Image.Image] = []
    for first, _style, _ink, _second in RAMPS[palette]:
        binary = source.point(lambda v, lv=first: 255 if v >= lv else 0)
        if up >= 1.0:
            scaled = binary.resize((mw, mh), Image.Resampling.BICUBIC, box=box)
            scaled = scaled.filter(ImageFilter.GaussianBlur(max(0.8, 0.55 * up)))
            mask = scaled.point(lambda v: 255 if v >= 128 else 0)
        else:
            scaled = binary.resize((mw, mh), Image.Resampling.BOX, box=box)
            scaled = scaled.filter(ImageFilter.GaussianBlur(0.7))
            mask = scaled.point(lambda v: 255 if v >= 104 else 0)
        flags = bytearray(1 if v else 0 for v in mask.tobytes())
        nc.remove_small_blobs(flags, mw, mh, max(10, 10 * u * u))
        masks.append(Image.frombytes("L", (mw, mh), bytes(255 if f else 0 for f in flags)))
    for index in range(len(masks) - 2, -1, -1):          # keep them nested
        masks[index] = ImageChops.lighter(masks[index], masks[index + 1])
    return masks


def precipitation_tone(radar: dict[str, Any] | None, p: dict[str, Any]) -> Image.Image | None:
    """'L' tone (0 dry .. 255 heaviest) of the rain over the map rectangle, one value per dither
    cell (``dither.dithered_cell``), or None without a radar raster. Uses the fine intensity raster
    (``radar["intensity"]``, dBZ * 4); a view that only has the classic fine levels is turned into
    a stepped stand-in (smoothed by the resampling)."""
    if not radar or not isinstance(radar.get("levels"), Image.Image):
        return None
    source_full = radar.get("intensity")
    if not isinstance(source_full, Image.Image) or source_full.size != radar["levels"].size:
        source_full = dither.intensity_from_levels(radar["levels"], fine=True)
    elif source_full.mode != "L":
        source_full = source_full.convert("L")
    world = TILE_SIZE * (2 ** int(radar.get("zoom", 6)))
    mw, mh = p["map"][2], p["map"][3]
    cell = dither.dithered_cell(p["m"]["u"])
    cw, ch = -(-mw // cell), -(-mh // cell)
    ratio = p["scale"] * world * cell                  # source pixels per dither cell
    sx0 = p["x0"] * world - float(radar.get("left", 0))
    sy0 = p["y0"] * world - float(radar.get("top", 0))
    sx1, sy1 = sx0 + cw * ratio, sy0 + ch * ratio
    pad_l = max(0, int(math.ceil(-sx0)) + 1)
    pad_t = max(0, int(math.ceil(-sy0)) + 1)
    pad_r = max(0, int(math.ceil(sx1 - source_full.width)) + 1)
    pad_b = max(0, int(math.ceil(sy1 - source_full.height)) + 1)
    if pad_l or pad_t or pad_r or pad_b:
        if max(pad_l, pad_t, pad_r, pad_b) > 8192:
            return None
        canvas = Image.new("L", (source_full.width + pad_l + pad_r, source_full.height + pad_t + pad_b), 0)
        canvas.paste(source_full, (pad_l, pad_t))
        source_full = canvas
        sx0, sx1, sy0, sy1 = sx0 + pad_l, sx1 + pad_l, sy0 + pad_t, sy1 + pad_t
    crop_box = (max(0, int(math.floor(sx0)) - 3), max(0, int(math.floor(sy0)) - 3),
                min(source_full.width, int(math.ceil(sx1)) + 3), min(source_full.height, int(math.ceil(sy1)) + 3))
    source = source_full.crop(crop_box)
    box = (sx0 - crop_box[0], sy0 - crop_box[1], sx1 - crop_box[0], sy1 - crop_box[1])
    return dither.tone_image(dither.sample_intensity(source, box, cw, ch))


# ---------------------------------------------------------------------------
# Borders
# ---------------------------------------------------------------------------
def _chaikin(points: list[tuple[float, float]], closed: bool) -> list[tuple[float, float]]:
    out: list[tuple[float, float]] = []
    count = len(points)
    last = count if closed else count - 1
    if not closed:
        out.append(points[0])
    for i in range(last):
        a, b = points[i], points[(i + 1) % count]
        out.append((0.75 * a[0] + 0.25 * b[0], 0.75 * a[1] + 0.25 * b[1]))
        out.append((0.25 * a[0] + 0.75 * b[0], 0.25 * a[1] + 0.75 * b[1]))
    if not closed:
        out.append(points[-1])
    return out


def _thin_points(points: list[tuple[float, float]], minimum: float) -> list[tuple[float, float]]:
    """Drop points closer than ``minimum`` px to the previous kept one."""
    out = [points[0]]
    limit = minimum * minimum
    for point in points[1:]:
        dx, dy = point[0] - out[-1][0], point[1] - out[-1][1]
        if dx * dx + dy * dy >= limit:
            out.append(point)
    return out


def _screen_outline(points, closed: bool, p: dict[str, Any]) -> list[tuple[float, float]] | None:
    """Smoothed screen polyline of one outline, or None when it misses the map."""
    x0, y0, scale = p["x0"], p["y0"], p["scale"]
    mw, mh = p["map"][2], p["map"][3]
    xs = [pt[0] for pt in points]
    ys = [pt[1] for pt in points]
    margin = 24 * scale
    if max(xs) < x0 - margin or min(xs) > x0 + mw * scale + margin:
        return None
    if max(ys) < y0 - margin or min(ys) > y0 + mh * scale + margin:
        return None
    screen = [((x - x0) / scale, (y - y0) / scale) for x, y in points]
    screen = _thin_points(screen, 1.5)
    if len(screen) < (3 if closed else 2):
        return None
    for _ in range(2):
        screen = _chaikin(screen, closed)
    screen = _thin_points(screen, 1.0)
    if closed:
        screen.append(screen[0])
    return screen


def _draw_polyline(draw: ImageDraw.ImageDraw, pts: list[tuple[float, float]], bounds: tuple[int, int], color, width: int) -> None:
    """Draw only the runs near the canvas (far-away coordinates slow Pillow down)."""
    mw, mh = bounds
    margin = 16 + 2 * width
    run: list[tuple[int, int]] = []

    def flush() -> None:
        if len(run) >= 2:
            draw.line(run, fill=color, width=width, joint="curve" if width > 2 else None)
            if width > 2:                               # round the two open ends
                for x, y in (run[0], run[-1]):
                    r = width / 2.0
                    draw.ellipse([x - r + 0.5, y - r + 0.5, x + r - 0.5, y + r - 0.5], fill=color)
        run.clear()

    def near(pt: tuple[float, float]) -> bool:
        return -margin <= pt[0] <= mw + margin and -margin <= pt[1] <= mh + margin

    previous = None
    for point in pts:
        if near(point) or (previous is not None and near(previous)):
            if not run and previous is not None:
                run.append((int(round(previous[0])), int(round(previous[1]))))
            run.append((int(round(point[0])), int(round(point[1]))))
        else:
            flush()
        previous = point
    flush()


def draw_borders(image: Image.Image, p: dict[str, Any], main_iso: str | None, casing: bool = False) -> Image.Image | None:
    """All outlines thin, the chosen country heavy with a white casing. ``casing``: the thin
    outlines get a white casing too (over dithered rain they would drown in the dots).

    Returns the chosen country's filled mask (map pixels) for tag placement.
    """
    m = p["m"]
    mw, mh = p["map"][2], p["map"][3]
    draw = ImageDraw.Draw(image)
    everything = geo.outlines()
    base = m["thin"] if (main_iso or p["mode"] == "country") else max(m["thin"], m["thick"] - 1)
    main_lines: list[list[tuple[float, float]]] = []
    thin_lines: list[list[tuple[float, float]]] = []
    for iso, rings in everything.items():
        for closed, points in rings:
            screen = _screen_outline(points, closed, p)
            if screen is None:
                continue
            if iso == main_iso:
                main_lines.append(screen)
            else:
                thin_lines.append(screen)
    if casing:
        for screen in thin_lines:
            _draw_polyline(draw, screen, (mw, mh), WHITE, base + 2)
    for screen in thin_lines:
        _draw_polyline(draw, screen, (mw, mh), BLACK, base)
    mask = None
    if main_lines:
        casing = m["thick"] + 2 * (1 if m["ref"] < 560 else 2)
        for screen in main_lines:
            _draw_polyline(draw, screen, (mw, mh), WHITE, casing)
        for screen in main_lines:
            _draw_polyline(draw, screen, (mw, mh), BLACK, m["thick"])
        mask = Image.new("L", (mw, mh), 0)
        ImageDraw.Draw(mask).polygon([(int(round(x)), int(round(y))) for x, y in main_lines[0]], fill=255)
    return mask


# ---------------------------------------------------------------------------
# Rings, cities, tags
# ---------------------------------------------------------------------------
def _draw_ring(image: Image.Image, cx: float, cy: float, radius: float, weight: int, on: int, off: int, casing: bool = False) -> None:
    """Dashed circle; dashes are measured along the circle so they stay even. ``casing``: white
    edge under every dash (over dithered rain)."""
    draw = ImageDraw.Draw(image)
    circumference = 2 * math.pi * radius
    dashes = max(8, int(round(circumference / (on + off))))
    step = 2 * math.pi / dashes
    share = on / float(on + off)
    edge = None
    dash_lines: list[list[tuple[int, int]]] = []
    if casing:                       # white edges first (never over black lines already there), dashes after
        edge = Image.new("L", image.size, 0)
        edge_draw = ImageDraw.Draw(edge)
    for k in range(dashes):
        a0 = k * step
        a1 = a0 + step * share
        parts = max(2, int(radius * (a1 - a0) / 2) + 1)
        pts = [(int(round(cx + radius * math.cos(a0 + (a1 - a0) * i / parts))),
                int(round(cy + radius * math.sin(a0 + (a1 - a0) * i / parts)))) for i in range(parts + 1)]
        if edge is not None:
            edge_draw.line(pts, fill=255, width=weight + 2)
        dash_lines.append(pts)
    if edge is not None:
        black = image.convert("L").point(lambda v: 255 if v == 0 else 0)
        image.paste(WHITE, (0, 0), ImageChops.subtract(edge, black))
    for pts in dash_lines:
        draw.line(pts, fill=BLACK, width=weight)


def _city_candidates(p: dict[str, Any], lang: str, home: tuple[float, float] | None) -> list[tuple[str, float, float]]:
    """(label, map x, map y) in drawing priority, already limited to the map."""
    m = p["m"]
    ref = m["ref"]
    mw, mh = p["map"][2], p["map"][3]
    cs = not str(lang).lower().startswith("en")
    view = p["country"]
    mode = p["mode"]
    main_iso = geo.VIEWS[view].get("iso") if mode == "country" else None
    rows = []
    for order, (name_cs, name_en, lat, lon, iso, rank) in enumerate(geo.CITIES):
        ux, uy = geo.mercator(lat, lon)
        x, y = (ux - p["x0"]) / p["scale"], (uy - p["y0"]) / p["scale"]
        if not (4 <= x <= mw - 4 and 4 <= y <= mh - 4):
            continue
        if mode == "local":
            distance = math.hypot(x - mw / 2.0, y - mh / 2.0)
            key = (rank, distance)
        elif main_iso:
            own = iso == main_iso
            if ref < 176:
                continue
            if ref < 340:
                allowed = own and rank <= 1
            elif ref < 440:
                allowed = (own and rank <= 2) or (not own and rank <= 1)
            else:
                allowed = (own and rank <= 3) or (not own and rank <= 2)
            if not allowed:
                continue
            key = (0 if own else 1, rank, order)
        elif view == "europe":
            if rank > 1 or ref < 176:
                continue
            first = geo.EUROPE_FIRST.index(name_cs) if name_cs in geo.EUROPE_FIRST else 99
            key = (first, order)
        else:
            if ref < 176 or rank > (1 if ref < 440 else 2):
                continue
            key = (rank, 0 if iso in ("cz", "sk", "de", "at", "pl") else 1, order)
        rows.append((key, name_cs if cs else name_en, x, y))
    rows.sort(key=lambda row: row[0])
    return [(label, x, y) for _key, label, x, y in rows]


def _draw_cities(image: Image.Image, p: dict[str, Any], lang: str, home, occupied: list[tuple[int, int, int, int]]) -> None:
    m = p["m"]
    fs = m["fs"]
    mw, mh = p["map"][2], p["map"][3]
    limit = int(mw * mh / float(fs * fs * 120))
    if p["mode"] == "local":
        limit = max(limit, 2)
    if limit <= 0:
        return
    draw = ImageDraw.Draw(image)
    r = 2 if fs < 14 else 3 if fs < 20 else 4 if fs < 28 else 6
    cap = _cap(fs)
    placed = 0
    for label, x, y in _city_candidates(p, lang, home):
        if placed >= limit:
            break
        cx, cy = int(round(x)), int(round(y))
        dot = (cx - r - 2, cy - r - 2, cx + r + 3, cy + r + 3)
        if any(_intersects(dot, rect) for rect in occupied):
            continue
        tw = mr.text_width(label, fs)
        gap = r + 3
        options = (
            (cx + gap, cy - cap // 2 - 1),                       # right
            (cx - gap - tw, cy - cap // 2 - 1),                  # left
            (cx - tw // 2, cy - gap - cap - 1),                  # above
            (cx - tw // 2, cy + gap),                            # below
        )
        chosen = None
        for tx, ty in options:
            rect = (tx - 2, ty - 2, tx + tw + 2, ty + cap + 4)
            if rect[0] < 2 or rect[1] < 2 or rect[2] > mw - 2 or rect[3] > mh - 2:
                continue
            if any(_intersects(rect, other) for other in occupied):
                continue
            chosen = (tx, ty, rect)
            break
        if chosen is None:
            continue
        tx, ty, rect = chosen
        draw.ellipse([cx - r - 1, cy - r - 1, cx + r + 1, cy + r + 1], fill=WHITE)
        draw.ellipse([cx - r, cy - r, cx + r, cy + r], fill=BLACK)
        _text_halo(image, tx, ty + cap, label, fs, BLACK, WHITE, 1 if fs < 20 else 2)
        occupied.append(dot)
        occupied.append(rect)
        placed += 1


def _plate(image: Image.Image, rect: tuple[int, int, int, int], weight: int) -> None:
    ImageDraw.Draw(image).rectangle([rect[0], rect[1], rect[2] - 1, rect[3] - 1], fill=WHITE, outline=BLACK, width=weight)


def _pick_corner(
    size: tuple[int, int], p: dict[str, Any], prefer: tuple[str, ...], keepout: Image.Image | None,
    occupied: list[tuple[int, int, int, int]],
) -> tuple[int, int, int, int] | None:
    mw, mh = p["map"][2], p["map"][3]
    w, h = size
    inset = max(3, int(round(p["m"]["fs"] * 0.4)))
    if w + 2 * inset > mw or h + 2 * inset > mh:
        return None
    spots = {
        "tl": (inset, inset), "tr": (mw - inset - w, inset),
        "bl": (inset, mh - inset - h), "br": (mw - inset - w, mh - inset - h),
    }
    best = None
    for order, name in enumerate(prefer):
        x, y = spots[name]
        rect = (x, y, x + w, y + h)
        if any(_intersects(rect, other) for other in occupied):
            continue
        cost = 0.0
        if keepout is not None:
            cost = keepout.crop(rect).histogram()[255] / float(max(1, w * h))
        score = cost + order * 0.02
        if best is None or score < best[0]:
            best = (score, rect)
    return best[1] if best else None


def _legend_size(m: dict[str, Any], palette: str, lang: str) -> tuple[int, int, int, int]:
    fs = m["fs"]
    sw, sh = int(round(fs * 1.25)), max(8, int(round(fs * 0.85)))
    names = mr.LEGEND_NAMES["en" if str(lang).lower().startswith("en") else "cs"]
    steps = len(RAMPS[palette])
    gap = max(2, fs // 5)
    pad = max(3, fs // 3)
    width = pad + mr.text_width(names[0], fs) + 2 * gap + steps * sw + (steps - 1) * gap + 2 * gap + mr.text_width(names[2], fs) + pad
    return width, sh + 2 * pad, sw, sh


def _draw_legend(image: Image.Image, x: int, y: int, m: dict[str, Any], palette: str, lang: str, boxed: bool = True) -> tuple[int, int]:
    fs = m["fs"]
    width, height, sw, sh = _legend_size(m, palette, lang)
    names = mr.LEGEND_NAMES["en" if str(lang).lower().startswith("en") else "cs"]
    gap = max(2, fs // 5)
    pad = max(3, fs // 3)
    if boxed:
        _plate(image, (x, y, x + width, y + height), m["thin"])
    cap = _cap(fs)
    baseline = y + (height + cap) // 2
    cursor = mr.draw_text(image, x + pad, baseline, names[0], fs) + 2 * gap
    # one dithered gradient from light to heavy rain: the very look the map uses
    steps = len(RAMPS[palette])
    span = steps * sw + (steps - 1) * gap
    dither.paint_tone(image, dither.gradient_tone(span, sh, 0.10, 0.95), (cursor, y + pad), palette)
    ImageDraw.Draw(image).rectangle([cursor, y + pad, cursor + span - 1, y + pad + sh - 1], outline=BLACK, width=1)
    cursor += span + gap
    mr.draw_text(image, cursor + gap, baseline, names[2], fs)
    return width, height


FLOW_MIN_KMH = 3.0           # slower than this is "calm": no arrow
FLOW_FULL_KMH = 60.0         # arrow of full length

# "Arrow density" setting (template_config["meteoradar_flow_density"]). "normal" is the grid the
# renderer always used (its cell follows the display size, output unchanged). "low" aims at about
# half of the arrows of "normal", "high" at about 1.6x: the grid cell is rescaled (about
# 1/sqrt(factor)) and, because spots under home / cities / labels stay empty, a few neighbouring
# cell sizes are tried and the one whose real arrow count is nearest to the target wins. A cell
# never gets smaller than FLOW_CELL_FLOOR, so on a small display "high" stays capped instead of
# turning into noise. Low never draws more, high never fewer arrows than normal.
FLOW_DENSITIES = ("low", "normal", "high")
DEFAULT_FLOW_DENSITY = "normal"
FLOW_DENSITY_TARGET = {"low": 0.5, "normal": 1.0, "high": 1.6}
FLOW_CELL_FLOOR = 17


def normalize_flow_density(value: Any) -> str:
    """"low" / "normal" / "high"; anything else (missing, older projects, junk) is "normal"."""
    key = str(value or "").strip().lower()
    return key if key in FLOW_DENSITIES else DEFAULT_FLOW_DENSITY


def flow_cell(m: dict[str, Any], mode: str) -> int:
    """Edge (px) of one cell of the "normal" arrow grid."""
    return max(22, int(round(m["fs"] * (2.7 if mode == "local" else 3.4))))


def flow_vectors(p: dict[str, Any], radar: dict[str, Any] | None, data: dict[str, Any]) -> tuple[Any, str]:
    """Where the weather moves: ``(lookup(x, y) -> (east, north) km/h | None, source)``.

    Source "radar": the motion of the echoes between consecutive radar frames, worked out
    per window (radar["flow"], Mercator pixels), smoothed over the map. Source "wind": the
    10 m wind at home from the forecast, one value for the whole map - used only when no
    rain moves anywhere to measure. ``("none")``: nothing to say, no arrows.
    """
    mw, mh = p["map"][2], p["map"][3]
    cells = (radar or {}).get("flow")
    if cells:
        world = TILE_SIZE * (2 ** int(radar.get("zoom", 6)))
        screen = [((cx / world - p["x0"]) / p["scale"], (cy / world - p["y0"]) / p["scale"], e, n) for cx, cy, e, n in cells]
        sigma = 0.2 * max(mw, mh)
        return (lambda x, y: nc.flow_at(screen, x, y, sigma)), "radar"
    wind = data.get("wind")
    try:
        speed, from_deg = float(wind[0]), float(wind[1])
    except (TypeError, ValueError, IndexError):
        return (lambda x, y: None), "none"
    if not (math.isfinite(speed) and math.isfinite(from_deg)) or speed < 5.0:
        return (lambda x, y: None), "none"
    bearing = math.radians((from_deg + 180.0) % 360.0)
    vector = (speed * math.sin(bearing), speed * math.cos(bearing))
    return (lambda x, y: vector), "wind"


def home_flow_bearing_from(p: dict[str, Any], radar: dict[str, Any] | None, home: tuple[float, float] | None) -> float | None:
    """Bearing (clockwise from north) the weather arrives FROM at home, per the radar flow field."""
    if home is None or not (radar or {}).get("flow"):
        return None
    lookup, _source = flow_vectors(p, radar, {})
    ux, uy = geo.mercator(home[0], home[1])
    vector = lookup((ux - p["x0"]) / p["scale"], (uy - p["y0"]) / p["scale"])
    if vector is None or math.hypot(*vector) < 5.0:
        return None
    return (math.degrees(math.atan2(-vector[0], -vector[1])) + 360.0) % 360.0


def _draw_arrow(image: Image.Image, cx: float, cy: float, east: float, north: float, length: float, weight: int) -> tuple[int, int, int, int]:
    """One flow arrow centred on (cx, cy), white halo first; returns its bounding box."""
    speed = math.hypot(east, north)
    dx, dy = east / speed, -north / speed
    tail = (cx - dx * length / 2.0, cy - dy * length / 2.0)
    tip = (cx + dx * length / 2.0, cy + dy * length / 2.0)
    head = max(3.0, length * 0.38)
    angle = math.atan2(dy, dx) + math.pi
    wings = [(tip[0] + math.cos(angle + s * 0.55) * head, tip[1] + math.sin(angle + s * 0.55) * head) for s in (-1, 1)]
    draw = ImageDraw.Draw(image)
    for extra, ink in ((2, WHITE), (0, BLACK)):
        width = weight + extra
        draw.line([tail, tip], fill=ink, width=width)
        for wing in wings:
            draw.line([tip, wing], fill=ink, width=width)
    xs = [tail[0], tip[0], wings[0][0], wings[1][0]]
    ys = [tail[1], tip[1], wings[0][1], wings[1][1]]
    pad = weight + 2
    return int(min(xs)) - pad, int(min(ys)) - pad, int(max(xs)) + pad + 1, int(max(ys)) + pad + 1


def _flow_layout(
    p: dict[str, Any], lookup: Any, occupied: list[tuple[int, int, int, int]], cell: int,
) -> list[tuple[float, float, tuple[float, float], float]]:
    """Where arrows go for a grid of ``cell`` px: ``[(x, y, (east, north), length)]``. Spots on top of
    home, labels, tags (``occupied``), outside the area of interest or without a known motion stay empty."""
    m = p["m"]
    mw, mh = p["map"][2], p["map"][3]
    nx, ny = max(1, mw // cell), max(1, mh // cell)
    ox, oy = (mw - nx * cell) / 2.0, (mh - ny * cell) / 2.0
    if p["mode"] == "local":
        centre, radius = (mw / 2.0, mh / 2.0), p["ring_px"] * 1.02
        inside = lambda x, y: math.hypot(x - centre[0], y - centre[1]) <= radius - cell * 0.3
    else:
        bx0, by0, bx1, by1 = geo.view_box(p["country"])
        sx0, sy0 = (bx0 - p["x0"]) / p["scale"], (by0 - p["y0"]) / p["scale"]
        sx1, sy1 = (bx1 - p["x0"]) / p["scale"], (by1 - p["y0"]) / p["scale"]
        inside = lambda x, y: sx0 - cell * 0.25 <= x <= sx1 + cell * 0.25 and sy0 - cell * 0.25 <= y <= sy1 + cell * 0.25
    placed = []
    for j in range(ny):
        for i in range(nx):
            x, y = ox + (i + 0.5) * cell, oy + (j + 0.5) * cell
            if not inside(x, y):
                continue
            vector = lookup(x, y)
            if vector is None:
                continue
            speed = math.hypot(*vector)
            if speed < FLOW_MIN_KMH:
                continue
            length = cell * 0.62 * (0.55 + 0.45 * min(1.0, speed / FLOW_FULL_KMH))
            reach = int(length / 2 + max(3.0, length * 0.38) + m["thin"] + 3)
            rect = (int(x) - reach, int(y) - reach, int(x) + reach + 1, int(y) + reach + 1)
            if rect[0] < 1 or rect[1] < 1 or rect[2] > mw - 1 or rect[3] > mh - 1:
                continue
            if any(_intersects(rect, other) for other in occupied):
                continue
            placed.append((x, y, vector, length))
    return placed


def _flow_cell_candidates(base: int, density: str) -> list[int]:
    """Grid cell sizes worth trying for a density, nearest to the nominal rescale first."""
    nominal = 1.0 / math.sqrt(FLOW_DENSITY_TARGET[density])
    seen: dict[int, float] = {}
    for step in range(-6, 7):
        factor = nominal * (1.0 + 0.06 * step)
        cell = max(FLOW_CELL_FLOOR, int(round(base * factor)))
        if (density == "low" and cell < base) or (density == "high" and cell > base):
            continue
        seen.setdefault(cell, abs(factor - nominal))
    return sorted(seen, key=lambda c: (seen[c], c))


def draw_flow(
    image: Image.Image, p: dict[str, Any], radar: dict[str, Any] | None, data: dict[str, Any],
    occupied: list[tuple[int, int, int, int]], density: Any = DEFAULT_FLOW_DENSITY,
) -> int:
    """Arrows on a regular grid over the area of interest; each points where the weather goes
    at that very place. Spots on top of home, labels, tags (``occupied``) or without a known
    motion stay empty. ``density``: see FLOW_DENSITIES. Returns how many arrows were drawn."""
    m = p["m"]
    lookup, _source = flow_vectors(p, radar, data)
    # the surroundings map is a circle: a finer grid so that a small display still gets a few arrows inside the rings
    base = flow_cell(m, p["mode"])
    placed = _flow_layout(p, lookup, occupied, base)
    density = normalize_flow_density(density)
    if density != DEFAULT_FLOW_DENSITY and placed:
        memo: dict[tuple[float, float], Any] = {}

        def cached(x: float, y: float) -> Any:
            key = (round(x, 2), round(y, 2))
            if key not in memo:
                memo[key] = lookup(x, y)
            return memo[key]

        target = max(1, int(round(len(placed) * FLOW_DENSITY_TARGET[density])))
        best = None
        for cell in _flow_cell_candidates(base, density):
            layout = placed if cell == base else _flow_layout(p, cached, occupied, cell)
            count = len(layout)
            if (density == "low" and count > len(placed)) or (density == "high" and count < len(placed)):
                continue
            if best is None or abs(count - target) < abs(len(best) - target):
                best = layout
        placed = best if best is not None else placed
    for x, y, vector, length in placed:
        _draw_arrow(image, x, y, vector[0], vector[1], length, m["thin"])
    return len(placed)


# ---------------------------------------------------------------------------
# The map
# ---------------------------------------------------------------------------
def render_map(
    p: dict[str, Any], data: dict[str, Any], radar: dict[str, Any] | None, home: tuple[float, float] | None, *,
    palette: str, lang: str, tz: tzinfo | None, show_precipitation: bool = True, show_flow: bool = False,
    legend: bool = True, flow_density: Any = DEFAULT_FLOW_DENSITY,
) -> Image.Image:
    m = p["m"]
    mw, mh = p["map"][2], p["map"][3]
    cs = not str(lang).lower().startswith("en")
    image = Image.new("RGB", (mw, mh), WHITE)
    # Rain first, as a dithered tone layer; everything else is drawn over it afterwards.
    tone = precipitation_tone(radar, p) if show_precipitation else None
    if tone is not None:
        dither.paint_tone(image, tone, (0, 0), palette, dither.dithered_cell(m["u"]), (mw, mh))
    main_iso = geo.VIEWS[p["country"]].get("iso") if p["mode"] == "country" else None
    keepout = draw_borders(image, p, str(main_iso) if main_iso else None, casing=tone is not None)
    occupied: list[tuple[int, int, int, int]] = []
    fs = m["fs"]

    home_xy = None
    if home is not None:
        ux, uy = geo.mercator(home[0], home[1])
        hx, hy = (ux - p["x0"]) / p["scale"], (uy - p["y0"]) / p["scale"]
        if 0 <= hx < mw and 0 <= hy < mh:
            home_xy = (int(round(hx)), int(round(hy)))
            half_w, half_h = mr.HOUSE_W * m["hu"] // 2 + 3 * m["hu"], mr.HOUSE_H * m["hu"] // 2 + 3 * m["hu"]
            occupied.append((home_xy[0] - half_w, home_xy[1] - half_h, home_xy[0] + half_w + 1, home_xy[1] + half_h + 1))

    ring_labels: list[tuple[int, int, str]] = []
    if p["mode"] == "local":
        cx, cy = mw / 2.0, mh / 2.0
        on, off = (3, 3) if m["ref"] < 340 else (6, 5) if m["ref"] < 900 else (10, 8)
        for share, km in ((0.5, p["range_km"] // 2), (1.0, p["range_km"])):
            radius = p["ring_px"] * share
            _draw_ring(image, cx, cy, radius, m["thin"], on, off, casing=tone is not None)
            label = f"{km} km"
            tw = mr.text_width(label, fs)
            cap = _cap(fs)
            ly = int(round(cy - radius)) - cap // 2 - 2
            ly = max(2, ly)
            rect = (int(round(cx)) - tw // 2 - 3, ly, int(round(cx)) - tw // 2 + tw + 3, ly + cap + 4)
            if rect[3] < cy - mr.HOUSE_H * m["hu"]:
                ring_labels.append((rect[0], rect[1], label))
                occupied.append(rect)

    # corner tags first (they reserve their place), then cities around them
    tags: list[tuple[str, tuple[int, int, int, int], Any]] = []
    stamp = (radar or {}).get("time") or data.get("radar_time")
    if show_precipitation:
        if tone is not None and stamp:
            caption = "Radar " + mr.fmt_clock(float(stamp), tz)
        else:
            caption = "Radar: bez dat" if cs else "Radar: no data"
        pad = max(3, fs // 3)
        size = (mr.text_width(caption, fs) + 2 * pad, _cap(fs) + 2 * pad + 1)
        rect = _pick_corner(size, p, ("tr", "tl", "br", "bl"), keepout, occupied)
        if rect is None and mw > size[0] + 4:
            rect = (mw - size[0] - 2, 2, mw - 2, 2 + size[1])
        if rect is not None:
            tags.append(("radar", rect, caption))
            occupied.append(rect)
    if legend and show_precipitation and tone is not None and m["ref"] >= 176:
        lw, lh, _sw, _sh = _legend_size(m, palette, lang)
        if lw <= mw * 0.6:
            rect = _pick_corner((lw, lh), p, ("bl", "br", "tl", "tr"), keepout, occupied)
            if rect is not None:
                tags.append(("legend", rect, None))
                occupied.append(rect)
    _draw_cities(image, p, lang, home, occupied)
    if show_flow:
        draw_flow(image, p, radar, data, occupied, flow_density)

    for x, y, label in ring_labels:
        tw = mr.text_width(label, fs)
        cap = _cap(fs)
        ImageDraw.Draw(image).rectangle([x, y, x + tw + 5, y + cap + 3], fill=WHITE)
        mr.draw_text(image, x + 3, y + cap + 2, label, fs)
    if home_xy is not None:
        mr.draw_house(image, home_xy[0], home_xy[1], m["hu"])
    for kind, rect, payload in tags:
        if kind == "radar":
            pad = max(3, fs // 3)
            _plate(image, rect, m["thin"])
            mr.draw_text(image, rect[0] + pad, rect[1] + pad + _cap(fs), payload, fs)
        elif kind == "legend":
            _draw_legend(image, rect[0], rect[1], m, palette, lang)
    return image


# ---------------------------------------------------------------------------
# Message strip (landscape) and message panel with timeline (portrait)
# ---------------------------------------------------------------------------
def _draw_icon(image: Image.Image, kind: str, x: int, mid_y: int, size: int, palette: str, on_band: bool) -> int:
    """State pictogram with its left edge at x, centred on mid_y; returns its width."""
    draw = ImageDraw.Draw(image)
    water = WHITE if on_band else _water(palette)
    if kind in ("drop", "snow", "bolt"):
        iu = max(1, int(size * 0.95 / 17))
        if kind == "drop":
            mr._icon_drop(draw, x, mid_y - 17 * iu // 2, iu, water)
            return 12 * iu
        if kind == "snow":
            mr._icon_snow(draw, x, mid_y - 9 * iu, iu, water)
            return 13 * iu
        mr._icon_bolt(draw, x, mid_y - 9 * iu, iu, WHITE if on_band else (YELLOW if palette not in ("bw", "bwr") else _accent(palette)))
        return 10 * iu
    if kind == "sun":
        r = max(3, int(round(size * 0.2)))
        ray = max(1, int(round(size / 22.0)))
        total = r + 5 * ray
        mr._icon_sun(draw, x + total, mid_y, r, ray, WHITE if on_band else BLACK)
        return 2 * total + 1
    if kind == "warn":
        w = max(9, int(round(size * 0.85)))
        mr._icon_warn(draw, x, mid_y - int(w * 0.88) // 2, w, WHITE if on_band else _accent(palette), _accent(palette) if on_band else WHITE)
        return w
    return 0


def _headline(texts: dict[str, Any]) -> str:
    return " ".join(part for part in (texts.get("h1"), texts.get("h2")) if part)


def _shorter(text: str, size: int, limit: int, min_size: int) -> tuple[str, int]:
    """Fit a detail line: shrink, then keep only the part before the comma, then clip."""
    fitted, used = mr.fit_text(text, size, limit, min_size)
    if fitted == text or "," not in text:
        return fitted, used
    head = text.split(",")[0]
    return mr.fit_text(head, size, limit, min_size)


def render_strip(width: int, height: int, m: dict[str, Any], texts: dict[str, Any], palette: str) -> Image.Image:
    band = bool(texts.get("band"))
    ink = WHITE if band else BLACK
    image = Image.new("RGB", (width, height), _accent(palette) if band else WHITE)
    draw = ImageDraw.Draw(image)
    rule = m["rule"]
    draw.rectangle([0, 0, width - 1, rule - 1], fill=BLACK)
    inner = height - rule
    pad = max(5, int(round(height * 0.28)))
    head_size = mr.font_size(max(12, int(inner * 0.76)))
    detail_size = mr.font_size(max(10, int(round(inner * 0.31))))
    headline = _headline(texts)
    mid = rule + inner // 2
    two_lines = inner >= 34
    details = [text for text in (texts.get("d1"), texts.get("d2")) if text]
    # headline first: it may take the whole strip, details get what is left
    icon_w = _draw_icon(Image.new("RGB", (4, 4)), str(texts.get("icon")), 0, 0, head_size, palette, band) if False else 0
    probe = Image.new("RGB", (max(8, height * 3), max(8, height * 2)), WHITE)
    icon_w = _draw_icon(probe, str(texts.get("icon")), 0, height, head_size, palette, band)
    icon_gap = max(4, head_size // 4) if icon_w else 0
    avail = width - 2 * pad - icon_w - icon_gap
    headline, head_size = mr.fit_text(headline, head_size, max(20, avail), 12)
    x = pad
    if icon_w:
        _draw_icon(image, str(texts.get("icon")), x, mid, head_size if head_size >= 14 else 14, palette, band)
        x += icon_w + icon_gap
    cap = _cap(head_size)
    end = mr.draw_text(image, x, mid + cap // 2, headline, head_size, ink)
    room = width - pad - end - max(8, head_size // 2)
    if room >= 40 and details:
        if two_lines and len(details) >= 2:
            lines = [_shorter(text, detail_size, room, 10) for text in details[:2]]
            lines = [(text, size) for text, size in lines if text and not text.endswith("...")]
            if len(lines) == 2:
                size = min(lines[0][1], lines[1][1])
                dcap = _cap(size)
                gap = max(3, int(round(size * 0.45)))
                top = mid - (2 * dcap + gap) // 2
                mr.draw_text(image, width - pad, top + dcap, lines[0][0], size, ink, "r")
                mr.draw_text(image, width - pad, top + 2 * dcap + gap, lines[1][0], size, ink, "r")
                return image
            details = [text for text, _size in lines] or details
        for text in details:
            fitted, size = _shorter(text, detail_size, room, 10)
            if fitted and not fitted.endswith("..."):
                mr.draw_text(image, width - pad, mid + _cap(size) // 2, fitted, size, ink, "r")
                break
    return image


def timeline_bars(data: dict[str, Any], now: float | None) -> list[int | None]:
    """Eight 15-minute levels (0..3, None unknown) for the next two hours."""
    raw = data.get("timeline")
    if not isinstance(raw, (list, tuple)):
        return []
    bars: list[int | None] = []
    for item in list(raw)[:8]:
        try:
            level = item[1]
            bars.append(None if level is None else max(0, min(3, int(level))))
        except (TypeError, ValueError, IndexError):
            bars.append(None)
    return bars if any(level is not None for level in bars) else []


def _draw_timeline(
    image: Image.Image, rect: tuple[int, int, int, int], m: dict[str, Any], data: dict[str, Any], palette: str,
    lang: str, tz: tzinfo | None, now: float | None,
) -> None:
    """Title, eight bars (height and look = intensity), time axis. rect = x, y, w, h."""
    x, y, w, h = rect
    fs = m["fs"]
    cs = not str(lang).lower().startswith("en")
    bars = timeline_bars(data, now)
    draw = ImageDraw.Draw(image)
    cap = _cap(fs)
    title = "Srážky v příštích 2 h" if cs else "Rain in the next 2 h"
    title, tsize = mr.fit_text(title, fs, w, 10)
    mr.draw_text(image, x, y + _cap(tsize), title, tsize)
    axis_h = cap + max(3, fs // 3)
    top = y + _cap(tsize) + max(4, fs // 2)
    base = y + h - axis_h - 1
    chart_h = base - top
    if chart_h < 9:
        return
    weight = m["thin"]
    count = 8
    gap = max(1, int(round(w / count * 0.14)))
    bar_w = (w - gap * (count - 1)) // count
    used = bar_w * count + gap * (count - 1)
    x0 = x + (w - used) // 2
    ramp = RAMPS[palette]
    wet = False
    for index in range(count):
        level = bars[index] if index < len(bars) else None
        bx = x0 + index * (bar_w + gap)
        if level:
            wet = True
            bh = max(4, int(round(chart_h * level / 3.0)))
            step = int(round((level - 1) / 2.0 * (len(ramp) - 1))) if len(ramp) != 4 else level - 1
            full, empty = Image.new("L", (bar_w, bh), 255), Image.new("L", (bar_w, bh), 0)
            paint_ramp(image, [full if k <= step else empty for k in range(len(ramp))], (bx, base - bh + 1), m["u"], palette)
            draw.rectangle([bx, base - bh + 1, bx + bar_w - 1, base], outline=BLACK, width=weight)
        else:
            draw.rectangle([bx, base - weight + 1, bx + bar_w - 1, base], fill=BLACK)
    if not wet:
        note = ("bez srážek" if cs else "dry") if bars else ("předpověď chybí" if cs else "no forecast")
        note, nsize = mr.fit_text(note, fs, w, 10)
        mr.draw_text(image, x + w // 2, top + (chart_h + _cap(nsize)) // 2, note, nsize, BLACK, "c")
    start = data.get("timeline_start")
    if not start and now:
        start = math.floor(float(now) / 900.0) * 900.0
    if start:
        labels = [(0, mr.fmt_clock(float(start), tz), "l"), (4, mr.fmt_clock(float(start) + 3600, tz), "c"),
                  (8, mr.fmt_clock(float(start) + 7200, tz), "r")]
    else:
        labels = [(0, "teď" if cs else "now", "l"), (4, "+1 h", "c"), (8, "+2 h", "r")]
    lsize = fs if mr.text_width("00:00", fs) * 3 + 8 <= used else 10
    if mr.text_width("00:00", lsize) * 3 + 6 > used:
        labels = [labels[0], labels[2]]
    for slot, text, align in labels:
        lx = x0 if slot == 0 else (x0 + used if slot == 8 else x0 + slot * (bar_w + gap) - gap // 2)
        mr.draw_text(image, lx, y + h - 1, text, lsize, BLACK, align)


def render_panel(
    width: int, height: int, m: dict[str, Any], texts: dict[str, Any], data: dict[str, Any], palette: str,
    lang: str, tz: tzinfo | None, now: float | None,
) -> Image.Image:
    """Portrait: headline, two detail lines, two-hour timeline, legend when room is left."""
    image = Image.new("RGB", (width, height), WHITE)
    draw = ImageDraw.Draw(image)
    rule = m["rule"]
    draw.rectangle([0, 0, width - 1, rule - 1], fill=BLACK)
    band = bool(texts.get("band"))
    pad = max(6, int(round(width * 0.055)))
    inner_w = width - 2 * pad
    fs = m["fs"]
    detail_size = mr.font_size(max(10, int(round(width * 0.052))))
    headline = _headline(texts)
    one_size = mr.font_size(max(12, int(width * 0.125)))
    icon_kind = str(texts.get("icon"))
    probe = Image.new("RGB", (max(8, width), max(8, width)), WHITE)

    # headline: one line when it stays large enough, otherwise two
    icon_w = _draw_icon(probe, icon_kind, 0, width // 2, one_size, palette, band)
    icon_gap = max(4, one_size // 4) if icon_w else 0
    fitted, size = mr.fit_text(headline, one_size, inner_w - icon_w - icon_gap, 12)
    lines: list[str]
    if fitted == headline and size >= max(18, int(width * 0.085)):
        lines, head_size = [headline], size
    else:
        parts = [part for part in (texts.get("h1"), texts.get("h2")) if part]
        two_size = mr.font_size(max(14, int(width * 0.19)))
        widest = max(parts, key=lambda part: mr.text_width(part, two_size)) if parts else ""
        _text, head_size = mr.fit_text(widest, two_size, inner_w, 12)
        lines = [mr.fit_text(part, head_size, inner_w, 12)[0] for part in parts]
        icon_w = _draw_icon(probe, icon_kind, 0, width // 2, head_size, palette, band)
        icon_gap = max(4, head_size // 4) if icon_w else 0
    cap = _cap(head_size)
    line_gap = max(4, int(round(head_size * 0.38)))
    details = [text for text in (texts.get("d1"), texts.get("d2")) if text]
    detail_lines = []
    for text in details:
        fitted, dsize = _shorter(text, detail_size, inner_w, 10)
        if fitted:
            detail_lines.append((fitted, dsize))
    dcap = _cap(detail_size)
    dgap = max(4, int(round(detail_size * 0.55)))
    head_h = len(lines) * cap + (len(lines) - 1) * line_gap
    details_h = len(detail_lines) * dcap + max(0, len(detail_lines) - 1) * dgap
    block_gap = max(6, int(round(head_size * 0.5)))
    message_h = head_h + (block_gap + details_h if detail_lines else 0)

    body = height - rule
    v_pad = max(6, int(round(pad * 0.9)))
    remaining = body - 2 * v_pad - message_h
    legend_w, legend_h, _sw, _sh = _legend_size(m, palette, lang)
    show_timeline = remaining >= 4 * fs + 12
    timeline_h = 0
    if show_timeline:
        timeline_h = min(remaining - max(6, fs // 2), int(round(width * 0.62)), int(fs * 9.5))
    left_over = remaining - timeline_h
    show_legend = bool(texts.get("legend", True)) and legend_w <= inner_w and left_over >= legend_h + 2 * max(6, fs // 2) and m["ref"] >= 150
    sections = 1 + (1 if show_timeline else 0) + (1 if show_legend else 0)
    free = body - message_h - timeline_h - (legend_h if show_legend else 0)
    gap = max(4, min(int(round(width * 0.14)), free // (sections + 1)))
    top = rule + max(v_pad, min(gap, (free - gap * (sections - 1)) // 2))

    y = top
    if band:
        draw.rectangle([0, rule, width - 1, y + message_h + max(v_pad, gap // 2) - 1], fill=_accent(palette))
    ink = WHITE if band else BLACK
    for index, line in enumerate(lines):
        baseline = y + cap
        x = pad
        if index == 0 and icon_w:
            if len(lines) == 1:
                _draw_icon(image, icon_kind, x, y + cap // 2, head_size, palette, band)
                x += icon_w + icon_gap
            else:
                end = pad + mr.text_width(line, head_size)
                if end + icon_gap + icon_w <= width - pad:
                    _draw_icon(image, icon_kind, width - pad - icon_w, y + cap // 2, head_size, palette, band)
        mr.draw_text(image, x, baseline, line, head_size, ink)
        y += cap + line_gap
    y -= line_gap
    if detail_lines:
        y += block_gap
        for text, dsize in detail_lines:
            mr.draw_text(image, pad, y + dcap, text, dsize, ink)
            y += dcap + dgap
        y -= dgap
    if band:
        y += max(v_pad, gap // 2)
    if show_timeline:
        y += gap
        _draw_timeline(image, (pad, y, inner_w, timeline_h), m, data, palette, lang, tz, now)
        y += timeline_h
    if show_legend:
        y += gap
        _draw_legend(image, pad, min(y, height - legend_h - 2), m, palette, lang, boxed=False)
    return image


# ---------------------------------------------------------------------------
# Whole picture
# ---------------------------------------------------------------------------
def render(
    width: int, height: int, data: dict[str, Any], radar: dict[str, Any] | None, home: tuple[float, float] | None, *,
    mode: str = "country", country: str = "cz", range_km: Any = DEFAULT_RANGE_KM, palette: str = "bwr",
    lang: str = "cs", tz: tzinfo | None = None, now: float | None = None, show_precipitation: bool = True,
    show_flow: bool = False, last_radar_time: float | None = None, show_wind: bool = False,
    flow_density: Any = DEFAULT_FLOW_DENSITY,
) -> Image.Image:
    """The whole slot. ``home`` is (latitude, longitude); ``radar`` the level raster dict
    {"levels": 'L' image of fine levels, "zoom", "left", "top", "time"} or None."""
    palette = normalize_palette(palette)
    if home is not None:
        home = (float(home[0]), float(home[1]))
        if not (math.isfinite(home[0]) and math.isfinite(home[1]) and abs(home[0]) <= 85 and abs(home[1]) <= 180):
            home = None
    p = plan(width, height, mode, country, range_km, home)
    m = p["m"]
    # "from the west" in the message and the arrows on the map come from one source: the
    # radar flow at home (when it could be measured), else whatever the nowcast says.
    if data.get("state") in ("coming", "now", "storm") and data.get("arrive_from") is not None:
        arriving = home_flow_bearing_from(p, radar, home)
        if arriving is not None:
            data = dict(data, arrive_from=nc.compass_key(arriving))
    texts = mr.state_texts(data, lang, tz, now, last_radar_time)
    image = Image.new("RGB", (p["width"], p["height"]), WHITE)
    portrait = m["portrait"]
    map_image = render_map(
        p, data, radar, home, palette=palette, lang=lang, tz=tz, show_precipitation=show_precipitation,
        show_flow=bool(show_flow or show_wind), legend=not portrait or p["panel"][3] < 8 * m["fs"],
        flow_density=flow_density,
    )
    image.paste(map_image, (p["map"][0], p["map"][1]))
    px, py, pw, ph = p["panel"]
    if portrait:
        panel = render_panel(pw, ph, m, texts, data, palette, lang, tz, now)
    else:
        panel = render_strip(pw, ph, m, texts, palette)
    image.paste(panel, (px, py))
    return image


NODATA = {"state": "nodata", "radar_ok": False, "om_ok": False}


def safe_render(width: int, height: int, data: dict[str, Any] | None, radar: dict[str, Any] | None, home, **kwargs: Any) -> Image.Image:
    """Never raises: bad data falls back to the "Data nedostupná" picture, then to plain text."""
    attempts = ((data or NODATA, radar, home), (NODATA, None, home), (NODATA, None, None))
    for payload, raster, where in attempts:
        try:
            return render(width, height, payload, raster, where, **kwargs)
        except Exception:
            continue
    return mr._plain_nodata(max(8, int(width or 8)), max(8, int(height or 8)))
