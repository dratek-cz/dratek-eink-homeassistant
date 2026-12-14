"""Data providers for list widgets: forecast, calendar, departures, spot prices (backend half).

Pure normalisers (`normalize_*`, `price_series`) turn raw Home Assistant data into small JSON-able rows the
widget specs read with `get(item, "key")`; frontend/widgets/data.js is their twin (tests/test_widget_data.py
runs both over the same raw samples). The async `fetch_*` helpers call the HA services with a time limit and
return None when data is unavailable - the widget then shows its "no data" state.
"""

from __future__ import annotations

import asyncio
import math
import re
from typing import Any

_ISO = re.compile(r"^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?(Z|[+-]\d{2}:?\d{2})?)?")
FETCH_TIMEOUT = 12


def days_from_civil(year: int, month: int, day: int) -> int:
    year2 = year - 1 if month <= 2 else year
    era = year2 // 400
    yoe = year2 - era * 400
    doy = (153 * ((month + 9) % 12) + 2) // 5 + day - 1
    return era * 146097 + yoe * 365 + yoe // 4 - yoe // 100 + doy


def civil_from_days(days: int) -> tuple[int, int, int]:
    """Inverse of days_from_civil (days since 0000-03-01 convention used above)."""
    z = days
    era = z // 146097
    doe = z - era * 146097
    yoe = (doe - doe // 1460 + doe // 36524 - doe // 146096) // 365
    doy = doe - (365 * yoe + yoe // 4 - yoe // 100)
    mp = (5 * doy + 2) // 153
    day = doy - (153 * mp + 2) // 5 + 1
    month = mp + 3 if mp < 10 else mp - 9
    year = yoe + era * 400 + (1 if month <= 2 else 0)
    return year, month, day


def weekday(days: int) -> int:
    """0 = Monday for a day number of days_from_civil (1970-01-01 = 719468 was a Thursday)."""
    return (days - 719468 + 3) % 7


def local_fields(text: Any, offset_min: int) -> dict[str, Any] | None:
    """Local calendar fields of an ISO date or datetime. A zoned time is shifted by `offset_min`, a naive one is local."""
    match = _ISO.match(str(text or ""))
    if not match:
        return None
    year, month, day = int(match.group(1)), int(match.group(2)), int(match.group(3))
    if match.group(4) is None:
        return {"y": year, "mo": month, "d": day, "h": 0, "mi": 0, "wd": weekday(days_from_civil(year, month, day)), "allday": True, "n": days_from_civil(year, month, day) * 1440}
    hour, minute = int(match.group(4)), int(match.group(5))
    minutes = days_from_civil(year, month, day) * 1440 + hour * 60 + minute
    zone = match.group(7)
    if zone:
        zone_off = 0
        if zone != "Z":
            digits = zone[1:].replace(":", "")
            zone_off = (-1 if zone[0] == "-" else 1) * (int(digits[:2]) * 60 + int(digits[2:4]))
        minutes += offset_min - zone_off
    days, rest = divmod(minutes, 1440)
    y2, m2, d2 = civil_from_days(days)
    return {"y": y2, "mo": m2, "d": d2, "h": rest // 60, "mi": rest % 60, "wd": weekday(days), "allday": False, "n": minutes}


def _num(value: Any) -> float | None:
    if isinstance(value, bool):
        return None
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    return number if math.isfinite(number) else None


def _round1(value: float) -> float:
    return math.floor(value * 10 + 0.5) / 10


def normalize_forecast(raw: Any, offset_min: int, limit: int = 5) -> list[dict[str, Any]]:
    """Rows {wd, d, mo, h, temp, low, cond, precip} from a weather.get_forecasts list."""
    out: list[dict[str, Any]] = []
    for entry in (raw if isinstance(raw, list) else [])[: max(1, min(24, int(limit)))]:
        if not isinstance(entry, dict):
            continue
        fields = local_fields(entry.get("datetime"), offset_min) or {}
        temp, low, rain = _num(entry.get("temperature")), _num(entry.get("templow")), _num(entry.get("precipitation_probability"))
        out.append({
            "wd": fields.get("wd", 0), "d": fields.get("d", 0), "mo": fields.get("mo", 0), "h": fields.get("h", 0),
            "temp": None if temp is None else _round1(temp), "low": None if low is None else _round1(low),
            "cond": str(entry.get("condition") or ""), "precip": None if rain is None else int(math.floor(rain + 0.5)),
        })
    return out


def normalize_calendar(raw: Any, now: dict[str, Any], offset_min: int, limit: int = 6) -> list[dict[str, Any]]:
    """Upcoming events {days, allday, d, mo, wd, h, mi, title, loc}, soonest first; `now` has y, mo, d."""
    today = days_from_civil(int(now.get("y", 1970)), int(now.get("mo", 1)), int(now.get("d", 1)))
    now_minutes = int(now.get("h", 0)) * 60 + int(now.get("mi", 0))
    rows: list[tuple[int, dict[str, Any]]] = []
    for event in raw if isinstance(raw, list) else []:
        if not isinstance(event, dict):
            continue
        start = local_fields(event.get("start"), offset_min)
        if start is None:
            continue
        day = days_from_civil(start["y"], start["mo"], start["d"])
        days = day - today
        end = local_fields(event.get("end"), offset_min)
        if days < 0:
            last = days_from_civil(end["y"], end["mo"], end["d"]) - (1 if end["allday"] else 0) if end else day
            if last < today:
                continue
            days = 0
        elif days == 0 and not start["allday"] and end and not end["allday"] and end["n"] < today * 1440 + now_minutes:
            continue
        rows.append((day * 1440 + start["h"] * 60 + start["mi"], {
            "days": days, "allday": bool(start["allday"]), "d": start["d"], "mo": start["mo"], "wd": start["wd"], "h": start["h"], "mi": start["mi"],
            "title": str(event.get("summary") or ""), "loc": str(event.get("location") or ""),
        }))
    rows.sort(key=lambda item: item[0])
    return [row for _key, row in rows[: max(1, min(12, int(limit)))]]


def normalize_transit(rows: Any, limit: int = 4) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    for row in (rows if isinstance(rows, list) else [])[: max(1, min(8, int(limit)))]:
        if not isinstance(row, dict):
            continue
        minutes = _num(row.get("minutes"))
        out.append({
            "line": str(row.get("line") or "–"), "dest": str(row.get("destination") or ""), "min": None if minutes is None else int(minutes),
            "clock": str(row.get("departure") or ""), "rt": bool(row.get("realtime")), "kind": str(row.get("kind") or row.get("mode") or ""),
        })
    return out


_PRICE_LISTS = ("today_prices", "today", "raw_today", "prices", "data")


def price_series(attributes: Any, now: dict[str, Any], offset_min: int, limit: int = 96) -> list[float]:
    """Today's prices from a spot-price entity: timestamp-keyed attributes first, then the usual list attributes."""
    attrs = attributes if isinstance(attributes, dict) else {}
    today = (int(now.get("y", 0)), int(now.get("mo", 0)), int(now.get("d", 0)))
    stamped = []
    for key, value in attrs.items():
        number = _num(value)
        fields = local_fields(key, offset_min) if isinstance(key, str) and "T" in key else None
        if number is not None and fields is not None:
            stamped.append((fields["n"], (fields["y"], fields["mo"], fields["d"]), number))
    if len(stamped) > 1:
        stamped.sort(key=lambda item: item[0])
        mine = [n for _t, day, n in stamped if day == today]
        return (mine if len(mine) > 1 else [n for _t, _d, n in stamped])[:limit]
    for name in _PRICE_LISTS:
        value = attrs.get(name)
        if isinstance(value, dict):
            value = list(value.values())
        if not isinstance(value, list):
            continue
        numbers = []
        for item in value:
            if isinstance(item, dict):
                item = item.get("value") if item.get("value") is not None else item.get("price")
            number = _num(item)
            if number is not None:
                numbers.append(number)
        if len(numbers) > 1:
            return numbers[:limit]
    return []


# ------------------------------------------------------------- history for charts (twin of data.js)
HISTORY_BLANK = -1e12  # a cell of the week grid without data


def _round6(value: float) -> float:
    return math.floor(value * 1000000 + 0.5) / 1000000


def _held_stats(rows: list[tuple[float, float]], a: float, b: float) -> dict[str, float] | None:
    """A value holds until the next change: mean/min/max of [a, b), None without data."""
    held: float | None = None
    i = 0
    while i < len(rows) and rows[i][0] <= a:
        held = rows[i][1]
        i += 1
    total, span, at = 0.0, 0.0, a
    low: float | None = None
    high: float | None = None
    if held is not None:
        low = high = held
    while i < len(rows) and rows[i][0] < b:
        stamp, value = rows[i]
        if held is not None:
            total += held * (stamp - at)
            span += stamp - at
        held, at = value, stamp
        low = value if low is None or value < low else low
        high = value if high is None or value > high else high
        i += 1
    if held is not None:
        total += held * (b - at)
        span += b - at
    if low is None:
        return None
    return {"mean": total / span if span > 0 else held, "min": low, "max": high, "last": held}


def history_buckets(rows: list[tuple[float, float]], start: float, end: float, points: int, agg: str, daily: bool, day_key: Any) -> list[float] | None:
    """rows: [(seconds, number)] ascending. agg: mean | max | min | delta. Per local day from 168 hours."""
    count = max(2, min(96, int(points)))

    def pick(stats: dict[str, float]) -> float:
        if agg == "max":
            return stats["max"]
        if agg == "min":
            return stats["min"]
        if agg == "delta":
            return stats["max"] - stats["min"]
        return stats["mean"]

    out: list[float] = []
    if daily:
        days: dict[Any, list[float]] = {}
        for stamp, value in rows:
            key = day_key(stamp)
            entry = days.get(key)
            if entry is None:
                days[key] = [value, value, value, 1]
            else:
                entry[0] = min(entry[0], value)
                entry[1] = max(entry[1], value)
                entry[2] += value
                entry[3] += 1
        for key in sorted(days):
            low, high, total, number = days[key]
            out.append(_round6(pick({"min": low, "max": high, "mean": total / number})))
        cut = out[-count:]
        return cut if len(cut) >= 2 else None
    width = (end - start) / count
    latest: float | None = None
    for i in range(count):
        stats = _held_stats(rows, start + i * width, end if i == count - 1 else start + (i + 1) * width)
        if stats is None:
            continue
        latest = stats["last"]
        out.append(_round6(pick(stats)))
    # the last point of a mean series is the current value (the chart header shows it too)
    if out and agg not in ("max", "min", "delta") and latest is not None:
        out[-1] = _round6(latest)
    return out if len(out) >= 2 else None


def history_grid(rows: list[tuple[float, float]], end: float, cell_start: Any) -> list[float] | None:
    """Week grid: 7 days x 24 hours (oldest day first). cell_start(day 0-6, hour 0-24) -> seconds."""
    out: list[float] = []
    known = 0
    for day in range(7):
        for hour in range(24):
            a = cell_start(day, hour)
            b = min(end, cell_start(day, hour + 1))
            stats = _held_stats(rows, a, b) if a < end and b > a else None
            out.append(_round6(stats["mean"]) if stats else HISTORY_BLANK)
            if stats:
                known += 1
    return out if known >= 2 else None


async def fetch_forecast(hass: Any, entity_id: str, kind: str, offset_min: int, limit: int) -> list[dict[str, Any]] | None:
    try:
        response = await asyncio.wait_for(hass.services.async_call(
            "weather", "get_forecasts", {"type": "hourly" if kind == "hourly" else "daily"},
            target={"entity_id": entity_id}, blocking=True, return_response=True), FETCH_TIMEOUT)
    except Exception:
        return None
    raw = (response or {}).get(entity_id, {}).get("forecast")
    return normalize_forecast(raw, offset_min, limit) if isinstance(raw, list) else None


async def fetch_calendar(hass: Any, entity_id: str, now: dict[str, Any], offset_min: int, limit: int) -> list[dict[str, Any]] | None:
    try:
        response = await asyncio.wait_for(hass.services.async_call(
            "calendar", "get_events", {"duration": {"days": 30}},
            target={"entity_id": entity_id}, blocking=True, return_response=True), FETCH_TIMEOUT)
    except Exception:
        return None
    raw = (response or {}).get(entity_id, {}).get("events")
    return normalize_calendar(raw, now, offset_min, limit) if isinstance(raw, list) else None
