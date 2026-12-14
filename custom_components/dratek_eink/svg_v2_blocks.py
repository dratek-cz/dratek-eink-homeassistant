"""Live blocks of the catalogue templates (templates-v2), redrawn by the backend.

The catalogue templates draw three of their live blocks themselves (inside `c.group`):
the forecast strip of `weather.js`, the price bars of `energy.js` (cz_spot_prices) and the
calendar events of `agenda.js`. On an automatic refresh the panel's captured bindings
(`forecast`, `series` with bars, `calendar`) are redrawn here, so these functions are
one-to-one ports of those drawing functions on top of svg_kit.py (mirror of kit.js):
same grid, same font sizes, same weather pictograms, same palette accents.

Colour never carries a state that would age: the only state colour is the highlighted
price interval, and its index is recomputed from the clock by `current_interval`.

Every function returns SVG markup for the block (positions are absolute, in the template
canvas, exactly like the frontend's group) or "" when there is nothing to draw.
"""

from __future__ import annotations

import re
from datetime import datetime
from typing import Any

from . import svg_blocks
from .svg_v2_icons import color_weather_icon
from .svg_kit import INK, Kit, cap_of, cols, fmt, r0, rows, snap_size

# ---------------------------------------------------------------------------
# Weather pictograms (port of drawWeatherIcon in templates-v2/weather-icons.js).
# The path data is the single copy kept in svg_blocks.py (_WEATHER_*_D), which a test pins
# to weather-icons.js.

WEATHER_SIZES = (16, 20, 24, 28, 32, 40, 48, 56, 64, 72, 80, 96, 112, 128, 144, 160, 192)
_VB = 17.0
_TONE_MIN_PX = 30
_CLOUDY = frozenset({"partly", "nightPartly", "cloudy", "overcast", "fog", "windy", "rainy", "pouring", "hail", "snowy", "sleet", "storm", "stormRain"})


def weather_icon_size(wanted: float) -> int:
    best = WEATHER_SIZES[0]
    for size in WEATHER_SIZES:
        if abs(size - wanted) < abs(best - wanted):
            best = size
    return best


def weather_outline_units(size: float) -> float:
    px = max(2.4, min(6.0, size / 12.0))
    return max(0.6, min(2.0, px * _VB / max(1.0, size)))


def weather_key(name: Any) -> str:
    """Port of `weatherKey` (kit.js): `weather-*` glyph name to pictogram key."""
    value = str(name or "")
    if "lightning-rainy" in value:
        return "stormRain"
    if "lightning" in value:
        return "storm"
    if re.search(r"exceptional|overcast", value):
        return "overcast"
    if "snowy-rainy" in value:
        return "sleet"
    if "hail" in value:
        return "hail"
    if "snowy" in value:
        return "snowy"
    if "pouring" in value:
        return "pouring"
    if "rainy" in value:
        return "rainy"
    if "fog" in value:
        return "fog"
    if "windy" in value:
        return "windy"
    if re.search(r"night-partly|partly.*night", value):
        return "nightPartly"
    if "night" in value:
        return "night"
    if "partly" in value:
        return "partly"
    if "cloudy" in value:
        return "cloudy"
    if "sunny" in value:
        return "sunny"
    return "partly"


def weather_icon(kit: Kit, key: str, cx: float, cy: float, wanted: float) -> int:
    """Draw one pictogram into `kit.out`; returns the pictogram size actually used."""
    shaded = color_weather_icon(kit, key, cx, cy, wanted)  # BWRY and colour displays
    if shaded:
        return shaded
    size = weather_icon_size(wanted)
    x0 = r0(cx - size / 2)
    y0 = r0(cy - size / 2)
    u = _VB / size
    sw = weather_outline_units(size)
    dark = kit.dark
    line = INK["white"] if dark else INK["black"]
    paper = INK["black"] if dark else INK["white"]
    bw = kit.pal == "bw"
    accent = (line if bw else INK["red"] if kit.pal == "bwr" else INK["yellow"])
    drops = INK["blue"] if kit.pal == "color" else line
    tone = size >= _TONE_MIN_PX

    ident = f"wx{size}{line[1:]}{paper[1:]}"
    if ident not in kit.defs:
        def dot(px: int, py: int) -> str:
            return f'<rect x="{fmt(px * u)}" y="{fmt(py * u)}" width="{fmt(u)}" height="{fmt(u)}" fill="{line}"></rect>'

        kit.defs[ident] = (
            f'<pattern id="{ident}" patternUnits="userSpaceOnUse" width="{fmt(6 * u)}" height="{fmt(2 * u)}"'
            f' shape-rendering="crispEdges"><rect width="{fmt(6 * u)}" height="{fmt(2 * u)}" fill="{paper}"></rect>'
            f'{dot(0, 0)}{dot(3, 1)}</pattern>'
        )
    grey = f"url(#{ident})" if tone else paper

    body: list[str] = []

    def shape(d: str, fill: str, weight: float = 1.0) -> None:
        body.append(
            f'<path d="{d}" fill="{fill}" stroke="{line}" stroke-width="{fmt(sw * weight)}"'
            f' stroke-linejoin="round" paint-order="stroke"></path>'
        )

    def each(paths: tuple[str, ...], fill: str, weight: float) -> None:
        for d in paths:
            shape(d, fill, weight)

    def cloud() -> None:
        shape(svg_blocks._WEATHER_CLOUD_BACK_D, grey)
        shape(svg_blocks._WEATHER_CLOUD_FRONT_D, paper)

    if key == "sunny":
        shape(svg_blocks._WEATHER_SUN_D, accent)
    elif key == "night":
        shape(svg_blocks._WEATHER_MOON_D, accent)
    elif key == "partly":
        shape(svg_blocks._WEATHER_PARTLY_DISC_D, accent)
    elif key == "nightPartly":
        k = 0.55
        body.append(
            f'<g transform="translate({fmt(11.6 + k * 7.6)} {fmt(4.2 + k * 8.1)}) scale({fmt(-k)})">'
            f'<path d="{svg_blocks._WEATHER_MOON_D}" fill="{accent}" stroke="{line}"'
            f' stroke-width="{fmt(sw / k)}" stroke-linejoin="round" paint-order="stroke"></path></g>'
        )
    if key in _CLOUDY:
        cloud()
    if key in ("rainy", "pouring", "hail", "stormRain"):
        each(svg_blocks._WEATHER_RAIN_D, drops, 0.7)
    if key == "pouring":
        each(svg_blocks._WEATHER_POURING_EXTRA_D, drops, 0.7)
    if key == "windy":
        each(svg_blocks._WEATHER_WIND_D, grey, 0.7)
    if key in ("snowy", "sleet"):
        each(svg_blocks._WEATHER_SNOW_D, paper, 0.7)
    if key in ("storm", "stormRain"):
        shape(svg_blocks._WEATHER_LIGHTNING_D, accent, 0.7)
    if key == "fog":
        each(svg_blocks._WEATHER_FOG_D, line, 0.45)
    if not body:
        cloud()
    kit.out.append(f'<g transform="translate({x0} {y0}) scale({fmt(size / _VB)})">{"".join(body)}</g>')
    return size


# ---------------------------------------------------------------------------
# Forecast strip (weather.js, `forecast` in draw()).

def forecast_mode(kit: Kit) -> str:
    """Rows for wide/land/tall canvases, columns for square ones (as in weather.js)."""
    return "cols" if kit.shape == "square" else "rows"


def forecast_strip(days: list[dict[str, Any]], box: dict[str, float], kit: Kit) -> str:
    """The `c.group("forecast", ...)` drawing; `days` are {label, value, icon (weather-*)}."""
    items = [day for day in days if isinstance(day, dict)]
    if not items:
        return ""
    label = kit.fs(10)
    body = kit.fs(13)
    g = kit.grid()
    b = {"x": r0(box["x"]), "y": r0(box["y"]), "w": r0(box["w"]), "h": r0(box["h"])}
    mode = forecast_mode(kit)
    cells = rows(b, [1] * len(items)) if mode == "rows" else cols(b, [1] * len(items))
    for index, cell in enumerate(cells):
        item = items[index]
        cx = cell["x"] + cell["w"] / 2
        title = str(item.get("label") or "").upper()
        value = item.get("value") or "–"
        key = weather_key(item.get("icon"))
        if mode == "rows":
            if index > 0:
                kit.hline(cell["x"], cell["y"], cell["w"], kit.fg)
            ip = kit.icon_size(min(cell["h"] - 8, cell["w"] * 0.34, 72))
            cy = cell["y"] + cell["h"] / 2
            kit.text(title, cell["x"], cy, label + 1, max_w=cell["w"] * 0.28)
            weather_icon(kit, key, cell["x"] + cell["w"] * 0.5, cy, ip)
            kit.text(value, cell["x"] + cell["w"], cy, body, anchor="end", max_w=cell["w"] * 0.3)
        else:
            if index > 0:
                kit.vline(cell["x"], cell["y"] + 4, cell["h"] - 8, kit.fg)
            ip = min(cell["w"] - 8, cell["h"] * 0.42, 72)
            stack = cap_of(label) + g + kit.icon_size(ip) + g + cap_of(body)
            top = cell["y"] + r0((cell["h"] - stack) / 2)
            kit.text(title, cx, top, label, v="top", anchor="middle", max_w=cell["w"] - 4)
            weather_icon(kit, key, cx, top + cap_of(label) + g + kit.icon_size(ip) / 2, ip)
            kit.text(value, cx, top + stack, body, v="base", anchor="middle", max_w=cell["w"] - 4)
    return kit.markup()


# ---------------------------------------------------------------------------
# Price bars (energy.js, `chart` in draw()).

def current_interval(count: int, now: datetime | None = None) -> int:
    """Index of the interval that contains `now` (the same formula as energy.js)."""
    now = now or datetime.now().astimezone()
    return max(0, min(count - 1, int((now.hour * 60 + now.minute) * count // 1440)))


def price_bars(
    values: list[float],
    labels: list[str],
    highlight: int | None,
    box: dict[str, float],
    kit: Kit,
) -> str:
    prices = [float(v) for v in values if isinstance(v, (int, float)) and v == v and abs(v) != float("inf")]
    if len(prices) < 2:
        return ""
    label = kit.fs(10)
    x, y, w, h = r0(box["x"]), r0(box["y"]), r0(box["w"]), r0(box["h"])
    axis = cap_of(label) + 4
    n = len(prices)
    plot = {"x": x, "y": y, "w": w, "h": h - axis}
    pitch = max(2, int(plot["w"] // n))
    gap = max(1, r0(pitch * 0.25)) if pitch >= 4 else 0
    bar_w = max(1, pitch - gap)
    total = pitch * n - gap
    x0 = plot["x"] + r0((plot["w"] - total) / 2)
    lo = min(*prices, 0)
    hi = max(prices)
    span = hi - lo or 1
    average = sum(prices) / n
    headroom = 9  # room for the current-hour arrow above the tallest bar
    base = plot["y"] + plot["h"]
    kit.hline(plot["x"], base, plot["w"], kit.fg)
    for index, value in enumerate(prices):
        height = max(2, r0(((value - lo) / span) * (plot["h"] - headroom)))
        current = index == highlight
        fill = kit.hot if current else (kit.fg if value >= average else kit.shade("mid"))
        if kit.color_ok:
            if current:
                fill = kit.info
            elif value <= lo + span / 3:
                fill = kit.ok
            elif value >= lo + span * 2 / 3:
                fill = kit.bad
            else:
                fill = kit.fg
        x_bar = x0 + index * pitch
        kit.rect(x_bar, base - height, bar_w, height, fill)
        if current:
            mid = x_bar + bar_w // 2
            for step, half in enumerate((4, 3, 2, 1, 0)):
                kit.rect(mid - half, base - height - 8 + step, half * 2 + 1, 1, kit.fg)
    for index, text in enumerate(labels or []):
        if not text:
            continue
        cx = x0 + index * pitch + bar_w / 2
        kit.text(text, min(plot["x"] + plot["w"] - 6, max(plot["x"] + 4, cx)), plot["y"] + plot["h"] + 4, label, v="top", anchor="middle")
    return kit.markup()


# ---------------------------------------------------------------------------
# Calendar event (agenda.js, `event-N` group).

def calendar_event(entry: dict[str, Any], box: dict[str, float], kit: Kit, first: bool) -> str:
    g = kit.grid()
    slot = {"x": r0(box["x"]), "y": r0(box["y"]), "w": r0(box["w"]), "h": r0(box["h"])}
    side = slot["h"] - r0(g / 2)
    ty = slot["y"] + r0((slot["h"] - side) / 2)
    fill = kit.hot if first else None
    if fill:
        kit.rect(slot["x"], ty, side, side, fill)
    else:
        stroke = kit.stroke()
        kit.frame(slot["x"], ty, side, side, sw=stroke if stroke >= 2 else 2)
    tint = kit.on_fill(fill) if fill else kit.ink
    m_size = max(10, kit.fs(10))
    gp = max(4, r0(g / 2))
    n_size = snap_size(max(14, (side - cap_of(m_size) - gp * 3) / 0.716), -1)
    mid = ty + side / 2
    stack = cap_of(m_size) + gp + cap_of(n_size)
    kit.text(str(entry.get("month") or "").upper(), slot["x"] + side / 2, mid - stack / 2, m_size, v="top", anchor="middle", color=tint, max_w=side - 2)
    kit.text(str(entry.get("day") or ""), slot["x"] + side / 2, mid - stack / 2 + cap_of(m_size) + gp + cap_of(n_size), n_size, v="base", anchor="middle", color=tint, max_w=side - 4)
    tx = slot["x"] + side + g
    room = slot["w"] - side - g
    t_size = kit.fs(14)
    d_size = kit.fs(10) + 1
    block = cap_of(t_size) + 6 + cap_of(d_size)
    top = slot["y"] + r0((slot["h"] - block) / 2)
    kit.text(entry.get("title") or "", tx, top, t_size, v="top", max_w=room, min_size=12, color=kit.hot_text if first else kit.ink)
    if entry.get("detail"):
        kit.text(entry["detail"], tx, top + cap_of(t_size) + 6, d_size, v="top", max_w=room, min_size=10)
    return kit.markup()
