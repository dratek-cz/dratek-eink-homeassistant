// Everything about the "Stav serveru" (Server status) display template.
import { inset, rows, isBlank, capOf } from "./kit.js";
import { header, tiles } from "./parts.js";

export const template = {
  catalog: {
    id: "server",
    number: "19",
    category: "info",
    title: "Stav serveru",
    keywords: ["server", "cpu", "ram", "disk", "nas", "provoz", "monitoring"],
    options: [[
      "dark",
      "Tmavý styl",
      "Bílé písmo na černém pozadí. Vhodné pro displeje, které jsou vidět zdálky nebo v šeru.",
      false,
    ]],
    variables: [
      ["server-network", "Dostupnost"],
      ["chip", "CPU"],
      ["memory", "RAM"],
      ["harddisk", "Disk"],
      ["thermometer", "Teplota"],
      ["clock-outline", "Doba provozu"],
    ],
  },
  prepared: true,
  setup: {
    summary: "Technická konzole se stavovým pruhem, čtyřmi živými ukazateli zátěže a dobou provozu.",
    integrations: [
      {
        name: "System Monitor",
        domain: "sensor",
        core: true,
        entityFriendlyNames: ["Processor use", "Memory use", "Disk use", "Processor temperature", "Vytížení procesoru", "Využití paměti"],
        why: "Zátěž procesoru, paměti a disku stroje, na kterém běží Home Assistant - jeden ze základních vestavěných monitorovacích nástrojů.",
      },
    ],
    steps: [
      "Přidejte integraci System Monitor v Nastavení → Zařízení a služby a při konfiguraci zaškrtněte Processor use, Memory use, Disk use a Processor temperature.",
      "Šablona zná anglické názvy System Monitoru (CPU → Processor use, RAM → Memory use) a entity si najde sama; otevřete Nastavit jen pro kontrolu nebo pokud máte v Home Assistantu senzorů stejného druhu víc.",
      "Dostupnost je volitelná - System Monitor sám o sobě dostupnost nehlásí (běží-li Home Assistant, běží i on); pro skutečné sledování jiného stroje použijte binary_sensor s device_class connectivity (např. z integrace Ping).",
    ],
  },
  design: ({ v, option }) => [{
    v2: {
      id: "server",
      icons: ["server", "chip", "memory", "harddisk", "thermometer", "clock-outline"],
      data: { dark: option("dark"), status: v(0, "ONLINE"), cpu: v(1, "24 %"), ram: v(2, "61 %"), disk: v(3, "73 %"), temp: v(4, "48 °C"), uptime: v(5, "18 dní") },
    },
    h: 1,
    pixelPerfect: true,
  }],
};

// Konzole serveru: stav nahoře vpravo, CPU / RAM / disk / teplota jako dlaždice, provoz dole.
export function draw(c, d) {
  const g = c.grid();
  const area = inset({ x: 0, y: 0, w: c.w, h: c.h }, g);
  const label = c.fs(10);
  const showUptime = !isBlank(d.uptime) && c.size !== "xs";
  const headH = Math.max(capOf(label), c.iconSize(24));
  header(c, { x: area.x, y: area.y, w: area.w, h: headH }, { icon: "server", title: "Server", right: isBlank(d.status) ? "" : String(d.status).toLocaleUpperCase("cs") });
  const footH = showUptime ? capOf(label) + g : 0;
  const body = { x: area.x, y: area.y + headH + g, w: area.w, h: area.h - headH - g - footH };
  const items = [
    { icon: "chip", label: "CPU", value: d.cpu },
    { icon: "memory", label: "RAM", value: d.ram },
    { icon: "harddisk", label: "Disk", value: d.disk },
    { icon: "thermometer", label: "Teplota", value: d.temp },
  ];
  tiles(c, body, items, { cols: c.shape === "tall" ? 1 : c.shape === "wide" ? 4 : 2, sep: c.shape !== "tall" });
  if (showUptime) c.text(`PROVOZ  ${d.uptime}`, area.x, area.y + area.h, label, { v: "base", maxW: area.w });
}
