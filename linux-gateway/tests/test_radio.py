"""BleakRadio with a stand-in for the bleak module: connection ownership."""

from __future__ import annotations

import asyncio
import sys
import types
import unittest
from unittest import mock

from dratek_gateway.errors import AdapterUnavailable, ConnectTimeout, DeviceNotFound, TransferFailed
from dratek_gateway.radio import classify_connect_error
from dratek_gateway.scheduler import RadioContext, TransferRequest
from dratek_gateway.transfer import DEFAULT_TIMING

from .fake_display import FakeDisplayClient
from .simulator import TempState, make_config, payload_for


class Device:
    def __init__(self, address):
        self.address, self.name = address, "tag"


class Advert:
    def __init__(self, rssi, data):
        self.rssi, self.local_name, self.manufacturer_data = rssi, "tag", {0x5053: data}


def make_fake_bleak(display_factory, *, known=("02:00:00:00:00:01",), connect_error=None, scan_error=None):
    log = types.SimpleNamespace(connects=0, disconnects=0, concurrent_connects=0, max_concurrent_connects=0, found=[])

    class Client(FakeDisplayClient):
        def __init__(self, device, timeout=None):
            super().__init__(**display_factory())
            self.is_connected = False
            self.device = device

        async def connect(self):
            log.connects += 1
            log.concurrent_connects += 1
            log.max_concurrent_connects = max(log.max_concurrent_connects, log.concurrent_connects)
            try:
                await asyncio.sleep(0.01)
                if connect_error is not None:
                    raise connect_error
                self.is_connected = True
            finally:
                log.concurrent_connects -= 1

        async def disconnect(self):
            log.disconnects += 1
            self.is_connected = False

    class Scanner:
        def __init__(self, callback=None, adapter=None):
            self.callback = callback

        async def __aenter__(self):
            if scan_error is not None:
                raise scan_error
            if self.callback:
                for address in known:
                    self.callback(Device(address), Advert(-40, bytes([46, 30, 0x81, 1, 0x40])))
            return self

        async def __aexit__(self, *exc):
            return False

        @staticmethod
        async def find_device_by_address(address, timeout=None, adapter=None):
            log.found.append(address)
            return Device(address) if address in known else None

    module = types.SimpleNamespace(BleakClient=Client, BleakScanner=Scanner)
    return module, log


def request(address="02:00:00:00:00:01", size=480):
    return TransferRequest(address, payload_for(1, size), 46, 0x4000 | 46, False, 0x81)


def context():
    phases = []
    ctx = RadioContext(
        report=lambda phase, last, total: phases.append(phase),
        log=lambda line: None,
        checkpoint=lambda: asyncio.sleep(0),
        on_connected=lambda: phases.append("connected"),
    )
    return ctx, phases


def make_radio(module, **cfg):
    from dratek_gateway.radio import BleakRadio

    with TempState() as state, mock.patch.dict(sys.modules, {"bleak": module}):
        config = make_config(state, reconnect_interval=0.0, **cfg)
        return BleakRadio(config, DEFAULT_TIMING.scaled(0.001), connect_timeout=1.0)


class Connection(unittest.IsolatedAsyncioTestCase):
    async def test_one_connection_is_made_used_and_released(self):
        module, log = make_fake_bleak(dict)
        radio = make_radio(module)
        await radio.scan(0.01)
        ctx, phases = context()
        await radio.send(request(), ctx)
        self.assertEqual((log.connects, log.disconnects), (1, 1))
        self.assertEqual(phases[:3], ["waiting_connect", "connecting", "connected"])
        self.assertEqual(log.found, [])                      # the scan's record was fresh enough

    async def test_failed_transfer_still_disconnects_and_is_wrapped(self):
        module, log = make_fake_bleak(lambda: {"answer_block_size": False})
        radio = make_radio(module)
        await radio.scan(0.01)
        ctx, _ = context()
        with self.assertRaises(TransferFailed):
            await radio.send(request(), ctx)
        self.assertEqual((log.connects, log.disconnects), (1, 1))

    async def test_cancelled_job_disconnects(self):
        module, log = make_fake_bleak(lambda: {"answer_block_size": False})
        radio = make_radio(module)
        await radio.scan(0.01)
        ctx, phases = context()
        task = asyncio.create_task(radio.send(request(), ctx))
        while "connected" not in phases:
            await asyncio.sleep(0.005)
        task.cancel()
        with self.assertRaises(asyncio.CancelledError):
            await task
        self.assertEqual(log.disconnects, 1)

    async def test_connection_setup_is_serialised_but_transfers_overlap(self):
        addresses = [f"02:00:00:00:00:{i:02X}" for i in range(1, 6)]
        module, log = make_fake_bleak(dict, known=tuple(addresses))
        radio = make_radio(module)
        await radio.scan(0.01)
        results = await asyncio.gather(*(radio.send(request(a), context()[0]) for a in addresses))
        self.assertEqual(len(results), 5)
        self.assertEqual(log.max_concurrent_connects, 1)
        self.assertEqual((log.connects, log.disconnects), (5, 5))

    async def test_unknown_display_is_refreshed_by_a_short_scan_then_reported_missing(self):
        module, log = make_fake_bleak(dict, known=())
        radio = make_radio(module)
        ctx, _ = context()
        with self.assertRaises(DeviceNotFound):
            await radio.send(request(), ctx)
        self.assertEqual(log.found, ["02:00:00:00:00:01"])
        self.assertEqual(log.connects, 0)

    async def test_connect_timeout_is_classified_and_cleaned_up(self):
        module, log = make_fake_bleak(dict, connect_error=TimeoutError("connect timed out"))
        radio = make_radio(module)
        await radio.scan(0.01)
        with self.assertRaises(ConnectTimeout):
            await radio.send(request(), context()[0])
        self.assertEqual(log.disconnects, 1)
        self.assertTrue(radio.adapters()[0]["powered"])

    async def test_adapter_error_marks_the_radio_down(self):
        module, _ = make_fake_bleak(dict, scan_error=RuntimeError("Bluetooth device is turned off"))
        radio = make_radio(module)
        with self.assertRaises(AdapterUnavailable):
            await radio.scan(0.01)
        self.assertFalse(radio.adapters()[0]["powered"])


class Classification(unittest.TestCase):
    def test_messages(self):
        self.assertIsInstance(classify_connect_error(TimeoutError()), ConnectTimeout)
        self.assertIsInstance(classify_connect_error(Exception("le-connection-abort-by-local")), ConnectTimeout)
        self.assertIsInstance(classify_connect_error(Exception("Device with address AA was not found")), DeviceNotFound)
        self.assertIsInstance(classify_connect_error(Exception("org.bluez.Error.NotReady")), AdapterUnavailable)


if __name__ == "__main__":
    unittest.main()
