"""Websocket commands that act on a single eInk display."""

from __future__ import annotations

from typing import Any
import base64
import io
import re
import time

from homeassistant.components import bluetooth, websocket_api
from homeassistant.core import HomeAssistant
import voluptuous as vol

from .automation import get_entity_auto_update_manager
from .const import (
    DISCOVERY_CACHE_KEY,
    DISCOVERY_GRACE_SECONDS,
    DISCOVERY_UNSEEN_GRACE_SECONDS,
    LOCAL_ROUTE_ID,
    PARTIAL_UPDATE_CONFIRMED_SDK_TYPES,
)
from .display_locks import (
    MAX_LOCK_ADDRESSES,
    async_load_display_locks,
    async_locked_addresses,
    async_set_display_locks,
    normalize_lock_addresses,
)
from .palettes import palette_info
from .discovery import parse_dratek_advertisement, parse_dratek_manufacturer_data
from .device_registry import integration_entry_id, register_display_device
from .gateway import (
    async_load_gateways,
    async_scan_gateway,
)
from .queue import get_transfer_queue
from .radio import get_radio_lock
from .routing import paths_allowed_by_gateway_lock, route_preference_key
from .virtual_displays import (
    VIRTUAL_GATEWAYS,
    async_virtual_scan_devices,
    is_virtual_address,
)
from .transfer import DratekTransfer
from .ws_shared import (
    _battery_payload,
    _load_project_data,
    _normalize_address,
    _project_store,
    _save_gateway_preferences,
)


@websocket_api.require_admin
@websocket_api.websocket_command(
    {
        "type": "dratek_eink/render_preview",
        "address": str,
        "automation": dict,
    }
)
@websocket_api.async_response
async def websocket_render_preview(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Return the canonical image used by automatic display refreshes."""
    try:
        image = await get_entity_auto_update_manager(hass).async_render_preview(
            msg["address"],
            msg["automation"],
        )
        def _encode() -> str:
            output = io.BytesIO()
            image.save(output, format="PNG")
            return base64.b64encode(output.getvalue()).decode("ascii")

        # PNG-encoding a large panel takes long enough to stall the event loop.
        encoded = await hass.async_add_executor_job(_encode)
    except Exception as exc:  # render failures must reach the designer
        connection.send_error(msg["id"], "preview_failed", str(exc))
        return
    connection.send_result(
        msg["id"],
        {
            "ok": True,
            "image": f"data:image/png;base64,{encoded}",
            "width": image.width,
            "height": image.height,
        },
    )


@websocket_api.require_admin
@websocket_api.websocket_command({"type": "dratek_eink/scan"})
@websocket_api.async_response
async def websocket_scan(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    now = int(time.time())
    local_scan_error = ""
    try:
        scanner_count = bluetooth.async_scanner_count(hass, connectable=True)
        service_infos = bluetooth.async_discovered_service_info(hass, connectable=True)
    except Exception as exc:  # BLE availability can differ by HA installation
        scanner_count = 0
        service_infos = []
        local_scan_error = str(exc)

    devices_by_address: dict[str, dict[str, Any]] = {}
    ble_devices = []
    debug = [
        f"Bluetooth scanners detected: {scanner_count}",
        f"BLE advertisements currently cached by Home Assistant: {len(service_infos)}",
    ]
    if local_scan_error:
        debug.append(f"Integrated Bluetooth scan failed: {local_scan_error}")

    for service_info in service_infos:
        address = getattr(service_info, "address", "")
        manufacturer_data = getattr(service_info, "manufacturer_data", {}) or {}
        service_uuids = getattr(service_info, "service_uuids", []) or []
        name = getattr(service_info, "name", "") or ""
        rssi = getattr(service_info, "rssi", None)

        ble_devices.append(
            {
                "address": address,
                "name": name,
                "rssi": rssi,
                "manufacturer_ids": [f"0x{int(key):04X}" for key in manufacturer_data],
                "service_uuids": list(service_uuids),
            }
        )

        device = parse_dratek_advertisement(service_info)
        if device is None:
            continue

        normalized_address = device.address.upper()
        devices_by_address[normalized_address] = {
                "address": device.address,
                "name": device.name,
                "physical_code": device.physical_code,
                "rssi": device.rssi,
                "raw_type": device.raw_type,
                "sdk_type": device.sdk_type,
                "profile": f"0x{device.profile:02X}",
                **_battery_payload(device),
                "sw": device.sw,
                "hw": device.hw,
                "model": device.model,
                "partial_update": True,
                "partial_update_confirmed": device.sdk_type in PARTIAL_UPDATE_CONFIRMED_SDK_TYPES,
                **palette_info(device.sdk_type),
                "paths": [{
                    "type": "local",
                    "id": "local",
                    "name": "Home Assistant Bluetooth",
                    "rssi": device.rssi,
                    "last_seen_at": now,
                }],
            }

    gateways = await async_load_gateways(hass)
    # Scanning every gateway at once looked like free concurrency - each request
    # goes to a different ESP32 over HTTP. Physically it made every gateway
    # transmit an active BLE scan into the same band at the same moment, so the
    # loop below stays sequential.
    #
    # It used to run under the local radio slot as well, and skip every gateway
    # outright when that slot stayed busy for five seconds. But a gateway scan
    # never touches Home Assistant's adapter: each ESP32 owns its own BLE radio
    # (see radio.py) and the scheduler's own _async_scan_gateways has
    # always scanned them with no radio gating at all. The only thing the gate
    # achieved was that any local transfer - minutes, for an 800x480 image -
    # blanked every gateway out of the connection map, so a gateway sitting
    # right next to its displays was drawn as serving none of them while Home
    # Assistant appeared to serve them all.
    scanned_gateways: list[dict[str, Any]] = []
    gateway_results: list[Any] = []
    if gateways:
        if get_radio_lock(hass).locked():
            # Worth surfacing: RSSI read during a transfer is noisier than usual.
            debug.append(
                "A display transfer is in flight; gateway scan results may be "
                "noisier than usual."
            )
        for gateway in gateways:
            scanned_gateways.append(gateway)
            try:
                # The scan behind the Obnovit button is the one a person is
                # waiting on, and the thing it is looking for advertises every
                # few seconds at best. Five seconds per gateway missed displays
                # often enough to be reported as them going inactive; eight is
                # still under the HTTP timeout and roughly halves the chance of
                # a window falling between two advertisements. The background
                # route scan stays short (GATEWAY_ROUTE_SCAN_SECONDS) - it runs
                # unattended and has the discovery cache to fall back on.
                gateway_results.append(await async_scan_gateway(hass, gateway["id"], 8))
            except Exception as exc:  # one unreachable gateway must not hide the rest
                gateway_results.append(exc)

    for gateway, scan_result in zip(scanned_gateways, gateway_results, strict=False):
        gateway_name = gateway.get("name") or "DRATEK eInk gateway"
        if isinstance(scan_result, Exception):
            debug.append(f"Gateway {gateway_name}: scan failed: {scan_result}")
            continue
        if not scan_result or not scan_result.get("ok"):
            debug.append(f"Gateway {gateway_name}: scan failed: {(scan_result or {}).get('error', 'offline')}")
            continue
        # A gateway answering with null or odd entries must cost its own result,
        # not the whole scan of every other gateway and the local adapter.
        remote_devices = [
            item for item in (scan_result.get("devices") or []) if isinstance(item, dict)
        ]
        debug.append(f"Gateway {gateway_name}: {len(remote_devices)} BLE advertisements")
        for remote in remote_devices:
            if not remote.get("dratek"):
                continue
            address = str(remote.get("address") or "").upper()
            if not address:
                continue
            parsed = None
            manufacturer_hex = str(remote.get("manufacturer_data") or "")
            try:
                manufacturer = bytes.fromhex(manufacturer_hex)
                if len(manufacturer) >= 2 and int.from_bytes(manufacturer[:2], "little") == 0x5053:
                    manufacturer = manufacturer[2:]
                parsed = parse_dratek_manufacturer_data(
                    address, remote.get("name"), remote.get("rssi"), manufacturer
                )
            except ValueError:
                debug.append(f"Gateway {gateway_name}: invalid manufacturer data for {address}")

            path = {
                "type": "gateway",
                "id": gateway["id"],
                "name": gateway_name,
                "host": gateway.get("host"),
                "rssi": remote.get("rssi"),
                "last_seen_at": now,
            }
            existing = devices_by_address.get(address)
            if existing:
                existing["paths"].append(path)
                continue
            if parsed is None:
                continue
            devices_by_address[address] = {
                "address": parsed.address.upper(),
                "name": parsed.name,
                "physical_code": parsed.physical_code,
                "rssi": parsed.rssi,
                "raw_type": parsed.raw_type,
                "sdk_type": parsed.sdk_type,
                "profile": f"0x{parsed.profile:02X}",
                **_battery_payload(parsed),
                "sw": parsed.sw,
                "hw": parsed.hw,
                "model": parsed.model,
                "partial_update": True,
                "partial_update_confirmed": parsed.sdk_type in PARTIAL_UPDATE_CONFIRMED_SDK_TYPES,
                **palette_info(parsed.sdk_type),
                "paths": [path],
            }

    discovery_cache = hass.data.setdefault(DISCOVERY_CACHE_KEY, {})
    for address, device in devices_by_address.items():
        # Cache paths independently. A display may be observed locally or by
        # gateway A while a short scan on gateway B misses one advertisement.
        # Replacing the whole device here used to erase the still-valid B path
        # immediately, making cards jump between gateways or disappear from the
        # connection map despite a strong previous RSSI.
        cached_device = discovery_cache.get(address)
        cached_paths = cached_device.get("paths", []) if isinstance(cached_device, dict) else []
        current_path_keys = {
            (str(path.get("type") or ""), str(path.get("id") or ""))
            for path in device.get("paths", [])
        }
        for cached_path in cached_paths if isinstance(cached_paths, list) else []:
            if not isinstance(cached_path, dict):
                continue
            path_key = (
                str(cached_path.get("type") or ""),
                str(cached_path.get("id") or ""),
            )
            if path_key in current_path_keys:
                continue
            path_seen_at = int(
                cached_path.get("last_seen_at")
                or cached_device.get("last_seen_at")
                or 0
            )
            if path_seen_at and now - path_seen_at <= DISCOVERY_GRACE_SECONDS:
                retained_path = dict(cached_path)
                # Still true, and still what routing sorts on: this route was
                # not heard in this pass. How long it has been silent is a
                # separate question, and the one the UI should be asking.
                retained_path["temporarily_unseen"] = True
                retained_path["unseen_for"] = max(0, now - path_seen_at)
                retained_path["out_of_range"] = (
                    now - path_seen_at > DISCOVERY_UNSEEN_GRACE_SECONDS
                )
                device.setdefault("paths", []).append(retained_path)
                current_path_keys.add(path_key)
        device["last_seen_at"] = now
        device["temporarily_unseen"] = False
        device["unseen_for"] = 0
        device["out_of_range"] = False
        # A manual upload held for this display has been waiting for exactly
        # this moment. Waking it here means it goes out within a second of the
        # display coming back, instead of on the waiting job's own poll tick.
        get_transfer_queue(hass).async_notify_display_seen(address)
        discovery_cache[address] = dict(device)
    for address, cached_device in list(discovery_cache.items()):
        if address in devices_by_address:
            continue
        last_seen_at = int(cached_device.get("last_seen_at") or 0)
        if last_seen_at and now - last_seen_at <= DISCOVERY_GRACE_SECONDS:
            unseen_for = max(0, now - last_seen_at)
            # A display that was heard a minute ago has not gone anywhere - it
            # simply did not advertise inside this scan's window. Only once it
            # has been silent for longer than the settle window is it worth
            # telling the user it is out of range.
            out_of_range = unseen_for > DISCOVERY_UNSEEN_GRACE_SECONDS
            retained = dict(cached_device)
            retained["temporarily_unseen"] = True
            retained["unseen_for"] = unseen_for
            retained["out_of_range"] = out_of_range
            retained["paths"] = [
                {
                    **path,
                    "temporarily_unseen": True,
                    "unseen_for": unseen_for,
                    "out_of_range": out_of_range,
                }
                for path in retained.get("paths", [])
                if isinstance(path, dict)
            ]
            devices_by_address[address] = retained
        else:
            discovery_cache.pop(address, None)

    devices = list(devices_by_address.values())
    project_data = await _load_project_data(hass)
    device_names = project_data.get("device_names", {})
    gateway_preferences = project_data.get("device_gateway_preferences", {})
    for device in devices:
        device["paths"].sort(
            key=lambda path: (
                not bool(path.get("temporarily_unseen")),
                path.get("rssi") if isinstance(path.get("rssi"), (int, float)) else -999,
            ),
            reverse=True,
        )
        # Keep the complete measured topology separate from the routes allowed
        # to own a transfer. A manual route lock is intentionally exclusive for
        # sending, but it must not erase the fact that another gateway (or the
        # HA Bluetooth adapter) can currently hear this display. The connection
        # map consumes observed_paths; transfer selection continues to consume
        # the filtered paths list below.
        device["observed_paths"] = [dict(path) for path in device["paths"]]
        gateway_paths = [path for path in device["paths"] if path.get("type") == "gateway"]
        address = _normalize_address(device["address"])
        selected_gateway_id = str(gateway_preferences.get(address) or "")
        selected_gateway = next(
            (gateway for gateway in gateways if str(gateway.get("id") or "") == selected_gateway_id),
            None,
        )
        selected_path = next(
            (path for path in gateway_paths if str(path.get("id") or "") == selected_gateway_id),
            None,
        )
        if selected_gateway_id == LOCAL_ROUTE_ID:
            local_path = next(
                (path for path in device["paths"] if path.get("type") == "local"),
                None,
            )
            device["gateway_selection"] = "manual"
            device["selected_gateway_id"] = LOCAL_ROUTE_ID
            device["preferred_path"] = local_path or {
                "type": "local",
                "id": LOCAL_ROUTE_ID,
                "name": "Home Assistant Bluetooth",
                "rssi": None,
                "unavailable": True,
            }
            # A manual lock is exclusive.  Other gateway observations remain
            # useful in the raw discovery cache, but must not be exposed as
            # usable routes until the display is unlocked.
            device["paths"] = paths_allowed_by_gateway_lock(
                device["paths"], selected_gateway_id
            ) or [device["preferred_path"]]
        elif selected_gateway:
            device["gateway_selection"] = "manual"
            device["selected_gateway_id"] = selected_gateway_id
            device["preferred_path"] = selected_path or {
                "type": "gateway",
                "id": selected_gateway_id,
                "name": selected_gateway.get("name") or selected_gateway.get("host") or "DRATEK eInk gateway",
                "host": selected_gateway.get("host"),
                "rssi": None,
                "unavailable": True,
            }
            device["paths"] = paths_allowed_by_gateway_lock(
                device["paths"], selected_gateway_id
            ) or [device["preferred_path"]]
        else:
            device["gateway_selection"] = "auto"
            device["selected_gateway_id"] = ""
            # Rank every gateway that heard this display - in this scan or
            # carried forward from the discovery cache - by the same rule the
            # write itself uses (routing.route_preference_key).
            #
            # This branch used to consider only gateways seen in the current
            # scan, and among those took the first in store order rather than
            # the strongest. BLE advertisements are intermittent by design, so
            # one missed sweep dropped a display back onto local Bluetooth in
            # the map even though _async_gateway_routes would still have routed
            # the actual write through the gateway - the map and the transfer
            # disagreed, and the map was the one that was wrong.
            ranked_gateways = sorted(
                (path for path in device["paths"] if path.get("type") == "gateway"),
                key=route_preference_key,
                reverse=True,
            )
            local_paths = [p for p in device["paths"] if p.get("type") == "local"]
            if ranked_gateways:
                device["preferred_path"] = ranked_gateways[0]
            elif local_paths:
                device["preferred_path"] = local_paths[0]
            elif device["paths"]:
                device["preferred_path"] = device["paths"][0]
            else:
                # A device retained purely from a stale discovery_cache entry
                # (grace-period carry-forward, see the loop above) could reach
                # here with an empty "paths" list if that cached snapshot
                # never had one - device["paths"][0] used to raise IndexError
                # in that case, which crashed the whole scan (every device,
                # not just this one) instead of just marking this one
                # unavailable.
                device["preferred_path"] = {
                    "type": "local", "id": LOCAL_ROUTE_ID,
                    "name": "Home Assistant Bluetooth", "rssi": None, "unavailable": True,
                }
        device["rssi"] = device["preferred_path"].get("rssi")
        device["display_name"] = str(device_names.get(address, ""))

    entry_id = integration_entry_id(hass)
    if entry_id:
        for device in devices:
            register_display_device(hass, entry_id, device, gateways)

    # Virtual test displays (virtual_displays.py) join the result only while the
    # user has switched the set on. They are not cached or registered here.
    try:
        devices.extend(
            await async_virtual_scan_devices(
                hass, now, device_names, gateway_preferences
            )
        )
    except Exception as exc:  # never let the test feature break a real scan
        debug.append(f"Virtual displays unavailable: {exc}")

    # Content lock (display_locks.py): shown on every card, enforced elsewhere.
    display_locks = await async_load_display_locks(hass)
    for device in devices:
        lock_key = _normalize_address(device.get("address"))
        device["locked"] = lock_key in display_locks
        device["locked_at"] = display_locks.get(lock_key) or None

    try:
        auto_manager = get_entity_auto_update_manager(hass)
        automation_configs = await auto_manager.async_list_configs()
        automations_by_address = {
            str(item.get("address") or "").upper(): item
            for item in automation_configs
            if isinstance(item, dict) and item.get("address")
        }
        for device in devices:
            dev_addr = str(device.get("address") or "").upper()
            device["automation"] = automations_by_address.get(dev_addr)
    except Exception:
        pass

    devices.sort(key=lambda item: item["physical_code"])
    ble_devices.sort(key=lambda item: (item["name"] or "", item["address"]))

    if scanner_count == 0:
        debug.append("No active Bluetooth adapter or Bluetooth proxy was detected.")
    elif not devices:
        debug.append("Bluetooth works, but no DRATEK eInk advertisement was found.")
    else:
        debug.append(f"DRATEK eInk displays found: {len(devices)}")

    connection.send_result(
        msg["id"],
        {
            "ok": True,
            "scanner_count": scanner_count,
            # Travels with scanner_count so the panel can decide in one go
            # whether the "no Bluetooth adapter" warning is worth showing. A
            # gateway drives displays over the network and needs no Home
            # Assistant adapter at all, and asking for the gateway list
            # separately would make the banner flash on every load in the gap
            # before that second answer arrived.
            "gateway_count": len(gateways),
            "ble_count": len(service_infos),
            "devices": devices,
            "ble_devices": ble_devices,
            "debug": debug,
        },
    )


@websocket_api.require_admin
@websocket_api.websocket_command(
    {
        "type": "dratek_eink/devices/set_name",
        "address": str,
        "name": str,
    }
)
@websocket_api.async_response
async def websocket_set_device_name(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    address = _normalize_address(msg["address"])
    name = str(msg["name"] or "").strip()[:80]
    data = await _load_project_data(hass)
    if name:
        data["device_names"][address] = name
    else:
        data["device_names"].pop(address, None)
    await _project_store(hass).async_save(data)
    entry_id = integration_entry_id(hass)
    if entry_id:
        cached = hass.data.get(DISCOVERY_CACHE_KEY, {}).get(address, {})
        register_display_device(
            hass,
            entry_id,
            {**cached, "address": address, "display_name": name},
            await async_load_gateways(hass),
        )
    connection.send_result(msg["id"], {"address": address, "name": name})


@websocket_api.require_admin
@websocket_api.websocket_command(
    {
        "type": "dratek_eink/devices/set_gateway",
        "address": str,
        "gateway_id": str,
    }
)
@websocket_api.async_response
async def websocket_set_device_gateway(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    address = _normalize_address(msg["address"])
    gateway_id = str(msg.get("gateway_id") or "").strip()
    local_route = gateway_id == LOCAL_ROUTE_ID
    gateways = await async_load_gateways(hass)
    gateway = next(
        (item for item in gateways if str(item.get("id") or "") == gateway_id),
        None,
    )
    if is_virtual_address(address):
        # A virtual test display can only be pinned to Home Assistant Bluetooth
        # or a virtual gateway; a real gateway must never be tied to it.
        if gateway_id and not local_route and gateway_id not in VIRTUAL_GATEWAYS:
            connection.send_error(
                msg["id"], "gateway_not_found", "Gateway was not found."
            )
            return
        gateway = {"name": VIRTUAL_GATEWAYS[gateway_id]["name"]} if gateway_id in VIRTUAL_GATEWAYS else None
    elif gateway_id and not local_route and gateway is None:
        connection.send_error(msg["id"], "gateway_not_found", "Gateway was not found.")
        return

    data = await _load_project_data(hass)
    if gateway_id:
        data["device_gateway_preferences"][address] = gateway_id
    else:
        data["device_gateway_preferences"].pop(address, None)
    await _project_store(hass).async_save(data)
    await _save_gateway_preferences(hass, data["device_gateway_preferences"])

    transport_name = "Home Assistant Bluetooth" if local_route else str(
        (gateway or {}).get("name")
        or (gateway or {}).get("host")
        or ""
    )
    await get_entity_auto_update_manager(hass).async_set_gateway_preference(
        address,
        gateway_id,
        transport_name,
    )
    connection.send_result(
        msg["id"],
        {
            "address": address,
            "gateway_selection": "manual" if gateway_id else "auto",
            "gateway_id": gateway_id,
            "transport_name": transport_name,
        },
    )


_ADDRESS_RE = re.compile(r"^[0-9A-F]{2}(:[0-9A-F]{2}){5}$")
_VIRTUAL_ADDRESS_RE = re.compile(r"^VR:TU:AL:[0-9A-Z:]{1,24}$")


def _is_valid_display_address(address: str) -> bool:
    return bool(_ADDRESS_RE.match(address) or _VIRTUAL_ADDRESS_RE.match(address))


def _split_addresses(raw: Any) -> tuple[list[str], list[str]]:
    """Normalized unique valid addresses, plus the entries that were not valid."""
    valid: list[str] = []
    invalid: list[str] = []
    for address in normalize_lock_addresses(raw):
        (valid if _is_valid_display_address(address) else invalid).append(address)
    return valid, invalid


def _real_colour_display(address: str, cached: Any) -> bool:
    """True for a real (non-virtual) display with a 6/7-colour panel."""
    if is_virtual_address(address) or not isinstance(cached, dict):
        return False
    palette = str(cached.get("palette") or "")
    if not palette and cached.get("sdk_type") is not None:
        try:
            palette = str(palette_info(int(cached["sdk_type"])).get("palette") or "")
        except (TypeError, ValueError):
            palette = ""
    return palette in ("bwrgby", "bwrgbyo")


_ADDRESS_LIST = vol.All([str], vol.Length(max=MAX_LOCK_ADDRESSES))

# include_locked: broadcast_prepare accepts it. keep_automation: a design upload that
# asks to keep the display's automation really keeps it (see ws_sending.py).
BULK_FEATURES = ("include_locked", "keep_automation")


@websocket_api.require_admin
@websocket_api.websocket_command(
    {
        "type": "dratek_eink/devices/set_lock",
        vol.Optional("address"): str,
        vol.Optional("addresses"): _ADDRESS_LIST,
        "locked": bool,
    }
)
@websocket_api.async_response
async def websocket_set_device_lock(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Lock or unlock one or more displays (content lock, not the route lock)."""
    raw = list(msg.get("addresses") or [])
    if msg.get("address"):
        raw.append(msg["address"])
    valid, invalid = _split_addresses(raw)
    if not valid and not invalid:
        connection.send_error(msg["id"], "invalid_format", "Chybí adresa displeje.")
        return
    if invalid:
        connection.send_error(
            msg["id"], "invalid_address", f"Neplatná adresa displeje: {invalid[0]}"
        )
        return
    result = await async_set_display_locks(hass, valid, bool(msg["locked"]))
    connection.send_result(
        msg["id"],
        {
            "ok": True,
            "locked": result["locked"],
            "addresses": result["addresses"],
            "changed": result["changed"],
            "locks": await async_load_display_locks(hass),
        },
    )


@websocket_api.require_admin
@websocket_api.websocket_command({"type": "dratek_eink/devices/get_locks"})
@websocket_api.async_response
async def websocket_get_device_locks(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Every locked display, including ones that are not currently scanned."""
    connection.send_result(
        msg["id"],
        # What the panel may rely on; an older backend sends no list at all.
        {"locks": await async_load_display_locks(hass), "features": list(BULK_FEATURES)},
    )


@websocket_api.require_admin
@websocket_api.websocket_command(
    {
        "type": "dratek_eink/devices/broadcast_prepare",
        "addresses": vol.All([str], vol.Length(min=1, max=MAX_LOCK_ADDRESSES)),
        vol.Optional("cancel_automations", default=False): bool,
        vol.Optional("include_locked", default=False): bool,
    }
)
@websocket_api.async_response
async def websocket_broadcast_prepare(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Server side of a multi-display send of the shared "Drátek" template.

    The image itself is rendered by the panel (per display palette and size) and
    sent display by display through the normal send commands. This command does
    the part that must be decided on the server before that: which of the chosen
    displays may be touched at all (locked ones come back in ``skipped_locked``),
    dropping their waiting queue jobs and, only when asked, their automations.
    Nothing is written to a display here.

    ``include_locked`` is the user's explicit "send to locked displays too" for
    this one write: they are accepted (and listed in ``locked_included``). The
    lock itself is not touched, and the write that follows still has to carry
    ``override_lock`` or it is refused.
    """
    valid, invalid = _split_addresses(msg["addresses"])
    locked = set(await async_locked_addresses(hass, valid))
    blocked = set() if msg.get("include_locked") else locked
    # A real 6/7-colour display cannot be written yet (SIX_COLOUR_WIRE_READY is
    # empty), so it is refused here. A virtual test display is simulated and is
    # accepted whatever palette it pretends to have. A display with content of
    # its own is accepted too: overwriting it is the user's explicit choice.
    cache = hass.data.get(DISCOVERY_CACHE_KEY, {})
    unsupported = [
        address for address in valid
        if address not in blocked and _real_colour_display(address, cache.get(address))
    ]
    accepted = [address for address in valid if address not in blocked and address not in unsupported]
    cancelled_jobs = 0
    queue = get_transfer_queue(hass)
    if accepted:
        wanted = set(accepted)
        snapshot = await queue.async_snapshot(include_logs=False)
        for job in snapshot.get("jobs", []):
            if (
                str(job.get("address") or "").upper() in wanted
                and job.get("status") == "queued"
                and queue.async_cancel_job(str(job.get("id") or ""))
            ):
                cancelled_jobs += 1
    cleared_automations: list[str] = []
    if accepted and msg["cancel_automations"]:
        manager = get_entity_auto_update_manager(hass)
        await manager.async_initialize()
        for address in accepted:
            if address in manager._configs:
                await manager.async_set_config(address, None)
                cleared_automations.append(address)
    connection.send_result(
        msg["id"],
        {
            "ok": True,
            "accepted": accepted,
            "skipped_locked": [address for address in valid if address in blocked],
            "locked_included": [address for address in accepted if address in locked],
            "skipped_unsupported": unsupported,
            "invalid": invalid,
            "cancelled_jobs": cancelled_jobs,
            "cleared_automations": cleared_automations,
        },
    )
