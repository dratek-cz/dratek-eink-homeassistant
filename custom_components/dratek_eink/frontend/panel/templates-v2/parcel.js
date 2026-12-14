// Everything about the "Zásilka" (Parcel tracking) display template.
import { inset, cols, rows, isBlank, capOf, snapSize } from "./kit.js";
import { header, factRows } from "./parts.js";

export const template = {
  catalog: {
    id: "parcel",
    number: "18",
    category: "info",
    title: "Zásilka",
    keywords: ["zásilka", "balík", "doprava", "doručení", "sledování", "pošta"],
    options: [[
      "dark",
      "Tmavý styl",
      "Bílé písmo na černém pozadí. Vhodné pro displeje, které jsou vidět zdálky nebo v šeru.",
      false,
    ]],
    variables: [
      ["package-variant", "Stav zásilky"],
      ["barcode", "Sledovací číslo"],
      ["map-marker-path", "Průběh dopravy"],
      ["clock-outline", "Čas doručení"],
    ],
  },
  prepared: true,
  setup: {
    summary: "Přepravní štítek se stavem zásilky, svislou cestou balíku a samostatným doručovacím oknem.",
    integrations: [
      { name: "17TRACK", oneOf: "Sledování zásilky", domain: "sensor", core: true, why: "Součást Home Assistantu - sleduje zásilky napříč desítkami dopravců podle sledovacího čísla, dodá senzor se stavem (Připraveno k odeslání, Na cestě, Doručeno, ...)." },
      { name: "Vlastní REST senzor u dopravce", oneOf: "Sledování zásilky", domain: "sensor", why: "Pokud váš dopravce (např. Zásilkovna, PPL, DPD) 17TRACK nepodporuje, lze stav parsovat z jeho veřejného API vlastním REST senzorem." },
    ],
    steps: [
      "Přidejte integraci 17TRACK v Nastavení → Zařízení a služby a zadejte sledovací číslo zásilky.",
      "V Nastavit přiřaďte Stav zásilky k senzoru 17TRACK a Sledovací číslo buď ke stejnému senzoru (pokud ho vrací jako atribut), nebo pomocníku typu text.",
      "Čas doručení vyplňte, jen pokud to dopravce poskytuje jako časové okno - jinak zůstane ukázková hodnota.",
    ],
    note: "Čtyři kolečka Převzato/Depo/Rozvoz/Doručeno pod textem jsou pevná grafika - první tři vždy vypadají hotová a poslední vždy nedokončené, bez ohledu na skutečný stav zásilky. Jen prostřední popisek (výchozí \"Rozvoz\") lze přepsat na aktuální krok textem, samotné odškrtnutí se nemění.",
  },
  design: ({ v, option }) => [{
    v2: {
      id: "parcel",
      icons: ["package-variant-closed", "map-marker-path", "clock-outline", "truck-delivery-outline"],
      data: { dark: option("dark"), status: v(0, "NA CESTĚ"), code: v(1, "RR 458 921 730 CZ"), path: v(2, "Rozvoz"), when: v(3, "13–15 h") },
    },
    h: 1,
    pixelPerfect: true,
  }],
};

// Zásilka: stav velkým písmem, číslo zásilky pod ním; průběh a čas doručení jako řádky.
export function draw(c, d) {
  const g = c.grid();
  const area = inset({ x: 0, y: 0, w: c.w, h: c.h }, g);
  const label = c.fs(10);
  const headH = Math.max(capOf(label), c.iconSize(24));
  header(c, { x: area.x, y: area.y, w: area.w, h: headH }, { icon: "package-variant-closed", title: "Zásilka", accent: true });
  const body = { x: area.x, y: area.y + headH + g, w: area.w, h: area.h - headH - g };
  const wide = c.shape === "wide" || c.shape === "land";
  const [main, side] = wide ? cols(body, [0.55, 0.45], g * 1.5) : rows(body, [0.58, 0.42], g);
  if (wide) c.vline(side.x - g * 0.75, body.y, body.h, c.fg, 1);
  const status = isBlank(d.status) ? "–" : String(d.status).toLocaleUpperCase("cs");
  const codeSize = c.fs(14);
  const size = c.fit(status, snapSize((main.h - capOf(codeSize) - g) / 0.716, -1), main.w, true, 14);
  const stack = capOf(size) + g + capOf(codeSize);
  const top = main.y + Math.max(0, Math.round((main.h - stack) / 2));
  c.text(status, main.x, top + capOf(size), size, { v: "base", maxW: main.w, color: c.hotText, minSize: 14 });
  if (!isBlank(d.code)) c.text(String(d.code), main.x, top + capOf(size) + g + capOf(codeSize), codeSize, { v: "base", maxW: main.w, minSize: 11 });
  factRows(c, side, [
    { icon: "map-marker-path", label: "Průběh", value: d.path },
    { icon: "clock-outline", label: "Doručení", value: d.when, accent: true },
  ]);
}
