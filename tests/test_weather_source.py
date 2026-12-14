"""Built-in weather (Open-Meteo): conversion, validation, cache, priorities, widgets, websocket.

The network is never touched: the module's one HTTP function is replaced by a stub that serves
tests/fixtures/open_meteo_forecast.json (a real answer recorded from api.open-meteo.com).
"""

from __future__ import annotations

import asyncio
import copy
import json
import logging
import sys
import types
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent))
from test_automation_bindings import automation  # noqa: E402  (loads the real automation.py with stubs)

ROOT = Path(__file__).resolve().parents[1]
COMPONENT = ROOT / "custom_components" / "dratek_eink"
FIXTURE = json.loads((ROOT / "tests" / "fixtures" / "open_meteo_forecast.json").read_text(encoding="utf-8"))
ws = automation.weather_source


def run(coro):
    return asyncio.run(coro)


class FakeStates:
    def __init__(self, states=None):
        self.states = states or {}

    def get(self, entity_id):
        return self.states.get(entity_id)


class FakeState:
    def __init__(self, state, **attributes):
        self.state = state
        self.attributes = attributes
        self.last_changed = types.SimpleNamespace(timestamp=lambda: 1.0)


class FakeServices:
    def __init__(self, response=None, fail=False):
        self.response, self.fail, self.calls = response, fail, 0

    async def async_call(self, domain, service, data, target=None, blocking=False, return_response=False):
        self.calls += 1
        if self.fail:
            raise RuntimeError("Referenced entities are missing or not currently available")
        return self.response


def make_hass(states=None, latitude=50.0755, longitude=14.4378, services=None):
    async def executor(function, *args):
        return function(*args)

    return types.SimpleNamespace(
        data={}, config=types.SimpleNamespace(latitude=latitude, longitude=longitude),
        states=FakeStates(states), services=services or FakeServices(fail=True), async_add_executor_job=executor,
    )


class Fetcher:
    """Replaces weather_source._async_fetch_json; counts requests, can fail or be slow."""

    def __init__(self, payload=None, error=None, delay=0.0):
        self.payload = FIXTURE if payload is None else payload
        self.error, self.delay, self.urls = error, delay, []

    async def __call__(self, hass, url):
        self.urls.append(url)
        if self.delay:
            await asyncio.sleep(self.delay)
        if self.error:
            raise self.error
        return copy.deepcopy(self.payload)


class Clock:
    def __init__(self):
        self.now = 1000.0

    def __call__(self):
        return self.now


def fake_time(clock):
    """A stand-in for the `time` module as weather_source sees it (patching time.monotonic itself would stop asyncio)."""
    import time as real

    return types.SimpleNamespace(monotonic=clock, time=real.time)


class WmoConversion(unittest.TestCase):
    def test_table(self):
        cases = {
            0: "sunny", 1: "partlycloudy", 2: "partlycloudy", 3: "cloudy", 45: "fog", 48: "fog",
            51: "rainy", 53: "rainy", 55: "rainy", 56: "rainy", 57: "rainy", 61: "rainy", 63: "rainy", 65: "rainy",
            66: "snowy-rainy", 67: "snowy-rainy", 71: "snowy", 73: "snowy", 75: "snowy", 77: "snowy",
            80: "rainy", 81: "rainy", 82: "pouring", 85: "snowy", 86: "snowy",
            95: "lightning", 96: "lightning-rainy", 99: "lightning-rainy",
        }
        for code, expected in cases.items():
            self.assertEqual(expected, ws.wmo_to_condition(code), code)
        self.assertEqual("clear-night", ws.wmo_to_condition(0, is_day=False))

    def test_unknown_values_are_none(self):
        for code in (None, "x", 4, 100, -1, True, float("nan"), [], {}):
            self.assertIsNone(ws.wmo_to_condition(code), code)
        self.assertEqual("cloudy", ws.wmo_to_condition("3"))

    def test_every_condition_has_a_panel_icon(self):
        icons = {"sunny", "clear-night", "partlycloudy", "cloudy", "fog", "rainy", "pouring", "snowy", "snowy-rainy", "lightning", "lightning-rainy"}
        produced = {ws.wmo_to_condition(code, day) for code in range(0, 100) for day in (True, False)} - {None}
        self.assertTrue(produced <= icons, produced - icons)


class ParseResponse(unittest.TestCase):
    def test_fixture(self):
        data = ws.parse_response(FIXTURE)
        current = data["current"]
        self.assertEqual(0.2, current["temperature"])
        self.assertEqual(67, current["humidity"])
        self.assertEqual(8.5, current["wind_speed"])
        self.assertEqual(996.7, current["pressure"])
        self.assertEqual("partlycloudy", current["condition"])
        self.assertEqual(7, len(data["daily"]))
        self.assertEqual("2026-11-24", data["daily"][0]["datetime"])
        self.assertEqual(2.1, data["daily"][0]["temperature"])
        self.assertEqual(-1.8, data["daily"][0]["templow"])
        self.assertEqual("snowy", data["daily"][2]["condition"])
        self.assertEqual(58, data["daily"][2]["precipitation_probability"])
        self.assertEqual(48, len(data["hourly"]))
        # hourly starts at the current hour, not at midnight of the first day
        self.assertEqual("2026-11-24T10:00", data["hourly"][0]["datetime"])
        self.assertTrue(all(row["datetime"] > "2026-11-24T09" for row in data["hourly"]))

    def test_garbage_gives_none_not_an_exception(self):
        for bad in (None, [], "x", 3, {}, {"current": {}}, {"current": "x", "daily": 5, "hourly": []},
                    {"current": {"temperature_2m": "warm"}}):
            self.assertIsNone(ws.parse_response(bad), bad)

    def test_missing_and_nonsense_fields_become_none_per_field(self):
        payload = {
            "current": {"time": "2026-11-24T10:45", "temperature_2m": 3.0, "relative_humidity_2m": 900,
                        "wind_speed_10m": "fast", "surface_pressure": float("nan"), "weather_code": 99, "is_day": 1},
            "daily": {"time": ["2026-11-24", 7, "x"], "temperature_2m_max": [4.0], "temperature_2m_min": ["cold"],
                      "weather_code": [61], "precipitation_sum": [-5]},
            "hourly": {"time": ["2026-11-24T10:00"], "temperature_2m": [None], "weather_code": [None]},
        }
        data = ws.parse_response(payload)
        current = data["current"]
        self.assertEqual(3.0, current["temperature"])
        self.assertIsNone(current["humidity"])
        self.assertIsNone(current["wind_speed"])
        self.assertIsNone(current["pressure"])
        self.assertEqual("lightning-rainy", current["condition"])
        self.assertEqual(1, len(data["daily"]))
        self.assertEqual(4.0, data["daily"][0]["temperature"])
        self.assertIsNone(data["daily"][0]["templow"])
        self.assertIsNone(data["daily"][0]["precipitation"])
        self.assertIsNone(data["hourly"][0]["temperature"])

    def test_night_uses_clear_night(self):
        payload = copy.deepcopy(FIXTURE)
        payload["current"].update(weather_code=0, is_day=0)
        self.assertEqual("clear-night", ws.parse_response(payload)["current"]["condition"])


class Url(unittest.TestCase):
    def test_fixed_host_and_required_parameters(self):
        url = ws.build_url(50.0755, 14.4378)
        self.assertTrue(url.startswith("https://api.open-meteo.com/v1/forecast?"))
        for part in ("latitude=50.0755", "longitude=14.4378", "timezone=auto", "wind_speed_unit=kmh",
                     "current=temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m,surface_pressure,is_day",
                     "daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum",
                     "hourly=temperature_2m,weather_code,precipitation"):
            self.assertIn(part, url)

    def test_location_validation(self):
        self.assertEqual((50.0, 14.0), ws.valid_location(50, "14"))
        for bad in ((0, 0), (None, 14), (91, 14), (50, 181), ("a", "b"), (float("nan"), 1), (True, True)):
            self.assertIsNone(ws.valid_location(*bad), bad)

    def test_source_never_uses_the_shared_ha_session(self):
        source = (COMPONENT / "weather_source.py").read_text(encoding="utf-8")
        self.assertNotIn("async_get_clientsession", source)
        self.assertIn("http_session.async_get_session", source)

    def test_fetch_goes_through_http_session_and_bounds_the_body(self):
        class Content:
            def __init__(self, chunks):
                self.chunks = chunks

            async def iter_chunked(self, _size):
                for chunk in self.chunks:
                    yield chunk

        class Response:
            def __init__(self, chunks, status=200):
                self.content, self.status = Content(chunks), status

            async def __aenter__(self):
                return self

            async def __aexit__(self, *_a):
                return False

        class Session:
            def __init__(self, response):
                self.response, self.urls = response, []

            def get(self, url, timeout=None):
                self.urls.append((url, timeout))
                return self.response

        good = Session(Response([json.dumps({"a": 1}).encode()]))
        with mock.patch.object(ws.http_session, "async_get_session", return_value=good) as getter:
            self.assertEqual({"a": 1}, run(ws._async_fetch_json(make_hass(), "https://api.open-meteo.com/v1/forecast?x=1")))
        getter.assert_called_once()
        self.assertEqual(12, good.urls[0][1])
        self.assertLessEqual(ws.TIMEOUT_SECONDS, 12)
        huge = Session(Response([b"x" * (ws.MAX_RESPONSE_BYTES // 2 + 1)] * 3))
        with mock.patch.object(ws.http_session, "async_get_session", return_value=huge):
            with self.assertRaises(ValueError):
                run(ws._async_fetch_json(make_hass(), "u"))
        bad = Session(Response([b"{}"], status=500))
        with mock.patch.object(ws.http_session, "async_get_session", return_value=bad):
            with self.assertRaises(ValueError):
                run(ws._async_fetch_json(make_hass(), "u"))


class CacheAndFailures(unittest.TestCase):
    def setUp(self):
        self.clock = Clock()
        patcher = mock.patch.object(ws, "time", fake_time(self.clock))
        patcher.start()
        self.addCleanup(patcher.stop)

    def get(self, hass, fetcher):
        with mock.patch.object(ws, "_async_fetch_json", fetcher):
            return run(ws.async_get_builtin_weather(hass))

    def test_second_call_within_ten_minutes_is_served_from_cache(self):
        hass, fetcher = make_hass(), Fetcher()
        first = self.get(hass, fetcher)
        self.clock.now += 599
        second = self.get(hass, fetcher)
        self.assertEqual(1, len(fetcher.urls))
        self.assertFalse(second["stale"])
        self.assertEqual(first["current"], second["current"])
        self.clock.now += 2
        self.get(hass, fetcher)
        self.assertEqual(2, len(fetcher.urls))

    def test_returned_data_is_a_copy(self):
        hass, fetcher = make_hass(), Fetcher()
        first = self.get(hass, fetcher)
        first["current"]["temperature"] = 99
        self.assertEqual(0.2, self.get(hass, fetcher)["current"]["temperature"])

    def test_concurrent_callers_share_one_request(self):
        hass, fetcher = make_hass(), Fetcher(delay=0.05)

        async def many():
            return await asyncio.gather(*(ws.async_get_builtin_weather(hass) for _ in range(8)))

        with mock.patch.object(ws, "_async_fetch_json", fetcher):
            results = run(many())
        self.assertEqual(1, len(fetcher.urls))
        self.assertTrue(all(result and result["current"]["temperature"] == 0.2 for result in results))

    def test_the_event_loop_keeps_running_while_waiting_for_the_network(self):
        hass, fetcher = make_hass(), Fetcher(delay=0.2)
        ticks = []

        async def ticker():
            for _ in range(20):
                await asyncio.sleep(0.01)
                ticks.append(1)

        async def both():
            with mock.patch.object(ws, "_async_fetch_json", fetcher):
                await asyncio.gather(ws.async_get_builtin_weather(hass), ticker())

        run(both())
        self.assertGreaterEqual(len(ticks), 15)

    def test_network_error_without_cache_is_none_and_not_retried_immediately(self):
        hass, fetcher = make_hass(), Fetcher(error=OSError("Address in use"))
        self.assertIsNone(self.get(hass, fetcher))
        self.assertIsNone(self.get(hass, fetcher))
        self.assertEqual(1, len(fetcher.urls))  # one failure = one request per minute, not per display
        self.clock.now += 61
        self.assertIsNone(self.get(hass, fetcher))
        self.assertEqual(2, len(fetcher.urls))

    def test_network_error_serves_the_old_cache_marked_stale_for_three_hours(self):
        hass = make_hass()
        self.get(hass, Fetcher())
        failing = Fetcher(error=OSError("down"))
        self.clock.now += 700
        stale = self.get(hass, failing)
        self.assertTrue(stale["stale"])
        self.assertEqual(0.2, stale["current"]["temperature"])
        self.clock.now += 3 * 3600 - 700 - 1
        self.assertTrue(self.get(hass, failing)["stale"])
        self.clock.now += 5
        self.assertIsNone(self.get(hass, failing))

    def test_an_answer_without_usable_data_counts_as_a_failure(self):
        hass = make_hass()
        self.assertIsNone(self.get(hass, Fetcher(payload={"current": {}})))

    def test_no_location_means_none_without_any_request_and_one_info_line(self):
        hass, fetcher = make_hass(latitude=0, longitude=0), Fetcher()
        with self.assertLogs(ws._LOGGER, level="INFO") as logs:
            self.assertIsNone(self.get(hass, fetcher))
            self.assertIsNone(self.get(hass, fetcher))
        self.assertEqual([], fetcher.urls)
        self.assertEqual(1, len([line for line in logs.records if line.levelno == logging.INFO]))

    def test_success_and_failure_are_logged_once_at_info(self):
        hass = make_hass()
        with self.assertLogs(ws._LOGGER, level="INFO") as logs:
            self.get(hass, Fetcher())
            self.clock.now += 700
            self.get(hass, Fetcher())
            self.clock.now += 700
            self.get(hass, Fetcher(error=OSError("x")))
            self.clock.now += 700
            self.get(hass, Fetcher(error=OSError("x")))
        self.assertEqual(2, len(logs.records))

    def test_a_cancelled_fetch_is_not_swallowed(self):
        hass = make_hass()
        with mock.patch.object(ws, "_async_fetch_json", Fetcher(error=asyncio.CancelledError())):
            with self.assertRaises(asyncio.CancelledError):
                run(ws.async_get_builtin_weather(hass))


class Views(unittest.TestCase):
    def setUp(self):
        self.data = ws.parse_response(FIXTURE)

    def test_forecast_days_cells(self):
        labels = ("PO", "UT", "ST", "CT", "PA", "SO", "NE")
        days = ws.forecast_days(self.data, 4, labels)
        self.assertEqual(4, len(days))
        self.assertEqual({"label": "UT", "condition": "cloudy", "value": "2°C"}, days[0])  # 2026-11-24 is a Tuesday
        self.assertEqual("0°C", ws.forecast_days(self.data, 7, labels)[4]["value"])
        self.assertEqual([], ws.forecast_days(None, 4, labels))

    def test_js_round_matches_math_round(self):
        self.assertEqual([1, 3, 0, -1, -1], [ws.js_round(v) for v in (0.5, 2.5, -0.5, -1.4, -1.5)])

    def test_state_and_attributes(self):
        state = ws.BuiltinState(self.data)
        self.assertEqual("partlycloudy", state.state)
        self.assertEqual(0.2, state.attributes["temperature"])
        self.assertEqual("km/h", state.attributes["wind_speed_unit"])
        self.assertEqual({"state": "partlycloudy", "attributes": state.attributes}, ws.state_dict(self.data))
        self.assertIsNone(ws.state_dict(None))


def builtin_manager(hass):
    manager = automation.EntityAutoUpdateManager.__new__(automation.EntityAutoUpdateManager)
    manager.hass = hass
    return manager


def text_binding(binding_id, kind, entity="builtin:weather", fallback="OLD"):
    return {"id": binding_id, "type": "text", "entity_id": entity, "kind": kind, "label": kind, "fallback": fallback,
            "include_unit": kind != "temperature", "x": 0, "y": 0, "w": 50, "h": 20}


def preview(hass, bindings, fetcher, config_extra=None):
    """Run the real async_render_preview; returns the values handed to the compositor."""
    captured = {}

    def compositor(base, svg, clean, bindings_, values, *_rest):
        captured.update(values)
        return "image"

    manager = builtin_manager(hass)
    config = {"bindings": bindings, "base_image": "", "svg_template": "", "clean_background": "", **(config_extra or {})}
    with mock.patch.object(ws, "_async_fetch_json", fetcher), \
            mock.patch.object(automation, "render_automatic_refresh_image", compositor):
        run(manager.async_render_preview("AA:BB", config))
    return captured, config


class RenderPriorities(unittest.TestCase):
    def setUp(self):
        self.clock = Clock()
        patcher = mock.patch.object(ws, "time", fake_time(self.clock))
        patcher.start()
        self.addCleanup(patcher.stop)
        automation._MISSING_WEATHER_LOGGED.clear()

    def forecast(self, entity, count=4):
        return {"id": "f", "type": "forecast", "entity_id": entity, "days": count, "fallback": ""}

    def test_builtin_text_slots_in_czech_like_a_weather_entity(self):
        bindings = [text_binding("t", "temperature"), text_binding("c", "weather"), text_binding("h", "humidity"),
                    text_binding("w", "wind_speed"), text_binding("p", "pressure")]
        values, _ = preview(make_hass(), bindings, Fetcher())
        self.assertEqual("0,2 °C", values["t"])
        self.assertEqual("Polojasno", values["c"])
        self.assertEqual("67 %", values["h"])
        self.assertEqual("8,5 km/h", values["w"])
        self.assertEqual("996,7 hPa", values["p"])

    def test_available_entity_wins_over_the_builtin_source(self):
        entity = FakeState("sunny", temperature=21.5, temperature_unit="°C", humidity=40)
        services = FakeServices({"weather.home": {"forecast": [{"datetime": "2026-11-25T00:00:00+01:00", "condition": "sunny", "temperature": 21.4}] * 4}})
        hass = make_hass({"weather.home": entity}, services=services)
        fetcher = Fetcher()
        values, _ = preview(hass, [text_binding("t", "temperature", "weather.home"), self.forecast("weather.home")], fetcher)
        self.assertEqual("21,5 °C", values["t"])
        self.assertEqual("21°C", json.loads(values["f"])[0]["value"])
        self.assertEqual([], fetcher.urls)

    def test_unavailable_entity_uses_the_builtin_source(self):
        hass = make_hass({"weather.home": FakeState("unavailable")})
        values, _ = preview(hass, [text_binding("t", "temperature", "weather.home"), text_binding("c", "weather", "weather.home"), self.forecast("weather.home", 7)], Fetcher())
        self.assertEqual("0,2 °C", values["t"])
        self.assertEqual("Polojasno", values["c"])
        days = json.loads(values["f"])
        self.assertEqual(7, len(days))
        self.assertEqual(["ÚT", "ST", "ČT", "PÁ", "SO", "NE", "PO"], [day["label"] for day in days])
        self.assertTrue(all(day["value"].endswith("°C") for day in days))

    def test_missing_entity_and_failing_forecast_service_use_the_builtin_source(self):
        values, _ = preview(make_hass(), [self.forecast("weather.forecast_domov")], Fetcher())
        self.assertEqual("ÚT", json.loads(values["f"])[0]["label"])
        entity = FakeState("sunny", temperature=5)
        hass = make_hass({"weather.home": entity}, services=FakeServices(fail=True))
        values, _ = preview(hass, [self.forecast("weather.home")], Fetcher())
        self.assertEqual("2°C", json.loads(values["f"])[0]["value"])

    def test_builtin_binding_never_calls_the_weather_service(self):
        services = FakeServices({})
        hass = make_hass(services=services)
        values, _ = preview(hass, [self.forecast("builtin:weather")], Fetcher())
        self.assertEqual(0, services.calls)
        self.assertEqual(4, len(json.loads(values["f"])))

    def test_without_builtin_data_the_last_good_forecast_is_kept_then_fallback_then_sample(self):
        hass = make_hass()
        binding = self.forecast("builtin:weather")
        good, config = preview(hass, [binding], Fetcher())
        self.assertEqual("ÚT", json.loads(good["f"])[0]["label"])
        self.clock.now += 4 * 3600  # cache too old to be used even as stale
        # same process: remembered in memory; the stored copy survives a restart
        manager_state = {"bindings": [binding], "last_good_values": config.get("last_good_values", {})}
        values, _ = preview(make_hass(), [binding], Fetcher(error=OSError("down")), manager_state)
        self.assertEqual(json.loads(good["f"]), json.loads(values["f"]))
        fallback = json.dumps([{"label": "ST", "condition": "rainy", "value": "3°C"}])
        values, _ = preview(make_hass(), [dict(binding, fallback=fallback)], Fetcher(error=OSError("down")))
        self.assertEqual(fallback, values["f"])
        values, _ = preview(make_hass(), [binding], Fetcher(error=OSError("down")))
        days = json.loads(values["f"])
        self.assertEqual(4, len(days))
        self.assertTrue(all(day["label"] and day["value"] == "-" for day in days))

    def test_text_slots_keep_their_fallback_when_there_is_no_data(self):
        bindings = [text_binding("t", "temperature", fallback="23°C"), text_binding("h", "humidity", fallback="46 %")]
        values, _ = preview(make_hass(), bindings, Fetcher(error=OSError("down")))
        self.assertEqual({"t": "23°C", "h": "46 %"}, values)

    def test_a_missing_figure_never_prints_the_condition_word(self):
        payload = copy.deepcopy(FIXTURE)
        payload["current"]["relative_humidity_2m"] = None
        values, _ = preview(make_hass(), [text_binding("h", "humidity", fallback="46 %")], Fetcher(payload))
        self.assertEqual("46 %", values["h"])

    def test_stale_cache_is_used_while_the_network_is_down(self):
        hass = make_hass()
        preview(hass, [text_binding("t", "temperature")], Fetcher())
        self.clock.now += 3600
        values, _ = preview(hass, [text_binding("t", "temperature")], Fetcher(error=OSError("down")))
        self.assertEqual("0,2 °C", values["t"])

    def test_several_displays_one_request(self):
        hass, fetcher = make_hass(), Fetcher()
        for _ in range(3):
            preview(hass, [text_binding("t", "temperature"), self.forecast("builtin:weather")], fetcher)
        self.assertEqual(1, len(fetcher.urls))

    def test_old_bindings_on_weather_entities_still_work_unchanged(self):
        entity = FakeState("rainy", temperature=7, temperature_unit="°C")
        values, _ = preview(make_hass({"weather.home": entity}), [text_binding("c", "weather", "weather.home")], Fetcher())
        self.assertEqual("Déšť", values["c"])


class WidgetSources(unittest.TestCase):
    def setUp(self):
        self.clock = Clock()
        patcher = mock.patch.object(ws, "time", fake_time(self.clock))
        patcher.start()
        self.addCleanup(patcher.stop)
        automation._WIDGET_LIST_CACHE.clear()
        from datetime import datetime, timedelta, timezone

        dt = types.SimpleNamespace(now=lambda: datetime(2026, 11, 24, 10, 45, tzinfo=timezone(timedelta(hours=1))))
        patcher = mock.patch.dict(sys.modules, {"homeassistant.util": types.SimpleNamespace(dt=dt), "homeassistant.util.dt": dt})
        patcher.start()
        self.addCleanup(patcher.stop)

    def widget(self, widget, entity, props=None):
        spec = automation.widget_specs.load_specs()[widget]
        # slots with a `link` inherit the entity of the main slot - the panel binds only the main one
        slots = {name: {"entityId": entity} for name, definition in spec["slots"].items() if not definition.get("link")}
        return {"id": "w", "type": "widget", "widget": widget, "props": props or {}, "slots": slots, "fallback": "{}"}

    def snapshot(self, hass, binding):
        values, _ = preview(hass, [binding], Fetcher())
        return json.loads(values["w"])

    def test_weather_now_with_the_builtin_source(self):
        snapshot = self.snapshot(make_hass(), self.widget("weather_now", "builtin:weather"))
        entry = snapshot["builtin:weather"]
        self.assertEqual("partlycloudy", entry["state"])
        self.assertEqual(0.2, entry["attributes"]["temperature"])
        svg = automation.widget_specs.render_element(
            {"widget": "weather_now", "props": {}, "bindings": {"cond": {"entityId": "builtin:weather"}}},
            {"w": 200, "h": 100, "pal": "bw", "lang": "cs", "states": snapshot},
        )
        self.assertIn("0,2", svg)

    def test_weather_now_with_an_unavailable_entity_falls_back(self):
        hass = make_hass({"weather.home": FakeState("unavailable")})
        snapshot = self.snapshot(hass, self.widget("weather_now", "weather.home"))
        self.assertEqual("partlycloudy", snapshot["weather.home"]["state"])
        self.assertEqual(67, snapshot["weather.home"]["attributes"]["humidity"])

    def test_weather_now_with_an_available_entity_is_untouched(self):
        hass = make_hass({"weather.home": FakeState("sunny", temperature=21.0)})
        fetcher = Fetcher()
        values, _ = preview(hass, [self.widget("weather_now", "weather.home")], fetcher)
        self.assertEqual("sunny", json.loads(values["w"])["weather.home"]["state"])
        self.assertEqual([], fetcher.urls)

    def test_forecast_widget_daily_and_hourly(self):
        for mode, count in (("daily", 5), ("hourly", 6)):
            binding = self.widget("forecast", "builtin:weather", {"mode": mode})
            snapshot = self.snapshot(make_hass(), binding)
            items = snapshot["builtin:weather"]["items"]
            self.assertGreaterEqual(len(items), 3, mode)
            self.assertTrue(all(item["cond"] for item in items))
        daily = self.snapshot(make_hass(), self.widget("forecast", "builtin:weather", {"mode": "daily"}))["builtin:weather"]["items"]
        self.assertEqual((1, 24, 11), (daily[0]["wd"], daily[0]["d"], daily[0]["mo"]))  # Tuesday 24 Nov
        self.assertEqual(2.1, daily[0]["temp"])
        hourly = self.snapshot(make_hass(), self.widget("forecast", "builtin:weather", {"mode": "hourly"}))["builtin:weather"]["items"]
        self.assertEqual(10, hourly[0]["h"])

    def test_forecast_widget_with_an_unavailable_entity(self):
        hass = make_hass({"weather.home": FakeState("unavailable")})
        snapshot = self.snapshot(hass, self.widget("forecast", "weather.home"))
        self.assertTrue(snapshot["weather.home"]["items"])

    def test_widget_without_data_draws_its_no_data_state(self):
        values, _ = preview(make_hass(), [self.widget("weather_now", "builtin:weather")], Fetcher(error=OSError("x")))
        self.assertNotIn("builtin:weather", json.loads(values["w"]))


class TriggerMode(unittest.TestCase):
    Manager = automation.EntityAutoUpdateManager

    def test_builtin_has_no_entity_to_watch(self):
        self.assertEqual(set(), automation._binding_sources({"type": "text", "entity_id": "builtin:weather"}))
        self.assertEqual(set(), automation._binding_sources({"type": "forecast", "entity_id": "builtin:weather"}))
        self.assertEqual(set(), automation._binding_sources({"type": "widget", "slots": {"cond": {"entityId": "builtin:weather"}}}))
        self.assertEqual({("weather.home", "")}, automation._binding_sources({"type": "text", "entity_id": "weather.home"}))

    def test_change_only_with_builtin_is_driven_by_time(self):
        config = {"refresh_trigger_mode": "change_only", "bindings": [{"type": "text", "entity_id": "builtin:weather"}]}
        self.assertEqual("both", self.Manager._effective_refresh_trigger_mode(config))
        self.assertEqual("change_only", self.Manager._refresh_trigger_mode(config))  # the stored setting is untouched

    def test_other_configs_keep_their_mode(self):
        for mode in ("both", "interval_only", "change_only"):
            config = {"refresh_trigger_mode": mode, "bindings": [{"type": "text", "entity_id": "weather.home"}]}
            self.assertEqual(mode, self.Manager._effective_refresh_trigger_mode(config))
        widget = {"refresh_trigger_mode": "change_only", "bindings": [{"type": "widget", "slots": {"a": {"entityId": "builtin:weather"}}}]}
        self.assertEqual("both", self.Manager._effective_refresh_trigger_mode(widget))
        self.assertEqual("interval_only", self.Manager._effective_refresh_trigger_mode({"refresh_trigger_mode": "interval_only", "bindings": widget["bindings"]}))

    def test_a_builtin_only_display_is_ticked_by_the_periodic_sweep(self):
        manager = self.Manager.__new__(self.Manager)
        scheduled = []
        manager._configs = {"AA": {"enabled": True, "refresh_trigger_mode": "change_only", "refresh_interval_seconds": 600,
                                    "bindings": [{"type": "text", "entity_id": "builtin:weather"}]}}
        manager._last_refresh_at = {}
        manager._next_scheduled_wall_time = {}
        manager._publish_diagnostic_state = lambda *a, **k: None
        manager._schedule_refresh = scheduled.append
        manager._sync_interval_timer = lambda address: None
        manager._handle_refresh_tick(None)
        self.assertEqual(["AA"], scheduled)


class WebsocketCommand(unittest.TestCase):
    def load(self):
        source = (COMPONENT / "ws_weather.py").read_text(encoding="utf-8")
        calls = {}

        class Api:
            @staticmethod
            def require_admin(function):
                function.admin = True
                return function

            @staticmethod
            def websocket_command(schema):
                def decorate(function):
                    function.schema = schema
                    return function
                return decorate

            @staticmethod
            def async_response(function):
                return function

        namespace = {"__name__": "ws_weather_test", "websocket_api": Api, "weather_source": ws, "Any": object, "HomeAssistant": object}
        body = source.split("@websocket_api.require_admin", 1)[1]
        exec(compile("@websocket_api.require_admin" + body, "ws_weather.py", "exec"), namespace)
        return namespace["websocket_weather_builtin"], calls

    def test_returns_current_daily_and_hourly(self):
        handler, _ = self.load()
        sent = []
        connection = types.SimpleNamespace(send_result=lambda msg_id, result: sent.append((msg_id, result)))
        with mock.patch.object(ws, "_async_fetch_json", Fetcher()), mock.patch.object(ws, "time", fake_time(Clock())):
            run(handler(make_hass(), connection, {"id": 7, "type": "dratek_eink/weather/builtin"}))
        msg_id, result = sent[0]
        self.assertEqual(7, msg_id)
        self.assertTrue(result["available"])
        self.assertFalse(result["stale"])
        self.assertEqual(7, len(result["daily"]))
        self.assertEqual(48, len(result["hourly"]))
        self.assertEqual("partlycloudy", result["current"]["condition"])
        json.dumps(result)

    def test_no_data_is_an_answer_not_an_error(self):
        handler, _ = self.load()
        sent = []
        connection = types.SimpleNamespace(send_result=lambda msg_id, result: sent.append(result), send_error=lambda *a: sent.append("error"))
        with mock.patch.object(ws, "_async_fetch_json", Fetcher(error=OSError("x"))), mock.patch.object(ws, "time", fake_time(Clock())):
            run(handler(make_hass(), connection, {"id": 1}))
        self.assertEqual([{"available": False}], sent)

    def test_is_admin_only_and_registered(self):
        handler, _ = self.load()
        self.assertTrue(handler.admin)
        self.assertEqual("dratek_eink/weather/builtin", handler.schema["type"])
        self.assertIn("websocket_weather_builtin", (COMPONENT / "websocket.py").read_text(encoding="utf-8"))


class PanelContract(unittest.TestCase):
    """The panel half (frontend/panel/panel-weather-builtin.mixin.js) must speak the backend's names."""

    def test_ids_and_command_match(self):
        mixin = (COMPONENT / "frontend" / "panel" / "panel-weather-builtin.mixin.js").read_text(encoding="utf-8")
        self.assertIn(f'BUILTIN_WEATHER_ID = "{ws.BUILTIN_ID}"', mixin)
        self.assertIn('"dratek_eink/weather/builtin"', mixin)
        devices = (COMPONENT / "frontend" / "panel" / "panel-devices.mixin.js").read_text(encoding="utf-8")
        self.assertIn(f'"{ws.BUILTIN_ID}"', devices)
        self.assertIn("_automationRefreshSettings", devices)

    def test_condition_labels_match_the_backend_table(self):
        devices = (COMPONENT / "frontend" / "panel" / "panel-devices.mixin.js").read_text(encoding="utf-8")
        for condition, label in automation._WEATHER_CONDITION_LABELS_CS.items():
            self.assertIn(f'{label}', devices, condition)


if __name__ == "__main__":
    unittest.main()
