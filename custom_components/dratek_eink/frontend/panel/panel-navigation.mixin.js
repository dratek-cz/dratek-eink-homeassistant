import { batteryChip, signalChip, batteryState, signalState, batteryIcon, signalIcon } from "./panel-status-icons.js?v=redesign-22";
import { VIRTUAL_CSS } from "./panel-virtual.mixin.js?v=virtual-1";
// Navigation of the redesigned panel: four sections instead of five tabs plus a
// hidden one (DESIGN.md 3.1).
//
//   Displeje   -> devices, display-settings
//   Odesílání  -> queue (Fronta, the first tab), automations (Obnovování)
//   Připojení  -> gateways (Gatewaye), topology (Mapa, Schéma, Seznam:
//                 three views of the one "topology" page, chosen by this._mapView)
//   Pokročilé  -> advanced (a hub that links to the expert screens)
//
// The internal tab ids stay exactly as they were: every poller, deep link and
// _bind() branch still switches on this._activeTab. Only the way the user reaches
// them changed - the left rail (a bottom bar on a phone) shows the four sections
// and a segmented control inside Automatika and Připojení picks the sub-page.

import { DRATEK_EINK_VERSION } from "./panel-constants.js?v=1.1.1-beta.2";

export const NAV_SECTIONS = [
  { id: "devices", label: "Displeje", icon: "mdi:monitor", tabs: ["devices", "display-settings"] },
  { id: "automation", label: "Odesílání", icon: "mdi:send", tabs: ["queue", "automations"] },
  { id: "connection", label: "Připojení", icon: "mdi:router-wireless", tabs: ["gateways", "topology"] },
  { id: "advanced", label: "Pokročilé", icon: "mdi:cog-outline", tabs: ["advanced"] },
];

export const SUB_NAV = {
  automation: [
    { tab: "queue", label: "Fronta", icon: "mdi:tray-full" },
    { tab: "automations", label: "Automatické aktualizace", icon: "mdi:autorenew" },
  ],
  connection: [
    { tab: "gateways", label: "Gatewaye", icon: "mdi:router-wireless" },
    { tab: "topology", view: "detailed", label: "Mapa", icon: "mdi:home-map-marker" },
    { tab: "topology", view: "mindmap", label: "Schéma", icon: "mdi:lan" },
    { tab: "topology", view: "list", label: "Seznam", icon: "mdi:format-list-checks" },
  ],
};

export const navigationMixin = {
  _navSectionOf(tab) {
    if (tab === "gateways" && this._advancedFrom) return NAV_SECTIONS.find((section) => section.id === "advanced");
    return NAV_SECTIONS.find((section) => section.tabs.includes(tab)) || NAV_SECTIONS[0];
  },

  // Where a click on a section lands: the sub-page the user used last, else the first.
  _navTarget(section) {
    if (section.id === "automation") return this._lastTabIn?.automation || "queue";
    if (section.id === "connection") return this._lastTabIn?.connection || "gateways";
    return section.tabs[0];
  },

  _navBadges() {
    const queue = Number(this._queue?.queued || 0) + Number(this._queue?.writing || 0);
    const gatewayFault = (this._gateways || []).some((gateway) => gateway?.status && gateway.status.ok === false);
    return { automation: queue ? String(queue) : "", connection: gatewayFault ? "!" : "" };
  },

  _renderPrimaryNav() {
    const current = this._navSectionOf(this._activeTab);
    this._lastTabIn = this._lastTabIn || {};
    if (current.id === "automation" || current.id === "connection") this._lastTabIn[current.id] = this._activeTab;
    const badges = this._navBadges();
    const tab = (section) => {
      const badge = badges[section.id];
      const label = this._escape(section.label);
      const badgeLabel = section.id === "automation"
        ? `právě se odesílá ${badge}`
        : section.id === "connection" ? "Něco se připojením nefunguje" : "";
      return `<button class="tab ${current.id === section.id ? "active" : ""}" data-tab="${this._navTarget(section)}" data-nav="${section.id}" ${current.id === section.id ? 'aria-current="page"' : ""} ${badge ? `aria-label="${label} (${this._escape(badgeLabel)})"` : ""}><ha-icon icon="${section.icon}"></ha-icon><span class="tab-label">${label}</span>${badge ? `<span class="nav-badge ${badge === "!" ? "alert" : "warn"}" aria-hidden="true">${Number(badge) > 9 ? "9+" : badge}</span>` : ""}</button>`;
    };
    return `<nav class="tabbar" aria-label="Hlavní navigace">${NAV_SECTIONS.map(tab).join("")}</nav>`;
  },

  // The segmented switch at the top of Automatika / Připojení.
  _renderSubNav(sectionId) {
    const items = SUB_NAV[sectionId];
    if (!items) return "";
    const badges = this._navBadges();
    return `<div class="sub-nav ${items.length > 3 ? "sub-nav-4" : ""}" role="tablist" aria-label="${sectionId === "automation" ? "Odesílání" : "Připojení"}">${items.map((item) => {
      const selected = this._activeTab === item.tab && (!item.view || this._mapViewValue() === item.view);
      const count = item.tab === "queue" && badges.automation ? ` <b>(${badges.automation})</b>` : "";
      return `<button type="button" role="tab" aria-selected="${selected}" class="sub-nav-tab ${selected ? "on" : ""}" data-tab="${item.tab}" ${item.view ? `data-conn-view="${item.view}"` : ""}><ha-icon icon="${item.icon}"></ha-icon>${this._escape(item.label)}${count}</button>`;
    }).join("")}</div>`;
  },

  // Light/dark: "auto" follows Home Assistant (or the OS in the standalone harness).
  _themePreference() {
    const value = this._loadUiPreference?.("theme", "auto");
    return value === "light" || value === "dark" ? value : "auto";
  },

  // Automatic mode: Home Assistant's own light/dark state (hass.themes.darkMode, which
  // HA itself derives from the system when its profile theme is automatic); without it
  // (standalone harness, older HA) the browser's prefers-color-scheme.
  _themeDarkValue(hass) {
    const preference = this._themePreference();
    if (preference === "dark") return "true";
    if (preference === "light") return "false";
    const haDark = hass?.themes?.darkMode;
    if (typeof haDark === "boolean") return haDark ? "true" : "false";
    try { return window.matchMedia("(prefers-color-scheme: dark)").matches ? "true" : "false"; } catch (_e) { return "false"; }
  },

  // Writes data-dratek-dark; returns true when it changed.
  _applyThemePreference() {
    const dark = this._themeDarkValue(this._hass);
    if (this.getAttribute("data-dratek-dark") === dark) return false;
    this.setAttribute("data-dratek-dark", dark);
    return true;
  },

  // Follows a change of the system theme live (only matters in automatic mode).
  _watchSystemTheme() {
    if (this._themeMedia) return;
    try {
      this._themeMedia = window.matchMedia("(prefers-color-scheme: dark)");
      this._onSystemTheme = () => { if (this._applyThemePreference()) this._syncThemeToggle(); };
      this._themeMedia.addEventListener("change", this._onSystemTheme);
    } catch (_e) { this._themeMedia = null; }
  },

  _unwatchSystemTheme() {
    try { this._themeMedia?.removeEventListener("change", this._onSystemTheme); } catch (_e) { /* ignore */ }
    this._themeMedia = null;
    this._onSystemTheme = null;
  },

  _setThemePreference(value) {
    this._saveUiPreference("theme", value === "light" || value === "dark" ? value : "auto");
    this._applyThemePreference();
    this._render();
    this._paint();
  },

  // Auto -> Light -> Dark -> Auto.
  _themeToggleModel() {
    const mode = this._themePreference();
    const dark = this.getAttribute("data-dratek-dark") === "true";
    if (mode === "light") return { mode, next: "dark", label: "Vzhled: světlý. Klepnutím zvolíte tmavý vzhled." };
    if (mode === "dark") return { mode, next: "auto", label: "Vzhled: tmavý. Klepnutím se vrátíte na automatický vzhled." };
    return { mode, next: "light", label: dark ? "Vzhled: automaticky (nyní tmavý). Klepnutím zvolíte světlý vzhled." : "Vzhled: automaticky (nyní světlý). Klepnutím zvolíte světlý vzhled." };
  },

  _themeToggleIcon(mode) {
    if (mode === "light") return `<ha-icon icon="mdi:weather-sunny"></ha-icon>`;
    if (mode === "dark") return `<ha-icon icon="mdi:weather-night"></ha-icon>`;
    return `<svg class="theme-auto-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 4a8 8 0 0 0 0 16z" fill="currentColor"/></svg>`;
  },

  // Refreshes the top-bar button in place (system / HA theme changed while auto).
  _syncThemeToggle() {
    const button = this.shadowRoot?.querySelector("[data-theme-toggle]");
    if (!button) return;
    const model = this._themeToggleModel();
    const label = this._translateUiValue ? this._translateUiValue(model.label) : model.label;
    button.dataset.themeToggle = model.next;
    button.dataset.themeMode = model.mode;
    button.title = label;
    button.setAttribute("aria-label", label);
  },

  // Opens Home Assistant's own sidebar; only offered when HA reports a narrow screen.
  _renderMenuButton() {
    return this._haNarrow ? `<button type="button" class="rail-icon-button" data-open-ha-menu title="Otevřít menu Home Assistantu" aria-label="Otevřít menu Home Assistantu"><ha-icon icon="mdi:menu"></ha-icon></button>` : "";
  },

  _renderThemeToggle() {
    const model = this._themeToggleModel();
    return `<button type="button" class="rail-icon-button theme-toggle" data-theme-toggle="${model.next}" data-theme-mode="${model.mode}" title="${model.label}" aria-label="${model.label}">${this._themeToggleIcon(model.mode)}</button>`;
  },

  // ---- Pokročilé ----------------------------------------------------------

  // Hub: six sections of two rows each (one grid, equal rows). A row either opens an inner page
  // here ("editor", "library", "devices", "virtual", "tools"), leads to another screen
  // ("protocol", "firmware") or runs an action ("copy" = diagnostics, "wizard" = setup guide).
  _advancedGroups() {
    return [
      { id: "templates", title: "Šablony a obrázky", rows: [
        { id: "editor", icon: "mdi:pencil-outline", title: "Editor šablon", text: "Vlastní rozvržení a vrstvy" },
        { id: "library", icon: "mdi:image-multiple-outline", title: "Správa šablon a obrázků", text: "Import, export a mazání" },
      ] },
      { id: "devices", title: "Displeje a gatewaye", rows: [
        { id: "devices", icon: "mdi:tune-variant", title: "Technické údaje", text: "Signál, baterie a ruční trasa" },
        { id: "firmware", icon: "mdi:upload", title: "Firmware gatewayí", text: "Verze a nahrání přes USB" },
      ] },
      { id: "sending", title: "Odesílání a diagnostika", rows: [
        { id: "protocol", icon: "mdi:text-box-outline", title: "Fronta a protokol", text: "Záznam odeslání ke stažení" },
        { id: "copy", action: "data-copy-diagnostics", icon: "mdi:content-copy", title: "Kopírovat diagnostiku", text: "Přehled pro podporu se zkopíruje do schránky" },
      ] },
      { id: "developer", title: "Pro vývojáře", rows: [
        { id: "tools", icon: "mdi:tools", title: "Hromadné akce", text: "Zámky, vyčištění, odeslání a automatiky pro všechny displeje" },
        { id: "virtual", icon: "mdi:monitor", title: "Virtuální testovací displeje", text: "Vyzkoušejte panel, šablony a odesílání bez skutečného displeje" },
      ] },
    ];
  },

  // Titles and one-line descriptions of the inner pages (same heading on every one).
  _advancedSubpages() {
    return {
      editor: { title: "Editor šablon", text: "Vyberte displej, jehož šablonu chcete upravit." },
      library: { title: "Správa šablon a obrázků", text: "Vyberte displej, jehož šablony a obrázky chcete spravovat." },
      devices: { title: "Technické údaje", text: "Adresy, signál, baterie a trasa všech displejů." },
      virtual: { title: "Virtuální testovací displeje", text: "Vyzkoušejte panel, šablony a odesílání bez skutečného displeje" },
      tools: { title: "Hromadné akce", text: "Akce, které mění víc displejů najednou. Před každou změnou se ukáže potvrzení." },
    };
  },

  _renderAdvancedBack() {
    return `<button type="button" class="gateway-back" data-advanced-back><ha-icon icon="mdi:arrow-left"></ha-icon>Zpět na Pokročilé</button>`;
  },

  _renderDisplayChooser() {
    const devices = this._result?.devices || [];
    if (!devices.length) {
      return `<div class="adv-panel card"><p class="adv-note">Zatím tu nejsou žádné displeje. Nejdřív nějaký najděte v sekci Displeje.</p></div>`;
    }
    return `<div class="adv-panel card"><div class="adv-chooser">${devices.map((device) => `<button type="button" class="adv-choice" data-advanced-display="${this._escape(device.address)}"><ha-icon icon="mdi:monitor"></ha-icon><span><b>${this._escape(this._deviceTitle(device))}</b>${this._virtualBadge?.(device) || ""}</span><ha-icon icon="mdi:chevron-right"></ha-icon></button>`).join("")}</div></div>`;
  },

  _renderAdvancedDevicesTable() {
    const devices = this._result?.devices || [];
    const rows = devices.map((device) => {
      const battery = this._batteryInfo(device);
      const path = device.preferred_path || (device.paths || [])[0];
      const route = path ? (path.type === "local" ? "Bluetooth Home Assistantu" : path.name || "gateway") : "—";
      const mode = device.gateway_selection === "manual" ? "ručně" : "automaticky";
      return `<tr><th scope="row">${this._escape(this._deviceTitle(device))}${this._virtualBadge?.(device) || ""}</th><td><code>${this._escape(device.address || "")}</code></td><td>${signalChip(device.rssi, { text: Number.isFinite(Number(device.rssi)) ? `${Number(device.rssi)} dBm` : "—" })}</td><td>${batteryChip(battery.percent, battery.voltage, Boolean(device.charging ?? device.battery_charging), { text: `${Number.isFinite(battery.voltage) ? this._formatBatteryVoltage(battery.voltage) : "—"}${Number.isFinite(battery.percent) ? ` (${battery.percent} %)` : ""}` })}</td><td>${this._escape(route)} · ${mode}</td><td>${this._escape(device.model || "—")}</td></tr>`;
    }).join("");
    return `<div class="adv-panel card">
      <p class="adv-note">Ruční výběr cesty (gateway nebo Bluetooth) nastavíte v detailu displeje, nebo v mapě připojení v Seznamu s trasami: zámek u displeje ho připne k jeho gateway.</p>
      <div class="adv-actions"><button type="button" id="scan" class="studio-btn is-teal"><ha-icon icon="mdi:radar"></ha-icon>Prohledat okolí</button><button type="button" class="studio-btn" data-advanced-routes><ha-icon icon="mdi:lan"></ha-icon>Otevřít seznam s trasami</button></div>
      <div class="adv-table-wrap" data-scroll-key="adv-devices"><table class="adv-table"><thead><tr><th>Displej</th><th>Adresa (MAC)</th><th>Signál</th><th>Baterie</th><th>Cesta</th><th>Model</th></tr></thead><tbody>${rows || `<tr><td colspan="6">Žádné displeje.</td></tr>`}</tbody></table></div></div>`;
  },

  _renderAdvancedRow(row) {
    const icon = `<span class="adv-row-icon"><ha-icon icon="${row.icon}"></ha-icon></span>`;
    const copy = `<span class="adv-row-copy"><b>${row.title}</b><small>${row.text}</small></span>`;
    if (row.action) return `<button type="button" class="adv-row" ${row.action}>${icon}${copy}<ha-icon icon="${row.trail || row.icon}"></ha-icon></button>`;
    return `<button type="button" class="adv-row" data-advanced-open="${row.id}">${icon}${copy}<ha-icon icon="mdi:chevron-right"></ha-icon></button>`;
  },

  // Language and appearance are switched right here (no extra page).
  _renderAdvancedLook() {
    const language = this._uiLanguage();
    const theme = this._themePreference();
    const seg = (attr, value, label, on, icon = "") => `<button type="button" class="adv-seg-btn ${on ? "on" : ""}" role="radio" aria-checked="${on}" data-${attr}="${value}">${icon ? `<ha-icon icon="${icon}"></ha-icon>` : ""}${label}</button>`;
    const setting = (icon, title, text, label, buttons) => `<div class="adv-row is-setting"><span class="adv-row-icon"><ha-icon icon="${icon}"></ha-icon></span><span class="adv-row-copy"><b>${title}</b><small>${text}</small></span><div class="adv-seg" role="radiogroup" aria-label="${label}">${buttons}</div></div>`;
    return `<section class="card adv-section" aria-labelledby="advLookTitle"><h2 id="advLookTitle">Vzhled a jazyk</h2>
      <div class="adv-rows">${setting("mdi:translate", "Jazyk", "Čeština nebo angličtina", "Jazyk", seg("language", "cs", "Čeština", language === "cs") + seg("language", "en", "English", language === "en"))}
      ${setting("mdi:theme-light-dark", "Vzhled", "Automaticky: podle Home Assistantu nebo systému.", "Vzhled", seg("theme-pref", "auto", "Automaticky", theme === "auto") + seg("theme-pref", "light", "Světlý", theme === "light", "mdi:weather-sunny") + seg("theme-pref", "dark", "Tmavý", theme === "dark", "mdi:weather-night"))}</div></section>`;
  },

  _renderAdvancedAbout() {
    return `<section class="card adv-section adv-about" aria-labelledby="advAboutTitle"><h2 id="advAboutTitle">O aplikaci</h2>
      <div class="adv-rows"><div class="adv-row is-info"><span class="adv-row-icon"><ha-icon icon="mdi:information-outline"></ha-icon></span><span class="adv-row-copy"><b>DRÁTEK eInk</b><small><span>Verze</span> ${this._escape(this._panelVersionText?.() || "")}</small></span></div>
      ${this._renderAdvancedRow({ action: "data-help-wizard", icon: "mdi:help-circle-outline", trail: "mdi:play-circle-outline", title: "Spustit průvodce", text: "Znovu projít první nastavení krok za krokem" })}</div></section>`;
  },

  _renderAdvancedPage() {
    const view = this._advancedView || "";
    const sub = this._advancedSubpages()[view];
    if (sub) {
      const body = view === "devices" ? this._renderAdvancedDevicesTable() : view === "virtual" ? this._renderAdvancedVirtual() : view === "tools" ? this._renderAdvancedTools() : this._renderDisplayChooser();
      return `<div class="adv-page ${view === "devices" ? "is-wide" : ""}">${this._renderAdvancedBack()}
        <div class="studio-head"><div class="studio-head-title"><h1>${sub.title}</h1><span>${sub.text}</span></div></div>
        ${body}</div>`;
    }
    const note = this._advancedNote ? this._escape(this._advancedNote) : "";
    const groups = this._advancedGroups().map((group) => `<section class="card adv-section" aria-labelledby="adv-${group.id}"><h2 id="adv-${group.id}">${group.title}</h2>
        <div class="adv-rows">${group.rows.map((row) => this._renderAdvancedRow(row)).join("")}</div>${group.id === "sending" ? `<p class="adv-toast" role="status" aria-live="polite">${note}</p>` : ""}</section>`).join("");
    return `<div class="adv-page"><div class="studio-head"><div class="studio-head-title"><h1>Pokročilé</h1><span>Šablony, zařízení, diagnostika a nastavení vzhledu panelu.</span></div></div>
      <div class="adv-sections">${groups}${this._renderAdvancedLook()}${this._renderAdvancedAbout()}</div></div>`;
  },

  _panelVersionText() {
    return String(DRATEK_EINK_VERSION || "");
  },

  _diagnosticsText() {
    const devices = (this._result?.devices || []).map((device) => {
      const battery = this._batteryInfo(device);
      const path = device.preferred_path || (device.paths || [])[0];
      return {
        name: this._deviceTitle(device),
        address: device.address,
        model: device.model,
        rssi: device.rssi,
        battery_percent: battery.percent,
        battery_voltage: battery.voltage,
        route: path ? (path.type === "local" ? "bluetooth" : path.name) : null,
        route_mode: device.gateway_selection || "auto",
        out_of_range: Boolean(this._displayIsOutOfRange?.(device)),
      };
    });
    const gateways = (this._gateways || []).map((gateway) => ({
      name: gateway.name,
      online: gateway.status?.ok === true,
      firmware: gateway.status?.firmware,
      chip: gateway.status?.chip,
      wifi_rssi: gateway.status?.wifi_rssi,
    }));
    const jobs = (this._queue?.jobs || []).slice(0, 15).map((job) => ({
      address: job.address,
      status: job.status,
      error: job.error || undefined,
      finished_at: job.finished_at || undefined,
    }));
    return JSON.stringify({
      generated_at: new Date().toISOString(),
      panel_version: this._panelVersionText(),
      language: this._uiLanguage(),
      userAgent: typeof navigator !== "undefined" ? navigator.userAgent : "",
      devices,
      gateways,
      queue: { queued: this._queue?.queued || 0, writing: this._queue?.writing || 0, failed: this._queue?.failed || 0, recent: jobs },
    }, null, 2);
  },

  async _copyDiagnostics() {
    const text = this._diagnosticsText();
    let ok = false;
    try {
      await navigator.clipboard.writeText(text);
      ok = true;
    } catch (_err) {
      try {
        const area = document.createElement("textarea");
        area.value = text;
        area.style.position = "fixed";
        area.style.opacity = "0";
        document.body.appendChild(area);
        area.select();
        ok = document.execCommand("copy");
        area.remove();
      } catch (_err2) {
        ok = false;
      }
    }
    this._advancedNote = ok ? "Diagnostika je zkopírovaná. Vložte ji do zprávy pro podporu." : "Kopírování se nepodařilo. Zkuste to znovu.";
    this._render();
    this._paint();
    window.clearTimeout(this._advancedNoteTimer);
    this._advancedNoteTimer = window.setTimeout(() => {
      this._advancedNote = "";
      this._render();
      this._paint();
    }, 5000);
  },

  _bindNavigation() {
    const root = this.shadowRoot;
    root.querySelectorAll("[data-open-ha-menu]").forEach((button) => button.addEventListener("click", () => this.dispatchEvent(new CustomEvent("hass-toggle-menu", { bubbles: true, composed: true }))));
    root.querySelectorAll("[data-theme-toggle]").forEach((button) => button.addEventListener("click", () => this._setThemePreference(button.dataset.themeToggle)));
    root.querySelectorAll("[data-theme-pref]").forEach((button) => button.addEventListener("click", () => this._setThemePreference(button.dataset.themePref)));
    this._bindVirtual?.();
    this._bindDevTools?.();
    root.querySelectorAll("[data-copy-diagnostics]").forEach((button) => button.addEventListener("click", () => this._copyDiagnostics()));
    root.querySelectorAll("[data-advanced-display]").forEach((button) => button.addEventListener("click", () => this._openDisplaySettings(button.dataset.advancedDisplay)));
    root.querySelectorAll("[data-advanced-back]").forEach((button) => button.addEventListener("click", () => {
      this._advancedFrom = false;
      this._advancedView = "";
      this._activeTab = "advanced";
      this._render();
      this._paint();
      root.querySelector(".page")?.scrollIntoView({ block: "start" });
    }));
    root.querySelectorAll("[data-advanced-open]").forEach((button) => button.addEventListener("click", async () => {
      const id = button.dataset.advancedOpen;
      if (id === "protocol") {
        this._activeTab = "queue";
        this._render();
        this._paint();
        await this._loadQueue?.(true);
        return;
      }
      if (id === "firmware") {
        this._advancedFrom = true;
        this._activeTab = "gateways";
        this._gatewaySubtab = "create";
        this._render();
        this._paint();
        await Promise.all([this._loadGateways?.(true), this._loadSerialPorts?.()]);
        return;
      }
      this._advancedView = id;
      this._render();
      this._paint();
      root.querySelector(".page")?.scrollIntoView({ block: "start" });
      if (id === "devices") this._scan?.({ background: true });
      if (id === "virtual") this._loadVirtualStatus?.();
      if (id === "tools") this._dtRefresh?.();
    }));
  },
};

export const NAVIGATION_CSS = `
/* ---- main navigation: see the shell in panel-studio-theme.js ---- */
.page .tab-panel{grid-template-columns:minmax(0,1fr)}

/* ---- segmented sub navigation (Automatika, Připojení) ---- */
.sub-nav{display:inline-flex;max-width:100%;gap:4px;padding:4px;background:var(--surface-2);border:1px solid var(--line);border-radius:var(--r-pill)}
.sub-nav-tab{display:inline-flex;align-items:center;gap:8px;min-height:44px;padding:0 var(--s5);border:0;border-radius:var(--r-pill);background:transparent;color:var(--text-2);font-size:16px;font-weight:700;box-shadow:none;white-space:nowrap}
.sub-nav-tab ha-icon{--mdc-icon-size:20px}
.sub-nav-tab:hover:not(.on){background:var(--primary-soft);color:var(--primary-ink)}
.sub-nav-tab.on{background:var(--surface);color:var(--primary-ink);box-shadow:var(--shadow-1)}
.sub-nav-tab b{font-weight:700}

/* ---- Pokročilé ---- */
.adv-page{display:grid;gap:var(--s3);max-width:1100px}
.tab-panel>.gateway-back{justify-self:start;margin:0 0 var(--s2)}
.adv-page.is-wide{max-width:none}
${VIRTUAL_CSS}
.adv-page>.gateway-back{justify-self:start;margin:0}
.adv-page>.studio-head{margin:0 0 var(--s2)}
.adv-sections{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--s4);align-items:stretch}
.adv-section{display:grid;align-content:start;gap:var(--s2);min-width:0;padding:var(--s4) var(--s4) var(--s2)}
.adv-section h2{margin:0 0 var(--s1);font-size:var(--fs-l);line-height:1.3;font-weight:700;text-transform:none;letter-spacing:0;color:var(--text)}
.adv-rows{display:grid;align-content:start}
.adv-row{display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:var(--s3);width:100%;min-height:76px;margin:0;padding:var(--s3) var(--s2);text-align:left;color:var(--text);background:none;border:0;border-top:1px solid var(--line);border-radius:var(--r-s);box-shadow:none;font-weight:400}
button.adv-row{cursor:pointer}
button.adv-row:hover{background:var(--primary-soft)}
button.adv-row:focus-visible{outline:3px solid var(--focus);outline-offset:-3px}
.adv-row-icon{display:grid;place-items:center;flex:none;width:44px;height:44px;border-radius:var(--r-s);background:var(--primary-soft);color:var(--primary-ink)}
.adv-row-icon ha-icon{--mdc-icon-size:24px}
.adv-row-copy{display:grid;gap:2px;min-width:0}
.adv-row-copy b{font-size:var(--fs-m);line-height:1.3}
.adv-row-copy small{font-size:var(--fs-s);color:var(--text-2);line-height:1.4}
.adv-row>ha-icon{color:var(--text-2)}
.adv-seg{display:inline-flex;max-width:100%;gap:2px;padding:3px;background:var(--surface-2);border:1px solid var(--line);border-radius:var(--r-pill)}
.adv-seg-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:40px;padding:0 var(--s4);border:0;border-radius:var(--r-pill);background:transparent;color:var(--text-2);font-size:var(--fs-s);font-weight:700;box-shadow:none;white-space:nowrap}
.adv-seg-btn ha-icon{--mdc-icon-size:18px}
.adv-seg-btn:hover:not(.on){background:var(--primary-soft);color:var(--primary-ink)}
.adv-seg-btn.on{background:var(--surface);color:var(--primary-ink);box-shadow:var(--shadow-1)}
.adv-seg-btn:focus-visible{outline:3px solid var(--focus);outline-offset:1px}
.adv-toast{margin:0 0 var(--s2);padding:var(--s3) var(--s4);border-radius:var(--r-s);background:var(--primary-soft);color:var(--primary-ink);font-weight:700}
.adv-toast:empty{display:none}
.adv-panel{display:grid;gap:var(--s3);padding:var(--s5)}
.adv-note{margin:0;color:var(--text-2);font-size:var(--fs-m)}
.adv-actions{display:flex;flex-wrap:wrap;gap:var(--s2)}
.adv-chooser{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,300px),1fr));gap:var(--s2)}
.adv-choice{display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:var(--s3);min-height:48px;padding:var(--s2) var(--s3);border:1px solid var(--line);border-radius:var(--r-s);background:var(--surface);color:var(--text);box-shadow:none;text-align:left;font-weight:400}
.adv-choice:hover{border-color:var(--primary);background:var(--primary-soft)}
.adv-table-wrap{overflow-x:auto;border:1px solid var(--line);border-radius:var(--r-s)}
.adv-table{width:100%;border-collapse:collapse;font-size:14px}
.adv-table th,.adv-table td{padding:10px 12px;text-align:left;border-bottom:1px solid var(--line);white-space:nowrap}
.adv-table thead th{background:var(--surface-2);color:var(--text-2);font-size:13px}
.adv-table tbody tr:last-child th,.adv-table tbody tr:last-child td{border-bottom:0}
.adv-table code{font-family:ui-monospace,Consolas,monospace;font-size:13px}
.adv-link{display:inline;min-height:0;padding:0;border:0;background:none;color:var(--primary-ink);font:inherit;font-weight:700;text-decoration:underline;box-shadow:none;cursor:pointer}
:host([data-w~="m1000"]) .adv-sections{grid-template-columns:minmax(0,1fr)}
:host([data-w~="m620"]) .adv-row.is-setting{grid-template-columns:auto minmax(0,1fr)}
:host([data-w~="m620"]) .adv-row.is-setting .adv-seg{grid-column:1/-1}
:host([data-w~="m620"]) .adv-panel{padding:var(--s4)}
:host([data-w~="m620"]) .adv-row.is-setting .adv-seg-btn{flex:1 1 0;padding:0 var(--s2)}

/* ---- Automatika / gateways ---- */
.map-stage{isolation:isolate;z-index:0}
.app-header .tabbar{z-index:500}
.au-adv{border-top:1px solid var(--line);padding-top:var(--s3)}
.au-adv>summary{display:flex;align-items:center;gap:var(--s2);min-height:44px;cursor:pointer;font-weight:700;color:var(--primary-ink);list-style:none}
.au-adv>summary::-webkit-details-marker{display:none}
.au-adv[open]{display:grid;gap:var(--s3)}
.au-preset,.au-option{min-height:44px}
.gateway-note{display:flex;align-items:flex-start;gap:var(--s2);margin:0;padding:var(--s3);border-radius:var(--r-s);font-size:14px;line-height:1.45}
.gateway-note.is-update{background:var(--accent-soft);color:var(--accent-ink)}
.gateway-note.is-bad{background:var(--bad-soft);color:var(--text)}
.gateway-note.is-bad ha-icon{color:var(--bad)}
.gateway-empty-actions{display:flex;flex-wrap:wrap;gap:var(--s2);margin-left:auto}


/* ---- system alerts: only a real fault ---- */
.page .system-alert{display:flex;align-items:center;gap:var(--s4);padding:var(--s3) var(--s4);border:1px solid var(--bad);border-radius:var(--r-m);background:var(--bad-soft);color:var(--text);box-shadow:none}
.page .system-alert .system-alert-icon{display:grid;place-items:center;width:40px;height:40px;border-radius:var(--r-s);background:var(--surface);color:var(--bad);flex:none}
.page .system-alert .system-alert-copy{flex:1;min-width:0}
.page .system-alert .system-alert-copy strong{display:block;color:var(--bad);font-size:16px}
.page .system-alert .system-alert-copy p{margin:2px 0 0;font-size:14px;color:var(--text)}
.page .system-alert .system-alert-action{min-height:44px;padding:0 var(--s4);border-radius:var(--r-s)}

/* ---- phone: bottom navigation ---- */
:host([data-w~="m760"]) .page .system-alert{flex-wrap:wrap}
:host([data-w~="m760"]) .page .system-alert .system-alert-copy{flex:1 1 calc(100% - 64px)}
:host([data-w~="m760"]) .page .system-alert .system-alert-action{width:100%;justify-content:center}
:host([data-w~="m760"]) .sub-nav{display:flex;width:100%}
:host([data-w~="m760"]) .sub-nav-tab{flex:1;justify-content:center;padding:0 var(--s3)}
/* Připojení has four tabs: on a phone they sit in two rows instead of being squeezed or scrolled away */
:host([data-w~="m520"]) .sub-nav.sub-nav-4{display:grid;grid-template-columns:1fr 1fr;box-sizing:border-box;border-radius:var(--r-m)}
:host([data-w~="m520"]) .sub-nav-4 .sub-nav-tab{min-width:0;padding:0 var(--s2);border-radius:var(--r-s)}

`;
