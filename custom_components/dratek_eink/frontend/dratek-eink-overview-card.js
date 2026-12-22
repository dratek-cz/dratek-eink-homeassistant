const DRATEK_EINK_OVERVIEW_VERSION = "1.1.1-beta.1";
// Mirrors DISCOVERY_UNSEEN_GRACE_SECONDS in const.py; only a fallback for a
// backend payload that predates out_of_range.
const OVERVIEW_UNSEEN_GRACE_SECONDS = 3 * 60;
const DRATEK_EINK_PANEL_PATH = "/dratek-eink";
const overviewStore = {
  devices: [],
  gateways: [],
  loadingDevices: false,
  loadingGateways: false,
  error: "",
  loadedAt: 0,
  request: null,
  listeners: new Set(),
  cards: new Set(),
  timer: null,
};

const notifyOverviewCards = () => {
  overviewStore.listeners.forEach((listener) => listener());
};

// Every card used to run its own refresh timer, so a dashboard with several of
// them (or several open tabs) forced one full BLE scan per card. One timer for
// all of them fires at the shortest interval any card asks for; the result is
// shared through the store, which every card already listens to.
const scheduleOverviewRefresh = () => {
  if (overviewStore.timer) window.clearTimeout(overviewStore.timer);
  overviewStore.timer = null;
  const cards = [...overviewStore.cards].filter((card) => card._hass);
  if (!cards.length) return;
  const seconds = Math.min(...cards.map((card) => card._refreshSeconds()));
  overviewStore.timer = window.setTimeout(async () => {
    overviewStore.timer = null;
    const active = [...overviewStore.cards].find((card) => card._hass);
    if (active) await active._loadData(true);
    scheduleOverviewRefresh();
  }, seconds * 1000);
};

// The panel stores the language the user picked for it under this key. The card
// follows that choice so a dashboard and the panel behind it never disagree,
// and falls back to Home Assistant's own language when nothing was picked.
const storedLanguage = () => {
  try {
    const value = window.localStorage.getItem("dratek-eink-language");
    return value === "cs" || value === "en" ? value : "";
  } catch (_err) {
    return "";
  }
};

const languageFor = (hass) => storedLanguage()
  || (String(hass?.language || document.documentElement.lang || "cs").toLowerCase().startsWith("cs") ? "cs" : "en");

// Czech counts one, a few and many differently; English does not.
const czechPlural = (count, one, few, many) => (count === 1 ? one : count >= 2 && count <= 4 ? few : many);

const STRINGS = {
  cs: {
    displays: "Displeje",
    gateways: "Gatewaye",
    refresh: "Obnovit",
    openPanel: "Otevřít DRATEK eInk",
    displayCount: (n) => `${n} ${czechPlural(n, "displej", "displeje", "displejů")}`,
    gatewaysOnline: (online, total) => ` · ${online}/${total} ${czechPlural(total, "gateway", "gatewaye", "gatewayí")} online`,
    loadingDisplays: "Načítám displeje…",
    noDisplays: "Žádné displeje",
    scanning: "Probíhá BLE vyhledávání v Home Assistantu a gatewayích.",
    openAndCheck: "Otevřete DRATEK eInk a ověřte dostupnost zařízení.",
    loadingGateways: "Načítám gatewaye…",
    noGateways: "Žádné gatewaye",
    showAll: (n) => `+ ${n} ${czechPlural(n, "další displej", "další displeje", "dalších displejů")} · zobrazit vše`,
    partialError: "Část údajů se nepodařilo načíst",
    outOfRange: "Dočasně mimo dosah",
    localRoute: "Home Assistant Bluetooth",
    gatewayRoute: "Gateway",
    fallbackDisplay: "eInk displej",
    fallbackGateway: "DRATEK gateway",
    noIp: "Bez IP adresy",
    online: "Online",
    offline: "Offline",
    unverified: "Neověřeno",
    battery: "Baterie",
    signal: "Signál",
    signalUnknown: "Signál neznámý",
    nextRefresh: "Příští obnova za",
    refreshIn: "Obnova za",
    editorTitle: "Název karty",
    editorMaxDisplays: "Maximální počet displejů",
    editorRefresh: "Obnovení údajů",
    editorShowGateways: "Zobrazit gatewaye",
    seconds30: "30 sekund",
    minute1: "1 minuta",
    minutes2: "2 minuty",
    minutes5: "5 minut",
    minutes15: "15 minut",
  },
  en: {
    displays: "Displays",
    gateways: "Gateways",
    refresh: "Refresh",
    openPanel: "Open DRATEK eInk",
    displayCount: (n) => `${n} ${n === 1 ? "display" : "displays"}`,
    gatewaysOnline: (online, total) => ` · ${online}/${total} ${total === 1 ? "gateway" : "gateways"} online`,
    loadingDisplays: "Loading displays…",
    noDisplays: "No displays",
    scanning: "A BLE scan is running in Home Assistant and on the gateways.",
    openAndCheck: "Open DRATEK eInk and check that the devices are reachable.",
    loadingGateways: "Loading gateways…",
    noGateways: "No gateways",
    showAll: (n) => `+ ${n} more ${n === 1 ? "display" : "displays"} · show all`,
    partialError: "Some data could not be loaded",
    outOfRange: "Temporarily out of range",
    localRoute: "Home Assistant Bluetooth",
    gatewayRoute: "Gateway",
    fallbackDisplay: "eInk display",
    fallbackGateway: "DRATEK gateway",
    noIp: "No IP address",
    online: "Online",
    offline: "Offline",
    unverified: "Unverified",
    battery: "Battery",
    signal: "Signal",
    signalUnknown: "Signal unknown",
    nextRefresh: "Next update in",
    refreshIn: "Refresh in",
    editorTitle: "Card title",
    editorMaxDisplays: "Maximum number of displays",
    editorRefresh: "Data refresh",
    editorShowGateways: "Show gateways",
    seconds30: "30 seconds",
    minute1: "1 minute",
    minutes2: "2 minutes",
    minutes5: "5 minutes",
    minutes15: "15 minutes",
  },
};

const escapeHtml = (value) => String(value ?? "")
  .replaceAll("&", "&amp;")
  .replaceAll("<", "&lt;")
  .replaceAll(">", "&gt;")
  .replaceAll('"', "&quot;")
  .replaceAll("'", "&#039;");

const signalLevel = (rssi) => {
  const value = Number(rssi);
  if (!Number.isFinite(value)) return 0;
  if (value >= -55) return 4;
  if (value >= -67) return 3;
  if (value >= -75) return 2;
  return 1;
};

const signalTone = (rssi) => {
  const level = signalLevel(rssi);
  return level >= 4 ? "green" : level === 3 ? "yellow" : level === 2 ? "orange" : "red";
};

const batteryTone = (percent) => {
  const value = Number(percent);
  if (!Number.isFinite(value)) return "muted";
  if (value >= 60) return "green";
  if (value >= 35) return "yellow";
  if (value >= 15) return "orange";
  return "red";
};

const safeGatewayUrl = (gateway) => {
  const raw = String(gateway?.status?.ip || gateway?.host || "").trim();
  if (!raw) return "";
  try {
    const url = new URL(/^https?:\/\//i.test(raw) ? raw : `http://${raw}`);
    return ["http:", "https:"].includes(url.protocol) ? url.href.replace(/\/$/, "") : "";
  } catch (_err) {
    return "";
  }
};

class DratekEinkOverviewCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._config = {};
    this._hass = null;
    this._devices = [];
    this._gateways = [];
    this._loadingDevices = false;
    this._loadingGateways = false;
    this._error = "";
    this._connected = false;
    this._loadedAt = 0;
    this._syncOverview = () => {
      this._devices = overviewStore.devices;
      this._gateways = overviewStore.gateways;
      this._loadingDevices = overviewStore.loadingDevices;
      this._loadingGateways = overviewStore.loadingGateways;
      this._error = overviewStore.error;
      this._loadedAt = overviewStore.loadedAt;
      this._render();
    };
  }

  static getConfigElement() {
    return document.createElement("dratek-eink-overview-card-editor");
  }

  static getStubConfig() {
    return {
      title: "DRATEK eInk",
      max_displays: 6,
      show_gateways: true,
      refresh_interval: 60,
    };
  }

  setConfig(config) {
    this._config = {
      title: "DRATEK eInk",
      max_displays: 6,
      show_gateways: true,
      refresh_interval: 60,
      ...(config || {}),
    };
    this._render();
    scheduleOverviewRefresh();
  }

  set hass(value) {
    const firstConnection = !this._hass && value;
    this._hass = value;
    if (firstConnection) {
      this._loadData();
      scheduleOverviewRefresh();
    }
  }

  get hass() {
    return this._hass;
  }

  get _t() {
    return STRINGS[languageFor(this._hass)];
  }

  connectedCallback() {
    this._connected = true;
    overviewStore.listeners.add(this._syncOverview);
    overviewStore.cards.add(this);
    this._syncOverview();
    this._render();
    this._loadData();
    scheduleOverviewRefresh();
  }

  disconnectedCallback() {
    this._connected = false;
    overviewStore.listeners.delete(this._syncOverview);
    overviewStore.cards.delete(this);
    scheduleOverviewRefresh();
  }

  getCardSize() {
    const displayRows = Math.ceil(Math.min(this._devices.length || 1, 6) / 2);
    return 2 + displayRows + (this._config.show_gateways === false ? 0 : 1);
  }

  getGridOptions() {
    return {
      columns: 12,
      rows: Math.max(3, this.getCardSize()),
      min_columns: 6,
      min_rows: 2,
    };
  }

  _refreshSeconds() {
    return Math.min(900, Math.max(30, Number(this._config.refresh_interval) || 60));
  }

  async _loadData(force = false) {
    if (!this._hass || (!force && Date.now() - overviewStore.loadedAt < 15000)) return;
    if (overviewStore.request) {
      await overviewStore.request;
      this._syncOverview();
      return;
    }

    overviewStore.loadingDevices = true;
    overviewStore.loadingGateways = true;
    overviewStore.error = "";
    notifyOverviewCards();

    const gatewayRequest = this._hass.callWS({ type: "dratek_eink/gateways/list" })
      .then((result) => {
        overviewStore.gateways = Array.isArray(result?.gateways) ? result.gateways : [];
      })
      .catch((error) => {
        overviewStore.error = error?.message || String(error);
      })
      .finally(() => {
        overviewStore.loadingGateways = false;
        notifyOverviewCards();
      });

    overviewStore.request = (async () => {
      try {
        const result = await this._hass.callWS({ type: "dratek_eink/scan" });
        overviewStore.devices = Array.isArray(result?.devices) ? result.devices : [];
        overviewStore.loadedAt = Date.now();
      } catch (error) {
        overviewStore.error = error?.message || String(error);
      } finally {
        overviewStore.loadingDevices = false;
        notifyOverviewCards();
      }
      await gatewayRequest;
    })();
    try {
      await overviewStore.request;
    } finally {
      overviewStore.request = null;
      this._syncOverview();
    }
  }

  _deviceTitle(device) {
    return device?.display_name || device?.physical_code || device?.name || device?.address || this._t.fallbackDisplay;
  }

  _deviceSubtitle(device) {
    const size = String(device?.model || "").match(/(\d+)\s*x\s*(\d+)/i);
    return size ? `${size[1]} × ${size[2]} px` : device?.model || device?.address || "";
  }

  _renderSignal(rssi, compact = false) {
    const level = signalLevel(rssi);
    const tone = signalTone(rssi);
    const bars = [1, 2, 3, 4]
      .map((index) => `<i class="${index <= level ? "on" : ""}" style="height:${4 + index * 3}px"></i>`)
      .join("");
    return `<span class="signal ${tone}" title="${Number.isFinite(Number(rssi)) ? `${Number(rssi)} dBm` : this._t.signalUnknown}">${bars}${compact ? "" : `<b>${Number.isFinite(Number(rssi)) ? `${Number(rssi)} dBm` : "—"}</b>`}</span>`;
  }

  _renderBattery(percent) {
    const value = Number(percent);
    const safeValue = Number.isFinite(value) ? Math.max(0, Math.min(100, Math.round(value))) : 0;
    const label = Number.isFinite(value) ? `${safeValue} %` : "—";
    return `<span class="battery-wrap ${batteryTone(value)}" title="${this._t.battery} ${label}"><span class="battery"><i style="width:${safeValue}%"></i></span><b>${label}</b></span>`;
  }

  _renderDevice(device) {
    // Same rule as the panel's display tiles: one missed scan window is not
    // "out of range" for something that only advertises every few seconds.
    // The backend reports out_of_range against its own settle window
    // (DISCOVERY_UNSEEN_GRACE_SECONDS); temporarily_unseen alone is just
    // "not heard in the last pass" and must not reach the user.
    const unseen = typeof device?.out_of_range === "boolean"
      ? device.out_of_range
      : device?.temporarily_unseen === true
        && Number(device?.unseen_for || 0) > OVERVIEW_UNSEEN_GRACE_SECONDS;
    const address = device?.address || "";
    const route = device?.preferred_path?.type === "gateway"
      ? device.preferred_path.name || this._t.gatewayRoute
      : this._t.localRoute;
    const auto = device?.automation;
    const hasAuto = auto && auto.enabled !== false;
    let autoBar = "";
    if (hasAuto) {
      const interval = Math.max(10, Number(auto.refresh_interval_seconds) || 600);
      const nextTime = Number(auto.next_refresh_time) * 1000 || 0;
      const now = Date.now();
      const rem = nextTime > now ? Math.round((nextTime - now) / 1000) : (Number(auto.remaining_seconds) || 0);
      const pct = Math.max(0, Math.min(100, Math.round((rem / interval) * 100)));
      const tone = pct > 50 ? "good" : pct > 20 ? "warn" : "critical";
      const formatted = rem >= 3600 ? `${Math.floor(rem / 3600)}h ${Math.floor((rem % 3600) / 60)}m` : rem >= 60 ? `${Math.floor(rem / 60)}m ${rem % 60}s` : `${rem}s`;
      autoBar = `<span class="overview-countdown tone-${tone}" title="${this._t.nextRefresh} ${formatted}">
        <span class="overview-countdown-label"><small>${this._t.refreshIn}</small><strong>${formatted}</strong></span>
        <span class="overview-countdown-track"><i style="width:${pct}%"></i></span>
      </span>`;
    }
    return `<button class="display-item ${unseen ? "stale" : ""}" data-open-panel="${escapeHtml(address)}">
      <span class="display-miniature"><i></i><em></em></span>
      <span class="display-copy">
        <strong>${escapeHtml(this._deviceTitle(device))}</strong>
        <small>${escapeHtml(this._deviceSubtitle(device))}</small>
        <span class="route">${unseen ? this._t.outOfRange : escapeHtml(route)}</span>
        ${autoBar}
      </span>
      <span class="display-health">
        <span class="metric"><small>${this._t.battery}</small>${this._renderBattery(device?.battery_percent)}</span>
        <span class="metric"><small>${this._t.signal}</small>${this._renderSignal(device?.rssi)}</span>
      </span>
    </button>`;
  }

  _renderGateway(gateway) {
    const status = gateway?.status || {};
    const online = status.ok === true;
    const unknown = status.ok === null || status.ok === undefined;
    const stateClass = online ? "online" : unknown ? "unknown" : "offline";
    const stateLabel = online ? this._t.online : unknown ? this._t.unverified : this._t.offline;
    const url = safeGatewayUrl(gateway);
    return `<button class="gateway-item ${stateClass}" data-gateway-url="${escapeHtml(url)}" ${url ? "" : "disabled"}>
      <span class="gateway-board"><i></i><b>${String(status.chip || "ESP32").toUpperCase().replace("ESP32S3", "S3")}</b></span>
      <span class="gateway-copy"><strong>${escapeHtml(gateway?.name || this._t.fallbackGateway)}</strong><small>${escapeHtml(status.ip || gateway?.host || this._t.noIp)}</small></span>
      <span class="gateway-health">${this._renderSignal(status.wifi_rssi, true)}<b class="state">${stateLabel}</b></span>
    </button>`;
  }

  _render() {
    if (!this.shadowRoot || !this._config) return;
    const maxDisplays = Math.min(20, Math.max(1, Number(this._config.max_displays) || 6));
    const visibleDevices = this._devices.slice(0, maxDisplays);
    const hiddenCount = Math.max(0, this._devices.length - visibleDevices.length);
    const showGateways = this._config.show_gateways !== false;
    const busy = this._loadingDevices || this._loadingGateways;
    const gatewayOnline = this._gateways.filter((gateway) => gateway?.status?.ok === true).length;
    const t = this._t;

    this.shadowRoot.innerHTML = `
      <style>
        :host{display:block;font-family:var(--paper-font-body1_-_font-family,var(--ha-font-family,Arial,sans-serif));color:var(--primary-text-color)}
        *{box-sizing:border-box}button{font:inherit;color:inherit}
        ha-card{display:block;overflow:hidden;border-radius:var(--ha-card-border-radius,14px);background:var(--ha-card-background,var(--card-background-color,#fff));box-shadow:var(--ha-card-box-shadow,0 2px 10px rgba(0,0,0,.08))}
        .header{display:flex;align-items:center;gap:12px;padding:16px 18px;border-bottom:1px solid var(--divider-color,#ddd);background:linear-gradient(115deg,rgba(0,162,165,.08),transparent 60%)}
        .logo{display:grid;place-items:center;width:38px;height:38px;flex:none;filter:drop-shadow(0 4px 8px rgba(0,124,124,.28))}.logo svg{display:block}
        .title{min-width:0;flex:1}.title strong,.title small{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.title strong{font-size:16px}.title small{margin-top:2px;color:var(--secondary-text-color,#6b7280);font-size:13px}
        .header-actions{display:flex;gap:5px}.icon-button{display:grid;place-items:center;width:34px;height:34px;padding:0;border:1px solid var(--divider-color,#ddd);border-radius:9px;background:var(--card-background-color,#fff);cursor:pointer}.icon-button:hover{border-color:#007f7f;color:#007f82}.icon-button.loading{animation:pulse 1s ease-in-out infinite}
        .content{display:grid;gap:16px;min-width:0;padding:16px}.content section{min-width:0}.section-head{display:flex;align-items:center;justify-content:space-between;gap:10px}.section-head strong{font-size:13px;letter-spacing:.06em;text-transform:uppercase}.count{padding:3px 7px;border-radius:999px;background:rgba(0,162,165,.1);color:#007f82;font-size:13px;font-weight:850}
        .display-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.display-item{display:grid;grid-template-columns:52px minmax(0,1fr) auto;align-items:center;gap:10px;width:100%;min-width:0;padding:12px;border:1px solid var(--divider-color,#ddd);border-radius:14px;background:var(--secondary-background-color,#f3f5f5);text-align:left;cursor:pointer;transition:border-color .16s ease,transform .16s ease,box-shadow .16s ease}.display-item:hover,.display-item:focus-visible,.display-item.selected{transform:translateY(-1px);border-color:#007f7f;box-shadow:0 0 0 2px rgba(0,162,165,.22)}.display-item.stale{border-color:rgba(245,158,11,.55);opacity:.78}
        .display-miniature{position:relative;display:block;width:52px;height:35px;border:4px solid #f7f7f7;border-radius:5px;background:#c9ccc4;box-shadow:0 0 0 1px #c9cdcd,0 3px 8px rgba(0,0,0,.1)}.display-miniature:before{content:"";position:absolute;left:6px;right:6px;top:5px;height:3px;background:#111;box-shadow:0 7px 0 #111,0 14px 0 #e02822}.display-miniature i{position:absolute;right:-7px;top:13px;width:3px;height:7px;border-radius:2px;background:#007f7f}.display-miniature em{display:none}
        .display-copy{min-width:0}.display-copy strong,.display-copy small,.route{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.display-copy strong{font-size:13px}.display-copy small{margin-top:3px;color:var(--secondary-text-color,#6b7280);font-size:13px}.route{margin-top:5px;color:#007f82;font-size:13px;font-weight:800}.stale .route{color:#b45309}
        .overview-countdown{display:flex;flex-direction:column;gap:2px;margin-top:4px;width:100%}
        .overview-countdown-label{display:flex;align-items:center;justify-content:space-between;font-size:13px}
        .overview-countdown-label small{color:var(--secondary-text-color,#6b7280);font-size:13px;font-weight:700}
        .overview-countdown-label strong{font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:13px;color:var(--primary-text-color)}
        .overview-countdown-track{display:block;width:100%;height:3px;border-radius:999px;background:rgba(0,0,0,.08);overflow:hidden}
        .overview-countdown-track i{display:block;height:100%;border-radius:999px;transition:width .9s linear;background:#007f7f}
        .tone-good .overview-countdown-track i{background:#10b981}
        .tone-warn .overview-countdown-track i{background:#f59e0b}
        .tone-critical .overview-countdown-track i{background:#ef4444}
        .display-health{display:grid;grid-template-columns:1fr 1fr;gap:6px}.metric{display:grid;justify-items:center;gap:4px;min-width:58px}.metric>small{color:var(--secondary-text-color,#6b7280);font-size:13px;font-weight:750}
        .battery-wrap{display:grid;justify-items:center;gap:3px}.battery-wrap b,.signal b{font-size:13px}.battery{position:relative;display:block;width:28px;height:13px;padding:2px;border:2px solid currentColor;border-radius:3px}.battery:after{content:"";position:absolute;right:-5px;top:3px;width:3px;height:5px;border-radius:0 2px 2px 0;background:currentColor}.battery i{display:block;height:100%;min-width:2px;border-radius:1px;background:currentColor}.green{color:#169b4a}.yellow{color:#b58a00}.orange{color:#ef7d00}.red{color:#d5312f}.muted{color:#9ca3af}
        .signal{display:flex;align-items:flex-end;gap:2px;height:18px}.signal i{display:block;width:4px;border-radius:1px;background:currentColor;opacity:.18}.signal i.on{opacity:1}.signal b{align-self:center;margin-left:3px;color:var(--primary-text-color)}
        .gateway-list{display:flex;gap:7px;overflow:auto;padding-bottom:2px;scrollbar-width:none}.gateway-list::-webkit-scrollbar{display:none}.gateway-item{display:grid;grid-template-columns:35px minmax(90px,1fr) auto;align-items:center;gap:8px;min-width:220px;flex:1;padding:8px;border:1px solid var(--divider-color,#ddd);border-left:3px solid #9ca3af;border-radius:10px;background:var(--secondary-background-color,#f3f5f5);text-align:left;cursor:pointer}.gateway-item.online{border-left-color:#007f7f}.gateway-item.offline{border-left-color:#d5312f}.gateway-item.unknown{border-left-color:#ef9d00}.gateway-item:disabled{cursor:default;opacity:.85}
        .gateway-board{position:relative;display:grid;place-items:center;width:27px;height:34px;border:3px solid #177d68;border-radius:5px;background:#159678;color:#fff}.gateway-board:before,.gateway-board:after{content:"";position:absolute;top:3px;bottom:3px;width:3px;background:repeating-linear-gradient(to bottom,#dbb954 0 3px,transparent 3px 6px)}.gateway-board:before{left:-6px}.gateway-board:after{right:-6px}.gateway-board i{position:absolute;left:5px;right:5px;top:4px;height:7px;border:1px solid #dce4dc}.gateway-board b{margin-top:7px;font-size:13px}.gateway-copy{min-width:0}.gateway-copy strong,.gateway-copy small{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.gateway-copy strong{font-size:13px}.gateway-copy small{margin-top:3px;color:var(--secondary-text-color,#6b7280);font-size:13px}.gateway-health{display:grid;justify-items:end;gap:3px}.gateway-health .state{font-size:13px}.online .state{color:#07843c}.offline .state{color:#c62828}.unknown .state{color:#b56f00}
        .empty{display:grid;place-items:center;gap:5px;min-height:72px;padding:12px;border:1px dashed var(--divider-color,#ddd);border-radius:10px;color:var(--secondary-text-color,#6b7280);text-align:center}.empty strong{font-size:13px}.empty small{font-size:13px}.error{padding:8px 10px;border-radius:8px;background:rgba(213,49,47,.09);color:#bd2220;font-size:13px}.more{width:100%;padding:7px;border:0;background:transparent;color:#007f82;font-size:13px;font-weight:800;cursor:pointer}
        @keyframes pulse{50%{opacity:.45}}@media(max-width:700px){.display-grid{grid-template-columns:1fr}}@media(max-width:430px){.display-item{grid-template-columns:46px minmax(0,1fr)}.display-miniature{width:46px;height:31px}.display-health{grid-column:1/-1;justify-self:stretch;padding-top:7px;border-top:1px solid var(--divider-color,#ddd)}.gateway-item{min-width:205px}}
      </style>
      <ha-card>
        <div class="header">
          <span class="logo"><svg viewBox="0 0 512 512" width="38" height="38" aria-hidden="true"><defs><linearGradient id="dei-t" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#00bdb4"/><stop offset="1" stop-color="#007c7c"/></linearGradient></defs><rect x="14" y="14" width="484" height="484" rx="118" fill="url(#dei-t)"/><g transform="translate(84.5 0)"><g fill="#fff"><rect x="104" y="64" width="22" height="64" rx="5"/><rect x="83" y="85" width="64" height="22" rx="5"/></g><rect x="196" y="85" width="64" height="22" rx="5" fill="#ff6b00"/></g><rect x="62" y="146" width="388" height="236" rx="34" fill="#fff"/><rect x="86" y="170" width="340" height="188" rx="12" fill="#e6eae6"/><rect x="112" y="192" width="120" height="14" rx="3" fill="#111"/><rect x="112" y="294" width="46" height="46" fill="#111"/><rect x="170" y="268" width="46" height="72" fill="#111"/><rect x="228" y="240" width="46" height="100" fill="#111"/><rect x="286" y="212" width="46" height="128" fill="#d41414"/><rect x="344" y="262" width="46" height="78" fill="#111"/></svg></span>
          <span class="title"><strong>${escapeHtml(this._config.title || "DRATEK eInk")}</strong><small>${t.displayCount(this._devices.length)}${showGateways ? t.gatewaysOnline(gatewayOnline, this._gateways.length) : ""}</small></span>
          <span class="header-actions"><button class="icon-button ${busy ? "loading" : ""}" data-refresh title="${escapeHtml(t.refresh)}" aria-label="${escapeHtml(t.refresh)}">↻</button><button class="icon-button" data-open-panel title="${escapeHtml(t.openPanel)}" aria-label="${escapeHtml(t.openPanel)}">↗</button></span>
        </div>
        <div class="content">
          <section>
            <div class="section-head"><strong>${escapeHtml(t.displays)}</strong><span class="count">${this._devices.length}</span></div>
            <div style="height:8px"></div>
            ${visibleDevices.length ? `<div class="display-grid">${visibleDevices.map((device) => this._renderDevice(device)).join("")}</div>` : `<div class="empty"><strong>${escapeHtml(this._loadingDevices ? t.loadingDisplays : t.noDisplays)}</strong><small>${escapeHtml(this._loadingDevices ? t.scanning : t.openAndCheck)}</small></div>`}
            ${hiddenCount ? `<button class="more" data-open-panel>${escapeHtml(t.showAll(hiddenCount))}</button>` : ""}
          </section>
          ${showGateways ? `<section><div class="section-head"><strong>${escapeHtml(t.gateways)}</strong><span class="count">${gatewayOnline}/${this._gateways.length}</span></div><div style="height:8px"></div>${this._gateways.length ? `<div class="gateway-list">${this._gateways.map((gateway) => this._renderGateway(gateway)).join("")}</div>` : `<div class="empty"><strong>${escapeHtml(this._loadingGateways ? t.loadingGateways : t.noGateways)}</strong></div>`}</section>` : ""}
          ${this._error ? `<div class="error">${escapeHtml(t.partialError)}: ${escapeHtml(this._error)}</div>` : ""}
        </div>
      </ha-card>`;

    this.shadowRoot.querySelector("[data-refresh]")?.addEventListener("click", () => this._loadData(true));
    this.shadowRoot.querySelectorAll("[data-open-panel]").forEach((element) => {
      element.addEventListener("click", () => {
        // A display tile carries its own address, the header and "show all"
        // buttons do not. The panel picks the address up from the query string
        // and opens that display's settings instead of its default tab.
        const address = element.dataset.openPanel || "";
        window.history.pushState(null, "", address
          ? `${DRATEK_EINK_PANEL_PATH}?device=${encodeURIComponent(address)}`
          : DRATEK_EINK_PANEL_PATH);
        window.dispatchEvent(new Event("location-changed"));
      });
    });
    this.shadowRoot.querySelectorAll("[data-gateway-url]").forEach((element) => {
      element.addEventListener("click", () => {
        const url = element.dataset.gatewayUrl;
        if (url) window.open(url, "_blank", "noopener,noreferrer");
      });
    });
  }
}

class DratekEinkOverviewCardEditor extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._config = {};
  }

  setConfig(config) {
    this._config = { ...(config || {}) };
    this._render();
  }

  set hass(value) {
    this._hass = value;
  }

  _changed(key, value) {
    const config = { ...this._config, [key]: value };
    this._config = config;
    this.dispatchEvent(new CustomEvent("config-changed", {
      detail: { config },
      bubbles: true,
      composed: true,
    }));
  }

  _render() {
    const t = STRINGS[languageFor(this._hass)];
    this.shadowRoot.innerHTML = `
      <style>
        :host{display:grid;gap:14px;padding:8px 0;color:var(--primary-text-color);font-family:var(--ha-font-family,Arial,sans-serif)}
        label{display:grid;gap:6px;font-size:13px;font-weight:650}input,select{width:100%;padding:10px 11px;border:1px solid var(--divider-color,#ccc);border-radius:8px;background:var(--card-background-color,#fff);color:var(--primary-text-color);font:inherit}.toggle{display:flex;align-items:center;gap:9px}.toggle input{width:18px;height:18px}
      </style>
      <label>${escapeHtml(t.editorTitle)}<input data-field="title" value="${escapeHtml(this._config.title || "DRATEK eInk")}"></label>
      <label>${escapeHtml(t.editorMaxDisplays)}<input data-field="max_displays" type="number" min="1" max="20" value="${Number(this._config.max_displays) || 6}"></label>
      <label>${escapeHtml(t.editorRefresh)}<select data-field="refresh_interval"><option value="30">${escapeHtml(t.seconds30)}</option><option value="60">${escapeHtml(t.minute1)}</option><option value="120">${escapeHtml(t.minutes2)}</option><option value="300">${escapeHtml(t.minutes5)}</option><option value="900">${escapeHtml(t.minutes15)}</option></select></label>
      <label class="toggle"><input data-field="show_gateways" type="checkbox" ${this._config.show_gateways === false ? "" : "checked"}> ${escapeHtml(t.editorShowGateways)}</label>`;
    const refreshSelect = this.shadowRoot.querySelector('[data-field="refresh_interval"]');
    refreshSelect.value = String(Number(this._config.refresh_interval) || 60);
    this.shadowRoot.querySelector('[data-field="title"]').addEventListener("input", (event) => this._changed("title", event.target.value));
    this.shadowRoot.querySelector('[data-field="max_displays"]').addEventListener("change", (event) => this._changed("max_displays", Math.min(20, Math.max(1, Number(event.target.value) || 6))));
    refreshSelect.addEventListener("change", (event) => this._changed("refresh_interval", Number(event.target.value)));
    this.shadowRoot.querySelector('[data-field="show_gateways"]').addEventListener("change", (event) => this._changed("show_gateways", event.target.checked));
  }
}

if (!customElements.get("dratek-eink-overview-card")) {
  customElements.define("dratek-eink-overview-card", DratekEinkOverviewCard);
}
if (!customElements.get("dratek-eink-overview-card-editor")) {
  customElements.define("dratek-eink-overview-card-editor", DratekEinkOverviewCardEditor);
}

window.customCards = window.customCards || [];
if (!window.customCards.some((card) => card.type === "dratek-eink-overview-card")) {
  // The picker entry is registered once at load, long before a hass object
  // exists, so it reads the language off the document Home Assistant rendered.
  const pickerCzech = languageFor(null) === "cs";
  window.customCards.push({
    type: "dratek-eink-overview-card",
    name: pickerCzech ? "DRATEK eInk – přehled" : "DRATEK eInk – overview",
    description: pickerCzech
      ? "Kompaktní přehled displejů, baterií, signálu a gatewayí."
      : "A compact overview of displays, batteries, signal and gateways.",
    preview: true,
    documentationURL: "https://github.com/dratek-cz/dratek-eink-homeassistant",
  });
}

console.info(`DRATEK eInk overview card v${DRATEK_EINK_OVERVIEW_VERSION}`);
