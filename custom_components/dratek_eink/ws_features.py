"""What the running backend can do, for a panel that may be newer than it.

The panel's files are replaced on disk while Home Assistant keeps running the old Python until it is
restarted. A feature the panel may only use once the backend draws it too is announced here.
"""

from __future__ import annotations

from typing import Any

from homeassistant.components import websocket_api
from homeassistant.core import HomeAssistant, callback

FEATURES: dict[str, Any] = {
    # Parts of the ready-made templates may be bound as widgets (automatic refresh draws them).
    "template_widgets": 1,
    # The pictogram of the current weather is redrawn by automatic refresh.
    "weather_icon": 1,
}


@websocket_api.require_admin
@websocket_api.websocket_command({"type": "dratek_eink/features"})
@callback
def websocket_features(hass: HomeAssistant, connection: Any, msg: dict[str, Any]) -> None:
    connection.send_result(msg["id"], dict(FEATURES))
