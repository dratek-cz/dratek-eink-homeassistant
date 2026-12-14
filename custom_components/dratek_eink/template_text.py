"""Texts of the ready-made templates on an automatic refresh.

The panel draws a template value with templates-v2/kit.js: ``text()`` picks the font size
from a list of crisp sizes and clips with an ellipsis, ``figure()`` sets a number and its
smaller unit as one line. A binding captured from such a text carries the recipe ("run" or
"figure"); this module applies it to the new value exactly the way the panel would.

Automations saved before the recipe existed are repaired by ``adapt_values``: the unit the
template draws on its own is not written a second time after the number, and capitals and the
"akt. " style lead-in of the captured text are kept.
"""

from __future__ import annotations

import re
from typing import Any
from xml.sax.saxutils import unescape

from .svg_kit import CAP, GOOD_SIZES, r0
from .svg_text import svg_text, svg_text_width

# Distance of the baseline below the axis of dominant-baseline:central, in em (kit.js).
BASE_OFFSET = 0.3465
_VALUE = re.compile(r"^([+\-−]?\d[\d\s]*(?:[.,]\d+)?)\s*(.*)$", re.S)
_CLOCK = re.compile(r"^\d{1,2}:\d{2}$")
_CLOCK_LEAD = re.compile(r"^([^\d]+\s)\d{1,2}:[\d…]*…?$")


def split_value(text: str) -> tuple[str, str]:
    """("23,5 °C") -> ("23,5", "°C"). Port of kit.js splitValue."""
    raw = str(text or "").strip()
    match = _VALUE.match(raw)
    if not match:
        return raw, ""
    return match.group(1).strip(), match.group(2).strip()


def _snap_down(size: float) -> int:
    best = GOOD_SIZES[0]
    for candidate in GOOD_SIZES:
        if candidate <= size + 0.01:
            best = candidate
    return best


def _baseline(y: float, v: str, size: float) -> int:
    cap = size * CAP
    return r0(y if v == "base" else y + cap if v == "top" else y + cap / 2)


def _fit(text: str, size: float, minimum: float, max_width: float, bold: bool) -> tuple[str, float]:
    """The font size and (possibly clipped) text kit.js text() would use."""
    if not max_width:
        return text, size
    wanted = max(minimum, size)
    position = 0
    for index, candidate in enumerate(GOOD_SIZES):
        if candidate <= wanted:
            position = index
    while position > 0 and GOOD_SIZES[position] > minimum and svg_text_width(text, GOOD_SIZES[position], bold) > max_width:
        position -= 1
    fitted = max(minimum, min(wanted, GOOD_SIZES[position]))
    shown = text
    if svg_text_width(shown, fitted, bold) > max_width + 0.5:
        while len(shown) > 1 and svg_text_width(f"{shown}…", fitted, bold) > max_width:
            shown = shown[:-1]
        shown = f"{shown.rstrip()}…"
    return shown, fitted


def _line(text: str, x: float, base: float, size: float, *, bold: bool, anchor: str, color: str,
          ox: float, oy: float, element_id: str | None = None) -> str:
    return svg_text(
        text, ox + r0(x), oy + base - BASE_OFFSET * size, size, bold=bold, anchor=anchor, color=color,
        min_size=min(10, size), element_id=element_id,
    )


def _run_markup(binding: dict[str, Any], value: str, element_id: str | None) -> str:
    run, svg = binding["run"], binding.get("svg") or {}
    bold = bool(svg.get("bold"))
    text, size = _fit(str(value), float(run["size"]), float(run.get("min_size") or 10), float(run.get("max_width") or 0), bold)
    return _line(
        text, float(run["x"]), _baseline(float(run["y"]), str(run.get("v") or "mid"), size), size, bold=bold,
        anchor=str(svg.get("anchor") or "start"), color=str(svg.get("color") or "#000000"),
        ox=float(run.get("ox") or 0), oy=float(run.get("oy") or 0), element_id=element_id,
    )


def _figure_markup(binding: dict[str, Any], value: str, element_id: str | None) -> str:
    figure, svg = binding["figure"], binding.get("svg") or {}
    number, value_unit = split_value(value)
    drawn, captured = str(figure.get("unit") or ""), str(figure.get("value_unit") or "")
    if drawn == captured:
        unit = value_unit
    elif captured and drawn.startswith(captured):  # "Kč" -> "Kč/kWh"
        unit = value_unit + drawn[len(captured):]
    else:
        unit = drawn
    if number in ("", "–"):
        number, unit = "–", ""
    size = float(figure["size"])
    unit_size = float(figure.get("unit_size") or 11) if unit else 0
    gap = float(figure.get("gap") or 0) if unit else 0
    room = float(figure.get("max_width") or 0)
    minimum = float(figure.get("min_size") or 12)
    if room:
        for _guard in range(600):
            total = svg_text_width(number, size, True) + (gap + svg_text_width(unit, unit_size, True) if unit else 0)
            if total <= room or size <= minimum:
                break
            index = GOOD_SIZES.index(size) if size in GOOD_SIZES else -1
            size = GOOD_SIZES[index - 1] if index > 0 else size - 1
            unit_size = min(unit_size, _snap_down(max(11, size * 0.42)))
    number_width = svg_text_width(number, size, True)
    total = number_width + (gap + svg_text_width(unit, unit_size, True) if unit else 0)
    anchor = str(figure.get("anchor") or "start")
    x = float(figure["x"])
    left = x - total / 2 if anchor == "middle" else x - total if anchor == "end" else x
    base = _baseline(float(figure["y"]), str(figure.get("v") or "mid"), size)
    ox, oy = float(figure.get("ox") or 0), float(figure.get("oy") or 0)
    markup = _line(number, left, base, size, bold=True, anchor="start", color=str(svg.get("color") or "#000000"),
                   ox=ox, oy=oy, element_id=element_id)
    if unit:
        markup += _line(unit, left + number_width + gap, base, unit_size, bold=True, anchor="start",
                        color=str(figure.get("unit_color") or "#444444"), ox=ox, oy=oy)
    return markup


def slot_markup(binding: dict[str, Any], value: str, element_id: str | None = None) -> str | None:
    """The <text> element(s) of a binding with a recipe; None for any other binding."""
    try:
        if isinstance(binding.get("figure"), dict):
            return _figure_markup(binding, value, element_id)
        if isinstance(binding.get("run"), dict):
            return _run_markup(binding, value, element_id)
    except (KeyError, TypeError, ValueError):
        return None
    return None


def _static_unit_after(document: str, element_id: str) -> tuple[str, float]:
    """The unit the captured template draws as its own text right after the bound number,
    and the room the number has before it."""
    match = re.search(
        r'<text\b([^>]*\bid="' + re.escape(element_id) + r'"[^>]*)>[^<]*</text>\s*<text\b([^>]*)>([^<]*)</text>', document
    )
    if not match:
        return "", 0.0

    def number(attributes: str, name: str) -> float | None:
        found = re.search(r'(?<![\w-])' + name + r'="(-?[\d.]+)"', attributes)
        return float(found.group(1)) if found else None

    first, second = match.group(1), match.group(2)
    values = [number(first, "x"), number(first, "y"), number(first, "font-size"),
              number(second, "x"), number(second, "y"), number(second, "font-size")]
    if any(item is None for item in values):
        return "", 0.0
    x1, y1, size1, x2, y2, size2 = values
    same_baseline = abs((y1 + BASE_OFFSET * size1) - (y2 + BASE_OFFSET * size2)) <= 1.0
    # A figure: smaller text, left aligned, to the right on the very same baseline.
    if not (same_baseline and x2 > x1 and size2 < size1 and 'text-anchor="start"' in second):
        return "", 0.0
    room = x2 - x1 - max(2.0, size1 * 0.08)
    return unescape(match.group(3), {"&quot;": '"'}).strip(), max(8.0, room)


def adapt(
    bindings: list[dict[str, Any]], values: dict[str, str], svg_template: str = ""
) -> tuple[list[dict[str, Any]], dict[str, str]]:
    """Bindings and values as the captured template writes them (copies; nothing is changed in place)."""
    result = dict(values)
    adapted = list(bindings)
    for position, binding in enumerate(bindings):
        if not isinstance(binding, dict) or binding.get("type") not in (None, "", "text") or not binding.get("svg"):
            continue
        element_id = str(binding.get("id") or "")
        fallback = str(binding.get("fallback", ""))
        value = str(result.get(element_id, fallback))
        if binding.get("upper"):
            result[element_id] = value.upper()
            continue
        if isinstance(binding.get("run"), dict) or isinstance(binding.get("figure"), dict):
            continue
        # --- captured before the recipe existed ---------------------------------
        lead = _CLOCK_LEAD.match(fallback)
        if lead and _CLOCK.match(value) and not binding.get("value_prefix"):
            value = f"{lead.group(1)}{value}"
        # Only a word in capitals counts ("27. LISTOPADU"), never a unit such as "MWh" or "°C".
        if re.search(r"[^\W\d_]{4,}", fallback) and fallback == fallback.upper() and value != value.upper():
            value = value.upper()
        if svg_template and element_id and value != fallback:
            unit, room = _static_unit_after(svg_template, element_id)
            number, value_unit = split_value(value)
            if unit and value_unit and (unit == value_unit or unit.startswith(f"{value_unit}/")):
                value = number
                # A longer number shrinks instead of running into the unit.
                svg = binding["svg"]
                if str(svg.get("anchor") or "") == "start":
                    adapted[position] = {**binding, "svg": {**svg, "maxWidth": room}}
        result[element_id] = value
    return adapted, result
