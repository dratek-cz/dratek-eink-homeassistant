// Nová kolekce: "Štítek místnosti" - velký název a ikona; světlý nebo tmavý.
import { inset, cols, isBlank, capOf, GOOD_SIZES } from "./kit.js";

export const template = {
  catalog: {
    id: "v2_label",
    number: "25",
    category: "shop",
    title: "Štítek a cedule",
    keywords: ["štítek", "cedule", "místnost", "název", "ikona", "dveře", "popisek", "oddělení"],
    manualValues: true,
    manualOnly: true,
    options: [["dark", "Tmavý styl", "Bílý nápis na černé ploše. Vypnutím dostanete černý nápis na bílém papíru.", true]],
    variables: [
      ["shape-outline", "Ikona", "icon"],
      ["format-text", "Název"],
      ["format-text", "Podnadpis"],
      ["palette", "Barva plochy ikony", "plate"],
    ],
  },
  prepared: true,
  setup: {
    summary: "Čistá cedule (štítek místnosti, oddělení, polička): velký název, ikona na barevné ploše a volitelný podnadpis (například Pokoj Anny, patro 2). Nepotřebuje žádnou entitu.",
    integrations: [],
    steps: [
      "U pole Ikona vyberte symbol z knihovny nebo napište název MDI ikony.",
      "Do pole Název napište jméno místnosti, do Podnadpisu cokoli doplňujícího (nebo nechte prázdné).",
      "U Barva plochy ikony vyberte barvu plošky pod ikonou. Žlutá se na třibarevném displeji vykreslí červeně, na dvoubarevném černě.",
    ],
    note: "Dlouhý název se zalomí na více řádků a teprve potom zmenší; nikdy se neořízne. Barva plochy se přizpůsobí paletě displeje (BW = černá).",
  },
  design: ({ v, option }) => [{
    v2: {
      id: "v2_label",
      icons: [v(0, "sofa-outline"), "sofa-outline"],
      data: {
        dark: option("dark"),
        icon: v(0, "sofa-outline"),
        title: v(1, "Obývací pokoj"),
        subtitle: v(2, "přízemí"),
        plate: String(v(3, "red") || "red").toLowerCase(),
      },
    },
    h: 1,
    pixelPerfect: true,
  }],
};

export function draw(c, d) {
  const g = c.grid();
  const area = inset({ x: 0, y: 0, w: c.w, h: c.h }, g);
  const title = isBlank(d.title) ? "" : String(d.title);
  const subtitle = isBlank(d.subtitle) ? "" : String(d.subtitle);
  const icon = isBlank(d.icon) ? "shape-outline" : String(d.icon);
  const plate = { red: c.hot, yellow: c.sun, black: c.fg }[String(d.plate || "red")] || c.hot;
  const wide = c.shape === "wide" || c.shape === "land";

  const side = wide ? Math.min(area.h, Math.round(area.w * 0.4)) : Math.min(area.w, Math.round(area.h * 0.44));
  const plateRect = { x: area.x, y: area.y, w: side, h: side };
  c.tile(icon, plateRect.x, plateRect.y, side, plate === c.bg ? c.fg : plate, plate === c.INK.yellow ? c.INK.black : undefined);
  if (plate === c.INK.yellow) c.frame(plateRect.x, plateRect.y, side, side, { color: c.INK.black, sw: 1 });

  const text = wide
    ? { x: area.x + side + g * 1.5, y: area.y, w: area.w - side - g * 1.5, h: area.h }
    : { x: area.x, y: area.y + side + g, w: area.w, h: area.h - side - g };
  const subSize = c.fs(14);
  const subH = subtitle ? capOf(subSize) + g : 0;
  const room = text.h - subH - (subtitle ? 0 : 0);
  // název: největší dobré písmo, které se v ≤3 řádcích vejde na šířku i výšku
  let size = GOOD_SIZES.filter((v) => v <= Math.max(14, room / 0.716)).pop() || 14;
  let lines = [];
  for (let guard = 0; guard < 800; guard += 1) {
    lines = c.wrap(title, size, text.w, 3);
    const lh = capOf(size) + Math.round(size * 0.32);
    const need = capOf(size) + (lines.length - 1) * lh + Math.round(size * 0.2);
    const widest = Math.max(0, ...lines.map((line) => c.measure(line, size, true)));
    if ((need <= room && widest <= text.w) || size <= 14) break;
    const index = GOOD_SIZES.indexOf(size);
    size = index > 0 ? GOOD_SIZES[index - 1] : size - 1;
  }
  const lh = capOf(size) + Math.round(size * 0.32);
  const block = capOf(size) + (lines.length - 1) * lh + Math.round(size * 0.2) + subH;
  const top = text.y + Math.max(0, Math.round((text.h - block) / (wide ? 2 : 3)));
  lines.forEach((line, index) => c.text(line, text.x, top + index * lh, size, { v: "top", maxW: text.w }));
  if (subtitle) c.text(subtitle, text.x, top + capOf(size) + (lines.length - 1) * lh + g, subSize, { v: "top", maxW: text.w, color: c.hotText === c.ink ? c.ink : c.ink });
}
