// Výběr widgetů v editoru ("+ Přidat"): velký katalog hotových karet místo úzkého popoveru.
//
// Vlevo kategorie s počty (+ Základní prvky, Starší bloky), nahoře hledání (název, popis, klíčová slova),
// vpravo mřížka velkých karet. Karta = živý náhled widgetu v paletě a poměrech AKTUÁLNÍHO displeje v doporučené
// velikosti, přepínač velikosti (Malý / Střední / Velký) a motivu přímo na kartě, klepnutí přidá, přetažení umístí.
// Vše kromě prvního sestavení se děje v DOM bez přestavby editoru (kategorie, přepínače, hledání).
import { widgetSpec, widgetList, widgetCategories } from "../widgets/registry.js?v=w3";
import { e3esc } from "./panel-editor-v3.mixin.js?v=e3-3";

const strip = (value) => String(value || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const SIZES = [["s", "Malý"], ["m", "Střední"], ["l", "Velký"]];
const THEMES = [["simple", "Jednoduchý"], ["contrast", "Kontrastní"], ["bold", "Výrazný"], ["dark", "Tmavý"]];
const PALETTE_NAMES = { bw: "černobílý", bwr: "černo-bílo-červený", bwry: "černo-bílo-červeno-žlutý", color: "6 barev", coloro: "7 barev" };
const BASIC_SUBS = ["text", "value", "icon", "shape", "image", "code"];
const PREF_KEY = "dratek_e3_picker";

export const editorWidgetsPickerMixin = {
  // ------------------------------------------------------------------ stav ---
  _e3pPrefs() {
    if (!this._e3pPrefsCache) {
      let saved = {};
      try { saved = JSON.parse(window.localStorage.getItem(PREF_KEY) || "{}") || {}; } catch (_e) { saved = {}; }
      this._e3pPrefsCache = { size: ["s", "m", "l"].includes(saved.size) ? saved.size : "m", theme: THEMES.some(([id]) => id === saved.theme) ? saved.theme : "simple", keep: Boolean(saved.keep), per: {} };
    }
    return this._e3pPrefsCache;
  },
  _e3pSavePrefs() {
    const p = this._e3pPrefs();
    try { window.localStorage.setItem(PREF_KEY, JSON.stringify({ size: p.size, theme: p.theme, keep: p.keep })); } catch (_e) { /* bez úložiště jen nepamatuje */ }
  },
  _e3pCardPrefs(id) { const p = this._e3pPrefs(); return { size: p.per[id]?.size || p.size, theme: p.per[id]?.theme || p.theme }; },
  _e3pDesktop() { return window.innerWidth >= 900; },

  // ------------------------------------------------------- velikost a náhled ---
  // Rozměr widgetu v px displeje: Malý ~ 62 % doporučené (nejméně minimum), Střední = doporučená, Velký ~ 160 %; vždy se vejde na displej.
  _e3pDims(spec, size) {
    const { shape } = this._e3Ref();
    const rec = spec.rec || [148, 64], min = spec.min || [48, 32];
    const k = size === "s" ? 0.62 : size === "l" ? 1.6 : 1;
    let w = Math.max(min[0], Math.round(rec[0] * k)), h = Math.max(min[1], Math.round(rec[1] * k));
    const fit = Math.min(1, (shape.width * 0.94) / w, (shape.height * 0.94) / h);
    w = Math.max(24, Math.round(w * fit)); h = Math.max(16, Math.round(h * fit));
    return [Math.min(w, shape.width), Math.min(h, shape.height)];
  },
  // Varianta karty (např. „Plošný graf“) = tentýž widget s přednastavenými vlastnostmi.
  _e3pVariant(spec, id) { return (spec.variants || []).find((v) => v.id === id) || null; },
  _e3pPreset(spec, size, theme, variant = "") {
    const { shape } = this._e3Ref();
    const [w, h] = this._e3pDims(spec, size);
    const extra = this._e3pVariant(spec, variant);
    return { widget: spec.id, props: { theme, ...(extra?.props || {}) }, bindings: {}, w: Math.round((w / shape.width) * 1000) / 10, h: Math.round((h / shape.height) * 1000) / 10, label: this._e3wL(extra?.title || spec.title) };
  },
  _e3pSvg(spec, size, theme, variant = "") {
    const [w, h] = this._e3pDims(spec, size);
    return this._widgetSvg({ widget: spec.id, props: { theme, ...(this._e3pVariant(spec, variant)?.props || {}) }, bindings: {} }, w, h, { preview: true });
  },

  // ------------------------------------------------------------------ karta ---
  _e3pCardHtml(spec, section = "", variant = "") {
    const { size, theme } = this._e3pCardPrefs(variant ? `${spec.id}:${variant}` : spec.id);
    const preset = this._e3pPreset(spec, size, theme, variant);
    const extra = this._e3pVariant(spec, variant);
    const title = this._e3wL(extra?.title || spec.title), desc = this._e3wL(spec.desc);
    const category = (widgetCategories().find((c) => c.id === spec.cat)?.title) || {};
    const hay = strip(`${extra?.title?.cs || ""} ${extra?.title?.en || ""} ${spec.title?.cs} ${spec.title?.en} ${spec.desc?.cs} ${spec.desc?.en} ${spec.kw?.cs || ""} ${spec.kw?.en || ""} ${spec.id} ${category.cs || ""} ${category.en || ""}`);
    const sizeButtons = SIZES.map(([id, name]) => `<button type="button" class="${id === size ? "is-on" : ""}" data-e3p-size="${id}" aria-pressed="${id === size}" title="${e3esc(this._e3wT(name))}">${id.toUpperCase()}</button>`).join("");
    const themeButtons = THEMES.map(([id, name]) => `<button type="button" class="${id === theme ? "is-on" : ""}" data-e3p-theme="${id}" aria-pressed="${id === theme}" title="${e3esc(this._e3wT(name))}" aria-label="${e3esc(this._e3wT(name))}"><span class="e3w-sw is-${id}"></span></button>`).join("");
    return `<article class="e3p-card" data-e3p-card="${e3esc(spec.id)}" data-e3p-variant="${e3esc(variant)}" data-e3p-hay="${e3esc(hay)}">
      <button type="button" class="e3p-main" draggable="true" data-template-editor-tool="widget" data-template-editor-icon="" data-template-editor-preset="${e3esc(JSON.stringify(preset))}" data-e3-after="widget" data-e3-label="${e3esc(`${title} ${desc} ${spec.id}`)}" aria-label="${e3esc(`${this._e3wT("Přidat")}: ${title}`)}">
        <span class="e3p-prev">${this._e3pSvg(spec, size, theme, variant)}${this._e3pMap(preset)}<span class="e3p-grab" aria-hidden="true"><ha-icon icon="mdi:drag-variant"></ha-icon></span></span>
        <span class="e3p-name">${e3esc(title)}</span><span class="e3p-desc">${e3esc(desc)}</span>
      </button>
      <div class="e3p-ctl"><div class="e3p-seg" role="group" aria-label="${e3esc(this._e3wT("Velikost"))}">${sizeButtons}</div><div class="e3p-themes" role="group" aria-label="${e3esc(this._e3wT("Styl widgetu"))}">${themeButtons}</div></div>
    </article>`;
  },
  // Malá mapa displeje: obdélník = kolik místa widget zabere na displeji.
  _e3pMap(preset) {
    const { shape } = this._e3Ref();
    return `<span class="e3p-map" style="aspect-ratio:${shape.width}/${shape.height}" title="${e3esc(this._e3wT("Velikost na displeji"))}" aria-hidden="true"><i style="width:${Math.min(100, preset.w)}%;height:${Math.min(100, preset.h)}%"></i></span>`;
  },

  // ------------------------------------------------------------------ obsah ---
  _e3pCategories() {
    const list = widgetList();
    const featured = list.filter((s) => s.feat > 0).sort((a, b) => a.feat - b.feat);
    const sections = [{ id: "featured", title: { cs: "Nejpoužívanější", en: "Most used" }, icon: "star-outline", items: featured }];
    for (const c of widgetCategories()) sections.push({ ...c, items: list.filter((s) => s.cat === c.id) });
    return sections.filter((s) => s.items.length);
  },
  _e3pWidgetsBody() {
    this._widgetList();
    const sections = this._e3pCategories();
    if (!sections.length) return `<p class="e3-empty-note">${e3esc(this._e3wT("Načítám widgety…"))}</p>`;
    return sections.map((s) => `<section class="e3p-sec" data-e3p-sec="${e3esc(s.id)}"><h3 class="e3p-sec-title">${e3esc(this._e3wL(s.title))}<small>${this._e3pCount(s)}</small></h3>${this._e3pSectionGrid(s)}</section>`).join("")
      + `<p class="e3-empty-note" data-e3p-none hidden>${e3esc(this._e3wT("Nic nenalezeno."))}</p><div data-e3p-extra></div>`;
  },
  // Kategorie s podskupinami (Ukazatele a grafy) má nadpisy a karty variant; ostatní prostou mřížku.
  _e3pSectionGrid(section) {
    if (!section.subs) return `<div class="e3p-grid">${section.items.map((spec) => this._e3pCardHtml(spec, section.id)).join("")}</div>`;
    return section.subs.map((sub) => {
      const items = section.items.filter((spec) => (spec.sub || section.subs[0].id) === sub.id);
      if (!items.length) return "";
      const cards = items.map((spec) => [this._e3pCardHtml(spec, section.id), ...(spec.variants || []).map((v) => this._e3pCardHtml(spec, section.id, v.id))].join("")).join("");
      return `<div data-e3p-group><h4 class="e3p-sub-title">${e3esc(this._e3wL(sub.title))}</h4><div class="e3p-grid">${cards}</div></div>`;
    }).join("");
  },
  _e3pCount(section) { return section.items.reduce((sum, spec) => sum + 1 + (section.subs ? (spec.variants || []).length : 0), 0); },
  _e3pBasicBody(sub) {
    const chips = BASIC_SUBS.map((id) => { const c = this._e3CatDef(id); return c ? `<button type="button" class="e3p-chip ${id === sub ? "is-on" : ""}" data-e3p-sub="${id}">${e3esc(this._e3Tr(c[2]))}</button>` : ""; }).join("");
    return `<div class="e3p-chips">${chips}</div><div class="e3p-legacy">${this._e3CatBodyLegacy(sub)}</div>`;
  },
  // Starší ukazatele a grafy zůstávají dostupné (a uložené šablony s nimi fungují), jen stranou.
  _e3pLegacyBody() {
    const note = this._e3wL({ cs: "Dřívější prvky a bloky. Nové ukazatele a grafy najdete v kategorii „Ukazatele a grafy“.", en: "Earlier elements and blocks. The new gauges and charts are in the “Gauges and charts” category." });
    return `<div class="e3p-legacy"><p class="e3-empty-note">${e3esc(note)}</p><h3 class="e3p-sec-title">${e3esc(this._e3wL({ cs: "Starší ukazatele a grafy", en: "Older gauges and charts" }))}</h3>${this._e3CatBody("chart")}<h3 class="e3p-sec-title">${e3esc(this._e3wL({ cs: "Starší bloky", en: "Older blocks" }))}</h3>${this._e3CatBody("block")}</div>`;
  },
  _e3CatDef(id) { return this._e3Categories?.().find(([cid]) => cid === id); },

  // Nabídka vlevo: nejčastější prvky nahoře (Nejpoužívanější, Základní prvky), pak kategorie widgetů;
  // starší ukazatele a bloky jsou schované pod „Více“ (rozbalí se samy, když jsou právě otevřené).
  _e3pNavHtml(view, active) {
    const sections = this._e3pCategories();
    const item = (s) => `<button type="button" class="e3p-nav-item ${view === "widgets" && s.id === active ? "is-on" : ""}" data-e3p-cat="${e3esc(s.id)}"><ha-icon icon="mdi:${e3esc(s.icon || "star-outline")}"></ha-icon><span>${e3esc(this._e3wL(s.title))}</span><small>${this._e3pCount(s)}</small></button>`;
    const basic = `<button type="button" class="e3p-nav-item ${view === "basic" ? "is-on" : ""}" data-e3p-view="basic"><ha-icon icon="mdi:shape-plus-outline"></ha-icon><span>${e3esc(this._e3Tr("Základní prvky"))}</span></button>`;
    const featured = sections.filter((s) => s.id === "featured").map(item).join("");
    const rest = sections.filter((s) => s.id !== "featured").map(item).join("");
    const moreOpen = view === "legacy" || Boolean(this._e3Add?.more);
    const more = `<span class="e3p-nav-sep"></span><button type="button" class="e3p-nav-item is-minor" data-e3p-more aria-expanded="${moreOpen}"><ha-icon icon="mdi:${moreOpen ? "chevron-up" : "chevron-down"}"></ha-icon><span>${e3esc(this._e3Tr("Více"))}</span></button>`
      + `<button type="button" class="e3p-nav-item is-minor ${view === "legacy" ? "is-on" : ""}" data-e3p-view="legacy" ${moreOpen ? "" : "hidden"}><ha-icon icon="mdi:view-dashboard-variant-outline"></ha-icon><span>${e3esc(this._e3Tr("Starší ukazatele a bloky"))}</span></button>`;
    return featured + basic + rest + more;
  },

  // Celé okno výběru (volá _e3AddHtml).
  _e3pHtml() {
    const st = this._e3Add || {};
    const view = ["widgets", "basic", "legacy"].includes(st.view) ? st.view : "widgets";
    const active = st.active || "featured";
    const { shape } = this._e3Ref();
    const pal = this._widgetPalette();
    const prefs = this._e3pPrefs();
    const body = view === "basic" ? this._e3pBasicBody(st.sub || "text") : view === "legacy" ? this._e3pLegacyBody() : this._e3pWidgetsBody();
    const last = st.last ? `<span class="e3p-last" role="status"><ha-icon icon="mdi:check-circle-outline"></ha-icon>${e3esc(this._e3wT("Přidáno"))}: ${e3esc(st.last)}</span>` : "";
    return `<div class="e3p" data-e3-addpop data-e3p role="dialog" aria-label="${e3esc(this._e3Tr("Přidat prvek"))}" data-view="${view}">
      <header class="e3p-head">
        <strong class="e3p-title">${e3esc(this._e3Tr("Přidat na displej"))}</strong>
        <label class="e3p-search"><ha-icon icon="mdi:magnify"></ha-icon><input type="search" id="e3-search" data-e3p-search placeholder="${e3esc(this._e3Tr("Hledat widget, prvek nebo blok…"))}" aria-label="${e3esc(this._e3Tr("Hledat"))}" value="${e3esc(st.q || "")}" autocomplete="off"><kbd aria-hidden="true">/</kbd></label>
        <span class="e3p-disp" title="${e3esc(this._e3wT("Náhledy jsou v paletě a poměrech vašeho displeje"))}"><ha-icon icon="mdi:monitor"></ha-icon>${shape.width} × ${shape.height} · ${e3esc(this._e3Tr(PALETTE_NAMES[pal] || pal))}</span>
        ${this._e3Ib("add-close", "close", this._e3Tr("Zavřít"))}
      </header>
      <nav class="e3p-nav" aria-label="${e3esc(this._e3wT("Kategorie"))}">${this._e3pNavHtml(view, active)}</nav>
      <div class="e3-add-body e3p-body" data-scroll-key="e3p-body" data-e3p-body>${body}</div>
      <footer class="e3p-foot"><span class="e3p-hint"><ha-icon icon="mdi:gesture-tap"></ha-icon>${e3esc(this._e3wT("Klepnutím přidáte widget, přetažením ho umístíte na plátno."))}</span>${last}
        <label class="e3p-keep"><input type="checkbox" data-e3p-keep ${prefs.keep ? "checked" : ""}><span>${e3esc(this._e3wT("Po přidání nechat otevřené"))}</span></label></footer>
    </div>`;
  },

  // ------------------------------------------------------- chování (DOM) ---
  _e3pRoot() { return this._e3?.("[data-e3p]"); },

  _e3pSetCardPrefs(card, patch, { persist = true } = {}) {
    const base = card.dataset.e3pCard, variant = card.dataset.e3pVariant || "";
    const id = variant ? `${base}:${variant}` : base;
    const spec = widgetSpec(base);
    if (!spec) return;
    const prefs = this._e3pPrefs();
    const cur = this._e3pCardPrefs(id);
    const next = { ...cur, ...patch };
    prefs.per[id] = next;
    if (persist) { prefs.size = next.size; prefs.theme = next.theme; this._e3pSavePrefs(); }
    const preset = this._e3pPreset(spec, next.size, next.theme, variant);
    const main = card.querySelector(".e3p-main");
    main.dataset.templateEditorPreset = JSON.stringify(preset);
    const tpl = document.createElement("template");
    tpl.innerHTML = this._e3pSvg(spec, next.size, next.theme, variant);
    card.querySelector(".e3p-prev svg")?.replaceWith(tpl.content.firstElementChild);
    const map = card.querySelector(".e3p-map");
    if (map) { const i = map.querySelector("i"); i.style.width = `${Math.min(100, preset.w)}%`; i.style.height = `${Math.min(100, preset.h)}%`; }
    card.querySelectorAll("[data-e3p-size]").forEach((b) => { const on = b.dataset.e3pSize === next.size; b.classList.toggle("is-on", on); b.setAttribute("aria-pressed", String(on)); });
    card.querySelectorAll("[data-e3p-theme]").forEach((b) => { const on = b.dataset.e3pTheme === next.theme; b.classList.toggle("is-on", on); b.setAttribute("aria-pressed", String(on)); });
    // volba platí pro další karty (nový výchozí styl a velikost), ostatní karty se přepočítají až při dalším otevření
  },

  _e3pSetNavActive(view, active) {
    this._e3pRoot()?.querySelectorAll(".e3p-nav-item").forEach((b) => {
      const on = (b.dataset.e3pCat && view === "widgets" && b.dataset.e3pCat === active) || (b.dataset.e3pView && b.dataset.e3pView === view);
      b.classList.toggle("is-on", Boolean(on));
      if (on) b.setAttribute("aria-current", "true"); else b.removeAttribute("aria-current");
    });
  },

  // Přepnutí pohledu (widgety / základní prvky / starší bloky): stav se uloží a editor se sestaví znovu, aby se
  // navázaly všechny obslužné funkce dlaždic (přidání, knihovna obrázků). Kategorie a hledání uvnitř widgetů jsou jen v DOM.
  _e3pShow(view, extra = {}) {
    if (!this._e3pRoot()) return;
    this._e3Add = { ...(this._e3Add || {}), view, ...extra };
    if (this._e3Add.q) this._e3PendingFocus = "#e3-search";
    this._render(); this._paint();
  },

  _e3pBindTiles(container) {
    container.querySelectorAll("[data-template-editor-tool]").forEach((button) => button.addEventListener("click", () => {
      this._templateElementPaletteCategory = "";
      let preset = {};
      try { preset = JSON.parse(button.dataset.templateEditorPreset || "{}"); } catch (_err) { /* cizí předvolba */ }
      this._addTemplateEditorElement(button.dataset.templateEditorTool, button.dataset.templateEditorIcon || "", null, preset);
    }));
    container.querySelectorAll("[data-e3p-sublink]").forEach((button) => button.addEventListener("click", () => this._e3pShow("basic", { sub: button.dataset.e3pSublink, q: "" })));
  },

  _e3pFilter(query) {
    const root = this._e3pRoot();
    if (!root) return;
    const q = strip(query).trim();
    const st = (this._e3Add ||= {});
    st.q = query;
    if (q && st.view !== "widgets") { this._e3pShow("widgets", { q: query }); return; }
    if (st.view !== "widgets") return;
    let any = false;
    root.querySelectorAll(".e3p-sec").forEach((sec) => {
      let hit = 0;
      sec.querySelectorAll(".e3p-card").forEach((card) => {
        const show = !q || card.dataset.e3pHay.includes(q);
        card.hidden = !show;
        if (show) hit += 1;
      });
      sec.hidden = hit === 0;
      sec.querySelectorAll("[data-e3p-group]").forEach((group) => { group.hidden = !group.querySelector(".e3p-card:not([hidden])"); });
      // při hledání se "Nejpoužívanější" skryjí (výsledky by se opakovaly)
      if (q && sec.dataset.e3pSec === "featured") sec.hidden = true;
      if (hit) any = true;
    });
    // základní prvky a starší bloky: sestaví se jednou a filtruje stejně jako dřív
    const extra = root.querySelector("[data-e3p-extra]");
    if (extra) {
      if (q && !extra.dataset.built) {
        extra.dataset.built = "1";
        extra.innerHTML = `<h3 class="e3p-sec-title">${e3esc(this._e3Tr("Základní prvky a starší bloky"))}</h3>` + ["text", "value", "icon", "shape", "code", "block"].map((id) => `<div data-e3-searchgroup><div class="e3-group-title is-cat">${e3esc(this._e3Tr(this._e3CatDef(id)?.[2] || id))}</div>${id === "block" ? this._e3CatBodyLegacy("block") : this._e3CatBodyLegacy(id)}</div>`).join("")
          + `<div data-e3-searchgroup><div class="e3-group-title is-cat">${e3esc(this._e3Tr("Obrázek"))}</div><div class="e3-tiles"><button type="button" class="e3-tile" data-e3p-sublink="image" data-e3-label="obrázek image fotka foto picture"><span class="e3-thumb is-icon" style="aspect-ratio:150/84"><ha-icon icon="mdi:image-outline"></ha-icon></span><span class="e3-tile-name">${e3esc(this._e3Tr("Obrázek (nahrát nebo z knihovny)"))}</span></button></div></div>`;
        this._applyUiLanguage?.(extra);
        this._e3pBindTiles(extra);
      }
      extra.hidden = !q;
      if (q) { this._e3FilterTiles(query); if (extra.querySelector("[data-e3-searchgroup]:not([hidden])")) any = true; }
    }
    const none = root.querySelector("[data-e3p-none]");
    if (none) none.hidden = any || !q;
    root.querySelector("[data-e3p-body]").scrollTop = q ? 0 : root.querySelector("[data-e3p-body]").scrollTop;
  },

  _e3pScrollTo(id) {
    const root = this._e3pRoot();
    const sec = root?.querySelector(`[data-e3p-sec="${CSS.escape(id)}"]`);
    if (!sec) return;
    const body = root.querySelector("[data-e3p-body]");
    this._e3Add.active = id;
    body.scrollTo({ top: sec.offsetTop - body.offsetTop - 4, behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    this._e3pSetNavActive("widgets", id);
  },

  _e3pSpy() {
    const root = this._e3pRoot();
    if (!root || root.dataset.view !== "widgets" || (this._e3Add?.q || "")) return;
    const body = root.querySelector("[data-e3p-body]");
    let current = null;
    root.querySelectorAll(".e3p-sec:not([hidden])").forEach((sec) => { if (sec.offsetTop - body.offsetTop - 12 <= body.scrollTop) current = sec.dataset.e3pSec; });
    if (current && current !== this._e3Add.active) { this._e3Add.active = current; this._e3pSetNavActive("widgets", current); }
  },

  // Šipky mezi kartami podle polohy na obrazovce.
  _e3pArrow(key, from) {
    const root = this._e3pRoot();
    const cards = [...root.querySelectorAll(".e3p-card:not([hidden]) .e3p-main, .e3p-legacy .e3-tile:not([hidden])")];
    const index = cards.indexOf(from);
    if (index < 0) { cards[0]?.focus(); return; }
    const r = from.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    let best = null, bestScore = Infinity;
    cards.forEach((el, i) => {
      if (i === index) return;
      const b = el.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2;
      const dx = x - cx, dy = y - cy;
      const ok = key === "ArrowRight" ? dx > 8 && Math.abs(dy) < r.height * 0.6 : key === "ArrowLeft" ? dx < -8 && Math.abs(dy) < r.height * 0.6 : key === "ArrowDown" ? dy > 8 : dy < -8;
      if (!ok) return;
      const score = key === "ArrowRight" || key === "ArrowLeft" ? Math.abs(dx) + Math.abs(dy) * 4 : Math.abs(dy) + Math.abs(dx) * 3;
      if (score < bestScore) { best = el; bestScore = score; }
    });
    if (best) { best.focus({ preventScroll: false }); best.scrollIntoView?.({ block: "nearest" }); }
    else if (key === "ArrowRight" && cards[index + 1]) cards[index + 1].focus();
    else if (key === "ArrowLeft" && cards[index - 1]) cards[index - 1].focus();
  },

  _e3pBind(shell) {
    if (shell.dataset.e3pBound) return;
    shell.dataset.e3pBound = "1";
    // klepnutí na kartu / dlaždici: po přidání se výběr zavře, pokud není zapnuto "nechat otevřené" (jen desktop)
    shell.addEventListener("click", (event) => {
      const tile = event.target.closest?.(".e3p [data-template-editor-tool]");
      if (!tile) return;
      const keep = this._e3pPrefs().keep && this._e3pDesktop();
      if (!keep) { this._e3Add = null; return; }
      this._e3Add = { ...(this._e3Add || {}), keep: true, last: tile.dataset.e3Label ? (tile.querySelector(".e3p-name")?.textContent || "") : "" };
    }, true);
    shell.addEventListener("click", (event) => {
      const root = this._e3pRoot();
      if (!root || !root.contains(event.target)) return;
      const t = event.target;
      const size = t.closest("[data-e3p-size]"), theme = t.closest("[data-e3p-theme]");
      if (size || theme) {
        event.preventDefault(); event.stopPropagation();
        const card = t.closest(".e3p-card");
        this._e3pSetCardPrefs(card, size ? { size: size.dataset.e3pSize } : { theme: theme.dataset.e3pTheme });
        return;
      }
      const cat = t.closest("[data-e3p-cat]");
      if (cat) {
        const id = cat.dataset.e3pCat;
        if (root.dataset.view !== "widgets") { this._e3pShow("widgets", { q: "", active: id }); return; }
        if (this._e3Add?.q) { this._e3Add.q = ""; const input = root.querySelector("[data-e3p-search]"); if (input) input.value = ""; this._e3pFilter(""); }
        this._e3pScrollTo(id);
        return;
      }
      const more = t.closest("[data-e3p-more]");
      if (more) {
        const open = more.getAttribute("aria-expanded") !== "true";
        this._e3Add = { ...(this._e3Add || {}), more: open };
        more.setAttribute("aria-expanded", String(open));
        more.querySelector("ha-icon")?.setAttribute("icon", open ? "mdi:chevron-up" : "mdi:chevron-down");
        const legacy = root.querySelector('[data-e3p-view="legacy"]');
        if (legacy) legacy.hidden = !open && root.dataset.view !== "legacy";
        return;
      }
      const view = t.closest("[data-e3p-view]");
      if (view) { this._e3pShow(view.dataset.e3pView, { q: "" }); return; }
      const sub = t.closest("[data-e3p-sub]");
      if (sub) { this._e3pShow("basic", { sub: sub.dataset.e3pSub }); return; }
    });
    shell.addEventListener("input", (event) => {
      if (event.target.matches?.("[data-e3p-search]")) this._e3pFilter(event.target.value || "");
    });
    shell.addEventListener("change", (event) => {
      if (event.target.matches?.("[data-e3p-keep]")) { this._e3pPrefs().keep = event.target.checked; this._e3pSavePrefs(); if (this._e3Add) this._e3Add.keep = event.target.checked && this._e3pDesktop(); }
    });
    // při přetahování se okno výběru skryje, aby šlo trefit celé plátno
    shell.addEventListener("dragstart", (event) => {
      if (!event.target.closest?.(".e3p [data-template-editor-tool]")) return;
      window.setTimeout(() => this._e3pRoot()?.classList.add("is-dragging"), 40);
    });
    shell.addEventListener("dragend", () => this._e3pRoot()?.classList.remove("is-dragging"));
    shell.addEventListener("keydown", (event) => {
      const root = this._e3pRoot();
      if (!root || !root.contains(event.target)) return;
      const typing = event.target.matches?.("input[type=search],input[type=text]");
      if (event.key === "/" && !typing) { event.preventDefault(); event.stopPropagation(); root.querySelector("[data-e3p-search]")?.focus(); return; }
      if (event.key === "Escape" && typing && event.target.value) { event.preventDefault(); event.stopPropagation(); event.target.value = ""; this._e3pFilter(""); return; }
      if (event.key === "ArrowDown" && typing) { event.preventDefault(); event.stopPropagation(); this._e3pArrow("ArrowDown", null); return; }
      if (!typing && ["ArrowRight", "ArrowLeft", "ArrowDown", "ArrowUp"].includes(event.key)) {
        const from = event.target.closest?.(".e3p-main, .e3-tile");
        if (!from) return;
        event.preventDefault(); event.stopPropagation(); this._e3pArrow(event.key, from);
      }
    });
    shell.querySelector?.("[data-e3p-body]")?.addEventListener("scroll", () => {
      if (this._e3pSpyRaf) return;
      this._e3pSpyRaf = window.requestAnimationFrame(() => { this._e3pSpyRaf = 0; this._e3pSpy(); });
    }, { passive: true });
  },

  // po každém sestavení editoru: posluchač posunu (tělo se vytváří znovu) a filtr podle uloženého hledání
  _e3pAfterRender() {
    const root = this._e3pRoot();
    if (!root || root.dataset.e3pReady) return;
    root.dataset.e3pReady = "1";
    root.querySelector("[data-e3p-body]")?.addEventListener("scroll", () => {
      if (this._e3pSpyRaf) return;
      this._e3pSpyRaf = window.requestAnimationFrame(() => { this._e3pSpyRaf = 0; this._e3pSpy(); });
    }, { passive: true });
    if (this._e3Add?.q) this._e3pFilter(this._e3Add.q);
  },
};
