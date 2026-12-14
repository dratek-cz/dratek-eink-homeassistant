// Everything about the "Kvalita vzduchu" (Air quality) display template.
import { inset, cols, rows } from "./kit.js";
import { factRows, widgetSlot } from "./parts.js";

export const template = {
  catalog: {
    id: "air",
    number: "07",
    category: "weather",
    title: "Kvalita vzduchu",
    keywords: ["vzduch", "kvalita", "aqi", "co2", "pm2.5", "prach", "větrání"],
    variables: [
      ["gauge", "AQI"],
      ["air-filter", "CO₂"],
      ["blur", "PM2.5"],
      ["water-percent", "Vlhkost"],
    ],
  },
  prepared: true,
  // Declares which variable index feeds the dial's live percent fill (the
  // "group" tag on the row below is how the panel finds the drawn shape;
  // this is how it knows which entity value to recompute it from during an
  // automatic refresh, since ratio() itself only ever returns a plain
  // number - by the time a row is built there is no trace of which
  // variable produced it). divisor matches design()'s own `/ 2` - AQI's
  // native range is 0-200, one ratio() step further than the 0-100 the
  // dial fill otherwise assumes.
  automation: { ratio: [{ variableIndex: 0, divisor: 2 }] },
  setup: {
    summary: "Půlkruhový budík AQI přes celou šířku a pod ním tři karty s CO₂, PM2.5 a vlhkostí.",
    integrations: [
      { name: "Airly", oneOf: "Zdroj kvality vzduchu", domain: "sensor", core: true, why: "Venkovní kvalita ovzduší podle nejbližší veřejné stanice - nevyžaduje vlastní čidlo, jen zadání polohy." },
      { name: "Netatmo", oneOf: "Zdroj kvality vzduchu", domain: "sensor", core: true, why: "Vnitřní senzor CO₂ a kvality vzduchu, pokud máte stanici Netatmo doma." },
      { name: "ESPHome", oneOf: "Zdroj kvality vzduchu", domain: "sensor", core: true, why: "Vlastní senzor CO₂ (SCD40/SCD41, MH-Z19) nebo prachových částic (SDS011, PMS5003) postavený na ESP - device_class se nastaví přímo v ESPHome konfiguraci." },
      { name: "IQAir AirVisual", oneOf: "Zdroj kvality vzduchu", domain: "sensor", why: "Alternativa k Airly pro venkovní AQI, dostupná přes HACS nebo cloud API." },
    ],
    steps: [
      "Zprovozněte zdroj dat o vzduchu - Airly pro venkovní, Netatmo nebo vlastní ESPHome čidlo pro vnitřní.",
      "V Nastavit přiřaďte AQI, CO₂ a PM2.5 - většina zdrojů nabízí jen některé z nich, chybějící zůstanou na ukázkové hodnotě.",
      "Ciferník AQI počítá se stupnicí 0–200; pokud váš zdroj vrací jinou stupnici (např. americký AQI 0–500), hodnota na budíku nebude přesně odpovídat.",
    ],
    note: "Popisek VĚTRÁNÍ dole je pevný text \"Není třeba\" - nevyhodnocuje skutečné hodnoty, je to jen štítek pod seznamem.",
  },
  design: ({ v, ratio, source }) => [{
    v2: {
      id: "air",
      icons: ["air-filter", "blur", "water-percent"],
      data: {
        dial: { percent: ratio(0, 42) / 2, value: v(0, "42"), caption: "AQI", min: "0", max: "200" },
        gauge: { widget: "gauge_half", props: { label: "AQI", min: 0, max: 200, label_pos: "inside", thick: "thick", c_main: "black", c_track: "white" }, bindings: { value: widgetSlot(source?.(0), { value: "42" }, { unit: source?.(0)?.unit || "" }) } },
        co2: v(1, "612 ppm"),
        pm: v(2, "8 µg"),
        hum: v(3, "46 %"),
      },
    },
    h: 1,
    pixelPerfect: true,
  }],
};

// Budík AQI je živý blok „ratio“ (po obnovení ho překreslí backend); vedle něj stojí
// údaje CO₂, PM2.5 a vlhkost jako řádky.
export function draw(c, d) {
  const g = c.grid();
  const area = inset({ x: 0, y: 0, w: c.w, h: c.h }, g);
  const items = [
    { icon: "air-filter", label: "CO₂", value: d.co2 },
    { icon: "blur", label: "PM2.5", value: d.pm },
    { icon: "water-percent", label: "Vlhkost", value: d.hum },
  ];
  if (c.shape === "wide" || c.shape === "land") {
    const [left, right] = cols(area, [0.5, 0.5], g * 1.5);
    c.vline(right.x - g * 0.75, area.y, area.h, c.fg, 1);
    c.widgetBlock("ratio", left, { dial: d.dial }, d.gauge, { min: [96, 48] });
    factRows(c, right, items);
  } else {
    const [top, bottom] = rows(area, [0.55, 0.45], g);
    c.widgetBlock("ratio", top, { dial: { ...d.dial, caption: "AQI / 200" } }, { ...d.gauge, props: { ...d.gauge.props, label: "AQI / 200" } }, { min: [96, 48] });
    factRows(c, bottom, items);
  }
}
