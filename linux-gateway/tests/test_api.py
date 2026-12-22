"""HTTP contract (framework independent), pairing, scan merging, metadata."""

from __future__ import annotations

import asyncio
import json
import logging
import unittest

from dratek_gateway.advertisement import advertisement_entry
from dratek_gateway.api import ApiRequest
from dratek_gateway.const import MAX_PAYLOAD_BYTES
from dratek_gateway.mdns import build_txt_properties

from .helpers import get_request, upload_request
from .simulator import FakeRadio, TempState, mac, make_service, payload_for, wait_until


def advert(address: str, *, sdk=46, flag=True, sw=0x81, rssi=-50):
    data = bytes([sdk & 0xFF, 30, sw, 1, 0x40 if flag else 0x00])
    return advertisement_entry(address, "TAG", rssi, {0x5053: data})


class Status(unittest.IsolatedAsyncioTestCase):
    async def test_status_has_the_esp_fields_and_the_pro_fields(self):
        with TempState() as state:
            service = await make_service(state, FakeRadio(), require_token=True)
            try:
                body = (await service.api.handle(get_request("/api/status", service.tokens.read_token()))).body
                for key in ("ok", "gateway_id", "hostname", "firmware", "chip", "ip", "ble_initialized", "mdns_started",
                            "transfer_status", "transfer_job_id", "ota_supported", "ota_status", "partial_update",
                            "max_upload_payload_bytes", "flash_payload_staging"):
                    self.assertIn(key, body)     # fields _async_probe_gateway_url reads
                self.assertEqual((body["chip"], body["platform"], body["firmware"]), ("dratekpro", "linux", "0.1.0"))
                self.assertEqual((body["max_parallel"], body["active_transfers"], body["queued"]), (10, 0, 0))
                self.assertIs(body["ota_supported"], False)
                self.assertIs(body["partial_update"], False)
                self.assertEqual(body["adapters"], [{"id": "hci0", "powered": True, "capacity": 10}])
                self.assertEqual(body["radio_state"], "ok")
                self.assertTrue(body["gateway_id"].startswith("pro-"))
            finally:
                await service.stop()

    async def test_unpaired_client_gets_identity_only(self):
        with TempState() as state:
            service = await make_service(state, FakeRadio(), require_token=True)
            try:
                response = await service.api.handle(get_request("/api/status"))
                self.assertEqual(response.status, 200)
                body = response.body
                self.assertEqual((body["chip"], body["auth_required"], body["authorized"]), ("dratekpro", True, False))
                for hidden in ("ip", "adapters", "queued", "transfer_job_id", "uptime_ms"):
                    self.assertNotIn(hidden, body)
            finally:
                await service.stop()


class Pairing(unittest.IsolatedAsyncioTestCase):
    async def test_every_other_endpoint_needs_the_token(self):
        with TempState() as state:
            service = await make_service(state, FakeRadio(), require_token=True)
            token = service.tokens.read_token()
            try:
                payload = payload_for(1)
                cases = [
                    get_request("/api/scan"),
                    get_request("/api/transfer/status", id="x"),
                    get_request("/api/transfer/cancel", id="x"),
                    upload_request(mac(1), payload, job_id="a1"),
                ]
                for request in cases:
                    self.assertEqual((await service.api.handle(request)).status, 401, request.path)
                self.assertNotIn("a1", service.scheduler.jobs)
                ok = await service.api.handle(upload_request(mac(1), payload, job_id="a1", token=token))
                self.assertEqual(ok.status, 202)
            finally:
                await service.stop()

    async def test_token_in_the_url_is_never_accepted(self):
        with TempState() as state:
            service = await make_service(state, FakeRadio(), require_token=True)
            token = service.tokens.read_token()
            try:
                request = ApiRequest("GET", "/api/scan", {"seconds": "1", "token": token}, {}, "10.0.0.7")
                self.assertEqual((await service.api.handle(request)).status, 401)
            finally:
                await service.stop()

    async def test_x_dratek_token_header_is_accepted_and_wrong_ones_are_not(self):
        with TempState() as state:
            service = await make_service(state, FakeRadio(), require_token=True)
            token = service.tokens.read_token()
            try:
                good = ApiRequest("GET", "/api/scan", {"seconds": "1"}, {"X-Dratek-Token": token}, "10.0.0.5")
                bad = ApiRequest("GET", "/api/scan", {"seconds": "1"}, {"X-Dratek-Token": token[:-1] + "x"}, "10.0.0.5")
                self.assertEqual((await service.api.handle(good)).status, 200)
                self.assertEqual((await service.api.handle(bad)).status, 401)
            finally:
                await service.stop()

    async def test_guessing_is_rate_limited_including_through_status(self):
        with TempState() as state:
            service = await make_service(state, FakeRadio(), require_token=True)
            token = service.tokens.read_token()
            try:
                for _ in range(10):
                    request = ApiRequest("GET", "/api/status", {}, {"Authorization": "Bearer wrong"}, "10.9.9.9")
                    await service.api.handle(request)
                locked = await service.api.handle(ApiRequest("GET", "/api/status", {}, {"Authorization": f"Bearer {token}"}, "10.9.9.9"))
                self.assertEqual(locked.status, 429)
                other = await service.api.handle(ApiRequest("GET", "/api/scan", {"seconds": "1"}, {"Authorization": f"Bearer {token}"}, "10.1.1.1"))
                self.assertEqual(other.status, 200)
            finally:
                await service.stop()

    async def test_token_does_not_appear_in_responses_logs_or_txt(self):
        with TempState() as state:
            service = await make_service(state, FakeRadio(), require_token=True)
            token = service.tokens.read_token()
            try:
                with self.assertLogs(level=logging.DEBUG) as logs:
                    logging.getLogger("dratek_gateway").debug("start")
                    bodies = [
                        (await service.api.handle(get_request("/api/status", token))).body,
                        (await service.api.handle(get_request("/api/status"))).body,
                        (await service.api.handle(get_request("/api/scan", "wrong", seconds=1))).body,
                        (await service.api.handle(upload_request(mac(1), payload_for(1), job_id="t1", token=token))).body,
                    ]
                    await wait_until(lambda: service.scheduler.jobs["t1"].status == "succeeded")
                    job_body = (await service.api.handle(get_request("/api/transfer/status", token, id="t1"))).body
                dump = json.dumps(bodies + [job_body]) + "\n".join(logs.output) + repr(service.tokens) + repr(service.api.cfg)
                self.assertNotIn(token, dump)
                self.assertNotIn(token, json.dumps(build_txt_properties(service.gateway_id, "gw", "m")))
            finally:
                await service.stop()


class Upload(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self._state = TempState()
        self.state = self._state.__enter__()
        self.radio = FakeRadio()
        self.service = await make_service(self.state, self.radio)
        self.api = self.service.api

    async def asyncTearDown(self):
        await self.service.stop()
        self._state.__exit__(None, None, None)

    async def assertRejected(self, request, status, error):
        response = await self.api.handle(request)
        self.assertEqual((response.status, response.body["error"]), (status, error), response.body)
        self.assertFalse(response.body["ok"])
        self.assertEqual(len(self.service.scheduler.jobs), 0)

    async def test_validation(self):
        payload = payload_for(1)
        await self.assertRejected(upload_request("not-a-mac", payload), 400, "invalid_address")
        await self.assertRejected(upload_request("00:00:00:00:00:00", payload), 400, "invalid_address")
        await self.assertRejected(upload_request("", payload), 400, "invalid_address")
        await self.assertRejected(upload_request(mac(1), payload, job_id="../etc"), 400, "invalid_id")
        await self.assertRejected(upload_request(mac(1), payload, size=len(payload) + 1), 400, "payload_size_mismatch")
        await self.assertRejected(upload_request(mac(1), payload, size=0), 400, "invalid_size")
        await self.assertRejected(upload_request(mac(1), payload, size=MAX_PAYLOAD_BYTES + 1), 400, "invalid_size")
        await self.assertRejected(upload_request(mac(1), b"", size=1), 400, "empty_payload")
        await self.assertRejected(upload_request(mac(1), payload, software_version=256), 400, "invalid_software_version")
        await self.assertRejected(upload_request(mac(1), payload, sdk_type="abc"), 400, "invalid_sdk_type")
        await self.assertRejected(upload_request(mac(1), payload, vendor_framed="maybe"), 400, "invalid_vendor_framed")
        too_big = ApiRequest("POST", "/api/transfer/upload", {"address": mac(1), "id": "big", "size": str(MAX_PAYLOAD_BYTES)}, {}, "x", bytes(MAX_PAYLOAD_BYTES + 1))
        await self.assertRejected(too_big, 413, "payload_too_large")

    async def test_partial_is_refused_until_enabled(self):
        payload = payload_for(1, 64 * 16 * 2 // 8)
        await self.assertRejected(
            upload_request(mac(1), payload, partial=1, x=0, y=0, width=64, height=16), 400, "partial_not_supported"
        )

    async def test_address_is_normalised_and_answer_is_fast(self):
        self.radio.hold[mac(0xAB)] = asyncio.Event()
        request = upload_request(mac(0xAB).lower().replace(":", "-"), payload_for(1), job_id="n1")
        started = asyncio.get_running_loop().time()
        response = await self.api.handle(request)
        self.assertLess(asyncio.get_running_loop().time() - started, 0.5)   # returns before the transfer
        self.assertEqual(response.status, 202)
        self.assertEqual(response.body["status"], "queued")
        self.assertEqual(self.service.scheduler.jobs["n1"].address, mac(0xAB))
        self.radio.hold[mac(0xAB)].set()

    async def test_accepting_is_not_success(self):
        self.radio.hold[mac(2)] = asyncio.Event()
        response = await self.api.handle(upload_request(mac(2), payload_for(2), job_id="s1"))
        self.assertEqual(response.status, 202)
        await wait_until(lambda: self.service.scheduler.jobs["s1"].phase == "transferring")
        body = (await self.api.handle(get_request("/api/transfer/status", id="s1"))).body
        self.assertEqual((body["status"], body["ok"]), ("running", False))
        self.assertIn(body["phase"], ("transferring", "writing"))
        self.assertEqual(body["total_blocks"], 40)
        self.radio.hold[mac(2)].set()
        await wait_until(lambda: self.service.scheduler.jobs["s1"].status == "succeeded")
        body = (await self.api.handle(get_request("/api/transfer/status", id="s1"))).body
        self.assertEqual((body["status"], body["ok"], body["error"], body["progress_percent"]), ("succeeded", True, "", 100))
        for key in ("job_id", "log", "phase", "last_block", "total_blocks", "created_ms", "updated_ms", "stall_ms"):
            self.assertIn(key, body)
        self.assertIsInstance(body["log"], list)

    async def test_unknown_job_is_404_like_the_esp(self):
        for path in ("/api/transfer/status", "/api/transfer/cancel"):
            response = await self.api.handle(get_request(path, id="missing"))
            self.assertEqual((response.status, response.body["error"]), (404, "transfer_job_not_found"))
        response = await self.api.handle(get_request("/api/nothing"))
        self.assertEqual(response.status, 404)
        response = await self.api.handle(ApiRequest("GET", "/api/transfer/upload", {}, {}, "x"))
        self.assertEqual(response.status, 405)


class Metadata(unittest.IsolatedAsyncioTestCase):
    async def test_missing_metadata_is_completed_from_the_scan_and_explicit_values_win(self):
        with TempState() as state:
            radio = FakeRadio()
            radio.devices = [
                advert(mac(1), sdk=46, flag=True, sw=0x81),       # takes the planes verbatim
                advert(mac(2), sdk=40, flag=False, sw=0x01),      # needs the vendor stream
            ]
            service = await make_service(state, radio)
            try:
                await service.api.handle(get_request("/api/scan", seconds=1))
                api = service.api
                await api.handle(upload_request(mac(1), payload_for(1), job_id="m1", software_version=0))
                await api.handle(upload_request(mac(2), payload_for(2), job_id="m2", software_version=0))
                await api.handle(upload_request(mac(2), payload_for(3), job_id="m3", software_version=7, vendor_framed=0, sdk_type=43))
                await api.handle(upload_request(mac(9), payload_for(4), job_id="m4", software_version=0))   # never scanned
                await wait_until(lambda: len(radio.sent_requests) == 4)
                by_addr = {}
                for request in radio.sent_requests:
                    by_addr.setdefault(request.address + str(len(by_addr)), request)
                r = {j: next(q for q in radio.sent_requests if q.payload == payload_for(i)) for j, i in (("m1", 1), ("m2", 2), ("m3", 3), ("m4", 4))}
                self.assertEqual((r["m1"].sdk_type, r["m1"].vendor_framed, r["m1"].software_version), (46, False, 0x81))
                self.assertEqual((r["m2"].sdk_type, r["m2"].vendor_framed, r["m2"].software_version, r["m2"].raw_type), (40, True, 0x01, 40))
                self.assertEqual((r["m3"].sdk_type, r["m3"].vendor_framed, r["m3"].software_version), (43, False, 7))
                self.assertEqual((r["m4"].sdk_type, r["m4"].vendor_framed, r["m4"].software_version), (0, False, 0x81))
                self.assertTrue(any("SDK type" in line for line in service.scheduler.jobs["m4"].log))
                self.assertTrue(any("request says SDK type 43" in line for line in service.scheduler.jobs["m3"].log))
                # The bytes handed to the radio are the bytes uploaded.
                for job_id, index in (("m1", 1), ("m2", 2), ("m3", 3)):
                    self.assertEqual(r[job_id].payload, payload_for(index))
            finally:
                await service.stop()


class Scanning(unittest.IsolatedAsyncioTestCase):
    async def test_concurrent_scans_share_one_radio_scan_and_cache_is_labelled(self):
        with TempState() as state:
            radio = FakeRadio(scan_delay=0.2)
            radio.devices = [advert(mac(i)) for i in range(5)]
            service = await make_service(state, radio, scan_cache_ttl=0.5)
            try:
                results = await asyncio.gather(*(service.api.handle(get_request("/api/scan", seconds=8)) for _ in range(25)))
                self.assertEqual(radio.scans, 1)
                self.assertTrue(all(r.status == 200 and r.body["device_count"] == 5 for r in results))
                self.assertEqual(sum(1 for r in results if r.body["merged"]), 24)
                first = results[0].body
                self.assertEqual((first["ok"], first["cached"], first["gateway_id"], first["scan_seconds"]), (True, False, service.gateway_id, 8))
                device = first["devices"][0]
                self.assertEqual({"address", "name", "rssi", "dratek", "manufacturer_data"} <= set(device), True)
                self.assertTrue(device["manufacturer_data"].startswith("5350"))      # company id, little endian
                cached = (await service.api.handle(get_request("/api/scan", seconds=8))).body
                self.assertEqual(radio.scans, 1)
                self.assertTrue(cached["cached"])
                self.assertGreaterEqual(cached["cache_age_seconds"], 0)
                await asyncio.sleep(0.6)
                again = (await service.api.handle(get_request("/api/scan", seconds=8))).body
                self.assertEqual((radio.scans, again["cached"]), (2, False))
            finally:
                await service.stop()

    async def test_no_new_scan_while_transfers_use_the_radio(self):
        with TempState() as state:
            radio = FakeRadio()
            radio.devices = [advert(mac(1))]
            radio.hold[mac(1)] = asyncio.Event()
            service = await make_service(state, radio, scan_cache_ttl=0.05)
            try:
                busy = await service.api.handle(get_request("/api/scan", seconds=1))
                self.assertEqual(busy.status, 200)                # nothing was running yet
                await service.api.handle(upload_request(mac(1), payload_for(1), job_id="b1"))
                await wait_until(lambda: service.scheduler.counts()["active_transfers"] == 1)
                await asyncio.sleep(0.1)                          # cache is now older than its ttl
                stale = (await service.api.handle(get_request("/api/scan", seconds=1))).body
                self.assertEqual((radio.scans, stale["cached"], stale["stale"]), (1, True, True))
                radio.hold[mac(1)].set()
            finally:
                await service.stop()

    async def test_busy_without_cache_answers_409_like_the_esp(self):
        with TempState() as state:
            radio = FakeRadio()
            radio.hold[mac(1)] = asyncio.Event()
            service = await make_service(state, radio)
            try:
                await service.api.handle(upload_request(mac(1), payload_for(1), job_id="b1"))
                await wait_until(lambda: service.scheduler.counts()["active_transfers"] == 1)
                response = await service.api.handle(get_request("/api/scan", seconds=1))
                self.assertEqual((response.status, response.body["error"]), (409, "gateway_busy"))
                radio.hold[mac(1)].set()
            finally:
                await service.stop()

    async def test_adapter_failure_during_scan_is_reported_not_raised(self):
        with TempState() as state:
            radio = FakeRadio()
            radio.powered = False
            service = await make_service(state, radio)
            try:
                response = await service.api.handle(get_request("/api/scan", seconds=1))
                self.assertEqual((response.status, response.body["error"]), (503, "adapter_unavailable"))
            finally:
                await service.stop()


class Advertising(unittest.TestCase):
    def test_txt_records(self):
        txt = build_txt_properties("pro-abc123abc123", "dratek-gateway", "Raspberry Pi 3 Model B")
        self.assertEqual((txt["id"], txt["chip"], txt["ota"], txt["fw"]), ("pro-abc123abc123", "dratekpro", "0", "0.1.0"))
        self.assertEqual(txt["auth"], "token")
        self.assertNotIn("ip", txt)           # an address in TXT goes stale with DHCP


if __name__ == "__main__":
    unittest.main()
