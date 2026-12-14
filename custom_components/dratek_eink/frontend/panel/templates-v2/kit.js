// Kit šablon (v3): společný návrhový systém celého katalogu šablon.
//
// Šablony se nekreslí z hotových řádků (list/stat/strip ...) jako ve starších verzích,
// ale každá má vlastní kreslicí funkci `draw(c, data)`, která dostane kontext `c`
// s paletou, typografickou škálou, mřížkou a primitivy. Výsledek je pořád čisté SVG
// v rozlišení displeje, takže náhled, odeslání i automatické obnovení fungují stejně.
//
// Pravidla (podrobně v design-proposal/templates-v2/DESIGN-SABLONY.md):
//  * mřížka 8 px (4 px na nejmenších displejích), vše na celých pixelech,
//  * písmo Arimo/Arial TUČNÉ, jen „dobré“ velikosti (výška verzálek se trefí na celé
//    pixely, viz GOOD_SIZES), základní čára na celém pixelu, text barvou #444
//    (kvantizér bere pixel jako černý od ~37 % pokrytí; tmavě šedá barva posune
//    práh na ~50 %, takže tahy jsou štíhlé a ostré místo slepených),
//  * jedna velká věta (hero), nejvýš tři velikosti písma na šablonu,
//  * červená/žlutá jen na jednu nejdůležitější věc, nikdy dlouhý text,
//  * BW: hierarchie jen velikostí, plnou plochou a rastrem (c.shade),
//  * žádný text se neořízne ani nepřekrývá: c.audit() hlásí přetečení a překryvy.

import { drawWeatherIcon, weatherIconSize } from "./weather-icons.js";
import { drawStyledIcon } from "./icons-glyph.js?v=ib2";
export { weatherIconSize };

export const INK = {
  black: "#000000",
  white: "#ffffff",
  // Barva písma a ikon místo čisté černé: viz hlavička souboru (práh kvantizéru).
  text: "#444444",
  red: "#e31b1b",
  yellow: "#f4c400",
  // Jen pro barevné displeje (viz resolvePalette); BWR/BWRY je nikdy nedostanou.
  green: "#1a8f3c",
  blue: "#1c4fa0",
  orange: "#f07800",
};

// Barevná identita šablon na BWRY a 6/7barevných displejích (jinak se nepoužije, BW a BWR
// zůstávají beze změny): barva ikon podle významu a barevná stuha u levého okraje.
// Barvy nenesou stav (zelená = OK apod.): statický text se po automatickém obnovení
// nepřekreslí, takže by zestárl. Nese kategorii (voda modře, příroda zeleně, teplo červeně).
const ICON_TONES = [
  ["red", /thermometer|fire|flame|heart|alarm|smoke|siren|radiator|bug|stop|close-circle|cancel|map-marker|pin|bike|car-|bus|train|tram|subway|clock-alert|bell|alert|lock-open|shield|candle|cake|gift|party|balloon|radiator|heat|bullhorn|calendar-star|human-greeting|account|face-man|home-account/],
  ["blue", /water|drop|rain|umbrella|snow|cloud|wifi|bluetooth|waves|pool|shower|faucet|pipe|pump|washing|tumble|ice|fridge|weather-|cup-water|server|network|router|lan|cloud/],
  ["green", /leaf|clover|cactus|seed|watering|sprinkler|fruit|apple|bottle-soda|trash|delete|recycle|account-check|check-circle|thumb-up|run|walk|bicycle|sprout|flower|tree|plant|recycle|check|garden|grass|battery|eco|power-plug|bio|compost|cart|basket|shopping|food|barley|carrot|home-outline|home$|lock$|door|window|garage/],
  ["yellow", /white-balance-sunny|weather-sunny|lightbulb|flash|lightning|star|solar|sun|brightness|lamp|ceiling|bolt|power|ev-station|current|flash|wall-sconce|torch|candle-|bell|alert|package|truck|key|trophy|crown|medal|coin|currency|cash/],
];
export function iconTone(name) {
  const value = String(name || "").replace(/^mdi:/, "");
  for (const [tone, pattern] of ICON_TONES) if (pattern.test(value)) return tone;
  return null;
}
// Stuha: [hlavní, doplňková] podle šablony (id katalogu); nedostupná barva se nahradí dostupnou.
const RIBBON_TONES = {
  weather: ["blue", "yellow"], air: ["green", "blue"], garden: ["green", "yellow"], water: ["blue", "green"], solar: ["yellow", "red"],
  cz_spot_prices: ["yellow", "red"], thermostat: ["red", "blue"], home: ["green", "red"], security: ["red", "yellow"], presence: ["green", "blue"],
  waste: ["green", "yellow"], washer: ["blue", "yellow"], shopping: ["green", "red"], calendar: ["red", "blue"], birthdays: ["red", "yellow"],
  v2_clock: ["red", "blue"], transport: ["blue", "yellow"], parcel: ["yellow", "red"], server: ["blue", "green"], wifi: ["blue", "green"],
  v2_value: ["red", "blue"], price: ["red", "yellow"],
};

export const MIN_TEXT = 10;
const CAP = 0.716; // výška verzálek a číslic Arimo/Arial v em
const BASE_OFFSET = 0.3465; // vzdálenost základní čáry pod osou dominant-baseline:central (v em)
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const r0 = (value) => Math.round(value);
const f2 = (value) => (Math.round(value * 100) / 100).toString();

// Velikosti písma, při kterých se výška verzálek nechytne „na půl pixelu“ (to dává
// rozmazanou horní hranu): zlomek CAP*velikost nesmí padnout do pásma 0,37–0,63.
export const GOOD_SIZES = (() => {
  const list = [];
  for (let size = MIN_TEXT; size <= 400; size += 1) {
    const fraction = CAP * size - Math.floor(CAP * size);
    if (fraction < 0.3 || fraction > 0.66) list.push(size);
  }
  return list;
})();

// Nejbližší „dobrá“ velikost; dir -1 = nejbližší nižší, +1 = nejbližší vyšší, 0 = nejbližší.
export function snapSize(size, dir = 0) {
  let best = GOOD_SIZES[0];
  let distance = Infinity;
  for (const candidate of GOOD_SIZES) {
    if (dir < 0 && candidate > size + 0.01) continue;
    if (dir > 0 && candidate < size - 0.01) continue;
    const d = Math.abs(candidate - size);
    if (d < distance) { distance = d; best = candidate; }
  }
  if (dir < 0 && size < GOOD_SIZES[0]) return GOOD_SIZES[0];
  return best;
}
export const capOf = (size) => r0(size * CAP);

// Kvantizér je hotový (panel-palettes.js + quantize_to_palette v render.py), takže
// paleta "color" (BWRGBY; "coloro" = i oranžová) se smí použít. Přesto se zvolí jen
// u displeje, který backend hlásí jako odesílatelný (`palette_send`, viz palettes.py):
// pro modely bez ověřeného kódování odesílání zůstává dosavadní fallback (BWR), takže
// náhled odpovídá tomu, co se opravdu odešle. Globální přepínač slouží harnessu.
const TEXT_TONE_IDS = new Set(["air", "garden", "water", "wifi", "server", "washer"]);

export const COLOR_PIPELINE_READY = true;

export function resolvePalette(host) {
  // Barevný náhled v panelu / virtuální displej: paleta platná jen pro právě kreslený náhled.
  let preview = null;
  try { preview = host._activePreviewPalette?.() || null; } catch (_error) { preview = null; }
  if (preview) return { bw: "bw", bwr: "bwr", bwry: "bwry", bwrgby: "color", bwrgbyo: "coloro" }[preview] || "bwr";
  const forced = globalThis.__DRATEK_V2_PALETTE;
  if (["bw", "bwr", "bwry", "color", "coloro"].includes(forced)) return forced;
  let device = null;
  try { device = host._device?.() || null; } catch (_error) { device = null; }
  const descriptor = ` ${device?.model || ""} ${device?.display_type || ""} `.toUpperCase();
  // Jen co backend hlásí jako odesílatelné; jiné barevné modely se berou jako BWR (dosavadní fallback).
  if (COLOR_PIPELINE_READY && device?.palette_send === "bwrgbyo") return "coloro";
  if (COLOR_PIPELINE_READY && device?.palette_send === "bwrgby") return "color";
  if (/\bBWRY\b/.test(descriptor)) return "bwry";
  if (/\bBWR\b/.test(descriptor) || /BWR\b/.test(descriptor)) return "bwr";
  if (/\bBW\b/.test(descriptor)) return "bw";
  try { return host._displaySupportsYellow?.() ? "bwry" : "bwr"; } catch (_error) { return "bwr"; }
}

// Tvar plochy podle poměru stran. Šablony podle něj přeskupují bloky.
//   wide    >= 1.9   (296x128, 250x122, 384x168, 1360x480)  hlavní údaj vlevo, detaily vpravo
//   land    1.45-1.9 (800x480, 640x384)                      totéž, s víc detaily
//   square  0.87-1.45 (400x300, 200x200, 1600x1200)          hlavní údaj nahoře, detaily dole
//   tall    < 0.87   (168x384, 240x416)                      sloupec
export function shapeOf(w, h) {
  const aspect = w / Math.max(1, h);
  if (aspect >= 1.9) return "wide";
  if (aspect >= 1.45) return "land";
  if (aspect >= 0.87) return "square";
  return "tall";
}

// Velikostní třída podle kratší strany: kolik místa je na detaily.
//   xs  <= 110  (212x104, 196x96)
//   s   <= 170  (296x128, 250x122, 384x168, 168x384)
//   m   <= 340  (400x300, 240x416)
//   l   <= 520  (800x480, 640x384)
//   xl  > 520
export function sizeOf(w, h) {
  const side = Math.min(w, h);
  if (side <= 110) return "xs";
  if (side <= 170) return "s";
  if (side <= 340) return "m";
  if (side <= 520) return "l";
  return "xl";
}

export function inset(rect, left, top = left, right = left, bottom = top) {
  return { x: rect.x + left, y: rect.y + top, w: Math.max(0, rect.w - left - right), h: Math.max(0, rect.h - top - bottom) };
}

// Rozdělí obdélník na sloupce / řádky podle podílů (fr); gap je pevná mezera v px.
// Všechny hranice jsou na celých pixelech.
export function cols(rect, fractions, gap = 0) {
  const total = fractions.reduce((sum, value) => sum + value, 0) || 1;
  const room = Math.max(0, rect.w - gap * (fractions.length - 1));
  let x = rect.x;
  return fractions.map((value, index) => {
    const w = index === fractions.length - 1 ? rect.x + rect.w - x : r0(room * value / total);
    const cell = { x, y: rect.y, w, h: rect.h };
    x += w + gap;
    return cell;
  });
}

export function rows(rect, fractions, gap = 0) {
  const total = fractions.reduce((sum, value) => sum + value, 0) || 1;
  const room = Math.max(0, rect.h - gap * (fractions.length - 1));
  let y = rect.y;
  return fractions.map((value, index) => {
    const h = index === fractions.length - 1 ? rect.y + rect.h - y : r0(room * value / total);
    const cell = { x: rect.x, y, w: rect.w, h };
    y += h + gap;
    return cell;
  });
}

// Číslo z textu ("23,5 °C", "1 249 ppm", "−3°") nebo null.
export function numberOf(text) {
  const normalised = String(text ?? "").replace(/[\s ]/g, "").replace(/−/g, "-").replace(",", ".");
  const match = normalised.match(/-?\d+(?:\.\d+)?/);
  return match ? Number(match[0]) : null;
}

// Hodnota ("23,5 °C") rozdělená na číslo a jednotku; jednotka je "" když chybí.
export function splitValue(text) {
  const raw = String(text ?? "").trim();
  const match = raw.match(/^([+\-−]?\d[\d\s ]*(?:[.,]\d+)?)\s*(.*)$/);
  if (!match) return { number: raw, unit: "" };
  return { number: match[1].trim(), unit: match[2].trim() };
}

export const isBlank = (text) => {
  const value = String(text ?? "").trim().toLowerCase();
  return !value || ["–", "-", "--", "—", "unknown", "unavailable", "none", "null", "nan"].includes(value);
};

export const capital = (text) => { const value = String(text ?? ""); return value.charAt(0).toLocaleUpperCase("cs") + value.slice(1); };

// Vyrobí kreslicí kontext. `host` je panel (kvůli měření textu a ikon), `w`×`h` je
// přesný rozměr plochy v pixelech displeje.
export function makeCtx(host, w, h, options = {}) {
  const palRaw = options.pal || resolvePalette(host);
  const orangeOk = palRaw === "coloro";
  const pal = orangeOk ? "color" : palRaw; // "coloro" je "color" + oranžová
  const dark = !!options.dark;
  const shape = shapeOf(w, h);
  const size = sizeOf(w, h);
  // Měřítko typografie: referenční plocha je 296x128 (k = 1); velké plochy rostou
  // pomaleji než plocha, aby sekundární texty nebyly obří.
  const base = clamp(Math.sqrt(w * h) / 195, 0.8, 4.4);
  const k = Math.pow(base, 0.78);
  const out = [];
  const defs = new Map();
  const boxes = [];
  const problems = [];
  // Registr živých bloků. V literálu kontextu je `live` zároveň metoda (vkládá hotový blok), a ta
  // přebije stejnojmennou vlastnost; registr proto leží přímo na funkci `c.live` (vlastní
  // vlastnosti = skupiny), takže `context.live` v panel-template-v2.mixin.js (_v2LiveBoxes)
  // a Object.entries v _templateGraphicRowBoxes skupiny opravdu najdou.

  const hasRed = pal !== "bw";
  const fg = dark ? INK.white : INK.black; // rovné plochy a čáry
  const ink = dark ? INK.white : INK.text; // písmo a ikony
  const bg = dark ? INK.black : INK.white;
  // Akcent pro plochy (štítek, plná dlaždice) a ikony. V BW je to černá.
  const hot = pal === "bw" ? fg : INK.red;
  const sun = pal === "bw" ? fg : (pal === "bwr" ? INK.red : INK.yellow);
  const good = pal === "color" ? INK.green : fg;
  const cool = pal === "color" ? INK.blue : fg;
  // Akcentní barvy podle skutečné palety (nikdy barva, kterou displej nemá):
  // BW černá · BWR červená · BWRY +žlutá · BWRGBY +zelená, modrá · BWRGBYO +oranžová.
  // accent(n) cyklí přes dostupné, takže na BWR jsou všechny červené.
  const accents = pal === "bw" ? [fg]
    : pal === "bwr" ? [INK.red]
      : pal === "bwry" ? [INK.red, INK.yellow]
        : [INK.red, INK.yellow, INK.green, INK.blue, ...(orangeOk ? [INK.orange] : [])];
  // Sémantické role. Žlutá je plocha (s obrysem v BWRY), ne tenký text; viz DESIGN-SABLONY.
  const roles = {
    ok: good,
    warn: pal === "bw" ? fg : (pal === "bwr" ? INK.red : INK.yellow),
    bad: pal === "bw" ? fg : INK.red,
    info: cool,
  };
  // Akcent pro TEXT (velká hodnota). Na tmavém pozadí je červená slabá, proto bílá, resp. žlutá.
  const hotText0 = pal === "bw" ? ink
    : dark ? (pal === "bwr" ? ink : INK.yellow)
      : INK.red;
  // Barevné displeje: hlavní údaj v barvě kategorie (voda a síť modře, příroda zeleně), jinak červeně.
  // Žlutá a oranžová se pro text nehodí (slabý kontrast), proto jen modrá a zelená.
  const catTone = (!dark && pal === "color" && options.id && TEXT_TONE_IDS.has(options.id) && RIBBON_TONES[options.id]) ? RIBBON_TONES[options.id][0] : null;
  const hotText = catTone === "blue" ? INK.blue : catTone === "green" ? INK.green : hotText0;

  const c = {
    w, h, pal, dark, shape, size, k, fg, ink, bg, hot, sun, good, cool, hotText, hasRed,
    yellowOk: pal === "bwry" || pal === "color",
    colorOk: pal === "color",
    orangeOk,
    accents,
    accent(n = 1) { return accents[(Math.max(1, n) - 1) % accents.length]; },
    accent1: accents[0], accent2: accents[1 % accents.length], accent3: accents[2 % accents.length], accent4: accents[3 % accents.length],
    ok: roles.ok, warn: roles.warn, bad: roles.bad, info: roles.info,
    portrait: shape === "tall",
    out, problems, boxes,
    INK,

    // ---- měřítka ---------------------------------------------------------
    // Písmo: požadovaná velikost při 296x128, přeškálovaná a zaokrouhlená na „dobrou“.
    fs(value, minimum = MIN_TEXT) { return Math.max(minimum, snapSize(value * k)); },
    // Vzdálenost (px): násobek 4 (na největších displejích 8); jednotka mřížky.
    px(value) { return Math.max(1, r0(value * Math.pow(base, 0.9))); },
    // Mřížka: základní krok 8 px (4 na malých), roste s plochou po násobcích 4.
    grid(steps = 1) { return Math.max(4, r0(8 * base / 4) * 4) * steps; },
    stroke() { return Math.max(1, r0(1.1 * Math.pow(base, 0.7))); },
    pad() { return c.grid(1); },
    cap(fontSize) { return capOf(fontSize); },

    // ---- text ------------------------------------------------------------
    measure(text, fontSize, bold = true) { return host._svgTextWidth(String(text ?? ""), fontSize, bold); },
    // Největší „dobrá“ velikost <= požadované, při které se text vejde do maxW.
    fit(text, fontSize, maxW, bold = true, minSize = MIN_TEXT) {
      let size2 = Math.max(minSize, fontSize);
      if (!maxW) return snapSize(size2, -1);
      size2 = snapSize(size2, -1);
      for (let guard = 0; guard < 600 && size2 > minSize && c.measure(text, size2, bold) > maxW; guard += 1) {
        const index = GOOD_SIZES.indexOf(size2);
        size2 = index > 0 ? GOOD_SIZES[index - 1] : minSize;
      }
      return Math.max(minSize, size2);
    },
    // Zalomení po slovech na nejvýš maxLines řádků; poslední řádek se případně zkrátí "…".
    wrap(text, fontSize, maxW, maxLines, bold = true) {
      const words = String(text ?? "").split(/\s+/).filter(Boolean);
      const lines = [];
      let line = "";
      for (const word of words) {
        const candidate = line ? `${line} ${word}` : word;
        if (line && c.measure(candidate, fontSize, bold) > maxW) { lines.push(line); line = word; } else line = candidate;
      }
      if (line) lines.push(line);
      if (lines.length > maxLines) {
        const rest = lines.slice(maxLines - 1).join(" ");
        lines.length = maxLines - 1;
        lines.push(rest);
      }
      return lines;
    },
    // Text. y je podle opts.v: "mid" (výchozí) střed verzálek, "top" horní hrana verzálek,
    // "base" základní čára. Základní čára se vždy zaokrouhlí na celý pixel a x také.
    // Nikdy nepřeteče maxW (zmenší se až na minSize, pak "…").
    text(value, x, y, fontSize, opts = {}) {
      const text = String(value ?? "");
      if (!text) return { w: 0, base: 0, size: fontSize };
      const bold = opts.bold !== false;
      const anchor = opts.anchor || "start";
      const maxW = opts.maxW || 0;
      const color = opts.color || ink;
      const minSize = opts.minSize || MIN_TEXT;
      // Zmenšení a zkrácení si hlídá šablona sama: panelové _svgReadableText pouští písmo u
      // úzkých polí (<= 70 px) až na 8 px, což na displeji nejde přečíst; tady se nejdřív
      // sáhne po „…“ a velikost neklesne pod minSize.
      let fitted = { text, fontSize };
      if (maxW) {
        let size4 = Math.max(minSize, fontSize);
        const index = (list, value) => list.reduce((best, item, i) => (item <= value ? i : best), 0);
        let position = index(GOOD_SIZES, size4);
        for (let guard = 0; guard < 600 && GOOD_SIZES[position] > minSize && host._svgTextWidth(text, GOOD_SIZES[position], bold) > maxW; guard += 1) position -= 1;
        size4 = Math.max(minSize, Math.min(size4, GOOD_SIZES[position]));
        let shown = text;
        if (host._svgTextWidth(shown, size4, bold) > maxW + 0.5) {
          while (shown.length > 1 && host._svgTextWidth(`${shown}…`, size4, bold) > maxW) shown = shown.slice(0, -1);
          shown = `${shown.trimEnd()}…`;
        }
        fitted = { text: shown, fontSize: size4 };
      }
      const size3 = fitted.fontSize;
      const cap = size3 * CAP;
      const v = opts.v || "mid";
      const base = r0(v === "base" ? y : v === "top" ? y + cap : y + cap / 2);
      const px = r0(x);
      const width = host._svgTextWidth(fitted.text, size3, bold);
      const left = anchor === "middle" ? px - width / 2 : anchor === "end" ? px - width : px;
      boxes.push({ name: fitted.text.slice(0, 24), x0: left, x1: left + width, y0: base - cap, y1: base, size: size3, group: opts.group || "" });
      // Recept sazby pro automatickou obnovu: backend (template_text.py) podle něj nové hodnotě zvolí
      // velikost, zkrácení i účaří stejně jako panel. Atributy data-* se nekreslí.
      const recipe = `data-run="${px},${y},${v},${fontSize},${minSize},${maxW}"`
        + (fitted.text !== text ? ` data-raw="${host._escape(text)}"` : "") + (opts.data || "");
      out.push(host._svgText(fitted.text, px, base - BASE_OFFSET * size3, size3, { bold, anchor, color, minSize: Math.min(minSize, size3) }).replace("<text ", `<text ${recipe} `));
      return { w: width, base, size: size3, left, right: left + width, top: base - cap };
    },
    // Velký údaj vepsaný do obdélníku: největší „dobrá“ velikost, při které se vejde na
    // šířku i výšku (číslice jsou 0,716 em vysoké). Rámeček je pro výšku verzálek.
    // align: start | middle | end; v: top | mid | bottom (svislé zarovnání v rámečku).
    hero(value, rect, opts = {}) {
      const text = String(value ?? "");
      if (!text) return { size: 0, w: 0, cap: 0, base: rect.y + rect.h, left: rect.x, right: rect.x };
      const bold = opts.bold !== false;
      const wanted = snapSize(rect.h / CAP + 0.5, -1);
      const size2 = c.fit(text, Math.min(wanted, opts.maxSize || 999), rect.w, bold, opts.minSize || 12);
      const cap = r0(size2 * CAP);
      const width = Math.min(rect.w, c.measure(text, size2, bold));
      const align = opts.align || "middle";
      const x = align === "start" ? rect.x : align === "end" ? rect.x + rect.w : rect.x + rect.w / 2;
      const v = opts.v || "mid";
      const top = v === "top" ? rect.y : v === "bottom" ? rect.y + rect.h - cap : rect.y + (rect.h - cap) / 2;
      const result = c.text(text, x, top, size2, { v: "top", anchor: align, color: opts.color, maxW: rect.w, minSize: opts.minSize || 12, bold });
      return { size: size2, w: width, cap, base: result.base, left: result.left, right: result.right, top: result.top };
    },
    // Číslo + jednotka na společné základní čáře; jednotka menší. Vrací šířku.
    // anchor: start | middle | end (podle celku).
    figure(number, unit, x, y, numberSize, opts = {}) {
      const anchor = opts.anchor || "start";
      const unitSize = unit ? (opts.unitSize || c.fs(Math.max(11, numberSize * 0.42 / k), 11)) : 0;
      const gap = unit ? (opts.gap ?? Math.max(2, r0(numberSize * 0.08))) : 0;
      const maxW = opts.maxW || 0;
      let n = numberSize;
      let u = unitSize;
      if (maxW) {
        for (let guard = 0; guard < 600; guard += 1) {
          const total = c.measure(number, n, true) + (unit ? gap + c.measure(unit, u, true) : 0);
          if (total <= maxW || n <= (opts.minSize || 12)) break;
          const index = GOOD_SIZES.indexOf(n);
          n = index > 0 ? GOOD_SIZES[index - 1] : n - 1;
          u = Math.min(u, snapSize(Math.max(11, n * 0.42), -1));
        }
      }
      const nW = c.measure(number, n, true);
      const uW = unit ? c.measure(unit, u, true) : 0;
      const total = nW + (unit ? gap + uW : 0);
      const left = anchor === "middle" ? x - total / 2 : anchor === "end" ? x - total : x;
      const v = opts.v || "mid";
      const cap = n * CAP;
      const base = r0(v === "base" ? y : v === "top" ? y + cap : y + cap / 2);
      // Celý údaj „číslo + jednotka“ pro automatickou obnovu: bez toho by backend k číslu připsal
      // jednotku podruhé, protože ta je samostatný text.
      const unitWanted = opts.unitSize || c.fs(Math.max(11, numberSize * 0.42 / k), 11);
      const gapWanted = opts.gap ?? Math.max(2, r0(numberSize * 0.08));
      const spec = [x, y, v, anchor, numberSize, unitWanted, gapWanted, maxW, opts.minSize || 12].join(",");
      c.text(number, left, base, n, { v: "base", color: opts.color, data: ` data-fig="${spec}" data-unit="${host._escape(unit || "")}" data-unit-color="${opts.unitColor || ink}"` });
      if (unit) c.text(unit, left + nW + gap, base, u, { v: "base", color: opts.unitColor || ink, data: ` data-figunit="1"` });
      return { w: total, size: n, base, cap: r0(cap), left, right: left + total, unitSize: u };
    },
    // Největší „dobrá“ velikost čísla, při které se číslo + jednotka vejde do maxW.
    fitFigure(number, unit, size2, maxW, minSize = 12) {
      let n = snapSize(size2, -1);
      for (let guard = 0; guard < 600 && n > minSize; guard += 1) {
        const u = snapSize(Math.max(11, n * 0.42), -1);
        const gap = unit ? Math.max(2, r0(n * 0.08)) : 0;
        const total = c.measure(number, n, true) + (unit ? gap + c.measure(unit, u, true) : 0);
        if (total <= maxW) break;
        const index = GOOD_SIZES.indexOf(n);
        n = index > 0 ? GOOD_SIZES[index - 1] : n - 1;
      }
      return Math.max(minSize, n);
    },
    // Víceřádkový text zarovnaný na střed bloku (vertikálně kolem y).
    paragraph(lines, x, y, fontSize, opts = {}) {
      const lineHeight = opts.lineHeight || r0(fontSize * 1.25);
      const top = y - (lines.length - 1) * lineHeight / 2;
      lines.forEach((line, index) => c.text(line, x, top + index * lineHeight, fontSize, opts));
    },

    // ---- tvary -----------------------------------------------------------
    rect(x, y, width, height, fill, opts = {}) {
      if (width <= 0 || height <= 0) return;
      const stroke = opts.stroke ? ` stroke="${opts.stroke}" stroke-width="${opts.sw || 1}"` : "";
      const rx = opts.rx ? ` rx="${f2(opts.rx)}"` : "";
      const crisp = opts.rx ? "" : ` shape-rendering="crispEdges"`;
      const inner = opts.stroke ? (opts.sw || 1) / 2 : 0;
      out.push(`<rect x="${f2(r0(x) + inner)}" y="${f2(r0(y) + inner)}" width="${f2(Math.max(0, r0(width) - inner * 2))}" height="${f2(Math.max(0, r0(height) - inner * 2))}"${rx} fill="${fill || "none"}"${stroke}${crisp}></rect>`);
    },
    frame(x, y, width, height, opts = {}) {
      c.rect(x, y, width, height, "none", { stroke: opts.color || fg, sw: opts.sw || c.stroke(), rx: opts.rx });
    },
    hline(x, y, width, color = fg, thickness = 1) {
      // Barevné displeje: tenký černý oddělovač jako bodová linka 1:1 (působí světleji, bez šedé).
      if (thickness === 1 && color === fg && !dark && (pal === "bwry" || pal === "color")) { c.dots(x, y, width, color, 2); return; }
      out.push(`<rect x="${r0(x)}" y="${r0(y)}" width="${r0(width)}" height="${thickness}" fill="${color}" shape-rendering="crispEdges"></rect>`);
    },
    vline(x, y, height, color = fg, thickness = 1) {
      if (thickness === 1 && color === fg && !dark && (pal === "bwry" || pal === "color")) {
        let d = "";
        for (let offset = 0; offset < height; offset += 2) d += `M${r0(x)} ${r0(y + offset)}h1v1h-1z`;
        out.push(`<path d="${d}" fill="${color}" shape-rendering="crispEdges"></path>`);
        return;
      }
      out.push(`<rect x="${r0(x)}" y="${r0(y)}" width="${thickness}" height="${r0(height)}" fill="${color}" shape-rendering="crispEdges"></rect>`);
    },
    circle(cx, cy, radius, fill, opts = {}) {
      const stroke = opts.stroke ? ` stroke="${opts.stroke}" stroke-width="${opts.sw || 1}"` : "";
      out.push(`<circle cx="${f2(cx)}" cy="${f2(cy)}" r="${f2(radius)}" fill="${fill || "none"}"${stroke}></circle>`);
    },
    path(d, fill, opts = {}) {
      const stroke = opts.stroke ? ` stroke="${opts.stroke}" stroke-width="${f2(opts.sw || 1)}" stroke-linecap="${opts.cap || "round"}" stroke-linejoin="${opts.join || "round"}"` : "";
      out.push(`<path d="${d}" fill="${fill || "none"}"${stroke}></path>`);
    },
    line(x1, y1, x2, y2, color = fg, thickness = 1, cap = "round") {
      out.push(`<line x1="${f2(x1)}" y1="${f2(y1)}" x2="${f2(x2)}" y2="${f2(y2)}" stroke="${color}" stroke-width="${f2(thickness)}" stroke-linecap="${cap}"></line>`);
    },
    // Přerušovaná vodorovná linka (rastr bodů 1 px) - tenký oddělovač bez šedé.
    dots(x, y, width, color = fg, step = 4) {
      let d = "";
      for (let offset = 0; offset < width; offset += step) d += `M${r0(x + offset)} ${r0(y)}h1v1h-1z`;
      out.push(`<path d="${d}" fill="${color}" shape-rendering="crispEdges"></path>`);
    },

    // ---- „šedé“ plochy rastrem ---------------------------------------------
    // level: "light" (25 %), "mid" (50 %, šachovnice), "dark" (75 %), "hatch" (šrafa).
    // Rastr se kreslí po celých pixelech, takže po kvantizaci zůstane přesný.
    shade(level = "mid", color = fg, paper = bg) {
      const id = `v2s-${level}-${color.slice(1)}-${paper.slice(1)}`;
      if (!defs.has(id)) {
        const cell = (x, y) => `<rect x="${x}" y="${y}" width="1" height="1" fill="${color}"></rect>`;
        let tile = "";
        let size2 = 2;
        if (level === "light") tile = cell(0, 0);
        else if (level === "mid") tile = cell(0, 0) + cell(1, 1);
        else if (level === "dark") tile = cell(0, 0) + cell(1, 1) + cell(1, 0);
        else { size2 = 4; tile = cell(0, 3) + cell(1, 2) + cell(2, 1) + cell(3, 0); }
        defs.set(id, `<pattern id="${id}" patternUnits="userSpaceOnUse" width="${size2}" height="${size2}" shape-rendering="crispEdges"><rect width="${size2}" height="${size2}" fill="${paper}"></rect>${tile}</pattern>`);
      }
      return `url(#${id})`;
    },

    // ---- ikony -----------------------------------------------------------
    // Ikony MDI mají tah 2/24 velikosti: na velikostech 16, 24, 32, 48, 64 ... vychází
    // tah na (téměř) celé pixely, proto se velikost vždy zaokrouhlí na takovou řadu.
    iconSize(wanted) {
      const sizes = [12, 16, 20, 24, 32, 40, 48, 64, 72, 96, 128, 160, 192];
      let best = sizes[0];
      for (const candidate of sizes) if (Math.abs(candidate - wanted) < Math.abs(best - wanted)) best = candidate;
      return best;
    },
    // Ikona; bez barvy (nebo s výchozí barvou písma) se na barevných displejích vybarví podle významu.
    tint(name, size2) {
      if (dark || !(pal === "bwry" || pal === "color")) return ink;
      const tone = iconTone(name);
      if (!tone) return ink;
      if (tone === "yellow") return size2 >= 32 && pal === "color" ? INK.yellow : (pal === "bwry" ? INK.red : INK.red);
      if (tone === "red") return INK.red;
      if (pal !== "color") return ink;
      return tone === "green" ? INK.green : INK.blue;
    },
    icon(name, cx, cy, iconSize, colorWanted) {
      const size2 = c.iconSize(iconSize);
      const color = colorWanted === undefined || colorWanted === ink ? c.tint(name, size2) : colorWanted;
      const x = r0(cx - size2 / 2) + size2 / 2;
      const y = r0(cy - size2 / 2) + size2 / 2;
      const markup = host._svgIcon(name, x, y, size2, color);
      // Barevné displeje (BWRY, 6/7 barev): plastický stínovaný styl (icons-glyph.js: ruční kresby + generátor).
      const styled = markup ? drawStyledIcon(c, host, name, x, y, size2, color) : null;
      if (styled) {
        out.push(styled);
        boxes.push({ name: `icon:${name}`, x0: x - size2 / 2, x1: x + size2 / 2, y0: y - size2 / 2, y1: y + size2 / 2, size: size2, group: "icon", icon: true });
        return size2;
      }
      if (markup) out.push(markup); else problems.push(`ikona ${name} není načtená`);
      boxes.push({ name: `icon:${name}`, x0: x - size2 / 2, x1: x + size2 / 2, y0: y - size2 / 2, y1: y + size2 / 2, size: size2, group: "icon", icon: true });
      return size2;
    },
    // Ikona v plné ploše (kruh) s odlišenou barvou symbolu.
    badge(name, cx, cy, diameter, fill, glyph) {
      c.circle(cx, cy, diameter / 2, fill, fill === bg ? { stroke: fg, sw: c.stroke() } : {});
      c.icon(name, cx, cy, diameter * 0.6, glyph || onFill(fill));
    },
    // Čtvercová dlaždice s ikonou (plná plocha, ikona v barvě papíru).
    tile(name, x, y, side, fill = fg, glyph) {
      if (!dark && (pal === "bwry" || pal === "color") && fill !== bg && side >= 24) {
        // Dlaždice jako plastická karta: stín vpravo dole (šachovnice), tenký tmavý obrys, světlý odlesk nahoře.
        const depth = 2;
        const sid = c.shade("mid", INK.black, INK.white);
        out.push(`<rect x="${r0(x) + depth}" y="${r0(y) + depth}" width="${r0(side)}" height="${r0(side)}" fill="${sid}" shape-rendering="crispEdges"></rect>`);
        c.rect(x, y, side, side, INK.black);
        c.rect(x + 1, y + 1, side - 2, side - 2, fill);
        c.rect(x + 3, y + 2, Math.max(2, r0(side * 0.3)), 1, INK.white);
        c.icon(name, x + side / 2, y + side / 2, side * 0.62, glyph || onFill(fill));
        return;
      }
      c.rect(x, y, side, side, fill);
      c.icon(name, x + side / 2, y + side / 2, side * 0.62, glyph || onFill(fill));
    },

    // Barevná stuha u levého okraje (jen BWRY a 6/7 barev, jen na světlém pozadí). Leží ve vnitřním
    // okraji plochy (mřížka), obsah šablon se proto neposouvá. `id` = id šablony v katalogu.
    ribbon(id) {
      if (dark || !(pal === "bwry" || pal === "color")) return;
      const [first, second] = RIBBON_TONES[id] || ["red", "yellow"];
      const available = pal === "color" ? ["red", "yellow", "green", "blue"] : ["red", "yellow"];
      const fallback = { blue: "red", green: "yellow", red: "red", yellow: "yellow" };
      const pick = (tone, other) => (available.includes(tone) ? tone : (available.includes(fallback[tone]) ? fallback[tone] : available[0]));
      const main = pick(first);
      let accent = pick(second);
      if (accent === main) accent = available.find((tone) => tone !== main) || main;
      const width = Math.max(4, Math.min(20, r0(c.grid() * 0.5)));
      const split = r0(h * 0.72);
      c.rect(0, 0, width, split, INK[main]);
      c.rect(0, split, width, h - split, INK[accent]);
    },

    // ---- hotové součástky --------------------------------------------------
    // Malý popisek VELKÝMI písmeny s volitelnou ikonou vlevo. Vrací šířku.
    caption(text, x, y, opts = {}) {
      const fontSize = opts.size || c.fs(10);
      const upper = String(text).toLocaleUpperCase("cs");
      let left = x;
      if (opts.icon) {
        const iconPx = c.iconSize(opts.iconSize || Math.max(16, fontSize * 1.5));
        c.icon(opts.icon, left + iconPx / 2, y, iconPx, opts.iconColor || ink);
        left += iconPx + Math.max(4, r0(fontSize * 0.4));
      }
      const maxW = (opts.maxW || w) - (left - x);
      const r = c.text(upper, left, y, fontSize, { color: opts.color || ink, maxW, anchor: "start", group: opts.group, v: opts.v });
      return left - x + r.w;
    },
    // Štítek (chip) s textem uvnitř; fill: barva plochy. Vrací obdélník.
    chip(text, x, y, height, fill, opts = {}) {
      const fontSize = opts.size || c.fs(Math.max(10, height * 0.5 / k));
      const padX = Math.max(4, r0(height * 0.4));
      const iconPx = opts.icon ? c.iconSize(height * 0.66) : 0;
      const iconGap = opts.icon ? Math.max(3, r0(height * 0.16)) : 0;
      const maxText = (opts.maxW || w) - padX * 2 - iconPx - iconGap;
      const upper = opts.upper === false ? String(text) : String(text).toLocaleUpperCase("cs");
      const fitted = host._svgReadableText(upper, fontSize, maxText, true, MIN_TEXT);
      const textW = c.measure(fitted.text, fitted.fontSize, true);
      const total = r0(padX * 2 + iconPx + iconGap + textW);
      const left = opts.align === "end" ? x - total : opts.align === "middle" ? r0(x - total / 2) : x;
      const inkColor = opts.color || onFill(fill);
      c.rect(left, y, total, height, fill, { stroke: fill === bg ? fg : (fill === INK.yellow ? INK.black : null), sw: 1 });
      let cursor = left + padX;
      if (opts.icon) { c.icon(opts.icon, cursor + iconPx / 2, y + height / 2, iconPx, inkColor); cursor += iconPx + iconGap; }
      c.text(fitted.text, cursor, y + height / 2, fitted.fontSize, { color: inkColor });
      return { x: left, y, w: total, h: height };
    },
    // Zástupné zobrazení chybějící hodnoty: pomlčka místo čísla.
    dash(x, y, fontSize, opts = {}) { return c.text("–", x, y, fontSize, { anchor: opts.anchor || "start", v: opts.v || "mid", color: opts.color }); },

    // ---- živé bloky (automatické obnovování) ------------------------------
    // Vloží do šablony hotový blok panelu (strip, bars, datebox, board, checklist, dial,
    // ring, meters, spark) i s označením `group`, podle kterého ho při automatickém
    // obnovení znovu vykreslí backend. Blok je jednoduše vykreslen do obdélníku;
    // jeho vzhled je daný panelem (a jeho zrcadlem v Pythonu), ne touto šablonou.
    live(group, rect, row, opts = {}) {
      if (rect.w <= 0 || rect.h <= 0) return;
      const box = { x: r0(rect.x), y: r0(rect.y), w: r0(rect.w), h: r0(rect.h) };
      const stock = { ...row, compact: row.compact ?? opts.compact ?? false };
      let markup = "";
      try { markup = host._renderTemplateBlock(stock, { ...box, fullX: box.x, fullW: box.w }); } catch (error) { problems.push(`živý blok ${group}: ${error?.message || error}`); }
      if (opts.plate) c.rect(box.x, box.y, box.w, box.h, INK.white);
      out.push(group ? `<g data-template-block="${group}">${markup}</g>` : markup);
      if (group) c.live[group] = { box, row: stock };
    },

    // Vlastní kresba uvnitř živé skupiny: panel ji při ručním odeslání vykreslí podle
    // šablony (fn), automatické obnovení pak oblast obdélníku znovu nakreslí podle `row`
    // (stejně jako u hotových bloků) s čerstvými daty. Vzhled po obnovení určuje backend.
    group(group, rect, row, fn) {
      const box = { x: r0(rect.x), y: r0(rect.y), w: r0(rect.w), h: r0(rect.h) };
      out.push(`<g data-template-block="${group}">`);
      fn(box);
      out.push("</g>");
      c.live[group] = { box, row: { ...row, compact: row.compact ?? false } };
    },

    // Živý blok kreslený widgetem (stejný interpret v panelu i v backendu). Když widgety nejsou
    // k dispozici (backend před restartem, příliš malá plocha), nakreslí se dosavadní blok panelu.
    // opts.min = [šířka, výška]: na menší ploše zůstane dosavadní blok (je čitelnější).
    widgetBlock(group, rect, row, item, opts = {}) {
      if (rect.w <= 0 || rect.h <= 0) return;
      const box = { x: r0(rect.x), y: r0(rect.y), w: r0(rect.w), h: r0(rect.h) };
      let markup = "";
      const small = opts.min && (box.w < opts.min[0] || box.h < opts.min[1]);
      try { markup = item && !small ? host._templateWidgetMarkup?.(item, box, orangeOk ? "coloro" : pal) || "" : ""; } catch (error) { problems.push(`widget ${group}: ${error?.message || error}`); }
      if (!markup) { c.live(group, rect, row, opts); return; }
      out.push(`<g data-template-block="${group}">${markup}</g>`);
      c.live[group] = { box, row: { ...row, compact: row.compact ?? false, widget: item } };
    },

    // ---- piktogramy počasí -------------------------------------------------
    // Sada z veřejné verze (kresba Home Assistantu, viz weather-icons.js). `key`:
    // sunny, night, nightPartly, partly, cloudy, overcast, rainy, pouring, snowy, sleet, storm, stormRain, fog, windy, hail.
    weather(key, cx, cy, glyphSize, opts = {}) { drawWeatherIcon(c, key, cx, cy, glyphSize, opts); return weatherIconSize(glyphSize); },
    // Piktogram aktuálního počasí jako živý blok: automatická obnova ho překreslí podle stavu entity.
    weatherLive(group, key, cx, cy, glyphSize) {
      out.push(`<g data-template-block="${group}">`);
      const size = c.weather(key, cx, cy, glyphSize);
      out.push("</g>");
      c.live[group] = { box: { x: r0(cx - size / 2), y: r0(cy - size / 2), w: size, h: size }, row: { weatherIcon: true } };
      return size;
    },

    audit() { return audit(c); },
    markup() {
      return `${defs.size ? `<defs>${[...defs.values()].join("")}</defs>` : ""}${out.join("")}`;
    },
  };

  function onFill(fill) {
    if (fill === INK.yellow || fill === INK.white) return INK.black;
    if (fill === bg) return ink;
    return INK.white;
  }
  c.onFill = onFill;
  return c;
}

// Mapování názvu ikony počasí z Home Assistantu (weather-*) na klíč piktogramu.
export function weatherKey(name) {
  const value = String(name || "");
  if (/lightning-rainy/.test(value)) return "stormRain";
  if (/lightning/.test(value)) return "storm";
  if (/exceptional|overcast/.test(value)) return "overcast";
  if (/snowy-rainy/.test(value)) return "sleet";
  if (/hail/.test(value)) return "hail";
  if (/snowy/.test(value)) return "snowy";
  if (/pouring/.test(value)) return "pouring";
  if (/rainy/.test(value)) return "rainy";
  if (/fog/.test(value)) return "fog";
  if (/windy/.test(value)) return "windy";
  if (/night-partly|partly.*night/.test(value)) return "nightPartly";
  if (/night/.test(value)) return "night";
  if (/partly/.test(value)) return "partly";
  if (/cloudy/.test(value)) return "cloudy";
  if (/sunny/.test(value)) return "sunny";
  return "partly";
}

// ---------------------------------------------------------------------------
// Kontrola kvality: text mimo plochu, překryv textů navzájem a ikon s texty.
function audit(c) {
  const issues = [...c.problems];
  const items = c.boxes;
  items.forEach((box) => {
    if (box.x0 < -0.5 || box.x1 > c.w + 0.5 || box.y0 < -0.5 || box.y1 > c.h + 0.5) {
      issues.push(`mimo plochu: "${box.name}" (${Math.round(box.x0)}..${Math.round(box.x1)}, ${Math.round(box.y0)}..${Math.round(box.y1)})`);
    }
    if (!box.icon && box.size < MIN_TEXT - 0.01) issues.push(`malé písmo ${box.size.toFixed(1)}: "${box.name}"`);
  });
  for (let a = 0; a < items.length; a += 1) {
    for (let b = a + 1; b < items.length; b += 1) {
      const p = items[a];
      const q = items[b];
      if (p.group && p.group === q.group && p.group !== "icon") continue;
      const overlapX = Math.min(p.x1, q.x1) - Math.max(p.x0, q.x0);
      const overlapY = Math.min(p.y1, q.y1) - Math.max(p.y0, q.y0);
      if (overlapX > 1.5 && overlapY > 1.5) issues.push(`překryv: "${p.name}" x "${q.name}"`);
    }
  }
  return issues;
}
