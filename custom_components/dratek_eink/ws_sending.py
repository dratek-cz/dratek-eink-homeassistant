"""Websocket commands that push a rendered design to a display."""

from __future__ import annotations

from typing import Any
import logging
import time

from homeassistant.components import websocket_api
from homeassistant.core import HomeAssistant
import voluptuous as vol

from .const import DOMAIN, LOCAL_ROUTE_ID
from .display_locks import async_reject_if_locked
from .design_image import async_decode_design_image
from .display_preview import async_save_display_preview
from .render import render_text_image
from .queue import gateway_resource, gateway_transport_name, get_transfer_queue
from .routing import route_capacity
from .transfer import DratekTransfer
from .automation import get_entity_auto_update_manager
from .gateway import async_gateway_route, async_send_gateway_payload
from .ws_shared import (
    _activate_entity_automation,
    _clear_entity_automation_if_matches,
    _clear_previous_entity_automation,
    _install_entity_automation,
    _load_project_data,
    _request_entity_automation_refresh,
)


_LOGGER = logging.getLogger(__name__)

DESIGN_UPLOADS_KEY = "design_uploads"
DESIGN_UPLOAD_CHUNK_BYTES = 64 * 1024
DESIGN_UPLOAD_MAX_CHUNKS = 128
DESIGN_UPLOAD_MAX_BYTES = 8 * 1024 * 1024
DESIGN_UPLOAD_TTL_SECONDS = 10 * 60
DESIGN_UPLOAD_MAX_SESSIONS = 16
# A ceiling on how many times one submission may put itself back at the end of
# the queue. Four is enough to ride out a display that is asleep, a gateway in
# its recovery backoff and a panel mid-refresh - the three ordinary reasons a
# write fails on a busy shelf - without letting a display that is genuinely
# dead (flat battery, taken off the shelf) cycle through the queue forever.
MAX_RETRY_BUDGET = 4


async def _async_route_preference(
    hass: HomeAssistant, address: str
) -> tuple[Any, str, str]:
    """Return routing settings without depending on an active automation."""
    manager = get_entity_auto_update_manager(hass)
    config = manager._configs.get(address.upper()) or {}
    project_data = await _load_project_data(hass)
    saved_route = str(
        project_data.get("device_gateway_preferences", {}).get(address.upper()) or ""
    )
    if saved_route:
        return manager, "manual", saved_route
    return (
        manager,
        str(config.get("gateway_selection") or "auto"),
        str(config.get("manual_gateway_id") or ""),
    )


async def _after_successful_send(
    hass: HomeAssistant,
    address: str,
    image: Any,
    orientation: Any,
    template_ids: Any,
    automation: Any,
    add_log: Any,
) -> None:
    """Persist the preview and arm the display's automatic refresh.

    Four copies of this tail existed - two on the local Bluetooth path, two on
    the gateway one - and they had already drifted apart in their log wording.
    A preview that cannot be saved is reported and swallowed on purpose: the
    pixels are on the display either way, and losing the thumbnail must not
    turn a completed transfer into a failed one.
    """
    try:
        await async_save_display_preview(
            hass, address, image, orientation, list(template_ids or [])
        )
    except Exception as exc:
        add_log(f"Display updated, but its preview could not be saved: {exc}")
    await _activate_entity_automation(hass, address, automation)
    await _request_entity_automation_refresh(hass, address, automation)


async def _async_submit_routed_transfer(
    hass: HomeAssistant,
    *,
    address: str,
    operation: str,
    local_runner,
    gateway_runner_factory,
    wait_for_completion: bool,
    retry_budget: int = 0,
) -> dict[str, Any]:
    """Submit through a pinned route or the smart multi-gateway pool."""
    manager, gateway_selection, manual_route = await _async_route_preference(
        hass, address
    )
    queue = get_transfer_queue(hass)
    if (
        gateway_selection == "manual"
        and manual_route
        and manual_route != LOCAL_ROUTE_ID
    ):
        route = await async_gateway_route(hass, manual_route) or {
            "id": manual_route, "name": "DRATEK eInk gateway", "rssi": None,
        }
        # A pinned gateway is used even while it is in its recovery backoff.
        # Skipping it here sent the display to Home Assistant's own adapter
        # instead - which on an installation whose displays are only reachable
        # through ESP32 gateways is not a fallback, it is a guaranteed failure.
        # Whether a backing-off gateway is still the best radio for a display is
        # decided in one place, TransferQueue._select_gateway_route, which knows
        # what the alternatives are; and a gateway that really is dead still
        # falls through below on its own failed result.
        result = await queue.async_submit(
            resource=gateway_resource(route),
            transport_type="gateway",
            transport_name=gateway_transport_name(route),
            address=address,
            operation=operation,
            runner=gateway_runner_factory(route),
            wait_for_completion=wait_for_completion,
            retry_budget=retry_budget,
            capacity=route_capacity(route),
        )
        if result and result.get("ok") is not False:
            return result
        _LOGGER.warning(
            "[%s] Pinned gateway %s failed or is offline (%s); falling back to other active gateways / local Bluetooth.",
            address, manual_route, result.get("error") if result else "unreachable"
        )

    async def rebind() -> tuple[str, str, str, Any] | None:
        """Answer "which radio should write this display" again, later.

        A queued job keeps the transport it was given at submit time, and that
        answer came from a three-second BLE scan. Displays advertise
        intermittently and a shelf-wide send queues a hundred of them at once,
        so a display that happened to be quiet in that window is pinned to
        local Bluetooth for the whole day it may then wait - even once it is
        awake and shouting at a gateway. The queue calls this before each
        attempt of a job that is waiting for its display.
        """
        fresh = await manager._async_gateway_routes(address)
        route = queue._select_gateway_route(fresh) if fresh else None
        if route is None:
            return ("local", "local", "Home Assistant Bluetooth", local_runner)
        return (
            gateway_resource(route),
            "gateway",
            gateway_transport_name(route),
            gateway_runner_factory(route),
        )

    routes = await manager._async_gateway_routes(address)
    if routes:
        result = await queue.async_submit_gateway_routes(
            routes=routes,
            address=address,
            operation=operation,
            runner_factory=gateway_runner_factory,
            wait_for_completion=wait_for_completion,
            rebind=rebind,
            retry_budget=retry_budget,
        )
        if result and result.get("ok") is not False:
            return result
    # Local Bluetooth is the fallback for a display no gateway reports hearing,
    # and it is still only a fallback: the chooser runs again when the transfer
    # comes up, and by then a gateway may well be offering the display. So the
    # row says the route is undecided rather than naming this one.
    return await queue.async_submit(
        resource="local",
        transport_type="local",
        transport_name="Trasa se určí při zápisu",
        address=address,
        operation=operation,
        runner=local_runner,
        wait_for_completion=wait_for_completion,
        rebind=rebind,
        retry_budget=retry_budget,
    )


@websocket_api.require_admin
@websocket_api.websocket_command(
    {
        "type": "dratek_eink/send_design",
        "address": str,
        "sdk_type": int,
        "image": str,
        "orientation": str,
        "transform": str,
        vol.Optional("software_version"): int,
        vol.Optional("automation"): dict,
        vol.Optional("template_ids"): [str],
        vol.Optional("override_lock", default=False): bool,
    }
)
@websocket_api.async_response
async def websocket_send_design(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    address = msg["address"]
    if await async_reject_if_locked(hass, connection, msg, address):
        return
    sdk_type = msg["sdk_type"]
    image_data = msg["image"]
    orientation = msg.get("orientation", "landscape")
    transform = msg.get("transform")
    log_lines: list[str] = []

    def log(message: str) -> None:
        log_lines.append(message)

    try:
        image = await async_decode_design_image(hass, image_data)
        await _clear_previous_entity_automation(hass, address)
        automation = msg.get("automation")
        automation = await _install_entity_automation(
            hass, address, automation, image=image, svg_template=msg.get("svg_template")
        )


        target_gateway_id = str(msg.get("gateway_id") or "")
        transport_name = ""
        manager, gateway_selection, manual_route = await _async_route_preference(
            hass, address
        )
        gateway_routes: list[dict[str, Any]] = []

        if not target_gateway_id and gateway_selection == "manual" and manual_route:
            if manual_route != LOCAL_ROUTE_ID:
                target_gateway_id = manual_route
        elif not target_gateway_id and gateway_selection != "manual":
            gateway_routes = await manager._async_gateway_routes(address)
            if gateway_routes:
                best = gateway_routes[0]
                target_gateway_id = str(best["id"])
                transport_name = str(best["name"])

        use_gateway = bool(target_gateway_id and target_gateway_id != LOCAL_ROUTE_ID)

        def gateway_runner_factory(route: dict[str, Any]):
            selected_gateway_id = str(route.get("id") or target_gateway_id)
            selected_gateway_name = str(
                route.get("name") or transport_name or "DRATEK eInk gateway"
            )

            async def run_gateway(add_log) -> dict[str, Any]:
                try:
                    add_log(
                        f"Sending editor design {image.width}x{image.height} via gateway "
                        f"{selected_gateway_name} (display RSSI {route.get('rssi', 'unknown')} dBm)."
                    )
                    res = await async_send_gateway_payload(
                        hass,
                        selected_gateway_id,
                        address,
                        sdk_type,
                        image,
                        transform,
                        orientation,
                        msg.get("software_version"),
                        log_callback=add_log,
                    )
                    if res and res.get("ok") is not False:
                        await _after_successful_send(
                            hass, address, image, orientation,
                            msg.get("template_ids"), automation, add_log,
                        )
                        return res
                    return res or {"ok": False, "error": "Gateway transfer failed."}
                except BaseException:
                    await _clear_entity_automation_if_matches(hass, address, automation)
                    raise

            return run_gateway

        async def run_local(add_log) -> dict[str, Any]:
            try:
                add_log(f"Sending editor design {image.width}x{image.height} to SDK type {sdk_type}.")
                if transform:
                    add_log(f"Using display transform: {transform}.")
                transfer = DratekTransfer(log=add_log, hass=hass)
                await transfer.send_image(
                    address,
                    sdk_type,
                    image,
                    transform,
                    orientation,
                    msg.get("software_version"),
                )
                add_log("Design sent.")
                await _after_successful_send(
                    hass, address, image, orientation,
                    msg.get("template_ids"), automation, add_log,
                )
                return {"ok": True, "address": address, "log": []}
            except BaseException:
                await _clear_entity_automation_if_matches(hass, address, automation)
                raise

        queue = get_transfer_queue(hass)
        if use_gateway and gateway_selection != "manual" and gateway_routes:
            result = await queue.async_submit_gateway_routes(
                routes=gateway_routes,
                address=address,
                operation="design",
                runner_factory=gateway_runner_factory,
                wait_for_completion=False,
            )
        elif use_gateway:
            pinned = await async_gateway_route(hass, target_gateway_id) or {
                "id": target_gateway_id,
                "name": transport_name or "DRATEK eInk gateway",
                "rssi": None,
            }
            result = await queue.async_submit(
                resource=gateway_resource(pinned),
                transport_type="gateway",
                transport_name=str(pinned["name"]),
                address=address,
                operation="design",
                runner=gateway_runner_factory(pinned),
                wait_for_completion=False,
                capacity=route_capacity(pinned),
            )
        else:
            result = await queue.async_submit(
                resource="local",
                transport_type="local",
                transport_name="Home Assistant Bluetooth",
                address=address,
                operation="design",
                runner=run_local,
                wait_for_completion=False,
            )


    except Exception as exc:  # BLE stack can raise platform-specific exceptions
        log(f"Send failed: {exc}")
        connection.send_result(
            msg["id"],
            {
                "ok": False,
                "address": address,
                "error": str(exc),
                "log": log_lines,
            },
        )
        return

    connection.send_result(msg["id"], result)


def _design_uploads(hass: HomeAssistant) -> dict[str, dict[str, Any]]:
    """Return temporary chunked design uploads and discard abandoned sessions."""
    domain_data = hass.data.setdefault(DOMAIN, {})
    uploads = domain_data.setdefault(DESIGN_UPLOADS_KEY, {})
    cutoff = time.time() - DESIGN_UPLOAD_TTL_SECONDS
    for upload_id, upload in list(uploads.items()):
        if float(upload.get("created_at", 0)) < cutoff:
            uploads.pop(upload_id, None)
    return uploads


@websocket_api.require_admin
@websocket_api.websocket_command(
    {
        "type": "dratek_eink/upload_design_chunk",
        "upload_id": str,
        "index": vol.All(int, vol.Range(min=0, max=DESIGN_UPLOAD_MAX_CHUNKS - 1)),
        "total": vol.All(int, vol.Range(min=1, max=DESIGN_UPLOAD_MAX_CHUNKS)),
        "data": str,
    }
)
@websocket_api.async_response
async def websocket_upload_design_chunk(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Receive one bounded part of a rendered design without a huge WS frame."""
    data = msg["data"]
    if len(data) > DESIGN_UPLOAD_CHUNK_BYTES:
        connection.send_error(msg["id"], "chunk_too_large", "Část obrázku překročila povolenou velikost.")
        return
    if msg["index"] >= msg["total"]:
        connection.send_error(msg["id"], "invalid_chunk", "Číslo části je mimo deklarovaný počet.")
        return

    uploads = _design_uploads(hass)
    # Abandoned sessions already expire after the TTL; this bounds what a
    # client that keeps opening new ones can hold (8 MB each) until then.
    while msg["upload_id"] not in uploads and len(uploads) >= DESIGN_UPLOAD_MAX_SESSIONS:
        uploads.pop(min(uploads, key=lambda key: uploads[key].get("created_at", 0)), None)
    upload = uploads.setdefault(
        msg["upload_id"],
        {"created_at": time.time(), "total": msg["total"], "chunks": {}},
    )
    if upload["total"] != msg["total"]:
        uploads.pop(msg["upload_id"], None)
        connection.send_error(msg["id"], "invalid_upload", "Počet částí se během nahrávání změnil.")
        return
    upload["chunks"][msg["index"]] = data
    received_bytes = sum(len(chunk) for chunk in upload["chunks"].values())
    if received_bytes > DESIGN_UPLOAD_MAX_BYTES:
        uploads.pop(msg["upload_id"], None)
        connection.send_error(msg["id"], "upload_too_large", "Obrázek překročil maximální velikost přenosu.")
        return
    connection.send_result(
        msg["id"],
        {
            "ok": True,
            "upload_id": msg["upload_id"],
            "received": len(upload["chunks"]),
            "total": upload["total"],
        },
    )


@websocket_api.require_admin
@websocket_api.websocket_command(
    {
        "type": "dratek_eink/commit_design_upload",
        "upload_id": str,
        "address": str,
        "sdk_type": int,
        "orientation": str,
        "transform": str,
        vol.Optional("software_version"): int,
        vol.Optional("automation"): dict,
        vol.Optional("template_ids"): [str],
        vol.Optional("wait_for_completion", default=False): bool,
        vol.Optional("retry_budget", default=0): int,
        vol.Optional("override_lock", default=False): bool,
        # Keep the display's scheduled automation instead of clearing it. Used
        # when the display is locked right after this send: the automation then
        # stays configured but dormant, and resumes when the display is unlocked.
        vol.Optional("keep_automation", default=False): bool,
    }
)
@websocket_api.async_response
async def websocket_commit_design_upload(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Reassemble a confirmed upload and enqueue its BLE transfer."""
    # Checked before the upload is consumed, so a refusal leaves it intact.
    if await async_reject_if_locked(hass, connection, msg, msg["address"]):
        return
    uploads = _design_uploads(hass)
    upload = uploads.pop(msg["upload_id"], None)
    if upload is None:
        connection.send_error(msg["id"], "upload_not_found", "Nahraný obrázek nebyl nalezen nebo vypršel.")
        return
    chunks = upload["chunks"]
    total = upload["total"]
    missing = [index for index in range(total) if index not in chunks]
    if missing:
        connection.send_error(
            msg["id"],
            "upload_incomplete",
            f"Chybí části obrázku: {', '.join(str(index + 1) for index in missing[:8])}.",
        )
        return

    try:
        image_data = "".join(chunks[index] for index in range(total))
        image = await async_decode_design_image(hass, image_data, validate=True)
        address = msg["address"]
        sdk_type = msg["sdk_type"]
        keep_automation = bool(msg.get("keep_automation"))
        if not keep_automation:
            await _clear_previous_entity_automation(hass, address)
        automation = msg.get("automation")
        # Installing "no automation" clears the display's schedule too, so a write
        # that keeps it and brings none of its own must not get that far.
        if automation is not None or not keep_automation:
            automation = await _install_entity_automation(
                hass, address, automation, image=image, svg_template=msg.get("svg_template")
            )


        async def run_transfer(add_log) -> dict[str, Any]:
            try:
                add_log(
                    f"Chunked editor design {image.width}x{image.height} "
                    f"({total} parts) received for SDK type {sdk_type}."
                )
                transfer = DratekTransfer(log=add_log, hass=hass)
                await transfer.send_image(
                    address,
                    sdk_type,
                    image,
                    msg.get("transform"),
                    msg.get("orientation", "landscape"),
                    msg.get("software_version"),
                )
                add_log("Design sent.")
                await _after_successful_send(
                    hass, address, image, msg.get("orientation", "landscape"),
                    msg.get("template_ids"), automation, add_log,
                )
                return {"ok": True, "address": address, "log": []}
            except BaseException:
                await _clear_entity_automation_if_matches(hass, address, automation)
                raise

        def gateway_runner_factory(route: dict[str, Any]):
            async def run_gateway(add_log) -> dict[str, Any]:
                try:
                    add_log(
                        f"Chunked editor design {image.width}x{image.height} routed via "
                        f"{route.get('name') or route['id']} ({route.get('rssi', 'unknown')} dBm)."
                    )
                    result = await async_send_gateway_payload(
                        hass,
                        str(route["id"]),
                        address,
                        sdk_type,
                        image,
                        msg.get("transform"),
                        msg.get("orientation", "landscape"),
                        msg.get("software_version"),
                        log_callback=add_log,
                    )
                    if result and result.get("ok") is not False:
                        await _after_successful_send(
                            hass, address, image, msg.get("orientation", "landscape"),
                            msg.get("template_ids"), automation, add_log,
                        )
                    return result or {"ok": False, "error": "Gateway transfer failed."}
                except BaseException:
                    await _clear_entity_automation_if_matches(hass, address, automation)
                    raise

            return run_gateway

        result = await _async_submit_routed_transfer(
            hass,
            address=address,
            operation="design",
            local_runner=run_transfer,
            gateway_runner_factory=gateway_runner_factory,
            wait_for_completion=bool(msg.get("wait_for_completion", False)),
            # Opt-in, and bounded. The shelf-wide logo broadcast asks for this
            # because it writes a hundred displays over half an hour and a
            # display losing its radio for ten seconds in the middle of that is
            # ordinary - but a caller that does not ask keeps the old behaviour
            # of failing once and staying failed.
            retry_budget=max(0, min(int(msg.get("retry_budget") or 0), MAX_RETRY_BUDGET)),
        )
    except Exception as exc:
        connection.send_result(
            msg["id"],
            {
                "ok": False,
                "address": msg["address"],
                "error": str(exc).strip() or type(exc).__name__,
                "log": [f"Chunked design commit failed: {type(exc).__name__}: {exc}"],
            },
        )
        return
    connection.send_result(msg["id"], result)


@websocket_api.require_admin
@websocket_api.websocket_command(
    {
        "type": "dratek_eink/send_partial_design",
        "address": str,
        "sdk_type": int,
        "image": str,
        "x": int,
        "y": int,
        "width": int,
        "height": int,
        "clear_screen": int,
        vol.Optional("transform"): str,
        vol.Optional("override_lock", default=False): bool,
    }
)
@websocket_api.async_response
async def websocket_send_partial_design(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    address = msg["address"]
    if await async_reject_if_locked(hass, connection, msg, address):
        return
    sdk_type = msg["sdk_type"]
    image_data = msg["image"]
    transform = msg.get("transform")
    log_lines: list[str] = []

    def log(message: str) -> None:
        log_lines.append(message)

    try:
        image = await async_decode_design_image(hass, image_data)
        # A partial write is still a manual write. Leaving the scheduled entity
        # refresh in place would let it repaint the whole panel a moment later and
        # wipe out what was just sent.
        await _clear_previous_entity_automation(hass, address)

        async def run_transfer(add_log) -> dict[str, Any]:
            add_log(
                "Sending partial editor design "
                f"{image.width}x{image.height} to SDK type {sdk_type} at "
                f"x={msg['x']}, y={msg['y']}."
            )
            transfer = DratekTransfer(log=add_log, hass=hass)
            await transfer.send_partial_image(
                address,
                sdk_type,
                image,
                msg["x"],
                msg["y"],
                msg["width"],
                msg["height"],
                msg.get("clear_screen", 0),
                transform,
            )
            add_log("Partial design sent.")
            return {"ok": True, "address": address, "log": []}

        def gateway_runner_factory(route: dict[str, Any]):
            async def run_gateway(add_log) -> dict[str, Any]:
                add_log(
                    f"Sending partial design via {route.get('name') or route['id']} "
                    f"({route.get('rssi', 'unknown')} dBm)."
                )
                result = await async_send_gateway_payload(
                    hass,
                    str(route["id"]),
                    address,
                    sdk_type,
                    image,
                    software_version=0,
                    log_callback=add_log,
                    partial=(msg["x"], msg["y"], msg["width"], msg["height"]),
                )
                return result or {"ok": False, "error": "Gateway transfer failed."}

            return run_gateway

        result = await _async_submit_routed_transfer(
            hass,
            address=address,
            operation="partial_design",
            local_runner=run_transfer,
            gateway_runner_factory=gateway_runner_factory,
            wait_for_completion=False,
        )
    except Exception as exc:  # BLE stack can raise platform-specific exceptions
        log(f"Partial send failed: {exc}")
        connection.send_result(
            msg["id"],
            {
                "ok": False,
                "address": address,
                "error": str(exc),
                "log": log_lines,
            },
        )
        return

    connection.send_result(msg["id"], result)


@websocket_api.require_admin
@websocket_api.websocket_command(
    {
        "type": "dratek_eink/send_text",
        "address": str,
        "sdk_type": int,
        "text": str,
        vol.Optional("override_lock", default=False): bool,
    }
)
@websocket_api.async_response
async def websocket_send_text(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    address = msg["address"]
    if await async_reject_if_locked(hass, connection, msg, address):
        return
    sdk_type = msg["sdk_type"]
    text = msg["text"]
    log_lines: list[str] = []

    def log(message: str) -> None:
        log_lines.append(message)

    try:
        image = await hass.async_add_executor_job(render_text_image, sdk_type, text, None, "black")
        # Sending text replaces the whole panel, so any refresh scheduled for the
        # previous design has to go with it.
        await _clear_previous_entity_automation(hass, address)

        async def run_transfer(add_log) -> dict[str, Any]:
            add_log(f"Rendering text '{text}' for SDK type {sdk_type}.")
            transfer = DratekTransfer(log=add_log, hass=hass)
            await transfer.send_image(address, sdk_type, image)
            add_log("Text sent.")
            try:
                await async_save_display_preview(hass, address, image, template_ids=[])
            except Exception as exc:
                add_log(f"Display updated, but its preview could not be saved: {exc}")
            return {"ok": True, "address": address, "text": text, "log": []}

        def gateway_runner_factory(route: dict[str, Any]):
            async def run_gateway(add_log) -> dict[str, Any]:
                add_log(
                    f"Sending text via {route.get('name') or route['id']} "
                    f"({route.get('rssi', 'unknown')} dBm)."
                )
                result = await async_send_gateway_payload(
                    hass,
                    str(route["id"]),
                    address,
                    sdk_type,
                    image,
                    log_callback=add_log,
                )
                if result and result.get("ok") is not False:
                    try:
                        await async_save_display_preview(hass, address, image, template_ids=[])
                    except Exception as exc:
                        add_log(f"Display updated, but its preview could not be saved: {exc}")
                return result or {"ok": False, "error": "Gateway transfer failed."}

            return run_gateway

        result = await _async_submit_routed_transfer(
            hass,
            address=address,
            operation="text",
            local_runner=run_transfer,
            gateway_runner_factory=gateway_runner_factory,
            wait_for_completion=True,
        )
    except Exception as exc:  # BLE stack can raise platform-specific exceptions
        log(f"Send failed: {exc}")
        connection.send_result(
            msg["id"],
            {
                "ok": False,
                "address": address,
                "text": text,
                "error": str(exc),
                "log": log_lines,
            },
        )
        return

    connection.send_result(msg["id"], result)
