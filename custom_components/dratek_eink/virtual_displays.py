"""Virtual test displays: a set of simulated displays for trying out the panel.

Everything in this module is opt-in. Nothing is created until the user presses
"Pridat sadu" in Pokrocile > Zarizeni > Virtualni testovaci displeje (websocket
``dratek_eink/virtual_displays/add``), and one press of "Odebrat vsechny"
(``dratek_eink/virtual_displays/remove``) takes every trace of them away again.

How it fits in
--------------
* A virtual display is a normal display record living in a reserved address
  range (``VR:TU:AL:00:00:NN``). ``websocket_scan`` appends the records to its
  result while the feature is switched on, so the panel treats them like any
  other display (cards, detail, editor, drafts, queue). They carry
  ``virtual: true`` so the panel can mark them.
* They are registered in Home Assistant through the same
  ``register_display_device`` the real displays use (device + sensors + preview
  camera), and removed from the registries again when the set is removed.
* A "send" is SIMULATED. ``DratekTransfer`` and ``async_send_gateway_payload``
  hand any address in the reserved range to ``async_simulate_transfer`` before
  they touch a Bluetooth stack or a gateway, and ``TransferQueue.async_submit``
  puts such jobs on a private resource of their own, so a virtual display can
  never occupy the local radio slot or a real gateway lock. The rest of the
  send path (queue progress, preview store, automation activation) runs
  unchanged, so the result looks exactly like a real send.
* The address range check is by prefix only, on purpose: even if the feature
  were switched off, an address in the range still can never reach hardware.

The catalogue and the pure helpers have no Home Assistant dependency, so they
can be exercised on their own.
"""

from __future__ import annotations

import asyncio
import logging
import math
import re
import time
from typing import Any

from .const import (
    DEVICE_SIZES,
    DOMAIN,
    LOCAL_ROUTE_ID,
    PARTIAL_UPDATE_CONFIRMED_SDK_TYPES,
    SDK_MODELS,
)
from .discovery import cr2450_percent_from_voltage
from .palettes import palette_info

_LOGGER = logging.getLogger(__name__)

VIRTUAL_ADDRESS_PREFIX = "VR:TU:AL:"
VIRTUAL_STORE_KEY = "dratek_eink.virtual_displays"
VIRTUAL_STORE_VERSION = 1
VIRTUAL_DATA_KEY = "virtual_displays"

# Same wording the queue looks for to mark a job as confirmed by the display
# (queue.DISPLAY_RECEIPT_CONFIRMED_MARKER); repeated here to avoid an import cycle.
RECEIPT_CONFIRMED_LINE = "Display confirmed that the complete image was received."
# Contains the queue's "could not connect to the display" marker, so a send to
# an unreachable virtual display is held in the queue like a real one.
UNREACHABLE_ERROR = (
    "Simulation: could not connect to the display "
    "(virtual display is not responding)."
)

VIRTUAL_TRANSPORT_NAME = "Virtuální přenos (simulace)"

VIRTUAL_GATEWAYS: dict[str, dict[str, str]] = {
    "virtual-gw-a": {"name": "Virtuální gateway A (test)", "host": "virtual-a.test"},
    "virtual-gw-b": {"name": "Virtuální gateway B (test)", "host": "virtual-b.test"},
    "virtual-gw-offline": {
        "name": "Virtuální gateway (nedostupná)",
        "host": "virtual-offline.test",
    },
}

# One entry per behaviour the panel can show. ``route`` is the preferred path,
# ``seen`` is how long ago the display last advertised ("now", "recent" = a
# minute ago, still counted as reachable, "lost" = two hours ago), ``outcome``
# is how a simulated send ends and ``duration`` how long it takes (seconds,
# None = derived from the image size).
SCENARIOS: dict[str, dict[str, Any]] = {
    "ok": {
        "label": "V pořádku",
        "note": "Online, dobrá baterie i signál, dvě trasy (gateway A silnější).",
        "voltage": 3.05, "rssi": -52, "route": "virtual-gw-a", "second_route": True,
        "seen": "now", "outcome": "ok", "duration": None,
    },
    "ok_full": {
        "label": "V pořádku, plná baterie",
        "note": "Online, plná baterie, výborný signál.",
        "voltage": 3.2, "rssi": -38, "route": "virtual-gw-a", "second_route": False,
        "seen": "now", "outcome": "ok", "duration": None,
    },
    "ok_gw_b": {
        "label": "V pořádku přes gateway B",
        "note": "Online přes virtuální gateway B.",
        "voltage": 2.98, "rssi": -61, "route": "virtual-gw-b", "second_route": False,
        "seen": "now", "outcome": "ok", "duration": None,
    },
    "ok_local": {
        "label": "V pořádku přes Bluetooth HA",
        "note": "Online přes Bluetooth Home Assistantu (simulovaně).",
        "voltage": 2.95, "rssi": -58, "route": "local", "second_route": False,
        "seen": "now", "outcome": "ok", "duration": None,
    },
    "low_battery": {
        "label": "Slabá baterie",
        "note": "Baterie pod 15 % (stav Slabá baterie).",
        "voltage": 2.58, "rssi": -55, "route": "virtual-gw-a", "second_route": False,
        "seen": "now", "outcome": "ok", "duration": None,
    },
    "weak_signal": {
        "label": "Slabý signál",
        "note": "Signál kolem -91 dBm (stav Slabý signál).",
        "voltage": 2.97, "rssi": -91, "route": "virtual-gw-b", "second_route": False,
        "seen": "now", "outcome": "ok", "duration": None,
    },
    "critical": {
        "label": "Slabá baterie i signál",
        "note": "Slabá baterie a slabý signál zároveň.",
        "voltage": 2.55, "rssi": -89, "route": "virtual-gw-b", "second_route": False,
        "seen": "now", "outcome": "ok", "duration": None,
    },
    "unseen": {
        "label": "Nehlásí se",
        "note": "Nehlásí se dvě hodiny; odeslání čeká ve frontě, dokud se neozve.",
        "voltage": 2.9, "rssi": -74, "route": "virtual-gw-a", "second_route": False,
        "seen": "lost", "outcome": "unreachable", "duration": None,
    },
    "recently_unseen": {
        "label": "Chvíli se neohlásil",
        "note": "Neohlásil se před minutou (ještě se nepočítá jako mimo dosah).",
        "voltage": 2.99, "rssi": -66, "route": "virtual-gw-a", "second_route": False,
        "seen": "recent", "outcome": "ok", "duration": None,
    },
    "sending_slow": {
        "label": "Odesílá se dlouho",
        "note": "Odeslání trvá asi 100 s: karta ukazuje Odesílá se, další odeslání čeká.",
        "voltage": 3.0, "rssi": -57, "route": "virtual-gw-a", "second_route": False,
        "seen": "now", "outcome": "ok", "duration": 100.0,
    },
    "send_fails": {
        "label": "Odeslání selže",
        "note": "Odeslání skončí chybou po několika sekundách (stav Nepodařilo se odeslat).",
        "voltage": 2.92, "rssi": -63, "route": "virtual-gw-b", "second_route": False,
        "seen": "now", "outcome": "fail", "duration": None,
    },
    "gateway_offline": {
        "label": "Gateway nedostupná",
        "note": "Trasa vede přes nedostupnou virtuální gateway; odeslání selže.",
        "voltage": 2.96, "rssi": None, "route": "virtual-gw-offline", "second_route": False,
        "seen": "now", "outcome": "gateway_down", "duration": None,
    },
    "manual_lock": {
        "label": "Ručně zamčená trasa",
        "note": "Trasa je ručně zamčená na gateway A.",
        "voltage": 3.01, "rssi": -49, "route": "virtual-gw-a", "second_route": True,
        "seen": "now", "outcome": "ok", "duration": None, "manual": True,
    },
}

# (SDK type, scenario). One display for every distinct resolution + palette in
# SDK_MODELS (38 of them), in order of size. Portrait panels (168x384, 240x416,
# 272x792, 400x600, 210x480, 528x768) are portrait natively; the panel can
# rotate any of them.
CATALOG: tuple[tuple[int, str], ...] = (
    (384, "ok"),            # 168x384 BW
    (386, "low_battery"),   # 168x384 BWR
    (192, "ok_local"),      # 196x96 BWR
    (686, "weak_signal"),   # 200x200 BWR
    (4514, "ok_gw_b"),      # 210x480 Color
    (8, "ok_full"),         # 212x104 BW
    (11, "send_fails"),     # 212x104 BWR
    (552, "ok"),            # 240x416 BW
    (555, "unseen"),        # 240x416 BWR
    (264, "ok_local"),      # 250x122 BW
    (267, "critical"),      # 250x122 BWR
    (160, "sending_slow"),  # 250x132 BWR
    (2699, "ok"),           # 272x792 BWR
    (328, "weak_signal"),   # 280x480 BW
    (40, "ok_full"),        # 296x128 BW
    (43, "ok"),             # 296x128 BWR
    (46, "ok_gw_b"),        # 296x128 BWRY
    (480, "low_battery"),   # 384x168 BW
    (482, "recently_unseen"),  # 384x168 BWR
    (64, "ok"),             # 400x300 BW
    (75, "manual_lock"),    # 400x300 BWR
    (4684, "ok"),           # 400x600 Color
    (4610, "gateway_offline"),  # 480x210 Color
    (654, "ok_local"),      # 528x768 BWR
    (224, "ok"),            # 640x360 BW
    (104, "sending_slow"),  # 640x384 BW
    (106, "ok"),            # 640x384 BWR
    (2667, "weak_signal"),  # 792x272 BWR
    (296, "ok_full"),       # 800x480 BW
    (299, "ok"),            # 800x480 BWR
    (4412, "ok_gw_b"),      # 800x480 BWRGBY
    (4408, "unseen"),       # 800x480 BWRGBYO
    (136, "ok"),            # 960x640 BW
    (139, "low_battery"),   # 960x640 BWR
    (2635, "ok"),           # 960x680 BWR (the only model with partial update)
    (4556, "ok_local"),     # 1024x576 Color
    (379, "ok"),            # 1360x480 BWR
    (4716, "critical"),     # 1600x1200 BWR
)

_PALETTE_RE = re.compile(r"\b(BWRGBYO|BWRGBY|BWRY|BWR|BW|Color)\b")


def is_virtual_address(address: Any) -> bool:
    """True for every address in the reserved range, whatever the feature state."""
    return str(address or "").strip().upper().startswith(VIRTUAL_ADDRESS_PREFIX)


def _palette_of(sdk_type: int) -> str:
    match = _PALETTE_RE.search(SDK_MODELS.get(sdk_type, ""))
    return match.group(1) if match else "BWR"


def virtual_address(index: int) -> str:
    return f"{VIRTUAL_ADDRESS_PREFIX}00:00:{index:02d}"


def catalog_entries() -> list[dict[str, Any]]:
    """The static description of every virtual display (no live state)."""
    entries = []
    for index, (sdk_type, scenario) in enumerate(CATALOG, start=1):
        width, height = DEVICE_SIZES[sdk_type]
        palette = _palette_of(sdk_type)
        entries.append(
            {
                "index": index,
                "address": virtual_address(index),
                "physical_code": f"VIRT-{index:02d}",
                "sdk_type": sdk_type,
                "model": SDK_MODELS[sdk_type],
                "width": width,
                "height": height,
                "palette": palette,
                "scenario": scenario,
                "scenario_label": SCENARIOS[scenario]["label"],
                "scenario_note": SCENARIOS[scenario]["note"],
                "default_name": f"Test {width}×{height} {palette}",
            }
        )
    return entries


def scenario_for_address(address: Any) -> dict[str, Any]:
    normalized = str(address or "").strip().upper()
    for entry in catalog_entries():
        if entry["address"] == normalized:
            return SCENARIOS[entry["scenario"]]
    return SCENARIOS["ok"]


def _path(route: str, rssi: Any, now: int, *, unavailable: bool = False) -> dict[str, Any]:
    if route == LOCAL_ROUTE_ID:
        path: dict[str, Any] = {
            "type": "local",
            "id": LOCAL_ROUTE_ID,
            "name": "Home Assistant Bluetooth",
            "rssi": rssi,
            "last_seen_at": now,
        }
    else:
        gateway = VIRTUAL_GATEWAYS[route]
        path = {
            "type": "gateway",
            "id": route,
            "name": gateway["name"],
            "host": gateway["host"],
            "rssi": rssi,
            "last_seen_at": now,
        }
    if unavailable:
        path["unavailable"] = True
    return path


def build_virtual_displays(
    now: int | None = None,
    device_names: dict[str, str] | None = None,
    route_preferences: dict[str, str] | None = None,
) -> list[dict[str, Any]]:
    """Scan-result records for the whole set (same shape websocket_scan returns)."""
    now = int(time.time()) if now is None else int(now)
    names = device_names or {}
    preferences = route_preferences or {}
    devices: list[dict[str, Any]] = []
    for entry in catalog_entries():
        scenario = SCENARIOS[entry["scenario"]]
        address = entry["address"]
        voltage = float(scenario["voltage"])
        percent = cr2450_percent_from_voltage(voltage)
        seen = scenario["seen"]
        unseen_for = {"now": 0, "recent": 75, "lost": 7200}[seen]
        last_seen_at = now - unseen_for
        temporarily_unseen = unseen_for > 0
        out_of_range = seen == "lost"
        rssi = scenario["rssi"]

        route = scenario["route"]
        manual = bool(scenario.get("manual"))
        pinned = str(preferences.get(address) or "")
        if pinned == LOCAL_ROUTE_ID or pinned in VIRTUAL_GATEWAYS:
            route, manual = pinned, True
        unavailable = route == "virtual-gw-offline"
        preferred = _path(route, rssi, last_seen_at, unavailable=unavailable)
        paths = [preferred]
        if scenario.get("second_route") and route == "virtual-gw-a" and not pinned:
            paths.append(_path("virtual-gw-b", -73, last_seen_at))
        for path in paths:
            path["temporarily_unseen"] = temporarily_unseen
            path["unseen_for"] = unseen_for
            path["out_of_range"] = out_of_range

        devices.append(
            {
                "address": address,
                "name": entry["physical_code"],
                "physical_code": entry["physical_code"],
                "rssi": rssi,
                "raw_type": entry["sdk_type"],
                "sdk_type": entry["sdk_type"],
                "profile": "0x00",
                "battery": int(round(voltage * 10)),
                "battery_raw": int(round(voltage * 10)),
                "battery_voltage": voltage,
                "battery_percent": percent,
                "battery_estimated": True,
                "sw": 0,
                "hw": "virtual",
                "model": entry["model"],
                "partial_update": True,
                "partial_update_confirmed": entry["sdk_type"] in PARTIAL_UPDATE_CONFIRMED_SDK_TYPES,
                **palette_info(entry["sdk_type"]),
                # Virtual displays are never sent to hardware (the send is simulated), so the
                # panel may show and quantise them in their real ink palette at once.
                "palette_send": palette_info(entry["sdk_type"])["palette"],
                "paths": [dict(path) for path in paths],
                "observed_paths": [dict(path) for path in paths],
                "preferred_path": dict(preferred),
                "gateway_selection": "manual" if manual else "auto",
                "selected_gateway_id": route if manual else "",
                "last_seen_at": last_seen_at,
                "temporarily_unseen": temporarily_unseen,
                "unseen_for": unseen_for,
                "out_of_range": out_of_range,
                "display_name": str(names.get(address) or entry["default_name"]),
                "virtual": True,
                "virtual_scenario": entry["scenario"],
                "virtual_scenario_label": scenario["label"],
                "virtual_note": scenario["note"],
            }
        )
    return devices


# ----------------------------------------------------------------- simulation --


async def async_simulate_transfer(
    address: Any,
    sdk_type: int,
    size: tuple[int, int],
    add_log: Any,
    *,
    partial: bool = False,
) -> dict[str, Any]:
    """Pretend to write one image. Never touches Bluetooth or a gateway.

    Logs progress like a real transfer and returns ``{"ok": bool, ...}``; the
    caller decides whether a failure is returned (gateway path) or raised
    (local path). Cancellation (a user cancel, or removing the set) propagates.
    """
    log = add_log if callable(add_log) else (lambda _line: None)
    scenario = scenario_for_address(address)
    outcome = scenario["outcome"]
    width, height = int(size[0]), int(size[1])
    planes = 1 if _palette_of(int(sdk_type)) == "BW" else 2
    blocks = max(1, math.ceil(width * height / 8 * planes / 244))
    duration = scenario["duration"]
    if duration is None:
        duration = min(8.0, 2.0 + width * height / 150000.0)
    steps = 20 if duration > 30 else 8

    log(
        "[Virtuální displej] Simulace odeslání: nepoužije se Bluetooth ani žádná "
        "gateway, nic se nepošle do skutečného zařízení."
    )
    log(
        f"Packing {'partial ' if partial else ''}image {width}x{height} "
        f"for SDK type {sdk_type} (simulation)."
    )
    # Same lines a real send writes, so the queue fills job["progress"] with the
    # same shape (phase, block counts, bytes) for a virtual display.
    payload_bytes = max(1, math.ceil(width * height / 8 * planes))
    log(f"Payload size: {payload_bytes} bytes.")
    if outcome not in {"gateway_down", "unreachable"}:
        log(f"Block size 244, payload {payload_bytes} bytes, blocks {blocks}.")
        log("Transfer mode: simulated display-acknowledged stream.")
    if outcome == "gateway_down":
        await asyncio.sleep(min(duration, 3.0))
        error = "Simulation: gateway is not responding (virtual gateway offline)."
        log(error)
        return {"ok": False, "address": str(address), "error": error, "log": [],
                "gateway_side": True, "simulated": True}
    if outcome == "unreachable":
        await asyncio.sleep(min(duration, 2.0))
        log(UNREACHABLE_ERROR)
        return {"ok": False, "address": str(address), "error": UNREACHABLE_ERROR,
                "log": [], "simulated": True}

    fail_at = steps // 2 if outcome == "fail" else None
    log(f"Simulating {blocks} blocks over about {duration:.0f} s.")
    for step in range(1, steps + 1):
        await asyncio.sleep(duration / steps)
        log(f"Display acknowledged block {max(1, round(blocks * step / steps))}/{blocks}")
        if fail_at is not None and step >= fail_at:
            error = (
                f"Simulation: display did not acknowledge block "
                f"{max(1, round(blocks * step / steps))}/{blocks} (virtual failure scenario)."
            )
            log(error)
            return {"ok": False, "address": str(address), "error": error, "log": [],
                    "simulated": True}
    log(RECEIPT_CONFIRMED_LINE)
    log("Simulation finished.")
    return {"ok": True, "address": str(address), "log": [], "simulated": True}


# ---------------------------------------------------------------- feature state --


def _state(hass: Any) -> dict[str, Any]:
    domain_data = hass.data.setdefault(DOMAIN, {})
    state = domain_data.get(VIRTUAL_DATA_KEY)
    if state is None:
        state = {"enabled": False, "loaded": False, "lock": asyncio.Lock(), "store": None}
        domain_data[VIRTUAL_DATA_KEY] = state
    return state


def _store(hass: Any) -> Any:
    from homeassistant.helpers.storage import Store

    state = _state(hass)
    if state["store"] is None:
        state["store"] = Store(hass, VIRTUAL_STORE_VERSION, VIRTUAL_STORE_KEY)
    return state["store"]


async def async_is_enabled(hass: Any) -> bool:
    state = _state(hass)
    if not state["loaded"]:
        try:
            stored = await _store(hass).async_load()
        except Exception as exc:  # a damaged flag file must not break the scan
            _LOGGER.warning("Virtual displays: could not read their state: %s", exc)
            stored = None
        state["enabled"] = bool(isinstance(stored, dict) and stored.get("enabled"))
        state["loaded"] = True
    return bool(state["enabled"])


async def _async_set_enabled(hass: Any, enabled: bool) -> None:
    state = _state(hass)
    state["enabled"] = enabled
    state["loaded"] = True
    await _store(hass).async_save({"enabled": enabled})


async def async_virtual_scan_devices(
    hass: Any,
    now: int,
    device_names: dict[str, str],
    route_preferences: dict[str, str],
) -> list[dict[str, Any]]:
    """What websocket_scan appends to its result (empty while switched off)."""
    if not await async_is_enabled(hass):
        return []
    return build_virtual_displays(now, device_names, route_preferences)


async def async_status(hass: Any, *, include_devices: bool = False) -> dict[str, Any]:
    enabled = await async_is_enabled(hass)
    result: dict[str, Any] = {
        "ok": True,
        "enabled": enabled,
        "count": len(CATALOG) if enabled else 0,
        "total": len(CATALOG),
        "address_prefix": VIRTUAL_ADDRESS_PREFIX,
        "catalog": [
            {key: entry[key] for key in (
                "address", "default_name", "model", "width", "height", "palette",
                "sdk_type", "scenario", "scenario_label", "scenario_note",
            )}
            for entry in catalog_entries()
        ],
    }
    if include_devices:
        from .ws_shared import _load_project_data

        data = await _load_project_data(hass)
        result["devices"] = (
            build_virtual_displays(
                int(time.time()),
                data.get("device_names", {}),
                data.get("device_gateway_preferences", {}),
            )
            if enabled
            else []
        )
    return result


# ------------------------------------------------------------- HA registration --


def _register_all(hass: Any, entry_id: str, devices: list[dict[str, Any]]) -> int:
    from .device_registry import register_display_device

    registered = 0
    for device in devices:
        try:
            # The model of the HA device says it is virtual; the panel keeps the plain
            # model string (it reads the palette from it).
            register_display_device(
                hass, entry_id, {**device, "model": f"{device['model']} (virtuální)"}, []
            )
            registered += 1
        except Exception as exc:  # one failure must not stop the rest
            _LOGGER.warning("Virtual display %s: registration failed: %s", device.get("address"), exc)
    return registered


def _purge_registry(hass: Any, entry_id: str | None) -> int:
    """Remove the virtual displays' devices (and with them their entities)."""
    from homeassistant.helpers import device_registry as dr

    from .device_registry import display_states

    states = display_states(hass)
    for address in [key for key in states if is_virtual_address(key)]:
        states.pop(address, None)
    if not entry_id:
        return 0
    registry = dr.async_get(hass)
    removed = 0
    for device in list(dr.async_entries_for_config_entry(registry, entry_id)):
        if any(
            domain == DOMAIN and str(identifier).upper().startswith(f"DISPLAY:{VIRTUAL_ADDRESS_PREFIX}")
            for domain, identifier in device.identifiers
        ):
            registry.async_remove_device(device.id)
            removed += 1
    return removed


async def async_startup(hass: Any, entry_id: str) -> None:
    """Called once while the integration entry is set up.

    Switched on: re-seed the telemetry the sensors read. Switched off: make sure
    no leftover virtual device (for example after an interrupted removal)
    survives in the registries.
    """
    try:
        if await async_is_enabled(hass):
            from .ws_shared import _load_project_data

            data = await _load_project_data(hass)
            _register_all(
                hass,
                entry_id,
                build_virtual_displays(
                    int(time.time()),
                    data.get("device_names", {}),
                    data.get("device_gateway_preferences", {}),
                ),
            )
        else:
            _purge_registry(hass, entry_id)
    except Exception as exc:
        _LOGGER.warning("Virtual displays: startup step failed: %s", exc)


async def async_enable(hass: Any) -> dict[str, Any]:
    """Switch the set on and register it in Home Assistant."""
    from .device_registry import integration_entry_id
    from .ws_shared import _load_project_data

    state = _state(hass)
    async with state["lock"]:
        await _async_set_enabled(hass, True)
        data = await _load_project_data(hass)
        devices = build_virtual_displays(
            int(time.time()),
            data.get("device_names", {}),
            data.get("device_gateway_preferences", {}),
        )
        entry_id = integration_entry_id(hass)
        registered = _register_all(hass, entry_id, devices) if entry_id else 0
    result = await async_status(hass, include_devices=True)
    result["registered_in_ha"] = registered
    return result


async def async_disable(hass: Any) -> dict[str, Any]:
    """Switch the set off and remove everything it created."""
    from .automation import get_entity_auto_update_manager
    from .device_registry import integration_entry_id
    from .display_preview import _preview_store, async_load_display_previews
    from .queue import get_transfer_queue
    from .ws_shared import (
        PENDING_AUTOMATIONS_KEY,
        _load_project_data,
        _project_store,
        _save_gateway_preferences,
    )

    state = _state(hass)
    summary: dict[str, int] = {}
    async with state["lock"]:
        await _async_set_enabled(hass, False)

        # 1. Queue: cancel anything still running for a virtual display, then
        # drop the jobs from the history. Nothing physical is involved.
        queue = get_transfer_queue(hass)
        await queue._ensure_loaded()
        for job in list(queue._jobs):
            if is_virtual_address(job.get("address")):
                task = queue._job_tasks.get(str(job.get("id")))
                if task is not None and not task.done():
                    task.cancel()
        for address, (_job_id, task) in list(queue._automatic_tasks.items()):
            if is_virtual_address(address) and not task.done():
                task.cancel()
        await asyncio.sleep(0.1)  # let the cancellations settle
        before = len(queue._jobs)
        queue._jobs = [job for job in queue._jobs if not is_virtual_address(job.get("address"))]
        summary["queue_jobs"] = before - len(queue._jobs)
        await queue._save_history()

        # 2. Automatic refreshes created from a virtual display.
        manager = get_entity_auto_update_manager(hass)
        removed_automations = 0
        for address in [key for key in list(manager._configs) if is_virtual_address(key)]:
            await manager.async_set_config(address, None)
            removed_automations += 1
        summary["automations"] = removed_automations
        pending = hass.data.get(DOMAIN, {}).get(PENDING_AUTOMATIONS_KEY, {})
        for address in [key for key in list(pending) if is_virtual_address(key)]:
            pending.pop(address, None)

        # 3. Stored previews.
        previews = await async_load_display_previews(hass)
        stale = [key for key in list(previews) if is_virtual_address(key)]
        for address in stale:
            previews.pop(address, None)
        if stale:
            await _preview_store(hass).async_save({"previews": previews})
        summary["previews"] = len(stale)

        # 4. Names, route locks and drafts the user created for them.
        data = await _load_project_data(hass)
        changed = 0
        for key in ("device_names", "device_drafts"):
            mapping = data.get(key, {})
            for address in [item for item in list(mapping) if is_virtual_address(item)]:
                mapping.pop(address, None)
                changed += 1
        preferences = data.get("device_gateway_preferences", {})
        pref_changed = 0
        for address in [item for item in list(preferences) if is_virtual_address(item)]:
            preferences.pop(address, None)
            pref_changed += 1
        if changed or pref_changed:
            await _project_store(hass).async_save(data)
        if pref_changed:
            await _save_gateway_preferences(hass, preferences)
        summary["drafts_and_names"] = changed + pref_changed

        # 5. Home Assistant devices and entities.
        summary["ha_devices"] = _purge_registry(hass, integration_entry_id(hass))
    result = await async_status(hass, include_devices=True)
    result["removed"] = summary
    return result
