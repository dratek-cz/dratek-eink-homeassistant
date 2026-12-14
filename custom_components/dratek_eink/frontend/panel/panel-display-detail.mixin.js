import { batteryChip, signalChip, batteryState, signalState, batteryIcon, signalIcon } from "./panel-status-icons.js?v=redesign-22";
// The detail of one display, as three plain steps (DESIGN.md 4.2):
//
//   1  Co se má zobrazit?   a gallery of looks, grouped by what they are for
//   2  Doplňte údaje        only what the chosen look needs
//   3  Poslat na displej    one big button, always in view, with a progress dialog
//
// Underneath, nothing about the editor changed: the cards, the drop zone, the
// data-source dialog and the designer are the very ones the panel always had.
// This mixin only supplies the frame around them and the sentences in it.
// Everything a customer should not have to read (address, signal in dBm, route
// lock, trigger mode) sits in the collapsed "Pokročilé a technické informace".

import { inWords, intervalWords, signalInfo } from "./panel-human-status.js?v=redesign-22";
import { INKS, PALETTES } from "./panel-palettes.js";
import { humanizeError } from "./panel-human-status.js?v=redesign-22";
import { registerRedesignStrings } from "./panel-i18n-redesign.js?v=redesign-22-cp1";

registerRedesignStrings({
  "Za chvíli ho předám do fronty odesílání.": "I will hand it to the sending queue in a moment.",
  "Příprava obrazu": "Preparing the image",
  "Připojení k displeji": "Connecting to the display",
  "Překreslení": "Redrawing",
  "Kroky odesílání": "Sending steps",
  "Průběh zatím není znám": "Progress is not known yet",
  "Zařazuji do fronty…": "Adding to the queue…",
  "Odesílání začne za chvilku…": "Sending starts in a moment…",
  "Odesílání začne za chvilku.": "Sending starts in a moment.",
  "Obraz je ve frontě, na řadě je hned.": "The image is in the queue and is next.",
  "Připravuji data pro displej.": "Preparing the data for the display.",
  "Připojuji se k displeji.": "Connecting to the display.",
  "Posílám data na displej.": "Sending the data to the display.",
  "Displej se překresluje. Může při tom blikat, trvá to asi 20 sekund.": "The display is redrawing. It may flash, which takes about 20 seconds.",
  "Okno se za chvilku samo zavře.": "This window will close by itself in a moment.",
  "Okno zůstane otevřené, dokud ho nezavřete.": "This window stays open until you close it.",
  "Odesílání bylo zrušeno": "Sending was cancelled",
  "Obsah na displej nedorazil. Můžete ho poslat znovu.": "The content did not reach the display. You can send it again.",
  "Technické podrobnosti": "Technical details",
  "Bez dalších podrobností.": "No further details.",
  "Záznam přenosu se načítá…": "Loading the transfer log…",
  "Otevřít frontu odesílání": "Open the sending queue",
  "Otevřít frontu": "Open queue",
  "Odesílání poběží dál i po zavření okna.": "Sending continues after you close this window.",
}, [
  [/^přes (.+)$/, (_m, route) => `via ${route}`],
  [/^Odesílám na „(.+)“…$/, (_m, name) => `Sending to “${name}”…`],
  [/^Čeká ve frontě \(pořadí (\d+)\)$/, (_m, n) => `Waiting in the queue (position ${n})`],
  [/^Cesta „(.+)“ je zrovna obsazená\. Odesílání začne hned, jak se uvolní\.(?: Odhad: za ~(.+)\.)?$/, (_m, route, eta) => `The route “${route}” is busy right now. Sending starts as soon as it is free.${eta ? ` Estimate: in ~${eta}.` : ""}`],
  [/^Obsah byl poslán na „(.+)“ a displej se překreslil\.$/, (_m, name) => `The content was sent to “${name}” and the display has redrawn.`],
  [/^Přenos na „(.+)“ doběhl, ale displej nepotvrdil překreslení\. Zkontrolujte, že se obraz změnil\.$/, (_m, name) => `The transfer to “${name}” finished, but the display did not confirm the redraw. Check that the image changed.`],
  [/^zbývá ~(.+)$/, (_m, t) => `~${t} left`],
]);

const SEND_OPERATIONS = ["design", "partial_design", "entity_update"];
const SEND_AUTOCLOSE_MS = 3000;
// Same four phases as job.progress.phase (transfer_progress.py) plus the final "Hotovo".
const SEND_STEPS = ["Příprava obrazu", "Připojení k displeji", "Odesílání", "Překreslení", "Hotovo"];
const PHASE_TEXT = [
  "Připravuji data pro displej.",
  "Připojuji se k displeji.",
  "Posílám data na displej.",
  "Displej se překresluje. Může při tom blikat, trvá to asi 20 sekund.",
];
const fmtShort = (value) => {
  const s = Math.max(1, Math.round(Number(value) || 0));
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`;
};

export const GALLERY_GROUPS = [
  ["weather", "Počasí a příroda"],
  ["time", "Čas a kalendář"],
  ["home", "Domácnost"],
  ["energy", "Energie a voda"],
  ["info", "Informace a doprava"],
  ["shop", "Štítky a obchod"],
  ["custom", "Vlastní a obrázky"],
];

const REFRESH_CHIPS = [[300, "5 min"], [900, "15 min"], [1800, "30 min"], [3600, "1 hodina"]];

export const displayDetailMixin = {
  _detailGroupOf(template) {
    if (template.user_created || template.id === "blank") return "custom";
    // Starší názvy kategorií (uložené uživatelské šablony, starší záznamy) se přiřadí do nových skupin.
    const legacy = { information: "info", nature: "weather", technology: "info", tech: "info", v2: "home" };
    const category = legacy[template.category] || template.category;
    const known = GALLERY_GROUPS.some(([id]) => id === category);
    return known ? category : "custom";
  },

  // Which values of a look are wired to Home Assistant entities and which still show sample data.
  // The arithmetic is _templateBindingStatus (unchanged); this only adds the words and the names of
  // what is missing. Cached per bindings object, so a gallery of 26 cards costs one pass.
  _templateVariableStates(template) {
    const variables = Array.isArray(template?.variables) ? template.variables : [];
    const bindings = this._displayTemplateBindings || {};
    return variables.map((variable, index) => {
      const meta = this._templateVariableMeta(variable, index);
      const value = bindings[`${template.id}:${meta.key}`];
      const bound = Boolean(meta.automatic) || (typeof value === "string" && value.trim() !== "");
      return { icon: variable[0], label: String(variable[1] || ""), bound, automatic: Boolean(meta.automatic) };
    });
  },

  _templateStatusInfo(template) {
    const bindings = this._displayTemplateBindings || {};
    // The bindings object is edited in place by the pickers, so identity alone never notices a change.
    const signature = Object.values(bindings).join("\u0001");
    if (this._tplStatusFor !== bindings || this._tplStatusSig !== signature || this._tplStatusTransit !== this._displayTemplateConfig?.transit_stop_id) {
      this._tplStatusFor = bindings;
      this._tplStatusSig = signature;
      this._tplStatusTransit = this._displayTemplateConfig?.transit_stop_id;
      this._tplStatusCache = new Map();
    }
    if (this._tplStatusCache.has(template.id)) return this._tplStatusCache.get(template.id);
    let info;
    if (template.id === "custom_image" || template.id === "blank" || template.broadcast || template.user_created) {
      info = { kind: "none", ready: true, label: "Bez nastavení", missing: [] };
    } else {
      const status = this._templateBindingStatus(template);
      const missing = status.total ? this._templateVariableStates(template).filter((item) => !item.bound).map((item) => item.label) : [];
      if (!status.total) info = { kind: "none", ready: true, label: "Bez nastavení", missing: [] };
      else if (status.state === "complete") info = { kind: "ready", ready: true, label: "Připraveno", missing: [] };
      else if (status.state === "partial") info = { kind: "partial", ready: false, label: `Částečně nastaveno · ${status.done} z ${status.total}`, missing };
      else info = { kind: "empty", ready: false, label: "Je potřeba nastavit", missing };
      info.done = status.done;
      info.total = status.total;
    }
    this._tplStatusCache.set(template.id, info);
    return info;
  },

  // Klidný stav nastavení: malá tečka + krátký text. Co přesně chybí je v tooltipu (a v kroku Nastavení).
  // Malé menu „⋯“ na kartě šablony: jedno místo pro otevření/zavření, fokus jde na první položku a po zavření zpět na „⋯“.
  // Zruší rozpracované potvrzení smazání šablony; refocus vrátí fokus na tlačítko, kterým se potvrzení otevřelo.
  _cancelTemplateDeleteConfirm(refocus = false) {
    const id = this._confirmDeleteTemplateId;
    if (!id) return;
    this._confirmDeleteTemplateId = "";
    this._confirmDeleteWhere = "";
    this._render();
    this._paint();
    if (!refocus) return;
    requestAnimationFrame(() => {
      [...(this.shadowRoot?.querySelectorAll("[data-delete-user-template]") || [])].find((button) => button.dataset.deleteUserTemplate === id)?.focus({ preventScroll: true });
    });
  },

  _setTemplateEditMenu(templateId = "", focus = true) {
    this._confirmDeleteTemplateId = "";
    this._confirmDeleteWhere = "";
    const previous = this._templateEditMenuId || "";
    this._templateEditMenuId = templateId || "";
    this._render();
    this._paint();
    if (templateId) {
      requestAnimationFrame(() => {
        const popup = this.shadowRoot?.querySelector(".tpl-more");
        if (popup && popup.getBoundingClientRect().top < 76 && popup.getBoundingClientRect().left > 0) popup.scrollIntoView({ block: "center" });
      });
    }
    if (!focus) return;
    requestAnimationFrame(() => {
      const root = this.shadowRoot;
      if (!root) return;
      if (templateId) root.querySelector(".tpl-more .tpl-more-item:not([disabled])")?.focus();
      else if (previous) [...root.querySelectorAll(".display-template-more-btn")].find((btn) => btn.dataset.displayTemplateEditMenu === previous)?.focus();
    });
  },

  // Jedna krátká věta pod názvem karty: první věta popisu šablony ze setup.summary.
  _templateOneLiner(template) {
    if (template?.user_created) return "Vaše vlastní šablona";
    const summary = String(this._templateSetupRecipes?.()?.[template?.id]?.summary || "").trim();
    if (!summary) return this._templateDescription(template);
    // translate the whole sentence first, then shorten: the dictionary knows full sentences, not clipped ones
    const czFirst = (summary.match(/^.+?[.!?](?=\s|$)/) || [summary])[0].trim();
    let first = this._translateUiValue(czFirst);
    if (first === czFirst && this._uiLanguage() === "en") {
      // The dictionary may hold the whole summary rather than its first sentence.
      const whole = this._translateUiValue(summary);
      if (whole !== summary) first = (whole.match(/^.+?[.!?](?=\s|$)/) || [whole])[0].trim();
    }
    if (first.length <= 88) return first;
    const cut = first.slice(0, 88);
    return `${cut.slice(0, Math.max(40, cut.lastIndexOf(" "))).replace(/[,;:(\s]+$/, "")}…`;
  },

  // Barevný náhled: přepíná jen vykreslení náhledů v panelu (galerie i velký náhled).
  // Odeslání se řídí skutečnou paletou displeje (palette_send), tohle se do něj nikdy nepromítne.
  _renderColorPreviewControl(device, withNote = true) {
    // withNote=false: řádek v galerii (jen přepínač); withNote=true: karta náhledu (poznámka jen při jiné paletě než má displej)
    const options = [["", "Podle displeje"], ["bwr", "Červená"], ["bwry", "Červená + žlutá"], ["bwrgby", "6 barev"], ["bwrgbyo", "7 barev"]];
    const effective = this._previewPaletteFor(device);
    const explicit = effective && this._colorPreview === effective ? effective : "";
    const send = this._displayPaletteKey(device);
    const words = { bw: "černobílá", bwr: "černá, bílá a červená", bwry: "černá, bílá, červená a žlutá", bwrgby: "6 barev (černá, bílá, červená, žlutá, zelená, modrá)", bwrgbyo: "7 barev (6 barev a oranžová)" };
    let note = "";
    let tone = "info";
    if (effective && effective !== send) {
      tone = "warn";
      note = `Jen náhled v panelu. Tento displej má paletu: ${words[send] || send}. Odeslání zůstává podle skutečné palety displeje, barvy, které neumí, se nikdy neodešlou.`;
    } else if (effective && device.virtual) {
      note = `Virtuální displej: ukazuje se jeho barevná paleta (${words[effective] || effective}). Odeslání na něj je jen simulované.`;
    } else if (effective) {
      note = "Stejná paleta, jakou má displej.";
    } else {
      note = "";
    }
    // "note": jen věta pod vzorníky (okno Barvy v galerii); "chip": drobná poznámka pod velkým náhledem, jen když se kreslí v cizí paletě.
    if (withNote === "note") return note ? `<p class="cp-note is-${tone}">${this._escape(note)}</p>` : "";
    if (withNote === "chip") return tone === "warn" ? `<p class="gal2-prevnote"><ha-icon icon="mdi:palette-outline"></ha-icon><span>Jen náhled v panelu</span><button type="button" data-color-preview="">Zrušit</button></p>` : "";
    if (!withNote) return this._renderColorStripControl(device, options, explicit, send);
    const chips = options.map(([value, label]) => `<button type="button" class="cp-chip" aria-pressed="${explicit === value || (!explicit && value === "")}" data-color-preview="${value}">${label}</button>`).join("");
    const swatches = (PALETTES[effective || send] || []).map((ink) => `<i class="cp-ink" style="background:${INKS[ink].tone}" title="${INKS[ink].label}"></i>`).join("");
    return `<div class="cp-box"><div class="cp-head"><ha-icon icon="mdi:palette-outline"></ha-icon><strong>Barevný náhled</strong><span class="cp-inks" aria-hidden="true">${swatches}</span></div>
      <div class="cp-chips" role="group" aria-label="Barevný náhled">${chips}</div>${withNote && note ? `<p class="cp-note is-${tone}">${this._escape(note)}</p>` : ""}</div>`;
  },

  // Barvy, které displej fyzicky umí: [klíč, popisek]. Podle skutečné palety displeje (palette),
  // jinak podle modelu (BWR / BWRY).
  _displayInkList(device) {
    const key = String(device?.palette || "");
    if (PALETTES[key]) return PALETTES[key].map((ink) => [ink, INKS[ink].label]);
    return this._displayPaletteColors(device);
  },

  // Proužek barev: segmenty ve skutečných tónech inkoustů (INKS.tone z panel-palettes.js).
  _renderInkStrip(inks, cls = "", label = "") {
    return `<span class="pal-strip ${cls}" ${label ? `role="img" aria-label="${label}" title="${label}"` : 'aria-hidden="true"'}>${inks.map((ink) => `<i class="ink-${ink}" style="background:${INKS[ink].tone}"></i>`).join("")}</span>`;
  },

  // Řádek "Barevný náhled" v galerii: každá volba je vzorník (proužek barev dané palety).
  // Volby, které displej neodešle (jiná paleta než jeho), jsou označené "jen náhled".
  _renderColorStripControl(device, options, explicit, send) {
    const own = String(device?.palette || "") === "bw" ? "bw" : send;
    const tiles = options.map(([value, label]) => {
      const key = value || own;
      const inks = PALETTES[key] || [];
      const preview = value !== "" && value !== own;
      const pressed = explicit === value || (!explicit && value === "");
      const names = inks.map((ink) => INKS[ink].label.toLowerCase()).join(", ");
      const title = preview ? "Jen náhled – displej tyto barvy neumí" : `Barvy: ${names}`;
      return `<button type="button" class="cp-opt${preview ? " is-preview" : ""}" aria-pressed="${pressed}" data-color-preview="${value}" title="${title}"><span class="cp-bar">${this._renderInkStrip(inks, "is-tile")}</span><span class="cp-name">${label}${preview ? `<i class="cp-flag" aria-hidden="true"></i><span class="sr-only"> jen náhled</span>` : ""}</span></button>`;
    }).join("");
    return `<div class="cp-strips" role="group" aria-label="Barevný náhled"><span class="cp-label"><ha-icon icon="mdi:palette-outline"></ha-icon>Barevný náhled</span><div class="cp-opts">${tiles}</div></div>`;
  },

  // One line under a gallery card: which values the look shows ("Cena, Název, Akce"), or that it needs none.
  _templateDescription(template) {
    const labels = (Array.isArray(template.variables) ? template.variables : []).map(([, label]) => String(label || "").trim()).filter(Boolean);
    if (!labels.length) return "Bez údajů z čidel";
    const shown = labels.slice(0, 3).join(", ");
    return `${shown}${labels.length > 3 ? " a další" : ""}`;
  },

  _renderDetailHeader(device, state, editing) {
    const address = this._escape(device.address);
    const human = state.human;
    const name = editing
      ? `<input class="display-settings-name-input" data-device-name-input="${address}" value="${this._escape(this._deviceNameDraft)}" placeholder="Název displeje" aria-label="Název displeje"><button type="button" class="display-settings-name-button is-save" data-device-name-save="${address}" title="Uložit název" aria-label="Uložit název"><ha-icon icon="mdi:check"></ha-icon></button>`
      : `<h1>${this._escape(this._deviceTitle(device))}</h1><button type="button" class="display-settings-name-button" data-device-rename="${address}" title="Přejmenovat displej" aria-label="Přejmenovat displej"><ha-icon icon="mdi:pencil-outline"></ha-icon></button>`;
    return `<header class="detail-head">
      <button type="button" class="detail-back" data-tab="devices"><ha-icon icon="mdi:arrow-left"></ha-icon>Všechny displeje</button>
      <div class="detail-title">${name}<span class="studio-chip is-${human.tone}"><ha-icon icon="${human.kind === "ok" ? "mdi:check" : human.icon}"></ha-icon>${this._escape(human.label)}</span>${this._dlLockChip?.(device) || ""}${this._virtualBadge?.(device) || ""}</div>
      <p class="detail-sub">${this._escape(device.model || "")}${device.model ? " · " : ""}${this._devicePreviewSize(device).width} × ${this._devicePreviewSize(device).height} px${device.virtual && device.virtual_note ? ` · ${this._escape("Virtuální displej: " + device.virtual_note)}` : ""}</p>
    </header>`;
  },

  // Battery, how it is connected and how strong the signal is: one quiet line under the preview.
  _renderDetailMeta(device) {
    const battery = this._batteryInfo(device);
    const path = device.preferred_path || (device.paths || [])[0];
    const route = path ? (path.type === "local" ? "Bluetooth" : path.name || "gateway") : "";
    const signal = signalInfo(device.rssi);
    const items = [];
    if (Number.isFinite(battery.percent)) items.push(`<span class="detail-meta-st">${this._batteryChip(device)}</span>`);
    if (route) items.push(`<span><ha-icon icon="${path.type === "local" ? "mdi:bluetooth" : "mdi:router-wireless"}"></ha-icon>${this._escape(route)}</span>`);
    if (signal.level !== "unknown") items.push(`<span class="detail-meta-st">${signalChip(device.rssi)}</span>`);
    return items.length ? `<div class="detail-meta">${items.join("")}</div>` : "";
  },

  // "Co zkusit": shown in the detail whenever a display needs a person's attention.
  _renderDetailTrouble(state) {
    const human = state.human;
    if (!human.steps.length) return "";
    return `<section class="detail-trouble is-${human.tone}" role="status">
      <span class="detail-trouble-ico"><ha-icon icon="${human.icon}"></ha-icon></span>
      <div class="detail-trouble-body"><strong>${this._escape(human.text)}</strong><p class="detail-trouble-title">Co zkusit</p><ol>${human.steps.map((text) => `<li>${this._escape(text)}</li>`).join("")}</ol>
        <div class="detail-trouble-acts"><button type="button" class="studio-btn is-primary-soft" data-studio-scan><ha-icon icon="mdi:refresh"></ha-icon>Zkusit znovu</button><button type="button" class="studio-btn" data-copy-diagnostics><ha-icon icon="mdi:content-copy"></ha-icon>Zkopírovat diagnostiku pro podporu</button></div></div>
    </section>`;
  },

  // "5 min / 15 min / 30 min / 1 hodina" - the same chips in the display detail and
  // in Automatika. Any other interval stays reachable in the advanced settings.
  _renderRefreshChips(automation, busy) {
    const seconds = Math.max(30, Math.min(86400, Number(automation.refresh_interval_seconds) || 600));
    const chips = [...REFRESH_CHIPS];
    if (!chips.some(([value]) => value === seconds)) {
      const words = intervalWords(seconds).replace(/^každých? /, "");
      chips.push([seconds, words || `${seconds} s`]);
      chips.sort((a, b) => a[0] - b[0]);
    }
    return `<div class="detail-chips" role="radiogroup" aria-label="Jak často se displej aktualizuje">${chips.map(([value, label]) => `<button type="button" role="radio" aria-checked="${seconds === value}" class="detail-chip ${seconds === value ? "is-on" : ""}" data-automation-choice="interval" data-automation-address="${this._escape(automation.address)}" data-automation-value="${value}" ${busy ? "disabled" : ""}>${label}</button>`).join("")}</div>`;
  },

  _detailRefreshSwitch(automation, enabled, busy) {
    return `<button type="button" class="au-switch ${enabled ? "is-on" : ""}" role="switch" aria-checked="${enabled ? "true" : "false"}" aria-label="Aktualizovat automaticky" data-automation-enabled="${this._escape(automation.address)}" data-automation-next-enabled="${enabled ? "0" : "1"}" ${busy ? "disabled" : ""}></button>`;
  },

  _renderDetailRefreshCard(device) {
    const address = String(device?.address || "").toUpperCase();
    const automation = (this._automations || []).find((item) => String(item.address || "").toUpperCase() === address);
    if (!automation) {
      return `<div class="detail-refresh is-empty"><ha-icon icon="mdi:autorenew"></ha-icon><div><strong>Aktualizovat automaticky</strong><small>Obsah se nemění sám. Nabídne se, jakmile pošlete šablonu s údaji z Home Assistantu.</small></div></div>`;
    }
    const enabled = automation.enabled !== false;
    const busy = this._automationBusyAddress === automation.address;
    const mode = automation.refresh_trigger_mode;
    const remaining = Number(automation.remaining_seconds);
    const next = Number.isFinite(remaining) ? ` Další aktualizace ${inWords(remaining)}.` : "";
    const note = !enabled
      ? "Automatické aktualizace jsou vypnuté. Displej zůstane, jak je."
      : mode === "interval_only"
        ? `Displej se aktualizuje podle zvoleného času.${next}`
        : `Aktualizuje se také okamžitě, když se změní zobrazená hodnota.${next}`;
    const seconds = Number(automation.refresh_interval_seconds);
    const every = intervalWords(seconds);
    const sentence = !enabled ? "Vypnuto" : mode === "entity_only" ? "Při změně hodnoty" : mode === "interval_only" ? (every ? `${every.charAt(0).toUpperCase()}${every.slice(1)}` : "Zapnuto") : (every ? `${every.charAt(0).toUpperCase()}${every.slice(1)} a při změně hodnoty` : "Zapnuto");
    return `<div class="detail-refresh ${enabled ? "is-on" : ""}">
      <div class="detail-refresh-head">
        <div class="detail-refresh-copy"><strong>Aktualizovat automaticky</strong><small>${this._escape(sentence)}</small></div>
        ${busy ? `<span class="au-saving"><ha-icon class="spin" icon="mdi:loading"></ha-icon>Ukládám</span>` : ""}
        ${this._detailRefreshSwitch(automation, enabled, busy)}
      </div>
      <button type="button" class="detail-link" data-detail-tab="refresh"><ha-icon icon="mdi:tune-variant"></ha-icon>Interval a režim aktualizace</button>
    </div>`;
  },

  // ---- the three always-reachable parts of the detail: look, values, refresh ----
  // Tabs sit at the top of the main column and stay in view while scrolling. Send is not
  // a tab: its button is always visible next to (or, on a phone, above the bottom bar of) the preview.
  _detailAutomation(device) {
    const address = String(device?.address || "").toUpperCase();
    return (this._automations || []).find((item) => String(item.address || "").toUpperCase() === address) || null;
  },

  _detailTabId(device) {
    const key = String(device?.address || "").toUpperCase();
    if (this._detailTabFor !== key) {
      this._detailTabFor = key;
      this._detailTab = "look";
    }
    return ["look", "values", "refresh"].includes(this._detailTab) ? this._detailTab : "look";
  },

  _renderDetailTabs(device, template) {
    const current = this._detailTabId(device);
    const automation = this._detailAutomation(device);
    let valuesNote = "Nejdřív vyberte šablonu";
    let valuesTone = "none";
    if (template) {
      const info = this._templateStatusInfo(template);
      valuesTone = info.kind;
      valuesNote = info.kind === "none" ? (this._tsetHasOptions(template) ? this._tsetOptionsNote(template) : "Bez nastavení") : info.kind === "ready" ? "Připraveno" : info.kind === "partial" ? `${info.done} z ${info.total}` : "Je potřeba nastavit";
    }
    let refreshNote = "Zatím vypnuto";
    let refreshTone = "none";
    const expected = !automation ? this._autoExpectFor?.(device?.address) : null;
    if (expected) {
      refreshNote = expected.state === "pending" ? "Zapne se po odeslání" : "Nepodařilo se zapnout";
      refreshTone = expected.state === "pending" ? "partial" : "none";
    }
    if (automation) {
      const enabled = automation.enabled !== false;
      refreshTone = enabled ? "ready" : "none";
      refreshNote = enabled ? (intervalWords(Number(automation.refresh_interval_seconds)).replace(/^každých? /, "") || "Zapnuto") : "Vypnuto";
      if (enabled) refreshNote = `Zapnuto · ${refreshNote}`;
    }
    const tab = (id, n, icon, title, note, tone) => `<button type="button" role="tab" id="detailTab-${id}" aria-selected="${current === id}" aria-controls="detailPanel-${id}" class="detail-tab ${current === id ? "is-on" : ""}" data-detail-tab="${id}"><span class="detail-tab-n">${n}</span><span class="detail-tab-copy"><strong><ha-icon icon="${icon}"></ha-icon>${title}</strong><small class="is-${tone}">${this._escape(note)}</small></span></button>`;
    return `<div class="detail-tabs" role="tablist" aria-label="Nastavení displeje">
      ${tab("look", "1", "mdi:view-grid-outline", "Šablony", template ? template.title : "Vyberte šablonu", template ? "ready" : "none")}
      ${tab("values", "2", "mdi:database-cog-outline", "Nastavení šablony", valuesNote, valuesTone)}
      ${tab("refresh", "3", "mdi:autorenew", "Automatické aktualizace", refreshNote, refreshTone)}
    </div>`;
  },

  // "Nastavení": everything the chosen look needs on one page - its own options (country, stop,
  // image, typed texts), the Home Assistant values, and the how-to as a collapsible part.
  // The content itself is _renderTemplateSettings (panel-template-settings.mixin.js), shared with
  // the data tab of the template editor.
  _renderDetailValuesPanel(device, template) {
    if (!template) {
      return `<section class="card step-card is-muted" id="detailPanel-values" role="tabpanel" aria-labelledby="detailTab-values"><header class="step-head"><span class="step-n">2</span><div><h2>Nastavení šablony</h2></div></header><p class="step-note">Nejdřív vyberte šablonu na záložce Šablony. Pak tu doplníte, co se v ní má objevit.</p><div class="step-actions"><button type="button" class="studio-btn is-teal" data-detail-tab="look"><ha-icon icon="mdi:view-grid-outline"></ha-icon>Vybrat šablonu</button></div></section>`;
    }
    template = this._tsetTemplateFor(template);
    const id = this._escape(template.id);
    const head = `<header class="step-head"><span class="step-n">2</span><div><h2>Nastavení šablony</h2><p>Šablona: <b>${this._escape(template.title)}</b></p></div></header>`;
    const tools = `<div class="step-actions">
        <button type="button" class="studio-btn" data-display-template-edit-choice="designer" data-display-template-id="${id}"><ha-icon icon="mdi:view-dashboard-edit-outline"></ha-icon>Upravit rozložení šablony</button>
      </div>`;
    return `<section class="card step-card" id="detailPanel-values" role="tabpanel" aria-labelledby="detailTab-values" data-step="fields">${head}<div class="detail-values-body">${this._renderTemplateSettings(template, "detail")}</div>${tools}</section>`;
  },

  // "Obnova": the very same automation as Odesílání > Obnovování (one record, one set of
  // handlers): switch, how often, what triggers it, send-when-unchanged, last refreshes, delete.
  _renderDetailRefreshPanel(device) {
    const head = `<header class="step-head"><span class="step-n">3</span><div><h2>Automatické aktualizace</h2><p>Aby se obsah aktualizoval sám. Stejné nastavení jako v Odesílání &gt; Automatické aktualizace.</p></div></header>`;
    const automation = this._detailAutomation(device);
    if (!automation) {
      const expected = this._autoExpectFor?.(device?.address);
      const wrap = (inner, actions = "") => `<section class="card step-card" id="detailPanel-refresh" role="tabpanel" aria-labelledby="detailTab-refresh">${head}${inner}${actions ? `<div class="step-actions">${actions}</div>` : ""}</section>`;
      const toValues = `<button type="button" class="studio-btn" data-detail-tab="values"><ha-icon icon="mdi:database-cog-outline"></ha-icon>Nastavit údaje</button>`;
      if (expected?.state === "pending") {
        return wrap(`<div class="detail-refresh is-empty" role="status"><ha-icon class="spin" icon="mdi:loading"></ha-icon><div><strong>Automatické aktualizace se zapnou po dokončení odeslání</strong><small>Šablona má údaje z Home Assistantu. Jakmile se zapíše na displej, objeví se tu zapnutá aktualizace s intervalem a režimem.</small></div></div>`);
      }
      if (expected?.state === "error") {
        return wrap(`<div class="detail-refresh is-empty is-error" role="alert"><ha-icon icon="mdi:alert-circle-outline"></ha-icon><div><strong>Odeslání proběhlo, ale automatické aktualizace se nepodařilo zapnout: ${this._escape(expected.message || "neznámá chyba")}</strong><small>Zkuste je zapnout znovu. Pokud záznam neexistuje, šablona se pošle znovu.</small></div></div>`, `<button type="button" class="studio-btn is-teal" data-auto-retry="${this._escape(device?.address || "")}"><ha-icon icon="mdi:refresh"></ha-icon>Zkusit znovu zapnout</button>${toValues}`);
      }
      const tpl = (this._displayTemplateCards?.(device) || []).find((item) => item.id === (this._assignedDisplayTemplates?.(device) || [])[0]);
      const isStatic = !!tpl && this._templateStatusInfo(tpl).kind === "none";
      if (isStatic) {
        return wrap(`<div class="detail-refresh is-empty"><ha-icon icon="mdi:autorenew"></ha-icon><div><strong>Šablona nemá údaje z Home Assistantu</strong><small>Není co aktualizovat, displej ukazuje pořád totéž. Automatické aktualizace se nabídnou u šablony s údaji, například s teplotou.</small></div></div>`);
      }
      return wrap(`<div class="detail-refresh is-empty"><ha-icon icon="mdi:autorenew"></ha-icon><div><strong>Zatím se displej sám neaktualizuje</strong><small>Možnosti aktualizace se tu objeví, jakmile na displej pošlete šablonu s údaji z Home Assistantu (například teplotou).</small></div></div>`, toValues);
    }
    const address = String(automation.address || "").toUpperCase();
    const enabled = automation.enabled !== false;
    const busy = this._automationBusyAddress === automation.address;
    const writing = (this._queue?.jobs || []).some((job) => job.status === "writing" && job.operation === "entity_update" && String(job.address || "").toUpperCase() === address);
    const active = (this._queue?.jobs || []).filter((job) => ["queued", "writing"].includes(job.status) && String(job.address || "").toUpperCase() === address);
    const label = { succeeded: "Hotovo", failed: "Selhalo", writing: "Odesílá se", queued: "Čeká", cancelled: "Zrušeno", skipped: "Přeskočeno" };
    const tone = { succeeded: "ok", failed: "bad", writing: "teal", queued: "warn", cancelled: "", skipped: "" };
    const when = (job) => {
      const value = Number(job.finished_at || job.created_at || 0) * 1000;
      return value ? new Date(value).toLocaleString("cs-CZ", { day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" }) : "—";
    };
    const history = this._automationHistory(automation.address).slice(0, 6);
    const rows = history.length
      ? history.map((job) => `<div class="au-hist"><span class="au-hist-time">${when(job)}</span><div class="au-hist-copy"><strong>Aktualizace displeje</strong><small>${this._escape(job.error || job.transport_name || "")}</small></div><span class="studio-chip ${tone[job.status] || ""}">${label[job.status] || this._escape(job.status || "")}</span></div>`).join("")
      : `<div class="au-empty-note">Zatím žádný zápis z automatiky.</div>`;
    const sentence = !enabled ? "Vypnuto. Displej zůstane, jak je, dokud ho sami nepošlete." : "Zapnuto. Displej se aktualizuje sám.";
    return `<section class="card step-card detail-refresh-panel" id="detailPanel-refresh" role="tabpanel" aria-labelledby="detailTab-refresh">${head}
      <div class="detail-refresh-head">
        <div class="detail-refresh-copy"><strong>Aktualizovat automaticky</strong><small>${sentence}</small></div>
        ${busy ? `<span class="au-saving"><ha-icon class="spin" icon="mdi:loading"></ha-icon>Ukládám</span>` : ""}
        ${this._detailRefreshSwitch(automation, enabled, busy)}
      </div>
      ${enabled ? this._renderAutomationCountdown(automation, writing) : ""}
      ${this._renderAutomationQueue(active)}
      ${enabled ? `<div class="detail-refresh-controls">${this._renderAutomationControls(automation, busy)}</div>` : `<p class="step-note">Zapněte přepínač, aby šlo nastavit interval a režim spouštění.</p>`}
      <div class="au-label">Poslední aktualizace</div>
      <div class="detail-refresh-hist">${rows}</div>
      <button type="button" class="au-delete" data-automation-delete="${this._escape(automation.address)}" ${busy ? "disabled" : ""}><ha-icon icon="mdi:trash-can-outline"></ha-icon>Smazat automatické aktualizace</button>
    </section>`;
  },

  _renderDetailAdvanced(device, template) {
    const battery = this._batteryInfo(device);
    const size = this._devicePreviewSize(device);
    const path = device.preferred_path || (device.paths || [])[0];
    const rssi = Number(device.rssi);
    const fact = (label, value) => `<span><small>${label}</small><strong>${value}</strong></span>`;
    const facts = `<div class="dd-facts detail-facts">
      ${fact("Kód displeje", this._escape(device.physical_code || "—"))}
      ${fact("Adresa", `<code>${this._escape(device.address || "—")}</code>`)}
      ${fact("Model", this._escape(device.model || "—"))}
      ${fact("Rozlišení", `${size.width} × ${size.height} px`)}
      ${fact("Barvy displeje", `<span class="detail-palette">${this._renderPaletteDots(device, true)}</span>`)}
      ${fact("Signál", `${signalChip(rssi, { text: Number.isFinite(rssi) ? `${rssi} dBm` : "—" })}`)}
      ${fact("Baterie", `${batteryChip(battery.percent, battery.voltage, Boolean(device.charging ?? device.battery_charging), { text: Number.isFinite(battery.voltage) ? `${this._formatBatteryVoltage(battery.voltage)}${Number.isFinite(battery.percent) ? ` (${battery.percent} %)` : ""}` : (Number.isFinite(battery.percent) ? `${battery.percent} %` : "—") })}`)}
      ${fact("Připojení", this._escape(path ? (path.type === "local" ? "Bluetooth Home Assistantu" : path.name || "gateway") : "—"))}
    </div>`;
    return `<details class="card detail-advanced" id="detailAdvanced">
      <summary><ha-icon icon="mdi:cog-outline"></ha-icon><span><strong>Pokročilé a technické informace</strong><small>Adresa, trasa zápisu, import šablon, editor (aktualizace a hodnoty jsou nahoře v záložkách)</small></span><ha-icon class="detail-advanced-chevron" icon="mdi:chevron-down"></ha-icon></summary>
      <div class="detail-advanced-body">
        ${facts}
        <div class="detail-advanced-actions">
          <button type="button" class="studio-btn" data-display-template-open="blank"><ha-icon icon="mdi:palette-outline"></ha-icon>Otevřít editor šablon</button>
          <button type="button" class="studio-btn" data-display-template-import-trigger title="Vložit šablonu ze souboru (.json)"><ha-icon icon="mdi:file-import-outline"></ha-icon>Importovat šablonu</button>
          <input type="file" id="displayTemplateFileInput" accept=".json,.dratek-template.json" style="display:none">
          <button type="button" class="studio-btn" data-copy-diagnostics><ha-icon icon="mdi:content-copy"></ha-icon>Zkopírovat diagnostiku pro podporu</button>
        </div>
        ${this._renderDisplayDetailSettings(device, template, true)}
      </div>
    </details>`;
  },

  // ---- sending: a dialog that follows the real transfer ----------------------
  //
  // The dialog is a view of one queue job. Its data are the ones the Odesílání
  // section shows (job.progress from transfer_progress.py through _sdProgress,
  // the position from the same group rule as _sdQueueInfo), so both always agree.
  //
  //   prepare   the image is being rendered and handed to Home Assistant
  //   waiting   queued behind another send on the same route ("pořadí X")
  //   transfer  writing; exact bar when the block count is known, else animated
  //   done      green, closes itself after SEND_AUTOCLOSE_MS (see _sendDialogSync)
  //   failed    stays open: why, what to try, Zkusit znovu, technical details
  //
  // Progress ticks patch the existing nodes (_sendDialogLiveUpdate); only a change
  // of kind swaps the dialog node, and nothing else on the page is redrawn.

  // Remember which jobs already existed, so the job of THIS send is the new one.
  _sendDialogMark() {
    const address = String(this._device()?.address || this._selectedDeviceAddress || "").toUpperCase();
    this._sendDialogAddress = address;
    this._sendDialogKnown = new Set((this._queue?.jobs || [])
      .filter((job) => String(job.address || "").toUpperCase() === address)
      .map((job) => String(job.id)));
    this._sendDialogLog = null;
  },

  _sendDialogJob(device) {
    const address = String(device?.address || "").toUpperCase();
    const known = this._sendDialogKnown || new Set();
    return (this._queue?.jobs || [])
      .filter((job) => String(job.address || "").toUpperCase() === address
        && SEND_OPERATIONS.includes(job.operation) && !known.has(String(job.id)))
      .sort((a, b) => Number(b.created_at || 0) - Number(a.created_at || 0))[0] || null;
  },

  // Jobs on the same route that run before this one (a writing job, or an older queued one).
  _sendDialogAhead(job) {
    const key = (item) => item.resource || (item.transport_type === "gateway" ? `gateway:${item.transport_name || ""}` : "local");
    return (this._queue?.jobs || []).filter((other) => other.id !== job.id
      && ["queued", "writing"].includes(other.status) && key(other) === key(job)
      && (other.status === "writing" || Number(other.created_at || 0) < Number(job.created_at || 0))).length;
  },

  _sendDialogRoute(job) {
    if (job) return this._sendingRoute(job);
    const gateway = (this._gateways || []).find((item) => String(item.id) === String(this._selectedGatewayId || ""));
    if (gateway) return gateway.name || gateway.id;
    return this._selectedGatewayId ? "DRATEK gateway" : "Home Assistant Bluetooth";
  },

  _sendDialogModel() {
    const device = this._device();
    const name = this._deviceTitle(device);
    if (this._templateSendResult) this._sendDialogLast = this._templateSendResult;
    const result = this._sendDialogLast;
    const job = device && result && !this._templateSending ? this._sendDialogJob(device) : null;
    const m = {
      kind: "prepare", tone: "info", icon: "mdi:progress-upload", title: "Připravuji obraz…",
      text: "Za chvíli ho předám do fronty odesílání.", route: `přes ${this._sendDialogRoute(null)}`,
      stepsDone: 0, stepCurrent: 0, bar: "indeterminate", pct: 0, label: "", eta: "", jobId: "", raw: "", lines: [], autoClose: false,
    };
    if (this._templateSending || !result) return m;
    if (job) m.route = `přes ${this._sendDialogRoute(job)}`;
    const failedModel = (raw) => {
      const cancelled = /cancel|zruš/i.test(raw);
      Object.assign(m, {
        kind: "failed", tone: "bad", icon: "mdi:alert-circle-outline", bar: "none", stepsDone: 0, stepCurrent: -1, raw,
        title: cancelled ? "Odesílání bylo zrušeno" : "Nepodařilo se poslat",
        text: cancelled ? "Obsah na displej nedorazil. Můžete ho poslat znovu."
          : humanizeError(raw, name),
        jobId: job?.id || "",
        lines: this._sendDialogLog && this._sendDialogLog.id === job?.id ? this._sendDialogLog.lines : (Array.isArray(job?.log) ? job.log : []),
      });
      return m;
    };
    if (result.ok === false && !(job && job.status === "writing")) {
      return failedModel(String(job?.error || result.message || "").replace(/^Odeslání selhalo:\s*/i, ""));
    }
    if (!job) {
      if (/zapsán|dokončen/i.test(String(result.message || ""))) return Object.assign(m, this._sendDialogDoneModel(name, null));
      return Object.assign(m, { kind: "waiting", title: "Zařazuji do fronty…", text: "Odesílání začne za chvilku.", stepsDone: 1, stepCurrent: -1, bar: "indeterminate" });
    }
    m.jobId = job.id;
    if (job.status === "succeeded") return Object.assign(m, this._sendDialogDoneModel(name, job));
    if (job.status === "failed" || job.status === "skipped") {
      return failedModel(String(job.error || [...(job.log || [])].reverse().find((line) => String(line || "").trim()) || result.message || ""));
    }
    if (job.status === "queued") {
      const ahead = this._sendDialogAhead(job);
      if (ahead > 0) {
        const eta = this._sdQueueInfo?.(this._queue?.jobs || []).get(job.id)?.eta;
        return Object.assign(m, {
          kind: "waiting", icon: "mdi:clock-outline", title: `Čeká ve frontě (pořadí ${ahead + 1})`,
          text: `Cesta „${this._sendDialogRoute(job)}“ je zrovna obsazená. Odesílání začne hned, jak se uvolní.${eta ? ` Odhad: za ~${fmtShort(eta)}.` : ""}`,
          stepsDone: 1, stepCurrent: -1, bar: "none",
        });
      }
      return Object.assign(m, { kind: "waiting", title: "Odesílání začne za chvilku…", text: "Obraz je ve frontě, na řadě je hned.", stepsDone: 1, stepCurrent: -1, bar: "indeterminate" });
    }
    // writing (any other status is treated as running)
    const progress = this._sdProgress(job);
    const phase = Math.max(0, Math.min(3, progress.phase));
    return Object.assign(m, {
      kind: "transfer", title: `Odesílám na „${name}“…`, text: PHASE_TEXT[phase],
      stepsDone: phase, stepCurrent: phase,
      bar: progress.exact ? "exact" : "indeterminate", pct: Math.round(progress.percent * 100),
      label: progress.exact ? progress.label : "", eta: progress.exact && progress.eta ? `zbývá ~${fmtShort(progress.eta)}` : "",
    });
  },

  _sendDialogDoneModel(name, job) {
    const unconfirmed = job && job.confirmed === false;
    return {
      kind: "done", tone: unconfirmed ? "warn" : "ok", icon: unconfirmed ? "mdi:alert-circle-outline" : "mdi:check-circle-outline",
      title: "Hotovo", bar: "none", stepsDone: 5, stepCurrent: -1, label: "", eta: "",
      text: unconfirmed ? `Přenos na „${name}“ doběhl, ale displej nepotvrdil překreslení. Zkontrolujte, že se obraz změnil.`
        : `Obsah byl poslán na „${name}“ a displej se překreslil.`,
      autoClose: !unconfirmed,
    };
  },

  _renderSendDialog() {
    if (!this._sendDialogOpen) return "";
    const m = this._sendDialogModel();
    const esc = (value) => this._escape(value);
    const busy = m.kind === "prepare" || m.kind === "waiting" || m.kind === "transfer";
    const steps = SEND_STEPS.map((label, index) => this._sendDialogStepHtml(label, index, m)).join("");
    const showSteps = m.kind !== "failed";
    const bar = m.bar === "none" ? "" : this._sendDialogBarHtml(m);
    const tech = m.kind === "failed" ? `<details class="send-tech" id="sendDialogTech"><summary>Technické podrobnosti</summary><pre data-sd-tech>${esc(this._sendDialogTechText(m))}</pre></details>` : "";
    return `<div class="send-dialog-backdrop" data-send-dialog-backdrop>
      <section class="send-dialog is-${m.tone}" data-send-kind="${m.kind}" role="alertdialog" aria-modal="true" aria-labelledby="sendDialogTitle" aria-describedby="sendDialogText" tabindex="-1">
        <div class="send-dialog-head">
          <span class="send-dialog-icon"><ha-icon icon="${m.icon}" ${m.kind === "transfer" || m.kind === "prepare" ? 'class="spin-slow"' : ""} data-sd-icon></ha-icon></span>
          <div class="send-dialog-live" aria-live="polite" aria-atomic="true">
            <h2 id="sendDialogTitle" data-sd-title>${esc(m.title)}</h2>
            <p id="sendDialogText" data-sd-text>${esc(m.text)}</p>
          </div>
        </div>
        ${m.kind === "failed" ? "" : `<p class="send-route" data-sd-route>${esc(m.route || "")}</p>`}
        ${bar}
        ${showSteps ? `<ol class="send-steps" aria-label="Kroky odesílání">${steps}</ol>` : ""}
        ${m.kind === "done" && m.autoClose ? `<div class="send-countdown" data-sd-countdown aria-hidden="true"><i style="animation-duration:${SEND_AUTOCLOSE_MS}ms"></i></div><p class="send-closing" data-sd-closing>Okno se za chvilku samo zavře.</p>` : ""}
        ${tech}
        ${busy ? `<p class="send-keeps-going">Odesílání poběží dál i po zavření okna.</p>` : ""}
        <div class="send-dialog-actions">
          ${m.kind === "done" ? "" : `<button type="button" class="studio-btn send-queue-btn" data-send-dialog-queue><ha-icon icon="mdi:format-list-bulleted"></ha-icon>Otevřít frontu</button>`}
          ${m.kind === "failed" ? `<button type="button" class="studio-btn is-primary-soft" data-send-dialog-retry>Zkusit znovu</button>` : ""}
          <button type="button" class="studio-btn ${m.kind === "done" ? "is-primary-soft" : ""}" data-send-dialog-close>Zavřít</button>
        </div>
      </section>
    </div>`;
  },

  _sendDialogBarHtml(m) {
    const valuetext = m.bar === "exact" ? `${m.label}` : "Průběh zatím není znám";
    return `<div class="send-progress is-${m.bar}" role="progressbar" aria-label="Průběh odeslání" aria-valuemin="0" aria-valuemax="100" ${m.bar === "exact" ? `aria-valuenow="${m.pct}"` : ""} aria-valuetext="${this._escape(valuetext)}"><i style="width:${m.bar === "exact" ? m.pct : 100}%"></i></div>
      <div class="send-pmeta"><span data-sd-label>${this._escape(m.label)}</span><span data-sd-eta>${this._escape(m.eta)}</span></div>`;
  },

  _sendDialogStepHtml(label, index, m) {
    const state = index === m.stepCurrent ? "current" : index < m.stepsDone ? "done" : "todo";
    const icon = state === "done" ? "mdi:check-circle" : state === "current" ? "mdi:loading" : "mdi:circle-outline";
    return `<li class="is-${state}" data-sd-step="${index}" ${state === "current" ? 'aria-current="step"' : ""}><ha-icon icon="${icon}"></ha-icon><span>${this._escape(label)}</span></li>`;
  },

  _sendDialogTechText(m) {
    const parts = [];
    if (m.raw) parts.push(`${this._uiLanguage?.() === "en" ? "Error" : "Chyba"}: ${m.raw}`);
    if (m.lines?.length) parts.push("", ...m.lines.slice(-14).map(String));
    else if (m.jobId) parts.push("", this._translateUiValue ? this._translateUiValue("Záznam přenosu se načítá…") : "Záznam přenosu se načítá…");
    return parts.join("\n") || (this._translateUiValue ? this._translateUiValue("Bez dalších podrobností.") : "Bez dalších podrobností.");
  },

  // A failed job has no log in the poll of other tabs (include_logs is off there);
  // fetch it once, for the details only.
  async _sendDialogFetchLog(jobId) {
    if (!jobId || this._sendDialogLog?.id === jobId || !this._hass) return;
    this._sendDialogLog = { id: jobId, lines: [] };
    const token = this._sendDialogToken;
    try {
      const queue = await this._hass.callWS({ type: "dratek_eink/queue/list", include_logs: true });
      const job = (queue?.jobs || []).find((item) => item.id === jobId);
      if (token !== this._sendDialogToken) return;
      this._sendDialogLog = { id: jobId, lines: Array.isArray(job?.log) ? job.log : [] };
    } catch (_error) {
      if (token !== this._sendDialogToken) return;
      this._sendDialogLog = { id: jobId, lines: [] };
    }
    const pre = this.shadowRoot?.querySelector("[data-sd-tech]");
    if (pre) pre.textContent = this._sendDialogTechText(this._sendDialogModel());
  },

  // Called by _loadQueue after every poll, and after a state change by hand.
  _sendDialogLiveUpdate() {
    if (!this._sendDialogOpen) return;
    const root = this.shadowRoot;
    const box = root?.querySelector(".send-dialog");
    if (!box) return;
    const m = this._sendDialogModel();
    if (box.dataset.sendKind !== m.kind) {
      const focused = box.contains(root.activeElement);
      const backdrop = box.parentElement;
      const holder = document.createElement("template");
      holder.innerHTML = this._renderSendDialog();
      const next = holder.content.firstElementChild;
      this._applyUiLanguage?.(next);
      backdrop.replaceWith(next);
      this._bindSendDialog(next, { focused });
      return;
    }
    const tr = (text) => (this._translateUiValue ? this._translateUiValue(text) : text);
    const setText = (selector, text) => {
      const node = box.querySelector(selector);
      if (node && node.textContent !== tr(text)) node.textContent = tr(text);
    };
    setText("[data-sd-title]", m.title);
    setText("[data-sd-text]", m.text);
    setText("[data-sd-route]", m.route || "");
    setText("[data-sd-label]", m.label);
    setText("[data-sd-eta]", m.eta);
    const bar = box.querySelector(".send-progress");
    if (bar) {
      bar.className = `send-progress is-${m.bar}`;
      if (m.bar === "exact") bar.setAttribute("aria-valuenow", String(m.pct)); else bar.removeAttribute("aria-valuenow");
      bar.setAttribute("aria-valuetext", tr(m.bar === "exact" ? m.label : "Průběh zatím není znám"));
      const fill = bar.querySelector("i");
      if (fill) fill.style.width = `${m.bar === "exact" ? m.pct : 100}%`;
    }
    box.querySelectorAll("[data-sd-step]").forEach((item) => {
      const index = Number(item.dataset.sdStep);
      const state = index === m.stepCurrent ? "current" : index < m.stepsDone ? "done" : "todo";
      if (item.className === `is-${state}`) return;
      item.className = `is-${state}`;
      if (state === "current") item.setAttribute("aria-current", "step"); else item.removeAttribute("aria-current");
      item.querySelector("ha-icon")?.setAttribute("icon", state === "done" ? "mdi:check-circle" : state === "current" ? "mdi:loading" : "mdi:circle-outline");
    });
    if (m.kind === "failed") {
      const pre = box.querySelector("[data-sd-tech]");
      const text = this._sendDialogTechText(m);
      if (pre && pre.textContent !== text) pre.textContent = text;
    }
  },

  // After the dialog node exists (render or swap): events, auto-close timer, focus.
  _bindSendDialog(scope, { focused = false } = {}) {
    const box = scope.querySelector(".send-dialog");
    if (!box) return;
    const m = this._sendDialogModel();
    scope.addEventListener("click", (event) => {
      if (event.target === scope) this._sendDialogClose();
    });
    scope.querySelector("[data-send-dialog-close]")?.addEventListener("click", () => this._sendDialogClose());
    scope.querySelector("[data-send-dialog-retry]")?.addEventListener("click", () => this._sendDialogRetry());
    scope.querySelector("[data-send-dialog-queue]")?.addEventListener("click", () => {
      this._sendDialogClose(false);
      this._activeTab = "queue";
      this._render();
      this._paint();
      this._loadQueue?.(true);
    });
    // Someone is interacting with the dialog: leave it open.
    box.addEventListener("focusin", (event) => { if (event.target.closest?.("button,summary")) this._sendDialogPause(); });
    box.addEventListener("pointerdown", () => this._sendDialogPause());
    if (!this._sendDialogKeyHandler) {
      this._sendDialogKeyHandler = (event) => this._sendDialogKey(event);
      window.addEventListener("keydown", this._sendDialogKeyHandler);
    }
    if (m.kind === "failed") this._sendDialogFetchLog(m.jobId);
    this._sendDialogSync(m);
    // Focus: into the dialog when it opens, onto "Zkusit znovu" when it fails.
    const wantRetry = m.kind === "failed" && this._sendDialogFocusedFail !== this._sendDialogToken;
    if (wantRetry) {
      this._sendDialogFocusedFail = this._sendDialogToken;
      box.querySelector("[data-send-dialog-retry]")?.focus({ preventScroll: true });
    } else if (this._sendDialogNeedsFocus || focused || !box.contains(this.shadowRoot.activeElement)) {
      this._sendDialogNeedsFocus = false;
      box.focus({ preventScroll: true });
    }
  },

  // The auto-close timer exists only while the dialog shows a plain success.
  _sendDialogSync(m) {
    if (m.kind === "done" && m.autoClose && !this._sendDialogPaused) {
      if (this._sendDialogTimer) return;
      const token = this._sendDialogToken;
      this._sendDialogTimer = window.setTimeout(() => {
        this._sendDialogTimer = 0;
        if (token !== this._sendDialogToken || !this._sendDialogOpen) return;
        this._sendDialogClose();
      }, SEND_AUTOCLOSE_MS);
    } else {
      this._sendDialogDisarm();
    }
  },

  _sendDialogDisarm() {
    if (this._sendDialogTimer) window.clearTimeout(this._sendDialogTimer);
    this._sendDialogTimer = 0;
  },

  _sendDialogPause() {
    if (this._sendDialogPaused) return;
    const kind = this.shadowRoot?.querySelector(".send-dialog")?.dataset.sendKind;
    if (kind !== "done") return;
    this._sendDialogPaused = true;
    this._sendDialogDisarm();
    const box = this.shadowRoot?.querySelector(".send-dialog");
    box?.querySelector("[data-sd-countdown]")?.remove();
    const closing = box?.querySelector("[data-sd-closing]");
    if (closing) closing.textContent = this._translateUiValue ? this._translateUiValue("Okno zůstane otevřené, dokud ho nezavřete.") : "Okno zůstane otevřené, dokud ho nezavřete.";
  },

  _sendDialogKey(event) {
    const box = this.shadowRoot?.querySelector(".send-dialog");
    if (!this._sendDialogOpen || !box) return;
    if (event.key === "Escape") {
      event.preventDefault();
      this._sendDialogClose();
    } else if (event.key === "Tab") {
      const items = [...box.querySelectorAll("button, summary")];
      const active = this.shadowRoot.activeElement;
      if (!items.length) return;
      if (event.shiftKey && (active === items[0] || active === box || !box.contains(active))) { event.preventDefault(); items[items.length - 1].focus(); }
      else if (!event.shiftKey && (active === items[items.length - 1] || !box.contains(active))) { event.preventDefault(); items[0].focus(); }
    }
  },

  _sendDialogOpenNow() {
    this._sendDialogDisarm();
    this._sendDialogToken = (this._sendDialogToken || 0) + 1;
    this._sendDialogOpen = true;
    this._sendDialogLast = null;
    this._sendDialogPaused = false;
    this._sendDialogNeedsFocus = true;
    this._sendDialogMark();
  },

  _sendDialogRetry() {
    this._sendDialogDisarm();
    this._sendDialogToken = (this._sendDialogToken || 0) + 1;
    this._sendDialogLast = null;
    this._sendDialogPaused = false;
    this._sendDialogMark();
    this._sendDisplayTemplatePreview?.();
    queueMicrotask(() => this._sendDialogLiveUpdate());
  },

  // rerender=false when the caller renders next anyway (navigation, dispose).
  _sendDialogClose(rerender = true) {
    this._sendDialogDisarm();
    this._sendDialogToken = (this._sendDialogToken || 0) + 1;
    this._sendDialogOpen = false;
    this._sendDialogLast = null;
    this._sendDialogKnown = null;
    this._sendDialogLog = null;
    if (this._sendDialogKeyHandler) window.removeEventListener("keydown", this._sendDialogKeyHandler);
    this._sendDialogKeyHandler = null;
    if (rerender) {
      this._render();
      this._paint();
    }
  },

  _bindDisplayDetail() {
    const root = this.shadowRoot;
    root.querySelectorAll("[data-auto-retry]").forEach((button) => button.addEventListener("click", () => {
      button.disabled = true;
      this._autoRetryEnable?.(button.dataset.autoRetry);
    }));
    root.querySelectorAll("[data-detail-tab]").forEach((button) => button.addEventListener("click", () => {
      const next = button.dataset.detailTab;
      if (this._detailTab === next) return;
      this._detailTab = next;
      if (next !== "values") this._detailSettingsTemplateId = "";
      this._render();
      this._paint();
      if (next === "refresh") this._loadAutomations?.(true);
      // keep the tabs themselves in view after the switch, so the new panel starts right under them
      const tabs = this.shadowRoot.querySelector(".detail-tabs");
      if (tabs && tabs.getBoundingClientRect().top < 0) tabs.scrollIntoView({ block: "start" });
    }));
    root.querySelectorAll("[data-color-preview]").forEach((button) => button.addEventListener("click", () => {
      this._colorPreview = button.dataset.colorPreview || null;
      this._colorPreviewFor = String(this._selectedDeviceAddress || "").toUpperCase();
      this._galFocus = `[data-color-preview="${button.dataset.colorPreview || ""}"]`;
      this._render();
      this._paint();
    }));
    root.querySelectorAll("[data-gal-filter]").forEach((button) => button.addEventListener("click", () => {
      this._galFilter = button.dataset.galFilter;
      this._galPop = "";
      this._galFocus = '[data-gal-pop="filter"]';
      this._render();
      this._paint();
    }));
    root.querySelectorAll("[data-template-send]").forEach((button) => button.addEventListener("click", () => {
      if (button.disabled) return;
      this._sendDialogOpenNow();
      // _sendDisplayTemplatePreview (bound separately) flips _templateSending
      // synchronously; render after it so the dialog opens already "sending".
      queueMicrotask(() => {
        this._render();
        this._paint();
      });
    }));
    const sendDialog = root.querySelector("[data-send-dialog-backdrop]");
    if (sendDialog) this._bindSendDialog(sendDialog);
  },
};

export const DETAIL_CSS = `
/* ---- display detail: three steps ---- */
.detail-v2{display:grid;gap:var(--s5);align-content:start}
.detail-head{display:grid;gap:var(--s3)}
.detail-back{justify-self:start;display:inline-flex;align-items:center;gap:var(--s2);min-height:44px;padding:0 var(--s3) 0 var(--s2);border:0;border-radius:var(--r-s);background:transparent;color:var(--primary-ink);font-size:16px;font-weight:700;box-shadow:none}
.detail-back:hover{background:var(--primary-soft)}
.detail-back ha-icon{--mdc-icon-size:24px}
.detail-title{display:flex;align-items:center;flex-wrap:wrap;gap:var(--s3)}
.detail-title h1{margin:0;font-size:30px;line-height:1.2;letter-spacing:-.01em}
.detail-title .display-settings-name-input{min-height:44px;font-size:20px;padding:0 var(--s3);border:1px solid var(--primary);border-radius:var(--r-s);background:var(--surface);color:var(--text)}
.detail-title .display-settings-name-button{display:grid;place-items:center;width:44px;height:44px;min-height:44px;padding:0;border:1px solid transparent;border-radius:50%;background:transparent;color:var(--text-2);box-shadow:none}
.detail-title .display-settings-name-button:hover{background:var(--primary-soft);color:var(--primary-ink)}
.detail-trouble{display:flex;gap:var(--s3);padding:var(--s4);border-radius:var(--r-m);border:1px solid var(--warn);background:var(--warn-soft);color:var(--text)}
.detail-trouble.is-bad{border-color:var(--bad);background:var(--bad-soft)}
.detail-trouble>ha-icon{--mdc-icon-size:28px;flex:none;color:var(--warn)}
.detail-trouble.is-bad>ha-icon{color:var(--bad)}
.detail-trouble strong{display:block;font-size:16px}
.detail-trouble-title{margin:var(--s2) 0 var(--s1);font-weight:700;font-size:14px;color:var(--text-2);text-transform:none}
.detail-trouble ol{margin:0;padding-left:22px;font-size:16px;line-height:1.5}
.detail-grid{display:grid;grid-template-columns:minmax(300px,420px) minmax(0,1fr);gap:var(--s5);align-items:start}
.detail-side{display:grid;gap:var(--s4);position:sticky;top:var(--s4);align-self:start;max-height:calc(100vh - 32px);overflow:auto;scrollbar-width:thin}
.detail-main{display:grid;gap:var(--s5);min-width:0}
.detail-preview-card{padding:var(--s3)!important;gap:var(--s3)!important}
.detail-v2 .display-template-dropzone{min-height:0;border-radius:var(--r-s);background:var(--surface-2)}
.detail-v2 .template-preview-mouse-hint{display:none}
.detail-v2 .display-template-drop-controls{display:flex;justify-content:center;padding:0}
.detail-v2 .display-template-orientation{display:inline-flex;gap:var(--s1);padding:4px;border-radius:var(--r-pill);background:var(--surface-2);border:1px solid var(--line)}
.detail-v2 .display-template-orientation button{white-space:nowrap;display:inline-flex;align-items:center;justify-content:center;gap:6px;width:auto;height:44px;min-width:44px;min-height:44px;padding:0 var(--s4);border:0;border-radius:var(--r-pill);background:transparent;color:var(--text-2);font-size:14px;font-weight:700;box-shadow:none}
.detail-v2 .display-template-orientation button.is-active{background:var(--primary);color:var(--on-primary);box-shadow:none}
.detail-v2 .display-template-orientation button:hover:not(:disabled):not(.is-active){background:var(--primary-soft);color:var(--primary-ink)}
.detail-send-card{display:grid;gap:var(--s3);padding:var(--s4)!important}
.detail-v2 .display-template-send-button{display:flex!important;align-items:center;justify-content:center;gap:var(--s3);width:100%;min-height:56px;padding:0 var(--s5);border:0;border-radius:var(--r-m);background:var(--primary);color:var(--on-primary);font-size:18px;font-weight:700;box-shadow:none;text-align:center}
.detail-v2 .display-template-send-button:hover:not(:disabled){background:var(--primary-hover)}
.detail-v2 .display-template-send-button:disabled{opacity:.5;cursor:not-allowed}
.detail-v2 .display-template-send-button span{display:grid;gap:0;text-align:center}
.detail-v2 .display-template-send-button small{display:none}
.detail-v2 .display-template-send-button strong{font-size:18px;font-weight:700}
.detail-v2 .display-template-send-button ha-icon{--mdc-icon-size:24px}
.detail-send-hint{margin:0;color:var(--text-2);font-size:14px;text-align:center}
.detail-refresh{display:grid;gap:var(--s3)}
.detail-refresh.is-empty{display:flex;gap:var(--s3);align-items:flex-start;color:var(--text-2)}
.detail-refresh.is-empty ha-icon{margin-top:2px;flex:none}
.detail-refresh.is-empty strong{display:block;color:var(--text);font-size:16px}
.detail-refresh.is-empty small{display:block;font-size:14px;line-height:1.4}
.detail-refresh-head{display:flex;align-items:center;gap:var(--s3)}
.detail-refresh-head>ha-icon{color:var(--primary-ink)}
.detail-refresh-head strong{display:block;font-size:16px}
.detail-refresh-head small{display:block;color:var(--text-2);font-size:14px}
.detail-refresh .au-switch{width:52px;height:30px}
.detail-refresh .au-switch::after{width:24px;height:24px;left:3px;top:3px}
.detail-refresh .au-switch.is-on::after{left:25px}
.detail-chips{display:flex;flex-wrap:wrap;gap:var(--s2)}
.detail-chip{min-height:44px;padding:0 var(--s4);border:1px solid var(--line);border-radius:var(--r-pill);background:var(--surface);color:var(--text);font-size:16px;font-weight:700;box-shadow:none}
.detail-chip:hover:not(:disabled){border-color:var(--primary)}
.detail-chip.is-on{border-color:var(--primary);background:var(--primary-soft);color:var(--primary-ink)}
.step-card{display:grid;gap:var(--s4);padding:var(--s5)!important}
.step-card.is-muted{opacity:.8}
.step-head{display:flex;align-items:flex-start;gap:var(--s3)}
.step-head h2{margin:0;font-size:22px;line-height:1.3;text-transform:none;letter-spacing:0;color:var(--text)}
.step-head p{margin:2px 0 0;color:var(--text-2);font-size:16px}
.step-n{display:grid;place-items:center;flex:none;width:36px;height:36px;border-radius:50%;background:var(--primary);color:var(--on-primary);font-size:18px;font-weight:700}
.step-n.is-done{background:var(--ok);color:#fff}
:host([data-dratek-dark="true"]) .step-n.is-done{color:#06240f}
.step-n ha-icon{--mdc-icon-size:24px}
.step-note{margin:0;font-size:16px;color:var(--text-2)}
.step-note.is-warn{color:var(--warn);font-weight:600}
.step-actions{display:flex;flex-wrap:wrap;gap:var(--s2)}
.step-actions .studio-btn{height:48px}
.detail-v2 .display-template-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,230px),1fr));gap:var(--s3)}
/* a gallery card: picture, name, a tick when chosen - everything else is tucked away */
.detail-v2 .display-template-card{position:relative;display:grid;gap:var(--s2);padding:var(--s2)!important;border:2px solid var(--line)!important;border-radius:var(--r-m)!important;background:var(--surface)!important;box-shadow:none!important;cursor:pointer}
.detail-v2 .display-template-card:hover{border-color:var(--primary)!important}
.detail-v2 .display-template-card.is-used{border-color:var(--primary)!important;background:var(--primary-soft)!important}
.detail-v2 .display-template-card.is-used::after{content:"";position:absolute;top:10px;right:10px;width:28px;height:28px;border-radius:50%;background:var(--primary) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath fill='none' stroke='white' stroke-width='3' stroke-linecap='round' stroke-linejoin='round' d='M5 12.5l4.5 4.5L19 7.5'/%3E%3C/svg%3E") center/18px no-repeat;box-shadow:0 0 0 3px var(--surface);z-index:6}
.detail-v2 .display-template-tile-header{padding:var(--s1) var(--s2) 0!important}
.detail-v2 .display-template-kind-icon,.detail-v2 .display-template-tile-identity small,.detail-v2 .display-template-variable-count,.detail-v2 .display-template-gear,.detail-v2 .display-template-tile-meta,.detail-v2 .display-template-settings-shortcut{display:none!important}
.detail-v2 .display-template-card.is-used .display-template-tile-meta{display:none!important}
.detail-v2 .display-template-tile-identity strong{font-size:16px;font-weight:700;white-space:normal}
.detail-v2 .display-template-tile-actions{padding:0 var(--s1) var(--s1)!important}
.detail-v2 .display-template-card:not(.is-used) .display-template-tile-actions{display:none}
.detail-v2 .display-template-card.is-used .display-template-card-action{min-height:40px;font-size:14px}
.detail-v2 .display-template-card.display-template-blank-card .display-template-tile-actions{display:block}
.detail-v2 .template-unconfigured-warning{display:none}
.detail-v2 .display-template-tile-preview{border-radius:var(--r-s);overflow:hidden}
.detail-v2 .display-template-delete-btn{display:grid}
/* undo the old two-pane geometry: the page scrolls, only .detail-side sticks */
.detail-v2 .display-template-drop-panel{position:static!important;height:auto!important;max-height:none!important;display:grid!important;grid-template-rows:none!important;gap:var(--s3)!important;padding:var(--s3)!important;overflow:hidden!important;background:var(--surface)!important}
.detail-v2 .display-template-dropzone{height:auto!important;min-height:0!important}
.detail-v2 .display-template-dropzone .template-physical-preview{height:auto!important;padding:var(--s2)!important}
.detail-v2 .display-template-dropzone .template-physical-preview .device-preview-fit,.detail-v2 .display-template-dropzone .device-preview-fit{height:auto!important;max-height:none!important;display:grid;place-items:center}
.detail-v2 .display-template-dropzone>.device-preview-wrap{width:100%!important}
.detail-v2 .display-template-library .display-template-card{min-height:0!important;grid-template-rows:auto auto auto!important;align-content:start!important;padding:var(--s2)!important;gap:var(--s2)!important;overflow:hidden}
.detail-v2 .display-template-library .display-template-card.is-on-display,.detail-v2 .display-template-library .display-template-card.is-user-created{background:var(--surface)!important;box-shadow:none!important}
.detail-v2 .display-template-library .display-template-card.is-used,.detail-v2 .display-template-library .display-template-card.is-used.is-on-display{border-color:var(--primary)!important;background:var(--primary-soft)!important}
.detail-v2 .display-template-tile-header{display:block!important;padding:var(--s1) var(--s2) 0!important}
.detail-v2 .display-template-tile-identity{display:block;min-width:0;padding-right:36px}
.detail-v2 .display-template-tile-identity strong{display:block;font-size:16px;font-weight:700;white-space:normal;overflow:visible;text-overflow:clip;line-height:1.3}
.detail-v2 .display-template-tile-preview{min-height:0!important;padding:var(--s2)!important;background:var(--surface-2)!important}
.detail-v2 .display-template-tile-preview.is-landscape{min-height:0!important}
.detail-v2 .display-template-library .display-template-preview{min-height:0!important;border:1px solid var(--line)!important}
.detail-v2 .display-template-tile-preview.is-landscape .display-template-preview{width:100%!important;height:auto!important;max-width:100%}
.detail-v2 .display-template-tile-preview.is-portrait .display-template-preview{width:auto!important;height:210px!important;max-width:100%}
.detail-v2 .display-template-library .display-template-card-action{border-color:var(--primary)!important;background:var(--primary)!important;color:var(--on-primary)!important}
.detail-v2 .display-template-delete-btn{display:grid}
/* ---- tabs: look / values / refresh ---- */
.detail-tabs{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:var(--s2);position:sticky;top:calc(var(--dratek-sticky-top,0px) + var(--s2));z-index:8;padding:var(--s2);border:1px solid var(--line);border-radius:var(--r-m);background:var(--surface);box-shadow:var(--shadow-1)}
.detail-tab{display:flex;align-items:center;gap:var(--s3);min-height:56px;padding:var(--s2) var(--s3);border:2px solid transparent;border-radius:var(--r-s);background:transparent;color:var(--text);text-align:left;box-shadow:none;min-width:0}
.detail-tab:hover{background:var(--primary-soft)}
.detail-tab.is-on{border-color:var(--primary);background:var(--primary-soft);color:var(--primary-ink)}
.detail-tab-n{display:grid;place-items:center;flex:none;width:30px;height:30px;border-radius:50%;background:var(--surface-2);border:1px solid var(--line);font-size:15px;font-weight:700}
.detail-tab.is-on .detail-tab-n{background:var(--primary);border-color:var(--primary);color:var(--on-primary)}
.detail-tab-copy{display:grid;gap:2px;min-width:0}
.detail-tab-copy strong{display:flex;align-items:center;gap:6px;font-size:16px}
.detail-tab-copy strong ha-icon{--mdc-icon-size:20px}
.detail-tab-copy small{font-size:14px;color:var(--text-2);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.detail-tab-copy small.is-partial,.detail-tab-copy small.is-empty{color:var(--warn);font-weight:700}
.detail-tab-copy small.is-ready{color:var(--ok);font-weight:700}
:host([data-dratek-dark="true"]) .detail-tab-copy small.is-ready{color:var(--ok)}
.detail-values-body{display:grid;gap:var(--s3)}
/* the page already scrolls: no second{max-height:none;overflow:visible}
/* icon and plate pickers: the old dialog sizes (7 to 11 px) are far too small on a page */
.detail-values-body .template-icon-current strong{font-size:15px}
.detail-values-body .template-icon-current small{font-size:13px}
.detail-values-body .template-plate-choice{min-height:64px}
.detail-values-body .template-plate-choice span{font-size:13px}
.detail-values-body .template-plate-help{font-size:13px}
.detail-values-body .template-picker-help,.detail-values-body .template-literal-setting span{font-size:14px!important;line-height:1.4}
.detail-link{justify-self:start;display:inline-flex;align-items:center;gap:var(--s2);min-height:44px;padding:0 var(--s3);border:0;border-radius:var(--r-s);background:transparent;color:var(--primary-ink);font-size:14px;font-weight:700;box-shadow:none}
.detail-link:hover{background:var(--primary-soft)}
.detail-refresh-panel .au-options{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,200px),1fr));gap:var(--s2)}
.detail-refresh-controls{display:grid;gap:var(--s3)}
.detail-refresh-hist{display:grid;gap:var(--s2)}
:host([data-w~="m760"]) .detail-tab{flex-direction:column;align-items:flex-start;gap:2px;min-height:60px;padding:var(--s2)}
:host([data-w~="m760"]) .detail-tab-n{display:none}
:host([data-w~="m760"]) .detail-tab-copy strong ha-icon{display:none}
:host([data-w~="m760"]) .detail-tab-copy strong{font-size:15px}
:host([data-w~="m760"]) .detail-tab-copy small{font-size:13px;max-width:100%;white-space:normal;line-height:1.25}
/* ---- advanced ---- */
.detail-advanced{padding:0!important;overflow:hidden}
.detail-advanced>summary{display:flex;align-items:center;gap:var(--s3);min-height:64px;padding:var(--s3) var(--s5);cursor:pointer;list-style:none}
.detail-advanced>summary::-webkit-details-marker{display:none}
.detail-advanced>summary>ha-icon:first-child{color:var(--primary-ink)}
.detail-advanced>summary span{display:grid;flex:1;min-width:0}
.detail-advanced>summary strong{font-size:16px}
.detail-advanced>summary small{color:var(--text-2);font-size:14px}
.detail-advanced[open] .detail-advanced-chevron{transform:rotate(180deg)}
.detail-advanced-body{display:grid;gap:var(--s4);padding:0 var(--s5) var(--s5)}
.detail-facts{grid-template-columns:repeat(auto-fill,minmax(180px,1fr))}
.detail-facts small{font-size:13px}
.detail-facts strong{font-size:14px;white-space:normal;overflow-wrap:anywhere}
.detail-facts code{font-family:ui-monospace,Consolas,monospace;font-size:13px}
.detail-advanced-actions{display:flex;flex-wrap:wrap;gap:var(--s2)}
.detail-advanced .dd-settings{grid-template-columns:minmax(0,1fr)}
/* ---- send dialog ---- */
.send-dialog-backdrop{position:fixed;inset:0;z-index:610;display:grid;place-items:center;padding:var(--s4);background:rgba(8,20,22,.55)}
.send-dialog{display:grid;gap:var(--s3);width:min(480px,100%);max-height:calc(100vh - 2 * var(--s4));overflow:auto;padding:var(--s5);border-radius:var(--r-l);background:var(--surface);color:var(--text);box-shadow:var(--shadow-3);outline:none}
.send-dialog-head{display:flex;align-items:center;gap:var(--s3)}
.send-dialog-live{min-width:0}
.send-dialog h2{margin:0;font-size:22px;text-transform:none;letter-spacing:0;color:var(--text);overflow-wrap:anywhere}
.send-dialog p{margin:4px 0 0;font-size:16px;color:var(--text-2)}
.send-dialog p.send-route,.send-dialog p.send-closing{margin:0;font-size:14px}
.send-dialog-icon{flex:none;display:grid;place-items:center;width:56px;height:56px;border-radius:50%;background:var(--primary-soft);color:var(--primary-ink)}
.send-dialog.is-ok .send-dialog-icon{background:var(--ok-soft);color:var(--ok)}
.send-dialog.is-bad .send-dialog-icon{background:var(--bad-soft);color:var(--bad)}
.send-dialog.is-warn .send-dialog-icon{background:var(--warn-soft);color:var(--warn)}
.send-dialog-icon ha-icon{--mdc-icon-size:32px}
.send-progress{position:relative;width:100%;height:12px;border-radius:var(--r-pill);background:var(--surface-2);border:1px solid var(--line);overflow:hidden}
.send-progress i{display:block;height:100%;border-radius:var(--r-pill);background:var(--primary)}
.send-progress.is-exact i{transition:width .6s ease}
.send-progress.is-indeterminate i{width:38% !important;animation:send-slide 1.5s ease-in-out infinite}
@keyframes send-slide{0%{transform:translateX(-100%)}100%{transform:translateX(270%)}}
.send-pmeta{display:flex;justify-content:space-between;gap:var(--s3);min-height:20px;margin-top:calc(-1 * var(--s2));font-size:14px;color:var(--text-2)}
.send-steps{list-style:none;margin:0;padding:0;display:grid;gap:2px}
.send-steps li{display:flex;align-items:center;gap:var(--s2);min-height:30px;font-size:16px;color:var(--text-2)}
.send-steps li ha-icon{--mdc-icon-size:24px;flex:none}
.send-steps li.is-done{color:var(--text)}
.send-steps li.is-done ha-icon{color:var(--ok)}
.send-steps li.is-current{color:var(--text);font-weight:700}
.send-steps li.is-current ha-icon{color:var(--primary-ink);animation:detail-spin 1.6s linear infinite}
.send-countdown{height:4px;border-radius:var(--r-pill);background:var(--ok-soft);overflow:hidden}
.send-countdown i{display:block;height:100%;background:var(--ok);transform-origin:left center;animation:send-countdown linear forwards}
@keyframes send-countdown{from{transform:scaleX(1)}to{transform:scaleX(0)}}
.send-tech summary{display:flex;align-items:center;min-height:44px;cursor:pointer;color:var(--primary-ink);font-size:16px;font-weight:700}
.send-tech pre{margin:0;max-height:180px;overflow:auto;padding:var(--s2);border-radius:var(--r-s);border:1px solid var(--line);background:var(--surface-2);color:var(--text);font:13px/1.45 ui-monospace,Consolas,monospace;white-space:pre-wrap;overflow-wrap:anywhere}
.send-dialog-actions{display:flex;flex-wrap:nowrap;justify-content:flex-end;align-items:stretch;gap:var(--s2)}
.send-dialog-actions .studio-btn{flex:0 1 auto;display:inline-flex;align-items:center;justify-content:center;gap:var(--s2);min-height:48px;height:auto;padding:0 var(--s4);font-size:16px;white-space:nowrap}
.send-keeps-going{margin:0;font-size:14px;color:var(--text-2)}
@media (max-width:600px){
.send-dialog-backdrop{align-items:end;padding:0}
.send-dialog{width:100%;max-height:92vh;padding:var(--s4) var(--s4) calc(var(--s4) + env(safe-area-inset-bottom,0px));border-radius:var(--r-l) var(--r-l) 0 0}
.send-dialog-actions{flex-direction:column}
.send-dialog-actions .studio-btn{width:100%}
.send-dialog-actions .is-primary-soft{order:-1}
.send-dialog-actions .send-queue-btn{order:1}
}
@media (prefers-reduced-motion:reduce){
.send-progress.is-indeterminate i{animation:none;width:100% !important;opacity:.45}
.send-progress.is-exact i{transition:none}
.send-countdown{display:none}
}
.spin-slow{animation:detail-spin 1.6s linear infinite}
@keyframes detail-spin{to{transform:rotate(360deg)}}
@media (prefers-reduced-motion:reduce){.spin-slow,.send-steps li.is-current ha-icon{animation:none}}
/* ---- narrow screens: one column, the send button stays in view above the bottom bar ---- */
:host([data-w~="m1000"]) .detail-grid{grid-template-columns:minmax(0,1fr)}
:host([data-w~="m1000"]) .detail-side{position:static;max-height:none;overflow:visible}
/* tablet: preview left, send + refresh right, so the tabs start high on the page */
:host([data-w~="m1000"]):not([data-w~="m760"]) .detail-side{grid-template-columns:minmax(0,1fr) minmax(0,1fr);align-items:start}
:host([data-w~="m1000"]) .detail-side .display-template-dropzone{max-width:460px;margin-inline:auto}
:host([data-w~="m760"]) .detail-side .detail-send-card .detail-refresh,:host([data-w~="m760"]) .detail-side .detail-send-hint{display:none}
:host([data-w~="m760"]) .detail-side .detail-send-card{padding:0!important;border:0!important;background:transparent!important;box-shadow:none!important}

:host([data-w~="m760"]) .detail-v2{padding-bottom:150px}
:host([data-w~="m760"]) .detail-title h1{font-size:26px}
:host([data-w~="m760"]) .detail-sendbar{position:fixed;left:var(--dratek-left,0px);width:var(--dratek-w,100%);box-sizing:border-box;bottom:calc(66px + env(safe-area-inset-bottom,0px));z-index:65;display:flex;padding:var(--s3) var(--s4);background:var(--surface);border-top:1px solid var(--line);box-shadow:0 -6px 20px rgba(10,40,45,.1)}
:host([data-w~="m760"]) .detail-sendbar .display-template-send-button{flex:1}
:host([data-w~="m760"]) .step-card{padding:var(--s4)!important}

`;
