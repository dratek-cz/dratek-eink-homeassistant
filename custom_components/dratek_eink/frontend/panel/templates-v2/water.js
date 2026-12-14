// Everything about the "Spotřeba vody" (Water usage) display template.
import { inset, cols, rows } from "./kit.js";
import { stat, factRows } from "./parts.js";

export const template = {
  catalog: {
    id: "water",
    number: "23",
    category: "energy",
    title: "Spotřeba vody",
    keywords: ["voda", "spotřeba", "vodoměr", "odběr", "m3"],
    // The word "vody" in every label is load-bearing, not decorative: the
    // auto-binding classifier (_templateSlotKind) tells this template apart
    // from electricity consumption by that word alone.
    variables: [
      ["water", "Spotřeba vody dnes"],
      ["calendar-week", "Spotřeba vody týden"],
      ["calendar-month", "Spotřeba vody měsíc"],
      ["compare", "Porovnání s minulým obdobím"],
    ],
  },
  // Which variable index feeds the sparkline (see air.js for why this can't
  // be recovered from the row itself). A daily water counter publishes one
  // number, so the week comes out of the recorder - one peak per calendar day
  // (`daily`) - instead of the sample curve this chart used to draw beside a
  // real reading.
  automation: { history: { variableIndex: 0, hours: 24 * 7, points: 7, daily: true } },
  prepared: true,
  setup: {
    summary: "Vodárenský přehled s dnešním odběrem, sedmidenní křivkou a třemi bilančními poli.",
    integrations: [
      { name: "Vodoměr", domain: "sensor", why: "Impulzní vstup (pulzní vodoměr + čítač), Zigbee vodoměr, nebo senzor přes ESPHome; device_class water." },
      { name: "Utility Meter", domain: "sensor", core: true, why: "Vestavěná integrace, která z průběžného odečtu (celkových m³) spočítá denní, týdenní a měsíční spotřebu jako samostatné senzory." },
    ],
    steps: [
      "Zprovozněte měření spotřeby vody - vodoměr sám o sobě obvykle hlásí jen celkový průběžný stav, ne spotřebu za období.",
      "Přidejte integraci Utility Meter nad tímto vodoměrem a nastavte jí denní, týdenní a měsíční cyklus - vytvoří tři oddělené senzory.",
      "V Nastavit přiřaďte Spotřeba vody dnes k dennímu senzoru; Spotřeba vody týden a měsíc k odpovídajícím Utility Meter senzorům.",
      "Graf posledních 7 dní čte historii ze stejné entity jako Spotřeba vody dnes (nejvyšší hodnota každého dne) - denní senzor tedy potřebuje mít v Home Assistantu uchovávanou historii aspoň dva dny. Dokud ji Recorder nevrátí, zůstane graf prázdný; ukázková křivka se kreslí jen u nenavázané šablony.",
    ],
    note: "Popisek ODEČET dole je pevný text \"dnes 06:00\" - nejde o skutečný čas posledního odečtu vodoměru. Porovnání s minulým obdobím je bez navázaného senzoru pomlčka.",
  },
  design: ({ v, series, bound, source }) => {
    const src = source?.(0);
    const unit = src?.unit || "l";
    const history = src?.entityId ? { entityId: src.entityId, unit } : { values: "96;131;108;142;119;174;126", unit: "l" };
    return [{
    v2: {
      id: "water",
      icons: ["water", "calendar-week", "calendar-month"],
      data: {
        today: v(0, "126 l"),
        week: v(1, "0,84 m³"),
        month: v(2, "3,12 m³"),
        // „−12 %“ je ukázka: bez srovnávacího senzoru není s čím srovnávat.
        compare: bound(0) && !bound(3) ? "–" : v(3, "−12 %"),
        values: series(0, [96, 131, 108, 142, 119, 174, 126]),
        // Sedm denních sloupců (nejvyšší hodnota dne), jako dosavadní křivka.
        week7: { widget: "chart", props: { label: "SPOTŘEBA / 7 DNÍ", kind: "bars", range: "168", agg: "max", points: 7, show_value: false, show_range: false, show_grid: false, show_x: false, c_main: "black", c_end: "red" }, bindings: { series: history } },
      },
    },
    h: 1,
    pixelPerfect: true,
  }];
  },
};

// Dnešní odběr jako hlavní údaj, sedmidenní křivka je živý blok „chart“, týden a měsíc jsou řádky.
export function draw(c, d) {
  const g = c.grid();
  const area = inset({ x: 0, y: 0, w: c.w, h: c.h }, g);
  const chart = (rect) => c.widgetBlock("chart", rect, { spark: { values: d.values, caption: rect.w < 190 ? "7 DNÍ" : "SPOTŘEBA / 7 DNÍ" } },
    { ...d.week7, props: { ...d.week7.props, label: rect.w < 190 ? "7 DNÍ" : "SPOTŘEBA / 7 DNÍ" } }, { min: [96, 44] });
  const facts = [
    { label: "Týden", value: d.week },
    { label: "Měsíc", value: d.month },
    { label: "Proti minulému", value: d.compare },
  ];
  if (c.shape === "wide" || c.shape === "land") {
    const [left, right] = cols(area, [0.45, 0.55], g * 1.5);
    c.vline(right.x - g * 0.75, area.y, area.h, c.fg, 1);
    const [top, bottom] = rows(left, [0.62, 0.38], g);
    stat(c, top, { icon: "water", label: "Dnes", value: d.today, accent: true });
    factRows(c, bottom, facts.slice(0, 2), { size: c.fs(11) });
    const [chartBox, rest] = rows(right, [0.62, 0.38], g);
    chart(chartBox);
    factRows(c, rest, facts.slice(2), { size: c.fs(11) });
  } else {
    const [top, mid, bottom] = rows(area, [0.27, 0.33, 0.4], g);
    stat(c, top, { icon: "water", label: "Dnes", value: d.today, accent: true });
    chart(mid);
    factRows(c, bottom, facts);
  }
}
