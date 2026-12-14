"""Isolated tests for job.progress and the log levels of transfer steps.

Run:  python3 -m unittest tests/test_transfer_progress.py -v
(no Home Assistant and no aiohttp needed; HA modules are stubs).

Covers: progress built from model log lines (gateway, local Bluetooth, virtual
display), the serialised shape of the queue snapshot, retries, and the split
between the level written to home-assistant.log and the complete job log.
"""

from __future__ import annotations

import asyncio
import importlib
import json
import logging
import sys
import types
import unittest
from pathlib import Path
from unittest import mock

PKG_DIR = Path(__file__).resolve().parents[1] / "custom_components" / "dratek_eink"

GATEWAY_LOG = """\
Packing image 296x128 for SDK type 51.
SDK type 51 (EPA LCD 296x128 1 BWR), 296x128, packed three-colour, two bit planes
Payload size: 9472 bytes.
Streaming binary transfer job to gateway 192.168.0.230.
Gateway accepted transfer job 01bc945f5f6148cf; free heap 58116 bytes.
Transfer job 01bc945f5f6148cf started.
Payload 9472 bytes loaded from RAM; free heap 62340.
Largest free memory block 34804 bytes.
Connecting to display FF:FF:92:81:40:88.
BLE connect attempt 1/3.
Trying direct address connect.
Using service 0xfef0.
Requesting block size.
Block size 244, payload 9472 bytes, blocks 40.
Transfer mode: display-acknowledged GATT stream (software version 129).
Display accepted block 1/40 (2%).
Display accepted block 11/40 (27%).
Display accepted block 21/40 (52%).
Display accepted block 31/40 (77%).
Display accepted block 40/40 (100%).
Display confirmed that the complete image was received.
Full-screen image transfer completed.
Bluetooth released after display confirmation.
Payload released; free heap 60520.
Gateway transfer job completed successfully.
Gateway transfer finished.""".splitlines()


def _stub(name: str, **attrs) -> types.ModuleType:
    module = types.ModuleType(name)
    module.__dict__.update(attrs)
    sys.modules[name] = module
    return module


class MemoryStore:
    saves = 0

    def __init__(self, hass, version, key):
        pass

    async def async_load(self):
        return None

    async def async_save(self, data):
        type(self).saves += 1


class FakeHass:
    def __init__(self):
        self.data = {}

    def async_create_task(self, coro, name=None):
        return asyncio.ensure_future(coro)


def _load_package():
    for key in [k for k in sys.modules if k == "dratek_eink" or k.startswith("dratek_eink.")]:
        del sys.modules[key]
    package = types.ModuleType("dratek_eink")
    package.__path__ = [str(PKG_DIR)]
    sys.modules["dratek_eink"] = package
    _stub("homeassistant")
    _stub("homeassistant.core", HomeAssistant=object)
    _stub("homeassistant.helpers")
    _stub("homeassistant.helpers.storage", Store=MemoryStore)


def _feed(lines, job=None):
    tp = importlib.import_module("dratek_eink.transfer_progress")
    job = job if job is not None else {}
    tp.start_progress(job, now=1000.0)
    for index, line in enumerate(lines):
        tp.observe_log_line(job, line, now=1001.0 + index)
    return tp, job


class ProgressFromLogTests(unittest.TestCase):
    def setUp(self):
        _load_package()

    def test_gateway_log_ends_complete(self):
        _tp, job = _feed(GATEWAY_LOG)
        p = job["progress"]
        self.assertEqual((p["blocks_done"], p["blocks_total"], p["percent"]), (40, 40, 100))
        self.assertEqual(p["phase"], "finish")
        self.assertEqual(p["bytes_total"], 9472)
        self.assertEqual(p["bytes_done"], 9472)

    def test_phase_order_and_values_midway(self):
        tp = importlib.import_module("dratek_eink.transfer_progress")
        job = {}
        tp.start_progress(job, now=1.0)
        seen = []
        for line in GATEWAY_LOG:
            tp.observe_log_line(job, line, now=2.0)
            seen.append(job["progress"]["phase"])
        self.assertEqual(seen[0], "prepare")
        self.assertEqual(seen[GATEWAY_LOG.index("Using service 0xfef0.")], "connect")
        self.assertEqual(seen[GATEWAY_LOG.index("Display accepted block 11/40 (27%).")], "transfer")
        self.assertEqual(seen[-1], "finish")
        # never goes backwards within one attempt
        ranks = [tp.PHASES.index(name) for name in seen]
        self.assertEqual(ranks, sorted(ranks))

    def test_midway_numbers(self):
        _tp, job = _feed(GATEWAY_LOG[: GATEWAY_LOG.index("Display accepted block 21/40 (52%).") + 1])
        p = job["progress"]
        self.assertEqual((p["blocks_done"], p["blocks_total"], p["percent"], p["phase"]), (21, 40, 52, "transfer"))
        self.assertEqual(p["bytes_done"], 21 * 240)  # block size 244 minus the 4 byte header
        self.assertEqual(p["bytes_total"], 9472)
        self.assertIsNotNone(p["first_block_at"])
        self.assertEqual(p["first_block_done"], 1)

    def test_unknown_totals_stay_none(self):
        _tp, job = _feed(["Packing image 296x128 for SDK type 51."])
        p = job["progress"]
        self.assertIsNone(p["blocks_total"])
        self.assertIsNone(p["percent"])
        self.assertIsNone(p["bytes_done"])
        self.assertEqual(p["phase"], "prepare")

    def test_local_bluetooth_lines(self):
        lines = [
            "Connecting to FF:FF:92:81:40:88...",
            "Using service 0xfef0",
            "Block size: 244. Payload: 9472 bytes, 40 blocks.",
            "Transfer mode: streaming, block writes: display-notification flow control (software version 129).",
            "Bluetooth queued block 1/40 (2%).",
            "Display acknowledged block 11/40 (27%).",
        ]
        _tp, job = _feed(lines)
        p = job["progress"]
        self.assertEqual((p["blocks_done"], p["blocks_total"], p["percent"], p["phase"]), (11, 40, 27, "transfer"))

    def test_percent_computed_when_line_has_none(self):
        _tp, job = _feed(["Display acknowledged block 5/20"])
        self.assertEqual(job["progress"]["percent"], 25)

    def test_retry_resets_counts_but_keeps_payload(self):
        lines = GATEWAY_LOG[: GATEWAY_LOG.index("Display accepted block 21/40 (52%).") + 1]
        lines += ["Transfer attempt 2/3.", "Connecting to FF:FF:92:81:40:88..."]
        _tp, job = _feed(lines)
        p = job["progress"]
        self.assertEqual(p["phase"], "connect")
        self.assertEqual(p["blocks_done"], 0)
        self.assertEqual(p["percent"], 0)
        self.assertEqual(p["blocks_total"], 40)
        self.assertIsNone(p["first_block_at"])

    def test_resume_line_counts_blocks_already_on_the_display(self):
        _tp, job = _feed(["Block size 244, payload 9472 bytes, blocks 40.",
                          "Display is resuming the prepared transfer at block 13/40."])
        self.assertEqual(job["progress"]["blocks_done"], 12)
        self.assertEqual(job["progress"]["phase"], "transfer")

    def test_error_lines_with_block_numbers_are_not_progress(self):
        _tp, job = _feed(["Timed out waiting for the gateway transfer job at phase transfer, block 3/40."])
        self.assertIsNone(job["progress"]["blocks_total"])

    def test_finish_progress(self):
        tp, job = _feed(GATEWAY_LOG[: GATEWAY_LOG.index("Display accepted block 21/40 (52%).") + 1])
        tp.finish_progress(job, True, now=5000.0)
        p = job["progress"]
        self.assertEqual((p["blocks_done"], p["percent"], p["phase"]), (40, 100, "finish"))
        self.assertEqual(p["updated_at"], 5000.0)

    def test_failure_keeps_last_state(self):
        tp, job = _feed(GATEWAY_LOG[: GATEWAY_LOG.index("Display accepted block 21/40 (52%).") + 1])
        tp.finish_progress(job, False)
        self.assertEqual(job["progress"]["blocks_done"], 21)

    def test_shape_is_json_serialisable(self):
        _tp, job = _feed(GATEWAY_LOG)
        data = json.loads(json.dumps(job))
        self.assertEqual(
            set(data["progress"]),
            {"phase", "phase_index", "blocks_done", "blocks_total", "percent", "bytes_done",
             "bytes_total", "block_size", "first_block_at", "first_block_done", "updated_at"},
        )


class LogLevelTests(unittest.TestCase):
    def setUp(self):
        _load_package()
        self.tp = importlib.import_module("dratek_eink.transfer_progress")

    def test_steps_are_info_and_noise_is_debug(self):
        levels = self.tp.StepLogLevels()
        for line in ["Streaming binary transfer job to gateway 192.168.0.230.", "Trying direct address connect.",
                     "Using service 0xfef0.", "Transfer mode: display-acknowledged GATT stream (software version 129).",
                     "Payload released; free heap 60520.", "Gateway transfer job completed successfully.",
                     "Gateway transfer finished.", "BLE connect attempt 1/3.", "Block size 244, payload 9472 bytes, blocks 40.",
                     "Display confirmed that the complete image was received."]:
            self.assertEqual(levels.level(line), logging.INFO, line)
        self.assertEqual(levels.level("Notification: 05 00 00 00 00 00"), logging.DEBUG)

    def test_blocks_info_only_per_quarter_and_at_the_end(self):
        levels = self.tp.StepLogLevels()
        result = [(n, levels.level(f"Display accepted block {n}/40 ({int(n / 40 * 100)}%).")) for n in range(1, 41)]
        info = [n for n, level in result if level == logging.INFO]
        self.assertEqual(info, [10, 20, 30, 40])
        self.assertTrue(all(level == logging.DEBUG for n, level in result if n not in info))

    def test_real_problems_stay_warning_or_error(self):
        levels = self.tp.StepLogLevels()
        for line in ["Gateway upload attempt 1/2 failed: boom", "Retrying the same idempotent transfer job.",
                     "Timed out waiting for the gateway transfer job at phase transfer, block 3/40.",
                     "Gateway status temporarily unavailable (1): x", "Transfer cancelled.",
                     "Gateway lost the transfer job, most likely because it restarted.",
                     "Display requested invalid block 41/40", "Could not choose a route: x"]:
            self.assertEqual(levels.level(line), logging.WARNING, line)
        self.assertEqual(levels.level("Transfer failed: nope"), logging.ERROR)
        self.assertEqual(levels.level("Gateway send failed: nope"), logging.ERROR)


class QueueIntegrationTests(unittest.IsolatedAsyncioTestCase):
    """The real TransferQueue with stub storage and models of the transport."""

    def setUp(self):
        _load_package()
        MemoryStore.saves = 0
        self.queue_mod = importlib.import_module("dratek_eink.queue")
        self.virtual = importlib.import_module("dratek_eink.virtual_displays")
        self.hass = FakeHass()

    async def _submit(self, runner, address="FF:FF:92:81:40:88", snapshots=None):
        queue = self.queue_mod.TransferQueue(self.hass)
        result = await queue.async_submit(
            resource="gateway:g1", transport_type="gateway", transport_name="GW",
            address=address, operation="design", runner=runner,
        )
        return queue, result

    async def test_gateway_job_gets_progress_full_log_and_levels(self):
        saved_during = []
        queue_holder = {}

        async def runner(log):
            for line in GATEWAY_LOG:
                log(line)
                job = queue_holder["queue"]._jobs[0]
                if line.startswith("Display accepted block 21/40"):
                    saved_during.append(MemoryStore.saves)
                    snap = await queue_holder["queue"].async_snapshot(include_logs=False)
                    sp = snap["jobs"][0]["progress"]
                    self.assertEqual((sp["blocks_done"], sp["blocks_total"], sp["percent"]), (21, 40, 52))
                    self.assertEqual(snap["jobs"][0]["status"], "writing")
                    self.assertEqual(job["progress"]["phase"], "transfer")
            return {"ok": True, "log": []}

        queue = self.queue_mod.TransferQueue(self.hass)
        queue_holder["queue"] = queue
        with self.assertLogs("dratek_eink.queue", level="DEBUG") as logs:
            result = await queue.async_submit(
                resource="gateway:g1", transport_type="gateway", transport_name="GW",
                address="FF:FF:92:81:40:88", operation="design", runner=runner,
            )
        self.assertTrue(result["ok"])
        job = queue._jobs[0]
        # 1) structured progress, final state 100 %
        self.assertEqual(job["progress"]["percent"], 100)
        self.assertEqual(job["progress"]["phase"], "finish")
        # 2) no storage write while blocks were flowing (only the coalesced one at the end)
        self.assertEqual(saved_during, [0])
        # 3) the job log (panel / protocol) is complete, nothing dropped by the log level
        self.assertEqual([line for line in job["log"] if line in GATEWAY_LOG], GATEWAY_LOG)
        # 4) home-assistant.log: no warnings for the normal steps, per-block lines only at DEBUG/quarters
        warnings = [r for r in logs.records if r.levelno >= logging.WARNING]
        self.assertEqual(warnings, [])
        block_records = [r for r in logs.records if "Display accepted block" in r.getMessage()]
        self.assertEqual(len(block_records), 5)
        self.assertEqual(sorted(r.levelno for r in block_records).count(logging.INFO), 4)
        self.assertEqual(len([r for r in logs.records if r.levelno == logging.INFO]), 4 + (len(GATEWAY_LOG) - 5))

    async def test_failure_logs_at_warning_error_and_keeps_log(self):
        async def runner(log):
            log("Streaming binary transfer job to gateway 192.168.0.230.")
            log("Gateway upload attempt 1/2 failed: boom")
            raise RuntimeError("gateway gone")

        queue = self.queue_mod.TransferQueue(self.hass)
        with self.assertLogs("dratek_eink.queue", level="DEBUG") as logs:
            result = await queue.async_submit(
                resource="gateway:g1", transport_type="gateway", transport_name="GW",
                address="FF:FF:92:81:40:88", operation="design", runner=runner,
            )
        self.assertFalse(result["ok"])
        levels = {r.getMessage().split("] ", 1)[1]: r.levelno for r in logs.records}
        self.assertEqual(levels["Streaming binary transfer job to gateway 192.168.0.230."], logging.INFO)
        self.assertEqual(levels["Gateway upload attempt 1/2 failed: boom"], logging.WARNING)
        self.assertEqual(levels["Transfer failed: gateway gone"], logging.ERROR)
        job = queue._jobs[0]
        self.assertIn("Transfer failed: gateway gone", job["log"])
        self.assertEqual(job["status"], "failed")

    async def test_virtual_display_fills_the_same_progress_shape(self):
        address = self.virtual.VIRTUAL_ADDRESS_PREFIX + "00:00:01"
        real_sleep = asyncio.sleep
        seen = []
        queue_holder = {}

        async def fast_sleep(_seconds, *a, **k):
            await real_sleep(0)

        async def runner(log):
            return await self.virtual.async_simulate_transfer(address, 51, (296, 128), log)

        queue = self.queue_mod.TransferQueue(self.hass)
        orig = queue._execute

        with mock.patch("asyncio.sleep", fast_sleep), self.assertLogs("dratek_eink.queue", level="DEBUG"):
            task = asyncio.ensure_future(queue.async_submit(
                resource="x", transport_type="local", transport_name="x",
                address=address, operation="design", runner=runner,
            ))
            while not task.done():
                await real_sleep(0)
                if queue._jobs and isinstance(queue._jobs[0].get("progress"), dict):
                    p = queue._jobs[0]["progress"]
                    if p["blocks_total"] and (p["blocks_done"], p["phase"]) not in seen:
                        seen.append((p["blocks_done"], p["phase"]))
            result = await task
        self.assertTrue(result["ok"], result)
        p = queue._jobs[0]["progress"]
        self.assertEqual(p["phase"], "finish")
        self.assertEqual(p["percent"], 100)
        self.assertEqual(p["blocks_done"], p["blocks_total"])
        self.assertGreater(p["bytes_total"], 0)
        self.assertEqual(set(p), set(self._gateway_keys()))
        self.assertTrue(any(phase == "transfer" for _done, phase in seen))

    def _gateway_keys(self):
        tp = importlib.import_module("dratek_eink.transfer_progress")
        job = {}
        tp.start_progress(job)
        return list(job["progress"])

    async def test_virtual_failure_scenario_stops_midway(self):
        calls = []
        address = self.virtual.VIRTUAL_ADDRESS_PREFIX + "00:00:09"
        fail = {"outcome": "fail", "duration": 0.0}
        real_sleep = asyncio.sleep

        async def fast_sleep(_s, *a, **k):
            await real_sleep(0)

        async def runner(log):
            return await self.virtual.async_simulate_transfer(address, 51, (296, 128), log)

        queue = self.queue_mod.TransferQueue(self.hass)
        with mock.patch("asyncio.sleep", fast_sleep), \
                mock.patch.object(self.virtual, "scenario_for_address", return_value=fail), \
                self.assertLogs("dratek_eink.queue", level="DEBUG") as logs:
            result = await queue.async_submit(
                resource="x", transport_type="local", transport_name="x",
                address=address, operation="design", runner=runner,
            )
        self.assertFalse(result["ok"])
        p = queue._jobs[0]["progress"]
        self.assertLess(p["percent"], 100)
        self.assertEqual(p["phase"], "transfer")
        self.assertTrue(any(r.levelno == logging.WARNING for r in logs.records))


if __name__ == "__main__":
    unittest.main()
