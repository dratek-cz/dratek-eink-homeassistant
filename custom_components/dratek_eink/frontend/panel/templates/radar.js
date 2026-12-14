// Everything about the two "Meteoradar" display templates. Unlike every other
// template here they draw nothing from `variables`: the whole slot is ONE live
// image composed server-side (meteoradar_map.py) - a map over the entire display
// (hero), a message strip ("Déšť za 20 min", "Bez srážek", "Právě prší", "Bouřka",
// "Data nedostupná") and, in portrait, a two-hour precipitation timeline.
//   radar        - the chosen country or Europe, as large as the display allows
//   radar_local  - the surroundings of home with distance rings (50/100/200 km)
// The gallery thumbnails are pre-rendered samples (radar-sample.js) made by the
// very same renderer.
const INTEGRATIONS = [
  { name: "Met.no", domain: "weather", core: true, why: "Nepovinné: entita weather.* pomůže poznat sníh a bouřku podle Home Assistantu. Bez ní šablona funguje z radaru RainViewer a předpovědi Open-Meteo." },
];

function radarTemplate({ id, number, title, mode, summary, step1, step2 }) {
  return {
    catalog: { id, number, category: "weather", title, variables: [] },
    prepared: true,
    setup: {
      summary,
      integrations: INTEGRATIONS,
      steps: [
        step1,
        step2,
        "Poloha domova se bere automaticky z Nastavení → Systém → Obecné v Home Assistantu - nic se ručně nezadává.",
        "Čas příchodu srážek se počítá z předpovědi Open-Meteo (bez klíče, nejvýše jednou za 10 minut) a z radaru RainViewer (snímky mapy, nejvýše jednou za 10 minut) - častější odesílání na displej by nepřineslo novější údaje.",
      ],
      note: "Intenzita: slabé srážky jsou tečky nebo světlá barva, střední plná plocha, silné červená plocha (na černobílém displeji hustší černá). Šipky ukazují, kam se srážky přesouvají (počítá se z posledních snímků radaru); když nikde neprší, ukážou vítr z předpovědi. Bouřka se hlásí jen podle předpovědi počasí nebo entity weather.* - blesky se neměří, proto bez vzdálenosti. Když údaje chybí, displej ukáže „Data nedostupná“. Radar i předpověď jsou odhad, ne záruka.",
    },
    design: () => [
      { radarMap: true, radarMode: mode, bleed: true, pixelPerfect: true, h: 1 },
    ],
  };
}

export const template = radarTemplate({
  id: "radar",
  number: "23",
  title: "Meteoradar – stát / Evropa",
  mode: "country",
  summary: "Mapa státu (nebo celé Evropy) přes celý displej, srážky z radaru, šipky směru, kterým se srážky pohybují, značka domova a pod mapou jedna věta: „Déšť za 20 min“, „Bez srážek“, „Právě prší“, „Bouřka“ nebo „Data nedostupná“. Čas radaru a legenda jsou malé štítky u mapy. Na výšku je mapa nahoře a pod ní sdělení a časová osa srážek na 2 hodiny. Údaje i mapu integrace stahuje a kreslí sama.",
  step1: "Přetáhněte šablonu Meteoradar – stát / Evropa na displej – mapa zabere celou plochu, dole je pruh se sdělením (na výšku sdělení a časová osa pod mapou).",
  step2: "V Nastavit vyberte oblast (stát, Střední Evropu nebo celou Evropu) a podle chuti vypněte šipky směru proudění.",
});

export const templateLocal = radarTemplate({
  id: "radar_local",
  number: "24",
  title: "Meteoradar – okolí",
  mode: "local",
  summary: "Okolí domova přes celý displej: domek uprostřed, kruhy vzdálenosti s popisky, hranice států, blízká města, srážky z radaru a šipky směru, kterým se srážky pohybují. Dosah mapy zvolíte 50, 100 nebo 200 km. Pod mapou je jedna věta: „Déšť za 20 min“, „Bez srážek“, „Právě prší“, „Bouřka“ nebo „Data nedostupná“. Na výšku je mapa nahoře a pod ní sdělení a časová osa srážek na 2 hodiny.",
  step1: "Přetáhněte šablonu Meteoradar – okolí na displej – domov je uprostřed mapy, dole je pruh se sdělením (na výšku sdělení a časová osa pod mapou).",
  step2: "V Nastavit vyberte dosah mapy (50, 100 nebo 200 km) a podle chuti vypněte šipky směru proudění.",
});
