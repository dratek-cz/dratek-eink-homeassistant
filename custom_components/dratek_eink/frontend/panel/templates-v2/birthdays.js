// Everything about the "Narozeniny" (Birthdays) display template.
import { inset, cols, rows, isBlank, capOf, snapSize } from "./kit.js";
import { header, factRows } from "./parts.js";

export const template = {
  catalog: {
    id: "birthdays",
    number: "09",
    category: "time",
    title: "Narozeniny",
    keywords: ["narozeniny", "oslava", "svátek", "výročí", "dárek"],
    options: [[
      "dark",
      "Tmavý styl",
      "Bílé písmo na černém pozadí. Vhodné pro displeje, které jsou vidět zdálky nebo v šeru.",
      false,
    ]],
    // "Jméno z kalendáře", not just "Jméno": this slot's value comes from a
    // calendar event's title, not a person.* entity's name, and the auto-
    // binding classifier (_templateSlotKind) tells the two apart by whether
    // the label says "kalend" - see the setup note below for what that means
    // in practice.
    variables: [
      ["account", "Jméno z kalendáře"],
      ["numeric", "Věk"],
      ["calendar-star", "Další narozeniny"],
      ["gift-outline", "Připomínka"],
    ],
  },
  prepared: true,
  setup: {
    summary: "Narozeninová pozvánka s oslavencem, věkem a výraznou kartou dalšího jubilea.",
    integrations: [
      { name: "Místní kalendář", domain: "calendar", core: true, why: "Založte kalendář Narozeniny s celodenními opakovanými událostmi - jedna událost na osobu, název události je jméno." },
    ],
    steps: [
      "V Nastavení → Zařízení a služby přidejte Místní kalendář a pojmenujte ho třeba Narozeniny.",
      "Do kalendáře přidejte celodenní opakovanou událost pro každou osobu, kde název události je její jméno (např. „Lucie“).",
      "V Nastavit přiřaďte Jméno z kalendáře k této kalendářové entitě - šablona zobrazí název nejbližší dnešní/nadcházející události.",
    ],
    note: "Věk a Připomínka jsou volitelné doplňkové texty, ne odvozené z kalendáře - Věk se typicky zadává ručně (pomocníkem typu číslo) a mění se jednou za rok, Připomínka je pevný nebo ručně upravovaný text.",
  },
  design: ({ v, option }) => [{
    v2: {
      id: "birthdays",
      icons: ["cake-variant", "gift-outline", "calendar-star"],
      data: { dark: option("dark"), name: v(0, "Lucie"), age: v(1, "32 let"), next: v(2, "Tomáš"), note: v(3, "Popřát ráno") },
    },
    h: 1,
    pixelPerfect: true,
  }],
};

// Dnešní oslavenec velkým písmem (jméno z kalendáře), věk a další oslavenec jako řádky.
export function draw(c, d) {
  const g = c.grid();
  const area = inset({ x: 0, y: 0, w: c.w, h: c.h }, g);
  const label = c.fs(10);
  const headH = Math.max(capOf(label), c.iconSize(24));
  header(c, { x: area.x, y: area.y, w: area.w, h: headH }, { icon: "cake-variant", title: "Dnes slaví", accent: true });
  const noteH = !isBlank(d.note) && c.size !== "xs" ? capOf(label) + g : 0;
  const body = { x: area.x, y: area.y + headH + g, w: area.w, h: area.h - headH - g - noteH };
  const wide = c.shape === "wide" || c.shape === "land";
  const [main, side] = wide ? cols(body, [0.58, 0.42], g * 1.5) : rows(body, [0.55, 0.45], g);
  if (wide) c.vline(side.x - g * 0.75, body.y, body.h, c.fg, 1);
  const name = isBlank(d.name) ? "–" : String(d.name);
  const size = c.fit(name, snapSize(main.h / 0.716, -1), main.w, true, 14);
  c.text(name, main.x, main.y + Math.round((main.h + capOf(size)) / 2), size, { v: "base", maxW: main.w, color: c.hotText, minSize: 14 });
  factRows(c, side, [
    { icon: "cake-variant", label: "Věk", value: d.age, accent: true },
    { icon: "gift-outline", label: "Další", value: d.next },
  ]);
  if (noteH) c.text(`PŘIPOMÍNKA  ${d.note}`, area.x, area.y + area.h, label, { v: "base", maxW: area.w });
}
