"""Backend mirror of the template kit (frontend/panel/templates-v2/kit.js).

The catalogue templates are drawn in the browser by `kit.js` (grid, "good" font sizes,
baseline on whole pixels, ink #444444 instead of black, palette accents). Blocks the
backend redraws on an automatic refresh (forecast strip, price chart, calendar events,
see svg_v2_blocks.py) have to come out as the same picture, so the few primitives those
blocks need are mirrored here one to one: same constants, same rounding, same fitting
loops. When kit.js changes, change this file in the same commit; tests/test_svg_v2_blocks.py
compares the constants and weather paths against the JavaScript sources.

The output is plain SVG markup (strings) rasterised by svg_render (resvg) and quantised by
render.py, exactly like every other block.
"""

from __future__ import annotations

import math
from typing import Any

from .svg_text import escape_xml, svg_text, svg_text_width

CAP = 0.716  # height of capitals and digits of Arimo/Arial, in em
BASE_OFFSET = 0.3465  # baseline distance below dominant-baseline:central (em)
MIN_TEXT = 10

INK = {
    "black": "#000000",
    "white": "#ffffff",
    "text": "#444444",
    "red": "#e31b1b",
    "yellow": "#f4c400",
    "green": "#1a8f3c",
    "blue": "#1c4fa0",
    "orange": "#f07800",
}

PALETTES = ("bw", "bwr", "bwry", "color")


def r0(value: float) -> int:
    """JavaScript Math.round (half up), not Python's banker's rounding."""
    return int(math.floor(value + 0.5))


def fmt(value: float) -> str:
    """Number as the frontend's `f` helper prints it (3 decimals, no trailing zeros)."""
    text = f"{math.floor(value * 1000 + 0.5) / 1000:.3f}".rstrip("0").rstrip(".")
    return "0" if text in ("", "-0") else text


def _clamp(value: float, low: float, high: float) -> float:
    return max(low, min(high, value))


def _good_sizes() -> list[int]:
    sizes = []
    for size in range(MIN_TEXT, 401):
        fraction = CAP * size - math.floor(CAP * size)
        if fraction < 0.3 or fraction > 0.66:
            sizes.append(size)
    return sizes


GOOD_SIZES = _good_sizes()


def snap_size(size: float, direction: int = 0) -> int:
    """Nearest "good" font size; direction -1 = nearest lower, +1 = nearest higher."""
    best = GOOD_SIZES[0]
    distance = math.inf
    for candidate in GOOD_SIZES:
        if direction < 0 and candidate > size + 0.01:
            continue
        if direction > 0 and candidate < size - 0.01:
            continue
        gap = abs(candidate - size)
        if gap < distance:
            distance = gap
            best = candidate
    if direction < 0 and size < GOOD_SIZES[0]:
        return GOOD_SIZES[0]
    return best


def cap_of(size: float) -> int:
    return r0(size * CAP)


def inset(rect: dict[str, float], left: float, top: float | None = None, right: float | None = None, bottom: float | None = None) -> dict[str, float]:
    top = left if top is None else top
    right = left if right is None else right
    bottom = top if bottom is None else bottom
    return {
        "x": rect["x"] + left,
        "y": rect["y"] + top,
        "w": max(0, rect["w"] - left - right),
        "h": max(0, rect["h"] - top - bottom),
    }


def cols(rect: dict[str, float], fractions: list[float], gap: float = 0) -> list[dict[str, float]]:
    total = sum(fractions) or 1
    room = max(0, rect["w"] - gap * (len(fractions) - 1))
    x = rect["x"]
    cells = []
    for index, value in enumerate(fractions):
        w = rect["x"] + rect["w"] - x if index == len(fractions) - 1 else r0(room * value / total)
        cells.append({"x": x, "y": rect["y"], "w": w, "h": rect["h"]})
        x += w + gap
    return cells


def rows(rect: dict[str, float], fractions: list[float], gap: float = 0) -> list[dict[str, float]]:
    total = sum(fractions) or 1
    room = max(0, rect["h"] - gap * (len(fractions) - 1))
    y = rect["y"]
    cells = []
    for index, value in enumerate(fractions):
        h = rect["y"] + rect["h"] - y if index == len(fractions) - 1 else r0(room * value / total)
        cells.append({"x": rect["x"], "y": y, "w": rect["w"], "h": h})
        y += h + gap
    return cells


def shape_of(w: float, h: float) -> str:
    aspect = w / max(1, h)
    if aspect >= 1.9:
        return "wide"
    if aspect >= 1.45:
        return "land"
    if aspect >= 0.87:
        return "square"
    return "tall"


def size_of(w: float, h: float) -> str:
    side = min(w, h)
    if side <= 110:
        return "xs"
    if side <= 170:
        return "s"
    if side <= 340:
        return "m"
    if side <= 520:
        return "l"
    return "xl"


class Kit:
    """Drawing context of one template canvas (mirror of `makeCtx` in kit.js).

    `w` x `h` is the size of the template canvas (the display, or one slot of a split
    display); every metric (grid, font scale, shape) derives from it, never from the
    block box. `pal` is the display palette (bw, bwr, bwry, color).
    """

    def __init__(self, w: float, h: float, pal: str = "bwr", dark: bool = False) -> None:
        self.w = int(w)
        self.h = int(h)
        self.pal = pal if pal in PALETTES else "bwr"
        self.dark = bool(dark)
        self.shape = shape_of(self.w, self.h)
        self.size = size_of(self.w, self.h)
        self.base = _clamp(math.sqrt(self.w * self.h) / 195, 0.8, 4.4)
        self.k = math.pow(self.base, 0.78)
        pal = self.pal
        self.fg = INK["white"] if self.dark else INK["black"]
        self.ink = INK["white"] if self.dark else INK["text"]
        self.bg = INK["black"] if self.dark else INK["white"]
        self.hot = self.fg if pal == "bw" else INK["red"]
        good = INK["green"] if pal == "color" else self.fg
        cool = INK["blue"] if pal == "color" else self.fg
        self.ok = good
        self.info = cool
        self.bad = self.fg if pal == "bw" else INK["red"]
        if pal == "bw":
            self.hot_text = self.ink
        elif self.dark:
            self.hot_text = self.ink if pal == "bwr" else INK["yellow"]
        else:
            self.hot_text = INK["red"]
        self.color_ok = pal == "color"
        self.out: list[str] = []
        self.defs: dict[str, str] = {}

    # ---- scales ---------------------------------------------------------
    def fs(self, value: float, minimum: float = MIN_TEXT) -> int:
        return max(minimum, snap_size(value * self.k))

    def grid(self, steps: int = 1) -> int:
        return max(4, r0(8 * self.base / 4) * 4) * steps

    def stroke(self) -> int:
        return max(1, r0(1.1 * math.pow(self.base, 0.7)))

    def icon_size(self, wanted: float) -> int:
        sizes = [12, 16, 20, 24, 32, 40, 48, 64, 72, 96, 128, 160, 192]
        best = sizes[0]
        for candidate in sizes:
            if abs(candidate - wanted) < abs(best - wanted):
                best = candidate
        return best

    def on_fill(self, fill: str) -> str:
        if fill in (INK["yellow"], INK["white"]):
            return INK["black"]
        if fill == self.bg:
            return self.ink
        return INK["white"]

    # ---- text -----------------------------------------------------------
    @staticmethod
    def measure(text: Any, font_size: float, bold: bool = True) -> float:
        return svg_text_width(text, font_size, bold)

    def text(
        self,
        value: Any,
        x: float,
        y: float,
        font_size: float,
        *,
        v: str = "mid",
        anchor: str = "start",
        color: str | None = None,
        max_w: float = 0,
        min_size: float = MIN_TEXT,
        bold: bool = True,
    ) -> dict[str, float]:
        """Mirror of `c.text`: baseline on a whole pixel, shrink to a good size, then "…"."""
        text = "" if value is None else str(value)
        if not text:
            return {"w": 0, "base": 0, "size": font_size, "left": x, "right": x, "top": y}
        color = color or self.ink
        shown, size3 = text, font_size
        if max_w:
            size4 = max(min_size, font_size)
            position = 0
            for index, item in enumerate(GOOD_SIZES):
                if item <= size4:
                    position = index
            guard = 0
            while guard < 600 and position > 0 and GOOD_SIZES[position] > min_size and svg_text_width(text, GOOD_SIZES[position], bold) > max_w:
                position -= 1
                guard += 1
            size4 = max(min_size, min(size4, GOOD_SIZES[position]))
            if svg_text_width(shown, size4, bold) > max_w + 0.5:
                while len(shown) > 1 and svg_text_width(f"{shown}…", size4, bold) > max_w:
                    shown = shown[:-1]
                shown = f"{shown.rstrip()}…"
            size3 = size4
        cap = size3 * CAP
        base = r0(y if v == "base" else y + cap if v == "top" else y + cap / 2)
        px = r0(x)
        width = svg_text_width(shown, size3, bold)
        left = px - width / 2 if anchor == "middle" else px - width if anchor == "end" else px
        self.out.append(
            svg_text(
                shown, px, base - BASE_OFFSET * size3, size3,
                bold=bold, anchor=anchor, color=color, min_size=min(min_size, size3),
            )
        )
        return {"w": width, "base": base, "size": size3, "left": left, "right": left + width, "top": base - cap}

    # ---- shapes ---------------------------------------------------------
    def rect(self, x: float, y: float, width: float, height: float, fill: str | None, stroke: str | None = None, sw: float = 1, rx: float = 0) -> None:
        if width <= 0 or height <= 0:
            return
        stroke_attr = f' stroke="{stroke}" stroke-width="{sw}"' if stroke else ""
        rx_attr = f' rx="{fmt(rx)}"' if rx else ""
        crisp = "" if rx else ' shape-rendering="crispEdges"'
        inner = sw / 2 if stroke else 0
        self.out.append(
            f'<rect x="{fmt(r0(x) + inner)}" y="{fmt(r0(y) + inner)}"'
            f' width="{fmt(max(0, r0(width) - inner * 2))}" height="{fmt(max(0, r0(height) - inner * 2))}"'
            f'{rx_attr} fill="{fill or "none"}"{stroke_attr}{crisp}></rect>'
        )

    def frame(self, x: float, y: float, width: float, height: float, color: str | None = None, sw: float | None = None) -> None:
        self.rect(x, y, width, height, "none", stroke=color or self.fg, sw=sw or self.stroke())

    def _dotted(self, color: str | None, thickness: int) -> bool:
        """Colour displays draw a thin separator as every other pixel (c.hline / c.vline in kit.js)."""
        return thickness == 1 and (color or self.fg) == self.fg and not self.dark and self.pal in ("bwry", "color")

    def _dot_path(self, points: list[tuple[int, int]]) -> None:
        path = "".join(f"M{px} {py}h1v1h-1z" for px, py in points)
        self.out.append(f'<path d="{path}" fill="{self.fg}" shape-rendering="crispEdges"></path>')

    def hline(self, x: float, y: float, width: float, color: str | None = None, thickness: int = 1) -> None:
        if self._dotted(color, thickness):
            self._dot_path([(r0(x + offset), r0(y)) for offset in range(0, math.ceil(width), 2)])
            return
        self.out.append(
            f'<rect x="{r0(x)}" y="{r0(y)}" width="{r0(width)}" height="{thickness}"'
            f' fill="{color or self.fg}" shape-rendering="crispEdges"></rect>'
        )

    def vline(self, x: float, y: float, height: float, color: str | None = None, thickness: int = 1) -> None:
        if self._dotted(color, thickness):
            self._dot_path([(r0(x), r0(y + offset)) for offset in range(0, math.ceil(height), 2)])
            return
        self.out.append(
            f'<rect x="{r0(x)}" y="{r0(y)}" width="{thickness}" height="{r0(height)}"'
            f' fill="{color or self.fg}" shape-rendering="crispEdges"></rect>'
        )

    def shade(self, level: str = "mid", color: str | None = None, paper: str | None = None) -> str:
        """Pixel-exact grey as a pattern fill (mirror of `c.shade`)."""
        color = color or self.fg
        paper = paper or self.bg
        ident = f"v2s-{level}-{color[1:]}-{paper[1:]}"
        if ident not in self.defs:
            def cell(px: int, py: int) -> str:
                return f'<rect x="{px}" y="{py}" width="1" height="1" fill="{color}"></rect>'

            size, tile = 2, ""
            if level == "light":
                tile = cell(0, 0)
            elif level == "mid":
                tile = cell(0, 0) + cell(1, 1)
            elif level == "dark":
                tile = cell(0, 0) + cell(1, 1) + cell(1, 0)
            else:
                size, tile = 4, cell(0, 3) + cell(1, 2) + cell(2, 1) + cell(3, 0)
            self.defs[ident] = (
                f'<pattern id="{ident}" patternUnits="userSpaceOnUse" width="{size}" height="{size}"'
                f' shape-rendering="crispEdges"><rect width="{size}" height="{size}" fill="{paper}"></rect>{tile}</pattern>'
            )
        return f"url(#{ident})"

    def markup(self) -> str:
        defs = f"<defs>{''.join(self.defs.values())}</defs>" if self.defs else ""
        return defs + "".join(self.out)


__all__ = [
    "BASE_OFFSET", "CAP", "GOOD_SIZES", "INK", "Kit", "MIN_TEXT", "PALETTES", "cap_of", "cols", "escape_xml",
    "fmt", "inset", "r0", "rows", "shape_of", "size_of", "snap_size",
]
