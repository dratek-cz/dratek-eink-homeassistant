// Cena elektřiny: aktuální cena, celodenní průběh (graf) a minimum / maximum.
// Jediná šablona cen elektřiny (nahrazuje „České spotové ceny“ i „Cena elektřiny dnes“).
// Graf je živý blok „chart“: při automatickém obnovování ho překreslí backend.
import { inset, cols, rows, splitValue, isBlank, capOf, snapSize } from "./kit.js";
import { header } from "./parts.js";

const SAMPLE = [1.62, 1.48, 1.36, 1.29, 1.34, 1.51, 1.88, 2.24, 2.06, 1.72, 1.38, 1.12, 0.86, 0.94, 1.08, 1.42, 1.96, 2.58, 2.74, 2.39, 2.05, 1.84, 1.71, 1.63];

export const template = {
  catalog: {
    id: "cz_spot_prices",
    number: "21",
    category: "energy",
    title: "Cena elektřiny",
    keywords: ["elektřina", "energie", "spot", "cena", "kwh", "ote", "graf"],
    variables: [
      ["currency-usd", "Aktuální cena"],
      ["chart-line", "Cenový průběh dnes"],
      ["tray-arrow-down", "Minimum dnes"],
      ["arrow-up-down", "Maximum dnes"],
    ],
  },
  prepared: true,
  // Which variable index feeds the bar chart's live series (see air.js for
  // why this can't be recovered from the row itself).
  automation: { series: [{ variableIndex: 1 }] },
  setup: {
    summary: "České spotové ceny elektřiny z integrace Czech Energy Spot Prices podle dat OTE. Šablona automaticky načte aktuální cenu, celý denní průběh, minimum a maximum. Aktuální interval je ve sloupcovém grafu zvýrazněný; jinou integraci (Nord Pool, Tibber ...) lze napojit ručně u údaje Cenový průběh dnes.",
    integrations: [
      {
        name: "Czech Energy Spot Prices",
        domain: "sensor",
        entityPrefixes: ["sensor.current_buy_electricity_price", "sensor.current_spot_electricity_price", "sensor.aktualni_spotova_cena_elektriny"],
        entityFriendlyNames: [
          "Aktuální spotová cena elektřiny",
          "Dnešní nejdražší spotová cena elektřiny",
          "Dnešní nejlevnější spotová cena elektřiny",
          "Dnešní pořadí hodin spotových cen elektřiny",
          "K dispozici zítřejší spotové ceny elektřiny",
          "Zítřejší nejdražší spotová cena elektřiny",
          "Zítřejší nejlevnější spotová cena elektřiny",
          "Zítřejší pořadí hodin spotových cen elektřiny",
        ],
        url: "https://github.com/rnovacek/homeassistant_cz_energy_spot_prices",
        linkLabel: "GitHub a instalace",
        why: "Komunitní integrace pro ceny elektřiny z OTE. Podporuje hodinové i 15minutové ceny a volitelnou skutečnou nákupní cenu včetně poplatků a DPH.",
      },
    ],
    steps: [
      "V HACS otevřete Integrace, vyhledejte Czech Energy Spot Prices a integraci nainstalujte. Potom restartujte Home Assistant.",
      "V Nastavení → Zařízení a služby → Přidat integraci vyberte Czech Energy Spot Prices.",
      "Zvolte elektřinu, měnu CZK, jednotku kWh a hodinový nebo 15minutový interval.",
      "Chcete-li zobrazovat skutečnou nákupní cenu, otevřete u integrace Konfigurovat a vyplňte šablonu nákupní ceny včetně distribuce, poplatků a DPH.",
      "Otevřete tuto šablonu znovu. Senzory se přiřadí automaticky; pokud máte více instancí integrace, můžete zdroje ručně změnit v Upravit data.",
    ],
    note: "Šablona preferuje nákupní cenu, pokud je v integraci nakonfigurovaná. Jinak použije základní spotovou cenu. Při současné hodinové a 15minutové instanci preferuje podrobnější 15minutová data.",
  },
  design: ({ v, series }) => {
    const prices = series(1, SAMPLE);
    const now = new Date();
    const highlight = Math.min(prices.length - 1, Math.floor((now.getHours() * 60 + now.getMinutes()) * prices.length / 1440));
    const labels = prices.map((_price, index) => {
      const hour = Math.round((index * 24) / prices.length);
      return [0, 6, 12, 18].includes(hour) && index === Math.round((hour * prices.length) / 24) ? String(hour) : "";
    });
    return [{
      v2: {
        id: "cz_spot_prices",
        icons: ["flash", "arrow-down-bold", "arrow-up-bold"],
        data: { now: v(0, "2,45 Kč"), min: v(2, "0,86 Kč"), max: v(3, "2,74 Kč"), prices, labels, highlight },
      },
      h: 1,
      pixelPerfect: true,
    }];
  },
};

export function draw(c, d) {
  const g = c.grid();
  const area = inset({ x: 0, y: 0, w: c.w, h: c.h }, g);
  const label = c.fs(10);
  const small = c.fs(14);
  const prices = (d.prices || []).map(Number).filter(Number.isFinite);
  const hasChart = prices.length > 1;
  const { number, unit } = splitValue(isBlank(d.now) ? "–" : d.now);
  const unitText = unit ? `${unit}/kWh` : "Kč/kWh";

  // Sloupcový graf: sloupce na celých pixelech, aktuální interval akcentem; BW: ostatní rastrem.
  const chart = (rect) => {
    const axis = capOf(label) + 4;
    const n = prices.length;
    const plot = { x: rect.x, y: rect.y, w: rect.w, h: rect.h - axis };
    const pitch = Math.max(2, Math.floor(plot.w / n));
    // Mezera mezi sloupci roste s jejich šířkou, jinak se graf slije do jedné plochy.
    const gap = pitch >= 4 ? Math.max(1, Math.round(pitch * 0.25)) : 0;
    const barW = Math.max(1, pitch - gap);
    const total = pitch * n - gap;
    const x0 = plot.x + Math.round((plot.w - total) / 2);
    const lo = Math.min(...prices, 0);
    const hi = Math.max(...prices);
    const span = hi - lo || 1;
    const average = prices.reduce((sum, value) => sum + value, 0) / n;
    // Nad nejvyšším sloupcem zůstává místo na šipku aktuální hodiny.
    const headroom = 9;
    const base = plot.y + plot.h;
    c.group("chart", rect, { bars: { values: prices, labels: d.labels || [], highlight: d.highlight } }, () => {
      c.hline(plot.x, base, plot.w, c.fg, 1);
      prices.forEach((value, index) => {
        const height = Math.max(2, Math.round(((value - lo) / span) * (plot.h - headroom)));
        const current = index === d.highlight;
        // Aktuální interval akcentem; dražší než průměr plně, levnější rastrem.
        let fill = current ? c.hot : (value >= average ? c.fg : c.shade("mid"));
        // Barevné displeje: levné třetiny zeleně, drahé červeně, aktuální interval modře.
        if (c.colorOk) fill = current ? c.info : value <= lo + span / 3 ? c.ok : value >= lo + span * 2 / 3 ? c.bad : c.fg;
        const x = x0 + index * pitch;
        c.rect(x, base - height, barW, height, fill);
        if (current) {
          const mid = x + Math.floor(barW / 2);
          [4, 3, 2, 1, 0].forEach((half, step) => c.rect(mid - half, base - height - 8 + step, half * 2 + 1, 1, c.fg));
        }
      });
      (d.labels || []).forEach((text, index) => {
        if (!text) return;
        const x = x0 + index * pitch + barW / 2;
        c.text(text, Math.min(plot.x + plot.w - 6, Math.max(plot.x + 4, x)), plot.y + plot.h + 4, label, { v: "top", anchor: "middle" });
      });
    });
  };

  const stat = (rect, icon, name, value) => {
    const ip = c.iconSize(16);
    c.icon(icon, rect.x + ip / 2, rect.y + capOf(label) / 2, ip);
    c.text(name, rect.x + ip + 4, rect.y + capOf(label) / 2, label, { maxW: rect.w - ip });
    c.text(isBlank(value) ? "–" : value, rect.x, rect.y + capOf(label) + 6, small, { v: "top", maxW: rect.w });
  };

  const hero = (rect) => {
    const size = Math.min(snapSize(rect.h / 0.716, -1), c.fitFigure(number, unitText, 999, rect.w, 14));
    c.figure(number, unitText, rect.x, rect.y + capOf(size), size, { v: "base", maxW: rect.w, color: c.hotText, unitColor: c.ink, unitSize: snapSize(Math.max(11, size * 0.3), -1) });
  };

  if (c.shape === "wide" || c.shape === "land") {
    const [left, right] = cols(area, [0.46, 0.54], g);
    const [top, mid, bottom] = rows(left, [0.14, 0.4, 0.46], g / 2);
    header(c, top, { icon: "flash", title: "Cena elektřiny" });
    hero({ ...mid, h: Math.min(mid.h, c.fs(30) * 0.8) > 0 ? mid.h : mid.h });
    const [a, b] = cols(bottom, [1, 1], g / 2);
    // Údaje MIN/MAX sedí dole na úrovni osy grafu; graf začíná pod úrovní nadpisu, ne u horní hrany.
    const statH = capOf(label) + 6 + capOf(small);
    const low = (cell) => ({ ...cell, y: cell.y + Math.max(0, cell.h - statH), h: Math.min(cell.h, statH) });
    stat(low(a), "arrow-down-bold", "MIN", d.min);
    stat(low(b), "arrow-up-bold", "MAX", d.max);
    const drop = top.h + Math.round(g / 2);
    const plotRect = { x: right.x, y: right.y + drop, w: right.w, h: right.h - drop };
    if (hasChart) chart(plotRect); else c.frame(plotRect.x, plotRect.y, plotRect.w, plotRect.h);
  } else {
    const tall = c.shape === "tall";
    const [top, mid, strip, rest] = rows(area, tall ? [0.07, 0.17, 0.13, 0.63] : [0.09, 0.22, 0.14, 0.55], g);
    header(c, top, { icon: "flash", title: "Cena elektřiny" });
    hero(mid);
    const [a, b] = cols(strip, [1, 1], g / 2);
    stat(a, "arrow-down-bold", "MIN", d.min);
    stat(b, "arrow-up-bold", "MAX", d.max);
    if (hasChart) chart(rest);
  }
}
