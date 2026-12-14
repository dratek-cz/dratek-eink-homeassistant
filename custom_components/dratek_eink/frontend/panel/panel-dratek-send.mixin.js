// "Odeslat šablonu Drátek": the picker that replaces the blind "send to every
// display" tile, and the same picker in "Zámky displejů" mode for locking or
// unlocking many displays at once. One dialog, three ways to use it:
//
//   send   - choose displays, choose what happens to them, confirm the count,
//            watch the displays being queued one by one, retry the failed ones;
//   locks  - choose displays, lock or unlock them;
//   confirm - a plain yes/no (used by "Unlock and send").
//
// The list is built once and then patched in place (a checkbox, a counter, a
// status): re-rendering the whole panel for every click would repaint every
// display card behind the dialog, which is what made a 40-display shelf
// stutter. The page render only mounts the dialog from `this._dk`, so a
// background refresh can never lose the selection.
//
// The logo itself is rendered per display by panel-brand-logo.mixin.js (palette
// and size differ), and the server-side part - which displays may be touched,
// cancelling their waiting jobs and, on request, their automations - is the
// `dratek_eink/devices/broadcast_prepare` command. A locked display is never
// sent to: it is not selectable, and the backend would refuse it anyway.

import { dkText, dkDisplays } from "./panel-i18n-lock.js?v=lock-1";
import { BRAND_VARIANTS, brandVariantsFor, resolveBrandVariant, brandVariantLabel } from "./panel-brand-art.js?v=brand-art-1";

const SUPPORTED_PALETTES = new Set(["bw", "bwr", "bwry"]);
const PALETTE_WORDS = { bw: "Černobílá", bwr: "Červená", bwry: "Červená + žlutá", bwrgby: "6 barev", bwrgbyo: "7 barev" };
// English for the variant picker, its preview and the locked-display choice; the
// rest of this dialog lives in panel-i18n-lock.js.
const LOCAL_EN = {
  "6 barev": "6 colours",
  "7 barev": "7 colours",
  "Barevná": "Colour",
  "Na tmavém podkladu": "On a dark background",
  "Varianta": "Variant",
  "Náhled": "Preview",
  "Náhled odesílaného obrazu": "Preview of the image to be sent",
  "Přesně tento obraz se odešle. Černobílé displeje tisknou vždy černobíle.": "Exactly this image is sent. Black-and-white displays always print in black and white.",
  "Přesně tento obraz se odešle.": "Exactly this image is sent.",
  "jen náhled": "preview only",
  "Varianta: {name}. Každý displej ji dostane podle své palety.": "Variant: {name}. Each display gets it in its own palette.",
  "Odeslat i na zamčené displeje": "Send to locked displays too",
  "Zamčené displeje": "Locked displays",
  "Zamčených: {n}. Jejich obsah se přepíše a zůstanou zamčené.": "Locked: {n}. Their content is replaced and they stay locked.",
  "Zamčených: {n}. Teď se přeskočí.": "Locked: {n}. They are skipped now.",
  "Žádný displej není zamčený.": "No display is locked.",
  "Vybrat všechny i zamčené": "Select all incl. locked",
  "Jen zamčené ({n})": "Locked only ({n})",
  "Rychlý výběr zamčených": "Quick selection of locked displays",
  "Zamčený: přepíše se a zůstane zamčený.": "Locked: gets overwritten and stays locked.",
  "Vybráno {n} z {total}, z toho zamčených: {locked}": "{n} of {total} selected, locked among them: {locked}",
  "Přepíše se i obsah zamčených displejů ({n}): {names}. Zůstanou zamčené.": "The content of locked displays is replaced too ({n}): {names}. They stay locked.",
  "Zamčené displeje se přeskočí ({n}).": "Locked displays are skipped ({n}).",
  "Odemčené displeje zůstanou odemčené, zamčené zůstanou zamčené.": "Unlocked displays stay unlocked, locked ones stay locked.",
  "a další ({n})": "and {n} more",
  "Zamčený, zůstává zamčený.": "Locked, stays locked.",
  "Běžící Home Assistant při tomto odeslání automatiku vždy zruší. Ponechat ji půjde po jeho restartu.": "The running Home Assistant always cancels the automation with this send. Keeping it works after a restart.",
};
export const MAX_PER_REQUEST = 300;

export const dratekSendMixin = {
  _dkT(cs, vars) {
    const language = this._uiLanguage?.() || "cs";
    return dkText(language, (language === "en" && LOCAL_EN[cs]) || cs, vars);
  },

  _dkCountWord(count) {
    return dkDisplays(this._uiLanguage?.() || "cs", count);
  },

  // ------------------------------------------------------------- the model ---

  _dkRows() {
    const out = [];
    for (const device of this._result?.devices || []) {
      const address = this._dlAddress(device);
      if (!address) continue;
      const size = this._devicePreviewSize(device);
      const palette = String(device.palette || "bwr");
      const path = device.preferred_path || (device.paths || [])[0];
      const gwId = !path ? "" : path.type === "local" ? "local" : String(path.id || path.name || "gateway");
      const gwName = !path ? "" : path.type === "local" ? "Bluetooth" : String(path.name || "gateway");
      const battery = Number(this._batteryInfo(device)?.percent);
      out.push({
        device, address, size, palette, gwId, gwName,
        title: this._deviceTitle(device),
        model: String(device.model || ""),
        online: !this._displayIsOutOfRange(device) && !device.temporarily_unseen,
        battery: Number.isFinite(battery) ? battery : null,
        locked: this._isDisplayLocked(device),
        virtual: device.virtual === true || String(address).startsWith("VR:TU:AL:"),
        // Real 6/7-colour displays cannot be written yet; a virtual one is only simulated, so it can.
        unsupported: !(device.virtual === true || String(address).startsWith("VR:TU:AL:")) && !SUPPORTED_PALETTES.has(palette),
        inUse: !!this._brandLogoDisplayInUse?.(device),
        preview: (() => {
          const image = this._deviceDrafts?.[address]?.preview_image;
          return typeof image === "string" && image.startsWith("data:image/") ? image : "";
        })(),
      });
    }
    return out.sort((a, b) => a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: "base" }));
  },

  // Can this row be ticked? In "locks" mode everything can. In "send" mode an
  // unsupported display cannot, and a locked one only after the user turned on
  // "Odeslat i na zamčené displeje".
  _dkSelectable(row, mode = this._dk?.mode, includeLocked = this._dk?.includeLocked) {
    return mode === "locks" ? true : !row.unsupported && (!row.locked || includeLocked === true);
  },

  _dkSelectedRows(rows = this._dkRows()) {
    const dk = this._dk;
    return rows.filter((row) => dk?.selected?.has(row.address) && this._dkSelectable(row));
  },

  // What the running backend can do. One from before "keep_automation" really kept
  // anything sends no list, and then keeping an automation is not offered.
  _dkReadFeatures(result) {
    this._bulkFeatures = new Set(Array.isArray(result?.features) ? result.features : []);
  },

  _dkCanKeepAutomation() {
    return this._bulkFeatures?.has("keep_automation") === true;
  },

  async _dkLoadFeatures() {
    const before = this._dkCanKeepAutomation();
    try {
      this._dkReadFeatures(await this._hass?.callWS({ type: "dratek_eink/devices/get_locks" }));
    } catch (_error) {
      this._dkReadFeatures(null);
    }
    const dk = this._dk;
    if (before !== this._dkCanKeepAutomation() && dk?.kind === "picker" && dk.open && !dk.running) this._dkMount();
  },

  // ---------------------------------------------------------- opening/closing ---

  _dkOpen({ mode = "send", preselect = [], step = "pick", preselectAll = false } = {}) {
    // A send still running keeps its dialog; opening just brings it back.
    if (this._dk?.running) { this._dk.open = true; this._dkMount({ focus: true }); return; }
    const rows = this._dkRows();
    // A fresh dialog never includes locked displays by itself.
    if (preselectAll) preselect = rows.filter((row) => this._dkSelectable(row, mode, false)).map((row) => row.address);
    const selected = new Set(preselect.map((item) => this._dlAddress(item)).filter((address) => {
      const row = rows.find((item) => item.address === address);
      return row && this._dkSelectable(row, mode, false);
    }));
    this._dk = {
      open: true, kind: "picker", mode, step, selected, query: "", scroll: 0,
      lockAfter: false, cancelAuto: true, includeLocked: false,
      // Displays asked for by name ("Jen tento displej"): a locked one among them is
      // ticked once locked displays are included.
      requested: preselectAll ? [] : preselect.map((item) => this._dlAddress(item)),
      status: new Map(), notice: "", running: false, summary: null,
      variant: this._dkInitialVariant([...selected]),
      opener: mode === "locks" ? "locks" : "send",
    };
    this._dkMount({ focus: true });
    if (mode !== "locks") this._dkLoadFeatures();
  },

  // "Barevná" unless every preselected display was last sent the same other variant.
  _dkInitialVariant(addresses) {
    const stored = new Set(addresses.map((address) => this._brandLogoStoredVariant?.({ address }) || "color"));
    return stored.size === 1 ? [...stored][0] : "color";
  },

  _dkConfirm({ icon, title, text, confirm, cancel }) {
    return new Promise((resolve) => {
      this._dkResolve?.(false);
      this._dkResolve = resolve;
      this._dk = { open: true, kind: "confirm", icon, title, text, confirm, cancel, opener: "" };
      this._dkMount({ focus: true });
    });
  },

  _dkClose({ result = false, restoreFocus = true } = {}) {
    const dk = this._dk;
    if (!dk) return;
    const resolve = this._dkResolve;
    this._dkResolve = null;
    if (dk.running) dk.open = false; else this._dk = null;
    if (dk.kind === "confirm") this._dk = null;
    this._dkMount({ focus: false });
    // A tool that carries on in the background is announced on its page.
    if (dk.kind === "tool" && dk.running) { this._render(); this._paint(); }
    if (restoreFocus) {
      const selector = dk.returnFocus || (dk.opener === "locks" ? '[data-dk-open="locks"]' : dk.opener === "send" ? '[data-dk-open="send"]' : "[data-template-send]");
      window.requestAnimationFrame(() => this.shadowRoot?.querySelector(selector)?.focus({ preventScroll: true }));
    }
    resolve?.(result);
  },

  // ------------------------------------------------------------- rendering ---

  _renderDkRoot() {
    return `<div class="dk-root" data-dk-root>${this._renderDkDialog()}</div>`;
  },

  _renderDkDialog() {
    const dk = this._dk;
    if (!dk?.open) return "";
    // Bulk tools of Pokročilé share this dialog's shell, keys and focus handling.
    if (dk.kind === "tool") return this._dtRenderDialog?.() || "";
    const T = (cs, vars) => this._dkT(cs, vars);
    const e = (value) => this._escape(value);
    if (dk.kind === "confirm") {
      return `<div class="dk-backdrop" data-dk-backdrop>
        <section class="dk-dialog is-small" role="alertdialog" aria-modal="true" aria-labelledby="dkTitle" aria-describedby="dkDesc" tabindex="-1">
          <header class="dk-head"><span class="dk-head-icon"><ha-icon icon="${e(dk.icon || "mdi:help-circle-outline")}"></ha-icon></span><div class="dk-head-text"><h2 id="dkTitle">${e(dk.title)}</h2><p id="dkDesc">${e(dk.text)}</p></div></header>
          <footer class="dk-foot"><button type="button" class="studio-btn" data-dk-confirm-no>${e(dk.cancel)}</button><button type="button" class="studio-btn is-primary" data-dk-confirm-yes>${e(dk.confirm)}</button></footer>
        </section></div>`;
    }
    const rows = this._dkRows();
    const locks = dk.mode === "locks";
    const title = locks ? T("Zámky displejů") : T("Odeslat šablonu Drátek");
    const sub = locks
      ? T("Zamčený displej se hromadným odesláním nepřepíše. Automatické aktualizace na něm běží dál.")
      : dk.step === "confirm" ? T("Ještě jednou zkontrolujte, co se stane.")
      : dk.step === "run" ? T("Logo se zařazuje do fronty. Okno můžete zavřít, odesílání poběží dál.")
      : dk.step === "done" ? T("Hotovo. Zápis na displeje probíhá postupně přes dostupné gateway.")
      : T("Vyberte displeje, na které se pošle firemní logo Drátek.");
    const icon = locks ? "mdi:lock-outline" : "mdi:broadcast";
    let body = "";
    let foot = "";
    if (dk.step === "pick") {
      body = this._dkPickBody(rows);
      foot = this._dkPickFoot(rows);
    } else if (dk.step === "confirm") {
      body = this._dkConfirmBody(rows);
      foot = `<button type="button" class="studio-btn" data-dk-go="pick"><ha-icon icon="mdi:arrow-left"></ha-icon>${e(T("Zpět"))}</button><button type="button" class="studio-btn is-primary" data-dk-go="run">${e(T("Ano, odeslat na {n}", { n: this._dkCountWord(this._dkSelectedRows(rows).length) }))}</button>`;
    } else {
      body = this._dkRunBody(rows);
      foot = this._dkRunFoot();
    }
    return `<div class="dk-backdrop" data-dk-backdrop>
      <section class="dk-dialog" role="dialog" aria-modal="true" aria-labelledby="dkTitle" aria-describedby="dkDesc" tabindex="-1" data-dk-step="${e(dk.step)}">
        <header class="dk-head">
          <span class="dk-head-icon"><ha-icon icon="${icon}"></ha-icon></span>
          <div class="dk-head-text"><h2 id="dkTitle">${e(title)}</h2><p id="dkDesc">${e(sub)}</p></div>
          <button type="button" class="dk-x" data-dk-close aria-label="${e(T("Zavřít"))}" title="${e(T("Zavřít"))}"><ha-icon icon="mdi:close"></ha-icon></button>
        </header>
        <div class="dk-body" data-dk-body>${body}</div>
        <footer class="dk-foot" data-dk-foot>${foot}</footer>
      </section></div>`;
  },

  _dkChips(row) {
    const T = (cs, vars) => this._dkT(cs, vars);
    const e = (value) => this._escape(value);
    const chips = [];
    if (row.locked) chips.push(`<span class="dk-chip is-lock"><ha-icon icon="mdi:lock"></ha-icon>${e(T("Zamčeno"))}</span>`);
    chips.push(row.online
      ? `<span class="dk-chip is-ok"><ha-icon icon="mdi:check-circle-outline"></ha-icon>${e(T("Online"))}</span>`
      : `<span class="dk-chip is-warn"><ha-icon icon="mdi:wifi-off"></ha-icon>${e(T("Nehlásí se"))}</span>`);
    if (row.battery !== null) chips.push(`<span class="dk-chip${row.battery <= 20 ? " is-warn" : ""}"><ha-icon icon="mdi:battery${row.battery <= 20 ? "-alert-variant-outline" : "-outline"}"></ha-icon>${row.battery} %</span>`);
    return chips.join("");
  },

  _dkNote(row, mode) {
    const T = (cs, vars) => this._dkT(cs, vars);
    if (mode === "locks") return "";
    if (row.locked && !this._dk?.includeLocked) return T("Zamčený displej nejde vybrat. Nejdřív ho odemkněte.");
    if (row.locked && !row.unsupported) return T("Zamčený: přepíše se a zůstane zamčený.");
    if (row.unsupported) return T("Barevný displej (6 nebo 7 barev): odesílání na něj zatím není podporováno.");
    if (row.virtual && !SUPPORTED_PALETTES.has(row.palette)) return T("Testovací displej: jen simulace.");
    if (!row.online) return T("Nehlásí se. Logo se zapíše, až se ozve.");
    if (row.inUse) return T("Má vlastní obsah, odesláním se přepíše.");
    return "";
  },

  _dkRowHtml(row, mode) {
    const T = (cs, vars) => this._dkT(cs, vars);
    const e = (value) => this._escape(value);
    const dk = this._dk;
    const selectable = this._dkSelectable(row, mode);
    const checked = selectable && dk.selected.has(row.address);
    const ratio = row.size.width && row.size.height ? Math.max(0.5, Math.min(3, row.size.width / row.size.height)) : 2;
    const thumb = row.preview
      ? `<img src="${e(row.preview)}" alt="" loading="lazy" decoding="async">`
      : `<span class="dk-thumb-empty" aria-hidden="true"></span>`;
    const palette = PALETTE_WORDS[row.palette] ? T(PALETTE_WORDS[row.palette]) : row.palette.toUpperCase();
    const meta = [`${row.size.width} × ${row.size.height} px`, palette, row.gwName].filter(Boolean).join(" · ");
    const note = this._dkNote(row, mode);
    const search = `${row.title} ${row.address} ${row.gwName} ${row.model}`.toLowerCase();
    const unlock = row.locked && mode === "send"
      ? `<button type="button" class="dk-unlock" data-dk-unlock="${e(row.address)}"><ha-icon icon="mdi:lock-open-variant-outline"></ha-icon>${e(T("Odemknout"))}</button>`
      : "";
    return `<li class="dk-row${selectable ? "" : " is-off"}${row.locked ? " is-locked" : ""}" data-dk-row="${e(row.address)}" data-dk-gw="${e(row.gwId)}" data-dk-online="${row.online ? 1 : 0}" data-dk-search="${e(search)}"${dk.query && !search.includes(dk.query) ? " hidden" : ""}>
      <label class="dk-pick">
        <input type="checkbox" class="dk-check" data-dk-check="${e(row.address)}" ${checked ? "checked" : ""} ${selectable ? "" : "disabled"} aria-describedby="dkNote-${e(row.address)}">
        <span class="dk-box" aria-hidden="true"><ha-icon icon="mdi:check"></ha-icon></span>
        <span class="dk-thumb" style="--ar:${ratio.toFixed(3)}">${thumb}</span>
        <span class="dk-main"><strong>${e(row.title)}</strong><small>${e(meta)}</small><span class="dk-chips">${this._dkChips(row)}</span>${note ? `<small class="dk-note${row.locked ? " is-lock" : ""}" id="dkNote-${e(row.address)}"><ha-icon icon="mdi:${row.locked ? "lock-outline" : "alert-outline"}"></ha-icon>${e(note)}</small>` : `<span id="dkNote-${e(row.address)}" hidden></span>`}</span>
      </label>${unlock}
    </li>`;
  },

  _dkPickBody(rows) {
    const dk = this._dk;
    const T = (cs, vars) => this._dkT(cs, vars);
    const e = (value) => this._escape(value);
    const send = dk.mode === "send";
    const gateways = [...new Map(rows.filter((row) => row.gwId).map((row) => [row.gwId, row.gwName])).entries()];
    const art = send && rows.length ? this._dkPreviewSection(rows) : "";
    const list = rows.length
      ? `<ul class="dk-list" data-dk-list role="list">${rows.map((row) => this._dkRowHtml(row, dk.mode)).join("")}</ul><p class="dk-empty" data-dk-empty hidden>${e(T("Nic nenalezeno."))}</p>`
      : `<p class="dk-empty">${e(T("Zatím není známý žádný displej."))}</p>`;
    const summaryText = [dk.lockAfter ? T("zamknout") : "", dk.cancelAuto ? T("zrušit automatiku") : T("ponechat automatiku")].filter(Boolean).join(" · ");
    // Folded by default (the summary line says what is set), so the preview leaves room for the list.
    const optionsOpen = dk.optionsOpen ?? false;
    const missing = this._lockBackendMissing === true;
    const banner = send && missing ? `<p class="dk-banner" role="status"><ha-icon icon="mdi:update"></ha-icon>${e(T("Aktualizace backendu čeká na restart Home Assistantu. Odesílá se starším způsobem po jednom displeji, bez zámků."))}</p>` : "";
    const options = send && !missing ? `
      <details class="dk-options" data-dk-options ${optionsOpen ? "open" : ""}>
        <summary><span>${e(T("Po odeslání"))}</span><small>${e(summaryText)}</small><ha-icon icon="mdi:chevron-down"></ha-icon></summary>
        ${this._dkSwitch("lockAfter", T("Po odeslání displej zamknout"), T("Hromadné odeslání ho pak nepřepíše. Automatické aktualizace zámek nezastaví."), dk.lockAfter)}
        ${this._dkSwitch("cancelAuto", T("Zrušit automatické aktualizace vybraných displejů"), !this._dkCanKeepAutomation() ? T("Běžící Home Assistant při tomto odeslání automatiku vždy zruší. Ponechat ji půjde po jeho restartu.") : dk.cancelAuto ? T("Bez zrušení by automatika logo brzy přepsala.") : T("Vypnuto: automatika zůstane a logo brzy přepíše."), dk.cancelAuto, !this._dkCanKeepAutomation())}
        ${!dk.cancelAuto ? `<p class="dk-warn" role="status"><ha-icon icon="mdi:alert-outline"></ha-icon>${e(T("Bez zrušení automatiky může logo brzy zmizet."))}</p>` : ""}
      </details>` : "";
    return `${art}
      ${banner}
      ${send && !missing ? this._dkLockedChoice(rows) : ""}
      ${options}
      <div class="dk-tools">
        <label class="dk-search"><ha-icon icon="mdi:magnify"></ha-icon><span class="sr-only">${e(T("Hledat displej"))}</span><input type="search" data-dk-search-input value="${e(dk.query)}" placeholder="${e(T("Hledat displej…"))}" autocomplete="off" aria-label="${e(T("Hledat displej"))}"></label>
        <div class="dk-quick" role="group" aria-label="${e(T("Rychlý výběr"))}">
          <button type="button" class="dk-btn" data-dk-all>${e(T("Vybrat vše"))}</button>
          <button type="button" class="dk-btn" data-dk-none>${e(T("Žádný"))}</button>
          <button type="button" class="dk-btn" data-dk-online>${e(T("Jen online"))}</button>
          ${gateways.length > 1 ? `<select class="dk-select" data-dk-gw aria-label="${e(T("Vybrat podle gatewaye"))}"><option value="">${e(T("Podle gatewaye…"))}</option>${gateways.map(([id, name]) => `<option value="${e(id)}">${e(id === "local" ? "Bluetooth" : name)}</option>`).join("")}</select>` : ""}
        </div>
        <p class="dk-count" data-dk-count role="status" aria-live="polite"></p>
      </div>
      ${list}
      <p class="dk-flash" data-dk-flash role="status" aria-live="polite">${e(dk.notice || "")}</p>`;
  },

  // "Odeslat i na zamčené displeje": off until the user turns it on, for this one send only.
  _dkLockedChoice(rows) {
    const T = (cs, vars) => this._dkT(cs, vars);
    const e = (value) => this._escape(value);
    const dk = this._dk;
    const n = rows.filter((row) => row.locked && !row.unsupported).length;
    const help = !n ? T("Žádný displej není zamčený.")
      : dk.includeLocked ? T("Zamčených: {n}. Jejich obsah se přepíše a zůstanou zamčené.", { n }) : T("Zamčených: {n}. Teď se přeskočí.", { n });
    return `<section class="dk-lockbox${dk.includeLocked ? " is-on" : ""}" aria-label="${e(T("Zamčené displeje"))}">
      ${this._dkSwitch("includeLocked", T("Odeslat i na zamčené displeje"), help, dk.includeLocked, !n)}
      ${n ? `<div class="dk-quick" role="group" aria-label="${e(T("Rychlý výběr zamčených"))}"><button type="button" class="dk-btn" data-dk-with-locked>${e(T("Vybrat všechny i zamčené"))}</button><button type="button" class="dk-btn" data-dk-only-locked>${e(T("Jen zamčené ({n})", { n }))}</button></div>` : ""}
    </section>`;
  },

  _dkSwitch(key, label, help, on, disabled = false) {
    const e = (value) => this._escape(value);
    return `<div class="dk-opt"><button type="button" class="dl-switch" role="switch" aria-checked="${!!on}" data-dk-switch="${e(key)}" aria-describedby="dkHelp-${e(key)}"${disabled ? " disabled" : ""}><span class="dl-switch-track" aria-hidden="true"><i></i></span><span class="dl-switch-text"><strong>${e(label)}</strong></span></button><p class="dl-switch-help" id="dkHelp-${e(key)}">${e(help)}</p></div>`;
  },

  _dkPickFoot(rows) {
    const T = (cs, vars) => this._dkT(cs, vars);
    const e = (value) => this._escape(value);
    const n = this._dkSelectedRows(rows).length;
    if (this._dk.mode === "locks") {
      return `<button type="button" class="studio-btn" data-dk-close>${e(T("Zavřít"))}</button>
        <button type="button" class="studio-btn" data-dk-lock-apply="unlock" ${n ? "" : "disabled"}><ha-icon icon="mdi:lock-open-variant-outline"></ha-icon><span data-dk-label="unlock">${e(T("Odemknout ({n})", { n }))}</span></button>
        <button type="button" class="studio-btn is-primary" data-dk-lock-apply="lock" ${n ? "" : "disabled"}><ha-icon icon="mdi:lock-outline"></ha-icon><span data-dk-label="lock">${e(T("Zamknout ({n})", { n }))}</span></button>`;
    }
    return `<button type="button" class="studio-btn" data-dk-close>${e(T("Zrušit"))}</button>
      <button type="button" class="studio-btn is-primary" data-dk-go="confirm" ${n ? "" : "disabled"}><ha-icon icon="mdi:send"></ha-icon><span data-dk-label="send">${e(n ? T("Odeslat na {n}", { n: this._dkCountWord(n) }) : T("Vyberte displeje"))}</span></button>`;
  },

  _dkConfirmBody(rows) {
    const dk = this._dk;
    const T = (cs, vars) => this._dkT(cs, vars);
    const e = (value) => this._escape(value);
    const chosen = this._dkSelectedRows(rows);
    const own = chosen.filter((row) => row.inUse).length;
    const offline = chosen.filter((row) => !row.online).length;
    const locked = chosen.filter((row) => row.locked);
    const lockedSkipped = rows.filter((row) => row.locked && !row.unsupported).length - locked.length;
    const names = locked.slice(0, 6).map((row) => row.title).join(", ") + (locked.length > 6 ? `, ${T("a další ({n})", { n: locked.length - 6 })}` : "");
    const line = (icon, text) => `<li><ha-icon icon="${icon}"></ha-icon><span>${e(text)}</span></li>`;
    const items = [
      line("mdi:send", T("Logo Drátek se zařadí do fronty pro {n}.", { n: this._dkCountWord(chosen.length) })),
      chosen.some((row) => brandVariantsFor(this._brandLogoDevicePalette(row.device)).length > 1)
        ? `<li><ha-icon icon="mdi:palette-outline"></ha-icon><span data-dk-variant-summary></span></li>` : "",
      locked.length ? `<li class="is-warn" data-dk-confirm-locked><ha-icon icon="mdi:lock-alert-outline"></ha-icon><span>${e(T("Přepíše se i obsah zamčených displejů ({n}): {names}. Zůstanou zamčené.", { n: locked.length, names }))}</span></li>` : "",
      lockedSkipped > 0 ? line("mdi:lock-outline", T("Zamčené displeje se přeskočí ({n}).", { n: lockedSkipped })) : "",
      own ? line("mdi:alert-outline", T("Přepíše se obsah {n}.", { n: this._dkCountWord(own) })) : "",
      offline ? line("mdi:wifi-off", T("{n} se nehlásí, zapíšou se, až se ozvou.", { n: offline })) : "",
      line("mdi:tray-full", T("Čekající úlohy vybraných displejů ve frontě se zruší.")),
      line(dk.cancelAuto ? "mdi:cancel" : "mdi:autorenew", dk.cancelAuto ? T("Automatické aktualizace se zruší.") : T("Automatické aktualizace zůstanou nastavené.")),
      line(dk.lockAfter ? "mdi:lock-outline" : "mdi:lock-open-variant-outline", dk.lockAfter ? T("Po odeslání se displeje zamknou.") : locked.length ? T("Odemčené displeje zůstanou odemčené, zamčené zůstanou zamčené.") : T("Displeje zůstanou odemčené.")),
    ].join("");
    return `${this._dkPreviewSection(rows)}<div class="dk-confirm"><h3>${e(T("Zkontrolujte před odesláním"))}</h3><ul class="dk-sum">${items}</ul><p class="dk-undo">${e(T("Tuto akci nelze vzít zpět."))}</p></div>`;
  },

  // ------------------------------------------------------ variant and preview ---

  // One preview per distinct image: displays that share palette, size and
  // orientation get the very same bitmap. The ticked displays are shown; with
  // nothing ticked (or nothing tickable) every display, so the choice of variant
  // can be made first. A real 6/7-colour display is listed as preview only.
  _dkPreviewGroups(rows = this._dkRows()) {
    const chosen = this._dkSelectedRows(rows);
    const shown = chosen.length ? chosen : rows.filter((row) => !row.locked || this._dk?.includeLocked);
    const groups = new Map();
    for (const row of shown.length ? shown : rows) {
      const { width, height } = this._brandLogoSendGeometry(row.device);
      // A panel that cannot be written yet is shown in the inks it physically has.
      const palette = row.unsupported && PALETTE_WORDS[row.palette] ? row.palette : this._brandLogoDevicePalette(row.device);
      const key = `${palette}:${width}x${height}:${row.unsupported ? 1 : 0}`;
      const group = groups.get(key) || { key, palette, width, height, previewOnly: row.unsupported, count: 0 };
      group.count += 1;
      groups.set(key, group);
    }
    const order = Object.keys(PALETTE_WORDS);
    return [...groups.values()].sort((a, b) => Number(a.previewOnly) - Number(b.previewOnly)
      || order.indexOf(a.palette) - order.indexOf(b.palette) || a.width * a.height - b.width * b.height);
  },

  _dkPreviewSection(rows) {
    const T = (cs, vars) => this._dkT(cs, vars);
    const e = (value) => this._escape(value);
    return `<section class="dk-preview" aria-label="${e(T("Náhled odesílaného obrazu"))}">
      <div class="dk-variants" data-dk-variants></div>
      <ul class="dk-shots" data-dk-shots role="list" tabindex="0" aria-label="${e(T("Náhled odesílaného obrazu"))}"></ul>
      <p class="dk-preview-note" data-dk-preview-note></p>
    </section>`;
  },

  // Patched in place like the rest of the dialog: ticking a display must not
  // rebuild the list or lose the scroll position of the previews.
  _dkPatchPreviews() {
    const dk = this._dk;
    const root = this.shadowRoot;
    const holder = root?.querySelector("[data-dk-shots]");
    if (!dk || !holder) return;
    const T = (cs, vars) => this._dkT(cs, vars);
    const e = (value) => this._escape(value);
    const groups = this._dkPreviewGroups();
    const available = BRAND_VARIANTS.filter(([id]) => groups.some((group) => brandVariantsFor(group.palette).includes(id)));
    // Only black-and-white displays: there is nothing to choose.
    const choose = groups.some((group) => brandVariantsFor(group.palette).length > 1);
    const picker = root.querySelector("[data-dk-variants]");
    if (picker) {
      picker.hidden = !choose;
      const html = choose
        ? `<span class="dk-variants-label" id="dkVariantLabel">${e(T("Varianta"))}</span><div class="dk-seg" role="radiogroup" aria-labelledby="dkVariantLabel">${available.map(([id, label]) => `<button type="button" role="radio" aria-checked="${dk.variant === id}" tabindex="${dk.variant === id ? 0 : -1}" data-dk-variant="${id}">${e(T(label))}</button>`).join("")}</div>`
        : "";
      if (picker.dataset.dkKey !== html) {
        const focused = picker.contains(root.activeElement);
        picker.dataset.dkKey = html;
        picker.innerHTML = html;
        picker.querySelectorAll("[data-dk-variant]").forEach((button) => {
          button.addEventListener("click", () => this._dkSetVariant(button.dataset.dkVariant));
          button.addEventListener("keydown", (event) => {
            const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
            if (!step) return;
            event.preventDefault();
            const ids = [...picker.querySelectorAll("[data-dk-variant]")].map((node) => node.dataset.dkVariant);
            this._dkSetVariant(ids[(ids.indexOf(button.dataset.dkVariant) + step + ids.length) % ids.length]);
          });
        });
        if (focused) picker.querySelector('[aria-checked="true"]')?.focus({ preventScroll: true });
      }
    }
    const shots = groups.map((group) => {
      const variant = resolveBrandVariant(group.palette, dk.variant);
      const spec = this._brandLogoSpecForSize(group.width, group.height, group.palette, variant);
      const word = T(PALETTE_WORDS[group.palette] || group.palette.toUpperCase());
      // Native pixels where they fit; a larger panel is scaled down to the card.
      const scale = Math.min(1, 250 / group.width, 132 / group.height);
      const shownWidth = Math.max(1, Math.round(group.width * scale));
      const state = [
        word,
        group.palette === "bw" ? "" : T(brandVariantLabel(variant)),
        group.count > 1 ? `${group.count}×` : "",
      ].filter(Boolean).join(" · ");
      return { spec, html: `<li class="dk-shot${group.previewOnly ? " is-preview-only" : ""}" data-dk-shot="${e(group.key)}" data-dk-variant-shown="${variant}">
        <img data-dk-shot-key="${e(spec.cacheKey)}" width="${shownWidth}" height="${Math.max(1, Math.round(group.height * scale))}" class="${scale >= 1 ? "is-native" : ""}" alt="${e(`${T("Náhled")}: ${group.width} × ${group.height} px, ${state}`)}">
        <span><b>${group.width} × ${group.height}</b> ${e(state)}${group.previewOnly ? ` <em>${e(T("jen náhled"))}</em>` : ""}</span>
      </li>` };
    });
    const html = shots.map((shot) => shot.html).join("");
    if (holder.dataset.dkKey !== html) {
      const left = holder.scrollLeft;
      holder.dataset.dkKey = html;
      holder.innerHTML = html;
      holder.scrollLeft = left;
    }
    for (const { spec } of shots) {
      const show = (dataUrl) => root.querySelectorAll(`[data-dk-shot-key="${CSS.escape(spec.cacheKey)}"]`).forEach((image) => {
        if (image.getAttribute("src") !== dataUrl) image.src = dataUrl;
      });
      const ready = this._brandLogoDitherCache?.get(spec.cacheKey);
      if (ready) show(ready);
      else this._brandLogoBitmap(spec).then(show).catch((error) => console.error("[dratek-eink] Drátek: náhled se nepodařilo vykreslit:", error));
    }
    const note = root.querySelector("[data-dk-preview-note]");
    if (note) note.textContent = T(groups.some((group) => group.palette === "bw") && choose
      ? "Přesně tento obraz se odešle. Černobílé displeje tisknou vždy černobíle."
      : "Přesně tento obraz se odešle.");
    const summary = root.querySelector("[data-dk-variant-summary]");
    if (summary) summary.textContent = T("Varianta: {name}. Každý displej ji dostane podle své palety.", { name: T(brandVariantLabel(dk.variant)) });
  },

  _dkSetVariant(variant) {
    const dk = this._dk;
    if (!dk || dk.running || dk.variant === variant) return;
    dk.variant = variant;
    this._dkPatchPreviews();
    this.shadowRoot?.querySelector(`[data-dk-variant="${variant}"]`)?.focus({ preventScroll: true });
  },

  _dkStateHtml(entry) {
    const T = (cs, vars) => this._dkT(cs, vars);
    const e = (value) => this._escape(value);
    const status = entry?.status || "wait";
    const map = {
      wait: ["mdi:clock-outline", T("Čeká"), ""],
      sending: ["mdi:loading", T("Odesílá se…"), "is-busy"],
      queued: ["mdi:check-circle-outline", T("Ve frontě"), "is-ok"],
      failed: ["mdi:alert-circle-outline", T("Selhalo"), "is-bad"],
      skipped: ["mdi:lock", T("Přeskočeno (zamčeno)"), "is-lock"],
      unsupported: ["mdi:palette-outline", T("Přeskočeno (6/7 barev)"), "is-lock"],
    };
    const [icon, label, cls] = map[status] || map.wait;
    const error = entry?.error ? `<small class="dk-error">${e(entry.error)}</small>` : entry?.note ? `<small class="dk-sim">${e(entry.note)}</small>` : "";
    return `<span class="dk-state ${cls}"><ha-icon icon="${icon}"${status === "sending" ? ' class="spin"' : ""}></ha-icon>${e(label)}</span>${error}`;
  },

  _dkRunBody(rows) {
    const dk = this._dk;
    const T = (cs, vars) => this._dkT(cs, vars);
    const e = (value) => this._escape(value);
    const addresses = dk.runAddresses || [];
    const items = addresses.map((address) => rows.find((row) => row.address === address)).filter(Boolean).map((row) => {
      const ratio = row.size.width && row.size.height ? Math.max(0.5, Math.min(3, row.size.width / row.size.height)) : 2;
      const thumb = row.preview ? `<img src="${e(row.preview)}" alt="" loading="lazy" decoding="async">` : `<span class="dk-thumb-empty" aria-hidden="true"></span>`;
      return `<li class="dk-row is-run" data-dk-row="${e(row.address)}"><span class="dk-pick"><span class="dk-thumb" style="--ar:${ratio.toFixed(3)}">${thumb}</span><span class="dk-main"><strong>${e(row.title)}</strong><span class="dk-statewrap" data-dk-state="${e(row.address)}">${this._dkStateHtml(dk.status.get(row.address))}</span></span></span></li>`;
    }).join("");
    return `<div class="dk-progress"><div class="dk-bar" aria-hidden="true"><i data-dk-bar style="width:0%"></i></div><p class="dk-count" data-dk-runcount role="status" aria-live="polite">${e(this._dkRunSummaryText())}</p></div>
      <ul class="dk-list" data-dk-list role="list">${items}</ul>
      <p class="dk-flash" data-dk-flash role="status" aria-live="polite">${e(dk.notice || "")}</p>`;
  },

  _dkRunCounts() {
    const counts = { wait: 0, sending: 0, queued: 0, failed: 0, skipped: 0, unsupported: 0 };
    for (const entry of this._dk?.status?.values() || []) counts[entry.status] = (counts[entry.status] || 0) + 1;
    return counts;
  },

  _dkRunSummaryText() {
    const c = this._dkRunCounts();
    const total = c.wait + c.sending + c.queued + c.failed + c.skipped + c.unsupported;
    const parts = [this._dkT("Zařazeno {done} z {total}", { done: c.queued, total })];
    if (c.failed) parts.push(this._dkT("selhalo {n}", { n: c.failed }));
    if (c.skipped + c.unsupported) parts.push(this._dkT("přeskočeno {n}", { n: c.skipped + c.unsupported }));
    return parts.join(" · ");
  },

  _dkRunFoot() {
    const dk = this._dk;
    const T = (cs, vars) => this._dkT(cs, vars);
    const e = (value) => this._escape(value);
    const failed = this._dkRunCounts().failed;
    if (dk.running) return `<button type="button" class="studio-btn" data-dk-close>${e(T("Zavřít, pokračuje na pozadí"))}</button>`;
    return `<button type="button" class="studio-btn" data-dk-queue><ha-icon icon="mdi:tray-full"></ha-icon>${e(T("Fronta zápisu"))}</button>
      ${failed ? `<button type="button" class="studio-btn" data-dk-retry><ha-icon icon="mdi:refresh"></ha-icon>${e(T("Zopakovat selhané ({n})", { n: failed }))}</button>` : ""}
      <button type="button" class="studio-btn is-primary" data-dk-close>${e(T("Hotovo"))}</button>`;
  },

  // ------------------------------------------------------- mount and binding ---

  // Replaces only the dialog; the page behind it is not touched.
  _dkMount({ focus = false } = {}) {
    const root = this.shadowRoot?.querySelector("[data-dk-root]");
    if (!root) return;
    const body = root.querySelector("[data-dk-body]");
    const scroll = body ? body.scrollTop : (this._dk?.scroll || 0);
    if (this._dk) this._dk.scroll = scroll;
    root.innerHTML = this._renderDkDialog();
    this._applyUiLanguage?.();
    this._bindDkDialog();
    const next = root.querySelector("[data-dk-body]");
    if (next && this._dk?.scroll) next.scrollTop = this._dk.scroll;
    // Focus must stay inside the open dialog (the Tab trap works from there): after a
    // remount the previously focused node is gone, so the dialog itself takes it.
    const dialog = root.querySelector(".dk-dialog");
    if (dialog && (focus || !root.contains(this.shadowRoot.activeElement))) dialog.focus({ preventScroll: true });
  },

  _bindDkDialog() {
    const root = this.shadowRoot?.querySelector("[data-dk-root]");
    if (!root) return;
    // Page re-render: the dialog arrives from state; wire it up again.
    this.shadowRoot.querySelectorAll("[data-dk-open]").forEach((button) => {
      if (button.dataset.dkBound) return;
      button.dataset.dkBound = "1";
      button.addEventListener("click", (event) => {
        event.stopPropagation();
        const kind = button.dataset.dkOpen;
        if (kind === "locks") this._dkOpen({ mode: "locks" });
        else if (kind === "send-one") {
          const device = this._device?.();
          this._dkOpen({ mode: "send", preselect: device ? [device.address] : [], step: device && !this._isDisplayLocked(device) ? "confirm" : "pick" });
        } else {
          const device = this._activeTab === "display-settings" ? this._device?.() : null;
          this._dkOpen({ mode: "send", preselect: device ? [device.address] : [] });
        }
        if (this._dk) this._dk.opener = kind === "locks" ? "locks" : "send";
      });
    });
    const dk = this._dk;
    const backdrop = root.querySelector("[data-dk-backdrop]");
    if (!dk?.open || !backdrop) return;
    backdrop.addEventListener("mousedown", (event) => { this._dkDownOnBackdrop = event.target === backdrop; });
    backdrop.addEventListener("click", (event) => {
      if (event.target === backdrop && this._dkDownOnBackdrop) this._dkClose({ result: false });
    });
    // Keys are handled on window, not on the dialog: a page re-render behind the dialog can
    // leave focus on the body for a moment, and Esc has to keep working then.
    if (!this._dkWindowKey) {
      this._dkWindowKey = (event) => {
        if (!this.isConnected || !this._dk?.open) return;
        const current = this.shadowRoot?.querySelector(".dk-backdrop");
        if (current) this._dkKey(event, current);
      };
      window.addEventListener("keydown", this._dkWindowKey, true);
    }
    if (!root.contains(this.shadowRoot.activeElement)) backdrop.querySelector(".dk-dialog")?.focus({ preventScroll: true });
    root.querySelectorAll("[data-dk-close]").forEach((button) => button.addEventListener("click", () => this._dkClose({ result: false })));
    root.querySelector("[data-dk-confirm-yes]")?.addEventListener("click", () => this._dkClose({ result: true }));
    root.querySelector("[data-dk-confirm-no]")?.addEventListener("click", () => this._dkClose({ result: false }));
    if (dk.kind === "tool") { this._dtBindDialog?.(root); return; }
    if (dk.kind !== "picker") return;
    const body = root.querySelector("[data-dk-body]");
    body?.addEventListener("scroll", () => { dk.scroll = body.scrollTop; }, { passive: true });
    root.querySelectorAll("[data-dk-check]").forEach((input) => input.addEventListener("change", () => {
      if (input.checked) dk.selected.add(input.dataset.dkCheck); else dk.selected.delete(input.dataset.dkCheck);
      this._dkUpdateCounts();
    }));
    const search = root.querySelector("[data-dk-search-input]");
    search?.addEventListener("input", () => { dk.query = search.value.trim().toLowerCase(); this._dkFilter(); });
    search?.addEventListener("keydown", (event) => { if (event.key === "Enter") event.preventDefault(); });
    const pickLocked = (onlyLocked, selector) => {
      dk.includeLocked = true;
      dk.selected = new Set(this._dkRows().filter((row) => this._dkSelectable(row) && (!onlyLocked || row.locked)).map((row) => row.address));
      this._dkMount();
      this.shadowRoot.querySelector(selector)?.focus({ preventScroll: true });
    };
    root.querySelector("[data-dk-with-locked]")?.addEventListener("click", () => pickLocked(false, "[data-dk-with-locked]"));
    root.querySelector("[data-dk-only-locked]")?.addEventListener("click", () => pickLocked(true, "[data-dk-only-locked]"));
    root.querySelector("[data-dk-all]")?.addEventListener("click", () => this._dkPick((row, li) => !li.hidden && this._dkSelectable(row), false));
    root.querySelector("[data-dk-none]")?.addEventListener("click", () => this._dkPick(() => false, true));
    root.querySelector("[data-dk-online]")?.addEventListener("click", () => this._dkPick((row) => row.online && this._dkSelectable(row), true));
    root.querySelector("[data-dk-gw]")?.addEventListener("change", (event) => {
      const gw = event.target.value;
      event.target.value = "";
      if (gw) this._dkPick((row) => row.gwId === gw && this._dkSelectable(row), true);
    });
    root.querySelectorAll("[data-dk-unlock]").forEach((button) => button.addEventListener("click", async () => {
      const result = await this._setDisplayLocks([button.dataset.dkUnlock], false);
      dk.notice = result.ok ? this._dkT("Displej je odemčený, můžete ho vybrat.") : this._dkT("Zámek se nepodařilo změnit: {error}", { error: result.error });
      if (result.ok) dk.selected.add(button.dataset.dkUnlock);
      this._dkMount();
      this._render();
      this._paint();
      this.shadowRoot.querySelector(`[data-dk-check="${button.dataset.dkUnlock}"]`)?.focus({ preventScroll: true });
    }));
    root.querySelector("[data-dk-options]")?.addEventListener("toggle", (event) => { dk.optionsOpen = event.target.open; });
    root.querySelectorAll("[data-dk-switch]").forEach((button) => button.addEventListener("click", (event) => {
      const key = button.dataset.dkSwitch;
      if (key === "includeLocked") {
        dk.includeLocked = !dk.includeLocked;
        // Turned off: no locked display may stay ticked.
        for (const row of this._dkRows()) {
          if (!row.locked) continue;
          if (!dk.includeLocked) dk.selected.delete(row.address);
          else if (dk.requested?.includes(row.address) && this._dkSelectable(row)) dk.selected.add(row.address);
        }
      } else if (key === "lockAfter") {
        // The lock does not stop the automation, so it leaves "cancel automation" alone.
        dk.lockAfter = !dk.lockAfter;
      } else {
        dk.cancelAuto = !dk.cancelAuto;
      }
      this._dkMount();
      if (event.detail === 0) this.shadowRoot.querySelector(`[data-dk-switch="${key}"]`)?.focus({ preventScroll: true });
    }));
    root.querySelectorAll("[data-dk-go]").forEach((button) => button.addEventListener("click", () => {
      const step = button.dataset.dkGo;
      if (step === "run") { this._dkRunSend(this._dkSelectedRows().map((row) => row.address)); return; }
      dk.step = step;
      this._dkMount({ focus: true });
    }));
    root.querySelectorAll("[data-dk-lock-apply]").forEach((button) => button.addEventListener("click", () => this._dkApplyLocks(button.dataset.dkLockApply === "lock")));
    root.querySelector("[data-dk-retry]")?.addEventListener("click", () => {
      const failed = [...dk.status.entries()].filter(([, entry]) => entry.status === "failed").map(([address]) => address);
      this._dkRunSend(failed);
    });
    root.querySelector("[data-dk-queue]")?.addEventListener("click", () => {
      this._dkClose({ restoreFocus: false });
      this._activeTab = "queue";
      this._render();
      this._paint();
      this._loadQueue?.(true);
    });
    if (dk.step === "pick") { this._dkUpdateCounts(); this._dkFilter(); }
    if (dk.step === "confirm") this._dkPatchPreviews();
    if (dk.step === "run" || dk.step === "done") this._dkPatchRun();
    if (body && dk.scroll) body.scrollTop = dk.scroll;
  },

  _dkKey(event, backdrop) {
    const dk = this._dk;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      if (dk?.kind === "picker" && dk.step === "confirm") { dk.step = "pick"; this._dkMount({ focus: true }); return; }
      this._dkClose({ result: false });
      return;
    }
    if (event.key === "Enter" && event.target?.matches?.("input[type=checkbox]:not(:disabled)")) {
      event.preventDefault();
      event.target.click();
      return;
    }
    if (event.key !== "Tab") return;
    const dialog = backdrop.querySelector(".dk-dialog");
    const focusable = [...dialog.querySelectorAll("button:not(:disabled),input:not(:disabled),select:not(:disabled),[href],[tabindex]:not([tabindex='-1'])")]
      .filter((node) => !node.closest("[hidden]") && node.getClientRects().length);
    if (!focusable.length) { event.preventDefault(); dialog.focus(); return; }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = this.shadowRoot.activeElement;
    if (event.shiftKey && (active === first || active === dialog)) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && active === last) { event.preventDefault(); first.focus(); }
  },

  // ------------------------------------------------------ live (patch) updates ---

  _dkFilter() {
    const dk = this._dk;
    const list = this.shadowRoot?.querySelector("[data-dk-list]");
    if (!list) return;
    let visible = 0;
    for (const li of list.children) {
      const show = !dk.query || String(li.dataset.dkSearch || "").includes(dk.query);
      if (li.hidden === show) li.hidden = !show;
      if (show) visible += 1;
    }
    const empty = this.shadowRoot.querySelector("[data-dk-empty]");
    if (empty) empty.hidden = visible > 0;
  },

  // Quick selection over the rows (replace = start from nothing).
  _dkPick(predicate, replace) {
    const dk = this._dk;
    const rows = this._dkRows();
    if (replace) dk.selected.clear();
    for (const row of rows) {
      const li = this.shadowRoot.querySelector(`[data-dk-row="${CSS.escape(row.address)}"]`);
      if (li && predicate(row, li)) dk.selected.add(row.address);
    }
    this.shadowRoot.querySelectorAll("[data-dk-check]").forEach((input) => { input.checked = dk.selected.has(input.dataset.dkCheck) && !input.disabled; });
    this._dkUpdateCounts();
  },

  _dkUpdateCounts() {
    const dk = this._dk;
    const root = this.shadowRoot;
    if (!dk || !root) return;
    const rows = this._dkRows();
    const n = this._dkSelectedRows(rows).length;
    const selectable = rows.filter((row) => this._dkSelectable(row)).length;
    const count = root.querySelector("[data-dk-count]");
    const locked = this._dkSelectedRows(rows).filter((row) => row.locked).length;
    if (count) count.textContent = dk.mode === "send" && locked
      ? this._dkT("Vybráno {n} z {total}, z toho zamčených: {locked}", { n, total: selectable, locked })
      : this._dkT("Vybráno {n} z {total}", { n, total: selectable });
    const set = (selector, text, disabled) => {
      root.querySelectorAll(selector).forEach((node) => { node.textContent = text; });
    };
    set('[data-dk-label="send"]', n ? this._dkT("Odeslat na {n}", { n: this._dkCountWord(n) }) : this._dkT("Vyberte displeje"));
    set('[data-dk-label="lock"]', this._dkT("Zamknout ({n})", { n }));
    set('[data-dk-label="unlock"]', this._dkT("Odemknout ({n})", { n }));
    root.querySelectorAll('[data-dk-go="confirm"],[data-dk-lock-apply]').forEach((button) => { button.disabled = n === 0; });
    this._dkPatchPreviews();
  },

  _dkPatchRun() {
    const dk = this._dk;
    const root = this.shadowRoot;
    if (!dk || !root) return;
    for (const [address, entry] of dk.status.entries()) {
      const holder = root.querySelector(`[data-dk-state="${CSS.escape(address)}"]`);
      if (!holder) continue;
      const key = `${entry.status}|${entry.error || ""}`;
      if (holder.dataset.dkKey === key) continue;
      holder.dataset.dkKey = key;
      holder.innerHTML = this._dkStateHtml(entry);
    }
    const c = this._dkRunCounts();
    const total = c.wait + c.sending + c.queued + c.failed + c.skipped + c.unsupported;
    const bar = root.querySelector("[data-dk-bar]");
    if (bar && total) bar.style.width = `${Math.round(((c.queued + c.failed + c.skipped + c.unsupported) / total) * 100)}%`;
    const text = root.querySelector("[data-dk-runcount]");
    if (text) text.textContent = this._dkRunSummaryText();
  },

  // ------------------------------------------------------------- the actions ---

  async _dkApplyLocks(lock) {
    const dk = this._dk;
    const chosen = this._dkSelectedRows().map((row) => row.address);
    if (!chosen.length || dk.busy) return;
    dk.busy = true;
    const result = await this._setDisplayLocks(chosen, lock);
    dk.busy = false;
    dk.notice = result.ok
      ? (lock ? this._dkT("Zamčeno: {n}.", { n: this._dkCountWord(chosen.length) }) : this._dkT("Odemčeno: {n}.", { n: this._dkCountWord(chosen.length) }))
      : this._dkT("Zámek se nepodařilo změnit: {error}", { error: result.error });
    if (result.ok) dk.selected.clear();
    this._dkMount();
    this._render();
    this._paint();
  },

  // Queue the logo for the chosen displays, one after another, and report each.
  async _dkRunSend(addresses) {
    const dk = this._dk;
    if (!dk || dk.running || !this._hass) return;
    const list = [...new Set(addresses)].slice(0, MAX_PER_REQUEST);
    if (!list.length) return;
    const template = this._brandLogoTemplateCard?.();
    if (!template) return;
    // The locked displays the confirmation counted - only these are written despite
    // their lock, also when the failed ones are retried. Anything locked later is not.
    dk.override ||= new Set(dk.includeLocked ? list.filter((address) => this._isDisplayLocked(address)) : []);
    dk.running = true;
    dk.step = "run";
    dk.runAddresses = list;
    dk.status = new Map(list.map((address) => [address, { status: "wait" }]));
    dk.notice = "";
    this._brandLogoBroadcasting = true;
    this._dkMount({ focus: true });
    const options = { keepAutomation: !dk.cancelAuto, lockAfter: dk.lockAfter, cancelAuto: dk.cancelAuto, variant: dk.variant, override: dk.override };
    try {
      await this._dkSendLoop(list, template, options);
    } catch (error) {
      console.error("[dratek-eink] Drátek: odeslání se zastavilo:", error);
      for (const [address, entry] of dk.status) {
        if (entry.status === "wait" || entry.status === "sending") dk.status.set(address, { status: "failed", error: String(this._message?.(error) || error) });
      }
    } finally {
      dk.running = false;
      this._brandLogoBroadcasting = false;
      this._brandLogoProgressAt = 0;
      dk.step = "done";
      await this._loadQueue?.(true);
      await this._loadAutomations?.();
      this._saveCachedDeviceDrafts?.();
      if (!dk.open) {
        // The dialog was closed while it ran: say how it went where the user is.
        const c = this._dkRunCounts();
        this._templateSendResult = c.failed
          ? { ok: false, message: this._dkT("Logo Drátek: zařazeno {done}, selhalo {n}. Otevřete dialog a zopakujte selhané.", { done: c.queued, n: c.failed }) }
          : { ok: true, message: this._dkT("Logo Drátek zařazeno do fronty: {n}.", { n: this._dkCountWord(c.queued) }) };
        this._dk = null;
      }
      this._dkMount({ focus: dk.open });
      this._render();
      this._paint();
    }
  },

  _dkIsUnknownCommand(error) {
    return error?.code === "unknown_command" || /unknown command|neznámý příkaz/i.test(String(error?.message || error || ""));
  },

  // Server side of a bulk write: which displays may be touched, their waiting jobs
  // cancelled and, on request, their automations. Locked displays stay out unless
  // they are in `override` (confirmed by the user for this one write).
  async _dkPrepare(addresses, { cancelAuto = false, override = new Set() } = {}) {
    const result = { accepted: [], skipped_locked: [], skipped_unsupported: [], invalid: [] };
    const call = async (chunk, includeLocked) => {
      const message = { type: "dratek_eink/devices/broadcast_prepare", addresses: chunk, cancel_automations: !!cancelAuto };
      let prepared;
      try {
        prepared = await this._hass.callWS(includeLocked ? { ...message, include_locked: true } : message);
      } catch (error) {
        if (!includeLocked || !/include_locked|extra keys not allowed/i.test(String(this._message?.(error) || error?.message || error))) throw error;
        // Backend not restarted since include_locked was added: it leaves the locked
        // ones out, so their waiting jobs and automations are handled from here with
        // the commands it knows. The write itself carries override_lock.
        prepared = await this._hass.callWS(message);
        const forced = (prepared?.skipped_locked || []).filter((address) => chunk.includes(address));
        await this._brandLogoCancelAllQueuedJobs?.(forced.map((address) => ({ address })));
        if (cancelAuto) for (const address of forced) await this._brandLogoDeleteAutomation?.(address);
        prepared = { ...prepared, accepted: [...(prepared?.accepted || []), ...forced], skipped_locked: (prepared?.skipped_locked || []).filter((address) => !forced.includes(address)) };
      }
      for (const key of Object.keys(result)) result[key].push(...(prepared?.[key] || []));
    };
    for (const includeLocked of [false, true]) {
      const group = addresses.filter((address) => override.has(address) === includeLocked);
      for (let start = 0; start < group.length; start += MAX_PER_REQUEST) await call(group.slice(start, start + MAX_PER_REQUEST), includeLocked);
    }
    // Back in the order the user saw them.
    const accepted = new Set(result.accepted);
    result.accepted = addresses.filter((address) => accepted.has(address));
    return result;
  },

  async _dkSendLoop(list, template, options) {
    const dk = this._dk;
    const set = (address, entry) => { dk.status.set(address, entry); this._dkPatchRun(); };
    // The server decides what may be touched and clears waiting jobs / automations.
    let prepared;
    try {
      prepared = await this._dkPrepare(list, { cancelAuto: options.cancelAuto, override: options.override });
    } catch (error) {
      if (!this._dkIsUnknownCommand(error)) {
        throw new Error(this._dkT("Home Assistant nepřipravil odeslání: {error}", { error: String(this._message?.(error) || error) }));
      }
      // Backend not restarted since the lock was added: send the older way, one display at a
      // time with the commands it already knows. No locks exist there, and its send clears
      // the display's automation itself (it has no keep_automation).
      this._lockBackendMissing = true;
      dk.legacy = true;
      options = { ...options, keepAutomation: false, lockAfter: false };
      dk.notice = this._dkT("Aktualizace backendu čeká na restart Home Assistantu. Odesílá se starším způsobem po jednom displeji, bez zámků.");
      if (options.cancelAuto) for (const address of list) await this._brandLogoDeleteAutomation?.(address);
      prepared = { accepted: list, skipped_locked: [], invalid: [] };
    }
    for (const address of prepared?.skipped_unsupported || []) set(address, { status: "unsupported" });
    for (const address of prepared?.skipped_locked || []) set(address, { status: "skipped" });
    for (const address of prepared?.invalid || []) set(address, { status: "failed", error: this._dkT("Neplatná adresa displeje.") });
    for (const address of prepared?.accepted || []) {
      const device = (this._result?.devices || []).find((item) => this._dlAddress(item) === address);
      if (!device) { set(address, { status: "failed", error: this._dkT("Displej už není v seznamu.") }); continue; }
      set(address, { status: "sending" });
      try {
        const locked = options.override?.has(address) === true;
        await this._brandLogoSendTo(device, template, { keepAutomation: options.keepAutomation, variant: options.variant, overrideLock: locked });
        let error = "";
        const row0 = this._dkRows().find((item) => item.address === address);
        const note = [
          row0?.virtual && !SUPPORTED_PALETTES.has(row0.palette) ? this._dkT("Testovací displej: jen simulace.") : "",
          locked ? this._dkT("Zamčený, zůstává zamčený.") : "",
        ].filter(Boolean).join(" ");
        if (options.lockAfter && !locked) {
          const result = await this._setDisplayLocks([address], true);
          if (!result.ok) error = this._dkT("Zařazeno, ale zámek se nepodařilo nastavit.");
        }
        set(address, error ? { status: "queued", error } : note ? { status: "queued", note } : { status: "queued" });
      } catch (error) {
        const label = this._deviceTitle?.(device) || address;
        console.error(`[dratek-eink] Drátek: ${label} se nepodařilo zařadit do fronty:`, error);
        set(address, { status: "failed", error: String(this._message?.(error) || error) });
      }
      const row = this.shadowRoot?.querySelector(`[data-dk-row="${CSS.escape(address)}"]`);
      row?.scrollIntoView?.({ block: "nearest" });
    }
  },
};

export const DRATEK_SEND_CSS = `
/* ---- "Odeslat šablonu Drátek" and "Zámky displejů": one dialog; a bottom sheet on a phone ---- */
.dk-backdrop{position:fixed;inset:0;z-index:620;display:grid;place-items:center;padding:var(--s4);background:rgba(8,20,22,.55);animation:dk-fade .15s ease}
.dk-dialog{display:flex;flex-direction:column;width:min(720px,100%);max-height:min(780px,calc(100dvh - 2 * var(--s4)));border-radius:var(--r-l);background:var(--surface);color:var(--text);box-shadow:var(--shadow-3);outline:none;overflow:hidden;animation:dk-pop .18s cubic-bezier(.16,1,.3,1);font-size:var(--fs-s)}
.dk-dialog.is-small{width:min(460px,100%)}
.dk-dialog[data-dk-step="pick"]{height:min(920px,calc(100dvh - 2 * var(--s4)));max-height:calc(100dvh - 2 * var(--s4))}
@keyframes dk-fade{from{opacity:0}to{opacity:1}}
@keyframes dk-pop{from{opacity:0;transform:translateY(10px) scale(.98)}to{opacity:1;transform:none}}
@keyframes dk-sheet{from{transform:translateY(40px);opacity:.6}to{transform:none;opacity:1}}
.dk-head{display:flex;align-items:flex-start;gap:var(--s3);padding:var(--s5) var(--s5) var(--s3)}
.dk-head-icon{display:grid;place-items:center;flex:none;width:44px;height:44px;border-radius:var(--r-m);background:var(--primary-soft);color:var(--primary-ink)}
.dk-head-icon ha-icon{--mdc-icon-size:24px}
.dk-head-text{min-width:0;flex:1}
.dk-head h2{margin:0;font-size:var(--fs-xl);line-height:1.25;text-transform:none;letter-spacing:0;color:var(--text);overflow-wrap:anywhere}
.dk-head p{margin:var(--s1) 0 0;color:var(--text-2);font-size:var(--fs-s);line-height:1.45}
.dk-x{display:grid;place-items:center;flex:none;width:44px;height:44px;min-height:0;margin:-6px -8px 0 0;padding:0;border:0;border-radius:var(--r-pill);background:none;box-shadow:none;color:var(--text-2);cursor:pointer}
.dk-x:hover:not(:disabled){background:var(--primary-soft);color:var(--primary-ink);transform:none;filter:none}
.dk-body{flex:1 1 auto;min-height:0;overflow:auto;padding:0 var(--s5) var(--s3);display:grid;grid-template-columns:minmax(0,1fr);gap:var(--s3);align-content:start;overscroll-behavior:contain}
.dk-foot{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:var(--s2);padding:var(--s3) var(--s5) var(--s5);border-top:1px solid var(--line);background:var(--surface)}
.dk-foot .studio-btn{min-height:44px;font-size:var(--fs-s)}
.dk-foot .studio-btn:disabled{background:var(--surface-2)!important;color:var(--text-2)!important;border:1px solid var(--line)!important;opacity:.85}
.dk-lockbox{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:var(--s2) var(--s3);min-width:0;padding:var(--s2) var(--s3);border:2px solid color-mix(in srgb,var(--wait) 45%,var(--line));border-radius:var(--r-m);background:var(--wait-soft)}
.dk-lockbox .dl-switch-text strong{color:var(--text)}
.dk-lockbox .dl-switch:disabled{cursor:default;opacity:.7}
.dk-lockbox.is-on{border-color:var(--wait)}
.dk-lockbox .dk-opt{gap:0}
.dk-lockbox .dk-opt .dl-switch{min-height:36px}
.dk-lockbox .dk-opt .dl-switch-help{margin-top:-10px}
@media(max-width:640px){.dk-lockbox{grid-template-columns:minmax(0,1fr)}.dk-lockbox .dk-opt .dl-switch-help{margin-top:0}}
.dk-sum li.is-warn{background:var(--warn-soft)}
.dk-sum li.is-warn ha-icon{color:var(--warn)}
.dk-preview{display:grid;gap:var(--s2);min-width:0;padding:var(--s3);border-radius:var(--r-m);background:var(--surface-2);box-shadow:inset 0 0 0 1px var(--line)}
.dk-variants{display:flex;flex-wrap:wrap;align-items:center;gap:var(--s2);min-width:0}
.dk-variants[hidden]{display:none}
.dk-variants-label{font-weight:700;color:var(--text)}
.dk-seg{display:flex;flex-wrap:wrap;gap:var(--s1);min-width:0}
.dk-seg button{min-height:44px;padding:0 var(--s4);border:1px solid var(--line);border-radius:var(--r-pill);background:var(--surface);color:var(--text);box-shadow:none;font:inherit;font-size:var(--fs-s);font-weight:700;cursor:pointer}
.dk-seg button:hover:not(:disabled){border-color:var(--primary);background:var(--primary-soft);color:var(--primary-ink);transform:none;filter:none}
.dk-seg button[aria-checked="true"],.dk-seg button[aria-checked="true"]:hover:not(:disabled){border-color:var(--primary);background:var(--primary);color:var(--on-primary)}
.dk-seg button:focus-visible,.dk-shots:focus-visible{outline:3px solid var(--focus);outline-offset:2px}
.dk-shots{list-style:none;display:flex;align-items:flex-start;gap:var(--s3);min-width:0;margin:0;padding:2px 2px var(--s1);overflow-x:auto}
.dk-shot{flex:none;display:grid;justify-items:start;align-content:start;gap:var(--s1);min-width:128px;max-width:254px}
.dk-shot img{display:block;max-width:none;border:2px solid var(--line);border-radius:4px;background:#fff;box-sizing:content-box}
.dk-shot img.is-native{image-rendering:pixelated}
.dk-shot span{max-width:100%;min-width:100%;width:0;color:var(--text-2);font-size:13px;line-height:1.35;overflow-wrap:anywhere}
.dk-shot b{color:var(--text);white-space:nowrap}
.dk-shot em{display:inline-block;padding:0 6px;border-radius:var(--r-pill);background:var(--wait-soft);color:var(--wait);font-style:normal;font-weight:700}
.dk-preview-note{margin:0;color:var(--text-2);font-size:13px;line-height:1.4}
.dk-tools{display:grid;gap:var(--s2);position:sticky;top:0;z-index:2;padding:var(--s2) 0;background:var(--surface)}
.dk-search{display:flex;align-items:center;gap:var(--s2);min-height:44px;padding:0 var(--s3);border:1px solid var(--line);border-radius:var(--r-s);background:var(--surface-2);color:var(--text-2)}
.dk-search:focus-within{border-color:var(--primary);outline:3px solid var(--focus);outline-offset:1px}
.dk-search input{flex:1;min-width:0;height:42px;border:0;outline:0;background:none;color:var(--text);font:inherit;font-size:var(--fs-m)}
.dk-quick{display:flex;flex-wrap:wrap;gap:var(--s2)}
.dk-btn,.dk-select{min-height:44px;padding:0 var(--s4);border:1px solid var(--line);border-radius:var(--r-s);background:var(--surface);color:var(--text);box-shadow:none;font:inherit;font-size:var(--fs-s);font-weight:700;cursor:pointer}
.dk-btn:hover:not(:disabled),.dk-select:hover{border-color:var(--primary);background:var(--primary-soft);color:var(--primary-ink);transform:none;filter:none}
.dk-select{font-weight:600;max-width:100%}
.dk-count{margin:0;color:var(--text-2);font-size:var(--fs-s);font-weight:700}
.dk-list{list-style:none;margin:0;padding:0;display:grid;gap:var(--s2)}
.dk-row{position:relative;display:flex;align-items:stretch;gap:var(--s2);min-height:64px;border:1px solid var(--line);border-radius:var(--r-m);background:var(--surface-2)}
.dk-row[hidden]{display:none}
.dk-row:has(.dk-check:checked){border-color:var(--primary);background:var(--primary-soft)}
.dk-row.is-off{background:var(--surface);}
.dk-row.is-off .dk-main strong,.dk-row.is-off .dk-thumb{opacity:.7}
.dk-row.is-locked{border-color:color-mix(in srgb,var(--wait) 45%,var(--line))}
.dk-pick{position:relative;display:flex;align-items:center;gap:var(--s3);flex:1;min-width:0;min-height:64px;padding:var(--s2) var(--s3);cursor:pointer}
.dk-row.is-off .dk-pick,.dk-row.is-run .dk-pick{cursor:default}
.dk-pick input.dk-check[type=checkbox]{-webkit-appearance:none!important;appearance:none!important;position:absolute!important;left:var(--s2);top:50%;width:44px!important;min-width:44px;height:44px!important;margin:-22px 0 0!important;padding:0!important;border:0!important;border-radius:var(--r-s)!important;background:transparent!important;opacity:0;cursor:pointer}
.dk-pick input.dk-check[type=checkbox]::before{content:none!important}
.dk-pick input.dk-check[type=checkbox]:disabled{cursor:not-allowed}
.dk-box{display:grid;place-items:center;flex:none;width:24px;height:24px;border:2px solid var(--text-2);border-radius:6px;background:var(--surface);color:transparent}
.dk-box ha-icon{--mdc-icon-size:18px}
.dk-check:checked+.dk-box{border-color:var(--primary);background:var(--primary);color:var(--on-primary)}
.dk-check:disabled+.dk-box{border-style:dashed;opacity:.5}
.dk-check:focus-visible+.dk-box{outline:3px solid var(--focus);outline-offset:2px}
.dk-thumb{flex:none;display:grid;place-items:center;width:64px;aspect-ratio:var(--ar,2);max-height:48px;height:auto;border:1px solid var(--line);border-radius:4px;background:#fbfbf8;overflow:hidden}
.dk-thumb img{display:block;width:100%;height:100%;object-fit:cover}
.dk-thumb-empty{display:block;width:100%;height:100%;background:repeating-linear-gradient(135deg,#fbfbf8 0 6px,#eceae4 6px 12px)}
.dk-row.is-run .dk-pick{padding-left:var(--s3)}
.dk-main{display:grid;gap:2px;min-width:0;flex:1}
.dk-main strong{font-size:var(--fs-m);line-height:1.3;overflow-wrap:anywhere}
.dk-main small{color:var(--text-2);font-size:var(--fs-s);line-height:1.4;overflow-wrap:anywhere}
.dk-chips{display:flex;flex-wrap:wrap;gap:var(--s1)}
.dk-chip{display:inline-flex;align-items:center;gap:4px;height:24px;padding:0 8px;border-radius:var(--r-pill);background:var(--surface);box-shadow:inset 0 0 0 1px var(--line);color:var(--text-2);font-size:var(--fs-s);font-weight:700;line-height:1}
.dk-chip ha-icon{--mdc-icon-size:16px}
.dk-chip.is-ok{background:var(--ok-soft);color:var(--ok);box-shadow:none}
.dk-chip.is-warn{background:var(--warn-soft);color:var(--warn);box-shadow:none}
.dk-chip.is-lock{background:var(--wait-soft);color:var(--wait);box-shadow:none}
.dk-note{display:flex;align-items:flex-start;gap:6px;color:var(--warn)!important}
.dk-note.is-lock{color:var(--wait)!important}
.dk-note ha-icon{--mdc-icon-size:16px;flex:none;margin-top:1px}
.dk-unlock{align-self:center;display:inline-flex;align-items:center;gap:6px;min-height:44px;margin:0 var(--s2) 0 0;padding:0 var(--s3);border:1px solid color-mix(in srgb,var(--wait) 50%,transparent);border-radius:var(--r-s);background:var(--wait-soft);color:var(--wait);box-shadow:none;font-size:var(--fs-s);font-weight:700;cursor:pointer}
.dk-unlock:hover:not(:disabled){background:var(--wait);color:var(--surface);transform:none;filter:none}
.dk-unlock ha-icon{--mdc-icon-size:18px}
.dk-empty{margin:var(--s4) 0;text-align:center;color:var(--text-2)}
.dk-options{margin:0;padding:0 var(--s3) var(--s3);border:1px solid var(--line);border-radius:var(--r-m);display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--s2) var(--s4);min-width:0}
.dk-options:not([open]){display:block;padding-bottom:0}
.dk-options>summary{grid-column:1/-1;display:flex;align-items:center;gap:var(--s2);min-height:48px;cursor:pointer;list-style:none;font-weight:700;color:var(--text)}
.dk-options>summary::-webkit-details-marker{display:none}
.dk-options>summary small{flex:1;min-width:0;color:var(--text-2);font-size:var(--fs-s);font-weight:600;text-align:right;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dk-options>summary ha-icon{--mdc-icon-size:24px;color:var(--text-2);transition:transform .15s}
.dk-options[open]>summary ha-icon{transform:rotate(180deg)}
.dk-options>.dk-warn{grid-column:1/-1}
@media(max-width:640px){.dk-options{grid-template-columns:minmax(0,1fr)}}
.dk-opt{display:grid;gap:2px}
.dk-opt .dl-switch{font-size:var(--fs-s)}
.dk-opt .dl-switch-help{padding-left:60px}
.dk-opt .dl-switch{align-items:flex-start}
.dk-opt .dl-switch-track{margin-top:2px}
.dk-warn{display:flex;align-items:flex-start;gap:var(--s2);margin:0;padding:var(--s2) var(--s3);border-radius:var(--r-s);background:var(--warn-soft);color:var(--warn);font-size:var(--fs-s);line-height:1.4}
.dk-warn ha-icon{--mdc-icon-size:18px;flex:none}
.dk-flash{margin:0;min-height:0;color:var(--text-2);font-size:var(--fs-s);font-weight:700}
.dk-flash:empty{display:none}
.dk-confirm h3{margin:0 0 var(--s2);font-size:var(--fs-l);color:var(--text)}
.dk-sum{list-style:none;margin:0;padding:0;display:grid;gap:var(--s2)}
.dk-sum li{display:flex;align-items:flex-start;gap:var(--s3);padding:var(--s2) var(--s3);border-radius:var(--r-s);background:var(--surface-2);line-height:1.4}
.dk-sum ha-icon{--mdc-icon-size:20px;flex:none;margin-top:1px;color:var(--primary-ink)}
.dk-undo{margin:var(--s2) 0 0;color:var(--text-2)}
.dk-progress{display:grid;gap:var(--s2);position:sticky;top:0;z-index:2;padding:var(--s2) 0;background:var(--surface)}
.dk-bar{height:8px;border-radius:var(--r-pill);background:var(--line);overflow:hidden}
.dk-bar i{display:block;height:100%;border-radius:inherit;background:var(--primary);transition:width .15s ease}
.dk-state{display:inline-flex;align-items:center;gap:6px;color:var(--text-2);font-size:var(--fs-s);font-weight:700}
.dk-state ha-icon{--mdc-icon-size:18px}
.dk-state.is-ok{color:var(--ok)}
.dk-state.is-bad{color:var(--bad)}
.dk-state.is-lock{color:var(--wait)}
.dk-state.is-busy{color:var(--primary-ink)}
.dk-error{display:block;margin-top:2px;color:var(--bad)!important}
.dk-statewrap{display:grid;gap:2px}
.dk-sim{display:block;margin-top:2px;color:var(--text-2)}
.dk-banner{display:flex;align-items:flex-start;gap:var(--s2);margin:0;padding:var(--s2) var(--s3);border-radius:var(--r-s);background:var(--warn-soft);color:var(--warn);font-size:var(--fs-s);line-height:1.4}
.dk-banner ha-icon{--mdc-icon-size:18px;flex:none}
@media(max-width:640px){
.dk-backdrop{align-items:end;padding:0}
.dk-dialog{width:100%;max-height:94dvh;border-radius:var(--r-l) var(--r-l) 0 0;animation:dk-sheet .22s cubic-bezier(.16,1,.3,1)}
.dk-dialog[data-dk-step="pick"]{height:94dvh}
.dk-dialog.is-small{width:100%}
.dk-head{padding:var(--s4) var(--s4) var(--s2)}
.dk-body{padding:0 var(--s4) var(--s3)}
.dk-foot{padding:var(--s3) var(--s4) calc(var(--s3) + env(safe-area-inset-bottom,0px));flex-wrap:wrap}
.dk-foot .studio-btn.is-primary{flex:1 1 auto;height:44px}
.dk-dialog:is([data-dk-step="run"],[data-dk-step="done"]) .dk-foot .studio-btn{flex:1 1 40%}
.dk-dialog:is([data-dk-step="run"],[data-dk-step="done"]) .dk-foot .studio-btn.is-primary{flex-basis:100%;order:-1}
.dk-preview{padding:var(--s2)}
.dk-preview-note{display:none}
.dk-seg button{padding:0 var(--s3)}
.dk-shot{max-width:184px}
.dk-shot img,.dk-shot img.is-native{width:auto;height:auto;max-width:180px;max-height:84px;image-rendering:auto}
.dk-row{flex-wrap:wrap}
.dk-unlock{margin:0 var(--s3) var(--s2) var(--s3);flex:1 1 100%;justify-content:center}
}
@media(prefers-reduced-motion:reduce){.dk-backdrop,.dk-dialog{animation:none}.dk-bar i{transition:none}}
`;
