// Barevné varianty šablon v editoru: přepínač variant, stav a výběr varianty podle palety displeje.
//
// Během úprav zvolené varianty drží _templateEditorElements / _templateElementAdjustments podobu VARIANTY
// (všechny dosavadní úpravy editoru tak fungují beze změny) a základ leží stranou v _variantBase.
// Ukládá se vždy jen _variantState(): základ + rozdíly (_templateVariants). Mimo editor jsou pracovní
// pole zase základ. Kreslení pro displej (náhled, odeslání, automatika) si variantu vybírá podle palety.
import { VARIANT_KEYS, resolveElements, resolveAdjustments, diffVariant, sanitizeVariants, renameVariantTemplate, promoteVariant, isVariantEmpty } from "./panel-variants-model.js?v=var-1";
import { resolvePalette } from "./templates-v2/kit.js";

const FROM_KIT = { bw: "bw", bwr: "bwr", bwry: "bwry", color: "bwrgby", coloro: "bwrgbyo" };
const NAMES = {
  base: { cs: "Základní", en: "Base", s: { cs: "Základní", en: "Base" } },
  bw: { cs: "Černobílý displej (2 barvy)", en: "Black and white (2 colours)", s: { cs: "Černobílá", en: "B/W" } },
  bwr: { cs: "Červený displej (3 barvy)", en: "Red (3 colours)", s: { cs: "Červená", en: "Red" } },
  bwry: { cs: "Červená + žlutá (4 barvy)", en: "Red + yellow (4 colours)", s: { cs: "Červená + žlutá", en: "Red + yellow" } },
  bwrgby: { cs: "6 barev", en: "6 colours", s: { cs: "6 barev", en: "6 colours" } },
  bwrgbyo: { cs: "7 barev", en: "7 colours", s: { cs: "7 barev", en: "7 colours" } },
};
const DOTS = {
  bw: ["#111111", "#ffffff"], bwr: ["#111111", "#ffffff", "#d71912"], bwry: ["#111111", "#ffffff", "#d71912", "#f4c400"],
  bwrgby: ["#111111", "#d71912", "#f4c400", "#1a8f3c", "#1c4fa0"], bwrgbyo: ["#111111", "#d71912", "#f07800", "#f4c400", "#1a8f3c", "#1c4fa0"],
};
const esc = (value) => String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export const VARIANT_STYLE = `
.e3-vars{flex:0 0 auto;display:flex;align-items:center;gap:8px;min-width:0;padding:6px 12px;background:var(--e3-surface);border-bottom:1px solid var(--e3-line);position:relative;z-index:29}
.e3-vars-label{font-size:13px;color:var(--e3-text2);white-space:nowrap}
.e3-vars-tabs{position:absolute;left:12px;top:calc(100% + 4px);z-index:60;display:grid;gap:4px;min-width:220px;max-width:calc(100vw - 24px);padding:8px;border:1px solid var(--e3-line);border-radius:14px;background:var(--e3-surface);box-shadow:0 14px 40px rgba(0,0,0,.25)}
.e3-vars-tabs[hidden]{display:none}
.e3-vars-tabs .e3-var{justify-content:flex-start;border-radius:10px}
.e3-var-current{flex:0 1 auto;min-height:36px;padding:0 10px}
.e3-var{display:inline-flex;align-items:center;gap:6px;flex:0 0 auto;min-height:44px;padding:0 12px;border:1px solid var(--e3-line);border-radius:999px;background:var(--e3-surface);color:var(--e3-text);font:600 13px/1.2 inherit;cursor:pointer;white-space:nowrap}
.e3-var:hover{border-color:var(--e3-primary)}
.e3-var.is-on{border-color:var(--e3-primary);box-shadow:0 0 0 2px var(--e3-primary);background:var(--e3-soft)}
.e3-var-dots{display:inline-flex}
.e3-var-dots i{width:10px;height:10px;border-radius:50%;margin-left:-3px;box-shadow:0 0 0 1px rgba(127,127,127,.8);background:var(--c)}
.e3-var-dots i:first-child{margin-left:0}
.e3-var ha-icon{--mdc-icon-size:16px}
.e3-var-mark{display:inline-block;padding:2px 6px;border-radius:999px;background:var(--e3-primary);color:#fff;font-size:11px;font-weight:700}
.e3-var-more{flex:0 0 auto}
.e3-vars-note{flex:0 0 auto;display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:6px 12px;background:var(--e3-soft);border-bottom:1px solid var(--e3-line);font-size:13px;line-height:1.4}
.e3-vars-note span{flex:1 1 220px;min-width:0}
.e3-vars-note button,.e3-vars-menu button,.e3-vars-menu select{min-height:44px;padding:0 12px;border:1px solid var(--e3-line);border-radius:var(--r-s,10px);background:var(--e3-surface);color:var(--e3-text);font:600 13px/1.2 inherit;cursor:pointer}
.e3-vars-menu{position:absolute;right:12px;top:calc(100% + 4px);z-index:60;display:grid;gap:8px;width:min(340px,calc(100vw - 24px));padding:12px;border:1px solid var(--e3-line);border-radius:14px;background:var(--e3-surface);box-shadow:0 14px 40px rgba(0,0,0,.25)}
.e3-vars-menu label{display:grid;gap:4px;font-size:13px;color:var(--e3-text2)}
.e3-vars-menu p{margin:0;font-size:13px;color:var(--e3-text2);line-height:1.4}
.e3-vars-menu[hidden]{display:none}
@media(max-width:699px){.e3-vars-tabs{left:6px}.e3-vars{padding:4px 6px}.e3-vars-label{display:none}.e3-vars-note{padding:4px 8px}.e3-vars-note span{flex-basis:140px}}
`;

export const editorVariantsMixin = {
  // ------------------------------------------------------------- paleta ---
  _variantInEditor() {
    return Boolean(this._e3Open) && this._activeTab === "display-settings" && this._displaySettingsView === "designer";
  },

  // Paleta, v níž kreslí editor (jen mimo kreslení pro konkrétní displej).
  _variantEditorPalette() {
    return this._variantView && !(this._renderingDeviceStack || []).length && this._variantInEditor() ? this._variantView : null;
  },

  // Která varianta platí pro právě kreslené: klíč palety, nebo null = základní podoba.
  _variantKeyNow() {
    const stack = this._renderingDeviceStack || [];
    const top = stack[stack.length - 1];
    if (top && top.variant !== undefined) return top.variant === "base" ? null : top.variant;
    if (!top && this._variantInEditor()) return this._variantView || null;
    try { return FROM_KIT[resolvePalette(this)] || null; } catch (_error) { return null; }
  },

  _variantKeyForDevice(device) {
    const scope = this._pushRenderingDevice(device?.address, null);
    try { return FROM_KIT[resolvePalette(this)] || null; } finally { this._popRenderingDevice(scope); }
  },

  // Normalizace prvku tak, jak ji editor dělá v paletě dané varianty (barvy mimo paletu se nahradí).
  _variantNormalizer(key) {
    return (item) => {
      const scope = this._pushRenderingDevice(null, key);
      scope.variant = key;
      try { return this._normalizeTemplateEditorElement(item); } finally { this._popRenderingDevice(scope); }
    };
  },

  // -------------------------------------------------------------- stav ---
  // Data k uložení: vždy základ + rozdíly variant, ať je zobrazeno cokoli.
  _variantState() {
    const elements = this._templateEditorElements || [];
    const adjustments = this._templateElementAdjustments || {};
    const variants = this._templateVariants || {};
    const view = this._variantView;
    if (!view || !this._variantBase) return { elements, adjustments, variants };
    const base = this._variantBase;
    const next = { ...variants };
    const diff = diffVariant(base.elements, elements, base.adjustments, adjustments, this._variantNormalizer(view));
    if (diff) next[view] = diff; else delete next[view];
    return { elements: base.elements, adjustments: base.adjustments, variants: next };
  },

  _variantReset(variants) {
    this._variantView = null;
    this._variantBase = null;
    this._templateVariants = sanitizeVariants(variants);
  },

  _variantEnter(key) {
    if (!key || !VARIANT_KEYS.includes(key)) return;
    const base = { elements: this._templateEditorElements || [], adjustments: this._templateElementAdjustments || {} };
    const variant = this._templateVariants?.[key];
    this._variantBase = base;
    this._variantView = key;
    this._templateEditorElements = resolveElements(base.elements, variant, this._variantNormalizer(key));
    this._templateElementAdjustments = resolveAdjustments(base.adjustments, variant);
  },

  // Přepnutí zobrazené varianty (null = základní). Rozpracované úpravy se vždy zapíšou do rozdílů.
  _variantSwitch(key) {
    const target = VARIANT_KEYS.includes(key) ? key : null;
    if (target === (this._variantView || null)) return;
    const state = this._variantState();
    this._templateVariants = state.variants;
    this._templateEditorElements = state.elements;
    this._templateElementAdjustments = state.adjustments;
    this._variantView = null;
    this._variantBase = null;
    if (target) this._variantEnter(target);
    const ids = new Set((this._templateEditorElements || []).map((item) => item.id));
    if (!ids.has(this._selectedTemplateEditorElementId)) this._selectedTemplateEditorElementId = "";
    this._e3Multi = (this._e3Multi || []).filter((id) => ids.has(id));
    this._templatePropertyHistoryKey = "";
    this._e3wKey = "";
  },

  _variantModified(key, state = this._variantState()) {
    return !isVariantEmpty(state.variants?.[key]);
  },

  // Prvky / úpravy částí šablony pro právě kreslenou paletu. `elements`, `variants` = uložená data
  // šablony, která není otevřená v editoru.
  _variantElementsFor(template, elements, variants) {
    const key = this._variantKeyNow();
    const variant = key ? variants?.[key] : null;
    if (isVariantEmpty(variant)) return elements;
    const resolved = resolveElements(elements, variant);
    this._refreshTemplateEntityElements?.(Date.now(), resolved);
    return resolved;
  },

  // Otevřená šablona: zobrazená varianta se bere přímo z pracovních polí.
  _variantActiveElements() {
    const key = this._variantKeyNow();
    if (key === (this._variantView || null)) return this._templateEditorElements || [];
    const state = this._variantState();
    return this._variantElementsFor(null, state.elements, state.variants);
  },

  _variantActiveAdjustments() {
    const key = this._variantKeyNow();
    if (key === (this._variantView || null)) return this._templateElementAdjustments || {};
    const state = this._variantState();
    const variant = key ? state.variants?.[key] : null;
    return isVariantEmpty(variant) ? state.adjustments : resolveAdjustments(state.adjustments, variant);
  },

  _variantAdjustmentsOf(adjustments, variants) {
    const key = this._variantKeyNow();
    const variant = key ? variants?.[key] : null;
    return isVariantEmpty(variant) ? adjustments : resolveAdjustments(adjustments, variant);
  },

  // Změna velikosti plátna: přeskládá základ i každou variantu a rozdíly spočítá znovu.
  _variantReflow(fromViewport, toViewport) {
    const view = this._variantView;
    this._variantSwitch(null);
    const baseBefore = structuredClone(this._templateEditorElements || []);
    const adjustments = this._templateElementAdjustments;
    const resolved = Object.entries(this._templateVariants || {}).map(([key, variant]) => [key, variant, resolveElements(baseBefore, variant)]);
    this._reflowElementsPlain(fromViewport, toViewport);
    const baseAfter = this._templateEditorElements;
    const next = {};
    for (const [key, variant, list] of resolved) {
      this._templateEditorElements = list;
      this._reflowElementsPlain(fromViewport, toViewport);
      const diff = diffVariant(baseAfter, this._templateEditorElements, adjustments, resolveAdjustments(adjustments, variant));
      if (diff) next[key] = diff;
    }
    this._templateEditorElements = baseAfter;
    this._templateVariants = next;
    if (view) this._variantSwitch(view);
  },

  // ------------------------------------------------------------- akce ---
  _variantAction(action, argument = "") {
    const view = this._variantView;
    if (action === "switch") {
      this._variantSwitch(argument === "base" ? null : argument);
    } else if (action === "revert" && view) {
      this._pushTemplateHistory();
      delete this._templateVariants?.[view];
      const base = this._variantBase;
      this._templateEditorElements = resolveElements(base.elements, null, this._variantNormalizer(view));
      this._templateElementAdjustments = structuredClone(base.adjustments);
      this._selectedTemplateEditorElementId = "";
      this._e3Multi = [];
    } else if (action === "copy" && view && argument) {
      if (argument === view) return;
      this._pushTemplateHistory();
      const base = this._variantBase;
      const source = argument === "base" ? null : this._templateVariants?.[argument];
      const normalize = this._variantNormalizer(view);
      this._templateEditorElements = resolveElements(base.elements, source, normalize);
      this._templateElementAdjustments = resolveAdjustments(base.adjustments, source);
      this._selectedTemplateEditorElementId = "";
      this._e3Multi = [];
    } else if (action === "promote" && view) {
      this._pushTemplateHistory();
      const state = this._variantState();
      const result = promoteVariant(state.elements, state.adjustments, state.variants, view);
      this._variantView = null;
      this._variantBase = null;
      this._templateEditorElements = result.elements;
      this._templateElementAdjustments = result.adjustments;
      this._templateVariants = result.variants;
      this._variantEnter(view);
    } else return;
    this._variantMenuOpen = false;
    this._variantListOpen = false;
    this._templateSaveResult = null;
    this._e3PreciseCache = null;
    this._render();
    this._paint();
    this._e3Touch?.();
  },

  // Otevření editoru: je-li varianta aktuálního displeje upravená, začíná se rovnou v ní.
  _variantOnEditorOpen() {
    const key = this._variantKeyForDevice(this._device?.());
    if (!this._variantView && key && !isVariantEmpty(this._templateVariants?.[key])) this._variantEnter(key);
  },

  // ------------------------------------------------------------ lišta ---
  _variantBarHtml() {
    const L = (value) => this._e3wL(value);
    const state = this._variantState();
    const view = this._variantView || null;
    const mine = this._variantKeyForDevice(this._device?.());
    const tab = (key) => {
      const on = (view || "base") === key;
      const modified = key !== "base" && !isVariantEmpty(state.variants?.[key]);
      const own = key === mine;
      const title = `${L(NAMES[key])}${own ? ` – ${L({ cs: "tento displej", en: "this display" })}` : ""}${key === "base" ? "" : ` (${L(modified ? { cs: "upraveno", en: "edited" } : { cs: "odvozeno ze základní", en: "derived from base" })})`}`;
      return `<button type="button" class="e3-var ${on ? "is-on" : ""}" data-variant="${key}" aria-pressed="${on}" title="${esc(title)}" aria-label="${esc(title)}">${DOTS[key] ? `<span class="e3-var-dots" aria-hidden="true">${DOTS[key].map((c) => `<i style="--c:${c}"></i>`).join("")}</span>` : ""}<span>${esc(L(NAMES[key].s))}</span>${own ? '<ha-icon icon="mdi:monitor" aria-hidden="true"></ha-icon>' : ""}${modified ? `<span class="e3-var-mark">${esc(L({ cs: "upraveno", en: "edited" }))}</span>` : ""}</button>`;
    };
    const others = ["base", ...VARIANT_KEYS].filter((key) => key !== view);
    const modified = view ? !isVariantEmpty(state.variants?.[view]) : false;
    const menu = view ? `<div class="e3-vars-menu" data-variant-menu ${this._variantMenuOpen ? "" : "hidden"} role="menu">
        <label>${esc(L({ cs: "Kopírovat vzhled do této varianty ze…", en: "Copy the design into this variant from…" }))}<select data-variant-copy><option value="">${esc(L({ cs: "– vyberte –", en: "– choose –" }))}</option>${others.map((key) => `<option value="${key}">${esc(L(NAMES[key]))}${key !== "base" && !isVariantEmpty(state.variants?.[key]) ? ` (${esc(L({ cs: "upraveno", en: "edited" }))})` : ""}</option>`).join("")}</select></label>
        <button type="button" data-variant-act="revert" ${modified ? "" : "disabled"}>${esc(L({ cs: "Vrátit na automatickou", en: "Back to automatic" }))}</button>
        <button type="button" data-variant-act="promote" ${modified ? "" : "disabled"}>${esc(L({ cs: "Použít úpravy ve všech variantách", en: "Apply these changes to all variants" }))}</button>
        <p>${esc(L({ cs: "Varianta ukládá jen to, co v ní změníte. Ostatní se dál přebírá ze základní podoby.", en: "A variant stores only what you change in it. Everything else keeps following the base design." }))}</p>
      </div>` : "";
    let note = "";
    if (view) {
      note = modified
        ? L({ cs: `Varianta „${NAMES[view].cs}“ je upravená zvlášť. Změny tady platí jen pro displeje této barevnosti.`, en: `The “${NAMES[view].en}” variant has its own changes. Edits here apply only to displays of this kind.` })
        : L({ cs: `Varianta „${NAMES[view].cs}“ se zatím odvozuje ze základní. Jakmile v ní něco změníte, bude samostatná.`, en: `The “${NAMES[view].en}” variant is derived from the base design. Change anything to give it its own look.` });
    } else if (mine && !isVariantEmpty(state.variants?.[mine])) {
      note = L({ cs: `Upravujete základní podobu. Tento displej dostane vlastní variantu „${NAMES[mine].cs}“.`, en: `You are editing the base design. This display receives its own “${NAMES[mine].en}” variant.` });
    }
    // hotová šablona se upravuje jen pro tento displej; mezi displeji se varianty přenesou přes vlastní šablonu
    const template = this._e3Template?.();
    if (view && template && !template.user_created && template.id !== "blank") {
      note += ` ${L({ cs: "Úpravy hotové šablony platí pro tento displej. Pro další displeje ji uložte jako vlastní šablonu (Uložit).", en: "Changes to a ready-made template apply to this display. Save it as your own template (Save) to use it on others." })}`;
    }
    const curKey = view || "base";
    const listOpen = Boolean(this._variantListOpen);
    const curLabel = L(NAMES[curKey].s);
    const label = L({ cs: "Barevná varianta", en: "Colour variant" });
    const toggle = `<button type="button" class="e3-var e3-var-current ${view ? "is-on" : ""}" data-variant-act="list" aria-haspopup="listbox" aria-expanded="${listOpen}" title="${esc(L({ cs: "Barevná varianta: změnit, jak se šablona vykreslí pro jiné barevnosti displeje", en: "Colour variant: change how the template looks on other display colour sets" }))}">${DOTS[curKey] ? `<span class="e3-var-dots" aria-hidden="true">${DOTS[curKey].map((c) => `<i style="--c:${c}"></i>`).join("")}</span>` : ""}<span>${esc(curLabel)}</span>${modified ? `<span class="e3-var-mark">${esc(L({ cs: "upraveno", en: "edited" }))}</span>` : ""}<ha-icon icon="mdi:chevron-down" aria-hidden="true"></ha-icon></button>`;
    return `<div class="e3-vars" data-variant-bar><style>${VARIANT_STYLE}</style><span class="e3-vars-label">${esc(label)}</span>
        ${toggle}
        <div class="e3-vars-tabs" data-scroll-key="e3-vars" role="group" aria-label="${esc(label)}" ${listOpen ? "" : "hidden"}>${["base", ...VARIANT_KEYS].map(tab).join("")}</div>
        ${view ? `<button type="button" class="e3-var e3-var-more" data-variant-act="menu" aria-haspopup="menu" aria-expanded="${Boolean(this._variantMenuOpen)}" title="${esc(L({ cs: "Možnosti varianty", en: "Variant options" }))}" aria-label="${esc(L({ cs: "Možnosti varianty", en: "Variant options" }))}"><ha-icon icon="mdi:dots-vertical"></ha-icon></button>` : ""}
        ${menu}</div>${note ? `<div class="e3-vars-note" role="status"><span>${esc(note)}</span>${view && view !== mine && mine ? `<button type="button" data-variant="${mine}">${esc(L({ cs: "Přejít na variantu displeje", en: "Go to this display's variant" }))}</button>` : ""}</div>` : ""}`;
  },

  _variantBind(shell) {
    if (!shell || shell.dataset.variantBound) return;
    shell.dataset.variantBound = "1";
    shell.addEventListener("click", (event) => {
      const tab = event.target.closest?.("[data-variant]");
      if (tab) { this._variantListOpen = false; this._variantAction("switch", tab.dataset.variant); return; }
      const act = event.target.closest?.("[data-variant-act]");
      if (act) {
        if (act.dataset.variantAct === "list") {
          this._variantListOpen = !this._variantListOpen;
          const list = shell.querySelector(".e3-vars-tabs");
          if (list) list.hidden = !this._variantListOpen;
          act.setAttribute("aria-expanded", String(this._variantListOpen));
        } else if (act.dataset.variantAct === "menu") {
          this._variantMenuOpen = !this._variantMenuOpen;
          const menu = shell.querySelector("[data-variant-menu]");
          if (menu) menu.hidden = !this._variantMenuOpen;
          act.setAttribute("aria-expanded", String(this._variantMenuOpen));
        } else this._variantAction(act.dataset.variantAct);
        return;
      }
      if (this._variantListOpen && !event.target.closest?.(".e3-vars-tabs")) {
        this._variantListOpen = false;
        const list = shell.querySelector(".e3-vars-tabs");
        if (list) list.hidden = true;
        shell.querySelector('[data-variant-act="list"]')?.setAttribute("aria-expanded", "false");
      }
      if (this._variantMenuOpen && !event.target.closest?.("[data-variant-menu]")) {
        this._variantMenuOpen = false;
        const menu = shell.querySelector("[data-variant-menu]");
        if (menu) menu.hidden = true;
      }
    });
    shell.addEventListener("change", (event) => {
      if (event.target.matches?.("[data-variant-copy]") && event.target.value) this._variantAction("copy", event.target.value);
    });
  },

  // Po uložení pod novým id se přejmenují i klíče částí šablony ve variantách.
  _variantRename(variants, from, to) { return renameVariantTemplate(variants, from, to); },
  _variantSanitize(variants) { return sanitizeVariants(variants); },
};
