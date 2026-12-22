from __future__ import annotations

import asyncio
import uuid

from dratek_gateway.api import ApiRequest, ApiResponse, GatewayApi


def upload_request(address: str, payload: bytes, job_id: str | None = None, token: str | None = None, **extra) -> ApiRequest:
    query = {"address": address, "id": job_id or uuid.uuid4().hex[:16], "software_version": "129", "size": str(len(payload))}
    query.update({k: str(v) for k, v in extra.items()})
    headers = {"Authorization": f"Bearer {token}"} if token else {}
    return ApiRequest("POST", "/api/transfer/upload", query, headers, "10.0.0.2", payload)


def get_request(path: str, token: str | None = None, remote: str = "10.0.0.2", **query) -> ApiRequest:
    headers = {"Authorization": f"Bearer {token}"} if token else {}
    return ApiRequest("GET" if path != "/api/transfer/cancel" else "POST", path, {k: str(v) for k, v in query.items()}, headers, remote)


async def upload_with_retry(api: GatewayApi, request: ApiRequest, attempts: int = 10000) -> ApiResponse:
    """What Home Assistant does when the gateway says it is busy: wait, ask again."""
    for _ in range(attempts):
        response = await api.handle(request)
        if response.status == 409 and response.body.get("error") == "gateway_busy":
            await asyncio.sleep(0.01)
            continue
        return response
    raise AssertionError("gateway stayed busy")


async def submit_many(api: GatewayApi, requests: list[ApiRequest], workers: int = 8) -> list[ApiResponse]:
    """Several callers handing jobs over at the same time, each retrying on busy."""
    queue: asyncio.Queue[tuple[int, ApiRequest]] = asyncio.Queue()
    for item in enumerate(requests):
        queue.put_nowait(item)
    results: list[ApiResponse | None] = [None] * len(requests)

    async def worker() -> None:
        while True:
            try:
                index, request = queue.get_nowait()
            except asyncio.QueueEmpty:
                return
            results[index] = await upload_with_retry(api, request)

    await asyncio.gather(*(worker() for _ in range(workers)))
    return results  # type: ignore[return-value]
