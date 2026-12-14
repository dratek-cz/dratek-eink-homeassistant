// Počasí: aktuální teplota, stav a výhled. Jediná šablona počasí v katalogu (nahrazuje
// dřívější „Počasí“ i „Počasí – teď a výhled“). Předpověď je živý blok panelu.
import { inset, cols, rows, splitValue, isBlank, weatherKey, snapSize, capOf, capital } from "./kit.js";

export const template = {
  catalog: {
    id: "weather",
    number: "01",
    category: "weather",
    title: "Počasí",
    keywords: ["počasí", "teplota", "předpověď", "venku", "meteo", "weather"],
    options: [[
      "dark",
      "Tmavý styl",
      "Bílé písmo na černém pozadí. Vhodné pro displeje, které jsou vidět zdálky nebo v šeru.",
      false,
    ]],
    variables: [
      ["thermometer", "Teplota"],
      ["weather-partly-cloudy", "Stav počasí"],
      ["clock-outline", "Čas"],
      ["calendar-outline", "Datum"],
      ["weather-rainy", "Předpověď"],
      ["water-percent", "Vlhkost"],
      ["fan", "Vítr"],
      ["gauge", "Tlak"],
    ],
  },
  prepared: true,
  setup: {
    summary: "Aktuální teplota, stav počasí a vícedenní předpověď (počet dnů se přizpůsobí velikosti displeje) - vše z jedné entity weather.*, žádné ruční napojování jednotlivých údajů. Na dostatečně širokém displeji navíc přibude vlhkost, vítr a tlak.",
    integrations: [
      { name: "Met.no", oneOf: "Zdroj předpovědi počasí", domain: "weather", core: true, why: "Dodá entitu weather.* s předpovědí zdarma a bez API klíče. V Home Assistantu bývá už po instalaci - je to výchozí zdroj předpovědi pro nově založenou lokaci." },
      { name: "OpenWeatherMap", oneOf: "Zdroj předpovědi počasí", domain: "weather", core: true, why: "Alternativa, pokud chcete jiný zdroj předpovědi nebo přesnější lokální data; vyžaduje zdarma dostupný API klíč od OpenWeatherMap." },
      { name: "AccuWeather", oneOf: "Zdroj předpovědi počasí", domain: "weather", core: true, why: "Další alternativa s vlastním API klíčem, obvykle přesnější pro delší předpověď." },
    ],
    steps: [
      "Zkontrolujte, že v Nastavení → Zařízení a služby máte nějakou integraci počasí (Met.no je tam u čerstvé instalace Home Assistantu skoro vždy).",
      "Přetáhněte šablonu na náhled displeje; entita weather.* se najde sama - teplota i stav počasí se berou ze stejné entity, není potřeba nic napojovat zvlášť.",
      "Předpověď se načítá službou weather.get_forecasts s typem „daily“ – integrace ji musí podporovat, jinak zůstanou ukázkové dny místo skutečné předpovědi.",
      "Máte-li entit weather.* víc (např. domácí i chatu), zkontrolujte v Nastavit u údaje Teplota, že je vybraná ta správná - šablona bez zásahu vezme první nalezenou.",
    ],
    note: "Předpověď (dny, piktogramy, teploty) se při automatickém obnovování znovu načte. Čas a datum si šablona doplňuje sama z hodin Home Assistantu - nejsou to údaje z počasí, takže se nedají přepojit na jinou entitu.",
  },
  design: ({ v, day, conditionIcon, option, bound }) => [{
    v2: {
      id: "weather",
      icons: ["water-percent", "fan", "gauge"],
      data: {
        dark: false,
        temp: v(0, "23°C"),
        cond: v(1, "Polojasno"),
        time: v(2, "12:45"),
        date: v(3, "28. října"),
        hum: v(5, "46 %"),
        wind: v(6, "12 km/h"),
        press: v(7, "1013 hPa"),
        icon: conditionIcon("weather-partly-cloudy"),
        days: Array.from({ length: 7 }, (_, index) => day(index)),
        bound: bound(0),
      },
    },
    h: 1,
    pixelPerfect: true,
  }],
};

// Rozložení podle tvaru plochy:
//   wide/land  vlevo hlavní údaj (piktogram + teplota), stav a podrobnosti; vpravo předpověď
//   square     nahoře hlavní údaj, dole předpověď přes celou šířku
//   tall       sloupec: piktogram, teplota, stav, podrobnosti, předpověď (živý blok)
export function draw(c, d) {
  const g = c.grid();
  const area = inset({ x: 0, y: 0, w: c.w, h: c.h }, g);
  const key = weatherKey(d.icon);
  const missing = isBlank(d.temp);
  const { number, unit } = splitValue(missing ? "–" : d.temp);
  const days = (d.days || []).filter((item) => item && (item.label || item.value));
  const label = c.fs(10);
  const body = c.fs(13);

  const stamp = (rect) => {
    const left = d.date ? String(d.date).toLocaleUpperCase("cs") : "";
    let right = d.time ? `akt. ${d.time}` : "";
    // Dosavadní poměr 62 % / 40 %. Jen když by se text zkracoval („27. LISTOPA…“), dostane každý
    // tolik místa, kolik potřebuje; na úzké ploše se nejdřív vynechá předpona „akt. “ (zůstane čas).
    let leftMax = rect.w * 0.62;
    let rightMax = rect.w * 0.4;
    if (left && right) {
      const wantL = c.measure(left, label);
      let wantR = c.measure(right, label);
      if (wantL > leftMax || wantR > rightMax) {
        const room = rect.w - g;
        if (wantL + wantR > room) {
          right = String(d.time);
          wantR = c.measure(right, label);
        }
        if (wantL + wantR <= room) { leftMax = wantL; rightMax = wantR; }
        else { rightMax = Math.min(wantR, room * 0.4); leftMax = room - rightMax; }
      }
    }
    if (left) c.text(left, rect.x, rect.y, label, { v: "top", maxW: leftMax });
    if (right) c.text(right, rect.x + rect.w, rect.y, label, { v: "top", anchor: "end", maxW: rightMax, color: c.ink });
  };

  // Piktogram + teplota (řádek) nebo pod sebou (sloupec).
  const hero = (rect, layout) => {
    if (layout === "row") {
      const glyph = c.fs ? Math.min(rect.h, Math.round(rect.w * 0.4)) : rect.h;
      const gs = c.weatherLive("weather-now", key, rect.x + glyph / 2, rect.y + rect.h / 2, Math.min(glyph, rect.h));
      const tx = rect.x + gs + g;
      const room = rect.x + rect.w - tx;
      const size = Math.min(snapSize(rect.h / 0.716 * 0.82, -1), 160);
      c.figure(number, unit, tx, rect.y + rect.h / 2 + capOf(size) / 2, size, { v: "base", maxW: room, color: missing ? c.ink : c.hotText, minSize: 14 });
    } else {
      const gh = Math.round(rect.h * 0.56);
      const gs = c.weatherLive("weather-now", key, rect.x + rect.w / 2, rect.y + gh / 2, Math.min(gh, rect.w * 0.8));
      const size = Math.min(snapSize((rect.h - gs) / 0.716 * 0.9, -1), 160);
      const baseline = rect.y + rect.h - Math.round((rect.h - gs - capOf(size)) / 2);
      c.figure(number, unit, rect.x + rect.w / 2, baseline, size, { anchor: "middle", v: "base", maxW: rect.w, color: missing ? c.ink : c.hotText, minSize: 14 });
    }
  };

  const facts = (rect, vertical) => {
    const list = [["water-percent", d.hum], ["fan", d.wind], ["gauge", d.press]].filter(([, value]) => !isBlank(value));
    // Ve sloupci nejvýš tolik řádků, kolik se jich vejde (nejmenší piktogram má 12 px), jinak se překrývají.
    const count = Math.min(list.length, vertical ? Math.max(1, Math.min(3, Math.floor(rect.h / 13))) : (rect.w > 330 ? 3 : 2));
    const items = list.slice(0, count);
    if (!items.length) return;
    let slot = vertical ? rows(rect, items.map(() => 1)) : cols(rect, items.map(() => 1), g / 2);
    if (!vertical) {
      // Stejně široké sloupce jako dřív; jen když se některý údaj ani na nejmenší velikost nevejde
      // („12 k…“), dostanou sloupce šířku podle délky údaje, a co se nevejde ani tak, se vynechá.
      const pad = c.iconSize(Math.min(24, Math.min(...slot.map((cell) => cell.h)))) + 4;
      const fitsEqual = () => items.every(([, value], index) => c.measure(value, label) <= slot[index].w - pad);
      if (!fitsEqual()) {
        const need = () => items.map(([, value]) => c.measure(value, label) + pad);
        while (items.length > 1 && need().reduce((a, b) => a + b, 0) + (items.length - 1) * (g / 2) > rect.w) items.pop();
        const sum = need().reduce((a, b) => a + b, 0);
        slot = cols(rect, need().map((n) => n / sum), g / 2);
      }
    }
    const ip = c.iconSize(Math.min(24, Math.min(...slot.map((cell) => cell.h))));
    const size = Math.min(...items.map(([, value], index) => c.fit(value, body, slot[index].w - ip - 4)));
    items.forEach(([name, value], index) => {
      const cell = slot[index];
      c.icon(name, cell.x + ip / 2, cell.y + cell.h / 2, ip);
      c.text(value, cell.x + ip + 4, cell.y + cell.h / 2, size, { maxW: cell.w - ip - 4 });
    });
  };

  const condition = (rect, align = "start") => {
    const text = missing ? "Bez údaje" : capital(d.cond || "");
    c.text(text, align === "middle" ? rect.x + rect.w / 2 : rect.x, rect.y + rect.h / 2, c.fs(14), { anchor: align, maxW: rect.w });
  };

  // Předpověď: každý den jako řádek (popisek, piktogram, teplota) nebo sloupec.
  const forecast = (rect, maxCount, minCell, mode) => {
    if (!days.length) return;
    const along = mode === "rows" ? rect.h : rect.w;
    const count = Math.max(1, Math.min(maxCount, days.length, Math.floor(along / minCell)));
    const list = days.slice(0, count);
    c.group("forecast", rect, { strip: list }, (box) => {
      const cells = mode === "rows" ? rows(box, list.map(() => 1)) : cols(box, list.map(() => 1));
      cells.forEach((cell, index) => {
        const item = list[index];
        const cx = cell.x + cell.w / 2;
        if (mode === "rows") {
          if (index > 0) c.hline(cell.x, cell.y, cell.w, c.fg, 1);
          const ip = c.iconSize(Math.min(cell.h - 8, cell.w * 0.34, 72));
          c.text(String(item.label || "").toLocaleUpperCase("cs"), cell.x, cell.y + cell.h / 2, label + 1, { maxW: cell.w * 0.28 });
          c.weather(weatherKey(item.icon), cell.x + cell.w * 0.5, cell.y + cell.h / 2, ip);
          // Dosavadní šířka 30 %; víc místa (až k piktogramu) jen když se teplota ani na nejmenší písmo nevejde („12°/…“).
          const valueText = item.value || "–";
          const valueMax = c.measure(valueText, label) > cell.w * 0.3 ? Math.max(cell.w * 0.3, cell.w * 0.5 - ip / 2 - 3) : cell.w * 0.3;
          c.text(valueText, cell.x + cell.w, cell.y + cell.h / 2, body, { anchor: "end", maxW: valueMax });
        } else {
          if (index > 0) c.vline(cell.x, cell.y + 4, cell.h - 8, c.fg, 1);
          const ip = Math.min(cell.w - 8, cell.h * 0.42, 72);
          const stack = capOf(label) + g + c.iconSize(ip) + g + capOf(body);
          const top = cell.y + Math.round((cell.h - stack) / 2);
          c.text(String(item.label || "").toLocaleUpperCase("cs"), cx, top, label, { v: "top", anchor: "middle", maxW: cell.w - 4 });
          c.weather(weatherKey(item.icon), cx, top + capOf(label) + g + c.iconSize(ip) / 2, ip);
          c.text(item.value || "–", cx, top + stack, body, { v: "base", anchor: "middle", maxW: cell.w - 4 });
        }
      });
    });
  };

  if (c.shape === "wide" || c.shape === "land") {
    const [left, right] = cols(area, [0.5, 0.5], g);
    c.vline(right.x - g / 2, area.y, area.h, c.fg, 1);
    const showFacts = c.size !== "xs";
    const parts = rows(left, showFacts ? [0.12, 0.44, 0.13, 0.22] : [0.14, 0.6, 0.2], g / 2);
    stamp(parts[0]);
    hero(parts[1], "row");
    condition(parts[2]);
    if (showFacts) facts(parts[3], false);
    forecast(right, c.size === "xl" ? 7 : c.size === "l" ? 5 : 3, Math.round(c.h * (c.shape === "land" ? 0.17 : 0.27)), "rows");
  } else if (c.shape === "square") {
    const [top, bottom] = rows(area, [0.56, 0.44], g);
    const [stampRow, main, rest] = rows(top, [0.1, 0.56, 0.34], g / 2);
    stamp(stampRow);
    hero(main, "row");
    const [cond, fact] = cols(rest, [0.4, 0.6], g);
    condition(cond);
    facts(fact, false);
    c.hline(bottom.x, bottom.y - g / 2, bottom.w, c.fg, 1);
    forecast(bottom, 5, 64, "cols");
  } else {
    const [top, cond, factRow, bottom] = rows(area, [0.38, 0.06, 0.16, 0.4], g / 2);
    stamp({ ...top, h: capOf(label) });
    hero({ ...top, y: top.y + capOf(label) + g / 2, h: top.h - capOf(label) - g / 2 }, "stack");
    condition(cond, "middle");
    facts(factRow, true);
    c.hline(bottom.x, bottom.y - g / 4, bottom.w, c.fg, 1);
    forecast(bottom, 4, Math.round(c.h * 0.085), "rows");
  }
}
