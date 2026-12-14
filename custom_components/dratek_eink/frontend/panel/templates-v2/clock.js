// Nová kolekce: "Hodiny a datum" - velké číslice, den v týdnu, datum a svátek.
import { inset, isBlank, capOf, capital } from "./kit.js";

export const template = {
  catalog: {
    id: "v2_clock",
    number: "05",
    category: "time",
    title: "Hodiny a datum",
    keywords: ["hodiny", "čas", "datum", "svátek", "den", "digitální"],
    options: [
      ["dark", "Tmavý styl", "Bílé číslice na černém pozadí. Černá plocha je na e-inku klidná a čitelná i zdálky.", false],
      ["weekday", "Zobrazit den v týdnu", "Den v týdnu se bere z hodin v okamžiku odeslání; při automatickém obnovování se mění jen čas, datum a svátek.", true],
    ],
    // Vše jsou interní údaje Home Assistantu (nepotřebují entitu).
    variables: [
      ["clock-outline", "Čas"],
      ["calendar-outline", "Datum"],
      ["cake-variant-outline", "Svátek"],
    ],
  },
  prepared: true,
  setup: {
    summary: "Velké hodiny s datem a svátkem. Nepotřebuje žádnou entitu ani integraci: čas, datum a svátek se berou z hodin Home Assistantu.",
    integrations: [],
    steps: [
      "Vyberte šablonu a pošlete ji na displej. Není nic dalšího k nastavení.",
      "Přepínačem Tmavý styl otočíte barvy (bílé číslice na černém).",
      "Chcete-li, aby se čas měnil sám, zapněte v Automatice obnovování; e-ink se při každé minutě přebarvuje, proto doporučujeme interval 15 až 60 minut.",
    ],
    note: "E-ink displej se nehodí na minutovou přesnost: čas je správný v okamžiku zápisu. Den v týdnu se při automatickém obnovování nemění (bere se z posledního ručního odeslání); datum a svátek se mění.",
  },
  design: ({ v, option }) => {
    const now = new Date();
    const weekday = new Intl.DateTimeFormat("cs-CZ", { weekday: "long" }).format(now);
    return [{
      v2: {
        id: "v2_clock",
        icons: ["cake-variant-outline", "calendar-outline"],
        data: {
          dark: option("dark"),
          showWeekday: option("weekday"),
          weekday: weekday.charAt(0).toLocaleUpperCase("cs") + weekday.slice(1),
          time: v(0, "12:45"),
          date: v(1, "28. října"),
          name: v(2, "Jana"),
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
  const time = isBlank(d.time) ? "--:--" : String(d.time);
  const name = isBlank(d.name) ? "" : String(d.name);
  const small = c.fs(14);
  const label = c.fs(10);
  const wide = c.shape === "wide" || c.shape === "land";

  // záhlaví: den v týdnu (akcent) vlevo, svátek vpravo
  const topH = capOf(label) + 2;
  if (d.showWeekday && d.weekday) c.text(String(d.weekday).toLocaleUpperCase("cs"), area.x, area.y, label, { v: "top", color: c.hotText, maxW: area.w * 0.6 });
  if (name) {
    const text = String(name);
    const iw = c.iconSize(16);
    const w = c.measure(text, label, true);
    c.text(text, area.x + area.w, area.y, label, { v: "top", anchor: "end", maxW: area.w * 0.5 });
    c.icon("cake-variant-outline", area.x + area.w - Math.min(w, area.w * 0.5) - iw / 2 - 4, area.y + topH / 2 - 1, iw);
  }
  // patička: datum
  const dateH = capOf(small);
  const dateBase = area.y + area.h;
  const hero = { x: area.x, y: area.y + topH + g + 2, w: area.w, h: area.h - topH - g - dateH - g - 4 };
  c.hero(time, hero, { align: wide ? "start" : "middle", v: "mid" });
  if (!isBlank(d.date)) c.text(String(d.date), wide ? area.x : area.x + area.w / 2, dateBase, small, { v: "base", anchor: wide ? "start" : "middle", maxW: area.w });
}
