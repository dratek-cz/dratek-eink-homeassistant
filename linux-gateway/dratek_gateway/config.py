"""Service configuration, read from DRATEK_GATEWAY_* environment variables."""

from __future__ import annotations

import os
import socket
from collections.abc import Mapping
from dataclasses import dataclass, field
from pathlib import Path

from .const import VERIFIED_MAX_PARALLEL


def _int(env: Mapping[str, str], key: str, default: int) -> int:
    try:
        return int(env.get(key, default))
    except (TypeError, ValueError):
        return default


def _float(env: Mapping[str, str], key: str, default: float) -> float:
    try:
        return float(env.get(key, default))
    except (TypeError, ValueError):
        return default


def _floats(env: Mapping[str, str], key: str, default: tuple[float, ...]) -> tuple[float, ...]:
    raw = env.get(key)
    if raw is None:
        return default
    try:
        values = tuple(max(0.0, float(part)) for part in str(raw).replace(";", ",").split(",") if part.strip())
    except ValueError:
        return default
    return values or default


def _bool(env: Mapping[str, str], key: str, default: bool) -> bool:
    raw = env.get(key)
    if raw is None:
        return default
    return raw.strip().lower() in {"1", "true", "yes", "on"}


@dataclass(slots=True)
class Config:
    host: str = "0.0.0.0"
    port: int = 8080
    state_dir: Path = field(default_factory=lambda: Path("/var/lib/dratek-gateway"))
    hostname: str = field(default_factory=lambda: socket.gethostname().split(".")[0] or "dratek-gateway")
    model: str = ""
    adapter: str = "hci0"
    # Capacity. max_parallel can only lower the verified ceiling of 10.
    max_parallel: int = VERIFIED_MAX_PARALLEL
    min_parallel: int = 1
    max_pending: int = 40
    batch_window: float = 1.0
    # Large displays (payload at or above ``large_payload_bytes``) need ten
    # times the blocks of a small tag; at most ``max_parallel_large`` of them
    # run at once, the rest of the capacity stays free for small displays.
    max_parallel_large: int = 3
    large_payload_bytes: int = 40000
    max_attempts: int = 4
    defer_backoff: tuple[float, ...] = (5.0, 15.0, 30.0)
    queue_max_age: float = 900.0
    job_timeout: float = 420.0
    recover_after: float = 30.0
    shrink_cooldown: float = 8.0
    keep_finished: int = 500
    keep_finished_seconds: float = 3600.0
    # Scanning.
    scan_cache_ttl: float = 15.0
    scan_max_seconds: int = 30
    device_cache_max_age: float = 30.0
    # Security / features.
    require_token: bool = True
    allow_partial: bool = False
    mdns: bool = True
    # Pacing between two connections to the same display.
    reconnect_interval: float = 6.0

    def __post_init__(self) -> None:
        self.max_parallel = max(1, min(int(self.max_parallel), VERIFIED_MAX_PARALLEL))
        self.min_parallel = max(1, min(int(self.min_parallel), self.max_parallel))
        self.max_pending = max(self.max_parallel, int(self.max_pending))
        self.max_attempts = max(1, int(self.max_attempts))
        self.max_parallel_large = max(1, min(int(self.max_parallel_large), self.max_parallel))
        self.large_payload_bytes = max(1, int(self.large_payload_bytes))
        self.defer_backoff = tuple(float(x) for x in self.defer_backoff) or (5.0,)
        self.state_dir = Path(self.state_dir)

    @classmethod
    def from_env(cls, env: Mapping[str, str] | None = None) -> "Config":
        env = os.environ if env is None else env
        p = "DRATEK_GATEWAY_"
        e = {k[len(p):]: v for k, v in env.items() if k.startswith(p)}
        cfg = cls(
            host=e.get("HOST", "0.0.0.0"),
            port=_int(e, "PORT", 8080),
            state_dir=Path(e.get("STATE_DIR", "/var/lib/dratek-gateway")),
            adapter=e.get("ADAPTER", "hci0"),
            max_parallel=_int(e, "MAX_PARALLEL", VERIFIED_MAX_PARALLEL),
            max_pending=_int(e, "MAX_PENDING", 40),
            batch_window=_float(e, "BATCH_WINDOW", 1.0),
            max_parallel_large=_int(e, "MAX_PARALLEL_LARGE", 3),
            large_payload_bytes=_int(e, "LARGE_PAYLOAD_BYTES", 40000),
            max_attempts=_int(e, "MAX_ATTEMPTS", 4),
            defer_backoff=_floats(e, "DEFER_BACKOFF", (5.0, 15.0, 30.0)),
            device_cache_max_age=_float(e, "DEVICE_CACHE_MAX_AGE", 30.0),
            scan_cache_ttl=_float(e, "SCAN_CACHE_TTL", 15.0),
            require_token=_bool(e, "REQUIRE_TOKEN", True),
            allow_partial=_bool(e, "ALLOW_PARTIAL", False),
            mdns=_bool(e, "MDNS", True),
        )
        if e.get("HOSTNAME"):
            cfg.hostname = e["HOSTNAME"]
        if e.get("MODEL"):
            cfg.model = e["MODEL"]
        return cfg
