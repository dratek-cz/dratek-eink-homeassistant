// Editor šablon v3 - náhledy prvků (miniatury), nabídka „Přidat“, Vrstvy a pravý panel Vlastnosti.
//
// Miniatura prvku je věrný výřez toho, co se na plátno opravdu vloží: stejné vykreslení jako na plátně
// (_renderTemplateEditorOverlays), jen zmenšené transformací a vystředěné v pevné světlé dlaždici.
// Žádné bitmapy, takže text i čáry jsou ostré a v barvách palety aktuálního displeje.

import { E3_VIEWPORTS, E3_TYPE_ICONS, E3_TYPE_NAMES, e3esc } from "./panel-editor-v3.mixin.js?v=e3-3";

const ENTITY_TYPES = ["text", "chart", "gauge", "signal", "slider"];
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const strip = (value) => String(value || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// [id, ikona, název, popis, kategorie původní palety]
const CATEGORIES = [
  ["widget", "view-grid-plus-outline", "Widgety", "Hotové, pěkné, vázané na entity", []],
  ["text", "format-text", "Text", "Nadpis, popisek, odstavec", ["text"]],
  ["value", "home-assistant", "Hodnota z Home Assistantu", "Teplota, stav, cena…", []],
  ["icon", "emoticon-outline", "Ikona", "Symboly a piktogramy", ["icons"]],
  ["shape", "shape-outline", "Tvar", "Obdélník, kruh, čára", ["shapes"]],
  ["image", "image-outline", "Obrázek", "Nahrát nebo z knihovny", ["images"]],
  ["chart", "chart-box-outline", "Starší ukazatele a grafy", "Dřívější průběh, ukazatel a signalizace", ["charts", "gauges", "controls"]],
  ["code", "qrcode", "Kód", "QR kód, čárový kód", ["codes"]],
  ["block", "view-dashboard-variant-outline", "Starší bloky", "Dosavadní hotové bloky (většinu nahrazují widgety)", ["blocks"]],
];
const SUBTITLES = { charts: "Grafy", gauges: "Ukazatele", controls: "Signalizace" };

const VALUE_ITEMS = [
  ["text", "numeric", "Hodnota (číslo, stav)", { text: "24,5 °C", fontSize: 32, fontWeight: "900", h: 16, variant: "value" }],
  ["text", "format-text", "Text ze stavu", { text: "Stav", fontSize: 20, fontWeight: "700", variant: "variable" }],
];

export const editorV3ViewsMixin = {
  // ------------------------------------------------------------ miniatury ---
  // Vykreslí jeden prvek (z předvolby palety nebo uložený) do pevné dlaždice boxW × boxH.
  _e3ThumbInner(source, boxW, boxH) {
    const { shape, refW, refH } = this._e3Ref();
    let item;
    try {
      item = this._normalizeTemplateEditorElement({ ...source, id: "e3thumb", x: 0, y: 0 });
      // stejné úpravy tvaru jako při vložení na plátno
      if (source.__fresh) {
        const type = item.type;
        if (["icon", "circle", "qr"].includes(type) || (type === "chart" && item.variant === "donut") || (type === "gauge" && ["ring", "semicircle"].includes(item.variant))) this._fitTemplateElementVisualAspect(item, 1);
        if (type === "block" && this._templateBlockSpec?.(item.blockKind)?.square) this._fitTemplateElementVisualAspect(item, 1);
      }
      // Text se v miniatuře zmenší na svůj obsah, ať je čitelný (na plátně má prvek šířku podle potřeby).
      if (["text", "button"].includes(item.type) && item.text) {
        const lines = String(item.text).split("\n");
        const longest = Math.max(...lines.map((l) => l.length), 1);
        const { refW: rw, refH: rh } = this._e3Ref();
        const wpx = Math.min(rw * 0.92, longest * item.fontSize * 0.62 + (item.type === "button" ? 48 : 24));
        const hpx = lines.length * item.fontSize * 1.25 + 10;
        item.w = clamp((wpx / rw) * 100, 6, 100);
        item.h = clamp((hpx / rh) * 100, 4, 100);
      }
      item.x = 0; item.y = 0;
    } catch (_e) { return ""; }
    const ew = Math.max(4, (item.w / 100) * refW), eh = Math.max(4, (item.h / 100) * refH);
    const k = Math.min(boxW * 0.9 / ew, boxH * 0.86 / eh, 1.8);
    let markup = "";
    try {
      markup = this._renderTemplateEditorOverlays({ id: "e3-thumb", editor_elements: [item] }, this._displayTemplateOrientation, 0, shape.width, shape.height) || "";
    } catch (_e) { markup = ""; }
    markup = markup
      .replace(/ data-template-overlay-id="[^"]*"/g, "").replace(/ tabindex="0"/g, "").replace(/ role="button"/g, "")
      .replace(/<span class="template-overlay-selection">.*?<\/span>/g, "");
    const tx = (boxW - ew * k) / 2, ty = (boxH - eh * k) / 2;
    return `<span class="e3-thumb-box" style="width:${boxW}px;height:${boxH}px"><span class="e3-thumb-in" style="width:${refW}px;height:${refH}px;transform:translate(${tx.toFixed(1)}px,${ty.toFixed(1)}px) scale(${k.toFixed(4)})">${markup}</span></span>`;
  },

  _e3Thumb(source, boxW = 150, boxH = 84, extraClass = "") {
    const fixed = extraClass.includes("is-mini");
    // Široký hotový blok se v 56 px miniatuře nedá přečíst; ukáže se ikona typu.
    if (fixed && source.type === "block") return `<span class="e3-thumb is-mini is-icon" style="width:${boxW}px;aspect-ratio:${boxW}/${boxH}" aria-hidden="true"><ha-icon icon="mdi:${e3esc(source.icon && source.icon !== "undefined" ? source.icon : "view-dashboard-variant-outline")}"></ha-icon></span>`;
    this._e3ThumbCache ||= new Map();
    const compact = JSON.stringify(source, (_k, v) => (typeof v === "string" && v.length > 200 ? `${v.length}:${v.slice(0, 30)}:${v.slice(-30)}` : v));
    const key = `${this._e3ViewportKey()}|${this._displayPaletteKey?.()}|${boxW}x${boxH}|${compact}`;
    let html = this._e3ThumbCache.get(key);
    if (html === undefined) {
      html = this._e3ThumbInner(source, boxW, boxH);
      if (this._e3ThumbCache.size > 400) this._e3ThumbCache.clear();
      // Ikony se načítají za běhu; prázdný výsledek se neukládá, ať se po jejich příchodu vykreslí znovu.
      if (!/<svg[^>]*><\/svg>/.test(html)) this._e3ThumbCache.set(key, html);
    }
    return `<span class="e3-thumb ${extraClass}" data-bw="${boxW}" style="${fixed ? `width:${boxW}px;` : ""}aspect-ratio:${boxW}/${boxH}" aria-hidden="true">${html}</span>`;
  },

  // ---------------------------------------------------- katalog a dlaždice ---
  // Předvolby se berou z původní palety (jediný zdroj pravdy), zobrazují se ale novými náhledy.
  _e3CatPalette(key) {
    const previous = this._templateElementPaletteCategory;
    this._templateElementPaletteCategory = key;
    try { return this._renderTemplateElementPalette() || ""; } finally { this._templateElementPaletteCategory = previous; }
  },

  _e3Catalog(key) {
    this._e3CatalogCache ||= new Map();
    const ck = `${key}|${this._e3ViewportKey()}`;
    if (this._e3CatalogCache.has(ck)) return this._e3CatalogCache.get(ck);
    const tpl = document.createElement("template");
    tpl.innerHTML = this._e3CatPalette(key);
    const read = (root) => [...root.querySelectorAll("[data-template-editor-tool]")].map((b) => {
      let preset = {};
      try { preset = JSON.parse(b.dataset.templateEditorPreset || "{}"); } catch (_e) { preset = {}; }
      const label = preset.label || [...b.querySelectorAll("span")].at(-1)?.textContent?.trim() || E3_TYPE_NAMES[b.dataset.templateEditorTool] || "Prvek";
      return { type: b.dataset.templateEditorTool, icon: b.dataset.templateEditorIcon || "", preset, label };
    });
    const groups = [];
    const blockGroups = [...tpl.content.querySelectorAll(".template-block-group")];
    if (blockGroups.length) blockGroups.forEach((g) => groups.push({ title: g.querySelector("small")?.textContent?.trim() || "", items: read(g) }));
    else groups.push({ title: "", items: read(tpl.content) });
    this._e3CatalogCache.set(ck, groups);
    return groups;
  },

  // Dlaždice mají šířku podle mřížky; vnitřní pevný výřez se zmenší, aby seděl.
  _e3FitThumbs(scope = this.shadowRoot) {
    scope?.querySelectorAll?.(".e3-thumb[data-bw]").forEach((t) => {
      const box = t.firstElementChild;
      const bw = Number(t.dataset.bw) || 150;
      const w = t.clientWidth;
      if (!box || !w) return;
      const f = w / bw;
      box.style.transform = Math.abs(f - 1) > 0.005 ? `scale(${f.toFixed(4)})` : "";
    });
  },

  _e3TileHtml({ type, icon, preset, label }, wide = false) {
    const body = type === "icon"
      ? `<span class="e3-thumb is-icon" style="aspect-ratio:150/84"><ha-icon icon="mdi:${e3esc(icon || preset.icon || "star")}"></ha-icon></span>`
      : this._e3Thumb({ type, ...preset, __fresh: true }, wide ? 296 : 150, wide ? 64 : 84);
    return `<button type="button" class="e3-tile ${wide ? "is-wide" : ""}" draggable="true" data-template-editor-tool="${e3esc(type)}" data-template-editor-icon="${e3esc(icon)}" data-template-editor-preset="${e3esc(JSON.stringify(preset))}" data-e3-label="${e3esc(label)}" title="${e3esc(label)}">${body}<span class="e3-tile-name">${e3esc(label)}</span></button>`;
  },

  _e3ValueTiles() {
    const items = VALUE_ITEMS.map(([type, icon, label, preset]) => ({ type, icon: "", preset: { ...preset, label }, label }));
    return `<p class="e3-empty-note">Vložte prvek a vyberte entitu (teploměr, spotřeba, stav dveří…). Hodnota se na displeji sama aktualizuje.</p>
      <div class="e3-tiles">${items.map((it) => this._e3TileHtml(it).replace("<button ", '<button data-e3-after="entity" ')).join("")}</div>`;
  },

  _e3ImagesHtml() {
    const assets = this._templateImageLibrary || [];
    return `<div class="e3-tiles">
      <button type="button" class="e3-tile" data-template-editor-import data-e3-label="Nahrát obrázek"><span class="e3-thumb is-icon" style="aspect-ratio:150/84"><ha-icon icon="mdi:image-plus"></ha-icon></span><span class="e3-tile-name">Nahrát obrázek</span></button>
      <input id="templateEditorImage" type="file" accept="image/*" hidden>
      ${assets.map((asset) => `<span class="e3-tile-wrap" data-e3-label="${e3esc(asset.name || "obrázek")}"><button type="button" class="e3-tile" data-template-library-image="${e3esc(asset.id)}" title="${e3esc(asset.name || "")}"><span class="e3-thumb" style="aspect-ratio:150/84"><img src="${e3esc(this._paletteImageSrc(asset))}" alt=""></span><span class="e3-tile-name">${e3esc(asset.name || "Obrázek")}</span></button><button type="button" class="e3-tile-x" data-template-library-remove="${e3esc(asset.id)}" title="Odebrat z knihovny" aria-label="Odebrat z knihovny"><ha-icon icon="mdi:close"></ha-icon></button></span>`).join("")}
    </div>${assets.length ? "" : `<p class="e3-empty-note">Knihovna je zatím prázdná. Nahrané obrázky se zde uloží pro další použití.</p>`}`;
  },

  _e3CatBody(id) {
    const def = CATEGORIES.find(([cid]) => cid === id);
    if (!def) return "";
    if (id === "widget") return this._e3wGalleryHtml();
    if (id === "block") return `<div class="e3w-note">${e3esc(this._e3Tr("Většinu těchto bloků nahrazují widgety: jsou hezčí, přizpůsobí se velikosti a vážou se na entity. Bloky zůstávají kvůli starším šablonám a pro tvary, které widgety zatím nemají."))} <button type="button" class="e3-btn" data-e3-act="add-cat" data-cat="widget"><ha-icon icon="mdi:view-grid-plus-outline"></ha-icon>${e3esc(this._e3Tr("Widgety"))}</button></div>${this._e3CatBodyLegacy(id)}`;
    return this._e3CatBodyLegacy(id);
  },

  _e3CatBodyLegacy(id) {
    const def = CATEGORIES.find(([cid]) => cid === id);
    if (!def) return "";
    if (id === "value") return this._e3ValueTiles();
    if (id === "image") return this._e3ImagesHtml();
    return def[4].map((key) => {
      const sub = SUBTITLES[key] ? `<div class="e3-group-title">${SUBTITLES[key]}</div>` : "";
      const wide = key === "blocks";
      const groups = this._e3Catalog(key).map((g) => `${g.title ? `<div class="e3-group-title">${e3esc(g.title)}</div>` : ""}<div class="e3-tiles ${wide ? "is-wide" : ""}">${g.items.map((it) => this._e3TileHtml(it, wide)).join("")}</div>`).join("");
      return sub + groups;
    }).join("");
  },

  _e3Categories() { return CATEGORIES; },

  // Okno "Přidat": velký výběr widgetů (panel-editor-widgets-picker.mixin.js). Dřívější popover níže zůstává jako záloha.
  _e3AddHtml() {
    if (this._e3pHtml) return this._e3pHtml();
    return this._e3AddHtmlPopover();
  },

  _e3AddHtmlPopover() {
    const add = this._e3Add || {};
    const cat = add.cat === "" && !add.root ? "widget" : (add.cat || "");
    const q = add.q || "";
    let title = "Přidat prvek", body = "";
    if (cat === "*") {
      title = "Hledání";
      body = CATEGORIES.map(([id, , label]) => `<div data-e3-searchgroup><div class="e3-group-title is-cat">${label}</div>${this._e3CatBody(id)}</div>`).join("") + `<p class="e3-empty-note" data-e3-noresult hidden>Nic nenalezeno.</p>`;
    } else if (cat) {
      const def = CATEGORIES.find(([id]) => id === cat);
      title = def ? def[2] : title;
      body = this._e3CatBody(cat);
    } else {
      body = `<div class="e3-cats">${CATEGORIES.map(([id, icon, label, hint]) => `<button type="button" class="e3-cat" data-e3-act="add-cat" data-cat="${id}"><ha-icon icon="mdi:${icon}"></ha-icon>${label}<small>${hint}</small></button>`).join("")}</div>`;
    }
    return `<div class="e3-add-pop" data-e3-addpop role="dialog" aria-label="Přidat prvek">
      <div class="e3-add-head">${cat && cat !== "*" ? this._e3Ib("add-back", cat === "widget" ? "shape-plus" : "arrow-left", cat === "widget" ? "Základní prvky a další kategorie" : "Zpět na výběr") : ""}<strong>${title}</strong>${this._e3Ib("add-close", "close", "Zavřít")}</div>
      <label class="e3-search"><ha-icon icon="mdi:magnify"></ha-icon><input type="search" id="e3-search" data-e3-search placeholder="Hledat prvek…" aria-label="Hledat prvek" value="${e3esc(q)}" autocomplete="off"></label>
      <div class="e3-add-body" data-scroll-key="e3-add">${body}</div>
    </div>`;
  },

  _e3FilterTiles(query) {
    const q = strip(query).trim();
    const body = this._e3(".e3-add-body");
    if (!body) return;
    let any = false;
    body.querySelectorAll("[data-e3-searchgroup]").forEach((group) => {
      let groupAny = false;
      group.querySelectorAll(".e3-tile, .e3-tile-wrap").forEach((tile) => {
        if (tile.closest(".e3-tile-wrap") && tile !== tile.closest(".e3-tile-wrap")) return;
        const hay = strip(`${tile.dataset.e3Label || ""} ${tile.textContent} ${tile.dataset.templateEditorIcon || ""}`);
        const hit = !q || hay.includes(q);
        tile.hidden = !hit;
        if (hit) groupAny = true;
      });
      group.querySelectorAll(".e3-tiles").forEach((g) => { g.hidden = ![...g.children].some((t) => !t.hidden); });
      group.hidden = !groupAny;
      if (groupAny) any = true;
    });
    const none = body.querySelector("[data-e3-noresult]");
    if (none) none.hidden = any;
  },

  // ---------------------------------------------------------------- Vrstvy ---
  _e3LayersHtml() {
    const elements = this._templateEditorElements || [];
    const selectedIds = new Set(this._e3SelIds?.() || [String(this._selectedTemplateEditorElementId || "")]);
    const rows = [...elements].reverse().map((item, index, all) => `<li class="e3-layer ${selectedIds.has(item.id) ? "is-selected" : ""}" draggable="true" data-e3-act="select" data-id="${e3esc(item.id)}" data-e3-lid="${e3esc(item.id)}" role="button" tabindex="0" aria-label="${e3esc(this._e3ElementLabel(item))}">
        ${this._e3Thumb(item, 56, 36, "is-mini")}
        <span class="e3-layer-name"><b>${e3esc(this._e3ElementLabel(item))}</b><small><ha-icon icon="mdi:${E3_TYPE_ICONS[item.type] || "shape-outline"}"></ha-icon>${e3esc(E3_TYPE_NAMES[item.type] || item.type)}</small></span>
        <span class="e3-lact">
          <button type="button" class="e3-ib" data-e3-act="layer-move" data-d="up" data-id="${e3esc(item.id)}" title="Výš" aria-label="Posunout výš" ${index === 0 ? "disabled" : ""}><ha-icon icon="mdi:arrow-up"></ha-icon></button>
          <button type="button" class="e3-ib" data-e3-act="layer-move" data-d="down" data-id="${e3esc(item.id)}" title="Níž" aria-label="Posunout níž" ${index === all.length - 1 ? "disabled" : ""}><ha-icon icon="mdi:arrow-down"></ha-icon></button>
          <button type="button" class="e3-ib is-danger" data-e3-act="layer-del" data-id="${e3esc(item.id)}" title="Smazat" aria-label="Smazat"><ha-icon icon="mdi:trash-can-outline"></ha-icon></button>
        </span>
      </li>`).join("");
    return `${rows ? `<div class="e3-lbl2">Prvky na plátně <span class="e3-muted">(přetažením změníte pořadí)</span></div><ul class="e3-layers" data-e3-layer-list>${rows}</ul>` : `<p class="e3-empty-note">Na plátně zatím nejsou žádné vlastní prvky.</p>`}
      <div class="e3-lbl2">Části hotové šablony</div>
      <ul class="e3-layers" data-e3-parts-list></ul>`;
  },

  _e3BindLayerDrag(shell) {
    let dragId = "";
    shell.addEventListener("dragstart", (event) => {
      const li = event.target.closest?.("[data-e3-lid]");
      if (!li) return;
      dragId = li.dataset.e3Lid;
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData("text/plain", dragId);
      li.classList.add("is-dragging");
    });
    shell.addEventListener("dragover", (event) => {
      const li = event.target.closest?.("[data-e3-lid]");
      if (!li || !dragId) return;
      event.preventDefault();
      shell.querySelectorAll(".e3-layer.is-over").forEach((n) => { if (n !== li) n.classList.remove("is-over"); });
      li.classList.toggle("is-over", li.dataset.e3Lid !== dragId);
    });
    shell.addEventListener("dragend", () => { dragId = ""; shell.querySelectorAll(".e3-layer.is-over,.e3-layer.is-dragging").forEach((n) => n.classList.remove("is-over", "is-dragging")); });
    shell.addEventListener("drop", (event) => {
      const li = event.target.closest?.("[data-e3-lid]");
      if (!li || !dragId) return;
      event.preventDefault();
      const list = this._templateEditorElements || [];
      const from = list.findIndex((e) => e.id === dragId);
      const to = list.findIndex((e) => e.id === li.dataset.e3Lid);
      dragId = "";
      if (from < 0 || to < 0 || from === to) return;
      this._pushTemplateHistory?.();
      const [moved] = list.splice(from, 1);
      list.splice(to, 0, moved);
      this._render(); this._paint();
    });
  },

  // Části hotové šablony se zjistí z kreslení plátna, proto se seznam plní až po vykreslení.
  _e3FillParts() {
    const list = this._e3("[data-e3-parts-list]");
    if (!list) return;
    const parts = [...this.shadowRoot.querySelectorAll("[data-e3-art] [data-template-editable-part]")];
    if (!parts.length) {
      list.innerHTML = `<li class="e3-empty-note" style="list-style:none">${this._e3Tr("Tato šablona nemá samostatně upravitelné části.")}</li>`;
      return;
    }
    const selected = String(this._selectedTemplatePart || "");
    const tr = (v) => this._e3Tr(v);
    list.innerHTML = parts.map((node, index) => {
      const key = node.dataset.templateEditablePart || "";
      const adj = this._templateElementAdjustments?.[key] || {};
      const text = String(node.textContent || "").replace(/\s+/g, " ").trim();
      const label = text ? (text.length > 30 ? `${text.slice(0, 29)}…` : text) : `${tr("Část šablony")} ${index + 1}`;
      return `<li class="e3-layer ${selected === key ? "is-selected" : ""} ${adj.hidden ? "is-hidden" : ""}" data-e3-act="part-select" data-key="${e3esc(key)}" role="button" tabindex="0">
        <span class="e3-thumb is-mini is-icon" style="width:56px;aspect-ratio:56/36"><ha-icon icon="mdi:vector-selection"></ha-icon></span>
        <span class="e3-layer-name"><b>${e3esc(label)}</b><small>${tr("Část šablony")} ${index + 1}${adj.locked ? ` · ${tr("zamčeno")}` : ""}${adj.hidden ? ` · ${tr("skryto")}` : ""}</small></span>
        <span class="e3-lact">
          <button type="button" class="e3-ib" data-e3-act="part-toggle" data-k="hidden" data-key="${e3esc(key)}" title="${tr(adj.hidden ? "Zobrazit" : "Skrýt")}" aria-label="${tr(adj.hidden ? "Zobrazit" : "Skrýt")}"><ha-icon icon="mdi:${adj.hidden ? "eye-off-outline" : "eye-outline"}"></ha-icon></button>
          <button type="button" class="e3-ib" data-e3-act="part-toggle" data-k="locked" data-key="${e3esc(key)}" title="${tr(adj.locked ? "Odemknout" : "Zamknout")}" aria-label="${tr(adj.locked ? "Odemknout" : "Zamknout")}"><ha-icon icon="mdi:${adj.locked ? "lock-outline" : "lock-open-variant-outline"}"></ha-icon></button>
        </span>
      </li>`;
    }).join("");
  },

  // ----------------------------------------------------------- ovládací prvky ---
  _e3Field(label, inner, cls = "") { return `<div class="e3-field ${cls}"><span class="e3-flabel">${label}</span>${inner}</div>`; },

  _e3Seg(act, items, current, extra = "") {
    return `<div class="e3-seg" role="group">${items.map(([v, label, icon, title]) => `<button type="button" class="${String(current) === String(v) ? "is-on" : ""}" data-e3-act="${act}" data-v="${v}" ${extra} aria-pressed="${String(current) === String(v)}" ${title ? `title="${e3esc(title)}" aria-label="${e3esc(title)}"` : ""}>${icon ? `<ha-icon icon="mdi:${icon}"></ha-icon>` : ""}${label ? `<span>${label}</span>` : ""}</button>`).join("")}</div>`;
  },

  // Posuvník s číselným polem; obě pole mají stejnou vlastnost, takže se navzájem zrcadlí.
  _e3Slider(prop, value, { min = 0, max = 100, step = 1, suffix = "" } = {}) {
    const v = Math.round(Number(value || 0) * 100) / 100;
    return `<div class="e3-slider"><input type="range" min="${min}" max="${max}" step="${step}" value="${clamp(v, min, max)}" data-e3-prop="${prop}" aria-label="${e3esc(prop)}"><span class="e3-num"><input type="number" inputmode="decimal" min="${min}" max="${max}" step="${step}" value="${v}" data-e3-prop="${prop}" aria-label="${e3esc(prop)}">${suffix ? `<small>${suffix}</small>` : ""}</span></div>`;
  },

  _e3Num(prop, value, { min = 0, max = 100, step = 1, suffix = "", attr = "data-e3-prop", label = "" } = {}) {
    return `<span class="e3-num"><input type="number" inputmode="decimal" min="${min}" max="${max}" step="${step}" value="${Math.round(Number(value || 0) * 100) / 100}" ${attr}="${prop}" aria-label="${e3esc(label || prop)}">${suffix ? `<small>${suffix}</small>` : ""}</span>`;
  },

  _e3Sec(id, title, body, { open = false, hint = "" } = {}) {
    return `<details class="e3-sec" id="e3-sec-${id}" data-e3-sec="${id}" ${open ? "open" : ""}><summary><span>${title}</span>${hint ? `<small>${hint}</small>` : ""}<ha-icon icon="mdi:chevron-down"></ha-icon></summary><div class="e3-sec-body">${body}</div></details>`;
  },

  // ------------------------------------------------------------ pravý panel ---
  _e3PanelHtml(template, item, partAdj) {
    if (item) return this._e3ItemPanel(template, item);
    if (!partAdj && this._e3IsMulti?.()) return this._e3MultiPanel(template);
    if (partAdj) return this._e3PartPanel(template, partAdj);
    return this._e3TemplatePanel(template);
  },

  // Velikost a orientace displeje jako dvě přepínací řady (stejné volby jako okno u plátna).
  _e3DisplayControls() {
    const shape = E3_VIEWPORTS[this._e3ViewportKey()];
    const tr = (v) => e3esc(this._e3Tr(v));
    const vp = (large, portrait) => (large ? (portrait ? "large-portrait" : "large") : (portrait ? "narrow" : "wide"));
    const btn = (on, v, inner) => `<button type="button" class="${on ? "is-on" : ""}" data-e3-act="viewport" data-v="${v}" aria-pressed="${on}">${inner}</button>`;
    return `${this._e3Field(tr("Velikost displeje"), `<div class="e3-seg" role="group">${btn(!shape.large, vp(false, shape.portrait), `${tr("Malý")} ${shape.portrait ? "128 × 296" : "296 × 128"}`)}${btn(shape.large, vp(true, shape.portrait), `${tr("Velký")} ${shape.portrait ? "480 × 800" : "800 × 480"}`)}</div>`)}
      ${this._e3Field(tr("Orientace"), `<div class="e3-seg" role="group">${btn(!shape.portrait, vp(shape.large, false), `<ha-icon icon="mdi:crop-landscape"></ha-icon>${tr("Na šířku")}`)}${btn(shape.portrait, vp(shape.large, true), `<ha-icon icon="mdi:crop-portrait"></ha-icon>${tr("Na výšku")}`)}</div>`)}`;
  },

  // Nic nevybráno: jen to podstatné (název, displej, orientace); zdroje dat šablony a vrstvy jsou sbalené.
  _e3TemplatePanel(template) {
    const count = (this._templateEditorElements || []).length;
    let settings = "";
    try { settings = String(this._renderTemplateSettings(template, "editor") || "").trim(); } catch (_e) { settings = ""; }
    // Vlastní prázdná šablona nemá co nastavovat: sekce se ukáže jen s řádky, možnostmi nebo návodem.
    if (!/tset-section|tset-auto|tset-guide|tset-rows/.test(settings)) settings = "";
    const name = String(this._e3PendingTitle || "").trim() || template?.title || "";
    const nameField = this._e3Field(this._e3Tr("Název šablony"), `<input type="text" maxlength="80" data-e3-title value="${e3esc(name)}" autocomplete="off" aria-label="${e3esc(this._e3Tr("Název šablony"))}">`);
    const shape = E3_VIEWPORTS[this._e3ViewportKey()];
    const summary = `<div class="e3-ph"><ha-icon icon="mdi:monitor-dashboard"></ha-icon><span><strong>${e3esc(name || template?.title || "Šablona")}</strong><small>${shape.width} × ${shape.height} px · ${count ? `${count} ${count === 1 ? "vlastní prvek" : count < 5 ? "vlastní prvky" : "vlastních prvků"}` : "bez vlastních prvků"}</small></span></div>`;
    return `${summary}<div class="e3-tip"><ha-icon icon="mdi:cursor-default-click-outline"></ha-icon><span>${e3esc(this._e3Tr("Klepněte na prvek na plátně a upravte ho přímo u něj, nebo přidejte nový."))}</span></div>
      <div class="e3-act-row"><button type="button" class="e3-btn is-primary" data-e3-act="add"><ha-icon icon="mdi:plus"></ha-icon>Přidat prvek</button><button type="button" class="e3-btn" data-e3-act="keys"><ha-icon icon="mdi:keyboard-outline"></ha-icon>Zkratky</button></div>
      ${this._e3Sec("tpl", this._e3Tr("Šablona a displej"), `${nameField}${this._e3DisplayControls()}<p class="e3-empty-note">${e3esc(this._e3Tr("Prvky se při změně přeskupí. Přesný náhled je dostupný ve velikosti vašeho displeje."))}</p>`, { open: true })}
      ${settings ? this._e3Sec("data", this._e3Tr("Zdroje dat šablony"), `<div class="e3-tset e3-legacy">${settings}</div>`, { open: true }) : ""}
      ${this._e3Sec("layers", "Prvky a vrstvy", this._e3LayersHtml(), { open: count > 0 && count <= 6, hint: count ? String(count) : "" })}`;
  },

  _e3PartPanel(template, adj) {
    const key = String(this._selectedTemplatePart || "");
    const number = Number(key.split(":").at(-1)) + 1;
    return `<div class="e3-ph"><ha-icon icon="mdi:vector-selection"></ha-icon><span><strong>${this._e3Tr("Část šablony")} ${number}</strong><small>${e3esc(template?.title || "")}</small></span>
        ${this._e3Ib("part-hide", "eye-off-outline", "Skrýt část šablony")}</div>
      <div class="e3-act-row"><button type="button" class="e3-btn" data-e3-act="part-reset"><ha-icon icon="mdi:restore"></ha-icon>Obnovit původní stav</button><button type="button" class="e3-btn" data-e3-act="deselect"><ha-icon icon="mdi:selection-off"></ha-icon>Zrušit výběr</button></div>
      ${this._e3Sec("look", "Barva, poloha a velikost", `<div class="e3-legacy is-part">${this._renderTemplatePartInspector(template)}</div>`, { open: true })}
      ${this._e3Sec("layers", "Prvky a vrstvy", this._e3LayersHtml())}`;
  },

  _e3ItemPanel(template, item) {
    const { shape } = this._e3Ref();
    const type = item.type;
    const colors = (prop, opts) => this._e3SwatchesHtml(prop, item[prop], opts);
    const input = (prop, label, ph = "", rows = 0) => this._e3Field(label, rows
      ? `<textarea rows="${rows}" data-e3-prop="${prop}" placeholder="${e3esc(ph)}">${e3esc(item[prop] || "")}</textarea>`
      : `<input type="text" data-e3-prop="${prop}" placeholder="${e3esc(ph)}" value="${e3esc(item[prop] ?? "")}">`);
    // Jedno místo pro zdroj dat: výběr entity z Home Assistantu (u prvků, které umí zobrazit hodnotu).
    const bound = ENTITY_TYPES.includes(type)
      ? `${this._e3Field(this._e3Tr("Zdroj dat (entita z Home Assistantu)"), `<ha-selector data-e3-entity="${e3esc(item.id)}"></ha-selector>`)}${item.entityId ? input("entityAttribute", "Atribut (nepovinné)", "např. temperature") : `<p class="e3-empty-note">${e3esc(this._e3Tr("Bez entity se zobrazuje ukázková hodnota."))}</p>`}`
      : "";
    // content = co prvek říká a odkud bere data; look = jak vypadá
    let content = "", look = "";
    if (type === "text" || type === "button") {
      content = `${input("text", type === "text" ? "Text" : "Popisek", "Napište text", type === "text" ? 2 : 0)}${type === "text" ? bound : ""}`;
      look = `${this._e3Field("Velikost písma", this._e3Slider("fontSize", item.fontSize, { min: 6, max: 72, suffix: "px" }))}
        <div class="e3-row">${this._e3Field("Řez písma", this._e3Seg("weight", [["400", '<span style="font-weight:400">Aa</span>', "", "Běžný"], ["700", '<span style="font-weight:700">Aa</span>', "", "Tučný"], ["900", '<span style="font-weight:700">Aa</span>', "", "Černý"]], String(item.fontWeight)))}
          ${type === "text" ? this._e3Field("Zarovnání", this._e3Seg("align", [["left", "", "format-align-left", "Vlevo"], ["center", "", "format-align-center", "Na střed"], ["right", "", "format-align-right", "Vpravo"]], item.textAlign || "center")) : ""}</div>
        ${this._e3Field("Barva", colors("color"))}
        ${this._e3Field(type === "button" ? "Výplň rámečku" : "Podklad", colors("fill", { none: true }))}`;
    } else if (type === "signal") {
      content = `${input("text", "Popisek", "Stav")}${bound}`;
      look = this._e3Field("Barva", colors("color"));
    } else if (type === "icon") {
      content = this._e3Field("Ikona", `<button type="button" class="e3-btn e3-iconpick" data-e3-act="pop-icon"><ha-icon icon="mdi:${e3esc(item.icon || "star")}"></ha-icon><span>${e3esc(item.icon || "star")}</span><ha-icon icon="mdi:chevron-down"></ha-icon></button>`);
      look = this._e3Field("Barva", colors("color"));
    } else if (type === "rect" || type === "circle") {
      look = `${this._e3Field("Výplň", colors("fill", { none: true }))}${this._e3Field("Okraj", colors("stroke"))}
        ${this._e3Field("Tloušťka okraje", this._e3Slider("strokeWidth", item.strokeWidth, { min: 0, max: 12, suffix: "px" }))}
        ${type === "rect" ? this._e3Field("Zaoblení rohů", this._e3Slider("radius", item.radius, { min: 0, max: 60, suffix: "px" })) : ""}`;
    } else if (type === "line") {
      look = this._e3Field("Barva čáry", colors("color"));
    } else if (type === "image") {
      content = `<button type="button" class="e3-btn" data-e3-act="pop-image"><ha-icon icon="mdi:image-sync-outline"></ha-icon>Nahradit obrázek</button>`;
    } else if (type === "qr" || type === "barcode") {
      content = input("text", type === "qr" ? "Obsah (text, odkaz nebo Wi-Fi)" : "Číslice (12 nebo 13)", "", type === "qr" ? 2 : 0);
      look = this._e3Field("Barva", colors("color"));
    } else if (type === "chart") {
      content = `${bound}${input("chartTitle", "Nadpis", "např. Teplota")}`;
      look = `${this._e3Field("Typ grafu", this._e3Seg("variant", [["bars", "Sloupce"], ["spark", "Trend"]], item.variant))}${this._e3Field("Barva", colors("color"))}`;
    } else if (type === "gauge") {
      content = `${bound}<div class="e3-row">${input("text", "Popisek", "Hodnota")}${input("unit", "Jednotka", "%")}</div>
        ${this._e3Field("Ukázková hodnota", this._e3Slider("value", item.value, { min: 0, max: 100, suffix: "%" }))}`;
      look = `${this._e3Field("Typ ukazatele", this._e3Seg("variant", [["ring", "Kruh"], ["dial", "Půlkruh"]], item.variant))}${this._e3Field("Barva", colors("color"))}`;
    } else if (type === "slider") {
      content = `${bound}<div class="e3-row">${input("text", "Popisek", "Průběh")}${input("unit", "Jednotka", "%")}</div>
        ${this._e3Field("Ukázková hodnota", this._e3Slider("value", item.value, { min: 0, max: 100, suffix: "%" }))}`;
      look = this._e3Field("Barva", colors("color"));
    } else if (type === "block") {
      content = `<p class="e3-empty-note">Hotový blok se nastavuje v části „Pokročilé“ níže (text, ikona, barvy, hodnoty).</p>`;
    }
    if (type === "widget") { content = ""; look = ""; }
    const W = shape.width, H = shape.height;
    const geo = `<div class="e3-geo">
        ${[["x", "X", (item.x * W) / 100, W], ["y", "Y", (item.y * H) / 100, H], ["w", "Š", (item.w * W) / 100, W], ["h", "V", (item.h * H) / 100, H]].map(([p, l, v, max]) => `<label class="e3-geo-f"><span title="${{ x: "Vzdálenost zleva", y: "Vzdálenost shora", w: "Šířka", h: "Výška" }[p]}">${l}</span>${this._e3Num(p, v, { min: p === "w" || p === "h" ? 1 : 0, max, attr: "data-e3-geo", label: { x: "Zleva", y: "Shora", w: "Šířka", h: "Výška" }[p] })}</label>`).join("")}
      </div>
      <p class="e3-empty-note">Rozměry v pixelech displeje.</p>
      ${this._e3Field("Zarovnat na plátně", `<div class="e3-act-row is-tight">${[["left", "align-horizontal-left", "Doleva"], ["hcenter", "align-horizontal-center", "Na střed vodorovně"], ["right", "align-horizontal-right", "Doprava"], ["top", "align-vertical-top", "Nahoru"], ["vcenter", "align-vertical-center", "Na střed svisle"], ["bottom", "align-vertical-bottom", "Dolů"]].map(([a, icon, t]) => this._e3Ib("align-canvas", icon, t, `data-a="${a}"`, "e3-border")).join("")}</div>`)}
      <div class="e3-row">${type === "widget" ? "" : this._e3Field("Natočení", `<div class="e3-act-row is-tight">${this._e3Num("rotation", item.rotation || 0, { min: -180, max: 180, suffix: "°" })}${this._e3Ib("rot", "rotate-left", "Otočit o 90° doleva", `data-d="-90"`, "e3-border")}${this._e3Ib("rot", "rotate-right", "Otočit o 90° doprava", `data-d="90"`, "e3-border")}</div>`)}
        ${this._e3Field("Pořadí a tvar", `<div class="e3-act-row is-tight">${this._e3Ib("order", "arrange-bring-forward", "Dopředu", `data-d="front"`, "e3-border")}${this._e3Ib("order", "arrange-send-backward", "Dozadu", `data-d="back"`, "e3-border")}${this._e3Ib("orient", "swap-horizontal", "Prohodit šířku a výšku", "", "e3-border")}</div>`)}</div>`;
    let legacy = "";
    try { legacy = this._renderTemplateElementInspector(); } catch (_e) { legacy = ""; }
    const count = (this._templateEditorElements || []).length;
    const header = `<div class="e3-ph">${this._e3Thumb(item, 56, 40, "is-mini")}<span><strong>${e3esc(this._e3ElementLabel(item))}</strong><small>${e3esc(E3_TYPE_NAMES[type] || type)}</small></span>
        ${this._e3Ib("dup", "content-duplicate", "Duplikovat (Ctrl+D)")}${this._e3Ib("del", "trash-can-outline", "Smazat (Delete)", "", "is-danger")}</div>`;
    // Widget: jen srozumitelné nastavení; poloha a rozměry se mění na plátně, zarovnání a pořadí zůstávají.
    if (type === "widget") {
      const arrange = `${this._e3Field("Zarovnat na plátně", `<div class="e3-act-row is-tight">${[["left", "align-horizontal-left", "Doleva"], ["hcenter", "align-horizontal-center", "Na střed vodorovně"], ["right", "align-horizontal-right", "Doprava"], ["top", "align-vertical-top", "Nahoru"], ["vcenter", "align-vertical-center", "Na střed svisle"], ["bottom", "align-vertical-bottom", "Dolů"]].map(([a, icon, t]) => this._e3Ib("align-canvas", icon, t, `data-a="${a}"`, "e3-border")).join("")}</div>`)}
        ${this._e3Field("Pořadí vrstev", `<div class="e3-act-row is-tight">${this._e3Ib("order", "arrange-bring-forward", "Dopředu", `data-d="front"`, "e3-border")}${this._e3Ib("order", "arrange-send-backward", "Dozadu", `data-d="back"`, "e3-border")}</div>`)}
        <p class="e3-empty-note">Posunete ho tažením na plátně, velikost změníte za rohy.</p>`;
      return `${header}${this._e3wSections(item)}${this._e3Sec("geo", "Zarovnání a pořadí", arrange)}${this._e3Sec("layers", "Prvky a vrstvy", this._e3LayersHtml(), { hint: count ? String(count) : "" })}`;
    }
    return `${header}
      ${content ? this._e3Sec("content", this._e3Tr(ENTITY_TYPES.includes(type) ? "Obsah a zdroj dat" : "Obsah"), content, { open: true }) : ""}
      ${look ? this._e3Sec("look", "Vzhled", look, { open: type !== "block" }) : ""}
      ${this._e3Sec("geo", "Poloha a velikost", geo)}
      ${this._e3Sec("all", "Pokročilé (původní nastavení)", `<p class="e3-empty-note">${e3esc(this._e3Tr("Úplný seznam vlastností. Většinu věcí nastavíte výše; sem sahejte jen pro vzácné volby."))}</p><div class="e3-legacy">${legacy}</div>`, { open: type === "block" })}
      ${this._e3Sec("layers", "Prvky a vrstvy", this._e3LayersHtml(), { hint: count ? String(count) : "" })}`;
  },
};
