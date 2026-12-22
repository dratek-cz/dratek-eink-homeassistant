// Editor šablon v3 - kontextová lišta, panel Vlastnosti, přidávání prvků, popovery.
//
// Co zákazník dělá nejčastěji (psát, velikost, barva, zdroj dat) je v liště u prvku; panel doplňuje totéž
// s popisky a schovává pokročilé (poloha v pixelech, všechny vlastnosti starého inspektoru, vrstvy).
// Starý inspektor (_renderTemplateElementInspector / _renderTemplatePartInspector / _renderTemplateSettings)
// se používá beze změny jako sekce „Všechny vlastnosti“, takže žádná volba nezmizela.

import { E3_VIEWPORTS, E3_TYPE_ICONS, E3_TYPE_NAMES, e3esc } from "./panel-editor-v3.mixin.js?v=e3-3";

const NUMERIC = new Set(["fontSize", "strokeWidth", "radius", "value", "historyLimit", "rotation", "textBorderWidth", "textOutlineWidth"]);
const TEXT_TYPES = ["text", "button"];
const ENTITY_TYPES = ["text", "chart", "gauge", "signal", "slider"];
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));


const strip = (value) => String(value || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export const editorV3PropsMixin = {
  // --------------------------------------------------------------- barvy ---
  _e3Colors() {
    if (this._activePreviewPalette?.() === "bw") return [["#111111", "Černá"], ["#ffffff", "Bílá"]];
    const list = [["#111111", "Černá"], ["#d71912", "Červená"]];
    if (this._displaySupportsYellow()) list.push(["#f4c400", "Žlutá"]);
    if (this._extendedPaletteKey()) {
      list.push(["#1a8f3c", "Zelená"], ["#1c4fa0", "Modrá"]);
      if (this._extendedPaletteKey() === "bwrgbyo") list.push(["#f07800", "Oranžová"]);
    }
    list.push(["#ffffff", "Bílá"]);
    return list;
  },

  _e3PartColors() {
    return this._e3Colors().map(([hex, label]) => [({ "#111111": "black", "#d71912": "red", "#f4c400": "yellow", "#1a8f3c": "green", "#1c4fa0": "blue", "#f07800": "orange", "#ffffff": "white" })[hex], hex, label]);
  },

  _e3SwatchesHtml(prop, current, { none = false, part = false } = {}) {
    const cur = String(current ?? "").toLowerCase();
    const list = part
      ? this._e3PartColors().map(([key, hex, label]) => [key, hex, label])
      : this._e3Colors().map(([hex, label]) => [hex, hex, label]);
    const items = list.map(([value, hex, label]) => `<button type="button" class="e3-sw ${cur === value ? "is-on" : ""}" style="--c:${hex}" data-e3-act="${part ? "part-color-set" : "color-set"}" data-prop="${prop}" data-val="${value}" title="${e3esc(label)}" aria-label="${e3esc(label)}" aria-pressed="${cur === value}"></button>`);
    if (none) items.unshift(`<button type="button" class="e3-sw is-none ${cur === "transparent" ? "is-on" : ""}" data-e3-act="color-set" data-prop="${prop}" data-val="transparent" title="Bez výplně" aria-label="Bez výplně" aria-pressed="${cur === "transparent"}"></button>`);
    return `<div class="e3-swatches">${items.join("")}</div>`;
  },

  _e3PartColorHex(key) {
    const found = this._e3PartColors().find(([k]) => k === key);
    return found ? found[1] : "#111111";
  },

  // ------------------------------------------------------ kontextová lišta ---
  _e3Ib(act, icon, title, attrs = "", cls = "") {
    return `<button type="button" class="e3-ib ${cls}" data-e3-act="${act}" ${attrs} title="${e3esc(title)}" aria-label="${e3esc(title)}"><ha-icon icon="mdi:${icon}"></ha-icon></button>`;
  },

  _e3EntityLabel(item) {
    const id = String(item.entityId || "").trim();
    if (!id) return "";
    const state = this._hass?.states?.[id];
    return String(state?.attributes?.friendly_name || id);
  },

  _e3CtxHtml(item, partAdj) {
    if (!item && !partAdj && this._e3IsMulti?.()) return this._e3CtxMulti();
    const ib = (...args) => this._e3Ib(...args);
    const tail = (extra = "") => `<span class="e3-sep"></span>${extra}${ib("dup", "content-duplicate", "Duplikovat (Ctrl+D)")}${ib("del", "trash-can-outline", "Smazat (Delete)", "", "is-danger")}${ib("panel", "tune-variant", "Další vlastnosti")}`;
    if (!item) {
      // Část hotové šablony
      const hex = this._e3PartColorHex(partAdj?.color || "black");
      return `<button type="button" class="e3-ib" data-e3-act="pop-color" data-prop="part" data-part="1" title="Barva" aria-label="Barva"><span class="e3-swatch" style="--c:${hex}"></span></button>
        ${ib("part-hide", "eye-off-outline", "Skrýt část šablony")}${ib("part-reset", "restore", "Obnovit původní stav části")}
        <span class="e3-sep"></span>${ib("panel", "tune-variant", "Další vlastnosti")}`;
    }
    const type = item.type;
    const swatch = (prop, title, none = false) => `<button type="button" class="e3-ib" data-e3-act="pop-color" data-prop="${prop}" ${none ? 'data-none="1"' : ""} title="${e3esc(title)}" aria-label="${e3esc(title)}"><span class="e3-swatch ${String(item[prop]).toLowerCase() === "transparent" ? "is-none" : ""}" style="--c:${/^#/.test(String(item[prop])) ? item[prop] : "#fff"}"></span></button>`;
    const chip = () => {
      const label = this._e3EntityLabel(item);
      return `<button type="button" class="e3-chip ${label ? "is-bound" : ""}" data-e3-act="pop-entity" title="Odkud se bere hodnota"><ha-icon icon="mdi:${label ? "link-variant" : "link-variant-plus"}"></ha-icon><span>${e3esc(label || "Zdroj dat")}</span></button>`;
    };
    const textRow = (placeholder) => (TEXT_TYPES.includes(type) && type === "text"
      ? `<div class="e3-text"><textarea rows="1" id="e3-ctx-text" data-e3-text data-e3-prop="text" aria-label="Text" placeholder="${e3esc(placeholder)}">${e3esc(item.text || "")}</textarea></div>`
      : `<div class="e3-text"><input type="text" id="e3-ctx-text" data-e3-text data-e3-prop="text" aria-label="Text" placeholder="${e3esc(placeholder)}" value="${e3esc(item.text || "")}"></div>`);
    const fontControls = () => `${ib("size", "format-font-size-decrease", "Menší písmo", `data-d="-1"`)}<span class="e3-val" data-e3-sizeval title="Velikost písma">${Math.round(item.fontSize)}</span>${ib("size", "format-font-size-increase", "Větší písmo", `data-d="1"`)}
      ${ib("bold", "format-bold", "Tučně", "", Number(item.fontWeight) >= 700 ? "is-active" : "")}`;
    const align = () => ["left", "center", "right"].map((a) => ib("align", `format-align-${a}`, { left: "Zarovnat vlevo", center: "Na střed", right: "Zarovnat vpravo" }[a], `data-v="${a}"`, item.textAlign === a ? "is-active" : "")).join("");
    switch (type) {
      case "text":
        return `${textRow("Napište text")}${fontControls()}${align()}${swatch("color", "Barva textu")}${ENTITY_TYPES.includes(type) ? chip() : ""}${tail()}`;
      case "button":
        return `${textRow("Popisek")}${fontControls()}${swatch("color", "Barva textu")}${swatch("fill", "Výplň", true)}${tail()}`;
      case "signal":
        return `${textRow("Popisek")}${swatch("color", "Barva")}${chip()}${tail()}`;
      case "icon":
        return `<button type="button" class="e3-chip is-bound" data-e3-act="pop-icon" title="Vybrat ikonu"><ha-icon icon="mdi:${e3esc(item.icon || "star")}"></ha-icon><span>Ikona</span></button>${swatch("color", "Barva ikony")}${tail()}`;
      case "rect":
        return `${swatch("fill", "Výplň", true)}${swatch("stroke", "Barva okraje")}${ib("thick", "minus", "Tenčí okraj", `data-d="-1"`)}<span class="e3-val" title="Tloušťka okraje">${Math.round(item.strokeWidth)}</span>${ib("thick", "plus", "Silnější okraj", `data-d="1"`)}${ib("rounded", "rounded-corner", "Zaoblené rohy", "", Number(item.radius) > 0 ? "is-active" : "")}${tail()}`;
      case "circle":
        return `${swatch("fill", "Výplň", true)}${swatch("stroke", "Barva okraje")}${ib("thick", "minus", "Tenčí okraj", `data-d="-1"`)}<span class="e3-val" title="Tloušťka okraje">${Math.round(item.strokeWidth)}</span>${ib("thick", "plus", "Silnější okraj", `data-d="1"`)}${tail()}`;
      case "line":
        return `${swatch("color", "Barva čáry")}${ib("thick", "minus", "Tenčí čára", `data-d="-1"`)}${ib("thick", "plus", "Silnější čára", `data-d="1"`)}${tail()}`;
      case "image":
        return `<button type="button" class="e3-chip is-bound" data-e3-act="pop-image" title="Nahradit obrázek"><ha-icon icon="mdi:image-sync-outline"></ha-icon><span>Nahradit obrázek</span></button>${tail()}`;
      case "qr":
      case "barcode":
        return `${textRow(type === "qr" ? "Text, odkaz nebo Wi-Fi" : "12 nebo 13 číslic")}${swatch("color", "Barva kódu")}${tail()}`;
      case "chart":
      case "gauge":
      case "slider":
        return `${swatch("color", "Barva")}${chip()}${tail()}`;
      case "widget":
        return this._e3wCtxHtml(item, tail);
      case "block":
        return `<button type="button" class="e3-chip is-bound" data-e3-act="panel" title="Nastavení bloku"><ha-icon icon="mdi:tune-variant"></ha-icon><span>Upravit blok</span></button>${tail()}`;
      default:
        return tail();
    }
  },















  // ------------------------------------------------------------- popovery ---
  _e3ClosePop() {
    const pop = this._e3("[data-e3-pop]");
    if (!pop || pop.hidden) { this._e3Pop = null; return false; }
    pop.hidden = true;
    pop.innerHTML = "";
    this._e3Pop = null;
    return true;
  },

  _e3ClosePopIfOpen() { return this._e3ClosePop(); },

  _e3OpenPop(kind, anchor, data = {}) {
    const pop = this._e3("[data-e3-pop]");
    if (!pop) return;
    if (this._e3Pop?.kind === kind && this._e3Pop.prop === data.prop && !pop.hidden) { this._e3ClosePop(); return; }
    const item = this._templateEditorElement?.();
    const tr = (v) => this._e3Tr(v);
    let html = "";
    if (kind === "mcolor" || kind === "malign") {
      html = this._e3MultiPopHtml(kind, data);
    } else if (kind === "color") {
      if (data.part) {
        const adj = this._templateElementAdjustments?.[this._selectedTemplatePart] || {};
        html = `<h4>${tr("Barva")}</h4>${this._e3SwatchesHtml("part", adj.color || "black", { part: true })}`;
      } else {
        html = `<h4>${tr(data.prop === "fill" ? "Výplň" : data.prop === "stroke" ? "Barva okraje" : "Barva")}</h4>${this._e3SwatchesHtml(data.prop, item?.[data.prop], { none: !!data.none })}`;
      }
    } else if (kind === "icon") {
      const icons = this._e3IconChoices();
      html = `<h4>${tr("Ikona")}</h4>
        <label class="e3-search"><ha-icon icon="mdi:magnify"></ha-icon><input type="search" data-e3-icon-search placeholder="${tr("Hledat ikonu…")}" aria-label="${tr("Hledat ikonu")}" autocomplete="off"></label>
        <div class="e3-icons" data-e3-icons>${icons.map(([icon, label]) => `<button type="button" class="${item?.icon === icon ? "is-on" : ""}" data-e3-act="icon-set" data-icon="${e3esc(icon)}" data-q="${e3esc(strip(`${icon} ${label}`))}" title="${e3esc(label)}" aria-label="${e3esc(label)}"><ha-icon icon="mdi:${e3esc(icon)}"></ha-icon></button>`).join("")}</div>
        <label class="e3-field"><span>${tr("Vlastní název ikony (MDI)")}</span><input type="text" data-e3-icon-name placeholder="např. home-assistant" value="${e3esc(item?.icon || "")}"></label>
        <button type="button" class="e3-btn is-primary" data-e3-act="icon-name">${tr("Použít název")}</button>`;
    } else if (kind === "entity") {
      html = `<h4>${tr("Odkud se bere hodnota")}</h4>
        <ha-selector data-e3-entity="${e3esc(item?.id || "")}"></ha-selector>
        <p class="e3-empty-note">${tr("Vyberte entitu z Home Assistantu. Dokud žádnou nevyberete, zobrazí se pevný text.")}</p>
        ${item?.entityId ? `<button type="button" class="e3-btn" data-e3-act="entity-clear"><ha-icon icon="mdi:link-variant-off"></ha-icon>${tr("Odpojit od entity")}</button>` : ""}`;
    } else if (kind === "display") {
      const key = this._e3ViewportKey();
      const shape = E3_VIEWPORTS[key];
      const vp = (large, portrait) => (large ? (portrait ? "large-portrait" : "large") : (portrait ? "narrow" : "wide"));
      html = `<h4>${tr("Velikost displeje")}</h4>
        <div class="e3-seg"><button type="button" class="${!shape.large ? "is-on" : ""}" data-e3-act="viewport" data-v="${vp(false, shape.portrait)}">${tr("Malý")} ${shape.portrait ? "128 × 296" : "296 × 128"}</button><button type="button" class="${shape.large ? "is-on" : ""}" data-e3-act="viewport" data-v="${vp(true, shape.portrait)}">${tr("Velký")} ${shape.portrait ? "480 × 800" : "800 × 480"}</button></div>
        <h4>${tr("Orientace")}</h4>
        <div class="e3-seg"><button type="button" class="${!shape.portrait ? "is-on" : ""}" data-e3-act="viewport" data-v="${vp(shape.large, false)}"><ha-icon icon="mdi:crop-landscape"></ha-icon>${tr("Na šířku")}</button><button type="button" class="${shape.portrait ? "is-on" : ""}" data-e3-act="viewport" data-v="${vp(shape.large, true)}"><ha-icon icon="mdi:crop-portrait"></ha-icon>${tr("Na výšku")}</button></div>
        <p class="e3-empty-note">${tr("Prvky se při změně přeskupí. Přesný náhled je dostupný ve velikosti vašeho displeje.")}</p>`;
    } else if (kind === "image") {
      const assets = this._templateImageLibrary || [];
      html = `<h4>${tr("Nahradit obrázek")}</h4>
        <button type="button" class="e3-btn is-primary" data-e3-act="image-upload"><ha-icon icon="mdi:image-plus"></ha-icon>${tr("Nahrát nový obrázek")}</button>
        <input type="file" id="e3ReplaceImage" accept="image/*" hidden>
        ${assets.length ? `<h4>${tr("Z knihovny")}</h4><div class="e3-icons" style="grid-template-columns:repeat(auto-fill,minmax(72px,1fr))">${assets.map((asset) => `<button type="button" data-e3-act="image-lib" data-id="${e3esc(asset.id)}" title="${e3esc(asset.name || "")}" style="min-height:64px"><img src="${e3esc(this._paletteImageSrc(asset))}" alt="${e3esc(asset.name || "obrázek")}" style="max-width:60px;max-height:56px;image-rendering:pixelated"></button>`).join("")}</div>` : ""}`;
    } else if (kind === "keys") {
      const rows = [["Delete", "Smazat prvek"], ["Ctrl+Z / Ctrl+Y", "Zpět / Znovu"], ["Ctrl+D", "Duplikovat"], ["Ctrl+C / Ctrl+V", "Kopírovat / Vložit"], ["Ctrl+S", "Uložit"], ["Šipky (Shift = 10 px)", "Posun o 1 px displeje"], ["Enter", "Psát do vybraného textu"], ["Esc", "Zavřít nabídku / zrušit výběr"], ["N", "Přidat prvek"], ["G", "Mřížka"], ["+ / − / 0", "Zoom / přizpůsobit"], ["Alt při tažení", "Bez přichytávání"], ["Ctrl+[ / Ctrl+]", "Dozadu / dopředu"], ["Shift+klik, tažení po plátně, Ctrl+A", "Vybrat více prvků"], ["Ctrl+G / Ctrl+Shift+G", "Seskupit / zrušit seskupení"], ["Mezerník + tažení", "Posun pohledu"]];
      html = `<h4>${tr("Klávesové zkratky")}</h4><div class="e3-help">${rows.map(([k, d]) => `<kbd>${k}</kbd><span>${tr(d)}</span>`).join("")}</div>`;
    }
    pop.innerHTML = html;
    pop.hidden = false;
    this._e3Pop = { kind, prop: data.prop };
    this._applyUiLanguage?.(pop);
    this._e3BindPickers(pop);
    this._e3PlacePop(pop, anchor);
    pop.querySelector("input[type=search],input[type=text]")?.focus?.({ preventScroll: true });
    const file = pop.querySelector("#e3ReplaceImage");
    file?.addEventListener("change", (event) => { const f = event.target.files?.[0]; if (f) this._e3ReplaceImage(f); });
    const search = pop.querySelector("[data-e3-icon-search]");
    search?.addEventListener("input", () => {
      const q = strip(search.value).trim();
      pop.querySelectorAll("[data-e3-icons] button").forEach((b) => { b.hidden = !!q && !b.dataset.q.includes(q); });
    });
  },

  _e3PlacePop(pop, anchor) {
    if (this._e3IsDock() || !anchor?.getBoundingClientRect) return;
    const a = anchor.getBoundingClientRect();
    const pw = pop.offsetWidth, ph = pop.offsetHeight;
    let left = a.left + a.width / 2 - pw / 2;
    let top = a.bottom + 8;
    if (top + ph > window.innerHeight - 12) top = Math.max(12, a.top - ph - 8);
    left = clamp(left, 8, Math.max(8, window.innerWidth - pw - 8));
    pop.style.left = `${Math.round(left)}px`;
    pop.style.top = `${Math.round(top)}px`;
  },

  _e3IconChoices() {
    if (this._e3IconCache) return this._e3IconCache;
    const tpl = document.createElement("template");
    tpl.innerHTML = this._e3CatPalette("icons");
    this._e3IconCache = [...tpl.content.querySelectorAll('[data-template-editor-tool="icon"]')].map((b) => [b.dataset.templateEditorIcon, (b.querySelector("span:last-child")?.textContent || b.dataset.templateEditorIcon || "").trim()]).filter(([icon]) => icon);
    return this._e3IconCache;
  },

  // --------------------------------------------------------------- navázání ---
  _e3BindPickers(scope) {
    this._e3wBind?.(scope);
    scope.querySelectorAll("[data-e3-entity]").forEach((picker) => {
      const item = this._templateEditorElement?.();
      if (!item || item.id !== picker.dataset.e3Entity || picker.dataset.e3Bound) return;
      picker.dataset.e3Bound = "1";
      picker.hass = this._hass;
      picker.selector = this._variableEntitySelector();
      picker.value = item.entityId || "";
      picker.required = false;
      picker.addEventListener("value-changed", (event) => this._e3SetEntity(event.detail?.value));
    });
    const replaceInput = this._e3("#e3ReplaceImage");
    if (replaceInput && !replaceInput.dataset.e3Bound) {
      replaceInput.dataset.e3Bound = "1";
      replaceInput.addEventListener("change", (event) => { const f = event.target.files?.[0]; if (f) this._e3ReplaceImage(f); });
    }
    // Po přidání prvku z palety: rovnou psát / vybrat entitu.
    if (this._e3AfterAdd && this._templateEditorElement?.() && scope.matches?.("[data-e3-shell]")) {
      const after = this._e3AfterAdd;
      this._e3AfterAdd = "";
      window.setTimeout(() => {
        if (!this._e3Open) return;
        if (after === "text") { const f = this._e3("[data-e3-text]"); if (f && !this._e3IsDock()) { f.focus({ preventScroll: true }); f.select?.(); } else if (f) { f.focus({ preventScroll: true }); f.select?.(); } }
        else if (after === "entity") this._e3AskEntity();
        else if (after === "widget") this._e3wWizard?.();
      }, 60);
    }
    // Nahrazení obrázku: nový obrázek převezme místo a velikost původního.
    if (this._e3ReplaceId && scope.matches?.("[data-e3-shell]")) {
      const cur = this._templateEditorElement?.();
      const old = (this._templateEditorElements || []).find((e) => e.id === this._e3ReplaceId);
      if (cur && old && cur.id !== old.id && cur.type === "image") {
        Object.assign(cur, { x: old.x, y: old.y, w: old.w, h: old.h, rotation: old.rotation || 0 });
        this._templateEditorElements = this._templateEditorElements.filter((e) => e.id !== old.id);
        this._e3ReplaceId = "";
        this._render(); this._paint();
      }
    }
  },

  _e3SetEntity(rawValue) {
    const item = this._templateEditorElement?.();
    if (!item) return;
    const entityId = String(rawValue || "").trim();
    if (item.entityId === entityId) return;
    this._pushTemplateHistory?.();
    item.entityId = entityId;
    item.historyValues = [];
    item.historyUpdatedAt = 0;
    item.historyResetAt = 0;
    item.resolvedActive = undefined;
    this._refreshTemplateEntityElements?.();
    this._templateSaveResult = null;
    this._e3ClosePop();
    this._render(); this._paint();
  },

  // Po přidání prvku s hodnotou: rovnou nabídnout výběr entity. Na počítači v panelu „Zdroj dat“, jinak (mobil) v liště u prvku.
  _e3AskEntity() {
    const field = !this._e3IsDock() ? this._e3("[data-e3-panel] [data-e3-entity]") : null;
    if (field) {
      field.scrollIntoView?.({ block: "nearest" });
      this._e3OpenEntityField(field);
      return;
    }
    this._e3ToggleCtxPick();
  },

  // Zaměří výběr entity a pokusí se otevřít jeho seznam (ha-selector skrývá ha-entity-picker uvnitř).
  _e3OpenEntityField(field) {
    try {
      field.focus?.({ preventScroll: true });
      const picker = field.shadowRoot?.querySelector?.("ha-entity-picker") || field.querySelector?.("ha-entity-picker");
      picker?.focus?.();
      if (picker && typeof picker.open === "function") picker.open();
      else picker?.shadowRoot?.querySelector?.("input,ha-combo-box")?.click?.();
    } catch (_e) { /* bez otevření seznamu zůstane pole aspoň zaměřené */ }
  },

  // Výběr entity přímo v liště u prvku (ne ve velkém okně přes plátno).
  _e3ToggleCtxPick() {
    const ctx = this._e3("[data-e3-ctx]");
    const item = this._templateEditorElement?.();
    if (!ctx || !item) return;
    const shell = this._e3("[data-e3-shell]");
    const open = ctx.querySelector(".e3-ctx-pick");
    if (open) { open.remove(); shell?.classList.remove("is-picking"); this._e3PlaceCtx(); return; }
    const row = document.createElement("div");
    row.className = "e3-ctx-pick";
    row.innerHTML = `<ha-selector data-e3-entity="${e3esc(item.id)}"></ha-selector>${item.entityId ? `<button type="button" class="e3-ib is-danger" data-e3-act="entity-clear" title="Odpojit od entity" aria-label="Odpojit od entity"><ha-icon icon="mdi:link-variant-off"></ha-icon></button>` : ""}<button type="button" class="e3-ib" data-e3-act="pick-close" title="Zavřít" aria-label="Zavřít"><ha-icon icon="mdi:close"></ha-icon></button>`;
    ctx.appendChild(row);
    shell?.classList.add("is-picking");
    this._applyUiLanguage?.(row);
    this._e3BindPickers(row);
    this._e3PlaceCtx();
  },

  _e3ClosePick() {
    const row = this._e3(".e3-ctx-pick");
    if (!row) return false;
    row.remove();
    this._e3("[data-e3-shell]")?.classList.remove("is-picking");
    this._e3PlaceCtx();
    return true;
  },

  // Rychlé první kroky z prázdného plátna.
  _e3Quick(kind) {
    const presets = {
      text: ["text", "", { text: "Nadpis", fontSize: 28, fontWeight: "900", h: 13, variant: "heading", label: "Nadpis" }, "text"],
      value: ["text", "", { text: "24,5 °C", fontSize: 32, fontWeight: "900", h: 16, variant: "value", label: "Hodnota (číslo, stav)" }, "entity"],
      icon: ["icon", "star", {}, ""],
      shape: ["rect", "", { variant: "outline" }, ""],
    };
    const p = presets[kind];
    if (!p) return;
    this._e3AfterAdd = p[3];
    this._addTemplateEditorElement(p[0], p[1], null, p[2]);
  },

  _e3ReplaceImage(file) {
    const item = this._templateEditorElement?.();
    if (!item || item.type !== "image") return;
    this._e3ReplaceId = item.id;
    this._importTemplateEditorImage(file);
  },

  _e3FocusText() {
    const field = this._e3("[data-e3-text]");
    if (!field) { this._e3OpenPanel("props"); return false; }
    field.focus({ preventScroll: true });
    field.select?.();
    return true;
  },

  _e3OpenPanel(which) {
    const shell = this._e3("[data-e3-shell]");
    if (!shell) return;
    if (this._e3IsDock()) { this._e3SheetOpen = true; shell.classList.add("is-sheet-open"); }
    const sec = which === "layers" ? this._e3("[data-e3-sec=layers]") : null;
    if (sec) { sec.open = true; sec.scrollIntoView?.({ block: "nearest" }); }
    else this._e3("[data-e3-panel]")?.scrollTo?.({ top: 0 });
  },

  // Nastavení šablony a zdroje dat: bez výběru panel ukazuje právě tuto sekci.
  _e3OpenData() {
    this._e3CloseMenu();
    const reveal = () => {
      const sec = this._e3("[data-e3-sec=data]");
      if (sec) { sec.open = true; sec.scrollIntoView?.({ block: "nearest" }); }
      if (this._e3IsDock()) { this._e3SheetOpen = true; this._e3("[data-e3-shell]")?.classList.add("is-sheet-open"); }
    };
    if (this._selectedTemplateEditorElementId || this._selectedTemplatePart) {
      this._selectedTemplateEditorElementId = ""; this._selectedTemplatePart = "";
      this._render(); this._paint();
    }
    reveal();
  },

  // ----------------------------------------------------- úpravy prvku ---
  _e3Patch(patch, { key = "", render = true } = {}) {
    const item = this._templateEditorElement?.();
    if (!item) return null;
    const now = Date.now();
    if (!(key && key === this._e3PatchKey && now - (this._e3PatchAt || 0) < 1500)) this._pushTemplateHistory?.();
    this._e3PatchKey = key; this._e3PatchAt = now;
    Object.assign(item, patch);
    item.w = clamp(Number(item.w || 2), 2, 100);
    item.h = clamp(Number(item.h || 2), 2, 100);
    item.x = clamp(Number(item.x || 0), 0, 100 - item.w);
    item.y = clamp(Number(item.y || 0), 0, 100 - item.h);
    this._templateSaveResult = null;
    if (render) { this._render(); this._paint(); } else this._e3Touch();
    return item;
  },

  _e3OnInput(event, final) {
    if (this._e3wInput?.(event, final)) return;
    const multiField = event.target.closest?.("[data-e3-mprop]");
    if (multiField) { this._e3OnMultiInput(multiField, final); return; }
    const el = event.target.closest?.("[data-e3-prop],[data-e3-geo]");
    if (!el) {
      const nameInput = event.target.closest?.("[data-e3-icon-name]");
      if (nameInput && final) { /* použije se tlačítkem */ }
      if (event.target.matches?.("[data-e3-search]")) this._e3OnSearch(event.target, final);
      return;
    }
    const item = this._templateEditorElement?.();
    if (!item) return;
    if (el.dataset.e3Geo) {
      if (!final) return;
      const { shape } = this._e3Ref();
      const prop = el.dataset.e3Geo;
      const dim = prop === "x" || prop === "w" ? shape.width : shape.height;
      this._e3Patch({ [prop]: (Number(el.value) * 100) / dim }, { key: `geo-${prop}`, render: true });
      return;
    }
    const prop = el.dataset.e3Prop;
    if (el.type === "checkbox") { this._e3Patch({ [prop]: el.checked }, { render: true }); return; }
    if (el.type === "range") {
      const v = Number(el.value);
      this._e3Patch({ [prop]: v }, { key: prop, render: false });
      this.shadowRoot.querySelectorAll(`[data-e3-prop="${prop}"]`).forEach((o) => { if (o !== el) o.value = v; });
      const node = this._e3(`[data-e3-art] [data-template-overlay-id="${CSS.escape(item.id)}"]`);
      const vars = { fontSize: "--element-font-size", strokeWidth: "--element-stroke-width", radius: "--element-radius" };
      if (node && vars[prop] && TEXT_TYPES.concat(["rect", "circle"]).includes(item.type)) node.style.setProperty(vars[prop], `${v}px`);
      if (final) { this._render(); this._paint(); }
      return;
    }
    const numeric = NUMERIC.has(prop);
    const textual = el.tagName === "TEXTAREA" || (el.tagName === "INPUT" && (el.type === "text" || el.type === "search"));
    if (!final && !textual) return;
    const value = numeric ? Number(el.value) : el.value;
    if (numeric && !Number.isFinite(value)) return;
    if (prop === "text") {
      const normalized = this._templateTextLines ? this._templateTextLines(value).join("\n") : value;
      if (item.text === normalized) return;
      this._e3Patch({ text: normalized }, { key: "text", render: false });
      this.shadowRoot.querySelectorAll('[data-e3-prop="text"]').forEach((o) => { if (o !== el) o.value = value; });
      const node = this._e3(`[data-e3-art] [data-template-overlay-id="${CSS.escape(item.id)}"]`);
      if (node && TEXT_TYPES.includes(item.type)) node.querySelector(":scope > span:not(.template-overlay-selection)")?.replaceChildren(document.createTextNode(normalized || item.label || ""));
      if (final && !TEXT_TYPES.includes(item.type)) { this._render(); this._paint(); }
      this._e3SyncFrame();
      return;
    }
    if (prop === "entityAttribute") {
      this._e3Patch({ entityAttribute: value }, { key: prop, render: false });
      if (final) { this._refreshTemplateEntityElements?.(); this._render(); this._paint(); }
      return;
    }
    // Ostatní: použije se po dopsání (change) a stránka se přestaví.
    if (final) this._e3Patch({ [prop]: value }, { key: prop, render: true });
    else this._e3Patch({ [prop]: value }, { key: prop, render: false });
  },

  _e3OnSearch(input, _final) {
    const q = input.value || "";
    const was = this._e3Add || {};
    if (q && was.cat !== "*") {
      this._e3Add = { cat: "*", q, from: was.cat || "" };
      this._e3PendingFocus = "#e3-search";
      this._render(); this._paint();
      return;
    }
    if (!q && was.cat === "*") {
      this._e3Add = { cat: was.from || "", q: "" };
      this._e3PendingFocus = "#e3-search";
      this._render(); this._paint();
      return;
    }
    this._e3Add = { ...was, q };
    this._e3FilterTiles(q);
  },

  _e3Order(dir) {
    const index = (this._templateEditorElements || []).findIndex((item) => item.id === this._selectedTemplateEditorElementId);
    if (index < 0 && this._selectedTemplatePart) {
      const adj = this._templateElementAdjustments?.[this._selectedTemplatePart];
      if (!adj) return;
      this._pushTemplateHistory?.();
      adj.order = dir === "front" ? 100 : -100;
      this._render(); this._paint();
      return;
    }
    if (index < 0) return;
    this._pushTemplateHistory?.();
    const [item] = this._templateEditorElements.splice(index, 1);
    if (dir === "front") this._templateEditorElements.push(item); else this._templateEditorElements.unshift(item);
    this._render(); this._paint();
  },

  // Kliknutí na prvky lišty a panelu (delegované z kořene editoru).
  _e3PropsAct(act, el, _event, item) {
    const d = el.dataset;
    switch (act) {
      case "add": {
        if (this._e3Add) this._e3Add = null; else this._e3Add = { cat: "", q: "" };
        this._e3ClosePop();
        this._render(); this._paint();
        if (this._e3Add && window.innerWidth >= 900) (this._e3("[data-e3p-search]") || this._e3("[data-e3-search]"))?.focus?.({ preventScroll: true });
        break;
      }
      case "add-close": this._e3Add = null; this._render(); this._paint(); break;
      case "add-back": this._e3Add = { cat: "", q: "", view: "widgets" }; this._render(); this._paint(); break;
      case "add-cat": this._e3Add = d.cat === "widget" ? { cat: "", q: "", view: "widgets" } : d.cat === "block" ? { cat: "", q: "", view: "legacy" } : { cat: "", q: "", view: "basic", sub: d.cat }; this._render(); this._paint(); break;
      case "panel": this._e3OpenPanel("props"); break;
      case "deselect": this._selectedTemplateEditorElementId = ""; this._selectedTemplatePart = ""; this._e3Multi = []; this._render(); this._paint(); break;
      case "size": if (item) this._e3Patch({ fontSize: clamp(Math.round(Number(item.fontSize || 16)) + Number(d.d) * (Number(item.fontSize) >= 40 ? 4 : 2), 6, 120) }, { render: true }); break;
      case "bold": if (item) this._e3Patch({ fontWeight: Number(item.fontWeight || 400) >= 700 ? "400" : "700" }); break;
      case "weight": if (item) this._e3Patch({ fontWeight: d.v }); break;
      case "align": if (item) this._e3Patch({ textAlign: d.v }); break;
      case "variant": if (item) this._e3Patch({ variant: d.v }); break;
      case "thick": {
        if (!item) break;
        if (item.type === "line") {
          const { shape } = this._e3Ref();
          const step = (100 / shape.height) * Number(d.d);
          this._e3Patch({ h: clamp(item.h + step, 100 / shape.height, 20) });
        } else this._e3Patch({ strokeWidth: clamp(Math.round(Number(item.strokeWidth || 0)) + Number(d.d), 0, 12) });
        break;
      }
      case "rounded": if (item) this._e3Patch({ radius: Number(item.radius) > 0 ? 0 : 12 }); break;
      case "pop-color": this._e3OpenPop("color", el, { prop: d.prop, none: !!d.none, part: !!d.part }); break;
      case "color-set": this._e3ClosePop(); if (item) this._e3Patch({ [d.prop]: d.val }); break;
      case "part-color-set": {
        const adj = this._templateElementAdjustments?.[this._selectedTemplatePart];
        if (!adj) break;
        this._e3ClosePop();
        this._pushTemplateHistory?.();
        adj.color = d.val;
        this._render(); this._paint();
        break;
      }
      case "pop-icon": this._e3OpenPop("icon", el); break;
      case "icon-set": this._e3ClosePop(); if (item) this._e3Patch({ icon: d.icon }); break;
      case "icon-name": {
        const name = String(this._e3("[data-e3-icon-name]")?.value || "").trim().replace(/^mdi:/, "");
        this._e3ClosePop();
        if (item && name) this._e3Patch({ icon: name });
        break;
      }
      case "pop-entity": this._e3ToggleCtxPick(); break;
      case "quick": this._e3Quick(d.q); break;
      case "entity-clear": this._e3SetEntity(""); break;
      case "pop-image": this._e3OpenPop("image", el); break;
      case "image-upload": this._e3("#e3ReplaceImage")?.click(); break;
      case "image-lib": {
        const asset = (this._templateImageLibrary || []).find((a) => a.id === d.id);
        if (asset && item) { this._e3ReplaceId = item.id; this._e3ClosePop(); this._insertTemplateLibraryImage(asset); }
        break;
      }
      case "order": this._e3Order(d.d); break;
      case "rot": if (item) this._e3Patch({ rotation: ((Number(item.rotation || 0) + Number(d.d) + 180) % 360 + 360) % 360 - 180 }); break;
      case "orient": {
        if (!item) break;
        const cx = item.x + item.w / 2, cy = item.y + item.h / 2;
        const { shape } = this._e3Ref();
        // Prohodí šířku a výšku v pixelech displeje (ne v procentech), ať je tvar opravdu otočený.
        const wpx = (item.w * shape.width) / 100, hpx = (item.h * shape.height) / 100;
        const w = clamp((hpx * 100) / shape.width, 2, 100), h = clamp((wpx * 100) / shape.height, 2, 100);
        this._e3Patch({ w, h, x: clamp(cx - w / 2, 0, 100 - w), y: clamp(cy - h / 2, 0, 100 - h) });
        break;
      }
      case "align-canvas": {
        if (!item) break;
        const a = d.a;
        const patch = {};
        if (a === "left") patch.x = 0; else if (a === "hcenter") patch.x = (100 - item.w) / 2; else if (a === "right") patch.x = 100 - item.w;
        else if (a === "top") patch.y = 0; else if (a === "vcenter") patch.y = (100 - item.h) / 2; else if (a === "bottom") patch.y = 100 - item.h;
        this._e3Patch(patch);
        break;
      }
      case "layer-move": {
        const list = this._templateEditorElements || [];
        const index = list.findIndex((entry) => entry.id === d.id);
        const target = d.d === "up" ? index + 1 : index - 1;
        if (index < 0 || target < 0 || target >= list.length) break;
        this._pushTemplateHistory?.();
        [list[index], list[target]] = [list[target], list[index]];
        this._render(); this._paint();
        break;
      }
      case "layer-del": {
        this._pushTemplateHistory?.();
        this._templateEditorElements = (this._templateEditorElements || []).filter((entry) => entry.id !== d.id);
        if (this._selectedTemplateEditorElementId === d.id) this._selectedTemplateEditorElementId = "";
        this._render(); this._paint();
        break;
      }
      case "part-select": this._selectedTemplateEditorElementId = ""; this._selectedTemplatePart = d.key; this._render(); this._paint(); break;
      case "part-hide": {
        const adj = this._templateElementAdjustments?.[this._selectedTemplatePart];
        if (!adj) break;
        this._pushTemplateHistory?.(); adj.hidden = true; this._selectedTemplatePart = "";
        this._render(); this._paint();
        break;
      }
      case "part-toggle": {
        const adj = this._templateElementAdjustments ||= {};
        adj[d.key] ||= { x: 0, y: 0, scale: 1 };
        this._pushTemplateHistory?.();
        adj[d.key][d.k] = !adj[d.key][d.k];
        this._render(); this._paint();
        break;
      }
      case "part-reset": {
        const key = String(this._selectedTemplatePart || "");
        if (!key) break;
        this._pushTemplateHistory?.();
        this._templateElementAdjustments[key] = { x: 0, y: 0, scale: 1, rotation: 0 };
        this._render(); this._paint();
        break;
      }
      default: break;
    }
  },
};
