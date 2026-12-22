// Editor šablon: widgety (galerie, generovaný formulář, motivy, průvodce). Navazuje na panel-widgets.mixin.js.
// Formulář se nikdy nepíše ručně: vzniká ze `slots` a `props` specifikace widgetu (widgets/<id>.json).
import { widgetSpec, widgetList, widgetGroups, widgetIcons } from "../widgets/registry.js?v=w3";
import { e3esc } from "./panel-editor-v3.mixin.js?v=e3-3";

const SECTIONS = ["data", "look", "limits", "layout", "advanced"];
const SECTION_TITLES = { data: "Data", look: "Vzhled", limits: "Prahy a barvy", layout: "Rozvržení", advanced: "Pokročilé" };
// Inkousty jednotlivých palet displejů: barvy, které jde widgetu nastavit.
const PALETTE_INKS = { bw: ["black", "white"], bwr: ["black", "white", "red"], bwry: ["black", "white", "red", "yellow"], color: ["black", "white", "red", "yellow", "green", "blue"], coloro: ["black", "white", "red", "yellow", "green", "blue", "orange"] };
const INK_HEX = { black: "#111111", white: "#ffffff", red: "#e31b1b", yellow: "#f4c400", green: "#1a8f3c", blue: "#1c4fa0", orange: "#f07800" };
const INK_TITLES = { auto: { cs: "Automaticky", en: "Automatic" }, black: { cs: "Černá", en: "Black" }, white: { cs: "Bílá", en: "White" }, red: { cs: "Červená", en: "Red" }, yellow: { cs: "Žlutá", en: "Yellow" }, green: { cs: "Zelená", en: "Green" }, blue: { cs: "Modrá", en: "Blue" }, orange: { cs: "Oranžová", en: "Orange" } };
const THEMES = [["simple", "Jednoduchý"], ["contrast", "Kontrastní"], ["bold", "Výrazný"], ["dark", "Tmavý"]];
const strip = (value) => String(value || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const E3W_RANGE_KEYS = new Set(["min", "max", "max2", "max3", "sig_min", "sig_max", "warn", "bad", "tone", "thr", "ymin", "ymax", "band1", "band2", "capacity", "cap_unit", "vmin", "vmax", "alert", "goal", "by_pos", "good"]);
const E3W_COLOR_LABELS = {
  c_text: { cs: "Text a čísla", en: "Text and numbers" }, c_accent: { cs: "Ikony a zvýraznění", en: "Icons and highlights" },
  c_main: { cs: "Ukazatel", en: "Indicator" }, c_value: { cs: "Hodnota", en: "Value" }, c_label: { cs: "Popisky", en: "Labels" }, c_track: { cs: "Prázdná dráha", en: "Empty track" },
  c_ok: { cs: "Stav „v pořádku“", en: "OK state" }, c_warn: { cs: "Výstraha", en: "Warning" }, c_bad: { cs: "Problém", en: "Problem" }, c_bg: { cs: "Podklad", en: "Background" },
};
// Česká klíčová slova pro hledání ikon (názvy MDI jsou anglické).
const E3W_ICON_WORD_PARTS = { thermometer: "teploměr teplota", water: "voda vlhkost", home: "dům domov", lightbulb: "žárovka světlo", flash: "blesk elektřina energie", lightning: "blesk bouřka", fire: "oheň plamen topení", radiator: "topení radiátor", door: "dveře", window: "okno", lock: "zámek", shield: "alarm zabezpečení štít", weather: "počasí", sunny: "slunce jasno", cloudy: "mraky zataženo", rainy: "déšť", snowy: "sníh", fog: "mlha", windy: "vítr", night: "noc měsíc", battery: "baterie", wifi: "wifi signál", signal: "signál", clock: "hodiny čas", timer: "časovač minutka", calendar: "kalendář datum", cake: "narozeniny dort", bell: "zvonek upozornění", check: "fajfka hotovo ok", alert: "výstraha pozor", close: "křížek zavřít", power: "vypínač zapnout", plug: "zásuvka", car: "auto", bus: "autobus", train: "vlak", tram: "tramvaj", bike: "kolo", bicycle: "kolo", walk: "chůze", washing: "pračka praní", dishwasher: "myčka", fridge: "lednice", coffee: "káva", food: "jídlo", sofa: "gauč obývák", bed: "postel ložnice", shower: "sprcha koupelna", pool: "bazén", garage: "garáž", leaf: "list příroda", tree: "strom", flower: "květina", sprinkler: "zálivka zavlažování", trash: "odpad popelnice", recycle: "recyklace třídění", truck: "doprava zásilka", package: "balík", cart: "nákup košík", shopping: "nákup", heart: "srdce", account: "osoba člověk", motion: "pohyb čidlo", smoke: "kouř", gauge: "ukazatel budík", chart: "graf", speaker: "reproduktor hudba", music: "hudba", camera: "kamera", eye: "oko", server: "server", router: "router síť", percent: "procenta", cash: "peníze cena", currency: "měna cena", solar: "solár fotovoltaika", fan: "ventilátor", vacuum: "vysavač", thermostat: "termostat", key: "klíč", information: "informace", help: "otazník", sleep: "spánek", tea: "čaj", beer: "pivo", gift: "dárek", star: "hvězda" };
const E3W_ICON_WORDS = {};
const iconWords = (name) => name.split("-").map((part) => E3W_ICON_WORD_PARTS[part] || "").join(" ");
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export const editorWidgetsMixin = {
  _e3wLang() { return this._uiLanguage?.() === "en" ? "en" : "cs"; },
  _e3wL(value) { if (value && typeof value === "object") return value[this._e3wLang()] || value.cs || ""; return String(value ?? ""); },
  _e3wT(text) { return this._e3Tr ? this._e3Tr(text) : text; },

  // Doporučená velikost widgetu na aktuálním plátně v procentech (vejde se do plátna).
  _e3wPreset(spec) {
    const { shape } = this._e3Ref();
    const rec = spec.rec || [148, 64];
    let w = Math.min(rec[0], Math.round(shape.width * 0.92));
    let h = Math.min(rec[1], Math.round(shape.height * 0.92));
    const min = spec.min || [48, 32];
    w = Math.max(Math.min(min[0], shape.width), w); h = Math.max(Math.min(min[1], shape.height), h);
    return { widget: spec.id, props: {}, bindings: {}, w: Math.round((w / shape.width) * 1000) / 10, h: Math.round((h / shape.height) * 1000) / 10, label: this._e3wL(spec.title) };
  },

  _e3wTileHtml(spec) {
    const preset = this._e3wPreset(spec);
    const { shape } = this._e3Ref();
    const pw = Math.round((preset.w * shape.width) / 100), ph = Math.round((preset.h * shape.height) / 100);
    const svg = this._widgetSvg({ widget: spec.id, props: {}, bindings: {} }, pw, ph, { preview: true });
    const title = this._e3wL(spec.title), desc = this._e3wL(spec.desc);
    return `<button type="button" class="e3w-tile" draggable="true" data-template-editor-tool="widget" data-template-editor-icon="" data-template-editor-preset="${e3esc(JSON.stringify(preset))}" data-e3-after="widget" data-e3-label="${e3esc(`${title} ${desc} ${spec.id}`)}" title="${e3esc(title)}">
      <span class="e3w-prev">${svg}</span><span class="e3w-name">${e3esc(title)}</span><small>${e3esc(desc)}</small></button>`;
  },

  // Obsah kategorie „Widgety“ v nabídce Přidat: seskupené dlaždice se živým náhledem.
  _e3wGalleryHtml() {
    const list = this._widgetList();
    if (!list.length) return `<p class="e3-empty-note">${e3esc(this._e3wT("Načítám widgety…"))}</p>`;
    const groups = widgetGroups();
    const html = groups.map((g) => {
      const items = list.filter((s) => s.group === g.id);
      if (!items.length) return "";
      return `<div class="e3-group-title e3w-g">${e3esc(this._e3wL(g.title))}</div><div class="e3w-tiles">${items.map((s) => this._e3wTileHtml(s)).join("")}</div>`;
    }).join("");
    return `<p class="e3-empty-note">${e3esc(this._e3wT("Hotové widgety se přizpůsobí velikosti a barvám displeje. Klepněte nebo přetáhněte na plátno, pak vyberte entitu."))}</p>${html}`;
  },

  // ----------------------------------------------------------- formulář ---
  _e3wSuggest(slotSpec, item, slotKey) {
    const states = this._hass?.states || {};
    const domains = slotSpec.domains || [];
    const chosen = new Set(Object.values(item.bindings || {}).map((c) => c?.entityId));
    const out = [];
    for (const [id, st] of Object.entries(states)) {
      const domain = id.split(".")[0];
      if (domains.length && !domains.includes(domain)) continue;
      if (slotSpec.device_class && st.attributes?.device_class !== slotSpec.device_class) continue;
      if (slotSpec.type === "number" && !Number.isFinite(parseFloat(st.state))) continue;
      if (chosen.has(id)) continue;
      out.push([String(st.attributes?.friendly_name || id), id]);
    }
    out.sort((a, b) => a[0].localeCompare(b[0], "cs"));
    return out.slice(0, 5);
  },

  _e3wIconSvg(name, cls = "") {
    const d = widgetIcons()[name];
    return d ? `<svg viewBox="0 0 24 24" class="${cls}" aria-hidden="true"><path d="${d}"/></svg>` : "";
  },

  _e3wField(label, inner) { return `<div class="e3-field e3w-field"><span class="e3-flabel">${e3esc(label)}</span>${inner}</div>`; },

  _e3wPropField(spec, key, def, item) {
    const props = item.props || {};
    const value = props[key] ?? def.default;
    const label = this._e3wL(def.label) || key;
    const attr = `data-e3w-prop="${e3esc(key)}"`;
    switch (def.type) {
      case "bool": return `<label class="e3w-check"><input type="checkbox" ${attr} ${value ? "checked" : ""}><span>${e3esc(label)}</span></label>`;
      case "select": return this._e3wField(label, `<select ${attr}>${(def.options || []).map(([v, l]) => `<option value="${e3esc(v)}" ${String(value) === String(v) ? "selected" : ""}>${e3esc(this._e3wL(l))}</option>`).join("")}</select>`);
      case "number": case "int": return this._e3wField(label, `<input type="number" inputmode="decimal" ${attr} data-kind="${def.type}" value="${e3esc(value)}" ${"min" in def ? `min="${def.min}"` : ""} ${"max" in def ? `max="${def.max}"` : ""} step="${def.type === "int" ? 1 : "any"}">`);
      case "onum": return this._e3wField(label, `<input type="number" inputmode="decimal" ${attr} data-kind="onum" value="${e3esc(value ?? "")}" step="any" placeholder="${e3esc(this._e3wL({ cs: "automaticky", en: "automatic" }))}">`);
      case "color": return this._e3wField(label, this._e3wSwatches(key, value || "auto"));
      case "icon": return this._e3wField(label, `<details class="e3w-icons"><summary>${this._e3wIconSvg(value)}<span>${e3esc(value)}</span></summary><div class="e3w-icongrid">${Object.keys(widgetIcons()).map((n) => `<button type="button" class="${n === value ? "is-on" : ""}" data-e3w-icon="${e3esc(key)}|${e3esc(n)}" title="${e3esc(n)}">${this._e3wIconSvg(n)}</button>`).join("")}</div></details>`);
      default: return this._e3wField(label, `<input type="text" ${attr} value="${e3esc(value)}" ${def.type === "date" ? 'placeholder="RRRR-MM-DD" inputmode="numeric"' : ""}>`);
    }
  },

  // Nabídka barev: „Automaticky“ a jen inkousty, které umí paleta displeje.
  _e3wSwatches(key, value) {
    const inks = ["auto", ...(PALETTE_INKS[this._widgetPalette?.() || "bwr"] || PALETTE_INKS.bwr)];
    // uložená barva, kterou paleta neumí, zůstává vidět (na displeji se nahradí nejbližší)
    if (value !== "auto" && !inks.includes(value) && INK_HEX[value]) inks.push(value);
    return `<div class="e3w-colors" role="group">${inks.map((name) => {
      const title = this._e3wL(INK_TITLES[name]);
      return `<button type="button" class="${name === value ? "is-on" : ""} ${name === "auto" ? "is-auto" : ""}" data-e3w-color="${e3esc(key)}|${name}" title="${e3esc(title)}" aria-label="${e3esc(title)}" aria-pressed="${name === value}">${name === "auto" ? "<span>A</span>" : `<span style="--c:${INK_HEX[name]}"></span>`}</button>`;
    }).join("")}</div>`;
  },

  // Pevná hodnota místo entity (číslo, řada hodnot nebo zapnuto/vypnuto).
  _e3wFixedHtml(key, slotSpec, cfg) {
    if (!["number", "any", "series", "bool"].includes(slotSpec.type) || slotSpec.link || cfg.entityId) return "";
    const attr = (field) => `data-e3w-slotf="${e3esc(key)}|${field}"`;
    let input;
    if (slotSpec.type === "series") {
      input = `<input type="text" ${attr("values")} value="${e3esc(Array.isArray(cfg.values) ? cfg.values.join(", ") : cfg.values ?? "")}" placeholder="12, 15, 14, 18" inputmode="decimal">`;
    } else if (slotSpec.type === "bool") {
      input = `<select ${attr("value")}>${[["", this._e3wL({ cs: "ukázka", en: "sample" })], ["on", this._e3wL({ cs: "Zapnuto", en: "On" })], ["off", this._e3wL({ cs: "Vypnuto", en: "Off" })]].map(([v, l]) => `<option value="${v}" ${String(cfg.value ?? "") === v ? "selected" : ""}>${e3esc(l)}</option>`).join("")}</select>`;
    } else {
      input = `<input type="text" ${attr("value")} value="${e3esc(cfg.value ?? "")}" placeholder="${e3esc(String(slotSpec.sample ?? ""))}" inputmode="decimal">`;
    }
    const fixed = (cfg.values ?? "") !== "" || (cfg.value ?? "") !== "";
    const units = fixed && slotSpec.type !== "bool" ? `<label class="e3w-fixunit">${e3esc(this._e3wT("Jednotka"))}<input type="text" ${attr("unit")} value="${e3esc(cfg.unit || "")}" placeholder="${e3esc(slotSpec.unit || "")}"></label>` : "";
    return `<details class="e3-sec-mini" ${fixed ? "open" : ""}><summary>${e3esc(this._e3wL(slotSpec.type === "series" ? { cs: "Nebo zadat vlastní hodnoty", en: "Or type your own values" } : { cs: "Nebo zadat pevnou hodnotu", en: "Or type a fixed value" }))}</summary>${input}${units}</details>`;
  },

  _e3wVisible(def, item, spec) {
    if (!def.when) return true;
    const [name, op, expected] = def.when;
    const current = (item.props || {})[name] ?? spec.props?.[name]?.default;
    if (expected === null) { const empty = current === null || current === undefined || current === ""; return op === "!=" ? !empty : empty; }
    return op === "!=" ? String(current) !== String(expected) : String(current) === String(expected);
  },

  _e3wSlotHtml(spec, key, slotSpec, item) {
    const cfg = (item.bindings || {})[key] || {};
    const label = this._e3wL(slotSpec.label);
    if (slotSpec.link) {
      const parent = (item.bindings || {})[slotSpec.link]?.entityId;
      return parent ? "" : `<p class="e3w-linked">${e3esc(label)}: ${e3esc(this._e3wT("přebírá se z hlavní entity"))}</p>`;
    }
    if (slotSpec.input === "stop") {
      const current = String(cfg.entityId || "").replace(/^transit:/, "");
      const configured = String(this._displayTemplateConfig?.transit_stop_id || "").trim();
      return this._e3wField(label, `<input type="text" data-e3w-stop="${e3esc(key)}" value="${e3esc(current)}" placeholder="${e3esc(this._e3wT("ID zastávky"))}">`
        + (configured && configured !== current ? `<div class="e3w-sug"><button type="button" class="e3w-chip" data-e3w-pick="${e3esc(key)}|transit:${e3esc(configured)}" title="${e3esc(configured)}"><span>${e3esc(this._e3wT("Zastávka z nastavení šablony Odjezdy"))}</span></button></div>` : "")
        + `<p class="e3-empty-note">${e3esc(this._e3wT("ID zastávky najdete v nastavení šablony Odjezdy (vyhledávání podle jména)."))}</p>`);
    }
    const sug = cfg.entityId ? [] : this._e3wSuggest(slotSpec, item, key);
    const fixed = this._e3wFixedHtml(key, slotSpec, cfg);
    return this._e3wField(label, `<ha-selector data-e3w-entity="${e3esc(key)}"></ha-selector>`
      + (sug.length ? `<div class="e3w-sug">${sug.map(([name, id]) => `<button type="button" class="e3w-chip" data-e3w-pick="${e3esc(key)}|${e3esc(id)}" title="${e3esc(id)}"><span>${e3esc(name)}</span></button>`).join("")}</div>` : "")
      + (cfg.entityId ? `<div class="e3w-sug"><button type="button" class="e3w-chip" data-e3w-pick="${e3esc(key)}|">${e3esc(this._e3wT("Odpojit (ukázková data)"))}</button></div>` : "")) + fixed;
  },

  // Technické volby napojené entity: desetinná místa, násobek, atribut.
  _e3wFormatHtml(key, slotSpec, item) {
    const cfg = (item.bindings || {})[key] || {};
    const fmt = cfg.entityId && !slotSpec.link && ["number", "any"].includes(slotSpec.type) ? `<details class="e3-sec-mini"><summary>${e3esc(this._e3wT("Formát čísla a atribut"))}</summary><div class="e3w-fmt">
        <label>${e3esc(this._e3wT("Desetinná místa"))}<select data-e3w-slotf="${key}|decimals">${[["", "auto"], ["0", "0"], ["1", "1"], ["2", "2"], ["3", "3"]].map(([v, l]) => `<option value="${v}" ${String(cfg.decimals ?? "") === v ? "selected" : ""}>${l}</option>`).join("")}</select></label>
        <label>${e3esc(this._e3wT("Násobek"))}<select data-e3w-slotf="${key}|mult">${[["", "×1"], ["0.001", "× 0,001 (W → kW)"], ["1000", "× 1000 (kW → W)"], ["0.1", "× 0,1"], ["10", "× 10"]].map(([v, l]) => `<option value="${v}" ${String(cfg.mult ?? "") === v ? "selected" : ""}>${l}</option>`).join("")}</select></label>
      </div>${this._e3wField(this._e3wT("Atribut (nepovinné)"), `<input type="text" data-e3w-slotf="${key}|attribute" value="${e3esc(cfg.attribute || "")}" placeholder="temperature">`)}</details>` : "";
    return fmt ? `<p class="e3-flabel">${e3esc(this._e3wL(slotSpec.label))}</p>${fmt}` : "";
  },

  _e3wThemesHtml(spec, item) {
    const current = (item.props || {}).theme || "simple";
    return `<div class="e3w-themes" role="group" aria-label="${e3esc(this._e3wT("Styl widgetu"))}">${THEMES.map(([id, name]) => {
      const svg = this._widgetSvg({ widget: spec.id, props: { ...(item.props || {}), theme: id }, bindings: {} }, 96, 48, { preview: true });
      return `<button type="button" class="e3w-theme ${current === id ? "is-on" : ""}" data-e3w-theme="${id}" aria-pressed="${current === id}"><span class="e3w-prev">${svg}</span>${e3esc(this._e3wT(name))}</button>`;
    }).join("")}</div>`;
  },

  // --------------------------------------------- pravý panel widgetu ---
  // Pořadí od nejdůležitějšího: odkud se berou data, texty, ikony, barvy, vzhled; technické věci naposled.
  // Poloha a rozměry se neupravují čísly - prvek se posouvá a zvětšuje na plátně.
  // Všechny viditelné texty patří do sekce „Texty“; výjimkou je obsah QR kódu, ten je zdrojem dat.
  _e3wGroup(key, def, spec) {
    if (def.type === "color") return "colors";
    if (def.type === "icon" || key === "show_icon") return "icons";
    if (key === "show_label" || key === "show_value" || (def.type === "text" && spec?.id !== "qr_code") || (def.type === "date" && def.section !== "data")) return "texts";
    if (def.section === "advanced") return "advanced";
    if (def.section === "limits" || E3W_RANGE_KEYS.has(key)) return "limits";
    if (def.section === "data") return "content";
    return "look";
  },

  // Volba z mála možností jako řada tlačítek, jinak rozbalovací seznam; ano/ne jako přepínač.
  _e3wChoice(spec, key, def, item) {
    if (def.type === "select") {
      const value = String((item.props || {})[key] ?? def.default);
      const options = (def.options || []).map(([v, l]) => [String(v), this._e3wL(l)]);
      if (options.length <= 5 && options.every(([, l]) => l.length <= 18)) {
        return this._e3wField(this._e3wL(def.label) || key, `<div class="e3w-seg" role="group">${options.map(([v, l]) => `<button type="button" class="${v === value ? "is-on" : ""}" data-e3w-set="${e3esc(key)}|${e3esc(v)}" aria-pressed="${v === value}">${e3esc(l)}</button>`).join("")}</div>`);
      }
    }
    return this._e3wPropField(spec, key, def, item);
  },

  _e3wTextInput(attr, value, placeholder, label) {
    return this._e3wField(label, `<input type="text" ${attr} value="${e3esc(value ?? "")}" placeholder="${e3esc(placeholder ?? "")}">`);
  },

  // Texty: popisek, vlastní popisky řad a jednotky, všechny pevné texty widgetu (prázdné = výchozí).
  _e3wTextsHtml(spec, item, props) {
    const L = (cs, en) => this._e3wL({ cs, en });
    const values = item.props || {};
    const used = (this._e3wUsage ||= new WeakMap());
    let source = used.get(spec);
    if (!source) {
      // jen to, co se opravdu kreslí: výkres a z "let" to, na co (i nepřímo) odkazuje
      const rest = new Map(Object.entries(spec.let || {}));
      source = JSON.stringify(spec.draw);
      for (let found = true; found;) {
        found = false;
        for (const [name, expr] of rest) {
          if (!new RegExp(`(?<![A-Za-z0-9_])${name}(?![A-Za-z0-9_])`).test(source)) continue;
          source += JSON.stringify(expr); rest.delete(name); found = true;
        }
      }
      used.set(spec, source);
    }
    const uses = (name) => new RegExp(`(?<![A-Za-z0-9_])${name}(?![A-Za-z0-9_])`).test(source);
    let html = "";
    const toggles = props.filter(([k]) => k === "show_label" || k === "show_value");
    html += toggles.map(([k, d]) => this._e3wPropField(spec, k, d, item)).join("");
    for (const [key, def] of props.filter(([k]) => k !== "show_label" && k !== "show_value")) {
      if (!this._e3wVisible(def, item, spec)) continue;
      // co se zobrazí, když pole zůstane prázdné
      const empty = /^(l\d|name_[ab])$/.test(key) ? L("podle názvu entity", "from the entity name")
        : /^text_(ok|warn|bad)$/.test(key) ? L("podle hodnoty entity", "from the entity value")
          : key === "text_on" ? L("ZAP", "ON") : key === "text_off" ? L("VYP", "OFF") : key === "target_label" ? L("Cíl", "Target") : "";
      const label = key === "label" ? L("Nadpis / popisek", "Title / label") : (this._e3wL(def.label) || key).replace(/\s*\((prázdné|empty)[^)]*\)/, "");
      const slotName = Object.values(spec.slots || {})[0]?.name || "";
      const fallback = String(def.default || "") || (key === "label" ? ((item.bindings || {})[Object.keys(spec.slots || {})[0]]?.entityId ? L("podle názvu entity", "from the entity name") : slotName) : empty);
      // výchozí text je jen našedlá nápověda; vlastní text se ukládá, prázdné pole výchozí vrátí
      html += this._e3wTextInput(`data-e3w-prop="${e3esc(key)}"${def.type === "text" ? " data-reset" : ""}`, values[key] === def.default && def.type === "text" ? "" : values[key] ?? (def.type === "text" ? "" : def.default), fallback, label);
    }
    const hasLabelProps = Boolean(spec.props?.label || spec.props?.l1 || spec.props?.name_a);
    for (const [slot, def] of Object.entries(spec.slots || {})) {
      const cfg = (item.bindings || {})[slot] || {};
      const title = this._e3wL(def.label).replace(/\s*\((nepovinn|optional)[^)]*\)/, "");
      if (!hasLabelProps && !def.link && uses(`${slot}_n`)) html += this._e3wTextInput(`data-e3w-slotf="${e3esc(slot)}|name"`, cfg.name, def.name || L("podle názvu entity", "from the entity name"), `${L("Popisek", "Label")}: ${title}`);
      if (["number", "any", "series"].includes(def.type) && !def.link && uses(`${slot}_u`) && !spec.no_unit_field?.includes(slot)) {
        const own = cfg.entityId ? this._hass?.states?.[cfg.entityId]?.attributes?.unit_of_measurement : def.unit;
        const several = Object.values(spec.slots).filter((d) => ["number", "any", "series"].includes(d.type) && !d.link).length > 1;
        html += `<div class="e3w-unit">${this._e3wTextInput(`data-e3w-slotf="${e3esc(slot)}|unit" ${cfg.no_unit ? "disabled" : ""}`, cfg.unit, own || L("bez jednotky", "no unit"), several ? `${L("Jednotka", "Unit")}: ${title}` : L("Jednotka", "Unit"))}<label class="e3w-check"><input type="checkbox" data-e3w-slotf="${e3esc(slot)}|no_unit" ${cfg.no_unit ? "checked" : ""}><span>${e3esc(L("Bez jednotky", "No unit"))}</span></label></div>`;
      }
    }
    const lang = this._e3wLang();
    const texts = spec.texts || [];
    const field = (t) => this._e3wTextInput(`data-e3w-prop="tx_${e3esc(t.key)}"`, values[`tx_${t.key}`], String(t.def?.[lang] ?? t.def?.cs ?? "").trim(), this._e3wL(t.label));
    html += texts.filter((t) => t.group !== "states").map(field).join("");
    const states = texts.filter((t) => t.group === "states");
    if (states.length) {
      const changed = states.some((t) => values[`tx_${t.key}`]);
      html += `<details class="e3-sec-mini" data-e3w-states ${changed || this._e3wStatesOpen === item.id ? "open" : ""}><summary>${e3esc(L("Texty stavů", "State texts"))} (${states.length})</summary>${states.map(field).join("")}</details>`;
    }
    if (html && (texts.length || html.includes('type="text"'))) html += `<p class="e3-empty-note">${e3esc(L("Prázdné pole = výchozí text.", "An empty field keeps the default text."))}</p>`;
    return html;
  },

  // Ikony: náhled zvolené, po rozbalení hledání, „automaticky“, „bez ikony“ a libovolná ikona MDI.
  _e3wIconField(spec, key, def, item) {
    const L = (cs, en) => this._e3wL({ cs, en });
    const props = item.props || {};
    const toggle = key === "icon" && spec.props?.show_icon;
    const hidden = toggle && props.show_icon === false;
    const value = hidden ? "none" : String(props[key] ?? def.default);
    const catalog = widgetIcons();
    const glyph = (name) => {
      const d = name === value && props[`${key}_d`] ? props[`${key}_d`] : catalog[name];
      return d ? `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${e3esc(d)}"/></svg>` : "";
    };
    const title = value === "none" ? L("Bez ikony", "No icon") : value === "auto" ? L("Automaticky", "Automatic") : value;
    const special = [def.default === "auto" ? ["auto", L("Automaticky", "Automatic"), "mdi:auto-fix"] : null, ["none", L("Bez ikony", "No icon"), "mdi:cancel"]].filter(Boolean);
    const open = this._e3wIconOpen === `${item.id}|${key}`;
    const grid = open ? Object.keys(catalog).map((name) => `<button type="button" class="${name === value ? "is-on" : ""}" data-e3w-icon="${e3esc(key)}|${e3esc(name)}" data-q="${e3esc(strip(`${name} ${E3W_ICON_WORDS[name] || iconWords(name)}`))}" title="${e3esc(name)}" aria-label="${e3esc(name)}">${glyph(name)}</button>`).join("") : "";
    return this._e3wField(this._e3wL(def.label) || key, `<button type="button" class="e3w-iconbtn" data-e3w-iconopen="${e3esc(key)}" aria-expanded="${open}">${value === "none" || value === "auto" ? `<ha-icon icon="${value === "none" ? "mdi:cancel" : "mdi:auto-fix"}"></ha-icon>` : glyph(value) || `<ha-icon icon="mdi:${e3esc(value)}"></ha-icon>`}<span>${e3esc(title)}</span><ha-icon icon="mdi:chevron-${open ? "up" : "down"}"></ha-icon></button>${open ? `<div class="e3w-iconpop">
      <div class="e3w-seg">${special.map(([name, text, icon]) => `<button type="button" class="${value === name ? "is-on" : ""}" data-e3w-icon="${e3esc(key)}|${name}"><ha-icon icon="${icon}"></ha-icon>${e3esc(text)}</button>`).join("")}</div>
      <input type="search" data-e3w-iconq placeholder="${e3esc(L("Hledat ikonu… (teplota, dům, voda)", "Search icons… (thermometer, home, water)"))}" aria-label="${e3esc(L("Hledat ikonu", "Search icons"))}" autocomplete="off">
      <div class="e3w-icongrid">${grid}</div>
      <div class="e3w-iconcustom"><input type="text" data-e3w-iconname="${e3esc(key)}" placeholder="${e3esc(L("Jiná ikona MDI, např. car-electric", "Another MDI icon, e.g. car-electric"))}" aria-label="${e3esc(L("Název ikony MDI", "MDI icon name"))}"><button type="button" class="e3-btn" data-e3w-iconapply="${e3esc(key)}">${e3esc(L("Použít", "Use"))}</button></div>
    </div>` : ""}`);
  },

  // Barvy: jen inkousty právě upravované barevné varianty a „Automaticky“.
  _e3wColorsHtml(spec, item) {
    const L = (value) => this._e3wL(value);
    const props = item.props || {};
    const tone = spec.props?.tone ? String(props.tone ?? spec.props.tone.default) : null;
    const rows = (spec.colors || Object.keys(spec.props || {}).filter((k) => spec.props[k].type === "color"))
      .filter((key) => !(["c_ok", "c_warn", "c_bad"].includes(key) && tone === "off" && !spec.props?.[key]))
      .filter((key) => !spec.props?.[key] || this._e3wVisible(spec.props[key], item, spec))
      .map((key) => {
        const def = spec.props?.[key];
        const label = E3W_COLOR_LABELS[key] && (!def || ["c_main", "c_value", "c_label", "c_track", "c_bg"].includes(key)) ? L(E3W_COLOR_LABELS[key]) : L(def?.label) || key;
        return `<div class="e3w-colorrow"><span class="e3-flabel">${e3esc(label)}</span>${this._e3wSwatches(key, props[key] || "auto")}</div>`;
      });
    const own = Object.keys(props).some((k) => /^c(_|\d|a$|b$)/.test(k) && props[k] && props[k] !== "auto");
    return rows.join("") + (own ? `<button type="button" class="e3-btn" data-e3w-act="colors-reset"><ha-icon icon="mdi:restore"></ha-icon>${e3esc(L({ cs: "Všechny barvy automaticky", en: "All colours automatic" }))}</button>` : "");
  },

  // Sekce pravého panelu pro vybraný widget.
  _e3wSections(item) {
    const spec = widgetSpec(item.widget);
    if (!spec) return `<p class="e3-empty-note">${e3esc(this._e3wT("Widget není v katalogu (načítá se nebo byl odstraněn)."))}</p>`;
    const L = (cs, en) => this._e3wL({ cs, en });
    const groups = {};
    for (const [key, def] of Object.entries(spec.props || {})) {
      if (key === "theme") continue;
      (groups[this._e3wGroup(key, def, spec)] ||= []).push([key, def]);
    }
    const fields = (name) => (groups[name] || []).filter(([, d]) => this._e3wVisible(d, item, spec)).map(([k, d]) => this._e3wChoice(spec, k, d, item)).join("");
    const slotKeys = Object.keys(spec.slots || {});
    const bound = Object.values(item.bindings || {}).some((c) => c?.entityId);
    const typed = Object.values(item.bindings || {}).some((c) => (c?.value ?? "") !== "" || (c?.values ?? "") !== "");
    const sections = [];
    const section = (id, title, html, open) => { if (html) sections.push(this._e3Sec(`w-${id}`, title, html, { open })); };
    const note = slotKeys.length && !bound && !typed ? `<p class="e3w-note">${e3esc(this._e3wT("Zatím se zobrazují ukázková data. Vyberte entitu z Home Assistantu, widget se pak sám aktualizuje."))}</p>` : "";
    const slots = slotKeys.map((k) => this._e3wSlotHtml(spec, k, spec.slots[k], item)).join("");
    section("data", L("Zdroj dat", "Data source"), slots || fields("content") ? note + slots + fields("content") : "", true);
    section("texts", L("Texty", "Texts"), this._e3wTextsHtml(spec, item, groups.texts || []), true);
    const icons = (groups.icons || []).filter(([, d]) => d.type === "icon" && this._e3wVisible(d, item, spec)).map(([k, d]) => this._e3wIconField(spec, k, d, item)).join("");
    section("icons", L("Ikony", "Icons"), icons, true);
    section("colors", L("Barvy", "Colours"), this._e3wColorsHtml(spec, item), true);
    section("look", L("Vzhled", "Look"), this._e3wField(L("Styl", "Style"), this._e3wThemesHtml(spec, item)) + fields("look"), false);
    section("limits", L("Rozsah a prahy", "Range and thresholds"), fields("limits"), false);
    const formats = slotKeys.map((k) => this._e3wFormatHtml(k, spec.slots[k], item)).join("");
    section("advanced", L("Podrobnosti", "Details"), formats + fields("advanced"), false);
    return sections.join("");
  },

  // Lišta u prvku: styl widgetu (4 přednastavení) a nastavení.
  _e3wCtxHtml(item, tail) {
    const spec = widgetSpec(item.widget);
    const current = (item.props || {}).theme || "simple";
    const bound = Object.values(item.bindings || {}).some((c) => c?.entityId);
    const chip = `<button type="button" class="e3-chip ${bound ? "is-bound" : ""}" data-e3-act="panel" title="${e3esc(this._e3wT("Nastavení widgetu"))}"><ha-icon icon="mdi:${bound ? "link-variant" : "link-variant-plus"}"></ha-icon><span>${e3esc(bound ? this._e3wL(spec?.title) : this._e3wT("Vybrat entitu"))}</span></button>`;
    const themes = THEMES.map(([id, name]) => `<button type="button" class="e3-ib ${current === id ? "is-active" : ""}" data-e3w-theme="${id}" title="${e3esc(this._e3wT(name))}" aria-label="${e3esc(this._e3wT(name))}"><span class="e3w-sw is-${id}"></span></button>`).join("");
    return `${chip}<span class="e3-sep"></span>${themes}${tail()}`;
  },

  // ---------------------------------------------------------------- akce ---
  _e3wItem() { return this._templateEditorElement?.() || null; },

  _e3wMutate(fn, { key = "", render = true } = {}) {
    const item = this._e3wItem();
    if (!item || item.type !== "widget") return;
    const now = Date.now();
    if (!(key && key === this._e3wKey && now - (this._e3wAt || 0) < 1500)) this._pushTemplateHistory?.();
    this._e3wKey = key; this._e3wAt = now;
    item.props ||= {}; item.bindings ||= {};
    fn(item);
    this._templateSaveResult = null;
    if (render) { this._render(); this._paint(); } else { this._e3wRepaintItem(item); this._e3Touch?.(); }
  },

  // Přepíše jen SVG dotčeného prvku (psaní do pole, tažení za roh) – bez přestavby celého editoru.
  _e3wRepaintItem(item) {
    const node = this._e3?.(`[data-e3-art] [data-template-overlay-id="${CSS.escape(item.id)}"]`);
    if (!node) return;
    const { shape } = this._e3Ref();
    const svg = this._renderWidgetComponent(item, shape.width, shape.height);
    const old = node.querySelector("svg.template-component-visual");
    if (old) { const tpl = document.createElement("template"); tpl.innerHTML = svg; old.replaceWith(tpl.content.firstElementChild); }
  },

  // Změna velikosti tažením: widget se při každém kroku přeskládá (jedna aktualizace na snímek).
  _e3wRepaintSoon(item) {
    if (this._e3wRaf) return;
    this._e3wRaf = window.requestAnimationFrame(() => { this._e3wRaf = 0; this._e3wRepaintItem(item); });
  },

  _e3wInput(event, final) {
    const el = event.target.closest?.("[data-e3w-prop],[data-e3w-slotf],[data-e3w-stop]");
    if (!el) return false;
    if (el.dataset.e3wStop) {
      if (final) this._e3wSetEntity(el.dataset.e3wStop, el.value.trim() ? `transit:${el.value.trim()}` : "");
      return true;
    }
    if (el.dataset.e3wProp) {
      const key = el.dataset.e3wProp;
      let value = el.type === "checkbox" ? el.checked : el.value;
      if (el.dataset.kind === "onum") { value = el.value.trim() === "" ? null : Number(el.value); if (value !== null && !Number.isFinite(value)) return true; }
      else if (el.type === "number") { value = Number(el.value); if (!Number.isFinite(value)) return true; }
      const typing = el.type === "text" || el.type === "number";
      if (el.closest("[data-e3w-states]")) this._e3wStatesOpen = this._e3wItem()?.id;
      if (!final && !typing) return true;
      this._e3wMutate((item) => { if (value === "" && (key.startsWith("tx_") || el.hasAttribute("data-reset"))) delete item.props[key]; else item.props[key] = value; }, { key: `p-${key}`, render: final });
      return true;
    }
    if (!final) return true;
    const [slot, field] = el.dataset.e3wSlotf.split("|");
    this._e3wMutate((item) => {
      const cfg = (item.bindings[slot] ||= {});
      if (field === "no_unit") { if (el.checked) cfg.no_unit = true; else delete cfg.no_unit; return; }
      let value = el.value;
      if (field === "decimals") value = value === "" ? null : Number(value);
      if (field === "mult") value = value === "" ? null : Number(value);
      cfg[field] = value;
      if (["value", "values", "name", "unit"].includes(field) && String(value).trim() === "") delete cfg[field];
    }, { key: `s-${slot}-${field}` });
    return true;
  },

  _e3wBind(scope) {
    const item = this._e3wItem();
    if (item?.type === "widget") {
      const spec = widgetSpec(item.widget);
      scope.querySelectorAll?.("[data-e3w-entity]").forEach((picker) => {
        if (picker.dataset.e3wBound) return;
        picker.dataset.e3wBound = "1";
        const slot = picker.dataset.e3wEntity;
        const domains = spec?.slots?.[slot]?.domains || [];
        picker.hass = this._hass;
        picker.selector = { entity: domains.length ? { domain: domains } : {} };
        picker.value = item.bindings?.[slot]?.entityId || "";
        picker.required = false;
        picker.addEventListener("value-changed", (event) => this._e3wSetEntity(slot, event.detail?.value));
      });
    }
    const shell = scope.matches?.("[data-e3-shell]") ? scope : null;
    if (shell) { this._e3pBind?.(shell); this._e3pAfterRender?.(); }
    if (shell && !shell.dataset.e3wClick) {
      shell.dataset.e3wClick = "1";
      shell.addEventListener("click", (event) => {
        const theme = event.target.closest?.("[data-e3w-theme]");
        if (theme) { this._e3wMutate((it) => { it.props.theme = theme.dataset.e3wTheme; }); return; }
        const color = event.target.closest?.("[data-e3w-color]");
        if (color) { const [prop, name] = color.dataset.e3wColor.split("|"); this._e3wMutate((it) => { it.props[prop] = name; }); return; }
        const pick = event.target.closest?.("[data-e3w-pick]");
        if (pick) { const [slot, id] = pick.dataset.e3wPick.split("|"); this._e3wSetEntity(slot, id); return; }
        const choice = event.target.closest?.("[data-e3w-set]");
        if (choice) { const [prop, value] = choice.dataset.e3wSet.split("|"); this._e3wMutate((it) => { it.props[prop] = value; }); return; }
        if (event.target.closest?.('[data-e3w-act="colors-reset"]')) {
          const spec = widgetSpec(this._e3wItem()?.widget);
          this._e3wMutate((it) => { for (const key of spec?.colors || []) delete it.props[key]; });
          return;
        }
        const opener = event.target.closest?.("[data-e3w-iconopen]");
        if (opener) {
          const id = `${this._e3wItem()?.id}|${opener.dataset.e3wIconopen}`;
          this._e3wIconOpen = this._e3wIconOpen === id ? "" : id;
          this._render(); this._paint();
          return;
        }
        const apply = event.target.closest?.("[data-e3w-iconapply]");
        if (apply) { const key = apply.dataset.e3wIconapply; this._e3wSetIcon(key, shell.ownerDocument && apply.parentElement.querySelector("[data-e3w-iconname]")?.value); return; }
        const icon = event.target.closest?.("[data-e3w-icon]");
        if (icon) { const [prop, name] = icon.dataset.e3wIcon.split("|"); this._e3wSetIcon(prop, name); }
      });
      shell.addEventListener("input", (event) => {
        if (!event.target.matches?.("[data-e3w-iconq]")) return;
        const query = strip(event.target.value).trim();
        event.target.parentElement.querySelectorAll(".e3w-icongrid button").forEach((button) => { button.hidden = Boolean(query) && !button.dataset.q.includes(query); });
      });
      shell.addEventListener("keydown", (event) => {
        if (event.key === "Enter" && event.target.matches?.("[data-e3w-iconname]")) { event.preventDefault(); this._e3wSetIcon(event.target.dataset.e3wIconname, event.target.value); }
      });
    }
  },

  // Zvolená ikona: z katalogu, „auto“/„none“, nebo jiná MDI ikona (uloží se i její tvar, ať ji nakreslí backend).
  async _e3wSetIcon(key, rawName) {
    const name = String(rawName || "").trim().toLowerCase().replace(/^mdi:/, "");
    const item = this._e3wItem();
    const spec = widgetSpec(item?.widget);
    if (!name || !item || !spec) return;
    let path = "";
    if (name !== "none" && name !== "auto" && !widgetIcons()[name]) {
      const resolved = /^[a-z0-9-]+$/.test(name) ? await this._mdiIconPath?.(name) : null;
      path = [...String(resolved?.inner || "").matchAll(/\sd="([^"]+)"/g)].map((m) => m[1]).join(" ");
      if (!path) { this._e3Toast?.(false, this._e3wL({ cs: `Ikonu „${name}“ se nepodařilo najít.`, en: `Icon “${name}” was not found.` })); return; }
    }
    if (this._e3wItem()?.id !== item.id) return;
    const toggle = key === "icon" && spec.props?.show_icon;
    this._e3wIconOpen = "";
    this._e3wMutate((it) => {
      delete it.props[`${key}_d`];
      if (toggle) {
        if (name === "none") { it.props.show_icon = false; return; }
        it.props.show_icon = true;
      }
      it.props[key] = name;
      if (path) it.props[`${key}_d`] = path;
    });
  },

  _e3wSetEntity(slot, rawValue) {
    const entityId = String(rawValue || "").trim();
    const item = this._e3wItem();
    if (!item || (item.bindings?.[slot]?.entityId || "") === entityId) return;
    this._e3wMutate((it) => {
      const cfg = (it.bindings[slot] ||= {});
      cfg.entityId = entityId;
      if (!entityId) delete cfg.entityId;
      // Popisek se bere z entity, dokud ho uživatel nenapíše; ikonu a jednotku nabízí widget.
    });
  },

  // Po vložení z galerie: otevřít panel s daty (průvodce = sekce Data s návrhy entit).
  _e3wWizard() {
    this._e3OpenPanel?.("props");
    window.setTimeout(() => {
      const sec = this._e3?.("#e3-sec-data");
      if (sec) { sec.open = true; sec.scrollIntoView?.({ block: "nearest" }); }
      // hned nabídnout výběr entity (první zdroj dat widgetu)
      const field = this._e3?.("[data-e3-panel] [data-e3w-entity]");
      if (field && !this._e3IsDock?.()) this._e3OpenEntityField?.(field);
    }, 80);
  },

  // Volné místo pro nový widget (v % plátna): první místo zleva shora, které se nekryje s ostatními prvky.
  _widgetFreeSpot(item) {
    const others = (this._templateEditorElements || []).filter((e) => e !== item && e.id !== item.id);
    const margin = 2;
    const overlaps = (x, y) => others.some((o) => x < o.x + o.w - 0.5 && x + item.w > o.x + 0.5 && y < o.y + o.h - 0.5 && y + item.h > o.y + 0.5);
    for (let y = margin; y + item.h <= 100 - margin + 0.01; y += 2) {
      for (let x = margin; x + item.w <= 100 - margin + 0.01; x += 2) if (!overlaps(x, y)) return { x, y };
    }
    return { x: clamp((100 - item.w) / 2, 0, 100), y: clamp((100 - item.h) / 2, 0, 100) };
  },
};
