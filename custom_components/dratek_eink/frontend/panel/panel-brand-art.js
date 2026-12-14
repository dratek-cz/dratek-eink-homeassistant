// Barevné varianty firemní šablony „Drátek“: čisté funkce nad pixely, bez DOM a bez stavu.
//
// Výstup má přesně rozlišení displeje a obsahuje jen „master“ barvy inkoustů (panel-palettes.js),
// takže ho kvantizér ani packer v Pythonu už nezmění: bez antialiasingu, bez šumu. Odstíny, které
// panel nemá (tyrkysová, oranžová), jsou pravidelný šachovnicový rastr uvnitř plochy s plným
// jednopixelovým obrysem. Malé nápisy se nerastrují, dostanou plnou barvu.
//
// Jedna kombinace sem nepatří: „Barevná“ na třibarevném (BWR) displeji kreslí dál původní cesta
// v panel-brand-logo.mixin.js, beze změny jediného pixelu.

import { INKS } from "./panel-palettes.js";

export const BRAND_VARIANTS = [
  ["color", "Barevná"],
  ["dark", "Na tmavém podkladu"],
  ["mono", "Černobílá"],
];

// Černobílý displej má jen jednu podobu, barevné mají na výběr.
export const brandVariantsFor = (palette) => (palette === "bw" ? ["mono"] : BRAND_VARIANTS.map(([id]) => id));

// Požadovaná varianta přeložená na to, co paleta skutečně umí.
export function resolveBrandVariant(palette, requested) {
  const available = brandVariantsFor(palette);
  return available.includes(requested) ? requested : available[0];
}

export const brandVariantLabel = (id) => (BRAND_VARIANTS.find(([key]) => key === id) || BRAND_VARIANTS[0])[1];

// Žlutý pruh dole: jen barevná a tmavá varianta na panelu se žlutým pigmentem.
export function brandBandHeight(palette, variant, height) {
  if (variant === "mono" || !["bwry", "bwrgby", "bwrgbyo"].includes(palette)) return 0;
  return Math.max(4, Math.round(height * 0.16));
}

// Od této výšky písmen (v pixelech displeje) má tah dost místa na obrys i rastr uvnitř.
export const BRAND_RASTER_MIN_CAP = 22;
// Výška verzálek nápisu DRÁTEK ve zdrojových obrázcích.
const SOURCE_CAP_HEIGHT = 114;

// Geometrie modulu ve čtvercovém logu (souřadnice zdrojového obrázku, meze včetně).
const SQUARE_SCREEN = { x: 190, y: 523, right: 888, bottom: 848 };

const CLASS_NONE = 0;
const CLASS_TEAL = 1;
const CLASS_ORANGE = 2;
const CLASS_RED = 3;
const CLASS_INK = 4;
const CLASS_COUNT = 5;

function classify(r, g, b) {
  if (g > r + 35 && b > r + 35) return CLASS_TEAL;
  // Červená tečka nad „i“ v nápisu Eink.
  if (r > 150 && g < 70 && b < 55) return CLASS_RED;
  if (r > 180 && r > g + 35 && g > b + 25) return CLASS_ORANGE;
  if (Math.max(r, g, b) < 95) return CLASS_INK;
  return CLASS_NONE;
}

// Plošné (box) zmenšení tříd barev: kolik z každého cílového pixelu která barva pokrývá.
// Vlastní výpočet místo drawImage, aby výsledek nezávisel na vyhlazování prohlížeče.
function coverage(source, region, place, width, height, screen) {
  const out = new Float32Array(width * height * CLASS_COUNT);
  const { scale, offsetX, offsetY } = place;
  for (let sy = region.y; sy < region.y + region.height; sy += 1) {
    const ty0 = offsetY + (sy - region.y) * scale;
    const ty1 = ty0 + scale;
    for (let sx = region.x; sx < region.x + region.width; sx += 1) {
      const o = (sy * source.width + sx) * 4;
      const alpha = source.data[o + 3] / 255;
      if (alpha < 0.02) continue;
      const kind = classify(source.data[o], source.data[o + 1], source.data[o + 2]);
      if (kind === CLASS_NONE) continue;
      // Černá patří jen do nápisu Eink na obrazovce modulu; stín modulu kolem se ignoruje.
      if (kind === CLASS_INK && screen && (sx < screen.x || sx > screen.right || sy < screen.y || sy > screen.bottom)) continue;
      const tx0 = offsetX + (sx - region.x) * scale;
      const tx1 = tx0 + scale;
      for (let ty = Math.max(0, Math.floor(ty0)); ty < Math.min(height, ty1); ty += 1) {
        const h = Math.min(ty1, ty + 1) - Math.max(ty0, ty);
        if (h <= 0) continue;
        for (let tx = Math.max(0, Math.floor(tx0)); tx < Math.min(width, tx1); tx += 1) {
          const w = Math.min(tx1, tx + 1) - Math.max(tx0, tx);
          if (w > 0) out[(ty * width + tx) * CLASS_COUNT + kind] += w * h * alpha;
        }
      }
    }
  }
  return out;
}

// Každý cílový pixel: buď pozadí (pokryto méně než z poloviny), nebo barva s největším podílem.
function classMap(cover, width, height) {
  const map = new Uint8Array(width * height);
  for (let index = 0; index < map.length; index += 1) {
    let total = 0;
    let best = CLASS_NONE;
    let bestValue = 0;
    for (let kind = 1; kind < CLASS_COUNT; kind += 1) {
      const value = cover[index * CLASS_COUNT + kind];
      total += value;
      if (value > bestValue) { bestValue = value; best = kind; }
    }
    if (total >= 0.5) map[index] = best;
  }
  return map;
}

// Čím se která část loga tiskne. `fill` je plná barva, nebo [obrys, rastrA, rastrB].
function brandInks(palette, variant, raster) {
  const BLACK = INKS.black.master;
  const WHITE = INKS.white.master;
  const RED = INKS.red.master;
  const mix = (edge, a, b, solid) => (raster ? { edge, a, b } : solid);
  if (variant === "mono") {
    return { background: WHITE, teal: BLACK, orange: BLACK, red: BLACK, ink: BLACK, frame: BLACK };
  }
  const dark = variant === "dark";
  const extended = palette === "bwrgby" || palette === "bwrgbyo";
  let orange = RED;
  if (palette === "bwrgbyo") orange = INKS.orange.master;
  else if (palette !== "bwr") orange = mix(RED, RED, INKS.yellow.master, RED);
  let teal = BLACK;
  if (extended) teal = mix(INKS.blue.master, INKS.blue.master, INKS.green.master, INKS.blue.master);
  return {
    background: dark ? BLACK : WHITE,
    teal: dark ? WHITE : teal,
    orange,
    red: RED,
    ink: BLACK,
    // Na tmavém podkladu je modul bílá karta, obrys nepotřebuje.
    frame: dark ? null : BLACK,
  };
}

const BAYER8 = [
  [0, 32, 8, 40, 2, 34, 10, 42], [48, 16, 56, 24, 50, 18, 58, 26],
  [12, 44, 4, 36, 14, 46, 6, 38], [60, 28, 52, 20, 62, 30, 54, 22],
  [3, 35, 11, 43, 1, 33, 9, 41], [51, 19, 59, 27, 49, 17, 57, 25],
  [15, 47, 7, 39, 13, 45, 5, 37], [63, 31, 55, 23, 61, 29, 53, 21],
];
// Světle šedá obrazovka modulu (RGB 210): pravidelný uspořádaný rastr černých bodů.
const SCREEN_TONE = 210 / 255;

function insideRounded(x, y, box, inset) {
  const l = box.left + inset;
  const t = box.top + inset;
  const r = box.right + 1 - inset;
  const b = box.bottom + 1 - inset;
  const corner = Math.max(0, box.radius - inset);
  const px = x + 0.5;
  const py = y + 0.5;
  if (px < l || px >= r || py < t || py >= b) return false;
  if (px >= l + corner && px < r - corner) return true;
  if (py >= t + corner && py < b - corner) return true;
  const cx = px < l + corner ? l + corner : r - corner;
  const cy = py < t + corner ? t + corner : b - corner;
  return (px - cx) ** 2 + (py - cy) ** 2 <= corner ** 2;
}

// source: ImageData celého zdrojového obrázku; crop: výřez nápisu (široká verze), null = celý
// čtverec s modulem; moduleRect(w, h): obrys modulu v cílových pixelech.
// Vrací Uint8ClampedArray (RGBA) o velikosti width × height.
export function renderBrandArt({ source, crop, width, height, palette, variant, moduleRect }) {
  const out = new Uint8ClampedArray(width * height * 4);
  const band = brandBandHeight(palette, variant, height);
  const artHeight = Math.max(1, height - band);
  const region = crop || { x: 0, y: 0, width: source.width, height: source.height };
  const scale = Math.min(width / region.width, artHeight / region.height);
  const place = {
    scale,
    offsetX: (width - region.width * scale) / 2,
    offsetY: (artHeight - region.height * scale) / 2,
  };
  const inks = brandInks(palette, variant, SOURCE_CAP_HEIGHT * scale >= BRAND_RASTER_MIN_CAP);
  const put = (x, y, color) => {
    const o = (y * width + x) * 4;
    out[o] = color[0];
    out[o + 1] = color[1];
    out[o + 2] = color[2];
    out[o + 3] = 255;
  };
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) put(x, y, y >= artHeight ? INKS.yellow.master : inks.background);
  }

  const map = classMap(coverage(source, region, place, width, artHeight, crop ? null : SQUARE_SCREEN), width, artHeight);
  const at = (x, y) => (x < 0 || y < 0 || x >= width || y >= artHeight ? CLASS_NONE : map[y * width + x]);

  if (!crop) {
    // Modul se kreslí geometricky (ostrý obrys, bílé tělo, rastrovaná obrazovka), z obrázku
    // se bere jen písmo.
    const box = moduleRect(width, artHeight);
    const screen = {
      left: Math.round(place.offsetX + SQUARE_SCREEN.x * scale),
      top: Math.round(place.offsetY + SQUARE_SCREEN.y * scale),
      right: Math.round(place.offsetX + (SQUARE_SCREEN.right + 1) * scale) - 1,
      bottom: Math.round(place.offsetY + (SQUARE_SCREEN.bottom + 1) * scale) - 1,
    };
    const nearInk = (x, y) => {
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          const kind = at(x + dx, y + dy);
          if (kind === CLASS_INK || kind === CLASS_RED) return true;
        }
      }
      return false;
    };
    for (let y = Math.max(0, box.top); y <= Math.min(artHeight - 1, box.bottom); y += 1) {
      for (let x = Math.max(0, box.left); x <= Math.min(width - 1, box.right); x += 1) {
        if (!insideRounded(x, y, box, 0)) continue;
        if (inks.frame && !insideRounded(x, y, box, 1)) { put(x, y, inks.frame); continue; }
        const onScreen = x >= screen.left && x <= screen.right && y >= screen.top && y <= screen.bottom;
        // Kolem písmen zůstává pixel bílé, aby se rastr nelepil na hrany.
        const dot = onScreen && SCREEN_TONE <= (BAYER8[y % 8][x % 8] + 0.5) / 64 && !nearInk(x, y);
        put(x, y, dot ? INKS.black.master : INKS.white.master);
      }
    }
  }

  const NAMES = [null, "teal", "orange", "red", "ink"];
  for (let y = 0; y < artHeight; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const kind = at(x, y);
      if (kind === CLASS_NONE) continue;
      const ink = inks[NAMES[kind]];
      if (Array.isArray(ink)) { put(x, y, ink); continue; }
      const edge = at(x - 1, y) !== kind || at(x + 1, y) !== kind || at(x, y - 1) !== kind || at(x, y + 1) !== kind;
      put(x, y, edge ? ink.edge : (x + y) % 2 ? ink.b : ink.a);
    }
  }
  return out;
}
