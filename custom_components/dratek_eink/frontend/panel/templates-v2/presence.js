// Everything about the "Kdo je doma" (Presence) display template.
import { inset, cols, rows, isBlank, capOf, snapSize } from "./kit.js";
import { header, factRows } from "./parts.js";

export const template = {
  catalog: {
    id: "presence",
    number: "15",
    category: "home",
    title: "Kdo je doma",
    keywords: ["kdo je doma", "osoby", "přítomnost", "domácnost", "rodina"],
    options: [[
      "dark",
      "Tmavý styl",
      "Bílé písmo na černém pozadí. Vhodné pro displeje, které jsou vidět zdálky nebo v šeru.",
      false,
    ]],
    variables: [
      ["account-group-outline", "Osoby"],
      ["home-account", "Přítomnost"],
      ["school-outline", "Stav osoby"],
      ["clock-outline", "Aktualizace"],
    ],
  },
  prepared: true,
  setup: {
    summary: "Domácí nástěnka osob v řádcích: jméno, aktuální přítomnost a rychle čitelný stav.",
    integrations: [
      { name: "Osoby", domain: "person", core: true, why: "Nastavení → Lidé. Každý člen domácnosti je entita person.*." },
      { name: "Home Assistant Companion", domain: "device_tracker", core: true, why: "Mobilní aplikace hlásí polohu, ze které se přítomnost odvodí - bez ní zůstane osoba trvale „Pryč“, i když je doma." },
    ],
    steps: [
      "V Nastavení → Lidé založte členy domácnosti.",
      "Propojte je se sledovacím zařízením z mobilní aplikace (Nastavení → Aplikace → nainstalovat Home Assistant Companion na telefon).",
      "V Nastavit přiřaďte Osoby ke konkrétní osobě (jméno) a Přítomnost ke stejné osobě (stav Doma/Pryč) - stavy se zobrazí česky.",
    ],
    note: "Šablona má tři řádky, ale plně dynamický je první (Osoby + Přítomnost). Jana a Eliška jsou ukázkové texty; u Elišky lze napojit Stav osoby. Pro více živých osob použijte vlastní šablonu v eInk Studiu.",
  },
  design: ({ v, option, bound }) => [{
    v2: {
      id: "presence",
      icons: ["account-group-outline", "home-account", "school-outline", "clock-outline", "account"],
      data: {
        dark: option("dark"),
        name: v(0, "Petr"),
        state: v(1, "Doma"),
        other: v(2, "Ve škole"),
        updated: v(3, "12:45"),
        bound: [bound(0), bound(1), bound(2), bound(3)],
      },
    },
    h: 1,
    pixelPerfect: true,
  }],
};

// Lidé v domácnosti jako dlaždice: jméno a stav velkým písmem. Ukázka (bez napojení) má tři
// osoby; napojená šablona ukazuje jen to, co je napojené, žádné vymyšlené osoby.
export function draw(c, d) {
  const g = c.grid();
  const area = inset({ x: 0, y: 0, w: c.w, h: c.h }, g);
  const b = d.bound || [];
  const sample = !b.some(Boolean);
  const people = [];
  people.push({ name: isBlank(d.name) ? "–" : String(d.name), state: isBlank(d.state) ? "–" : String(d.state), icon: "home-account", accent: true });
  if (sample) people.push({ name: "Jana", state: "Doma", icon: "home-account" });
  if (sample || b[2]) people.push({ name: sample ? "Eliška" : "Další", state: isBlank(d.other) ? "–" : String(d.other), icon: "school-outline" });
  const label = c.fs(10);
  const head = capOf(label) + g;
  const showUpdated = !isBlank(d.updated) && c.size !== "xs";
  const [top, rest] = [{ x: area.x, y: area.y, w: area.w, h: capOf(label) }, { x: area.x, y: area.y + head + 4, w: area.w, h: area.h - head - 4 - (showUpdated ? capOf(label) + g : 0) }];
  header(c, { ...top, h: Math.max(capOf(label), 16) }, { icon: "account-group-outline", title: `Domácnost · ${people.length} ${people.length === 1 ? "osoba" : people.length < 5 ? "osoby" : "osob"}` });
  const wide = c.shape === "wide" || c.shape === "land";
  const cells = wide ? cols(rest, new Array(people.length).fill(1), g) : rows(rest, new Array(people.length).fill(1), g / 2);
  const size = Math.min(
    ...cells.map((cell, i) => c.fit(people[i].state, snapSize((cell.h * (wide ? 0.34 : 0.4)) / 0.716, -1), cell.w - (wide ? 0 : Math.min(48, cell.h * 0.7) + g * 1.5), true, 12)),
  );
  cells.forEach((cell, i) => {
    const person = people[i];
    if (i > 0) { if (wide) c.vline(cell.x - g / 2, cell.y, cell.h, c.fg, 1); else c.hline(cell.x, cell.y - g / 4, cell.w, c.fg, 1); }
    const ip = c.iconSize(wide ? Math.min(48, cell.h * 0.36) : Math.min(48, cell.h * 0.7));
    const nameSize = c.fs(14);
    if (wide) {
      const stack = ip + g / 2 + capOf(nameSize) + g / 2 + capOf(size);
      const y = cell.y + Math.max(0, Math.round((cell.h - stack) / 2));
      c.icon(person.icon, cell.x + ip / 2, y + ip / 2, ip, person.accent && c.pal !== "bw" ? c.hot : c.ink);
      c.text(person.name, cell.x, y + ip + g / 2, nameSize, { v: "top", maxW: cell.w - 4, minSize: 11 });
      c.text(person.state, cell.x, y + ip + g + capOf(nameSize) + capOf(size), size, { v: "base", maxW: cell.w - 4, color: person.accent ? c.hotText : c.ink, minSize: 12 });
    } else {
      c.icon(person.icon, cell.x + ip / 2, cell.y + cell.h / 2, ip, person.accent && c.pal !== "bw" ? c.hot : c.ink);
      const tx = cell.x + ip + g;
      const stack = capOf(nameSize) + g / 2 + capOf(size);
      const y = cell.y + Math.round((cell.h - stack) / 2);
      c.text(person.name, tx, y, nameSize, { v: "top", maxW: cell.x + cell.w - tx, minSize: 11 });
      c.text(person.state, tx, y + capOf(nameSize) + g / 2 + capOf(size), size, { v: "base", maxW: cell.x + cell.w - tx, color: person.accent ? c.hotText : c.ink, minSize: 12 });
    }
  });
  if (showUpdated) c.text(`Aktualizace ${d.updated}`, area.x + area.w, area.y + area.h, label, { v: "base", anchor: "end", maxW: area.w });
}
