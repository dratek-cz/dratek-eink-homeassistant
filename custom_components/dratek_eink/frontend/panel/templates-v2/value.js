// Nová kolekce: "Jedna velká hodnota" - teploměr / vlhkoměr / cokoli jedním číslem.
import { inset, splitValue, isBlank, capOf, snapSize } from "./kit.js";

export const template = {
  catalog: {
    id: "v2_value",
    number: "26",
    category: "shop",
    title: "Jedna velká hodnota",
    keywords: ["teploměr", "vlhkoměr", "hodnota", "číslo", "senzor", "teplota", "vlhkost"],
    options: [["dark", "Tmavý styl", "Bílé písmo na černém pozadí.", false]],
    variables: [
      ["thermometer", "Teplota"],
      ["tag-text-outline", "Popisek"],
      ["shape-outline", "Ikona", "icon"],
    ],
  },
  prepared: true,
  setup: {
    summary: "Jedno číslo co největším písmem: teplota, vlhkost nebo libovolný senzor. Nahoře popisek s ikonou (Obývák, Venku, Sklep ...).",
    integrations: [
      { name: "Libovolný senzor", domain: "sensor", core: true, why: "Cokoli, co v Home Assistantu vytváří číselný sensor.* (teplota, vlhkost, výkon, tlak ...)." },
    ],
    steps: [
      "U údaje Teplota vyberte libovolný senzor, i když nejde o teplotu: jednotka se vezme ze senzoru.",
      "Do pole Popisek napište, co číslo znamená (třeba Obývák).",
      "U Ikona vyberte symbol z knihovny nebo napište název MDI ikony (thermometer, water-percent ...).",
    ],
    note: "Jednotka se bere ze senzoru. Šablona je záměrně jen jedno číslo: bez ukazatelů, které by se při automatickém obnovování nepřekreslily.",
  },
  design: ({ v, option }) => [{
    v2: {
      id: "v2_value",
      icons: [v(2, "thermometer"), "thermometer", "water-percent", "home-outline"],
      data: { dark: option("dark"), value: v(0, "21,5 °C"), label: v(1, "Obývák"), icon: v(2, "thermometer") },
    },
    h: 1,
    pixelPerfect: true,
  }],
};

export function draw(c, d) {
  const g = c.grid();
  const area = inset({ x: 0, y: 0, w: c.w, h: c.h }, g);
  const blank = isBlank(d.value);
  const { number, unit } = splitValue(blank ? "–" : d.value);
  const label = isBlank(d.label) ? "" : String(d.label);
  const icon = isBlank(d.icon) ? "thermometer" : String(d.icon);
  const tall = c.shape === "tall";

  // hlavička: ikona + popisek
  const labelSize = c.fs(tall ? 14 : 14);
  const ip = c.iconSize(c.size === "xs" ? 16 : 24);
  const head = Math.max(ip, capOf(labelSize));
  if (label || icon) {
    c.icon(icon, area.x + ip / 2, area.y + head / 2, ip);
    c.text(label.toLocaleUpperCase("cs"), area.x + ip + g / 2, area.y + head / 2, c.fs(10) >= 11 ? c.fs(10) : 11, { maxW: area.w - ip - g / 2 });
  }
  const body = { x: area.x, y: area.y + head + g, w: area.w, h: area.h - head - g };
  // hlavní údaj: největší možné písmo; číslo a jednotka na jedné základní čáře
  const size = Math.min(snapSize(body.h / 0.716, -1), c.fitFigure(number, blank ? "" : unit, 999, body.w, 14));
  const total = c.fitFigure(number, blank ? "" : unit, size, body.w, 14);
  const cap = capOf(total);
  const base = body.y + body.h - Math.round((body.h - cap) / 2) - Math.round(total * 0.07);
  c.figure(number, blank ? "" : unit, body.x, base, total, { v: "base", maxW: body.w, color: blank ? c.ink : c.hotText, unitColor: c.ink, unitSize: snapSize(Math.max(14, total * 0.34), -1) });
}
