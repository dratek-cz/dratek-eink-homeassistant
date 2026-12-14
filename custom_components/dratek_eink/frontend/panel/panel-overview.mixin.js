import { signalChip, batteryState, signalState } from "./panel-status-icons.js?v=redesign-22";
import { bezelOpen, bezelClose } from "./panel-bezel.js?v=bezel-1";
// The Displeje screen of the Studio redesign (design-navrhy/01-prehled): page
// head, four figures, a filter/sort bar and one card per
// display that says in words what the display is doing right now.
//
// Every action keeps the data attributes the older card used
// (data-device-settings, data-device-card-settings, data-device-price-sale,
// data-cancel-queue-job, data-view-mode, #deviceSearch), so _bind() in
// panel-inspector wires them exactly as before. Only the filter and sort
// controls are new and are bound in _bindStudioOverview.

import { statusFor, agoWords, intervalWords, WEAK_SIGNAL_DBM } from "./panel-human-status.js?v=redesign-22";

const STUDIO_SORTS = [
  ["attention", "Nejdřív problémy"],
  ["written", "Naposledy odesláno"],
  ["name", "Název"],
  ["battery", "Baterie (nejnižší první)"],
  ["signal", "Signál (nejslabší první)"],
];

// Up to this many displays the page shows the Přehled box with the next step
// beside the cards; with more, the scan button lives in the toolbar.
const STUDIO_FEW = 2;
const STUDIO_VIEWS = [
  ["large", "mdi:view-grid-outline", "Velké"],
  ["compact", "mdi:view-grid-compact", "Malé"],
  ["list", "mdi:view-list", "Seznam"],
];

// A display silent for a minute shows a calm "chvíli se neozval"; the backend calls it out of range after three.
const BRIEF_UNSEEN_SECONDS = 60;

// A weak signal is worth a warning only when it lasts: short dips must not make the cards jump.
const WEAK_SIGNAL_AFTER_MS = 10 * 60 * 1000; // weak for this long before the warning appears
const SIGNAL_RECOVERED_AFTER_MS = 2 * 60 * 1000; // good for this long before it goes away
const SIGNAL_MEMORY_MS = 30 * 60 * 1000; // after a longer silence the old spell says nothing about now
const SIGNAL_MEMORY_KEY = "dratek-eink-weak-signal";

export const overviewMixin = {
  _studioAddress(device) {
    return String(device?.address || "").toUpperCase();
  },

  _studioSignalMemory() {
    if (!this._weakSignals) {
      try { this._weakSignals = JSON.parse(window.localStorage.getItem(SIGNAL_MEMORY_KEY) || "{}") || {}; } catch (error) { this._weakSignals = {}; }
    }
    return this._weakSignals;
  },

  // Whether the display's signal has stayed weak long enough to warn about it.
  _studioWeakSignal(device, now = Date.now()) {
    const entry = this._studioSignalMemory()[this._studioAddress(device)];
    return Boolean(entry) && now - entry.seen <= SIGNAL_MEMORY_MS && entry.weak - entry.since >= WEAK_SIGNAL_AFTER_MS;
  },

  // Feed one fresh scan reading. Only a new scan counts, never a repaint of old data.
  // The weak spell is remembered in this browser, so a page reload does not restart the wait.
  _studioObserveSignal(device, now = Date.now()) {
    this._studioSignalMemory();
    const key = this._studioAddress(device);
    const stored = this._weakSignals[key];
    let entry = stored && now - stored.seen <= SIGNAL_MEMORY_MS ? stored : null;
    const raw = device?.rssi;
    const rssi = raw === null || raw === undefined || raw === "" ? NaN : Number(raw);
    // A silent display repeats its last reading, which is no new evidence either way.
    if (Number.isFinite(rssi) && !device.temporarily_unseen) {
      if (rssi < WEAK_SIGNAL_DBM) entry = { since: entry?.since ?? now, weak: now, good: 0, seen: now };
      else if (entry) {
        const good = entry.good || now;
        entry = now - good >= SIGNAL_RECOVERED_AFTER_MS ? null : { ...entry, good, seen: now };
      }
    }
    // Memory is always current; the browser storage is written on a turn of the story or twice a minute.
    const turned = Boolean(entry) !== Boolean(stored) || (entry && (entry.since !== stored.since || Boolean(entry.good) !== Boolean(stored.good)));
    const save = turned || (entry && now - (stored?.saved || 0) >= 30000);
    if (entry) this._weakSignals[key] = { ...entry, saved: save ? now : stored?.saved || 0 };
    else delete this._weakSignals[key];
    if (save) {
      try { window.localStorage.setItem(SIGNAL_MEMORY_KEY, JSON.stringify(this._weakSignals)); } catch (error) { /* private window: memory only */ }
    }
  },

  _studioJobsFor(device) {
    const address = this._studioAddress(device);
    return (this._queue?.jobs || []).filter((job) => String(job.address || "").toUpperCase() === address);
  },

  _studioAutomationFor(device) {
    const address = this._studioAddress(device);
    return (this._automations || []).find((item) => String(item.address || "").toUpperCase() === address) || null;
  },

  _studioLastWrittenAt(device) {
    const draft = this._deviceDrafts?.[this._studioAddress(device)] || this._deviceDrafts?.[device?.address];
    const value = Number(draft?.preview_updated_at || 0);
    return Number.isFinite(value) && value > 0 ? value : 0;
  },

  _studioHasContent(device) {
    const draft = this._deviceDrafts?.[this._studioAddress(device)] || this._deviceDrafts?.[device?.address];
    return Boolean(
      draft?.preview_image
      || String(device?.preview_image || "").startsWith("data:image/")
      || String(device?.last_image || "").startsWith("data:image/")
    );
  },

  // One state per display, in the order a person would want to hear about it:
  // a write in progress beats everything, a display out of range beats a weak
  // battery, and only a display with nothing to report is "V pořádku". The
  // wording itself lives in panel-human-status.js.
  _studioDisplayState(device) {
    const jobs = this._studioJobsFor(device);
    const writing = jobs.find((job) => job.status === "writing");
    const queued = jobs.find((job) => job.status === "queued");
    const latestFinished = jobs
      .filter((job) => job.finished_at)
      .sort((a, b) => Number(b.finished_at) - Number(a.finished_at))[0];
    const failed = latestFinished?.status === "failed" ? latestFinished : null;
    const percent = Number(this._batteryInfo(device)?.percent);
    const offline = this._displayIsOutOfRange(device);
    const unseenFor = this._displayUnseenFor(device);
    const unseenWords = this._formatUnseenFor(unseenFor);
    const empty = !this._studioHasContent(device);
    const human = statusFor({
      name: this._deviceTitle(device),
      batteryPercent: percent,
      rssi: device.rssi,
      weakSignal: this._studioWeakSignal(device),
      outOfRange: offline,
      pathUnavailable: Boolean((device.preferred_path || (device.paths || [])[0])?.unavailable),
      unseenWords: !offline && device.temporarily_unseen && unseenFor >= BRIEF_UNSEEN_SECONDS ? unseenWords : "",
      writing: Boolean(writing),
      queued: Boolean(queued),
      failedMessage: failed ? String(failed.error || "") : undefined,
      hasContent: !empty,
      automationText: this._studioAutomationText(device),
      writtenAt: this._studioLastWrittenAt(device),
    });
    return {
      human,
      writing,
      queued,
      failed,
      offline,
      unseenWords,
      empty,
      attention: human.attention,
    };
  },

  // "obnovuje se každých 5 min" - the part of the status sentence about automation.
  _studioAutomationText(device) {
    const automation = this._studioAutomationFor(device);
    if (!automation || automation.enabled === false) return "";
    const mode = automation.refresh_trigger_mode;
    const every = intervalWords(automation.refresh_interval_seconds);
    if (mode === "entity_only") return "obnovuje se při změně hodnoty";
    if (mode === "interval_only") return every ? `obnovuje se ${every}` : "obnovuje se automaticky";
    return every ? `obnovuje se ${every} a při změně hodnoty` : "obnovuje se automaticky";
  },

  _studioAgo(timestampMs) {
    return agoWords(timestampMs);
  },

  // "Kam je displej připojený" as one item of the card's data row: gateway name or
  // Bluetooth, struck through when that gateway is down, with a lock when the route was pinned by hand.
  _studioRoute(device, state) {
    const path = device.preferred_path || (device.paths || [])[0];
    const locked = device.gateway_selection === "manual";
    if (!path) return { icon: "mdi:lan-pending", name: "Spojení se hledá", title: "Jak se displej připojuje", cls: "is-quiet", locked: false };
    const local = path.type === "local";
    const down = state.human.kind === "gateway";
    return {
      icon: down ? "mdi:router-wireless-off" : local ? "mdi:bluetooth" : "mdi:router-wireless",
      name: local ? "Bluetooth" : path.name || "gateway",
      title: down ? "Gateway je nedostupná" : locked ? "Trasa je ručně zamčená" : "Jak se displej připojuje",
      cls: down ? "is-down" : "",
      locked,
    };
  },

  _plural(count, one, few, many) {
    const n = Math.abs(Number(count) || 0);
    if (n === 1) return one;
    if (n >= 2 && n <= 4) return few;
    return many;
  },

  // Problems first (a display that does not answer, a failed send, a weak
  // battery), then what is being sent, then the rest by the last send.
  _studioAttentionRank(state) {
    const order = { unseen: 0, failed: 1, gateway: 2, battery: 3, signal: 4, brief: 5, writing: 6, queued: 7, empty: 8, ok: 9 };
    return order[state.human.kind] ?? 9;
  },

  _studioSortValue() {
    return STUDIO_SORTS.some(([value]) => value === this._studioSort) ? this._studioSort : "attention";
  },

  // Default: what needs a person first. The other orders are one choice away.
  _studioFilteredDevices(devices) {
    const query = String(this._deviceSearchQuery || "").trim().toLowerCase();
    const filter = this._studioFilter === "attention" ? "attention" : "all";
    const sort = this._studioSortValue();
    const name = (device) => this._deviceTitle(device);
    const percent = (device) => {
      const value = Number(this._batteryInfo(device)?.percent);
      return Number.isFinite(value) ? value : Infinity;
    };
    const signal = (device) => {
      const value = Number(device.rssi);
      return Number.isFinite(value) ? value : Infinity;
    };
    const byName = (a, b) => name(a.device).localeCompare(name(b.device), "cs", { numeric: true });
    const rank = (a, b) => this._studioAttentionRank(a.state) - this._studioAttentionRank(b.state);
    const written = (a, b) => this._studioLastWrittenAt(b.device) - this._studioLastWrittenAt(a.device);
    const list = (query ? devices.filter((device) => this._deviceMatchesSearch(device, query)) : [...devices])
      .map((device) => ({ device, state: this._studioDisplayState(device) }))
      .filter(({ state }) => filter === "all" || state.attention);
    const order = {
      attention: (a, b) => rank(a, b) || written(a, b) || byName(a, b),
      written: (a, b) => written(a, b) || rank(a, b) || byName(a, b),
      name: (a, b) => byName(a, b),
      battery: (a, b) => (percent(a.device) - percent(b.device)) || byName(a, b),
      signal: (a, b) => (signal(a.device) - signal(b.device)) || byName(a, b),
    }[sort];
    return list.sort(order);
  },

  // Two filters only: everything, or what needs a person's attention.
  _renderStudioToolbar(devices) {
    if (!devices.length) return "";
    const attention = devices.filter((device) => this._studioDisplayState(device).attention).length;
    const active = this._studioFilter === "attention" ? "attention" : "all";
    const chip = (value, label) => `<button type="button" class="studio-chip-btn" aria-pressed="${active === value}" data-studio-filter="${value}">${label}</button>`;
    const sort = this._studioSortValue();
    const view = this._effectiveViewMode(this._deviceViewMode, devices.length);
    return `<div class="studio-bar"><div class="studio-toolbar">
      <label class="studio-search"><ha-icon icon="mdi:magnify"></ha-icon><span class="sr-only">Hledat displej</span><input type="search" id="deviceSearch" aria-label="Hledat displej" placeholder="Hledat podle názvu…" value="${this._escape(this._deviceSearchQuery || "")}"></label>
      <div class="studio-tools">
      <div class="studio-chips" role="group" aria-label="Filtr displejů">${chip("all", `Všechny (${devices.length})`)}${chip("attention", `Vyžadují pozornost (${attention})`)}</div>
      <label class="studio-sort"><span>Řadit podle</span><select id="studioSort" aria-label="Řadit displeje">${STUDIO_SORTS.map(([value, label]) => `<option value="${value}" ${sort === value ? "selected" : ""}>${label}</option>`).join("")}</select></label>
      <div class="studio-seg" role="group" aria-label="Zobrazení displejů">${STUDIO_VIEWS.map(([value, icon, label]) => `<button type="button" class="${view === value ? "on" : ""}" aria-pressed="${view === value}" data-view-scope="devices" data-view-mode="${value}" title="${label}" aria-label="${label}"><ha-icon icon="${icon}"></ha-icon><span>${label}</span></button>`).join("")}</div>
      ${this._lockBackendMissing === true ? "" : `<button type="button" class="studio-btn studio-bulk" data-dk-open="locks" title="${this._escape(this._dlT?.("Zamknout nebo odemknout víc displejů najednou") || "")}" aria-label="${this._escape(this._dlT?.("Zamknout nebo odemknout víc displejů najednou") || "")}"><ha-icon icon="mdi:lock-outline"></ha-icon><span class="studio-bulk-label">${this._escape(this._dlT?.("Zámky") || "Zámky")}</span></button>`}
      <button type="button" class="studio-btn studio-bulk" data-dk-open="send" title="${this._escape(this._dlT?.("Odeslat šablonu Drátek") || "")}" aria-label="${this._escape(this._dlT?.("Odeslat šablonu Drátek") || "")}"><ha-icon icon="mdi:broadcast"></ha-icon><span class="studio-bulk-label">Drátek</span></button>
      </div>
      ${devices.length > STUDIO_FEW ? this._renderStudioScan("toolbar") : ""}
    </div></div>`;
  },

  _renderStudioEmptyState() {
    const wizard = typeof this._openWizard === "function"
      ? `<button type="button" class="studio-btn is-text" data-open-wizard>Spustit průvodce</button>`
      : "";
    const step = (n, title, text) => `<div class="empty-step"><span class="empty-step-n">${n}</span><b>${title}</b><span>${text}</span></div>`;
    return `<section class="card studio-empty-state" aria-live="polite">
      <span class="studio-empty-badge"><ha-icon icon="mdi:monitor"></ha-icon></span>
      <h1>${this._loading ? "Hledáme vaše displeje…" : "Zatím tu nejsou žádné displeje"}</h1>
      <p>${this._loading ? "Hledání trvá asi 30 sekund." : "Vložte do displeje DRÁTEK baterii, dejte ho do dosahu a my ho najdeme. Hledání trvá asi 30 sekund."}</p>
      <div class="studio-empty-actions"><button type="button" class="studio-btn is-primary-soft is-big" data-studio-scan ${this._loading ? "disabled" : ""}><ha-icon icon="mdi:magnify"></ha-icon>Hledat displeje</button>${wizard}</div>
      ${this._studioScanNote() ? `<p class="studio-scan-note" role="status">${this._studioScanNote()}</p>` : ""}
      <div class="empty-steps">
        ${step(1, "Připravte displej", "Vložte baterii a dejte displej do dosahu.")}
        ${step(2, "Dejte mu do 10 metrů", "Od gatewaye nebo od Home Assistantu s Bluetooth.")}
        ${step(3, "Vyberte, co zobrazí", "Cenu, počasí, teplotu nebo vlastní obrázek.")}
      </div>
    </section>`;
  },

  _renderStudioDeviceCards(devices) {
    if (!devices.length) return this._renderStudioEmptyState();
    const entries = this._studioFilteredDevices(devices);
    if (!entries.length) {
      return `<div class="card"><div class="empty-state"><ha-icon icon="mdi:magnify-close"></ha-icon><h2>Nic nenalezeno</h2><p>Zkuste jiný název nebo zrušte filtr.</p><button type="button" class="studio-btn" data-studio-reset><ha-icon icon="mdi:filter-remove-outline"></ha-icon>Zrušit hledání a filtr</button></div></div>`;
    }
    const mode = this._effectiveViewMode(this._deviceViewMode, devices.length);
    const cards = entries.map(({ device, state }) => {
      const address = this._escape(device.address);
      const title = this._escape(this._deviceTitle(device));
      const battery = this._batteryInfo(device);
      const human = state.human;
      const editing = this._editingDeviceAddress === device.address;
      const size = this._devicePreviewSize(device);
      const route = this._studioRoute(device, state);
      let action;
      if (human.cta.id === "cancel") {
        action = `<button type="button" class="studio-btn is-primary-soft is-wide" data-cancel-queue-job="${this._escape(state.queued.id)}"><ha-icon icon="mdi:close"></ha-icon>${this._escape(human.cta.label)}</button>`;
      } else if (human.cta.id === "wait") {
        action = `<button type="button" class="studio-btn is-primary-soft is-wide" disabled aria-live="polite"><ha-icon icon="mdi:progress-upload"></ha-icon>${this._escape(human.cta.label)}</button>`;
      } else if (human.cta.id === "try") {
        const steps = human.steps.map((text) => `<li>${this._escape(text)}</li>`).join("");
        action = `<details class="tile-try is-wide"><summary class="studio-btn"><ha-icon icon="mdi:help-circle-outline"></ha-icon>Co zkusit</summary><ol>${steps}</ol></details>`;
      } else {
        action = `<button type="button" class="studio-btn is-primary-soft is-wide" data-device-settings="${address}"><ha-icon icon="${human.kind === "empty" ? "mdi:plus" : "mdi:cog-outline"}"></ha-icon>${this._escape(human.cta.label)}</button>`;
      }
      const nameBlock = editing
        ? `<input class="studio-name-input" data-device-name-input="${address}" value="${this._escape(this._deviceNameDraft)}" placeholder="Například Kuchyň" aria-label="Název displeje"><button type="button" class="studio-icon-btn is-save" data-device-name-save="${address}" title="Uložit název" aria-label="Uložit název"><ha-icon icon="mdi:check"></ha-icon></button>`
        : `<span class="studio-name-row"><strong>${title}</strong><button type="button" class="studio-icon-btn is-rename" data-device-rename="${address}" title="${device.display_name ? "Přejmenovat displej" : "Pojmenovat displej"}" aria-label="${device.display_name ? "Přejmenovat displej" : "Pojmenovat displej"}"><ha-icon icon="mdi:pencil-outline"></ha-icon></button></span>`;
      const fine = human.fine.text
        ? `<span class="studio-card-fine" title="${this._escape(human.fine.title)}"><ha-icon icon="mdi:clock-outline"></ha-icon><span>${this._escape(human.fine.text)}</span></span>`
        : "";
      const sub = fine || this._virtualBadge?.(device) ? `<div class="studio-card-sub">${fine}${this._virtualBadge?.(device) || ""}</div>` : "";
      // The state without relying on colour alone: a corner badge on the preview and a veil with
      // words over a display that cannot be reached. The full sentence appears over the preview
      // while the pointer (or keyboard focus, or a tap) is on the badge. A neutral state keeps its
      // short strip; a healthy display gets none of this.
      const marked = human.look !== "ok" && human.look !== "neutral";
      const badge = marked
        ? `<button type="button" class="sc-badge" aria-label="${this._escape(human.label)}"><ha-icon icon="${human.icon}"></ha-icon></button><span class="sc-note" role="tooltip"><ha-icon icon="${human.icon}"></ha-icon><span class="sc-status-copy"><b>${this._escape(human.label)}</b>${human.note && human.kind !== "empty" ? `<span>${this._escape(human.note)}</span>` : ""}</span></span>`
        : "";
      const veil = human.kind === "unseen" ? `Nehlásí se · ${state.unseenWords}` : human.kind === "gateway" ? "Gateway nedostupná" : "";
      const strip = marked || human.kind === "ok" || (human.kind === "empty" && mode === "large")
        ? ""
        : `<div class="studio-card-status" role="status"><ha-icon icon="${human.icon}"></ha-icon><span class="sc-status-copy"><b>${this._escape(human.label)}</b>${mode === "large" && human.note && human.kind !== "empty" ? `<span>${this._escape(human.note)}</span>` : ""}</span></div>`;
      const batteryTone = batteryState(battery.percent, battery.voltage).tone;
      const signalTone = signalState(device.rssi).tone;
      const quiet = state.offline || human.kind === "gateway";
      const signalWord = quiet ? "Bez signálu" : signalState(device.rssi).known ? signalState(device.rssi).word.split(" ")[0] : "Neznámý";
      const listExtras = mode === "list"
        ? `<span class="sc-item" title="Rozlišení displeje"><ha-icon icon="mdi:aspect-ratio"></ha-icon>${size.width} × ${size.height} px</span>`
        : "";
      return `<article class="studio-card" data-look="${human.look}" data-state="${human.kind}" data-locked="${this._isDisplayLocked?.(device) ? "true" : "false"}" data-device-card-settings="${address}" role="button" tabindex="0" aria-label="Otevřít displej ${title}${human.kind === "ok" ? "" : ` · ${this._escape(human.label)}`}">
        ${human.kind === "writing" ? `<span class="sc-progress" aria-hidden="true"></span>` : ""}
        ${this._renderPaletteDots(device, false, "is-bookmark")}
        <div class="studio-card-preview"${marked ? "" : ` title="${this._escape(human.fine.title)}"`}>${human.kind === "empty" && mode === "large" ? this._renderEmptyPreview(device) : this._renderDevicePreview(device, mode === "list" ? "mini" : mode === "compact" ? "compact" : "large")}${veil ? `<span class="sc-veil">${this._escape(veil)}</span>` : ""}${badge}${this._dlLockButton?.(device, mode) || ""}</div>
        <header class="studio-card-head">
          <div class="studio-card-title ${editing ? "is-editing" : ""}">${nameBlock}</div>
          ${sub}
        </header>
        <div class="studio-card-health">
          <span class="sc-item ${human.flags.battery ? `is-problem is-${batteryTone}` : ""}">${this._batteryChip(device)}</span>
          <span class="sc-item ${human.flags.signal ? `is-problem is-${signalTone}` : ""} ${quiet ? "is-quiet" : ""}">${signalChip(quiet ? null : device.rssi, { text: signalWord })}</span>
          <span class="sc-item sc-route ${route.cls}" title="${this._escape(route.title)}"><ha-icon icon="${route.icon}"></ha-icon><span>${this._escape(route.name)}</span>${route.locked ? `<ha-icon class="sc-lock" icon="mdi:lock-outline"></ha-icon>` : ""}</span>
          ${listExtras}
        </div>
        ${strip}
        <div class="studio-card-actions">${action}</div>
      </article>`;    }).join("");
    return `<div class="studio-grid mode-${mode}">${cards}</div>${this._renderPriceSaleDialog()}`;
  },

  _renderStudioDevicesTab(result) {
    const devices = result?.devices || [];
    const few = devices.length > 0 && devices.length <= STUDIO_FEW;
    const cards = this._renderStudioDeviceCards(devices);
    return `${devices.length ? '<h1 class="sr-only">Displeje</h1>' : ""}
      ${this._renderStudioToolbar(devices)}
      ${few ? `<div class="studio-few"><div class="studio-few-cards">${cards}</div>${this._renderStudioSummary(devices)}</div>${this._renderStudioNext(devices)}` : cards}`;
  },

  // With one or two displays the grid leaves the right half empty, so that room shows
  // the state of the whole system in a few lines and the one next step.
  // A display with no look yet: instead of a hatched placeholder, an invitation filling the whole preview.
  _renderEmptyPreview(device) {
    const size = this._devicePreviewSize(device);
    const address = this._escape(device.address);
    return `<div class="device-preview-wrap preview-large">${bezelOpen(size.width, size.height, "dz-bz-empty", device.address)}<button type="button" class="studio-empty-preview" data-device-settings="${address}">
      <span class="ep-art"><svg viewBox="0 0 64 64" aria-hidden="true"><rect x="6" y="12" width="52" height="34" rx="5" fill="none" stroke="currentColor" stroke-width="3"/><path d="M22 54h20M32 46v8" stroke="currentColor" stroke-width="3" stroke-linecap="round"/><path d="M32 22v14M25 29h14" stroke="currentColor" stroke-width="3.4" stroke-linecap="round"/></svg></span>
      <strong>Vybrat obsah</strong><small>Cena, počasí, teplota nebo vlastní obrázek</small>
    </button>${bezelClose()}</div>`;
  },

  _renderStudioNext(devices) {
    const empty = devices.find((device) => !this._studioHasContent(device));
    const target = (empty || devices[0])?.address || "";
    const tile = (icon, title, text, attrs) => `<button type="button" class="studio-next-tile" ${attrs}><span class="studio-next-icon"><ha-icon icon="${icon}"></ha-icon></span><span><b>${title}</b><small>${text}</small></span><ha-icon class="studio-next-go" icon="mdi:chevron-right"></ha-icon></button>`;
    return `<section class="studio-next" aria-label="Co dál">
      <h2>Co dál</h2>
      <div class="studio-next-grid">
        ${tile("mdi:monitor", "Vybrat obsah pro displej", "Cena, počasí, teplota nebo vlastní obrázek.", `data-device-settings="${this._escape(target)}"`)}
        ${tile("mdi:update", "Nastavit automatické aktualizace", "Displej se bude aktualizovat sám.", 'data-tab="automations"')}
        ${tile("mdi:router-wireless", "Přidat gateway nebo displej", "Gateway zvětší dosah, nový displej najdeme v okolí.", 'data-tab="gateways"')}
      </div>
    </section>`;
  },

  _renderStudioSummary(devices) {
    const attention = devices.filter((device) => this._studioDisplayState(device).attention).length;
    const gateways = this._gateways || [];
    const online = gateways.filter((gateway) => gateway.status?.ok === true).length;
    const jobs = (this._queue?.jobs || []).filter((job) => job.finished_at);
    const last = jobs.sort((a, b) => Number(b.finished_at) - Number(a.finished_at))[0];
    const sending = (this._queue?.jobs || []).filter((job) => ["queued", "writing"].includes(job.status)).length;
    const row = (icon, label, value) => `<li><ha-icon icon="${icon}"></ha-icon><span>${label}</span><b>${value}</b></li>`;
    const next = this._studioNextStep(devices, sending);
    return `<aside class="card studio-summary" aria-label="Přehled systému">
      <h2>Přehled</h2>
      <ul>
        ${row("mdi:monitor", "Displeje", String(devices.length))}
        ${row("mdi:alert-circle-outline", "Vyžadují pozornost", String(attention))}
        ${row("mdi:router-wireless", "Gatewaye online", gateways.length ? `${online} z ${gateways.length}` : "žádná")}
        ${row("mdi:send", "Právě se odesílá", String(sending))}
        ${row("mdi:clock-outline", "Poslední odeslání", last ? this._studioAgo(Number(last.finished_at) * 1000) : "zatím žádné")}
      </ul>
      <div class="studio-summary-step is-${next.tone}">
        <b>Další krok</b>
        <span>${next.text}</span>
        <div class="studio-step-actions">${next.action}${this._renderStudioScan(next.scanPrimary ? "primary" : "plain")}</div>
      </div>
    </aside>`;
  },

  // The one next step, by what the whole system needs: a problem first (with the
  // action that leads to it), then a display with nothing to show, then a send
  // in progress, and only when all is well the invitation to look for a new
  // display. The scan button sits in the box either way (as the main action
  // only in the last case), so the text and the button always belong together.
  _studioNextStep(devices, sending) {
    const button = (label, icon, attrs) => `<button type="button" class="studio-btn is-primary" ${attrs}><ha-icon icon="${icon}"></ha-icon>${label}</button>`;
    const states = devices.map((device) => ({ device, state: this._studioDisplayState(device) }));
    const problem = states.filter(({ state }) => state.attention).sort((a, b) => this._studioAttentionRank(a.state) - this._studioAttentionRank(b.state))[0];
    if (problem) {
      const text = {
        unseen: "Displej se nehlásí. Zkontrolujte baterii a dosah.",
        failed: "Odeslání na displej se nepovedlo. Zkuste to znovu.",
        gateway: "Gateway displeje neodpovídá. Zkontrolujte její napájení.",
        battery: "Displeji dochází baterie. Vyměňte ji co nejdřív.",
        signal: "Displej má slabý signál. Přemístěte ho blíž ke gateway.",
      }[problem.state.human.kind] || "Zkontrolujte displej, který vyžaduje pozornost.";
      return { tone: "warn", text, action: button("Co zkusit", "mdi:lifebuoy", `data-device-settings="${this._escape(problem.device.address)}"`) };
    }
    const blank = states.find(({ state }) => state.empty);
    if (blank) return { tone: "info", text: "Vyberte obsah pro displej, který zatím nic nezobrazuje.", action: button("Vybrat obsah", "mdi:image-plus", `data-device-settings="${this._escape(blank.device.address)}"`) };
    if (sending) return { tone: "info", text: "Právě se odesílá. Displej se za chvilku překreslí.", action: `<button type="button" class="studio-btn is-primary" data-tab="queue"><ha-icon icon="mdi:send"></ha-icon>Zobrazit odesílání</button>` };
    return { tone: "ok", text: "Všechno je v pořádku. U nového displeje zkontrolujte baterii a stiskněte Hledat nové displeje.", action: "", scanPrimary: true };
  },

  _studioScanNote() {
    if (this._loading) return "Hledám displeje, trvá to asi 10 sekund.";
    const found = this._scanStatus?.found;
    if (found === undefined) return "";
    return found ? `Nalezeno nových: ${found}` : "Nic nového nenalezeno.";
  },

  // The scan action in one place: the button, and next to it what the search is
  // doing or how the last one ended (the ~8 s scan must not look frozen).
  _renderStudioScan(mode) {
    const busy = Boolean(this._loading);
    const note = this._studioScanNote();
    return `<div class="studio-scan is-${mode}">
      <button type="button" class="studio-btn ${mode === "primary" ? "is-primary" : ""}" data-studio-scan title="${busy ? "Hledám…" : "Hledat nové displeje"}" aria-label="${busy ? "Hledám…" : "Hledat nové displeje"}" ${busy ? 'disabled aria-live="polite"' : ""}><ha-icon icon="mdi:refresh"></ha-icon><span class="studio-scan-label">${busy ? "Hledám…" : "Hledat nové displeje"}</span></button>
      <span class="studio-scan-note" role="status">${note}</span>
    </div>`;
  },

  _bindStudioOverview() {
    const root = this.shadowRoot;
    root.querySelectorAll("[data-studio-filter]").forEach((button) => button.addEventListener("click", () => {
      this._studioFilter = button.dataset.studioFilter === "attention" ? "attention" : "all";
      this._saveUiPreference("studio-device-filter", this._studioFilter);
      this._render();
      this._paint();
    }));
    root.querySelector("#studioSort")?.addEventListener("change", (event) => {
      this._studioSort = event.target.value;
      this._saveUiPreference("studio-device-sort", this._studioSort);
      this._render();
      this._paint();
    });
    root.querySelectorAll("[data-studio-reset]").forEach((button) => button.addEventListener("click", () => {
      this._deviceSearchQuery = "";
      this._studioFilter = "all";
      this._saveUiPreference("studio-device-filter", "all");
      this._render();
      this._paint();
    }));
    root.querySelectorAll("[data-studio-scan]").forEach((button) => button.addEventListener("click", () => this._scan()));
    root.querySelectorAll("[data-open-wizard]").forEach((button) => button.addEventListener("click", () => this._openWizard?.()));
  },
};

export const STUDIO_OVERVIEW_CSS = `
.studio-head{display:flex;align-items:center;gap:14px;flex-wrap:wrap}
.studio-head-title{flex:1;min-width:220px;display:grid;gap:3px}
.studio-head-title h1{margin:0;font-size:24px;font-weight:700;letter-spacing:-.4px;line-height:1.15}
.studio-head-title span{color:var(--secondary-text-color);font-size:13px}
.studio-search{display:flex;align-items:center;gap:8px;width:min(360px,100%);height:42px;padding:0 12px;border:1px solid var(--divider-color);border-radius:var(--r-s);background:var(--card-background-color);color:var(--secondary-text-color)}
.studio-search ha-icon{--mdc-icon-size:20px}
.studio-search input{flex:1;min-width:0;height:100%;border:0;outline:0;background:transparent;color:var(--primary-text-color);font:inherit;font-size:14px}
.studio-search:focus-within{border-color:var(--dratek-teal);box-shadow:0 0 0 3px rgba(0,155,155,.15)}
.studio-btn{display:inline-flex;align-items:center;justify-content:center;gap:7px;height:38px;padding:0 14px;border:1px solid var(--divider-color);border-radius:var(--r-s);background:var(--card-background-color);color:var(--primary-text-color);font:inherit;font-size:13.5px;font-weight:700;white-space:nowrap;cursor:pointer;min-height:0;box-shadow:none;text-transform:none;letter-spacing:0}
.studio-btn ha-icon{--mdc-icon-size:18px}
.studio-btn:hover{border-color:var(--primary);color:var(--primary-ink)}
.studio-btn.is-primary{height:42px;padding:0 18px;border-color:var(--primary);background:var(--primary);color:var(--on-primary);box-shadow:none}
.studio-btn.is-primary:hover{background:var(--primary-hover);border-color:var(--primary-hover);color:var(--on-primary)}
.studio-btn.is-teal{border-color:var(--primary);background:var(--primary);color:var(--on-primary)}
.studio-btn.is-teal:hover{background:var(--primary-hover);border-color:var(--primary-hover);color:var(--on-primary)}
.studio-btn.is-sale{border-color:var(--bad);background:var(--bad-soft);color:var(--bad)}
.studio-btn.is-wide{flex:1}
.studio-btn.is-primary-soft{border-color:var(--primary);background:var(--primary);color:var(--on-primary)}
.studio-btn.is-primary-soft:hover{background:var(--primary-hover);border-color:var(--primary-hover);color:var(--on-primary)}
.studio-chip.is-info{background:var(--primary-soft);color:var(--primary-ink)}
.studio-chip.is-neutral{background:var(--surface-2);color:var(--text-2);box-shadow:inset 0 0 0 1px var(--line)}
.studio-btn[disabled]{opacity:.7;cursor:progress}
.page .system-alert-stack{display:grid;gap:10px}
.page .system-alert.is-info{display:flex;align-items:center;gap:14px;padding:12px 16px;border:1px solid var(--line);border-radius:var(--r-m);background:var(--primary-soft);color:var(--primary-text-color);box-shadow:none}
.page .system-alert.is-info .system-alert-icon{display:grid;place-items:center;width:34px;height:34px;border-radius:10px;background:var(--surface);color:var(--primary-ink);box-shadow:none}
.page .system-alert.is-info .system-alert-icon ha-icon{--mdc-icon-size:20px}
.page .system-alert.is-info .system-alert-copy{flex:1;min-width:0}
.page .system-alert.is-info .system-alert-copy strong{color:var(--primary-ink);font-size:14px}
.page .system-alert.is-info .system-alert-copy p{margin:2px 0 0;color:var(--primary-text-color);font-size:13px}
.page .system-alert.is-info .system-alert-copy small{color:var(--secondary-text-color);font-size:13px}
.page .system-alert.is-info .system-alert-action{height:38px;min-height:0;padding:0 16px;border:0;border-radius:var(--r-s);background:var(--primary);color:var(--on-primary);font-size:14px;font-weight:700;box-shadow:none}
@keyframes studio-spin{to{transform:rotate(360deg)}}
button.studio-stat{width:100%;justify-content:flex-start;font:inherit;color:inherit;text-align:left;cursor:pointer}
button.studio-stat:hover{border-color:var(--dratek-teal)}
.studio-chip{display:inline-flex;align-items:center;gap:6px;height:26px;padding:0 10px;border-radius:99px;font-size:13px;font-weight:700;white-space:nowrap;flex:none;background:var(--divider-color);color:var(--secondary-text-color)}
.studio-chip ha-icon{--mdc-icon-size:16px}
.studio-chip.is-ok{background:var(--ok-soft);color:var(--ok)}
.studio-chip.is-warn{background:var(--warn-soft);color:var(--warn)}
.studio-chip.is-bad{background:var(--bad-soft);color:var(--bad)}
.studio-chip.is-teal{background:var(--primary-soft);color:var(--primary-ink)}
.studio-chip.is-org{background:var(--accent-soft);color:var(--accent-ink)}

:host([data-w~="m760"]) .page .system-alert.is-info{flex-wrap:wrap}
:host([data-w~="m760"]) .page .system-alert.is-info .system-alert-copy{flex:1 1 calc(100% - 48px)}
:host([data-w~="m760"]) .page .system-alert.is-info .system-alert-action{width:100%}
:host([data-w~="m760"]) .studio-head .studio-btn.is-primary{flex:1}


.studio-icon-btn{display:grid;place-items:center;width:48px;height:48px;border:1px solid var(--line);border-radius:var(--r-s);background:var(--surface);color:var(--text);cursor:pointer;list-style:none}
.studio-icon-btn::-webkit-details-marker{display:none}
.studio-icon-btn:hover{border-color:var(--primary);color:var(--primary-ink)}
.studio-icon-btn ha-icon{--mdc-icon-size:24px}
.tile-try{flex:1;min-width:0}
.tile-try>summary{display:flex;align-items:center;justify-content:center;gap:var(--s2);list-style:none;cursor:pointer}
.tile-try>summary::-webkit-details-marker{display:none}
.studio-empty-state{display:grid;justify-items:center;gap:var(--s3);padding:var(--s6) var(--s5);text-align:center}
.studio-empty-state h2{margin:0;font-size:22px;text-transform:none;letter-spacing:0;color:var(--text)}
.studio-empty-state p{margin:0;max-width:520px;font-size:16px;color:var(--text-2)}
.studio-empty-badge{display:grid;place-items:center;width:72px;height:72px;border-radius:50%;background:var(--primary-soft);color:var(--primary-ink)}
.studio-empty-badge ha-icon{--mdc-icon-size:40px}
.studio-empty-actions{display:flex;flex-wrap:wrap;justify-content:center;gap:var(--s3)}
.studio-empty-actions .studio-btn{height:48px;font-size:16px;padding:0 var(--s5)}
.studio-head-title h1{font-size:30px}
.studio-head-title span{font-size:16px}
.studio-btn{height:44px;font-size:16px}
.studio-search{height:48px;border-radius:var(--r-pill)}
.studio-search input{font-size:16px}
:host([data-w~="m760"]) .studio-head .studio-btn.is-primary{flex:1 1 100%}



/* ---- Displeje cards. Order: preview, name (+ quiet line), battery / signal / route, state strip (not for a healthy display), one wide button.
   The look of a state comes from data-look on the card: --sc is its colour, --sc-soft its tint. ---- */
.studio-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,300px),1fr));gap:var(--s5)}
.studio-grid.mode-compact{grid-template-columns:repeat(auto-fill,minmax(min(100%,250px),1fr));gap:var(--s4)}
.studio-grid.mode-list{grid-template-columns:minmax(0,1fr);gap:var(--s3)}
.studio-card{--sc:var(--text-2);--sc-soft:var(--surface-2);--sc-ph:136px;position:relative;display:flex;flex-direction:column;gap:var(--s2);min-width:0;padding:var(--s4);border:1px solid var(--line);border-radius:var(--r-m);background:var(--surface);box-shadow:var(--shadow-1);overflow:hidden;cursor:pointer;transition:box-shadow .15s,transform .15s}
.studio-card:hover{box-shadow:var(--shadow-2);transform:translateY(-2px)}
.studio-card:focus-visible{outline:3px solid var(--focus);outline-offset:2px}
.studio-grid.mode-compact .studio-card{--sc-ph:84px;padding:var(--s3)}
.studio-grid.mode-list .studio-card{--sc-ph:64px}
.studio-card[data-look="warn"]{--sc:var(--warn);--sc-soft:var(--warn-soft)}
.studio-card[data-look="bad"]{--sc:var(--bad);--sc-soft:var(--bad-soft)}
.studio-card[data-look="busy"]{--sc:var(--primary-ink);--sc-soft:var(--primary-soft)}
.studio-card[data-look="wait"]{--sc:var(--wait);--sc-soft:var(--wait-soft)}
.studio-card:is([data-look="warn"],[data-look="bad"],[data-look="busy"],[data-look="wait"]){border-color:color-mix(in srgb,var(--sc) 50%,var(--line));background:color-mix(in srgb,var(--sc-soft) 55%,var(--surface))}
.studio-card:is([data-look="warn"],[data-look="bad"],[data-look="busy"],[data-look="wait"])::before{content:"";position:absolute;inset:0 0 auto 0;height:5px;background:var(--sc)}
.studio-card[data-state="queued"]{border-style:dashed}
.studio-card-preview{position:relative;display:grid;place-items:center}
/* Side gutters for the corner icons and the ink rectangle, so the display never slides under them. */
.studio-grid:not(.mode-list) .studio-card-preview{padding-inline:24px}
.studio-card-preview .device-preview-wrap{width:100%;padding:0;margin:0;background:none}
.studio-grid .studio-card-preview .device-preview-fit{position:relative;width:min(100%,calc(var(--sc-ph) * var(--frame-ratio,2.4)))!important;max-width:100%;height:auto!important;aspect-ratio:var(--frame-ratio,2.4);margin:0 auto}
.studio-grid .studio-empty-preview{height:var(--sc-ph);min-height:0;aspect-ratio:auto!important;padding:var(--s2)}
.studio-grid .studio-empty-preview .ep-art svg{width:36px;height:36px}
.studio-grid .studio-empty-preview strong{font-size:var(--fs-m)}
.studio-card:is([data-state="unseen"],[data-state="gateway"]) .studio-card-preview .device-preview-fit{filter:grayscale(1);opacity:.55}
.studio-card:is([data-state="unseen"],[data-state="gateway"]) .studio-card-preview .device-preview-fit::after{content:"";position:absolute;inset:0;pointer-events:none;background:repeating-linear-gradient(135deg,transparent 0 7px,color-mix(in srgb,var(--sc) 35%,transparent) 7px 9px)}
.sc-veil{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);max-width:calc(100% - var(--s4));padding:3px var(--s3);border:1px solid var(--sc);border-radius:var(--r-pill);background:var(--surface);color:var(--sc);font-size:var(--fs-xs);font-weight:700;line-height:1.4;white-space:nowrap;box-shadow:var(--shadow-1)}
.sc-badge{position:absolute;top:-6px;right:-6px;display:grid;place-items:center;width:32px;height:32px;border-radius:50%;background:var(--sc);color:var(--surface);box-shadow:0 0 0 3px color-mix(in srgb,var(--sc-soft) 55%,var(--surface)),var(--shadow-1)}
.sc-badge ha-icon{--mdc-icon-size:20px}
button.sc-badge{z-index:6;min-width:0;min-height:0;margin:0;padding:0;border:0;cursor:help}
button.sc-badge::before{content:"";position:absolute;inset:-6px;border-radius:50%}
button.sc-badge:hover{background:var(--sc);filter:none;transform:none}
.studio-grid.mode-list button.sc-badge:hover{transform:translateY(-50%)}
.sc-note{position:absolute;left:0;right:0;top:0;min-height:100%;z-index:5;display:flex;align-items:center;gap:var(--s2);box-sizing:border-box;padding:var(--s3) var(--s6) var(--s3) var(--s3);border:1px solid color-mix(in srgb,var(--sc) 55%,var(--line));border-radius:var(--r-s);background:linear-gradient(var(--sc-soft),var(--sc-soft)),var(--surface);color:var(--text);font-size:var(--fs-s);line-height:1.4;text-align:left;box-shadow:var(--shadow-2);opacity:0;visibility:hidden;transition:opacity .15s,visibility 0s linear .15s}
.sc-note>ha-icon{--mdc-icon-size:24px;flex:none;color:var(--sc)}
.sc-badge:hover~.sc-note,.sc-badge:focus-visible~.sc-note,.sc-note:hover{opacity:1;visibility:visible;transition:opacity .15s}
@media (hover:none){.sc-badge:focus~.sc-note{opacity:1;visibility:visible;transition:opacity .15s}}
.studio-grid.mode-compact .sc-note{padding:var(--s2) var(--s6) var(--s2) var(--s2);font-size:var(--fs-xs)}
.studio-grid.mode-list .sc-note{right:auto;top:50%;transform:translateY(-50%);width:min(440px,76vw);min-height:0;padding:var(--s2) var(--s3) var(--s2) 44px}
.studio-grid.mode-list .sc-note>ha-icon{display:none}
@media (prefers-reduced-motion:reduce){.sc-note{transition:none}}
.sc-badge::after{content:"";position:absolute;inset:-3px;border-radius:50%;border:2px solid var(--sc);opacity:0}
.studio-card[data-state="writing"] .sc-badge::after{animation:sc-ping 1.8s ease-out infinite}
/* Sending: the card's top edge itself runs as the progress bar, so it never covers the display. */
.sc-progress{position:absolute;left:0;right:0;top:0;z-index:1;height:5px;overflow:hidden;pointer-events:none;background:color-mix(in srgb,var(--sc) 22%,var(--surface))}
.sc-progress::before{content:"";position:absolute;top:0;bottom:0;left:0;width:40%;border-radius:inherit;background:var(--sc);animation:sc-slide 1.6s ease-in-out infinite}
@keyframes sc-slide{from{transform:translateX(-100%)}to{transform:translateX(250%)}}
@keyframes sc-ping{from{transform:scale(1);opacity:.8}to{transform:scale(1.8);opacity:0}}
@media(prefers-reduced-motion:reduce){.sc-progress::before{animation:none;width:100%}.studio-card[data-state="writing"] .sc-badge::after{animation:none}}
.studio-card-head{display:grid;gap:2px;min-width:0}
.studio-card-title{min-width:0}
.studio-card-title.is-editing{display:flex;align-items:center;gap:var(--s2)}
.studio-card-title strong{font-size:var(--fs-l);line-height:1.3;font-weight:700;overflow-wrap:anywhere}
.studio-grid.mode-compact .studio-card-title strong{font-size:var(--fs-m)}
.studio-name-row{display:flex;align-items:center;gap:var(--s1);min-width:0}
.studio-name-row strong{flex:0 1 auto;min-width:0}
.studio-icon-btn.is-rename{width:40px;height:40px;flex:none;margin:-8px 0;border:0;background:none;box-shadow:none;color:var(--text-2)}
.studio-icon-btn.is-rename:hover{background:var(--primary-soft);color:var(--primary-ink)}
.studio-icon-btn.is-rename ha-icon{--mdc-icon-size:20px}
.studio-card-sub{display:flex;align-items:center;gap:var(--s2);min-width:0;color:var(--text-2);font-size:var(--fs-xs);line-height:1.4}
.studio-card-fine{display:inline-flex;align-items:center;gap:var(--s1);flex:1 1 auto;min-width:0}
.studio-card-fine ha-icon{--mdc-icon-size:16px;flex:none}
.studio-card-fine>span{min-width:0;overflow-wrap:anywhere;white-space:normal}
.studio-card-fine{align-items:flex-start}
.studio-card-fine ha-icon{margin-top:2px}
.studio-card-sub{flex-wrap:wrap;align-items:flex-start}
.studio-card-sub .virtual-badge{flex:none;margin-left:auto}
.studio-grid.mode-compact .studio-card-sub{display:none}
.studio-card-health{display:flex;flex-wrap:wrap;align-items:center;gap:var(--s1);margin:0 -8px;min-width:0;color:var(--text-2);font-size:var(--fs-xs)}
.sc-item{--i:var(--text);--i-soft:transparent;display:inline-flex;align-items:center;gap:6px;min-width:0;min-height:28px;padding:0 8px;border-radius:var(--r-pill)}
.sc-item ha-icon{--mdc-icon-size:18px;flex:none}
.sc-item.is-problem{background:var(--i-soft);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--i) 45%,transparent)}
.sc-item.is-problem.is-bad{--i:var(--bad);--i-soft:var(--bad-soft)}
.sc-item.is-problem.is-warn{--i:var(--warn);--i-soft:var(--warn-soft)}
.sc-item.is-problem .st-chip{color:var(--i)}
.sc-item.is-problem .st-text{font-weight:700}
.sc-route{flex:1 1 auto}
.sc-route>span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
/* In the grid the route always stays on the same row, at the right; a long gateway name is shortened. */
.studio-grid:not(.mode-list) .studio-card-health{flex-wrap:nowrap}.studio-grid:not(.mode-list) .studio-card-health>.sc-item:not(.sc-route){flex:none}.studio-grid:not(.mode-list) .studio-card-health>.sc-route{flex:1 1 0;justify-content:flex-end}.studio-grid:not(.mode-list) .sc-route>span{min-width:0}.studio-grid:not(.mode-list) .studio-card-health>.sc-item{padding:0 6px;gap:5px}
.studio-grid.mode-list .studio-card>.pal-strip.is-bookmark{right:var(--s4);left:auto;top:50%;height:56px;transform:translateY(-50%)}
.sc-route.is-quiet,.sc-item.is-quiet{color:var(--text-2)}
.sc-route.is-down{color:var(--bad);font-weight:700}
.sc-route.is-down>span{text-decoration:line-through}
.sc-lock{--mdc-icon-size:16px!important}
.studio-toolbar .studio-bulk{flex:none;width:42px;height:42px;min-height:42px;padding:0;border-radius:var(--r-pill);font-size:var(--fs-s);white-space:nowrap}
.studio-bulk-label{display:none}
@container tbar (min-width:1700px){.studio-toolbar .studio-bulk{width:auto;padding:0 16px}.studio-bulk-label{display:inline}}
.studio-card-status{display:flex;align-items:flex-start;gap:var(--s2);padding:var(--s2) var(--s3);border-radius:var(--r-s);background:var(--sc-soft);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--sc) 30%,transparent);color:var(--text);font-size:var(--fs-s);line-height:1.4}
.studio-card-status>ha-icon{--mdc-icon-size:20px;flex:none;margin-top:1px;color:var(--sc)}
.sc-status-copy{display:grid;gap:2px;min-width:0}
.sc-status-copy b{color:var(--sc);font-weight:700}
.studio-grid.mode-compact .studio-card-status{padding:var(--s1) var(--s2);font-size:var(--fs-xs)}
.studio-grid.mode-compact .sc-veil,.studio-grid.mode-list .sc-veil{display:none}
.studio-card-actions{display:flex;gap:var(--s2);align-items:stretch;margin-top:auto}
.studio-card-actions .studio-btn,.studio-card-actions .tile-try>summary{height:44px;min-height:44px;font-size:var(--fs-m);border-radius:var(--r-s)}
.studio-grid.mode-compact .studio-card-actions .studio-btn,.studio-grid.mode-compact .studio-card-actions .tile-try>summary,.studio-grid.mode-list .studio-card-actions .studio-btn,.studio-grid.mode-list .studio-card-actions .tile-try>summary{height:40px;min-height:40px;font-size:var(--fs-s)}
.tile-try ol{margin:var(--s3) 0 0;padding:var(--s3) var(--s3) var(--s3) 32px;border-radius:var(--r-s);background:var(--sc-soft);color:var(--text);font-size:var(--fs-s);line-height:1.5}
.studio-grid.mode-list .studio-card{display:grid;grid-template-columns:148px minmax(0,1.3fr) minmax(0,1.2fr) minmax(220px,auto);grid-template-areas:"pre head health act" "pre status health act";align-items:center;column-gap:var(--s4);row-gap:var(--s1);padding:var(--s3) var(--s7) var(--s3) var(--s5)}
.studio-grid.mode-list .studio-card:hover{transform:none}
.studio-grid.mode-list .studio-card::before{inset:0 auto 0 0!important;width:5px;height:auto!important}
.studio-grid.mode-list .studio-card-preview{grid-area:pre;margin:0;min-width:0}
.studio-grid.mode-list .sc-badge{top:50%;right:auto;left:0;transform:translateY(-50%)}
.studio-grid.mode-list .studio-card-head{grid-area:head}
.studio-grid.mode-list .studio-card-status{grid-area:status}
.studio-grid.mode-list .studio-card-health{grid-area:health}
.studio-grid.mode-list .studio-card-actions{grid-area:act;margin:0}
:host([data-w~="m1100"]) .studio-grid.mode-list .studio-card{grid-template-columns:120px minmax(0,1fr) minmax(190px,auto);grid-template-areas:"pre head act" "pre status act" "pre health act"}
:host([data-w~="m760"]) .studio-grid.mode-list .studio-card{grid-template-columns:96px minmax(0,1fr);grid-template-areas:"pre head" "pre status" "health health" "act act"}
`;
