// Everything about the "Odjezdy" (Transit departures) display template.

import { TRANSIT_KIND_ICONS } from "../templates/shared.js?v=transit-two-line-1";
import { inset, rows, isBlank, capOf } from "./kit.js";
import { header } from "./parts.js";

export const template = {
  catalog: {
    id: "transport",
    number: "17",
    category: "info",
    title: "Odjezdy",
    keywords: ["odjezdy", "doprava", "zastávka", "tramvaj", "autobus", "vlak", "mhd"],
    variables: [
      ["map-marker-outline", "Zastávka"],
      ["tram", "Linky"],
      ["clock-fast", "Časy odjezdů"],
      // Both filled from Home Assistant's own clock, not from the timetable -
      // _templateVariableMeta marks a slot automatic on the words "čas" and
      // "datum", so neither can be (or needs to be) pointed at an entity. They
      // replaced a "Vzdálenost" slot nothing could fill: the transit feed has
      // no idea how far the stop is from the display, so that slot printed its
      // own design-time "240 m" on every panel, forever.
      ["clock-outline", "Čas"],
      ["calendar-outline", "Datum"],
    ],
  },
  prepared: true,
  setup: {
    summary: "Vyberte zastávku přímo v Drátku. Název, linka, směr, čas odjezdu i druh vozidla se pak načítají automaticky z internetu.",
    integrations: [
      { name: "Jízdní řády Drátek", domain: "dratek_eink", internal: true, why: "Je součástí této integrace a používá otevřené zdroje Transitous pro Česko, Slovensko i další evropské země." },
    ],
    steps: [
      "Otevřete Nastavit a napište město a název zastávky.",
      "Vyberte správnou zastávku ze seznamu; hned se načte živý náhled odjezdů.",
      "Odešlete šablonu do displeje a zapněte automatickou aktualizaci v kartě Automatizace.",
    ],
    note: "Přímé stahování z webu IDOS není použito, protože IDOS neposkytuje veřejné datové API. Transitous skládá oficiální otevřené jízdní řády dopravců; dostupnost údajů v reálném čase závisí na konkrétním dopravci. Čas a datum ve spodním pruhu si šablona doplňuje sama z hodin Home Assistantu - nejsou to údaje z jízdního řádu, takže se nedají přepojit na jinou entitu.",
  },
  design: ({ v, transit }) => {
    const live = transit?.() || {};
    const fallback = [
      { line: v(1, "9"), destination: "Centrum", time: v(2, "3 min"), departure: "7:12", kind: "tram" },
      { line: "4", destination: "Univerzita", time: "8 min", departure: "7:17", kind: "trolleybus" },
      { line: "12", destination: "Nemocnice", time: "14 min", departure: "7:23", kind: "bus" },
      { line: "N2", destination: "Depo", time: "21 min", departure: "7:30", kind: "train" },
      { line: "3", destination: "Sídliště", time: "26 min", departure: "7:35", kind: "tram" },
      { line: "17", destination: "Letiště", time: "31 min", departure: "7:40", kind: "bus" },
      { line: "S4", destination: "Hlavní nádraží", time: "38 min", departure: "7:47", kind: "train" },
      { line: "A", destination: "Náměstí Míru", time: "44 min", departure: "7:53", kind: "subway" },
    ];
    const departures = (Array.isArray(live.departures) && live.departures.length ? live.departures : fallback).slice(0, 12);
    const board = departures.map((item) => ({
      badge: item.line || "–",
      label: item.destination || "Spoj",
      value: item.time || "",
      clock: item.departure || "",
      icon: TRANSIT_KIND_ICONS[item.kind] || TRANSIT_KIND_ICONS.other,
    }));
    return [{
      v2: {
        id: "transport",
        icons: ["tram", "clock-outline"],
        data: { board, stop: live.stop_name || v(0, "Hlavní nádraží"), time: v(3, "12:45"), date: v(4, "23. května") },
      },
      h: 1,
      pixelPerfect: true,
    }];
  },
};

// Tabule odjezdů je živý blok „transport-board“ (po obnovení ji načte backend z jízdního řádu);
// šablona přidává záhlaví se zastávkou a řádek s časem a datem.
export function draw(c, d) {
  const g = c.grid();
  const area = inset({ x: 0, y: 0, w: c.w, h: c.h }, g);
  const label = c.fs(10);
  const portrait = c.shape === "tall";
  const smallLandscape = c.h <= 160 && c.w >= c.h;
  const t = Math.max(0, Math.min(1, (Math.sqrt(c.w * c.h) - 190) / (800 - 190)));
  const lerp = (from, to) => from + (to - from) * t;
  const headH = Math.max(capOf(label), c.iconSize(24));
  header(c, { x: area.x, y: area.y, w: area.w, h: headH }, { icon: "tram", title: "Odjezdy", right: isBlank(d.stop) ? "" : String(d.stop), accent: true });
  const footH = capOf(label) + g;
  const board = { x: area.x, y: area.y + headH + g, w: area.w, h: area.h - headH - g - footH };
  const pitch = portrait ? lerp(30, 46) : lerp(20, 34);
  const fits = Math.floor(board.h / pitch);
  const count = Math.max(4, Math.min(portrait ? Math.floor(lerp(4, 12)) : 12, fits));
  const items = (d.board || []).slice(0, count).map((item, index) => ({ ...item, color: index === 0 ? "red" : "black" }));
  c.live("transport-board", board, { board: items, filled: true, twoLine: portrait, compact: smallLandscape });
  c.text(String(d.time || ""), area.x, area.y + area.h, label + 1, { v: "base", maxW: area.w * 0.4 });
  c.text(String(d.date || ""), area.x + area.w, area.y + area.h, label + 1, { v: "base", anchor: "end", maxW: area.w * 0.6 });
}
