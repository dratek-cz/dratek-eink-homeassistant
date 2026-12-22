"""Safeguard against a gateway that has seized up.

What was observed on real hardware (ESP32, firmware 0.1.76-gateway, after some
24 days of uptime): the BLE scan stopped working. ``GET /api/scan`` answered in
a tenth of a second with ``device_count: 0`` instead of scanning for the whole
window, while ``/api/status`` kept answering normally. Home Assistant therefore
saw no display at all and every automatic refresh ended as "skipped".

Two layers of recovery:

* **Software restart** (the gateway still answers HTTP). The firmware has no
  restart command, but ``POST /api/config`` saves the network settings and
  restarts. The firmware's save routine was read from the bundled 0.1.76 images
  (ESP32 and ESP32-S3 are identical in this respect):

    - ``ssid``, ``password`` and ``hostname`` are written only when non-empty,
      so the empty password sent here leaves the stored one untouched;
    - ``dhcp`` is derived as "``ip`` is empty";
    - ``ip``, ``gateway``, ``subnet`` and ``dns`` are written as received.

  Sending back exactly what ``GET /api/config`` has just returned therefore
  changes nothing. It is done only for firmware that was checked this way, and
  only when the GET answer is complete and consistent with ``/api/status``.

* **Hard restart** (no HTTP answer, or the software restart did not help): an
  optional ``switch.*`` entity powering the gateway is turned off, and after ten
  seconds on again. Turning it on again is guaranteed: the pending cycle is
  persisted before the switch is touched, restored in a ``finally`` block and,
  should Home Assistant die in between, picked up after the next start.

A second way of seizing up was seen a few days later: the gateway kept
answering HTTP and kept accepting transfers, but never reached any display
again - dozens of "BLE connection failed after retries" per hour on all of
them, without its own scan-assisted connect ever seeing the target. It is
recognised from a run of failed transfers without a single success (see
``judge_transfers``); a single display that is out of range or short of battery
is never enough.

Automatic restarts are off unless switched on, limited to one per six hours and
three per day for each gateway, and never repeated after one that did not help
until the gateway has proved to work again. Nothing is ever restarted while a
transfer or an OTA update runs. Optionally, also off by default, a gateway is
restarted preventively at a quiet moment of the night after some days of
uptime.
"""

from __future__ import annotations

import asyncio
import ipaddress
import json
import logging
import re
import time
from datetime import timedelta
from typing import Any

from .const import DOMAIN
from .routing import is_pro_chip

_LOGGER = logging.getLogger(__name__)

WATCHDOG_DATA_KEY = "gateway_watchdog"
SCAN_OBSERVER_KEY = "gateway_scan_observer"
TRANSFER_OBSERVER_KEY = "gateway_transfer_observer"
STORE_KEY = "dratek_eink.gateway_watchdog"
STORE_VERSION = 1

# Firmware whose POST /api/config handling was verified (see the module text).
# A new firmware release has to be checked again before it is added here.
VERIFIED_RESTART_FIRMWARES = frozenset({"0.1.76-gateway"})

TICK_SECONDS = 30
# A scan that ends in less than this share of its window with nothing heard did
# not really scan. Very short windows are too close to network jitter to judge.
FAST_SCAN_FRACTION = 0.5
MIN_JUDGED_SCAN_SECONDS = 4
# Stuck: this many suspicious scans in a row, counted at most once a minute,
# spread over at least five minutes.
SUSPECT_SCANS_REQUIRED = 3
SUSPECT_MIN_SPACING_SECONDS = 60
SUSPECT_MIN_SPAN_SECONDS = 300
SUSPECT_MAX_GAP_SECONDS = 1800
MIN_UPTIME_SECONDS = 600
# Dead: this many failed status probes in a row over at least five minutes.
DEAD_PROBES_REQUIRED = 6
DEAD_MIN_SPAN_SECONDS = 300
DEAD_MAX_GAP_SECONDS = 900
# The watchdog scans by itself when nobody else has for this long.
SELF_SCAN_IDLE_SECONDS = 330
SELF_SCAN_SUSPECT_SECONDS = 100
SELF_SCAN_SECONDS = 8

# Failed transfers. Only failures the gateway reports for the BLE side count;
# a lost upload or a payload it refused says nothing about its radio.
BLE_FAILURE_ERRORS = frozenset(
    {"ble_transfer_failed", "gateway_transfer_timeout", "transfer_watchdog_timeout"}
)
BLE_CONNECT_FAILED_LINE = "BLE connection failed after retries."
# Any of these in the log: the gateway heard or even reached the display.
BLE_HEARD_LINES = (
    "Target display seen in scan",
    "transfer service did not answer discovery",
    "Using service ",
    "Requesting block size",
    "Display accepted block",
)
TRANSFER_MAX_GAP_SECONDS = 3 * 3600
TRANSFER_DEDUPE_SECONDS = 45
TRANSFER_EVENTS_KEPT = 200
# "Deaf" failures (never heard the display) on two displays. Longer than half an
# hour, so that a healthy display refreshed every 30 minutes gets to speak first.
MULTI_DEAF_PER_DISPLAY = 2
MULTI_DEAF_TOTAL = 6
MULTI_DEAF_SPAN_SECONDS = 40 * 60
# Any BLE failure on two displays: slower, since the radio does hear something.
MULTI_ANY_PER_DISPLAY = 3
MULTI_ANY_TOTAL = 12
MULTI_ANY_SPAN_SECONDS = 90 * 60
# One display only: suspicion; a restart only if the gateway serves no other
# display and its scans hear no Bluetooth device at all.
SINGLE_DEAF_TOTAL = 6
SINGLE_SPAN_SECONDS = 2 * 3600
# Full-length scans that hear nothing at all.
SILENT_SCANS_REQUIRED = 3
SILENT_SPAN_SECONDS = 600
SILENT_ADVICE_SCANS = 12
SILENT_ADVICE_SPAN_SECONDS = 3600
# After a restart because of failed transfers: this much more of the same,
# without one success, means it did not help.
PROOF_FAILURES = 4
PROOF_SPAN_SECONDS = 600
PROOF_EXPIRES_SECONDS = 24 * 3600

PREVENTIVE_DAY_CHOICES = (0, 2, 3, 7, 14)
PREVENTIVE_HOURS = range(2, 5)
PREVENTIVE_IDLE_SECONDS = 120
PREVENTIVE_RETRY_SECONDS = 3600

AUTO_MIN_INTERVAL_SECONDS = 6 * 3600
AUTO_MAX_PER_DAY = 3
DAY_SECONDS = 24 * 3600
MANUAL_MIN_INTERVAL_SECONDS = 60
DEFER_BUSY_SECONDS = 120
DEFER_REFUSED_SECONDS = 1800

LOCK_WAIT_SECONDS = 20
HTTP_TIMEOUT_SECONDS = 8
REBOOT_SETTLE_SECONDS = 5
REBOOT_POLL_SECONDS = 3
REBOOT_WAIT_SECONDS = 90
POWER_ON_WAIT_SECONDS = 120
VERIFY_SETTLE_SECONDS = 10
VERIFY_RETRY_SECONDS = 20
VERIFY_ATTEMPTS = 4
VERIFY_FAST_SCANS_TO_FAIL = 2
PLUG_OFF_SECONDS = 10
PLUG_CALL_TIMEOUT_SECONDS = 30
PLUG_RESTORE_ATTEMPTS = 5
PLUG_RESTORE_RETRY_SECONDS = 2
PLUG_ALERT_AFTER_SECONDS = 120

# Anything not listed counts as "busy": an unknown phase must never be restarted.
IDLE_TRANSFER_STATES = frozenset(
    {"", "idle", "succeeded", "failed", "cancelled", "transfer_cancelled"}
)
IDLE_OTA_STATES = frozenset(
    {"", "idle", "failed", "error", "succeeded", "success", "done", "completed"}
)

SWITCH_ENTITY_PATTERN = re.compile(r"^switch\.[a-z0-9_]+$")
CONFIG_TEXT_KEYS = ("hostname", "ssid", "ip", "gateway", "subnet", "dns")
LOW_HEAP_EVIDENCE_BYTES = 16 * 1024
STATIC_CONFIG_MIN_FREE_BLOCK = 4 * 1024


# --------------------------------------------------------------- pure rules ---


def classify_scan(
    requested_seconds: Any,
    declared_seconds: Any,
    elapsed_seconds: float,
    device_count: int,
) -> str:
    """One successfully read scan.

    "healthy" heard something, "empty" ran its window and heard nothing,
    "suspect" ended at once with nothing, "neutral" cannot be judged.
    """
    if device_count > 0:
        return "healthy"
    try:
        window = float(requested_seconds)
    except (TypeError, ValueError):
        return "neutral"
    try:
        declared = float(declared_seconds)
        if declared > 0:
            window = min(window, declared)
    except (TypeError, ValueError):
        pass
    if window < MIN_JUDGED_SCAN_SECONDS:
        return "neutral"
    # A scan that ran its full window and heard nothing is a normal answer on
    # its own: the displays may simply be out of range or asleep.
    return "suspect" if elapsed_seconds < window * FAST_SCAN_FRACTION else "empty"


class Streak:
    """Consecutive bad observations, counted at most once per ``spacing``."""

    def __init__(self, required: int, span: float, spacing: float, max_gap: float) -> None:
        self.required = required
        self.span = span
        self.spacing = spacing
        self.max_gap = max_gap
        self.reset()

    def reset(self) -> None:
        self.count = 0
        self.first: float | None = None
        self.last: float | None = None
        self._counted_at: float | None = None

    def add(self, now: float) -> None:
        if self.last is not None and not 0 <= now - self.last <= self.max_gap:
            self.reset()
        if self.first is None:
            self.first = now
        self.last = now
        if self._counted_at is None or now - self._counted_at >= self.spacing:
            self.count += 1
            self._counted_at = now

    def confirmed(self, now: float) -> bool:
        if self.first is None or self.last is None or now - self.last > self.max_gap:
            return False
        return self.count >= self.required and self.last - self.first >= self.span


def new_scan_streak() -> Streak:
    return Streak(
        SUSPECT_SCANS_REQUIRED,
        SUSPECT_MIN_SPAN_SECONDS,
        SUSPECT_MIN_SPACING_SECONDS,
        SUSPECT_MAX_GAP_SECONDS,
    )


def new_dead_streak() -> Streak:
    return Streak(DEAD_PROBES_REQUIRED, DEAD_MIN_SPAN_SECONDS, 1, DEAD_MAX_GAP_SECONDS)


def new_silent_streak() -> Streak:
    return Streak(
        SILENT_SCANS_REQUIRED,
        SILENT_SPAN_SECONDS,
        SUSPECT_MIN_SPACING_SECONDS,
        SUSPECT_MAX_GAP_SECONDS,
    )


def classify_transfer_failure(error: Any, log: Any) -> str:
    """"deaf", "heard" or "" (says nothing about the gateway's radio)."""
    if str(error or "") not in BLE_FAILURE_ERRORS:
        return ""
    text = "\n".join(str(line) for line in (log or []))
    if BLE_CONNECT_FAILED_LINE not in text:
        return "heard"
    return "heard" if any(line in text for line in BLE_HEARD_LINES) else "deaf"


class FailureSeries:
    """Failed transfers through one gateway since its last successful one."""

    def __init__(self) -> None:
        self.events: list[tuple[float, str, bool]] = []

    def reset(self) -> None:
        self.events = []

    def add(self, now: float, address: str, deaf: bool) -> None:
        if self.events and not 0 <= now - self.events[-1][0] <= TRANSFER_MAX_GAP_SECONDS:
            self.reset()
        address = str(address).upper()
        # A burst of retries against one display is one observation.
        if any(
            item[1] == address and now - item[0] < TRANSFER_DEDUPE_SECONDS
            for item in self.events[-10:]
        ):
            return
        self.events = [*self.events, (now, address, deaf)][-TRANSFER_EVENTS_KEPT:]

    @property
    def first(self) -> float | None:
        return self.events[0][0] if self.events else None

    @property
    def addresses(self) -> set[str]:
        return {item[1] for item in self.events}

    def minutes(self, now: float) -> int:
        return int((now - self.events[0][0]) // 60) if self.events else 0


def _enough(
    events: list[tuple[float, str, bool]], per_display: int, total: int, span: float
) -> bool:
    counts: dict[str, int] = {}
    for _at, address, _deaf in events:
        counts[address] = counts.get(address, 0) + 1
    return (
        sum(1 for count in counts.values() if count >= per_display) >= 2
        and len(events) >= total
        and events[-1][0] - events[0][0] >= span
    )


def judge_transfers(
    series: FailureSeries,
    now: float,
    *,
    displays_served: int,
    heard_by_scan: set[str],
    silent_scans: bool,
) -> str:
    """"stuck", "suspect" (tell the user, restart nothing) or ""."""
    events = series.events
    if not events or now - events[-1][0] > TRANSFER_MAX_GAP_SECONDS:
        return ""
    deaf = [item for item in events if item[2]]
    if len(series.addresses) >= 2:
        # A gateway whose own scans hear those displays is not deaf to them.
        if not (series.addresses & heard_by_scan) and deaf and _enough(
            deaf, MULTI_DEAF_PER_DISPLAY, MULTI_DEAF_TOTAL, MULTI_DEAF_SPAN_SECONDS
        ):
            return "stuck"
        if _enough(events, MULTI_ANY_PER_DISPLAY, MULTI_ANY_TOTAL, MULTI_ANY_SPAN_SECONDS):
            return "stuck"
        return ""
    if len(deaf) < SINGLE_DEAF_TOTAL or deaf[-1][0] - deaf[0][0] < SINGLE_SPAN_SECONDS:
        return ""
    if displays_served <= 1 and silent_scans and not heard_by_scan:
        return "stuck"
    return "suspect"


def is_pro_gateway(gateway: dict[str, Any] | None) -> bool:
    """A DRATEK Gateway PRO (Raspberry Pi service): not restartable like an ESP32."""
    if not isinstance(gateway, dict):
        return False
    status = gateway.get("status") if isinstance(gateway.get("status"), dict) else {}
    discovery = gateway.get("discovery") if isinstance(gateway.get("discovery"), dict) else {}
    return is_pro_chip(status.get("chip") or gateway.get("chip") or discovery.get("chip"))


def busy_reason(status: dict[str, Any]) -> str:
    """Why this gateway must not be restarted right now, or ""."""
    if str(status.get("transfer_status") or "").strip().lower() not in IDLE_TRANSFER_STATES:
        return "transfer_running"
    # A Raspberry Pi gateway carries several jobs at once and has no single
    # transfer_status; anything it is writing or has accepted counts as running,
    # connecting included.
    for key in ("active_transfers", "queued"):
        value = status.get(key)
        if not isinstance(value, bool) and isinstance(value, (int, float)) and value > 0:
            return "transfer_running"
    if str(status.get("ota_status") or "").strip().lower() not in IDLE_OTA_STATES:
        return "ota_running"
    return ""


def uptime_seconds(status: dict[str, Any]) -> float | None:
    value = status.get("uptime_ms")
    if isinstance(value, bool) or not isinstance(value, (int, float)) or value < 0:
        return None
    return value / 1000.0


def restart_allowed(attempts: list[float], now: float) -> tuple[bool, float]:
    """Whether an automatic restart may happen, and otherwise from when."""
    recent = sorted(float(item) for item in attempts if now - float(item) < DAY_SECONDS)
    next_at = 0.0
    if recent:
        next_at = recent[-1] + AUTO_MIN_INTERVAL_SECONDS
    if len(recent) >= AUTO_MAX_PER_DAY:
        next_at = max(next_at, recent[-AUTO_MAX_PER_DAY] + DAY_SECONDS)
    return (now >= next_at, 0.0 if now >= next_at else next_at)


class UnsafeRestart(Exception):
    """The configuration cannot be sent back without risking a change."""

    def __init__(self, code: str) -> None:
        super().__init__(code)
        self.code = code


def _clean_text(value: str) -> bool:
    return "�" not in value and all(ord(char) >= 32 and ord(char) != 127 for char in value)


def _ipv4(value: str) -> bool:
    try:
        return str(ipaddress.IPv4Address(value)) == value and value != "0.0.0.0"
    except ValueError:
        return False


def build_restart_body(config: Any, status: dict[str, Any]) -> dict[str, str]:
    """The POST /api/config body that restarts the gateway and changes nothing.

    Raises UnsafeRestart for any answer that is incomplete, odd or disagrees
    with what /api/status says the gateway is running with.
    """
    if not isinstance(config, dict) or config.get("ok") is not True:
        raise UnsafeRestart("config_incomplete")
    if any(not isinstance(config.get(key), str) for key in CONFIG_TEXT_KEYS):
        raise UnsafeRestart("config_incomplete")
    dhcp = config.get("dhcp")
    if not isinstance(dhcp, bool):
        raise UnsafeRestart("config_incomplete")
    hostname = config["hostname"]
    ssid = config["ssid"]
    if not hostname.strip() or len(hostname) > 63 or not _clean_text(hostname):
        raise UnsafeRestart("config_incomplete")
    if not ssid or len(ssid.encode("utf-8")) > 32 or not _clean_text(ssid):
        raise UnsafeRestart("config_incomplete")
    if hostname != status.get("hostname"):
        raise UnsafeRestart("config_mismatch")
    if isinstance(status.get("dhcp"), bool) and status["dhcp"] != dhcp:
        raise UnsafeRestart("config_mismatch")
    ip, gateway, subnet, dns = (config[key] for key in ("ip", "gateway", "subnet", "dns"))
    if dhcp:
        # The firmware decides DHCP by an empty address; a stored address next
        # to dhcp=true would not survive the round trip unchanged.
        if ip != "":
            raise UnsafeRestart("config_mismatch")
        if any(value and not _ipv4(value) for value in (gateway, subnet, dns)):
            raise UnsafeRestart("config_incomplete")
    else:
        if not all(_ipv4(value) for value in (ip, gateway, subnet)) or (dns and not _ipv4(dns)):
            raise UnsafeRestart("config_incomplete")
        if status.get("ip") != ip:
            raise UnsafeRestart("config_mismatch")
        block = status.get("largest_free_block")
        # An address that cannot be allocated on the ESP32 would arrive empty
        # and silently switch a static gateway to DHCP.
        if isinstance(block, int) and block < STATIC_CONFIG_MIN_FREE_BLOCK:
            raise UnsafeRestart("low_memory")
    # The same fields, in the same order, as the gateway's own web page sends.
    return {
        "hostname": hostname,
        "ssid": ssid,
        "password": "",
        "ip": ip,
        "gateway": gateway,
        "subnet": subnet,
        "dns": dns,
    }


def config_fingerprint(config: dict[str, Any]) -> tuple[Any, ...]:
    return (config.get("dhcp"), *(config.get(key) for key in CONFIG_TEXT_KEYS))


# ------------------------------------------------------------------- texts ---

_TEXTS = {
    "cs": {
        "title": "DRATEK eInk: {name}",
        "restarting_stuck": "Gateway {name} se zasekla (BLE sken nic nevrací), restartuji ji.",
        "restarting_dead": "Gateway {name} neodpovídá, restartuji ji přes zásuvku.",
        "restarting_manual": "Restartuji gateway {name}.",
        "failed": "Gateway {name}: restart nepomohl. Vytáhněte ji na 10 sekund ze zásuvky a zapojte zpět. Automaticky ji už restartovat nebudu, dokud znovu nezačne fungovat.",
        "restarting_transfers": "Gateway {name} se zřejmě zasekla (na displeje se nedaří zapsat), restartuji ji.",
        "disabled_transfers": "Gateway {name} se zřejmě zasekla: už {minutes} minut se přes ni nepodařil žádný zápis na displeje. Automatický restart je vypnutý: restartujte ji v panelu DRATEK eInk (Připojení, Gatewaye), nebo ji vytáhněte na 10 sekund ze zásuvky.",
        "failed_writes": "Gateway {name}: ani po restartu se na displeje nedaří zapsat. Automaticky ji už restartovat nebudu, dokud se zápis nepovede. Zkontrolujte displeje (baterie, vzdálenost) a vytáhněte gateway na 10 sekund ze zásuvky.",
        "suspect_single": "Gateway {name}: už {minutes} minut se nedaří zápis na displej. Zkontrolujte jeho baterii a vzdálenost; pokud je v pořádku, restartujte gateway v panelu DRATEK eInk (Připojení, Gatewaye).",
        "suspect_silent": "Gateway {name} už {minutes} minut neslyší přes Bluetooth vůbec nic. Pokud jsou displeje v dosahu, restartujte ji v panelu DRATEK eInk (Připojení, Gatewaye).",
        "limit": "Gateway {name} je zaseknutá nebo neodpovídá a limit automatických restartů (1 za 6 hodin, 3 za den) je vyčerpaný. Vytáhněte ji na 10 sekund ze zásuvky.",
        "disabled": "Gateway {name} je zaseknutá nebo neodpovídá. Automatický restart je vypnutý: restartujte ji v panelu DRATEK eInk (Připojení, Gatewaye), nebo ji vytáhněte ze zásuvky.",
        "dead_manual": "Gateway {name} neodpovídá a nelze ji restartovat na dálku. Zkontrolujte napájení, vytáhněte ji na 10 sekund ze zásuvky a zapojte zpět.",
        "refused": "Gateway {name} se zasekla, ale bezpečný restart na dálku teď není možný ({code}). Vytáhněte ji na 10 sekund ze zásuvky.",
        "plug_title": "DRATEK eInk: zásuvka gatewaye",
        "plug_off": "Zásuvku {entity} (gateway {name}) se nepodařilo znovu zapnout. Zapněte ji prosím ručně; integrace to bude dál zkoušet.",
    },
    "en": {
        "title": "DRATEK eInk: {name}",
        "restarting_stuck": "Gateway {name} has seized up (its BLE scan returns nothing), restarting it.",
        "restarting_dead": "Gateway {name} does not answer, restarting it through its smart plug.",
        "restarting_manual": "Restarting gateway {name}.",
        "failed": "Gateway {name}: the restart did not help. Unplug it for 10 seconds and plug it back in. It will not be restarted automatically again until it works.",
        "restarting_transfers": "Gateway {name} seems to have seized up (writing to displays fails), restarting it.",
        "disabled_transfers": "Gateway {name} seems to have seized up: not a single write to a display has succeeded through it for {minutes} minutes. Automatic restart is off: restart it in the DRATEK eInk panel (Connection, Gateways) or unplug it for 10 seconds.",
        "failed_writes": "Gateway {name}: writing to displays still fails after the restart. It will not be restarted automatically again until a write succeeds. Check the displays (battery, distance) and unplug the gateway for 10 seconds.",
        "suspect_single": "Gateway {name}: writing to a display has been failing for {minutes} minutes. Check its battery and distance; if it is fine, restart the gateway in the DRATEK eInk panel (Connection, Gateways).",
        "suspect_silent": "Gateway {name} has heard nothing at all over Bluetooth for {minutes} minutes. If the displays are in range, restart it in the DRATEK eInk panel (Connection, Gateways).",
        "limit": "Gateway {name} is stuck or not answering and the automatic restart limit (1 per 6 hours, 3 per day) is used up. Unplug it for 10 seconds.",
        "disabled": "Gateway {name} is stuck or not answering. Automatic restart is off: restart it in the DRATEK eInk panel (Connection, Gateways) or unplug it.",
        "dead_manual": "Gateway {name} does not answer and cannot be restarted remotely. Check its power, unplug it for 10 seconds and plug it back in.",
        "refused": "Gateway {name} has seized up, but a safe remote restart is not possible right now ({code}). Unplug it for 10 seconds.",
        "plug_title": "DRATEK eInk: gateway smart plug",
        "plug_off": "The switch {entity} (gateway {name}) could not be turned on again. Please turn it on by hand; the integration keeps trying.",
    },
}


def notification_text(language: str, key: str, **values: Any) -> str:
    table = _TEXTS["cs" if str(language or "").lower().startswith("cs") else "en"]
    return table[key].format(**values)


# ----------------------------------------------------------------- runtime ---


class _Runtime:
    """What is only true for the running process."""

    def __init__(self) -> None:
        self.scan = new_scan_streak()
        self.dead = new_dead_streak()
        self.silent = new_silent_streak()
        self.transfers = FailureSeries()
        # Display address -> when a scan of this gateway last heard it.
        self.heard: dict[str, float] = {}
        self.suspicion = ""
        self.last_transfer_at: float = 0.0
        self.preventive_after: float = 0.0
        self.last_scan_at: float | None = None
        self.last_checked_at: int = 0
        self.last_uptime: float | None = None
        self.incident: dict[str, Any] | None = None
        self.task: asyncio.Task | None = None
        self.scan_task: asyncio.Task | None = None
        self.last_refusal: dict[str, Any] | None = None
        self.last_manual_at: float = 0.0
        # An unfinished power cycle is reported once, not on every retry.
        self.plug_logged = False
        self.plug_alerted = False


class _Attempt:
    def __init__(self, reason: str, manual: bool) -> None:
        self.reason = reason
        self.manual = manual
        self.recorded = False
        self.methods: list[str] = []
        # Set when failed transfers are the trouble: only a write proves a cure.
        self.transfers = reason == "transfers"


class ManualRestartError(Exception):
    def __init__(self, code: str) -> None:
        super().__init__(code)
        self.code = code


class SettingsError(ValueError):
    def __init__(self, code: str) -> None:
        super().__init__(code)
        self.code = code


class GatewayWatchdog:
    def __init__(self, hass: Any) -> None:
        self.hass = hass
        self._store: Any = None
        self._records: dict[str, dict[str, Any]] = {}
        self._runtime: dict[str, _Runtime] = {}
        self._gateways: dict[str, dict[str, Any]] = {}
        self._preferences: dict[str, str] = {}
        self._unsubscribe: Any = None
        self._ticking = False
        self._tick_task: asyncio.Task | None = None
        self._started = False
        self._stopped = False
        # Set when the stored limits cannot be read: no automatic restart then.
        self._store_broken = False
        self._save_lock = asyncio.Lock()

    # Overridable in tests.
    def _now(self) -> float:
        return time.time()

    async def _sleep(self, seconds: float) -> None:
        await asyncio.sleep(seconds)

    # ------------------------------------------------------------ lifecycle ---

    async def async_start(self) -> None:
        if self._started:
            return
        from homeassistant.helpers.event import async_track_time_interval
        from homeassistant.helpers.storage import Store

        self._started = True
        self._stopped = False
        self._store = Store(self.hass, STORE_VERSION, STORE_KEY)
        await self._load()
        domain_data = self.hass.data.setdefault(DOMAIN, {})
        domain_data[SCAN_OBSERVER_KEY] = self.observe_scan
        domain_data[TRANSFER_OBSERVER_KEY] = self.observe_transfer

        async def _interval(_now: Any = None) -> None:
            await self.async_tick()

        self._unsubscribe = async_track_time_interval(
            self.hass, _interval, timedelta(seconds=TICK_SECONDS)
        )
        # The first pass turns a switch left off by an interrupted power cycle
        # back on; it is repeated every tick until that succeeds.
        self._tick_task = self._spawn(self.async_tick(), "watchdog first tick")

    async def async_stop(self) -> None:
        """Stop cleanly. A power cycle in progress turns its switch on first."""
        self._started = False
        self._stopped = True
        if self._unsubscribe is not None:
            self._unsubscribe()
            self._unsubscribe = None
        self.hass.data.get(DOMAIN, {}).pop(SCAN_OBSERVER_KEY, None)
        self.hass.data.get(DOMAIN, {}).pop(TRANSFER_OBSERVER_KEY, None)
        tasks = [self._tick_task] if self._tick_task else []
        for runtime in self._runtime.values():
            tasks.extend(task for task in (runtime.task, runtime.scan_task) if task)
        tasks = [task for task in tasks if not task.done()]
        for task in tasks:
            task.cancel()
        if tasks:
            await asyncio.gather(*tasks, return_exceptions=True)

    def _spawn(self, coroutine: Any, name: str) -> asyncio.Task:
        create = getattr(self.hass, "async_create_background_task", None)
        if callable(create):
            return create(coroutine, f"{DOMAIN} {name}")
        return self.hass.async_create_task(coroutine)

    async def _load(self) -> None:
        try:
            data = await self._store.async_load()
        except Exception:
            _LOGGER.exception(
                "Gateway watchdog state cannot be read; automatic restarts stay off."
            )
            self._store_broken = True
            return
        stored = data.get("gateways") if isinstance(data, dict) else None
        for gateway_id, raw in (stored or {}).items():
            if not isinstance(raw, dict):
                continue
            record = self._record(str(gateway_id))
            record["auto"] = raw.get("auto") is True
            plug = str(raw.get("plug_entity") or "")
            record["plug_entity"] = plug if SWITCH_ENTITY_PATTERN.match(plug) else ""
            record["attempts"] = [
                float(item) for item in raw.get("attempts") or []
                if isinstance(item, (int, float))
            ][-10:]
            record["saw_devices_at"] = float(raw.get("saw_devices_at") or 0)
            days = raw.get("preventive_days")
            record["preventive_days"] = days if days in PREVENTIVE_DAY_CHOICES else 0
            for key in ("latch", "awaiting_proof"):
                value = raw.get(key)
                if isinstance(value, dict) and isinstance(value.get("at"), (int, float)):
                    record[key] = value
            last = raw.get("last_restart")
            if isinstance(last, dict):
                if last.get("result") == "running":
                    last = {**last, "result": "interrupted"}
                record["last_restart"] = last
            pending = raw.get("pending_power_cycle")
            if isinstance(pending, dict) and SWITCH_ENTITY_PATTERN.match(
                str(pending.get("entity_id") or "")
            ):
                record["pending_power_cycle"] = pending

    def _record(self, gateway_id: str) -> dict[str, Any]:
        record = self._records.get(gateway_id)
        if record is None:
            record = {
                "auto": False,
                "plug_entity": "",
                "attempts": [],
                "last_restart": None,
                "saw_devices_at": 0.0,
                "pending_power_cycle": None,
                "preventive_days": 0,
                # A restart that did not help: no further automatic one until
                # the gateway proves to work.
                "latch": None,
                # Restarted because of failed transfers, no write seen yet.
                "awaiting_proof": None,
            }
            self._records[gateway_id] = record
        return record

    def _run(self, gateway_id: str) -> _Runtime:
        runtime = self._runtime.get(gateway_id)
        if runtime is None:
            runtime = self._runtime[gateway_id] = _Runtime()
        return runtime

    async def _save(self) -> None:
        if self._store is None or self._store_broken:
            return
        async with self._save_lock:
            await self._store.async_save(
                {"gateways": {key: dict(value) for key, value in self._records.items()}}
            )

    async def _save_quietly(self) -> None:
        try:
            await self._save()
        except Exception:
            _LOGGER.exception("Gateway watchdog state could not be saved.")

    # --------------------------------------------------------- observations ---

    def observe_scan(
        self,
        gateway_id: str,
        requested_seconds: Any,
        declared_seconds: Any,
        elapsed_seconds: float,
        device_count: int,
        addresses: Any = (),
    ) -> None:
        """Called by async_scan_gateway for every scan it could read."""
        runtime = self._run(gateway_id)
        now = self._now()
        for address in addresses or ():
            runtime.heard[str(address).upper()] = now
        if len(runtime.heard) > 500:
            runtime.heard = {
                key: value for key, value in runtime.heard.items()
                if now - value < TRANSFER_MAX_GAP_SECONDS
            }
        # A running recovery judges its own verification scans.
        if runtime.task is not None and not runtime.task.done():
            return
        verdict = classify_scan(requested_seconds, declared_seconds, elapsed_seconds, device_count)
        if verdict == "neutral":
            return
        runtime.last_scan_at = now
        if verdict == "suspect":
            runtime.scan.add(now)
            return
        suspected = runtime.scan.count >= 2
        runtime.scan.reset()
        if verdict == "empty":
            runtime.silent.add(now)
        else:
            runtime.silent.reset()
            record = self._record(gateway_id)
            if now - float(record.get("saw_devices_at") or 0) > 3600:
                record["saw_devices_at"] = now
                self._spawn(self._save_quietly(), "watchdog save")
        # A scan that ran again ends a stalled-scan or no-answer trouble. It says
        # nothing about failing transfers.
        if self._healthy_evidence(gateway_id, ("fast_scan", "dead")):
            runtime.dead.reset()
        elif suspected:
            # Retries were already held back for it; let them go again.
            self._resume(gateway_id)

    def observe_transfer(
        self, gateway_id: str, address: str, ok: bool, error: Any = "", log: Any = ()
    ) -> None:
        """Called by async_send_gateway_payload with how a transfer job ended."""
        runtime = self._run(gateway_id)
        now = self._now()
        runtime.last_transfer_at = now
        if ok:
            suspected = runtime.scan.count >= 2
            runtime.transfers.reset()
            runtime.silent.reset()
            runtime.scan.reset()
            record = self._record(gateway_id)
            changed = now - float(record.get("saw_devices_at") or 0) > 3600
            if changed:
                record["saw_devices_at"] = now
            if record.get("awaiting_proof"):
                self._settle_proof(gateway_id, "recovered", "write_ok")
                changed = True
            if runtime.task is None or runtime.task.done():
                changed = bool(record.get("latch")) or changed
                if not self._healthy_evidence(gateway_id, ("fast_scan", "dead", "transfers")):
                    self._clear_suspicion(gateway_id)
                    if suspected:
                        self._resume(gateway_id)
            if changed:
                self._spawn(self._save_quietly(), "watchdog save")
            return
        kind = classify_transfer_failure(error, log)
        # Failures during a restart of our own making prove nothing.
        if not kind or (runtime.task is not None and not runtime.task.done()):
            return
        runtime.transfers.add(now, address, kind == "deaf")

    def _healthy_evidence(self, gateway_id: str, causes: tuple[str, ...]) -> bool:
        """The gateway showed it works: end the trouble of those causes."""
        runtime = self._run(gateway_id)
        record = self._record(gateway_id)
        latch = record.get("latch")
        if latch and latch.get("cause") in causes:
            record["latch"] = None
            if runtime.incident is None:
                self._dismiss(gateway_id)
            self._spawn(self._save_quietly(), "watchdog save")
        if runtime.incident is not None and runtime.incident.get("cause") in causes:
            self._recovered(gateway_id)
            return True
        return False

    def _settle_proof(self, gateway_id: str, result: str, detail: str) -> None:
        record = self._record(gateway_id)
        record["awaiting_proof"] = None
        last = record.get("last_restart")
        if isinstance(last, dict) and last.get("result") == "waiting":
            last["result"] = result
            last["detail"] = detail

    def _clear_suspicion(self, gateway_id: str) -> None:
        runtime = self._run(gateway_id)
        if runtime.suspicion:
            runtime.suspicion = ""
            if runtime.incident is None:
                self._dismiss(gateway_id)

    def _displays_served(self, gateway_id: str) -> int:
        """Configured displays that are written through this gateway."""
        addresses = {
            str(address).upper()
            for address, value in self._preferences.items() if value == gateway_id
        }
        manager = self.hass.data.get(DOMAIN, {}).get("entity_auto_update_manager")
        for address, config in (getattr(manager, "_configs", None) or {}).items():
            key = str(address).upper()
            if key.startswith("VR:TU:AL:") or self._preferences.get(key) not in (None, "", gateway_id):
                continue
            if str(config.get("gateway_id") or "") == gateway_id or len(self._gateways) == 1:
                addresses.add(key)
        return len(addresses)

    def _transfer_verdict(self, gateway_id: str) -> str:
        runtime = self._run(gateway_id)
        now = self._now()
        since = runtime.transfers.first
        if since is None:
            return ""
        return judge_transfers(
            runtime.transfers,
            now,
            displays_served=self._displays_served(gateway_id),
            heard_by_scan={
                address for address, at in runtime.heard.items() if at >= since
            } & runtime.transfers.addresses,
            silent_scans=runtime.silent.confirmed(now),
        )

    async def _expects_devices(self, gateway_id: str) -> bool:
        """Has this gateway ever heard anything, or should it be serving displays?"""
        if float(self._record(gateway_id).get("saw_devices_at") or 0) > 0:
            return True
        if gateway_id in self._preferences.values():
            return True
        manager = self.hass.data.get(DOMAIN, {}).get("entity_auto_update_manager")
        for address, config in (getattr(manager, "_configs", None) or {}).items():
            if str(address).upper().startswith("VR:TU:AL:"):
                continue
            if str(config.get("gateway_id") or "") == gateway_id:
                return True
            if len(self._gateways) == 1 and self._preferences.get(str(address).upper()) != "local":
                return True
        from .const import DISCOVERY_CACHE_KEY

        for device in (self.hass.data.get(DISCOVERY_CACHE_KEY) or {}).values():
            if any(
                str(path.get("id") or "") == gateway_id
                for path in (device or {}).get("paths", [])
            ):
                return True
        return False

    # ----------------------------------------------------------------- tick ---

    async def async_tick(self) -> None:
        if self._ticking:
            return
        self._ticking = True
        try:
            from .gateway import async_load_gateways
            from .gateway_preferences import async_load_gateway_preferences

            gateways = await async_load_gateways(self.hass)
            self._gateways = {str(item.get("id")): item for item in gateways if item.get("id")}
            try:
                self._preferences = await async_load_gateway_preferences(self.hass)
            except Exception:
                _LOGGER.debug("Gateway preferences unavailable", exc_info=True)
            await self._restore_pending_plugs()
            await self._forget_removed()
            for gateway_id, gateway in self._gateways.items():
                if is_pro_gateway(gateway):
                    # The restart, plug and flash recovery below is an ESP32
                    # procedure. A Raspberry Pi service is supervised by systemd.
                    continue
                try:
                    await self._evaluate(gateway_id, gateway)
                except Exception:
                    _LOGGER.exception("Gateway watchdog check failed for %s", gateway_id)
        except Exception:
            _LOGGER.exception("Gateway watchdog tick failed")
        finally:
            self._ticking = False

    async def _forget_removed(self) -> None:
        removed = [
            gateway_id for gateway_id in set(self._records) | set(self._runtime)
            if gateway_id not in self._gateways
            and not (self._records.get(gateway_id) or {}).get("pending_power_cycle")
        ]
        for gateway_id in removed:
            runtime = self._runtime.pop(gateway_id, None)
            if runtime is not None:
                for task in (runtime.task, runtime.scan_task):
                    if task is not None and not task.done():
                        task.cancel()
            self._records.pop(gateway_id, None)
            self._dismiss(gateway_id)
        if removed:
            await self._save_quietly()

    async def _evaluate(self, gateway_id: str, gateway: dict[str, Any]) -> None:
        runtime = self._run(gateway_id)
        if runtime.task is not None and not runtime.task.done():
            return
        now = self._now()
        status = gateway.get("status") if isinstance(gateway.get("status"), dict) else {}
        checked_at = int(status.get("checked_at") or 0)
        if checked_at and checked_at != runtime.last_checked_at:
            runtime.last_checked_at = checked_at
            if status.get("ok"):
                suspected = runtime.dead.count >= 2
                runtime.dead.reset()
                uptime = uptime_seconds(status)
                if uptime is not None:
                    if runtime.last_uptime is not None and uptime < runtime.last_uptime:
                        suspected = suspected or runtime.scan.count >= 2
                        runtime.scan.reset()  # it restarted: old evidence is void
                    runtime.last_uptime = uptime
                    # Counted from when it was asked: a stored answer may be old.
                    self._forget_before_boot(gateway_id, checked_at - uptime)
                if not self._healthy_evidence(gateway_id, ("dead",)):
                    if suspected and runtime.incident is None:
                        self._resume(gateway_id)
            elif status.get("ok") is False and gateway.get("last_seen_at"):
                # Only a gateway that has answered before can "stop" answering.
                if self._ota_running(gateway_id):
                    runtime.dead.reset()
                else:
                    runtime.dead.add(now)

        self._check_proof(gateway_id, now)
        record = self._record(gateway_id)
        if runtime.dead.confirmed(now) and not status.get("ok"):
            if not runtime.incident or runtime.incident["kind"] != "dead":
                _LOGGER.warning(
                    "Gateway %s has not answered for %.0f s.",
                    gateway.get("name") or gateway_id, now - (runtime.dead.first or now),
                )
                previous = runtime.incident or {}
                runtime.incident = {
                    "kind": "dead", "cause": "dead", "since": previous.get("since", now),
                    # "It did not help" stays said; it is the same trouble.
                    "notified": previous.get("notified", ""),
                    "retry_after": previous.get("retry_after", 0.0),
                }
        elif status.get("ok"):
            if runtime.scan.confirmed(now) and runtime.incident is None:
                if await self._stuck_conditions(gateway_id, gateway):
                    _LOGGER.warning(
                        "Gateway %s has seized up: %d scans in a row ended at once with "
                        "nothing heard, although it answers its status.",
                        gateway.get("name") or gateway_id, runtime.scan.count,
                    )
                    self._open_incident(gateway_id, "stuck", "fast_scan")
            await self._judge_transfers(gateway_id, gateway)
            self._maybe_self_scan(gateway_id, status, now)

        # After a restart of Home Assistant the stored "it did not help" is
        # still true until the gateway shows otherwise.
        latch = record.get("latch")
        if latch and runtime.incident is None:
            cause = str(latch.get("cause") or "fast_scan")
            self._open_incident(gateway_id, "dead" if cause == "dead" else "stuck", cause)

        if runtime.incident is not None:
            await self._handle_incident(gateway_id, gateway)
        else:
            await self._maybe_preventive(gateway_id, gateway, status)

    def _open_incident(self, gateway_id: str, kind: str, cause: str) -> None:
        runtime = self._run(gateway_id)
        runtime.suspicion = ""
        runtime.incident = {
            "kind": kind, "cause": cause, "since": self._now(),
            "notified": "", "retry_after": 0.0,
        }

    def _forget_before_boot(self, gateway_id: str, booted_at: float) -> None:
        """Whatever was observed before the gateway last started is over."""
        runtime = self._run(gateway_id)
        record = self._record(gateway_id)
        margin = 60
        latch = record.get("latch")
        restarted_latch = bool(latch) and booted_at > latch["at"] + margin
        first = runtime.transfers.first
        if first is not None and booted_at > first + margin:
            runtime.transfers.reset()
            runtime.silent.reset()
            self._clear_suspicion(gateway_id)
        waiting = record.get("awaiting_proof")
        if waiting and booted_at > waiting["at"] + margin:
            self._settle_proof(gateway_id, "unconfirmed", "restarted_again")
            self._spawn(self._save_quietly(), "watchdog save")
        if restarted_latch:
            record["latch"] = None
            self._spawn(self._save_quietly(), "watchdog save")
        incident = runtime.incident
        if incident is not None and (
            restarted_latch
            or (incident.get("cause") == "transfers" and booted_at > incident["since"] + margin)
        ):
            self._recovered(gateway_id)

    def _check_proof(self, gateway_id: str, now: float) -> None:
        """Did the restart for failed transfers help? Only writes can tell."""
        runtime = self._run(gateway_id)
        record = self._record(gateway_id)
        waiting = record.get("awaiting_proof")
        if not waiting:
            return
        events = runtime.transfers.events
        if len(events) >= PROOF_FAILURES and events[-1][0] - events[0][0] >= PROOF_SPAN_SECONDS:
            _LOGGER.error(
                "Gateway %s still writes nothing after its restart.", self._name(gateway_id)
            )
            self._settle_proof(gateway_id, "failed", "writes_still_fail")
            record["latch"] = {"at": now, "cause": "transfers"}
            self._open_incident(gateway_id, "stuck", "transfers")
            self._spawn(self._save_quietly(), "watchdog save")
        elif now - waiting["at"] > PROOF_EXPIRES_SECONDS:
            self._settle_proof(gateway_id, "unconfirmed", "no_transfer")
            self._spawn(self._save_quietly(), "watchdog save")

    async def _judge_transfers(self, gateway_id: str, gateway: dict[str, Any]) -> None:
        """Turn failed transfers or total silence into a trouble or an advice."""
        from .gateway import async_gateway_status

        runtime = self._run(gateway_id)
        record = self._record(gateway_id)
        now = self._now()
        if runtime.incident is not None or record.get("awaiting_proof") or record.get("latch"):
            return
        verdict = self._transfer_verdict(gateway_id)
        if verdict == "stuck":
            if self._ota_running(gateway_id):
                return
            fresh = await async_gateway_status(self.hass, gateway)
            uptime = uptime_seconds(fresh) if fresh.get("ok") else None
            if uptime is None or uptime <= MIN_UPTIME_SECONDS:
                return
            self._forget_before_boot(gateway_id, self._now() - uptime)
            # A success or a restart may have arrived while the status was read.
            if self._transfer_verdict(gateway_id) != "stuck" or runtime.incident is not None:
                return
            _LOGGER.warning(
                "Gateway %s seems to have seized up: %d failed transfers to %d displays in "
                "%d minutes and not one success.",
                gateway.get("name") or gateway_id, len(runtime.transfers.events),
                len(runtime.transfers.addresses), runtime.transfers.minutes(now),
            )
            self._open_incident(gateway_id, "stuck", "transfers")
            return
        suspicion, minutes = "", 0
        if verdict == "suspect":
            suspicion, minutes = "single_display", runtime.transfers.minutes(now)
        elif (
            runtime.silent.count >= SILENT_ADVICE_SCANS
            and runtime.silent.first is not None
            and runtime.silent.last is not None
            and runtime.silent.last - runtime.silent.first >= SILENT_ADVICE_SPAN_SECONDS
            and now - runtime.silent.last <= SUSPECT_MAX_GAP_SECONDS
            and await self._expects_devices(gateway_id)
        ):
            suspicion, minutes = "silent", int((now - runtime.silent.first) // 60)
        if not suspicion:
            self._clear_suspicion(gateway_id)
        elif runtime.suspicion != suspicion:
            # Told once; a change of the reason only shows in the panel.
            first = not runtime.suspicion
            runtime.suspicion = suspicion
            if first:
                self._notify(
                    gateway_id,
                    "suspect_single" if suspicion == "single_display" else "suspect_silent",
                    minutes=minutes,
                )

    def _local_hour(self) -> int:
        try:
            from homeassistant.util import dt as dt_util

            return int(dt_util.now().hour)
        except Exception:
            return time.localtime(self._now()).tm_hour

    async def _maybe_preventive(
        self, gateway_id: str, gateway: dict[str, Any], status: dict[str, Any]
    ) -> None:
        """The optional restart after some days of uptime, at a quiet moment."""
        runtime = self._run(gateway_id)
        record = self._record(gateway_id)
        days = record.get("preventive_days") or 0
        now = self._now()
        if not days or self._store_broken or record.get("awaiting_proof") or record.get("latch"):
            return
        if not status.get("ok") or busy_reason(status):
            return
        if status.get("firmware") not in VERIFIED_RESTART_FIRMWARES:
            return
        uptime = uptime_seconds(status)
        if uptime is None or uptime < days * DAY_SECONDS:
            return
        if now < runtime.preventive_after or self._local_hour() not in PREVENTIVE_HOURS:
            return
        failures = runtime.transfers.events
        if failures and now - failures[-1][0] < PREVENTIVE_RETRY_SECONDS:
            return
        if now - runtime.last_transfer_at < PREVENTIVE_IDLE_SECONDS:
            return
        if not restart_allowed(record["attempts"], now)[0]:
            return
        if self._ota_running(gateway_id) or await self._queue_pending(gateway):
            return
        runtime.preventive_after = now + PREVENTIVE_RETRY_SECONDS
        self._start_recovery(gateway_id, "preventive", manual=False)

    async def _stuck_conditions(self, gateway_id: str, gateway: dict[str, Any]) -> bool:
        from .gateway import async_gateway_status

        if not await self._expects_devices(gateway_id):
            return False
        if self._ota_running(gateway_id) or await self._queue_writing(gateway):
            return False
        fresh = await async_gateway_status(self.hass, gateway)
        if not fresh.get("ok") or busy_reason(fresh):
            return False
        uptime = uptime_seconds(fresh)
        return uptime is not None and uptime > MIN_UPTIME_SECONDS

    def _maybe_self_scan(self, gateway_id: str, status: dict[str, Any], now: float) -> None:
        runtime = self._run(gateway_id)
        if self._stopped or (runtime.scan_task is not None and not runtime.scan_task.done()):
            return
        # Sooner while something is suspected: to confirm it, or to see it end.
        interval = (
            SELF_SCAN_SUSPECT_SECONDS if runtime.scan.count or runtime.incident
            else SELF_SCAN_IDLE_SECONDS
        )
        if runtime.last_scan_at is None:
            runtime.last_scan_at = now - interval + TICK_SECONDS
            return
        if now - runtime.last_scan_at < interval or busy_reason(status):
            return
        if self._ota_running(gateway_id):
            return
        runtime.last_scan_at = now

        async def scan() -> None:
            from .gateway import async_scan_gateway

            try:
                await async_scan_gateway(self.hass, gateway_id, SELF_SCAN_SECONDS)
            except Exception:
                _LOGGER.debug("Watchdog scan failed", exc_info=True)

        runtime.scan_task = self._spawn(scan(), "watchdog scan")

    async def _handle_incident(self, gateway_id: str, gateway: dict[str, Any]) -> None:
        runtime = self._run(gateway_id)
        incident = runtime.incident
        if incident is None:
            return
        record = self._record(gateway_id)
        now = self._now()
        latch = record.get("latch")
        if latch:
            # A restart already did not help; repeating it would only go round.
            self._notify_once(
                gateway_id, "failed_writes" if latch.get("cause") == "transfers" else "failed"
            )
            return
        if not record["auto"] or self._store_broken:
            if incident.get("cause") == "transfers":
                self._notify_once(
                    gateway_id, "disabled_transfers",
                    minutes=self._run(gateway_id).transfers.minutes(now),
                )
            else:
                self._notify_once(gateway_id, "disabled")
            return
        allowed, _next_at = restart_allowed(record["attempts"], now)
        if not allowed:
            # "It did not help, unplug it" already says what the user has to do.
            if incident["notified"] not in ("failed", "failed_writes", "limit"):
                self._notify_once(gateway_id, "limit")
            return
        if now < incident["retry_after"]:
            return
        status = gateway.get("status") if isinstance(gateway.get("status"), dict) else {}
        plug = self._plug_usable(gateway_id)
        if incident["kind"] == "dead" and not plug:
            self._notify_once(gateway_id, "dead_manual")
            return
        if (
            incident["kind"] == "stuck"
            and status.get("firmware") not in VERIFIED_RESTART_FIRMWARES
            and not plug
        ):
            self._notify_once(gateway_id, "refused", code="unverified_firmware")
            return
        reason = "transfers" if incident.get("cause") == "transfers" else incident["kind"]
        self._start_recovery(gateway_id, reason, manual=False)

    # ------------------------------------------------------------- recovery ---

    def _start_recovery(self, gateway_id: str, reason: str, manual: bool) -> None:
        runtime = self._run(gateway_id)
        # A check that was still running while the integration unloaded must not
        # start anything nobody would stop.
        if self._stopped:
            return
        if runtime.scan_task is not None and not runtime.scan_task.done():
            runtime.scan_task.cancel()
        runtime.task = self._spawn(
            self._async_recover(gateway_id, reason, manual), "gateway recovery"
        )

    async def async_manual_restart(self, gateway_id: str) -> None:
        """The panel's button. Not counted against the automatic limits."""
        from .gateway import async_gateway_status, async_load_gateways

        gateways = await async_load_gateways(self.hass)
        gateway = next((item for item in gateways if item.get("id") == gateway_id), None)
        if gateway is None:
            raise ManualRestartError("not_found")
        if is_pro_gateway(gateway):
            # The ESP restart path (POST /api/config, a smart plug) does not
            # exist for a Raspberry Pi service; restarting it is a systemd job.
            raise ManualRestartError("not_supported")
        self._gateways[gateway_id] = gateway
        runtime = self._run(gateway_id)
        if runtime.task is not None and not runtime.task.done():
            raise ManualRestartError("already_running")
        now = self._now()
        if now - runtime.last_manual_at < MANUAL_MIN_INTERVAL_SECONDS:
            raise ManualRestartError("too_soon")
        if self._ota_running(gateway_id):
            raise ManualRestartError("ota_running")
        if await self._queue_writing(gateway):
            raise ManualRestartError("transfer_running")
        status = await async_gateway_status(self.hass, gateway)
        plug = self._plug_usable(gateway_id)
        if status.get("busy"):
            raise ManualRestartError("gateway_busy")
        if status.get("ok"):
            reason = busy_reason(status)
            if reason:
                raise ManualRestartError(reason)
            if status.get("firmware") not in VERIFIED_RESTART_FIRMWARES and not plug:
                raise ManualRestartError("unverified_firmware")
        elif not plug:
            raise ManualRestartError("unreachable_no_plug")
        # Checked again: the probes above gave another caller room to start.
        if runtime.task is not None and not runtime.task.done():
            raise ManualRestartError("already_running")
        runtime.last_manual_at = now
        runtime.last_refusal = None
        self._start_recovery(gateway_id, "manual", manual=True)

    async def _async_recover(self, gateway_id: str, reason: str, manual: bool) -> None:
        attempt = _Attempt(reason, manual)
        runtime = self._run(gateway_id)
        incident = runtime.incident or {}
        if manual and (
            incident.get("cause") == "transfers" or runtime.suspicion == "single_display"
            or len(runtime.transfers.events) >= 3
        ):
            attempt.transfers = True
        try:
            outcome, detail = await self._recover_steps(gateway_id, attempt)
        except asyncio.CancelledError:
            if attempt.recorded:
                self._finish_record(gateway_id, attempt, "interrupted", "interrupted")
                await self._save_quietly()
            raise
        except Exception as exc:
            _LOGGER.exception("Restarting gateway %s failed", gateway_id)
            outcome, detail = "failed", type(exc).__name__
        await self._finish(gateway_id, attempt, outcome, detail)

    async def _recover_steps(self, gateway_id: str, attempt: _Attempt) -> tuple[str, str]:
        from .gateway import async_gateway_status

        gateway = await self._gateway(gateway_id)
        if gateway is None:
            return "refused", "not_found"
        if is_pro_gateway(gateway):
            return "refused", "not_supported"
        if attempt.reason == "stuck":
            # One last look before anything is touched.
            verdict = await self._scan_once(gateway_id)
            if verdict in ("healthy", "empty"):
                return "healthy", "scan_ok"
            if verdict != "suspect":
                return "busy", "scan_unavailable"
        # A write that succeeded meanwhile has emptied the series.
        if attempt.reason == "transfers" and not self._run(gateway_id).transfers.events:
            return "healthy", "write_ok"
        if self._ota_running(gateway_id):
            return "busy", "ota_running"
        if await self._queue_writing(gateway):
            return "busy", "transfer_running"
        status = await async_gateway_status(self.hass, gateway)
        if status.get("busy"):
            return "busy", "gateway_busy"
        outcome, detail = "refused", "unreachable"
        if status.get("ok"):
            reason = busy_reason(status)
            if reason:
                return "busy", reason
            if attempt.reason == "dead":
                return "healthy", "status_ok"
            uptime = uptime_seconds(status)
            if (
                attempt.reason in ("stuck", "transfers")
                and uptime is not None and uptime <= MIN_UPTIME_SECONDS
            ):
                return "busy", "booting"
            outcome, detail = await self._soft_restart(gateway_id, gateway, attempt)
        if outcome in ("recovered", "unconfirmed", "busy") or detail == "config_changed":
            return outcome, detail
        # Nobody needs a preventive restart badly enough to cut the power,
        # unless the restart that was sent left the gateway broken.
        if attempt.reason == "preventive" and not attempt.recorded:
            return outcome, detail
        if not self._plug_usable(gateway_id):
            return outcome, detail
        # Escalate to the smart plug - never into a transfer or an update.
        gateway = await self._gateway(gateway_id) or gateway
        status = await async_gateway_status(self.hass, gateway)
        if status.get("busy"):
            return "busy", "gateway_busy"
        if status.get("ok") and busy_reason(status):
            return "busy", busy_reason(status)
        if self._ota_running(gateway_id) or await self._queue_writing(gateway):
            return "busy", "transfer_running"
        return await self._power_cycle(gateway_id, attempt)

    async def _gateway(self, gateway_id: str) -> dict[str, Any] | None:
        from .gateway import async_load_gateways

        gateways = await async_load_gateways(self.hass)
        return next((item for item in gateways if item.get("id") == gateway_id), None)

    async def _begin_attempt(self, gateway_id: str, attempt: _Attempt, method: str) -> None:
        """Persist the attempt before the first thing that touches the hardware."""
        record = self._record(gateway_id)
        now = self._now()
        attempt.methods.append(method)
        if not attempt.recorded:
            attempt.recorded = True
            if not attempt.manual:
                record["attempts"] = [*record["attempts"], now][-10:]
            record["last_restart"] = {
                "at": now,
                "manual": attempt.manual,
                "reason": attempt.reason,
                "method": method,
                "result": "running",
                "detail": "",
            }
        else:
            record["last_restart"]["method"] = "+".join(attempt.methods)
        # Raises when it cannot be written: without a stored attempt the limits
        # would not survive a restart, so nothing is restarted.
        await self._save()
        key = (
            "restarting_manual" if attempt.manual
            else "restarting_dead" if attempt.reason == "dead"
            else "restarting_transfers" if attempt.reason == "transfers"
            else "restarting_stuck"
        )
        _LOGGER.warning(
            "Restarting gateway %s (%s, %s).", self._name(gateway_id), method, attempt.reason
        )
        # A planned restart is not news; only its failure is.
        if attempt.reason != "preventive":
            self._notify(gateway_id, key)

    def _finish_record(self, gateway_id: str, attempt: _Attempt, result: str, detail: str) -> None:
        last = self._record(gateway_id).get("last_restart")
        if attempt.recorded and isinstance(last, dict):
            last["result"] = result
            last["detail"] = detail
            last["finished_at"] = self._now()

    async def _finish(self, gateway_id: str, attempt: _Attempt, outcome: str, detail: str) -> None:
        runtime = self._run(gateway_id)
        record = self._record(gateway_id)
        now = self._now()
        # Our own restart must not look like somebody else's next time round.
        runtime.last_uptime = None
        if outcome == "unconfirmed":
            # It is back, but only a successful write shows that it helped.
            self._finish_record(gateway_id, attempt, "waiting", detail)
            record["awaiting_proof"] = {"at": now}
            record["latch"] = None
            runtime.scan.reset()
            runtime.dead.reset()
            runtime.silent.reset()
            runtime.transfers.reset()
            runtime.last_scan_at = now
            await self._save_quietly()
            _LOGGER.info(
                "Gateway %s restarted; waiting for a write to confirm it.", self._name(gateway_id)
            )
            runtime.incident = None
            runtime.suspicion = ""
            self._dismiss(gateway_id)
            self._resume(gateway_id)
            return
        if outcome == "recovered":
            result = "recovered"
        elif attempt.recorded:
            result = "failed"
        else:
            result = ""
        if outcome in ("recovered", "healthy"):
            runtime.suspicion = ""
            # Only a restart voids the evidence: a last look that found the
            # scan working says nothing about failing transfers.
            if attempt.recorded:
                record["latch"] = None
                record["awaiting_proof"] = None
                runtime.silent.reset()
                runtime.transfers.reset()
        elif result == "failed":
            # Whoever asked for it: what did not help is not repeated by itself.
            record["latch"] = {
                "at": now,
                "cause": (
                    "transfers" if attempt.transfers
                    else "dead" if attempt.reason == "dead" or detail in ("not_back", "plug_not_restored")
                    else "fast_scan"
                ),
            }
        if result:
            self._finish_record(gateway_id, attempt, result, detail)
            await self._save_quietly()
        runtime.scan.reset()
        runtime.dead.reset()
        runtime.last_scan_at = now
        if outcome in ("recovered", "healthy"):
            _LOGGER.info(
                "Gateway %s is working%s (%s).", self._name(gateway_id),
                " again after the restart" if attempt.recorded else "", detail,
            )
            self._recovered(gateway_id, restarted=attempt.recorded)
            return
        if not attempt.recorded:
            # Nothing was done to the gateway.
            if attempt.manual or attempt.reason == "preventive":
                # A refused click says nothing about the gateway's health.
                if attempt.manual:
                    runtime.last_refusal = {"at": now, "code": detail}
                _LOGGER.warning(
                    "Gateway %s was not restarted: %s.", self._name(gateway_id), detail
                )
                return
            if outcome == "busy":
                if runtime.incident is not None:
                    runtime.incident["retry_after"] = now + DEFER_BUSY_SECONDS
                _LOGGER.info(
                    "Restart of gateway %s postponed: %s.", self._name(gateway_id), detail
                )
                return
        if runtime.incident is None:
            gone = attempt.reason == "dead" or detail in ("not_back", "plug_not_restored")
            runtime.incident = {
                "kind": "dead" if gone else "stuck",
                "cause": "dead" if gone else "transfers" if attempt.transfers else "fast_scan",
                "since": now, "notified": "",
                # An automatic follow-up waits for fresh evidence first.
                "retry_after": now + SUSPECT_MIN_SPAN_SECONDS,
            }
        if attempt.recorded:
            _LOGGER.error(
                "Restarting gateway %s did not help (%s).", self._name(gateway_id), detail
            )
            self._notify_once(gateway_id, "failed")
        else:
            _LOGGER.warning(
                "Gateway %s cannot be restarted safely: %s.", self._name(gateway_id), detail
            )
            runtime.incident["retry_after"] = now + DEFER_REFUSED_SECONDS
            self._notify_once(gateway_id, "refused", code=detail)

    def _recovered(self, gateway_id: str, restarted: bool = False) -> None:
        runtime = self._run(gateway_id)
        had_incident = runtime.incident is not None
        runtime.incident = None
        runtime.suspicion = ""
        self._dismiss(gateway_id)
        if had_incident or restarted:
            self._resume(gateway_id)

    def _resume(self, gateway_id: str) -> None:
        """One refresh for what could not be written in the meantime."""
        manager = self.hass.data.get(DOMAIN, {}).get("entity_auto_update_manager")
        resume = getattr(manager, "async_resume_after_gateway_recovery", None)
        if callable(resume):
            try:
                resume(self._resources(gateway_id))
            except Exception:
                _LOGGER.exception("Could not resume automatic updates after recovery")

    async def _fetch_json(self, base_url: str, path: str) -> dict[str, Any]:
        """GET one JSON object. The caller already holds the gateway's lock."""
        import aiohttp

        from .http_session import async_get_session

        async with async_get_session(self.hass).get(
            f"{base_url}{path}",
            timeout=aiohttp.ClientTimeout(total=HTTP_TIMEOUT_SECONDS),
            allow_redirects=False,
        ) as response:
            raw = await response.read()
            if response.status != 200:
                raise RuntimeError(f"HTTP {response.status}")
        payload = json.loads(raw.decode("utf-8"))
        if not isinstance(payload, dict):
            raise RuntimeError("not an object")
        return payload

    async def _soft_restart(
        self, gateway_id: str, gateway: dict[str, Any], attempt: _Attempt
    ) -> tuple[str, str]:
        """Restart over the network and check what came of it."""
        from .gateway import (
            _gateway_base_url,
            _gateway_http_lock,
            _gateway_send_base_url,
            _last_known_ip_base_url,
        )

        base_url = _gateway_send_base_url(gateway)
        urls = {base_url, _gateway_base_url(gateway)}
        fallback = _last_known_ip_base_url(gateway)
        if fallback:
            urls.add(fallback)
        locks: list[asyncio.Lock] = []
        for url in sorted(urls):
            lock = _gateway_http_lock(self.hass, url)
            if lock not in locks:
                locks.append(lock)
        held: list[asyncio.Lock] = []
        try:
            # Held until the gateway is back, so that no upload or scan lands in
            # the middle of the check, the restart or the boot.
            for lock in locks:
                try:
                    await asyncio.wait_for(lock.acquire(), timeout=LOCK_WAIT_SECONDS)
                except (TimeoutError, asyncio.TimeoutError):
                    return "busy", "gateway_busy"
                held.append(lock)
            result = await self._soft_restart_locked(gateway_id, gateway, base_url, attempt)
        finally:
            for lock in held:
                lock.release()
        if result[0] != "restarted":
            return result
        return await self._verify(gateway_id, attempt)

    async def _soft_restart_locked(
        self,
        gateway_id: str,
        gateway: dict[str, Any],
        base_url: str,
        attempt: _Attempt,
    ) -> tuple[str, str]:
        import aiohttp

        from .http_session import async_get_session

        try:
            status = await self._fetch_json(base_url, "/api/status")
        except Exception as exc:
            _LOGGER.debug("Status before restart failed: %s", exc)
            return "refused", "unreachable"
        known_id = str(gateway.get("gateway_id") or "").strip()
        if status.get("ok") is not True or (
            known_id and str(status.get("gateway_id") or "").strip() != known_id
        ):
            return "refused", "identity_mismatch"
        if status.get("firmware") not in VERIFIED_RESTART_FIRMWARES:
            return "refused", "unverified_firmware"
        reason = busy_reason(status)
        if reason:
            return "busy", reason
        previous_uptime = uptime_seconds(status)
        if previous_uptime is None:
            return "refused", "status_invalid"
        try:
            first = await self._fetch_json(base_url, "/api/config")
            second = await self._fetch_json(base_url, "/api/config")
        except Exception as exc:
            _LOGGER.debug("Configuration before restart failed: %s", type(exc).__name__)
            return "refused", "config_unreadable"
        try:
            body = build_restart_body(first, status)
            if build_restart_body(second, status) != body:
                return "refused", "config_unstable"
        except UnsafeRestart as exc:
            return "refused", exc.code
        if self._ota_running(gateway_id) or await self._queue_writing(gateway):
            return "busy", "transfer_running"

        await self._begin_attempt(gateway_id, attempt, "soft")
        posted_at = self._now()
        try:
            async with async_get_session(self.hass).post(
                f"{base_url}/api/config",
                data=json.dumps(body, ensure_ascii=False).encode("utf-8"),
                headers={"Content-Type": "application/json"},
                timeout=aiohttp.ClientTimeout(total=HTTP_TIMEOUT_SECONDS),
                allow_redirects=False,
            ) as response:
                raw = await response.read()
                if response.status != 200:
                    return "failed", "post_rejected"
            if json.loads(raw.decode("utf-8")).get("ok") is not True:
                return "failed", "post_rejected"
        except Exception as exc:
            # The gateway may restart before the answer is complete; whether it
            # did is decided by its uptime below. Never sent a second time.
            _LOGGER.debug("Restart request ended without an answer: %s", type(exc).__name__)

        await self._sleep(REBOOT_SETTLE_SECONDS)
        deadline = self._now() + REBOOT_WAIT_SECONDS
        answered = False
        while True:
            try:
                after = await self._fetch_json(base_url, "/api/status")
            except Exception:
                after = None
            if after is not None:
                answered = True
                uptime = uptime_seconds(after)
                if (
                    uptime is not None
                    and uptime < previous_uptime
                    and uptime <= self._now() - posted_at + 15
                ):
                    break
            if self._now() >= deadline:
                return "failed", "not_restarted" if answered else "not_back"
            await self._sleep(REBOOT_POLL_SECONDS)
        try:
            restored = await self._fetch_json(base_url, "/api/config")
        except Exception:
            restored = None
        if restored is not None and config_fingerprint(restored) != config_fingerprint(first):
            _LOGGER.error(
                "Gateway %s reports a different network configuration after the restart; "
                "check it on its web page.", self._name(gateway_id),
            )
            return "failed", "config_changed"
        return "restarted", ""

    async def _scan_once(self, gateway_id: str) -> str:
        from .gateway import async_scan_gateway

        try:
            result = await async_scan_gateway(self.hass, gateway_id, SELF_SCAN_SECONDS)
        except Exception:
            _LOGGER.debug("Watchdog scan failed", exc_info=True)
            return "error"
        if not result or not result.get("ok"):
            return "error"
        raw = result.get("raw") or {}
        count = max(len(result.get("devices") or []), int(raw.get("device_count") or 0))
        return classify_scan(
            SELF_SCAN_SECONDS, raw.get("scan_seconds"),
            float(result.get("elapsed_seconds") or 0), count,
        )

    async def _verify(self, gateway_id: str, attempt: _Attempt) -> tuple[str, str]:
        """After a restart the scan has to take its normal time again."""
        await self._sleep(VERIFY_SETTLE_SECONDS)
        fast = 0
        for index in range(VERIFY_ATTEMPTS):
            verdict = await self._scan_once(gateway_id)
            if verdict in ("healthy", "empty"):
                return "unconfirmed" if attempt.transfers else "recovered", "scan_ok"
            if verdict == "suspect":
                fast += 1
                if fast >= VERIFY_FAST_SCANS_TO_FAIL:
                    return "failed", "scan_still_fast"
            if index < VERIFY_ATTEMPTS - 1:
                await self._sleep(VERIFY_RETRY_SECONDS)
        return "failed", "verify_failed"

    # ------------------------------------------------------------ smart plug ---

    def _switch_state(self, entity_id: str) -> str:
        state = self.hass.states.get(entity_id)
        return "" if state is None else str(state.state)

    def _plug_usable(self, gateway_id: str) -> bool:
        """A switch that is off was switched off by someone; it is left alone."""
        record = self._record(gateway_id)
        entity_id = record.get("plug_entity")
        return bool(
            entity_id
            and not record.get("pending_power_cycle")
            and self._switch_state(entity_id) == "on"
        )

    async def _switch(self, service: str, entity_id: str) -> None:
        await asyncio.wait_for(
            self.hass.services.async_call(
                "switch", service, {"entity_id": entity_id}, blocking=True
            ),
            timeout=PLUG_CALL_TIMEOUT_SECONDS,
        )

    async def _power_cycle(self, gateway_id: str, attempt: _Attempt) -> tuple[str, str]:
        record = self._record(gateway_id)
        entity_id = str(record.get("plug_entity") or "")
        if not self._plug_usable(gateway_id):
            return "refused", "plug_unavailable"
        await self._begin_attempt(gateway_id, attempt, "plug")
        record["pending_power_cycle"] = {"entity_id": entity_id, "started_at": self._now()}
        try:
            # Stored first: if this process dies now, the next one turns it on.
            await self._save()
        except Exception:
            record["pending_power_cycle"] = None
            raise
        switched_off = False
        try:
            await self._switch("turn_off", entity_id)
            switched_off = True
            await self._sleep(PLUG_OFF_SECONDS)
        except Exception as exc:
            _LOGGER.error("Could not switch off %s: %s", entity_id, exc)
        finally:
            # Runs to the end even when this task is cancelled (unload, stop).
            restore = asyncio.ensure_future(self._restore_plug(gateway_id))
            cancelled = False
            while not restore.done():
                try:
                    await asyncio.shield(restore)
                except asyncio.CancelledError:
                    cancelled = True
            if cancelled:
                raise asyncio.CancelledError()
        if not restore.result():
            return "failed", "plug_not_restored"
        if not switched_off:
            return "failed", "plug_switch_off_failed"
        return await self._wait_after_power_on(gateway_id, attempt)

    async def _restore_plug(self, gateway_id: str, attempts: int = PLUG_RESTORE_ATTEMPTS) -> bool:
        """Turn the switch of an unfinished power cycle on; True once it is on."""
        record = self._record(gateway_id)
        pending = record.get("pending_power_cycle")
        if not pending:
            return True
        entity_id = pending["entity_id"]
        for index in range(attempts):
            try:
                await self._switch("turn_on", entity_id)
            except Exception as exc:
                log = _LOGGER.debug if self._run(gateway_id).plug_alerted else _LOGGER.warning
                log("Could not switch %s on: %s", entity_id, exc)
            for _ in range(3):
                if self._switch_state(entity_id) == "on":
                    record["pending_power_cycle"] = None
                    runtime = self._run(gateway_id)
                    runtime.plug_logged = runtime.plug_alerted = False
                    self._dismiss(gateway_id, "plug")
                    await self._save_quietly()
                    return True
                await self._sleep(1)
            if index < attempts - 1:
                await self._sleep(PLUG_RESTORE_RETRY_SECONDS)
        if attempts > 1 or self._plug_overdue(pending):
            self._alert_plug(gateway_id, entity_id)
        return False

    def _plug_overdue(self, pending: dict[str, Any]) -> bool:
        return self._now() - float(pending.get("started_at") or 0) > PLUG_ALERT_AFTER_SECONDS

    async def _restore_pending_plugs(self) -> None:
        for gateway_id, record in list(self._records.items()):
            if not record.get("pending_power_cycle"):
                continue
            runtime = self._run(gateway_id)
            if runtime.task is not None and not runtime.task.done():
                continue
            pending = record["pending_power_cycle"]
            if not runtime.plug_logged:
                runtime.plug_logged = True
                _LOGGER.warning(
                    "An interrupted power cycle of %s is being finished: switching it on.",
                    pending["entity_id"],
                )
            # Not (yet) known to Home Assistant, e.g. right after its start:
            # there is nothing to call, the next tick looks again.
            if not self._switch_state(pending["entity_id"]):
                if self._plug_overdue(pending):
                    self._alert_plug(gateway_id, pending["entity_id"])
                continue
            await self._restore_plug(gateway_id, attempts=1)

    async def _wait_after_power_on(
        self, gateway_id: str, attempt: _Attempt
    ) -> tuple[str, str]:
        from .gateway import async_gateway_status

        deadline = self._now() + POWER_ON_WAIT_SECONDS
        while True:
            await self._sleep(REBOOT_POLL_SECONDS)
            gateway = await self._gateway(gateway_id)
            if gateway is None:
                return "failed", "not_found"
            status = await async_gateway_status(self.hass, gateway)
            if status.get("ok"):
                uptime = uptime_seconds(status)
                if uptime is not None and uptime > POWER_ON_WAIT_SECONDS + 60:
                    # It never lost power: this switch does not feed it.
                    return "failed", "plug_no_effect"
                return await self._verify(gateway_id, attempt)
            if self._now() >= deadline:
                return "failed", "not_back"

    # -------------------------------------------------------------- helpers ---

    def _resources(self, gateway_id: str) -> set[str]:
        from .gateway import gateway_send_endpoint
        from .queue import gateway_resource

        gateway = self._gateways.get(gateway_id) or {}
        resources = {gateway_resource({"id": gateway_id})}
        if gateway:
            resources.add(
                gateway_resource({"id": gateway_id, "endpoint": gateway_send_endpoint(gateway)})
            )
        return resources

    async def _queue_writing(self, gateway: dict[str, Any]) -> bool:
        from .queue import get_transfer_queue

        self._gateways[str(gateway.get("id"))] = gateway
        resources = self._resources(str(gateway.get("id")))
        snapshot = await get_transfer_queue(self.hass).async_snapshot(include_logs=False)
        return any(
            job.get("status") == "writing" and job.get("resource") in resources
            for job in snapshot.get("jobs", [])
        )

    async def _queue_pending(self, gateway: dict[str, Any]) -> bool:
        """Anything waiting for or writing through this gateway."""
        from .queue import get_transfer_queue

        self._gateways[str(gateway.get("id"))] = gateway
        resources = self._resources(str(gateway.get("id")))
        snapshot = await get_transfer_queue(self.hass).async_snapshot(include_logs=False)
        return any(
            job.get("status") in ("queued", "writing") and job.get("resource") in resources
            for job in snapshot.get("jobs", [])
        )

    def _ota_running(self, gateway_id: str) -> bool:
        from .gateway import OTA_JOBS_KEY, _active_job

        return _active_job(self.hass.data.get(OTA_JOBS_KEY) or {}, gateway_id) is not None

    def unhealthy_gateway_ids(self) -> set[str]:
        """Gateways that currently cannot be relied on to write anything."""
        return {
            gateway_id for gateway_id, runtime in self._runtime.items()
            if gateway_id in self._gateways and (
                runtime.incident is not None
                or runtime.scan.count >= 2
                or runtime.dead.count >= 2
                or (runtime.task is not None and not runtime.task.done())
            )
        }

    def blocks_display(self, address: str, route_ids: set[str], config_gateway_id: str) -> bool:
        """True when retrying this display is pointless until a gateway recovers."""
        unhealthy = self.unhealthy_gateway_ids()
        if not unhealthy:
            return False
        pinned = self._preferences.get(str(address).upper()) or ""
        if pinned == "local":
            return False
        if pinned:
            return pinned in unhealthy
        if set(self._gateways) <= unhealthy:
            return True
        if route_ids:
            return route_ids <= unhealthy
        return config_gateway_id in unhealthy

    # -------------------------------------------------------- notifications ---

    def _name(self, gateway_id: str) -> str:
        gateway = self._gateways.get(gateway_id) or {}
        return str(gateway.get("name") or gateway.get("host") or gateway_id)

    def _language(self) -> str:
        return str(getattr(getattr(self.hass, "config", None), "language", "") or "en")

    def _create_notification(self, notification_id: str, title: str, message: str) -> None:
        try:
            from homeassistant.components import persistent_notification

            persistent_notification.async_create(
                self.hass, message, title=title, notification_id=notification_id
            )
        except Exception:
            _LOGGER.debug("Could not create a notification", exc_info=True)

    def _notify(self, gateway_id: str, key: str, **values: Any) -> None:
        name = self._name(gateway_id)
        language = self._language()
        self._create_notification(
            f"{DOMAIN}_gateway_{gateway_id}",
            notification_text(language, "title", name=name),
            notification_text(language, key, name=name, **values),
        )
        incident = self._run(gateway_id).incident
        if incident is not None:
            incident["notified"] = key

    def _notify_once(self, gateway_id: str, key: str, **values: Any) -> None:
        incident = self._run(gateway_id).incident
        if incident is not None and incident["notified"] == key:
            return
        self._notify(gateway_id, key, **values)

    def _alert_plug(self, gateway_id: str, entity_id: str) -> None:
        runtime = self._run(gateway_id)
        if runtime.plug_alerted:
            return
        runtime.plug_alerted = True
        language = self._language()
        self._create_notification(
            f"{DOMAIN}_gateway_plug_{gateway_id}",
            notification_text(language, "plug_title"),
            notification_text(
                language, "plug_off", entity=entity_id, name=self._name(gateway_id)
            ),
        )

    def _dismiss(self, gateway_id: str, kind: str = "") -> None:
        suffix = f"plug_{gateway_id}" if kind == "plug" else gateway_id
        try:
            from homeassistant.components import persistent_notification

            persistent_notification.async_dismiss(self.hass, f"{DOMAIN}_gateway_{suffix}")
        except Exception:
            _LOGGER.debug("Could not dismiss a notification", exc_info=True)

    # ---------------------------------------------------------------- panel ---

    async def async_set_settings(
        self,
        gateway_id: str,
        auto: bool | None = None,
        plug_entity: str | None = None,
        preventive_days: int | None = None,
    ) -> None:
        from .gateway import async_load_gateways

        gateways = await async_load_gateways(self.hass)
        self._gateways = {str(item.get("id")): item for item in gateways if item.get("id")}
        if gateway_id not in self._gateways:
            raise SettingsError("not_found")
        record = self._record(gateway_id)
        if plug_entity is not None:
            plug = str(plug_entity).strip()
            if plug and plug != record["plug_entity"]:
                if not SWITCH_ENTITY_PATTERN.match(plug):
                    raise SettingsError("invalid_entity")
                if self.hass.states.get(plug) is None:
                    raise SettingsError("unknown_entity")
                if any(
                    other != gateway_id and value.get("plug_entity") == plug
                    for other, value in self._records.items()
                    if other in self._gateways
                ):
                    raise SettingsError("entity_in_use")
        if preventive_days is not None and preventive_days not in PREVENTIVE_DAY_CHOICES:
            raise SettingsError("invalid_days")
        runtime = self._run(gateway_id)
        previous = (record["auto"], record["plug_entity"], record["preventive_days"])
        if preventive_days is not None:
            record["preventive_days"] = int(preventive_days)
        if auto is not None:
            record["auto"] = bool(auto)
        if plug_entity is not None:
            record["plug_entity"] = str(plug_entity).strip()
        try:
            await self._save()
        except Exception:
            record["auto"], record["plug_entity"], record["preventive_days"] = previous
            raise
        if runtime.incident is not None:
            runtime.incident["retry_after"] = 0.0

    async def async_status(self) -> dict[str, Any]:
        from .gateway import async_load_gateways

        gateways = await async_load_gateways(self.hass)
        now = self._now()
        result: dict[str, Any] = {}
        for gateway in gateways:
            gateway_id = str(gateway.get("id") or "")
            if not gateway_id:
                continue
            record = self._record(gateway_id)
            runtime = self._run(gateway_id)
            status = gateway.get("status") if isinstance(gateway.get("status"), dict) else {}
            restarting = runtime.task is not None and not runtime.task.done()
            if restarting:
                state = "restarting"
            elif runtime.incident is not None:
                state = runtime.incident["kind"]
            elif runtime.suspicion:
                state = "suspected"
            elif record.get("awaiting_proof"):
                state = "waiting"
            elif runtime.scan.count:
                state = "suspect"
            else:
                state = "ok"
            evidence = []
            if str(status.get("transfer_status") or "") == "failed":
                evidence.append("transfer_failed")
            heap = status.get("minimum_free_heap")
            if isinstance(heap, int) and heap < LOW_HEAP_EVIDENCE_BYTES:
                evidence.append("low_heap")
            allowed, next_at = restart_allowed(record["attempts"], now)
            firmware = str(status.get("firmware") or "")
            pending = record.get("pending_power_cycle")
            result[gateway_id] = {
                "state": state,
                "since": runtime.incident["since"] if runtime.incident else None,
                "cause": runtime.incident.get("cause", "") if runtime.incident else "",
                "suspicion": runtime.suspicion,
                "latched": bool(record.get("latch")),
                "failed_transfers": len(runtime.transfers.events),
                "failed_displays": len(runtime.transfers.addresses),
                "failing_since": runtime.transfers.first,
                "preventive_days": record.get("preventive_days") or 0,
                "preventive_choices": list(PREVENTIVE_DAY_CHOICES),
                "notice": runtime.incident["notified"] if runtime.incident else "",
                "fast_scans": runtime.scan.count,
                "evidence": evidence,
                "auto": bool(record["auto"]) and not self._store_broken,
                "plug_entity": record["plug_entity"],
                "plug_state": self._switch_state(record["plug_entity"]) if record["plug_entity"] else "",
                "plug_pending": pending["entity_id"] if pending else "",
                "soft_restart_supported": firmware in VERIFIED_RESTART_FIRMWARES,
                "firmware_known": bool(firmware),
                "last_restart": record.get("last_restart"),
                "last_refusal": runtime.last_refusal,
                "limit_reached": not allowed,
                "next_auto_at": next_at or None,
            }
        return result


def get_gateway_watchdog(hass: Any) -> GatewayWatchdog:
    domain_data = hass.data.setdefault(DOMAIN, {})
    watchdog = domain_data.get(WATCHDOG_DATA_KEY)
    if watchdog is None:
        watchdog = domain_data[WATCHDOG_DATA_KEY] = GatewayWatchdog(hass)
    return watchdog
