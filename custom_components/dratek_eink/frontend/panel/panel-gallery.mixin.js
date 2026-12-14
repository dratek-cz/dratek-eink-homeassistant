// Seznam šablon (krok 1 „Šablony“ v detailu displeje), přepracovaný na přehlednou galerii.
//
//   nahoře   „Právě na displeji“ (co je skutečně odeslané) nebo výzva „Vyberte šablonu“
//   lišta    hledání · Filtr (stav nastavení) · Barvy (barevný náhled, jediný ovladač)
//   čipy     Doporučené · Všechny · kategorie s počty (lepicí při rolování, na mobilu posuvné)
//   mřížka   karta = náhled + název + jedna věta; stav je jen malá ikona s tooltipem;
//            celá karta vybírá šablonu, „Upravit šablonu“ a „⋯“ se ukážou při najetí / výběru
//   vlevo    „Vybráno: … Dál: nastavení“ v kartě odeslání (mobil: spodní lišta, která nic nezakrývá)
//
// Datový model se nemění: karty dál nesou původní data-atributy (data-display-template-select, …),
// takže výběr, „Upravit šablonu“, menu „⋯“, nastavení, drag & drop i prázdný designer obsluhují
// stejné posluchače v panel-inspector.mixin.js jako dřív.

import { registerRedesignStrings } from "./panel-i18n-redesign.js?v=redesign-22-cp1";
import { PALETTES } from "./panel-palettes.js";

// Kategorie: [id skupiny z _detailGroupOf, název čipu]. Pořadí = pořadí v „Všechny“.
export const GAL_CATEGORIES = [
  ["weather", "Počasí"],
  ["time", "Čas a kalendář"],
  ["home", "Domácnost"],
  ["energy", "Energie a voda"],
  ["info", "Informace"],
  ["shop", "Štítky a ceny"],
  ["custom", "Vlastní"],
];

// Doporučené: co se hodí skoro každému a nepotřebuje složité nastavení. Počasí a hodiny skoro nic nepotřebují,
// Domácí přehled a Kalendář jsou nejčastější „nástěnka“, Meteoradar okolí je nejoblíbenější zvláštnost
// a Cenovka je hlavní použití e-inkových štítků. Chybějící šablony se v katalogu tiše přeskočí.
export const GAL_RECOMMENDED = ["weather", "v2_clock", "home", "calendar", "radar_local", "price"];

// Pořadí v galerii (zadané uživatelem): nová vlastní šablona, pak Meteoradar, Počasí, Kalendář, MHD a dál
// nejpropracovanější šablony. Vlastní šablony uživatele stojí hned za dlaždicí pro vytvoření.
// Neznámé šablony (nové v katalogu) jdou na konec.
const GAL_ORDER = [
  "blank",
  "radar", "radar_local", "weather", "calendar", "transport",
  "cz_spot_prices", "v2_clock", "home", "thermostat", "solar", "security", "presence",
  "waste", "washer", "shopping", "water", "parcel", "server", "wifi",
  "price", "v2_label", "v2_value", "air", "garden", "birthdays",
  "custom_image", "dratek_logo",
];

// Stručné lidské věty místo ořezaných popisů z katalogu (CS; anglicky viz GAL_I18N níže).
const GAL_BLURBS = {
  weather: "Teplota, stav počasí a předpověď na dny.",
  radar: "Radarová mapa srážek: stát nebo Evropa.",
  radar_local: "Radar srážek kolem domova a předpověď deště.",
  air: "Kvalita vzduchu: AQI, CO₂, PM2.5, vlhkost.",
  garden: "Vlhkost půdy a podmínky venku pro záhon.",
  v2_clock: "Velké hodiny s datem a svátkem.",
  calendar: "Dnešní datum a nadcházející události.",
  birthdays: "Oslavenec, věk a další narozeniny.",
  home: "Teplota, vlhkost, světla a zámky doma.",
  thermostat: "Teplota, graf 12 hodin a cílová teplota.",
  security: "Alarm a stav dveří, oken a zámků.",
  presence: "Kdo je doma a kdo ne.",
  waste: "Nejbližší svozy odpadu a další termíny.",
  washer: "Program a zbývající čas pračky.",
  shopping: "Nákupní seznam z Home Assistantu.",
  cz_spot_prices: "Spotové ceny elektřiny podle OTE.",
  solar: "Výkon fotovoltaiky a výroba za den i měsíc.",
  water: "Dnešní spotřeba vody a týdenní trend.",
  transport: "Odjezdy z vybrané zastávky.",
  parcel: "Stav zásilky a okno doručení.",
  server: "Vytížení a doba provozu serveru.",
  wifi: "QR kód pro připojení hostů k Wi-Fi.",
  v2_label: "Cedule s velkým názvem místnosti nebo police.",
  price: "Cenovka do regálu s cenou a akcí.",
  v2_value: "Jedno velké číslo: teplota, vlhkost, cokoli.",
  custom_image: "Vaše fotka nebo obrázek přes celý displej.",
  blank: "Návrh od nuly v editoru Studio.",
  dratek_logo: "Zruší automatizace a frontu na všech displejích.",
};

const GAL_I18N = {
  "Teplota, stav počasí a předpověď na dny.": "Temperature, conditions and a multi-day forecast.",
  "Radarová mapa srážek: stát nebo Evropa.": "Rain radar map: country or Europe.",
  "Radar srážek kolem domova a předpověď deště.": "Rain radar around your home and a rain outlook.",
  "Kvalita vzduchu: AQI, CO₂, PM2.5, vlhkost.": "Air quality: AQI, CO₂, PM2.5, humidity.",
  "Vlhkost půdy a podmínky venku pro záhon.": "Soil moisture and outdoor conditions for a garden bed.",
  "Velké hodiny s datem a svátkem.": "A large clock with the date and name day.",
  "Dnešní datum a nadcházející události.": "Today's date and upcoming events.",
  "Oslavenec, věk a další narozeniny.": "The celebrant, their age and the next birthdays.",
  "Teplota, vlhkost, světla a zámky doma.": "Temperature, humidity, lights and locks at home.",
  "Teplota, graf 12 hodin a cílová teplota.": "Temperature, a 12-hour graph and the target temperature.",
  "Alarm a stav dveří, oken a zámků.": "Alarm and the state of doors, windows and locks.",
  "Kdo je doma a kdo ne.": "Who is home and who is not.",
  "Nejbližší svozy odpadu a další termíny.": "The next waste collections and later dates.",
  "Program a zbývající čas pračky.": "The washing machine programme and remaining time.",
  "Nákupní seznam z Home Assistantu.": "Your shopping list from Home Assistant.",
  "Spotové ceny elektřiny podle OTE.": "Spot electricity prices from OTE.",
  "Výkon fotovoltaiky a výroba za den i měsíc.": "Solar power and production per day and month.",
  "Dnešní spotřeba vody a týdenní trend.": "Today's water use and the weekly trend.",
  "Odjezdy z vybrané zastávky.": "Departures from the chosen stop.",
  "Stav zásilky a okno doručení.": "Parcel status and delivery window.",
  "Vytížení a doba provozu serveru.": "Server load and uptime.",
  "QR kód pro připojení hostů k Wi-Fi.": "A QR code for guests to join the Wi-Fi.",
  "Cedule s velkým názvem místnosti nebo police.": "A sign with a big room or shelf name.",
  "Cenovka do regálu s cenou a akcí.": "A shelf price tag with the price and a sale.",
  "Jedno velké číslo: teplota, vlhkost, cokoli.": "One big number: temperature, humidity, anything.",
  "Vaše fotka nebo obrázek přes celý displej.": "Your photo or picture across the whole display.",
  "Návrh od nuly v editoru Studio.": "A design from scratch in the Studio editor.",
  "Zruší automatizace a frontu na všech displejích.": "Cancels automations and the queue on every display.",
  "Vaše vlastní šablona": "Your own template",
  "Vytvořit vlastní šablonu": "Create your own template",
  "Doporučené": "Recommended",
  "Všechny": "All",
  "Čas a kalendář": "Time and calendar",
  "Energie a voda": "Energy and water",
  "Informace": "Information",
  "Štítky a ceny": "Labels and prices",
  "Vlastní": "Custom",
  "Právě na displeji": "On the display now",
  "Na displeji": "On display",
  "Vybráno": "Selected",
  "Vybráno, ještě neodesláno": "Selected, not sent yet",
  "Vybráno · neodesláno": "Selected · not sent",
  "ještě neodesláno": "not sent yet",
  "Vyberte šablonu": "Choose a template",
  "Displej zatím nic nezobrazuje. Klikněte na šablonu níže, náhled se hned změní.": "The display shows nothing yet. Click a template below and the preview changes at once.",
  "Zatím nic neodesláno": "Nothing sent yet",
  "Vybraná šablona se na displeji objeví po odeslání.": "The selected template appears on the display once you send it.",
  "Hledat šablonu…": "Search templates…",
  "Název, popis, klíčové slovo nebo entita": "Name, description, keyword or entity",
  "Klikněte na šablonu. Náhled vlevo se hned změní.": "Click a template. The preview on the left changes at once.",
  "Hledat šablonu": "Search templates",
  "Vymazat hledání": "Clear search",
  "Filtr": "Filter",
  "Filtr podle stavu nastavení": "Filter by setup state",
  "Připravené": "Ready",
  "Potřebují nastavení": "Need setup",
  "Barvy": "Colours",
  "Barevný náhled": "Colour preview",
  "Kategorie šablon": "Template categories",
  "Hotovo": "Done",
  "Doplnit entitu": "Add an entity",
  "Bez nastavení": "No setup needed",
  "Hotovo – všechny hodnoty jsou napojené.": "Done - all values are connected.",
  "Bez nastavení – nepotřebuje žádnou entitu.": "No setup needed - it uses no entity.",
  "Nastavení": "Settings",
  "Nastavit zdroje dat": "Set up data sources",
  "Upravit šablonu": "Edit the template",
  "Upravit rozložení šablony": "Edit the template layout",
  "Nastavit šablonu": "Configure the template",
  "Volby mapy": "Map options",
  "Možnosti šablony": "Template options",
  "Výběr obrázku": "Image choice",
  "Šablona má vlastní volby. Upravíte je tlačítkem Nastavit šablonu.": "This template has its own options. Change them with Configure the template.",
  "Upravit obrázky": "Edit images",
  "Další možnosti": "More options",
  "Vybrat šablonu": "Choose template",
  "Nic nenalezeno": "Nothing found",
  "Zkuste jiné slovo, jinou kategorii nebo zrušte filtr.": "Try another word or category, or clear the filter.",
  "Zrušit hledání a filtr": "Clear search and filter",
  "Nejčastěji vybírané šablony, které se hodí skoro každému.": "The most chosen templates, a fit for almost everyone.",
  "Dál": "Next",
  "nastavení": "settings",
  "Jen náhled v panelu": "Preview only",
  "Zrušit": "Reset",
  "Odeslat na všechny displeje": "Send to every display",
  "Poskládat z widgetů": "Build from widgets",
  "Šablona na displeji": "Template on display",
  "Nastavit": "Set up",
  "Obrázky": "Images",
};

registerRedesignStrings(GAL_I18N, [
  [/^Chybí: (.+)$/, (_m, what) => `Missing: ${what}`],
  [/^(\d+) obrázků v galerii$/, (_m, n) => `${n} images in the gallery`],
  [/^\+ (\d+) další$/, (_m, n) => `+ ${n} more`],
  [/^Pro „(.+)“ tu nic není\.$/, (_m, q) => `Nothing matches "${q}".`],
]);

// Bez diakritiky a malými písmeny, ale se zachovanou délkou (indexy se přenášejí do zvýrazněného textu).
const fold = (value) => String(value ?? "").split("").map((ch) => ch.normalize("NFD")[0].toLowerCase()).join("");

export const galleryMixin = {
  // ---------- pomocné ----------
  _galT(value) {
    return this._translateUiValue ? this._translateUiValue(value) : value;
  },

  _galCtx(device) {
    const size = this._devicePreviewSize(device);
    const orientation = this._displayTemplateOrientation === "landscape" ? "landscape" : "portrait";
    const long = Math.max(size.width, size.height);
    const short = Math.min(size.width, size.height);
    const previewAspect = orientation === "landscape" ? `${long}/${short}` : `${short}/${long}`;
    const cards = this._displayTemplateCards();
    return {
      device,
      size,
      orientation,
      previewAspect,
      cards,
      assigned: this._assignedDisplayTemplates(device),
      sent: this._sentDisplayTemplates(device),
    };
  },

  _galBlurb(template) {
    if (template.user_created) return "Vaše vlastní šablona";
    if (GAL_BLURBS[template.id]) return GAL_BLURBS[template.id];
    const one = String(this._templateOneLiner?.(template) || "").replace(/…$/, "").trim();
    return one;
  },

  _galTitle(template) {
    if (template.id === "blank") return "Vytvořit vlastní šablonu";
    return String(template.title || "");
  },

  // Stav nastavení: jen tři krátké významy (zelená / žlutá / šedá), podrobnosti v tooltipu.
  _galStatus(template) {
    const info = this._templateStatusInfo(template);
    if (info.kind === "ready") return { cls: "is-ready", icon: "check-circle", word: "Hotovo", tip: "Hotovo – všechny hodnoty jsou napojené.", info };
    if (info.kind === "partial" || info.kind === "empty") {
      const missing = (info.missing || []).map((label) => this._galT(label)).join(", ");
      const tip = missing ? `${this._galT("Doplnit entitu")}: ${missing}` : this._galT("Doplnit entitu");
      return { cls: "is-warn", icon: "alert-circle", word: "Doplnit entitu", tip, info, translated: true };
    }
    return { cls: "is-none", icon: "circle-outline", word: "Bez nastavení", tip: "Bez nastavení – nepotřebuje žádnou entitu.", info };
  },

  // Zvýrazní hledaný text (po překladu, ať zvýraznění funguje i v angličtině).
  _galHl(text, query) {
    const shown = this._galT(String(text ?? ""));
    const q = fold(query).trim();
    if (!q) return this._escape(shown);
    const at = fold(shown).indexOf(q);
    if (at < 0) return this._escape(shown);
    return `${this._escape(shown.slice(0, at))}<mark class="gal2-mark">${this._escape(shown.slice(at, at + q.length))}</mark>${this._escape(shown.slice(at + q.length))}`;
  },

  _galMatches(template, query) {
    const q = fold(query).trim();
    if (!q) return true;
    const bindings = this._displayTemplateBindings || {};
    const bound = Object.entries(bindings).filter(([key, value]) => key.startsWith(`${template.id}:`) && value && !String(value).startsWith("internal:")).map(([, value]) => value);
    const group = GAL_CATEGORIES.find(([id]) => id === this._detailGroupOf(template))?.[1] || "";
    const blurb = this._galBlurb(template);
    const hay = [
      template.title, this._galT(template.title), blurb, this._galT(blurb), group, this._galT(group),
      ...(template.keywords || []),
      ...(template.variables || []).map(([, label]) => label),
      ...(template.variables || []).map(([, label]) => this._galT(label)),
      ...bound,
    ].map(fold).join(" \u0001 ");
    return q.split(/\s+/).every((word) => hay.includes(word));
  },

  _galRank(template) {
    if (template.user_created) return 0.5;
    const at = GAL_ORDER.indexOf(template.id);
    return at < 0 ? 500 : at;
  },

  // Všechny šablony roztříděné do kategorií, v pořadí podle GAL_ORDER.
  _galGroups(cards) {
    const rank = (template) => this._galRank(template);
    const groups = new Map(GAL_CATEGORIES.map(([id, label]) => [id, { id, label, cards: [] }]));
    cards.forEach((template) => groups.get(this._detailGroupOf(template))?.cards.push(template));
    groups.forEach((group) => group.cards.sort((a, b) => rank(a) - rank(b)));
    return groups;
  },

  // ---------- celek ----------
  _renderGallery(ctx) {
    const query = String(this._displayTemplateSearchQuery || "").trim();
    const statusFilter = this._galFilter || "all";
    const cat = this._galCat || "all";
    const isSpecial = (template) => template.id === "blank" || template.broadcast;
    const passesFilter = (template) => {
      if (isSpecial(template)) return statusFilter === "all";
      if (statusFilter === "all") return true;
      const ready = this._templateStatusInfo(template).ready;
      return statusFilter === "ready" ? ready : !ready;
    };
    const base = ctx.cards.filter((template) => this._galMatches(template, query));
    const filtered = base.filter(passesFilter);
    const groups = this._galGroups(filtered);
    const recommended = GAL_RECOMMENDED.map((id) => filtered.find((template) => template.id === id)).filter(Boolean);
    const countable = (list) => list.filter((template) => !isSpecial(template)).length;
    const totalAll = countable(filtered);
    // Hledání prohledává všechno: v „Doporučených“ by si zákazník výsledek nenašel.
    const effective = query && cat === "recommended" ? "all" : cat;

    const chip = (id, label, count, extra = "") => `<button type="button" class="gal2-cat${count === 0 && id !== "recommended" ? " is-empty" : ""}" data-gal-cat="${id}" aria-pressed="${effective === id}"${extra}>${this._escape(this._galT(label))}<small>${count}</small></button>`;
    const chips = [
      chip("all", "Všechny", totalAll),
      chip("recommended", "Doporučené", recommended.length),
      ...GAL_CATEGORIES.map(([id, label]) => chip(id, label, countable(groups.get(id).cards))),
    ].join("");

    let body = "";
    if (effective === "recommended") {
      body = recommended.length
        ? `<p class="gal2-lead">${this._escape(this._galT("Nejčastěji vybírané šablony, které se hodí skoro každému."))}</p><div class="gal2-grid is-rec is-${ctx.orientation}">${recommended.map((template) => this._renderGalCard(template, ctx, query)).join("")}</div>`
        : "";
    } else if (effective === "all") {
      const ordered = [...filtered].sort((x, y) => this._galRank(x) - this._galRank(y));
      body = ordered.length ? `<div class="gal2-grid is-${ctx.orientation}">${ordered.map((template) => this._renderGalCard(template, ctx, query)).join("")}</div>` : "";
    } else {
      const group = groups.get(effective);
      body = group?.cards.length ? `<div class="gal2-grid is-${ctx.orientation}">${group.cards.map((template) => this._renderGalCard(template, ctx, query)).join("")}</div>` : "";
    }
    if (!body) {
      const detail = query ? this._galT(`Pro „${query}“ tu nic není.`) : this._galT("Zkuste jiné slovo, jinou kategorii nebo zrušte filtr.");
      body = `<div class="gal2-empty"><ha-icon icon="mdi:magnify-close"></ha-icon><strong>${this._escape(this._galT("Nic nenalezeno"))}</strong><span>${this._escape(detail)}</span>${query || statusFilter !== "all" ? `<button type="button" class="studio-btn" data-gal-reset>${this._escape(this._galT("Zrušit hledání a filtr"))}</button>` : ""}</div>`;
    }

    return `<div class="gal2" data-gal>
      <header class="step-head"><span class="step-n">1</span><div><h2>Co se má zobrazit?</h2><p>Klikněte na šablonu. Náhled vlevo se hned změní.</p></div></header>
      ${this._renderGalNow(ctx)}
      ${this._renderGalBar(ctx, query, statusFilter, filtered)}
      <nav class="gal2-cats" role="group" aria-label="Kategorie šablon" data-gal-cats>${chips}</nav>
      <div class="gal2-body" data-gal-body>${body}</div>
    </div>`;
  },

  // ---------- „Právě na displeji“ ----------
  _renderGalNow(ctx) {
    const sentCards = ctx.sent.map((id) => ctx.cards.find((item) => item.id === id)).filter(Boolean);
    const first = sentCards[0];
    // The Drátek logo can go out in several variants: what is on the display is the image that was sent.
    const stage = (template) => this._renderGalSentImage(template, ctx) || this._renderGalStage(template, ctx);
    if (!first) {
      const pending = ctx.assigned.length > 0;
      return `<section class="gal2-now is-empty" aria-label="Právě na displeji"><span class="gal2-now-icon"><ha-icon icon="mdi:${pending ? "send" : "cursor-default-click-outline"}"></ha-icon></span><div class="gal2-now-body"><span class="gal2-eyebrow">Právě na displeji</span><h3>${pending ? "Zatím nic neodesláno" : "Vyberte šablonu"}</h3><p>${pending ? "Vybraná šablona se na displeji objeví po odeslání." : "Displej zatím nic nezobrazuje. Klikněte na šablonu níže, náhled se hned změní."}</p></div></section>`;
    }
    const status = this._galStatus(first);
    const custom = first.id === "custom_image";
    const plain = !custom && !first.user_created && first.id !== "blank" && !first.broadcast;
    // A look with no data sources can still have options of its own (the radar: area, range, arrows).
    const hasOptions = plain && status.info.kind === "none" && this._tsetHasOptions?.(first) === true;
    const canConfigure = custom || (plain && (status.info.kind !== "none" || hasOptions));
    const state = hasOptions
      ? { cls: "is-opts", icon: "tune-variant", word: this._tsetOptionsNote?.(first) || "Možnosti šablony", tip: "Šablona má vlastní volby. Upravíte je tlačítkem Nastavit šablonu.", translated: false }
      : status;
    const more = sentCards.length > 1 ? `<span class="gal2-more-count">${this._escape(this._galT(`+ ${sentCards.length - 1} další`))}</span>` : "";
    const selectedDiffers = ctx.assigned.length && ctx.assigned.join(",") !== ctx.sent.join(",");
    return `<section class="gal2-now" aria-label="Právě na displeji">
      <div class="gal2-now-thumb">${stage(first)}</div>
      <div class="gal2-now-body">
        <span class="gal2-eyebrow"><i class="gal2-live" aria-hidden="true"></i>Právě na displeji</span>
        <h3>${this._escape(this._galT(this._galTitle(first)))} ${more}</h3>
        <p class="gal2-now-state ${state.cls}"><ha-icon icon="mdi:${state.icon}"></ha-icon><span title="${this._escape(state.translated ? state.tip : this._galT(state.tip))}">${this._escape(this._galT(state.word))}</span></p>
        ${selectedDiffers ? `<p class="gal2-now-note">${this._escape(this._galT("Vybráno, ještě neodesláno"))}</p>` : ""}
        <div class="gal2-now-actions">
          ${canConfigure ? `<button type="button" class="studio-btn is-primary" data-display-template-configure="${this._escape(first.id)}" title="${this._escape(this._galT(custom ? "Obrázky" : "Nastavit šablonu"))}"><ha-icon icon="mdi:${custom ? "image-multiple-outline" : "tune-variant"}"></ha-icon>${custom ? "Obrázky" : "Nastavit šablonu"}</button>` : ""}
          ${first.broadcast ? "" : `<button type="button" class="studio-btn" data-display-template-edit-choice="${custom ? "images" : "designer"}" data-display-template-id="${this._escape(first.id)}"><ha-icon icon="mdi:${custom ? "image-edit-outline" : "view-dashboard-edit-outline"}"></ha-icon>${custom ? "Upravit obrázky" : "Upravit rozložení šablony"}</button>`}
        </div>
      </div>
    </section>`;
  },

  // Náhled v poměru stran displeje; obsah se dokreslí líně (viz _bindLazyTemplateCatalogPreviews).
  _renderGalStage(template, ctx) {
    const preview = template.broadcast ? { ...template, id: "dratek_logo", user_created: false } : template;
    return `<span class="gal2-stage is-${ctx.orientation}" style="--ar:${ctx.previewAspect}"><span class="gal2-thumb">${this._renderDisplayTemplateCatalogPreviewSlot(preview, ctx.orientation, ctx.size)}</span></span>`;
  },

  // Odeslaný obraz firemní šablony, pokud odpovídá zobrazené orientaci a neběží barevný náhled; jinak "".
  _renderGalSentImage(template, ctx) {
    if (!template.broadcast) return "";
    const draft = ctx.size.draft;
    const image = String(draft?.preview_image || "");
    if (!image.startsWith("data:image/") || this._previewPaletteFor?.(ctx.device)) return "";
    if (draft.preview_orientation && draft.preview_orientation !== ctx.orientation) return "";
    return `<span class="gal2-stage is-${ctx.orientation}" style="--ar:${ctx.previewAspect}"><span class="gal2-thumb"><img class="gal2-sent" src="${this._escape(image)}" alt=""></span></span>`;
  },

  // ---------- lišta: hledání · Filtr · Barvy ----------
  _renderGalBar(ctx, query, statusFilter, filtered) {
    const device = ctx.device;
    const pop = this._galPop || "";
    const countable = (list) => list.filter((template) => template.id !== "blank" && !template.broadcast);
    const scope = countable(ctx.cards).filter((template) => this._galMatches(template, query));
    const readyCount = scope.filter((template) => this._templateStatusInfo(template).ready).length;
    const filterLabel = { all: "Všechny", ready: "Připravené", needs: "Potřebují nastavení" };
    const opt = (value, label, count) => `<button type="button" class="gal2-opt" role="menuitemradio" aria-checked="${statusFilter === value}" data-gal-filter="${value}"><span>${this._escape(this._galT(label))}</span><small>${count}</small></button>`;
    const send = this._displayPaletteKey?.(device);
    const effective = this._previewPaletteFor?.(device) || send;
    const inks = PALETTES[effective] || [];
    const previewOnly = effective && send && effective !== send;
    const strip = inks.length ? this._renderInkStrip(inks, "is-tile") : "";
    const palNote = this._renderColorPreviewControl(device, "note");
    return `<div class="gal2-bar">
      <label class="gal2-search"><ha-icon icon="mdi:magnify"></ha-icon><input type="search" id="displayTemplateSearch" data-display-template-search data-gal-search value="${this._escape(this._displayTemplateSearchQuery || "")}" placeholder="Hledat šablonu…" title="Název, popis, klíčové slovo nebo entita" aria-label="Hledat šablonu" autocomplete="off" spellcheck="false">${query ? `<button type="button" class="gal2-clear" data-gal-clear title="Vymazat hledání" aria-label="Vymazat hledání"><ha-icon icon="mdi:close"></ha-icon></button>` : `<kbd aria-hidden="true">/</kbd>`}</label>
      <div class="gal2-popwrap">
        <button type="button" class="gal2-btn${statusFilter !== "all" ? " is-active" : ""}" data-gal-pop="filter" aria-haspopup="true" aria-expanded="${pop === "filter"}" title="Filtr podle stavu nastavení" aria-label="Filtr podle stavu nastavení"><ha-icon icon="mdi:format-list-checks"></ha-icon><span class="gal2-btn-label">${statusFilter === "all" ? "Filtr" : this._escape(this._galT(filterLabel[statusFilter]))}</span></button>
        <div class="gal2-pop" data-gal-popover="filter" role="menu" aria-label="Filtr podle stavu nastavení"${pop === "filter" ? "" : " hidden"}>${opt("all", "Všechny", scope.length)}${opt("ready", "Připravené", readyCount)}${opt("needs", "Potřebují nastavení", scope.length - readyCount)}</div>
      </div>
      <div class="gal2-popwrap">
        <button type="button" class="gal2-btn${previewOnly ? " is-active" : ""}" data-gal-pop="palette" aria-haspopup="true" aria-expanded="${pop === "palette"}" title="Barevný náhled" aria-label="Barevný náhled"><ha-icon icon="mdi:palette-outline"></ha-icon><span class="gal2-btn-label">Barvy</span>${strip}</button>
        <div class="gal2-pop is-palette" data-gal-popover="palette" aria-label="Barevný náhled"${pop === "palette" ? "" : " hidden"}>${this._renderColorPreviewControl(device, false)}${palNote}</div>
      </div>
      <div class="gal2-scrim" data-gal-scrim${pop ? "" : " hidden"}></div>
    </div>`;
  },

  // ---------- karta ----------
  _renderGalCard(template, ctx, query) {
    const id = this._escape(template.id);
    const title = this._galTitle(template);
    const titleHtml = this._galHl(title, query);
    const aria = this._escape(`${this._galT("Vybrat šablonu")} ${this._galT(title)}`);
    if (template.id === "blank") {
      return `<article class="gal2-card is-blank"><div class="gal2-hit" role="button" tabindex="0" data-display-template-open="blank" aria-label="${this._escape(this._galT("Vytvořit vlastní šablonu"))}">
        <span class="gal2-stage is-${ctx.orientation} is-blank" style="--ar:${ctx.previewAspect}"><span class="gal2-thumb"><span class="gal2-blank-plus"><ha-icon icon="mdi:plus"></ha-icon></span></span></span>
        <span class="gal2-text"><span class="gal2-name"><span class="gal2-title">${this._escape(this._galT("Vytvořit vlastní šablonu"))}</span></span><span class="gal2-desc">${this._escape(this._galT(GAL_BLURBS.blank))}</span></span>
      </div></article>`;
    }
    if (template.broadcast) {
      const busy = !!this._brandLogoBroadcasting;
      const T = (cs) => this._escape(this._dlT?.(cs) ?? cs);
      return `<article class="gal2-card is-broadcast"><div class="gal2-hit is-static">
        ${this._renderGalStage(template, ctx)}
        <span class="gal2-text"><span class="gal2-name"><span class="gal2-title">${titleHtml}</span></span><span class="gal2-desc"><ha-icon icon="mdi:lock-outline"></ha-icon>${T("Pošle logo Drátek na displeje, které vyberete. Zamčené přepíše, jen když to výslovně zapnete.")}</span></span>
        <span class="gal2-broadcast-actions">
          <button type="button" class="studio-btn gal2-broadcast" data-dk-open="send"><ha-icon icon="mdi:${busy ? "loading" : "broadcast"}"></ha-icon>${busy ? T("Zobrazit průběh") : T("Vybrat displeje…")}</button>
          ${busy ? "" : `<button type="button" class="studio-btn gal2-broadcast" data-dk-open="send-one"><ha-icon icon="mdi:monitor"></ha-icon>${T("Jen tento displej")}</button>`}
        </span>
      </div></article>`;
    }
    const used = ctx.assigned.includes(template.id);
    const onDisplay = ctx.sent.includes(template.id);
    const userCreated = !!template.user_created;
    const custom = template.id === "custom_image";
    const status = this._galStatus(template);
    const canConfigure = !custom && !userCreated && status.info.kind !== "none";
    const blurb = custom
      ? `${(this._templateImageLibrary || []).length ? `${(this._templateImageLibrary || []).length} obrázků v galerii` : GAL_BLURBS.custom_image}`
      : this._galBlurb(template);
    const tip = status.translated ? status.tip : this._galT(status.tip);
    const menuOpen = this._templateEditMenuId === template.id;
    const editChoice = custom ? "images" : "designer";
    const editLabel = custom ? "Upravit obrázky" : "Upravit rozložení šablony";
    const t = (s) => this._escape(this._galT(s));
    const menu = menuOpen ? `<div class="tpl-more-scrim" data-display-template-edit-menu="${id}"></div>
      <div class="tpl-more" role="menu" aria-label="${this._escape(this._galT("Další možnosti"))}: ${this._escape(this._galT(title))}">
        <p class="tpl-more-title">${this._escape(this._galT(title))}</p>
        <button type="button" role="menuitem" class="tpl-more-item" data-display-template-edit-choice="${editChoice}" data-display-template-id="${id}"><ha-icon icon="mdi:${custom ? "image-edit-outline" : "pencil-outline"}"></ha-icon>${t(editLabel)}</button>
        ${canConfigure ? `<button type="button" role="menuitem" class="tpl-more-item" data-display-template-edit-choice="variables" data-display-template-id="${id}"><ha-icon icon="mdi:tune-variant"></ha-icon>${t("Nastavit zdroje dat")}</button>` : ""}
        ${custom ? `<button type="button" role="menuitem" class="tpl-more-item" data-display-template-edit-choice="download" data-display-template-id="custom_image" ${this._activeCustomImageAsset?.() || this._customImageDataUrl ? "" : "disabled"}><ha-icon icon="mdi:download-outline"></ha-icon>Stáhnout obrázek</button>` : `<button type="button" role="menuitem" class="tpl-more-item" data-display-template-export="${id}"><ha-icon icon="mdi:file-download-outline"></ha-icon>Uložit šablonu do souboru</button>`}
        ${userCreated ? (this._templateDeleteConfirmFor(template.id, "menu") ? this._renderTemplateDeleteConfirm("menu") : `<button type="button" role="menuitem" class="tpl-more-item is-danger" data-delete-user-template="${id}"><ha-icon icon="mdi:trash-can-outline"></ha-icon>Smazat šablonu</button>`) : ""}
        <button type="button" class="tpl-more-close" data-display-template-edit-menu="${id}">Zavřít</button>
      </div>` : "";
    return `<article class="gal2-card${used ? " is-used" : ""}${onDisplay ? " is-on-display" : ""}${menuOpen ? " has-edit-overlay" : ""}${userCreated ? " is-user-created" : ""}" draggable="true" data-display-template-drag="${id}" data-gal-id="${id}">
      <div class="gal2-hit" role="button" tabindex="0" data-display-template-select="${id}" aria-pressed="${used}" aria-label="${aria}. ${this._escape(this._galT(blurb))}">
        ${this._renderGalStage(template, ctx)}
        ${used || onDisplay ? `<span class="gal2-badges">${used ? `<span class="gal2-badge is-selected"><ha-icon icon="mdi:check"></ha-icon>${t("Vybráno")}</span>` : ""}${onDisplay ? `<span class="gal2-badge is-live"><i class="gal2-live" aria-hidden="true"></i>${t("Na displeji")}</span>` : ""}</span>` : ""}
        <span class="gal2-text">
          <span class="gal2-name"><span class="gal2-title">${titleHtml}</span><span class="gal2-state ${status.cls}" title="${this._escape(tip)}"><ha-icon icon="mdi:${status.icon}"></ha-icon><span class="sr-only">${t(status.word)}</span></span></span>
          <span class="gal2-desc">${query ? this._galHl(blurb, query) : this._escape(this._galT(blurb))}</span>
        </span>
      </div>
      <div class="gal2-tools">
        ${canConfigure ? `<button type="button" class="gal2-tool is-extra" data-display-template-configure="${id}" title="${t("Nastavit zdroje dat")}" aria-label="${t("Nastavit zdroje dat")}: ${this._escape(this._galT(title))}"><ha-icon icon="mdi:tune-variant"></ha-icon></button>` : ""}
        <button type="button" class="gal2-tool is-extra" data-display-template-edit-choice="${editChoice}" data-display-template-id="${id}" title="${t(editLabel)}" aria-label="${t(editLabel)}: ${this._escape(this._galT(title))}"><ha-icon icon="mdi:${custom ? "image-edit-outline" : "pencil-outline"}"></ha-icon></button>
        <button type="button" class="gal2-tool" data-display-template-edit-menu="${id}" aria-haspopup="menu" aria-expanded="${menuOpen}" title="${t("Další možnosti")}" aria-label="${t("Další možnosti")}: ${this._escape(this._galT(title))}"><ha-icon icon="mdi:dots-horizontal"></ha-icon></button>
      </div>
      ${menu}
      ${userCreated && this._templateDeleteConfirmFor(template.id, "card") ? this._renderTemplateDeleteConfirm("card") : ""}
    </article>`;
  },

  // ---------- „Vybráno … Dál: nastavení“ (vkládá se do karty odeslání, viz panel-devices) ----------
  _renderGalNext(ctx) {
    const primary = ctx.cards.find((item) => item.id === ctx.assigned[0]);
    if (!primary) return "";
    const pending = ctx.assigned.join(",") !== ctx.sent.join(",");
    return `<div class="gal2-next"><span class="gal2-next-text"><small>${pending ? this._escape(this._galT("Vybráno · neodesláno")) : this._escape(this._galT("Vybráno"))}</small><b>${this._escape(this._galT(this._galTitle(primary)))}</b></span><button type="button" class="studio-btn" data-detail-tab="values"><ha-icon icon="mdi:arrow-right"></ha-icon><span>${this._escape(this._galT("Dál"))}<span class="gal2-next-more">: ${this._escape(this._galT("nastavení"))}</span></span></button></div>`;
  },

  // Malá poznámka pod velkým náhledem displeje, jen když se náhled kreslí v jiné paletě, než jakou displej umí.
  _renderGalPreviewNote(device) {
    const note = this._renderColorPreviewControl(device, "chip");
    return note || "";
  },

  // ---------- chování ----------
  _galSetPop(name) {
    const root = this.shadowRoot;
    if (!root) return;
    this._galPop = name || "";
    root.querySelectorAll("[data-gal-popover]").forEach((node) => { node.hidden = node.dataset.galPopover !== this._galPop; });
    root.querySelectorAll("[data-gal-pop]").forEach((node) => node.setAttribute("aria-expanded", String(node.dataset.galPop === this._galPop)));
    const scrim = root.querySelector("[data-gal-scrim]");
    if (scrim) scrim.hidden = !this._galPop;
    if (this._galPop) {
      root.querySelector(`[data-gal-popover="${this._galPop}"] button`)?.focus({ preventScroll: true });
      // V klidu může lišta stát u spodního okraje okna: popover se dorovná do zorného pole.
      root.querySelector(`[data-gal-popover="${this._galPop}"]`)?.scrollIntoView({ block: "nearest" });
    }
  },

  // Hledání je vidět i hluboko v seznamu, ale kratší výsledek by zůstal schovaný nad lištou: srolovat k němu.
  _galRevealResults() {
    const bar = this.shadowRoot?.querySelector(".gal2-bar");
    const body = this.shadowRoot?.querySelector("[data-gal-body]");
    if (body) this._galUncover(body, bar);
  },

  // Prvek schovaný pod lepicí lištou posunout pod ni. block "nearest" by tu nic neudělal (prvek v okně je).
  _galUncover(element, bar = this.shadowRoot?.querySelector(".gal2-bar")) {
    if (bar && element.getBoundingClientRect().top < bar.getBoundingClientRect().bottom - 2) element.scrollIntoView({ block: "start" });
  },

  _galRerender(focusSelector = "") {
    this._galFocus = focusSelector;
    this._render();
    this._paint();
  },

  _galMeasure() {
    const root = this.shadowRoot;
    const gal = root?.querySelector("[data-gal]");
    if (!gal) return;
    const tabs = root.querySelector(".detail-tabs");
    const top = tabs ? Math.round(tabs.getBoundingClientRect().height + 16) : 8;
    gal.style.setProperty("--gal2-top", `${top}px`);
    // Když se čipy kategorií zalomí do dvou řad, lepicí pruh by zabral třetinu výšky okna: pak se nelepí.
    const cats = gal.querySelector(".gal2-cats");
    if (cats) gal.classList.toggle("is-wrapped", cats.offsetHeight > 64);
  },

  _bindGallery() {
    const root = this.shadowRoot;
    if (!root) return;
    const gal = root.querySelector("[data-gal]");
    if (gal) {
      this._galMeasure();
      const shown = `${this._displayTemplateSearchQuery || ""}\n${this._galFilter || "all"}`;
      if (this._galShown !== undefined && this._galShown !== shown) requestAnimationFrame(() => this._galRevealResults());
      this._galShown = shown;
      // Jen fokus z klávesnice: klik na zpola zakrytou kartu stránkou neposouvá.
      gal.querySelector("[data-gal-body]")?.addEventListener("focusin", (event) => {
        const card = event.target.closest?.(".gal2-card");
        if (card && event.target.matches(":focus-visible")) this._galUncover(event.target.closest(".gal2-hit") || card);
      });
      gal.querySelectorAll("[data-gal-cat]").forEach((button) => button.addEventListener("click", () => {
        const next = button.dataset.galCat;
        // Při hledání v „Doporučených“ se výsledky ukazují ve „Všech“; klik na „Doporučené“ nic nemění.
        this._galCat = next;
        this._galPop = "";
        this._galRerender(`[data-gal-cat="${next}"]`);
        const bar = this.shadowRoot.querySelector(".gal2-cats");
        const tabs = this.shadowRoot.querySelector(".detail-tabs");
        const limit = tabs ? tabs.getBoundingClientRect().bottom : 0;
        const rect = bar?.getBoundingClientRect();
        if (rect && rect.top < limit) this.shadowRoot.querySelector("[data-gal]")?.scrollIntoView({ block: "start" });
      }));
      gal.querySelectorAll("[data-gal-pop]").forEach((button) => button.addEventListener("click", (event) => {
        event.stopPropagation();
        this._galSetPop(this._galPop === button.dataset.galPop ? "" : button.dataset.galPop);
      }));
      gal.querySelector("[data-gal-scrim]")?.addEventListener("click", () => this._galSetPop(""));
      gal.querySelectorAll("[data-gal-clear]").forEach((button) => button.addEventListener("click", () => {
        this._displayTemplateSearchQuery = "";
        this._galRerender("#displayTemplateSearch");
      }));
      gal.querySelectorAll("[data-gal-reset]").forEach((button) => button.addEventListener("click", () => {
        this._displayTemplateSearchQuery = "";
        this._galFilter = "all";
        this._galRerender("#displayTemplateSearch");
      }));
    }
    if (this._galFocus) {
      const selector = this._galFocus;
      this._galFocus = "";
      requestAnimationFrame(() => {
        const el = root.querySelector(selector);
        el?.focus({ preventScroll: true });
        if (el && el.id === "displayTemplateSearch") { try { const n = el.value.length; el.setSelectionRange(n, n); } catch (_e) { /* ignore */ } }
      });
    }
    if (this._galKeysBound) return;
    this._galKeysBound = true;
    // Klávesnice (jednou za život komponenty, na okně, protože po překreslení fokus často zůstane na <body>):
    // „/“ hledá, Esc zavře okno / smaže hledání, šipky chodí po kartách.
    this._galKeyHandler = (event) => {
      if (!this.isConnected || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
      const root = this.shadowRoot;
      const gal = root?.querySelector("[data-gal]");
      if (!gal) return;
      const inside = event.composedPath().includes(this);
      const origin = event.composedPath()[0];
      const typing = origin && /^(input|textarea|select)$/i.test(origin.tagName || "");
      const active = root.activeElement;
      if (event.key === "/" && !typing) {
        // mimo panel (jiné vstupy Home Assistantu) jen když pole nepíše nikdo jiný
        event.preventDefault();
        root.querySelector("#displayTemplateSearch")?.focus();
        return;
      }
      if (!inside && !(event.key === "Escape" && this._galPop)) return;
      if (event.key === "Escape") {
        if (this._galPop) {
          event.preventDefault();
          const trigger = root.querySelector(`[data-gal-pop="${this._galPop}"]`);
          this._galSetPop("");
          trigger?.focus({ preventScroll: true });
        } else if (active?.id === "displayTemplateSearch" && active.value) {
          event.preventDefault();
          this._displayTemplateSearchQuery = "";
          this._galRerender("#displayTemplateSearch");
        }
        return;
      }
      if (event.key === "ArrowDown" && active?.id === "displayTemplateSearch") {
        const first = gal.querySelector(".gal2-hit[data-display-template-select], .gal2-hit[data-display-template-open]");
        if (first) { event.preventDefault(); first.focus(); }
        return;
      }
      const hit = active?.closest?.(".gal2-hit");
      if (hit && gal.contains(hit) && ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) {
        const hits = [...gal.querySelectorAll(".gal2-hit[role='button']")];
        const here = hit.getBoundingClientRect();
        const cx = here.left + here.width / 2;
        const cy = here.top + here.height / 2;
        let best = null;
        let bestScore = Infinity;
        for (const other of hits) {
          if (other === hit) continue;
          const r = other.getBoundingClientRect();
          const dx = r.left + r.width / 2 - cx;
          const dy = r.top + r.height / 2 - cy;
          const sameRow = Math.abs(dy) < here.height / 2;
          let score = Infinity;
          if (event.key === "ArrowRight" && sameRow && dx > 4) score = dx;
          else if (event.key === "ArrowLeft" && sameRow && dx < -4) score = -dx;
          else if (event.key === "ArrowDown" && dy > here.height / 2) score = dy * 4 + Math.abs(dx);
          else if (event.key === "ArrowUp" && dy < -here.height / 2) score = -dy * 4 + Math.abs(dx);
          if (score < bestScore) { bestScore = score; best = other; }
        }
        if (best) { event.preventDefault(); best.focus(); best.scrollIntoView({ block: "nearest" }); }
        else if (event.key === "ArrowUp") { event.preventDefault(); root.querySelector("#displayTemplateSearch")?.focus(); }
      }
    };
    this._galResizeHandler = () => this._galMeasure?.();
    window.addEventListener("keydown", this._galKeyHandler);
    window.addEventListener("resize", this._galResizeHandler);
  },
};

export const GALLERY_CSS = `
/* ---- Seznam šablon (gal2) ---- */
.gal2{display:grid;gap:var(--s4);min-width:0;container-type:inline-size;container-name:gal2}
.gal2 .sr-only{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.gal2-eyebrow{display:inline-flex;align-items:center;gap:6px;font-size:13px;font-weight:700;letter-spacing:.02em;color:var(--text-2)}
.gal2-live{display:inline-block;width:8px;height:8px;border-radius:50%;background:var(--ok);box-shadow:0 0 0 0 var(--ok);animation:gal2-pulse 2.4s ease-out infinite}
@keyframes gal2-pulse{0%{box-shadow:0 0 0 0 color-mix(in srgb,var(--ok) 55%,transparent)}70%,100%{box-shadow:0 0 0 7px transparent}}
/* právě na displeji */
.gal2-now{display:grid;grid-template-columns:minmax(120px,230px) minmax(0,1fr);gap:var(--s4);align-items:center;padding:var(--s3);border-radius:var(--r-m);background:var(--surface-2)}
.gal2-now.is-empty{grid-template-columns:auto minmax(0,1fr);padding:var(--s4)}
.gal2-now-icon{display:grid;place-items:center;width:52px;height:52px;border-radius:50%;background:var(--primary-soft);color:var(--primary-ink)}
.gal2-now-icon ha-icon{--mdc-icon-size:28px}
.gal2-now-body{display:grid;gap:6px;min-width:0;justify-items:start}
.gal2-now-body h3{margin:0;font-size:20px;line-height:1.25;font-weight:700;color:var(--text);overflow-wrap:anywhere}
.gal2-now-body p{margin:0;font-size:14px;line-height:1.45;color:var(--text-2)}
.gal2-now-state{display:inline-flex;align-items:center;gap:6px;font-weight:700}
.gal2-now-state ha-icon{--mdc-icon-size:18px}
.gal2-now-state.is-ready{color:var(--ok)}.gal2-now-state.is-warn{color:var(--warn)}.gal2-now-state.is-opts{color:var(--primary-ink)}
.gal2-now-note{padding:2px 10px;border-radius:var(--r-pill);background:var(--warn-soft);color:var(--text)!important;font-weight:700}
.gal2-more-count{font-size:13px;font-weight:700;color:var(--text-2)}
.gal2-now-actions{display:flex;flex-wrap:wrap;gap:var(--s2);margin-top:var(--s1)}
.gal2-now-actions .studio-btn{height:44px;font-size:14px}
:host([data-w~="m760"]) .gal2-now-actions .studio-btn{flex:1 1 100%;justify-content:center;padding-inline:10px;font-size:13px;line-height:1.2;text-align:center}
.gal2-now-thumb{min-width:0}
.gal2-now-thumb .gal2-stage.is-portrait{max-width:140px;margin-inline:auto}
/* lišta */
.gal2-bar{position:sticky;top:calc(var(--dratek-sticky-top,0px) + var(--gal2-top,8px));z-index:8;display:flex;align-items:center;gap:var(--s2);min-width:0;margin:0 calc(-1 * var(--s1));padding:var(--s2) var(--s1);background:var(--surface)}
/* Otevřený popover musí být i nad spodní lištou „Poslat na displej“ (z-index 65); horní pruh se přitom zkrátí
   na mezeru pod kroky, aby je nepřekryl. */
.gal2-bar:has(.gal2-pop:not([hidden])){z-index:70}
.gal2-bar.gal2-bar:has(.gal2-pop:not([hidden]))::before{height:var(--s2)}
.detail-main.display-template-library:has(.gal2-pop:not([hidden])){z-index:70}
/* Šipky, Tab i hledání nesmí skončit schované pod lepicími kroky a hledáním. */
.gal2-hit,.gal2-card,.gal2-body{scroll-margin-top:calc(var(--dratek-sticky-top,0px) + var(--gal2-top,8px) + 86px)}
.gal2-pop{scroll-margin-bottom:var(--s2)}
/* Pod lepicími kroky a hledáním se rolovaný obsah neprosvítá, ale vytrácí do pozadí. V klidu leží pruhy
   přesně v mezerách (barva na stejné barvě), takže nejsou vidět. */
.gal2-bar{margin-bottom:var(--s2)}
.gal2-bar::before,.gal2-bar::after{content:"";position:absolute;left:calc(-1 * var(--s2));right:calc(-1 * var(--s2));pointer-events:none}
.gal2-bar::before{bottom:100%;height:var(--s4);background:var(--surface)}
.gal2-bar::after{top:100%;height:var(--s5);background:linear-gradient(to bottom,var(--surface) 0,color-mix(in srgb,var(--surface) 70%,transparent) 40%,transparent 100%)}
.detail-tabs.detail-tabs{z-index:9}
.detail-tabs::before{content:"";position:absolute;left:-2px;right:-2px;bottom:100%;height:calc(var(--s2) + 2px);background:var(--bg);pointer-events:none}
.gal2-search{flex:1 1 auto;min-width:0;display:flex;align-items:center;gap:var(--s2);height:46px;padding:0 var(--s3);border:1px solid var(--line);border-radius:var(--r-pill);background:var(--surface);color:var(--text-2);cursor:text}
.gal2-search:focus-within{border-color:var(--primary);box-shadow:0 0 0 3px var(--primary-soft)}
.gal2-search ha-icon{--mdc-icon-size:24px;flex:none}
.gal2-search input{flex:1 1 auto;min-width:0;height:100%;padding:0;border:0;outline:0;background:transparent;color:var(--text);font:inherit;font-size:16px;box-shadow:none}
.gal2-search input::placeholder{color:var(--text-2);opacity:.85}
.gal2-search input::-webkit-search-cancel-button{display:none}
.gal2-search kbd{flex:none;display:grid;place-items:center;min-width:24px;height:24px;border:1px solid var(--line);border-radius:6px;font:inherit;font-size:13px;color:var(--text-2)}
.gal2-clear{flex:none;display:grid;place-items:center;width:40px;height:40px;margin-right:-8px;border:0;border-radius:50%;background:transparent;color:var(--text-2);cursor:pointer;box-shadow:none}
.gal2-clear:hover{background:var(--primary-soft);color:var(--primary-ink)}
.gal2-clear ha-icon{--mdc-icon-size:20px}
.gal2-popwrap{position:relative;flex:none}.gal2-popwrap:has(.gal2-pop:not([hidden])){z-index:31}
.gal2-btn{display:inline-flex;align-items:center;gap:var(--s2);height:46px;min-width:46px;padding:0 var(--s4);border:1px solid var(--line);border-radius:var(--r-pill);background:var(--surface);color:var(--text);font:inherit;font-size:14px;font-weight:700;cursor:pointer;box-shadow:none;white-space:nowrap;justify-content:center}
.gal2-btn:hover{border-color:var(--primary)}
.gal2-btn.is-active{border-color:var(--primary);background:var(--primary-soft);color:var(--primary-ink)}
.gal2-btn ha-icon{--mdc-icon-size:20px;flex:none}
.gal2-btn .pal-strip{transform:scale(.9);transform-origin:left center}
.gal2-pop{position:absolute;right:0;top:calc(100% + 8px);z-index:30;display:grid;gap:var(--s1);min-width:240px;max-width:min(400px,calc(100vw - 32px));padding:var(--s2);border:1px solid var(--line);border-radius:var(--r-m);background:var(--surface);color:var(--text);box-shadow:var(--shadow-2)}
.gal2-pop[hidden],.gal2-scrim[hidden]{display:none}
.gal2-pop.is-palette{width:min(380px,calc(100vw - 44px));padding:var(--s3);gap:var(--s3)}
.gal2-pop .cp-strips{display:grid;gap:var(--s2)}
.gal2-pop .cp-opts{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:var(--s2)}
.gal2-pop .cp-opt{min-height:44px;padding:6px 12px;font-size:14px}
.gal2-pop .cp-label{font-size:14px}
.gal2-pop .cp-note{margin:0;font-size:13px;line-height:1.45;color:var(--text-2)}
.gal2-pop .cp-note.is-warn{color:var(--text);padding:var(--s2) var(--s3);border-radius:var(--r-s);background:var(--warn-soft)}
.gal2-scrim{position:fixed;inset:0;z-index:29;background:transparent}
.gal2-opt{display:flex;align-items:center;justify-content:space-between;gap:var(--s4);width:100%;min-height:44px;padding:0 var(--s3);border:0;border-radius:var(--r-s);background:transparent;color:var(--text);font:inherit;font-size:15px;font-weight:600;text-align:left;cursor:pointer;box-shadow:none}
.gal2-opt small{font-size:13px;color:var(--text-2);font-weight:700}
.gal2-opt:hover{background:var(--primary-soft)}
.gal2-opt[aria-checked="true"]{background:var(--primary-soft);color:var(--primary-ink);font-weight:700}
/* kategorie */
.gal2-cats{position:static;display:flex;gap:var(--s2);margin:0 calc(-1 * var(--s1));padding:var(--s2) var(--s1);overflow-x:auto;scrollbar-width:none;background:var(--surface);-webkit-overflow-scrolling:touch}
.gal2-cats::-webkit-scrollbar{display:none}
.gal2-cat{flex:none;display:inline-flex;align-items:center;gap:var(--s2);min-height:42px;padding:0 var(--s4);border:0;border-radius:var(--r-pill);background:var(--surface-2);color:var(--text);font:inherit;font-size:14px;font-weight:700;cursor:pointer;box-shadow:none;white-space:nowrap;transition:background .15s,color .15s}
.gal2-cat small{font-size:13px;font-weight:700;color:var(--text-2)}
.gal2-cat:hover{background:var(--primary-soft);color:var(--primary-ink)}
.gal2-cat[aria-pressed="true"]{background:var(--primary);color:var(--on-primary)}
.gal2-cat[aria-pressed="true"] small{color:inherit;opacity:.85}
.gal2-cat.is-empty{opacity:.45}
.gal2.is-wrapped .gal2-cats{position:static}
@container gal2 (min-width:600px){.gal2-cats{flex-wrap:wrap;overflow:visible;gap:6px}.gal2-cat{padding:0 14px}}
/* mřížka */
.gal2-body{display:grid;gap:var(--s6);min-width:0}
.gal2-lead{margin:calc(-1 * var(--s2)) 0 var(--s1);font-size:14px;color:var(--text-2)}
.gal2-sec h3{display:flex;align-items:baseline;gap:var(--s2);margin:0 0 var(--s3);font-size:17px;font-weight:700;color:var(--text);text-transform:none;letter-spacing:0}
.gal2-sec h3 small{font-size:13px;font-weight:700;color:var(--text-2)}
.gal2-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(max(215px,calc((100% - 3 * var(--s3)) / 4)),1fr));gap:var(--s4) var(--s3);align-items:stretch}
.gal2-grid.is-rec{grid-template-columns:repeat(auto-fill,minmax(max(215px,calc((100% - 2 * var(--s3)) / 3)),1fr))}
.gal2-grid.is-portrait{grid-template-columns:repeat(auto-fill,minmax(max(170px,calc((100% - 5 * var(--s3)) / 6)),1fr))}
.gal2-grid.is-portrait.is-rec{grid-template-columns:repeat(auto-fill,minmax(max(170px,calc((100% - 2 * var(--s3)) / 3)),1fr))}
@container gal2 (max-width:560px){.gal2-grid,.gal2-grid.is-portrait,.gal2-grid.is-rec,.gal2-grid.is-portrait.is-rec{grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--s3) var(--s2)}}
.gal2-card{position:relative;display:flex;flex-direction:column;min-width:0;border-radius:var(--r-m);background:var(--surface);box-shadow:0 0 0 1px var(--line);transition:box-shadow .15s,background .15s}
.gal2-card:hover{box-shadow:0 0 0 1px var(--primary),var(--shadow-1)}
.gal2-card.is-used{box-shadow:0 0 0 2px var(--primary);background:var(--primary-soft)}
.gal2-card.is-dragging{opacity:.5}
.gal2-hit{display:flex;flex-direction:column;flex:1 1 auto;gap:var(--s3);padding:var(--s2) var(--s2) var(--s3);border-radius:inherit;cursor:pointer;outline:none;min-width:0}
.gal2-hit.is-static{cursor:default}
.gal2-hit:focus-visible{outline:3px solid var(--primary);outline-offset:2px}
.gal2-stage{position:relative;display:grid;place-items:center;width:100%;border-radius:var(--r-s);overflow:hidden;background:var(--surface-2);box-sizing:border-box}
.gal2-stage.is-landscape{aspect-ratio:var(--ar)}
.gal2-stage.is-portrait{aspect-ratio:1/1.05;padding:var(--s2)}
.gal2-thumb{position:relative;display:block;background:#fff;overflow:hidden}
.gal2-stage.is-landscape .gal2-thumb{width:100%;height:100%}
.gal2-stage.is-portrait .gal2-thumb{height:100%;aspect-ratio:var(--ar);border-radius:4px;box-shadow:0 0 0 1px var(--line)}
.gal2-sent{display:block;width:100%;height:100%;object-fit:contain}
.gal2-stage::after{content:"";position:absolute;inset:0;border-radius:inherit;box-shadow:inset 0 0 0 1px var(--line);pointer-events:none}
.gal2-stage .template-catalog-lazy-preview:not(.is-ready) .template-catalog-preview-skeleton{opacity:.35}
.gal2-blank-plus{position:absolute;inset:0;display:grid;place-items:center;background:var(--surface-2);color:var(--primary-ink)}
.gal2-blank-plus ha-icon{--mdc-icon-size:32px}
.gal2-stage.is-blank{background:var(--surface-2)}
.gal2-card.is-blank{box-shadow:0 0 0 1px var(--line);background:transparent}
.gal2-card.is-blank .gal2-stage::after{box-shadow:none;border:1.5px dashed var(--line)}
.gal2-card.is-blank:hover .gal2-stage::after{border-color:var(--primary)}
.gal2-text{display:grid;gap:3px;padding:0 var(--s1);min-width:0;align-content:start}
.gal2-name{display:flex;align-items:center;gap:var(--s2);font-size:15px;font-weight:700;line-height:1.3;color:var(--text)}
.gal2-title{min-width:0;overflow-wrap:anywhere}
.gal2-state{flex:none;display:inline-flex;margin-left:auto;cursor:help}
.gal2-state ha-icon{--mdc-icon-size:18px}
.gal2-state.is-ready{color:var(--ok)}.gal2-state.is-warn{color:var(--warn)}.gal2-state.is-none{color:var(--text-2);opacity:.7}
.gal2-desc{font-size:13px;line-height:1.4;color:var(--text-2)}
.gal2-desc.is-warn{display:flex;gap:6px;align-items:flex-start;color:var(--text)}
.gal2-desc.is-warn ha-icon{--mdc-icon-size:16px;flex:none;margin-top:1px;color:var(--warn)}
.gal2-mark{background:var(--warn-soft);color:inherit;border-radius:3px;padding:0 1px}
.gal2-badges{display:flex;flex-wrap:wrap;gap:4px;padding:0 var(--s1);margin-bottom:calc(-1 * var(--s1))}
.gal2-badge{display:inline-flex;align-items:center;gap:4px;height:22px;padding:0 10px 0 7px;border-radius:var(--r-pill);font-size:13px;font-weight:700;line-height:1}
.gal2-badge ha-icon{--mdc-icon-size:16px}
.gal2-badge.is-selected{background:var(--primary);color:var(--on-primary)}
.gal2-badge.is-live{background:var(--ok-soft);color:var(--ok)}
.gal2-badge.is-live .gal2-live{animation:none}
.gal2-tools{position:absolute;right:calc(var(--s2) + var(--s2));top:calc(var(--s2) + var(--s2));display:flex;gap:4px;opacity:0;transition:opacity .15s}
.gal2-card:hover .gal2-tools,.gal2-card:focus-within .gal2-tools,.gal2-card.has-edit-overlay .gal2-tools{opacity:1}
.gal2-tool{display:grid;place-items:center;width:40px;height:40px;padding:0;border:0;border-radius:50%;background:color-mix(in srgb,var(--surface) 92%,transparent);color:var(--text);cursor:pointer;box-shadow:0 1px 3px rgba(0,0,0,.25)}
.gal2-tool:hover{background:var(--primary-soft);color:var(--primary-ink)}
.gal2-tool ha-icon{--mdc-icon-size:20px}
@media (hover:none){.gal2-tools{opacity:1}.gal2-tool.is-extra{display:none}}
@container gal2 (max-width:560px){.gal2-tools{opacity:1}.gal2-tool.is-extra{display:none}}
.gal2-broadcast{margin:0 var(--s1);height:44px;font-size:14px}
.gal2-broadcast-actions{display:grid;gap:var(--s2)}
.gal2-empty{display:grid;justify-items:center;gap:var(--s2);padding:var(--s7) var(--s4);text-align:center;color:var(--text-2)}
.gal2-empty ha-icon{--mdc-icon-size:40px;color:var(--primary-ink)}
.gal2-empty strong{font-size:18px;color:var(--text)}
.gal2-empty .studio-btn{margin-top:var(--s2)}
/* Vybráno … Dál: nastavení */
.gal2-next{display:flex;align-items:center;justify-content:space-between;gap:var(--s3);min-width:0}
.gal2-next-text{display:grid;min-width:0}
.gal2-next-text small{font-size:13px;color:var(--text-2)}
.gal2-next-text b{font-size:16px;line-height:1.2;overflow-wrap:anywhere}
.gal2-next .studio-btn{flex:none;background:var(--primary-soft);border-color:transparent;color:var(--primary-ink)}
.gal2-next .studio-btn:hover{background:var(--primary);color:var(--on-primary)}
.detail-sendbar.is-gal{display:grid;gap:var(--s3)}
.gal2-prevnote{display:flex;align-items:center;justify-content:center;gap:var(--s2);flex-wrap:wrap;margin:0;padding:var(--s2) var(--s3);border-radius:var(--r-s);background:var(--warn-soft);color:var(--text);font-size:13px;line-height:1.35;text-align:center}
.gal2-prevnote button{min-height:32px;padding:0 var(--s2);border:0;border-radius:var(--r-s);background:transparent;color:var(--primary-ink);font:inherit;font-weight:700;cursor:pointer;text-decoration:underline}
/* úzké okno: lišta je pevně dole, obsah má rezervu */
:host([data-w~="m760"]) .detail-sendbar.is-gal{display:flex;align-items:center;gap:var(--s2);padding:var(--s2) var(--s3)}
:host([data-w~="m760"]) .detail-sendbar.is-gal .gal2-next{display:contents}
:host([data-w~="m760"]) .detail-sendbar.is-gal .gal2-next-text{flex:1 1 0;min-width:0}
:host([data-w~="m760"]) .detail-sendbar.is-gal .gal2-next .studio-btn{height:48px;padding:0 var(--s3)}
:host([data-w~="m760"]) .detail-sendbar.is-gal .display-template-send-button{flex:none!important;width:auto!important;min-height:48px!important;padding:0 var(--s4)!important}
:host([data-w~="m760"]) .detail-sendbar.is-gal .display-template-send-button strong{font-size:16px}
:host([data-w~="m760"]) .gal2-next-more{display:none}
:host([data-w~="m1000"]:not([data-w~="m760"])) .detail-sendbar.is-gal{position:fixed;left:var(--dratek-left,0px);width:var(--dratek-w,100%);box-sizing:border-box;bottom:0;z-index:65;padding:var(--s3) var(--s5);background:var(--surface);border-top:1px solid var(--line);box-shadow:0 -6px 20px rgba(10,40,45,.1);grid-template-columns:minmax(0,1fr) minmax(0,1fr);align-items:center}
:host([data-w~="m1000"]) .detail-v2.is-gal-step{padding-bottom:140px}
:host([data-w~="m760"]) .detail-v2.is-gal-step{padding-bottom:170px}
:host([data-w~="m760"]) .gal2-now{grid-template-columns:minmax(110px,150px) minmax(0,1fr);gap:var(--s3)}
:host([data-w~="m760"]) .gal2-now-body h3{font-size:18px}
:host([data-w~="m760"]) .gal2-btn-label{display:none}
:host([data-w~="m760"]) .gal2-btn{padding:0;width:46px}
:host([data-w~="m760"]) .gal2-btn .pal-strip{display:none}
@container gal2 (max-width:420px){.gal2-btn-label{display:none}.gal2-btn{padding:0;width:46px}.gal2-btn .pal-strip{display:none}.gal2-search kbd{display:none}}
@media (prefers-reduced-motion:reduce){.gal2 *,.gal2-live{transition:none!important;animation:none!important}}
`;
