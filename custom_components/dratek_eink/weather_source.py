"""Built-in weather source (Open-Meteo, no API key) for the weather template and widgets.

Why this exists: on a host where UDP port 5353 is taken, Home Assistant core cannot build its
shared aiohttp session, so integrations such as Met.no never load and ``weather.*`` entities stay
"unavailable". The weather template then only showed sample data. This module reads the current
weather and a daily + hourly forecast straight from Open-Meteo, through ``http_session`` (the
fallback session with the plain system resolver, never Home Assistant's shared session directly), for the
location configured in Home Assistant (Settings -> System -> General).

Priority used by automation.py / the websocket command (see design-proposal/POCASI-VESTAVENE.md):
available weather entity > this source > last good value > fallback/sample.

Safety: the host is fixed (api.open-meteo.com, no user supplied URL), the response is read with a
size ceiling, every field is validated (a missing or nonsensical value becomes None, never an
exception), results are cached for 10 minutes behind one lock (several displays = one request) and
a stale cache (up to 3 h) is served when the network fails.
"""

from __future__ import annotations

import asyncio
import copy
import json
import logging
import math
import time
from datetime import date as date_type
from typing import Any

from . import http_session
from .const import DOMAIN

_LOGGER = logging.getLogger(__name__)

BUILTIN_ID = "builtin:weather"
OPEN_METEO_HOST = "api.open-meteo.com"
OPEN_METEO_URL = f"https://{OPEN_METEO_HOST}/v1/forecast"
CACHE_SECONDS = 600
STALE_MAX_SECONDS = 3 * 3600
RETRY_AFTER_FAILURE_SECONDS = 60
TIMEOUT_SECONDS = 12
MAX_RESPONSE_BYTES = 512 * 1024
DAILY_DAYS = 7
HOURLY_COUNT = 48
STATE_KEY = "weather_source_state"

_CURRENT = "temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m,surface_pressure,is_day"
_DAILY = "weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max"
_HOURLY = "temperature_2m,weather_code,precipitation,precipitation_probability,is_day"


# --------------------------------------------------------------------------- conversion


def wmo_to_condition(code: Any, is_day: bool = True) -> str | None:
    """WMO weather_code -> Home Assistant `condition` (None for an unknown code)."""
    if isinstance(code, bool):
        return None
    try:
        number = int(code)
    except (TypeError, ValueError):
        return None
    if number == 0:
        return "sunny" if is_day else "clear-night"
    if number in (1, 2):
        return "partlycloudy"
    if number == 3:
        return "cloudy"
    if number in (45, 48):
        return "fog"
    if 51 <= number <= 57:
        return "rainy"
    if number in (66, 67):
        return "snowy-rainy"
    if 61 <= number <= 65:
        return "rainy"
    if 71 <= number <= 77:
        return "snowy"
    if number in (80, 81):
        return "rainy"
    if number == 82:
        return "pouring"
    if number in (85, 86):
        return "snowy"
    if number == 95:
        return "lightning"
    if number in (96, 99):
        return "lightning-rainy"
    return None


def _num(value: Any, low: float = -1e6, high: float = 1e6) -> float | None:
    if isinstance(value, bool) or value is None:
        return None
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    if not math.isfinite(number) or number < low or number > high:
        return None
    return number


def _round(value: float | None, digits: int = 1) -> float | None:
    return None if value is None else round(value, digits)


def _list(value: Any) -> list[Any]:
    return value if isinstance(value, list) else []


def _at(values: list[Any], index: int) -> Any:
    return values[index] if 0 <= index < len(values) else None


def _is_day(value: Any) -> bool:
    number = _num(value)
    return True if number is None else number >= 0.5


def parse_response(data: Any) -> dict[str, Any] | None:
    """Validate an Open-Meteo answer. None when nothing usable is in it."""
    if not isinstance(data, dict):
        return None
    current_raw = data.get("current") if isinstance(data.get("current"), dict) else {}
    day = _is_day(current_raw.get("is_day"))
    current = {
        "temperature": _round(_num(current_raw.get("temperature_2m"), -90, 70)),
        "humidity": _round(_num(current_raw.get("relative_humidity_2m"), 0, 100), 0),
        "wind_speed": _round(_num(current_raw.get("wind_speed_10m"), 0, 500)),
        "pressure": _round(_num(current_raw.get("surface_pressure"), 300, 1100)),
        "condition": wmo_to_condition(current_raw.get("weather_code"), day),
        "is_day": day,
        "time": str(current_raw.get("time")) if isinstance(current_raw.get("time"), str) else None,
    }
    daily_raw = data.get("daily") if isinstance(data.get("daily"), dict) else {}
    daily: list[dict[str, Any]] = []
    for index, stamp in enumerate(_list(daily_raw.get("time"))[:16]):
        if not isinstance(stamp, str) or len(stamp) < 10:
            continue
        probability = _num(_at(_list(daily_raw.get("precipitation_probability_max")), index), 0, 100)
        daily.append({
            "datetime": stamp[:10],
            "condition": wmo_to_condition(_at(_list(daily_raw.get("weather_code")), index), True),
            "temperature": _round(_num(_at(_list(daily_raw.get("temperature_2m_max")), index), -90, 70)),
            "templow": _round(_num(_at(_list(daily_raw.get("temperature_2m_min")), index), -90, 70)),
            "precipitation": _round(_num(_at(_list(daily_raw.get("precipitation_sum")), index), 0, 2000)),
            "precipitation_probability": None if probability is None else int(round(probability)),
        })
    hourly_raw = data.get("hourly") if isinstance(data.get("hourly"), dict) else {}
    times = _list(hourly_raw.get("time"))
    start = 0
    if current["time"]:
        floor = current["time"][:13]
        for index, stamp in enumerate(times):
            if isinstance(stamp, str) and stamp[:13] >= floor:
                start = index
                break
    hourly: list[dict[str, Any]] = []
    for index in range(start, min(len(times), start + HOURLY_COUNT)):
        stamp = times[index]
        if not isinstance(stamp, str) or len(stamp) < 13:
            continue
        probability = _num(_at(_list(hourly_raw.get("precipitation_probability")), index), 0, 100)
        hourly.append({
            "datetime": stamp[:16],
            "condition": wmo_to_condition(
                _at(_list(hourly_raw.get("weather_code")), index),
                _is_day(_at(_list(hourly_raw.get("is_day")), index)),
            ),
            "temperature": _round(_num(_at(_list(hourly_raw.get("temperature_2m")), index), -90, 70)),
            "precipitation": _round(_num(_at(_list(hourly_raw.get("precipitation")), index), 0, 2000)),
            "precipitation_probability": None if probability is None else int(round(probability)),
        })
    usable = (
        current["temperature"] is not None
        or current["condition"] is not None
        or any(day_item["temperature"] is not None for day_item in daily)
        or any(hour["temperature"] is not None for hour in hourly)
    )
    if not usable:
        return None
    return {"current": current, "daily": daily[:DAILY_DAYS], "hourly": hourly}


def build_url(latitude: float, longitude: float) -> str:
    """The one URL this module ever requests (fixed host, numeric parameters only)."""
    return (
        f"{OPEN_METEO_URL}?latitude={latitude:.4f}&longitude={longitude:.4f}"
        f"&current={_CURRENT}&daily={_DAILY}&hourly={_HOURLY}"
        f"&timezone=auto&wind_speed_unit=kmh&forecast_days={DAILY_DAYS}"
    )


def valid_location(latitude: Any, longitude: Any) -> tuple[float, float] | None:
    lat, lon = _num(latitude, -90, 90), _num(longitude, -180, 180)
    if lat is None or lon is None or (lat == 0 and lon == 0):
        return None
    return lat, lon


def state_attributes(data: dict[str, Any] | None) -> dict[str, Any]:
    """The attributes a weather.* entity would carry (for widgets and the text slots)."""
    current = (data or {}).get("current") or {}
    attributes: dict[str, Any] = {
        "temperature_unit": "°C", "wind_speed_unit": "km/h", "pressure_unit": "hPa",
        "friendly_name": "Vestavěné počasí",
    }
    for key in ("temperature", "humidity", "wind_speed", "pressure"):
        if current.get(key) is not None:
            attributes[key] = current[key]
    return attributes


# --------------------------------------------------------------------------- fetching


def _state(hass: Any) -> dict[str, Any]:
    domain_data = hass.data.setdefault(DOMAIN, {})
    state = domain_data.get(STATE_KEY)
    if state is None:
        state = domain_data[STATE_KEY] = {
            "lock": asyncio.Lock(), "key": None, "data": None, "at": None,
            "failed_at": None, "updated_epoch": None, "logged_ok": False, "logged_location": False, "logged_error": False,
        }
    return state


async def _read_bounded(response: Any, limit: int) -> bytes | None:
    chunks: list[bytes] = []
    total = 0
    async for chunk in response.content.iter_chunked(16384):
        total += len(chunk)
        if total > limit:
            return None
        chunks.append(chunk)
    return b"".join(chunks)


async def _async_fetch_json(hass: Any, url: str) -> Any:
    session = http_session.async_get_session(hass)
    async with session.get(url, timeout=TIMEOUT_SECONDS) as response:
        if response.status != 200:
            raise ValueError(f"Open-Meteo answered HTTP {response.status}")
        raw = await _read_bounded(response, MAX_RESPONSE_BYTES)
    if raw is None:
        raise ValueError("Open-Meteo answer exceeded the size this integration reads")
    return json.loads(raw)


def _result(state: dict[str, Any], stale: bool) -> dict[str, Any]:
    out = copy.deepcopy(state["data"])
    out["stale"] = stale
    out["updated"] = state["updated_epoch"]
    return out


def _fresh(state: dict[str, Any], key: Any, maximum: float) -> bool:
    return state["data"] is not None and state["key"] == key and state["at"] is not None and (time.monotonic() - state["at"]) < maximum


async def async_get_builtin_weather(hass: Any) -> dict[str, Any] | None:
    """{"current", "daily", "hourly", "stale", "updated"} or None (no location / no data at all)."""
    config = getattr(hass, "config", None)
    location = valid_location(getattr(config, "latitude", None), getattr(config, "longitude", None))
    state = _state(hass)
    if location is None:
        if not state["logged_location"]:
            state["logged_location"] = True
            _LOGGER.info(
                "Built-in weather: the Home Assistant location is not set (Settings > System > General); "
                "the weather template keeps its last good or sample data."
            )
        return None
    state["logged_location"] = False
    key = (round(location[0], 2), round(location[1], 2))
    if _fresh(state, key, CACHE_SECONDS):
        return _result(state, False)
    async with state["lock"]:
        if _fresh(state, key, CACHE_SECONDS):  # another caller filled it while we waited
            return _result(state, False)
        recently_failed = state["failed_at"] is not None and (time.monotonic() - state["failed_at"]) < RETRY_AFTER_FAILURE_SECONDS
        if not recently_failed:
            try:
                parsed = parse_response(await _async_fetch_json(hass, build_url(*location)))
                if parsed is None:
                    raise ValueError("Open-Meteo answer had no usable data")
                state.update(key=key, data=parsed, at=time.monotonic(), updated_epoch=time.time(), failed_at=None, logged_error=False)
                if not state["logged_ok"]:
                    state["logged_ok"] = True
                    _LOGGER.info("Built-in weather (Open-Meteo) is available for the Home Assistant location.")
                return _result(state, False)
            except asyncio.CancelledError:
                raise
            except Exception as err:
                state["failed_at"] = time.monotonic()
                if not state["logged_error"]:
                    state["logged_error"] = True
                    _LOGGER.info("Built-in weather (Open-Meteo) could not be read: %s: %s", type(err).__name__, err)
                else:
                    _LOGGER.debug("Built-in weather could not be read: %s", err)
        if _fresh(state, key, STALE_MAX_SECONDS):
            return _result(state, True)
    return None


# --------------------------------------------------------------------------- views for consumers


def forecast_entries(data: dict[str, Any] | None, kind: str = "daily") -> list[dict[str, Any]]:
    """Rows in the shape of weather.get_forecasts (datetime, condition, temperature, templow, ...)."""
    rows = (data or {}).get("hourly" if kind == "hourly" else "daily") or []
    return [dict(row) for row in rows if isinstance(row, dict)]


def state_dict(data: dict[str, Any] | None) -> dict[str, Any] | None:
    """A weather.* state as the widget snapshot keeps it: {state, attributes}."""
    if not data:
        return None
    current = data.get("current") or {}
    return {"state": current.get("condition") or "unknown", "attributes": state_attributes(data)}


class BuiltinState:
    """The little of a Home Assistant State that the text slots read: .state and .attributes."""

    def __init__(self, data: dict[str, Any]) -> None:
        current = (data or {}).get("current") or {}
        self.state = current.get("condition") or "unknown"
        self.attributes = state_attributes(data)


def js_round(value: float) -> int:
    """Math.round of the panel (half rounds up) - the preview and the refresh must print the same."""
    return int(math.floor(value + 0.5))


def forecast_days(data: dict[str, Any] | None, count: int, weekday_labels: Any) -> list[dict[str, str]]:
    """Cells {label, condition, value} of the forecast strip, like automation._async_forecast_days."""
    days: list[dict[str, str]] = []
    for entry in forecast_entries(data, "daily")[: max(0, int(count))]:
        stamp = str(entry.get("datetime") or "")
        try:
            weekday = date_type.fromisoformat(stamp[:10]).weekday()
            label = weekday_labels[weekday]
        except (ValueError, IndexError, TypeError):
            label = ""
        temperature = _num(entry.get("temperature"))
        days.append({
            "label": label,
            "condition": str(entry.get("condition") or ""),
            "value": "" if temperature is None else f"{js_round(temperature)}°C",
        })
    return days


def uses_builtin(entity_id: Any) -> bool:
    return str(entity_id or "").strip() == BUILTIN_ID
