// Svoz odpadu: nejbližší dva svozy (druh a za jak dlouho) a přehled dalších termínů.
// Jediná šablona svozu (nahrazuje „Odpady“ i „Svoz odpadu“).
import { inset, cols, rows, isBlank, capOf, snapSize } from "./kit.js";
import { helper } from "../templates/shared.js?v=transit-two-line-1";

const iconFor = (name) => {
  const text = String(name || "").toLowerCase();
  if (/papír|papir|karton/.test(text)) return "newspaper-variant-outline";
  if (/plast|nápoj|napoj/.test(text)) return "bottle-soda-outline";
  if (/bio|zahrad|tráv/.test(text)) return "leaf";
  if (/sklo/.test(text)) return "glass-fragile";
  if (/směs|smes|komun|zbyt/.test(text)) return "trash-can-outline";
  return "recycle";
};

export const template = {
  catalog: {
    id: "waste",
    number: "13",
    category: "home",
    title: "Svoz odpadu",
    keywords: ["odpad", "svoz", "popelnice", "plast", "papír", "bio", "sklo", "komunál"],
    options: [[
      "dark",
      "Tmavý styl",
      "Bílé písmo na černém pozadí.",
      false,
    ]],
    variables: [
      ["trash-can-outline", "První svoz"],
      ["recycle", "Druhý svoz"],
      ["calendar-clock", "Termíny svozu"],
      ["tag-text-outline", "Název nádoby A"],
      ["tag-text-outline", "Název nádoby B"],
    ],
  },
  prepared: true,
  setup: {
    summary: "Nejbližší dva svozy odpadu jako velké údaje (ikona nádoby, název, za jak dlouho), plus přehled dalších termínů - žádná celostátní integrace pro tohle neexistuje, řeší se buď obecní kalendář, nebo ruční termíny.",
    integrations: [
      {
        name: "Waste Collection Schedule",
        domain: "sensor",
        url: "https://github.com/mampfes/hacs_waste_collection_schedule",
        linkLabel: "GitHub a instalace",
        why: "Obecná HACS integrace s podporou desítek obcí a svozových firem (i českých) - po zadání adresy a druhu odpadu vytvoří senzory s datem nejbližšího svozu.",
      },
      helper("datum", "Pokud integrace pro vaši obec/firmu neexistuje, zadejte termíny svozu ručně - stačí je pak jednou za čas přepsat."),
    ],
    steps: [
      "Zkuste nejdřív Waste Collection Schedule - v konfiguraci vyberte poskytovatele podle své obce nebo svozové firmy.",
      "Pokud vaše obec podporovaná není, vytvořte v Nastavení → Zařízení a služby → Pomocníci dva pomocníky typu datum (První svoz, Druhý svoz) a vyplňte je ručně.",
      "V Nastavit přiřaďte První a Druhý svoz k senzorům nebo pomocníkům; Termíny svozu je volitelný přehledový text pro delší výhled.",
    ],
    note: "Název nádoby A / B napište ručně (třeba Plast, Papír, Bio); bez něj se použije Plast a Papír, ikona se vybírá podle názvu. První svoz je z definice nejbližší, proto je zvýrazněný. Integrace pro svoz odpadu je vždy vázaná na konkrétní obec nebo firmu - pokud „Nalezeno“ v tomto dialogu nesvítí, nejde o chybu šablony, ale o to, že žádná odpovídající entita zatím v Home Assistantu neexistuje.",
  },
  design: ({ v, option }) => [{
    v2: {
      id: "waste",
      icons: ["trash-can-outline", "recycle", "newspaper-variant-outline", "bottle-soda-outline", "leaf", "glass-fragile", "calendar-clock"],
      data: { dark: option("dark"), first: v(0, "ZÍTRA"), second: v(1, "za 7 dní"), dates: v(2, "út 24. 5."), nameA: v(3, "Plast"), nameB: v(4, "Papír") },
    },
    h: 1,
    pixelPerfect: true,
  }],
};

// Barva nádoby podle druhu odpadu (jen BWRY a 6 barev): plast žlutě, papír modře, bio a sklo zeleně,
// směsný černě. Název nádoby se nemění, takže barva po automatickém obnovení nezestárne.
function wasteFill(c, name) {
  if (!(c.pal === "bwry" || c.pal === "color")) return null;
  const text = String(name || "").toLocaleLowerCase("cs");
  const pick = (tone) => {
    if (c.pal === "color") return c.INK[tone];
    return { yellow: c.INK.yellow, blue: c.INK.red, green: c.INK.yellow, black: c.fg }[tone];
  };
  if (/plast|plech|kov|karton/.test(text)) return pick("yellow");
  if (/pap[ií]r|kart/.test(text)) return pick("blue");
  if (/bio|zelen|sklo|trav/.test(text)) return pick("green");
  if (/sm[ěe]s|komun|zbytk|popel/.test(text)) return pick("black");
  return null;
}

export function draw(c, d) {
  const g = c.grid();
  const area = inset({ x: 0, y: 0, w: c.w, h: c.h }, g);
  const label = c.fs(10);
  const foot = c.fs(11);
  const showDates = !isBlank(d.dates) && c.size !== "xs";
  const [main, footer] = showDates ? [{ ...area, h: area.h - capOf(foot) - g }, { x: area.x, y: area.y + area.h - capOf(foot), w: area.w, h: capOf(foot) }] : [area, null];
  const wide = c.shape === "wide" || c.shape === "land";
  const slots = [
    { name: isBlank(d.nameA) ? "Plast" : String(d.nameA), when: isBlank(d.first) ? "–" : String(d.first), accent: true },
    { name: isBlank(d.nameB) ? "Papír" : String(d.nameB), when: isBlank(d.second) ? "–" : String(d.second), accent: false },
  ];
  const cells = wide ? cols(main, [1, 1], g * 1.5) : rows(main, [1, 1], g);
  const heroSize = Math.min(
    // Barevná dlaždice nádoby (BWRY / 6 barev) je vyšší než běžná ikona; hlavní údaj s ní musí počítat,
    // jinak přeteče do zápatí s datem.
    ...cells.map((cell, i) => {
      const tile = wasteFill(c, slots[i].name) ? Math.round(c.iconSize(cell.h > 90 ? 32 : 24) * 1.6 / 4) * 4 : 0;
      return c.fit(slots[i].when, snapSize((cell.h - Math.max(24, cell.h * 0.3, tile) - g) / 0.716, -1), cell.w, true, 12);
    }),
  );
  cells.forEach((cell, index) => {
    const slot = slots[index];
    if (index > 0) { if (wide) c.vline(cell.x - g * 0.75, cell.y, cell.h, c.fg, 1); else c.hline(cell.x, cell.y - g / 2, cell.w, c.fg, 1); }
    const fill = wasteFill(c, slot.name);
    const ip0 = c.iconSize(cell.h > 90 ? 32 : 24);
    const ip = fill ? Math.round(ip0 * 1.6 / 4) * 4 : ip0;
    const head = Math.max(ip, capOf(label));
    const stack = head + g + capOf(heroSize);
    const top = cell.y + Math.max(0, Math.round((cell.h - stack) / 2));
    if (fill) c.tile(iconFor(slot.name), cell.x, top + (head - ip) / 2, ip, fill, c.onFill(fill));
    else c.icon(iconFor(slot.name), cell.x + ip / 2, top + head / 2, ip, slot.accent ? c.hot : c.ink);
    const nudge = fill ? 2 : 0;
    c.text(slot.name.toLocaleUpperCase("cs"), cell.x + ip + g / 2 + nudge, top + head / 2, label, { maxW: cell.w - ip - g / 2 - nudge });
    c.text(slot.when, cell.x, top + head + g + capOf(heroSize), heroSize, { v: "base", maxW: cell.w, color: slot.accent ? c.hotText : c.ink, minSize: 12 });
  });
  if (footer) {
    const ip = c.iconSize(16);
    c.icon("calendar-clock", footer.x + ip / 2, footer.y + footer.h / 2, ip);
    c.text(String(d.dates), footer.x + ip + g / 2, footer.y + footer.h / 2, foot, { maxW: footer.w - ip - g / 2 });
  }
}
