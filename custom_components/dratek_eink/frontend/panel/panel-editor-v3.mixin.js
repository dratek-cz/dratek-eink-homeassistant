// Editor šablon v3 - kostra, horní lišta, ukládání, klávesy (design-proposal/editor-v3/NAVRH.md).
//
// Nahrazuje jedinou funkci _renderDisplayTemplateEditor (vstupy do editoru se nemění) a čte i zapisuje
// stejná data jako dřív: _templateEditorElements, _templateElementAdjustments, template_config...
// Gesta na plátně jsou v panel-editor-v3-canvas.mixin.js, kontextová lišta / panel / přidávání
// v panel-editor-v3-props.mixin.js. Vlastní stav má prefix _e3, ovládací prvky data-e3-*, třídy e3-*.

import { E3_STYLE } from "./panel-editor-v3-style.js?v=e3-2";
import { E3W_STYLE } from "./panel-editor-widgets-style.js?v=w3";
import { DS_EDITOR_CSS } from "./panel-ds.js?v=ds-3";
import "./panel-i18n-editor.js?v=editor-1";
import "./panel-i18n-editor-v3.js?v=e3-3";

export const E3_VIEWPORTS = {
  narrow: { large: false, portrait: true, width: 128, height: 296 },
  wide: { large: false, portrait: false, width: 296, height: 128 },
  large: { large: true, portrait: false, width: 800, height: 480 },
  "large-portrait": { large: true, portrait: true, width: 480, height: 800 },
};

export const e3esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export const E3_TYPE_ICONS = {
  text: "format-text", rect: "rectangle-outline", circle: "circle-outline", line: "vector-line", icon: "emoticon-outline",
  qr: "qrcode", barcode: "barcode", image: "image-outline", button: "label-outline", slider: "progress-check",
  chart: "chart-box-outline", gauge: "gauge", signal: "toggle-switch-outline", block: "view-dashboard-variant-outline", widget: "view-grid-plus-outline",
};
export const E3_TYPE_NAMES = {
  text: "Text", rect: "Obdélník", circle: "Kruh", line: "Čára", icon: "Ikona", qr: "QR kód", barcode: "Čárový kód",
  image: "Obrázek", button: "Text v rámečku", slider: "Průběh", chart: "Graf", gauge: "Ukazatel", signal: "Signalizace", block: "Hotový blok", widget: "Widget",
};

export const editorV3Mixin = {
  // ------------------------------------------------------------ pomocné ---
  _e3IsDock() {
    try { return window.matchMedia("(max-width:900px)").matches; } catch (_e) { return false; }
  },

  _e3ViewportKey() {
    return E3_VIEWPORTS[this._templateDesignerViewport] ? this._templateDesignerViewport : "wide";
  },

  _e3Template() {
    const templates = this._displayTemplateCards();
    return templates.find((item) => item.id === this._selectedDisplayTemplateId) || templates[0];
  },

  // Referenční velikost plátna: stejná jako u starého editoru (760 px na šířku), protože písmo prvků je v CSS pixelech.
  _e3Ref(viewportKey = this._e3ViewportKey()) {
    const shape = E3_VIEWPORTS[viewportKey];
    const scale = Math.min(760 / shape.width, 360 / shape.height);
    return { refW: Math.round(shape.width * scale), refH: Math.round(shape.height * scale), shape };
  },

  _e3ElementLabel(item) {
    const name = String(item.label || "").trim();
    const text = ["text", "button"].includes(item.type) ? String(item.text || "").replace(/\s+/g, " ").trim() : "";
    if (text) return text.length > 26 ? `${text.slice(0, 25)}…` : text;
    if (!name && item.type === "widget") { const title = this._widgetSpec?.(item.widget)?.title; if (title) return this._e3wL(title); }
    return name || E3_TYPE_NAMES[item.type] || "Prvek";
  },

  _e3(selector) { return this.shadowRoot?.querySelector(selector) || null; },

  _e3Tr(value) { return this._translateUiValue ? this._translateUiValue(value) : value; },

  // Začátek editace (první vykreslení po otevření); stav zoomu a výběr začínají čistě.
  _e3Begin() {
    this._e3Open = true;
    this._e3First = true;
    this._e3Zoom = 1;
    this._e3Pan = { x: 0, y: 0 };
    this._e3Add = null;
    this._e3SheetOpen = false;
    this._e3Precise = false;
    this._e3LastSel = "";
    this._e3Multi = [];
    this._e3Groups = [];
    this._e3MultiMode = false;
    this._e3Clip = this._e3Clip || null;
    this._templateHistoryLimit = Math.max(Number(this._templateHistoryLimit) || 0, 100);
    this._e3SavedSig = "";
    this._e3ListSig = "";
    this._e3SaveError = false;
    this._e3SaveFail = null;
    this._e3RetryCount = 0;
    this._e3PendingTitle = "";
    this._e3Sending = false;
    this._e3Address = String(this._selectedDeviceAddress || "").toUpperCase();
    this._variantMenuOpen = false;
    this._variantOwner = String(this._activeTemplateEditorStateId?.() || this._selectedDisplayTemplateId || "");
    this._variantOnEditorOpen?.();
  },

  // ------------------------------------------------------ stav ukládání ---
  // Podpis rozpracovaných dat; velké řetězce (obrázky) se zkrátí, ať je levný.
  _e3Sig() {
    const replacer = (_k, v) => (typeof v === "string" && v.length > 240 ? `${v.length}:${v.slice(0, 40)}:${v.slice(-40)}` : v);
    try {
      const data = this._variantState();
      return JSON.stringify([
        data.elements, data.adjustments, data.variants, this._templateDesignerViewport,
        this._displayTemplateBindings, this._displayTemplateOptions, this._displayTemplateConfig,
        String(this._e3PendingTitle || ""),
      ], replacer);
    } catch (_e) { return String(Date.now()); }
  },

  // Stav ukládání: chyba / ukládá se / neuložené změny / koncept uložen / uloženo do Moje šablony.
  _e3StatusInfo() {
    if (this._e3SaveError) return ["is-bad", "Uložení se nepodařilo – zkusím to znovu"];
    if (this._e3Sending || this._templateSending) return ["is-saving", "Odesílám na displej…"];
    if (this._e3Saving || this._e3SavingList) return ["is-saving", "Ukládám…"];
    if (this._e3SavedSig !== undefined && this._e3Sig() !== this._e3SavedSig) return ["is-dirty", "Neuložené změny"];
    const template = this._e3Template();
    if (this._e3ListDirty()) return ["is-dirty", "Koncept uložen, šablona ještě není v Moje šablony"];
    if (this._e3IsBuiltin() && String(this._e3PendingTitle || "").trim()) return ["is-dirty", "Nový název se zapíše po uložení (vznikne vlastní šablona)"];
    if (template?.user_created) return ["", "Uloženo do Moje šablony"];
    return ["", "Koncept uložen"];
  },

  // Něco, co by se zavřením ztratilo (koncept se neuložil, nebo šablona čeká na uložení do seznamu).
  _e3HasUnsaved() {
    if (!this._e3Open) return false;
    if (this._e3SaveError || this._e3Saving || this._e3SavingList) return true;
    if (this._e3SavedSig !== undefined && this._e3Sig() !== this._e3SavedSig) return true;
    return this._e3NeedsListSave();
  },

  // Šablona čeká na zápis do Moje šablony: změněná vlastní, nebo vestavěná s novým názvem (uloží se jako kopie).
  _e3NeedsListSave() {
    return this._e3ListDirty() || (this._e3IsBuiltin() && !!String(this._e3PendingTitle || "").trim());
  },

  _e3SetStatus() {
    const node = this._e3("[data-e3-status]");
    if (!node) return;
    const [cls, text] = this._e3StatusInfo();
    node.className = cls;
    node.textContent = this._e3Tr(text);
    if (this._e3SaveError) node.title = String(this._e3SaveError === true ? "" : this._e3SaveError);
    else node.removeAttribute("title");
    this._e3("[data-e3-shell] .e3-title")?.classList.toggle("is-unsaved", this._e3HasUnsaved());
    const dev = this._e3("[data-e3-device-name]");
    if (dev) dev.hidden = false;
    this._e3("[data-e3-act=save]")?.classList.toggle("is-attn", this._e3NeedsListSave());
  },

  _e3ListDirty() {
    const template = this._e3Template();
    const own = !!template && (template.user_created || template.id === "blank");
    return own && this._e3ListSig !== undefined && this._e3Sig() !== this._e3ListSig;
  },

  // Po každé změně dat: zkontroluj podpis, ukaž stav a (znovu) odpočítej automatický koncept.
  _e3Touch() {
    this._templateSaveResult = null;
    this._e3SetStatus();
    if (this._e3Sig() === this._e3SavedSig) return;
    window.clearTimeout(this._e3Timer);
    this._e3Timer = window.setTimeout(() => this._e3Autosave(), 2000);
  },

  _e3ErrText(err) {
    try { return String((this._message ? this._message(err) : (err?.message || err)) || "") || "?"; } catch (_e) { return "?"; }
  },

  // Zapíše koncept a vyhodí chybu, pokud se neuložil (false z _saveDisplayTemplateDraft = nic se neodeslalo).
  async _e3PersistDraft() {
    this._rememberActiveTemplateEditorState?.();
    const result = await this._saveDisplayTemplateDraft?.();
    if (result === false) throw new Error(this._e3Tr("Koncept se nepodařilo odeslat (chybí spojení s Home Assistantem nebo displej)."));
    return true;
  },

  // Po chybě zkus uložit znovu (2 s, 4 s, 8 s … nejvýše 30 s), dokud je editor otevřený.
  _e3ScheduleRetry() {
    if (!this._e3Open) return;
    window.clearTimeout(this._e3Timer);
    const attempt = Math.min(Number(this._e3RetryCount) || 0, 4);
    this._e3RetryCount = (Number(this._e3RetryCount) || 0) + 1;
    this._e3Timer = window.setTimeout(() => this._e3Autosave(), Math.min(30000, 2000 * 2 ** attempt));
  },

  async _e3Autosave() {
    window.clearTimeout(this._e3Timer);
    this._e3Timer = null;
    if (!this._e3Open || this._e3Saving) return;
    if (this._e3Drag) { this._e3Timer = window.setTimeout(() => this._e3Autosave(), 1000); return; }
    const sig = this._e3Sig();
    if (sig === this._e3SavedSig && !this._e3SaveError) return;
    this._e3Saving = true;
    this._e3SetStatus();
    let failure = null;
    try {
      await this._e3PersistDraft();
    } catch (err) {
      failure = err;
    }
    this._e3Saving = false;
    if (failure) {
      this._e3SaveError = this._e3ErrText(failure);
      this._e3ScheduleRetry();
    } else {
      this._e3SavedSig = sig;
      this._e3SaveError = false;
      this._e3RetryCount = 0;
    }
    this._e3SetStatus();
    if (!failure && this._e3Open && this._e3Sig() !== this._e3SavedSig) this._e3Timer = window.setTimeout(() => this._e3Autosave(), 1500);
  },

  // Zapíše koncept hned (Zpět / Hotovo / zavření / opuštění stránky). Nevyhazuje chybu, vrací true jen při skutečném uložení.
  async _e3FlushDraft({ onlyIfDirty = false } = {}) {
    window.clearTimeout(this._e3Timer);
    this._e3Timer = null;
    const sig = this._e3Sig();
    if (onlyIfDirty && sig === this._e3SavedSig && !this._e3SaveError) return true;
    try {
      await this._e3PersistDraft();
      this._e3SavedSig = sig;
      this._e3SaveError = false;
      this._e3RetryCount = 0;
      return true;
    } catch (err) {
      this._e3SaveError = this._e3ErrText(err);
      this._e3ScheduleRetry();
      return false;
    }
  },

  // Opuštění stránky / skrytí záložky / zavření editoru jinudy: odešli rozpracovaný koncept (WS se odešle ihned, odpověď se nečeká).
  _e3FlushOnLeave() {
    if (!this._e3Open) return;
    if (this._e3Sig() === this._e3SavedSig && !this._e3SaveError) return;
    const address = String(this._e3Address || "").toUpperCase();
    if (address && address !== String(this._selectedDeviceAddress || "").toUpperCase()) return;
    if (this._draftIsLoadedForSelectedDevice && !this._draftIsLoadedForSelectedDevice()) return;
    this._e3FlushDraft();
  },

  _e3BindLifecycle() {
    if (this._e3Lifecycle) return;
    const hide = () => this._e3FlushOnLeave();
    const visibility = () => { if (document.visibilityState === "hidden") this._e3FlushOnLeave(); };
    const before = (event) => {
      if (!this._e3HasUnsaved()) return;
      this._e3FlushOnLeave();
      event.preventDefault();
      event.returnValue = "";
      return "";
    };
    this._e3Lifecycle = { hide, visibility, before };
    window.addEventListener("pagehide", hide);
    window.addEventListener("beforeunload", before);
    document.addEventListener("visibilitychange", visibility);
  },

  _e3UnbindLifecycle() {
    const l = this._e3Lifecycle;
    if (!l) return;
    window.removeEventListener("pagehide", l.hide);
    window.removeEventListener("beforeunload", l.before);
    document.removeEventListener("visibilitychange", l.visibility);
    this._e3Lifecycle = null;
  },

  // --------------------------------------------------------- vykreslení ---
  _renderDisplayTemplateEditor(device) {
    const template = this._e3Template();
    if (template?.id === "custom_image") return this._renderCustomImageStudio(device);
    if (!this._e3Open) this._e3Begin();
    this._e3NormalizeSel?.();
    const viewportKey = this._e3ViewportKey();
    const { refW, refH, shape } = this._e3Ref(viewportKey);
    const canvasFormat = shape.width >= shape.height ? "wide" : "narrow";
    const item = this._templateEditorElement?.();
    const partKey = String(this._selectedTemplatePart || "");
    const partAdj = partKey ? this._templateElementAdjustments?.[partKey] : null;
    const multi = !!this._e3IsMulti?.();
    const hasSel = !!(item || partAdj || multi);
    const selKey = item ? `e:${item.id}` : (partAdj ? `p:${partKey}` : (multi ? `m:${this._e3Multi.join(",")}` : ""));
    if (selKey !== this._e3LastSel) {
      // Přidaný/vybraný prvek zavře přidávání; na mobilu se zavře i spodní list.
      if (selKey && !this._e3Add?.keep) this._e3Add = null;
      if (!selKey && this._e3IsDock()) this._e3SheetOpen = false;
    }
    this._e3LastSel = selKey;
    const sheetOpen = !!this._e3SheetOpen;
    const precise = !!this._e3Precise;
    const title = String(this._e3PendingTitle || "").trim() || template?.title || "Vlastní šablona";
    const deviceName = this._deviceTitle?.(device) || "";
    const [statusCls, statusText] = this._e3StatusInfo();
    const toast = this._templateSaveResult
      ? `<div class="e3-toast ${this._templateSaveResult.ok ? "" : "is-bad"}" role="status" data-e3-toast>${e3esc(this._templateSaveResult.message)}</div>` : "";
    const size = this._devicePreviewSize(device);
    const matchesDevice = Math.max(shape.width, shape.height) === Math.max(size.width, size.height) && Math.min(shape.width, shape.height) === Math.min(size.width, size.height);
    const empty = !(this._templateEditorElements || []).length;
    const showHint = !precise && !hasSel && !this._e3Add && (template?.id === "blank" || template?.user_created) && empty;
    return `<section class="e3-shell ${sheetOpen ? "is-sheet-open" : ""} ${hasSel ? "has-sel" : ""} ${multi ? "has-multi" : ""} ${this._e3MultiMode ? "is-multimode" : ""} ${precise ? "is-precise" : ""}" data-e3-shell role="dialog" aria-label="Editor šablony ${e3esc(title)}">
      <style>${E3_STYLE}${E3W_STYLE}${DS_EDITOR_CSS}</style>
      <header class="e3-top">
        <button type="button" class="e3-btn is-ghost" data-e3-act="exit" title="${e3esc(this._e3Tr("Zavřít editor a vrátit se na detail displeje (změny se uloží)"))}" aria-label="${e3esc(this._e3Tr("Zavřít editor"))}"><ha-icon icon="mdi:close"></ha-icon><span class="e3-lbl">Zavřít</span></button>
        <div class="e3-title ${this._e3HasUnsaved() ? "is-unsaved" : ""}"><input type="text" class="e3-name" data-e3-title maxlength="80" value="${e3esc(title)}" aria-label="${e3esc(this._e3Tr("Název šablony"))}" title="${e3esc(this._e3Tr("Název šablony (klepnutím ho přejmenujete)"))}" autocomplete="off" spellcheck="false"><small class="${statusCls}" data-e3-status role="status">${e3esc(statusText)}</small></div>
        <div class="e3-top-actions">
          <button type="button" class="e3-ib e3-undo" data-e3-act="undo" title="${e3esc(this._e3Tr("Vrátit poslední úpravu (Ctrl+Z)"))}" aria-label="${e3esc(this._e3Tr("Vrátit poslední úpravu (Ctrl+Z)"))}" ${this._templateUndoStack?.length ? "" : "disabled"}><ha-icon icon="mdi:undo"></ha-icon></button>
          <button type="button" class="e3-ib e3-redo" data-e3-act="redo" title="${e3esc(this._e3Tr("Znovu provést úpravu (Ctrl+Y)"))}" aria-label="${e3esc(this._e3Tr("Znovu provést úpravu (Ctrl+Y)"))}" ${this._templateRedoStack?.length ? "" : "disabled"}><ha-icon icon="mdi:redo"></ha-icon></button>
          <button type="button" class="e3-btn e3-keep-lbl ${this._e3NeedsListSave() ? "is-attn" : ""}" data-e3-act="save" title="${e3esc(this._e3Tr("Uložit šablonu (Ctrl+S)"))}"><ha-icon icon="mdi:content-save-outline"></ha-icon><span class="e3-lbl">Uložit</span></button>
          <button type="button" class="e3-btn is-primary e3-keep-lbl ${this._e3Sending ? "is-busy" : ""}" data-e3-act="send" ${this._e3Sending ? "disabled" : ""} title="${e3esc(this._e3Tr("Uložit a poslat šablonu na displej"))}"><ha-icon icon="mdi:${this._e3Sending ? "loading" : "send-outline"}" ${this._e3Sending ? 'class="spin"' : ""}></ha-icon><span class="e3-lbl">${this._e3Sending ? "Odesílám…" : "Poslat na displej"}</span></button>
          <div class="e3-menu-wrap">
            <button type="button" class="e3-ib" data-e3-act="menu" aria-haspopup="menu" aria-expanded="false" title="Více" aria-label="Více"><ha-icon icon="mdi:dots-horizontal"></ha-icon></button>
            <div class="e3-menu" role="menu" data-e3-menu hidden>
              ${this._e3IsBuiltin() ? `<button type="button" role="menuitem" data-e3-act="save-copy"><ha-icon icon="mdi:content-copy"></ha-icon>Uložit jako Moje šablonu</button>` : ""}
              <button type="button" role="menuitem" data-e3-act="open-data"><ha-icon icon="mdi:database-cog-outline"></ha-icon>Zdroje dat a nastavení šablony</button>
              <button type="button" role="menuitem" data-e3-act="open-layers"><ha-icon icon="mdi:layers-outline"></ha-icon>Vrstvy a pořadí prvků</button>
              <hr>
              <button type="button" role="menuitem" data-e3-act="grid"><ha-icon icon="mdi:grid"></ha-icon><span data-e3-grid-label>${this._e3Grid ? "Skrýt mřížku" : "Zobrazit mřížku"}</span></button>
              <button type="button" role="menuitem" data-e3-act="snap"><ha-icon icon="mdi:magnet"></ha-icon><span data-e3-snap-label>${this._e3SnapOff ? "Zapnout přichytávání" : "Vypnout přichytávání"}</span></button>
              <button type="button" role="menuitem" data-e3-act="export"><ha-icon icon="mdi:file-download-outline"></ha-icon>Exportovat šablonu</button>
              <button type="button" role="menuitem" data-e3-act="import"><ha-icon icon="mdi:file-import-outline"></ha-icon>Vložit prvky ze souboru</button>
              <button type="button" role="menuitem" data-e3-act="keys"><ha-icon icon="mdi:keyboard-outline"></ha-icon>Klávesové zkratky<kbd>?</kbd></button>
              <hr>
              <button type="button" role="menuitem" class="is-danger" data-e3-act="clear"><ha-icon icon="mdi:trash-can-outline"></ha-icon>Smazat všechny vlastní prvky</button>
            </div>
            <input type="file" id="e3ImportFile" accept="application/json,.json" hidden>
          </div>
        </div>
      </header>
      ${this._variantBarHtml?.() || ""}
      <div class="e3-body">
        <main class="e3-main">
          <div class="e3-stage display-template-editor-stage" data-e3-stage>
            <div class="e3-world ${this._e3Grid ? "is-grid" : ""}" data-e3-world style="width:${refW}px;height:${refH}px" data-e3-ref="${refW}x${refH}">
              <div class="template-standalone-editor template-designer-screen viewport-${viewportKey} e3-art" data-e3-art style="--template-canvas-ratio:${shape.width}/${shape.height};--template-canvas-width:${refW}px;--template-preview-zoom:1" aria-label="Plátno šablony ${e3esc(title)}">
                ${this._renderDisplayTemplateSurface(template, canvasFormat, true, "primary", true, "large", false, shape.width, shape.height)}
              </div>
              ${precise ? `<canvas class="e3-precise" data-e3-precise-canvas width="${shape.width}" height="${shape.height}"></canvas>` : ""}
            </div>
          </div>
          ${showHint ? `<div class="e3-guide-card" role="group" aria-label="Začněte widgety">
            <ha-icon icon="mdi:view-grid-plus-outline"></ha-icon><strong>Poskládejte displej z widgetů</strong><p>Hotové, pěkné a vázané na Home Assistant: hodnota, počasí, hodiny, baterie, stav zařízení… Nebo začněte od hotové šablony.</p>
            <div class="e3-act-row"><button type="button" class="e3-btn is-primary" data-e3-act="add"><ha-icon icon="mdi:view-grid-plus-outline"></ha-icon>Poskládat z widgetů</button><button type="button" class="e3-btn" data-e3-act="exit"><ha-icon icon="mdi:view-dashboard-outline"></ha-icon>Začít od hotové šablony</button></div>
            <div class="e3-guide-row">
              <button type="button" class="e3-tile e3-quick" data-e3-act="quick" data-q="text"><ha-icon icon="mdi:format-text"></ha-icon><span>Text</span></button>
              <button type="button" class="e3-tile e3-quick" data-e3-act="quick" data-q="icon"><ha-icon icon="mdi:emoticon-outline"></ha-icon><span>Ikona</span></button>
              <button type="button" class="e3-tile e3-quick" data-e3-act="quick" data-q="shape"><ha-icon icon="mdi:shape-outline"></ha-icon><span>Tvar</span></button>
            </div></div>` : ""}
          ${precise ? `<div class="e3-note" data-e3-precise-note>${matchesDevice ? "Počítám přesný náhled…" : "Přesný náhled je dostupný jen ve velikosti vašeho displeje."}</div>` : ""}
          <div class="e3-dock" data-e3-dock>
            <button type="button" class="e3-add" data-e3-act="add" aria-haspopup="dialog" aria-expanded="${!!this._e3Add}"><ha-icon icon="mdi:plus"></ha-icon><span>Přidat</span></button>
            <button type="button" class="e3-multibtn ${this._e3MultiMode ? "is-active" : ""}" data-e3-act="multi-mode" aria-pressed="${!!this._e3MultiMode}" title="Vybrat více prvků: klepnutím přidáváte prvky do výběru, tažením po plátně nakreslíte obdélník" aria-label="Vybrat více"><ha-icon icon="mdi:select-multiple"></ha-icon><span class="e3-lbl">Vybrat více</span></button>
            ${hasSel ? "" : `<button type="button" class="e3-btn e3-dock-only" data-e3-act="open-sheet"><ha-icon icon="mdi:tune-variant"></ha-icon>Šablona a vrstvy</button>`}
            <div class="e3-ctx" data-e3-ctx ${hasSel && !precise ? "" : "hidden"} role="toolbar" aria-label="Úpravy vybraného prvku">${hasSel && !precise ? this._e3CtxHtml(item, partAdj) : ""}</div>
          </div>
          ${this._e3Add ? this._e3AddHtml() : ""}
          ${this._e3ViewHtml(shape, viewportKey)}
          <div class="e3-pop" data-e3-pop hidden></div>
        </main>
        <aside class="e3-side" aria-label="Vlastnosti" data-e3-side>
          <button type="button" class="e3-handle" data-e3-act="sheet" aria-label="Rozbalit nebo sbalit vlastnosti"><i></i></button>
          <div class="e3-panel" data-e3-panel data-scroll-key="e3-panel">${this._e3PanelHtml(template, item, partAdj)}</div>
        </aside>
        ${toast}${this._e3SaveFailHtml()}
      </div>
    </section>`;
  },

  _e3ViewHtml(shape, viewportKey) {
    const zoom = Math.round((this._e3Zoom || 1) * 100);
    const precise = !!this._e3Precise;
    return `<div class="e3-view" data-e3-view role="toolbar" aria-label="Pohled na plátno">
      <button type="button" class="e3-ib" data-e3-act="zoom-out" title="Oddálit (−)" aria-label="Oddálit"><ha-icon icon="mdi:magnify-minus-outline"></ha-icon></button>
      <button type="button" class="e3-zoomval" data-e3-act="zoom-fit" data-e3-zoomval title="Přizpůsobit oknu (0)" aria-label="Přizpůsobit oknu">${zoom} %</button>
      <button type="button" class="e3-ib" data-e3-act="zoom-in" title="Přiblížit (+)" aria-label="Přiblížit"><ha-icon icon="mdi:magnify-plus-outline"></ha-icon></button>
      <button type="button" class="e3-ib e3-hide-sm" data-e3-act="zoom-fit" title="Přizpůsobit oknu" aria-label="Přizpůsobit oknu"><ha-icon icon="mdi:fit-to-screen-outline"></ha-icon></button>
      <span class="e3-sep"></span>
      <button type="button" class="e3-viewbtn" data-e3-act="display" aria-haspopup="dialog" title="Velikost a orientace displeje"><ha-icon icon="mdi:${shape.portrait ? "crop-portrait" : "crop-landscape"}"></ha-icon><span class="e3-hide-sm">${shape.width} × ${shape.height}</span></button>
      <button type="button" class="e3-viewbtn ${precise ? "is-active" : ""}" data-e3-act="precise" aria-pressed="${precise}" title="Obraz přesně tak, jak se pošle na displej (barvy a rozptyl)"><ha-icon icon="mdi:eye-outline"></ha-icon><span class="e3-lbl2-sm">Přesný náhled</span></button>
    </div>`;
  },

  // ----------------------------------------------------- zavření, uložení ---
  _e3Leave() {
    this._variantSwitch?.(null);
    this._variantMenuOpen = false;
    window.clearTimeout(this._e3Timer);
    this._e3Timer = null;
    this._selectedTemplateEditorElementId = "";
    this._selectedTemplatePart = "";
    this._templateElementPaletteCategory = "";
    this._e3Open = false;
    this._e3Add = null;
    this._e3SheetOpen = false;
    this._e3Precise = false;
    this._e3LastSel = "";
    this._e3Multi = [];
    this._e3Groups = [];
    this._e3MultiMode = false;
    this._e3Drag = null;
    this._e3SaveFail = null;
    this._e3SaveError = false;
    this._e3PendingTitle = "";
    this._e3Sending = false;
    this._templateSaveResult = null;
    this._displaySettingsView = "templates";
    this._e3Teardown();
    this._toggleModalScrollLock?.(false);
    this._render();
    this._paint();
    this.shadowRoot.querySelector(".page")?.scrollIntoView({ block: "start" });
  },

  // Zpět: koncept se musí opravdu uložit; při chybě editor zůstane otevřený a nabídne Zkusit znovu / Zavřít bez uložení.
  async _e3Exit() {
    if (this._e3Closing) return;
    this._e3Closing = true;
    try {
      this._e3SaveFail = null;
      if (await this._e3FlushDraft()) { this._e3Leave(); return; }
    } finally { this._e3Closing = false; }
    this._e3ShowSaveFail("exit");
  },

  // Hotovo = totéž co Uložit a pak zavřít; při chybě zůstane editor otevřený.
  async _e3Done() {
    if (this._e3Closing) return;
    this._e3Closing = true;
    let ok = false;
    try {
      this._e3SaveFail = null;
      ok = await this._e3Save({ leave: true });
    } finally { this._e3Closing = false; }
    if (ok === false && this._e3Open) this._e3ShowSaveFail("done");
  },

  _e3IsBuiltin() {
    const template = this._e3Template();
    return !!template && !template.user_created && template.id !== "blank";
  },

  _e3ShowSaveFail(kind) {
    this._e3SaveFail = { kind, message: String(this._e3SaveError || this._templateSaveResult?.message || "") };
    this._render();
    this._paint();
  },

  _e3SaveFailHtml() {
    const fail = this._e3SaveFail;
    if (!fail) return "";
    const detail = fail.message ? `<small>${e3esc(fail.message)}</small>` : "";
    return `<div class="e3-savefail" role="alertdialog" aria-label="${e3esc(this._e3Tr("Uložení se nepodařilo"))}" data-e3-savefail><strong>${e3esc(this._e3Tr("Uložení se nepodařilo"))}</strong>${detail}<div class="e3-act-row"><button type="button" class="e3-btn is-primary" data-e3-act="fail-retry">${e3esc(this._e3Tr("Zkusit znovu"))}</button><button type="button" class="e3-btn" data-e3-act="fail-discard">${e3esc(this._e3Tr("Zavřít bez uložení"))}</button></div></div>`;
  },

  // Totéž, co posílá _renderCurrentDisplayTemplateImage, ale i pro rozpracovanou šablonu, která zatím není přiřazená displeji.
  _e3RenderImageForCurrent(device = this._device(), preview = null, variant = undefined) {
    const address = String(device?.address || "").toUpperCase();
    const id = String(this._selectedDisplayTemplateId || "");
    this._displayTemplateAssignments ||= {};
    const previous = this._displayTemplateAssignments[address];
    const hadPrevious = Object.prototype.hasOwnProperty.call(this._displayTemplateAssignments, address);
    let assigned = [];
    try { assigned = this._assignedDisplayTemplates(device) || []; } catch (_e) { assigned = []; }
    const swap = id && address && !assigned.includes(id);
    if (swap) this._displayTemplateAssignments[address] = [id];
    try {
      return this._renderCurrentDisplayTemplateImage(device, "", preview, variant);
    } finally {
      if (swap) {
        if (hadPrevious) this._displayTemplateAssignments[address] = previous;
        else delete this._displayTemplateAssignments[address];
      }
    }
  },

  // Uložit i Hotovo: koncept displeje se uloží vždy; vlastní šablona (nebo nová) se uloží i do seznamu Moje šablony.
  // Vestavěná šablona se nekopíruje a přiřazení displeje se nemění (kopii dělá jen výslovně „Uložit jako Moje šablonu“).
  // Vrací true jen při skutečném uložení. Při leave a úspěchu editor zavře.
  async _e3Save({ leave = false, asCopy = false } = {}) {
    if (this._e3SavingList) return null;
    // Vestavěná šablona s novým názvem se uloží jako vlastní kopie (jinak by se název nikam nezapsal).
    if (!asCopy && this._e3IsBuiltin() && String(this._e3PendingTitle || "").trim()) asCopy = true;
    this._e3SavingList = true;
    window.clearTimeout(this._e3Timer);
    let ok = false;
    try {
      const template = this._e3Template();
      const own = !!template && (template.user_created || template.id === "blank");
      const toList = asCopy || (own && (!leave || this._e3ListDirty()));
      let sig = this._e3Sig();
      let savedUserTemplate = null;
      let assignedNote = "";
      if (toList) {
        const before = JSON.stringify(this._assignedDisplayTemplates?.(this._device()) || []);
        const wasBlank = String(this._selectedDisplayTemplateId || "") === "blank";
        savedUserTemplate = this._storeCurrentUserDisplayTemplate();
        sig = this._e3Sig(); // název se tím uložil a čekající název se vymazal
        if (savedUserTemplate) {
          if (wasBlank || asCopy) {
            const after = JSON.stringify(this._assignedDisplayTemplates?.(this._device()) || []);
            if (after !== before) assignedNote = " Displej nyní používá tuto šablonu.";
          }
          try {
            const preview = await this._e3RenderImageForCurrent(this._device());
            const previewSize = this._devicePreviewSize(this._device());
            const landscape = this._displayTemplateOrientation === "landscape";
            savedUserTemplate.preview_image = preview;
            savedUserTemplate.preview_template_id = savedUserTemplate.id;
            savedUserTemplate.preview_palette = this._variantKeyForDevice?.(this._device()) || "";
            savedUserTemplate.preview_width = landscape ? Math.max(previewSize.width, previewSize.height) : Math.min(previewSize.width, previewSize.height);
            savedUserTemplate.preview_height = landscape ? Math.min(previewSize.width, previewSize.height) : Math.max(previewSize.width, previewSize.height);
            savedUserTemplate.preview_orientation = this._displayTemplateOrientation;
            savedUserTemplate.updated_at = new Date().toISOString();
            this._userDisplayTemplates = (this._userDisplayTemplates || []).map((t) => (t.id === savedUserTemplate.id ? savedUserTemplate : t));
          } catch (_previewError) {
            // Data šablony jsou rozhodující, náhled se dopočítá z katalogu.
          }
          await this._saveUserDisplayTemplate(savedUserTemplate);
        }
      }
      await this._e3PersistDraft();
      this._e3SavedSig = sig;
      if (savedUserTemplate) this._e3ListSig = sig;
      this._e3SaveError = false;
      this._e3RetryCount = 0;
      this._templateSaveResult = savedUserTemplate
        ? { ok: true, message: asCopy || !own ? `Uloženo jako Moje šablona „${savedUserTemplate.title}“.${assignedNote}` : `Šablona „${savedUserTemplate.title}“ byla uložena do seznamu.${assignedNote}` }
        : (own
          ? { ok: true, message: "Šablona a její úpravy byly uloženy pro tento displej." }
          : { ok: true, message: "Úpravy jsou uloženy pro tento displej, vestavěná šablona se nemění." });
      ok = true;
    } catch (err) {
      const detail = this._e3ErrText(err);
      this._e3SaveError = detail;
      this._templateSaveResult = { ok: false, message: `Uložení selhalo: ${detail}` };
      this._e3ScheduleRetry();
    } finally {
      this._e3SavingList = false;
    }
    if (ok && leave) { this._e3Leave(); return true; }
    this._render();
    this._paint();
    window.clearTimeout(this._e3ToastTimer);
    this._e3ToastTimer = window.setTimeout(() => {
      if (this._templateSaveResult) { this._templateSaveResult = null; this._e3("[data-e3-toast]")?.remove(); }
    }, ok ? 4500 : 9000);
    return ok;
  },

  // ------------------------------------------------ název a odeslání ---
  // Přejmenování šablony v záhlaví: název čeká v _e3PendingTitle a zapíše se při uložení (do seznamu Moje šablony).
  _e3SetTitle(raw, { revert = false } = {}) {
    const template = this._e3Template();
    const current = String(template?.title || "");
    const value = revert ? "" : String(raw ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
    this._e3PendingTitle = value && value !== current ? value : "";
    const shown = this._e3PendingTitle || current;
    this.shadowRoot?.querySelectorAll("[data-e3-title]").forEach((input) => { if (input.value !== shown) input.value = shown; });
    this._e3Touch();
  },

  // Poslat na displej: nejdřív se uloží koncept (a vlastní šablona do seznamu), pak se použije stávající odesílání.
  // Chyba uložení i odeslání se ukáže v záhlaví a hlášce; editor zůstává otevřený.
  async _e3Send() {
    if (this._e3Sending || this._templateSending || this._e3SavingList || this._e3Closing) return;
    const device = this._device?.();
    if (!device || !this._hass) {
      this._e3Toast(false, "Displej není vybraný nebo chybí spojení s Home Assistantem.");
      return;
    }
    this._e3Sending = true;
    this._e3SaveFail = null;
    this._e3SetStatus();
    this._render(); this._paint();
    let outcome = null;
    try {
      const saved = await this._e3Save();
      if (saved !== true) return;
      // Šablona rozpracovaná mimo přiřazení displeje se pro odeslání stane aktivní (stejně jako po uložení nové šablony).
      const id = String(this._selectedDisplayTemplateId || "");
      const address = String(device.address || this._selectedDeviceAddress || "").toUpperCase();
      if (id && address && !(this._assignedDisplayTemplates?.(device) || []).includes(id)) {
        this._displayTemplateAssignments ||= {};
        this._displayTemplateAssignments[address] = [id];
        this._selectedDisplayTemplateSecondaryId = "";
        this._selectedTemplateCanvasSlot = "primary";
        this._displayTemplateLargeLayout = "single";
        await this._e3PersistDraft();
      }
      this._templateSendResult = null;
      await this._sendDisplayTemplatePreview();
      outcome = this._templateSendResult;
      this._templateSendResult = null;
    } catch (err) {
      outcome = { ok: false, message: `Odeslání selhalo: ${this._e3ErrText(err)}` };
    } finally {
      this._e3Sending = false;
    }
    if (!this._e3Open) return;
    if (outcome) this._e3Toast(!!outcome.ok, outcome.message);
    else { this._render(); this._paint(); }
  },

  _e3Toast(ok, message) {
    this._templateSaveResult = { ok, message };
    this._render();
    this._paint();
    window.clearTimeout(this._e3ToastTimer);
    this._e3ToastTimer = window.setTimeout(() => {
      if (this._templateSaveResult) { this._templateSaveResult = null; this._e3("[data-e3-toast]")?.remove(); }
    }, 3500);
  },

  // ------------------------------------------------------ přesný náhled ---
  _e3PreciseKey() {
    const parts = JSON.stringify([
      this._selectedDisplayTemplateId, this._templateDesignerViewport, this._displayTemplateOrientation,
      this._templateEditorElements, this._templateElementAdjustments, this._displayTemplateBindings, this._displayTemplateConfig, this._variantView || "base",
    ], (_k, v) => (typeof v === "string" && v.length > 240 ? `${v.length}:${v.slice(0, 40)}:${v.slice(-40)}` : v));
    return `e3:${parts.length}:${this._hash ? this._hash(parts) : parts.length}`;
  },

  _e3PaintPrecise() {
    const canvas = this._e3("[data-e3-precise-canvas]");
    const note = this._e3("[data-e3-precise-note]");
    if (!canvas) return;
    const device = this._device();
    const size = this._devicePreviewSize(device);
    const shape = E3_VIEWPORTS[this._e3ViewportKey()];
    const matches = Math.max(shape.width, shape.height) === Math.max(size.width, size.height) && Math.min(shape.width, shape.height) === Math.min(size.width, size.height);
    if (!matches) { canvas.style.display = "none"; return; }
    const key = this._e3PreciseKey();
    const draw = (image) => {
      if (!canvas.isConnected) return;
      const ctx = canvas.getContext("2d");
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      if (note) note.textContent = this._e3Tr("Přesný náhled ukazuje obraz tak, jak se pošle na displej. Úpravy jsou pozastavené.");
    };
    const cached = this._e3PreciseCache;
    if (cached?.key === key && cached.image?.complete) { draw(cached.image); return; }
    if (this._e3PrecisePending === key) return;
    this._e3PrecisePending = key;
    // přesný náhled ukazuje právě zvolenou barevnou variantu v její paletě (základní v paletě displeje)
    this._e3RenderImageForCurrent(device, this._variantView || null, this._variantView || "base").then((dataUrl) => {
      if (this._e3PrecisePending !== key) return;
      const image = new Image();
      image.onload = () => {
        if (this._e3PrecisePending !== key) return;
        this._e3PrecisePending = "";
        this._e3PreciseCache = { key, image };
        draw(image);
      };
      image.onerror = () => { this._e3PrecisePending = ""; if (note) note.textContent = this._e3Tr("Přesný náhled se nepodařilo spočítat."); };
      image.src = dataUrl;
    }).catch((error) => {
      this._e3PrecisePending = "";
      if (note) note.textContent = this._e3Tr(`Přesný náhled se nepodařilo spočítat: ${this._message ? this._message(error) : error}`);
    });
  },

  // ------------------------------------------------------ export, import ---
  _e3ExportCurrent() {
    const template = this._e3Template() || {};
    const shape = E3_VIEWPORTS[this._e3ViewportKey()];
    const data = this._variantState();
    const payload = {
      type: "dratek_eink_template",
      version: 1,
      exported_at: new Date().toISOString(),
      template: {
        id: template.id || "blank",
        title: template.title || "Šablona eInk",
        category: template.category || "custom",
        number: template.number || "0",
        variables: template.variables || [],
        elements: structuredClone(data.elements),
        editor_elements: structuredClone(data.elements),
        ...(Object.keys(data.variants || {}).length ? { palette_variants: structuredClone(data.variants) } : {}),
        action: template.action === "dratek_logo_broadcast" ? template.action : "",
        base_template_id: template.user_created ? (template.base_template_id || "") : (template.id === "blank" ? "" : template.id),
        design_width: shape.width,
        design_height: shape.height,
        design_orientation: shape.portrait ? "portrait" : "landscape",
        element_adjustments: structuredClone(data.adjustments),
        user_created: true,
      },
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const safe = String(payload.template.title).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
    a.href = url;
    a.download = `${safe || "sablona"}.dratek-template.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  },

  async _e3ImportElements(file) {
    if (!file) return;
    try {
      if (Number(file.size) > 5 * 1024 * 1024) throw new Error("Soubor je příliš velký (limit 5 MB).");
      const data = this._safeJsonParse(await file.text());
      const raw = data?.template || data || {};
      const list = (Array.isArray(raw.editor_elements) ? raw.editor_elements : Array.isArray(raw.elements) ? raw.elements : [])
        .filter((item) => item && typeof item === "object" && !Array.isArray(item)).slice(0, 500);
      if (!list.length) throw new Error("Soubor neobsahuje žádné prvky.");
      this._pushTemplateHistory?.();
      const stamp = Date.now();
      const renamed = new Map();
      list.forEach((source, index) => {
        renamed.set(source.id, `template-element-${stamp}-${index}`);
        this._templateEditorElements.push(this._normalizeTemplateEditorElement({ ...source, id: `template-element-${stamp}-${index}` }));
      });
      // v základní podobě se k vloženým prvkům převezmou i jejich barevné varianty ze souboru
      if (!this._variantView) {
        for (const [key, variant] of Object.entries(this._variantSanitize(raw.palette_variants))) {
          const elements = Object.fromEntries(Object.entries(variant.elements || {}).filter(([id]) => renamed.has(id)).map(([id, patch]) => [renamed.get(id), patch]));
          const hidden = (variant.hidden || []).filter((id) => renamed.has(id)).map((id) => renamed.get(id));
          if (!Object.keys(elements).length && !hidden.length) continue;
          this._templateVariants ||= {};
          const target = (this._templateVariants[key] ||= {});
          if (Object.keys(elements).length) target.elements = { ...(target.elements || {}), ...elements };
          if (hidden.length) target.hidden = [...(target.hidden || []), ...hidden];
        }
      }
      this._selectedTemplateEditorElementId = this._templateEditorElements.at(-1)?.id || "";
      this._selectedTemplatePart = "";
      this._e3Toast(true, `Vloženo prvků: ${list.length}.`);
    } catch (error) {
      this._e3Toast(false, `Soubor se nepodařilo vložit: ${error.message || error}`);
    }
  },

  // ------------------------------------------------------------ navázání ---
  // Volá se po každém vykreslení stránky (panel-render-ui.mixin.js, hned po _bind()).

  _e3Teardown() {
    // Odchod z panelu s rozpracovaným konceptem (disconnectedCallback): odešli ho, dokud je příznak editoru ještě nastaven.
    if (this._e3Open) this._e3FlushOnLeave();
    this._e3UnbindLifecycle();
    if (this._e3KeyHandler) { window.removeEventListener("keydown", this._e3KeyHandler, true); this._e3KeyHandler = null; }
    this._e3Resize?.disconnect?.();
    this._e3Resize = null;
    this._e3MultiTeardown?.();
    window.clearTimeout(this._e3NudgeTimer);
    window.clearTimeout(this._e3ToastTimer);
    this._e3Ptrs = null;
  },

  _bindEditorV3() {
    const root = this.shadowRoot;
    // Vlastní editor (Obrázkové studio) tuto vrstvu nepoužívá, ale tlačítko Zpět ano.
    root.querySelectorAll("[data-template-editor-back]").forEach((button) => button.addEventListener("click", () => this._e3Leave()));
    const shell = root.querySelector("[data-e3-shell]");
    if (this._activeTab !== "display-settings" || this._displaySettingsView !== "designer" || !shell) {
      if (this._e3Open && !shell) {
        // Editor se zavřel jinudy (např. přepnutím záložky): odešli rozpracovaný koncept a ukliď.
        this._e3FlushOnLeave();
        this._variantSwitch?.(null);
        this._e3Open = false;
        this._e3Teardown();
        this._toggleModalScrollLock?.(false);
      }
      return;
    }
    this._toggleModalScrollLock?.(true);
    this._variantBind?.(shell);
    if (this._e3First) {
      // Podpisy se berou až po prvním navázání, protože části hotových šablon si při něm samy doplní výchozí úpravy.
      this._e3First = false;
      this._e3SavedSig = this._e3ListSig = this._e3Sig();
    }
    this._e3SetStatus();

    this._e3BindLifecycle();
    if (!this._e3KeyHandler) {
      this._e3KeyHandler = (event) => this._e3OnKey(event);
      window.addEventListener("keydown", this._e3KeyHandler, true);
    }
    this._e3BindMulti?.();
    this._e3BindShell(shell);
    this._e3BindStage(root.querySelector("[data-e3-stage]"));
    this._e3BindDynamic(shell);
    // Změna dat (i z jiných obslužných rutin) = odpočet automatického konceptu.
    if (this._e3Sig() !== this._e3SavedSig) this._e3Touch();
    if (this._e3Precise) this._e3PaintPrecise();
  },

  _e3BindShell(shell) {
    shell.addEventListener("click", (event) => {
      const el = event.target.closest("[data-e3-act]");
      const inPop = event.target.closest("[data-e3-pop]");
      if (!el) {
        if (!inPop && !event.target.closest("[data-e3-menu]")) { this._e3ClosePop(); this._e3CloseMenu(); }
        return;
      }
      this._e3Act(el.dataset.e3Act, el, event);
    });
    shell.addEventListener("pointerdown", (event) => {
      if (!event.target.closest("[data-e3-pop]") && !event.target.closest("[data-e3-act=pop-color],[data-e3-act=pop-icon],[data-e3-act=pop-entity],[data-e3-act=pop-mcolor],[data-e3-act=pop-malign],[data-e3-act=display]")) this._e3ClosePop();
      if (!event.target.closest(".e3-menu-wrap")) this._e3CloseMenu();
    });
    // Po vložení dlaždice z palety rovnou psát text / vybrat entitu (obsluhu vložení dělá původní kód).
    shell.addEventListener("click", (event) => {
      const tile = event.target.closest?.("[data-template-editor-tool]");
      if (!tile) return;
      const tool = tile.dataset.templateEditorTool;
      // Text: rovnou psát; prvky, které zobrazují hodnotu (graf, ukazatel, signalizace, průběh): rovnou vybrat entitu.
      this._e3AfterAdd = tile.dataset.e3After || (["text", "button", "qr"].includes(tool) ? "text" : ["chart", "gauge", "signal", "slider"].includes(tool) ? "entity" : "");
    }, true);
    shell.addEventListener("change", (event) => { if (event.target.matches?.("[data-e3-title]")) { this._e3SetTitle(event.target.value); event.stopPropagation(); } }, true);
    shell.addEventListener("keydown", (event) => {
      if (!event.target.matches?.("[data-e3-title]")) return;
      if (event.key === "Enter") { event.preventDefault(); event.target.blur(); }
      else if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); this._e3SetTitle("", { revert: true }); event.target.blur(); }
      event.stopPropagation();
    });
    shell.addEventListener("input", (event) => this._e3OnInput(event, false));
    shell.addEventListener("change", (event) => this._e3OnInput(event, true));
    shell.addEventListener("focusin", (event) => { if (event.target.closest?.("[data-e3-text]")) shell.classList.add("is-text-edit"); });
    shell.addEventListener("focusout", (event) => { if (event.target.closest?.("[data-e3-text]")) shell.classList.remove("is-text-edit"); });
    shell.addEventListener("dragstart", (event) => {
      const tile = event.target.closest?.("[data-template-editor-tool]");
      if (!tile) return;
      let preset = {};
      try { preset = JSON.parse(tile.dataset.templateEditorPreset || "{}"); } catch (_e) { /* cizí předvolba */ }
      event.dataTransfer.effectAllowed = "copy";
      event.dataTransfer.setData("application/x-dratek-template-element", JSON.stringify({ type: tile.dataset.templateEditorTool, icon: tile.dataset.templateEditorIcon || "", preset }));
    });
    this._e3BindLayerDrag?.(shell);
    shell.querySelector("#e3ImportFile")?.addEventListener("change", (event) => {
      const file = event.target.files?.[0];
      event.target.value = "";
      this._e3ImportElements(file);
    });
  },

  // „Smazat všechny vlastní prvky“: místo okna potvrzení řádek přímo v menu (Escape / zavření menu to zruší; akce jde vrátit Zpět).
  _e3AskClear(item) {
    if (!(this._templateEditorElements || []).length) { this._e3CloseMenu(); return; }
    this._e3CloseClearAsk(false);
    const row = document.createElement("div");
    row.className = "e3-confirm";
    row.dataset.e3Confirm = "";
    row.setAttribute("role", "group");
    row.setAttribute("aria-label", this._e3Tr("Potvrdit smazání všech prvků"));
    row.innerHTML = `<span>${e3esc(this._e3Tr("Opravdu smazat vše?"))}</span><button type="button" class="is-danger" data-e3-act="clear-yes">${e3esc(this._e3Tr("Smazat"))}</button><button type="button" data-e3-act="clear-no">${e3esc(this._e3Tr("Zrušit"))}</button>`;
    item.hidden = true;
    item.after(row);
    row.querySelector("[data-e3-act=clear-no]")?.focus({ preventScroll: true });
  },

  _e3CloseClearAsk(refocus) {
    const menu = this._e3("[data-e3-menu]");
    menu?.querySelectorAll("[data-e3-confirm]").forEach((row) => row.remove());
    const item = menu?.querySelector("[data-e3-act=clear]");
    if (item) { const was = item.hidden; item.hidden = false; if (refocus && was) item.focus({ preventScroll: true }); }
  },

  _e3CloseMenu() {
    const menu = this._e3("[data-e3-menu]");
    if (!menu || menu.hidden) return;
    this._e3CloseClearAsk(false);
    menu.hidden = true;
    this._e3("[data-e3-act=menu]")?.setAttribute("aria-expanded", "false");
  },

  // ------------------------------------------------------------- akce ---
  _e3Act(act, el, event) {
    const keepMenu = ["menu", "clear", "clear-no"].includes(act);
    if (!keepMenu) this._e3CloseMenu();
    if (!["pop-color", "pop-icon", "pop-entity", "pop-mcolor", "pop-malign", "display", "add-search"].includes(act) && !el.closest("[data-e3-pop]")) this._e3ClosePop();
    const sel = this._templateEditorElement?.();
    switch (act) {
      case "exit": if (this._e3NeedsListSave()) this._e3Done(); else this._e3Exit(); break;
      case "send": this._e3Send(); break;
      case "done": this._e3Done(); break;
      case "save": this._e3Save(); break;
      case "save-copy": this._e3Save({ asCopy: true }); break;
      case "fail-retry": {
        const kind = this._e3SaveFail?.kind;
        this._e3SaveFail = null;
        if (kind === "done") this._e3Done(); else this._e3Exit();
        break;
      }
      case "fail-discard": this._e3SaveFail = null; window.clearTimeout(this._e3Timer); this._e3Leave(); break;
      case "undo": this._undoTemplateHistory?.(); break;
      case "redo": this._redoTemplateHistory?.(); break;
      case "menu": {
        const menu = this._e3("[data-e3-menu]");
        menu.hidden = !menu.hidden;
        el.setAttribute("aria-expanded", String(!menu.hidden));
        if (!menu.hidden) menu.querySelector("button")?.focus?.({ preventScroll: true });
        break;
      }
      case "open-data": this._e3OpenData(); break;
      case "pick-close": this._e3ClosePick(); break;
      case "open-sheet": this._e3OpenPanel("props"); break;
      case "open-layers": this._e3OpenPanel("layers"); break;
      case "grid": this._e3Grid = !this._e3Grid; this._e3("[data-e3-world]")?.classList.toggle("is-grid", this._e3Grid); this._e3("[data-e3-grid-label]").textContent = this._e3Tr(this._e3Grid ? "Skrýt mřížku" : "Zobrazit mřížku"); break;
      case "snap": this._e3SnapOff = !this._e3SnapOff; this._e3("[data-e3-snap-label]").textContent = this._e3Tr(this._e3SnapOff ? "Zapnout přichytávání" : "Vypnout přichytávání"); break;
      case "export": this._e3ExportCurrent(); break;
      case "import": this._e3("#e3ImportFile")?.click(); break;
      case "keys": this._e3OpenPop("keys", el); break;
      case "clear": this._e3AskClear(el); break;
      case "clear-no": this._e3CloseClearAsk(true); break;
      case "clear-yes":
        this._e3CloseClearAsk(false);
        if (!(this._templateEditorElements || []).length) break;
        this._pushTemplateHistory?.();
        this._templateEditorElements = [];
        this._selectedTemplateEditorElementId = "";
        this._templateSaveResult = null;
        this._render(); this._paint();
        break;
      case "sheet": this._e3SheetOpen = !this._e3SheetOpen; this._e3("[data-e3-shell]")?.classList.toggle("is-sheet-open", this._e3SheetOpen); break;
      case "zoom-in": this._e3ZoomBy(1.25); break;
      case "zoom-out": this._e3ZoomBy(1 / 1.25); break;
      case "zoom-fit": this._e3ZoomFit(); break;
      case "precise": this._e3Precise = !this._e3Precise; this._render(); this._paint(); break;
      case "display": this._e3OpenPop("display", el); break;
      case "viewport": this._e3SetViewport(el.dataset.v); break;
      case "dup": this._e3Duplicate(); break;
      case "del": this._e3Delete(); break;
      case "select": this._e3SelectElement(el.dataset.id, event); break;
      default: if (!this._e3MultiAct?.(act, el, event)) this._e3PropsAct(act, el, event, sel);
    }
  },

  _e3SetViewport(viewport) {
    if (!E3_VIEWPORTS[viewport] || viewport === this._templateDesignerViewport) { this._e3ClosePop(); return; }
    this._reflowTemplateEditorElements?.(this._templateDesignerViewport || "wide", viewport);
    this._templateDesignerViewport = viewport;
    const portrait = viewport === "narrow" || viewport === "large-portrait";
    this._displayTemplateOrientation = portrait ? "portrait" : "landscape";
    this._displayTemplateFormats ||= { primary: "wide", secondary: "narrow" };
    this._displayTemplateFormats.primary = portrait ? "narrow" : "wide";
    this._templateSaveResult = null;
    this._e3Zoom = 1; this._e3Pan = { x: 0, y: 0 };
    this._rememberActiveTemplateEditorState?.();
    this._e3Pop = null;
    this._render();
    this._paint();
    this._e3FlushDraft().then(() => this._e3SetStatus());
  },

  // Klepnutí na prvek ve Vrstvách; se Shiftem / Ctrl přidá nebo odebere prvek z výběru.
  _e3SelectElement(id, event = null) {
    if (event && (event.shiftKey || event.ctrlKey || event.metaKey) && id) {
      const sel = this._e3SelIds();
      const drop = new Set(this._e3Expand([id]));
      this._e3SetSel(sel.includes(id) ? sel.filter((entry) => !drop.has(entry)) : [...sel, id]);
      return;
    }
    this._e3SetSel(id ? [id] : []);
  },

  _e3Delete() {
    if (this._e3IsMulti()) { this._e3DeleteMulti(); return; }
    if (this._selectedTemplateEditorElementId) { this._deleteSelectedTemplateElement?.(); return; }
    const part = this._selectedTemplatePart;
    const adj = part ? this._templateElementAdjustments?.[part] : null;
    if (!adj) return;
    this._pushTemplateHistory?.();
    adj.hidden = true;
    this._selectedTemplatePart = "";
    this._render(); this._paint();
  },

  _e3Duplicate() {
    if (this._e3IsMulti()) { this._e3DuplicateMulti(); return; }
    const item = this._templateEditorElement?.();
    if (!item) return;
    this._pushTemplateHistory?.();
    const clone = structuredClone(item);
    clone.id = `template-element-${Date.now()}-${this._templateEditorElements.length}`;
    clone.label = `${item.label || ""} kopie`.trim();
    clone.x = Math.min(100 - clone.w, clone.x + 3);
    clone.y = Math.min(100 - clone.h, clone.y + 4);
    this._templateEditorElements.push(clone);
    this._selectedTemplateEditorElementId = clone.id;
    this._templateSaveResult = null;
    this._render(); this._paint();
  },

  _e3Copy() {
    if (this._e3IsMulti()) { this._e3Clip = structuredClone(this._e3Items()); return true; }
    const item = this._templateEditorElement?.();
    if (!item) return false;
    this._e3Clip = structuredClone(item);
    return true;
  },

  _e3Paste() {
    if (!this._e3Clip) return;
    const source = Array.isArray(this._e3Clip) ? this._e3Clip : [this._e3Clip];
    if (!source.length) return;
    this._pushTemplateHistory?.();
    this._e3ClipN = (this._e3ClipN || 0) + 1;
    const stamp = Date.now();
    const clones = source.map((entry, index) => {
      const clone = structuredClone(entry);
      clone.id = `template-element-${stamp}-${this._templateEditorElements.length + index}`;
      clone.x = Math.max(0, Math.min(100 - clone.w, clone.x + 3 * this._e3ClipN));
      clone.y = Math.max(0, Math.min(100 - clone.h, clone.y + 4 * this._e3ClipN));
      return clone;
    });
    this._templateEditorElements.push(...clones);
    this._e3SetSel(clones.map((clone) => clone.id), { expand: false });
  },

  // --------------------------------------------------------- klávesnice ---
  _e3OnKey(event) {
    if (this._activeTab !== "display-settings" || this._displaySettingsView !== "designer" || !this._e3Open) return;
    const typing = this._isTypingEvent?.(event);
    const mod = event.ctrlKey || event.metaKey;
    const key = event.key;
    if (key === "Escape") {
      if (this._e3ClosePick()) { event.preventDefault(); event.stopPropagation(); return; }
      if (this._e3ClosePopIfOpen() || this._e3MenuOpen()) { event.preventDefault(); event.stopPropagation(); this._e3CloseMenu(); return; }
      if (this._e3Add) { event.preventDefault(); event.stopPropagation(); this._e3Add = null; this._render(); this._paint(); return; }
      if (typing && event.target?.matches?.("[data-e3-text]")) { event.target.blur(); event.stopPropagation(); return; }
      if (!typing && (this._selectedTemplateEditorElementId || this._selectedTemplatePart || this._e3IsMulti())) {
        event.preventDefault(); event.stopPropagation();
        this._selectedTemplateEditorElementId = ""; this._selectedTemplatePart = ""; this._e3Multi = [];
        this._render(); this._paint();
      }
      return;
    }
    if (mod && key.toLowerCase() === "s") { event.preventDefault(); event.stopPropagation(); this._e3Save(); return; }
    if (typing) return;
    if (this._e3Precise && key !== "Escape") return;
    const lower = key.toLowerCase();
    if (mod && lower === "z" && !event.shiftKey) { event.preventDefault(); event.stopPropagation(); this._undoTemplateHistory?.(); return; }
    if (mod && (lower === "y" || (event.shiftKey && lower === "z"))) { event.preventDefault(); event.stopPropagation(); this._redoTemplateHistory?.(); return; }
    if (mod && lower === "a") { event.preventDefault(); event.stopPropagation(); this._e3SelectAll(); return; }
    if (mod && lower === "g") { event.preventDefault(); event.stopPropagation(); if (event.shiftKey) this._e3Ungroup(); else this._e3Group(); return; }
    if (mod && lower === "d") { event.preventDefault(); event.stopPropagation(); this._e3Duplicate(); return; }
    if (mod && lower === "c") { if (this._e3Copy()) { event.preventDefault(); } return; }
    if (mod && lower === "v") { if (this._e3Clip) { event.preventDefault(); this._e3Paste(); } return; }
    if (mod && (key === "]" || key === "[")) { event.preventDefault(); this._e3Order(key === "]" ? "front" : "back"); return; }
    if (mod || event.altKey) return;
    // Šipky na tlačítkách, záložkách, v menu a seznamech nechají prohlížeč, ať si je obslouží sám.
    const path = typeof event.composedPath === "function" ? event.composedPath() : [event.target];
    const inControl = path.some((n) => n?.matches?.("button,[role=menuitem],select,summary,input,textarea,[data-e3-menu],[data-e3-pop],.e3-add-pop"));
    if (key.startsWith("Arrow")) { if (!inControl || path[0]?.matches?.(".template-overlay")) this._e3Nudge(event); return; }
    if (key === "Delete" || key === "Backspace") {
      if (inControl && !path[0]?.matches?.(".template-overlay")) return;
      if (this._selectedTemplateEditorElementId || this._selectedTemplatePart || this._e3IsMulti()) { event.preventDefault(); this._e3Delete(); }
      return;
    }
    // Mezerník + tažení posouvá pohled (levé tlačítko jinak kreslí lasso).
    if (key === " " && !inControl) { event.preventDefault(); if (!this._e3SpaceDown) { this._e3SpaceDown = true; this._e3("[data-e3-stage]")?.classList.add("is-space"); } return; }
    if (inControl && key !== "?" ) { if (key === "Enter" || key === " ") return; }
    if (key === "Enter" && this._selectedTemplateEditorElementId && !inControl) { if (this._e3FocusText()) event.preventDefault(); return; }
    if (key === "+" || key === "=") { event.preventDefault(); this._e3ZoomBy(1.25); return; }
    if (key === "-") { event.preventDefault(); this._e3ZoomBy(1 / 1.25); return; }
    if (key === "0") { event.preventDefault(); this._e3ZoomFit(); return; }
    if (lower === "n") { event.preventDefault(); this._e3Act("add", this._e3("[data-e3-act=add]") || document.body, event); return; }
    if (lower === "g") { event.preventDefault(); this._e3Act("grid", this._e3("[data-e3-act=grid]") || document.body, event); return; }
    if (key === "?") { event.preventDefault(); this._e3OpenPop("keys", this._e3("[data-e3-act=menu]")); }
  },

  _e3MenuOpen() { const m = this._e3("[data-e3-menu]"); return !!m && !m.hidden; },
};
