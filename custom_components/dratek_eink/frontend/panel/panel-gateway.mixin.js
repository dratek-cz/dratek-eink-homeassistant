import { batteryChip, signalChip, batteryState, signalState, batteryIcon, signalIcon } from "./panel-status-icons.js?v=redesign-22";
import { CURRENT_GATEWAY_FIRMWARES } from "./panel-constants.js?v=1.1.1-beta.1";
import { registerRedesignStrings } from "./panel-i18n-redesign.js?v=redesign-22-cp1";

// Klíč čipu, pod kterým se hlásí DRATEK Gateway PRO (Raspberry Pi). Stejný jako
// PRO_CHIP v routing.py. Není v GATEWAY_BOARDS: PRO se neflashuje přes USB.
export const PRO_CHIP = "dratekpro";

// Desky, na které umíme nahrát gateway firmware. Klíč `chip` musí sedět
// s FLASH_PROFILES v gateway.py, jinak backend flash odmítne.
// Musí sedět s LOCAL_ROUTE_ID v const.py - pod tímhle klíčem se ukládá zamčení
// displeje na Bluetooth adaptér Home Assistantu místo na gateway.
export const LOCAL_ROUTE_ID = "local";

export const GATEWAY_BOARDS = [
  {
    chip: "esp32",
    name: "ESP32",
    subtitle: "Vývojová deska 2,4GHz Wi-Fi + Bluetooth s anténou",
    specs: "Classic WROOM • 2.4GHz Wi-Fi • BLE 4.2",
    icon: "mdi:chip",
    firmware: "Firmware pro ESP32 / WROOM",
  },
  {
    chip: "esp32s3",
    name: "ESP32-S3",
    subtitle: "Vývojový modul Wi-Fi a BLE 5.0, s pinovou lištou v balení",
    specs: "16MB Flash • Dual-Core 240MHz • BLE 5.0",
    icon: "mdi:memory",
    firmware: "Firmware pro ESP32-S3",
  },
];

// Náhledy desek jsou kreslené inline v SVG, ne fotky. HA panel běží pod přísným
// CSP a obrázek z dratek.cz by se nenačetl; inline SVG je součást bundlu, takže
// funguje i bez internetu a ostře na jakémkoliv zvětšení.
const BOARD_PREVIEWS = {
  esp32: `<svg class="board-preview" viewBox="0 0 200 116" role="img" aria-label="Vývojová deska ESP32">
    <rect x="4" y="10" width="192" height="96" rx="6" fill="#141414"/>
    <g fill="#c9a227">${Array.from({ length: 15 }, (_, i) => `<rect x="${22 + i * 11}" y="12" width="7" height="7" rx="1.5"/><rect x="${22 + i * 11}" y="97" width="7" height="7" rx="1.5"/>`).join("")}</g>
    <rect x="2" y="47" width="18" height="22" rx="3" fill="#b9bec4"/>
    <rect x="6" y="52" width="10" height="12" rx="2" fill="#6b7178"/>
    <circle cx="26" cy="34" r="7" fill="#2b2b2b" stroke="#5c6167" stroke-width="1.5"/>
    <circle cx="26" cy="82" r="7" fill="#2b2b2b" stroke="#5c6167" stroke-width="1.5"/>
    <rect x="104" y="26" width="82" height="64" rx="4" fill="#d5d9dd" stroke="#8f959b"/>
    <text x="145" y="63" text-anchor="middle" font-size="15" font-weight="700" fill="#3b4045" font-family="Arial,sans-serif">ESP-32</text>
    <g fill="#3d4248">${Array.from({ length: 9 }, (_, i) => `<rect x="${96}" y="${28 + i * 7}" width="6" height="4" rx="1"/>`).join("")}</g>
  </svg>`,
  // S3 je otočený o 90° doleva: kreslí se na výšku (116x200) a celá skupina se
  // překlopí do šířky, takže USB-C konektory míří doleva. Popisek modulu se
  // otáčí zpět, aby zůstal čitelný.
  esp32s3: `<svg class="board-preview" viewBox="0 0 200 116" role="img" aria-label="Vývojový modul ESP32-S3">
    <g transform="translate(0 116) rotate(-90)">
      <rect x="18" y="4" width="80" height="192" rx="6" fill="#141414"/>
      <g fill="#c9a227">${Array.from({ length: 21 }, (_, i) => `<rect x="20" y="${10 + i * 8.6}" width="7" height="6" rx="1.5"/><rect x="89" y="${10 + i * 8.6}" width="7" height="6" rx="1.5"/>`).join("")}</g>
      <rect x="33" y="1" width="22" height="16" rx="5" fill="#b9bec4"/>
      <rect x="61" y="1" width="22" height="16" rx="5" fill="#b9bec4"/>
      <rect x="42" y="34" width="32" height="20" rx="3" fill="#2f2f2f" stroke="#4d5258"/>
      <rect x="66" y="60" width="22" height="22" rx="3" fill="#e8e8e8" stroke="#9aa0a6"/>
      <circle cx="44" cy="82" r="8" fill="#2b2b2b" stroke="#5c6167" stroke-width="1.5"/>
      <circle cx="44" cy="104" r="8" fill="#2b2b2b" stroke="#5c6167" stroke-width="1.5"/>
      <rect x="28" y="126" width="60" height="62" rx="4" fill="#d5d9dd" stroke="#8f959b"/>
      <text x="58" y="161" text-anchor="middle" font-size="11" font-weight="700" fill="#3b4045" font-family="Arial,sans-serif" transform="rotate(90 58 157)">ESP32-S3</text>
    </g>
  </svg>`,
  // DRATEK Gateway PRO: statická důvěryhodná šablona z gateway-pro.svg. Nikdy se
  // nebere z odpovědi gatewaye.
  dratekpro: `<svg xmlns="http://www.w3.org/2000/svg" class="board-preview" viewBox="0 0 200 116" role="img" aria-label="DRATEK Gateway PRO na Raspberry Pi 3">
 <rect x="17" y="9" width="161" height="99" rx="8" fill="#132f2b" opacity=".18"/>
 <rect x="17" y="6" width="161" height="99" rx="8" fill="#197757" stroke="#11513c"/>
 <g stroke="#70b58e" stroke-width=".8" fill="none"><path d="M37 24v11l15 15v20l16 16h37l9-9h37M45 24v10l13 13v20l13 13h31l11-11h38M128 25v14l-10 10v12h34M132 25v14l-8 9v9h28M30 43v18l15 15v19"/></g>
 <g fill="#18312d" stroke="#dfc889" stroke-width="2"><circle cx="25" cy="14" r="3.3"/><circle cx="25" cy="97" r="3.3"/><circle cx="134" cy="14" r="3.3"/><circle cx="134" cy="97" r="3.3"/></g>
 <rect x="32" y="9" width="96" height="13" rx="1" fill="#18252b"/>
 <path d="M34 13h94M34 18h94" stroke="#edc667" stroke-width="2.6" stroke-dasharray="2.3 2.4"/>
 <g fill="#202c33" stroke="#9ba99d"><rect x="65" y="32" width="36" height="36" rx="2"/><rect x="34" y="36" width="16" height="20"/><rect x="116" y="36" width="16" height="17"/></g>
 <g fill="#d2dce0" stroke="#63737d"><rect x="149" y="9" width="35" height="26" rx="2"/><rect x="149" y="40" width="35" height="26" rx="2"/><rect x="144" y="72" width="40" height="29" rx="2"/><rect x="29" y="94" width="17" height="13"/><rect x="59" y="89" width="31" height="18"/><rect x="13" y="59" width="13" height="21"/></g>
 <path d="M179 11v22m0 9v22m0 10v25" stroke="#82929e" stroke-width="4"/>
 <g font-family="Arial,sans-serif" text-anchor="middle" fill="white" font-weight="700"><text x="83" y="54" font-size="12">PRO</text><text x="87" y="82" font-size="9" letter-spacing="1">DRATEK</text></g>
 <circle cx="25" cy="27" r="2" fill="#d4fc65"/><circle cx="25" cy="33" r="2" fill="#ff976b"/>
</svg>`,
};

// Pojistka proti zaseknuté gatewayi (gateway_watchdog.py). Klíčem je česká věta,
// stejně jako v panel-i18n-lock.js; `{name}` se doplní po překladu.
const WATCHDOG_EN = {
  "Zaseknutá": "Seized up",
  "Restartuje se": "Restarting",
  "Gateway se zasekla.": "The gateway has seized up.",
  "Po síti odpovídá, ale hledání přes Bluetooth skončí hned a nenajde nic.": "It answers on the network, but its Bluetooth scan ends at once and finds nothing.",
  "Integrace ji restartuje sama.": "The integration restarts it by itself.",
  "Automatický restart je vypnutý. Klikněte na Restartovat.": "Automatic restart is off. Click Restart.",
  "Automatický restart: zapnutý": "Automatic restart: on",
  "Automatický restart: vypnutý": "Automatic restart: off",
  "Gateway se zřejmě zasekla.": "The gateway seems to have seized up.",
  "Už {minutes} minut se přes ni nepodařil žádný zápis na displeje.": "No write to a display has succeeded through it for {minutes} minutes.",
  "Zápisy na displeje přes ni selhávají.": "Writes to displays through it are failing.",
  "Ani po restartu se na displeje nedaří zapsat. Automaticky už se restartovat nebude. Zkontrolujte displeje a vytáhněte gateway na 10 sekund ze zásuvky.": "Writing still fails after the restart. It will not be restarted automatically again. Check the displays and unplug the gateway for 10 seconds.",
  "Restart nepomohl. Vytáhněte ji na 10 sekund ze zásuvky a zapojte zpět. Automaticky už se restartovat nebude, dokud nezačne fungovat.": "The restart did not help. Unplug it for 10 seconds and plug it back in. It will not be restarted automatically again until it works.",
  "Podezřelá": "Suspect",
  "Podezření na zaseknutí.": "It may have seized up.",
  "Zápis na displej se už {minutes} minut nedaří. Zkontrolujte jeho baterii a vzdálenost. Pokud je v pořádku, klikněte na Restartovat.": "Writing to a display has been failing for {minutes} minutes. Check its battery and distance. If it is fine, click Restart.",
  "Neslyší přes Bluetooth vůbec nic. Pokud jsou displeje v dosahu, klikněte na Restartovat.": "It hears nothing at all over Bluetooth. If the displays are in range, click Restart.",
  "Gateway byla restartována.": "The gateway was restarted.",
  "Že to pomohlo, potvrdí až první úspěšný zápis na displej.": "Only the first successful write to a display will confirm that it helped.",
  "Preventivní restart": "Preventive restart",
  "Vypnuto": "Off",
  "Po {days} dnech běhu": "After {days} days of uptime",
  "Mezi 2. a 5. hodinou ranní, když se nic neodesílá. Počítá se do limitu automatických restartů a funguje i bez automatického restartu po zaseknutí.": "Between 2 and 5 a.m., when nothing is being sent. It counts towards the automatic restart limit and works even without restart on seizing up.",
  "zápisy na displeje selhávaly": "writes to displays were failing",
  "preventivní": "preventive",
  "čeká se na první zápis": "waiting for the first write",
  "neověřeno": "not verified",
  "zápisy na displeje dál selhávají": "writes to displays still fail",
  "neplatný počet dní": "invalid number of days",
  "Limit automatických restartů je vyčerpaný. Vytáhněte ji na 10 sekund ze zásuvky.": "The automatic restart limit is used up. Unplug it for 10 seconds.",
  "Bezpečný restart na dálku teď není možný. Vytáhněte ji na 10 sekund ze zásuvky.": "A safe remote restart is not possible right now. Unplug it for 10 seconds.",
  "Gateway se restartuje.": "The gateway is restarting.",
  "Zabere to asi minutu, pak se ověří, že hledání zase funguje.": "It takes about a minute, then the scan is checked again.",
  "Zásuvka zůstala vypnutá.": "The switch stayed off.",
  "Zapněte ručně {entity}. Integrace to zkouší dál.": "Turn {entity} on by hand. The integration keeps trying.",
  "Restart a pojistka proti zaseknutí": "Restart and stall protection",
  "Restartovat": "Restart",
  "Restartovat gateway {name}": "Restart gateway {name}",
  "Restartovat gateway {name}? Asi minutu nepůjde posílat na displeje.": "Restart gateway {name}? Sending to displays will not work for about a minute.",
  "Restartovat automaticky, když se zasekne": "Restart automatically when it seizes up",
  "Nejvýš 1× za 6 hodin a 3× za den. Když restart nepomůže, neopakuje se. Nikdy během odesílání ani aktualizace.": "At most once in 6 hours and 3 times a day. A restart that did not help is not repeated. Never during a transfer or an update.",
  "Restart po síti je ověřený jen pro firmware 0.1.76. U této verze pomůže jen zásuvka.": "Restarting over the network is verified for firmware 0.1.76 only. With this version only a smart plug helps.",
  "Zásuvka pro tvrdý restart (volitelné)": "Smart plug for a hard restart (optional)",
  "Žádná": "None",
  "Vyberte jen zásuvku, ve které je pouze tato gateway. Když restart po síti nejde nebo nepomůže, integrace ji na 10 sekund vypne a zapne. Vypnutou zásuvku sama nezapíná.": "Pick only a switch that powers this gateway and nothing else. When a network restart is impossible or does not help, the integration turns it off for 10 seconds and on again. It never turns on a switch that you switched off.",
  "Zásuvka teď není zapnutá, takže ji integrace nepoužije.": "The switch is not on right now, so the integration will not use it.",
  "Používat zásuvku {entity} pro restart gatewaye {name}? Integrace ji při zaseknutí vypne na 10 sekund. Nesmí na ní být nic jiného.": "Use {entity} to restart gateway {name}? The integration will switch it off for 10 seconds when the gateway seizes up. Nothing else may be powered by it.",
  "Poslední restart": "Last restart",
  "Zatím žádný.": "None yet.",
  "automaticky": "automatic",
  "ručně": "manual",
  "zaseknutý Bluetooth sken": "stalled Bluetooth scan",
  "gateway neodpovídala": "gateway did not answer",
  "po síti": "over the network",
  "zásuvkou": "by smart plug",
  "po síti a pak zásuvkou": "over the network, then by smart plug",
  "pomohl": "it helped",
  "nepomohl": "it did not help",
  "probíhá": "in progress",
  "přerušen": "interrupted",
  "Další automatický restart nejdřív {time}.": "Next automatic restart no earlier than {time}.",
  "Restart neproběhl: {reason}": "No restart: {reason}",
  "Nastavení se neuložilo: {reason}": "The setting was not saved: {reason}",
  "restart už probíhá": "a restart is already running",
  "počkejte minutu od posledního restartu": "wait a minute after the last restart",
  "probíhá aktualizace firmwaru": "a firmware update is running",
  "probíhá odesílání na displej": "a transfer to a display is running",
  "gateway je právě zaneprázdněná": "the gateway is busy right now",
  "tato verze firmwaru nemá ověřený restart po síti": "this firmware has no verified network restart",
  "gateway neodpovídá a nemá vybranou zapnutou zásuvku": "the gateway does not answer and has no switched-on smart plug selected",
  "gateway neodpovídá": "the gateway does not answer",
  "gateway nebyla nalezena": "the gateway was not found",
  "vyberte entitu typu switch": "pick a switch entity",
  "tato entita v Home Assistantu neexistuje": "this entity does not exist in Home Assistant",
  "zásuvku už používá jiná gateway": "another gateway already uses this switch",
  "gateway nevrátila úplné síťové nastavení, proto se nic neposlalo": "the gateway did not return its complete network settings, so nothing was sent",
  "na adrese odpovídá jiné zařízení": "a different device answers on this address",
  "gateway má málo paměti": "the gateway is low on memory",
  "gateway restart odmítla": "the gateway rejected the restart",
  "gateway se po restartu neozvala": "the gateway did not come back after the restart",
  "gateway se nerestartovala": "the gateway did not restart",
  "po restartu hlásí jiné síťové nastavení, zkontrolujte ji": "it reports different network settings after the restart, check it",
  "hledání po restartu dál nefunguje": "the scan still does not work after the restart",
  "po restartu se nepodařilo ověřit hledání": "the scan could not be checked after the restart",
  "zásuvka není dostupná nebo je vypnutá": "the switch is unavailable or off",
  "zásuvku se nepodařilo ovládnout": "the switch could not be controlled",
  "zásuvka gateway nenapájí": "this switch does not power the gateway",
  "počkejte na restart Home Assistantu": "wait for Home Assistant to be restarted",
  "chyba {code}": "error {code}",
};

const WATCHDOG_ERRORS = {
  already_running: "restart už probíhá",
  too_soon: "počkejte minutu od posledního restartu",
  ota_running: "probíhá aktualizace firmwaru",
  transfer_running: "probíhá odesílání na displej",
  gateway_busy: "gateway je právě zaneprázdněná",
  scan_unavailable: "gateway je právě zaneprázdněná",
  unverified_firmware: "tato verze firmwaru nemá ověřený restart po síti",
  unreachable_no_plug: "gateway neodpovídá a nemá vybranou zapnutou zásuvku",
  unreachable: "gateway neodpovídá",
  not_found: "gateway nebyla nalezena",
  invalid_entity: "vyberte entitu typu switch",
  unknown_entity: "tato entita v Home Assistantu neexistuje",
  entity_in_use: "zásuvku už používá jiná gateway",
  config_incomplete: "gateway nevrátila úplné síťové nastavení, proto se nic neposlalo",
  config_mismatch: "gateway nevrátila úplné síťové nastavení, proto se nic neposlalo",
  config_unreadable: "gateway nevrátila úplné síťové nastavení, proto se nic neposlalo",
  config_unstable: "gateway nevrátila úplné síťové nastavení, proto se nic neposlalo",
  status_invalid: "gateway neodpovídá",
  identity_mismatch: "na adrese odpovídá jiné zařízení",
  low_memory: "gateway má málo paměti",
  post_rejected: "gateway restart odmítla",
  not_back: "gateway se po restartu neozvala",
  not_restarted: "gateway se nerestartovala",
  config_changed: "po restartu hlásí jiné síťové nastavení, zkontrolujte ji",
  scan_still_fast: "hledání po restartu dál nefunguje",
  verify_failed: "po restartu se nepodařilo ověřit hledání",
  plug_unavailable: "zásuvka není dostupná nebo je vypnutá",
  plug_not_restored: "zásuvku se nepodařilo ovládnout",
  plug_switch_off_failed: "zásuvku se nepodařilo ovládnout",
  plug_no_effect: "zásuvka gateway nenapájí",
  unknown_command: "počkejte na restart Home Assistantu",
  writes_still_fail: "zápisy na displeje dál selhávají",
  invalid_days: "neplatný počet dní",
};

export const gatewayMixin = {

  _scheduleGatewayStatusPoll(delay = 15000) {
    window.clearTimeout(this._gatewayStatusPollTimer);
    if (!this.isConnected || !this._hass) return;
    this._gatewayStatusPollTimer = window.setTimeout(async () => {
      this._gatewayStatusPollTimer = null;
      if (!this._gatewayBusy) await this._loadGatewaysInBackground();
      // A running restart is followed more closely.
      this._scheduleGatewayStatusPoll(this._gwdRestarting() ? 4000 : 15000);
    }, delay);
  },

  _gwdText(cs, vars) {
    let text = this._language === "en" ? (WATCHDOG_EN[cs] ?? cs) : cs;
    if (vars) text = text.replace(/\{(\w+)\}/g, (match, key) => (key in vars ? String(vars[key]) : match));
    return text;
  },

  _gwdReason(code) {
    const known = WATCHDOG_ERRORS[code];
    return known ? this._gwdText(known) : this._gwdText("chyba {code}", { code: code || "?" });
  },

  _gwdRestarting() {
    return Object.values(this._gwd || {}).some((item) => item.state === "restarting");
  },

  _gwdTime(seconds) {
    if (!seconds) return "";
    return new Date(seconds * 1000).toLocaleString(this._language === "en" ? "en-GB" : "cs-CZ", { day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" });
  },

  // Returns true when something visible changed. A backend that does not know the
  // command yet (Home Assistant not restarted) leaves the section hidden.
  async _loadGatewayWatchdog() {
    if (!this._hass) return false;
    let next = null;
    try {
      next = (await this._hass.callWS({ type: "dratek_eink/gateways/watchdog_status" }))?.gateways || null;
    } catch (err) {
      if (err?.code !== "unknown_command") return false;
    }
    const stable = (value) => JSON.stringify(value, (key, item) => (["fast_scans", "failed_transfers", "failed_displays"].includes(key) ? undefined : item));
    const changed = stable(this._gwd || null) !== stable(next);
    this._gwd = next;
    return changed;
  },

  async _gwdRestart(gatewayId) {
    const gateway = this._gateways.find((item) => item.id === gatewayId);
    if (!this._hass || !gateway || this._gwdPending) return;
    if (!confirm(this._gwdText("Restartovat gateway {name}? Asi minutu nepůjde posílat na displeje.", { name: gateway.name }))) return;
    this._gwdPending = gatewayId;
    this._gwdErrors = { ...(this._gwdErrors || {}), [gatewayId]: "" };
    this._render();
    this._paint();
    try {
      const result = await this._hass.callWS({ type: "dratek_eink/gateways/restart", gateway_id: gatewayId });
      this._gwd = result.gateways || this._gwd;
    } catch (err) {
      this._gwdErrors[gatewayId] = this._gwdText("Restart neproběhl: {reason}", { reason: this._gwdReason(err?.code) });
    } finally {
      this._gwdPending = "";
      this._render();
      this._paint();
      this._scheduleGatewayStatusPoll(3000);
    }
  },

  async _gwdSave(gatewayId, change) {
    if (!this._hass || !gatewayId) return;
    this._gwdErrors = { ...(this._gwdErrors || {}), [gatewayId]: "" };
    try {
      const result = await this._hass.callWS({ type: "dratek_eink/gateways/watchdog_settings", gateway_id: gatewayId, ...change });
      this._gwd = result.gateways || this._gwd;
    } catch (err) {
      this._gwdErrors[gatewayId] = this._gwdText("Nastavení se neuložilo: {reason}", { reason: this._gwdReason(err?.code) });
    }
    this._render();
    this._paint();
  },

  _bindGatewayWatchdog() {
    this.shadowRoot.querySelectorAll("[data-gwd-restart]").forEach((button) => button.addEventListener("click", () => this._gwdRestart(button.dataset.gwdRestart)));
    this.shadowRoot.querySelectorAll("[data-gwd-auto]").forEach((input) => input.addEventListener("change", () => this._gwdSave(input.dataset.gwdAuto, { auto: input.checked })));
    this.shadowRoot.querySelectorAll("[data-gwd-preventive]").forEach((select) => select.addEventListener("change", () => this._gwdSave(select.dataset.gwdPreventive, { preventive_days: Number(select.value) })));
    this.shadowRoot.querySelectorAll("[data-gwd-plug]").forEach((select) => select.addEventListener("change", () => {
      const gatewayId = select.dataset.gwdPlug;
      const entity = select.value;
      const gateway = this._gateways.find((item) => item.id === gatewayId);
      if (entity && !confirm(this._gwdText("Používat zásuvku {entity} pro restart gatewaye {name}? Integrace ji při zaseknutí vypne na 10 sekund. Nesmí na ní být nic jiného.", { entity, name: gateway?.name || "" }))) {
        select.value = this._gwd?.[gatewayId]?.plug_entity || "";
        return;
      }
      this._gwdSave(gatewayId, { plug_entity: entity });
    }));
  },

  _renderGatewayWatchdogNote(watch) {
    if (!watch) return "";
    const note = (tone, icon, title, text) => `<p class="gateway-note ${tone}" role="status"><ha-icon icon="${icon}"></ha-icon><span><b>${this._escape(title)}</b> ${this._escape(text)}</span></p>`;
    const plug = watch.plug_pending
      ? note("is-bad", "mdi:power-plug-off-outline", this._gwdText("Zásuvka zůstala vypnutá."), this._gwdText("Zapněte ručně {entity}. Integrace to zkouší dál.", { entity: watch.plug_pending }))
      : "";
    if (watch.state === "restarting") {
      return note("is-warn", "mdi:restart", this._gwdText("Gateway se restartuje."), this._gwdText("Zabere to asi minutu, pak se ověří, že hledání zase funguje."));
    }
    const failing = watch.cause === "transfers";
    const minutes = watch.failing_since ? Math.max(0, Math.floor((Date.now() / 1000 - watch.failing_since) / 60)) : 0;
    const failedAdvice = failing
      ? "Ani po restartu se na displeje nedaří zapsat. Automaticky už se restartovat nebude. Zkontrolujte displeje a vytáhněte gateway na 10 sekund ze zásuvky."
      : "Restart nepomohl. Vytáhněte ji na 10 sekund ze zásuvky a zapojte zpět. Automaticky už se restartovat nebude, dokud nezačne fungovat.";
    const failed = watch.latched || watch.notice === "failed" || watch.notice === "failed_writes";
    const advice = failed ? failedAdvice
      : !watch.auto ? "Automatický restart je vypnutý. Klikněte na Restartovat."
      : watch.notice === "refused" ? "Bezpečný restart na dálku teď není možný. Vytáhněte ji na 10 sekund ze zásuvky."
      : watch.limit_reached ? "Limit automatických restartů je vyčerpaný. Vytáhněte ji na 10 sekund ze zásuvky."
      : "Integrace ji restartuje sama.";
    if (watch.state === "stuck") {
      const what = !failing ? this._gwdText("Po síti odpovídá, ale hledání přes Bluetooth skončí hned a nenajde nic.")
        : minutes ? this._gwdText("Už {minutes} minut se přes ni nepodařil žádný zápis na displeje.", { minutes })
        : this._gwdText("Zápisy na displeje přes ni selhávají.");
      return note(failed ? "is-bad" : "is-warn", "mdi:alert-outline", this._gwdText(failing ? "Gateway se zřejmě zasekla." : "Gateway se zasekla."), `${what} ${this._gwdText(advice)}`) + plug;
    }
    if (watch.state === "suspected") {
      const text = watch.suspicion === "silent"
        ? this._gwdText("Neslyší přes Bluetooth vůbec nic. Pokud jsou displeje v dosahu, klikněte na Restartovat.")
        : this._gwdText("Zápis na displej se už {minutes} minut nedaří. Zkontrolujte jeho baterii a vzdálenost. Pokud je v pořádku, klikněte na Restartovat.", { minutes });
      return note("is-warn", "mdi:help-circle-outline", this._gwdText("Podezření na zaseknutí."), text) + plug;
    }
    if (watch.state === "waiting") {
      return note("", "mdi:progress-check", this._gwdText("Gateway byla restartována."), this._gwdText("Že to pomohlo, potvrdí až první úspěšný zápis na displej.")) + plug;
    }
    if (watch.state === "dead" && failed) {
      return note("is-bad", "mdi:alert-outline", this._gwdText("Restart nepomohl. Vytáhněte ji na 10 sekund ze zásuvky a zapojte zpět. Automaticky už se restartovat nebude, dokud nezačne fungovat."), "") + plug;
    }
    return plug;
  },

  _renderGatewayWatchdog(gateway, watch) {
    if (!watch) return "";
    const id = this._escape(gateway.id);
    const restarting = watch.state === "restarting" || this._gwdPending === gateway.id;
    const switches = Object.entries(this._hass?.states || {})
      .filter(([entity]) => entity.startsWith("switch."))
      .map(([entity, state]) => [entity, String(state?.attributes?.friendly_name || entity)])
      .sort((a, b) => a[1].localeCompare(b[1], "cs"));
    if (watch.plug_entity && !switches.some(([entity]) => entity === watch.plug_entity)) switches.push([watch.plug_entity, watch.plug_entity]);
    const options = [`<option value="">${this._escape(this._gwdText("Žádná"))}</option>`, ...switches.map(([entity, name]) => `<option value="${this._escape(entity)}" ${entity === watch.plug_entity ? "selected" : ""}>${this._escape(name === entity ? entity : `${name} (${entity})`)}</option>`)].join("");
    const last = watch.last_restart;
    const reasons = { stuck: "zaseknutý Bluetooth sken", dead: "gateway neodpovídala", transfers: "zápisy na displeje selhávaly", preventive: "preventivní" };
    const methods = { soft: "po síti", plug: "zásuvkou", "soft+plug": "po síti a pak zásuvkou" };
    const results = { recovered: "pomohl", failed: "nepomohl", running: "probíhá", interrupted: "přerušen", waiting: "čeká se na první zápis", unconfirmed: "neověřeno" };
    const preventive = Array.isArray(watch.preventive_choices)
      ? `<div class="field gwd-field"><label for="gwd-prev-${id}">${this._escape(this._gwdText("Preventivní restart"))}</label><select id="gwd-prev-${id}" data-gwd-preventive="${id}" aria-describedby="gwd-prev-help-${id}" ${watch.soft_restart_supported ? "" : "disabled"}>${watch.preventive_choices.map((days) => `<option value="${Number(days)}" ${Number(days) === Number(watch.preventive_days) ? "selected" : ""}>${this._escape(days ? this._gwdText("Po {days} dnech běhu", { days }) : this._gwdText("Vypnuto"))}</option>`).join("")}</select></div>
        <p class="gwd-help" id="gwd-prev-help-${id}">${this._escape(this._gwdText("Mezi 2. a 5. hodinou ranní, když se nic neodesílá. Počítá se do limitu automatických restartů a funguje i bez automatického restartu po zaseknutí."))}</p>`
      : "";
    const lastText = last
      ? [
        this._gwdTime(last.at),
        this._gwdText(last.manual ? "ručně" : "automaticky"),
        reasons[last.reason] ? this._gwdText(reasons[last.reason]) : "",
        methods[last.method] ? this._gwdText(methods[last.method]) : "",
        results[last.result] ? this._gwdText(results[last.result]) : "",
        last.result === "failed" && WATCHDOG_ERRORS[last.detail] ? this._gwdReason(last.detail) : "",
      ].filter(Boolean).join(" · ")
      : this._gwdText("Zatím žádný.");
    const refusal = watch.last_refusal && (!last || watch.last_refusal.at > last.at)
      ? this._gwdText("Restart neproběhl: {reason}", { reason: this._gwdReason(watch.last_refusal.code) })
      : "";
    const error = this._gwdErrors?.[gateway.id] || refusal;
    const restartLabel = this._escape(this._gwdText("Restartovat gateway {name}", { name: gateway.name }));
    // The state of the automatic restart is readable without opening anything.
    const autoChip = `<span class="studio-chip ${watch.auto ? "is-ok" : "is-neutral"}"><ha-icon icon="mdi:${watch.auto ? "shield-check-outline" : "shield-off-outline"}"></ha-icon>${this._escape(this._gwdText(watch.auto ? "Automatický restart: zapnutý" : "Automatický restart: vypnutý"))}</span>`;
    const urged = ["stuck", "suspected"].includes(watch.state);
    return `<div class="gwd-actions"><button type="button" id="gwd-restart-${id}" class="studio-btn ${urged ? "is-primary-soft" : ""}" data-gwd-restart="${id}" aria-label="${restartLabel}" ${restarting || this._gatewayBusy ? "disabled" : ""}><ha-icon icon="mdi:restart"></ha-icon>${this._escape(this._gwdText(restarting ? "Restartuje se" : "Restartovat"))}</button>${autoChip}</div>
      ${error ? `<p class="gateway-note is-bad" role="alert"><ha-icon icon="mdi:alert-circle-outline"></ha-icon><span>${this._escape(error)}</span></p>` : ""}
      <details class="gateway-diagnostics gwd" id="gwd-${id}"><summary><ha-icon icon="mdi:shield-refresh-outline"></ha-icon>${this._escape(this._gwdText("Restart a pojistka proti zaseknutí"))}<ha-icon class="gateway-diagnostics-caret" icon="mdi:chevron-down"></ha-icon></summary><div class="gwd-body">
        <label class="gwd-check"><input type="checkbox" id="gwd-auto-${id}" data-gwd-auto="${id}" aria-describedby="gwd-auto-help-${id}" ${watch.auto ? "checked" : ""}><span>${this._escape(this._gwdText("Restartovat automaticky, když se zasekne"))}</span></label>
        <p class="gwd-help" id="gwd-auto-help-${id}">${this._escape(this._gwdText("Nejvýš 1× za 6 hodin a 3× za den. Když restart nepomůže, neopakuje se. Nikdy během odesílání ani aktualizace."))}</p>
        ${watch.firmware_known && !watch.soft_restart_supported ? `<p class="gwd-help is-warn">${this._escape(this._gwdText("Restart po síti je ověřený jen pro firmware 0.1.76. U této verze pomůže jen zásuvka."))}</p>` : ""}
        <div class="field gwd-field"><label for="gwd-plug-${id}">${this._escape(this._gwdText("Zásuvka pro tvrdý restart (volitelné)"))}</label><select id="gwd-plug-${id}" data-gwd-plug="${id}" aria-describedby="gwd-plug-help-${id}">${options}</select></div>
        <p class="gwd-help" id="gwd-plug-help-${id}">${this._escape(this._gwdText("Vyberte jen zásuvku, ve které je pouze tato gateway. Když restart po síti nejde nebo nepomůže, integrace ji na 10 sekund vypne a zapne. Vypnutou zásuvku sama nezapíná."))}</p>
        ${watch.plug_entity && watch.plug_state !== "on" ? `<p class="gwd-help is-warn">${this._escape(this._gwdText("Zásuvka teď není zapnutá, takže ji integrace nepoužije."))}</p>` : ""}
        ${preventive}
        <p class="gwd-last"><b>${this._escape(this._gwdText("Poslední restart"))}:</b> ${this._escape(lastText)}</p>
        ${watch.limit_reached && watch.next_auto_at ? `<p class="gwd-help">${this._escape(this._gwdText("Další automatický restart nejdřív {time}.", { time: this._gwdTime(watch.next_auto_at) }))}</p>` : ""}
      </div></details>`;
  },

  async _loadGatewaysInBackground() {
    if (!this._hass || this._gatewayBusy) return;
    const loadSeq = (this._gatewayLoadSeq = (this._gatewayLoadSeq || 0) + 1);
    try {
      const result = await this._hass.callWS({ type: "dratek_eink/gateways/list" });
      const watchdogChanged = await this._loadGatewayWatchdog();
      // A foreground load (refresh, add, delete…) started meanwhile: its answer is newer.
      if (loadSeq !== this._gatewayLoadSeq || this._gatewayBusy) return;
      const gateways = result.gateways || [];
      const stable = (value) => JSON.stringify(value, (key, item) =>
        /^(?:last_seen|last_check|checked_at|updated_at|timestamp)$/.test(key) ? undefined : item
      );
      const before = stable(this._gateways || []);
      const beforeFirmwareAlert = (this._gateways || [])
        .map((gateway) => String(gateway?.status?.firmware || "").trim())
        .filter((firmware) => firmware && !CURRENT_GATEWAY_FIRMWARES.has(firmware))
        .sort().join("|");
      const after = stable(gateways);
      // The overview summary ("Gatewaye online") only depends on which gateways exist and which answer.
      const gwBrief = (list) => list.map((item) => `${item?.id}:${item?.status?.ok === true ? 1 : 0}`).join("|");
      const overviewChanged = gwBrief(this._gateways || []) !== gwBrief(gateways) && this._activeTab === "devices" && !this._selectedDeviceAddress;
      this._gateways = gateways;
      const afterFirmwareAlert = gateways
        .map((gateway) => String(gateway?.status?.firmware || "").trim())
        .filter((firmware) => firmware && !CURRENT_GATEWAY_FIRMWARES.has(firmware))
        .sort().join("|");
      const visible = ["gateways", "topology"].includes(this._activeTab);
      const alertChanged = beforeFirmwareAlert !== afterFirmwareAlert;
      if ((visible && (before !== after || watchdogChanged)) || alertChanged || overviewChanged || this._pendingGatewayBackgroundRender) {
        // An opened section (kept open across renders) must not freeze the
        // progress of a restart; only a field being edited or a dialog does.
        const root = this.shadowRoot;
        const watchdogCanRender = watchdogChanged
          && !root?.activeElement?.matches?.("input:not([type=checkbox]), textarea, select")
          && !root?.querySelector?.(".modal-backdrop,[role='dialog'],[role='alertdialog']");
        if (watchdogCanRender || this._backgroundUiCanRender?.() !== false) {
          this._pendingGatewayBackgroundRender = false;
          this._render();
          this._paint();
        } else {
          this._pendingGatewayBackgroundRender = true;
        }
      }
    } catch (_err) {
      // Keep the last known cards and routes visible. The backend monitor will
      // continue retrying even when this particular browser request is lost.
    }
  },

  _renderGatewayPortPicker() {
    const ports = this._serialPorts || [];
    const selectablePorts = ports.filter((port) => port.flashable !== false);
    const selected = selectablePorts.find((port) => port.device === this._flashForm.port);
    const hint = selectablePorts.length
      ? selected
        ? this._escape(selected.description || selected.name || selected.device)
        : "Vyberte port, do kterého je deska zapojená"
      : ports.length
        ? "Nalezena jsou pouze chráněná zařízení, která nesmí být přepsána. Připojte ESP32-S3 a načtěte porty znovu."
        : "Zatím žádný port. Zapojte desku do USB stroje s Home Assistantem a načtěte porty znovu.";
    return `<div class="gateway-port-form gateway-form-fields"><div class="field">
        <label for="flashPort"><ha-icon icon="mdi:usb-port"></ha-icon>USB / Sériový port</label>
        <div class="field-with-icon">
          <ha-icon icon="mdi:usb-port" class="field-icon"></ha-icon>
          <select id="flashPort" ${selectablePorts.length ? "" : "disabled"}>${ports.length
            ? ports.map((port) => `<option value="${this._escape(port.device)}" ${port.device === this._flashForm.port ? "selected" : ""} ${port.flashable === false ? "disabled" : ""}>${this._escape(port.device)} — ${this._escape(port.description || port.name || "")}${port.flashable === false ? " — BLOKOVÁNO" : ""}</option>`).join("")
            : `<option value="">Žádný port nenalezen</option>`}</select>
        </div>
        <small class="port-picker-hint ${selectablePorts.length ? "is-ready" : "is-empty"}"><ha-icon icon="${selectablePorts.length ? "mdi:check-circle-outline" : "mdi:alert-circle-outline"}"></ha-icon>${hint}</small>
      </div></div>`;
  },

  _selectedGatewayBoard() {
    return GATEWAY_BOARDS.find((board) => board.chip === this._flashForm.chip) || GATEWAY_BOARDS[1];
  },

  _renderGatewayBoardPicker() {
    return `<div class="board-picker-grid" role="radiogroup" aria-label="Typ ESP32 desky">${GATEWAY_BOARDS.map((board) => {
      const selected = this._flashForm.chip === board.chip;
      return `<div class="board-card ${selected ? "is-selected" : ""}" role="radio" aria-checked="${selected ? "true" : "false"}" aria-disabled="${this._gatewayBusy ? "true" : "false"}" tabindex="${this._gatewayBusy ? "-1" : "0"}" data-flash-chip="${board.chip}">
        <div class="board-card-visual">${BOARD_PREVIEWS[board.chip] || ""}</div>
        <div class="board-card-info">
          <strong>${this._escape(board.name)}</strong>
          <small class="board-subtitle">${this._escape(board.subtitle)}</small>
          ${board.specs ? `<span class="board-specs-pill">${this._escape(board.specs)}</span>` : ""}
        </div>
        <div class="board-card-actions">
          <button class="board-option-pick ${selected ? "primary" : "secondary"}" type="button" tabindex="-1" ${this._gatewayBusy ? "disabled" : ""}>
            <ha-icon icon="${selected ? "mdi:check-circle" : "mdi:radiobox-blank"}"></ha-icon>
            ${selected ? "Vybráno" : "Vybrat desku"}
          </button>
        </div>
      </div>`;
    }).join("")}</div>`;
  },


  async _loadGateways(refresh = false) {
    if (!this._hass) return;
    this._gatewayBusy = true;
    const loadSeq = (this._gatewayLoadSeq = (this._gatewayLoadSeq || 0) + 1);
    this._render();
    try {
      const result = await this._hass.callWS({ type: refresh ? "dratek_eink/gateways/refresh" : "dratek_eink/gateways/list" });
      if (loadSeq === this._gatewayLoadSeq) {
        this._gateways = result.gateways || [];
        this._gatewayResult = null;
      }
      await this._loadGatewayWatchdog();
    } catch (err) {
      this._gatewayResult = { ok: false, error: this._message(err) };
    } finally {
      this._gatewayBusy = false;
      this._render();
      this._paint();
    }
  },

  async _addGateway() {
    if (!this._hass || this._gatewayBusy) return;
    this._gatewayBusy = true;
    this._gatewayResult = null;
    this._render();
    try {
      const result = await this._hass.callWS({
        type: "dratek_eink/gateways/add",
        name: this._gatewayForm.name,
        host: this._gatewayForm.host,
        ...(this._gatewayForm.token ? { token: this._gatewayForm.token } : {}),
      });
      await this._loadGateways(false);
      this._gatewayResult = { ok: true, message: `Gateway ${result.gateway.name} uložena.` };
      this._gwAdded = result.gateway;
      this._gwStep = "done";
      this._gatewaySubtab = "discover";
    } catch (err) {
      this._gatewayResult = { ok: false, error: this._message(err) };
    } finally {
      this._gatewayBusy = false;
      this._render();
      this._paint();
    }
  },

  async _discoverGateways() {
    if (!this._hass || this._gatewayBusy) return;
    this._gatewayBusy = true;
    this._gatewayResult = null;
    this._gatewayDiscoveryNote = "";
    this._render();
    try {
      const result = await this._hass.callWS({ type: "dratek_eink/gateways/discover", seconds: 10 });
      this._gatewayDiscovery = result.discovered || [];
      const en = this._uiLanguage() === "en";
      // Set when mDNS is unavailable and the network was scanned instead.
      this._gatewayDiscoveryNote = (en ? result.note_en : result.note) || result.note || "";
      this._gatewayResult = result.ok
        ? { ok: true, message: `Discovery dokonceno. Nalezeno ${this._gatewayDiscovery.length} gateway.` }
        : { ok: false, error: (en ? result.error_en : result.error) || result.error || "Discovery selhalo." };
    } catch (err) {
      this._gatewayResult = { ok: false, error: this._message(err) };
    } finally {
      this._gatewayBusy = false;
      this._render();
      this._paint();
    }
  },

  async _addDiscoveredGateway(index) {
    const discovered = this._gatewayDiscovery[Number(index)];
    if (!discovered || this._matchingStoredGateway(discovered)) return;
    // Nalezená gateway nemusí poslouchat na portu 80 (DRATEK Gateway PRO: 8080).
    const base = discovered.host || discovered.server;
    const port = Number(discovered.port);
    const token = (this.shadowRoot.querySelector(`[data-gw-found-token="${Number(index)}"]`)?.value || "").trim();
    this._gatewayForm = {
      name: discovered.name || "DRATEK eInk gateway",
      host: Number.isFinite(port) && port > 0 && port !== 80 ? `${base}:${port}` : base,
      token,
    };
    await this._addGateway();
  },

  // Spárování DRATEK Gateway PRO: token se jen odešle do HA a uloží se tam. Zpět
  // do panelu se nevrací nikdy (gatewaye mají jen příznak has_token).
  async _setGatewayToken(gatewayId) {
    const input = this.shadowRoot.querySelector(`[data-gateway-token-input="${gatewayId}"]`);
    const token = (input?.value || "").trim();
    if (!this._hass || !gatewayId || !token || this._gatewayBusy) return;
    this._gatewayBusy = true;
    this._render();
    try {
      const result = await this._hass.callWS({ type: "dratek_eink/gateways/set_token", gateway_id: gatewayId, token });
      this._gateways = this._gateways.map((gateway) => gateway.id === gatewayId ? result.gateway : gateway);
      this._gatewayResult = { ok: true, message: "Gateway byla spárována." };
    } catch (err) {
      this._gatewayResult = { ok: false, error: this._message(err) };
    } finally {
      if (input) input.value = "";
      this._gatewayBusy = false;
      this._render();
      this._paint();
    }
  },

  async _loadSerialPorts() {
    if (!this._hass) return;
    try {
      const result = await this._hass.callWS({ type: "dratek_eink/gateways/serial_ports" });
      this._serialPorts = result.ports || [];
      this._serialPortsLoaded = true;
      const selectablePorts = this._serialPorts.filter((port) => port.flashable !== false);
      if (!selectablePorts.some((port) => port.device === this._flashForm.port)) {
        this._flashForm.port = selectablePorts[0]?.device || "";
      }
    } catch (err) {
      this._serialPortsLoaded = true;
      this._flashResult = { ok: false, error: this._message(err), log: [] };
    }
    this._render();
    this._paint();
  },

  async _flashGateway() {
    if (!this._hass || this._gatewayBusy) return;
    this._gatewayBusy = true;
    this._flashResult = { ok: null, status: "queued", log: ["Zakladam flash job..."] };
    this._flashJobId = "";
    this._render();
    this._scrollGatewayTerminalIntoView();
    try {
      const result = await this._hass.callWS({
        type: "dratek_eink/gateways/flash_start",
        port: this._flashForm.port,
        ssid: this._flashForm.ssid,
        password: this._flashForm.password,
        hostname: this._flashForm.hostname || "dratek-eink-gateway",
        chip: this._flashForm.chip || "esp32s3",
      });
      this._flashJobId = result.job.job_id;
      this._flashResult = result.job;
      this._scheduleFlashPoll();
    } catch (err) {
      this._flashResult = { ok: false, error: this._message(err), log: [] };
      this._gatewayBusy = false;
    } finally {
      this._render();
      this._scrollGatewayLogsToBottom();
      this._paint();
    }
  },

  _scheduleFlashPoll() {
    window.clearTimeout(this._flashPollTimer);
    this._flashPollTimer = window.setTimeout(() => this._pollFlashJob(), 1000);
  },

  async _pollFlashJob() {
    if (!this._hass || !this._flashJobId) return;
    try {
      const result = await this._hass.callWS({ type: "dratek_eink/gateways/flash_job", job_id: this._flashJobId });
      this._flashResult = result.job;
      const done = ["done", "failed"].includes(result.job.status);
      this._gatewayBusy = !done;
      this._render();
      this._scrollGatewayLogsToBottom();
      this._paint();
      if (!done) {
        this._scheduleFlashPoll();
      } else if (result.job.ok) {
        await this._discoverGateways();
      }
    } catch (err) {
      this._flashResult = { ok: false, error: this._message(err), log: this._flashResult?.log || [] };
      this._gatewayBusy = false;
      this._render();
      this._paint();
    }
  },

  _scrollGatewayLogsToBottom() {
    window.requestAnimationFrame(() => {
      this.shadowRoot.querySelectorAll(".gateway-log").forEach((node) => {
        node.scrollTop = node.scrollHeight;
      });
    });
  },

  _scrollGatewayTerminalIntoView() {
    window.requestAnimationFrame(() => {
      const term = this.shadowRoot.querySelector(".gateway-terminal-window");
      if (term) {
        term.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
    });
  },

  async _startGatewayOta(gatewayId) {
    if (!this._hass || !gatewayId || this._gatewayBusy) return;
    const gateway = this._gateways.find((item) => item.id === gatewayId);
    if (!gateway || !confirm(this._nativeText(`Aktualizovat firmware gateway ${gateway.name} přes síť? Během aktualizace nebude dostupný BLE přenos.`))) return;
    this._gatewayBusy = true;
    this._otaResult = { ok: null, status: "queued", progress: 0, log: ["Zakladam OTA aktualizaci..."] };
    this._otaJobId = "";
    this._render();
    try {
      const result = await this._hass.callWS({ type: "dratek_eink/gateways/ota_start", gateway_id: gatewayId });
      this._otaJobId = result.job.job_id;
      this._otaResult = result.job;
      this._scheduleOtaPoll();
    } catch (err) {
      this._otaResult = { ok: false, status: "failed", progress: 0, error: this._message(err), log: [] };
      this._gatewayBusy = false;
    }
    this._render();
    this._paint();
  },

  _scheduleOtaPoll() {
    window.clearTimeout(this._otaPollTimer);
    this._otaPollTimer = window.setTimeout(() => this._pollOtaJob(), 1000);
  },

  async _pollOtaJob() {
    if (!this._hass || !this._otaJobId) return;
    try {
      const result = await this._hass.callWS({ type: "dratek_eink/gateways/ota_job", job_id: this._otaJobId });
      this._otaResult = result.job;
      const done = ["done", "failed"].includes(result.job.status);
      this._gatewayBusy = !done;
      this._render();
      this._scrollGatewayLogsToBottom();
      this._paint();
      if (!done) {
        this._scheduleOtaPoll();
      } else if (result.job.ok) {
        await this._loadGateways(true);
      }
    } catch (err) {
      this._otaResult = { ok: false, status: "failed", progress: this._otaResult?.progress || 0, error: this._message(err), log: this._otaResult?.log || [] };
      this._gatewayBusy = false;
      this._render();
      this._paint();
    }
  },

  async _serialGatewayStatus() {
    if (!this._hass || !this._flashForm.port || this._gatewayBusy) return;
    this._gatewayBusy = true;
    this._serialResult = { ok: null, log: ["Ověřuji USB připojení a stav ESP32..."] };
    this._render();
    this._scrollGatewayTerminalIntoView();
    try {
      this._serialResult = await this._hass.callWS({ type: "dratek_eink/gateways/serial_status", port: this._flashForm.port });
    } catch (err) {
      this._serialResult = { ok: false, error: this._message(err), log: [] };
    } finally {
      this._gatewayBusy = false;
      this._render();
      this._scrollGatewayLogsToBottom();
      this._paint();
    }
  },

  async _serialGatewayWifi() {
    if (!this._hass || !this._flashForm.port || !this._flashForm.ssid || this._gatewayBusy) return;
    this._gatewayBusy = true;
    this._serialResult = { ok: null, log: ["Posilam Wi-Fi konfiguraci do ESP32 pres USB serial..."] };
    this._render();
    this._scrollGatewayTerminalIntoView();
    try {
      this._serialResult = await this._hass.callWS({
        type: "dratek_eink/gateways/serial_wifi",
        port: this._flashForm.port,
        ssid: this._flashForm.ssid,
        password: this._flashForm.password,
        hostname: this._flashForm.hostname || "dratek-eink-gateway",
      });
    } catch (err) {
      this._serialResult = { ok: false, error: this._message(err), log: [] };
    } finally {
      this._gatewayBusy = false;
      this._render();
      this._paint();
    }
  },

  async _deleteGateway(gatewayId) {
    if (!this._hass || !gatewayId || this._gatewayBusy || !confirm(this._nativeText("Smazat tuto gateway?"))) return;
    this._gatewayBusy = true;
    this._render();
    try {
      await this._hass.callWS({ type: "dratek_eink/gateways/delete", gateway_id: gatewayId });
      await this._loadGateways(false);
      this._gatewayResult = { ok: true, message: "Gateway smazána." };
    } catch (err) {
      this._gatewayResult = { ok: false, error: this._message(err) };
    } finally {
      this._gatewayBusy = false;
      this._render();
      this._paint();
    }
  },

  async _renameGateway(gatewayId) {
    const name = this._gatewayNameDraft.trim();
    if (!this._hass || !gatewayId || !name || this._gatewayBusy) return;
    this._gatewayBusy = true;
    try {
      const result = await this._hass.callWS({ type: "dratek_eink/gateways/rename", gateway_id: gatewayId, name });
      this._gateways = this._gateways.map((gateway) => gateway.id === gatewayId ? result.gateway : gateway);
      if (this._result?.devices) {
        this._result.devices.forEach((device) => {
          (device.paths || []).forEach((path) => { if (path.id === gatewayId) path.name = name; });
          if (device.preferred_path?.id === gatewayId) device.preferred_path.name = name;
        });
      }
      this._editingGatewayId = "";
      this._gatewayResult = { ok: true, message: `Gateway byla přejmenována na ${name}.` };
    } catch (err) {
      this._gatewayResult = { ok: false, error: this._message(err) };
    } finally {
      this._gatewayBusy = false;
      this._render();
      this._paint();
    }
  },

  async _scanGateway(gatewayId) {
    if (!this._hass || !gatewayId || this._gatewayBusy) return;
    this._gatewayBusy = true;
    this._gatewayResult = null;
    this._render();
    try {
      this._gatewayResult = await this._hass.callWS({ type: "dratek_eink/gateways/scan", gateway_id: gatewayId, seconds: 8 });
    } catch (err) {
      this._gatewayResult = { ok: false, error: this._message(err), devices: [] };
    } finally {
      this._gatewayBusy = false;
      this._render();
      this._paint();
    }
  },

  _renderGatewayResult() {
    if (!this._gatewayResult) return "";
    const cls = this._gatewayResult.ok ? "good" : "bad";
    const message = this._gatewayResult.ok
      ? (this._gatewayResult.message || `Scan dokoncen. Nalezeno ${this._gatewayResult.devices ? this._gatewayResult.devices.length : 0} BLE zarizeni.`)
      : `Gateway chyba: ${this._gatewayResult.error || "neznamy problem"}`;
    const devices = this._gatewayResult.devices || [];
    return `<div class="card send-result"><span class="pill ${cls}">${this._escape(message)}</span>${devices.length ? `<div class="panel-divider"></div>${this._renderGatewayDevices(devices)}` : ""}</div>`;
  },

  _renderGatewayInstallPanel(selectedBoard) {
    const portReady = Boolean(this._flashForm.port);
    const wifiReady = Boolean(this._flashForm.ssid);
    const ready = portReady && wifiReady;
    const check = (ok, icon, label) => `<span class="${ok ? "is-ready" : "is-missing"}"><ha-icon icon="mdi:${ok ? "check-circle" : icon}"></ha-icon>${label}</span>`;
    return `<section class="gateway-panel gateway-install-panel">
      <div class="gateway-step-header"><span class="step-num">4</span><div><strong>Instalace a diagnostika</strong><small>Poslední kontrola a bezpečné nahrání gatewaye</small></div></div>
      <div class="gateway-install-overview">
        <div class="gateway-install-placeholder ${this._gatewayBusy ? "is-busy" : ""}">
          <div class="placeholder-icon-wrap"><ha-icon icon="${this._gatewayBusy ? "mdi:sync" : ready ? "mdi:check-decagram-outline" : "mdi:progress-alert"}" class="${this._gatewayBusy ? "spin" : ""}"></ha-icon></div>
          <div class="placeholder-info"><small>Vybraná deska</small><strong>${this._escape(selectedBoard.name)}</strong><span class="board-target-tag"><ha-icon icon="mdi:memory"></ha-icon>${this._escape(selectedBoard.firmware)}</span></div>
        </div>
        <div class="gateway-install-checks" aria-label="Připravenost instalace">
          ${check(portReady, "usb-port", portReady ? "USB port připraven" : "Vyberte USB port")}
          ${check(wifiReady, "wifi-alert", wifiReady ? "Wi-Fi údaje vyplněny" : "Doplňte Wi-Fi síť")}
          ${check(true, "memory", `${selectedBoard.name} vybrána`)}
        </div>
      </div>
      <div class="gateway-install-actions">
        <button id="flashGateway" class="gateway-cta-primary" ${this._gatewayBusy || !ready ? "disabled" : ""}><ha-icon icon="mdi:chip"></ha-icon><span><strong>Nahrát firmware</strong><small>Nainstaluje firmware i nastavení Wi-Fi</small></span><ha-icon class="gateway-cta-arrow" icon="mdi:arrow-right"></ha-icon></button>
        <div class="gateway-install-sub-actions">
          <button id="serialWifi" class="secondary" ${this._gatewayBusy || !ready ? "disabled" : ""}><ha-icon icon="mdi:wifi-cog"></ha-icon><span><strong>Jen Wi-Fi</strong><small>Bez změny firmwaru</small></span></button>
          <button id="serialStatus" class="secondary" ${this._gatewayBusy || !portReady ? "disabled" : ""}><ha-icon icon="mdi:console-line"></ha-icon><span><strong>Ověřit USB</strong><small>Diagnostika připojení</small></span></button>
        </div>
      </div>
    </section>`;
  },

  // "Obnovit stav" sits at the right of the page head (Připojení), like in the mockup.
  _boardPreviewFor(chip) {
    const key = this._gatewayChipKey(chip);
    return BOARD_PREVIEWS[key] || BOARD_PREVIEWS.esp32;
  },

  // Jeden způsob, jak z čehokoli (řetězec, uložená gateway, nalezená gateway,
  // status) získat klíč čipu: malá písmena bez interpunkce, takže "DRATEK-PRO"
  // i "dratek_pro" dají `dratekpro`. Starší uložená gateway bez čipu je ESP.
  _gatewayChipKey(source) {
    const raw = source && typeof source === "object"
      ? (source.status?.chip || source.chip || source.board || source.discovery?.chip || "")
      : source;
    return String(raw || "").trim().toLowerCase().replace(/[^a-z0-9]/g, "");
  },

  _isProGateway(source) {
    return this._gatewayChipKey(source) === PRO_CHIP;
  },

  _gatewayProductName(source) {
    return this._isProGateway(source) ? "DRATEK Gateway PRO" : "DRATEK eInk gateway";
  },

  // Úlohy fronty, které nesou práci této gatewaye. Zdroj pravdy o frontě je
  // fronta v HA (resource je `gateway@<adresa>`, u starších tras `gateway:<id>`).
  _gatewayJobs(gateway) {
    const status = gateway?.status || {};
    const keys = new Set([`gateway:${String(gateway?.id || "")}`]);
    [gateway?.host, status.ip].forEach((value) => {
      const host = this._normalizeGatewayIdentity(value);
      if (!host) return;
      keys.add(`gateway@${host}`);
      keys.add(`gateway@${host.split(":")[0]}`);
    });
    return (this._queue?.jobs || []).filter((job) =>
      keys.has(String(job.resource || "").toLowerCase()) && ["queued", "writing"].includes(job.status)
    );
  },

  // Čísla pro kartu DRATEK Gateway PRO. Co Pi hlásí (active_transfers, queued) je
  // pravda o jejích slotech; z fronty v HA se přičítají jen úlohy, které ještě
  // nejsou na Pi (stav "queued"), aby se nic nepočítalo dvakrát.
  _gatewayProInfo(gateway) {
    const status = gateway?.status || {};
    const adapters = Array.isArray(status.adapters) ? status.adapters : [];
    const num = (value) => (value === null || value === undefined || value === "" ? NaN : Number(value));
    let max = num(status.current_capacity);
    if (!(max > 0)) max = num(status.max_parallel);
    if (!(max > 0)) {
      const sum = adapters.filter((item) => item.powered).reduce((total, item) => total + (Number(item.capacity) || 0), 0);
      max = sum > 0 ? sum : NaN;
    }
    max = Number.isFinite(max) ? Math.min(10, max) : null;
    const jobs = this._gatewayJobs(gateway);
    const running = jobs.filter((job) => job.status === "writing");
    const haWaiting = jobs.filter((job) => job.status === "queued").length;
    const connecting = running.filter((job) => job.progress?.phase === "connect" && !(Number(job.progress?.blocks_done) > 0)).length;
    const piActive = num(status.active_transfers);
    const piQueued = num(status.queued);
    const active = Number.isFinite(piActive) ? piActive : running.length;
    const waiting = (Number.isFinite(piQueued) ? piQueued : 0) + haWaiting;
    const connectingShown = Math.min(connecting, active);
    const radioDown = status.ok === true && (status.radio_state === "unavailable" || status.ble_initialized === false || (adapters.length > 0 && !adapters.some((item) => item.powered)));
    const checked = Number(status.checked_at);
    return {
      max,
      active,
      transferring: Math.max(0, active - connectingShown),
      connecting: connectingShown,
      waiting,
      radioDown,
      radioDegraded: status.radio_state === "degraded",
      capacityReduced: status.capacity_reduced === true && Number.isFinite(max),
      lastError: String(status.last_error || "").trim(),
      adapterText: adapters.map((item) => String(item.id || "")).filter(Boolean).join(", "),
      model: String(status.model || "Raspberry Pi"),
      version: String(status.service_version || status.firmware || "").trim(),
      updated: Number.isFinite(checked) && checked > 0 ? new Date(checked * 1000).toLocaleTimeString(this._language === "en" ? "en-GB" : "cs-CZ") : "",
    };
  },

  _renderGatewayRefreshButton() {
    return `<button id="refreshGateways" type="button" class="studio-btn" ${this._gatewayBusy ? "disabled" : ""}><ha-icon icon="mdi:refresh"></ha-icon>${this._gatewayBusy ? "Obnovuji…" : "Obnovit stav"}</button>`;
  },

  _renderGatewayWorkspace() {
    // Svislý rail v levém sloupci. Nelepí se na výšku obsahu jako dřív - drží se
    // nahoře (align-self:start + sticky), takže při rolování jde s sebou.
    const tab = (key, icon, label, hint, count = null) =>
      `<button class="${this._gatewaySubtab === key ? "active" : ""}" data-gateway-tab="${key}" aria-current="${this._gatewaySubtab === key ? "page" : "false"}">
        <span class="gateway-tab-icon"><ha-icon icon="${icon}"></ha-icon></span>
        <span class="gateway-tab-copy"><strong>${label}</strong><small>${hint}</small></span>
        ${Number(count) ? `<span class="gateway-tab-count">${count}</span>` : ""}
      </button>`;
    const tabs = `<nav class="gateway-workspace-tabs" aria-label="Správa gatewayí">
      ${tab("manage", "mdi:router-wireless-settings", "Moje gatewaye", "Stav a aktualizace", this._gateways.length)}
      ${tab("discover", "mdi:access-point-network", "Najít v síti", "Automatické vyhledání", this._gatewayDiscovery.length)}
      ${tab("create", "mdi:usb-flash-drive-outline", "Nastavit přes USB", "Nová gateway krok za krokem")}
    </nav>`;
    // The mockup has no side menu: the list of gateways is the page, and "Přidat gateway"
    // at its end leads to the two ways of adding one. Those two screens get a way back.
    const back = this._gatewaySubtab !== "create" ? ""
      : this._advancedFrom ? ""
      : `<button type="button" class="gateway-back" data-gateway-tab="manage"><ha-icon icon="mdi:arrow-left"></ha-icon>Zpět na gatewaye</button>`;
    const shellStart = `<div class="gateway-workspace is-flat">${back}<section class="gateway-workspace-content">`;
    const shellEnd = `</section></div>`;
    if (this._gatewaySubtab === "discover") {
      return `${shellStart}${this._renderGatewayWizard()}${shellEnd}`;
    }
    if (this._gatewaySubtab === "create") {
      const selectedBoard = this._selectedGatewayBoard();
      // Kroky maji svuj vlastni vyznam, ne jen poradi: krok je "hotovy", kdyz je
      // jeho udaj skutecne vyplneny, ne podle toho, ze uzivatel jen dorazil dal.
      const usbDone = Boolean(this._flashForm.port);
      const wifiDone = Boolean(this._flashForm.ssid);
      const stepMark = (n, done) => `<span class="${done ? "is-done" : ""}">${done ? `<ha-icon icon="mdi:check"></ha-icon>` : n}</span>`;
      const stepRail = `<div class="gateway-step-rail" aria-label="Krok ${wifiDone ? (usbDone ? 4 : 3) : usbDone ? 2 : 1} ze 4">${stepMark(1, usbDone)}<i class="${usbDone ? "is-done" : ""}"></i>${stepMark(2, wifiDone)}<i class="${wifiDone ? "is-done" : ""}"></i>${stepMark(3, true)}<i class="is-done"></i><span class="is-final">4</span></div>`;
      const headActions = `<div class="gateway-view-actions"><button id="refreshSerialPorts" class="secondary refresh-ports-btn" ${this._gatewayBusy ? "disabled" : ""}><ha-icon icon="mdi:usb-port"></ha-icon>Načíst porty</button></div>`;
      const intro = "Připojte ESP přes USB přímo k zařízení s Home Assistantem. Vyberte port, typ desky a Wi-Fi síť.";
      return `${shellStart}<div class="gateway-create-block">
        <div class="gateway-hero-head"><div class="gateway-hero-title"><span class="hero-icon-badge"><ha-icon icon="mdi:usb-flash-drive"></ha-icon></span><div><h2>Nová gateway přes USB</h2><p>${this._escape(intro)}</p></div></div>${stepRail}${headActions}</div>
        ${this._renderNoSerialPortsWarning()}
        <div class="gateway-setup-grid"><div class="gateway-setup-column gateway-setup-left">
          <section class="gateway-setup-section gateway-usb-section"><div class="gateway-step-header"><span class="step-num">1</span><div><strong>Připojení přes USB</strong><small>Port desky připojené k Home Assistantu</small></div></div>${this._renderGatewayPortPicker()}</section>
          <section class="gateway-setup-section gateway-network-section"><div class="gateway-step-header"><span class="step-num">2</span><div><strong>Síťové nastavení</strong><small>Údaje se nahrají bezpečně přes USB</small></div></div><div class="gateway-form-fields"><div class="field"><label for="flashHostname"><ha-icon icon="mdi:dns-outline"></ha-icon>Název gatewaye</label><input id="flashHostname" value="${this._escape(this._flashForm.hostname)}" placeholder="dratek-eink-gateway-dilna"></div><div class="field"><label for="flashSsid"><ha-icon icon="mdi:wifi"></ha-icon>Wi-Fi SSID</label><input id="flashSsid" value="${this._escape(this._flashForm.ssid)}" placeholder="Název Wi-Fi sítě"></div><div class="field"><label for="flashPassword"><ha-icon icon="mdi:lock-outline"></ha-icon>Wi-Fi heslo</label><input id="flashPassword" type="password" value="${this._escape(this._flashForm.password)}" placeholder="Heslo k Wi-Fi síti"></div></div></section>
        </div><div class="gateway-setup-column gateway-setup-right">
          <section class="gateway-setup-section gateway-board-section"><div class="gateway-step-header"><span class="step-num">3</span><div><strong>Vyberte typ desky</strong><small>Dvě podporované varianty gateway firmwaru</small></div></div>${this._renderGatewayBoardPicker()}</section>
          ${this._renderGatewayInstallPanel(selectedBoard)}
        </div></div>
        ${this._renderFlashResult()}${this._renderSerialResult()}
      </div>${shellEnd}`;
    }
    // Návod ke směrování je dokumentace, ne stav - drží se sbalený, aby nad
    // kartami netrůnil natrvalo.
    return `${shellStart}<div class="gateway-view-head"><details class="gateway-routing-guide gateway-routing-tucked"><summary><ha-icon icon="mdi:sitemap-outline"></ha-icon>Jak se vybírá trasa</summary><div class="gateway-routing-steps"><span><ha-icon icon="mdi:signal"></ha-icon><strong>1. Nejlepší signál</strong><small>Vybere se nejsilnější gateway, která displej vidí.</small></span><span><ha-icon icon="mdi:router-wireless-settings"></ha-icon><strong>2. Kontrola vytížení</strong><small>Obsazená gateway obsluhuje pouze jeden displej.</small></span><span><ha-icon icon="mdi:call-split"></ha-icon><strong>3. Bezpečná alternativa</strong><small>Volná gateway se použije od −80 dBm, jinak požadavek počká.</small></span></div></details></div>${this._renderGatewayCards()}${this._renderOtaResult()}${this._renderGatewayResult()}${shellEnd}`;
  },

  _normalizeGatewayIdentity(value) {
    return String(value || "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/$/, "").replace(/\.$/, "");
  },

  _matchingStoredGateway(discovered) {
    const discoveredId = this._normalizeGatewayIdentity(discovered.gateway_id);
    const discoveredHosts = new Set([
      discovered.host,
      discovered.server,
      discovered.name,
    ].map((value) => this._normalizeGatewayIdentity(value)).filter(Boolean));
    return this._gateways.find((gateway) => {
      const status = gateway.status || {};
      if (discoveredId && discoveredId === this._normalizeGatewayIdentity(status.gateway_id)) return true;
      return [gateway.host, status.ip, status.hostname]
        .map((value) => this._normalizeGatewayIdentity(value))
        .filter(Boolean)
        .some((value) => discoveredHosts.has(value));
    }) || null;
  },

  _effectiveViewMode(mode, count) {
    if (mode === "auto") return count > 8 ? "compact" : "large";
    return mode === "full" ? "large" : mode;
  },

  _deviceTopologyPaths(device) {
    const measured = Array.isArray(device?.observed_paths) && device.observed_paths.length
      ? device.observed_paths
      : (Array.isArray(device?.paths) ? device.paths : []);
    const unique = new Map();
    measured.forEach((path) => {
      const key = this._gatewayHubKey(path);
      if (!key) return;
      const previous = unique.get(key);
      const currentLive = !path?.temporarily_unseen;
      const previousLive = previous && !previous.temporarily_unseen;
      if (!previous || (currentLive && !previousLive) || Number(path?.rssi ?? -999) > Number(previous?.rssi ?? -999)) {
        unique.set(key, path);
      }
    });
    return [...unique.values()];
  },

  _topologyGroups(devices) {
    const groups = new Map();
    (this._gateways || []).forEach((gateway) => {
      const identity = gateway.id || gateway.gateway_id || gateway.host || gateway.name;
      if (!identity) return;
      const key = `gateway:${String(identity).trim().toLowerCase()}`;
      const gatewayId = gateway.id || gateway.gateway_id || identity;
      groups.set(key, {
        key,
        path: {
          type: "gateway",
          id: gatewayId,
          gateway_id: gatewayId,
          name: gateway.name || gateway.host || "DRATEK eInk gateway",
          host: gateway.host || "",
        },
        devices: [],
      });
    });
    // Alternative measured routes need their own hubs too. In particular, HA
    // Bluetooth is often a backup while a gateway is preferred; previously no
    // local hub was created in that case, so its otherwise valid edge had no
    // endpoint and silently disappeared.
    (devices || []).forEach((device) => {
      this._deviceTopologyPaths(device).forEach((path) => {
        const key = this._gatewayHubKey(path);
        if (key && !groups.has(key)) groups.set(key, { key, path, devices: [] });
      });
    });
    (devices || []).forEach((device) => {
      const paths = this._deviceTopologyPaths(device);
      const preferred = device.preferred_path || null;
      const matchingPath = preferred
        ? paths.find((path) => path.type === preferred.type && String(path.id ?? "") === String(preferred.id ?? ""))
        : null;
      let path = matchingPath ? { ...preferred, ...matchingPath } : (preferred || paths[0] || null);
      if (device.gateway_selection === "manual" && device.selected_gateway_id === LOCAL_ROUTE_ID) {
        // Zamčeno na Bluetooth Home Assistantu - patří do lokální skupiny i tehdy,
        // když ho zrovna slyší nějaká gateway silněji.
        const measuredLocal = paths.find((candidate) => candidate.type === "local");
        path = { type: "local", name: "Home Assistant Bluetooth", ...measuredLocal };
      } else if (device.gateway_selection === "manual" && device.selected_gateway_id) {
        const gatewayId = String(device.selected_gateway_id);
        const configuredGateway = (this._gateways || []).find((gateway) => String(gateway.id) === gatewayId);
        const measuredPath = paths.find((candidate) =>
          candidate.type === "gateway"
          && String(candidate.id || candidate.gateway_id || "") === gatewayId
        );
        path = {
          type: "gateway",
          id: gatewayId,
          gateway_id: gatewayId,
          name: configuredGateway?.name || measuredPath?.name || configuredGateway?.host || "DRATEK eInk gateway",
          host: configuredGateway?.host || measuredPath?.host || "",
          ...measuredPath,
        };
      }
      const identity = path
        ? (path.id || path.gateway_id || path.host || path.name || "default")
        : "unavailable";
      const key = `${path?.type || "unavailable"}:${String(identity).trim().toLowerCase()}`;
      if (!groups.has(key)) groups.set(key, { key, path, devices: [] });
      groups.get(key).devices.push({
        device,
        rssi: Number(path?.rssi ?? device.rssi),
        preferred: Boolean(preferred),
      });
    });
    return [...groups.values()].sort((a, b) => {
      const rank = (group) => group.path?.type === "gateway" ? 0 : group.path?.type === "local" ? 1 : 2;
      return rank(a) - rank(b) || String(a.path?.name || "").localeCompare(String(b.path?.name || ""), "cs");
    });
  },

  // Backend uz ten seznam davno posilal - jen ho nikdo nevykreslil, takze
  // duvody typu "sken gatewaye se preskocil" dojely do prohlizece a zmizely.
  // Prave takova hlaska vysvetluje gateway, ktera v mape neobsluhuje nic.
  _renderScanDebug(result) {
    const lines = Array.isArray(result?.debug) ? result.debug.filter((line) => String(line || "").trim()) : [];
    if (!lines.length) return "";
    const escape = (value) => String(value).replace(/[&<>]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[ch]));
    return `<details class="scan-debug"><summary>Podrobnosti skenu</summary><ul>${
      lines.map((line) => `<li>${escape(line)}</li>`).join("")
    }</ul></details>`;
  },

  _renderTopology(devices, preparedGroups = null) {
    const groups = preparedGroups || this._topologyGroups(devices);
    if (!groups.length) {
      return `<div class="inspector-empty"><ha-icon icon="mdi:lan-disconnect"></ha-icon><p>Zatím není dostupný žádný displej.</p></div>`;
    }
    return `<div class="connection-map">${groups.map((group) => {
      const path = group.path;
      const local = path?.type === "local";
      const gateway = path?.type === "gateway";
      // Cíl zamčení: id gatewaye, nebo sentinel pro Bluetooth Home Assistantu.
      // Skupina bez trasy zůstává bez cíle - není kam displej připnout.
      const gatewayId = gateway ? String(path.id || path.gateway_id || "") : local ? LOCAL_ROUTE_ID : "";
      const name = path?.name || (local ? "Home Assistant Bluetooth" : "Bez dostupné trasy");
      const detail = local ? "Integrované Bluetooth / proxy" : gateway ? (path.host || "Wi-Fi gateway") : "Displej momentálně nemá známou cestu";
      // Hlavička gateway skupiny ukazuje přímo desku, na které gateway běží.
      const hubGateway = gateway ? (this._gateways || []).find((item) => String(item.id) === gatewayId) : null;
      const hubChip = this._gatewayChipKey(hubGateway);
      const hubBoardPreview = BOARD_PREVIEWS[hubChip] || BOARD_PREVIEWS.esp32;
      const hubPro = hubChip === PRO_CHIP;
      // Hlavička nese stav trasy, ne návod. Výzva k přetažení se ukáže až při
      // vlastním tažení (.is-drag-over) a v prázdné skupině, kde má co dělat.
      // Skupina může vzniknout i z trasy, kterou hlásí displej, aniž by ta gateway
      // byla v seznamu - takovou nehlásíme jako nedostupnou, jen jako neregistrovanou.
      const hubKnown = gateway ? Boolean(hubGateway) : local;
      const hubOnline = gateway ? Boolean(hubGateway?.status?.ok) : local;
      const hubWifi = Number(hubGateway?.status?.wifi_rssi);
      const hubStateLabel = local
        ? "Lokální adaptér"
        : !hubKnown ? "Není v seznamu gatewayí" : hubOnline ? "Online" : "Nedostupná";
      const hubMeta = [
        gateway || local
          ? `<span class="connection-hub-state ${!hubKnown ? "is-unknown" : hubOnline ? "is-online" : "is-offline"}"><i></i>${hubStateLabel}</span>`
          : "",
        gateway && path.host ? `<span title="${this._escape(path.host)}"><ha-icon icon="mdi:ip-network-outline"></ha-icon>${this._escape(path.host)}</span>` : "",
        gateway && Number.isFinite(hubWifi) ? `<span class="hub-meta-st">${signalChip(hubWifi)}</span>` : "",
        gateway || local ? "" : `<span>${this._escape(detail)}</span>`,
      ].filter(Boolean).join("");
      const hubCountLabel = `${group.devices.length} ${group.devices.length === 1 ? "displej" : group.devices.length < 5 ? "displeje" : "displejů"} na této trase`;
      return `<section class="connection-group ${gateway ? "is-gateway" : local ? "is-local" : "is-unavailable"}" ${gatewayId ? `data-topology-gateway="${this._escape(gatewayId)}"` : ""}>
        <div class="connection-hub">
          <span class="connection-hub-icon ${gateway ? "is-board" : ""}">${gateway ? hubBoardPreview : `<ha-icon icon="${local ? "mdi:home-assistant" : "mdi:lan-disconnect"}"></ha-icon>`}</span>
          <div class="connection-hub-copy"><small>${gateway ? (hubPro ? "DRATEK Gateway PRO" : "DRATEK gateway") : local ? "Home Assistant" : "Nedostupné"}</small><strong>${this._escape(name)}</strong><span class="connection-hub-meta">${hubMeta}</span>${gatewayId ? `<span class="connection-hub-drop"><ha-icon icon="mdi:tray-arrow-down"></ha-icon>Pustit sem displej</span>` : ""}</div>
          <span class="connection-count" title="${hubCountLabel}">${group.devices.length}</span>
        </div>
        <div class="connection-bus" aria-hidden="true"><span></span></div>
        <div class="connection-devices">${group.devices.length ? group.devices.map(({ device, rssi }) => {
          const address = String(device.address || "").toUpperCase();
          const manual = device.gateway_selection === "manual" && Boolean(device.selected_gateway_id);
          // Zámek visí na každém displeji: zamčený se kliknutím uvolní, odemčený se
          // kliknutím zamkne na gateway své skupiny. Mimo gateway není kam zamykat.
          const lockTarget = local ? "Bluetooth Home Assistantu" : "tuto gateway";
          const lockTitle = manual
            ? `Zamčeno na ${local ? "Bluetooth Home Assistantu" : "této gateway"} – kliknutím vrátíte automatický výběr`
            : gatewayId
              ? `Automatický výběr cesty – kliknutím zamknete displej na ${lockTarget}`
              : "Displej nemá dostupnou trasu, není ho kam zamknout";
          const writingJob = (this._queue?.jobs || []).find((job) =>
            job.status === "writing" && String(job.address || "").toUpperCase() === address
          );
          const recentlySucceededJob = writingJob ? null : (this._queue?.jobs || []).find((job) =>
            job.status === "succeeded"
            && String(job.address || "").toUpperCase() === address
            && Number(job.finished_at || 0) * 1000 >= Date.now() - 7000
          );
          return `<article class="connection-device ${manual ? "is-locked" : ""} ${writingJob ? "is-writing" : ""} ${recentlySucceededJob ? "is-uploaded" : ""}" draggable="true" data-topology-device="${this._escape(device.address)}" title="Přetáhnout na gateway">
            <span class="connection-device-thumb">${this._renderDevicePreview(device, "mini")}</span>
            <span class="connection-device-copy"><strong>${this._escape(this._deviceTitle(device))}</strong><small>${this._escape(device.model || "eInk displej")} · ${this._escape(device.address)}</small>${writingJob ? `<span class="connection-transfer-state writing"><ha-icon icon="mdi:progress-upload"></ha-icon>Právě se nahrává</span>` : recentlySucceededJob ? `<span class="connection-transfer-state uploaded"><ha-icon icon="mdi:check-circle"></ha-icon>Úspěšně nahráno · displej se vykresluje</span>` : ""}</span>
            <span class="connection-device-signal">${this._batteryChip(device)}${signalChip(rssi)}<button class="connection-route-lock ${manual ? "is-locked" : "is-auto"}" draggable="false" data-topology-lock="${this._escape(device.address)}" data-topology-lock-gateway="${this._escape(gatewayId)}" data-topology-locked="${manual ? "1" : "0"}" ${manual || gatewayId ? "" : "disabled"} aria-label="${lockTitle}" title="${lockTitle}"><ha-icon icon="${manual ? "mdi:lock" : "mdi:lock-open-variant"}"></ha-icon></button></span>
          </article>`;
        }).join("") : gateway ? `<div class="connection-drop-empty"><ha-icon icon="mdi:drag-variant"></ha-icon><span>Přetáhněte sem displej</span></div>` : ""}</div>
      </section>`;
    }).join("")}</div>`;
  },

  // Stejný klíč jako skupiny v _topologyGroups(), jinak by se vybledlé spoje
  // vypočtené z device.paths netrefily do bubliny odpovídající gatewaye.
  _gatewayHubKey(path) {
    if (!path || !path.type) return "";
    if (path.type === "local") {
      const identity = path.id || path.host || path.name || LOCAL_ROUTE_ID;
      return `local:${String(identity).trim().toLowerCase()}`;
    }
    if (path.type === "gateway") {
      const identity = path.id || path.gateway_id || path.host || path.name || "default";
      return `gateway:${String(identity).trim().toLowerCase()}`;
    }
    return "";
  },

  // Seat hubs around the circle so that hubs sharing displays sit next to each
  // other. Greedy nearest-neighbour on "how many displays can both hear": good
  // enough to keep an alternative route as a short hop to a neighbour instead
  // of a chord across the whole map, and it stays stable between renders
  // because ties fall back to the incoming order.
  _orderHubsBySharedDevices(hubGroups, devices) {
    if (hubGroups.length < 3) return hubGroups;

    const reach = new Map(hubGroups.map((group) => [group.key, new Set()]));
    (devices || []).forEach((device) => {
      this._deviceTopologyPaths(device).forEach((path) => {
        const key = this._gatewayHubKey(path);
        if (reach.has(key)) reach.get(key).add(device.address);
      });
    });
    const shared = (a, b) => {
      const left = reach.get(a.key);
      const right = reach.get(b.key);
      let count = 0;
      left.forEach((address) => {
        if (right.has(address)) count += 1;
      });
      return count;
    };

    const remaining = [...hubGroups];
    // Start from the busiest hub so the densest part of the map is laid out
    // first, while the ordering still has the most freedom.
    let index = 0;
    remaining.forEach((group, i) => {
      if (reach.get(group.key).size > reach.get(remaining[index].key).size) index = i;
    });
    const ordered = [remaining.splice(index, 1)[0]];
    while (remaining.length) {
      const last = ordered[ordered.length - 1];
      let best = 0;
      let bestScore = -1;
      remaining.forEach((candidate, i) => {
        const score = shared(last, candidate);
        if (score > bestScore) {
          bestScore = score;
          best = i;
        }
      });
      ordered.push(remaining.splice(best, 1)[0]);
    }
    return ordered;
  },

  // Mysslenkova mapa: gatewaye (a lokalni BLE) jsou bubliny rozlozene do kruhu,
  // displeje jsou bubliny vejrazene do vejseku sve domovske gatewaye. Kazda
  // trasa, kterou displej hlasi (device.paths), dostane vybledly spoj; trasa,
  // po ktere prave bezi provoz (preferred_path), dostane barevny spoj navrch.
  _renderGatewayMindMap(devices, preparedGroups) {
    const groups = preparedGroups || this._topologyGroups(devices);
    const hubGroups = groups.filter((group) => group.path);
    const orphanGroup = groups.find((group) => !group.path) || null;
    const orphanDevices = orphanGroup ? orphanGroup.devices : [];
    if (!hubGroups.length && !orphanDevices.length) {
      return `<div class="inspector-empty"><ha-icon icon="mdi:graph-outline"></ha-icon><p>Zatím není dostupný žádný displej.</p></div>`;
    }

    const focusCandidate = this._gatewayMapFocusAddress;
    const focus = focusCandidate && (devices || []).some((device) => device.address === focusCandidate) ? focusCandidate : "";

    // Sirsi plocha nez puvodni ctverec - mapa ma bezet pres celou sirku obrazovky,
    // ne se skrcovat na vysku podle uzsiho pomeru stran.
    const W = 1400, H = 780;
    const cx = W / 2, cy = H / 2 - 6;
    const hubR = Math.min(W, H) * 0.28;
    const devR = Math.min(W, H) * 0.47;

    // Hub order decides how long the alternative-route lines end up being. With
    // the raw configuration order, two gateways that both hear the same display
    // could land on opposite sides of the circle, so that display's second route
    // was drawn as a line straight across the middle of the map - the single
    // biggest reason the map looked like tangled spaghetti rather than a
    // topology. Seat hubs that share displays next to each other instead.
    const orderedHubGroups = this._orderHubsBySharedDevices(hubGroups, devices);

    const hubPositions = new Map();
    orderedHubGroups.forEach((group, index) => {
      const angle = orderedHubGroups.length === 1
        ? -Math.PI / 2
        : -Math.PI / 2 + (index / orderedHubGroups.length) * Math.PI * 2;
      hubPositions.set(group.key, {
        x: cx + Math.cos(angle) * hubR,
        y: cy + Math.sin(angle) * hubR,
        angle,
        group,
      });
    });

    const devicePositions = new Map();
    hubPositions.forEach((hub) => {
      const list = hub.group.devices;
      const n = list.length;
      const spread = n <= 1 ? 0 : Math.min(Math.PI * 0.82, 0.3 + n * 0.19);
      list.forEach((entry, i) => {
        const t = n === 1 ? 0.5 : i / (n - 1);
        const angle = hub.angle - spread / 2 + t * spread;
        devicePositions.set(entry.device.address, {
          x: cx + Math.cos(angle) * devR,
          y: cy + Math.sin(angle) * devR,
        });
      });
    });
    // Displeje bez trasy nemaji kotvu u zadne gatewaye - polozi se do rady dole,
    // ať v mapě nezmizí.
    const orphanY = H - 34;
    orphanDevices.forEach((entry, i) => {
      const n = orphanDevices.length;
      const spanW = Math.min(W - 120, 70 + n * 60);
      const startX = cx - spanW / 2;
      const x = n === 1 ? cx : startX + (spanW * i) / (n - 1);
      devicePositions.set(entry.device.address, { x, y: orphanY });
    });

    // Every gateway that merely *hears* a display used to get its own faded
    // line, all the time. On a site with a few gateways that is a mesh of grey
    // lines nobody can read, and it makes a perfectly healthy display look
    // half-connected - "it catches it but doesn't connect", as it was reported.
    // Those alternatives are still worth seeing, just not all at once: they are
    // drawn for the display you click (focus), or for everything when the
    // "show backup routes" toggle is on.
    const showAlternatives = this._gatewayMapShowAlternatives === true;
    const edgesFaded = [];
    const edgesActive = [];
    (devices || []).forEach((device) => {
      const pos = devicePositions.get(device.address);
      if (!pos) return;
      const preferredKey = this._gatewayHubKey(device.preferred_path);
      const related = !focus || focus === device.address;
      // Kliknuti na displej pripojeny k vice gatewayim ma zvyraznit UPLNE
      // vsechny jeho trasy, ne jen tu aktivni - proto vybledly spoj dostane
      // navic "highlight" priznak, kdyz patri fokusovanemu displeji.
      const highlight = focus && related;
      let matchedPreferred = false;
      this._deviceTopologyPaths(device).forEach((path) => {
        const key = this._gatewayHubKey(path);
        const hub = hubPositions.get(key);
        if (!hub) return;
        const isActive = Boolean(key) && key === preferredKey;
        if (isActive) matchedPreferred = true;
        // Every route heard in the current scan is real topology and is always
        // shown. The toggle only controls retained, temporarily-unseen routes
        // from an older scan, which are useful diagnostics but can clutter a
        // busy site when displayed permanently.
        if (!isActive && path.temporarily_unseen && !showAlternatives && !(focus && related)) return;
        (isActive ? edgesActive : edgesFaded).push({ x1: hub.x, y1: hub.y, x2: pos.x, y2: pos.y, dimmed: !related, highlight: highlight && !isActive });
      });
      // Rucni zamek muze mirit na gateway, kterou displej sam nikdy nehlasil
      // (device.paths ji neobsahuje) - i tak potrebuje viditelny barevny spoj.
      if (!matchedPreferred && preferredKey && hubPositions.has(preferredKey)) {
        const hub = hubPositions.get(preferredKey);
        edgesActive.push({ x1: hub.x, y1: hub.y, x2: pos.x, y2: pos.y, dimmed: !related, highlight: false });
      }
    });

    const curve = (edge) => {
      const mx = (edge.x1 + edge.x2) / 2, my = (edge.y1 + edge.y2) / 2;
      const dx = mx - cx, dy = my - cy;
      const len = Math.hypot(dx, dy) || 1;
      const qx = mx + (dx / len) * len * 0.14;
      const qy = my + (dy / len) * len * 0.14;
      return `M${edge.x1.toFixed(1)},${edge.y1.toFixed(1)} Q${qx.toFixed(1)},${qy.toFixed(1)} ${edge.x2.toFixed(1)},${edge.y2.toFixed(1)}`;
    };
    const edgesSvg = [
      ...edgesFaded.map((edge) => `<path class="gwmap-edge gwmap-edge-faded ${edge.dimmed ? "is-dimmed" : ""} ${edge.highlight ? "is-focus-highlight" : ""}" d="${curve(edge)}"></path>`),
      ...edgesActive.map((edge) => `<path class="gwmap-edge gwmap-edge-active ${edge.dimmed ? "is-dimmed" : ""}" d="${curve(edge)}"></path>`),
    ].join("");

    const hubsSvg = [...hubPositions.values()].map((hub) => {
      const group = hub.group;
      const path = group.path;
      const local = path.type === "local";
      const gatewayObj = local ? null : (this._gateways || []).find((item) => String(item.id) === String(path.id || path.gateway_id || ""));
      const online = local ? true : Boolean(gatewayObj?.status?.ok);
      const known = local ? true : Boolean(gatewayObj);
      const stateClass = local ? "is-local" : !known ? "is-unknown" : online ? "is-online" : "is-offline";
      const related = !focus || group.devices.some((entry) => entry.device.address === focus);
      const count = group.devices.length;
      // Gateway ukazuje skutecny nahled desky (stejny jako karta v Gatewaye),
      // lokalni BLE nema desku, ta zustava na ikonce Home Assistantu.
      const hubChip = this._gatewayChipKey(gatewayObj);
      const hubBoardArt = local ? "" : (BOARD_PREVIEWS[hubChip] || BOARD_PREVIEWS.esp32);
      const hubVisual = local
        ? `<foreignObject class="gwmap-hub-icon-slot" x="-16" y="-16" width="32" height="32"><div xmlns="http://www.w3.org/1999/xhtml" class="gwmap-hub-icon"><ha-icon icon="mdi:home-assistant"></ha-icon></div></foreignObject>`
        : `<foreignObject class="gwmap-hub-board-slot" x="-34" y="-20" width="68" height="40"><div xmlns="http://www.w3.org/1999/xhtml" class="gwmap-hub-board">${hubBoardArt}</div></foreignObject>`;
      return `<g class="gwmap-hub-wrap ${related ? "" : "is-dimmed"}" transform="translate(${hub.x.toFixed(1)},${hub.y.toFixed(1)})">
        <circle class="gwmap-hub ${stateClass}" r="34"></circle>
        ${hubVisual}
        <foreignObject x="-58" y="38" width="116" height="42"><div xmlns="http://www.w3.org/1999/xhtml" class="gwmap-hub-label"><strong title="${this._escape(path.name || "Gateway")}">${this._escape(path.name || "Gateway")}</strong><small>${count} ${count === 1 ? "displej" : count < 5 ? "displeje" : "displejů"}</small></div></foreignObject>
      </g>`;
    }).join("");

    const deviceEntries = [...hubGroups.flatMap((group) => group.devices), ...orphanDevices];
    const devicesSvg = deviceEntries.map((entry) => {
      const device = entry.device;
      const pos = devicePositions.get(device.address);
      if (!pos) return "";
      const preferredKey = this._gatewayHubKey(device.preferred_path);
      const hasRoute = Boolean(preferredKey && hubPositions.has(preferredKey));
      const rssi = Number(device.preferred_path?.rssi ?? device.rssi);
      const related = !focus || focus === device.address;
      const isFocused = focus === device.address;
      const manual = device.gateway_selection === "manual" && Boolean(device.selected_gateway_id);
      const title = this._deviceTitle(device);
      return `<g class="gwmap-device-wrap ${hasRoute ? "" : "is-unrouted"} ${related ? "" : "is-dimmed"} ${isFocused ? "is-focused" : ""}" transform="translate(${pos.x.toFixed(1)},${pos.y.toFixed(1)})" data-map-focus-device="${this._escape(device.address)}">
        <rect class="gwmap-device ${manual ? "is-locked" : ""} ${hasRoute ? this._signalClass(rssi) : ""}" x="-26" y="-19" width="52" height="38" rx="9"></rect>
        <foreignObject class="gwmap-device-thumb-slot" x="-23" y="-16" width="46" height="32"><div xmlns="http://www.w3.org/1999/xhtml" class="gwmap-device-thumb">${this._renderDevicePreview(device, "mini")}</div></foreignObject>
        <text class="gwmap-device-label" y="34" text-anchor="middle">${this._escape(title)}</text>
        <title>${this._escape(title)} · ${Number.isFinite(rssi) ? `${rssi} dBm` : "bez signálu"}</title>
      </g>`;
    }).join("");

    const { scale: viewScale, x: viewX, y: viewY } = this._gatewayMapView || { scale: 1, x: 0, y: 0 };

    // On a phone the ring of gateways is cropped to its own width (it only fills the middle
    // of the wide canvas); the top 30 units keep the highest display from being clipped.
    const narrow = (this.getBoundingClientRect?.().width || W) <= 600;
    const viewBox = narrow ? `${cx - 400} -30 800 ${H + 30}` : `0 -30 ${W} ${H + 30}`;

    return `<div class="gwmap-wrap ${narrow ? "is-narrow" : ""}">
      <button class="gwmap-reset-view" data-map-reset-view title="Resetovat přiblížení a posun" aria-label="Resetovat přiblížení a posun"><ha-icon icon="mdi:image-filter-center-focus"></ha-icon></button>
      <svg class="gwmap-svg" viewBox="${viewBox}" role="img" aria-label="Myšlenková mapa gatewayí a displejů">
        <g class="gwmap-viewport" transform="translate(${viewX} ${viewY}) scale(${viewScale})">
          <g class="gwmap-edges">${edgesSvg}</g>
          <g class="gwmap-devices">${devicesSvg}</g>
          <g class="gwmap-hubs">${hubsSvg}</g>
        </g>
      </svg>
      <div class="gwmap-legend">
        <span><i class="gwmap-legend-dot is-online"></i>Gateway</span>
        <span><i class="gwmap-legend-dot is-local"></i>Bluetooth Home Assistantu</span>
        <span><i class="gwmap-legend-line is-active"></i>Právě obsluhuje</span>
        <span><i class="gwmap-legend-line is-faded"></i>Záložní trasa (jen slyší)</span>
        <label class="gwmap-legend-toggle" title="Zobrazí i dříve naměřené trasy, které aktuální scan právě nepotvrdil."><input type="checkbox" data-map-show-alternatives ${showAlternatives ? "checked" : ""}>Zobrazit dříve viděné trasy</label>
        <span class="gwmap-legend-hint"><ha-icon icon="mdi:cursor-default-click-outline"></ha-icon>Klikněte na displej a uvidíte všechny jeho trasy</span>
        <span class="gwmap-legend-hint"><ha-icon icon="mdi:mouse-move-vertical"></ha-icon>Kolečko = zoom, levé tlačítko = posun</span>
        <span class="gwmap-legend-hint gwmap-touch-hint"><ha-icon icon="mdi:cursor-move"></ha-icon>Dvěma prsty mapu přiblížíte a posunete</span>
        ${focus ? `<button class="gwmap-legend-clear" data-map-focus-device="">Zrušit zvýraznění</button>` : ""}
      </div>
    </div>`;
  },

  // Kazdy _render() nahrazuje cely .page element novym uzlem, takze primo
  // navesene listenery na <svg> zaniknou spolu s nim - nevadi, ty se pripoji
  // znovu pri kazdem _bind(). Listenery na window ale prezivaji stary uzel,
  // proto se pred pripojenim noveho pruvodce vzdy nejdriv odpoji ty predchozi
  // (viz volani v _bind()), jinak by se hromadily donekonecna.
  _bindGatewayMapViewport(svg) {
    const view = this._gatewayMapView || (this._gatewayMapView = { scale: 1, x: 0, y: 0 });
    const viewport = svg.querySelector(".gwmap-viewport");
    const clampScale = (value) => Math.min(12, Math.max(0.5, value));
    const applyView = () => {
      if (viewport) viewport.setAttribute("transform", `translate(${view.x} ${view.y}) scale(${view.scale})`);
    };
    const svgPoint = (event) => {
      const point = svg.createSVGPoint();
      point.x = event.clientX;
      point.y = event.clientY;
      const ctm = svg.getScreenCTM();
      return ctm ? point.matrixTransform(ctm.inverse()) : { x: 0, y: 0 };
    };
    svg.addEventListener("wheel", (event) => {
      event.preventDefault();
      // Bod pod kurzorem musi zustat na miste - dopocita se v prostoru PRED
      // zmenou meritka a nove translate se od nej odvodi zpetne.
      const before = svgPoint(event);
      const localX = (before.x - view.x) / view.scale;
      const localY = (before.y - view.y) / view.scale;
      view.scale = clampScale(view.scale * (event.deltaY < 0 ? 1.12 : 1 / 1.12));
      view.x = before.x - localX * view.scale;
      view.y = before.y - localY * view.scale;
      applyView();
    }, { passive: false });
    svg.addEventListener("dblclick", () => {
      view.scale = 1;
      view.x = 0;
      view.y = 0;
      applyView();
    });
    let panState = null;
    let suppressClick = false;
    svg.addEventListener("mousedown", (event) => {
      if (event.button !== 0) return;
      event.preventDefault();
      const start = svgPoint(event);
      panState = { startX: start.x, startY: start.y, originX: view.x, originY: view.y };
      svg.classList.add("is-panning");
    });
    this._gwmapPanMove = (event) => {
      if (!panState) return;
      const current = svgPoint(event);
      if (Math.hypot(current.x - panState.startX, current.y - panState.startY) > 2) suppressClick = true;
      view.x = panState.originX + (current.x - panState.startX);
      view.y = panState.originY + (current.y - panState.startY);
      applyView();
    };
    this._gwmapPanEnd = () => {
      if (!panState) return;
      panState = null;
      svg.classList.remove("is-panning");
      window.setTimeout(() => { suppressClick = false; }, 0);
    };
    svg.addEventListener("click", (event) => {
      if (!suppressClick) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    }, true);
    window.addEventListener("mousemove", this._gwmapPanMove);
    window.addEventListener("mouseup", this._gwmapPanEnd);
    // Touch: one finger still scrolls the page, two fingers pinch to zoom and drag the map.
    let pinch = null;
    const touchPair = (event) => {
      const a = svgPoint(event.touches[0]);
      const b = svgPoint(event.touches[1]);
      return { dist: Math.hypot(a.x - b.x, a.y - b.y) || 1, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    };
    svg.addEventListener("touchstart", (event) => {
      pinch = event.touches.length === 2 ? { ...touchPair(event), scale: view.scale, vx: view.x, vy: view.y } : null;
    }, { passive: true });
    svg.addEventListener("touchmove", (event) => {
      if (!pinch || event.touches.length !== 2) return;
      event.preventDefault();
      const now = touchPair(event);
      const scale = clampScale(pinch.scale * (now.dist / pinch.dist));
      const localX = (pinch.x - pinch.vx) / pinch.scale;
      const localY = (pinch.y - pinch.vy) / pinch.scale;
      view.scale = scale;
      view.x = now.x - localX * scale;
      view.y = now.y - localY * scale;
      applyView();
    }, { passive: false });
    svg.addEventListener("touchend", () => { pinch = null; }, { passive: true });
    svg.addEventListener("touchcancel", () => { pinch = null; }, { passive: true });
  },

  _renderFlashResult() {
    if (!this._flashResult) return "";
    const running = this._flashResult.ok === null || ["queued", "running", "provisioning"].includes(this._flashResult.status);
    const cls = running ? "warn" : this._flashResult.ok ? "good" : "bad";
    const statusText = running ? "Probíhá nahrávání..." : this._flashResult.ok ? "Dokončeno" : "Chyba";
    const message = running
      ? `Flash probíhá: ${this._flashResult.status || "running"}`
      : this._flashResult.ok ? "ESP32 gateway byla úspěšně flashnuta a Wi-Fi konfigurace odeslána." : `${this._flashResult.firmware_flashed ? "Firmware je nahraný. Nastavení Wi-Fi selhalo" : "Flash selhal"}: ${this._flashResult.error || "neznámý problém"}`;
    const log = (this._flashResult.log || []).join("\n");
    const progress = Number(this._flashResult.progress);
    const bar = running && Number.isFinite(progress) && progress > 0
      ? `<div class="ota-progress"><span style="width:${Math.max(0, Math.min(100, progress))}%"></span></div>`
      : "";
    return `<div class="gateway-terminal-window">
      <div class="terminal-header">
        <span class="terminal-dots"><i></i><i></i><i></i></span>
        <span class="terminal-title"><ha-icon icon="mdi:console-line"></ha-icon>Konzole nahrávání firmware</span>
        <span class="pill ${cls}">${statusText}</span>
      </div>
      <div class="terminal-status-msg ${cls}">
        <ha-icon icon="${running ? "mdi:sync" : this._flashResult.ok ? "mdi:check-circle" : "mdi:alert-circle"}" class="${running ? "spin" : ""}"></ha-icon>
        <span>${this._escape(message)}</span>
      </div>
      ${bar}
      ${log ? `<pre class="gateway-log">${this._escape(log)}</pre>` : ""}
    </div>`;
  },

  _renderSerialResult() {
    if (!this._serialResult) return "";
    const running = this._serialResult.ok === null;
    const cls = running ? "warn" : this._serialResult.ok ? "good" : "bad";
    const statusText = running ? "Ověřuji USB..." : this._serialResult.ok ? "Odpověď přijata" : "Bez odpovědi";
    const payload = this._serialResult.payload || {};
    const message = running
      ? "Čekám na odpověď ESP32 přes USB serial..."
      : this._serialResult.ok ? "ESP32 odpovídá přes USB serial." : `USB diagnostika selhala: ${this._serialResult.error || "bez odpovědi"}`;
    const facts = payload && Object.keys(payload).length
      ? `<div class="terminal-facts">
          <span><ha-icon icon="mdi:chip"></ha-icon>FW ${this._escape(payload.firmware || "-")}</span>
          <span><ha-icon icon="mdi:wifi"></ha-icon>SSID ${this._escape(payload.stored_ssid || "-")}</span>
          <span class="${payload.wifi_connected ? "good" : "warn"}"><ha-icon icon="mdi:ip-network"></ha-icon>${payload.wifi_connected ? `IP ${this._escape(payload.ip || "-")}` : "Wi-Fi neobsazeno"}</span>
          <span>${signalChip(payload.wifi_rssi, { text: `RSSI ${payload.wifi_rssi ?? "-"} dBm` })}</span>
        </div>`
      : "";
    const log = (this._serialResult.log || []).join("\n");
    return `<div class="gateway-terminal-window">
      <div class="terminal-header">
        <span class="terminal-dots"><i></i><i></i><i></i></span>
        <span class="terminal-title"><ha-icon icon="mdi:console-network"></ha-icon>Sériová diagnostika USB</span>
        <span class="pill ${cls}">${statusText}</span>
      </div>
      <div class="terminal-status-msg ${cls}">
        <ha-icon icon="${running ? "mdi:sync" : this._serialResult.ok ? "mdi:check-circle" : "mdi:alert-circle"}" class="${running ? "spin" : ""}"></ha-icon>
        <span>${this._escape(message)}</span>
      </div>
      ${facts}
      ${log ? `<pre class="gateway-log">${this._escape(log)}</pre>` : ""}
    </div>`;
  },

  _renderOtaResult() {
    if (!this._otaResult) return "";
    const running = this._otaResult.ok === null || !["done", "failed"].includes(this._otaResult.status);
    const cls = running ? "warn" : this._otaResult.ok ? "good" : "bad";
    const progress = Math.max(0, Math.min(100, Number(this._otaResult.progress) || 0));
    const message = running
      ? `OTA aktualizace: ${this._escape(this._otaResult.status || "priprava")} (${progress} %)`
      : this._otaResult.ok
        ? `OTA dokonceno. Gateway bezi na ${this._escape(this._otaResult.reported_version || this._otaResult.target_version || "novem firmware")}.`
        : `OTA selhalo: ${this._escape(this._otaResult.error || "neznamy problem")}`;
    const log = (this._otaResult.log || []).join("\n");
    return `<div class="send-result"><span class="pill ${cls}">${message}</span><div class="ota-progress"><span style="width:${progress}%"></span></div>${log ? `<pre class="gateway-log">${this._escape(log)}</pre>` : ""}</div>`;
  },

  _renderNoSerialPortsWarning() {
    if (!this._serialPortsLoaded || this._serialPorts.length) return "";
    return `<div class="gateway-alert-card gateway-alert-compact is-warning">
      <span class="alert-icon-wrap"><ha-icon icon="mdi:usb-port-down"></ha-icon></span>
      <div><strong>USB port nebyl nalezen</strong><small>Připojte ESP32 datovým kabelem přímo ke stroji s Home Assistantem a zvolte Načíst porty.</small></div>
    </div>`;
  },

  _gatewayWebUrl(gateway) {
    const status = gateway?.status || {};
    const raw = String(status.ip || gateway?.host || "").trim();
    if (!raw) return "";
    const candidate = /^https?:\/\//i.test(raw) ? raw : `http://${raw}`;
    try {
      const url = new URL(candidate);
      return ["http:", "https:"].includes(url.protocol) ? url.href.replace(/\/$/, "") : "";
    } catch (_err) {
      return "";
    }
  },

  _gatewayConnectedDisplays(gateway) {
    const gatewayId = String(gateway?.id || "");
    const hosts = new Set([
      gateway?.host,
      gateway?.status?.ip,
      gateway?.status?.hostname,
    ].map((value) => this._normalizeGatewayIdentity(value)).filter(Boolean));
    return (this._result?.devices || []).filter((device) => {
      if (device.gateway_selection === "manual" && device.selected_gateway_id) {
        return String(device.selected_gateway_id) === gatewayId;
      }
      const path = device.preferred_path || null;
      return path?.type === "gateway"
        && (String(path.id || path.gateway_id || "") === gatewayId
          || hosts.has(this._normalizeGatewayIdentity(path.host)));
    });
  },

  _gatewayActiveJob(gateway) {
    const resource = `gateway:${String(gateway?.id || "")}`;
    return (this._queue?.jobs || []).find((job) =>
      job.resource === resource && ["queued", "writing"].includes(job.status)
    ) || null;
  },

  _formatGatewayUptime(value) {
    const seconds = Math.max(0, Math.floor(Number(value || 0) / 1000));
    if (!seconds) return "-";
    const days = Math.floor(seconds / 86400);
    const hours = Math.floor((seconds % 86400) / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    return days ? `${days} d ${hours} h` : hours ? `${hours} h ${minutes} min` : `${minutes} min`;
  },

  _renderGatewayCards() {
    if (!this._gateways.length) {
      return `<div class="gateway-panel gateway-empty"><span><ha-icon icon="mdi:router-wireless-off"></ha-icon></span><div><h2>Zatím nemáte žádnou gateway</h2><p>Gateway je malá krabička, která posílá obsah na displeje i přes zdi. Bez ní fungují displeje do 10 metrů od Home Assistantu.</p></div><span class="gateway-empty-actions"><button data-gateway-tab="discover"><ha-icon icon="mdi:radar"></ha-icon>Najít v síti</button><button class="secondary" data-gateway-tab="create"><ha-icon icon="mdi:usb-flash-drive-outline"></ha-icon>Nastavit přes USB</button></span></div>`;
    }
    return `<div class="gateway-card-grid">${this._gateways.map((gateway) => {
      const status = gateway.status || {};
      const online = status.ok === true;
      const unknown = status.ok === null || status.ok === undefined;
      const watch = this._gwd?.[gateway.id] || null;
      const restarting = watch?.state === "restarting";
      const stuck = online && watch?.state === "stuck";
      const suspected = online && watch?.state === "suspected";
      const troubled = restarting || stuck || suspected;
      const stateClass = troubled ? "stuck" : online ? "online" : unknown ? "unknown" : "offline";
      const stateText = restarting ? this._gwdText("Restartuje se") : stuck ? this._gwdText("Zaseknutá") : suspected ? this._gwdText("Podezřelá") : online ? "Online" : unknown ? "Zjišťuji…" : "Neodpovídá";
      const otaReady = online && status.ota_supported === true;
      const currentFirmware = CURRENT_GATEWAY_FIRMWARES.has(String(status.firmware || "").trim());
      const otaLabel = currentFirmware ? "Aktuální" : otaReady ? "Aktualizovat" : "Vyžaduje USB";
      const editing = this._editingGatewayId === gateway.id;
      const wifiRssi = Number(status.wifi_rssi);
      const pro = this._isProGateway(gateway);
      const proInfo = pro ? this._gatewayProInfo(gateway) : null;
      // Bez (správného) tokenu služba na Pi odpovídá jen identitou a nic neprovede.
      const proNeedsToken = pro && (status.unauthorized === true || (online && status.auth_required === true && status.authorized === false));
      const proTokenForm = proNeedsToken
        ? `<div class="gw-pro-pair"><p class="gateway-note is-warn"><ha-icon icon="mdi:key-outline"></ha-icon><span><b>${status.unauthorized ? "Párovací token nesedí." : "Gateway čeká na spárování."}</b> Zadejte token ze služby na Raspberry Pi.</span></p><div class="gw-rename-row"><input type="password" autocomplete="off" data-gateway-token-input="${this._escape(gateway.id)}" placeholder="Párovací token" aria-label="Párovací token"><button type="button" class="studio-btn is-primary-soft" data-gateway-token-save="${this._escape(gateway.id)}" ${this._gatewayBusy ? "disabled" : ""}>Spárovat</button></div></div>`
        : "";
      const chip = pro ? "DRATEK Gateway PRO" : String(status.chip || "ESP32").toUpperCase().replace("ESP32S3", "ESP32-S3");
      // Náhled desky se řídí čipem hlášeným firmwarem (nebo nalezeným čipem);
      // neznámý čip spadne na ESP32.
      const boardChip = this._gatewayChipKey(gateway);
      const boardPreview = BOARD_PREVIEWS[boardChip] || BOARD_PREVIEWS.esp32;
      const webUrl = this._gatewayWebUrl(gateway);
      const displays = this._gatewayConnectedDisplays(gateway);
      const activeJob = this._gatewayActiveJob(gateway);
      const routingAvailable = online && !activeJob;
      // Úloha nese jen adresu. Bez dohledání displeje by karta ukazovala holou
      // MAC, zatímco fronta i mapa na stejný displej píšou jeho název.
      const activeAddress = String(activeJob?.address || "").toUpperCase();
      const activeDevice = activeJob
        ? (this._result?.devices || []).find((item) => String(item.address || "").toUpperCase() === activeAddress)
        : null;
      const activeTitle = activeDevice ? this._deviceTitle(activeDevice) : activeAddress;
      const routingText = !online
        ? "Neodpovídá – nelze přes ni posílat"
        : activeJob?.status === "writing"
        ? `Odesílá na ${activeTitle}`
        : activeJob ? `Čeká na odeslání: ${activeTitle}` : "Volná pro další displej";
      const routingClass = activeJob ? "is-busy" : routingAvailable ? "is-free" : "is-unavailable";
      const displayNames = displays.slice(0, 3).map((device) => this._deviceTitle(device)).join(" · ");
      // Deska drží celý levý sloupec, vpravo jde identita -> kapacita -> fakta ->
      // akce. Dřív byla karta sedm bloků nad sebou a přerostla 690 px.
      const fact = (icon, label, value, extra = "") =>
        `<div class="gateway-fact"><ha-icon icon="${icon}"></ha-icon><div><small>${label}</small><strong>${value}</strong></div>${extra}</div>`;
      const iconAction = (attr, icon, label, cls = "", disabled = false) =>
        `<button class="gateway-icon-action ${cls}" data-gateway-${attr}="${this._escape(gateway.id)}" title="${label}" aria-label="${label}" ${disabled ? "disabled" : ""}><ha-icon icon="${icon}"></ha-icon></button>`;
      // Karta shora dolů: velký nahled desky + stav, pod nim jmeno a napadne
      // pasmo kapacity, pak uz jen dva klicove udaje (displeje, signal) -
      // IP a firmware presly do sbaleneho detailu, tam patri jako technikalie.
      const metaDisplays = `${displays.length} ${displays.length === 1 ? "displej" : displays.length >= 2 && displays.length <= 4 ? "displeje" : "displejů"}`;
      const signalWords = Number.isFinite(wifiRssi) ? (wifiRssi >= -60 ? "Silný signál" : wifiRssi >= -80 ? "Dobrý signál" : "Slabý signál") : "Signál neznámý";
      const updateTo = [...CURRENT_GATEWAY_FIRMWARES][0].replace(/-gateway$/, "");
      const updateFrom = String(status.firmware || "").replace(/-gateway$/, "");
      const needsUpdate = online && !currentFirmware && Boolean(String(status.firmware || "").trim());
      const chipTone = troubled ? "is-warn" : online ? "is-ok" : unknown ? "is-neutral" : "is-bad";
      const chipIcon = restarting ? "restart" : stuck ? "alert-outline" : suspected ? "help-circle-outline" : online ? "check" : unknown ? "progress-clock" : "alert-circle-outline";
      return `<article class="gateway-compact-card gw-card ${stateClass} ${routingClass}">
        <div class="gw-art" aria-hidden="true">${boardPreview}</div>
        <header class="gw-top">
          <span class="gw-ico"><ha-icon icon="mdi:router-wireless"></ha-icon></span>
          <div class="gw-name">${editing
            ? `<div class="gateway-name-edit"><input data-gateway-name-input="${this._escape(gateway.id)}" value="${this._escape(this._gatewayNameDraft)}"><button class="icon-btn" data-gateway-name-save="${this._escape(gateway.id)}" title="Uložit název"><ha-icon icon="mdi:check"></ha-icon></button><button class="icon-btn secondary" data-gateway-name-cancel title="Zrušit"><ha-icon icon="mdi:close"></ha-icon></button></div>`
            : pro
            ? `<h3>${this._escape(chip)}</h3><span>${this._escape(gateway.name)} · ${this._escape(proInfo.model)}</span><span class="gw-pro-line">${this._escape([status.ip || gateway.host || status.hostname || "", proInfo.adapterText].filter(Boolean).join(" · "))}</span>`
            : `<h3>${this._escape(gateway.name)}</h3><span>${this._escape(chip)} · ${this._escape(status.ip || gateway.host || status.hostname || "")}</span>`}</div>
          <span class="studio-chip ${chipTone}"><ha-icon icon="mdi:${chipIcon}"></ha-icon>${stateText}</span>
        </header>
        ${pro ? "" : this._renderGatewayWatchdogNote(watch)}
        ${pro && !online && !unknown
          ? `<p class="gateway-note is-bad"><ha-icon icon="mdi:router-wireless-off"></ha-icon><span><b>Služba na Raspberry Pi se nehlásí.</b> Zkontrolujte, že Pi běží, je v síti a že je spuštěná služba DRATEK Gateway.</span></p>`
          : pro
          ? `<div class="gw-meta gw-pro-meta"><span><ha-icon icon="mdi:progress-upload"></ha-icon>${proInfo.max ? `Přenáší ${proInfo.transferring} z ${proInfo.max}` : `Přenáší ${proInfo.transferring}`}</span><span><ha-icon icon="mdi:timer-sand"></ha-icon>Čeká ${proInfo.waiting}</span>${proInfo.connecting ? `<span><ha-icon icon="mdi:bluetooth-connect"></ha-icon>Připojuje ${proInfo.connecting}</span>` : ""}${proInfo.radioDown ? `<span class="gw-pro-bad"><ha-icon icon="mdi:bluetooth-off"></ha-icon>Rádio nedostupné</span>` : proInfo.radioDegraded ? `<span class="gw-pro-warn"><ha-icon icon="mdi:bluetooth-audio"></ha-icon>Rádio zpomalené</span>` : ""}${proInfo.capacityReduced ? `<span class="gw-pro-warn"><ha-icon icon="mdi:arrow-collapse-down"></ha-icon>Kapacita snížena na ${proInfo.max}</span>` : ""}${proInfo.lastError ? `<span class="gw-pro-bad" title="${this._escape(proInfo.lastError)}"><ha-icon icon="mdi:alert-outline"></ha-icon>Chyba: ${this._escape(proInfo.lastError.slice(0, 60))}</span>` : ""}${proInfo.updated ? `<span><ha-icon icon="mdi:clock-outline"></ha-icon>Aktualizováno ${this._escape(proInfo.updated)}</span>` : ""}${proInfo.version ? `<span><ha-icon icon="mdi:tag-outline"></ha-icon>Verze služby ${this._escape(proInfo.version)}</span>` : ""}</div>${proTokenForm}${online && !proNeedsToken ? `<div class="gw-pro-actions"><button type="button" class="studio-btn is-primary-soft" data-gateway-scan="${this._escape(gateway.id)}" ${this._gatewayBusy ? "disabled" : ""}><ha-icon icon="mdi:radar"></ha-icon>Vyhledat displeje</button></div>` : ""}`
          : !online && !unknown && !restarting
          ? `<p class="gateway-note is-bad"><ha-icon icon="mdi:router-wireless-off"></ha-icon><span><b>Gateway se nehlásí.</b> Zkontrolujte, že je zapojená do napájení (svítí LED). Po zapojení se připojí sama do 1 minuty.</span></p>`
          : `<div class="gw-meta"><span><ha-icon icon="mdi:monitor"></ha-icon>Obsluhuje ${metaDisplays}</span><span class="gw-meta-st">${signalChip(wifiRssi)}</span>${this._formatGatewayUptime(status.uptime_ms) === "-" ? "" : `<span><ha-icon icon="mdi:clock-outline"></ha-icon>Běží ${this._escape(this._formatGatewayUptime(status.uptime_ms))}</span>`}${activeJob ? `<span class="gw-busy"><ha-icon icon="mdi:progress-upload"></ha-icon>${this._escape(routingText)}</span>` : ""}</div>`}${online && displayNames ? `<p class="gw-names"><ha-icon icon="mdi:tablet-dashboard"></ha-icon>${this._escape(displayNames)}${displays.length > 3 ? ` +${displays.length - 3}` : ""}</p>` : ""}
        ${needsUpdate && !pro ? `<div class="gw-update"><span><b>Je dostupná aktualizace</b><small>Verze ${this._escape(updateFrom)} → ${this._escape(updateTo)}</small></span><button type="button" class="studio-btn" data-gateway-ota="${this._escape(gateway.id)}" ${this._gatewayBusy || !otaReady ? "disabled" : ""}>${otaReady ? "Aktualizovat" : "Vyžaduje USB"}</button></div>` : ""}
        ${pro ? "" : this._renderGatewayWatchdog(gateway, watch)}
        <details class="gateway-diagnostics"><summary><ha-icon icon="mdi:information-outline"></ha-icon>${pro ? "Diagnostika" : "Technické informace"}<ha-icon class="gateway-diagnostics-caret" icon="mdi:chevron-down"></ha-icon></summary>${pro ? `<div class="gateway-diagnostic-grid"><span class="${webUrl ? "has-action" : ""}"><ha-icon icon="mdi:ip-network-outline"></ha-icon><div><small>IP adresa</small><strong>${this._escape(status.ip || gateway.host || "-")}</strong></div></span><span><ha-icon icon="mdi:tag-outline"></ha-icon><div><small>Verze služby</small><strong>${this._escape(proInfo.version || "-")}</strong></div></span><span><ha-icon icon="mdi:timer-outline"></ha-icon><div><small>Doba běhu</small><strong>${this._formatGatewayUptime(status.uptime_ms)}</strong></div></span><span><ha-icon icon="mdi:bluetooth"></ha-icon><div><small>Rádio</small><strong>${proInfo.radioDown ? "Nedostupné" : status.ble_initialized === true ? "Aktivní" : "-"}</strong></div></span><span><ha-icon icon="mdi:raspberry-pi"></ha-icon><div><small>Model</small><strong>${this._escape(proInfo.model)}</strong></div></span><span><ha-icon icon="mdi:swap-horizontal"></ha-icon><div><small>Souběžné přenosy</small><strong>${proInfo.max ? `${proInfo.active} / ${proInfo.max}` : "-"}</strong></div></span></div>` : `<div class="gateway-diagnostic-grid"><span class="${webUrl ? "has-action" : ""}"><ha-icon icon="mdi:ip-network-outline"></ha-icon><div><small>IP adresa</small><strong>${this._escape(status.ip || gateway.host || "-")}</strong></div>${webUrl ? `<button class="gateway-fact-open" data-gateway-open="${this._escape(webUrl)}" title="Otevřít web gatewaye" aria-label="Otevřít web gatewaye"><ha-icon icon="mdi:open-in-new"></ha-icon></button>` : ""}</span><span><ha-icon icon="mdi:memory"></ha-icon><div><small>Firmware</small><strong>${this._escape(status.firmware || "-")}${currentFirmware ? `<ha-icon class="gateway-fact-ok" icon="mdi:check-decagram" title="Aktuální firmware"></ha-icon>` : ""}</strong></div></span><span><ha-icon icon="mdi:timer-outline"></ha-icon><div><small>Doba běhu</small><strong>${this._formatGatewayUptime(status.uptime_ms)}</strong></div></span><span><ha-icon icon="mdi:bluetooth"></ha-icon><div><small>BLE</small><strong>${status.ble_initialized === true ? "Aktivní" : status.ble_initialized === false ? "Čeká" : "-"}</strong></div></span><span><ha-icon icon="mdi:wifi-alert"></ha-icon><div><small>Výpadky Wi-Fi</small><strong>${this._escape(status.wifi_disconnect_count ?? "-")}</strong></div></span><span><ha-icon icon="mdi:chip"></ha-icon><div><small>Volná paměť</small><strong>${this._escape(status.free_heap ?? "-")}</strong></div></span><span><ha-icon icon="mdi:restart"></ha-icon><div><small>Restart</small><strong>${this._escape(status.reset_reason || "-")}</strong></div></span></div>`}<div class="gateway-icon-actions">
            ${iconAction("scan", "mdi:radar", "Spustit BLE scan", "", this._gatewayBusy)}
            ${iconAction("rename", "mdi:pencil-outline", "Přejmenovat gateway", "", this._gatewayBusy || editing)}
            ${iconAction("refresh", "mdi:refresh", "Načíst stav gatewaye", "", this._gatewayBusy)}
            ${iconAction("delete", "mdi:trash-can-outline", "Smazat gateway", "is-danger", this._gatewayBusy)}
          </div></details>
      </article>`;
    }).join("")}
      <article class="gateway-compact-card gw-card gw-add">
        <span class="gw-ico"><ha-icon icon="mdi:plus"></ha-icon></span>
        <h3>Přidat gateway</h3>
        <p>Gateway je malá krabička, která posílá obsah na displeje i přes zdi. Najdeme ji v síti nebo ji nastavíte přes USB.</p>
        <div class="gw-add-actions"><button type="button" class="studio-btn is-primary-soft" data-gw-step="choose">Přidat gateway</button></div>
      </article>
    </div>`;
  },

  _renderGatewayDevices(devices) {
    return `<table><thead><tr><th>Adresa</th><th>Nazev</th><th>RSSI</th><th>DRATEK</th></tr></thead><tbody>${devices.map((device) => `<tr><td>${this._escape(device.address || "")}</td><td>${this._escape(device.name || "")}</td><td>${this._escape(device.rssi ?? "")}</td><td>${device.dratek ? "ano" : "ne"}</td></tr>`).join("")}</tbody></table>`;
  },
};

// Texty karty a průvodce pro DRATEK Gateway PRO (Raspberry Pi). Panel je psaný
// česky; anglicky se vykresluje přes tyto slovníky.
registerRedesignStrings({
  "DRATEK Gateway PRO": "DRATEK Gateway PRO",
  "DRATEK Gateway PRO · Raspberry Pi": "DRATEK Gateway PRO · Raspberry Pi",
  "Diagnostika": "Diagnostics",
  "Vyhledat displeje": "Find displays",
  "Rádio nedostupné": "Radio unavailable",
  "Rádio zpomalené": "Radio degraded",
  "Vyhledat v síti": "Find on the network",
  "Token ze služby na Raspberry Pi": "Token from the service on the Raspberry Pi",
  "Párovací token nesedí.": "The pairing token does not match.",
  "Gateway čeká na spárování.": "The gateway is waiting to be paired.",
  "Zadejte token ze služby na Raspberry Pi.": "Enter the token from the service on the Raspberry Pi.",
  "Párovací token": "Pairing token",
  "Spárovat": "Pair",
  "Gateway byla spárována.": "The gateway has been paired.",
  "Souběžné přenosy": "Concurrent transfers",
  "Verze služby": "Service version",
  "Rádio": "Radio",
  "Aktivní": "Active",
  "Nedostupné": "Unavailable",
  "Služba na Raspberry Pi se nehlásí.": "The service on the Raspberry Pi is not answering.",
  "Zkontrolujte, že Pi běží, je v síti a že je spuštěná služba DRATEK Gateway.": "Check that the Pi is running, is on the network and that the DRATEK Gateway service is started.",
  "Samostatná brána na Raspberry Pi s ethernetem. Zapisuje na více displejů současně a nahrazuje ruční rozdělování.": "A standalone gateway on a Raspberry Pi with Ethernet. It writes to several displays at once, so there is no manual splitting.",
  "Nainstalujte službu na Raspberry Pi podle návodu.": "Install the service on the Raspberry Pi following the guide.",
  "Pi musí být ve stejné síti jako Home Assistant.": "The Pi must be on the same network as Home Assistant.",
  "Pak ji vyhledejte v síti, nebo zadejte adresu ručně.": "Then find it on the network or enter its address by hand.",
  "Přidat ručně": "Add manually",
  "Návod instalace služby": "Service installation guide",
  "Bez USB a bez Wi-Fi nastavení: nahrávání firmwaru ani Web Serial se u této brány nepoužívá.": "No USB and no Wi-Fi setup: firmware flashing and Web Serial are not used for this gateway.",
  "Brána na Raspberry Pi pro dávky displejů. Službu instalujete na Pi, ne přes USB.": "A Raspberry Pi gateway for batches of displays. You install the service on the Pi, not over USB.",
}, [
  [/^Přenáší (\d+) z (\d+)$/, (_m, a, b) => `Transferring ${a} of ${b}`],
  [/^Přenáší (\d+)$/, (_m, a) => `Transferring ${a}`],
  [/^Čeká (\d+)$/, (_m, n) => `Waiting ${n}`],
  [/^Připojuje (\d+)$/, (_m, n) => `Connecting ${n}`],
  [/^Kapacita snížena na (\d+)$/, (_m, n) => `Capacity reduced to ${n}`],
  [/^Chyba: (.+)$/, (_m, e) => `Error: ${e}`],
  [/^Aktualizováno (.+)$/, (_m, t) => `Updated ${t}`],
  [/^Verze služby (.+)$/, (_m, v) => `Service version ${v}`],
]);
