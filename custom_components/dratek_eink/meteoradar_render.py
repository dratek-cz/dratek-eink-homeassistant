"""Drawing of the redesigned Meteoradar template ("A - main message + surroundings").

Two independent images, placed side by side (landscape) or one above the other
(portrait) exactly as the panel's _blockRadarMap does:

* the text block  - two-line headline, two detail lines, intensity legend,
* the map block   - square-ish map of the surroundings with 25/50 km rings, home,
                    precipitation (fine intensity, dithered), caption with the radar time.

Everything is drawn with exact master inks and no antialiasing at all: text comes
from baked bitmap glyphs (meteoradar_font.py, Arimo Bold, hinted mono), shapes from
ImageDraw without smoothing, precipitation as a dithered tone layer (meteoradar_dither.py). The result is
palette-safe by construction (see ``palette``: bw / bwr / bwry).

Pure Pillow + stdlib; no Home Assistant, no numpy.
"""

from __future__ import annotations

import base64
import functools
import json
import math
import zlib
from datetime import datetime, tzinfo
from typing import Any

from PIL import Image, ImageChops, ImageDraw, ImageFilter

from . import meteoradar_dither as dither
from . import meteoradar_font as _font_data
from . import meteoradar_nowcast as nc

WHITE = (255, 255, 255)
BLACK = (0, 0, 0)
RED = (220, 20, 12)

# ---------------------------------------------------------------------------
# Bitmap text
# ---------------------------------------------------------------------------


@functools.lru_cache(maxsize=1)
def _glyph_table() -> dict[int, dict[str, list[Any]]]:
    raw = zlib.decompress(base64.b64decode("".join(_font_data._BLOB)))
    return {int(size): table for size, table in json.loads(raw.decode("utf-8")).items()}


def font_size(size: int) -> int:
    """The largest baked size not above ``size`` (smallest one when below all)."""
    sizes = sorted(_glyph_table())
    chosen = sizes[0]
    for candidate in sizes:
        if candidate <= size:
            chosen = candidate
    return chosen


@functools.lru_cache(maxsize=4096)
def _glyph(size: int, char: str) -> tuple[int, int, int, Image.Image | None]:
    """(advance, left, top-above-baseline, 1-bit mask or None) for one glyph."""
    table = _glyph_table()[size]
    entry = table.get(char)
    if entry is None:
        entry = table.get(" ") or [size // 3, 0, 0, 0, 0, ""]
        char = " "
    advance, left, top, width, height, bits = entry
    if not width or not height:
        return advance, left, top, None
    mask = Image.frombytes("1", (width, height), bytes.fromhex(bits))
    return advance, left, top, mask


def text_width(text: str, size: int) -> int:
    size = font_size(size)
    return sum(_glyph(size, ch)[0] for ch in text)


def draw_text(
    image: Image.Image, x: int, baseline: int, text: str, size: int,
    color: tuple[int, int, int] = BLACK, align: str = "l",
) -> int:
    """Draw ``text`` with its baseline at ``baseline``; returns the end x."""
    size = font_size(size)
    width = text_width(text, size)
    if align == "r":
        x -= width
    elif align == "c":
        x -= width // 2
    cursor = x
    for ch in text:
        advance, left, top, mask = _glyph(size, ch)
        if mask is not None:
            image.paste(color, (cursor + left, baseline - top), mask)
        cursor += advance
    return cursor


def fit_text(text: str, size: int, max_width: int, min_size: int = 10) -> tuple[str, int]:
    """Shrink through the baked sizes, then clip with '...', until it fits."""
    sizes = [s for s in sorted(_glyph_table(), reverse=True) if min_size <= s <= font_size(size)]
    for candidate in sizes or [font_size(size)]:
        if text_width(text, candidate) <= max_width:
            return text, candidate
    smallest = (sizes or [font_size(size)])[-1]
    clipped = text
    while clipped and text_width(clipped + "...", smallest) > max_width:
        clipped = clipped[:-1]
    return (clipped.rstrip() + "...") if clipped else "", smallest


# ---------------------------------------------------------------------------
# Tiers: one set of proportions per display class
# ---------------------------------------------------------------------------
TIERS: dict[int, dict[str, Any]] = {
    # m margin, heads = candidate headline sizes, body detail size, cap map caption,
    # leg legend font, sw legend swatch (w, h), lab/gap legend spacing,
    # u raster/line unit, hu home icon scale, iu state icon scale, cgap caption gap
    0: dict(m=8, heads=(28, 24, 22, 20, 18, 16, 14), body=11, cap=11, leg=10, sw=(12, 10), lab=3, gap=8, u=1, hu=1, iu=2, cgap=3),
    1: dict(m=12, heads=(40, 36, 32, 28, 24, 22, 20), body=16, cap=16, leg=14, sw=(18, 13), lab=4, gap=10, u=2, hu=2, iu=3, cgap=6),
    2: dict(m=16, heads=(56, 48, 40, 36, 32, 28, 24), body=20, cap=20, leg=18, sw=(24, 16), lab=5, gap=12, u=2, hu=2, iu=3, cgap=8),
    3: dict(m=32, heads=(72, 64, 56, 48, 40, 36, 32, 28), body=28, cap=24, leg=22, sw=(32, 20), lab=6, gap=14, u=2, hu=3, iu=4, cgap=16),
}


def tier_for_total(width: int, height: int) -> int:
    """Tier of a whole template slot (what the panel's layout and the backend agree on)."""
    portrait = width < height * 0.9
    reference = width if portrait else height      # a 168 px wide strip is as compact as a 128 px high band
    if reference < 176:
        return 0
    if reference < 340:
        return 1
    if reference < 440:
        return 2
    return 3


def radar_layout(width: int, height: int) -> dict[str, Any]:
    """Sizes of the text block and the map block for a whole slot (width x height).

    Mirrors _radarBlockLayout in panel-template-svg.mixin.js; both sides must move
    together. Landscape: text left, map right, both full height. Portrait: text on
    top, map below, both full width.
    """
    width, height = max(1, int(width)), max(1, int(height))
    tier = tier_for_total(width, height)
    t = TIERS[tier]
    m, cap = t["m"], t["cap"]
    if width < height * 0.9:
        map_side = width - 2 * m
        map_h = min(height - 120, map_side + 2 * m + cap + t["cgap"])
        map_h = max(map_h, min(height - 1, 2 * m + cap + t["cgap"] + 40))
        return {
            "portrait": True, "tier": tier,
            "map_w": width, "map_h": map_h, "text_w": width, "text_h": max(1, height - map_h),
        }
    map_inner_w = int(math.floor(width * (0.345 if tier == 0 else 0.40 if tier <= 2 else 0.34) + 0.5))  # JS Math.round
    map_w = map_inner_w + 2 * m
    map_w = max(1, min(map_w, width // 2, width - 80))      # the text column keeps at least half
    return {
        "portrait": False, "tier": tier,
        "map_w": map_w, "map_h": height, "text_w": max(1, width - map_w), "text_h": height,
    }


# ---------------------------------------------------------------------------
# Texts (cs / en)
# ---------------------------------------------------------------------------
_DIR_GEN_CS = {"N": "severu", "NE": "severovýchodu", "E": "východu", "SE": "jihovýchodu",
               "S": "jihu", "SW": "jihozápadu", "W": "západu", "NW": "severozápadu"}
_DIR_ABBR_CS = {"N": "S", "NE": "SV", "E": "V", "SE": "JV", "S": "J", "SW": "JZ", "W": "Z", "NW": "SZ"}
_DIR_NAME_EN = {"N": "north", "NE": "north-east", "E": "east", "SE": "south-east",
                "S": "south", "SW": "south-west", "W": "west", "NW": "north-west"}
LEGEND_NAMES = {"cs": ("slabý", "střední", "silný"), "en": ("light", "moderate", "heavy")}


def _local(ts: float, tz: tzinfo | None) -> datetime:
    moment = datetime.fromtimestamp(ts, tz) if tz is not None else datetime.fromtimestamp(ts).astimezone()
    return moment


def fmt_clock(ts: float, tz: tzinfo | None = None) -> str:
    return _local(ts, tz).strftime("%H:%M")


def _duration(minutes: int, lang: str) -> str:
    minutes = max(0, int(minutes))
    if minutes >= 60:
        hours, rest = divmod(minutes, 60)
        return f"{hours} h {rest} min" if rest else f"{hours} h"
    return f"{minutes} min"


def _round_minutes(minutes: float) -> int:
    minutes = max(0.0, minutes)
    if minutes < 10:
        return int(math.ceil(minutes))
    return int(round(minutes / 5.0)) * 5


def state_texts(
    data: dict[str, Any], lang: str = "cs", tz: tzinfo | None = None, now: float | None = None,
    last_radar_time: float | None = None,
) -> dict[str, Any]:
    """The words of one state: two headline lines, two detail lines, icon, band."""
    cs = not str(lang).lower().startswith("en")
    state = data.get("state") or "nodata"
    snow = data.get("kind") == "snow"
    noun = ("sníh" if snow else "déšť") if cs else ("snow" if snow else "rain")
    levels_cs = ("", "Slabý", "Střední", "Silný")
    levels_en = ("", "Light", "Moderate", "Heavy")
    peak = int(data.get("peak_level") or 0)
    peak_name = (levels_cs if cs else levels_en)[min(3, max(1, peak))] if peak else (levels_cs if cs else levels_en)[1]
    arrive = data.get("arrive_from")
    nearest_km = data.get("nearest_km")
    nearest_dir = data.get("nearest_dir")
    now_ts = now if now is not None else (data.get("now") or 0)

    out: dict[str, Any] = {"h1": "", "h2": "", "d1": "", "d2": "", "icon": "none", "band": False, "legend": True}

    def where(prefix_cs: str, prefix_en: str) -> str:
        if not arrive:
            return ""
        return f", {prefix_cs} {_DIR_GEN_CS[arrive]}" if cs else f", {prefix_en} the {_DIR_NAME_EN[arrive]}"

    if state == "coming":
        eta = _round_minutes(data.get("eta_min") or 0)
        out["icon"] = "snow" if snow else "drop"
        if cs:
            out["h1"] = "Sníh" if snow else "Déšť"
            out["h2"] = f"za {_duration(eta, lang)}"
            lead = ("Až " + peak_name.lower()) if peak >= 3 else peak_name
            out["d1"] = f"{lead} {noun}" + where("od", "from")
        else:
            out["h1"] = "Snow" if snow else "Rain"
            out["h2"] = f"in {_duration(eta, lang)}"
            lead = ("Up to " + peak_name.lower()) if peak >= 3 else peak_name
            out["d1"] = f"{lead} {noun}" + where("od", "from")
        start, end = data.get("start"), data.get("end")
        if start:
            span = (f"{fmt_clock(start, tz)}–{fmt_clock(end, tz)}" if end else
                    (f"od {fmt_clock(start, tz)}" if cs else f"from {fmt_clock(start, tz)}"))
            if nearest_km is not None:
                span += (f", {round(nearest_km)} km daleko" if cs else f", {round(nearest_km)} km away")
            out["d2"] = span
    elif state == "now":
        out["icon"] = "snow" if snow else "drop"
        if cs:
            out["h1"], out["h2"] = "Právě", "sněží" if snow else "prší"
            out["d1"] = f"{peak_name} {noun}"
        else:
            out["h1"], out["h2"] = ("Snowing", "now") if snow else ("Raining", "now")
            out["d1"] = f"{peak_name} {noun}"
        end = data.get("end")
        if end and now_ts:
            left = _round_minutes((end - now_ts) / 60.0)
            out["d1"] += f" do {fmt_clock(end, tz)}" if cs else f" until {fmt_clock(end, tz)}"
            out["d2"] = (f"ustává asi za {_duration(max(5, left), lang)}" if cs
                         else f"easing in about {_duration(max(5, left), lang)}")
        elif data.get("end_open"):
            hours = max(1, round((data.get("horizon_min") or 120) / 60))
            out["d2"] = f"ještě aspoň {hours} h" if cs else f"for at least {hours} h more"
    elif state == "storm":
        out["icon"], out["band"] = "bolt", True
        eta = int(data.get("eta_min") or 0)
        if cs:
            out["h1"] = "Bouřka"
            out["h2"] = "právě teď" if eta <= 2 else f"za {_duration(_round_minutes(eta), lang)}"
            out["d1"] = f"{peak_name} {noun}" + where("od", "from")
            out["d2"] = "Podle entity počasí" if data.get("storm_basis") == "ha" else "Podle předpovědi počasí"
        else:
            out["h1"] = "Storm"
            out["h2"] = "right now" if eta <= 2 else f"in {_duration(_round_minutes(eta), lang)}"
            out["d1"] = f"{peak_name} {noun}" + where("od", "from")
            out["d2"] = "From weather entity" if data.get("storm_basis") == "ha" else "From weather forecast"
    elif state == "none":
        out["icon"] = "sun"
        horizon = int(data.get("horizon_min") or 0)
        if cs:
            out["h1"], out["h2"] = "Bez", "srážek"
            out["d1"] = f"Příštích {max(1, round(horizon / 60))} h sucho" if horizon >= 45 else "Na radaru sucho"
            if nearest_km is not None and nearest_dir:
                out["d2"] = f"Nejbližší déšť {round(nearest_km)} km {_DIR_ABBR_CS[nearest_dir]}"
            elif data.get("radar_ok"):
                out["d2"] = f"V okolí {nc.FIELD_RADIUS_KM} km sucho"
        else:
            out["h1"], out["h2"] = "No", "rain"
            out["d1"] = f"Dry for the next {max(1, round(horizon / 60))} h" if horizon >= 45 else "Dry on the radar"
            if nearest_km is not None and nearest_dir:
                out["d2"] = f"Nearest rain {round(nearest_km)} km {nearest_dir}"
            elif data.get("radar_ok"):
                out["d2"] = f"Dry within {nc.FIELD_RADIUS_KM} km"
    else:
        out["icon"], out["legend"] = "warn", False
        last = last_radar_time or data.get("radar_time")
        if cs:
            out["h1"], out["h2"] = "Data", "nedostupná"
            out["d1"] = f"Poslední snímek {fmt_clock(last, tz)}" if last else "Zdroj radaru neodpovídá"
            out["d2"] = "Další pokus při obnově"
        else:
            out["h1"], out["h2"] = "Data", "unavailable"
            out["d1"] = f"Last frame {fmt_clock(last, tz)}" if last else "Radar source not responding"
            out["d2"] = "Retry on next refresh"
    return out


# ---------------------------------------------------------------------------
# Shapes: icons, level painting
# ---------------------------------------------------------------------------
def _accent(palette: str) -> tuple[int, int, int]:
    return BLACK if palette == "bw" else RED


def _icon_drop(draw: ImageDraw.ImageDraw, x: int, y: int, u: int, color) -> None:
    draw.polygon([(x + 6 * u, y), (x + int(0.4 * u), y + int(9.2 * u)), (x + int(11.6 * u), y + int(9.2 * u))], fill=color)
    draw.ellipse([x, y + 5 * u, x + 12 * u - 1, y + 17 * u - 1], fill=color)


def _icon_bolt(draw: ImageDraw.ImageDraw, x: int, y: int, u: float, color) -> None:
    pts = [(6, 0), (0, 9), (4.5, 9), (2.5, 18), (10, 6.5), (5.5, 6.5), (9, 0)]
    draw.polygon([(x + px * u, y + py * u) for px, py in pts], fill=color)


def _icon_sun(draw: ImageDraw.ImageDraw, cx: int, cy: int, r: int, u: int, color) -> None:
    draw.ellipse([cx - r, cy - r, cx + r - 1, cy + r - 1], fill=color)
    for k in range(8):
        a = math.pi / 4 * k
        x0, y0 = cx + (r + 2 * u) * math.cos(a), cy + (r + 2 * u) * math.sin(a)
        x1, y1 = cx + (r + 5 * u) * math.cos(a), cy + (r + 5 * u) * math.sin(a)
        draw.line([(round(x0), round(y0)), (round(x1), round(y1))], fill=color, width=max(1, u if r <= 6 else 2 * u))


def _icon_snow(draw: ImageDraw.ImageDraw, x: int, y: int, u: int, color) -> None:
    cx, cy, r = x + 6 * u, y + 9 * u, 8 * u
    for k in range(3):
        a = math.pi / 3 * k + math.pi / 6
        dx, dy = r * math.cos(a), r * math.sin(a)
        draw.line([(round(cx - dx), round(cy - dy)), (round(cx + dx), round(cy + dy))], fill=color, width=max(1, u))
        for sign in (-1, 1):
            bx, by = cx + sign * dx * 0.62, cy + sign * dy * 0.62
            for side in (-1, 1):
                a2 = a + side * math.pi / 3
                draw.line(
                    [(round(bx), round(by)), (round(bx + sign * 0.3 * r * math.cos(a2) ), round(by + sign * 0.3 * r * math.sin(a2)))],
                    fill=color, width=max(1, u),
                )


def _icon_warn(draw: ImageDraw.ImageDraw, x: int, y: int, w: int, color, fg) -> None:
    h = int(w * 0.88)
    draw.polygon([(x + w / 2, y), (x + w - 1, y + h - 1), (x, y + h - 1)], fill=color)
    bw = max(2, w // 9)
    draw.rectangle([x + w // 2 - bw // 2, y + int(h * 0.38), x + w // 2 - bw // 2 + bw - 1, y + int(h * 0.38) + int(h * 0.30) - 1], fill=fg)
    draw.rectangle([x + w // 2 - bw // 2, y + int(h * 0.74), x + w // 2 - bw // 2 + bw - 1, y + int(h * 0.74) + bw - 1], fill=fg)


_HOUSE = (
    ".....#.....", "....###....", "...#####...", "..#######..", ".#########.",
    "###########", ".#########.", ".###...###.", ".###...###.", ".###...###.",
)
HOUSE_W, HOUSE_H = len(_HOUSE[0]), len(_HOUSE)


def draw_house(image: Image.Image, cx: int, cy: int, u: int) -> None:
    """Home pictogram with a white protective rim, centred on (cx, cy)."""
    w, h = HOUSE_W * u, HOUSE_H * u
    ox, oy = cx - w // 2, cy - h // 2
    pad = 2 * u
    layer = Image.new("L", (w + 2 * pad, h + 2 * pad), 0)
    ldraw = ImageDraw.Draw(layer)
    for j, row in enumerate(_HOUSE):
        for i, ch in enumerate(row):
            if ch == "#":
                ldraw.rectangle([pad + i * u, pad + j * u, pad + (i + 1) * u - 1, pad + (j + 1) * u - 1], fill=255)
    halo = layer.filter(ImageFilter.MaxFilter(2 * pad + 1)) if pad >= 1 else layer
    halo = halo.point(lambda v: 255 if v else 0)
    image.paste(WHITE, (ox - pad, oy - pad), halo)
    image.paste(BLACK, (ox - pad, oy - pad), layer)


def _pattern(kind: str, width: int, height: int, u: int, ox: int = 0, oy: int = 0) -> Image.Image:
    """'L' mask 0/255: ``dots`` = one u x u pixel in each 2u x 2u cell, ``checker`` = half."""
    rows = bytearray()
    for y in range(height):
        cy = ((y + oy) // u) % 2
        if kind == "dots":
            if cy:
                rows += bytes(width)
            else:
                rows += bytes(255 if ((x + ox) // u) % 2 == 0 else 0 for x in range(width))
        else:
            rows += bytes(255 if (((x + ox) // u) + ((y + oy) // u)) % 2 == 0 else 0 for x in range(width))
    return Image.frombytes("L", (width, height), bytes(rows))


def paint_levels(
    image: Image.Image, masks: dict[int, Image.Image], origin: tuple[int, int], u: int, palette: str,
) -> None:
    """Paint three intensity levels from thresholded masks (``masks[k]`` = level >= k).

    weak   : regular dots, one pixel per 2 x 2 cell
    medium : solid red (BW: 50 % checkerboard)
    strong : solid red with a black outline (BW: solid black)
    """
    ox, oy = origin
    accent = _accent(palette)
    first = masks[1]
    width, height = first.size
    dots = _pattern("dots", width, height, u, ox, oy)
    image.paste(accent, (ox, oy), ImageChops.multiply(first, dots))
    if palette == "bw":
        checker = _pattern("checker", width, height, u, ox, oy)
        image.paste(BLACK, (ox, oy), ImageChops.multiply(masks[2], checker))
        image.paste(BLACK, (ox, oy), masks[3])
        return
    image.paste(accent, (ox, oy), masks[2])
    image.paste(accent, (ox, oy), masks[3])
    size = 2 * u + 1
    padded = ImageChops.invert(Image.new("L", (width + 2 * size, height + 2 * size), 255))
    padded.paste(masks[3], (size, size))
    eroded = padded.filter(ImageFilter.MinFilter(size)).crop((size, size, size + width, size + height))
    edge = ImageChops.subtract(masks[3], eroded)
    image.paste(BLACK, (ox, oy), edge)


def _swatch(image: Image.Image, x: int, y: int, level: int, w: int, h: int, u: int, palette: str) -> None:
    """Legend swatch: the dithered look of that level on the map (same ink ladder and diffusion)."""
    dither.paint_tone(image, dither.flat_tone(w, h, dither.representative_tone(level)), (x, y), palette)
    ImageDraw.Draw(image).rectangle([x, y, x + w - 1, y + h - 1], outline=BLACK, width=1)


# ---------------------------------------------------------------------------
# Text block
# ---------------------------------------------------------------------------
def _legend(image: Image.Image, x: int, bottom: int, avail: int, t: dict[str, Any], palette: str, lang: str) -> None:
    """Three swatches with names; wraps to more rows (growing upward) when narrow.

    ``bottom`` is the y just below the last swatch row.
    """
    sw_w, sw_h = t["sw"]
    names = LEGEND_NAMES["en" if str(lang).lower().startswith("en") else "cs"]
    rows: list[list[tuple[int, int, str]]] = [[]]
    cursor = 0
    for level in (1, 2, 3):
        label = names[level - 1]
        item_w = sw_w + t["lab"] + text_width(label, t["leg"])
        if rows[-1] and cursor + item_w > avail:
            rows.append([])
            cursor = 0
        rows[-1].append((cursor, level, label))
        cursor += item_w + t["gap"]
    row_pitch = sw_h + 4
    top = bottom - sw_h - (len(rows) - 1) * row_pitch
    for index, row in enumerate(rows):
        y = top + index * row_pitch
        for offset, level, label in row:
            _swatch(image, x + offset, y, level, sw_w, sw_h, t["u"], palette)
            draw_text(image, x + offset + sw_w + t["lab"], y + sw_h - 1, label, t["leg"])


def _draw_state_icon(image: Image.Image, kind: str, x_right: int, y: int, t: dict[str, Any], palette: str, on_band: bool) -> int:
    """Draws the state pictogram right-aligned at x_right; returns its left x."""
    draw = ImageDraw.Draw(image)
    accent = _accent(palette)
    iu = t["iu"]
    if kind in ("drop",):
        w = 12 * iu
        _icon_drop(draw, x_right - w, y, iu, accent)
        return x_right - w
    if kind == "snow":
        w = 12 * iu
        _icon_snow(draw, x_right - w, y, iu, accent)
        return x_right - w
    if kind == "bolt":
        w = int(10 * iu * 1.1)
        _icon_bolt(draw, x_right - w, y, iu * 1.1, WHITE if on_band else accent)
        return x_right - w
    if kind == "sun":
        r = 5 * max(1, iu // 1) if iu < 3 else 5 * iu - 2
        r = max(5, min(r, 7 * iu // 2 + 1))
        cx = x_right - r - 5 * max(1, iu // 2)
        _icon_sun(draw, cx, y + 9 * iu // 2 + 4, r, max(1, iu // 2), BLACK)
        return cx - r - 5 * max(1, iu // 2)
    if kind == "warn":
        w = 13 * iu
        _icon_warn(draw, x_right - w, y, w, accent, WHITE)
        return x_right - w
    return x_right


def render_text_block(
    width: int, height: int, data: dict[str, Any], *, palette: str = "bwr", lang: str = "cs",
    tz: tzinfo | None = None, tier: int | None = None, now: float | None = None,
    last_radar_time: float | None = None,
) -> Image.Image:
    """The headline column. ``data`` is a compute_nowcast() dict."""
    width, height = max(8, int(width)), max(8, int(height))
    t = TIERS[tier if tier in TIERS else _guess_tier(width, height)]
    image = Image.new("RGB", (width, height), WHITE)
    words = state_texts(data, lang, tz, now, last_radar_time)
    m = t["m"]
    avail = width - 2 * m
    # Headline: the largest candidate whose widest line fits and whose two lines
    # take at most 46 % of the height (the red band of a storm covers them). The
    # pictogram top right is kept by going one step smaller when the larger size
    # would run into it; when that does not help either, the icon is dropped.
    icon_w = 12 * t["iu"] + m
    icon_h = 20 * t["iu"]

    def fits(candidate: int) -> bool:
        pitch_ = round(candidate * 1.1)
        widest_ = max(text_width(words["h1"], candidate), text_width(words["h2"], candidate))
        return widest_ <= avail and 2 * pitch_ <= height * 0.46

    def clashes(candidate: int) -> bool:
        base_1 = m + round(candidate * 0.93)
        for text, base in ((words["h1"], base_1), (words["h2"], base_1 + round(candidate * 1.1))):
            if base - round(candidate * 0.74) < m + icon_h and m + text_width(text, candidate) + icon_w > width:
                return True
        return False

    candidates = list(t["heads"]) + [c for c in sorted(_glyph_table(), reverse=True) if 10 <= c < t["heads"][-1]]
    fitting = [c for c in candidates if fits(c)]
    head = fitting[0] if fitting else candidates[-1]
    draw_icon = not clashes(head)
    if not draw_icon and len(fitting) > 1 and not clashes(fitting[1]):
        head, draw_icon = fitting[1], True
    head = font_size(head)
    pitch = round(head * 1.1)
    base1 = m + round(head * 0.93)
    base2 = base1 + pitch
    band_h = base2 + round(head * 0.45)
    fg = WHITE if words["band"] else BLACK
    draw = ImageDraw.Draw(image)
    if words["band"]:
        draw.rectangle([0, 0, width - 1, band_h - 1], fill=_accent(palette))
    draw_text(image, m, base1, words["h1"], head, fg)
    draw_text(image, m, base2, words["h2"], head, fg)

    # State pictogram top right (see above for when it is dropped).
    if draw_icon:
        _draw_state_icon(image, words["icon"], width - m, m, t, palette, words["band"])

    # Details
    body = t["body"]
    legend_top = height - m - t["sw"][1] - 1
    detail_gap = round(head * 0.8 + body * 0.45)
    line_pitch = round(body * 1.3)
    y = max(base2 + detail_gap, band_h + body + 4)
    legend_rows = 1
    if words["legend"]:
        used = sum(t["sw"][0] + t["lab"] + text_width(n, t["leg"]) + t["gap"] for n in LEGEND_NAMES["en" if str(lang).lower().startswith("en") else "cs"]) - t["gap"]
        legend_rows = 1 if used <= avail else 2
    legend_top -= (legend_rows - 1) * (t["sw"][1] + 4)
    limit = legend_top - 3 if words["legend"] else height - m
    for key in ("d1", "d2"):
        text = words[key]
        if not text:
            continue
        if y > limit:
            break
        fitted, size = fit_text(text, body, avail)
        draw_text(image, m, y, fitted, size)
        y += line_pitch
    if words["legend"]:
        _legend(image, m, legend_top + t["sw"][1], avail, t, palette, lang)
    return image


def _guess_tier(width: int, height: int) -> int:
    return tier_for_total(width, height)


# ---------------------------------------------------------------------------
# Map block
# ---------------------------------------------------------------------------
def _dp(points: list[tuple[float, float]], eps: float) -> list[tuple[float, float]]:
    if len(points) < 3:
        return points
    (x0, y0), (x1, y1) = points[0], points[-1]
    dx, dy = x1 - x0, y1 - y0
    norm = math.hypot(dx, dy) or 1e-9
    best, index = 0.0, 0
    for i in range(1, len(points) - 1):
        d = abs(dy * (points[i][0] - x0) - dx * (points[i][1] - y0)) / norm
        if d > best:
            best, index = d, i
    if best > eps:
        return _dp(points[: index + 1], eps)[:-1] + _dp(points[index:], eps)
    return [points[0], points[-1]]


def _chaikin(points: list[tuple[float, float]]) -> list[tuple[float, float]]:
    out: list[tuple[float, float]] = []
    n = len(points)
    for i in range(n):
        p, q = points[i], points[(i + 1) % n]
        out.append((0.75 * p[0] + 0.25 * q[0], 0.75 * p[1] + 0.25 * q[1]))
        out.append((0.25 * p[0] + 0.75 * q[0], 0.25 * p[1] + 0.75 * q[1]))
    return out


def _border_polygons(country: str) -> list[tuple[tuple[float, float], ...]]:
    from .meteoradar import COUNTRY_BORDERS, EUROPE_OVERVIEW_BORDERS

    key = str(country or "cz").lower()
    if key == "eu":
        return [tuple(border) for _name, border in EUROPE_OVERVIEW_BORDERS]
    return [tuple(COUNTRY_BORDERS.get(key, COUNTRY_BORDERS["cz"]))]


def _project(lon: float, lat: float, home: tuple[float, float]) -> tuple[float, float]:
    """(east km, north km) of a point relative to home."""
    return (
        (lon - home[1]) * 111.32 * math.cos(math.radians(home[0])),
        (lat - home[0]) * 111.32,
    )


def _draw_border(
    image: Image.Image, country: str, home: tuple[float, float], kmpx: float, t: dict[str, Any], casing: bool = False,
) -> None:
    width, height = image.size
    draw = ImageDraw.Draw(image)
    thickness = 1 if t["u"] == 1 else 2
    margin = 40
    segments: list[list[tuple[int, int]]] = []
    for polygon in _border_polygons(country):
        pts = []
        for lon, lat in polygon:
            east, north = _project(lon, lat, home)
            pts.append((width / 2 + east / kmpx, height / 2 - north / kmpx))
        if len(pts) < 4:
            continue
        # Skip polygons that cannot touch the view at all.
        xs = [p[0] for p in pts]
        ys = [p[1] for p in pts]
        if max(xs) < -margin or min(xs) > width + margin or max(ys) < -margin or min(ys) > height + margin:
            continue
        far = max(range(len(pts)), key=lambda i: (pts[i][0] - pts[0][0]) ** 2 + (pts[i][1] - pts[0][1]) ** 2)
        simplified = _dp(pts[: far + 1], 0.8)[:-1] + _dp(pts[far:] + [pts[0]], 0.8)[:-1]
        if len(simplified) >= 3:
            simplified = _chaikin(simplified)
        n = len(simplified)
        for i in range(n):
            a, b = simplified[i], simplified[(i + 1) % n]
            if (a[0] < -margin and b[0] < -margin) or (a[0] > width + margin and b[0] > width + margin):
                continue
            if (a[1] < -margin and b[1] < -margin) or (a[1] > height + margin and b[1] > height + margin):
                continue
            segments.append([(round(a[0]), round(a[1])), (round(b[0]), round(b[1]))])
    if casing:                                   # white edge, so the line stays sharp over dithered rain
        for segment in segments:
            draw.line(segment, fill=WHITE, width=thickness + 2)
    for segment in segments:
        draw.line(segment, fill=BLACK, width=thickness)


def _draw_ring(image: Image.Image, cx: float, cy: float, radius: float, u: int, on: int, off: int, casing: bool = False) -> None:
    """Dashed circle (1 u thick). Without ``casing`` drawn only over white so rain and border stay
    clean; with it (over dithered rain) every dash gets a white edge and is drawn black over the dots."""
    width, height = image.size
    px = image.load()
    count = max(16, int(2 * math.pi * radius * 4))
    seen: list[tuple[int, int]] = []
    last = None
    for i in range(count):
        a = 2 * math.pi * i / count
        p = (int(math.floor(cx + radius * math.cos(a))), int(math.floor(cy + radius * math.sin(a))))
        if p != last:
            seen.append(p)
        last = p
    if len(seen) > 1 and seen[0] == seen[-1]:
        seen.pop()
    period = on + off
    dashes = [(x, y) for k, (x, y) in enumerate(seen) if k % period < on]
    if casing:
        for x, y in dashes:
            for dx in range(-1, u + 1):
                for dy in range(-1, u + 1):
                    xx, yy = x + dx, y + dy
                    if 0 <= xx < width and 0 <= yy < height and px[xx, yy] != BLACK:
                        px[xx, yy] = WHITE
    for x, y in dashes:
        for dx in range(u):
            for dy in range(u):
                xx, yy = x + dx, y + dy
                if 0 <= xx < width and 0 <= yy < height and (casing or px[xx, yy] == WHITE):
                    px[xx, yy] = BLACK


def _level_masks(
    field: Image.Image, scale_km: float, kmpx: float, out_w: int, out_h: int, u: int,
) -> dict[int, Image.Image]:
    """Smooth 0/255 masks (level >= k) of the field resampled to the map's pixels."""
    ratio = kmpx / scale_km                      # field pixels per map pixel
    half_x, half_y = out_w * ratio / 2.0, out_h * ratio / 2.0
    cx, cy = field.width / 2.0, field.height / 2.0
    pad = max(0, int(math.ceil(max(half_x - cx, half_y - cy))) + 2)
    source = field
    if pad:
        source = Image.new("L", (field.width + 2 * pad, field.height + 2 * pad), 0)
        source.paste(field, (pad, pad))
        cx += pad
        cy += pad
    box = (cx - half_x, cy - half_y, cx + half_x, cy + half_y)
    up = 1.0 / ratio
    masks: dict[int, Image.Image] = {}
    for level in (1, 2, 3):
        binary = source.point(lambda v, lv=level: 255 if v >= lv else 0)
        scaled = binary.resize((out_w, out_h), Image.Resampling.BICUBIC, box=box)
        radius = max(0.5, 0.45 * up) if up > 1.0 else 0.5
        scaled = scaled.filter(ImageFilter.GaussianBlur(radius))
        mask = scaled.point(lambda v: 255 if v >= 128 else 0)
        raw = bytearray(mask.tobytes())
        flags = bytearray(1 if v else 0 for v in raw)
        nc.remove_small_blobs(flags, out_w, out_h, max(14, 12 * u * u))
        masks[level] = Image.frombytes("L", (out_w, out_h), bytes(255 if f else 0 for f in flags))
    # keep the levels nested (a strong cell is also medium and weak)
    masks[2] = ImageChops.lighter(masks[2], masks[3])
    masks[1] = ImageChops.lighter(masks[1], masks[2])
    return masks


def _rain_tone(field: Image.Image, scale_km: float, kmpx: float, out_w: int, out_h: int, u: int) -> Image.Image | None:
    """'L' tone of the rain for the map block (one value per dither cell), from the fine intensity
    the nowcast keeps with the field (``field.info["intensity"]``, dBZ * 4); a field without it
    (older caches) falls back to its classic levels 0..3."""
    cell = dither.dithered_cell(u)
    cw, ch = -(-out_w // cell), -(-out_h // cell)
    source = field.info.get("intensity") if isinstance(getattr(field, "info", None), dict) else None
    if not isinstance(source, Image.Image) or source.size != field.size:
        source = dither.intensity_from_levels(field, fine=False)
    else:
        source = source.convert("L")
    ratio = kmpx * cell / scale_km                  # field pixels per dither cell
    half_x, half_y = cw * ratio / 2.0, ch * ratio / 2.0
    cx, cy = source.width / 2.0, source.height / 2.0
    pad = max(0, int(math.ceil(max(half_x - cx, half_y - cy))) + 3)
    if pad:
        padded = Image.new("L", (source.width + 2 * pad, source.height + 2 * pad), 0)
        padded.paste(source, (pad, pad))
        source = padded
        cx += pad
        cy += pad
    box = (cx - half_x, cy - half_y, cx + half_x, cy + half_y)
    return dither.tone_image(dither.sample_intensity(source, box, cw, ch))


def _wind_arrow(image: Image.Image, x: int, y: int, size: int, from_deg: float, speed: float, t: dict[str, Any]) -> None:
    """Small boxed arrow showing where the wind blows to, with its speed."""
    draw = ImageDraw.Draw(image)
    label = f"{round(speed)}"
    lw = text_width(label, t["leg"])
    box_w, box_h = size + lw + 6, size + 4
    draw.rectangle([x, y, x + box_w - 1, y + box_h - 1], fill=WHITE, outline=BLACK)
    cx, cy = x + 3 + size / 2, y + 2 + size / 2
    flow = math.radians((from_deg + 180.0) % 360.0)
    dx, dy = math.sin(flow), -math.cos(flow)
    r = size / 2 - 1
    tip = (cx + dx * r, cy + dy * r)
    tail = (cx - dx * r, cy - dy * r)
    draw.line([tail, tip], fill=BLACK, width=max(1, t["u"]))
    for sign in (-1, 1):
        a = math.atan2(dy, dx) + math.pi + sign * 0.5
        draw.line([tip, (tip[0] + math.cos(a) * size * 0.4, tip[1] + math.sin(a) * size * 0.4)], fill=BLACK, width=max(1, t["u"]))
    draw_text(image, x + size + 5, y + box_h - 3, label, t["leg"])


def render_map_block(
    width: int, height: int, data: dict[str, Any], field: Image.Image | None, scale_km: float | None,
    home: tuple[float, float] | None, *, country: str = "cz", show_precipitation: bool = True,
    show_wind: bool = False, palette: str = "bwr", lang: str = "cs", tz: tzinfo | None = None,
    tier: int | None = None, radar_time: float | None = None,
) -> Image.Image:
    """The map column. ``home`` is (latitude, longitude)."""
    width, height = max(8, int(width)), max(8, int(height))
    t = TIERS[tier if tier in TIERS else _guess_tier(width, height)]
    image = Image.new("RGB", (width, height), WHITE)
    m, u = t["m"], t["u"]
    cap_h = t["cap"] + t["cgap"]
    mw, mh = width - 2 * m, height - 2 * m - cap_h
    if mw < 24 or mh < 24:           # absurdly small slot: just a frame
        ImageDraw.Draw(image).rectangle([0, 0, width - 1, height - 1], outline=BLACK)
        return image
    state = data.get("state") or "nodata"
    cs = not str(lang).lower().startswith("en")
    mx, my = m, m
    kmpx = 50.0 / (0.46 * min(mw, mh))
    cap_base = height - m - 1

    if state == "nodata":
        draw = ImageDraw.Draw(image)
        draw.rectangle([mx, my, mx + mw - 1, my + mh - 1], outline=BLACK, width=u)
        label = "bez dat" if cs else "no data"
        size = font_size(max(t["body"], min(t["heads"][-1] + 2, mw // 7 + 4)))
        label, size = fit_text(label, size, mw - 4)
        draw_text(image, mx + mw // 2, my + mh // 2 + size // 3, label, size, BLACK, "c")
        draw_text(image, mx, cap_base, "Radar ?", t["cap"])
        return image

    mapimg = Image.new("RGB", (mw, mh), WHITE)
    rain = False
    if show_precipitation and field is not None and scale_km:
        tone = _rain_tone(field, scale_km, kmpx, mw, mh, u)
        if tone is not None:
            dither.paint_tone(mapimg, tone, (0, 0), palette, dither.dithered_cell(u), (mw, mh))
            rain = True
    if home is not None:
        _draw_border(mapimg, country, home, kmpx, t, casing=rain)
    cx, cy = mw / 2.0, mh / 2.0
    on, off = (2, 3) if u == 1 else (2 * u, 3 * u)
    for km in (25, 50):
        _draw_ring(mapimg, cx, cy, km / kmpx, u, on, off, casing=rain)
    # ring labels on a white plate
    for km, label in ((25, "25"), (50, "50")):
        r = km / kmpx
        fs = t["leg"]
        ty = round(cy - r) if km == 25 else round(cy + r) - fs // 2
        w = text_width(label, fs) + 4 * u
        if ty - fs // 2 - 1 >= 0 and ty + fs // 2 + 2 * u <= mh:
            ImageDraw.Draw(mapimg).rectangle([round(cx) - w // 2, ty - fs // 2 - u, round(cx) - w // 2 + w - 1, ty - fs // 2 - u + fs + 2 * u - 1], fill=WHITE)
            draw_text(mapimg, round(cx), ty + fs // 2 - u, label, fs, BLACK, "c")
    draw_house(mapimg, round(cx), round(cy), t["hu"])
    # nearest echo chip (calm state): direction and distance, top right
    if state == "none" and data.get("nearest_km") is not None and data.get("nearest_dir"):
        label = (f"{_DIR_ABBR_CS[data['nearest_dir']]} " if cs else f"{data['nearest_dir']} ") + f"{round(data['nearest_km'])} km"
        fs = t["leg"]
        w = text_width(label, fs) + 6 * u
        if w < mw - 4:
            ImageDraw.Draw(mapimg).rectangle([mw - w - 2 * u, 2 * u, mw - 2 * u - 1, 2 * u + fs + 4 * u - 1], fill=WHITE)
            draw_text(mapimg, mw - w + u, 2 * u + fs + u, label, fs)
    if show_wind and data.get("wind"):
        speed, from_deg = data["wind"]
        _wind_arrow(mapimg, 2 * u, mh - (t["leg"] + 8 + 2 * u) - 2 * u, t["leg"], from_deg, speed, t)
    ImageDraw.Draw(mapimg).rectangle([0, 0, mw - 1, mh - 1], outline=BLACK, width=u)
    image.paste(mapimg, (mx, my))
    stamp = radar_time or data.get("radar_time")
    if show_precipitation:
        caption = (("Radar " if cs else "Radar ") + fmt_clock(stamp, tz)) if stamp and data.get("radar_ok") else "Radar ?"
    else:
        caption = "Okolí 50 km" if cs else "Area 50 km"
    draw_text(image, mx, cap_base, caption, t["cap"])
    return image


# ---------------------------------------------------------------------------
# Failure-proof entry points
# ---------------------------------------------------------------------------
NODATA = {"state": "nodata", "radar_ok": False, "om_ok": False}


def _plain_nodata(width: int, height: int) -> Image.Image:
    """Last-resort picture, using nothing but the baked font: still a clean message."""
    image = Image.new("RGB", (max(8, width), max(8, height)), WHITE)
    size = font_size(max(10, min(24, image.height // 5)))
    text, size = fit_text("Data nedostupná", size, image.width - 8)
    draw_text(image, image.width // 2, image.height // 2 + size // 3, text, size, BLACK, "c")
    ImageDraw.Draw(image).rectangle([0, 0, image.width - 1, image.height - 1], outline=BLACK)
    return image


def safe_text_block(width: int, height: int, data: dict[str, Any] | None, **kwargs: Any) -> Image.Image:
    for payload in (data or NODATA, NODATA):
        try:
            return render_text_block(width, height, payload, **kwargs)
        except Exception:
            continue
    return _plain_nodata(width, height)


def safe_map_block(width: int, height: int, data: dict[str, Any] | None, field, scale_km, home, **kwargs: Any) -> Image.Image:
    try:
        return render_map_block(width, height, data or NODATA, field, scale_km, home, **kwargs)
    except Exception:
        pass
    try:
        return render_map_block(width, height, NODATA, None, None, None, **kwargs)
    except Exception:
        return _plain_nodata(width, height)
