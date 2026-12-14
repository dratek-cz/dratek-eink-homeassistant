// Things the first redesign pass took away from the panel and that a customer
// (or the person who installs it for one) still expects to find - brought back in
// the new look and kept out of the way (design-proposal/PARITA.md lists them all):
//
//   - a language switch (CS | EN) in the top bar,
//   - a help button that explains the page you are on (and starts the wizard),
//   - the sort order and grid / list switch of the display overview and the
//     route lock of the connection map (their markup lives in panel-overview and
//     panel-map; the styles and the bindings are here).
//
// English wording for every new string is registered at the bottom, so the
// language pass in panel-i18n.mixin.js translates them like the rest.

import { registerRedesignStrings } from "./panel-i18n-redesign.js?v=redesign-22-cp1";

export const parityMixin = {
  _helpDefinition() {
    const tab = this._activeTab;
    const sub = this._gatewaySubtab;
    const definitions = {
      devices: ["Displeje", "Přehled všech displejů, které Home Assistant našel. Hledejte, řaďte nebo přepněte mřížku na seznam, zkontrolujte baterii a signál, displej přejmenujte nebo ho otevřete a pošlete na něj obsah."],
      "display-settings": ["Detail displeje", "Vyberte, co se má zobrazit, doplňte údaje a pošlete to na displej. Adresu, trasu zápisu, import šablon a editor najdete dole v části Pokročilé a technické informace."],
      automations: ["Automatické aktualizace", "Zapněte, aby se displej aktualizoval sám, a vyberte, jak často. Další možnosti jsou u každého displeje v Pokročilém nastavení."],
      queue: ["Odesílání", "Co se právě posílá na displeje, co čeká a jak to dopadlo. U položky otevřete podrobnosti a log. Nahoře jsou filtry, hledání, stažení protokolu a vyčištění historie. Automatické aktualizace displejů jsou na druhé záložce."],
      gateways: ["Gatewaye", "Gateway je krabička, která posílá obsah na displeje i přes zdi. Tady je najdete v síti, přidáte, přejmenujete, zkontrolujete jejich stav a aktualizujete."],
      topology: ["Mapa připojení", "Ukazuje, přes kterou gateway nebo Bluetooth se který displej obsluhuje. V seznamu s trasami můžete displej zamknout na pevnou gateway."],
      advanced: ["Pokročilé", "Věci, které běžně nepotřebujete: editor šablon, podrobný protokol, firmware gatewayí, správa šablon a obrázků, technické údaje, jazyk a vzhled."],
    };
    if (tab === "gateways" && (sub === "discover" || sub === "create")) {
      return sub === "discover"
        ? ["Najít gateway v síti", "Prohledá místní síť a nabídne gatewaye DRÁTEK, které ještě nemáte přidané. Stačí vybrat tu správnou."]
        : ["Nastavit gateway přes USB", "Nová gateway se připojí kabelem USB k počítači s tímto prohlížečem. Vyberte desku, zadejte Wi-Fi a nahrajte firmware."];
    }
    return definitions[tab] || definitions.devices;
  },

  _renderHelpButton() {
    const [title, text] = this._helpDefinition();
    const open = this._helpOpen === true;
    const label = open ? "Zavřít nápovědu" : "Nápověda k této stránce";
    return `<div class="help-menu"><button type="button" class="rail-icon-button ${open ? "is-open" : ""}" data-help-toggle aria-expanded="${open}" aria-haspopup="dialog" title="${label}" aria-label="${label}"><ha-icon icon="mdi:help-circle-outline"></ha-icon></button>
      ${open ? `<section class="help-pop" role="dialog" aria-label="Nápověda: ${this._escape(title)}"><h2>${this._escape(title)}</h2><p>${this._escape(text)}</p><div class="help-pop-actions"><button type="button" class="studio-btn is-primary-soft" data-help-wizard><ha-icon icon="mdi:school-outline"></ha-icon>Spustit průvodce prvního spuštění</button></div></section>` : ""}</div>`;
  },

  _renderLanguageSwitch() {
    const language = this._uiLanguage();
    const flags = {
      cs: `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><rect width="24" height="12" fill="#fff"/><rect y="12" width="24" height="12" fill="#d7141a"/><path d="M0 0L12 12L0 24Z" fill="#11457e"/></svg>`,
      en: `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><rect width="24" height="24" fill="#012169"/><path d="M0 0L24 24M24 0L0 24" stroke="#fff" stroke-width="4.4"/><path d="M0 0L24 24M24 0L0 24" stroke="#c8102e" stroke-width="1.6"/><path d="M12 0V24M0 12H24" stroke="#fff" stroke-width="6"/><path d="M12 0V24M0 12H24" stroke="#c8102e" stroke-width="3.4"/></svg>`,
    };
    const button = (value, label, title) => `<button type="button" class="lang-btn ${language === value ? "on" : ""}" data-language="${value}" aria-pressed="${language === value}" lang="${value}" title="${title}" aria-label="${title}"><span class="lang-flag">${flags[value]}</span><span class="lang-code">${label}</span></button>`;
    return `<div class="lang-switch" role="group" aria-label="Jazyk rozhraní">${button("cs", "CS", "Čeština")}${button("en", "EN", "English")}</div>`;
  },

  // The inks a display can show, as dots (and, with words, as a sentence): the same
  // answer the old bookmark strip on the card gave, but readable.
  _renderPaletteDots(device, withWords = false, cls = "is-inline") {
    const colors = this._displayInkList(device);
    const names = colors.map(([, label]) => label.toLowerCase());
    const text = `Podporuje: ${names.join(", ")}`;
    return `${this._renderInkStrip(colors.map(([ink]) => ink), cls, text)}${withWords ? `<span class="pal-words">${names.join(", ")}</span>` : ""}`;
  },

  _closeHelp(render = true) {
    if (!this._helpOpen) return;
    this._helpOpen = false;
    if (render) {
      this._render();
      this._paint();
    }
  },

  _bindParity() {
    const root = this.shadowRoot;
    root.querySelectorAll("[data-help-toggle]").forEach((button) => button.addEventListener("click", (event) => {
      event.stopPropagation();
      this._helpOpen = !this._helpOpen;
      this._render();
      this._paint();
    }));
    root.querySelectorAll("[data-advanced-routes]").forEach((button) => button.addEventListener("click", () => {
      this._mapView = "list";
      this._activeTab = "topology";
      this._render();
      this._paint();
    }));
    root.querySelectorAll("[data-help-wizard]").forEach((button) => button.addEventListener("click", (event) => {
      event.stopPropagation();
      this._helpOpen = false;
      if (typeof this._openWizard === "function") this._openWizard();
      else {
        this._render();
        this._paint();
      }
    }));
    // One listener for the life of the panel: a click outside the help, or Escape, closes it.
    if (!this._helpDismissBound) {
      this._helpDismissBound = true;
      root.addEventListener("click", (event) => {
        if (!this._helpOpen) return;
        if (event.target?.closest?.(".help-menu")) return;
        this._closeHelp();
      });
      this.addEventListener("keydown", (event) => {
        if (event.key === "Escape" && this._helpOpen) this._closeHelp();
      });
    }
  },
};

export const PARITY_CSS = `
/* ---- language switch and help in the top bar ---- */
.app-header .lang-switch{display:inline-flex;align-items:center;gap:2px;margin-right:var(--s1)}
.lang-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-width:44px;height:44px;padding:0 var(--s2);border:0;border-radius:var(--r-pill);background:none;color:var(--text-2);font-size:var(--fs-s);font-weight:700;letter-spacing:.02em;box-shadow:none;cursor:pointer}
.lang-btn:hover{background:var(--primary-soft);color:var(--primary-ink)}
.lang-btn.on{background:var(--primary-soft);color:var(--primary-ink)}
.lang-flag{display:inline-flex;flex:none;width:18px;height:18px;border-radius:50%;overflow:hidden;box-shadow:0 0 0 1px rgba(128,128,128,.5);opacity:.65}
.lang-flag svg{display:block}
.lang-btn.on .lang-flag,.lang-btn:hover .lang-flag{opacity:1}
.help-menu{position:relative;display:inline-flex}
.app-header .rail-icon-button.is-open{background:var(--primary-soft);color:var(--primary-ink)}
.help-pop{position:absolute;right:0;top:calc(100% + var(--s2));z-index:600;display:grid;gap:var(--s3);width:min(380px,calc(100vw - 32px));box-sizing:border-box;padding:var(--s4) var(--s5);border:1px solid var(--line);border-radius:var(--r-m);background:var(--surface);color:var(--text);box-shadow:var(--shadow-2)}
.help-pop h2{margin:0;font-size:var(--fs-l);line-height:1.3;text-transform:none;letter-spacing:0;color:var(--text)}
.help-pop p{margin:0;font-size:var(--fs-m);line-height:1.5;color:var(--text-2)}
.help-pop-actions{display:flex;flex-wrap:wrap;gap:var(--s2)}
.help-pop-actions .studio-btn{height:auto;min-height:44px;padding:var(--s2) var(--s4);white-space:normal;text-align:center}
:host([data-w~="m760"]) .app-header .lang-switch{margin-right:0}
:host([data-w~="m760"]) .help-pop{position:fixed;left:var(--s4);right:var(--s4);top:calc(var(--nav-h) + var(--s2));width:auto}

/* ---- Displeje: sort, grid / list ---- */
.studio-name-input{flex:1;min-width:0;height:44px;box-sizing:border-box;padding:0 var(--s3);border:2px solid var(--primary);border-radius:var(--r-s);background:var(--surface);color:var(--text);font:inherit;font-size:var(--fs-m);font-weight:700}
.studio-icon-btn.is-save{flex:none;background:var(--primary);color:var(--on-primary)}
.studio-icon-btn.is-save:hover{background:var(--primary-hover);color:var(--on-primary)}
.pal-strip{position:relative;display:flex;flex:none;overflow:hidden}
.pal-strip i{display:block;flex:1 1 0;min-width:0}
.pal-strip i.ink-black,.pal-strip i.ink-white{box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--text) 28%,transparent)}
.pal-strip.is-inline{height:8px;border-radius:var(--r-pill)}.pal-strip.is-inline i{flex:none;width:10px}
.pal-strip.is-tile{height:5px;width:48px;border-radius:var(--r-pill)}
/* Card inks: a floating rectangle centred under the status badge (badge centre = 10px inside the preview's right edge). */
.pal-strip.is-bookmark{position:absolute;z-index:2;right:18px;left:auto;top:52px;flex-direction:column;width:16px;height:72px;border-radius:var(--r-xs);box-shadow:var(--shadow-1)}
.pal-strip.pal-strip.is-bookmark i{flex:1 1 0;width:100%;height:auto;min-height:0;box-shadow:none}
.pal-strip.is-bookmark::after{content:"";position:absolute;inset:0;border-radius:inherit;pointer-events:none;box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--text) 26%,transparent)}
.studio-grid.mode-compact .studio-card>.pal-strip.is-bookmark{right:14px;top:48px;height:46px}
.pal-words{margin-left:var(--s2)}
.empty-state .studio-btn{margin-top:var(--s3)}



/* ---- Připojení > Seznam: the route list with its locks ---- */
.map-route-list{display:grid;gap:var(--s4);padding:var(--s5)}
.map-route-list .section-title{margin:0}
.map-route-list .section-title h2{margin:0;font-size:var(--fs-xl);text-transform:none;letter-spacing:0;color:var(--text)}
.map-route-list .section-title small{display:block;margin-top:var(--s1);font-size:var(--fs-m);line-height:1.5;color:var(--text-2)}

.map-route-list .connection-map{gap:var(--s3)}
.map-route-list .connection-group{--conn-accent:var(--primary);grid-template-columns:minmax(220px,290px) 32px minmax(0,1fr);padding:var(--s3) var(--s4);border:1px solid var(--line);border-left:4px solid var(--conn-accent);border-radius:var(--r-m);background:var(--surface-2);box-shadow:none}
.map-route-list .connection-group.is-local{--conn-accent:var(--primary-ink)}
.map-route-list .connection-group.is-unavailable{--conn-accent:var(--bad)}
.map-route-list .connection-hub{gap:var(--s3);padding:var(--s3);border-radius:var(--r-s);background:var(--surface)}
.map-route-list .connection-hub-copy small{font-size:var(--fs-xs);letter-spacing:.04em}
.map-route-list .connection-hub-copy strong{font-size:var(--fs-m)}
.map-route-list .connection-hub-meta{gap:var(--s1) var(--s3);font-size:var(--fs-s)}
.map-route-list .connection-hub-meta ha-icon{--mdc-icon-size:16px}
.map-route-list .connection-hub-copy small,.map-route-list .connection-hub-copy strong,.map-route-list .connection-hub-meta>span{overflow:visible;text-overflow:clip;white-space:normal;overflow-wrap:anywhere}
.map-route-list .connection-hub-state i{width:8px;height:8px}
.map-route-list .connection-hub-state.is-online{color:var(--ok)}.map-route-list .connection-hub-state.is-online i{background:var(--ok);box-shadow:none}
.map-route-list .connection-hub-state.is-offline{color:var(--bad)}.map-route-list .connection-hub-state.is-offline i{background:var(--bad)}
.map-route-list .connection-hub-state.is-unknown{color:var(--warn)}.map-route-list .connection-hub-state.is-unknown i{background:var(--warn)}
.map-route-list .connection-hub-drop{font-size:var(--fs-xs)}
.map-route-list .connection-hub-drop ha-icon{--mdc-icon-size:16px}
.map-route-list .connection-count{min-width:32px;height:32px;font-size:var(--fs-s)}
.map-route-list .connection-devices{gap:var(--s2)}
.map-route-list .connection-device{min-height:56px;padding:var(--s2) var(--s3);gap:var(--s3);border-radius:var(--r-s);background:var(--surface);border-color:var(--line)}
.map-route-list .connection-device-copy strong,.map-route-list .connection-device-copy small{overflow:visible;text-overflow:clip;white-space:normal;overflow-wrap:anywhere}
.map-route-list .connection-device-copy strong{font-size:var(--fs-m)}
.map-route-list .connection-device-copy small{font-size:var(--fs-xs);color:var(--text-2)}
.map-route-list .connection-device-signal>small{min-width:64px;font-size:var(--fs-xs)}
.map-route-list .connection-route-lock{width:44px;height:44px;min-height:44px}
.map-route-list .connection-route-lock.is-locked{color:var(--primary-ink);background:var(--primary-soft)}
.map-route-list .connection-drop-empty{min-height:56px;font-size:var(--fs-s);border-color:var(--line)}
.map-route-list .connection-transfer-state{font-size:var(--fs-xs)!important}
.map-route-list .connection-device.is-locked{border-color:var(--primary);background:var(--primary-soft);box-shadow:none}
:host([data-w~="m760"]) .map-route-list{padding:var(--s4)}
:host([data-w~="m760"]) .map-route-list .connection-device{grid-template-columns:auto minmax(0,1fr) auto}
:host([data-w~="m760"]) .map-route-list .connection-device-signal{grid-column:2/4;grid-row:2}
:host([data-w~="m760"]) .map-route-list .connection-route-lock{grid-column:3;grid-row:1}
:host([data-w~="m1100"]) .map-route-list .connection-group{grid-template-columns:minmax(0,1fr);row-gap:var(--s2)}
:host([data-w~="m1100"]) .map-route-list .connection-bus{display:none}
:host([data-w~="m1100"]) .map-route-list .connection-devices{padding-left:var(--s3)}
:host([data-w~="m1100"]) .map-route-list .connection-devices:before,:host([data-w~="m1100"]) .map-route-list .connection-device:before{display:none}

.gw-names{display:flex;align-items:flex-start;gap:var(--s2);margin:0;color:var(--text-2);font-size:var(--fs-s);line-height:1.4}
.gw-names ha-icon{--mdc-icon-size:18px;flex:none}

/* ---- detail: the logo card sends to every display, so it says so ---- */
.detail-v2 .display-template-library .display-template-broadcast-card .display-template-tile-actions{display:block!important}
.detail-v2 .display-template-library .display-template-broadcast-card .display-template-tile-meta{display:block!important;padding:0 var(--s2)}
.detail-v2 .display-template-broadcast-card .display-template-broadcast-warning{display:flex;align-items:flex-start;gap:var(--s2);font-size:var(--fs-s);line-height:1.4;color:var(--warn);font-weight:700}
.detail-v2 .display-template-broadcast-card .display-template-broadcast-warning ha-icon{--mdc-icon-size:18px;flex:none;margin-top:1px}
.detail-v2 .display-template-library .display-template-broadcast-card .display-template-card-action{display:flex;align-items:center;justify-content:center;gap:var(--s2);min-height:44px;width:100%;border:2px solid var(--warn)!important;background:var(--surface)!important;color:var(--warn)!important;font-size:var(--fs-s);font-weight:700}
.detail-v2 .display-template-library .display-template-broadcast-card .display-template-card-action:hover{background:var(--warn-soft)!important}
.detail-v2 .display-template-broadcast-card .display-template-tile-preview{cursor:default}
.detail-facts .detail-palette{display:inline-flex;align-items:center;gap:6px;font-size:var(--fs-s);font-weight:700}

/* ---- Připojení > Mapa připojení: the mind map of the published version (HA / Bluetooth -> gateways -> displays), in the Studio palette ---- */
.map-mindmap.is-graph-mode{height:auto;max-height:none;padding:var(--s4)}
.map-mindmap.is-graph-mode>.gwmap-wrap{flex:none}
.map-mindmap.is-graph-mode .gwmap-svg{flex:none;height:clamp(520px,calc(100vh - 300px),860px);min-height:0;background:radial-gradient(circle at 50% 42%,var(--primary-soft),transparent 62%)}
.map-mindmap .gwmap-hub.is-local{fill:var(--accent-soft);stroke:var(--accent-ink)}
.map-mindmap .gwmap-hub-wrap:has(.is-local) .gwmap-hub-icon{color:var(--accent-ink)}
.map-mindmap .gwmap-legend-dot.is-local{background:var(--accent-soft);border-color:var(--accent-ink)}
.map-mindmap .gwmap-hub.is-offline{fill:var(--bad-soft);stroke:var(--bad)}
.map-mindmap .gwmap-hub.is-unknown{fill:var(--warn-soft);stroke:var(--warn)}
.map-mindmap .gwmap-hub-label strong{font-size:13px}
.map-mindmap .gwmap-hub-label small{font-size:12px}
.map-mindmap .gwmap-device-label{font-size:12px}
.map-mindmap .gwmap-legend{font-size:var(--fs-s);background:var(--surface-2);border-color:var(--line)}
.map-mindmap .gwmap-legend-clear{min-height:40px;padding:0 var(--s4);font-size:var(--fs-s)}
.map-mindmap .gwmap-reset-view{width:44px;height:44px;min-height:44px}
:host([data-w~="m760"]) .map-mindmap.is-graph-mode{padding:var(--s3)}
.map-mindmap .gwmap-svg{touch-action:pan-x pan-y}
.map-mindmap.is-graph-mode .gwmap-wrap.is-narrow .gwmap-svg{height:auto;aspect-ratio:800/810}
.map-mindmap .gwmap-touch-hint{display:none}
@media (pointer:coarse){.map-mindmap .gwmap-legend-hint{display:none}.map-mindmap .gwmap-legend-hint.gwmap-touch-hint{display:inline-flex;margin-left:0}}
`;

registerRedesignStrings({
  "Řadit podle": "Sort by",
  "Řadit displeje": "Sort displays",
  "Nejdřív problémy": "Problems first",
  "Naposledy odesláno": "Last sent",
  "Název": "Name",
  "Baterie (nejnižší první)": "Battery (lowest first)",
  "Signál (nejslabší první)": "Signal (weakest first)",
  "Zobrazení displejů": "Display layout",
  "Velké": "Large",
  "Malé": "Small",
  "Seznam": "List",
  "Silný signál": "Strong signal",
  "Dobrý signál": "Good signal",
  "Slabý signál": "Weak signal",
  "Síla signálu": "Signal strength",
  "Rozlišení displeje": "Display resolution",
  "Barvy, které displej umí": "Colours the display can show",
  "černá, bílá, červená": "black, white, red",
  "černá, bílá, červená, žlutá": "black, white, red, yellow",
  "Zrušit hledání a filtr": "Clear search and filter",
  "Přejmenovat displej": "Rename display",
  "Pojmenovat displej": "Name the display",
  "Uložit název": "Save name",
  "Název displeje": "Display name",
  "Barvy displeje": "Display colours",
  "Jazyk rozhraní": "Interface language",
  "Čeština": "Czech",
  "Nápověda k této stránce": "Help for this page",
  "Zavřít nápovědu": "Close help",
  "Spustit průvodce prvního spuštění": "Start the first-run wizard",
  "Displeje": "Displays",
  "Detail displeje": "Display details",
  "Automatické aktualizace": "Automatic updates",
  "Odesílání": "Sending",
  "Gatewaye": "Gateways",
  "Mapa připojení": "Connection map",
  "Pokročilé": "Advanced",
  "Najít gateway v síti": "Find a gateway on the network",
  "Nastavit gateway přes USB": "Set up a gateway over USB",
  "Přehled všech displejů, které Home Assistant našel. Hledejte, řaďte nebo přepněte mřížku na seznam, zkontrolujte baterii a signál, displej přejmenujte nebo ho otevřete a pošlete na něj obsah.": "Overview of all displays Home Assistant has found. Search, sort or switch the grid to a list, check the battery and signal, rename a display or open it and send content to it.",
  "Vyberte, co se má zobrazit, doplňte údaje a pošlete to na displej. Adresu, trasu zápisu, import šablon a editor najdete dole v části Pokročilé a technické informace.": "Choose what to show, fill in the details and send it to the display. The address, write route, template import and the editor are at the bottom under Advanced and technical information.",
  "Zapněte, aby se displej aktualizoval sám, a vyberte, jak často. Další možnosti jsou u každého displeje v Pokročilém nastavení.": "Turn it on so the display refreshes by itself, and choose how often. More options are in each display's advanced settings.",
  "Co se právě posílá na displeje a jak dopadlo poslední odeslání. Úplný protokol s filtry najdete v Pokročilé > Podrobná fronta a protokol.": "What is being sent to the displays right now and how the last sends went. The full log with filters is under Advanced > Detailed queue and log.",
  "Gateway je krabička, která posílá obsah na displeje i přes zdi. Tady je najdete v síti, přidáte, přejmenujete, zkontrolujete jejich stav a aktualizujete.": "A gateway is a small box that sends content to displays even through walls. Here you can find them on the network, add, rename, check their status and update them.",
  "Ukazuje, přes kterou gateway nebo Bluetooth se který displej obsluhuje. V seznamu s trasami můžete displej zamknout na pevnou gateway.": "Shows which gateway or Bluetooth serves which display. In the route list you can lock a display to a fixed gateway.",
  "Věci, které běžně nepotřebujete: editor šablon, podrobný protokol, firmware gatewayí, správa šablon a obrázků, technické údaje, jazyk a vzhled.": "Things you do not normally need: the template editor, the detailed log, gateway firmware, template and image management, technical data, language and appearance.",
  "Prohledá místní síť a nabídne gatewaye DRÁTEK, které ještě nemáte přidané. Stačí vybrat tu správnou.": "Searches the local network and offers DRÁTEK gateways you have not added yet. Just pick the right one.",
  "Nová gateway se připojí kabelem USB k počítači s tímto prohlížečem. Vyberte desku, zadejte Wi-Fi a nahrajte firmware.": "Connect the new gateway to the computer running this browser with a USB cable. Pick the board, enter the Wi-Fi and install the firmware.",
  "Zobrazení mapy připojení": "Connection map view",
  "Otevřít seznam s trasami": "Open the route list",
  "Ruční výběr cesty (gateway nebo Bluetooth) nastavíte v detailu displeje, nebo v mapě připojení v Seznamu s trasami: zámek u displeje ho připne k jeho gateway.": "Set a manual route (gateway or Bluetooth) in the display details, or in the connection map under Route list: the lock next to a display pins it to its gateway.",
  "Dvěma prsty mapu přiblížíte a posunete": "Pinch with two fingers to zoom and move the map",
  "Seznam s trasami": "Route list",
  "Podrobná mapa": "Detailed map",
  "Každý displej je pod gatewayí, přes kterou se obsluhuje. Zámek u displeje přepíná mezi automatickým výběrem nejsilnější trasy a ručním zamčením. Když displej přetáhnete na jinou gateway, zamkne se k ní.": "Each display sits under the gateway that serves it. The lock next to a display switches between automatic choice of the strongest route and a manual lock. Drag a display onto another gateway and it locks to it.",
  "Odeslat na všechny displeje": "Send to all displays",
  "Zruší automatizace i frontu na všech displejích.": "Cancels automations and the queue on all displays.",
});
