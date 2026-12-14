// Domácí přehled: nejdůležitější údaje o domě a místnosti na jedné obrazovce.
// Sjednocuje dřívější šablony „Dům“, „Obývák“ a „Domácí přehled“. Teplota a vlhkost jsou
// vždy; CO₂, světla a zámky přibudou, jakmile jsou napojené.
import { inset } from "./kit.js";
import { tiles } from "./parts.js";

export const template = {
  catalog: {
    id: "home",
    number: "10",
    category: "home",
    title: "Domácí přehled",
    keywords: ["dům", "domov", "obývák", "místnost", "teplota", "vlhkost", "co2", "světla", "zámky", "ovzduší"],
    options: [[
      "dark",
      "Tmavý styl",
      "Bílé písmo na černém pozadí. Vhodné pro displeje, které jsou vidět zdálky nebo v šeru.",
      false,
    ]],
    // POŘADÍ JE TRVALÉ (klíč vazby se odvozuje z indexu a popisku).
    variables: [
      ["thermometer", "Teplota"],
      ["water-percent", "Vlhkost"],
      ["lightbulb-on-outline", "Světla"],
      ["lock-outline", "Zámky"],
      ["air-filter", "CO₂"],
    ],
  },
  prepared: true,
  setup: {
    summary: "Přehled domu nebo jedné místnosti: teplota, vlhkost a podle potřeby CO₂, světla a zámky. Teplota, vlhkost, světla a zámky v jedné dlaždicové přehledce - rychlý přehled celé domácnosti na jednom místě.",
    integrations: [
      { name: "Senzory teploty a vlhkosti", domain: "sensor", why: "Cokoli s device_class temperature a humidity – Zigbee, ESPHome, Bluetooth, Wi-Fi teploměry." },
      { name: "Světla", domain: "light", why: "Jakákoli integrace osvětlení (Zigbee2MQTT, Z-Wave, Shelly, Philips Hue, ...) - dodá entity light.*." },
      { name: "Zámky", domain: "lock", why: "Chytré zámky s integrací do Home Assistantu dodají entity lock.*." },
    ],
    steps: [
      "Přetáhněte šablonu na displej; senzory se přiřadí podle svého device_class, světla a zámky podle domény.",
      "V Nastavit zkontrolujte, že u každé dlaždice sedí správná místnost - v domě s víc senzory stejného typu šablona vezme první nalezený.",
    ],
    note: "Údaj Světla zobrazuje stav jedné vybrané entity light.* (zapnuto/vypnuto), ne počet svítících světel v domě - pro počet potřebujete skupinu světel (light group) nebo šablonový senzor, který počet spočítá.",
  },
  design: ({ v, option, bound }) => [{
    v2: {
      id: "home",
      icons: ["thermometer", "water-percent", "lightbulb-on-outline", "lock-outline", "air-filter"],
      data: {
        dark: option("dark"),
        temp: v(0, "23,5 °C"),
        hum: v(1, "46 %"),
        lights: v(2, "Vypnuto"),
        locks: v(3, "Zamčeno"),
        co2: v(4, "812 ppm"),
        bound: [bound(0), bound(1), bound(2), bound(3), bound(4)],
      },
    },
    h: 1,
    pixelPerfect: true,
  }],
};

export function draw(c, d) {
  const g = c.grid();
  const area = inset({ x: 0, y: 0, w: c.w, h: c.h }, g);
  const [t, h2, l, k, co] = d.bound || [];
  // Bez jediného napojení (galerie) ukazuje teplota, vlhkost a CO₂; jinak to, co je napojené.
  const sample = !(t || h2 || l || k || co);
  const items = [
    { icon: "thermometer", label: "Teplota", value: d.temp, accent: true },
    { icon: "water-percent", label: "Vlhkost", value: d.hum },
  ];
  if (sample || co) items.push({ icon: "air-filter", label: "CO₂", value: d.co2 });
  if (l) items.push({ icon: "lightbulb-on-outline", label: "Světla", value: d.lights });
  if (k) items.push({ icon: "lock-outline", label: "Zámky", value: d.locks });
  let columns = items.length;
  if (c.shape === "tall" || c.shape === "square") columns = items.length > 3 ? 2 : 1;
  else if (items.length > 3) columns = items.length === 4 ? 2 : 3;
  tiles(c, area, items, { cols: columns });
}
