// Katalog šablon: jedno místo, které je skládá do tvarů, jaké zbytek panelu očekává
// (seřazený seznam, prosté pole katalogu a vyhledání podle id).
//
// Šablony postavené na společném návrhovém systému (kit.js) jsou v ../templates-v2/, vlastní
// renderery (meteoradar, vlastní obrázek, logo, cenovka) zůstávají tady. Pořadí v galerii
// určuje pole ORDER; kategorie (skupina v galerii) je v katalogovém záznamu každé šablony.
import { V2_TEMPLATES } from "../templates-v2/index.js";
import { template as dratekLogo } from "./dratek_logo.js";
import { template as radar, templateLocal as radarLocal } from "./radar.js?v=mr1";
import { template as customImage } from "./custom_image.js";
import { template as price } from "./price.js?v=pricetag-barcode-rework-1";
import { TEMPLATE_ALIASES, migrateDraft, migrateTemplateConfig, resolveTemplateId } from "./aliases.js";

const ORDER = [
  // Počasí a příroda
  "weather", "radar", "radar_local", "air", "garden",
  // Čas a kalendář
  "v2_clock", "calendar", "birthdays",
  // Domácnost
  "home", "thermostat", "security", "presence", "waste", "washer", "shopping",
  // Energie a voda
  "cz_spot_prices", "solar", "water",
  // Informace a doprava
  "transport", "parcel", "server", "wifi",
  // Štítky a obchod
  "v2_label", "price", "v2_value",
  // Vlastní a obrázky
  "dratek_logo", "custom_image",
];

const ALL = [...V2_TEMPLATES, dratekLogo, customImage, radar, radarLocal, price];
export const DISPLAY_TEMPLATES = ORDER.map((id) => ALL.find((entry) => entry.catalog.id === id)).filter(Boolean)
  .concat(ALL.filter((entry) => !ORDER.includes(entry.catalog.id)));

// Whether the pre-release-only tiles are offered in the catalog.
//
// This is the one switch that separates a stable build from a pre-release: the
// shelf-wide logo broadcast is a company tool rather than something every
// installation wants a button for, so the stable build ships without the tile
// and the pre-release ships with it.
//
// It filters the *catalog* only, and deliberately not DISPLAY_TEMPLATES or
// DISPLAY_TEMPLATES_BY_ID. Those two are what renders a design and answers
// "what does template X look like" - a display that already carries this
// template must keep drawing correctly after an update that hides the tile,
// and its automation must keep resolving. Hiding it from the grid is a
// question of what can be newly chosen, nothing more.
export const BRAND_LOGO_TEMPLATE_VISIBLE = true;

// Firemní nástroj, který je jen v pre-release sestavení.
const PRERELEASE_ONLY_TEMPLATE_IDS = new Set(["dratek_logo"]);

export const DISPLAY_TEMPLATE_CATALOG = DISPLAY_TEMPLATES.filter(
  (entry) => BRAND_LOGO_TEMPLATE_VISIBLE || !PRERELEASE_ONLY_TEMPLATE_IDS.has(entry.catalog.id),
).map((entry) => entry.catalog);

export const DISPLAY_TEMPLATES_BY_ID = Object.fromEntries(
  DISPLAY_TEMPLATES.map((entry) => [entry.catalog.id, entry]),
);
// Zrušená id se vyhledávají jako jejich nástupce (kreslení, automatika), takže nic, co ještě
// drží starý odkaz, nespadne; úplné přepsání odkazů dělá migrace při načtení konceptu.
for (const [oldId, alias] of Object.entries(TEMPLATE_ALIASES)) {
  if (!DISPLAY_TEMPLATES_BY_ID[oldId] && DISPLAY_TEMPLATES_BY_ID[alias.to]) DISPLAY_TEMPLATES_BY_ID[oldId] = DISPLAY_TEMPLATES_BY_ID[alias.to];
}

const variablesOf = (id) => DISPLAY_TEMPLATES_BY_ID[id]?.catalog?.variables;
export { TEMPLATE_ALIASES, resolveTemplateId };
export const migrateTemplateConfigToCatalog = (config) => migrateTemplateConfig(config, variablesOf);
export const migrateDraftToCatalog = (draft) => migrateDraft(draft, variablesOf);
