// Everything about the "Fotovoltaika" (Solar) display template.
import { inset, cols, rows } from "./kit.js";
import { factRows, widgetSlot } from "./parts.js";

export const template = {
  catalog: {
    id: "solar",
    number: "22",
    category: "energy",
    title: "Fotovoltaika",
    keywords: ["fotovoltaika", "solár", "výkon", "výroba", "střídač", "kwh"],
    variables: [
      ["solar-power", "Aktuální výkon"],
      ["white-balance-sunny", "Výroba dnes"],
      ["calendar-month", "Výroba měsíc"],
      ["counter", "Výroba celkem"],
      ["leaf", "Úspora CO₂"],
    ],
  },
  prepared: true,
  // Which variable index feeds the ring's live percent fill (see air.js for
  // why this can't be recovered from the row itself). `power` fills the ring
  // against `full` watts (a 5 kW array) whatever unit the sensor reports in -
  // the sample ratio(0, 47) below is the same 2.35 kW out of 5 kW.
  automation: { ratio: [{ variableIndex: 0, source: "power", full: 5000 }] },
  setup: {
    summary: "Solární energetický tok s živým výkonovým kruhem a dlaždicemi výroby za den, měsíc a celkem.",
    integrations: [
      { name: "Integrace vašeho střídače", oneOf: "Integrace střídače", domain: "sensor", core: true, why: "Fronius, GoodWe, SolarEdge, SolaX, Huawei Solar a další jsou součástí Home Assistantu a po přidání dodají senzory výkonu i výroby přímo." },
      { name: "Envertech / SMA / jiný výrobce", oneOf: "Integrace střídače", domain: "sensor", why: "Řada dalších výrobců má vlastní nebo HACS integraci - hledejte podle značky střídače." },
    ],
    steps: [
      "Přidejte integraci střídače v Nastavení → Zařízení a služby (podle výrobce vašeho střídače).",
      "Šablona si vezme senzory s device_class power (okamžitý výkon) a energy (výroba za den/měsíc/celkem).",
      "Mezikruží se plní podle okamžitého výkonu vůči 5 kW (údaj ve W i kW se přepočítá); bez navázaného senzoru zobrazí ukázkovou výplň.",
      "Úsporu CO₂ nabízí jen některé integrace jako samostatný senzor - pokud ji vaše nemá, můžete si ji dopočítat šablonovým senzorem z výroby v kWh.",
    ],
  },
  design: ({ v, ratio, source }) => {
    // Kruh se plní vůči 5 kW; rozsah se proto přepočítá podle jednotky senzoru.
    const src = source?.(0);
    const value = widgetSlot(src, { value: "2,35", unit: "kW" }, { unit: src?.unit || "" });
    const unit = String(src?.entityId ? src.unit : value.unit).trim().toLowerCase();
    const full = 5000 / ({ w: 1, kw: 1000, mw: 1e6, gw: 1e9 }[unit] || 1);
    value.decimals = { w: 0, kw: 2, mw: 3 }[unit] ?? null;
    return [{
    v2: {
      id: "solar",
      icons: ["white-balance-sunny", "calendar-month", "counter", "leaf"],
      data: {
        ring: { percent: ratio(0, 47), value: v(0, "2,35 kW"), caption: "VÝKON", color: "red" },
        gauge: { widget: "ring_gauge", props: { label: "VÝKON", min: 0, max: full, label_pos: "inside", c_main: "red", c_track: "white" }, bindings: { value } },
        today: v(1, "8,2 kWh"),
        month: v(2, "152 kWh"),
        total: v(3, "3,45 MWh"),
        co2: v(4, "125 kg"),
      },
    },
    h: 1,
    pixelPerfect: true,
  }];
  },
};

// Výkonový kruh je živý blok „ratio“; výroba za den, měsíc a celkem jsou řádky vedle něj.
export function draw(c, d) {
  const g = c.grid();
  const area = inset({ x: 0, y: 0, w: c.w, h: c.h }, g);
  const items = [
    { icon: "white-balance-sunny", label: "Dnes", value: d.today, accent: true },
    { icon: "calendar-month", label: "Měsíc", value: d.month },
    { icon: "counter", label: "Celkem", value: d.total },
    { icon: "leaf", label: "CO₂", value: d.co2 },
  ];
  if (c.shape === "wide" || c.shape === "land") {
    const [left, right] = cols(area, [0.48, 0.52], g * 1.5);
    c.vline(right.x - g * 0.75, area.y, area.h, c.fg, 1);
    c.widgetBlock("ratio", left, { ring: d.ring }, d.gauge);
    factRows(c, right, items);
  } else {
    const [top, bottom] = rows(area, [0.5, 0.5], g);
    c.widgetBlock("ratio", top, { ring: d.ring }, d.gauge);
    factRows(c, bottom, items);
  }
}
