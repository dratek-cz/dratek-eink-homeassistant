// Nastavení šablony: jedno místo pro všechno, co vzhled potřebuje.
//
// Stejný obsah se vykresluje v detailu displeje (krok 2 "Nastavení") i v pravém
// panelu editoru šablon (záložka Data) - žádné modální okno, plátno ani náhled
// zůstávají vidět. Obsluhy událostí (výběr entity, ruční hodnoty, zastávka, stát
// radaru, obrázek) zůstávají v panel-inspector.mixin.js a navazují se podle
// stejných data-atributů jako dřív.

import { registerRedesignStrings } from "./panel-i18n-redesign.js?v=redesign-22-cp1";

const ICON_CLASS_KINDS = ["icon", "plate"];

export const templateSettingsMixin = {
  // The look whose settings step 2 shows: normally the one on the display.
  _tsetTemplateFor(template) {
    const id = this._detailSettingsTemplateId;
    if (!id || this._detailSettingsFor !== this._selectedDisplayTemplateId || id === template?.id) return template;
    return this._displayTemplateCards?.().find((item) => item.id === id) || template;
  },

  _tsetIsRadar(template) {
    return template?.id === "radar" || template?.category === "radar" || String(template?.id || "").includes("radar");
  },

  _tsetMetas(template) {
    const variables = Array.isArray(template?.variables) ? template.variables : [];
    return variables.map((variable, index) => ({ variable, index, meta: this._templateVariableMeta(variable, index) }));
  },

  // Řádek patří do "Možnosti šablony", když se v něm píše ručně (text, ikona, barva).
  _tsetIsOptionRow(template, meta) {
    return Boolean(template?.manualValues || template?.manualOnly || ICON_CLASS_KINDS.includes(meta.valueKind));
  },

  // Má šablona nějaké vlastní volby? (stát, zastávka, obrázek, ruční texty)
  _tsetHasOptions(template) {
    if (!template) return false;
    if (this._tsetIsRadar(template) || template.id === "transport" || template.id === "custom_image") return true;
    return this._tsetMetas(template).some(({ meta }) => this._tsetIsOptionRow(template, meta));
  },

  _tsetOptionsNote(template) {
    if (this._tsetIsRadar(template)) return "Volby mapy";
    if (template?.id === "custom_image") return "Výběr obrázku";
    return "Možnosti šablony";
  },

  // Stavový pruh: stávající logika Připraveno / Částečně nastaveno / Je potřeba nastavit / Bez nastavení.
  _tsetStatusModel(template) {
    const info = this._templateStatusInfo(template);
    const options = this._tsetHasOptions(template);
    if (info.kind === "none") {
      if (!options) {
        return { state: "complete", icon: "mdi:check-circle-outline", title: "Bez nastavení", text: "Tato šablona nepotřebuje žádná čidla ani volby.", missing: [] };
      }
      if (this._tsetIsRadar(template)) return { state: "complete", icon: "mdi:map-marker-radius-outline", title: "Volby mapy", text: String(template?.id || "").includes("local") ? "Vyberte, jak daleko od domova mapa sahá." : "Vyberte oblast, kterou mapa ukáže.", missing: [] };
      if (template.id === "custom_image") return { state: "complete", icon: "mdi:image-outline", title: "Výběr obrázku", text: "Vyberte nebo nahrajte obrázek, který se zobrazí na displeji.", missing: [] };
      return { state: "complete", icon: "mdi:tune-vertical", title: "Možnosti šablony", text: "Vyplňte volby níže.", missing: [] };
    }
    if (template.id === "transport") {
      return info.kind === "ready"
        ? { state: "complete", icon: "mdi:check-circle", title: "Připraveno", text: "Zastávka je nastavená.", missing: [] }
        : { state: "empty", icon: "mdi:alert-circle-outline", title: "Je potřeba nastavit", text: "Vyberte zastávku níže.", missing: [] };
    }
    if (info.kind === "ready") return { state: "complete", icon: "mdi:check-circle", title: "Připraveno", text: "Všechny údaje jsou napojené na Home Assistant.", missing: [] };
    if (info.kind === "partial") return { state: "partial", icon: "mdi:progress-check", title: info.label, text: "Zbývá nastavit:", missing: info.missing || [] };
    const manual = template.manualOnly || template.manualValues;
    return { state: "empty", icon: "mdi:alert-circle-outline", title: "Je potřeba nastavit", text: manual ? "Zatím se ukazují ukázkové hodnoty. Vyplňte je níže." : "Zatím se ukazují ukázková data. U každého řádku níže vyberte entitu.", missing: [] };
  },

  _renderTsetStatus(template) {
    const model = this._tsetStatusModel(template);
    const missing = model.missing.length
      ? `<span class="tset-missing">${model.missing.map((name) => `<b>${this._escape(name)}</b>`).join("")}</span>`
      : "";
    return `<div class="step-status tset-status is-${model.state}" role="status"><ha-icon icon="${model.icon}"></ha-icon><span><b>${this._escape(model.title)}</b>${this._escape(model.text)}${missing}</span></div>`;
  },

  _tsetSection(icon, title, hint, body, extraClass = "") {
    return `<section class="tset-section ${extraClass}"><header class="tset-section-head"><h3><ha-icon icon="mdi:${icon}"></ha-icon>${this._escape(title)}</h3>${hint ? `<p>${this._escape(hint)}</p>` : ""}</header>${body}</section>`;
  },

  _tsetCustomImage() {
    const size = this._devicePreviewSize?.(this._device?.() ?? null) || { width: 296, height: 128 };
    const long = Math.max(size.width, size.height);
    const short = Math.min(size.width, size.height);
    const portrait = this._displayTemplateOrientation === "portrait";
    const width = portrait ? short : long;
    const height = portrait ? long : short;
    const asset = this._activeCustomImageAsset?.();
    const source = asset ? this._paletteImageSrc(asset, this._device?.()) : this._customImageDataUrl;
    return `<div class="custom-image-template-widget tset-image">
      <div class="custom-image-template-preview" style="aspect-ratio:${width}/${height}">
        <img src="${this._escape(source || this._frontendAssetUrl("images/parrot-source.png"))}" alt="Stínovaný náhled vlastního obrázku">
      </div>
      <div class="tset-image-side">
        <small>${this._escape(this._customImageName || "Ukázkový papoušek")}</small>
        <input id="customImageTemplateFile" type="file" accept="image/png,image/jpeg,image/webp" hidden>
        <button type="button" class="studio-btn is-teal" data-custom-image-template-upload><ha-icon icon="mdi:image-plus"></ha-icon> Vybrat barevný obrázek</button>
        <button type="button" class="studio-btn" data-custom-image-template-default><ha-icon icon="mdi:bird"></ha-icon> Použít ukázkového papouška</button>
        <button type="button" class="studio-btn" data-display-template-configure="custom_image"><ha-icon icon="mdi:image-multiple-outline"></ha-icon> Knihovna a úpravy obrázků</button>
        <p>Obrázek se automaticky ořízne na přesné rozlišení displeje a barevným rozptylem převede na bílé, černé, červené a žluté fyzické pixely. Oranžová vzniká střídáním červených a žlutých pixelů.</p>
      </div>
    </div>`;
  },

  // Jeden kompaktní řádek: ikona | název + krátký popis + aktuální hodnota | výběr entity (nebo ruční pole).
  _renderTsetRow(template, { variable, index, meta }) {
    const binding = String(this._templateBinding(template, meta) || "");
    const bindingKey = `${template?.id}:${meta.key}`;
    const isIcon = meta.valueKind === "icon";
    const isPlate = meta.valueKind === "plate";
    const manualOnly = isIcon || isPlate || !!template?.manualOnly;
    const manualValue = binding.startsWith("literal:")
      ? binding.slice("literal:".length)
      : (template?.manualValues && binding && !binding.includes(".") && !binding.startsWith("internal:") ? binding : "");
    const entityBinding = binding && !binding.startsWith("literal:") && binding.includes(".") ? binding : "";
    // Weather template: the built-in source (Open-Meteo, no key) is offered beside the entity picker.
    const weatherRow = this._tsetIsWeatherRow(template, meta);
    const builtin = weatherRow && this._isBuiltinWeather(binding);
    const unavailableEntity = weatherRow && !builtin && Boolean(entityBinding) && this._weatherEntityUnavailable(entityBinding);
    const isSet = Boolean(manualValue || entityBinding || builtin);
    let current = "";
    if (isSet && !isIcon && !isPlate) {
      try { current = String(this._templateDisplayValue(template, index, "") || "").trim(); } catch (_e) { current = ""; }
      if (!current && entityBinding && !unavailableEntity) current = String(this._hass?.states?.[entityBinding]?.state ?? "").trim();
      if (!current && builtin) current = "Vestavěné počasí";
    }
    const generic = String(meta.description || "").startsWith("Vyberte entitu Home Assistantu");
    const description = isPlate ? "Barva plochy pod ikonou." : manualOnly && !isIcon ? "Text, který se vytiskne na displej." : (generic || template?.manualValues) ? "" : meta.description;
    const chip = isIcon || isPlate
      ? ""
      : isSet
        ? `<span class="tset-val is-set"><ha-icon icon="mdi:check-circle"></ha-icon>${current ? `<span class="tset-val-text">${this._escape(current)}</span>` : `<span>Nastaveno</span>`}</span>`
        : `<span class="tset-val is-unset"><ha-icon icon="mdi:alert-circle-outline"></ha-icon><span>Nenastaveno</span></span>`;
    const wide = isIcon || isPlate;
    let control;
    if (isIcon) control = this._renderTemplateIconSetting(bindingKey, meta, manualValue);
    else if (isPlate) control = this._renderTemplatePlateSetting(bindingKey, manualValue);
    else {
      const literal = template?.manualValues
        ? `<input type="text" class="tset-input" data-template-literal-value="${this._escape(bindingKey)}" value="${this._escape(manualValue)}" placeholder="${this._escape(manualOnly ? "Text na displeji" : "Ruční hodnota")}" aria-label="${this._escape(manualOnly ? "Hodnota" : "Ruční hodnota")}">`
        : "";
      const picker = manualOnly ? "" : `<ha-selector data-template-entity-picker="${this._escape(bindingKey)}" data-template-default-entity="${this._escape(entityBinding)}"></ha-selector>`;
      const builtinButton = weatherRow
        ? `<button type="button" class="tset-builtin ${builtin ? "is-on" : ""}" data-template-builtin-weather="${this._escape(bindingKey)}" aria-pressed="${builtin}" title="Počasí z Open-Meteo pro polohu domova z Home Assistantu. Funguje bez API klíče i bez entity weather."><ha-icon icon="mdi:weather-partly-cloudy"></ha-icon><span>Vestavěné počasí (Open-Meteo, bez klíče)</span></button>`
        : "";
      const warning = unavailableEntity
        ? `<p class="tset-builtin-warn" role="status"><ha-icon icon="mdi:alert-outline"></ha-icon><span>Entita není dostupná – použije se vestavěné počasí</span></p>`
        : "";
      control = `${builtinButton}${literal}${picker}${warning}`;
    }
    const iconName = isIcon ? (manualValue || meta.icon) : meta.icon;
    return `<div class="tset-row ${isSet || isIcon || isPlate ? "is-set" : "is-unset"} ${wide ? "is-wide" : ""} ${template?.manualValues && !manualOnly && !wide ? "has-both" : ""}">
      <span class="tset-ic" aria-hidden="true"><ha-icon icon="mdi:${this._escape(iconName)}"></ha-icon></span>
      <div class="tset-txt"><div class="tset-name"><strong>${this._escape(meta.label)}</strong>${chip}</div>${description ? `<small>${this._escape(description)}</small>` : ""}</div>
      <div class="tset-ctl">${control}</div>
    </div>`;
  },

  // Slots that can take the built-in weather: the data rows of the weather template.
  _tsetIsWeatherRow(template, meta) {
    if (template?.id !== "weather" && template?.id !== "v2_weather") return false;
    return ["temperature", "weather", "forecast", "humidity", "wind_speed", "pressure"].includes(this._templateSlotKind(meta.label, meta.icon));
  },

  _renderTsetAutoRow(rows) {
    if (!rows.length) return "";
    return `<div class="tset-auto"><ha-icon icon="mdi:home-assistant"></ha-icon><span>Doplní Home Assistant automaticky:${rows.map(({ meta }) => `<b>${this._escape(meta.label)}</b>`).join("")}</span></div>`;
  },

  // Návod přímo na stránce: rozbalovací část, otevřený stav se pamatuje.
  _renderTsetGuide(template) {
    const recipe = this._templateSetupRecipes()[template?.id];
    if (!recipe) return "";
    const groups = this._templateIntegrationGroups(recipe);
    const missing = groups.some((group) => !group.found);
    const docLink = (option) => (option.documentationUrl
      ? `<a class="tset-link" href="${this._escape(option.documentationUrl)}" target="_blank" rel="noopener noreferrer"><ha-icon icon="mdi:open-in-new"></ha-icon>${this._escape(option.linkLabel)}</a>`
      : "");
    const integrations = groups.map((group) => {
      const body = group.choice
        ? `<p>Stačí jedna z těchto možností:</p><ul>${group.options.map((option) => `<li><strong>${this._escape(option.name)}</strong> <small>${this._escape(option.why)}</small> ${docLink(option)}</li>`).join("")}</ul>`
        : `<p>${this._escape(group.options[0].why)} ${docLink(group.options[0])}</p>`;
      return `<li class="${group.found ? "is-found" : "is-missing"}"><div class="tset-int-top"><strong>${this._escape(group.label)}</strong><span class="studio-chip ${group.found ? "ok" : "warn"}"><ha-icon icon="mdi:${group.found ? "check-circle" : "alert-circle-outline"}"></ha-icon>${group.found ? "Nalezeno" : "Chybí"}</span></div>${body}</li>`;
    }).join("");
    const steps = (recipe.steps || []).map((step) => `<li>${this._escape(step)}</li>`).join("");
    return `<details class="tset-guide" data-tset-guide ${this._tsetGuideOpen ? "open" : ""}>
      <summary><ha-icon icon="mdi:help-circle-outline"></ha-icon><span class="tset-guide-title">Jak to zprovoznit</span>${groups.length ? `<span class="studio-chip ${missing ? "warn" : "ok"}">${missing ? "Chybí integrace" : "Vše nalezeno"}</span>` : ""}<ha-icon class="tset-chev" icon="mdi:chevron-down"></ha-icon></summary>
      <div class="tset-guide-body">
        ${recipe.summary ? `<p class="tset-guide-sum">${this._escape(recipe.summary)}</p>` : ""}
        ${integrations ? `<h4>Co je potřeba v Home Assistantu</h4><ul class="tset-ints">${integrations}</ul>` : ""}
        ${steps ? `<h4>Postup zprovoznění</h4><ol class="tset-steps">${steps}</ol>` : ""}
        ${recipe.note ? `<p class="tset-note"><ha-icon icon="mdi:information-outline"></ha-icon><span>${this._escape(recipe.note)}</span></p>` : ""}
      </div>
    </details>`;
  },

  // context: "detail" (krok 2 v detailu displeje) | "editor" (záložka Data v editoru)
  _renderTemplateSettings(template, context = "detail") {
    if (!template) return "";
    try { this._templateVariableCropContext?.(template); } catch (_e) { /* jen vedlejší efekty: ikony, radar, zastávky */ }
    const rows = this._tsetMetas(template);
    const isTransit = template.id === "transport";
    const radar = this._tsetIsRadar(template);
    const custom = template.id === "custom_image";
    const optionRows = isTransit ? [] : rows.filter(({ meta }) => !meta.automatic && this._tsetIsOptionRow(template, meta));
    const dataRows = isTransit ? [] : rows.filter(({ meta }) => !meta.automatic && !this._tsetIsOptionRow(template, meta));
    const autoRows = isTransit ? [] : rows.filter(({ meta }) => meta.automatic);

    let options = "";
    if (radar) options += this._renderMeteoradarSettings(template?.id, this._selectedDeviceAddress);
    if (isTransit) options += this._renderTransitStopPicker();
    if (custom) options += this._tsetCustomImage();
    if (optionRows.length) options += `<div class="tset-rows">${optionRows.map((row) => this._renderTsetRow(template, row)).join("")}</div>`;
    if (template.id === "price" && this._selectedDeviceAddress) {
      const address = this._escape(this._selectedDeviceAddress);
      options += `<div class="tset-actions"><button type="button" class="studio-btn ${this._devicePriceSaleActive(this._selectedDeviceAddress) ? "is-sale" : ""}" data-device-price-sale="${address}"><ha-icon icon="mdi:tag-outline"></ha-icon>Akční cena</button></div>`;
    }
    const optionHint = template.manualOnly
      ? "Tato šablona nic nečte z Home Assistantu. Co napíšete, to se vytiskne."
      : template.manualValues
        ? "Napište hodnotu, nebo vyberte entitu. Ruční hodnota má přednost."
        : "";

    let data = "";
    if (dataRows.length || autoRows.length) {
      data = `<div class="tset-rows">${dataRows.map((row) => this._renderTsetRow(template, row)).join("")}</div>${this._renderTsetAutoRow(autoRows)}`;
    }
    const dataHint = dataRows.length ? "U každého řádku vyberte entitu. Nenastavené řádky zatím ukazují ukázková data." : "";

    return `<div class="tset tset-${context}">
      ${this._renderTsetStatus(template)}
      ${options ? this._tsetSection("tune-variant", "Možnosti šablony", optionHint, options, "tset-options") : ""}
      ${dataRows.length ? this._tsetSection("home-assistant", "Údaje z Home Assistantu", dataHint, data, "tset-data") : this._renderTsetAutoRow(autoRows)}
      ${this._renderTsetGuide(template)}
    </div>`;
  },

  // Meteoradar: jedna volba oblasti (stát / Evropa) nebo dosahu (okolí), přepínač šipek proudění,
  // řádek o poloze domova a malý živý náhled přesně toho, co displej dostane.
  _renderMeteoradarSettings(templateId = "radar", address = "") {
    const local = String(templateId || "").includes("local");
    const addr = this._escape(address || "");
    const config = this._displayTemplateConfig || {};
    const flow = config.meteoradar_show_flow !== false;
    const row = (icon, name, hint, control, wide = false) => `<div class="tset-row ${wide ? "is-wide" : ""}">
      <span class="tset-ic"><ha-icon icon="${icon}"></ha-icon></span>
      <div class="tset-txt"><div class="tset-name"><strong>${this._escape(name)}</strong></div><small>${this._escape(hint)}</small></div>
      <div class="tset-ctl">${control}</div></div>`;
    let area;
    if (local) {
      const range = [50, 100, 200].includes(Number(config.meteoradar_range_km)) ? Number(config.meteoradar_range_km) : 100;
      area = row("mdi:radar", "Dosah mapy", "Domek je uprostřed, čárkované kruhy značí polovinu a celý dosah.",
        `<div class="mrs-seg" role="radiogroup" aria-label="${this._escape("Dosah mapy")}">${[50, 100, 200].map((km) => `<button type="button" role="radio" aria-checked="${range === km}" class="mrs-seg-btn ${range === km ? "on" : ""}" data-meteoradar-range="${km}" data-device-address="${addr}">${km} km</button>`).join("")}</div>`, true);
    } else {
      const active = String(this._activeMeteoradarCountry() || "cz").toLowerCase();
      const areas = [["cz", "Česko", "cz"], ["sk", "Slovensko", "sk"], ["de", "Německo", "de"], ["at", "Rakousko", "at"], ["pl", "Polsko", "pl"], ["eu", "Střední Evropa", "eu"], ["europe", "Celá Evropa", "eu"]];
      area = row("mdi:map-marker-radius-outline", "Oblast mapy", "Mapa zabere celý displej, vybraná oblast je vykreslená silně.",
        `<div class="mrs-chips" role="radiogroup" aria-label="${this._escape("Oblast mapy")}">${areas.map(([id, name, flag]) => `<button type="button" role="radio" aria-checked="${active === id}" class="mrs-chip ${active === id ? "on" : ""}" data-meteoradar-country="${id}" data-device-address="${addr}"><span class="mrs-flag">${this._countryFlagSvg(flag, 20, 13)}</span>${this._escape(name)}</button>`).join("")}</div>`, true);
    }
    const flowRow = row("mdi:weather-windy", "Směr proudění", "Šipky ukazují, kam se srážky přesouvají.",
      `<label class="mrs-switch"><input type="checkbox" id="mrOptFlow" ${flow ? "checked" : ""} data-device-address="${addr}" /><span class="mrs-track" aria-hidden="true"></span><span class="mrs-switch-text">${this._escape(flow ? "Zapnuto" : "Vypnuto")}</span></label>`);
    // Hustota šipek: jen když je směr proudění zapnutý; výchozí „Střední“ = dosavadní vzhled.
    const density = this._meteoradarFlowDensity(config);
    const densityRow = flow ? row("mdi:arrow-expand-all", "Hustota šipek", "Kolik šipek se na mapě nakreslí.",
      `<div class="mrs-seg mrs-seg-s" role="radiogroup" aria-label="${this._escape("Hustota šipek")}">${[["low", "Méně"], ["normal", "Střední"], ["high", "Více"]].map(([id, name]) => `<button type="button" role="radio" aria-checked="${density === id}" class="mrs-seg-btn ${density === id ? "on" : ""}" data-meteoradar-flow-density="${id}" data-device-address="${addr}">${this._escape(name)}</button>`).join("")}</div>`) : "";
    return `<div class="mrs">
      ${area}
      ${flowRow}
      ${densityRow}
      <p class="mrs-home"><ha-icon icon="mdi:home-map-marker"></ha-icon><span>${this._escape("Domov se bere z Home Assistantu (Nastavení → Systém → Obecné).")}</span></p>
      ${this._renderMeteoradarPreview(local ? "local" : "country")}
    </div>`;
  },

  // Malý náhled výsledku: stejný snímek, který se pošle na displej (stejný klíč mezipaměti
  // jako náhled vlevo), takže se mění spolu s volbami nahoře.
  _renderMeteoradarPreview(mode) {
    let size = { width: 296, height: 128 };
    // Rozměr a orientace jako u náhledu displeje vlevo (orientace šablony, ne zařízení).
    try { size = this._baseDisplaySize?.() || size; } catch (_e) { /* náhled jen s výchozí velikostí */ }
    const long = Math.max(size.width, size.height);
    const short = Math.min(size.width, size.height);
    const landscape = this._displayTemplateOrientation !== "portrait";
    const width = Math.max(1, Math.round(landscape ? long : short));
    const height = Math.max(1, Math.round(landscape ? short : long));
    const entry = this._meteoradarCacheEntry?.(this._meteoradarRequestSpec(width, height, mode).key);
    this._meteoradarWarm?.(width, height, mode);
    const fit = `style="aspect-ratio:${width} / ${height};${height > width ? "max-height:320px;" : ""}"`;
    const body = entry?.dataUrl
      ? `<img src="${this._meteoradarSoftSrc?.(entry, width, height, 460) || entry.dataUrl}"${this._meteoradarSoftSrc?.(entry, width, height, 460) ? " data-soft" : ""} alt="${this._escape("Náhled displeje")}" width="${width}" height="${height}" />`
      : `<span class="mrs-wait">${this._escape(entry?.error ? "Náhled se nepodařilo načíst." : "Náhled se načítá…")}</span>`;
    return `<figure class="mrs-preview"><div class="mrs-shot" ${fit} data-mrs-preview>${body}</div>
      <figcaption>${this._escape("Takhle bude vypadat displej. Náhled se mění hned s volbami.")} <span class="mrs-dim">${width} × ${height}</span></figcaption></figure>`;
  },

  // Stáhne snímek Meteoradaru pro daný rozměr a nastavení (jednou, bez duplicit) a pak překreslí.
  _meteoradarWarm(width, height, mode) {
    const w = Math.max(1, Math.round(width));
    const h = Math.max(1, Math.round(height));
    const key = this._meteoradarRequestSpec(w, h, mode).key;
    this._meteoradarInflight ||= new Set();
    if (this._meteoradarInflight.has(key)) return;
    this._meteoradarInflight.add(key);
    Promise.resolve(this._ensureTemplateRadarImage(w, h, mode))
      .then((changed) => {
        if (!changed) return;
        // The gallery cards are drawn once, lazily, and then kept: a radar card painted while its
        // map was still on the way would stay on the empty "loading" frame until something else
        // forced a redraw (a click). Re-open the radar cards so they pick up the map that arrived.
        let reopened = false;
        this.shadowRoot?.querySelectorAll?.('[data-template-catalog-preview*="radar"]').forEach((node) => {
          if (node.dataset.templatePreviewReady === "true") { node.dataset.templatePreviewReady = "false"; reopened = true; }
        });
        if (reopened) this._bindLazyTemplateCatalogPreviews?.();
        this._scheduleTemplateIconRepaint?.();
      })
      .catch(() => {})
      .finally(() => this._meteoradarInflight.delete(key));
  },

  // Vstupní bod pro všechna místa, která dřív otevírala modální okno.
  _openTemplateSettings(templateId = "") {
    this._templateEditMenuId = "";
    // The card menu can point at a look that is not the one on the display; show that look's settings.
    this._detailSettingsTemplateId = templateId && templateId !== this._selectedDisplayTemplateId ? templateId : "";
    this._detailSettingsFor = this._selectedDisplayTemplateId;
    if (this._displaySettingsView === "designer" && this._e3OpenData) {
      this._e3OpenData();
      return;
    }
    this._detailTab = "values";
    this._render();
    this._paint();
    this.shadowRoot?.querySelector("#detailPanel-values")?.scrollIntoView?.({ block: "start", behavior: "smooth" });
  },

  _bindTemplateSettings() {
    this.shadowRoot?.querySelectorAll("[data-tset-guide]").forEach((details) => {
      details.addEventListener("toggle", () => { this._tsetGuideOpen = details.open; });
    });
  },
};

registerRedesignStrings({
  // Current-template card
  "Upravit rozložení šablony": "Edit the template layout",
  // Built-in weather
  "Vestavěné počasí (Open-Meteo, bez klíče)": "Built-in weather (Open-Meteo, no key)",
  "Vestavěné počasí": "Built-in weather",
  "Entita není dostupná – použije se vestavěné počasí": "Entity is not available – the built-in weather will be used",
  "Počasí z Open-Meteo pro polohu domova z Home Assistantu. Funguje bez API klíče i bez entity weather.": "Weather from Open-Meteo for the Home Assistant home location. Works without an API key and without a weather entity.",
  // Meteoradar v3 settings
  "Mapa státu (nebo celé Evropy) přes celý displej, srážky z radaru, šipky směru, kterým se srážky pohybují, značka domova a pod mapou jedna věta: „Déšť za 20 min“, „Bez srážek“, „Právě prší“, „Bouřka“ nebo „Data nedostupná“. Čas radaru a legenda jsou malé štítky u mapy.": "A map of the country (or all of Europe) across the whole display, radar precipitation, arrows showing the direction the rain is moving, a home marker and one sentence below it: \"Rain in 20 min\", \"No rain\", \"Raining now\", \"Thunderstorm\" or \"No data\". The radar time and the legend are small tags by the map. In portrait the map is on top, with the message and a two-hour precipitation timeline below. The integration fetches and draws the data and the map itself.",
  "V Nastavit vyberte oblast (stát, Střední Evropu nebo celou Evropu) a podle chuti vypněte šipky směru proudění.": "In Settings pick the area (a country, Central Europe or all of Europe) and switch the flow-direction arrows off if you do not want them.",
  "Okolí domova přes celý displej: domek uprostřed, kruhy vzdálenosti s popisky, hranice států, blízká města, srážky z radaru a šipky směru, kterým se srážky pohybují. Dosah mapy zvolíte 50, 100 nebo 200 km.": "The surroundings of home across the whole display: the house in the centre, distance rings with labels, country borders, nearby towns, radar precipitation and arrows showing the direction the rain is moving. Pick the map range: 50, 100 or 200 km. One sentence below the map: \"Rain in 20 min\", \"No rain\", \"Raining now\", \"Thunderstorm\" or \"No data\". In portrait the map is on top, with the message and a two-hour precipitation timeline below.",
  "V Nastavit vyberte dosah mapy (50, 100 nebo 200 km) a podle chuti vypněte šipky směru proudění.": "In Settings pick the map range (50, 100 or 200 km) and switch the flow-direction arrows off if you do not want them.",
  "Intenzita: slabé srážky jsou tečky nebo světlá barva, střední plná plocha, silné červená plocha (na černobílém displeji hustší černá). Šipky ukazují, kam se srážky přesouvají (počítá se z posledních snímků radaru); když nikde neprší, ukážou vítr z předpovědi. Bouřka se hlásí jen podle předpovědi počasí nebo entity weather.* - blesky se neměří, proto bez vzdálenosti. Když údaje chybí, displej ukáže „Data nedostupná“. Radar i předpověď jsou odhad, ne záruka.": "Intensity: light precipitation is dots or a light colour, moderate a solid area, heavy a red area (denser black on a black-and-white display). The arrows show where the rain is moving (worked out from the latest radar images); when it rains nowhere they show the wind from the forecast. A thunderstorm is only reported from the weather forecast or a weather.* entity - lightning is not measured, so there is no distance. When data is missing the display shows \"No data\". Radar and forecast are an estimate, not a guarantee.",
  "Oblast mapy": "Map area",
  "Dosah mapy": "Map range",
  "Mapa zabere celý displej, vybraná oblast je vykreslená silně.": "The map fills the whole display; the chosen area is drawn heavily.",
  "Domek je uprostřed, čárkované kruhy značí polovinu a celý dosah.": "The house is in the middle, the dashed rings mark half and the full range.",
  "Směr proudění": "Flow direction",
  "Hustota šipek": "Arrow density",
  "Kolik šipek se na mapě nakreslí.": "How many arrows are drawn on the map.",
  "Méně": "Fewer",
  "Střední": "Medium",
  "Více": "More",
  "Šipky ukazují, kam se srážky přesouvají.": "The arrows show where the rain is moving.",
  "Zapnuto": "On",
  "Vypnuto": "Off",
  "Domov se bere z Home Assistantu (Nastavení → Systém → Obecné).": "Home comes from Home Assistant (Settings -> System -> General).",
  "Takhle bude vypadat displej. Náhled se mění hned s volbami.": "This is how the display will look. The preview changes right away with the options.",
  "Náhled displeje": "Display preview",
  "Náhled se načítá…": "Loading preview…",
  "Náhled se nepodařilo načíst.": "The preview could not be loaded.",
  "Česko": "Czechia",
  "Slovensko": "Slovakia",
  "Německo": "Germany",
  "Rakousko": "Austria",
  "Polsko": "Poland",
  "Střední Evropa": "Central Europe",
  "Celá Evropa": "All of Europe",
  "Vyberte, jak daleko od domova mapa sahá.": "Choose how far from home the map reaches.",
  "Vyberte oblast, kterou mapa ukáže.": "Choose the area the map shows.",
  "Nastavení šablony": "Template settings",
  "Možnosti šablony": "Template options",
  "Údaje z Home Assistantu": "Data from Home Assistant",
  "Nenastaveno": "Not set",
  "Nastaveno": "Set",
  "Volby mapy": "Map options",
  "Výběr obrázku": "Image selection",
  "Zbývá nastavit:": "Still to set:",
  "Doplní Home Assistant automaticky:": "Home Assistant fills in automatically:",
  "Tato šablona nepotřebuje žádná čidla ani volby.": "This template needs no sensors or options.",
  "Vyberte stát, ze kterého se zobrazí srážky.": "Choose the country the rainfall is shown for.",
  "Vyberte nebo nahrajte obrázek, který se zobrazí na displeji.": "Choose or upload the image shown on the display.",
  "Vyplňte volby níže.": "Fill in the options below.",
  "Zatím se ukazují ukázkové hodnoty. Vyplňte je níže.": "Sample values are shown for now. Fill them in below.",
  "Zastávka je nastavená.": "The stop is set.",
  "Vyberte zastávku níže.": "Choose a stop below.",
  "Zatím se ukazují ukázková data. U každého řádku níže vyberte entitu.": "Sample data is shown for now. Choose an entity in each row below.",
  "U každého řádku vyberte entitu. Nenastavené řádky zatím ukazují ukázková data.": "Choose an entity in each row. Rows that are not set still show sample data.",
  "Tato šablona nic nečte z Home Assistantu. Co napíšete, to se vytiskne.": "This template reads nothing from Home Assistant. What you type is printed.",
  "Napište hodnotu, nebo vyberte entitu. Ruční hodnota má přednost.": "Type a value or choose an entity. A typed value takes priority.",
  "Ruční hodnota": "Manual value",
  "Text na displeji": "Text on the display",
  "Chybí integrace": "Integration missing",
  "Vše nalezeno": "All found",
  "Knihovna a úpravy obrázků": "Image library and edits",
  "Nastavit": "Set up",
  "Volby a entity z Home Assistantu": "Options and entities from Home Assistant",
  "Dál: nastavení": "Next: settings",
  "Nastavit údaje": "Set up values",
});

export const TEMPLATE_SETTINGS_CSS = `
.tset{display:grid;gap:var(--s4);min-width:0;container-type:inline-size;container-name:tset}
.tset-status .tset-missing{display:inline-flex;flex-wrap:wrap;gap:4px 6px;margin-left:6px;vertical-align:baseline}
.tset-status .tset-missing b{display:inline;font-size:var(--fs-s);padding:1px 8px;border-radius:var(--r-pill);background:var(--surface);border:1px solid var(--line)}
.tset-section{display:grid;gap:var(--s3);min-width:0}
.tset-section-head h3{display:flex;align-items:center;gap:var(--s2);margin:0;font-size:var(--fs-l);font-weight:700;line-height:1.3}
.tset-section-head h3 ha-icon{--mdc-icon-size:20px;color:var(--primary-ink)}
.tset-section-head p{margin:2px 0 0;font-size:var(--fs-s);color:var(--text-2);line-height:1.4}
.tset-rows{display:grid;gap:var(--s2);min-width:0}
.tset-row{display:grid;grid-template-columns:36px minmax(0,1fr) minmax(300px,54%);gap:var(--s3);align-items:center;padding:var(--s2) var(--s3);border:1px solid var(--line);border-left-width:4px;border-radius:var(--r-s);background:var(--surface);min-width:0}
.tset-row.is-set{border-left-color:var(--ok)}
.tset-row.is-unset{border-left-color:var(--warn);background:var(--warn-soft)}
.tset-row.has-both{grid-template-columns:36px minmax(0,.6fr) minmax(0,2.2fr)}
.tset-row.has-both .tset-ctl{grid-template-columns:minmax(0,.8fr) minmax(0,1.2fr);align-items:center}
.tset-row.is-wide{grid-template-columns:36px minmax(0,1fr);align-items:start}
.tset-row.is-wide .tset-ctl{grid-column:1/-1}
.tset-ic{display:grid;place-items:center;width:36px;height:36px;border-radius:var(--r-s);background:var(--primary-soft);color:var(--primary-ink)}
.tset-ic ha-icon{--mdc-icon-size:24px}
.tset-row.is-unset .tset-ic{background:var(--surface);color:var(--warn)}
.tset-txt{min-width:0;display:grid;gap:2px}
.tset-name{display:flex;flex-wrap:wrap;align-items:center;gap:2px var(--s2);min-width:0}
.tset-name strong{font-size:var(--fs-m);font-weight:700;line-height:1.3}
.tset-txt small{font-size:var(--fs-xs);color:var(--text-2);line-height:1.35}
.tset-builtin{display:inline-flex;align-items:center;gap:6px;min-height:40px;box-sizing:border-box;max-width:100%;margin:0 0 6px;padding:6px 12px;border:1px solid var(--line);border-radius:var(--r-pill);background:var(--surface);color:var(--text);font:inherit;font-size:var(--fs-s);font-weight:600;cursor:pointer;text-align:left}
.tset-builtin ha-icon{--mdc-icon-size:18px;flex:none}
.tset-builtin:hover{border-color:var(--primary)}
.tset-builtin:focus-visible{outline:2px solid var(--primary);outline-offset:2px}
.tset-builtin.is-on{background:var(--ok-soft);border-color:var(--ok);color:var(--ok)}
.tset-builtin-warn{display:flex;align-items:flex-start;gap:6px;margin:6px 0 0;font-size:var(--fs-xs);line-height:1.4;color:var(--warn,#a85d00)}
.tset-builtin-warn ha-icon{--mdc-icon-size:16px;flex:none}
.tset-val{display:inline-flex;align-items:center;gap:4px;max-width:100%;padding:1px 9px 1px 6px;border-radius:var(--r-pill);font-size:var(--fs-xs);font-weight:700;line-height:1.5}
.tset-val ha-icon{--mdc-icon-size:16px;flex:none}
.tset-val-text{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
.tset-val.is-set{background:var(--ok-soft);color:var(--ok)}
.tset-val.is-unset{background:var(--surface);color:var(--warn);border:1px solid var(--warn)}
.tset-ctl{display:grid;grid-template-columns:minmax(0,1fr);gap:var(--s2);min-width:0}
.tset-ctl ha-selector{display:block;width:100%;min-width:0}
.tset-input{box-sizing:border-box;width:100%;height:44px;padding:0 var(--s3);border:1px solid var(--line);border-radius:var(--r-s);background:var(--surface);color:var(--text);font:inherit;font-size:var(--fs-s)}
.tset-input:focus{outline:2px solid var(--focus);outline-offset:1px}
.tset input,.tset select{min-height:44px;font-size:15px}
.tset .template-literal-setting span,.tset .template-plate-help,.tset .template-picker-help{font-size:var(--fs-s);line-height:1.4}
.tset .template-icon-current{min-height:48px}
.tset ha-selector small,.tset ha-selector .trigger-copy small{font-size:13px}
.tset-auto{display:flex;align-items:center;gap:var(--s2);padding:var(--s2) var(--s3);border-radius:var(--r-s);background:var(--surface-2);color:var(--text-2);font-size:var(--fs-s);line-height:1.4}
.tset-auto ha-icon{--mdc-icon-size:18px;flex:none}
.tset-auto b{margin-left:4px;font-weight:700;color:var(--text)}
.tset-auto b+b::before{content:", ";font-weight:400;margin-left:-4px;color:var(--text-2)}
.tset-actions{display:flex;flex-wrap:wrap;gap:var(--s2)}
.tset-image{display:grid;grid-template-columns:minmax(0,260px) minmax(0,1fr);gap:var(--s4);align-items:start;padding:0;border:0;background:transparent}
.tset-image-side{display:grid;gap:var(--s2);min-width:0}
.tset-image-side p{margin:0;font-size:var(--fs-xs);color:var(--text-2);line-height:1.4}
.tset-image-side small{font-size:var(--fs-s);color:var(--text-2);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tset-guide{border:1px solid var(--line);border-radius:var(--r-s);background:var(--surface);min-width:0}
.tset-guide>summary{display:flex;align-items:center;gap:var(--s2);min-height:48px;padding:0 var(--s3);cursor:pointer;list-style:none;font-weight:700;font-size:var(--fs-m)}
.tset-guide>summary::-webkit-details-marker{display:none}
.tset-guide>summary:focus-visible{outline:2px solid var(--focus);outline-offset:-2px;border-radius:var(--r-s)}
.tset-guide>summary>ha-icon{--mdc-icon-size:24px;color:var(--primary-ink)}
.tset-guide-title{flex:1;min-width:0}
.tset-guide .tset-chev{transition:transform .15s;color:var(--text-2)}
.tset-guide[open] .tset-chev{transform:rotate(180deg)}
.tset-guide-body{display:grid;gap:var(--s3);padding:var(--s2) var(--s4) var(--s4);font-size:var(--fs-s);line-height:1.5;border-top:1px solid var(--line)}
.tset-guide-body h4{margin:var(--s2) 0 0;font-size:var(--fs-m);font-weight:700}
.tset-guide-body p{margin:0}
.tset-guide-sum{color:var(--text-2)}
.tset-ints,.tset-steps{margin:0;padding:0;display:grid;gap:var(--s2)}
.tset-ints{list-style:none}
.tset-ints>li{display:grid;gap:4px;padding:var(--s2) var(--s3);border:1px solid var(--line);border-radius:var(--r-s);background:var(--surface-2)}
.tset-int-top{display:flex;align-items:center;justify-content:space-between;gap:var(--s2)}
.tset-ints ul{margin:0;padding-left:var(--s4);display:grid;gap:4px}
.tset-ints small{color:var(--text-2)}
.tset-steps{padding-left:var(--s5)}
.tset-link{display:inline-flex;align-items:center;gap:4px;color:var(--primary-ink);font-weight:700;text-decoration:underline}
.tset-link ha-icon{--mdc-icon-size:16px}
.tset-note{display:flex;gap:var(--s2);padding:var(--s2) var(--s3);border-radius:var(--r-s);background:var(--accent-soft);color:var(--accent-ink)}
.tset-note ha-icon{--mdc-icon-size:18px;flex:none;margin-top:2px}
.tset .transit-stop-picker{max-width:100%;min-width:0}
.mrs{display:grid;gap:var(--s2);min-width:0}
.mrs-chips{display:flex;flex-wrap:wrap;gap:6px}
.mrs-chip{display:inline-flex;align-items:center;gap:6px;min-height:40px;padding:0 10px;border:1px solid var(--line);border-radius:var(--r-pill);background:var(--surface);color:var(--text);font:inherit;font-size:var(--fs-s);font-weight:600;cursor:pointer}
.mrs-chip:hover{background:var(--surface-2)}
.mrs-chip.on{border-color:var(--primary);background:var(--primary-soft);color:var(--primary-ink)}
.mrs-chip:focus-visible,.mrs-seg-btn:focus-visible,.mrs-switch input:focus-visible+.mrs-track{outline:2px solid var(--focus);outline-offset:2px}
.mrs-flag{display:inline-flex;flex:none;line-height:0}
.mrs-seg{display:inline-flex;justify-self:start;padding:3px;gap:2px;border:1px solid var(--line);border-radius:var(--r-s);background:var(--surface-2)}
.mrs-seg-btn{min-width:84px;min-height:40px;padding:0 var(--s3);border:0;border-radius:calc(var(--r-s) - 2px);background:transparent;color:var(--text-2);font:inherit;font-size:var(--fs-m);font-weight:700;cursor:pointer}
.mrs-seg-s{justify-self:end}
.mrs-seg-s .mrs-seg-btn{min-width:64px}
.mrs-seg-btn.on{background:var(--surface);color:var(--primary-ink);box-shadow:0 1px 3px rgba(23,32,51,.16)}
.mrs-switch{display:inline-flex;align-items:center;gap:var(--s2);justify-self:end;min-height:44px;cursor:pointer;font-size:var(--fs-s);color:var(--text-2)}
.mrs-switch input{position:absolute;opacity:0;width:1px;height:1px}
.mrs-track{position:relative;flex:none;width:44px;height:26px;border-radius:13px;background:var(--line);transition:background .15s}
.mrs-track::after{content:"";position:absolute;top:3px;left:3px;width:20px;height:20px;border-radius:50%;background:var(--surface);box-shadow:0 1px 2px rgba(0,0,0,.3);transition:transform .15s}
.mrs-switch input:checked+.mrs-track{background:var(--primary)}
.mrs-switch input:checked+.mrs-track::after{transform:translateX(18px)}
.mrs-home{display:flex;align-items:center;gap:var(--s2);margin:0;padding:0 var(--s1);font-size:var(--fs-xs);color:var(--text-2);line-height:1.4}
.mrs-home ha-icon{--mdc-icon-size:16px;flex:none}
.mrs-preview{display:grid;gap:var(--s1);margin:var(--s1) 0 0;justify-items:start}
.mrs-shot{width:min(100%,460px);border:1px solid var(--line);border-radius:var(--r-s);background:#fff;overflow:hidden;display:grid;place-items:center}
.mrs-shot img{display:block;width:100%;height:100%;object-fit:contain;image-rendering:pixelated}
.mrs-shot img[data-soft]{image-rendering:auto}
.mrs-wait{padding:var(--s4);font-size:var(--fs-s);color:#5b6477}
.mrs-preview figcaption{font-size:var(--fs-xs);color:var(--text-2);line-height:1.4}
.mrs-dim{opacity:.75;white-space:nowrap}
@container tset (max-width:620px){
  .tset-row{grid-template-columns:36px minmax(0,1fr)}
  .tset-row .tset-ctl{grid-column:1/-1}
  .tset-row.has-both .tset-ctl{grid-template-columns:minmax(0,1fr)}
  .tset-image{grid-template-columns:minmax(0,1fr)}
}
`;
