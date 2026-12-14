// Katalog šablon vyráběných ve společném návrhovém systému (kit.js). Každá šablona je
// jeden soubor: katalogový záznam, návod k nastavení, funkce design() (čistá data) a
// draw(c, data), kterou volá _blockV2 (panel-template-v2.mixin.js). Pořadí v poli =
// pořadí v galerii uvnitř kategorie.
import * as weather from "./weather.js";
import * as clock from "./clock.js";
import * as agenda from "./agenda.js";
import * as home from "./home.js";
import * as security from "./security.js";
import * as waste from "./waste.js";
import * as energy from "./energy.js";
import * as wifi from "./wifi.js";
import * as value from "./value.js";
import * as label from "./label.js";
import * as thermostat from "./thermostat.js";
import * as air from "./air.js";
import * as solar from "./solar.js";
import * as water from "./water.js";
import * as garden from "./garden.js";
import * as presence from "./presence.js";
import * as server from "./server.js";
import * as parcel from "./parcel.js";
import * as birthdays from "./birthdays.js";
import * as washer from "./washer.js";
import * as transport from "./transport.js";
import * as shopping from "./shopping.js";

const MODULES = [shopping, transport, washer, birthdays, parcel, server, presence, garden, water, solar, air, thermostat, weather, clock, agenda, home, security, waste, energy, wifi, value, label];

export const V2_TEMPLATES = MODULES.map((module) => module.template);
export const V2_DRAWERS = Object.fromEntries(MODULES.map((module) => [module.template.catalog.id, module.draw]));
