"""Shaded weather pictograms of the multi-colour displays (BWRY, 6 and 7 colours).

One-to-one port of ``drawColorWeatherIcon`` (frontend/panel/templates-v2/icons-color.js), so an
automatic refresh draws the same icons as a manual send. Black/white and black/white/red
displays and the dark style keep the older set (svg_v2_blocks.weather_icon).
"""

from __future__ import annotations

import itertools
import math
from typing import Any

from .svg_kit import INK, Kit, fmt as f, r0

_VB = 32
_SIZES = (16, 20, 24, 28, 32, 40, 48, 56, 64, 72, 80, 96, 112, 128, 144, 160, 192)
# Clip ids of the backend: a prefix of their own, so they never meet the ids the panel wrote.
_UID = itertools.count(1)


def _nearest_size(wanted: float) -> int:
    best = _SIZES[0]
    for size in _SIZES:
        if abs(size - wanted) < abs(best - wanted):
            best = size
    return best


def _circ(cx: float, cy: float, r: float) -> dict[str, Any]:
    return {"t": "c", "cx": cx, "cy": cy, "r": r}


def _rrect(x: float, y: float, w: float, h: float, rx: float) -> dict[str, Any]:
    return {"t": "r", "x": x, "y": y, "w": w, "h": h, "rx": rx}


def _pth(d: str) -> dict[str, Any]:
    return {"t": "p", "d": d}


def _geo(s: dict[str, Any]) -> str:
    if s["t"] == "c":
        return f'<circle cx="{f(s["cx"])}" cy="{f(s["cy"])}" r="{f(s["r"])}"'
    if s["t"] == "r":
        return f'<rect x="{f(s["x"])}" y="{f(s["y"])}" width="{f(s["w"])}" height="{f(s["h"])}" rx="{f(s.get("rx") or 0)}"'
    return f'<path d="{s["d"]}"'


def _draw(shapes: list[dict[str, Any]], attrs: str) -> str:
    tags = {"c": "circle", "r": "rect"}
    return "".join(f'{_geo(s)} {attrs}></{tags.get(s["t"], "path")}>' for s in shapes)


def _cloud_shapes(ox: float, oy: float, s: float) -> list[dict[str, Any]]:
    def point(x: float, y: float) -> tuple[float, float]:
        return ox + x * s, oy + y * s

    bx, by = point(1, 9)
    ax, ay = point(7.4, 9.6)
    mx, my = point(13, 7.2)
    rx, ry = point(18.6, 10.2)
    return [_rrect(bx, by, 22 * s, 7 * s, 3.5 * s), _circ(ax, ay, 4.6 * s), _circ(mx, my, 6.4 * s), _circ(rx, ry, 4.4 * s)]


def _shift(shapes: list[dict[str, Any]], dx: float, dy: float) -> list[dict[str, Any]]:
    out = []
    for s in shapes:
        if s["t"] == "c":
            out.append({**s, "cx": s["cx"] + dx, "cy": s["cy"] + dy})
        elif s["t"] == "r":
            out.append({**s, "x": s["x"] + dx, "y": s["y"] + dy})
        else:
            out.append({"t": "g", "dx": dx, "dy": dy, "inner": s})
    return out


def _draw_any(shapes: list[dict[str, Any]], attrs: str) -> str:
    return "".join(
        f'<g transform="translate({f(s["dx"])} {f(s["dy"])})">{_draw([s["inner"]], attrs)}</g>'
        if s["t"] == "g" else _draw([s], attrs)
        for s in shapes
    )


def color_weather_icon(kit: Kit, key: str, cx: float, cy: float, wanted: float) -> int:
    """Draw one shaded pictogram into ``kit.out``; 0 when this display uses the older set."""
    if kit.dark or kit.pal not in ("bwry", "color"):
        return 0
    size = _nearest_size(wanted)
    x0 = r0(cx - size / 2)
    y0 = r0(cy - size / 2)
    u = _VB / size  # grid units per display pixel
    full = kit.pal == "color"
    orange_ok = bool(getattr(kit, "orange_ok", False))
    level = 0 if size < 28 else 1 if size < 56 else 2
    ow = max(1, r0(size / 30)) * u
    black, white, yellow = INK["black"], INK["white"], INK["yellow"]
    cool = INK["blue"] if full else INK["black"]
    parts: list[str] = []

    def pat(kind: str, color: str, paper: str) -> str:
        ident = f"ib{size}{kind}{color[1:]}{paper[1:]}"
        key_ = f"__ib{ident}"
        if key_ not in kit.defs:
            def dot(x: int, y: int) -> str:
                return f'<rect x="{f(x * u)}" y="{f(y * u)}" width="{f(u)}" height="{f(u)}" fill="{color}"></rect>'

            tile = dot(0, 0) + dot(1, 1) if kind == "chk" else dot(0, 0)
            kit.defs[key_] = (
                f'<pattern id="{ident}" patternUnits="userSpaceOnUse" width="{f(2 * u)}" height="{f(2 * u)}"'
                f' shape-rendering="crispEdges"><rect width="{f(2 * u)}" height="{f(2 * u)}" fill="{paper}"></rect>{tile}</pattern>'
            )
        return f"url(#{ident})"

    def clip(shapes: list[dict[str, Any]]) -> str:
        ident = f"pibc{next(_UID)}"
        parts.append(f'<clipPath id="{ident}">{_draw_any(shapes, "")}</clipPath>')
        return ident

    def outline(shapes: list[dict[str, Any]], thin: float = 1) -> None:
        parts.append(_draw_any(shapes, f'fill="{black}" stroke="{black}" stroke-width="{f(2 * ow * thin)}" stroke-linejoin="round"'))

    def fill(shapes: list[dict[str, Any]], color: str) -> None:
        parts.append(_draw_any(shapes, f'fill="{color}"'))

    def shade(shapes: list[dict[str, Any]], lit: str, shadow: str, depth: float) -> None:
        ident = clip(shapes)
        moved = _draw_any(_shift(shapes, -depth, -depth * 1.1), f'fill="{lit}"')
        parts.append(
            f'<g clip-path="url(#{ident})"><rect x="-2" y="-2" width="{_VB + 4}" height="{_VB + 4}" fill="{shadow}"></rect>{moved}</g>'
        )

    def sun(sx: float, sy: float, r: float, rays: bool) -> None:
        rw = max(1.6 * u, r * 0.3)
        ray_lines = []
        if rays and level >= 1:
            count = 8
            for i in range(count):
                a = (i * math.pi * 2) / count + math.pi / 8
                r1 = r + 2.4 + ow
                r2 = r + 4.6 + ow + (0 if i % 2 else 0.6)
                ray_lines.append((sx + math.cos(a) * r1, sy + math.sin(a) * r1, sx + math.cos(a) * r2, sy + math.sin(a) * r2))

        def ray_markup(stroke: str, width: float) -> str:
            return "".join(
                f'<line x1="{f(a)}" y1="{f(b)}" x2="{f(d)}" y2="{f(e)}" stroke="{stroke}" stroke-width="{f(width)}" stroke-linecap="round"></line>'
                for a, b, d, e in ray_lines
            )

        disc = [_circ(sx, sy, r)]
        parts.append(ray_markup(black, rw + 2 * ow))
        outline(disc)
        parts.append(ray_markup(yellow, rw))
        fill(disc, yellow)
        if level >= 1:
            if orange_ok:
                shade(disc, yellow, INK["orange"], r * 0.32)
            elif full:
                shade(disc, yellow, pat("chk", INK["red"], yellow), r * 0.3)
            hx = sx - r * 0.38
            hy = sy - r * 0.4
            if level >= 2:
                ident = clip(disc)
                glow = pat("chk", white, yellow)
                parts.append(
                    f'<g clip-path="url(#{ident})"><circle cx="{f(hx)}" cy="{f(hy)}" r="{f(r * 0.46)}" fill="{glow}"></circle>'
                    f'<circle cx="{f(hx)}" cy="{f(hy)}" r="{f(r * 0.26)}" fill="{white}"></circle></g>'
                )
            else:
                ident = clip(disc)
                parts.append(
                    f'<g clip-path="url(#{ident})"><circle cx="{f(hx)}" cy="{f(hy)}" r="{f(max(1.2 * u, r * 0.24))}" fill="{white}"></circle></g>'
                )

    def moon(mx: float, my: float, big: float, rot: float = 0) -> None:
        r2 = big * 0.82
        d = big * 0.7
        angle = -0.6 + rot
        cx2 = mx + math.cos(angle) * d
        cy2 = my + math.sin(angle) * d
        a = (big * big - r2 * r2 + d * d) / (2 * d)
        h = math.sqrt(max(0, big * big - a * a))
        px = mx + (a * (cx2 - mx)) / d
        py = my + (a * (cy2 - my)) / d
        i1 = (px + (h * (cy2 - my)) / d, py - (h * (cx2 - mx)) / d)
        i2 = (px - (h * (cy2 - my)) / d, py + (h * (cx2 - mx)) / d)
        crescent = [_pth(
            f"M{f(i1[0])} {f(i1[1])}A{f(big)} {f(big)} 0 1 0 {f(i2[0])} {f(i2[1])}"
            f"A{f(r2)} {f(r2)} 0 0 1 {f(i1[0])} {f(i1[1])}Z"
        )]
        outline(crescent)
        fill(crescent, yellow)
        if level >= 1:
            if orange_ok:
                shade(crescent, yellow, INK["orange"], big * 0.3)
            elif full:
                shade(crescent, yellow, pat("chk", INK["red"], yellow), big * 0.28)
            if level >= 2:
                hx = mx - big * 0.55
                hy = my - big * 0.1
                ident = clip(crescent)
                parts.append(
                    f'<g clip-path="url(#{ident})"><circle cx="{f(hx)}" cy="{f(hy)}" r="{f(big * 0.22)}" fill="{white}"></circle></g>'
                )

    def cloud(ox: float, oy: float, s: float, back: tuple[float, float, float] | None = None) -> None:
        front = _cloud_shapes(ox, oy, s)
        if back:
            behind = _cloud_shapes(ox + back[0] * s, oy + back[1] * s, s * (back[2] or 0.9))
            outline(behind)
            fill(behind, pat("chk", cool, white) if level >= 1 else white)
        outline(front)
        fill(front, white)
        if level >= 1:
            shade(front, white, pat("q", cool, white), 1.5 * s)
            if level >= 2:
                shade(front, white, pat("chk", cool, white), 0.8 * s)

    def drop(px: float, py: float, k: float) -> None:
        shape = [_pth(
            f"M{f(px)} {f(py - 3.4 * k)}C{f(px + 1.2 * k)} {f(py - 1.6 * k)} {f(px + 2.3 * k)} {f(py - 0.2 * k)} {f(px + 2.3 * k)} {f(py + 1.2 * k)}"
            f"A{f(2.3 * k)} {f(2.3 * k)} 0 0 1 {f(px - 2.3 * k)} {f(py + 1.2 * k)}"
            f"C{f(px - 2.3 * k)} {f(py - 0.2 * k)} {f(px - 1.2 * k)} {f(py - 1.6 * k)} {f(px)} {f(py - 3.4 * k)}Z"
        )]
        outline(shape)
        fill(shape, cool)
        if level >= 2:
            ident = clip(shape)
            parts.append(
                f'<g clip-path="url(#{ident})"><ellipse cx="{f(px - 0.9 * k)}" cy="{f(py + 0.6 * k)}" rx="{f(0.55 * k)}" ry="{f(0.9 * k)}" fill="{white}"></ellipse></g>'
            )

    def flake(px: float, py: float, r: float) -> None:
        width = max(1.2 * u, r * 0.28)
        lines = []
        for degrees in (0, 60, 120):
            a = (degrees * math.pi) / 180
            lines.append(
                f'<line x1="{f(px - math.cos(a) * r)}" y1="{f(py - math.sin(a) * r)}" x2="{f(px + math.cos(a) * r)}" y2="{f(py + math.sin(a) * r)}"'
                f' stroke="{cool}" stroke-width="{f(width)}" stroke-linecap="round"></line>'
            )
        parts.append("".join(lines))

    def bolt(bx: float, by: float, k: float) -> None:
        points = [f"{f(bx + x * k)} {f(by + y * k)}" for x, y in ((4, 0), (-3.4, 8.2), (0.6, 8.2), (-2.2, 15.4), (6.2, 5.4), (1.8, 5.4), (5.4, 0))]
        shape = [_pth(f"M{'L'.join(points)}Z")]
        outline(shape)
        fill(shape, yellow)
        if level >= 1:
            if orange_ok:
                shade(shape, yellow, INK["orange"], 1.1 * k)
            elif full:
                shade(shape, yellow, pat("chk", INK["red"], yellow), 1 * k)
            if level >= 2:
                ident = clip(shape)
                parts.append(
                    f'<g clip-path="url(#{ident})"><path d="M{f(bx + 4 * k)} {f(by + 0.8 * k)}L{f(bx - 2 * k)} {f(by + 8 * k)}"'
                    f' stroke="{white}" stroke-width="{f(1.1 * u)}" fill="none"></path></g>'
                )

    def hailstone(px: float, py: float, r: float) -> None:
        shape = [_circ(px, py, r)]
        outline(shape)
        fill(shape, white)
        if level >= 1:
            shade(shape, white, pat("chk", cool, white), r * 0.5)

    def drops_row(count: int, y: float, k: float) -> None:
        xs = (10.5, 17, 23.5) if count == 3 else (8, 13, 18, 23, 28)
        for i, px in enumerate(xs[:count]):
            drop(px, y + (2.4 if i % 2 else 0), k)

    if key == "sunny":
        sun(16, 16, 7.2, True)
    elif key == "night":
        moon(15, 16.5, 10.2)
    elif key == "partly":
        sun(11, 11, 5.4, True)
        cloud(7, 12.5, 1.02)
    elif key == "nightPartly":
        moon(11.5, 11, 6.4)
        cloud(7, 12.5, 1.02)
    elif key in ("cloudy", "overcast"):
        cloud(3.5, 10.5, 1.12, (-2.5, -4, 0.85))
    elif key == "rainy":
        cloud(4, 2.5, 1.12, (-2, -2.5, 0.82))
        drops_row(3, 25.5, 1)
    elif key == "pouring":
        cloud(4, 1.5, 1.12, (-2, -2.5, 0.82))
        drops_row(5, 26.2, 0.85)
    elif key == "storm":
        cloud(4, 1.5, 1.12, (-2, -2.5, 0.82))
        bolt(13.4, 17.2, 0.88)
    elif key == "stormRain":
        cloud(4, 1.5, 1.12, (-2, -2.5, 0.82))
        bolt(13.4, 17.2, 0.88)
        drop(7.5, 26, 0.8)
        drop(25, 26.5, 0.8)
    elif key == "snowy":
        cloud(4, 2.5, 1.12, (-2, -2.5, 0.82))
        flake(9.5, 26, 2.5)
        flake(16.5, 28, 2.5)
        flake(23.5, 26, 2.5)
    elif key == "sleet":
        cloud(4, 2.5, 1.12, (-2, -2.5, 0.82))
        flake(10, 26.5, 2.4)
        drop(17, 26.5, 0.85)
        flake(24, 26.5, 2.4)
    elif key == "hail":
        cloud(4, 2.5, 1.12, (-2, -2.5, 0.82))
        hailstone(10, 27, 2)
        hailstone(16.5, 28.6, 2)
        hailstone(23, 27, 2)
    elif key == "fog":
        cloud(4, 3, 1.05)
        for bx, by, bw in ((5, 22.5, 22), (9, 26, 17)):
            bar = [_rrect(bx, by, bw, max(1.8, 2 * u * 1.6), 0.9)]
            outline(bar, 0.6)
            fill(bar, cool)
    elif key == "windy":
        lines = ("M4 12H19.5a3.6 3.6 0 1 0-3.6-3.6", "M4 18.2H24.5a3.8 3.8 0 1 1-3.8 3.8", "M4 24.4H13a3 3 0 1 1-3 3")
        widths = []
        for d in lines:
            rw = max(1.7 * u, 1.7)
            parts.append(
                f'<path d="{d}" fill="none" stroke="{black}" stroke-width="{f(rw + 1.2 * ow)}" stroke-linecap="round" stroke-linejoin="round"></path>'
            )
            widths.append(rw)
        for i, d in enumerate(lines):
            colour = cool if i == 1 else (INK["blue"] if full else INK["black"])
            parts.append(
                f'<path d="{d}" fill="none" stroke="{colour}" stroke-width="{f(widths[i])}" stroke-linecap="round" stroke-linejoin="round"></path>'
            )
    else:
        cloud(3.5, 10.5, 1.12, (-2.5, -4, 0.85))

    kit.out.append(f'<g transform="translate({x0} {y0}) scale({f(size / _VB)})">{"".join(parts)}</g>')
    return size
