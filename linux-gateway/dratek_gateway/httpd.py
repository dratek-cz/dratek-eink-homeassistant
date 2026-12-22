"""aiohttp adapter for ``GatewayApi``. aiohttp is imported lazily.

Deliberately thin: it only turns aiohttp requests into ``ApiRequest`` and back.
Access logging is off because the default format prints the whole URL; the
service logs one line per request without the query string.
"""

from __future__ import annotations

import json
import logging

from .api import ApiRequest, ApiResponse, GatewayApi
from .const import MAX_PAYLOAD_BYTES

_LOGGER = logging.getLogger(__name__)


def build_app(api: GatewayApi):
    from aiohttp import web  # noqa: PLC0415

    async def read_payload(request: "web.Request") -> bytes | None:
        if request.method != "POST" or not request.content_type.startswith("multipart/"):
            return None
        reader = await request.multipart()
        async for part in reader:
            if part.name != "payload":
                await part.release()
                continue
            data = bytearray()
            while True:
                chunk = await part.read_chunk(64 * 1024)
                if not chunk:
                    break
                data += chunk
                if len(data) > MAX_PAYLOAD_BYTES:
                    return bytes(data)  # the API answers 413 for an oversized payload
            return bytes(data)
        return None

    async def dispatch(request: "web.Request") -> "web.Response":
        declared = request.content_length or 0
        if declared > MAX_PAYLOAD_BYTES + 4096:
            return _json(web, ApiResponse(413, {"ok": False, "error": "payload_too_large"}))
        payload = None
        # Check the token before spending time on a body from an unknown peer.
        try:
            if request.path == "/api/transfer/upload":
                from .security import extract_token

                if api.cfg.require_token and not api.tokens.verify(extract_token(request.headers)):
                    return _json(web, await api.handle(_req(request, None)))
            payload = await read_payload(request)
        except Exception:
            return _json(web, ApiResponse(400, {"ok": False, "error": "invalid_multipart"}))
        response = await api.handle(_req(request, payload))
        _LOGGER.info("%s %s -> %s", request.method, request.path, response.status)
        return _json(web, response)

    app = web.Application(client_max_size=MAX_PAYLOAD_BYTES + 8192)
    app.router.add_route("*", "/api/{tail:.*}", dispatch)
    return app


def _req(request, payload) -> ApiRequest:
    return ApiRequest(
        method=request.method,
        path=request.path,
        query=dict(request.query),
        headers=dict(request.headers),
        remote=request.remote or "",
        payload=payload,
    )


def _json(web, response: ApiResponse):
    return web.Response(
        status=response.status,
        text=json.dumps(response.body, separators=(",", ":")),
        content_type="application/json",
        headers=response.headers,
    )


async def serve(api: GatewayApi, host: str, port: int):
    from aiohttp import web  # noqa: PLC0415

    runner = web.AppRunner(build_app(api), access_log=None)
    await runner.setup()
    site = web.TCPSite(runner, host, port)
    await site.start()
    return runner
