"""Precipitation as a dithered tone layer, for the few-ink Meteoradar pictures.

The radar delivers a continuous intensity (RainViewer colour -> dBZ, see
meteoradar_nowcast.intensity_from_rgba). Painting it as three or four flat levels
gives big blobs on a display with two to six inks. Instead the intensity is turned
into a *tone* (0 = dry .. 1 = the heaviest echo) and error-diffused onto a short
"ink ladder" of the display - white -> accent -> darker ink - so a soft gradient
becomes a density of dots, exactly like an uploaded picture (the same Floyd-Steinberg
weights 7/3/5/1, plain left-to-right scan and nearest-ink rule as
svg_render.quantize_bwr_dithered and the panel's ditherToEinkPalette).

Only the rain layer is dithered; borders, rings, labels, the house and the arrows are
drawn over it afterwards, unsmoothed, so they stay sharp. Every output pixel is one
of the display's master inks (palettes.INK_MASTER), nothing in between.

Pure Pillow + stdlib; no Home Assistant, no numpy.
"""

from __future__ import annotations

import math
from bisect import bisect_left
from typing import Any

from PIL import Image, ImageFilter

WHITE = (255, 255, 255)
BLACK = (0, 0, 0)
RED = (220, 20, 12)
YELLOW = (244, 196, 0)
GREEN = (26, 143, 60)
BLUE = (28, 79, 160)
ORANGE = (240, 120, 0)

# Intensity image: 'L', value = dBZ * 4 (0 = no echo). Marshall-Palmer: 29 dBZ ~ 2.5 mm/h,
# 37 dBZ ~ 7.6 mm/h - the same limits as the text / legend levels (weak / medium / strong).
DBZ_SCALE = 4

# dBZ -> tone. Below 10 dBZ nothing is drawn (drizzle / clutter), 15 dBZ is a faint stipple,
# the "weak" range (to 29 dBZ) fills up to 42 %, "medium" (to 37 dBZ) to 69 %, "strong" goes
# on to the full tone at 52 dBZ, so heavy rain is dense but not one flat area.
TONE_POINTS = ((10.0, 0.0), (15.0, 0.08), (22.0, 0.25), (29.0, 0.42), (37.0, 0.69), (46.0, 0.92), (52.0, 1.0))

# Ink ladder per palette: (tone where this ink is "full", ink). Between two rungs the pixels
# mix the two neighbouring inks, so weak rain is sparse accent dots, medium is solid accent,
# strong brings in the darker ink. Black is the top rung of every colour palette.
LADDERS: dict[str, tuple[tuple[float, tuple[int, int, int]], ...]] = {
    "bw": ((0.0, WHITE), (1.0, BLACK)),
    "bwr": ((0.0, WHITE), (0.70, RED), (1.0, BLACK)),
    "bwry": ((0.0, WHITE), (0.26, YELLOW), (0.62, RED), (1.0, BLACK)),
    "bwrgby": ((0.0, WHITE), (0.18, BLUE), (0.36, GREEN), (0.54, YELLOW), (0.72, RED), (1.0, BLACK)),
    "bwrgbyo": ((0.0, WHITE), (0.15, BLUE), (0.30, GREEN), (0.45, YELLOW), (0.60, ORANGE), (0.75, RED), (1.0, BLACK)),
}
# Black on white only: do not let the heaviest rain turn into one solid black area.
TONE_CAP = {"bw": 0.9}

# Fallback when only the classic levels are known: representative dBZ of a level.
_FINE_DBZ = (0.0, 19.0, 26.0, 34.0, 41.0, 49.0)      # fine levels 0..5 (meteoradar_nowcast.levels_fine_from_rgba)
_CLASSIC_DBZ = (0.0, 20.0, 33.0, 42.0)               # classic levels 0..3


def ladder_for(palette: str | None) -> tuple[tuple[float, tuple[int, int, int]], ...]:
    return LADDERS.get(str(palette or "").lower(), LADDERS["bwr"])


def dithered_cell(u: int) -> int:
    """Pixels per dither cell for the rain layer: 1 up to the common sizes, 2 on very large panels."""
    return 1 if u <= 2 else 2


def _tone_for_dbz(dbz: float) -> float:
    if dbz <= TONE_POINTS[0][0]:
        return 0.0
    for (d0, t0), (d1, t1) in zip(TONE_POINTS, TONE_POINTS[1:]):
        if dbz <= d1:
            return t0 + (t1 - t0) * (dbz - d0) / (d1 - d0)
    return 1.0


_TONE_LUT = bytes(int(round(255 * _tone_for_dbz(v / DBZ_SCALE))) for v in range(256))


def tone_image(intensity: Image.Image) -> Image.Image:
    """'L' tone 0..255 from an intensity image (dBZ * 4)."""
    return intensity.convert("L").point(list(_TONE_LUT))


def intensity_from_levels(levels: Image.Image, fine: bool = True) -> Image.Image:
    """Intensity image (dBZ * 4) from classic (0..3) or fine (0..5) levels - a stepped stand-in
    used only when the real intensity raster is not available."""
    table = _FINE_DBZ if fine else _CLASSIC_DBZ
    lut = [int(round(table[v] * DBZ_SCALE)) if v < len(table) else int(round(table[-1] * DBZ_SCALE)) for v in range(256)]
    return levels.convert("L").point(lut)


def sample_intensity(
    source: Image.Image, box: tuple[float, float, float, float], out_w: int, out_h: int,
) -> Image.Image:
    """Resample the intensity raster ``source`` (region ``box``) to out_w x out_h cells.

    Averaging when the map is coarser than the radar (the dots then carry the mean intensity of
    the area), smooth interpolation plus a light blur when it is finer (no pixel staircase)."""
    ratio_x = (box[2] - box[0]) / max(1, out_w)
    ratio = max(1e-6, ratio_x)
    if ratio >= 1.0:
        return source.resize((out_w, out_h), Image.Resampling.BOX, box=box)
    scaled = source.resize((out_w, out_h), Image.Resampling.BICUBIC, box=box)
    return scaled.filter(ImageFilter.GaussianBlur(min(2.0, 0.4 / ratio)))


def _diffuse(tone: bytes, width: int, height: int, stops: list[float], scale: float) -> bytes:
    """Floyd-Steinberg on a scalar tone; returns the ladder rung index per pixel (0 = white).

    Dry pixels (tone 0) stay white and neither take nor give error, so nothing leaks out of the
    rain area; the weights (7, 3, 5, 1 / 16) and the left-to-right scan are those of the
    picture dithering."""
    mids = [(stops[i] + stops[i + 1]) / 2.0 for i in range(len(stops) - 1)]
    top = stops[-1]
    out = bytearray(width * height)
    cur = [0.0] * (width + 2)
    nxt = [0.0] * (width + 2)
    for y in range(height):
        base = y * width
        row = tone[base:base + width]
        if row.count(0) == width:
            cur = [0.0] * (width + 2)
            nxt = [0.0] * (width + 2)
            continue
        for x in range(width):
            t = row[x]
            if not t:
                continue
            v = t * scale + cur[x + 1]
            if v < 0.0:
                v = 0.0
            elif v > top:
                v = top
            k = bisect_left(mids, v)
            out[base + x] = k
            e = v - stops[k]
            if e:
                cur[x + 2] += e * 0.4375
                nxt[x] += e * 0.1875
                nxt[x + 1] += e * 0.3125
                nxt[x + 2] += e * 0.0625
        cur, nxt = nxt, [0.0] * (width + 2)
    return bytes(out)


def dither_layer(tone: Image.Image, palette: str, cell: int = 1, size: tuple[int, int] | None = None) -> tuple[Image.Image, Image.Image]:
    """(RGB layer, 'L' mask of the inked pixels) of a tone image, in master inks only.

    ``cell`` > 1 dithers at a coarser grid and enlarges the cells (nearest) to ``size``."""
    ladder = ladder_for(palette)
    key = str(palette or "").lower()
    stops = [t for t, _ink in ladder]
    width, height = tone.size
    raw = _diffuse(tone.tobytes(), width, height, stops, TONE_CAP.get(key, 1.0) / 255.0)
    index = Image.frombytes("P", (width, height), raw)
    flat: list[int] = []
    for _t, ink in ladder:
        flat.extend(ink)
    index.putpalette(flat + [0] * (768 - len(flat)))
    mask = Image.frombytes("L", (width, height), raw).point(lambda v: 255 if v else 0)
    rgb = index.convert("RGB")
    if cell > 1:
        target = size or (width * cell, height * cell)
        big = (width * cell, height * cell)
        rgb = rgb.resize(big, Image.Resampling.NEAREST).crop((0, 0) + tuple(target))
        mask = mask.resize(big, Image.Resampling.NEAREST).crop((0, 0) + tuple(target))
    return rgb, mask


def paint_tone(image: Image.Image, tone: Image.Image, origin: tuple[int, int], palette: str, cell: int = 1, size: tuple[int, int] | None = None) -> None:
    """Dither ``tone`` onto ``image`` at ``origin`` (only the inked pixels are touched)."""
    rgb, mask = dither_layer(tone, palette, cell, size)
    image.paste(rgb, origin, mask)


def flat_tone(width: int, height: int, value: float) -> Image.Image:
    return Image.new("L", (max(1, width), max(1, height)), int(round(255 * max(0.0, min(1.0, value)))))


def gradient_tone(width: int, height: int, lo: float, hi: float) -> Image.Image:
    """Left-to-right tone ramp from ``lo`` to ``hi`` (both 0..1)."""
    width, height = max(1, width), max(1, height)
    row = bytes(
        int(round(255 * (lo + (hi - lo) * (i / (width - 1 if width > 1 else 1)))))
        for i in range(width)
    )
    return Image.frombytes("L", (width, height), row * height)


def representative_tone(level: int) -> float:
    """Tone used for the legend swatch of the classic level 1..3 (weak / medium / strong)."""
    return {1: 0.22, 2: 0.55, 3: 0.86}.get(int(level), 0.0)
