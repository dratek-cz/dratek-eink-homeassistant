// Palety displejů v panelu: jediné místo, kde jsou barvy inkoustů a kvantizér pro
// šesti/sedmibarevné displeje. Zrcadlí palettes.py + quantize_to_palette (render.py);
// pravidla jsou čistě kanálové testy, aby prohlížeč i Python klasifikovaly pixel stejně.
//
// "master" = přesné RGB, které kvantizér vydává a packery klasifikují (sytá, aby práh
// fungoval). "tone" = jak pigment vypadá na skutečném eInk panelu (tlumený; jen pro
// vzorníky a legendy, nikdy do pixelů).

export const INKS = {
  black: { master: [0, 0, 0], tone: "#1a1a1a", label: "Černá" },
  white: { master: [255, 255, 255], tone: "#e6e6de", label: "Bílá" },
  red: { master: [220, 20, 12], tone: "#b3262b", label: "Červená" },
  yellow: { master: [244, 196, 0], tone: "#e3bd1c", label: "Žlutá" },
  green: { master: [26, 143, 60], tone: "#2f6f4a", label: "Zelená" },
  blue: { master: [28, 79, 160], tone: "#2a4f9a", label: "Modrá" },
  orange: { master: [240, 120, 0], tone: "#c8642a", label: "Oranžová" },
};

export const PALETTES = {
  bw: ["black", "white"],
  bwr: ["black", "white", "red"],
  bwry: ["black", "white", "red", "yellow"],
  bwrgby: ["black", "white", "red", "yellow", "green", "blue"],
  bwrgbyo: ["black", "white", "red", "yellow", "green", "blue", "orange"],
};

export const isExtendedPalette = (key) => key === "bwrgby" || key === "bwrgbyo";

// Klíč rozšířené palety, kterou backend hlásí jako odesílatelnou (palette_send);
// jinak null a platí dosavadní chování. Starý backend pole nemá -> null.
export function extendedPaletteOf(device) {
  const key = String(device?.palette_send || "");
  return isExtendedPalette(key) ? key : null;
}

const EXT_CHROMA_MIN = 40;
const EXT_MAIN_MIN = 100;
const EXT_LUMA_MAX = 185;

// Pixel -> master RGB pro rozšířenou paletu. Pořadí: žlutá, oranžová, zelená, modrá,
// pak staré pravidlo černá/bílá/červená (viz _quantizeEinkPixel a bwr_masks).
export function quantizeExtendedPixel(red, green, blue, key) {
  if (red >= 161 && green >= 128 && blue < 96) return INKS.yellow.master;
  const luminance = (red * 38 + green * 75 + blue * 15) >> 7;
  if (key === "bwrgbyo" && red >= 200 && green >= 64 && green < 128 && blue < 80 && red - green >= 90) return INKS.orange.master;
  if (luminance < EXT_LUMA_MAX) {
    if (green >= EXT_MAIN_MIN && green - Math.max(red, blue) >= EXT_CHROMA_MIN) return INKS.green.master;
    if (blue >= EXT_MAIN_MIN && blue - Math.max(red, green) >= EXT_CHROMA_MIN) return INKS.blue.master;
  }
  if (red >= 200 && red - Math.max(green, blue) >= 90 && luminance < 185) return INKS.red.master;
  if (luminance >= 161) return INKS.white.master;
  return red >= 161 ? INKS.red.master : INKS.black.master;
}

// Seznam [klíč, popisek] pro výběr barev a pruh palety.
export function paletteColorList(key) {
  return (PALETTES[key] || PALETTES.bwr).map((name) => [name, INKS[name].label]);
}
