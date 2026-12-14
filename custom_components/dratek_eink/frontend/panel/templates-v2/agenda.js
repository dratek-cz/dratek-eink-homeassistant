// Kalendář: dnešní datum, svátek a seznam nejbližších událostí. Jediný kalendář v katalogu
// (nahrazuje „Kalendář“ i „Kalendář – dnešní události“). Každá událost je živý blok
// „event-N“, který při automatickém obnovování znovu načte backend.
import { inset, cols, rows, isBlank, capOf, snapSize, capital } from "./kit.js";

export const template = {
  catalog: {
    id: "calendar",
    number: "06",
    category: "time",
    title: "Kalendář",
    keywords: ["kalendář", "události", "agenda", "program", "schůzky", "svátek", "datum"],
    variables: [
      ["calendar", "Kalendář s událostmi"],
      ["calendar-outline", "Dnešní datum a den"],
      ["cake-variant-outline", "Dnes má svátek"],
    ],
  },
  prepared: true,
  setup: {
    summary: "Nahoře dnešní datum, den v týdnu a svátek, pod tím přehledný seznam nadcházejících událostí. Na velkých displejích se automaticky uspořádá do dvou sloupců až s 20 událostmi.",
    integrations: [
      { name: "Místní kalendář", oneOf: "Zdroj kalendáře", domain: "calendar", core: true, why: "Kalendář přímo v Home Assistantu, bez cloudu a bez účtu." },
      { name: "Google Calendar", oneOf: "Zdroj kalendáře", domain: "calendar", core: true, why: "Napojení na Google účet; události se načtou automaticky." },
      { name: "CalDAV", oneOf: "Zdroj kalendáře", domain: "calendar", core: true, why: "Pro Nextcloud, iCloud a další servery podporující CalDAV protokol." },
    ],
    steps: [
      "Přidejte kalendářovou integraci v Nastavení → Zařízení a služby.",
      "Přetáhněte šablonu na displej; kalendářová entita calendar.* se přiřadí automaticky.",
      "Dnešní den a datum se doplňují automaticky ze systému.",
      "U údaje „Dnes má svátek“ v Nastavit vyberte entitu poskytující jmeniny (nebo nechte výchozí).",
    ],
    note: "Události se čtou službou calendar.get_events na 21 dní dopředu. Aktuální/nejbližší událost je vždy vizuálně zvýrazněna červeným záhlavím data.",
  },
  design: ({ v, event, bound }) => {
    const now = new Date();
    const weekday = new Intl.DateTimeFormat("cs-CZ", { weekday: "long" }).format(now);
    return [{
      v2: {
        id: "calendar",
        icons: ["cake-variant-outline", "calendar-outline"],
        data: {
          weekday: capital(weekday),
          date: v(1, `${now.getDate()}. ${new Intl.DateTimeFormat("cs-CZ", { month: "long", day: undefined }).format(now)}`),
          name: v(2, "Jana"),
          events: Array.from({ length: 18 }, (_, index) => event(index)).filter((item) => item && (item.title || item.day)),
        },
      },
      h: 1,
      pixelPerfect: true,
    }];
  },
};

export function draw(c, d) {
  const g = c.grid();
  const area = inset({ x: 0, y: 0, w: c.w, h: c.h }, g);
  const events = d.events || [];
  const label = c.fs(10);
  const head = c.fs(14);
  const twoCols = c.w >= 600;

  // záhlaví: den v týdnu + datum vlevo, svátek vpravo
  const headBase = area.y + capOf(head);
  const narrow = area.w < 200;
  const dateText = narrow ? String(isBlank(d.date) ? "" : d.date) : `${String(d.weekday || "").toLocaleUpperCase("cs")} ${isBlank(d.date) ? "" : d.date}`.trim();
  const nameW = isBlank(d.name) ? 0 : c.measure(String(d.name), head, true) + (narrow ? g : c.iconSize(c.size === "xs" ? 16 : 24) + g * 1.5);
  c.text(dateText, area.x, headBase, head, { v: "base", maxW: area.w - nameW, minSize: 11, color: c.hotText === c.ink ? c.ink : c.hotText });
  if (!isBlank(d.name)) {
    const ip = c.iconSize(c.size === "xs" ? 16 : 24);
    const w2 = c.measure(String(d.name), head, true);
    c.text(String(d.name), area.x + area.w, headBase, head, { v: "base", anchor: "end", maxW: area.w * 0.4 });
    if (!narrow) c.icon("cake-variant-outline", area.x + area.w - w2 - ip / 2 - g / 2, area.y + capOf(head) / 2, ip);
  }
  const listTop = area.y + Math.max(capOf(head), 16) + g;
  c.hline(area.x, listTop - g / 2 - 1, area.w, c.fg, 1);
  const list = { x: area.x, y: listTop, w: area.w, h: area.y + area.h - listTop };
  const rowH = Math.max(c.grid(4), Math.round(c.h * 0.15));
  const perCol = Math.max(1, Math.floor(list.h / rowH));
  const columns = twoCols ? cols(list, [1, 1], g * 1.5) : [list];
  const total = Math.min(events.length, perCol * columns.length);
  for (let index = 0; index < total; index += 1) {
    const column = columns[Math.floor(index / perCol)];
    const slot = rows({ x: column.x, y: column.y, w: column.w, h: perCol * (list.h / perCol) }, new Array(perCol).fill(1))[index % perCol];
    const item = events[index];
    const first = index === 0;
    c.group(`event-${index}`, slot, { datebox: { day: item.day, month: item.month, color: first ? "red" : "black", lines: [item.title, item.detail] } }, () => {
      const side = slot.h - Math.round(g / 2);
      const ty = slot.y + Math.round((slot.h - side) / 2);
      const fill = first ? c.hot : null;
      if (fill) c.rect(slot.x, ty, side, side, fill);
      else c.frame(slot.x, ty, side, side, { sw: c.stroke() >= 2 ? c.stroke() : 2 });
      const tint = first ? c.onFill(fill) : c.ink;
      const mSize = Math.max(10, c.fs(10));
      const gp = Math.max(4, Math.round(g / 2));
      const nSize = snapSize(Math.max(14, (side - capOf(mSize) - gp * 3) / 0.716), -1);
      const mid = ty + side / 2;
      const stack = capOf(mSize) + gp + capOf(nSize);
      c.text(String(item.month || "").toLocaleUpperCase("cs"), slot.x + side / 2, mid - stack / 2, mSize, { v: "top", anchor: "middle", color: tint, maxW: side - 2 });
      c.text(String(item.day || ""), slot.x + side / 2, mid - stack / 2 + capOf(mSize) + gp + capOf(nSize), nSize, { v: "base", anchor: "middle", color: tint, maxW: side - 4 });
      const tx = slot.x + side + g;
      const room = slot.w - side - g;
      const tSize = c.fs(14);
      const dSize = c.fs(10) + 1;
      const block = capOf(tSize) + 6 + capOf(dSize);
      const top = slot.y + Math.round((slot.h - block) / 2);
      c.text(item.title || "", tx, top, tSize, { v: "top", maxW: room, minSize: 12, color: first ? c.hotText : c.ink });
      if (item.detail) c.text(item.detail, tx, top + capOf(tSize) + 6, dSize, { v: "top", maxW: room, minSize: 10 });
    });
  }
  if (!total) c.text("Žádné události", area.x, list.y + 8, head, { v: "top" });
}
