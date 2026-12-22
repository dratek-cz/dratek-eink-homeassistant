"""Error vocabulary shared by the radio layer, the scheduler and the HTTP API."""

from __future__ import annotations


class RadioError(Exception):
    """Base class for failures reported by a radio implementation."""


class ConnectTimeout(RadioError):
    """The connection attempt timed out or was refused by the controller.

    The only failure that can mean "the adapter has no free connection slot",
    so the capacity controller listens to it.
    """


class DeviceNotFound(RadioError):
    """The display is not visible to the adapter (never seen, out of range)."""


class AdapterUnavailable(RadioError):
    """The Bluetooth adapter is gone, powered off or BlueZ is not answering."""


class TransferFailed(RadioError):
    """The display was reached but the transfer did not complete."""


class ApiError(Exception):
    """An error that maps straight onto an HTTP answer."""

    def __init__(self, status: int, code: str, message: str = "", **extra) -> None:
        super().__init__(code)
        self.status = status
        self.code = code
        self.message = message or code
        self.extra = extra


class QueueFull(ApiError):
    def __init__(self, retry_after: int = 5) -> None:
        super().__init__(
            409, "gateway_busy", "The gateway queue is full; retry later.",
            queue_full=True, retry_after=retry_after,
        )
        self.retry_after = retry_after
