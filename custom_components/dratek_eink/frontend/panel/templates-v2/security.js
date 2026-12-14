// Zabezpečení: stav alarmu a přehled dveří, oken, pohybu, zámku a garáže.
// Jediná šablona zabezpečení a otvorů (nahrazuje „Zabezpečení“ i „Dveře, okna a zámky“).
// Barva neříká nic o stavu (ten by po automatickém obnovení zestárl): stav je vždy text.
import { inset, cols, rows, isBlank, capOf, snapSize } from "./kit.js";
import { header } from "./parts.js";

const SLOTS = [
  { icon: "door-closed-lock", label: "Dveře" },
  { icon: "window-closed", label: "Okna" },
  { icon: "motion-sensor", label: "Pohyb" },
  { icon: "lock-outline", label: "Zámek" },
  { icon: "garage-variant", label: "Garáž" },
];

export const template = {
  catalog: {
    id: "security",
    number: "12",
    category: "home",
    title: "Zabezpečení",
    keywords: ["alarm", "dveře", "okna", "zámek", "garáž", "pohyb", "zabezpečení", "otevřeno", "zavřeno"],
    options: [[
      "dark",
      "Tmavý styl",
      "Bílé písmo na černém pozadí.",
      false,
    ]],
    variables: [
      ["shield-lock-outline", "Režim alarmu"],
      ["door-closed-lock", "Dveře"],
      ["window-closed", "Okna"],
      ["motion-sensor", "Pohyb"],
      ["lock-outline", "Zámek"],
      ["garage-variant", "Dveře garáž"],
    ],
  },
  prepared: true,
  setup: {
    summary: "Výrazný stav alarmu a přehled dveří, oken, pohybu, zámku a garáže: ikona, název a skutečný text stavu entity (Zamčeno, Otevřeno, Klid ...). Zobrazí se jen to, co je napojené.",
    integrations: [
      { name: "Manual Alarm Control Panel", oneOf: "Ústředna alarmu", domain: "alarm_control_panel", core: true, why: "Alarm přímo v Home Assistantu bez fyzické ústředny, konfiguruje se v configuration.yaml. Vhodné pro vyzkoušení nebo když jinou ústřednu nemáte." },
      { name: "Integrace vaší ústředny", oneOf: "Ústředna alarmu", domain: "alarm_control_panel", why: "Jablotron, Alarmo, Konnected, Verisure a další - každá dodá vlastní entitu alarm_control_panel.*." },
      { name: "Kontakty dveří a oken, detektor pohybu", domain: "binary_sensor", why: "Jakékoli Zigbee/Z-Wave/Wi-Fi čidlo s device_class door, window nebo motion." },
    ],
    steps: [
      "Zprovozněte ústřednu alarmu, nebo použijte Manual Alarm Control Panel pro začátek.",
      "Přidejte kontakty dveří, oken a detektor pohybu (stačí po jednom od každého typu - více senzorů stejného typu šablona nesčítá).",
      "V Nastavit zkontrolujte přiřazení; stavy se zobrazí česky (Zamčeno/Odemčeno, Otevřeno/Zavřeno, Pohyb/Klid).",
    ],
    note: "Text stavu se při automatickém obnovování aktualizuje; barevné zvýraznění (alarm) je pevné a nezávisí na stavu, proto nikdy neukazuje zastaralý poplach.",
  },
  design: ({ v, option, bound }) => [{
    v2: {
      id: "security",
      icons: ["shield-lock-outline", ...SLOTS.map((slot) => slot.icon)],
      data: {
        dark: option("dark"),
        alarm: v(0, "ZAPNUTO"),
        states: [v(1, "Zamčeno"), v(2, "Zavřeno"), v(3, "Klid"), v(4, "Zamčeno"), v(5, "Zavřeno")],
        bound: [bound(0), bound(1), bound(2), bound(3), bound(4), bound(5)],
      },
    },
    h: 1,
    pixelPerfect: true,
  }],
};

export function draw(c, d) {
  const g = c.grid();
  const area = inset({ x: 0, y: 0, w: c.w, h: c.h }, g);
  const b = d.bound || [];
  const sample = !b.some(Boolean);
  const hasAlarm = sample || b[0];
  // Bez napojení (galerie) ukazuje alarm a první tři údaje; jinak jen napojené.
  const items = SLOTS.map((slot, index) => ({ ...slot, value: d.states?.[index], on: sample ? index < 3 : b[index + 1] })).filter((item) => item.on);
  const wide = c.shape === "wide" || c.shape === "land";

  const hero = (rect) => {
    const label = c.fs(10);
    const ip = c.iconSize(rect.h > 80 ? 32 : 24);
    const head = Math.max(ip, capOf(label));
    c.icon("shield-lock-outline", rect.x + ip / 2, rect.y + head / 2, ip, c.hot);
    c.text("ALARM", rect.x + ip + g / 2, rect.y + head / 2, label, { maxW: rect.w - ip });
    const text = isBlank(d.alarm) ? "–" : String(d.alarm).toLocaleUpperCase("cs");
    const room = { x: rect.x, y: rect.y + head + g, w: rect.w, h: rect.h - head - g };
    const size = Math.min(snapSize(room.h / 0.716, -1), c.fit(text, 999, room.w, true, 12));
    const base = room.y + Math.round((room.h + capOf(size)) / 2);
    c.text(text, room.x, base, size, { v: "base", maxW: room.w, color: c.hotText, minSize: 12 });
  };

  const list = (rect) => {
    if (!items.length) return;
    const rowH = Math.min(Math.floor(rect.h / items.length), c.grid(4));
    const total = rowH * items.length;
    const top = rect.y + (wide ? Math.round((rect.h - total) / 2) : 0);
    const size = c.fs(14);
    const ip = c.iconSize(Math.min(32, rowH - 4));
    items.forEach((item, index) => {
      const y = top + index * rowH;
      if (index > 0) c.hline(rect.x, y, rect.w, c.fg, 1);
      const cy = y + rowH / 2;
      c.icon(item.icon, rect.x + ip / 2, cy, ip);
      c.text(item.label, rect.x + ip + g / 2, cy, size, { maxW: rect.w * 0.45 });
      c.text(isBlank(item.value) ? "–" : String(item.value), rect.x + rect.w, cy, size, { anchor: "end", maxW: rect.w * 0.5 - ip, minSize: 11 });
    });
  };

  if (wide) {
    if (hasAlarm) {
      const [left, right] = cols(area, [0.4, 0.6], g * 1.5);
      c.vline(right.x - g * 0.75, area.y, area.h, c.fg, 1);
      hero(left);
      list(right);
    } else list(area);
  } else if (hasAlarm) {
    const [top, rest] = rows(area, [0.34, 0.66], g);
    hero(top);
    list(rest);
  } else list(area);
}
