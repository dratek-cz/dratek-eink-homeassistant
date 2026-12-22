# Changelog - DRATEK Gateway PRO (linux-gateway)

## 0.1.1

Fixes found in real operation (24 jobs, 15 needed a retry, four 800x480 displays).

- Stale BLE record: after a "device not found" / connect failure the cached
  record is dropped and the next attempt refreshes it with a short targeted scan
  on that MAC. The scan runs outside the connect lock (other connections are not
  delayed), concurrent refreshes of one MAC are merged, at most two run at once.
  `device_cache_max_age` 90 s -> 30 s (`DRATEK_GATEWAY_DEVICE_CACHE_MAX_AGE`).
- Shorter retry waiting: `defer_backoff` 20/60 s -> 5/15/30 s, `max_attempts`
  3 -> 4 (`DRATEK_GATEWAY_DEFER_BACKOFF`, `DRATEK_GATEWAY_MAX_ATTEMPTS`). An
  unreachable display is moved to the end of the queue and never blocks others.
- Large displays: separate concurrency limit `max_parallel_large` (default 3,
  `DRATEK_GATEWAY_MAX_PARALLEL_LARGE`) for payloads >= `large_payload_bytes`
  (40000 B). A large job over the limit waits as `queued`/`waiting_large`
  without taking a slot, small displays still run up to the total of 10.
- `/api/status`: new `max_parallel_large`, `active_large`, `queued_large`
  (old clients ignore them).
