"""Websocket commands for the virtual test displays (see virtual_displays.py)."""

from __future__ import annotations

import logging
from typing import Any

from homeassistant.components import websocket_api
from homeassistant.core import HomeAssistant

from .virtual_displays import async_disable, async_enable, async_status

_LOGGER = logging.getLogger(__name__)


@websocket_api.require_admin
@websocket_api.websocket_command({"type": "dratek_eink/virtual_displays/status"})
@websocket_api.async_response
async def websocket_virtual_displays_status(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    connection.send_result(msg["id"], await async_status(hass, include_devices=True))


@websocket_api.require_admin
@websocket_api.websocket_command({"type": "dratek_eink/virtual_displays/add"})
@websocket_api.async_response
async def websocket_virtual_displays_add(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    try:
        result = await async_enable(hass)
    except Exception as exc:
        _LOGGER.exception("Adding the virtual test displays failed")
        connection.send_error(msg["id"], "virtual_displays_failed", str(exc))
        return
    connection.send_result(msg["id"], result)


@websocket_api.require_admin
@websocket_api.websocket_command({"type": "dratek_eink/virtual_displays/remove"})
@websocket_api.async_response
async def websocket_virtual_displays_remove(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    try:
        result = await async_disable(hass)
    except Exception as exc:
        _LOGGER.exception("Removing the virtual test displays failed")
        connection.send_error(msg["id"], "virtual_displays_failed", str(exc))
        return
    connection.send_result(msg["id"], result)
