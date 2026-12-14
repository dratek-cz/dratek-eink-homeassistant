"""Websocket commands for the connection map: where each node was placed.

The map opens on the Home Assistant server location. Customers drag the gateways
and displays to where they really are, and the panel remembers it here. Nodes
are keyed "gw:<gateway id>" and "dev:<ADDRESS>"; "ha" is the server itself.
"""

from __future__ import annotations

import math
from typing import Any

from homeassistant.components import websocket_api
from homeassistant.core import HomeAssistant
from homeassistant.helpers.storage import Store
import voluptuous as vol

from .const import DOMAIN

STORE_KEY = "dratek_eink.map_positions"
STORE_VERSION = 1
STORE_DATA_KEY = "map_positions_store"
MAX_NODES = 500


def normalize_positions(value: Any) -> dict[str, dict[str, float]]:
    """Keep only well-formed finite coordinates, so one bad entry cannot break the map."""
    source = value.get("positions") if isinstance(value, dict) else None
    if not isinstance(source, dict):
        return {}
    result: dict[str, dict[str, float]] = {}
    for key, point in source.items():
        if not isinstance(key, str) or not key.strip() or not isinstance(point, dict):
            continue
        try:
            lat = float(point.get("lat"))
            lng = float(point.get("lng"))
        except (TypeError, ValueError):
            continue
        if not (math.isfinite(lat) and math.isfinite(lng)) or abs(lat) > 90 or abs(lng) > 180:
            continue
        result[key.strip()] = {"lat": lat, "lng": lng}
        if len(result) >= MAX_NODES:
            break
    return result


def _store(hass: HomeAssistant) -> Store:
    domain_data = hass.data.setdefault(DOMAIN, {})
    store = domain_data.get(STORE_DATA_KEY)
    if store is None:
        store = Store(hass, STORE_VERSION, STORE_KEY)
        domain_data[STORE_DATA_KEY] = store
    return store


async def async_load_positions(hass: HomeAssistant) -> dict[str, dict[str, float]]:
    return normalize_positions(await _store(hass).async_load())


@websocket_api.require_admin
@websocket_api.websocket_command({"type": "dratek_eink/map/get"})
@websocket_api.async_response
async def websocket_map_get(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    connection.send_result(
        msg["id"],
        {
            "positions": await async_load_positions(hass),
            "home": {"lat": float(hass.config.latitude), "lng": float(hass.config.longitude)},
        },
    )


@websocket_api.require_admin
@websocket_api.websocket_command(
    {
        "type": "dratek_eink/map/save",
        "key": vol.All(str, vol.Length(min=1, max=120)),
        "lat": vol.All(vol.Coerce(float), vol.Range(min=-90, max=90)),
        "lng": vol.All(vol.Coerce(float), vol.Range(min=-180, max=180)),
    }
)
@websocket_api.async_response
async def websocket_map_save(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    positions = await async_load_positions(hass)
    positions[msg["key"].strip()] = {"lat": msg["lat"], "lng": msg["lng"]}
    await _store(hass).async_save({"positions": normalize_positions({"positions": positions})})
    connection.send_result(msg["id"], {"ok": True})
