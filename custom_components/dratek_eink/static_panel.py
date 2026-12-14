"""No-cache static file view for the DRATEK eInk panel frontend.

Home Assistant's StaticPathConfig(cache_headers=False) sends no Cache-Control
header at all, so browsers apply heuristic caching based on Last-Modified and
keep serving a stale entry module. This view serves the same files with
``Cache-Control: no-cache`` (always revalidate via ETag / Last-Modified, 304
when unchanged), so a plain page refresh picks up edited JS/CSS/images.
"""
from __future__ import annotations

from pathlib import Path

from aiohttp import web
from homeassistant.components.http import HomeAssistantView
from homeassistant.core import HomeAssistant

NO_CACHE_HEADERS = {"Cache-Control": "no-cache"}


class DratekPanelStaticView(HomeAssistantView):
    """Serve files below a directory with revalidating cache headers."""

    requires_auth = False
    cors_allowed = False

    def __init__(self, hass: HomeAssistant, url_prefix: str, directory: Path) -> None:
        self._hass = hass
        self.url = f"{url_prefix}/{{filepath:.*}}"
        self.name = "dratek_eink:panel_static"
        self._root = directory.resolve()

    def _resolve(self, filepath: str) -> Path | None:
        try:
            candidate = (self._root / filepath).resolve()
            candidate.relative_to(self._root)
        except (ValueError, OSError):
            return None
        return candidate if candidate.is_file() else None

    async def get(self, request: web.Request, filepath: str) -> web.StreamResponse:
        target = await self._hass.async_add_executor_job(
            self._resolve, filepath
        )
        if target is None:
            return web.Response(status=404, headers=NO_CACHE_HEADERS)
        # FileResponse adds ETag/Last-Modified, Content-Type and answers
        # conditional requests (If-None-Match / If-Modified-Since) with 304.
        return web.FileResponse(target, headers=NO_CACHE_HEADERS)

    head = get


def register_panel_static_view(
    hass: HomeAssistant, url_prefix: str, directory: Path
) -> None:
    hass.http.register_view(DratekPanelStaticView(hass, url_prefix, directory))
