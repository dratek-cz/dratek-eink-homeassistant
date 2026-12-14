// Nová kolekce: "Wi-Fi pro hosty" - QR kód a údaje sítě.
import qrcode from "../../qrcode-generator.js";
import { inset, cols, rows, isBlank, capOf, snapSize, GOOD_SIZES } from "./kit.js";

export const template = {
  catalog: {
    id: "wifi",
    number: "09",
    category: "info",
    title: "Wi-Fi pro hosty",
    keywords: ["wifi", "wi-fi", "qr", "heslo", "síť", "hosté"],
    manualValues: true,
    variables: [
      ["wifi", "Název sítě"],
      ["key-outline", "Heslo"],
    ],
  },
  prepared: true,
  setup: {
    summary: "Velký skenovatelný QR kód vytvořený přímo ze zadaného názvu sítě a hesla; obě hodnoty lze případně napojit i na entity Home Assistantu.",
    integrations: [],
    steps: [
      "V Nastavit napište skutečný název sítě a heslo přímo do polí Ruční hodnota (bez uvozovek a mezer na konci).",
      "QR kód se z obou hodnot vygeneruje automaticky.",
      "Chcete-li údaje měnit automatizací, nechte ruční pole prázdné a vyberte místo nich entity nebo textové pomocníky Home Assistantu.",
    ],
    note: "QR kód počítá s běžným zabezpečením WPA/WPA2 - pro otevřenou síť bez hesla nebo síť s WPA3 v enterprise režimu se kód nemusí naskenovat správně, i když text pod ním bude čitelný. Název sítě i heslo mají každý vlastní řádek a písmo se zmenšuje tak, aby se vešly celé: do 31 znaků se vejdou i na nejmenší cenovku, delší hesla potřebují panel od 280×480 výš. Na štítku na šířku (296×128) je kód vedle údajů a vyjde asi 8 mm, což je na hraně čitelnosti - pro časté skenování použijte raději štítek na výšku nebo větší."
  },
  design: ({ v }) => [{
    v2: {
      id: "wifi",
      icons: ["wifi", "key-outline", "qrcode-scan"],
      data: { ssid: v(0, "Domaci_Wifi_Hoste"), password: v(1, "Heslo-1234-xyz") },
    },
    h: 1,
    pixelPerfect: true,
  }],
};

const escapeWifi = (value) => String(value).replace(/([\;,:"])/g, "\\$1");

function qrModules(text, level) {
  try {
    const code = qrcode(0, level);
    code.addData(text);
    code.make();
    const n = code.getModuleCount();
    return { n, dark: (r, col) => code.isDark(r, col) };
  } catch (_error) { return null; }
}

export function draw(c, d) {
  const g = c.grid();
  const area = inset({ x: 0, y: 0, w: c.w, h: c.h }, g);
  const ssid = isBlank(d.ssid) ? "" : String(d.ssid);
  const pass = isBlank(d.password) ? "" : String(d.password);
  const payload = ssid ? `WIFI:T:${pass ? "WPA" : "nopass"};S:${escapeWifi(ssid)};${pass ? `P:${escapeWifi(pass)};` : ""};` : "";
  const qr = payload ? qrModules(payload, "L") : null;

  // QR: vždy černé moduly na bílém poli s ochranným okrajem; celé buňky po pixelech.
  const drawQr = (rect) => {
    if (!qr) { c.frame(rect.x, rect.y, Math.min(rect.w, rect.h), Math.min(rect.w, rect.h)); return; }
    const quiet = 2;
    const side = Math.min(rect.w, rect.h);
    const cell = Math.max(1, Math.floor(side / (qr.n + quiet * 2)));
    const frame = cell * (qr.n + quiet * 2);
    const fx = Math.round(rect.x + (rect.w - frame) / 2);
    const fy = Math.round(rect.y + (rect.h - frame) / 2);
    c.rect(fx, fy, frame, frame, "#ffffff", { stroke: c.dark ? null : c.fg, sw: 1 });
    let path = "";
    for (let r = 0; r < qr.n; r += 1) for (let col = 0; col < qr.n; col += 1) if (qr.dark(r, col)) path += `M${fx + cell * quiet + col * cell} ${fy + cell * quiet + r * cell}h${cell}v${cell}h${-cell}z`;
    c.path(path, "#000000");
    c.boxes.push({ name: "qr", x0: fx, x1: fx + frame, y0: fy, y1: fy + frame, size: 99, group: "qr", icon: true });
  };

  // Údaj: ikona + popisek, pod ním hodnota největším písmem, které se vejde (nejvýš 2 řádky).
  const field = (rect, icon, label, value, accent) => {
    const labelSize = c.fs(10);
    const ip = c.iconSize(rect.h > 60 ? 24 : 16);
    const head = Math.max(ip, capOf(labelSize));
    c.icon(icon, rect.x + ip / 2, rect.y + head / 2, ip, accent ? c.hot : c.ink);
    c.text(label, rect.x + ip + g / 2, rect.y + head / 2, labelSize, { maxW: rect.w - ip - g / 2 });
    const room = rect.h - head - g / 2;
    let size = c.fs(18);
    let lines = c.wrap(value || "–", size, rect.w, 2);
    for (let guard = 0; guard < 800; guard += 1) {
      lines = c.wrap(value || "–", size, rect.w, 2);
      const need = lines.length * capOf(size) + (lines.length - 1) * Math.round(size * 0.5);
      const widest = Math.max(...lines.map((line) => c.measure(line, size, true)));
      if ((need <= room && widest <= rect.w) || size <= 11) break;
      const index = GOOD_SIZES.indexOf(size);
      size = index > 0 ? GOOD_SIZES[index - 1] : size - 1;
    }
    const lh = Math.round(size * 1.3);
    lines.forEach((line, index) => c.text(line, rect.x, rect.y + head + g / 2 + index * lh, size, { v: "top", maxW: rect.w }));
  };

  if (c.shape === "wide" || c.shape === "land") {
    const side = Math.min(area.h, area.w * 0.46);
    const [left, right] = cols(area, [side, area.w - side - g], g);
    drawQr(left);
    const parts = rows(right, [1, 1], g);
    field(parts[0], "wifi", "SÍŤ", ssid, false);
    field(parts[1], "key-outline", "HESLO", pass, true);
  } else {
    const [top, bottom] = rows(area, c.shape === "tall" ? [0.5, 0.5] : [0.58, 0.42], g);
    drawQr(top);
    const [a, b] = rows(bottom, [1, 1], g / 2);
    field(a, "wifi", "SÍŤ", ssid, false);
    field(b, "key-outline", "HESLO", pass, true);
  }
}
