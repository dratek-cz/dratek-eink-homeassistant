from __future__ import annotations

import asyncio
import base64
from datetime import datetime, timedelta
import io
import json
import logging
import math
import re
import time
import unicodedata
from typing import Any

from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.event import (
    async_call_later,
    async_track_state_change_event,
    async_track_time_interval,
)
from homeassistant.helpers.storage import Store
try:
    from homeassistant.util import dt as dt_util
    def _current_local_datetime() -> datetime:
        return dt_util.now()
except Exception:
    def _current_local_datetime() -> datetime:
        return datetime.now()
from PIL import Image, ImageChops

from .const import (
    DISCOVERY_CACHE_KEY,
    DISCOVERY_GRACE_SECONDS,
    DOMAIN,
    LOCAL_ROUTE_ID,
    PARTIAL_UPDATE_CONFIRMED_SDK_TYPES,
)
from .gateway import (
    async_gateway_route,
    async_gateway_status,
    async_load_gateways,
    async_scan_gateway,
    async_send_gateway_payload,
    gateway_route_fields,
    gateway_send_endpoint,
)
from .gateway_preferences import async_load_gateway_preferences
from .queue import gateway_resource, get_transfer_queue
from .routing import route_capacity, route_preference_key
from . import weather_source, widget_data, widget_specs
from .render import (
    BWRY_CODES,
    async_render_camera_binding_data_url,
    async_render_meteoradar_sidebar_data_url,
    prepare_image_for_display,
    render_automatic_refresh_image,
)
from .display_preview import async_save_display_preview
from .transfer import DratekTransfer
from .transit import TransitError, async_get_departures

_LOGGER = logging.getLogger(__name__)
_WIDGET_HISTORY_CACHE: dict[tuple[Any, ...], tuple[float, list[float]]] = {}
_WIDGET_LIST_CACHE: dict[tuple[Any, ...], tuple[float, list[dict[str, Any]]]] = {}

STORE_KEY = "dratek_eink.entity_automations"
STORE_VERSION = 1
DATA_KEY = "entity_auto_update_manager"
DEBOUNCE_SECONDS = 0.15
# A refresh that was skipped or failed in the queue is retried this many times,
# first after this many seconds and then twice as long each time (90, 180, 360),
# before it is left to the regular triggers. The count starts again after a
# successful write, or an hour after the first miss.
UNSENT_RETRY_LIMIT = 3
UNSENT_RETRY_DELAY_SECONDS = 90
UNSENT_STREAK_RESET_SECONDS = 3600
UNSENT_WARNING_INTERVAL_SECONDS = 3600
# After a gateway comes back it needs a moment to hear the displays again.
GATEWAY_RECOVERY_REFRESH_DELAY_SECONDS = 20
DEFAULT_REFRESH_INTERVAL_SECONDS = 600
MIN_REFRESH_INTERVAL_SECONDS = 30
MAX_REFRESH_INTERVAL_SECONDS = 86400
# How long each gateway scans when the route map is rebuilt.
#
# Three seconds is enough to confirm one display and far too short to enumerate
# a shelf. Displays advertise intermittently, so a three-second window catches a
# fraction of what a gateway can actually reach - and everything it missed is
# recorded as "no gateway hears this display" and routed to Home Assistant's own
# adapter instead.
#
# Measured on a 101-display run: 20 of the transfers went to local Bluetooth,
# and the weakest of the three gateways was offered a route for only 9 displays
# in total. That is not what those radios can hear; it is what they happened to
# hear inside one three-second window, decided in a single burst because a
# shelf-wide send queues every display at once and this map is cached for 30 s.
#
# Six seconds, not more: the on-demand scan behind Obnovit is eight and has to
# stay the longer of the two, because that is the one a user is standing in
# front of waiting for (see test_scan_unseen_settle). This one has the discovery
# cache to fall back on. Six still fits inside async_scan_gateway's own timeout
# and inside GATEWAY_ROUTE_LOOKUP_TIMEOUT_SECONDS, and it doubles what a gateway
# gets to hear before it is declared deaf to a display.
GATEWAY_ROUTE_SCAN_SECONDS = 6
GATEWAY_ROUTE_CACHE_SECONDS = 30
# How long a route survives missed scans before it is dropped.
GATEWAY_ROUTE_CARRY_SECONDS = 30 * 60
# Backstop for _async_gateway_routes's lock-held section (see the comment at
# its call site): comfortably above the ~8s each individual gateway scan is
# already bounded to (see gateway.py's DEFAULT_TIMEOUT), so it never fires in
# normal operation - it only matters if something manages to hang past its
# own nominal timeout.
GATEWAY_ROUTE_LOOKUP_TIMEOUT_SECONDS = 22
# What one gateway's scan is allowed to take before it is abandoned - on its
# own, without taking the other gateways' results with it. Above
# async_scan_gateway's own ceiling of GATEWAY_ROUTE_SCAN_SECONDS + 5, so a
# gateway that is merely slow still counts and only a genuinely hung one is
# dropped.
GATEWAY_ROUTE_SCAN_TIMEOUT_SECONDS = 13
# Gateways standing on one shelf share one 2.4 GHz band, and each ESP32 shares
# a single radio between its Wi-Fi and its BLE. Starting every scan in the same
# instant costs a lost Wi-Fi packet on every gateway at once - measured on the
# shelf: zero losses in 25 s of quiet, then exactly one on each of four boxes
# the moment they were all scanned together. Spreading the starts costs a few
# seconds of a cache window nobody is waiting on.
GATEWAY_SCAN_STAGGER_SECONDS = 1.0
GATEWAY_SCAN_STAGGER_CEILING_SECONDS = 4.0
# Backstop for async_render_preview. Rendering normally takes well under a
# second even for a complex 800x480 template; this only matters if something
# in that chain (a service call, or the resvg SVG rasteriser this integration
# shells out to via an executor thread for automatic text bindings) never
# returns. asyncio.wait_for cannot reclaim a thread genuinely stuck in a
# native/blocking call - the executor slot stays lost - but it does stop that
# one hang from silently ending this display's automatic refresh forever: the
# task un-blocks, the failure gets logged, and the next scheduled attempt (a
# fresh executor thread) still runs normally.
RENDER_TIMEOUT_SECONDS = 90
# Every configured display is checked on this cadence to see whether its own
# refresh_interval_seconds has elapsed - the shortest interval a user can pick
# (MIN_REFRESH_INTERVAL_SECONDS) sets the floor, since checking any less often
# than that would make picking a short interval pointless.
REFRESH_TICK_SECONDS = MIN_REFRESH_INTERVAL_SECONDS
# What actually triggers a refresh for a given display:
# - "both" (default): a bound entity changing state AND the periodic tick,
#   same as every display got before this setting existed.
# - "change_only": only a bound entity changing state - the periodic tick
#   skips this display entirely. For displays with nothing that benefits from
#   periodic insurance (e.g. no camera binding) and where the user would
#   rather it never redraw between real changes.
# - "interval_only": only the periodic tick - entity state changes
#   are ignored. For a fast-changing entity the user wants throttled to a
#   fixed cadence instead of redrawing on every update.
VALID_REFRESH_TRIGGER_MODES = {"both", "change_only", "interval_only"}
DEFAULT_REFRESH_TRIGGER_MODE = "both"
ALL_ATTRIBUTES_SOURCE = "__dratek_all_attributes__"


def _binding_sources(binding: dict[str, Any]) -> set[tuple[str, str]]:
    """Return every entity and attribute that can change a rendered binding."""
    sources: set[tuple[str, str]] = set()
    if binding.get("type") == "footer":
        return {
            (str(cell["entityId"]), str(cell.get("entityAttribute") or ""))
            for cell in binding.get("cells", [])
            if isinstance(cell, dict) and cell.get("entityId")
        }
    if binding.get("type") == "widget":
        slots = binding.get("slots") if isinstance(binding.get("slots"), dict) else {}
        for cfg in slots.values():
            entity = str(cfg.get("entityId") or "").strip() if isinstance(cfg, dict) else ""
            if entity and not entity.startswith("transit:") and entity != "builtin:weather":
                sources.add((entity, str(cfg.get("attribute") or "")))
        return sources
    entity_id = str(binding.get("entity_id") or "")
    # "builtin:weather" (Open-Meteo) is not a Home Assistant entity: nothing to subscribe to.
    # A display that uses it refreshes by time (see _effective_refresh_trigger_mode).
    if entity_id and entity_id != "builtin:weather":  # == weather_source.BUILTIN_ID (this function is loaded standalone by tests)
        sources.add((entity_id, str(binding.get("entity_attribute") or "")))
        # A series such as Czech spot prices is commonly stored entirely in
        # timestamp-keyed attributes.  Its scalar state can stay unchanged
        # while tomorrow's prices (and therefore the graph) change.
        if binding.get("type") == "series":
            sources.add((entity_id, ALL_ATTRIBUTES_SOURCE))
    if binding.get("type") != "layered":
        return sources
    for layer in binding.get("layers", []):
        if not isinstance(layer, dict):
            continue
        for item in layer.get("objects", []):
            if not isinstance(item, dict):
                continue
            item_entity_id = str(item.get("entity_id") or item.get("entityId") or "")
            if item_entity_id:
                sources.add(
                    (
                        item_entity_id,
                        str(
                            item.get("entity_attribute")
                            or item.get("entityAttribute")
                            or ""
                        ),
                    )
                )
    for extra_entity_id in binding.get("entity_ids", []):
        normalized_extra = str(extra_entity_id or "")
        if normalized_extra and not any(
            source_entity_id == normalized_extra
            for source_entity_id, _attribute in sources
        ):
            sources.add((normalized_extra, ""))
    return sources


def _source_value(state: Any, attribute: str) -> Any:
    if state is None:
        return None
    if attribute == ALL_ATTRIBUTES_SOURCE:
        return state.attributes
    return state.attributes.get(attribute) if attribute else state.state


# --- Home-Assistant-internal state words -----------------------------------
#
# A manual send reads a plain state ("sunny", "not_home", "on", "locked")
# through _templateStateWords (panel-devices.mixin.js) and shows the Czech
# word a person actually reads on the display. Nothing on the backend ever
# did that translation - an automatic refresh's text binding just formatted
# state.state directly, which for anything other than a temperature/plain
# number reads as raw English or a Home-Assistant-internal token: a weather
# condition prints "sunny" instead of "Jasno", a lock prints "locked" instead
# of "Zamčeno". _templateAutomationTextBinding now captures which `kind` the
# panel resolved the slot as (the same input _templateStateWords itself
# takes), so this mirrors it exactly instead of guessing from the entity_id
# alone.

_WEATHER_CONDITION_LABELS_CS = {
    "clear-night": "Jasná noc", "cloudy": "Zataženo", "exceptional": "Výjimečné", "fog": "Mlha",
    "hail": "Krupobití", "lightning": "Bouřky", "lightning-rainy": "Bouřky s deštěm",
    "partlycloudy": "Polojasno", "pouring": "Vydatný déšť", "rainy": "Déšť", "snowy": "Sněžení",
    "snowy-rainy": "Déšť se sněhem", "sunny": "Jasno", "windy": "Větrno", "windy-variant": "Větrno",
}

_ALARM_STATE_LABELS_CS = {
    "disarmed": "Vypnuto", "armed_home": "Doma", "armed_away": "Mimo dům", "armed_night": "Noc",
    "arming": "Aktivuji", "pending": "Čekám", "triggered": "POPLACH",
}


def _format_czech_number(value: Any) -> str:
    """Mirrors Intl.NumberFormat("cs-CZ", {maximumFractionDigits: 2}): comma
    as the decimal separator, up to 2 decimals, no padded trailing zeros.

    A manual send formats every numeric value this way (_templateDisplayValue
    in panel-devices.mixin.js); _state_value used to just str()-format the
    raw value, which for a Python float prints "21.4" - a decimal point, not
    the Czech comma a manual send shows for the exact same reading.
    Non-numeric values pass through unchanged, same as the frontend falling
    back to String(raw) when Number(raw) is not finite.
    """
    try:
        number = float(value)
    except (TypeError, ValueError):
        return str(value)
    if not math.isfinite(number):
        return str(value)
    text = f"{round(number, 2):.2f}".rstrip("0").rstrip(".")
    if text in ("", "-"):
        text = "0"
    whole, _dot, fraction = text.partition(".")
    sign = "-" if whole.startswith("-") else ""
    digits = whole.lstrip("-")
    # Intl groups thousands with a no-break space (U+00A0) in cs-CZ, so a
    # manual send prints "3 250 W"; without it an automatic refresh printed
    # "3250 W" for the very same reading.
    grouped = f"{int(digits):,}".replace(",", "\u00a0") if digits.isdigit() else digits
    return f"{sign}{grouped}{',' + fraction if fraction else ''}"


def _format_timestamp_state(value: Any) -> str:
    """An ISO date or date-time state as a person would say it - "18:40" for
    today, "zítra 18:40", "23. 10. 18:40", a bare "23. 10." for a date. "" when
    `value` is not one. Mirrors _templateTimestampText in panel-devices.mixin.js:
    a timestamp sensor used to print its raw "2026-10-22T18:40:00+00:00"."""
    text = str(value or "").strip()
    if not re.match(r"^\d{4}-\d{2}-\d{2}", text):
        return ""
    parsed = _parse_iso_datetime(text)
    if parsed is None:
        return ""
    date_only = bool(re.match(r"^\d{4}-\d{2}-\d{2}$", text))
    now = _current_local_datetime()
    if parsed.tzinfo is not None:
        parsed = parsed.astimezone(now.tzinfo) if now.tzinfo is not None else parsed.astimezone()
    day = f"{parsed.day}. {parsed.month}."
    if date_only:
        return day
    clock = parsed.strftime("%H:%M")
    days = (parsed.date() - now.date()).days
    if days == 0:
        return clock
    if days == 1:
        return f"zítra {clock}"
    return f"{day} {clock}"


def _state_words(entity_id: str, state: Any, kind: str) -> str:
    """The Czech word a manual send would show for this state, or "" if this
    slot is not one _templateStateWords translates (a plain sensor reading,
    for instance) - the caller falls back to the raw formatted value then."""
    domain = str(entity_id or "").split(".", 1)[0]
    attributes = state.attributes if state is not None else {}
    value = str(state.state if state is not None else "").lower()
    device_class = str(attributes.get("device_class") or "")
    if domain == "weather":
        return _WEATHER_CONDITION_LABELS_CS.get(value, "")
    if domain in ("person", "device_tracker"):
        if kind == "person_name":
            return str(attributes.get("friendly_name") or "")
        if value == "home":
            return "Doma"
        if value == "not_home":
            return "Pryč"
        return str(state.state) if state is not None and state.state else ""
    if domain == "lock":
        return {"locked": "Zamčeno", "unlocked": "Odemčeno"}.get(value, "")
    if domain in ("light", "switch"):
        return {"on": "Zapnuto", "off": "Vypnuto"}.get(value, "")
    if domain == "alarm_control_panel":
        return _ALARM_STATE_LABELS_CS.get(value, "")
    if domain == "binary_sensor":
        on = value == "on"
        if device_class in ("door", "garage_door", "opening") or kind == "door":
            return "Otevřeno" if on else "Zavřeno"
        if device_class == "window" or kind == "window":
            return "Otevřeno" if on else "Zavřeno"
        if device_class in ("motion", "occupancy", "presence") or kind == "motion":
            return "Pohyb" if on else "Klid"
        if device_class == "moisture":
            return "Vlhko" if on else "Sucho"
        return "Ano" if on else "Ne"
    return ""


# --- series()/ratio()/day()/event() resolution -----------------------------
#
# These four template design() helpers (panel-template-svg.mixin.js) draw a
# sparkline/bar chart, a gauge/bar fill, a weather forecast strip or a
# calendar entry. None of them ever produce a <text> node whose content is
# the literal bound value - a chart draws numbers as bar heights, forecast
# and calendar data come from a service call the plain v()-marker capture in
# panel-devices.mixin.js has no way to reach - so an automatic refresh used
# to leave all four frozen at whatever was true on the last manual send. The
# functions below are the backend's own read of the same data, mirroring
# their frontend counterparts (_templateSeries, _templatePercent,
# _templateForecastDay, _templateCalendarEntry) closely enough that an
# automatic refresh matches a manual send instead of guessing.

_WEEKDAY_ABBR_CS = ("PO", "ÚT", "ST", "ČT", "PÁ", "SO", "NE")
_MONTH_ABBR_CS = ("LED", "ÚNO", "BŘE", "DUB", "KVĚ", "ČVN", "ČVC", "SRP", "ZÁŘ", "ŘÍJ", "LIS", "PRO")
_MONTH_NAMES_GENITIVE_CS = (
    "ledna", "února", "března", "dubna", "května", "června",
    "července", "srpna", "září", "října", "listopadu", "prosince"
)
# The standard Czech civil name-day calendar, indexed [month - 1][day - 1].
# Days with no name day (state/religious holidays only, e.g. 1.1, 24.12) are
# "". Sourced from the public domain calendar data used by the WebChemistry/
# svatky project (github.com/WebChemistry/svatky), with holiday labels
# (Štědrý den, Den vítězství, ...) filtered out, keeping only person names.
_CZECH_NAME_DAYS: tuple[tuple[str, ...], ...] = (
    ("", "Karina", "Radmila", "Diana", "Dalimil", "", "Vilma", "Čestmír", "Vladan", "Břetislav", "Bohdana", "Pravoslav", "Edita", "Radovan", "Alice", "Ctirad", "Drahoslav", "Vladislav", "Doubravka", "Ilona", "Běla", "Slavomír", "Zdeněk", "Milena", "Miloš", "Zora", "Ingrid", "Otýlie", "Zdislava", "Robin", "Marika"),
    ("Hynek", "Nela", "Blažej", "Jarmila", "Dobromila", "Vanda", "Veronika", "Milada", "Apolena", "Mojmír", "Božena", "Slavěna", "Věnceslav", "Valentýn", "Jiřina", "Ljuba", "Miloslava", "Gizela", "Patrik", "Oldřich", "Lenka", "Petr", "Svatopluk", "Matěj", "Liliana", "Dorota", "Alexandr", "Lumír", "Horymír"),
    ("Bedřich", "Anežka", "Kamil", "Stela", "Kazimír", "Miroslav", "Tomáš", "Gabriela", "Františka", "Viktorie", "Anděla", "Řehoř", "Růžena", "Rút, Matylda", "Ida", "Elena, Herbert", "Vlastimil", "Eduard", "Josef", "Světlana", "Radek", "Leona", "Ivona", "Gabriel", "Marián", "Emanuel", "Dita", "Soňa", "Taťána", "Arnošt", "Kvido"),
    ("Hugo", "Erika", "Richard", "Ivana", "Miroslava", "Vendula", "Heřman, Hermína", "Ema", "Dušan", "Darja", "Izabela", "Julius", "Aleš", "Vincenc", "Anastázie", "Irena", "Rudolf", "Valérie", "Rostislav", "Marcela", "Alexandra", "Evženie", "Vojtěch", "Jiří", "Marek", "Oto", "Jaroslav", "Vlastislav", "Robert", "Blahoslav"),
    ("", "Zikmund", "Alexej", "Květoslav", "Klaudie", "Radoslav", "Stanislav", "", "Ctibor", "Blažena", "Svatava", "Pankrác", "Servác", "Bonifác", "Žofie", "Přemysl", "Aneta", "Nataša", "Ivo", "Zbyšek", "Monika", "Emil", "Vladimír", "Jana", "Viola", "Filip", "Valdemar", "Vilém", "Maxmilián", "Ferdinand", "Kamila"),
    ("Laura", "Jarmil", "Tamara", "Dalibor", "Dobroslav", "Norbert", "Iveta, Slavoj", "Medard", "Stanislav", "Gita", "Bruno", "Antonie", "Antonín", "Roland", "Vít", "Zbyněk", "Adolf", "Milan", "Leoš", "Květa", "Alois", "Pavla", "Zdeňka", "Jan", "Ivan", "Adriana", "Ladislav", "Lubomír", "Petr, Pavel", "Šárka"),
    ("Jaroslava", "Patricie", "Radomír", "Prokop", "", "", "Bohuslava", "Nora", "Drahoslava", "Libuše, Amálie", "Olga", "Bořek", "Markéta", "Karolína", "Jindřich", "Luboš", "Martina", "Drahomíra", "Čeněk", "Ilja", "Vítězslav", "Magdeléna", "Libor", "Kristýna", "Jakub", "Anna", "Věroslav", "Viktor", "Marta", "Bořivoj", "Ignác"),
    ("Oskar", "Gustav", "Miluše", "Dominik", "Kristián", "Oldřiška", "Lada", "Soběslav", "Roman", "Vavřinec", "Zuzana", "Klára", "Alena", "Alan", "Hana", "Jáchym", "Petra", "Helena", "Ludvík", "Bernard", "Johana", "Bohuslav", "Sandra", "Bartoloměj", "Radim", "Luděk", "Otakar", "Augustýn", "Evelína", "Vladěna", "Pavlína"),
    ("Linda, Samuel", "Adéla", "Bronislav", "Jindřiška", "Boris", "Boleslav", "Regína", "Mariana", "Daniela", "Irma", "Denisa", "Marie", "Lubor", "Radka", "Jolana", "Ludmila", "Naděžda", "Kryštof", "Zita", "Oleg", "Matouš", "Darina", "Berta", "Jaromír", "Zlata", "Andrea", "Jonáš", "Václav", "Michal", "Jeroným"),
    ("Igor", "Olívie", "Bohumil", "František", "Eliška", "Hanuš", "Justýna", "Věra", "Štefan, Sára", "Marina", "Andrej", "Marcel", "Renáta", "Agáta", "Tereza", "Havel", "Hedvika", "Lukáš", "Michaela", "Vendelín", "Brigita", "Sabina", "Teodor", "Nina", "Beáta", "Erik", "Šarlota, Zoe", "", "Silvie", "Tadeáš", "Štěpánka"),
    ("Felix", "", "Hubert", "Karel", "Miriam", "Liběna", "Saskie", "Bohumír", "Bohdan", "Evžen", "Martin", "Benedikt", "Tibor", "Sáva", "Leopold", "Otmar", "Mahulena", "Romana", "Alžběta", "Nikola", "Albert", "Cecílie", "Klement", "Emílie", "Kateřina", "Artur", "Xenie", "René", "Zina", "Ondřej"),
    ("Iva", "Blanka", "Svatoslav", "Barbora", "Jitka", "Mikuláš", "Ambrož, Benjamín", "Květoslava", "Vratislav", "Julie", "Dana", "Simona", "Lucie", "Lýdie", "Radana", "Albína", "Daniel", "Miloslav", "Ester", "Dagmar", "Natálie", "Šimon", "Vlasta", "Adam, Eva", "", "Štěpán", "Žaneta", "Bohumila", "Judita", "David", "Silvestr"),
)


def _czech_name_day(when: datetime) -> str:
    month_row = _CZECH_NAME_DAYS[when.month - 1]
    if when.day - 1 >= len(month_row):
        return ""
    return month_row[when.day - 1]


def _remove_diacritics(text: str) -> str:
    return "".join(
        c for c in unicodedata.normalize("NFD", str(text or ""))
        if unicodedata.category(c) != "Mn"
    ).lower()


def _resolve_internal_system_value(binding: dict[str, Any]) -> str | None:
    """Resolve system variables (time, date, interval, update_time) dynamically."""
    entity_id = str(binding.get("entity_id") or "")
    kind = str(binding.get("kind") or "")
    label = str(binding.get("label") or "")
    key = str(binding.get("key") or "")
    prefix = str(binding.get("value_prefix") or "")
    suffix = str(binding.get("value_suffix") or "")

    # A binding is never bound to a real entity if entity_id is empty or the
    # literal "internal:..." placeholder - anything with a "." is a genuine
    # domain.entity_id (sensor.foo, ...) and must always win over anything
    # below, including nameday: calendar.js's own setup notes used to tell
    # users to bind their own name-day-providing sensor here (there was no
    # working built-in default), so an existing real binding from before this
    # calendar existed must keep working exactly as configured.
    bound_to_real_entity = "." in entity_id

    is_internal = (
        entity_id.startswith("internal:")
        or (kind in ("time", "date", "clock", "datetime", "update_time", "interval", "nameday") and not bound_to_real_entity)
        or entity_id in ("sensor.time", "sensor.date", "sensor.date_time")
    )
    if not is_internal:
        return None

    normalized = _remove_diacritics(f"{entity_id} {kind} {label} {key}")
    now = _current_local_datetime()

    if "datum" in normalized or "date" in normalized:
        formatted = f"{now.day}. {_MONTH_NAMES_GENITIVE_CS[now.month - 1]}"
        return f"{prefix}{formatted}{suffix}"
    if kind == "nameday" or "svatek" in normalized or "jmenin" in normalized:
        # A handful of days (1.1, 24.12, ...) are state/religious holidays with
        # no name day at all - fall through to the binding's own fallback text
        # instead of showing a blank value on exactly those days.
        today_name = _czech_name_day(now)
        return f"{prefix}{today_name}{suffix}" if today_name else None
    if "interval" in normalized:
        next_hour = now + timedelta(hours=1)
        return f"{prefix}{now.strftime('%H:%M')}–{next_hour.strftime('%H:%M')}{suffix}"
    if (
        "cas" in normalized
        or "time" in normalized
        or "aktualizace" in normalized
        or "clock" in normalized
        or entity_id.startswith("internal:")
    ):
        return f"{prefix}{now.strftime('%H:%M')}{suffix}"
    return None


def _parse_iso_datetime(value: Any) -> datetime | None:
    try:
        return datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except (TypeError, ValueError):
        return None


def _power_watts(state: Any) -> float | None:
    """A power sensor's reading in watts, whatever unit it reports in."""
    number = _float_or_none(getattr(state, "state", None))
    if number is None:
        return None
    unit = str((getattr(state, "attributes", None) or {}).get("unit_of_measurement") or "W").strip().lower()
    return number * {"w": 1.0, "kw": 1000.0, "mw": 1_000_000.0, "gw": 1_000_000_000.0}.get(unit, 1.0)


def _ratio_percent(state: Any, divisor: float, source: str = "", full: float = 0.0) -> float:
    """Percent-fill for a ratio() gauge/bar - mirrors _templatePercent.

    `source` names how the entity becomes a fill. The default reads the state
    as a number. "thermostat" scales the room temperature between the
    thermostat's own min_temp and max_temp: a climate.* entity publishes it as
    the current_temperature attribute (its state is "heat"/"off"), a plain
    temperature sensor as its state, on the same 10-30 span the panel assumes.
    "power" reads a W/kW/MW sensor and fills against `full` watts - the
    numeric path below clamps the raw reading to 0-100, which is a full ring
    for any inverter output above 100 W. Mirrors _templateThermostat and
    _templatePercent in panel-devices.mixin.js.
    """
    if state is None:
        return 0.0
    if source == "thermostat":
        attributes = state.attributes or {}
        if str(getattr(state, "entity_id", "") or "").startswith("climate."):
            current = _float_or_none(attributes.get("current_temperature"))
        else:
            current = _float_or_none(state.state)
        if current is None:
            return 0.0
        low = _float_or_none(attributes.get("min_temp"))
        high = _float_or_none(attributes.get("max_temp"))
        low = 10.0 if low is None else low
        high = 30.0 if high is None else high
        if high - low <= 0:
            return 0.0
        return max(0.0, min(100.0, (current - low) / (high - low) * 100.0))
    if source == "power" and full > 0:
        watts = _power_watts(state)
        if watts is not None:
            return max(0.0, min(100.0, watts / full * 100.0))
    number = _float_or_none(state.state)
    if number is None:
        match = re.search(r"-?\d+(?:\.\d+)?", str(state.state))
        if not match:
            return 0.0
        number = float(match.group(0))
    clamped = max(0.0, min(100.0, number))
    return clamped / max(0.0001, divisor)


def _ratio_text(state: Any, source: str = "") -> str:
    """The "value unit" text a ratio() meter shows beside its fill.

    Formatted like a manual send's _templateDisplayValue - Czech decimal comma,
    no-break-space thousands - and, for a climate entity, the temperature
    rather than its "heat"/"off" mode.
    """
    if state is None:
        return ""
    value = state.state
    unit = str(state.attributes.get("unit_of_measurement") or "")
    if source == "thermostat" and str(getattr(state, "entity_id", "") or "").startswith("climate."):
        value = state.attributes.get("current_temperature")
        unit = str(state.attributes.get("temperature_unit") or "°C")
    if value is None or str(value).strip().lower() in {"unavailable", "unknown", ""}:
        return ""
    return f"{_format_czech_number(value)}{f' {unit}' if unit else ''}"


def _series_numbers(state: Any, max_points: int) -> list[float]:
    """A live number series straight from entity attributes - mirrors
    _templateSeries. No service call needed: every source it reads
    (a timestamp-keyed attribute dict, `.values`/`.prices`/`.data`/
    `.history`, or the bare state) is already on `state` in Python exactly
    as it is on the frontend's copy of the same entity."""
    if state is None:
        return []
    attributes = state.attributes or {}
    timestamp_prices = [
        (key, value)
        for key, value in attributes.items()
        if _parse_iso_datetime(key) is not None and _is_finite_number(value)
    ]
    if len(timestamp_prices) > 1:
        ordered = sorted(timestamp_prices, key=lambda item: item[0])
        return [float(value) for _key, value in ordered][-max_points:]
    for candidate in (
        attributes.get("today_prices"),
        attributes.get("today"),
        attributes.get("raw_today"),
        attributes.get("current_day"),
        attributes.get("values"),
        attributes.get("prices"),
        attributes.get("data"),
        attributes.get("history"),
        state.state,
    ):
        value: Any = candidate
        if isinstance(value, str):
            try:
                value = json.loads(value)
            except (TypeError, ValueError, json.JSONDecodeError):
                value = re.split(r"[;,\s]+", value.strip())
        if isinstance(value, dict):
            value = list(value.values())
        if not isinstance(value, list):
            continue
        numbers: list[float] = []
        for item in value:
            if isinstance(item, dict):
                item = item.get("value", item.get("price", item.get("state")))
            try:
                numbers.append(float(item))
            except (TypeError, ValueError):
                continue
        if len(numbers) > 1:
            return numbers[-max_points:]
    return []


def _is_finite_number(value: Any) -> bool:
    try:
        return math.isfinite(float(value))
    except (TypeError, ValueError):
        return False


def _radar_palette_for_sdk(config: dict) -> str | None:
    """Ink palette of the display a Meteoradar binding is rendered for (bw/bwr/bwry)."""
    try:
        from .palettes import send_palette

        return send_palette(int(config.get("sdk_type") or 0))
    except Exception:
        return None


_MISSING_WEATHER_LOGGED: set[str] = set()
_MISSING_CALENDAR_LOGGED: set[str] = set()


def _entity_is_missing(hass: Any, entity_id: str, logged: set[str], kind: str) -> bool:
    """True (and one INFO line per entity) when `entity_id` is not in the state machine.

    A binding can point at an entity that was renamed or removed. Calling a
    response service for it makes Home Assistant log a warning on every
    refresh, so the caller skips the call. The entity is forgotten again once
    it exists, so a later removal is announced once more.
    """
    states = getattr(hass, "states", None)
    if states is not None and states.get(entity_id) is None:
        if entity_id not in logged:
            logged.add(entity_id)
            _LOGGER.info("%s entity %s does not exist; its data is skipped.", kind, entity_id)
        return True
    logged.discard(entity_id)
    return False


async def _async_forecast_days(hass: HomeAssistant, entity_id: str, count: int) -> list[dict[str, str]]:
    """The next `count` forecast days - mirrors _templateForecastDay.

    Forecasts stopped being a state attribute in Home Assistant 2024.4; they
    only come from this service call now, which is why this needs the event
    loop (hass.async_add_executor_job cannot make service calls) and has to
    run before the synchronous PIL/SVG compositing step, the same way a
    camera binding's snapshot is fetched first.
    """
    if not entity_id:
        return []
    if _entity_is_missing(hass, entity_id, _MISSING_WEATHER_LOGGED, "Weather"):
        return []
    try:
        response = await hass.services.async_call(
            "weather", "get_forecasts", {"type": "daily"},
            target={"entity_id": entity_id}, blocking=True, return_response=True,
        )
    except Exception:
        return []
    forecast = (response or {}).get(entity_id, {}).get("forecast")
    if not isinstance(forecast, list):
        return []
    days: list[dict[str, str]] = []
    for entry in forecast[:count]:
        if not isinstance(entry, dict):
            days.append({"label": "", "condition": "", "value": ""})
            continue
        parsed = _parse_iso_datetime(entry.get("datetime"))
        label = _WEEKDAY_ABBR_CS[parsed.weekday()] if parsed else ""
        try:
            # Mirrors render.py's _temperature and the panel's own sample
            # cells; see the comment there.
            value = f"{round(float(entry.get('temperature')))}°C"
        except (TypeError, ValueError):
            value = ""
        days.append({"label": label, "condition": str(entry.get("condition") or ""), "value": value})
    return days

_WEATHER_TEXT_KINDS = {"temperature", "weather", "humidity", "wind_speed", "pressure"}
_BUILTIN_ATTRIBUTE_FOR_KIND = {
    "temperature": "temperature", "humidity": "humidity", "wind_speed": "wind_speed", "pressure": "pressure",
}


def _weather_entity_unavailable(hass: Any, entity_id: str) -> bool:
    """A weather.* entity that is missing from the state machine or reports unavailable/unknown."""
    states = getattr(hass, "states", None)
    state = states.get(entity_id) if states is not None else None
    return state is None or str(getattr(state, "state", "")).strip().lower() in ("unavailable", "unknown", "")


def _builtin_weather_applies(hass: Any, entity_id: Any) -> bool:
    """True when the built-in source stands in for this entity (priority 2, after a working entity)."""
    entity = str(entity_id or "").strip()
    if entity == weather_source.BUILTIN_ID:
        return True
    return entity.startswith("weather.") and _weather_entity_unavailable(hass, entity)


def _config_uses_builtin_weather(config: dict[str, Any]) -> bool:
    for binding in config.get("bindings", []) if isinstance(config.get("bindings"), list) else []:
        if not isinstance(binding, dict):
            continue
        if weather_source.uses_builtin(binding.get("entity_id")):
            return True
        slots = binding.get("slots") if isinstance(binding.get("slots"), dict) else {}
        if any(isinstance(cfg, dict) and weather_source.uses_builtin(cfg.get("entityId")) for cfg in slots.values()):
            return True
    return False


async def _async_builtin_forecast_days(hass: Any, entity_id: str, count: int) -> list[dict[str, str]]:
    """Forecast cells from the built-in source for a builtin binding or an unusable weather.* entity."""
    entity = str(entity_id or "").strip()
    # Called after the entity itself gave nothing (missing, unavailable or its service failed).
    if entity != weather_source.BUILTIN_ID and not entity.startswith("weather."):
        return []
    try:
        data = await weather_source.async_get_builtin_weather(hass)
    except asyncio.CancelledError:
        raise
    except Exception:
        return []
    return weather_source.forecast_days(data, count, _WEEKDAY_ABBR_CS)


def _widget_weather_entities(binding: dict[str, Any]) -> list[str]:
    """weather.* / builtin:weather entity ids bound to a widget's slots (at most a few)."""
    slots = binding.get("slots") if isinstance(binding.get("slots"), dict) else {}
    found: list[str] = []
    for cfg in list(slots.values())[:16]:
        entity = str(cfg.get("entityId") or "").strip() if isinstance(cfg, dict) else ""
        if (entity.startswith("weather.") or entity == weather_source.BUILTIN_ID) and entity not in found:
            found.append(entity)
    return found


def _forecast_value_usable(value: Any) -> bool:
    """True when `value` is a JSON list with at least one forecast day."""
    try:
        days = json.loads(str(value))
    except (TypeError, ValueError):
        return False
    return isinstance(days, list) and any(isinstance(day, dict) for day in days)


def _placeholder_forecast(binding: dict[str, Any]) -> str:
    """Neutral forecast cells (weekday names, "-") when no forecast was ever read."""
    try:
        count = max(1, min(7, int(binding.get("days") or 4)))
    except (TypeError, ValueError):
        count = 4
    today = _current_local_datetime()
    days = [
        {
            "label": _WEEKDAY_ABBR_CS[(today + timedelta(days=index + 1)).weekday()],
            "condition": "",
            "value": "-",
        }
        for index in range(count)
    ]
    return json.dumps(days, ensure_ascii=False, separators=(",", ":"))


def _float_or_none(value: Any) -> float | None:
    """A finite float, or None for anything that is not one."""
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    return number if math.isfinite(number) else None


def _resample_series(numbers: list[float], points: int) -> list[float]:
    """Port of _resampleSeries - evenly spaced buckets, each its own mean.

    A thermostat can report twice a minute or twice an hour; a curve drawn
    straight from the recorder's rows would show the sampling rate rather than
    the temperature.
    """
    if len(numbers) <= points:
        return numbers
    out: list[float] = []
    for index in range(points):
        start = (index * len(numbers)) // points
        end = max(start + 1, ((index + 1) * len(numbers)) // points)
        chunk = numbers[start:end]
        out.append(sum(chunk) / len(chunk))
    return out


async def _async_history_series(
    hass: HomeAssistant, entity_id: str, hours: int, points: int, daily: bool = False
) -> list[float] | None:
    """A recorded series for one entity - mirrors _templateHistorySeries.

    None, not [], when the recorder cannot answer: an entity excluded from
    history, or an installation without the recorder at all. The caller then
    keeps the curve the manual send drew rather than flattening the row.
    """
    if not entity_id:
        return None
    try:
        from homeassistant.components.recorder import get_instance, history
        from homeassistant.util import dt as dt_util
    except Exception:
        return None
    end = dt_util.utcnow()
    start = end - timedelta(hours=max(1, hours))
    # A climate entity keeps the room temperature in an attribute, so asking
    # for states without attributes would come back as a list of "heat".
    climate = entity_id.startswith("climate.")
    try:
        rows = await get_instance(hass).async_add_executor_job(
            lambda: history.state_changes_during_period(
                hass, start, end, entity_id,
                include_start_time_state=True,
                no_attributes=not climate,
            )
        )
    except Exception:
        return None
    if daily:
        # One value per local calendar day - the day's peak, which for a
        # counter that resets at midnight (water.js) is that day's total.
        # Mirrors the `daily` branch of _templateHistorySeries.
        peaks: dict[Any, float] = {}
        for item in (rows or {}).get(entity_id) or []:
            value = _float_or_none(getattr(item, "state", None))
            stamp = getattr(item, "last_updated", None)
            if value is None or stamp is None:
                continue
            day = dt_util.as_local(stamp).date()
            peaks[day] = max(peaks.get(day, value), value)
        week = [peaks[day] for day in sorted(peaks)][-max(2, points):]
        return week if len(week) >= 2 else None
    numbers: list[float] = []
    for item in (rows or {}).get(entity_id) or []:
        raw = (
            (getattr(item, "attributes", None) or {}).get("current_temperature")
            if climate
            else getattr(item, "state", None)
        )
        parsed = _float_or_none(raw)
        if parsed is not None:
            numbers.append(parsed)
    if len(numbers) < 2:
        return None
    return _resample_series(numbers, max(2, points))


async def _async_widget_history(hass: HomeAssistant, request: dict[str, Any]) -> list[float] | None:
    """The recorder series of a widget chart, aggregated exactly like the panel does
    (panel-widgets.mixin.js _widgetHistory; widget_data.history_buckets / history_grid
    are the twins of data.js). None when the recorder cannot answer."""
    try:
        from homeassistant.components.recorder import get_instance, history
        from homeassistant.util import dt as dt_util
    except Exception:
        return None
    entity_id = str(request.get("entity") or "")
    if not entity_id:
        return None
    attribute = str(request.get("attribute") or "")
    if not attribute and entity_id.startswith("climate."):
        attribute = "current_temperature"
    agg = str(request.get("agg") or "mean")
    end = dt_util.utcnow()
    start = end - timedelta(hours=max(1, int(request.get("hours") or 24)))
    zone = dt_util.as_local(end).tzinfo
    first_day = dt_util.as_local(end).date() - timedelta(days=6)

    def cell_start(day: int, hour: int) -> float:
        date = first_day + timedelta(days=day + hour // 24)
        return datetime(date.year, date.month, date.day, hour % 24, tzinfo=zone).timestamp()

    if agg == "grid":
        start = datetime(first_day.year, first_day.month, first_day.day, tzinfo=zone)
    try:
        rows = await get_instance(hass).async_add_executor_job(
            lambda: history.state_changes_during_period(
                hass, start, end, entity_id,
                include_start_time_state=True,
                no_attributes=not attribute,
            )
        )
    except Exception:
        return None
    samples: list[tuple[float, float]] = []
    for item in (rows or {}).get(entity_id) or []:
        raw = (
            (getattr(item, "attributes", None) or {}).get(attribute)
            if attribute
            else getattr(item, "state", None)
        )
        value = _float_or_none(raw)
        stamp = getattr(item, "last_updated", None)
        if value is not None and stamp is not None:
            samples.append((stamp.timestamp(), value))
    samples.sort(key=lambda sample: sample[0])
    if agg == "grid":
        return widget_data.history_grid(samples, end.timestamp(), cell_start)
    return widget_data.history_buckets(
        samples, start.timestamp(), end.timestamp(), int(request.get("points") or 24), agg,
        bool(request.get("daily")),
        lambda stamp: dt_util.as_local(datetime.fromtimestamp(stamp, tz=end.tzinfo)).date().toordinal(),
    )


def _departure_minutes(row: dict[str, Any]) -> int:
    """A departure's countdown, for merging two stops onto one board.

    transit.py always writes `minutes`; anything without it sorts last rather
    than to the top, where a missing value would push an unknown service ahead
    of every real one.
    """
    try:
        return int(row.get("minutes"))
    except (TypeError, ValueError):
        return 10 ** 6


async def _async_todo_items(hass: HomeAssistant, entity_id: str) -> list[dict[str, str]] | None:
    """Every item of a todo.* list - mirrors _templateTodoItems.

    A todo entity's own state is the number of items left; the items are not in
    its attributes at all, so this service call is the only way to read them,
    the same as calendar.get_events below.

    None, not [], when the list could not be read: an empty list is a real
    answer a shopping display should print ("vše odškrtnuto"), and a failed
    read is not - the caller keeps the last rendered rows for that one.
    """
    if not entity_id:
        return None
    try:
        response = await hass.services.async_call(
            "todo", "get_items", {},
            target={"entity_id": entity_id}, blocking=True, return_response=True,
        )
    except Exception:
        return None
    items = (response or {}).get(entity_id, {}).get("items")
    if not isinstance(items, list):
        return None
    return [
        {"summary": str(item.get("summary") or ""), "status": str(item.get("status") or "")}
        for item in items
        if isinstance(item, dict)
    ]


async def _async_calendar_events(hass: HomeAssistant, entity_id: str) -> list[dict[str, Any]] | None:
    """The events of the next 21 days of a calendar.* entity, or None if unreadable."""
    if not entity_id:
        return None
    if _entity_is_missing(hass, entity_id, _MISSING_CALENDAR_LOGGED, "Calendar"):
        return None
    try:
        response = await hass.services.async_call(
            "calendar", "get_events", {"duration": {"days": 21}},
            target={"entity_id": entity_id}, blocking=True, return_response=True,
        )
    except Exception:
        return None
    events = (response or {}).get(entity_id, {}).get("events")
    if not isinstance(events, list):
        return None
    return [event for event in events if isinstance(event, dict)]


_WEEKDAY_SHORT_LOWER_CS = ("po", "út", "st", "čt", "pá", "so", "ne")


def _waste_calendar_value(events: list[dict[str, Any]], label: str) -> str:
    """waste.js's slot value off a calendar of collection days - mirrors
    _templateWasteCalendarValue. "První svoz"/"Druhý svoz" are the next two
    events as how far away they are, "Termíny svozu" the date of the one after."""
    dates = []
    for event in events:
        start = _parse_iso_datetime(event.get("start"))
        if start is not None:
            dates.append(start.date())
    if not dates:
        return "–"
    normalized = _remove_diacritics(label)
    if "termin" in normalized:
        date = dates[min(2, len(dates) - 1)]
        return f"{_WEEKDAY_SHORT_LOWER_CS[date.weekday()]} {date.day}. {date.month}."
    index = 1 if "druh" in normalized else 0
    if index >= len(dates):
        return "–"
    days = (dates[index] - _current_local_datetime().date()).days
    if days <= 0:
        return "DNES"
    if days == 1:
        return "ZÍTRA"
    return f"za {days} {'dny' if days < 5 else 'dní'}"


async def _async_calendar_entry(hass: HomeAssistant, entity_id: str, index: int) -> dict[str, str]:
    """The event `index` positions into the next 21 days - mirrors _templateCalendarEntry."""
    if not entity_id:
        return {}
    if _entity_is_missing(hass, entity_id, _MISSING_CALENDAR_LOGGED, "Calendar"):
        return {}
    try:
        response = await hass.services.async_call(
            "calendar", "get_events", {"duration": {"days": 21}},
            target={"entity_id": entity_id}, blocking=True, return_response=True,
        )
    except Exception:
        return {}
    events = (response or {}).get(entity_id, {}).get("events")
    if not isinstance(events, list) or index >= len(events):
        return {}
    event = events[index]
    if not isinstance(event, dict):
        return {}
    title = str(event.get("summary") or "")
    start_raw = str(event.get("start") or "")
    start = _parse_iso_datetime(start_raw)
    if start is None:
        return {"day": "", "month": "", "title": title, "detail": ""}
    all_day = "T" not in start_raw
    detail_time = "celý den" if all_day else start.strftime("%H:%M")
    location = str(event.get("location") or "")
    return {
        "day": str(start.day),
        "month": _MONTH_ABBR_CS[start.month - 1],
        "title": title,
        "detail": " · ".join(part for part in (detail_time, location) if part),
    }


def _next_clock_aligned_time(interval: int, now: float | None = None) -> float:
    """Calculate the next wall-clock aligned timestamp for an interval in seconds."""
    if now is None:
        now = time.time()
    if interval <= 0:
        return now
    next_time = (int(now) // interval + 1) * interval
    if next_time - now < 1.0:
        next_time += interval
    return float(next_time)


class EntityAutoUpdateManager:
    """Keep every display's design current: on-demand when a bound entity's
    state changes, and periodically on the interval chosen in its settings.

    The two triggers cover different gaps. A bound entity changing state
    (_handle_state_change) refreshes as soon as new data exists, but a camera
    binding (the Meteoradar map) has no HA entity whose *state* ever changes
    when a fresh frame appears, and even an ordinary sensor-bound display
    should still redraw periodically as insurance against a missed event or
    e-ink ghosting. _handle_refresh_tick is what covers both: every configured
    display is checked on REFRESH_TICK_SECONDS and re-queued once its own
    refresh_interval_seconds has actually elapsed - the same interval the
    settings dropdown lets a user pick, which used to only throttle
    state-change refreshes rather than drive one on its own.
    """

    def __init__(self, hass: HomeAssistant) -> None:
        self.hass = hass
        self._store = Store(hass, STORE_VERSION, STORE_KEY)
        self._configs: dict[str, dict[str, Any]] = {}
        self._unsubscribe = None
        self._timers: dict[str, Any] = {}
        self._interval_timers: dict[str, Any] = {}
        self._refresh_tasks: dict[str, Any] = {}
        self._pending_refreshes: set[str] = set()
        self._last_refresh_at_dict: dict[str, float] = {}
        self._last_refresh_wall_time_dict: dict[str, float] = {}
        self._next_scheduled_wall_time_dict: dict[str, float] = {}
        self._chart_series: dict[str, list[float]] = {}
        self._gateway_route_cache: dict[str, list[dict[str, Any]]] = {}
        self._gateway_route_cache_at = 0.0
        self._gateway_route_lock = asyncio.Lock()
        self._force_full_refresh: set[str] = set()
        self._initialized = False
        self._refresh_tick_unsubscribe = None

    def _publish_diagnostic_state(
        self, key: str, state: str, attributes: dict[str, Any] | None = None
    ) -> None:
        """Record which stage of the automatic-refresh chain last ran, and when.

        Read by the "Automatické zápisy" diagnostic device's sensors
        (sensor.py). Stored on the manager rather than written straight to
        hass.states so the values are backed by real registry entities that
        survive a restart and can be graphed/alerted on like any other sensor.

        A genuine incident motivated this: automatic writes went completely
        silent for every display with no queue job and no logged exception
        anywhere, and there was no way to tell which link in the chain
        (periodic tick -> per-display schedule -> render -> transfer) had
        stopped without exporting a queue log and reading it by hand.
        """
        diagnostics = self.__dict__.setdefault("_diagnostics", {})
        diagnostics[key] = {
            "state": state,
            "attributes": dict(attributes or {}),
            "at": time.time(),
        }

    @property
    def diagnostics(self) -> dict[str, dict[str, Any]]:
        """Latest recorded stage of the automatic-refresh chain, for sensor.py."""
        return self.__dict__.setdefault("_diagnostics", {})

    def scheduler_overview(self) -> dict[str, Any]:
        """Live scheduler bookkeeping, for the diagnostic sensors to expose."""
        configs = getattr(self, "_configs", {}) or {}
        displays = []
        for address, config in configs.items():
            try:
                displays.append({
                    "address": address,
                    "enabled": self._automation_enabled(config),
                    "trigger_mode": self._refresh_trigger_mode(config),
                    "interval_seconds": self._refresh_interval(config),
                    "next_scheduled": self._next_scheduled_wall_time.get(address),
                })
            except Exception:
                continue
        return {
            "configured_displays": len(configs),
            "armed_interval_timers": len(getattr(self, "_interval_timers", {}) or {}),
            "pending_refreshes": len(getattr(self, "_pending_refreshes", ()) or ()),
            "running_refresh_tasks": len(getattr(self, "_refresh_tasks", {}) or {}),
            "initialized": bool(getattr(self, "_initialized", False)),
            "tick_listener_active": getattr(self, "_refresh_tick_unsubscribe", None) is not None,
            "displays": displays,
        }

    @property
    def _last_refresh_at(self) -> dict[str, float]:
        if not hasattr(self, "_last_refresh_at_dict"):
            self._last_refresh_at_dict = {}
        return self._last_refresh_at_dict

    @_last_refresh_at.setter
    def _last_refresh_at(self, value: dict[str, float]) -> None:
        self._last_refresh_at_dict = value

    @property
    def _last_refresh_wall_time(self) -> dict[str, float]:
        if not hasattr(self, "_last_refresh_wall_time_dict"):
            self._last_refresh_wall_time_dict = {}
        return self._last_refresh_wall_time_dict

    @_last_refresh_wall_time.setter
    def _last_refresh_wall_time(self, value: dict[str, float]) -> None:
        self._last_refresh_wall_time_dict = value

    @property
    def _next_scheduled_wall_time(self) -> dict[str, float]:
        if not hasattr(self, "_next_scheduled_wall_time_dict"):
            self._next_scheduled_wall_time_dict = {}
        return self._next_scheduled_wall_time_dict

    @_next_scheduled_wall_time.setter
    def _next_scheduled_wall_time(self, value: dict[str, float]) -> None:
        self._next_scheduled_wall_time_dict = value

    async def async_initialize(self) -> None:
        if self._initialized:
            return
        stored = await self._store.async_load() or {}
        configs = stored.get("configs") if isinstance(stored, dict) else {}
        self._configs = {
            str(address).upper(): dict(config)
            for address, config in (configs or {}).items()
            if isinstance(config, dict)
            and (config.get("bindings") or config.get("image_cycle"))
        }
        self._initialized = True
        self._refresh_listener()
        initialized_at = time.monotonic()
        initialized_wall = time.time()
        for address, config in self._configs.items():
            if self._automation_enabled(config):
                self._last_refresh_at.setdefault(address, initialized_at)
                self._last_refresh_wall_time.setdefault(address, initialized_wall)
            self._sync_interval_timer(address)
        if self._refresh_tick_unsubscribe is None:
            self._refresh_tick_unsubscribe = async_track_time_interval(
                self.hass,
                self._handle_refresh_tick,
                timedelta(seconds=REFRESH_TICK_SECONDS),
            )

    async def async_stop(self) -> None:
        """Cancel all timers, listeners, and pending tasks on integration unload."""
        if self._unsubscribe is not None:
            self._unsubscribe()
            self._unsubscribe = None
        if self._refresh_tick_unsubscribe is not None:
            self._refresh_tick_unsubscribe()
            self._refresh_tick_unsubscribe = None
        for timer in list(self._timers.values()):
            try:
                timer()
            except Exception:
                pass
        self._timers.clear()
        # Bound once and reused: `getattr(self, "_interval_timers", {}).clear()`
        # cleared a throwaway dict whenever the attribute was missing, so the
        # cancel loop above ran and the timers stayed in the map afterwards.
        interval_timers = getattr(self, "_interval_timers", None)
        if isinstance(interval_timers, dict):
            for timer in list(interval_timers.values()):
                try:
                    timer()
                except Exception:
                    pass
            interval_timers.clear()
        for task in list(self._refresh_tasks.values()):
            if not task.done():
                task.cancel()
        self._refresh_tasks.clear()
        self._pending_refreshes.clear()
        for address in list(self.__dict__.get("_unsent_timers", {})):
            self._cancel_unsent_timer(address)
        self.__dict__.get("_unsent_retries", {}).clear()
        # Cleared alongside _last_refresh_at, which they shadow: leaving them
        # behind kept per-display schedule state for displays this manager no
        # longer has a config for.
        self._last_refresh_wall_time.clear()
        self._next_scheduled_wall_time.clear()
        self._last_refresh_at.clear()
        self._initialized = False

    @callback
    def _handle_refresh_tick(self, _now: Any) -> None:
        now_wall = time.time()
        now_mono = time.monotonic()
        self._publish_diagnostic_state("heartbeat", _current_local_datetime().isoformat())
        # This sweep is the fallback that is supposed to catch and repair any
        # single display whose own dedicated timer chain (_sync_interval_timer)
        # broke - so one address raising here must never be allowed to abort
        # the loop before it reaches every address after it. An unguarded
        # exception on one bad config used to do exactly that: it silently
        # wedged automatic refresh for every display listed after the broken
        # one, every single tick, forever, with nothing about it logged.
        for address, config in list(self._configs.items()):
            try:
                if self._effective_refresh_trigger_mode(config) == "change_only":
                    continue
                if not self._automation_enabled(config):
                    continue
                interval = self._refresh_interval(config)
                last_mono = self._last_refresh_at.get(address)
                if last_mono is None:
                    self._schedule_refresh(address)
                    self._sync_interval_timer(address)
                    continue
                overdue_mono = now_mono - last_mono
                next_wall = self._next_scheduled_wall_time.get(address, 0.0)
                if (next_wall > 0 and now_wall >= next_wall) or overdue_mono >= interval:
                    if overdue_mono >= interval * 2:
                        _LOGGER.warning(
                            "[%s] Automatic refresh is %.0fs overdue (interval %ds) - "
                            "the periodic fallback tick just caught it now.",
                            address, overdue_mono, interval,
                        )
                    self._schedule_refresh(address)
                    self._sync_interval_timer(address)
            except Exception:
                _LOGGER.exception(
                    "[%s] Periodic refresh fallback tick failed for this display; "
                    "continuing with the rest of the fleet.",
                    address,
                )

    @staticmethod
    def _refresh_interval(config: dict[str, Any]) -> int:
        try:
            interval = int(config.get("refresh_interval_seconds") or DEFAULT_REFRESH_INTERVAL_SECONDS)
        except (TypeError, ValueError):
            interval = DEFAULT_REFRESH_INTERVAL_SECONDS
        return max(MIN_REFRESH_INTERVAL_SECONDS, min(MAX_REFRESH_INTERVAL_SECONDS, interval))

    @staticmethod
    def _refresh_trigger_mode(config: dict[str, Any]) -> str:
        mode = str(config.get("refresh_trigger_mode") or DEFAULT_REFRESH_TRIGGER_MODE)
        return mode if mode in VALID_REFRESH_TRIGGER_MODES else DEFAULT_REFRESH_TRIGGER_MODE

    @staticmethod
    def _effective_refresh_trigger_mode(config: dict[str, Any]) -> str:
        """The mode that drives scheduling.

        The built-in weather has no entity whose change could be watched, so a display that uses it
        and was set to "change_only" would never refresh. It is refreshed by time instead ("both").
        The stored setting is not touched.
        """
        mode = EntityAutoUpdateManager._refresh_trigger_mode(config)
        if mode == "change_only" and _config_uses_builtin_weather(config):
            return "both"
        return mode

    @staticmethod
    def _automation_enabled(config: dict[str, Any]) -> bool:
        """Treat legacy configurations without the flag as active."""
        return config.get("enabled") is not False

    @staticmethod
    def _always_send(config: dict[str, Any]) -> bool:
        """Whether to write even when the new image is identical to the old one.

        **On by default.** Skipping an unchanged image saves battery and
        avoids a pointless e-ink flash, and that was the original default -
        but in practice it made a working automation indistinguishable from a
        broken one: the very first automatic write would land (its content
        differed from the manually uploaded design), every later render came
        out byte-identical, and the display then silently never wrote again.
        Users reasonably read "the timer ran out and nothing was sent" as a
        bug, and no amount of logging changes that a scheduled write they
        asked for did not happen.

        So the guarantee wins over the optimisation: an interval that elapses
        now always produces a real write. Turn it off per display to get the
        battery-saving behaviour back on a design that does change on its own.
        """
        return config.get("always_send") is not False

    def _sync_interval_timer(self, address: str) -> None:
        """Arm one exact per-display interval aligned to HA internal clock."""
        timers = getattr(self, "_interval_timers", None)
        if timers is None:
            timers = self._interval_timers = {}
        cancel = timers.pop(address, None)
        if callable(cancel):
            cancel()
        config = self._configs.get(address)
        if (
            not config
            or not self._automation_enabled(config)
            or self._effective_refresh_trigger_mode(config) == "change_only"
            or getattr(self, "hass", None) is None
        ):
            self._next_scheduled_wall_time.pop(address, None)
            return
        interval = self._refresh_interval(config)
        now_wall = time.time()
        next_wall = _next_clock_aligned_time(interval, now_wall)
        self._next_scheduled_wall_time[address] = next_wall
        delay = max(0.5, next_wall - now_wall)

        @callback
        def _run(_now: Any) -> None:
            timers.pop(address, None)
            config = self._configs.get(address)
            if not config or not self._automation_enabled(config):
                return
            # This per-display chain only survives as long as every link
            # re-arms the next one. An exception here used to end the chain
            # for this address forever - silently, since a callback exception
            # escaping to the event loop is not logged under this integration's
            # own logger - leaving it to be caught (if at all) by the 30s
            # fallback sweep in _handle_refresh_tick. Re-arm unconditionally so
            # a single failed attempt costs one missed refresh, not all of them.
            try:
                self._schedule_refresh(address)
            except Exception:
                _LOGGER.exception(
                    "[%s] Failed to schedule the clock-aligned automatic refresh.",
                    address,
                )
            try:
                self._sync_interval_timer(address)
            except Exception:
                _LOGGER.exception(
                    "[%s] Failed to re-arm the next clock-aligned automatic refresh; "
                    "the periodic fallback sweep should still catch it.",
                    address,
                )

        timers[address] = async_call_later(self.hass, delay, _run)

    async def async_set_config(self, address: str, config: dict[str, Any] | None) -> None:
        await self.async_initialize()
        normalized = address.upper()
        self._configs.pop(normalized, None)
        self._last_refresh_at.pop(normalized, None)
        self._pending_refreshes.discard(normalized)
        # Missed writes of the previous design are no longer worth retrying.
        self.__dict__.get("_unsent_retries", {}).pop(normalized, None)
        self._cancel_unsent_timer(normalized)
        # Prune cached chart series for this address to avoid memory leaks
        chart_series = getattr(self, "_chart_series", None)
        if isinstance(chart_series, dict):
            for key in list(chart_series):
                if key.startswith(f"{normalized}:"):
                    chart_series.pop(key, None)

        cancel_timer = self._timers.pop(normalized, None)
        if cancel_timer:
            cancel_timer()
        refresh_task = getattr(self, "_refresh_tasks", {}).get(normalized)
        if refresh_task is not None and refresh_task.done():
            self._refresh_tasks.pop(normalized, None)
        # A refresh task may already be inside a physical BLE/gateway write.
        # Cancelling it here used to cut a gateway transfer mid-block, release
        # TransferQueue's resource lock and leave the ESP32 itself busy. Every
        # job that had waited behind it then reached the gateway at once and
        # failed with gateway_busy. Clearing _pending_refreshes above is enough
        # to stop another loop iteration; an in-flight write must finish. The
        # manual upload that changed this config is already serialised by the
        # queue's device/resource locks and safely runs next.
        if (
            isinstance(config, dict)
            and (config.get("bindings") or config.get("image_cycle"))
        ):
            updated = dict(config)
            updated["enabled"] = self._automation_enabled(updated)
            updated["refresh_interval_seconds"] = self._refresh_interval(updated)
            updated["refresh_trigger_mode"] = self._refresh_trigger_mode(updated)
            self._configs[normalized] = updated
            # The transfer that activates this config has just written the
            # current frame. Start its interval from that confirmed write,
            # instead of treating a missing timestamp as immediately overdue.
            if updated["enabled"]:
                self._last_refresh_at[normalized] = time.monotonic()
                self._last_refresh_wall_time[normalized] = time.time()
        await self._store.async_save({"configs": self._configs})
        self._refresh_listener()
        self._sync_interval_timer(normalized)

    async def async_clear_config_if_matches(
        self,
        address: str,
        config: dict[str, Any] | None,
    ) -> None:
        """Clear a failed upload's automation without deleting a newer design."""
        if not isinstance(config, dict):
            return
        await self.async_initialize()
        normalized = address.upper()
        expected = dict(config)
        expected["enabled"] = True
        expected["refresh_interval_seconds"] = self._refresh_interval(expected)
        expected["refresh_trigger_mode"] = self._refresh_trigger_mode(expected)
        if self._configs.get(normalized) == expected:
            await self.async_set_config(normalized, None)

    async def async_set_refresh_interval(self, address: str, seconds: Any) -> None:
        """Update the safety interval without requiring another display upload."""
        await self.async_initialize()
        normalized = address.upper()
        config = self._configs.get(normalized)
        if not config:
            return
        interval = self._refresh_interval({"refresh_interval_seconds": seconds})
        if self._refresh_interval(config) == interval:
            return
        updated = dict(config)
        updated["refresh_interval_seconds"] = interval
        self._configs[normalized] = updated
        await self._store.async_save({"configs": self._configs})
        self._sync_interval_timer(normalized)

    async def async_list_configs(self) -> list[dict[str, Any]]:
        """Return lightweight metadata for the automation management UI.

        Stored configurations also contain base64 images and full SVG documents.
        Those can be several hundred kilobytes per display and must not be sent
        merely to render the overview page.
        """
        await self.async_initialize()
        result: list[dict[str, Any]] = []
        for address, config in sorted(self._configs.items()):
            entity_ids: set[str] = set()
            bindings = config.get("bindings")
            if isinstance(bindings, list):
                for binding in bindings:
                    if isinstance(binding, dict):
                        entity_ids.update(
                            entity_id
                            for entity_id, _attribute in _binding_sources(binding)
                            if entity_id
                        )
            interval = self._refresh_interval(config)
            now_wall = time.time()
            next_wall = self._next_scheduled_wall_time.get(address) or _next_clock_aligned_time(interval, now_wall)
            remaining_seconds = max(0, int(round(next_wall - now_wall)))
            last_wall = self._last_refresh_wall_time.get(address, 0.0)
            if not last_wall:
                last_wall = next_wall - interval
            result.append(
                {
                    "address": address,
                    "enabled": self._automation_enabled(config),
                    "refresh_interval_seconds": interval,
                    "refresh_trigger_mode": self._refresh_trigger_mode(config),
                    "always_send": self._always_send(config),
                    "last_refresh_time": round(last_wall, 1),
                    "next_refresh_time": round(next_wall, 1),
                    "remaining_seconds": remaining_seconds,
                    "binding_count": len(bindings) if isinstance(bindings, list) else 0,
                    "image_cycle_count": len(config.get("image_cycle", []))
                    if isinstance(config.get("image_cycle"), list)
                    else 0,
                    "entity_ids": sorted(entity_ids),
                    "template_ids": [
                        str(template_id)
                        for template_id in config.get("template_ids", [])
                        if template_id
                    ] if isinstance(config.get("template_ids"), list) else [],
                    "route_type": str(config.get("route_type") or "local"),
                    "gateway_id": str(config.get("gateway_id") or ""),
                    "transport_name": str(config.get("transport_name") or ""),
                }
            )
        return result

    async def async_set_refresh_trigger_mode(self, address: str, mode: Any) -> None:
        """Update what triggers a refresh (change, interval, or both) in place."""
        await self.async_initialize()
        normalized = address.upper()
        config = self._configs.get(normalized)
        if not config:
            return
        resolved = self._refresh_trigger_mode({"refresh_trigger_mode": mode})
        if self._refresh_trigger_mode(config) == resolved:
            return
        updated = dict(config)
        updated["refresh_trigger_mode"] = resolved
        self._configs[normalized] = updated
        await self._store.async_save({"configs": self._configs})
        # The periodic tick re-checks each config's mode on every tick, so
        # nothing extra is needed for "change_only". Switching into or out of
        # "interval_only" does need this: it changes which entities this
        # display's bindings should ever be able to trigger a refresh through.
        self._refresh_listener()
        self._sync_interval_timer(normalized)

    async def async_set_always_send(self, address: str, always_send: Any) -> None:
        """Toggle writing even when the rendered image has not changed."""
        await self.async_initialize()
        normalized = address.upper()
        config = self._configs.get(normalized)
        if not config:
            return
        resolved = bool(always_send)
        if self._always_send(config) == resolved:
            return
        updated = dict(config)
        updated["always_send"] = resolved
        self._configs[normalized] = updated
        await self._store.async_save({"configs": self._configs})

    async def async_set_enabled(self, address: str, enabled: Any) -> None:
        """Pause or resume a stored automatic display update in place."""
        await self.async_initialize()
        normalized = address.upper()
        config = self._configs.get(normalized)
        if not config:
            return
        resolved = bool(enabled)
        if self._automation_enabled(config) == resolved:
            return
        updated = dict(config)
        updated["enabled"] = resolved
        self._configs[normalized] = updated
        if resolved:
            # A resumed automation starts a fresh interval instead of firing an
            # overdue write immediately after the user switches it on.
            self._last_refresh_at[normalized] = time.monotonic()
            self._last_refresh_wall_time[normalized] = time.time()
        else:
            self._last_refresh_at.pop(normalized, None)
            self._last_refresh_wall_time.pop(normalized, None)
            self._pending_refreshes.discard(normalized)
            cancel_timer = self._timers.pop(normalized, None)
            if callable(cancel_timer):
                cancel_timer()
        await self._store.async_save({"configs": self._configs})
        self._refresh_listener()
        self._sync_interval_timer(normalized)

    async def async_set_gateway_preference(
        self,
        address: str,
        gateway_id: str,
        transport_name: str = "",
    ) -> None:
        """Apply a persisted manual/automatic gateway choice to active automation."""
        await self.async_initialize()
        normalized = address.upper()
        config = self._configs.get(normalized)
        if not config:
            return
        updated = dict(config)
        if gateway_id == LOCAL_ROUTE_ID:
            # Zamčeno na adaptéru Home Assistantu - žádná gateway se nehledá.
            updated["gateway_selection"] = "manual"
            updated["manual_gateway_id"] = LOCAL_ROUTE_ID
            updated["route_type"] = "local"
            updated["gateway_id"] = ""
            updated["transport_name"] = transport_name or "Home Assistant Bluetooth"
        elif gateway_id:
            updated["gateway_selection"] = "manual"
            updated["manual_gateway_id"] = gateway_id
            updated["route_type"] = "gateway"
            updated["gateway_id"] = gateway_id
            updated["transport_name"] = transport_name or "DRATEK eInk gateway"
        else:
            updated["gateway_selection"] = "auto"
            updated.pop("manual_gateway_id", None)
        self._configs[normalized] = updated
        self._gateway_route_cache_at = 0.0
        await self._store.async_save({"configs": self._configs})

    async def async_remove_image_cycle_asset(self, address: str, image_id: str) -> None:
        """Remove a deleted gallery asset from the persisted automatic cycle."""
        await self.async_initialize()
        normalized = address.upper()
        config = self._configs.get(normalized)
        if not config:
            return
        ids = [str(value) for value in config.get("image_cycle_ids", [])]
        if image_id not in ids:
            return
        images = list(config.get("image_cycle", []))
        kept = [index for index, value in enumerate(ids) if value != image_id]
        updated = dict(config)
        updated["image_cycle_ids"] = [ids[index] for index in kept]
        updated["image_cycle"] = [images[index] for index in kept if index < len(images)]
        if not updated["image_cycle"] and not updated.get("bindings"):
            self._configs.pop(normalized, None)
            self._last_refresh_at.pop(normalized, None)
        else:
            self._configs[normalized] = updated
        await self._store.async_save({"configs": self._configs})
        self._refresh_listener()
        self._sync_interval_timer(normalized)

    async def async_custom_element_changed(
        self,
        element: dict[str, Any],
        affected_object_ids: dict[str, set[str]],
    ) -> list[str]:
        """Do not schedule display writes when a reusable element is edited."""
        await self.async_initialize()
        return []

    def _refresh_listener(self) -> None:
        if self._unsubscribe:
            self._unsubscribe()
            self._unsubscribe = None
        entity_ids = sorted({
            entity_id
            for config in self._configs.values()
            if self._refresh_trigger_mode(config) != "interval_only"
            if self._automation_enabled(config)
            for binding in config.get("bindings", [])
            if isinstance(binding, dict)
            for entity_id, _attribute in _binding_sources(binding)
        })
        if entity_ids:
            self._unsubscribe = async_track_state_change_event(
                self.hass, entity_ids, self._handle_state_change
            )

    @staticmethod
    def _condition_matches(value: Any, operator: str, target: str) -> bool:
        normalized = str(value).strip().lower()
        expected = str(target).strip().lower()
        if operator == "is_on":
            return normalized in {"on", "true", "1", "open", "home", "active", "heat", "heating", "playing", "unlocked"}
        if operator == "is_off":
            return normalized in {"off", "false", "0", "closed", "not_home", "idle", "unavailable", "unknown", "locked"}
        if operator == "contains":
            return expected in normalized
        if operator == "time_between":
            match = re.search(r"(?:^|[T\s])(\d{1,2}):(\d{2})(?::\d{2})?", str(value))
            parts = str(target).split("|", 1)
            if match is None or len(parts) != 2:
                return False

            def minutes(raw: str) -> int | None:
                parsed = re.fullmatch(r"\s*(\d{1,2}):(\d{2})\s*", raw)
                if parsed is None:
                    return None
                hour, minute = int(parsed.group(1)), int(parsed.group(2))
                return hour * 60 + minute if 0 <= hour <= 23 and 0 <= minute <= 59 else None

            current = int(match.group(1)) * 60 + int(match.group(2))
            start, end = minutes(parts[0]), minutes(parts[1])
            if start is None or end is None or start == end:
                return False
            return start <= current < end if start < end else current >= start or current < end
        if operator in {"greater", "greater_equal", "less", "less_equal"}:
            try:
                current_number = float(value)
                target_number = float(target)
            except (TypeError, ValueError):
                return False
            return {
                "greater": current_number > target_number,
                "greater_equal": current_number >= target_number,
                "less": current_number < target_number,
                "less_equal": current_number <= target_number,
            }[operator]
        equal = normalized == expected
        return not equal if operator == "not_equals" else equal

    @staticmethod
    def _state_value(state: Any, binding: dict[str, Any]) -> str:
        fallback = str(binding.get("fallback", ""))
        prefix = str(binding.get("value_prefix") or "")
        suffix = str(binding.get("value_suffix") or "")

        internal_val = _resolve_internal_system_value(binding)
        if internal_val is not None:
            return internal_val

        if state is None:
            return fallback

        entity_id = str(binding.get("entity_id") or "")
        attribute = str(binding.get("entity_attribute") or "")
        kind = str(binding.get("kind") or "")
        label = str(binding.get("label") or "")
        domain = entity_id.split(".", 1)[0] if "." in entity_id else ""

        # A waste calendar's own state is "on"/"off" - never what this slot
        # prints. The dates come from its events (see _waste_calendar_value);
        # until those are read the slot keeps what the manual send drew.
        if domain == "calendar" and kind in ("waste", "nameday") and not attribute:
            return fallback

        value = state.attributes.get(attribute) if attribute else state.state

        # Handle climate entities specifically when attribute is not explicitly provided
        if domain == "climate" and not attribute:
            normalized_meta = _remove_diacritics(f"{kind} {label} {entity_id}")
            if "vykon" in normalized_meta or kind == "hvac_action":
                action = str(state.attributes.get("hvac_action") or state.state or "").lower()
                action_text = {
                    "heating": "Topí", "idle": "Klid", "off": "Vypnuto",
                    "cooling": "Chladí", "drying": "Vysouší", "fan": "Ventilace"
                }.get(action, fallback)
                return f"{prefix}{action_text}{suffix}"
            if kind == "temperature" or "teplot" in normalized_meta or not attribute:
                if "cil" in normalized_meta:
                    value = state.attributes.get("temperature")
                else:
                    value = state.attributes.get("current_temperature")
                    if value is None:
                        value = state.attributes.get("temperature")
                unit = str(state.attributes.get("temperature_unit") or "°C")
                if value is not None and value != "" and str(value).lower() not in {"unavailable", "unknown"}:
                    return f"{prefix}{_format_czech_number(value)} {unit}{suffix}"

        # Handle weather entity temperature
        if domain == "weather" and (attribute == "temperature" or kind == "temperature" or "teplot" in _remove_diacritics(f"{kind} {label}")):
            value = state.attributes.get("temperature") if attribute == "temperature" else (state.attributes.get("temperature") or value)
            unit = str(state.attributes.get("temperature_unit") or state.attributes.get("unit_of_measurement") or "°C")
            if value is not None and value != "" and str(value).lower() not in {"unavailable", "unknown"}:
                return f"{prefix}{_format_czech_number(value)} {unit}{suffix}"

        # weather.js's detail strip (humidity/wind/pressure) reads these off
        # the same weather.* entity as temperature/condition above - none of
        # them are the entity's own `state` (that stays the condition word),
        # so each needs its own attribute read the way temperature does.
        if domain == "weather" and kind == "humidity":
            value = state.attributes.get("humidity")
            if value is not None and value != "" and str(value).lower() not in {"unavailable", "unknown"}:
                return f"{prefix}{_format_czech_number(value)} %{suffix}"
        if domain == "weather" and kind == "wind_speed":
            value = state.attributes.get("wind_speed")
            unit = str(state.attributes.get("wind_speed_unit") or "km/h")
            if value is not None and value != "" and str(value).lower() not in {"unavailable", "unknown"}:
                return f"{prefix}{_format_czech_number(value)} {unit}{suffix}"
        if domain == "weather" and kind == "pressure":
            value = state.attributes.get("pressure")
            unit = str(state.attributes.get("pressure_unit") or "hPa")
            if value is not None and value != "" and str(value).lower() not in {"unavailable", "unknown"}:
                return f"{prefix}{_format_czech_number(value)} {unit}{suffix}"

        if value is None or str(value).strip().lower() in {"unavailable", "unknown"}:
            return fallback

        rules = binding.get("condition_rules")
        if isinstance(rules, list) and rules:
            for rule in rules:
                if isinstance(rule, dict) and EntityAutoUpdateManager._condition_matches(value, str(rule.get("operator") or "equals"), str(rule.get("value") or "")):
                    return str(rule.get("symbol") or "●")
            return str(binding.get("default_symbol") or "○")
        if binding.get("status_icons"):
            active_values = {
                item.strip().lower()
                for item in str(binding.get("status_on_values") or "on,true,1,open,home").split(",")
                if item.strip()
            }
            return str(binding.get("status_on_symbol") or "●") if str(value).strip().lower() in active_values else str(binding.get("status_off_symbol") or "○")
        if isinstance(value, (list, dict, tuple)):
            return json.dumps(value, ensure_ascii=False, separators=(",", ":"))

        if not attribute and binding.get("type") in (None, "", "text"):
            words = _state_words(entity_id, state, kind)
            if words:
                return f"{prefix}{words}{suffix}"

        unit = ""
        if binding.get("include_unit") or kind == "temperature" or domain in ("sensor", "number", "weather", "climate") or state.attributes.get("unit_of_measurement"):
            unit = str(state.attributes.get("unit_of_measurement") or state.attributes.get("temperature_unit") or "")

        if isinstance(value, str):
            stamp = _format_timestamp_state(value)
            if stamp:
                return f"{prefix}{stamp}{suffix}"

        raw_result = f"{prefix}{_format_czech_number(value)}{f' {unit}' if unit else ''}{suffix}"
        for u in ("°C", "%", "kW", "kWh", "hPa", "bar", "V", "A", "W", "l/min", "ppm", "°", "dBm", "EUR", "Kč"):
            dupe = f"{u} {u}"
            while dupe in raw_result:
                raw_result = raw_result.replace(dupe, u)
        return raw_result

    def _chart_value(self, address: str, state: Any, binding: dict[str, Any]) -> str:
        if state is None:
            return str(binding.get("fallback", ""))
        attribute = str(binding.get("entity_attribute") or "")
        raw_value = state.attributes.get(attribute) if attribute else state.state
        if binding.get("history_mode") == "attribute" or isinstance(raw_value, (list, dict, tuple)):
            return json.dumps(raw_value, ensure_ascii=False, separators=(",", ":"))
        try:
            number = float(raw_value)
        except (TypeError, ValueError):
            return str(binding.get("fallback", ""))
        key = f"{address}:{binding.get('id')}"
        series = self._chart_series.setdefault(key, [])
        if not series:
            try:
                fallback = json.loads(str(binding.get("fallback") or "[]"))
                if isinstance(fallback, list):
                    series.extend(float(item) for item in fallback if isinstance(item, (int, float)))
            except (TypeError, ValueError, json.JSONDecodeError):
                pass
        if not series or series[-1] != number:
            series.append(number)
        maximum = max(2, min(96, int(binding.get("maxPoints") or 24)))
        del series[:-maximum]
        return json.dumps(series, separators=(",", ":"))

    def _ratio_value(self, binding: dict[str, Any]) -> str:
        """Every meter a ratio() dial/ring/bar-list binding draws, resolved live."""
        meters = binding.get("meters") if isinstance(binding.get("meters"), list) else []
        resolved = []
        for meter in meters:
            if not isinstance(meter, dict):
                continue
            state = self.hass.states.get(str(meter.get("entity_id")))
            resolved.append({
                "percent": _ratio_percent(
                    state,
                    float(meter.get("divisor") or 1),
                    str(meter.get("source") or ""),
                    float(meter.get("full") or 0),
                ),
                "text": _ratio_text(state, str(meter.get("source") or "")),
                "label": str(meter.get("label") or ""),
                "color": str(meter.get("color") or "black"),
            })
        return json.dumps(resolved, ensure_ascii=False, separators=(",", ":"))

    def _series_value(self, state: Any, binding: dict[str, Any]) -> str:
        numbers = _series_numbers(state, int(binding.get("maxPoints") or 96))
        if not numbers:
            try:
                fallback = json.loads(str(binding.get("fallback") or "[]"))
                if isinstance(fallback, list):
                    numbers = [float(item) for item in fallback if isinstance(item, (int, float))]
            except (TypeError, ValueError, json.JSONDecodeError):
                numbers = []
        return json.dumps(numbers, separators=(",", ":"))

    def _current_binding_values(
        self,
        address: str,
        bindings: list[dict[str, Any]],
    ) -> dict[str, str]:
        """Read all binding values through the same path for previews and writes.

        One binding with unexpected data (a non-numeric ratio divisor, a
        malformed chart fallback) used to raise straight out of this loop and
        abort the whole render. Because that happens before automation.py ever
        reaches the transfer queue, the failure produced no queue job and no
        visible error - just a display that silently stopped receiving new
        images every cycle, forever, since the same bad value keeps recurring.
        Isolating each binding keeps every *other* binding on the display
        updating even while one of them is broken.
        """
        values: dict[str, str] = {}
        for binding in bindings:
            binding_id = str(binding.get("id"))
            try:
                values[binding_id] = self._resolve_binding_value(address, binding)
            except Exception:
                _LOGGER.exception(
                    "[%s] Automatic refresh could not resolve binding %r; using its fallback.",
                    address,
                    binding_id,
                )
                values[binding_id] = str(binding.get("fallback", ""))
        return values

    async def _widget_lists(self, requests: list[dict[str, Any]], states: dict[str, Any]) -> None:
        """Forecast / calendar / departures rows for list widgets (cached 10 min, bounded, None = no data)."""
        from homeassistant.util import dt as dt_util

        local = dt_util.now()
        offset = int((local.utcoffset().total_seconds() if local.utcoffset() else 0) // 60)
        now = {"y": local.year, "mo": local.month, "d": local.day, "h": local.hour, "mi": local.minute}
        for request in requests[:4]:
            key = (request["source"], request["entity"], request["limit"], offset, now["d"] if request["source"] == "calendar" else 0)
            cached = _WIDGET_LIST_CACHE.get(key)
            if cached is not None and time.monotonic() - cached[0] < 600:
                items = cached[1]
            else:
                items = None
                try:
                    if request["source"] in ("forecast_daily", "forecast_hourly") and not weather_source.uses_builtin(request["entity"]):
                        items = await widget_data.fetch_forecast(
                            self.hass, request["entity"], "hourly" if request["source"] == "forecast_hourly" else "daily", offset, request["limit"]
                        )
                    elif request["source"] == "calendar":
                        items = await widget_data.fetch_calendar(self.hass, request["entity"], now, offset, request["limit"])
                    elif request["source"] == "transit" and request["entity"].startswith("transit:"):
                        board = await asyncio.wait_for(
                            async_get_departures(self.hass, request["entity"][8:], request["limit"]), timeout=12
                        )
                        items = widget_data.normalize_transit(board.get("departures") if isinstance(board, dict) else [], request["limit"])
                except Exception:
                    items = None
                if items is None and request["source"] in ("forecast_daily", "forecast_hourly") and (request["entity"].startswith("weather.") or weather_source.uses_builtin(request["entity"])):
                    items = await self._builtin_forecast_items(request, offset)
                if items is not None:
                    _WIDGET_LIST_CACHE[key] = (time.monotonic(), items)
                    while len(_WIDGET_LIST_CACHE) > 64:
                        _WIDGET_LIST_CACHE.pop(next(iter(_WIDGET_LIST_CACHE)))
                elif cached is not None:
                    items = cached[1]
            entry = states.setdefault(request["entity"], {"state": "unknown", "attributes": {}})
            if items is not None:
                entry["items"] = items

    async def _builtin_forecast_items(self, request: dict[str, Any], offset: int) -> list[dict[str, Any]] | None:
        """Widget forecast rows from the built-in source (None when it has no data)."""
        try:
            data = await weather_source.async_get_builtin_weather(self.hass)
        except asyncio.CancelledError:
            raise
        except Exception:
            return None
        if not data:
            return None
        hourly = request["source"] == "forecast_hourly"
        rows = weather_source.forecast_entries(data, "hourly" if hourly else "daily")
        return widget_data.normalize_forecast(rows, offset, request["limit"])

    async def _widget_builtin_weather(self, states: dict[str, Any], entity_ids: list[str]) -> None:
        """Put the built-in weather where a widget expects a weather entity that is not usable."""
        wanted = [
            entity for entity in entity_ids
            if entity == weather_source.BUILTIN_ID
            or str((states.get(entity) or {}).get("state", "unavailable")).lower() in ("unavailable", "unknown", "")
        ]
        if not wanted:
            return
        try:
            data = await weather_source.async_get_builtin_weather(self.hass)
        except asyncio.CancelledError:
            raise
        except Exception:
            data = None
        replacement = weather_source.state_dict(data)
        if replacement is None:
            return
        for entity in wanted:
            states[entity] = {**replacement, "attributes": dict(replacement["attributes"])}

    async def _widget_with_history(self, binding: dict[str, Any], snapshot: str) -> str:
        """Add recorder series to a widget's state snapshot (never raises, never waits long)."""
        try:
            requests = widget_specs.history_requests(binding)
            lists = widget_specs.data_requests(binding)
            weather_ids = _widget_weather_entities(binding)
            if not requests and not lists and not weather_ids:
                return snapshot
            states = json.loads(snapshot)
            if not isinstance(states, dict):
                states = {}
            if weather_ids:
                await self._widget_builtin_weather(states, weather_ids)
            if lists:
                await self._widget_lists(lists, states)
            for request in requests[:6]:
                entity_id = request["entity"]
                key = (entity_id, request["attribute"], request["hours"], request["points"], request["agg"])
                cached = _WIDGET_HISTORY_CACHE.get(key)
                if cached is not None and time.monotonic() - cached[0] < 300:
                    series = cached[1]
                else:
                    try:
                        series = await asyncio.wait_for(
                            _async_widget_history(self.hass, request), timeout=12
                        )
                    except Exception:
                        series = None
                    if series is not None:
                        _WIDGET_HISTORY_CACHE[key] = (time.monotonic(), series)
                        while len(_WIDGET_HISTORY_CACHE) > 64:
                            _WIDGET_HISTORY_CACHE.pop(next(iter(_WIDGET_HISTORY_CACHE)))
                    elif cached is not None:
                        series = cached[1]
                entry = states.setdefault(entity_id, {"state": "unknown", "attributes": {}})
                if series is not None:
                    entry.setdefault("by_slot", {})[request["slot"]] = series
            return json.dumps(states, ensure_ascii=False, separators=(",", ":"), default=str)
        except Exception:
            _LOGGER.exception("Widget history for %r failed; drawing without it", binding.get("id"))
            return snapshot

    def _widget_rolling_series(self, address: str, binding: dict[str, Any], slot: str, cfg: dict[str, Any]) -> list[float] | None:
        """A legacy designer chart (drawn as a widget since 1.1) keeps collecting its own
        values: the list the panel captured at send time plus every new state, or the list
        an attribute holds - as _chart_value did for the old chart binding."""
        rolling = cfg.get("rolling") if isinstance(cfg.get("rolling"), dict) else {}
        state = self.hass.states.get(str(cfg.get("entityId") or ""))
        try:
            maximum = max(2, min(96, int(rolling.get("max") or 20)))
        except (TypeError, ValueError):
            maximum = 20
        if state is not None:
            attribute = str(cfg.get("attribute") or "")
            raw = state.attributes.get(attribute) if attribute else state.state
            if isinstance(raw, dict):
                raw = list(raw.values())
            if isinstance(raw, (list, tuple)):
                numbers = [number for number in (_float_or_none(item) for item in raw) if number is not None]
                return numbers[-maximum:] or None
        chart_series = getattr(self, "_chart_series", None)
        if chart_series is None:
            chart_series = self._chart_series = {}
        series = chart_series.setdefault(f"{address}:{binding.get('id')}:{slot}", [])
        if not series:
            series.extend(number for number in (_float_or_none(item) for item in rolling.get("values") or []) if number is not None)
        if state is not None:
            number = _float_or_none(str(raw).replace(",", ".") if isinstance(raw, str) else raw)
            if number is not None and (not series or series[-1] != number):
                series.append(number)
        del series[:-maximum]
        return list(series) or None

    def _widget_value(self, binding: dict[str, Any], address: str = "") -> str:
        """State snapshot of every entity a widget binds (JSON), for widget_engine to draw from."""
        slots = binding.get("slots") if isinstance(binding.get("slots"), dict) else {}
        snapshot: dict[str, Any] = {}
        for cfg in list(slots.values())[:16]:
            entity_id = str(cfg.get("entityId") or "").strip() if isinstance(cfg, dict) else ""
            state = self.hass.states.get(entity_id) if entity_id else None
            if state is None:
                continue
            scalars = {
                key: value for key, value in dict(state.attributes).items()
                if isinstance(value, (str, int, float, bool))
            }
            snapshot[entity_id] = {
                "state": state.state,
                "attributes": dict(list(scalars.items())[:40]),
                "last_changed": state.last_changed.timestamp(),
            }
        for slot, cfg in list(slots.items())[:16]:
            if not isinstance(cfg, dict) or not cfg.get("rolling"):
                continue
            entity_id = str(cfg.get("entityId") or "").strip()
            series = self._widget_rolling_series(address, binding, str(slot), cfg) if entity_id else None
            if series is not None:
                entry = snapshot.setdefault(entity_id, {"state": "unknown", "attributes": {}})
                entry.setdefault("by_slot", {})[str(slot)] = series
        for entity_id in widget_specs.price_slots(binding):
            state = self.hass.states.get(entity_id)
            if state is None:
                continue
            from homeassistant.util import dt as dt_util

            local = dt_util.now()
            offset = int((local.utcoffset().total_seconds() if local.utcoffset() else 0) // 60)
            now = {"y": local.year, "mo": local.month, "d": local.day}
            snapshot.setdefault(entity_id, {"state": state.state, "attributes": {}})["series"] = widget_data.price_series(dict(state.attributes), now, offset)
        return json.dumps(snapshot, ensure_ascii=False, separators=(",", ":"), default=str)

    def _resolve_binding_value(self, address: str, binding: dict[str, Any]) -> str:
        binding_type = binding.get("type")
        if binding_type == "footer":
            values = []
            for cell in binding.get("cells", []):
                entity_id = str(cell.get("entityId") or "")
                values.append(self._state_value(self.hass.states.get(entity_id), {
                    "type": "text", "entity_id": entity_id,
                    "entity_attribute": str(cell.get("entityAttribute") or ""),
                    "include_unit": True, "fallback": str(cell.get("value") or ""),
                }) if entity_id else str(cell.get("value") or ""))
            return json.dumps(values, ensure_ascii=False)
        # A ratio() binding has no single entity_id of its own - a dial or
        # ring reads one meter, a bar list several - so it resolves each
        # meter's own state itself instead of the single lookup below.
        if binding_type == "ratio":
            return self._ratio_value(binding)
        if binding_type == "widget":
            return self._widget_value(binding, address)
        state = self.hass.states.get(str(binding.get("entity_id")))
        if binding_type == "weather_icon":
            # Just the condition word ("snowy"); an unusable entity keeps the last manual one.
            condition = str(getattr(state, "state", "") or "").strip().lower()
            return condition if condition not in ("", "unavailable", "unknown") else str(binding.get("fallback") or "")
        if binding_type == "series":
            return self._series_value(state, binding)
        if binding_type == "chart":
            return self._chart_value(address, state, binding)
        if binding_type == "layered":
            entity_values = {
                "__selection__": self._state_value(state, binding),
            }
            for entity_id, _attribute in _binding_sources(binding):
                entity_state = self.hass.states.get(entity_id)
                if entity_state is None:
                    continue
                entity_values[entity_id] = {
                    "state": entity_state.state,
                    **dict(entity_state.attributes),
                }
            return json.dumps(entity_values, ensure_ascii=False, separators=(",", ":"))
        return self._state_value(state, binding)

    async def async_render_preview(
        self,
        address: str,
        config: dict[str, Any],
    ) -> Any:
        """Render the exact image used by automatic entity refreshes."""
        cycle = [
            str(image)
            for image in config.get("image_cycle", [])
            if str(image).startswith("data:image/")
        ]
        if cycle:
            try:
                interval = max(60, int(config.get("image_cycle_interval_seconds") or 600))
            except (TypeError, ValueError):
                interval = 600
            selected = cycle[int(time.time() // interval) % len(cycle)]
            return await self.hass.async_add_executor_job(self._decode_base_image, selected)
        bindings = [
            binding
            for binding in config.get("bindings", [])
            if isinstance(binding, dict)
        ]
        values = self._current_binding_values(address.upper(), bindings)
        # A camera snapshot (the Meteoradar map) needs the event loop to fetch,
        # which the synchronous compositor below does not have - so it is
        # resolved to a data: URL here, the same way entity state values already
        # are, before handing everything off to the executor.
        for binding in bindings:
            if binding.get("type") != "camera":
                continue
            try:
                preserve_yellow = int(config.get("sdk_type") or 0) in BWRY_CODES
                # The Meteoradar map and its info sidebar are two separate blocks
                # (see panel-template-svg.mixin.js's _blockRadarMap) captured as
                # two separate camera-type bindings, each re-fetched at its own
                # box's exact size - not one image letterboxed into both shapes.
                radar_tier = binding.get("tier")
                radar_extra = {
                    "palette": str(binding.get("palette") or "") or _radar_palette_for_sdk(config),
                    "language": str(binding.get("language") or "cs"),
                    "tier": int(radar_tier) if isinstance(radar_tier, int) and 0 <= radar_tier <= 3 else None,
                }
                radar_mode = binding.get("mode") if binding.get("mode") in ("country", "local") else None
                if radar_mode:
                    # Meteoradar v3: only palettes the display can really be sent get drawn.
                    if radar_extra["palette"] not in ("bw", "bwr", "bwry"):
                        radar_extra["palette"] = _radar_palette_for_sdk(config) or "bwr"
                if binding.get("radar_part") == "sidebar":
                    data_url = await async_render_meteoradar_sidebar_data_url(
                        self.hass,
                        int(binding.get("width") or 0) or 200,
                        int(binding.get("height") or 0) or 300,
                        preserve_yellow=preserve_yellow,
                        **radar_extra,
                    )
                else:
                    data_url = await async_render_camera_binding_data_url(
                        self.hass,
                        str(binding.get("entity_id") or ""),
                        int(binding.get("width") or 0) or 400,
                        int(binding.get("height") or 0) or 300,
                        country=str(binding.get("country") or "cz"),
                        show_precipitation=bool(binding.get("show_precipitation", True)),
                        dotted_light=bool(binding.get("dotted_light", True)),
                        show_wind=bool(binding.get("show_wind", False)),
                        preserve_yellow=preserve_yellow,
                        mode=radar_mode,
                        range_km=binding.get("range_km"),
                        show_flow=binding.get("show_flow"),
                        flow_density=binding.get("flow_density"),
                        **radar_extra,
                    )
                if data_url:
                    values[str(binding.get("id"))] = data_url
            except asyncio.CancelledError:
                raise
            except Exception:
                _LOGGER.exception(
                    "[%s] Camera/radar block %r could not be fetched; keeping its last good picture.",
                    address,
                    binding.get("id"),
                )
        # day() and event() need the same treatment: the forecast/calendar data
        # they draw only ever comes from a service call, never a state attribute,
        # so it has to be fetched here (with the event loop) before the
        # synchronous compositor runs.
        for binding in bindings:
            binding_type = binding.get("type")
            try:
                if binding_type == "forecast":
                    forecast_entity = str(binding.get("entity_id") or "")
                    forecast_count = int(binding.get("days") or 4)
                    # 1) a working weather entity, 2) the built-in source; 3)/4) are _restore_live_values.
                    days = (
                        []
                        if weather_source.uses_builtin(forecast_entity)
                        else await _async_forecast_days(self.hass, forecast_entity, forecast_count)
                    )
                    if not days:
                        days = await _async_builtin_forecast_days(self.hass, forecast_entity, forecast_count)
                    values[str(binding.get("id"))] = json.dumps(days, ensure_ascii=False, separators=(",", ":"))
                elif binding_type == "weather_icon" and _builtin_weather_applies(self.hass, binding.get("entity_id")):
                    data = await weather_source.async_get_builtin_weather(self.hass)
                    condition = str(((data or {}).get("current") or {}).get("condition") or "")
                    if condition:
                        values[str(binding.get("id"))] = condition
                elif (
                    binding_type in (None, "", "text")
                    and str(binding.get("kind") or "") in _WEATHER_TEXT_KINDS
                    and _builtin_weather_applies(self.hass, binding.get("entity_id"))
                ):
                    text = await self._builtin_weather_text(binding)
                    if text is not None:
                        values[str(binding.get("id"))] = text
                elif binding_type == "calendar":
                    entry = await _async_calendar_entry(
                        self.hass, str(binding.get("entity_id") or ""), int(binding.get("index") or 0)
                    )
                    values[str(binding.get("id"))] = json.dumps(entry, ensure_ascii=False, separators=(",", ":"))
                elif binding_type == "transit":
                    try:
                        limit = int(binding.get("limit") or 4)
                        # One or two stops, merged by countdown - the port of
                        # _mergeTransitDepartures in panel-template-svg.mixin.js.
                        # A display watching a village's train halt and bus stop
                        # together must keep watching both when it refreshes itself.
                        stop_ids = [str(binding.get("stop_id") or "")]
                        second = str(binding.get("stop_id_2") or "").strip()
                        if second:
                            stop_ids.append(second)
                        departures: list[Any] = []
                        for stop_id in stop_ids:
                            board = await async_get_departures(self.hass, stop_id, limit)
                            rows = board.get("departures") if isinstance(board, dict) else []
                            departures.extend(
                                row for row in (rows or []) if isinstance(row, dict)
                            )
                        if len(stop_ids) > 1:
                            # Stable, single-key, exactly as the panel sorts it:
                            # two services leaving in the same minute keep the
                            # order their own timetable gave them.
                            departures.sort(key=lambda row: _departure_minutes(row))
                        values[str(binding.get("id"))] = json.dumps(
                            departures[:limit], ensure_ascii=False, separators=(",", ":")
                        )
                    except TransitError:
                        # Keep the last manually rendered board when the public
                        # timetable is temporarily unavailable. Other live slots
                        # on the display must still refresh normally.
                        values[str(binding.get("id"))] = str(binding.get("fallback") or "[]")
                elif binding_type == "widget":
                    # Series widgets (charts) need recorder history, fetched here with the event loop,
                    # bounded in time and cached; without data the widget draws its "no data" state.
                    values[str(binding.get("id"))] = await self._widget_with_history(
                        binding, values.get(str(binding.get("id")), "{}")
                    )
                elif binding_type == "history":
                    series = await _async_history_series(
                        self.hass,
                        str(binding.get("entity_id") or ""),
                        int(binding.get("hours") or 12),
                        int(binding.get("points") or 24),
                        bool(binding.get("daily")),
                    )
                    values[str(binding.get("id"))] = (
                        str(binding.get("fallback") or "[]")
                        if series is None
                        else json.dumps(series, ensure_ascii=False, separators=(",", ":"))
                    )
                elif binding_type == "todo":
                    items = await _async_todo_items(self.hass, str(binding.get("entity_id") or ""))
                    values[str(binding.get("id"))] = (
                        str(binding.get("fallback") or "[]")
                        if items is None
                        else json.dumps(items, ensure_ascii=False, separators=(",", ":"))
                    )
                elif (
                    binding_type in (None, "", "text")
                    and str(binding.get("kind") or "") == "waste"
                    and str(binding.get("entity_id") or "").startswith("calendar.")
                ):
                    # waste.js bound to a calendar of collection days: a calendar's
                    # own state is "on"/"off", the slot wants the next dates.
                    events = await _async_calendar_events(self.hass, str(binding.get("entity_id") or ""))
                    if events is not None:
                        values[str(binding.get("id"))] = (
                            f"{binding.get('value_prefix') or ''}"
                            f"{_waste_calendar_value(events, str(binding.get('label') or ''))}"
                            f"{binding.get('value_suffix') or ''}"
                        )
                elif (
                    binding_type in (None, "", "text")
                    and str(binding.get("kind") or "") == "nameday"
                    and str(binding.get("entity_id") or "").startswith("calendar.")
                ):
                    # "Další narozeniny" bound to a calendar: the person of the next
                    # event, like _templateDisplayValue - not the on/off state.
                    entity = str(binding.get("entity_id") or "")
                    events = await _async_calendar_events(self.hass, entity)
                    if events is not None:
                        pick = 1 if "dals" in _remove_diacritics(str(binding.get("label") or "")) else 0
                        title = str(events[pick].get("summary") or "").strip() if pick < len(events) else ""
                        values[str(binding.get("id"))] = (
                            f"{binding.get('value_prefix') or ''}{title or '–'}{binding.get('value_suffix') or ''}"
                        )
                elif binding_type in (None, "", "text") and str(binding.get("kind") or "") == "calendar":
                    # A plain text slot classified as kind "calendar" (birthdays.js's
                    # "Jméno z kalendáře") reads a calendar entity directly, not
                    # through day()/event() - a manual send still special-cases it
                    # to the first upcoming event's title (_templateDisplayValue),
                    # not the entity's own on/off state. Mirrors that here instead
                    # of falling through to _state_value, which has no way to tell
                    # this apart from a plain state-backed text binding and would
                    # print the raw "on"/"off" state.
                    entry = await _async_calendar_entry(self.hass, str(binding.get("entity_id") or ""), 0)
                    title = str(entry.get("title") or "").strip()
                    prefix = str(binding.get("value_prefix") or "")
                    suffix = str(binding.get("value_suffix") or "")
                    # Always overwrite, even without an event: the synchronous
                    # pass above already ran _state_value on this binding and
                    # left the entity's raw "on"/"off" state sitting in `values`,
                    # which a manual send never shows for this kind either - it
                    # falls back to the binding's own fallback text instead.
                    values[str(binding.get("id"))] = f"{prefix}{title}{suffix}" if title else str(binding.get("fallback") or "")
            except asyncio.CancelledError:
                raise
            except Exception:
                # One broken live block (service error, malformed data) must not
                # abort the render of the whole template - that is how a display
                # ended up with one half drawn and the rest missing or never sent.
                _LOGGER.exception(
                    "[%s] Live data for block %r failed; keeping its last good content.",
                    address,
                    binding.get("id"),
                )
                values.setdefault(str(binding.get("id")), str(binding.get("fallback") or ""))
        self._restore_live_values(address, config, bindings, values)
        # The display palette and the local time let the backend draw the live blocks of
        # the catalogue templates (forecast, price bars, calendar events) the way the
        # panel does, in the accent colours of this display, with the current price
        # interval recomputed instead of the one frozen at the manual send.
        return await self.hass.async_add_executor_job(
            render_automatic_refresh_image,
            str(config.get("base_image") or ""),
            str(config.get("svg_template") or ""),
            str(config.get("clean_background") or ""),
            bindings,
            values,
            _radar_palette_for_sdk(config),
            _current_local_datetime(),
        )

    async def _builtin_weather_text(self, binding: dict[str, Any]) -> str | None:
        """The text of a weather slot from the built-in source, formatted like the entity's own value.

        None (the caller keeps the fallback / last manual value) when the source has no data at all
        or not this particular figure - a missing humidity must never print the condition word.
        """
        data = await weather_source.async_get_builtin_weather(self.hass)
        if not data:
            return None
        current = data.get("current") or {}
        kind = str(binding.get("kind") or "")
        if kind == "weather":
            if not current.get("condition"):
                return None
        elif current.get(_BUILTIN_ATTRIBUTE_FOR_KIND.get(kind, "")) is None:
            return None
        state = weather_source.BuiltinState(data)
        return self._state_value(state, {**binding, "entity_id": "weather.builtin"})

    def _restore_live_values(
        self,
        address: str,
        config: dict[str, Any],
        bindings: list[dict[str, Any]],
        values: dict[str, str],
    ) -> None:
        """Never let a live block that came back empty erase its part of the image.

        A weather forecast that cannot be read (entity unavailable right after a
        restart, a failing weather.get_forecasts call) or a camera frame that
        did not arrive used to be drawn as nothing: the template went to the
        display with a blank strip or a white box, which looks exactly like half
        of the template not being sent. A block with fresh data remembers it;
        one without gets the last good content, then the content stored with the
        automation, then a neutral placeholder - never an empty hole.
        """
        # setdefault: tests build this manager via __new__, bypassing __init__.
        good = self.__dict__.setdefault("_last_good_values", {}).setdefault(address, {})
        for binding in bindings:
            binding_id = str(binding.get("id"))
            binding_type = binding.get("type")
            try:
                if binding_type == "forecast":
                    current = values.get(binding_id)
                    if _forecast_value_usable(current):
                        good[binding_id] = current
                        stored = config.get("last_good_values")
                        if not isinstance(stored, dict):
                            stored = config["last_good_values"] = {}
                        stored[binding_id] = current
                        continue
                    stored = config.get("last_good_values")
                    replacement = (
                        good.get(binding_id)
                        or (stored.get(binding_id) if isinstance(stored, dict) else None)
                    )
                    if not _forecast_value_usable(replacement):
                        replacement = binding.get("fallback")
                    if not _forecast_value_usable(replacement):
                        replacement = _placeholder_forecast(binding)
                        source = "placeholder"
                    else:
                        source = "last good data"
                    values[binding_id] = replacement
                    _LOGGER.warning(
                        "[%s] Weather forecast for block %r is unavailable; drawing %s instead of an empty strip.",
                        address,
                        binding_id,
                        source,
                    )
                elif binding_type == "camera":
                    current = str(values.get(binding_id) or "")
                    if current.startswith("data:image/"):
                        good[binding_id] = current
                        continue
                    replacement = good.get(binding_id) or self._camera_from_base_image(config, binding)
                    if replacement:
                        values[binding_id] = replacement
                        _LOGGER.warning(
                            "[%s] Camera block %r returned no picture; keeping the previous one.",
                            address,
                            binding_id,
                        )
            except Exception:
                _LOGGER.exception("[%s] Could not restore live block %r.", address, binding_id)

    def _camera_from_base_image(self, config: dict[str, Any], binding: dict[str, Any]) -> str | None:
        """The previous picture of a full-canvas camera block, cut out of the stored image.

        Only when the block covers (nearly) the whole stored image - then its
        position cannot be wrong. A smaller block's x/y may be slot-relative in
        old captures, so there the caller keeps what the template has.
        """
        try:
            base = self._decode_base_image(str(config.get("base_image") or ""))
            width = int(binding.get("w") or binding.get("width") or 0)
            height = int(binding.get("h") or binding.get("height") or 0)
            if width < base.width * 0.9 or height < base.height * 0.9:
                return None
            return self._encode_base_image(base)
        except Exception:
            return None

    def _retry_if_unsent(self, address: str, result: dict[str, Any] | None) -> None:
        """Try again later when an automatic refresh produced an image nobody wrote.

        A refresh the queue skipped ("merged" into a running transfer, the display
        backing off after a failure) or that failed left the display on its old
        picture and, until the next interval, nobody tried again - the last change
        of a burst was simply lost. Bounded and spread out, so a display that stays
        unreachable is retried a few times and then left to its normal triggers.
        While its gateway is stuck or not answering it is not retried at all: the
        watchdog asks for one refresh once the gateway is back.
        """
        retries = self.__dict__.setdefault("_unsent_retries", {})
        result = result or {}
        unsent = (result.get("skipped") or result.get("ok") is False) and not result.get("locked")
        if not unsent:
            retries.pop(address, None)
            self._cancel_unsent_timer(address)
            return
        reason = result.get("error") or "skipped"
        now = time.monotonic()
        entry = retries.get(address)
        if entry is None:
            entry = retries[address] = {"attempt": 0, "since": now, "warned_at": None}
        elif now - entry["since"] >= UNSENT_STREAK_RESET_SECONDS:
            entry.update(attempt=0, since=now)
        self._cancel_unsent_timer(address)
        if self._unsent_blocked_by_gateway(address):
            # One warning an hour for the whole fleet: the cause is shared.
            warned_at = self.__dict__.get("_gateway_unsent_warned_at")
            if warned_at is None or now - warned_at >= UNSENT_WARNING_INTERVAL_SECONDS:
                self._gateway_unsent_warned_at = now
                _LOGGER.warning(
                    "[%s] Automatic refresh was not written (%s) and its gateway is stuck "
                    "or not answering; it is written once the gateway is back.",
                    address,
                    reason,
                )
            else:
                _LOGGER.debug("[%s] Refresh waits for its gateway (%s).", address, reason)
            return
        attempt = entry["attempt"]
        if attempt >= UNSENT_RETRY_LIMIT:
            if (
                entry["warned_at"] is None
                or now - entry["warned_at"] >= UNSENT_WARNING_INTERVAL_SECONDS
            ):
                entry["warned_at"] = now
                _LOGGER.warning(
                    "[%s] Automatic refresh was not written after %d retries (%s); "
                    "waiting for the next trigger.",
                    address,
                    UNSENT_RETRY_LIMIT,
                    reason,
                )
            else:
                _LOGGER.debug("[%s] Refresh was not written (%s).", address, reason)
            return
        entry["attempt"] = attempt + 1
        delay = UNSENT_RETRY_DELAY_SECONDS * (2 ** attempt)
        _LOGGER.info(
            "[%s] Automatic refresh was not written (%s); retrying in %ds (%d/%d).",
            address,
            reason,
            delay,
            attempt + 1,
            UNSENT_RETRY_LIMIT,
        )
        self._schedule_unsent_refresh(address, delay)

    def _schedule_unsent_refresh(self, address: str, delay: float) -> None:
        timers = self.__dict__.setdefault("_unsent_timers", {})
        self._cancel_unsent_timer(address)

        # A callback, not a lambda: Home Assistant runs an undecorated function
        # in a worker thread, where scheduling a task is not allowed.
        @callback
        def _run(_now: Any) -> None:
            timers.pop(address, None)
            self._schedule_refresh(address)

        timers[address] = async_call_later(self.hass, delay, _run)

    def _cancel_unsent_timer(self, address: str) -> None:
        cancel = self.__dict__.get("_unsent_timers", {}).pop(address, None)
        if callable(cancel):
            cancel()

    def _unsent_blocked_by_gateway(self, address: str) -> bool:
        data = getattr(getattr(self, "hass", None), "data", None) or {}
        watchdog = data.get(DOMAIN, {}).get("gateway_watchdog")
        if watchdog is None:
            return False
        routes = getattr(self, "_gateway_route_cache", {}).get(address.upper(), [])
        config = getattr(self, "_configs", {}).get(address) or {}
        return watchdog.blocks_display(
            address,
            {str(route.get("id") or "") for route in routes},
            str(config.get("gateway_id") or ""),
        )

    @callback
    def async_resume_after_gateway_recovery(self, resources: set[str]) -> None:
        """Write, once, what could not be written while a gateway was out."""
        waiting = list(self.__dict__.get("_unsent_retries", {}))
        self._gateway_route_cache_at = 0.0
        self.__dict__.pop("_gateway_unsent_warned_at", None)
        get_transfer_queue(self.hass).async_forget_failures(set(waiting), resources)
        for index, address in enumerate(waiting):
            self._unsent_retries.pop(address, None)
            self._schedule_unsent_refresh(
                address, GATEWAY_RECOVERY_REFRESH_DELAY_SECONDS + index
            )

    @callback
    def _handle_state_change(self, event: Any) -> None:
        entity_id = event.data.get("entity_id")
        old_state = event.data.get("old_state")
        new_state = event.data.get("new_state")
        # Same isolation as _handle_refresh_tick: this fires on every relevant
        # HA state change, so one config with a binding that raises here would
        # otherwise abort the loop before every address after it ever gets
        # checked, for as long as that bad binding persists.
        for address, config in list(self._configs.items()):
            try:
                if self._refresh_trigger_mode(config) == "interval_only":
                    continue
                if not self._automation_enabled(config):
                    continue
                sources = {
                    (source_entity_id, attribute)
                    for binding in config.get("bindings", [])
                    for source_entity_id, attribute in _binding_sources(binding)
                    if source_entity_id == entity_id
                }
                if sources and any(
                    _source_value(old_state, attribute) != _source_value(new_state, attribute)
                    for _source_entity_id, attribute in sources
                ):
                    self._schedule_refresh(address)
            except Exception:
                _LOGGER.exception(
                    "[%s] Handling a state change failed for this display; "
                    "continuing with the rest of the fleet.",
                    address,
                )

    @callback
    def _schedule_refresh(self, address: str, immediate: bool = False) -> None:
        config = self._configs.get(address)
        if not config or not self._automation_enabled(config):
            return
        self._publish_diagnostic_state(
            "last_schedule",
            _current_local_datetime().isoformat(),
            {"address": address, "immediate": immediate},
        )
        self._pending_refreshes.add(address)
        active_task = self._refresh_tasks.get(address)
        if active_task is not None and not active_task.done():
            return
        cancel = self._timers.pop(address, None)
        if cancel:
            cancel()

        @callback
        def _run(_now: Any) -> None:
            self._timers.pop(address, None)
            self._refresh_tasks[address] = self.hass.async_create_task(
                self._async_refresh_loop(address, immediate=immediate)
            )

        if immediate:
            _run(None)
        else:
            self._timers[address] = async_call_later(self.hass, DEBOUNCE_SECONDS, _run)

    async def _async_refresh_loop(self, address: str, immediate: bool = False) -> None:
        try:
            while address in self._pending_refreshes:
                self._pending_refreshes.discard(address)
                config = self._configs.get(address)
                if not config or not self._automation_enabled(config):
                    return
                if not immediate:
                    interval = min(30, self._refresh_interval(config))
                    elapsed = time.monotonic() - self._last_refresh_at.get(address, 0.0)
                    if elapsed < interval:
                        await asyncio.sleep(interval - elapsed)
                immediate = False
                config = self._configs.get(address)
                if not config or not self._automation_enabled(config):
                    return
                # Values are read only after the wait. Changes that arrived
                # during the interval are therefore already part of this image.
                self._pending_refreshes.discard(address)
                self._publish_diagnostic_state(
                    "last_refresh", "probíhá", {"address": address, "started": _current_local_datetime().isoformat()},
                )
                try:
                    result = await self._async_refresh(address)
                    # "beze změny" is reported separately from "ok" on purpose:
                    # it is the one successful outcome that produces no queue
                    # job at all, which is otherwise indistinguishable from a
                    # broken scheduler when looking at the queue.
                    unchanged = bool((result or {}).get("unchanged"))
                    locked = bool((result or {}).get("locked"))
                    self._publish_diagnostic_state(
                        "last_refresh",
                        "zamčeno (nepřekresluje se)" if locked
                        else "beze změny (nic se neodesílá)" if unchanged else "ok",
                        {
                            "address": address,
                            "finished": _current_local_datetime().isoformat(),
                            "zapsáno_do_fronty": not unchanged,
                        },
                    )
                    self._retry_if_unsent(address, result)
                except Exception:
                    # Rendering and hardware-format conversion run before
                    # _async_refresh ever reaches the transfer queue, so a
                    # failure there (a bad binding value, a corrupt stored
                    # base_image) never became a queue job and never surfaced
                    # anywhere - just a task exception nobody awaited, logged
                    # by asyncio (if at all) with no display address attached.
                    # The loop still retried every interval, so the display
                    # looked like it had simply stopped: the same failure kept
                    # recurring silently for as long as its cause persisted.
                    _LOGGER.exception(
                        "[%s] Automatic refresh failed before reaching the transfer queue.",
                        address,
                    )
                    self._publish_diagnostic_state(
                        "last_refresh", "chyba", {"address": address, "finished": _current_local_datetime().isoformat()},
                    )
                finally:
                    # A skipped/merged queue entry must not schedule itself again.
                    # A manual upload explicitly requests one reconciliation after
                    # it finishes, while genuine later state changes set pending
                    # through _handle_state_change. Re-adding here created an
                    # endless queue loop for the whole duration of a slow upload.
                    # Count every attempt, including skips and failures, so old
                    # one-second configurations are protected by the safety limit.
                    self._last_refresh_at[address] = time.monotonic()
                    self._last_refresh_wall_time[address] = time.time()
        finally:
            self._refresh_tasks.pop(address, None)


    @staticmethod
    def _decode_base_image(value: str) -> Image.Image:
        encoded = str(value or "")
        if "," in encoded:
            encoded = encoded.split(",", 1)[1]
        return Image.open(io.BytesIO(base64.b64decode(encoded))).convert("RGB")

    @staticmethod
    def _encode_base_image(image: Image.Image) -> str:
        output = io.BytesIO()
        image.convert("RGB").save(output, format="PNG", optimize=True)
        return "data:image/png;base64," + base64.b64encode(output.getvalue()).decode("ascii")

    @staticmethod
    def _is_split_or_multi_template_config(config: dict[str, Any]) -> bool:
        """Return True if config represents a split-template or multi-template layout."""
        layout = str(config.get("layout") or "single")
        if layout in ("side-by-side", "stacked", "rows-3", "columns-3", "columns-4", "grid-4", "grid-6", "mixed-5"):
            return True
        template_ids = config.get("template_ids")
        if isinstance(template_ids, list) and len(template_ids) > 1:
            return True
        bindings = config.get("bindings")
        if isinstance(bindings, list):
            prefixes = set()
            for b in bindings:
                if isinstance(b, dict):
                    b_id = str(b.get("id") or "")
                    if b_id.startswith("template-"):
                        parts = b_id.split("-")
                        if len(parts) >= 2:
                            prefixes.add(parts[1])
            if len(prefixes) > 1:
                return True
        return False

    @staticmethod
    def _changed_region(previous: Image.Image, current: Image.Image) -> tuple[int, int, int, int] | None:
        if previous.size != current.size:
            return (0, 0, current.width, current.height)
        box = ImageChops.difference(previous.convert("RGB"), current.convert("RGB")).getbbox()
        if box is None:
            return None
        x0, y0, x1, y1 = box
        # Picksmart's area command requires vertical coordinates to be aligned
        # to eight pixels. A one-pixel safety margin also covers antialiasing.
        x0 = max(0, x0 - 1)
        x1 = min(current.width, x1 + 1)
        y0 = max(0, ((y0 - 1) // 8) * 8)
        y1 = min(current.height, ((y1 + 8) // 8) * 8)
        if y1 <= y0:
            y1 = min(current.height, y0 + 8)
        if y0 % 8 or (y1 - y0) % 8:
            # A panel whose physical height is not byte-aligned (for example
            # 400x300) cannot express a safe area touching its last four rows.
            # Let the caller choose the full-image fallback in that case.
            return (0, 0, current.width, current.height)
        return (x0, y0, x1, y1)

    async def _remember_rendered_image(
        self, address: str, image: Image.Image, installation_id: Any = None
    ) -> None:
        config = self._configs.get(address)
        if not config:
            return
        # A manual upload may have installed a new design while this automatic
        # write was in flight; the image written for the old one must not become
        # the new design's reference picture.
        if installation_id != config.get("installation_id"):
            return
        config["base_image"] = await self.hass.async_add_executor_job(
            self._encode_base_image, image
        )
        await self._store.async_save({"configs": self._configs})
        # setdefault: tests build this manager via __new__, bypassing __init__.
        self.__dict__.setdefault("_force_full_refresh", set()).discard(address)

    async def _async_refresh(self, address: str) -> dict[str, Any] | None:
        config = self._configs.get(address)
        if not config or not self._automation_enabled(config):
            return None
        try:
            async with asyncio.timeout(RENDER_TIMEOUT_SECONDS):
                image = await self.async_render_preview(address, config)
        except TimeoutError as exc:
            raise RuntimeError(
                f"Rendering exceeded the {RENDER_TIMEOUT_SECONDS}s safety timeout."
            ) from exc
        route_type = config.get("route_type", "local")
        gateway_id = str(config.get("gateway_id") or "")
        transport_name = str(config.get("transport_name") or "")
        installation_id = config.get("installation_id")
        # Read the route lock itself, not the historical route snapshot stored
        # with the design. This also repairs automations created by older
        # frontends that accidentally marked an automatic gateway as manual.
        gateway_preferences = await async_load_gateway_preferences(self.hass)
        manual_route = str(gateway_preferences.get(address.upper()) or "")
        gateway_selection = "manual" if manual_route else "auto"
        gateway_routes: list[dict[str, Any]] = []
        if gateway_selection == "manual" and manual_route == LOCAL_ROUTE_ID:
            route_type = "local"
            gateway_id = ""
            transport_name = "Home Assistant Bluetooth"
        elif gateway_selection == "manual" and manual_route:
            route_type = "gateway"
            gateway_id = manual_route
        else:
            gateway_routes = await self._async_gateway_routes(address)
            if gateway_routes:
                best_gateway = gateway_routes[0]
                route_type = "gateway"
                gateway_id = str(best_gateway["id"])
                transport_name = str(best_gateway["name"])
            else:
                route_type = "local"
                gateway_id = ""
                transport_name = "Home Assistant Bluetooth"
        sdk_type = int(config["sdk_type"])
        software_version = int(config.get("software_version") or 0)
        transform = config.get("transform")
        orientation = config.get("orientation")
        queue = get_transfer_queue(self.hass)
        try:
            previous = await self.hass.async_add_executor_job(
                self._decode_base_image, str(config.get("base_image") or "")
            )
        except Exception:
            previous = image.copy()
        previous_hardware, current_hardware = await asyncio.gather(
            self.hass.async_add_executor_job(
                prepare_image_for_display, sdk_type, previous, transform, orientation
            ),
            self.hass.async_add_executor_job(
                prepare_image_for_display, sdk_type, image, transform, orientation
            ),
        )
        changed = self._changed_region(previous_hardware, current_hardware)
        if changed is None and self._always_send(config):
            # "Odesílat i beze změny" is on: rewrite the whole panel anyway.
            changed = (0, 0, current_hardware.width, current_hardware.height)
        if changed is None:
            # Nothing to send: the freshly rendered image is pixel-identical to
            # what the display is already showing, so a write would spend a
            # full e-ink refresh (and battery) redrawing the same picture.
            #
            # Deliberate, but it used to be completely invisible: no queue job
            # is created, so from the outside an interval elapsing and being
            # skipped here looks exactly like a scheduler that has stopped
            # working. That cost a long investigation once already, so say so
            # plainly - both in the log and on the "Poslední vykreslení"
            # diagnostic sensor.
            _LOGGER.info(
                "[%s] Automatic refresh rendered an image identical to the one already "
                "on the display, so no write was queued. This is normal when no bound "
                "value has changed since the last write.",
                address,
            )
            return {"ok": True, "unchanged": True, "address": address}
        x0, y0, x1, y1 = changed
        partial = (x0, y0, x1 - x0, y1 - y0)
        region = current_hardware.crop((x0, y0, x1, y1))
        use_partial = (
            sdk_type in PARTIAL_UPDATE_CONFIRMED_SDK_TYPES
            and not self._is_split_or_multi_template_config(config)
            and not config.get("disable_partial")
            # Whole image by default: a region diffed against the last image HA
            # believes is on the panel mixes two pictures as soon as that belief
            # is wrong (a queued job overtaken by a newer one, a transfer that
            # only half landed). Region writes are opt-in per automation.
            and config.get("allow_partial_refresh") is True
            and partial[1] % 8 == 0
            and partial[3] % 8 == 0
            and partial[2] * partial[3]
            < current_hardware.width * current_hardware.height * 0.85
        )
        # setdefault: tests build this manager via __new__, bypassing __init__.
        force_full_refresh = self.__dict__.setdefault("_force_full_refresh", set())
        if address in force_full_refresh:
            use_partial = False
        # Assume the worst until _remember_rendered_image proves the new image
        # actually landed. If the send below fails or is interrupted partway
        # (gateway crashes mid-stream, a failover gateway takes over, etc.)
        # the display's own framebuffer may already hold a partial write that
        # does not match what HA thinks it sent. The next attempt then sends
        # the complete image instead of trusting a stale partial-region diff.
        force_full_refresh.add(address)

        if route_type == "gateway" and gateway_id:
            def gateway_runner_factory(route: dict[str, Any]):
                selected_gateway_id = str(route.get("id") or gateway_id)
                selected_gateway_name = str(
                    route.get("name") or transport_name or "DRATEK eInk gateway"
                )

                async def run_gateway(add_log):
                    gateway_partial = False
                    if use_partial:
                        configured_gateways = await async_load_gateways(self.hass)
                        gateway = next(
                            (
                                item
                                for item in configured_gateways
                                if str(item.get("id")) == selected_gateway_id
                            ),
                            None,
                        )
                        status = (
                            await async_gateway_status(self.hass, gateway)
                            if gateway
                            else {}
                        )
                        gateway_partial = bool(status.get("partial_update"))
                    add_log(
                        f"Automatic entity update via {selected_gateway_name} "
                        f"(display RSSI {route.get('rssi', 'unknown')} dBm)."
                    )
                    if gateway_partial:
                        add_log(f"Only changed area x={x0}, y={y0}, width={partial[2]}, height={partial[3]} will be sent.")
                    elif use_partial:
                        add_log("Gateway firmware does not support safe area writes yet; sending the complete image.")
                    result = await async_send_gateway_payload(
                        self.hass,
                        selected_gateway_id,
                        address,
                        sdk_type,
                        region if gateway_partial else image,
                        None if gateway_partial else transform,
                        None if gateway_partial else orientation,
                        software_version,
                        log_callback=add_log,
                        partial=partial if gateway_partial else None,
                    )
                    if result and result.get("ok") is not False:
                        await self._remember_rendered_image(address, image, installation_id)
                        try:
                            await async_save_display_preview(self.hass, address, image, orientation)
                        except Exception as exc:
                            add_log(f"Display updated, but its preview could not be saved: {exc}")
                    return result or {"ok": False, "error": "Gateway was not found.", "log": []}

                return run_gateway

            if gateway_selection != "manual" and gateway_routes:
                result = await queue.async_submit_gateway_routes(
                    routes=gateway_routes,
                    address=address,
                    operation="entity_update",
                    runner_factory=gateway_runner_factory,
                )
                if result and result.get("ok") is not False:
                    return result
            else:
                manual_gateway_route = await async_gateway_route(self.hass, gateway_id) or {
                    "id": gateway_id,
                    "name": transport_name or "DRATEK eInk gateway",
                    "rssi": None,
                }
                result = await queue.async_submit(
                    resource=gateway_resource(manual_gateway_route),
                    transport_type="gateway",
                    transport_name=str(manual_gateway_route["name"]),
                    address=address,
                    operation="entity_update",
                    runner=gateway_runner_factory(manual_gateway_route),
                    capacity=route_capacity(manual_gateway_route),
                )
                if result and result.get("ok") is not False:
                    return result
                # The pinned gateway is offline or failed. Don't strand the
                # display on Home Assistant's own Bluetooth radio alone -
                # fall back to whichever other gateways currently hear it,
                # same as the manual "send now" path in ws_sending.py.
                fallback_routes = await self._async_gateway_routes(address)
                if fallback_routes:
                    result = await queue.async_submit_gateway_routes(
                        routes=fallback_routes,
                        address=address,
                        operation="entity_update",
                        runner_factory=gateway_runner_factory,
                    )
                    if result and result.get("ok") is not False:
                        return result

        async def run_local(add_log):
            add_log("Automatic entity update via Home Assistant Bluetooth.")
            transfer = DratekTransfer(log=add_log, hass=self.hass)
            if use_partial:
                add_log(f"Sending only changed area x={x0}, y={y0}, width={partial[2]}, height={partial[3]}.")
                await transfer.send_partial_image(
                    address,
                    sdk_type,
                    region,
                    x0,
                    y0,
                    partial[2],
                    partial[3],
                    software_version=software_version,
                )
            else:
                if partial[2] * partial[3] < current_hardware.width * current_hardware.height * 0.85:
                    add_log(
                        f"SDK type {sdk_type} has no hardware-confirmed partial refresh; "
                        "sending the complete image so the display really redraws."
                    )
                await transfer.send_image(
                    address,
                    sdk_type,
                    image,
                    transform,
                    orientation,
                    software_version,
                )
            await self._remember_rendered_image(address, image, installation_id)
            try:
                await async_save_display_preview(self.hass, address, image, orientation)
            except Exception as exc:
                add_log(f"Display updated, but its preview could not be saved: {exc}")
            return {"ok": True, "address": address, "log": []}

        return await queue.async_submit(
            resource="local",
            transport_type="local",
            transport_name="Home Assistant Bluetooth",
            address=address,
            operation="entity_update",
            runner=run_local,
        )

    async def _async_scan_gateways(self, gateways: list[dict[str, Any]]) -> list[Any]:
        """Scan every gateway, one slow one costing only its own result.

        Two things this deliberately does not do.

        It does not put the gateways under one shared deadline. It used to: a
        single wait_for around the whole gather, so one gateway hanging past
        its own timeout cancelled the scans of every other gateway that had
        already answered perfectly well.

        And it does not start them all at the same instant. These boxes stand
        on one shelf, sharing one 2.4 GHz band with each other and with the
        displays they are scanning for, and each ESP32 shares a single radio
        between its Wi-Fi and its BLE. Firing all the scans together is
        measurable from outside: 25 s of quiet cost zero pings, and the moment
        four gateways were scanned in parallel it cost exactly one lost packet
        on each of the four - simultaneously, which is the worst possible
        shape, because that is when the status monitor decides they are all
        offline together.
        """
        scannable = [gateway for gateway in gateways if gateway.get("id")]

        async def one(index: int, gateway: dict[str, Any]) -> Any:
            delay = min(
                index * GATEWAY_SCAN_STAGGER_SECONDS,
                GATEWAY_SCAN_STAGGER_CEILING_SECONDS,
            )
            if delay:
                await asyncio.sleep(delay)
            try:
                return await asyncio.wait_for(
                    async_scan_gateway(
                        self.hass,
                        str(gateway.get("id") or ""),
                        GATEWAY_ROUTE_SCAN_SECONDS,
                    ),
                    timeout=GATEWAY_ROUTE_SCAN_TIMEOUT_SECONDS,
                )
            except Exception as exc:
                # Returned, not raised: this gateway contributes no live routes
                # this cycle and every other gateway keeps its own.
                return exc

        return await asyncio.gather(
            *(one(index, gateway) for index, gateway in enumerate(scannable)),
            return_exceptions=True,
        )

    async def _async_gateway_routes(self, address: str) -> list[dict[str, Any]]:
        """Return every gateway receiving this display, strongest first."""
        from .virtual_displays import is_virtual_address

        if is_virtual_address(address):
            # Virtual test display: no gateway is scanned or used for it.
            return []
        now = time.monotonic()
        if now - self._gateway_route_cache_at < GATEWAY_ROUTE_CACHE_SECONDS:
            return list(self._gateway_route_cache.get(address.upper(), []))

        async with self._gateway_route_lock:
            now = time.monotonic()
            if now - self._gateway_route_cache_at < GATEWAY_ROUTE_CACHE_SECONDS:
                return list(self._gateway_route_cache.get(address.upper(), []))

            # The gateway list is read first and on its own, outside anything
            # that can time out.
            #
            # It used to be fetched inside the same wait_for as the scans, and
            # the failure path set `gateways = []`. That looked local but was
            # not: `configured_gateways` is built from it, and *both* fallbacks
            # further down - the 30-minute discovery cache and the previously
            # confirmed routes - look every candidate up in that dict and skip
            # it when it is missing. So one slow scan emptied the gateway list,
            # which disabled the two mechanisms whose whole purpose is to cover
            # a missed scan, leaving `routes` empty; and the last line of this
            # block then wrote that empty dict over `_gateway_route_cache`,
            # destroying the memory of those routes as well.
            #
            # That is a latch, not a blip. Every display fell back to Home
            # Assistant's own adapter and stayed there until a clean scan of
            # every single gateway succeeded - and with four gateways sharing a
            # band with a hundred advertising displays, that can be a long
            # wait. It is why a shelf served by four working gateways was
            # written entirely by Home Assistant.
            try:
                gateways = await async_load_gateways(self.hass)
            except Exception:
                gateways = []

            # self._gateway_route_lock is shared by every device's automatic
            # refresh (and the manual-pin failover path too) - if the scans ever
            # hang past their own per-gateway ceilings, this lock would
            # otherwise never be released, silently wedging automatic updates
            # for every display forever, with nothing logged since nothing ever
            # completes. wait_for is the backstop: whatever the underlying
            # cause, this call can never hold the lock past
            # GATEWAY_ROUTE_LOOKUP_TIMEOUT_SECONDS.
            scan_results: list[Any] = []
            if gateways:
                try:
                    scan_results = await asyncio.wait_for(
                        self._async_scan_gateways(gateways),
                        timeout=GATEWAY_ROUTE_LOOKUP_TIMEOUT_SECONDS,
                    )
                except Exception:
                    # No live readings this cycle. The fallbacks below still
                    # have a populated `gateways` to resolve against, which is
                    # the entire point of loading it separately.
                    scan_results = []
            scanned_gateways = [gateway for gateway in gateways if gateway.get("id")]
            routes: dict[str, list[dict[str, Any]]] = {}
            for gateway, scan_result in zip(scanned_gateways, scan_results, strict=False):
                if isinstance(scan_result, Exception) or not scan_result or not scan_result.get("ok"):
                    continue
                for device in scan_result.get("devices") or []:
                    # One malformed entry from a gateway must not fail the route
                    # lookup of every display.
                    if not isinstance(device, dict):
                        continue
                    device_address = str(device.get("address") or "").upper()
                    if not device_address:
                        continue
                    try:
                        rssi = float(device.get("rssi"))
                    except (TypeError, ValueError):
                        rssi = -999.0
                    routes.setdefault(device_address, []).append({
                        "id": str(gateway["id"]),
                        "name": str(
                            gateway.get("name")
                            or gateway.get("host")
                            or "DRATEK eInk gateway"
                        ),
                        # The address the transfer is really sent to, so the
                        # queue can serialise per radio rather than per stored
                        # record - see TransferQueue._gateway_resource.
                        "endpoint": gateway_send_endpoint(gateway),
                        "rssi": rssi,
                        # Chip and slot count, so the queue knows how many
                        # writes this gateway may carry at once.
                        **gateway_route_fields(gateway),
                    })

            # BLE advertisements are intentionally intermittent.  A three-second
            # scan can therefore return nothing even though the device panel saw
            # the same display through a gateway moments earlier.  Reuse those
            # still-fresh observations as a fallback instead of unexpectedly
            # routing the write through Home Assistant's local adapter.
            configured_gateways = {
                str(gateway.get("id") or ""): gateway
                for gateway in gateways
                if gateway.get("id")
            }
            discovery_cache = getattr(self.hass, "data", {}).get(
                DISCOVERY_CACHE_KEY, {}
            )
            for cached_address, cached_device in discovery_cache.items():
                normalized_address = str(cached_address or "").upper()
                cached_at = float(cached_device.get("last_seen_at") or 0)
                if not cached_at or time.time() - cached_at > DISCOVERY_GRACE_SECONDS:
                    continue
                live_ids = {
                    str(route.get("id") or "")
                    for route in routes.get(normalized_address, [])
                }
                for path in cached_device.get("paths", []):
                    gateway_id = str(path.get("id") or "")
                    gateway = configured_gateways.get(gateway_id)
                    if (
                        path.get("type") != "gateway"
                        or not gateway
                        or gateway_id in live_ids
                    ):
                        continue
                    try:
                        rssi = float(path.get("rssi"))
                    except (TypeError, ValueError):
                        rssi = -999.0
                    routes.setdefault(normalized_address, []).append(
                        {
                            "id": gateway_id,
                            "name": str(
                                path.get("name")
                                or gateway.get("name")
                                or gateway.get("host")
                                or "DRATEK eInk gateway"
                            ),
                            # Every builder in this function has to stamp this.
                            # A route without it falls back to queue.py's
                            # id-keyed resource, so the same gateway ends up
                            # holding two locks depending on which builder
                            # produced the route - and a broadcast that fires
                            # eight sends in one second gets some routes from
                            # the live scan and some from here.
                            "endpoint": gateway_send_endpoint(gateway),
                            "rssi": rssi,
                            **gateway_route_fields(gateway),
                            "temporarily_unseen": True,
                        }
                    )
                    live_ids.add(gateway_id)

            # In background automations where discovery_cache may be empty/stale,
            # preserve previously confirmed routes from self._gateway_route_cache
            # so a single missed 3-second scan doesn't instantly drop the gateway route.
            for cached_addr, cached_routes in getattr(self, "_gateway_route_cache", {}).items():
                normalized_addr = str(cached_addr or "").upper()
                live_ids = {
                    str(route.get("id") or "")
                    for route in routes.get(normalized_addr, [])
                }
                for prev_route in cached_routes if isinstance(cached_routes, list) else []:
                    if not isinstance(prev_route, dict):
                        continue
                    gateway_id = str(prev_route.get("id") or "")
                    gateway = configured_gateways.get(gateway_id)
                    if not gateway or gateway_id in live_ids:
                        continue
                    # A route carried over a missed scan is forgotten after
                    # GATEWAY_ROUTE_CARRY_SECONDS, so a display that moved away
                    # stops being written through a gateway that cannot hear it.
                    now_mono = time.monotonic()
                    try:
                        unseen_since = float(prev_route.get("unseen_since") or now_mono)
                    except (TypeError, ValueError):
                        unseen_since = now_mono
                    if now_mono - unseen_since > GATEWAY_ROUTE_CARRY_SECONDS:
                        continue
                    routes.setdefault(normalized_addr, []).append({
                        **prev_route,
                        "unseen_since": unseen_since,
                        # Repaired rather than trusted: a route cached by an
                        # older build carries no endpoint, and the gateway may
                        # since have moved anyway.
                        "endpoint": gateway_send_endpoint(gateway),
                        **gateway_route_fields(gateway),
                        "temporarily_unseen": True,
                    })
                    live_ids.add(gateway_id)

            for device_routes in routes.values():
                # Shared with the transfer queue and the connection map; see
                # routing.route_preference_key.
                device_routes.sort(key=route_preference_key, reverse=True)

            self._gateway_route_cache = routes
            self._gateway_route_cache_at = time.monotonic()
            return list(routes.get(address.upper(), []))


def get_entity_auto_update_manager(hass: HomeAssistant) -> EntityAutoUpdateManager:
    domain_data = hass.data.setdefault(DOMAIN, {})
    manager = domain_data.get(DATA_KEY)
    if manager is None:
        manager = EntityAutoUpdateManager(hass)
        domain_data[DATA_KEY] = manager
    return manager
