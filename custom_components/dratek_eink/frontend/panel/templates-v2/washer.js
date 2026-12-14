// Everything about the "Pračka" (Washer) display template.
import { inset, cols, rows, isBlank, capOf, snapSize } from "./kit.js";
import { header, factRows } from "./parts.js";

export const template = {
  catalog: {
    id: "washer",
    number: "16",
    category: "home",
    title: "Pračka",
    keywords: ["pračka", "praní", "program", "zbývá", "prádlo", "myčka"],
    options: [[
      "dark",
      "Tmavý styl",
      "Bílé písmo na černém pozadí. Vhodné pro displeje, které jsou vidět zdálky nebo v šeru.",
      false,
    ]],
    variables: [
      ["washing-machine", "Program"],
      ["timer-outline", "Zbývající čas"],
      ["clock-check-outline", "Čas dokončení"],
    ],
  },
  prepared: true,
  setup: {
    summary: "Ovládací panel pračky s programem, dominantním zbývajícím časem a svislým přehledem cyklu.",
    integrations: [
      { name: "Home Connect", oneOf: "Zdroj stavu pračky", domain: "sensor", core: true, why: "Pro pračky a sušičky Bosch a Siemens. Dodá program, stav a zbývající čas přímo - nejjednodušší cesta, pokud vaše pračka Home Connect podporuje." },
      { name: "Senzor spotřeby + šablonový senzor", oneOf: "Zdroj stavu pračky", domain: "sensor", why: "U pračky bez chytrého připojení se běh pozná podle příkonu chytré zásuvky (typicky nad ~5 W = pere) - šablonový senzor v Home Assistantu z toho odvodí stav a odhadem i zbývající čas." },
    ],
    steps: [
      "Připojte pračku přes Home Connect, pokud to jde, nebo ji zapojte přes chytrou zásuvku sledující příkon.",
      "Bez Home Connect si vytvořte šablonový senzor, který z příkonu odvodí text programu (\"Pere\"/\"Hotovo\") a časovač na zbývající čas.",
      "V Nastavit přiřaďte Program a Zbývající čas; Čas dokončení lze nechat prázdný, pokud jej senzor nenabízí - šablona pak ukáže jen odhad podle zbývajícího času.",
    ],
    note: "Ikony Napouštění/Praní/Máchání/Odstřeďování/Hotovo pod nadpisem jsou pevná grafika téhle šablony - nesledují skutečnou fázi cyklu, tu nese jen textový Program a čas.",
  },
  design: ({ v, option }) => [{
    v2: {
      id: "washer",
      icons: ["washing-machine", "timer-outline", "clock-check-outline"],
      data: { dark: option("dark"), program: v(0, "Bavlna 60°"), remaining: v(1, "01:15"), finish: v(2, "14:30") },
    },
    h: 1,
    pixelPerfect: true,
  }],
};

// Pračka: zbývající čas velkým písmem, program a čas dokončení pod ním.
export function draw(c, d) {
  const g = c.grid();
  const area = inset({ x: 0, y: 0, w: c.w, h: c.h }, g);
  const label = c.fs(10);
  const headH = Math.max(capOf(label), c.iconSize(24));
  header(c, { x: area.x, y: area.y, w: area.w, h: headH }, { icon: "washing-machine", title: "Pračka", accent: true, right: isBlank(d.program) ? "" : String(d.program) });
  const body = { x: area.x, y: area.y + headH + g, w: area.w, h: area.h - headH - g };
  const wide = c.shape === "wide" || c.shape === "land";
  const finishH = !isBlank(d.finish) ? capOf(c.fs(14)) + g : 0;
  const hero = { x: body.x, y: body.y, w: body.w, h: body.h - finishH };
  const time = isBlank(d.remaining) ? "–" : String(d.remaining);
  const size = Math.min(snapSize(hero.h / 0.716, -1), c.fit(time, 999, hero.w, true, 14));
  c.text(time, body.x, hero.y + Math.round((hero.h + capOf(size)) / 2), size, { v: "base", maxW: hero.w, color: c.hotText, minSize: 14 });
  if (finishH) {
    const ip = c.iconSize(16);
    const fs2 = c.fs(14);
    c.icon("clock-check-outline", body.x + ip / 2, body.y + body.h - capOf(fs2) / 2, ip);
    c.text(`Hotovo v ${d.finish}`, body.x + ip + g / 2, body.y + body.h - capOf(fs2) / 2, fs2, { maxW: body.w - ip - g / 2 });
  }
}
