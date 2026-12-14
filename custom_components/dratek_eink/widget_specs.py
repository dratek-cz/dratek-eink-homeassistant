"""Widget catalogue loading and cached rendering (backend side of the widget system).

The specs live next to the panel (frontend/widgets/*.json) - the very files the editor loads - so
there is one source of truth. `render_element` is what an automatic refresh calls for a widget
binding; it is synchronous and cheap (cached), and meant to run in the executor like the rest of the
SVG compositor. See widget_engine.py and design-proposal/widgety/ARCHITEKTURA.md.
"""

from __future__ import annotations

import json
import logging
from collections import OrderedDict
from pathlib import Path
from typing import Any

from . import widget_engine

_LOGGER = logging.getLogger(__name__)
# Specifications of the current interpreter live in widgets/v2/ (widgets/*.json is only what a backend
# that has not been restarted since the update still reads).
WIDGET_DIR = Path(__file__).parent / "frontend" / "widgets" / "v2"
MAX_WIDGETS_PER_IMAGE = 64
CACHE_SIZE = 256
SAMPLE_NOW = {"y": 2026, "mo": 11, "d": 20, "h": 14, "mi": 37, "s": 0, "wd": 4, "ts": 1795185420.0, "off": 60}

_SPECS: dict[str, dict[str, Any]] | None = None
_CACHE: OrderedDict[str, str] = OrderedDict()


def load_specs(force: bool = False) -> dict[str, dict[str, Any]]:
    """All widget specs by id, in the order of index.json. Broken files are skipped and logged."""
    global _SPECS
    if _SPECS is not None and not force:
        return _SPECS
    specs: dict[str, dict[str, Any]] = {}
    try:
        order = json.loads((WIDGET_DIR / "index.json").read_text(encoding="utf-8")).get("widgets", [])
    except (OSError, ValueError):
        order = []
    for widget_id in order:
        try:
            spec = json.loads((WIDGET_DIR / f"{widget_id}.json").read_text(encoding="utf-8"))
            if isinstance(spec, dict) and spec.get("id") == widget_id and isinstance(spec.get("draw"), list):
                specs[widget_id] = spec
        except (OSError, ValueError) as exc:
            _LOGGER.warning("Widget spec %s could not be loaded: %s", widget_id, exc)
    _SPECS = specs
    return specs


def _bound_states(spec: dict[str, Any], element: dict[str, Any], states: dict[str, Any]) -> dict[str, Any]:
    bindings = element.get("bindings") if isinstance(element.get("bindings"), dict) else {}
    out: dict[str, Any] = {}
    for slot in (spec.get("slots") or {}):
        cfg = bindings.get(slot) if isinstance(bindings.get(slot), dict) else {}
        entity_id = str(cfg.get("entityId") or "").strip()
        if entity_id and entity_id in states:
            out[entity_id] = states[entity_id]
    return out


def render_element(element: dict[str, Any], ctx: dict[str, Any]) -> str:
    """One widget element -> <svg>. Unknown widget id or any failure -> the "widget error" fallback."""
    w, h = int(ctx.get("w") or 0), int(ctx.get("h") or 0)
    origin = ctx.get("origin")
    spec = load_specs().get(str(element.get("widget") or ""))
    if spec is None:
        return widget_engine.error_svg(max(8, w), max(8, h), origin, "Widget?")
    states = _bound_states(spec, element, ctx.get("states") or {})
    full = dict(ctx)
    full["states"] = states
    try:
        key = json.dumps([spec["id"], element.get("props"), element.get("bindings"), w, h, ctx.get("pal"), ctx.get("lang"), ctx.get("preview"), states, ctx.get("now") if spec.get("time") else None, origin], sort_keys=True, default=str)
    except (TypeError, ValueError):
        key = ""
    if key and key in _CACHE:
        _CACHE.move_to_end(key)
        return _CACHE[key]
    svg = widget_engine.render_widget(spec, element, full)
    if key:
        _CACHE[key] = svg
        while len(_CACHE) > CACHE_SIZE:
            _CACHE.popitem(last=False)
    return svg


def slot_sources(element: dict[str, Any]) -> list[tuple[str, str]]:
    """(entity_id, attribute) of every bound slot - what makes an automatic refresh fire."""
    out: list[tuple[str, str]] = []
    bindings = element.get("bindings") if isinstance(element.get("bindings"), dict) else {}
    for cfg in bindings.values():
        if isinstance(cfg, dict) and str(cfg.get("entityId") or "").strip():
            out.append((str(cfg["entityId"]).strip(), str(cfg.get("attribute") or "")))
    return out


def history_requests(binding: dict[str, Any]) -> list[dict[str, Any]]:
    """Recorder series a widget binding needs: [{slot, entity, attribute, hours, points, agg, daily}].

    The spec's `history` block (one entry or a list) names the series slot, optionally the slot whose
    entity it reads (`from`), the period (constant `hours` or the prop `hours_from`, times `hours_mult`),
    the number of points and the aggregation (`agg` or the prop `agg_from`: auto | mean | max | min |
    delta, or "grid" = week heat map). automation.py fetches them (recorder, async, cached); the panel
    does the same in panel-widgets.mixin.js.
    """
    spec = load_specs().get(str(binding.get("widget") or ""))
    history = spec.get("history") if isinstance(spec, dict) else None
    entries = history if isinstance(history, list) else [history] if isinstance(history, dict) else []
    slots = binding.get("slots") if isinstance(binding.get("slots"), dict) else {}
    props = binding.get("props") if isinstance(binding.get("props"), dict) else {}
    definitions = spec.get("props") or {} if isinstance(spec, dict) else {}

    def number(entry: dict[str, Any], name: str, fallback: int) -> int:
        if name in entry:
            return int(entry[name])
        key = entry.get(f"{name}_from")
        default = (definitions.get(key) or {}).get("default", fallback)
        try:
            return int(float(props.get(key, default)))
        except (TypeError, ValueError):
            try:
                return int(float(default))
            except (TypeError, ValueError):
                return fallback

    out: list[dict[str, Any]] = []
    for entry in entries:
        if not isinstance(entry, dict):
            continue
        slot = str(entry.get("slot") or "")
        cfg = slots.get(slot) if isinstance(slots.get(slot), dict) else {}
        if cfg.get("rolling"):
            continue  # a legacy designer chart keeps its own rolling series
        if not str(cfg.get("entityId") or "").strip() and entry.get("from"):
            if cfg.get("values"):
                continue
            cfg = slots.get(str(entry["from"])) if isinstance(slots.get(str(entry["from"])), dict) else {}
            cfg = {"entityId": cfg.get("entityId"), "attribute": cfg.get("attribute")}
        entity_id = str(cfg.get("entityId") or "").strip()
        if not entity_id:
            continue
        hours = max(1, min(24 * 14, number(entry, "hours", 24) * int(entry.get("hours_mult") or 1)))
        points = max(2, min(168 if entry.get("agg") == "grid" else 96, number(entry, "points", 24)))
        agg = entry.get("agg")
        if agg is None:
            key = entry.get("agg_from")
            agg = props.get(key, (definitions.get(key) or {}).get("default")) if key else "auto"
        daily = agg != "grid" and hours >= 168
        if agg not in ("mean", "max", "min", "delta", "grid"):
            agg = "max" if daily else "mean"
        out.append({"slot": slot, "entity": entity_id, "attribute": str(cfg.get("attribute") or ""), "hours": hours, "points": points, "agg": agg, "daily": daily})
    return out


DATA_SOURCES = ("forecast", "forecast_daily", "forecast_hourly", "calendar", "transit")


def data_requests(binding: dict[str, Any]) -> list[dict[str, Any]]:
    """Async data a list widget needs: [{slot, source, entity, limit}] (forecast, calendar, departures)."""
    spec = load_specs().get(str(binding.get("widget") or ""))
    if not isinstance(spec, dict):
        return []
    props = binding.get("props") if isinstance(binding.get("props"), dict) else {}
    slots = binding.get("slots") if isinstance(binding.get("slots"), dict) else {}
    out: list[dict[str, Any]] = []
    for slot, definition in (spec.get("slots") or {}).items():
        source = (definition or {}).get("source")
        if source not in DATA_SOURCES:
            continue
        cfg = slots.get(slot) if isinstance(slots.get(slot), dict) else {}
        entity = str(cfg.get("entityId") or "").strip()
        if not entity:
            continue
        key = definition.get("limit_from")
        default = (spec.get("props") or {}).get(key, {}).get("default", 5) if key else 5
        try:
            limit = int(float(props.get(key, default)))
        except (TypeError, ValueError):
            limit = 5
        if source == "forecast":
            source = "forecast_hourly" if props.get("mode") == "hourly" else "forecast_daily"
        out.append({"slot": slot, "source": source, "entity": entity, "limit": max(1, min(12, limit))})
    return out


def price_slots(binding: dict[str, Any]) -> list[str]:
    """Entity ids bound to slots whose series is built from price attributes (source "prices")."""
    spec = load_specs().get(str(binding.get("widget") or ""))
    slots = binding.get("slots") if isinstance(binding.get("slots"), dict) else {}
    out = []
    for slot, definition in ((spec or {}).get("slots") or {}).items():
        if (definition or {}).get("source") == "prices":
            entity = str((slots.get(slot) or {}).get("entityId") or "").strip() if isinstance(slots.get(slot), dict) else ""
            if entity:
                out.append(entity)
    return out
