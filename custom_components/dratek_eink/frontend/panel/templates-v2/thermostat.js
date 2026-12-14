// Everything about the "Topení" (Thermostat) display template.
//
// The dial used to be `percent: 0.5` and its scale ends the literal strings
// "15°" and "28°": a drawing of a gauge, half full whatever the room was doing,
// over a range no thermostat had been asked about. The numbers now come off the
// bound entity - the fill is where the room sits inside the thermostat's own
// min_temp/max_temp span - and the page carries the one thing a heating display
// is actually asked twice a day: whether it is getting warmer or colder.
//
// That curve is the last twelve hours from the recorder. A climate.* entity has
// no history in its attributes for `series()` to read (see
// _templateHistorySeries) - one number for right now is all it publishes.
import { inset, cols, rows, isBlank, capOf, snapSize } from "./kit.js";
import { header, widgetSlot } from "./parts.js";

export const template = {
  catalog: {
    id: "thermostat",
    number: "14",
    category: "home",
    title: "Topení",
    keywords: ["topení", "termostat", "teplota", "vytápění", "klima", "radiátor"],
    variables: [
      ["thermometer", "Teplota"],
      ["thermostat", "Cílová teplota"],
      ["fire", "Výkon topení"],
      ["clock-outline", "Další změna"],
    ],
  },
  prepared: true,
  // Which variable feeds the dial, and how its fill is worked out. `thermostat`
  // is what tells the backend to read current_temperature and scale it between
  // min_temp and max_temp - a climate entity's own state is "heat"/"off", so
  // the plain numeric path every other gauge uses would resolve it to zero and
  // print an empty dial on every automatic refresh.
  automation: {
    ratio: [{ variableIndex: 0, source: "thermostat" }],
    history: { variableIndex: 0, hours: 12, points: 24 },
  },
  setup: {
    summary: "Aktuální teplota velkým číslem na půlkruhovém budíku, pod ním křivka posledních dvanácti hodin a cílová teplota s výkonem topení.",
    integrations: [
      { name: "Integrace vašeho termostatu", oneOf: "Zdroj termostatu", domain: "climate", core: true, why: "Tado, Netatmo, Zigbee hlavice (Danfoss, Eurotronic) a další dodají jednu entitu climate.* se vším potřebným - aktuální i cílovou teplotou, rozsahem i stavem topení." },
      { name: "Generic thermostat", oneOf: "Zdroj termostatu", domain: "climate", core: true, why: "Termostat složený z libovolného teploměru a spínače topení přímo v Home Assistantu, pokud vaše topení chytrou integraci nemá." },
      { name: "Recorder", domain: "recorder", core: true, why: "Vestavěná databáze historie Home Assistantu. Bez ní se nakreslí ukázková křivka - budík i všechna čísla fungují dál." },
    ],
    steps: [
      "Přidejte termostat a v Nastavit přiřaďte stejnou entitu climate.* k údajům Teplota i Cílová teplota - šablona si z ní sama vezme aktuální i cílovou hodnotu, nejde o dva různé senzory.",
      "Výkon topení lze napojit buď na tutéž climate.* entitu (zobrazí se Topí/Klid/Vypnuto podle skutečné činnosti), nebo na samostatný senzor v procentech, pokud ho váš termostat nabízí (např. poloha ventilu).",
      "Další změna je volitelná - vyplňte, jen pokud máte plánovač nebo harmonogram, který příští změnu teploty poskytuje jako čas.",
    ],
    note: "Stupnice budíku není pevná - bere se z rozsahu, na který lze váš termostat nastavit (min_temp a max_temp). U hlavice s rozsahem 7-35 °C je tedy budík hrubší než u termostatu s rozsahem 15-25 °C; čísla po stranách vždy říkají, jaká stupnice se právě kreslí. Křivku dodává Recorder - pokud je entita z historie vyloučená, zůstane ukázková.",
  },
  design: ({ v, thermostat, source }) => {
    const room = thermostat();
    const src = source?.(0);
    const climate = String(src?.entityId || "").startsWith("climate.");
    const from = climate ? { attribute: "current_temperature", unit: "°C" } : { unit: src?.unit || "°C" };
    const shown = { ...from, decimals: 1 };
    const live = Boolean(src?.entityId);
    const sample = [19.4, 19.2, 19.1, 19.3, 19.8, 20.4, 20.9, 21.2, 21.4, 21.5, 21.6, 21.5];
    const curve = Array.isArray(room.history) && room.history.length > 1 ? room.history : sample;
    return [{
      v2: {
        id: "thermostat",
        icons: ["thermostat", "fire", "clock-outline"],
        data: {
          // Budík a křivka jako widgety (stejné údaje i rozsah jako dosavadní kresba).
          gauge: { widget: "gauge_half", props: { label: "NYNÍ", min: room.min ?? 10, max: room.max ?? 30, scale_unit: "°", label_pos: "inside", thick: "thick", c_main: "black", c_track: "white" }, bindings: { value: widgetSlot(src, { value: "21,5", unit: "°C", decimals: 1 }, shown) } },
          line: { widget: "chart", props: { label: "TEPLOTA / 12 H", kind: "line", range: "12", agg: "mean", points: 24, show_value: false, show_range: false, show_grid: false, show_x: false, bold: true, c_main: "black", c_end: "red" }, bindings: { series: live ? { entityId: src.entityId, ...from } : { values: curve.join(";"), unit: "°C" } } },
          dial: { percent: room.percent, value: v(0, "21,5 °C"), min: room.minLabel || "15°", max: room.maxLabel || "28°" },
          curve,
          target: v(1, "22 °C"),
          power: v(2, "60 %"),
          next: v(3, "22:00"),
        },
      },
      h: 1,
      pixelPerfect: true,
    }];
  },
};

// Budík a křivka jsou živé bloky panelu (znovu je vykreslí backend při automatickém
// obnovování); kolem nich jsou texty šablony: cílová teplota, výkon a další změna.
export function draw(c, d) {
  const g = c.grid();
  const area = inset({ x: 0, y: 0, w: c.w, h: c.h }, g);
  const label = c.fs(10);
  const body = c.fs(14);
  const fact = (rect, name, value) => {
    c.text(name, rect.x, rect.y, label, { v: "top", maxW: rect.w });
    c.text(isBlank(value) ? "–" : String(value), rect.x, rect.y + capOf(label) + 6, body, { v: "top", maxW: rect.w, minSize: 11 });
  };
  const nextLine = (rect) => {
    if (isBlank(d.next)) return;
    const ip = c.iconSize(16);
    c.icon("clock-outline", rect.x + ip / 2, rect.y + rect.h / 2, ip);
    c.text(`DALŠÍ ZMĚNA  ${d.next}`, rect.x + ip + g / 2, rect.y + rect.h / 2, label, { maxW: rect.w - ip - g / 2 });
  };
  const dial = (rect) => c.widgetBlock("ratio", rect, { dial: { ...d.dial, caption: "NYNÍ" } }, d.gauge, { min: [106, 48] });
  const spark = (rect) => c.widgetBlock("chart", rect, { spark: { values: d.curve, caption: "TEPLOTA / 12 H" } }, d.line, { min: [96, 44] });

  if (c.shape === "wide" || c.shape === "land") {
    const [left, right] = cols(area, [0.5, 0.5], g);
    c.vline(right.x - g / 2, area.y, area.h, c.fg, 1);
    const foot = capOf(label) + 4;
    dial({ x: left.x, y: left.y, w: left.w, h: left.h - foot - g / 2 });
    nextLine({ x: left.x, y: left.y + left.h - foot, w: left.w, h: foot });
    const [top, bottom] = rows(right, [0.52, 0.48], g);
    spark(top);
    const [a, b] = cols(bottom, [1, 1], g);
    fact(a, "CÍL", d.target);
    fact(b, "VÝKON", d.power);
  } else {
    const [top, mid, facts, foot] = rows(area, [0.4, 0.26, 0.2, 0.06], g);
    dial(top);
    spark(mid);
    const [a, b] = cols(facts, [1, 1], g);
    fact(a, "CÍL", d.target);
    fact(b, "VÝKON", d.power);
    nextLine({ ...foot, h: Math.max(foot.h, capOf(label) + 4) });
  }
}
