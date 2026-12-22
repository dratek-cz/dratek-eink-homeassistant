"""HTTP API logic, independent of the web framework.

``GatewayApi.handle`` takes a plain ``ApiRequest`` and returns an ``ApiResponse``;
``httpd.py`` adapts aiohttp to it. The endpoints and their JSON follow the ESP
gateway firmware so the integration can talk to both; PRO-only fields are
additions.
"""

from __future__ import annotations

import hashlib
import secrets
import time
from collections.abc import Callable
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from .config import Config
from .const import CHIP_FAMILY, MAX_PAYLOAD_BYTES, PLATFORM, SERVICE_VERSION
from .errors import AdapterUnavailable, ApiError
from .jobs import JOB_ID_RE, QUEUED, RUNNING, TERMINAL, Job, normalize_mac
from .scan import ScanCoordinator
from .scheduler import Scheduler
from .security import AuthLimiter, TokenStore, extract_token


@dataclass(slots=True)
class ApiRequest:
    method: str
    path: str
    query: dict[str, str] = field(default_factory=dict)
    headers: dict[str, str] = field(default_factory=dict)
    remote: str = ""
    payload: bytes | None = None   # content of multipart field "payload"


@dataclass(slots=True)
class ApiResponse:
    status: int
    body: dict[str, Any]
    headers: dict[str, str] = field(default_factory=dict)


def _int_param(query: dict[str, str], name: str, lo: int, hi: int, default: int | None = None) -> int | None:
    raw = query.get(name)
    if raw is None or raw == "":
        return default
    try:
        value = int(raw, 0) if raw.lower().startswith("0x") else int(raw)
    except ValueError:
        raise ApiError(400, f"invalid_{name}", f"{name} must be an integer") from None
    if not lo <= value <= hi:
        raise ApiError(400, f"invalid_{name}", f"{name} must be between {lo} and {hi}")
    return value


def _bool_param(query: dict[str, str], name: str) -> bool | None:
    raw = query.get(name)
    if raw is None or raw == "":
        return None
    low = raw.strip().lower()
    if low in {"1", "true", "yes"}:
        return True
    if low in {"0", "false", "no"}:
        return False
    raise ApiError(400, f"invalid_{name}", f"{name} must be 0 or 1")


def _device_model() -> str:
    for path in ("/proc/device-tree/model", "/sys/firmware/devicetree/base/model"):
        try:
            return Path(path).read_bytes().rstrip(b"\0").decode(errors="ignore").strip()
        except OSError:
            continue
    return ""


class GatewayApi:
    def __init__(
        self,
        cfg: Config,
        gateway_id: str,
        scheduler: Scheduler,
        scan: ScanCoordinator,
        tokens: TokenStore,
        radio,
        *,
        limiter: AuthLimiter | None = None,
        ip_provider: Callable[[], str | None] = lambda: None,
        mdns_started: Callable[[], bool] = lambda: False,
        model: str | None = None,
    ) -> None:
        self.cfg = cfg
        self.gateway_id = gateway_id
        self.scheduler = scheduler
        self.scan = scan
        self.tokens = tokens
        self.radio = radio
        self.limiter = limiter or AuthLimiter()
        self._ip = ip_provider
        self._mdns_started = mdns_started
        self.model = model if model is not None else (cfg.model or _device_model())
        self._started = time.monotonic()

    # ------------------------------------------------------------------ entry
    async def handle(self, req: ApiRequest) -> ApiResponse:
        try:
            return await self._route(req)
        except ApiError as exc:
            body = {"ok": False, "error": exc.code, "message": exc.message, **exc.extra}
            headers = {}
            if getattr(exc, "retry_after", None):
                headers["Retry-After"] = str(exc.retry_after)
            return ApiResponse(exc.status, body, headers)

    def _authorized(self, req: ApiRequest) -> bool:
        if not self.cfg.require_token:
            return True
        if self.limiter.locked(req.remote):
            raise ApiError(429, "too_many_attempts", "Too many wrong tokens; try again later.")
        if self.tokens.verify(extract_token(req.headers)):
            self.limiter.record_success(req.remote)
            return True
        return False

    async def _route(self, req: ApiRequest) -> ApiResponse:
        routes = {
            "/api/status": ("GET", self._status),
            "/api/scan": ("GET", self._scan),
            "/api/transfer/upload": ("POST", self._upload),
            "/api/transfer/status": ("GET", self._transfer_status),
            "/api/transfer/cancel": ("POST", self._cancel),
        }
        entry = routes.get(req.path)
        if entry is None:
            raise ApiError(404, "not_found")
        method, handler = entry
        if req.method != method:
            raise ApiError(405, "method_not_allowed", headers_allow=method)
        authorized = self._authorized(req)
        if not authorized:
            # A wrong token counts against the client on every endpoint, status
            # included; otherwise /api/status would be a free guessing oracle.
            if extract_token(req.headers) is not None or req.path != "/api/status":
                self.limiter.record_failure(req.remote)
            if req.path == "/api/status":
                return ApiResponse(200, self._public_status())
            raise ApiError(401, "unauthorized", "A valid pairing token is required.")
        return await handler(req)

    # ------------------------------------------------------------------ status
    async def _status(self, req: ApiRequest) -> ApiResponse:
        return ApiResponse(200, self._full_status())

    def _public_status(self) -> dict[str, Any]:
        """What an unpaired client may learn: enough to recognise the gateway."""
        return {
            "ok": True,
            "gateway_id": self.gateway_id,
            "hostname": self.cfg.hostname,
            "firmware": SERVICE_VERSION,
            "chip": CHIP_FAMILY,
            "platform": PLATFORM,
            "ota_supported": False,
            "auth_required": self.cfg.require_token,
            "authorized": False,
        }

    def _full_status(self) -> dict[str, Any]:
        sched = self.scheduler
        counts = sched.counts()
        cap = sched.capacity
        adapters = [
            {"id": a.get("id"), "powered": bool(a.get("powered")), "capacity": cap.current if a.get("powered") else 0}
            for a in self.radio.adapters()
        ]
        powered = any(a["powered"] for a in adapters)
        if not powered:
            radio_state = "unavailable"
        elif cap.current < cap.ceiling:
            radio_state = "degraded"
        else:
            radio_state = "ok"
        newest = self._newest_job()
        status = {
            **self._public_status(),
            "authorized": True,
            "model": self.model,
            "service_version": SERVICE_VERSION,
            "ip": self._ip(),
            "mac": None,
            "uptime_ms": int((time.monotonic() - self._started) * 1000),
            "ble_initialized": bool(getattr(self.radio, "ble_initialized", powered)),
            "mdns_started": bool(self._mdns_started()),
            "ota_supported": False,
            "ota_status": "",
            "ota_error": "",
            "partial_update": bool(self.cfg.allow_partial),
            "max_upload_payload_bytes": MAX_PAYLOAD_BYTES,
            "flash_payload_staging": False,
            "max_parallel": cap.configured_ceiling,
            "current_capacity": cap.current,
            "capacity_reduced": powered and cap.current < cap.ceiling,
            "max_parallel_large": self.cfg.max_parallel_large,
            "active_large": counts["active_large"],
            "queued_large": counts["queued_large"],
            "max_pending": self.cfg.max_pending,
            "active_transfers": counts["active_transfers"],
            "connecting": counts["connecting"],
            "transferring": counts["transferring"],
            "queued": counts["queued"],
            "deferred": counts["deferred"],
            "adapters": adapters,
            "radio_state": radio_state,
            "last_error": sched.last_error,
            "last_scan_age_seconds": self.scan.last_scan_age(),
            "transfer_status": newest.status if newest else "",
            "transfer_job_id": newest.id if newest else "",
            "transfer_phase": newest.phase if newest else "",
            "transfer_last_block": newest.last_block if newest else 0,
            "transfer_total_blocks": newest.total_blocks if newest else 0,
            "transfer_stall_ms": self._stall_ms(newest),
        }
        return status

    def _newest_job(self) -> Job | None:
        active = [j for j in self.scheduler.jobs.values() if j.status not in TERMINAL]
        pool = active or list(self.scheduler.jobs.values())
        return max(pool, key=lambda j: j.updated_at, default=None)

    @staticmethod
    def _stall_ms(job: Job | None) -> int:
        if job is None or job.status != RUNNING:
            return 0
        return max(0, int((time.time() - job.updated_at) * 1000))

    # ------------------------------------------------------------------ scan
    async def _scan(self, req: ApiRequest) -> ApiResponse:
        seconds = _int_param(req.query, "seconds", 1, self.cfg.scan_max_seconds, 8)
        fresh = bool(_bool_param(req.query, "fresh"))
        try:
            result = await self.scan.scan(seconds or 8, fresh=fresh)
        except AdapterUnavailable as exc:
            raise ApiError(503, "adapter_unavailable", str(exc) or "Bluetooth adapter unavailable") from exc
        return ApiResponse(200, {"ok": True, "gateway_id": self.gateway_id, **result})

    # ------------------------------------------------------------------ upload
    async def _upload(self, req: ApiRequest) -> ApiResponse:
        q = req.query
        address = normalize_mac(q.get("address", ""))
        if address is None:
            raise ApiError(400, "invalid_address", "address must be a Bluetooth MAC such as AA:BB:CC:DD:EE:FF")
        job_id = q.get("id", "") or secrets.token_hex(8)
        if not JOB_ID_RE.match(job_id):
            raise ApiError(400, "invalid_id", "id may contain letters, digits, - and _ (1-64)")
        size = _int_param(q, "size", 1, MAX_PAYLOAD_BYTES)
        if size is None:
            raise ApiError(400, "invalid_size", "size is required")
        software_version = _int_param(q, "software_version", 0, 255, 0) or 0
        sdk_type = _int_param(q, "sdk_type", 0, 0xFFFF)
        raw_type = _int_param(q, "raw_type", 0, 0xFFFF)
        vendor_framed = _bool_param(q, "vendor_framed")
        partial = self._parse_partial(q)
        payload = req.payload
        if payload is None or len(payload) == 0:
            raise ApiError(400, "empty_payload", "multipart field 'payload' is required")
        if len(payload) > MAX_PAYLOAD_BYTES:
            raise ApiError(413, "payload_too_large", max_bytes=MAX_PAYLOAD_BYTES)
        if len(payload) != size:
            raise ApiError(400, "payload_size_mismatch", received_size=len(payload), expected_size=size)
        if partial is not None:
            _, _, width, height, _ = partial
            if (width * height) % 8 != 0 or (width * height * 2) // 8 != len(payload):
                raise ApiError(400, "partial_payload_size_mismatch")
        digest = self._digest(payload, address, sdk_type, raw_type, vendor_framed, software_version, partial)
        job, created = await self.scheduler.submit(
            job_id=job_id, address=address, payload=payload, digest=digest, sdk_type=sdk_type,
            raw_type=raw_type, vendor_framed=vendor_framed, software_version=software_version, partial=partial,
        )
        counts = self.scheduler.counts()
        body = {
            "ok": True,
            "job_id": job.id,
            "status": job.status,
            "payload_bytes": job.size,
            "transport": "multipart_binary",
            "queue_position": self.scheduler.queue_position(job),
            "queued": counts["queued"],
            "active_transfers": counts["active_transfers"],
        }
        if not created:
            body["duplicate"] = True
        return ApiResponse(202, body)

    def _parse_partial(self, q: dict[str, str]) -> tuple[int, int, int, int, int] | None:
        if _bool_param(q, "partial") is not True:
            return None
        if not self.cfg.allow_partial:
            raise ApiError(400, "partial_not_supported", "Partial updates are not enabled on this gateway.")
        x = _int_param(q, "x", 0, 0xFFFF)
        y = _int_param(q, "y", 0, 0xFFFF)
        width = _int_param(q, "width", 1, 0xFFFF)
        height = _int_param(q, "height", 1, 0xFFFF)
        if None in (x, y, width, height):
            raise ApiError(400, "invalid_partial", "x, y, width and height are required")
        if y % 8 or height % 8:  # type: ignore[operator]
            raise ApiError(400, "invalid_partial", "y and height must be divisible by 8")
        clear = _int_param(q, "clear_screen", 0, 1, 0) or 0
        return (x, y, width, height, clear)  # type: ignore[return-value]

    @staticmethod
    def _digest(payload, address, sdk_type, raw_type, vendor_framed, software_version, partial) -> str:
        h = hashlib.sha256()
        h.update(payload)
        h.update(repr((address, sdk_type, raw_type, vendor_framed, software_version, partial)).encode())
        return h.hexdigest()

    # ------------------------------------------------------------------ job status / cancel
    def _job_or_404(self, req: ApiRequest) -> Job:
        job_id = req.query.get("id", "")
        job = self.scheduler.get(job_id) if JOB_ID_RE.match(job_id) else None
        if job is None:
            raise ApiError(404, "transfer_job_not_found")
        return job

    async def _transfer_status(self, req: ApiRequest) -> ApiResponse:
        job = self._job_or_404(req)
        now = time.time()
        stall = int((now - job.updated_at) * 1000) if job.status == RUNNING else 0
        body = {
            "ok": job.status == "succeeded",
            "job_id": job.id,
            "status": job.status,
            "error": job.error,
            "address": job.address,
            "created_ms": int(job.created_at * 1000),
            "updated_ms": int(job.updated_at * 1000),
            "phase": job.phase,
            "last_block": job.last_block,
            "total_blocks": job.total_blocks,
            "progress_percent": (job.last_block * 100) // job.total_blocks if job.total_blocks else 0,
            "stall_ms": max(0, stall),
            "recovery_restart_pending": False,
            "log": list(job.log),
            "attempt": job.attempts,
            "max_attempts": self.cfg.max_attempts,
            "queue_position": self.scheduler.queue_position(job),
            "restored": job.restored,
            "retry_in_seconds": max(0, round(job.retry_at - now, 1)) if job.status == QUEUED and job.retry_at else 0,
        }
        return ApiResponse(200, body)

    async def _cancel(self, req: ApiRequest) -> ApiResponse:
        job_id = req.query.get("id", "")
        if not JOB_ID_RE.match(job_id):
            raise ApiError(404, "transfer_job_not_found")
        job, outcome = await self.scheduler.cancel(job_id)
        if job is None:
            raise ApiError(404, "transfer_job_not_found")
        body = {
            "ok": True,
            "job_id": job.id,
            "status": outcome if outcome in ("cancelled", "cancelling") else job.status,
            "restart_required": False,
        }
        if outcome == "already_finished":
            body["already_finished"] = True
        return ApiResponse(200, body)
