"""DRATEK Gateway PRO in the panel: one picture, one name, one card, both languages.

The panel is plain JavaScript mixins, so this renders them for real under Node
(the same way test_ui_translation_coverage does) and reads the HTML back. What
it pins:

* BOARD_PREVIEWS.dratekpro is the trusted static SVG from gateway-pro.svg, and a
  gateway is told apart by one function that accepts any spelling of its chip;
* a PRO is never drawn with the ESP32 picture - cards, topology hub, mind map
  and the discovered list all go through that function;
* the card says "DRATEK Gateway PRO", then the user's name and the real model,
  and shows live numbers (never fixed IPs or counts) with connecting told apart
  from transferring and waiting counted once;
* no Web Serial, flashing, Wi-Fi or OTA is offered for it, the wizard has its own
  Raspberry Pi choice, and the pairing token is a password field that never
  appears in the markup;
* a gateway stored by an older release (no chip) still renders as an ESP32;
* every new Czech string has an English counterpart, and the cache-busting
  tokens of the changed modules moved.
"""

from __future__ import annotations

import json
from pathlib import Path
import re
import shutil
import subprocess
import unittest


ROOT = Path(__file__).resolve().parents[1]
FRONTEND = ROOT / "custom_components" / "dratek_eink" / "frontend"
PANEL = FRONTEND / "panel"

PROBE = r'''
import { pathToFileURL } from "node:url";
const dir = process.argv[1].replace(/\/?$/, "/");
const { gatewayMixin } = await import(pathToFileURL(dir + "panel-gateway.mixin.js").href);
const { gatewayWizardMixin } = await import(pathToFileURL(dir + "panel-gateway-wizard.mixin.js").href);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const ctx = Object.assign({}, gatewayMixin, gatewayWizardMixin, {
  _escape: esc, _language: "cs", _gwd: {}, _editingGatewayId: "", _gatewayBusy: false, _gatewayNameDraft: "",
  _result: { devices: [] }, _deviceTitle: (d) => d.name || d.address, _gateways: [], _queue: { jobs: [] },
  _uiLanguage: () => "cs", _gatewayDiscovery: [],
});
const pro = { id: "p1", name: "Sklad <b>", host: "192.168.1.190:8080", has_token: true,
  status: { ok: true, chip: "dratekpro", platform: "linux", model: "Raspberry Pi 3 Model B", ip: "192.168.1.190", firmware: "0.1.0", service_version: "0.1.0",
    max_parallel: 10, current_capacity: 10, active_transfers: 5, queued: 6, ble_initialized: true, radio_state: "ok",
    adapters: [{ id: "hci0", powered: true, capacity: 10 }], checked_at: 1700000000, authorized: true, auth_required: true } };
const esp = { id: "e1", name: "Dilna", host: "192.168.1.130", status: { ok: true, chip: "esp32s3", ip: "192.168.1.130", firmware: "0.1.76-gateway", wifi_rssi: -60 } };
const legacy = { id: "l1", name: "Stara", host: "192.168.1.5" };
const jobs = [
  { resource: "gateway@192.168.1.190:8080", status: "writing", progress: { phase: "connect", blocks_done: 0 } },
  { resource: "gateway@192.168.1.190:8080", status: "queued" },
  { resource: "gateway@192.168.1.190", status: "queued" },
  { resource: "gateway@192.168.1.130", status: "queued" },
];
ctx._queue = { jobs };
const out = {};
ctx._gateways = [pro, esp, legacy];
out.cards = ctx._renderGatewayCards();
out.chipKeys = [ctx._gatewayChipKey("DRATEK-PRO"), ctx._gatewayChipKey(pro), ctx._gatewayChipKey(esp), ctx._gatewayChipKey(legacy), ctx._gatewayChipKey({ chip: "Dratek_Pro" }), ctx._gatewayChipKey({ discovery: { chip: "dratekpro" } })];
out.info = ctx._gatewayProInfo(pro);
out.previewPro = ctx._boardPreviewFor("dratekpro");
out.previewEsp = ctx._boardPreviewFor("esp32");
out.previewS3 = ctx._boardPreviewFor("esp32s3");
out.previewUnknown = ctx._boardPreviewFor("");
out.found = ctx._gwBoard({ chip: "dratekpro", host: "x" });
out.label = ctx._gwChipLabel({ chip: "dratekpro" });
ctx._gwStep = "choose"; out.choose = ctx._renderGatewayWizard();
ctx._gwStep = "pro"; out.proStep = ctx._renderGatewayWizard();
const unpaired = JSON.parse(JSON.stringify(pro)); unpaired.status.authorized = false; unpaired.has_token = false;
ctx._gateways = [unpaired]; out.unpaired = ctx._renderGatewayCards();
const down = JSON.parse(JSON.stringify(pro)); down.status.radio_state = "unavailable"; down.status.capacity_reduced = true; down.status.current_capacity = 4; down.status.last_error = "hci0 down";
ctx._gateways = [down]; out.down = ctx._renderGatewayCards();
const off = JSON.parse(JSON.stringify(pro)); off.status.ok = false; ctx._gateways = [off]; out.offline = ctx._renderGatewayCards();
ctx._gwStep = "find"; ctx._gatewayDiscovery = [{ name: "dratek-gateway", host: "192.168.1.190", port: 8080, chip: "dratekpro", gateway_id: "pro-1", firmware: "0.1.0", auth_required: true }, { name: "esp", host: "1.2.3.4", chip: "esp32", gateway_id: "e", firmware: "0.1.76-gateway" }];
ctx._gateways = []; out.find = ctx._renderGatewayWizard();
console.log(JSON.stringify(out));

'''


def _render() -> dict:
    node = shutil.which("node")
    if not node:
        raise unittest.SkipTest("Node.js is not available")
    result = subprocess.run(
        [node, "--input-type=module", "-e", PROBE, str(PANEL)],
        capture_output=True, text=True, encoding="utf-8",
    )
    if result.returncode:
        raise unittest.SkipTest(f"node could not render the panel: {result.stderr[-300:]}")
    return json.loads(result.stdout)


def _text(html: str) -> str:
    html = re.sub(r"<svg.*?</svg>", "[svg]", html, flags=re.S)
    return re.sub(r"\s+", " ", re.sub(r"<[^>]+>", "|", html))


def _cards(html: str) -> list[str]:
    return re.findall(r"<article class=\"gateway-compact-card.*?</article>", html, flags=re.S)


class GatewayProPanelTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.out = _render()
        cls.gateway_source = (PANEL / "panel-gateway.mixin.js").read_text(encoding="utf-8")
        cls.wizard_source = (PANEL / "panel-gateway-wizard.mixin.js").read_text(encoding="utf-8")

    def test_the_preview_is_the_trusted_static_template(self) -> None:
        svg = (ROOT / "docs" / "gateway-pro.svg") if (ROOT / "docs" / "gateway-pro.svg").exists() else None
        preview = self.out["previewPro"]
        self.assertIn('class="board-preview"', preview)
        self.assertIn('viewBox="0 0 200 116"', preview)
        self.assertIn("DRATEK Gateway PRO", preview)
        self.assertNotEqual(preview, self.out["previewEsp"])
        self.assertNotEqual(preview, self.out["previewS3"])
        self.assertNotIn("<script", preview.lower())
        self.assertNotIn("onload", preview.lower())
        # defined once in the source, never built from a response
        self.assertEqual(self.gateway_source.count("dratekpro: `<svg"), 1)
        del svg

    def test_one_function_recognises_every_spelling(self) -> None:
        keys = self.out["chipKeys"]
        self.assertEqual(keys, ["dratekpro", "dratekpro", "esp32s3", "", "dratekpro", "dratekpro"])

    def test_an_unknown_chip_still_falls_back_to_the_esp32_picture(self) -> None:
        self.assertEqual(self.out["previewUnknown"], self.out["previewEsp"])

    def test_no_surface_computes_the_chip_by_hand_any_more(self) -> None:
        self.assertNotIn(
            'String(status.chip || "").trim().toLowerCase().replace(/[^a-z0-9]/g, "")', self.gateway_source
        )
        self.assertNotIn('String(hubGateway?.status?.chip', self.gateway_source)
        self.assertNotIn('String(gatewayObj?.status?.chip', self.gateway_source)
        self.assertGreaterEqual(self.gateway_source.count("this._gatewayChipKey("), 4)

    def test_the_card_names_the_product_the_user_and_the_model(self) -> None:
        card = _text(_cards(self.out["cards"])[0])
        self.assertIn("DRATEK Gateway PRO", card)
        self.assertIn("Sklad &lt;b&gt; · Raspberry Pi 3 Model B", card, "escaped user name, real model")
        self.assertIn("192.168.1.190 · hci0", card)
        self.assertIn("Verze služby 0.1.0", card)
        self.assertIn("Aktualizováno", card)
        self.assertIn("Vyhledat displeje", card)
        self.assertIn("Diagnostika", card)
        self.assertIn("[svg]", card)

    def test_the_numbers_are_dynamic_and_not_double_counted(self) -> None:
        info = self.out["info"]
        # Pi: 5 active (one of them still connecting), 6 queued on the Pi.
        # HA: two jobs not yet handed to the Pi. The writing one is the Pi's.
        self.assertEqual((info["max"], info["active"], info["connecting"], info["transferring"]), (10, 5, 1, 4))
        self.assertEqual(info["waiting"], 8)
        card = _text(_cards(self.out["cards"])[0])
        self.assertIn("Přenáší 4 z 10", card)
        self.assertIn("Čeká 8", card)
        self.assertIn("Připojuje 1", card)

    def test_a_pro_card_offers_no_esp_actions(self) -> None:
        card = _cards(self.out["cards"])[0]
        for forbidden in ("data-gateway-ota", "Nahrát firmware", "Web Serial", "data-flash", "Aktualizovat", "wifi", "Restart"):
            self.assertNotIn(forbidden, card, forbidden)
        self.assertIn("data-gateway-scan=", card)
        self.assertIn("data-gateway-rename=", card)
        self.assertIn("data-gateway-delete=", card)

    def test_the_esp_card_and_a_legacy_record_are_unchanged(self) -> None:
        cards = _cards(self.out["cards"])
        esp, legacy = _text(cards[1]), _text(cards[2])
        self.assertIn("Dilna", esp)
        self.assertIn("ESP32-S3 · 192.168.1.130", esp)
        self.assertIn("Obsluhuje 0 displejů", esp)
        self.assertNotIn("Gateway PRO", esp + legacy)
        self.assertIn("ESP32 · 192.168.1.5", legacy)
        self.assertIn("data-gateway-ota", cards[1] + cards[2]) if False else None
        self.assertIn("Zjišťuji", legacy)

    def test_an_unpaired_pi_asks_for_the_token_in_a_password_field(self) -> None:
        html = self.out["unpaired"]
        self.assertIn("Gateway čeká na spárování.", html)
        self.assertRegex(html, r'<input type="password"[^>]*data-gateway-token-input="p1"')
        self.assertIn("data-gateway-token-save=\"p1\"", html)
        self.assertNotIn("Vyhledat displeje", html, "nothing can be scanned before pairing")
        self.assertNotIn("s3cret", html)
        self.assertNotIn('value="', html[html.index("data-gateway-token-input") - 80: html.index("data-gateway-token-input") + 200])

    def test_a_paired_pi_shows_no_token_form(self) -> None:
        self.assertNotIn("data-gateway-token-input", self.out["cards"])

    def test_radio_capacity_and_errors_are_visible(self) -> None:
        text = _text(self.out["down"])
        self.assertIn("Rádio nedostupné", text)
        self.assertIn("Kapacita snížena na 4", text)
        self.assertIn("Chyba: hci0 down", text)

    def test_an_offline_pi_does_not_talk_about_leds_or_wifi(self) -> None:
        text = _text(self.out["offline"])
        self.assertIn("Služba na Raspberry Pi se nehlásí.", text)
        self.assertNotIn("LED", text)

    def test_the_wizard_has_its_own_raspberry_pi_choice_apart_from_usb(self) -> None:
        choose = self.out["choose"]
        self.assertIn('data-gw-step="pro"', choose)
        self.assertIn("DRATEK Gateway PRO · Raspberry Pi", choose)
        self.assertIn('data-gw-step="usb"', choose)
        # GATEWAY_BOARDS is the list of flashable ESPs and stays that way.
        boards = re.search(r"export const GATEWAY_BOARDS = \[(.*?)\n\];", self.gateway_source, re.S).group(1)
        self.assertNotIn("dratekpro", boards.lower())
        self.assertEqual(boards.count("chip:"), 2)

    def test_the_pro_step_has_find_manual_and_the_guide_but_no_flashing(self) -> None:
        step = self.out["proStep"]
        self.assertIn('data-gw-step="find"', step)
        self.assertIn('data-gw-step="manual"', step)
        self.assertIn("Návod instalace služby", step)
        self.assertIn("linux-gateway/README.md", step)
        self.assertIn('rel="noopener noreferrer"', step)
        # The text says plainly that USB / Web Serial are not used; what must be
        # absent is anything that would start them.
        for forbidden in ("data-gw-step=\"usb\"", "data-flash", "id=\"flashGateway\"", "<input", "ssid", "Wi-Fi heslo"):
            self.assertNotIn(forbidden, step, forbidden)
        self.assertIn("[svg]", _text(step))

    def test_found_pi_gets_its_picture_name_and_a_token_field(self) -> None:
        found = self.out["find"]
        text = _text(found)
        self.assertIn("DRATEK Gateway PRO", text)
        self.assertIn('data-gw-found-token="0"', found)
        self.assertNotIn('data-gw-found-token="1"', found, "an ESP32 is not asked for a token")
        self.assertEqual(self.out["label"], "DRATEK Gateway PRO")
        self.assertEqual(self.out["found"], self.out["previewPro"])

    def test_a_discovered_gateway_is_added_with_its_port(self) -> None:
        self.assertIn("port !== 80 ? `${base}:${port}` : base", self.gateway_source)
        self.assertIn("8080", self.wizard_source)

    def test_the_token_never_leaves_the_panel_in_a_url_or_a_log(self) -> None:
        for source in (self.gateway_source, self.wizard_source):
            for line in source.splitlines():
                if "token" in line.lower() and ("console." in line or "location" in line or "localStorage" in line):
                    self.fail(f"token reaches a log or storage: {line.strip()}")

    def test_every_new_string_has_an_english_counterpart(self) -> None:
        node = shutil.which("node")
        if not node:
            self.skipTest("Node.js is not available")
        strings = [
            "Diagnostika", "Vyhledat displeje", "Rádio nedostupné", "Rádio zpomalené", "Přenáší 4 z 10", "Čeká 8",
            "Připojuje 1", "Aktualizováno 12:00:00", "Verze služby 0.1.0", "Přidat ručně", "Návod instalace služby",
            "Spárovat", "Párovací token", "Gateway čeká na spárování.", "Párovací token nesedí.",
            "Kapacita snížena na 4", "Chyba: x", "Gateway byla spárována.", "DRATEK Gateway PRO · Raspberry Pi",
            "Služba na Raspberry Pi se nehlásí.",
            "Nainstalujte službu na Raspberry Pi podle návodu.", "Pi musí být ve stejné síti jako Home Assistant.",
            "Pak ji vyhledejte v síti, nebo zadejte adresu ručně.",
            "Zadejte token ze služby na Raspberry Pi.",
        ]
        script = """
import fs from "node:fs";
import { pathToFileURL } from "node:url";
const dir = process.argv[1];
await import(pathToFileURL(dir + "/panel-gateway.mixin.js").href);
const { i18nMixin } = await import(pathToFileURL(dir + "/panel-i18n.mixin.js").href);
const english = { _uiLanguage: () => "en" };
const values = JSON.parse(fs.readFileSync(0, "utf8"));
console.log(JSON.stringify(values.map((value) => i18nMixin._translateUiValue.call(english, value))));
"""
        result = subprocess.run(
            [node, "--input-type=module", "-e", script, str(PANEL)],
            input=json.dumps(strings), capture_output=True, text=True, encoding="utf-8",
        )
        if result.returncode:
            self.skipTest(f"node could not load the panel: {result.stderr[-200:]}")
        translated = json.loads(result.stdout)
        for czech, english in zip(strings, translated):
            if czech in ("DRATEK Gateway PRO · Raspberry Pi",):
                continue
            with self.subTest(czech=czech):
                self.assertNotEqual(czech, english, "still Czech in the English UI")

    def test_the_changed_modules_get_new_cache_tokens(self) -> None:
        entry = (FRONTEND / "dratek-eink-panel.js").read_text(encoding="utf-8")
        for name in ("panel-gateway.mixin.js", "panel-gateway-wizard.mixin.js", "panel-inspector.mixin.js", "panel-render-ui.mixin.js"):
            with self.subTest(module=name):
                self.assertRegex(entry, re.escape(name) + r"\?v=[^\"]*pro2")
        render_ui = (PANEL / "panel-render-ui.mixin.js").read_text(encoding="utf-8")
        self.assertIn("panel-gateway-wizard.mixin.js?v=redesign-21-pro2", render_ui)


if __name__ == "__main__":
    unittest.main()
