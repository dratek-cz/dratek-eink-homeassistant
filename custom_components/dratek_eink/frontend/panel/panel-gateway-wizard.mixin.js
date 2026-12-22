// "Přidat gateway": one guided flow instead of the old bare list.
//
//   choose  ->  find (search the network)  |  manual (type an address)  |  USB (the existing flash wizard)
//   find    ->  cards for what was found, with the board's picture; "Přidat" stores it
//   done    ->  confirmation, optional rename, a quick test, next steps
//
// Nothing here talks to the backend in a new way: it drives the commands the panel always used
// (gateways/discover, gateways/add, gateways/rename, gateways/list) through the existing helpers.

import { CURRENT_GATEWAY_FIRMWARES } from "./panel-constants.js?v=1.1.1-beta.2";

const ART = {
  find: `<svg viewBox="0 0 120 80" aria-hidden="true"><circle cx="60" cy="40" r="10" fill="currentColor"/><circle cx="60" cy="40" r="22" fill="none" stroke="currentColor" stroke-width="3" opacity=".6"/><circle cx="60" cy="40" r="34" fill="none" stroke="currentColor" stroke-width="3" opacity=".3"/><path d="M60 40 L92 18" stroke="currentColor" stroke-width="4" stroke-linecap="round"/></svg>`,
  manual: `<svg viewBox="0 0 120 80" aria-hidden="true"><rect x="10" y="14" width="100" height="30" rx="8" fill="none" stroke="currentColor" stroke-width="3"/><path d="M22 29h6M34 29h6M46 29h6M58 29h14" stroke="currentColor" stroke-width="4" stroke-linecap="round"/><path d="M20 60h80" stroke="currentColor" stroke-width="3" stroke-linecap="round" opacity=".45"/><path d="M20 70h50" stroke="currentColor" stroke-width="3" stroke-linecap="round" opacity=".3"/></svg>`,
  pro: `<svg viewBox="0 0 120 80" aria-hidden="true"><rect x="14" y="12" width="92" height="56" rx="8" fill="none" stroke="currentColor" stroke-width="3"/><rect x="52" y="26" width="26" height="26" rx="2" fill="currentColor" opacity=".75"/><path d="M22 22h22M22 30h14M84 24h14M84 32h14M84 40h14" stroke="currentColor" stroke-width="3" stroke-linecap="round" opacity=".5"/><circle cx="24" cy="56" r="3" fill="currentColor"/><circle cx="34" cy="56" r="3" fill="currentColor" opacity=".5"/></svg>`,
  usb: `<svg viewBox="0 0 120 80" aria-hidden="true"><rect x="8" y="26" width="64" height="28" rx="4" fill="none" stroke="currentColor" stroke-width="3"/><rect x="72" y="33" width="26" height="14" rx="2" fill="currentColor"/><path d="M98 40h12" stroke="currentColor" stroke-width="4" stroke-linecap="round"/><circle cx="22" cy="40" r="4" fill="currentColor"/><path d="M34 34h28M34 40h28M34 46h20" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" opacity=".6"/></svg>`,
};

// Návod k instalaci služby DRATEK Gateway PRO na Raspberry Pi leží v repozitáři integrace.
export const PRO_GUIDE_URL = "https://github.com/dratek-cz/dratek-eink-homeassistant/blob/main/linux-gateway/README.md";

export const gatewayWizardMixin = {
  _gwFirmwareLabel(firmware) {
    return String(firmware || "").replace(/-gateway$/, "") || "neznámá";
  },

  _gwNeedsUpdate(firmware) {
    const value = String(firmware || "").trim();
    return Boolean(value) && !CURRENT_GATEWAY_FIRMWARES.has(value);
  },

  _gwBoard(item) {
    return this._boardPreviewFor?.(item?.chip || item?.board || item?.status?.chip || "") || "";
  },

  _gwChipLabel(item) {
    if (this._isProGateway?.(item)) return "DRATEK Gateway PRO";
    const raw = String(item?.chip || item?.board || item?.status?.chip || "ESP32").toUpperCase().replace("ESP32S3", "ESP32-S3");
    return raw;
  },

  _renderGatewayWizard() {
    const step = this._gwStep || "choose";
    const head = (title, text) => `<header class="gw-wiz-head"><h2>${title}</h2>${text ? `<p>${text}</p>` : ""}</header>`;
    if (step === "find") return this._renderGwFind(head);
    if (step === "manual") return this._renderGwManual(head);
    if (step === "done") return this._renderGwDone(head);
    if (step === "pro") return this._renderGwPro(head);
    const card = (id, art, title, text, tag) => `<button type="button" class="gw-choice" data-gw-step="${id}"><span class="gw-choice-art">${art}</span><strong>${title}${tag ? `<em>${tag}</em>` : ""}</strong><small>${text}</small></button>`;
    return `<div class="gw-wiz">
      ${head("Jak chcete gateway přidat?", "Gateway je malá krabička, která posílá obsah na displeje i přes zdi.")}
      <div class="gw-choices">
        ${card("find", ART.find, "Najít v síti", "Gateway je zapojená do napájení a připojená k Wi‑Fi. Najdeme ji sami.", "Doporučeno")}
        ${card("manual", ART.manual, "Zadat adresu ručně", "Znáte adresu gatewaye (například 192.168.1.40)? Zadejte ji a spojení vyzkoušíme.", "")}
        ${card("usb", ART.usb, "Nastavit novou přes USB", "Nová nebo vymazaná deska. Nahrajeme do ní program a údaje o Wi‑Fi.", "")}
        ${card("pro", ART.pro, "DRATEK Gateway PRO · Raspberry Pi", "Brána na Raspberry Pi pro dávky displejů. Službu instalujete na Pi, ne přes USB.", "")}
      </div>
    </div>`;
  },

  _renderGwBack(target = "choose") {
    return `<button type="button" class="gw-wiz-back" data-gw-step="${target}"><ha-icon icon="mdi:arrow-left"></ha-icon>${target === "choose" ? "Jiný způsob přidání" : "Zpět"}</button>`;
  },

  // DRATEK Gateway PRO je služba na Raspberry Pi, ne deska k flashování: tady není
  // USB, Web Serial ani Wi-Fi nastavení, jen nalezení nebo ruční přidání a návod.
  _renderGwPro(head) {
    return `<div class="gw-wiz">${this._renderGwBack()}${head("DRATEK Gateway PRO · Raspberry Pi", "Samostatná brána na Raspberry Pi s ethernetem. Zapisuje na více displejů současně a nahrazuje ruční rozdělování.")}
      <article class="gw-found is-single gw-pro-intro">
        <div class="gw-art">${this._boardPreviewFor?.("dratekpro") || ""}</div>
        <ul class="gw-checklist">
          <li><ha-icon icon="mdi:download-box-outline"></ha-icon><span><b>Nainstalujte službu na Raspberry Pi podle návodu.</b><small>Bez USB a bez Wi-Fi nastavení: nahrávání firmwaru ani Web Serial se u této brány nepoužívá.</small></span></li>
          <li><ha-icon icon="mdi:lan-connect"></ha-icon><span><b>Pi musí být ve stejné síti jako Home Assistant.</b><small>Pak ji vyhledejte v síti, nebo zadejte adresu ručně.</small></span></li>
        </ul>
      </article>
      <div class="gw-actions"><button type="button" class="studio-btn is-primary-soft" data-gw-step="find"><ha-icon icon="mdi:radar"></ha-icon>Vyhledat v síti</button><button type="button" class="studio-btn" data-gw-step="manual"><ha-icon icon="mdi:form-textbox"></ha-icon>Přidat ručně</button><a class="studio-btn" href="${PRO_GUIDE_URL}" target="_blank" rel="noopener noreferrer"><ha-icon icon="mdi:book-open-variant"></ha-icon>Návod instalace služby</a></div></div>`;
  },

  _renderGwFind(head) {
    const searching = Boolean(this._gwSearching);
    const found = this._gatewayDiscovery || [];
    const failed = this._gatewayResult && this._gatewayResult.ok === false;
    const scanNote = this._gatewayDiscoveryNote ? `<div class="gw-state is-warn" role="status"><ha-icon icon="mdi:lan-connect"></ha-icon><span>${this._escape(this._gatewayDiscoveryNote)}</span></div>` : "";
    const help = scanNote + `<details class="gw-tech"><summary>Technické informace</summary><p>Gatewaye hledáme službou mDNS v místní síti Home Assistantu. Gateway a Home Assistant proto musí být ve stejné síti (VLAN) a síť nesmí blokovat multicast.</p></details>`;
    if (searching) {
      return `<div class="gw-wiz">${this._renderGwBack()}${head("Hledám gatewaye v síti…", "Obvykle do 15 sekund. Gateway musí být zapojená a připojená k Wi‑Fi.")}
        <div class="gw-radar" aria-live="polite"><span class="gw-radar-art"><i></i><i></i><i></i><ha-icon icon="mdi:router-wireless"></ha-icon></span><b>Hledám…</b></div>${help}</div>`;
    }
    if (failed) {
      return `<div class="gw-wiz">${this._renderGwBack()}${head("Hledání se nepodařilo", "Zkuste to prosím znovu nebo gateway přidejte jinak.")}
        <div class="gw-state is-bad" role="alert"><ha-icon icon="mdi:alert-circle-outline"></ha-icon><span>${this._escape(this._gatewayResult.error || "Hledání selhalo.")}</span></div>
        <div class="gw-actions"><button type="button" class="studio-btn is-primary-soft" data-gw-step="find"><ha-icon icon="mdi:refresh"></ha-icon>Hledat znovu</button><button type="button" class="studio-btn" data-gw-step="manual">Zadat adresu ručně</button></div>${help}</div>`;
    }
    if (!found.length) {
      return `<div class="gw-wiz">${this._renderGwBack()}${head("Žádnou gateway jsem nenašel", "Prověřte prosím tyto věci a zkuste hledání znovu.")}
        <ul class="gw-checklist">
          <li><ha-icon icon="mdi:led-on"></ha-icon><span><b>Svítí na gatewayi kontrolka?</b><small>Zkuste ji odpojit na 10 sekund a zapojit znovu (restartuje se).</small></span></li>
          <li><ha-icon icon="mdi:wifi"></ha-icon><span><b>Je ve stejné síti jako Home Assistant?</b><small>Gateway a Home Assistant musí být ve stejné Wi‑Fi nebo síti.</small></span></li>
          <li><ha-icon icon="mdi:power-plug"></ha-icon><span><b>Zkuste jiný zdroj napájení</b><small>Slabý zdroj nebo kabel může způsobit pád a restart.</small></span></li>
        </ul>
        <div class="gw-actions"><button type="button" class="studio-btn is-primary-soft" data-gw-step="find"><ha-icon icon="mdi:refresh"></ha-icon>Hledat znovu</button><button type="button" class="studio-btn" data-gw-step="manual">Zadat adresu ručně</button><button type="button" class="studio-btn is-text" data-gateway-tab="create">Nastavit přes USB</button></div>${help}</div>`;
    }
    const cards = found.map((item, index) => {
      const stored = this._matchingStoredGateway(item);
      const update = this._gwNeedsUpdate(item.firmware);
      const state = stored ? `<span class="studio-chip is-neutral"><ha-icon icon="mdi:check"></ha-icon>Už přidaná</span>` : update ? `<span class="studio-chip is-warn"><ha-icon icon="mdi:update"></ha-icon>Potřebuje aktualizaci</span>` : `<span class="studio-chip is-ok"><ha-icon icon="mdi:plus"></ha-icon>Nová</span>`;
      const rssi = Number(item.wifi_rssi ?? item.rssi);
      const signal = Number.isFinite(rssi) ? (rssi >= -60 ? "Silný signál" : rssi >= -80 ? "Dobrý signál" : "Slabý signál") : "";
      return `<article class="gw-found ${stored ? "is-stored" : ""}">
        <div class="gw-art">${this._gwBoard(item)}</div>
        <div class="gw-found-top"><h3>${this._escape(stored?.name || item.name || "DRATEK eInk gateway")}</h3>${state}</div>
        <div class="gw-meta"><span><ha-icon icon="mdi:chip"></ha-icon>${this._escape(this._gwChipLabel(item))}</span><span><ha-icon icon="mdi:ip-network-outline"></ha-icon>${this._escape(item.host || item.server || "-")}</span><span><ha-icon icon="mdi:memory"></ha-icon>Verze ${this._escape(this._gwFirmwareLabel(item.firmware))}</span>${signal ? `<span><ha-icon icon="mdi:wifi"></ha-icon>${signal}</span>` : ""}</div>
        ${!stored && (item.auth_required || this._isProGateway?.(item)) ? `<input type="password" class="gw-token-input" autocomplete="off" data-gw-found-token="${index}" placeholder="Párovací token" aria-label="Párovací token">` : ""}
        ${stored ? "" : `<button type="button" class="studio-btn is-primary-soft" data-add-discovered-gateway="${index}" ${this._gatewayBusy ? "disabled" : ""}><ha-icon icon="mdi:plus"></ha-icon>Přidat</button>`}
      </article>`;
    }).join("");
    return `<div class="gw-wiz">${this._renderGwBack()}${head(`Nalezeno: ${found.length}`, "Vyberte gateway, kterou chcete přidat.")}
      <div class="gw-found-grid">${cards}</div>
      <div class="gw-actions"><button type="button" class="studio-btn" data-gw-step="find"><ha-icon icon="mdi:refresh"></ha-icon>Hledat znovu</button><button type="button" class="studio-btn is-text" data-gw-step="manual">Zadat adresu ručně</button></div>${help}</div>`;
  },

  _renderGwManual(head) {
    const error = this._gatewayResult && this._gatewayResult.ok === false ? `<div class="gw-state is-bad" role="alert"><ha-icon icon="mdi:alert-circle-outline"></ha-icon><span>${this._escape(this._gatewayResult.error || "Spojení se nepodařilo.")}<br>Zkontrolujte adresu a že je gateway zapnutá.</span></div>` : "";
    return `<div class="gw-wiz">${this._renderGwBack()}${head("Zadat adresu gatewaye", "Adresu najdete v routeru nebo ji gateway ukáže při nastavení.")}
      <form class="gw-manual" data-gw-manual-form>
        <div class="field"><label for="gwManualHost">Adresa (IP nebo název)</label><input id="gwManualHost" placeholder="např. 192.168.1.40" value="${this._escape(this._gwManualHost || "")}" autocomplete="off"></div>
        <div class="field"><label for="gwManualName">Název (nepovinné)</label><input id="gwManualName" placeholder="např. Gateway dílna" value="${this._escape(this._gwManualName || "")}" autocomplete="off"></div>
        ${this._gwProFlow ? `<div class="field"><label for="gwManualToken">Párovací token</label><input id="gwManualToken" type="password" placeholder="Token ze služby na Raspberry Pi" value="" autocomplete="off"></div>` : ""}
        ${error}
        <div class="gw-actions"><button type="submit" class="studio-btn is-primary-soft" ${this._gatewayBusy ? "disabled aria-live=\"polite\"" : ""}><ha-icon icon="mdi:${this._gatewayBusy ? "loading" : "lan-connect"}"></ha-icon>${this._gatewayBusy ? "Zkouším spojení…" : "Vyzkoušet a přidat"}</button></div>
      </form></div>`;
  },

  _renderGwDone(head) {
    const added = this._gwAdded;
    const live = (this._gateways || []).find((gateway) => gateway.id === added?.id) || added || {};
    const status = live.status || {};
    const online = status.ok === true;
    const displays = this._gatewayConnectedDisplays?.(live)?.length || 0;
    const update = online && this._gwNeedsUpdate(status.firmware);
    return `<div class="gw-wiz gw-done">
      <span class="gw-done-badge"><ha-icon icon="mdi:check"></ha-icon></span>
      ${head("Gateway je přidaná", "Teď ji můžete pojmenovat a vyzkoušet.")}
      <div class="gw-found is-single"><div class="gw-art">${this._gwBoard(live)}</div>
        <div class="gw-found-top"><h3>${this._escape(live.name || "Gateway")}</h3><span class="studio-chip ${online ? "is-ok" : "is-bad"}"><ha-icon icon="mdi:${online ? "check" : "alert-circle-outline"}"></ha-icon>${online ? "Online" : "Neodpovídá"}</span></div>
        <div class="gw-meta"><span><ha-icon icon="mdi:chip"></ha-icon>${this._escape(this._gwChipLabel(live))}</span><span><ha-icon icon="mdi:monitor"></ha-icon>Slyší ${displays} ${displays === 1 ? "displej" : displays >= 2 && displays <= 4 ? "displeje" : "displejů"}</span><span><ha-icon icon="mdi:memory"></ha-icon>Verze ${this._escape(this._gwFirmwareLabel(status.firmware))}</span></div>
        ${update ? `<div class="gw-state is-warn"><ha-icon icon="mdi:update"></ha-icon><span>Je dostupná aktualizace. Najdete ji u karty gatewaye.</span></div>` : ""}
      </div>
      <div class="field gw-rename"><label for="gwDoneName">Název gatewaye</label><div class="gw-rename-row"><input id="gwDoneName" value="${this._escape(live.name || "")}" autocomplete="off"><button type="button" class="studio-btn" data-gw-done-rename="${this._escape(live.id || "")}">Uložit název</button></div></div>
      <div class="gw-actions"><button type="button" class="studio-btn is-primary-soft" data-gw-done>Hotovo</button><button type="button" class="studio-btn" data-gw-find-displays>Najít displeje u ní</button></div>
    </div>`;
  },

  async _gwSearch() {
    if (this._gwSearching) return;
    this._gwSearching = true;
    this._gatewayDiscovery = [];
    this._render();
    this._paint();
    try {
      for (let i = 0; i < 50 && this._gatewayBusy; i += 1) await new Promise((resolve) => setTimeout(resolve, 100));
      await this._discoverGateways();
    } finally {
      this._gwSearching = false;
      this._render();
      this._paint();
    }
  },

  async _gwAddManual() {
    const host = (this.shadowRoot.querySelector("#gwManualHost")?.value || "").trim();
    const name = (this.shadowRoot.querySelector("#gwManualName")?.value || "").trim();
    this._gwManualHost = host;
    this._gwManualName = name;
    if (!host) return;
    const token = (this.shadowRoot.querySelector("#gwManualToken")?.value || "").trim();
    // Služba DRATEK Gateway PRO poslouchá na portu 8080, pokud adresa port nenese.
    const withPort = this._gwProFlow && !/:\d+$/.test(host) && !host.startsWith("[") ? `${host}:8080` : host;
    this._gatewayForm = { name: name || (this._gwProFlow ? "DRATEK Gateway PRO" : "DRATEK eInk gateway"), host: withPort, token };
    await this._addGateway();
  },

  _bindGatewayWizard() {
    const root = this.shadowRoot;
    root.querySelectorAll("[data-gw-step]").forEach((button) => button.addEventListener("click", () => {
      const step = button.dataset.gwStep;
      if (step === "usb") {
        this._gatewaySubtab = "create";
        this._gatewayResult = null;
        this._render();
        this._paint();
        return;
      }
      this._gatewaySubtab = "discover";
      // Zapamatuje, že průvodce začal volbou PRO (výchozí port, pole pro token).
      if (step === "pro") this._gwProFlow = true;
      else if (step === "choose") this._gwProFlow = false;
      this._gwStep = step;
      this._gatewayResult = null;
      if (step === "find") { this._gwSearch(); return; }
      this._render();
      this._paint();
    }));
    root.querySelector("[data-gw-manual-form]")?.addEventListener("submit", (event) => {
      event.preventDefault();
      this._gwAddManual();
    });
    root.querySelector("[data-gw-done]")?.addEventListener("click", () => {
      this._gwStep = "choose";
      this._gwAdded = null;
      this._gatewaySubtab = "manage";
      this._render();
      this._paint();
    });
    root.querySelector("[data-gw-find-displays]")?.addEventListener("click", () => {
      this._gwStep = "choose";
      this._gwAdded = null;
      this._activeTab = "devices";
      this._render();
      this._paint();
      this._scan?.();
    });
    root.querySelector("[data-gw-done-rename]")?.addEventListener("click", async (event) => {
      const id = event.currentTarget.dataset.gwDoneRename;
      this._gatewayNameDraft = root.querySelector("#gwDoneName")?.value || "";
      await this._renameGateway?.(id);
      if (this._gwAdded) this._gwAdded = (this._gateways || []).find((gateway) => gateway.id === id) || this._gwAdded;
      this._render();
      this._paint();
    });
  },
};

export const GATEWAY_WIZARD_CSS = `
.gw-wiz{display:grid;gap:var(--s5);max-width:1000px}
.gw-wiz-head h2{margin:0;font-size:var(--fs-xl);line-height:1.3;text-transform:none;letter-spacing:0;color:var(--text)}
.gw-wiz-head p{margin:var(--s1) 0 0;color:var(--text-2);font-size:var(--fs-m);max-width:70ch}
.gw-wiz-back{justify-self:start;display:inline-flex;align-items:center;gap:var(--s2);min-height:44px;padding:0 var(--s3);margin-left:calc(var(--s3) * -1);border:0;border-radius:var(--r-s);background:none;color:var(--primary-ink);font-size:var(--fs-m);font-weight:700;box-shadow:none}
.gw-wiz-back:hover{background:var(--primary-soft)}
.gw-choices{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr));gap:var(--s4)}
.gw-choice{display:grid;gap:var(--s2);align-content:start;justify-items:start;padding:var(--s5);text-align:left;border:2px solid var(--line);border-radius:var(--r-m);background:var(--surface);color:var(--text);box-shadow:var(--shadow-1);min-height:220px}
.gw-choice:hover{border-color:var(--primary);box-shadow:var(--shadow-2)}
.gw-choice-art{display:grid;place-items:center;width:100%;height:96px;margin-bottom:var(--s2);border-radius:var(--r-s);background:var(--primary-soft);color:var(--primary)}
.gw-choice-art svg{height:72px;width:auto}
.gw-choice strong{font-size:var(--fs-l);display:flex;align-items:center;gap:var(--s2);flex-wrap:wrap}
.gw-choice em{font-style:normal;font-size:var(--fs-xs);font-weight:700;padding:3px 10px;border-radius:var(--r-pill);background:var(--primary-soft);color:var(--primary-ink)}
.gw-choice small{font-size:var(--fs-s);color:var(--text-2);font-weight:400;line-height:1.5}
.gw-radar{display:grid;justify-items:center;gap:var(--s3);padding:var(--s6) var(--s4);background:var(--surface);border:1px solid var(--line);border-radius:var(--r-m);box-shadow:var(--shadow-1)}
.gw-radar b{color:var(--text-2);font-size:var(--fs-m)}
.gw-radar-art{position:relative;display:grid;place-items:center;width:132px;height:132px;color:var(--primary)}
.gw-radar-art ha-icon{--mdc-icon-size:48px}
.gw-radar-art i{position:absolute;inset:0;border-radius:50%;border:3px solid var(--primary);opacity:0;animation:gw-ping 2.4s ease-out infinite}
.gw-radar-art i:nth-child(2){animation-delay:.8s}.gw-radar-art i:nth-child(3){animation-delay:1.6s}
@keyframes gw-ping{0%{transform:scale(.35);opacity:.7}100%{transform:scale(1.15);opacity:0}}
.gw-checklist{display:grid;gap:var(--s3);margin:0;padding:0;list-style:none}
.gw-checklist li{display:grid;grid-template-columns:auto 1fr;gap:var(--s3);align-items:center;padding:var(--s4);background:var(--surface);border:1px solid var(--line);border-radius:var(--r-m)}
.gw-checklist li>ha-icon{--mdc-icon-size:28px;color:var(--primary-ink)}
.gw-checklist b{display:block;font-size:var(--fs-m)}
.gw-checklist small{display:block;font-size:var(--fs-s);color:var(--text-2)}
.gw-actions{display:flex;flex-wrap:wrap;gap:var(--s3);align-items:center}
.gw-state{display:flex;align-items:flex-start;gap:var(--s3);padding:var(--s4);border-radius:var(--r-m);border:1px solid var(--line);font-size:var(--fs-m)}
.gw-state.is-bad{background:var(--bad-soft);border-color:color-mix(in srgb,var(--bad) 35%,transparent)}
.gw-state.is-bad ha-icon{color:var(--bad)}
.gw-state.is-warn{background:var(--accent-soft);color:var(--accent-ink);border-color:transparent;font-size:var(--fs-s)}
.gw-found-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,300px),1fr));gap:var(--s4)}
.gw-found{display:grid;gap:var(--s3);align-content:start;padding:var(--s4);background:var(--surface);border:1px solid var(--line);border-radius:var(--r-m);box-shadow:var(--shadow-1);min-width:0}
.gw-found.is-stored{opacity:.85}
.gw-found.is-single{max-width:420px}
.gw-art{display:grid;place-items:center;height:112px;padding:var(--s2);border-radius:var(--r-s);background:var(--surface-2);overflow:hidden}
.gw-art .board-preview{height:100%;width:auto;max-width:100%}
.gw-found-top{display:flex;align-items:center;justify-content:space-between;gap:var(--s2);flex-wrap:wrap}
.gw-found-top h3{margin:0;font-size:var(--fs-l);overflow-wrap:anywhere}
.gw-found .gw-meta{display:flex;flex-wrap:wrap;gap:var(--s2) var(--s3);font-size:var(--fs-s);color:var(--text-2)}
.gw-found .gw-meta span{display:inline-flex;align-items:center;gap:5px}
.gw-found .gw-meta ha-icon{--mdc-icon-size:18px}
.gw-found .studio-btn{justify-self:stretch}
.gw-manual{display:grid;gap:var(--s4);max-width:520px;padding:var(--s5);background:var(--surface);border:1px solid var(--line);border-radius:var(--r-m);box-shadow:var(--shadow-1)}
.gw-manual .field{display:grid;gap:6px}
.gw-manual label,.gw-rename label{font-weight:700;font-size:var(--fs-s)}
.gw-manual input,.gw-rename input{height:48px;padding:0 var(--s3);border:1px solid var(--line);border-radius:var(--r-s);background:var(--surface);color:var(--text);font:inherit;font-size:var(--fs-m);min-width:0;width:100%;box-sizing:border-box}
.gw-tech{font-size:var(--fs-s);color:var(--text-2)}
.gw-tech summary{cursor:pointer;min-height:40px;display:flex;align-items:center;font-weight:700}
.gw-tech p{margin:0 0 var(--s2);max-width:70ch}
.gw-done{justify-items:start}
.gw-done-badge{display:grid;place-items:center;width:64px;height:64px;border-radius:50%;background:var(--ok-soft);color:var(--ok)}
.gw-done-badge ha-icon{--mdc-icon-size:40px}
.gw-rename{display:grid;gap:6px;width:100%;max-width:520px}
.gw-rename-row{display:flex;gap:var(--s2);flex-wrap:wrap}
.gw-rename-row input{flex:1 1 220px}
.gw-pro-intro{max-width:560px}
.gw-actions a.studio-btn{text-decoration:none;display:inline-flex;align-items:center;gap:var(--s2)}
.gw-token-input{height:44px;padding:0 var(--s3);border:1px solid var(--line);border-radius:var(--r-s);background:var(--surface);color:var(--text);font:inherit;min-width:0;width:100%;box-sizing:border-box}
.gw-pro-meta .gw-pro-warn{color:var(--accent-ink);font-weight:700}
.gw-pro-pair{display:grid;gap:var(--s2)}
.gw-pro-pair input{height:44px;padding:0 var(--s3);border:1px solid var(--line);border-radius:var(--r-s);background:var(--surface);color:var(--text);font:inherit;flex:1 1 180px;min-width:0}
.gw-pro-line{display:block;font-variant-numeric:tabular-nums}
.gw-pro-meta .gw-pro-bad{color:var(--bad);font-weight:700}
.gw-pro-actions{display:flex;flex-wrap:wrap;gap:var(--s2);margin-top:var(--s2)}
:host([data-w~="m760"]) .gw-choice{min-height:0}
:host([data-w~="m760"]) .gw-actions .studio-btn{flex:1 1 100%}
`;
