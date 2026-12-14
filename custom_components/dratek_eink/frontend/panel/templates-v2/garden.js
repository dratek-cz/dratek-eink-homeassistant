// Everything about the "Zahrada" (Garden) display template.
import { inset, cols, rows } from "./kit.js";
import { stat, factRows } from "./parts.js";

export const template = {
  catalog: {
    id: "garden",
    number: "08",
    category: "weather",
    title: "Zahrada",
    keywords: ["zahrada", "záhon", "půda", "zálivka", "vlhkost půdy"],
    variables: [
      ["sprout-outline", "Záhon"],
      ["water-percent", "Vlhkost půdy"],
      ["thermometer", "Teplota"],
      ["fan", "Vítr"],
      ["sprinkler-variant", "Další zálivka"],
    ],
  },
  prepared: true,
  // Which variable index feeds the sparkline's live series (see air.js for
  // why this can't be recovered from the row itself).
  automation: { series: [{ variableIndex: 1 }] },
  setup: {
    summary: "Zahradnická karta záhonu: půdní vlhkost, sedmidenní trend a venkovní podmínky v jedné scéně.",
    integrations: [
      { name: "Xiaomi BLE (Mi Flora)", oneOf: "Čidlo vlhkosti půdy", domain: "sensor", core: true, why: "Čidla Mi Flora / Mi Plant Sensor měří vlhkost i vodivost půdy přes Bluetooth bez hubu - stačí je mít v dosahu Home Assistantu." },
      { name: "ESPHome", oneOf: "Čidlo vlhkosti půdy", domain: "sensor", core: true, why: "Vlastní čidlo vlhkosti půdy (kapacitní nebo odporové) postavené na ESP, pokud Mi Flora nechcete kupovat." },
      { name: "Zavlažovací automatizace / harmonogram", domain: "input_datetime", why: "Vítr obvykle poskytuje meteostanice, ne půdní čidlo - a Další zálivka potřebuje vlastní časovač nebo automatizaci, žádné čidlo čas příští zálivky samo nezná." },
    ],
    steps: [
      "Spárujte čidlo Mi Flora v jeho integraci, nebo zprovozněte vlastní ESPHome senzor vlhkosti půdy.",
      "V Nastavit přiřaďte Vlhkost půdy k tomuto čidlu - graf posledních 7 dní čte historii ze stejné entity, potřebuje tedy uchovávanou historii aspoň týden zpět.",
      "Vítr přiřaďte k venkovní meteostanici, pokud ji máte; Teplota může být buď ze stejné meteostanice, nebo přímo z Mi Flora (měří i teplotu půdy/okolí).",
      "Další zálivka je čas, ne senzor spotřeby vody - napojte ji na časovač (timer) nebo pomocníka typu datum a čas z vaší zavlažovací automatizace.",
    ],
  },
  design: ({ v, series, source }) => {
    const src = source?.(1);
    const history = src?.entityId ? { entityId: src.entityId, unit: src.unit || "%" } : { values: "62;58;55;49;47;43;40;38;36", unit: "%" };
    return [{
    v2: {
      id: "garden",
      icons: ["sprout-outline", "water-percent", "thermometer", "fan", "sprinkler-variant"],
      data: {
        bed: v(0, "Rajčata"),
        soil: v(1, "36 %"),
        temp: v(2, "24 °C"),
        wind: v(3, "8 km/h"),
        next: v(4, "18:30"),
        values: series(1, [62, 58, 55, 49, 47, 43, 40, 38, 36]),
        // Sedm dní půdní vlhkosti z historie Home Assistantu.
        trend: { widget: "chart", props: { label: "VLHKOST PŮDY / 7 DNÍ", kind: "line", range: "168", agg: "mean", points: 28, show_value: false, show_range: false, show_grid: false, show_x: false, bold: true, c_main: "black", c_end: "red" }, bindings: { series: history } },
      },
    },
    h: 1,
    pixelPerfect: true,
  }];
  },
};

// Název záhonu a půdní vlhkost jako hlavní údaje; trend vlhkosti je živý blok „chart“.
export function draw(c, d) {
  const g = c.grid();
  const area = inset({ x: 0, y: 0, w: c.w, h: c.h }, g);
  const facts = [
    { icon: "thermometer", label: "Teplota", value: d.temp },
    { icon: "fan", label: "Vítr", value: d.wind },
    { icon: "sprinkler-variant", label: "Zálivka", value: d.next },
  ];
  const chart = (rect) => c.widgetBlock("chart", rect, { spark: { values: d.values, caption: rect.w < 190 ? "7 DNÍ" : "VLHKOST PŮDY / 7 DNÍ" } },
    { ...d.trend, props: { ...d.trend.props, label: rect.w < 190 ? "7 DNÍ" : "VLHKOST PŮDY / 7 DNÍ" } }, { min: [96, 44] });
  if (c.shape === "wide" || c.shape === "land") {
    const [left, right] = cols(area, [0.5, 0.5], g * 1.5);
    c.vline(right.x - g * 0.75, area.y, area.h, c.fg, 1);
    const [a, b] = rows(left, [0.5, 0.5], g);
    stat(c, a, { icon: "sprout-outline", label: "Záhon", value: d.bed, accent: true });
    stat(c, b, { icon: "water-percent", label: "Půda", value: d.soil });
    const [chartBox, rest] = rows(right, [0.5, 0.5], g);
    chart(chartBox);
    factRows(c, rest, facts.slice(0, 2), { size: c.fs(11) });
  } else {
    const [a, mid, rest] = rows(area, [0.3, 0.3, 0.4], g);
    const [n1, n2] = cols(a, [1, 1], g);
    stat(c, n1, { icon: "sprout-outline", label: "Záhon", value: d.bed, accent: true });
    stat(c, n2, { icon: "water-percent", label: "Půda", value: d.soil });
    chart(mid);
    factRows(c, rest, facts);
  }
}
