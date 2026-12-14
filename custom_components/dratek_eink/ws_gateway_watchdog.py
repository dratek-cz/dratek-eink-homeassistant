"""Websocket commands of the gateway watchdog: state, settings, manual restart.

Only registered gateways can be addressed (by their stored id), so none of these
commands can be pointed at an arbitrary host.
"""

from __future__ import annotations

import logging
from typing import Any

from homeassistant.components import websocket_api
from homeassistant.core import HomeAssistant
import voluptuous as vol

from .gateway_watchdog import ManualRestartError, SettingsError, get_gateway_watchdog

_LOGGER = logging.getLogger(__name__)


@websocket_api.require_admin
@websocket_api.websocket_command({"type": "dratek_eink/gateways/watchdog_status"})
@websocket_api.async_response
async def websocket_gateway_watchdog_status(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    status = await get_gateway_watchdog(hass).async_status()
    connection.send_result(msg["id"], {"gateways": status})


@websocket_api.require_admin
@websocket_api.websocket_command(
    {
        "type": "dratek_eink/gateways/watchdog_settings",
        "gateway_id": str,
        vol.Optional("auto"): bool,
        # "" removes the smart plug.
        vol.Optional("plug_entity"): vol.All(str, vol.Length(max=255)),
        # 0 switches the preventive restart off.
        vol.Optional("preventive_days"): vol.All(int, vol.Range(min=0, max=365)),
    }
)
@websocket_api.async_response
async def websocket_gateway_watchdog_settings(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    watchdog = get_gateway_watchdog(hass)
    try:
        await watchdog.async_set_settings(
            msg["gateway_id"], msg.get("auto"), msg.get("plug_entity"),
            msg.get("preventive_days"),
        )
    except SettingsError as exc:
        connection.send_error(msg["id"], exc.code, exc.code)
        return
    except Exception as exc:
        _LOGGER.exception("Gateway watchdog settings could not be saved")
        connection.send_error(msg["id"], "save_failed", type(exc).__name__)
        return
    connection.send_result(msg["id"], {"gateways": await watchdog.async_status()})


@websocket_api.require_admin
@websocket_api.websocket_command(
    {"type": "dratek_eink/gateways/restart", "gateway_id": str}
)
@websocket_api.async_response
async def websocket_restart_gateway(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    watchdog = get_gateway_watchdog(hass)
    try:
        await watchdog.async_manual_restart(msg["gateway_id"])
    except ManualRestartError as exc:
        connection.send_error(msg["id"], exc.code, exc.code)
        return
    except Exception as exc:
        _LOGGER.exception("Manual gateway restart could not be started")
        connection.send_error(msg["id"], "restart_failed", type(exc).__name__)
        return
    connection.send_result(
        msg["id"], {"ok": True, "gateways": await watchdog.async_status()}
    )
