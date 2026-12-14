"""Websocket API: the built-in weather (Open-Meteo) for the panel's previews."""

from __future__ import annotations

from typing import Any

from homeassistant.components import websocket_api
from homeassistant.core import HomeAssistant

from . import weather_source


@websocket_api.require_admin
@websocket_api.websocket_command({"type": "dratek_eink/weather/builtin"})
@websocket_api.async_response
async def websocket_weather_builtin(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """Current weather + daily + hourly forecast, from the same cache the automatic refresh uses.

    Never an error for "no data": {"available": false} lets the panel keep its sample values.
    """
    data = await weather_source.async_get_builtin_weather(hass)
    if not data:
        connection.send_result(msg["id"], {"available": False})
        return
    connection.send_result(msg["id"], {
        "available": True,
        "stale": bool(data.get("stale")),
        "updated": data.get("updated"),
        "current": data.get("current"),
        "daily": data.get("daily"),
        "hourly": data.get("hourly"),
    })
