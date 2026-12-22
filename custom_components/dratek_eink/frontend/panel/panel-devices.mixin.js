import { batteryChip, signalChip, batteryState, signalState, batteryIcon, signalIcon } from "./panel-status-icons.js?v=redesign-22";
import { extendedPaletteOf, isExtendedPalette, paletteColorList, INKS, PALETTES } from "./panel-palettes.js";
import { DRATEK_EINK_VERSION } from "./panel-constants.js?v=1.1.1-beta.1";
import { bezelOpen, bezelClose } from "./panel-bezel.js?v=bezel-1";
import { RADAR_SAMPLES } from "./templates/radar-sample.js?v=radar-3";
import { DISPLAY_TEMPLATES, DISPLAY_TEMPLATE_CATALOG, DISPLAY_TEMPLATES_BY_ID, migrateTemplateConfigToCatalog } from "./templates/index.js?v=thermostat-live-dial-1";

// Generation of the graphic-row capture written into every series()/ratio()/
// day()/event()/transit binding. Bumped whenever the recorded box could move,
// so render.py can tell a trustworthy capture from one it must not clear and
// redraw blind. Must stay in step with GRAPHIC_BINDING_CAPTURE_VERSION in
// render.py.
//   1 - implied by its absence: boxes measured without `compact`, so inset a
//       few pixels from where the row was actually drawn (fixed in 0.1.346).
//   2 - boxes measured in the layout the document is really built from.
const GRAPHIC_BINDING_CAPTURE_VERSION = 2;
// Mirrors DISCOVERY_UNSEEN_GRACE_SECONDS in const.py. Only used when the
// backend payload predates out_of_range; the backend's own answer wins.
const DISPLAY_UNSEEN_GRACE_SECONDS = 3 * 60;

// The icons the designer offers, and the same set a template's icon variable
// picks from. One list, because a sign built from the settings dialog and the
// same sign built by dropping an icon element in the designer have to be able
// to look alike - and because every name here is in the offline test harness's
// vendored geometry, which an arbitrary mdi name is not.
// The inks a template's colour slot may pick. Four, because that is every ink
// this hardware owns - "white" meaning bare paper rather than a fifth pigment.
const TEMPLATE_PLATE_CHOICES = [
  ["yellow", "Žlutá", "#f4c400"],
  ["red", "Červená", "#e31b1b"],
  ["black", "Černá", "#000000"],
  ["white", "Bílá", "#ffffff"],
];

const TEMPLATE_ICON_CHOICES = [
  ["star", "Hvězda"], ["heart", "Srdce"], ["home", "Dům"], ["account", "Osoba"],
  ["weather-sunny", "Slunce"], ["weather-cloudy", "Mrak"], ["thermometer", "Teplota"], ["water-percent", "Vlhkost"],
  ["wifi", "Wi-Fi"], ["bluetooth", "Bluetooth"], ["lightning-bolt", "Energie"], ["battery", "Baterie"],
  ["calendar", "Kalendář"], ["clock-outline", "Čas"], ["lock-outline", "Zámek"], ["shield-lock-outline", "Zabezpečení"],
  ["lightbulb-on-outline", "Světlo"], ["power", "Napájení"], ["check-circle-outline", "Hotovo"], ["alert-circle-outline", "Upozornění"],
  ["information-outline", "Informace"], ["cart-outline", "Košík"], ["currency-usd", "Cena"], ["map-marker-outline", "Místo"],
  ["door-open", "Dveře"], ["window-open-variant", "Okno"], ["fan", "Ventilátor"], ["radiator", "Topení"],
  ["water-pump", "Čerpadlo"], ["sprinkler-variant", "Zavlažování"], ["solar-power", "Fotovoltaika"], ["ev-station", "Nabíjení"],
  ["bell-outline", "Zvonek"], ["camera-outline", "Kamera"], ["package-variant-closed", "Zásilka"], ["tools", "Dílna"],
];

// The standard Czech civil name-day calendar, indexed [month][day - 1]
// (getMonth() is already 0-based). Days with no name day (state/religious
// holidays only, e.g. 1.1, 24.12) are "". Sourced from the public domain
// calendar data used by the WebChemistry/svatky project
// (github.com/WebChemistry/svatky), with holiday labels (Štědrý den, Den
// vítězství, ...) filtered out, keeping only person names. Mirrors
// automation.py's _CZECH_NAME_DAYS so a manual preview and an automatic
// refresh always agree.
const CZECH_NAME_DAYS = [
  ["", "Karina", "Radmila", "Diana", "Dalimil", "", "Vilma", "Čestmír", "Vladan", "Břetislav", "Bohdana", "Pravoslav", "Edita", "Radovan", "Alice", "Ctirad", "Drahoslav", "Vladislav", "Doubravka", "Ilona", "Běla", "Slavomír", "Zdeněk", "Milena", "Miloš", "Zora", "Ingrid", "Otýlie", "Zdislava", "Robin", "Marika"],
  ["Hynek", "Nela", "Blažej", "Jarmila", "Dobromila", "Vanda", "Veronika", "Milada", "Apolena", "Mojmír", "Božena", "Slavěna", "Věnceslav", "Valentýn", "Jiřina", "Ljuba", "Miloslava", "Gizela", "Patrik", "Oldřich", "Lenka", "Petr", "Svatopluk", "Matěj", "Liliana", "Dorota", "Alexandr", "Lumír", "Horymír"],
  ["Bedřich", "Anežka", "Kamil", "Stela", "Kazimír", "Miroslav", "Tomáš", "Gabriela", "Františka", "Viktorie", "Anděla", "Řehoř", "Růžena", "Rút, Matylda", "Ida", "Elena, Herbert", "Vlastimil", "Eduard", "Josef", "Světlana", "Radek", "Leona", "Ivona", "Gabriel", "Marián", "Emanuel", "Dita", "Soňa", "Taťána", "Arnošt", "Kvido"],
  ["Hugo", "Erika", "Richard", "Ivana", "Miroslava", "Vendula", "Heřman, Hermína", "Ema", "Dušan", "Darja", "Izabela", "Julius", "Aleš", "Vincenc", "Anastázie", "Irena", "Rudolf", "Valérie", "Rostislav", "Marcela", "Alexandra", "Evženie", "Vojtěch", "Jiří", "Marek", "Oto", "Jaroslav", "Vlastislav", "Robert", "Blahoslav"],
  ["", "Zikmund", "Alexej", "Květoslav", "Klaudie", "Radoslav", "Stanislav", "", "Ctibor", "Blažena", "Svatava", "Pankrác", "Servác", "Bonifác", "Žofie", "Přemysl", "Aneta", "Nataša", "Ivo", "Zbyšek", "Monika", "Emil", "Vladimír", "Jana", "Viola", "Filip", "Valdemar", "Vilém", "Maxmilián", "Ferdinand", "Kamila"],
  ["Laura", "Jarmil", "Tamara", "Dalibor", "Dobroslav", "Norbert", "Iveta, Slavoj", "Medard", "Stanislav", "Gita", "Bruno", "Antonie", "Antonín", "Roland", "Vít", "Zbyněk", "Adolf", "Milan", "Leoš", "Květa", "Alois", "Pavla", "Zdeňka", "Jan", "Ivan", "Adriana", "Ladislav", "Lubomír", "Petr, Pavel", "Šárka"],
  ["Jaroslava", "Patricie", "Radomír", "Prokop", "", "", "Bohuslava", "Nora", "Drahoslava", "Libuše, Amálie", "Olga", "Bořek", "Markéta", "Karolína", "Jindřich", "Luboš", "Martina", "Drahomíra", "Čeněk", "Ilja", "Vítězslav", "Magdeléna", "Libor", "Kristýna", "Jakub", "Anna", "Věroslav", "Viktor", "Marta", "Bořivoj", "Ignác"],
  ["Oskar", "Gustav", "Miluše", "Dominik", "Kristián", "Oldřiška", "Lada", "Soběslav", "Roman", "Vavřinec", "Zuzana", "Klára", "Alena", "Alan", "Hana", "Jáchym", "Petra", "Helena", "Ludvík", "Bernard", "Johana", "Bohuslav", "Sandra", "Bartoloměj", "Radim", "Luděk", "Otakar", "Augustýn", "Evelína", "Vladěna", "Pavlína"],
  ["Linda, Samuel", "Adéla", "Bronislav", "Jindřiška", "Boris", "Boleslav", "Regína", "Mariana", "Daniela", "Irma", "Denisa", "Marie", "Lubor", "Radka", "Jolana", "Ludmila", "Naděžda", "Kryštof", "Zita", "Oleg", "Matouš", "Darina", "Berta", "Jaromír", "Zlata", "Andrea", "Jonáš", "Václav", "Michal", "Jeroným"],
  ["Igor", "Olívie", "Bohumil", "František", "Eliška", "Hanuš", "Justýna", "Věra", "Štefan, Sára", "Marina", "Andrej", "Marcel", "Renáta", "Agáta", "Tereza", "Havel", "Hedvika", "Lukáš", "Michaela", "Vendelín", "Brigita", "Sabina", "Teodor", "Nina", "Beáta", "Erik", "Šarlota, Zoe", "", "Silvie", "Tadeáš", "Štěpánka"],
  ["Felix", "", "Hubert", "Karel", "Miriam", "Liběna", "Saskie", "Bohumír", "Bohdan", "Evžen", "Martin", "Benedikt", "Tibor", "Sáva", "Leopold", "Otmar", "Mahulena", "Romana", "Alžběta", "Nikola", "Albert", "Cecílie", "Klement", "Emílie", "Kateřina", "Artur", "Xenie", "René", "Zina", "Ondřej"],
  ["Iva", "Blanka", "Svatoslav", "Barbora", "Jitka", "Mikuláš", "Ambrož, Benjamín", "Květoslava", "Vratislav", "Julie", "Dana", "Simona", "Lucie", "Lýdie", "Radana", "Albína", "Daniel", "Miloslav", "Ester", "Dagmar", "Natálie", "Šimon", "Vlasta", "Adam, Eva", "", "Štěpán", "Žaneta", "Bohumila", "Judita", "David", "Silvestr"],
];

export const devicesMixin = {

  async _scan({ background = false } = {}) {
    if (!this._hass) return;
    if (this._scanInProgress) {
      // A manual scan requested while a background one is running used to be dropped silently.
      if (!background && !this._scanQueuedForeground) {
        this._scanQueuedForeground = true;
        this._loading = true;
        this._renderKeepingSearchFocus();
      }
      return;
    }
    this._scanInProgress = true;
    // A scan takes ~8-14 s (the gateway listens for 8 s and can queue behind
    // another request). With nothing cached yet, a silent background scan made
    // the panel claim "no display nearby" for that whole time - show "Hledám".
    const firstFill = background && !(this._result?.devices || []).length;
    const knownBefore = new Set((this._result?.devices || []).map((device) => device.address));
    if (!background) this._scanStatus = null;
    if (!background || firstFill) {
      this._loading = true;
      if (!background) this._error = "";
      this._renderKeepingSearchFocus();
    }
    try {
      const scannedResult = await this._hass.callWS({ type: "dratek_eink/scan" });
      const nextResult = this._mergeScanResult(scannedResult);
      this._saveCachedScanResult(nextResult);
      const changed = this._deviceAddressSignature(this._result) !== this._deviceAddressSignature(nextResult);
      const presenceChanged = this._devicePresenceSignature(this._result) !== this._devicePresenceSignature(nextResult);
      const statusChanged = this._deviceStatusSignature(this._result) !== this._deviceStatusSignature(nextResult);
      this._result = nextResult;
      (nextResult.devices || []).forEach((device) => this._studioObserveSignal?.(device));
      this._syncDisplayLocksFromScan?.(nextResult);
      if (!background) this._announceScan((nextResult.devices || []).filter((device) => !knownBefore.has(device.address)).length);
      if (changed) await this._loadDevicePreviewDrafts(this._result.devices || []);
      if (background && (changed || presenceChanged || statusChanged)) {
        this._pendingDeviceBackgroundRender = true;
      }
      const found = (this._result?.devices || []).some((device) => device.address === this._selectedDeviceAddress);
      if (!found) this._selectedDeviceAddress = "";
      this._selectPreferredRoute(this._device());
    } catch (err) {
      if (!background) this._error = this._message(err);
    } finally {
      this._scanInProgress = false;
      if (this._scanQueuedForeground) {
        // Run the manual scan the user asked for as soon as the background one is done.
        this._scanQueuedForeground = false;
        window.setTimeout(() => this._scan(), 0);
      } else if (!background || firstFill) this._loading = false;
      const signature = this._deviceStatusSignature(this._result);
      const shouldRender = !background || signature !== this._lastRenderedDeviceSignature || this._pendingDeviceBackgroundRender;
      if (shouldRender && (!background || this._backgroundUiCanRender?.() !== false)) {
        this._pendingDeviceBackgroundRender = false;
        this._lastRenderedDeviceSignature = signature;
        this._renderKeepingSearchFocus();
      } else if (shouldRender) {
        this._pendingDeviceBackgroundRender = true;
      }
    }
  },

  // "Nalezeno nových: N" / "Nic nového nenalezeno." stays next to the scan button
  // for a while, then goes (the text is cleared in place, without a re-render).
  _announceScan(found) {
    this._scanStatus = { found };
    window.clearTimeout(this._scanStatusTimer);
    this._scanStatusTimer = window.setTimeout(() => {
      this._scanStatus = null;
      this.shadowRoot?.querySelectorAll(".studio-scan-note").forEach((note) => { note.textContent = ""; });
    }, 20000);
  },

  _scheduleDeviceStatusPoll(delay = 30000) {
    window.clearTimeout(this._deviceStatusPollTimer);
    if (!this.isConnected || !this._hass) return;
    this._deviceStatusPollTimer = window.setTimeout(async () => {
      this._deviceStatusPollTimer = null;
      if (["devices", "topology"].includes(this._activeTab)) {
        await this._scan({ background: true });
      }
      this._scheduleDeviceStatusPoll();
    }, delay);
  },

  _deviceAddressSignature(result = this._result) {
    return (result?.devices || [])
      .map((device) => String(device.address || "").toUpperCase())
      .filter(Boolean)
      .sort()
      .join("|");
  },

  _devicePresenceSignature(result = this._result) {
    return (result?.devices || [])
      .map((device) => `${String(device.address || "").toUpperCase()}:${device.temporarily_unseen ? "stale" : "seen"}`)
      .sort()
      .join("|");
  },

  _deviceStatusSignature(result = this._result) {
    const scanner = Object.prototype.hasOwnProperty.call(result || {}, "scanner_count")
      ? `scanner:${Number(result.scanner_count || 0)}`
      : "scanner:unchecked";
    const devices = (result?.devices || [])
      .map((device) => {
        const preferredPath = device.preferred_path || null;
        return JSON.stringify({
          address: String(device.address || "").toUpperCase(),
          battery: device.battery ?? null,
          battery_percent: device.battery_percent ?? null,
          battery_voltage: device.battery_voltage ?? null,
          rssi: device.rssi ?? null,
          weak_signal: this._studioWeakSignal?.(device) === true,
          temporarily_unseen: !!device.temporarily_unseen,
          gateway_selection: device.gateway_selection || "",
          selected_gateway_id: device.selected_gateway_id || "",
          locked: device.locked === true,
          path_type: preferredPath?.type || "",
          path_id: preferredPath?.id || "",
          path_name: preferredPath?.name || "",
          path_rssi: preferredPath?.rssi ?? null,
          path_unavailable: !!preferredPath?.unavailable,
          topology_paths: (device.observed_paths || device.paths || [])
            .map((path) => `${path.type || ""}:${path.id || path.gateway_id || path.host || path.name || ""}:${path.rssi ?? ""}:${path.temporarily_unseen ? 1 : 0}`)
            .sort(),
        });
      })
      .sort()
      .join("|");
    return `${scanner}|${devices}`;
  },

  _device() {
    const devices = this._result ? this._result.devices : [];
    // _renderTemplatePhysicalDevicePreview scopes _renderingDeviceAddress to
    // whichever device's preview is actually being drawn (a device list can
    // render several at once). Every palette/size lookup here goes through
    // this same _device(), so without this it silently used whatever device
    // happens to be globally "selected" instead - e.g. a BWR-only display's
    // card showing yellow because a BWRY display was selected elsewhere.
    const address = this._renderingDeviceAddress || this._selectedDeviceAddress;
    return devices.find((device) => device.address === address) || null;
  },

  // The display the user has actually opened, never the one some render happens
  // to be scoped to. _device() deliberately answers "whose palette and size is
  // this drawing pass using", which is the right question for a preview and the
  // wrong one for a write: a leaked render scope made _saveCurrentDeviceDraft
  // address the wrong display and store the open display's settings - its
  // meteoradar country among them - under another display's address. Anything
  // that persists, sends or decides which draft is being edited resolves the
  // device here instead.
  _selectedDevice() {
    const devices = this._result ? this._result.devices : [];
    const address = this._selectedDeviceAddress;
    return devices.find((device) => device.address === address) || null;
  },

  // Render scopes nest and, because the renderers are async, overlap: two
  // repaints of the same display can both be inside _renderCurrentDisplayTemplateImage
  // at once. Saving the previous value and restoring it in a `finally` cannot
  // survive that - the second run captures the first run's value as "previous"
  // and puts it back after the first run has already restored null, leaving
  // _renderingDeviceAddress permanently pinned to a display nobody is looking
  // at. A stack of tokens removed by identity always unwinds to empty however
  // the runs interleave.
  _pushRenderingDevice(address, preview = null, variant = undefined) {
    // `preview` = klíč palety jen pro náhled v panelu (Barevný náhled, virtuální displeje).
    // Platí výhradně uvnitř tohoto scope; odesílání ho nikdy nepředává.
    // `variant` = vynucená barevná varianta šablony ("base" = základní podoba, klíč palety, jinak podle palety).
    const token = { address: address || null, preview: preview || null, variant };
    (this._renderingDeviceStack ||= []).push(token);
    this._renderingDeviceAddress = token.address;
    this._renderingPreviewPalette = token.preview;
    return token;
  },

  // One rendering device at a time.
  //
  // The stack below keeps the ambient address unwinding correctly, but it
  // cannot make it *right* while two renders are in flight: the top of the
  // stack is whichever scope was pushed last, so a render that pushes its own
  // display, awaits an SVG build, and resumes after a second render pushed
  // its display reads _device() and gets the other one. The device list starts
  // every card's preview at once, so that is the normal case, not a rare race:
  // cards came back drawn with a neighbour's size and palette - a
  // three-colour panel showing a four-colour preview - and corrected
  // themselves only on a later repaint that happened to run alone.
  //
  // Serialising the async renders is what actually makes the ambient field
  // safe, because it enforces the invariant the field assumes. Card previews
  // lose nothing by queueing: they all contend for the same rasteriser
  // anyway. Only the async scopes take this gate - the synchronous one
  // (_renderTemplatePhysicalDevicePreview) has no await to be interleaved at,
  // and none of the gated functions calls another, so there is nothing to
  // deadlock on.
  async _withRenderingDevice(address, run, preview = null, variant = undefined) {
    const previous = this._renderingDeviceGate || Promise.resolve();
    let release = () => {};
    this._renderingDeviceGate = new Promise((resolve) => { release = resolve; });
    await previous.catch(() => {});
    const scope = this._pushRenderingDevice(address, preview, variant);
    try {
      return await run();
    } finally {
      this._popRenderingDevice(scope);
      release();
    }
  },

  _popRenderingDevice(token) {
    const stack = this._renderingDeviceStack || [];
    const index = stack.lastIndexOf(token);
    if (index >= 0) stack.splice(index, 1);
    this._renderingDeviceAddress = stack.length ? stack[stack.length - 1].address : null;
    this._renderingPreviewPalette = stack.length ? stack[stack.length - 1].preview : null;
  },

  // Paleta pouze pro náhled právě kresleného scope (null = paleta displeje).
  _activePreviewPalette() {
    // mimo kreslení konkrétního displeje platí v editoru paleta právě upravované barevné varianty
    return this._renderingPreviewPalette || this._variantEditorPalette?.() || null;
  },

  // Paleta, ve které se má na displeji v detailu ukázat náhled: volba "Barevný náhled"
  // (jen pro právě otevřený detail, po odchodu se zahodí) nebo skutečná barevná paleta
  // virtuálního displeje (odeslání na něj je jen simulované). Jinak null = paleta displeje.
  _previewPaletteFor(device) {
    if (!device) return null;
    const address = String(device.address || "").toUpperCase();
    const inDetail = this._activeTab === "display-settings" && String(this._selectedDeviceAddress || "").toUpperCase() === address;
    if (!inDetail) { this._colorPreview = null; this._colorPreviewFor = null; }
    else if (this._colorPreviewFor !== address) { this._colorPreview = null; this._colorPreviewFor = address; }
    if (this._colorPreview && PALETTES[this._colorPreview]) return this._colorPreview;
    if (device.virtual && isExtendedPalette(String(device.palette || ""))) return device.palette;
    return null;
  },

  // Seconds since this display was last actually heard, from whichever source
  // heard it. Zero while it is being seen in every scan.
  _displayUnseenFor(device) {
    const reported = Number(device?.unseen_for);
    if (Number.isFinite(reported) && reported >= 0) return reported;
    if (!device?.temporarily_unseen) return 0;
    const lastSeen = Number(device?.last_seen_at || 0);
    if (!lastSeen) return 0;
    return Math.max(0, Math.round(Date.now() / 1000) - lastSeen);
  },

  // Whether the user should be told the display is unreachable. The backend
  // decides this against its own settle window; the fallback covers a payload
  // from an older backend that only carried temporarily_unseen.
  _displayIsOutOfRange(device) {
    if (typeof device?.out_of_range === "boolean") return device.out_of_range;
    if (!device?.temporarily_unseen) return false;
    return this._displayUnseenFor(device) > DISPLAY_UNSEEN_GRACE_SECONDS;
  },

  _formatUnseenFor(seconds) {
    const value = Math.max(0, Math.round(Number(seconds) || 0));
    if (value < 90) return `${value} s`;
    const minutes = Math.round(value / 60);
    if (minutes < 90) return `${minutes} min`;
    return `${Math.round(minutes / 60)} h`;
  },

  _deviceTitle(device) {
    if (!device) return "Neni vybran displej";
    return device.display_name || device.physical_code || device.address;
  },

  async _saveDeviceName(address, name = this._deviceNameDraft) {
    const device = (this._result?.devices || []).find((item) => item.address === address);
    if (!device || !this._hass) return;
    this._deviceNameDraft = String(name ?? "");
    try {
      const result = await this._hass.callWS({
        type: "dratek_eink/devices/set_name",
        address,
        name: this._deviceNameDraft,
      });
      device.display_name = result.name || "";
      this._editingDeviceAddress = "";
      this._deviceNameDraft = "";
    } catch (err) {
      this._error = this._message(err);
    }
    this._render();
    this._paint();
  },

  async _saveDeviceGateway(address, gatewayId) {
    const device = (this._result?.devices || []).find((item) => item.address === address);
    if (!device || !this._hass) return;
    try {
      const result = await this._hass.callWS({
        type: "dratek_eink/devices/set_gateway",
        address,
        gateway_id: gatewayId || "",
      });
      device.gateway_selection = result.gateway_selection;
      device.selected_gateway_id = result.gateway_id || "";
      const gatewayPaths = (device.paths || [])
        .filter((path) => path.type === "gateway")
        .sort((left, right) => Number(right.rssi ?? -999) - Number(left.rssi ?? -999));
      if (result.gateway_id) {
        const gateway = (this._gateways || []).find((item) => String(item.id) === String(result.gateway_id));
        device.preferred_path = gatewayPaths.find((path) => String(path.id) === String(result.gateway_id)) || {
          type: "gateway",
          id: result.gateway_id,
          name: result.transport_name || gateway?.name || gateway?.host || "DRATEK eInk gateway",
          rssi: null,
          unavailable: true,
        };
      } else {
        device.preferred_path = gatewayPaths[0] || (device.paths || [])[0] || null;
      }
      device.rssi = device.preferred_path?.rssi;
      this._selectPreferredRoute(device);
      this._render();
      this._paint();
    } catch (err) {
      this._error = this._message(err);
      this._render();
      this._paint();
    }
  },

  _selectPreferredRoute(device) {
    const preferred = device && device.preferred_path;
    this._selectedGatewayId = preferred && preferred.type === "gateway" ? preferred.id : "";
  },

  _baseDisplaySize(device = this._device()) {
    const sdk = device ? Number(device.sdk_type) : 75;
    const sizes = {
      8: [212, 104], 11: [212, 104],
      40: [296, 128], 43: [296, 128], 46: [296, 128], 48: [296, 128], 51: [296, 128],
      64: [400, 300], 66: [400, 300], 72: [400, 300], 75: [400, 300], 78: [400, 300],
      104: [640, 384], 106: [640, 384], 122: [640, 384],
      136: [960, 640], 139: [960, 640], 142: [960, 640], 155: [960, 640],
      160: [250, 132], 192: [196, 96], 224: [640, 360],
      264: [250, 128], 267: [250, 128], 270: [250, 128],
      296: [800, 480], 299: [800, 480], 302: [800, 480], 310: [800, 480], 315: [800, 480], 318: [800, 480],
      328: [280, 480], 379: [1360, 480], 384: [168, 384], 386: [168, 384],
      480: [384, 168], 482: [384, 168], 552: [240, 416], 555: [240, 416], 558: [240, 416],
      654: [528, 768], 686: [200, 200], 2635: [960, 680], 2667: [792, 272],
      2670: [792, 272], 2699: [272, 792], 2702: [272, 792], 4408: [800, 480],
      4412: [800, 480], 4514: [210, 480], 4556: [1024, 576], 4610: [480, 210],
      4684: [400, 600], 4716: [1600, 1200],
    };
    const size = sizes[sdk] || [250, 128];
    return { width: size[0], height: size[1] };
  },

  _displaySize(device = this._device()) {
    const size = this._baseDisplaySize(device);
    return this._orientation === "portrait"
      ? { width: Math.min(size.width, size.height), height: Math.max(size.width, size.height) }
      : { width: Math.max(size.width, size.height), height: Math.min(size.width, size.height) };
  },

  _isPe29Device(device = this._device()) {
    return !!device && [40, 43, 46, 48, 51].includes(Number(device.sdk_type));
  },

  _displayPaletteColors(device) {
    const extended = extendedPaletteOf(device || this._device());
    if (extended) return paletteColorList(extended);
    return this._displaySupportsYellow(device)
      ? [["black", "Černá"], ["white", "Bílá"], ["red", "Červená"], ["yellow", "Žlutá"]]
      : [["black", "Černá"], ["white", "Bílá"], ["red", "Červená"]];
  },

  // Klíč rozšířené (6/7barevné) palety, jen když ji backend hlásí jako odesílatelnou.
  _extendedPaletteKey(device = this._device()) {
    const preview = this._activePreviewPalette();
    if (preview) return isExtendedPalette(preview) ? preview : null;
    return extendedPaletteOf(device);
  },

  _displaySupportsYellow(device = this._device()) {
    const preview = this._activePreviewPalette();
    if (preview) return preview !== "bwr" && preview !== "bw";
    if (extendedPaletteOf(device)) return true;
    const bwrySdkTypes = new Set([46]);
    const descriptor = `${device?.model || ""} ${device?.display_type || ""}`.toUpperCase();
    return bwrySdkTypes.has(Number(device?.sdk_type)) || descriptor.includes("BWRY");
  },

  _displayPaletteKey(device = this._device()) {
    const preview = this._activePreviewPalette();
    if (preview) return preview;
    const extended = extendedPaletteOf(device);
    if (extended) return extended;
    return this._displaySupportsYellow(device) ? "bwry" : "bwr";
  },

  _paletteImageSrc(image, device = this._device()) {
    if (!image || typeof image === "string") return String(image || "");
    const key = this._displayPaletteKey(device);
    const fallbackKey = key === "bwrgby" || key === "bwrgbyo" ? "bwry" : key;
    return String(image.variants?.[key] || image.variants?.[fallbackKey] || image.src || image.source || "");
  },

  _importedImageRendererVersion() {
    return "bwr-optical-floyd-3";
  },

  _isLarge400Device(device = this._device()) {
    if (!device) return false;
    const size = this._baseDisplaySize(device);
    return Math.max(size.width, size.height) === 400 && Math.min(size.width, size.height) === 300;
  },

  _isWide800Device(device = this._device()) {
    if (!device) return false;
    const size = this._baseDisplaySize(device);
    return Math.max(size.width, size.height) === 800 && Math.min(size.width, size.height) === 480;
  },

  async _selectDevice(address, options = {}) {
    const { saveCurrent = true, render = true } = options;
    if (!address) return;
    const normalizedAddress = String(address).toUpperCase();
    if (
      normalizedAddress === String(this._selectedDeviceAddress || "").toUpperCase()
      && normalizedAddress === this._loadedDraftAddress
      && !options.forceLoad
    ) {
      if (render) {
        this._render();
        this._paint();
      }
      return;
    }
    if (saveCurrent) {
      // Switching straight from one display's detail to another's leaves the
      // first one too: its unsent template concept must not be saved.
      const previous = String(this._selectedDeviceAddress || "").toUpperCase();
      if (previous && previous !== normalizedAddress) this._discardUnsentTemplateConcept?.(previous);
      await this._saveCurrentDeviceDraft({ onlyIfDirty: true });
    }
    this._selectedDeviceAddress = address;
    this._selectPreferredRoute((this._result?.devices || []).find((device) => device.address === address));
    // options.useLoadedDraft: the display list already pulled every draft from
    // the server a moment ago (device_drafts/list returns them whole), so the
    // detail can open from that copy at once instead of waiting a websocket
    // round trip for megabytes the panel already holds. The caller re-checks
    // against the server in the background (_revalidateDeviceDraft).
    // A `_light` copy (list_light: images are placeholders) is never usable here.
    const candidate = options.useLoadedDraft ? this._deviceDrafts?.[normalizedAddress] : null;
    const loaded = candidate && !candidate._light ? candidate : null;
    const loadedAt = Number(this._serverDraftAt?.[normalizedAddress] || 0);
    let result;
    if (loaded && loadedAt && Date.now() - loadedAt < 10 * 60 * 1000 && !this._loadingDraft) {
      this._draftLoadTicket = (this._draftLoadTicket || 0) + 1;
      this._applyDraft(structuredClone(loaded));
      this._loadedDraftAddress = normalizedAddress;
      this._draftDirty = false;
      result = "loaded";
    } else {
      await this._loadDeviceDraft(address);
    }
    // Every opening shows what is really on the display (not the autosaved concept).
    this._discardUnsentTemplateConcept?.(normalizedAddress, { opening: true });
    if (this._draftDirty) this._deferDraftSave?.();
    if (render) {
      this._render();
      this._paint();
    }
    return result;
  },

  // Background check after an instant open: if the server's copy of the draft
  // differs from the one the detail opened with (another browser, a send that
  // finished meanwhile) the editor takes the server's copy - unless the user
  // has already touched something or a save is on its way, in which case
  // the local state wins exactly as it did before.
  async _revalidateDeviceDraft(address) {
    const upper = String(address || "").toUpperCase();
    if (!this._hass || !upper) return;
    if (Number(this._draftSavedRevision || 0) < Number(this._draftSaveRevision || 0)) return;
    const ticket = this._draftLoadTicket;
    const editSeq = this._draftEditSeq || 0;
    const saveRevision = this._draftSaveRevision || 0;
    const opened = this._deviceDrafts?.[upper] || null;
    let result;
    try {
      result = await this._hass.callWS({ type: "dratek_eink/device_drafts/load", address });
    } catch (_error) {
      return;
    }
    if (
      ticket !== this._draftLoadTicket
      || editSeq !== (this._draftEditSeq || 0)
      || saveRevision !== (this._draftSaveRevision || 0)
      || String(this._selectedDeviceAddress || "").toUpperCase() !== upper
      || this._loadedDraftAddress !== upper
    ) return;
    const server = this._mergeDraftWithSentPreview(upper, result.draft || null);
    (this._serverDraftAt ||= {})[upper] = Date.now();
    if (this._compactStateKey(server) === this._compactStateKey(opened)) return;
    this._deviceDrafts[upper] = server;
    this._saveCachedDeviceDrafts?.();
    this._applyDraft(result.draft || null);
    this._draftDirty = false;
    this._discardUnsentTemplateConcept?.(upper, { opening: true });
    this._deferDraftSave();
    this._render();
    this._paint();
  },

  _devicePreviewSize(device) {
    const address = String(device.address || "").toUpperCase();
    const draft = this._deviceDrafts[address] || null;
    const base = this._baseDisplaySize(device);
    const portrait = draft?.orientation === "portrait";
    const sourceWidth = Math.max(1, Number(draft?.width || (portrait ? Math.min(base.width, base.height) : Math.max(base.width, base.height))));
    const sourceHeight = Math.max(1, Number(draft?.height || (portrait ? Math.max(base.width, base.height) : Math.min(base.width, base.height))));
    return { width: sourceWidth, height: sourceHeight, draft };
  },

  // Geometrie rámečku displeje. Sdílí ji velký náhled na stránce displejů
  // i miniatura v mapě připojení, aby oba ukazovaly stejný tvar zařízení.
  _deviceFrameGeometry(device) {
    const draftSize = this._devicePreviewSize(device);
    const { draft } = draftSize;
    const hasSentPreview = String(draft?.preview_image || device?.preview_image || device?.last_image || "").startsWith("data:image/");
    const sourceWidth = hasSentPreview ? Math.max(1, Number(draft?.preview_width || draftSize.width)) : draftSize.width;
    const sourceHeight = hasSentPreview ? Math.max(1, Number(draft?.preview_height || draftSize.height)) : draftSize.height;
    const portraitLayout = sourceHeight > sourceWidth;
    const large400Layout = this._isLarge400Device(device);
    const wide800Layout = this._isWide800Device(device);
    const labelledLargeLayout = large400Layout || wide800Layout;
    const base = this._baseDisplaySize(device);
    const baseWidth = Math.max(base.width, base.height);
    const baseHeight = Math.min(base.width, base.height);
    const frameRatio = wide800Layout
      ? 1014 / 658
      : large400Layout
        ? 1039 / 898
      : Math.max(0.48, Math.min(3.7, (baseWidth / baseHeight) / 0.95));
    const frameWidth = Math.max(150, Math.round(baseWidth / (wide800Layout ? 0.9142 : large400Layout ? 0.77 : 0.76)));
    const frameHeight = Math.round(frameWidth / frameRatio);
    const frameRadius = Math.max(4, Math.min(28, Math.round(Math.min(frameWidth, frameHeight) * 0.06)));
    const outerWidth = portraitLayout ? frameHeight : frameWidth;
    const outerHeight = portraitLayout ? frameWidth : frameHeight;
    return { sourceWidth, sourceHeight, draft, portraitLayout, large400Layout, wide800Layout, labelledLargeLayout, baseWidth, frameRatio, frameWidth, frameHeight, outerWidth, outerHeight, frameRadius };
  },

  // Potvrzení smazání vlastní šablony: nenápadný řádek přímo na kartě nebo v menu „⋯“ (bez modálního okna).
  _templateDeleteConfirmFor(templateId, where) {
    return this._confirmDeleteTemplateId === templateId && this._confirmDeleteWhere === where;
  },

  _renderTemplateDeleteConfirm(where) {
    return `<div class="tpl-del-confirm is-${where}" role="group" aria-label="Potvrdit smazání šablony" data-tpl-del-confirm><span class="tpl-del-q">Opravdu smazat?</span><button type="button" class="tpl-del-yes" data-delete-user-template-yes="${this._escape(this._confirmDeleteTemplateId)}">Smazat</button><button type="button" class="tpl-del-no" data-delete-user-template-cancel>Zrušit</button></div>`;
  },

  _renderDevicePreview(device, mode = "full", options = {}) {
    const address = String(device.address || "").toUpperCase();
    const previewSizes = {
      full: { targetHeight: 190, minWidth: 108, maxWidth: 420 },
      large: { targetHeight: 190, minWidth: 120, maxWidth: 420 },
      compact: { targetHeight: 112, minWidth: 92, maxWidth: 260 },
      mini: { targetHeight: 30, minWidth: 22, maxWidth: 76 },
      template: { targetHeight: 470, minWidth: 250, maxWidth: 620 },
    };
    const previewMode = previewSizes[mode] ? mode : "full";
    const sizing = previewSizes[previewMode];
    const geometry = this._deviceFrameGeometry(device);
    const { sourceWidth, sourceHeight, draft, portraitLayout, wide800Layout, labelledLargeLayout, baseWidth } = geometry;
    const designerFrameRatio = geometry.frameRatio;
    const designerFrameWidth = geometry.frameWidth;
    const designerFrameHeight = geometry.frameHeight;
    const nativeOuterWidth = geometry.outerWidth;
    const nativeOuterHeight = geometry.outerHeight;
    const nativeOuterRatio = nativeOuterWidth / nativeOuterHeight;
    const previewWidth = Math.max(sizing.minWidth, Math.min(sizing.maxWidth, Math.round(sizing.targetHeight * nativeOuterRatio)));
    const designerFrameRadius = geometry.frameRadius;
    const pe29Layout = this._isPe29Device(device);
    const physicalCode = device.physical_code || "00.00.00.00";
    const hasPreviewContent = !!(
      draft?.preview_image ||
      (device.preview_image && String(device.preview_image).startsWith("data:image/")) ||
      (device.last_image && String(device.last_image).startsWith("data:image/"))
    );
    // The bezel (panel-bezel.js) is always drawn, also around an empty display; the screen slot has exactly
    // the screen's aspect ratio, so the SVG inside is neither cropped nor deformed.
    const emptyOverlay = hasPreviewContent ? "" : `<div class="device-preview-empty"><span><ha-icon icon="mdi:image-outline"></ha-icon>Prázdný návrh</span></div>`;
    return `<div class="device-preview-wrap preview-${previewMode}">
      ${bezelOpen(sourceWidth, sourceHeight, "", device.address)}<svg class="dz-bz-svg" viewBox="0 0 ${sourceWidth} ${sourceHeight}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Náhled ${this._escape(sourceWidth)} × ${this._escape(sourceHeight)}">
          <foreignObject x="0" y="0" width="${sourceWidth}" height="${sourceHeight}">
            <div xmlns="http://www.w3.org/1999/xhtml" class="designer-device-stage device-preview-designer-copy designer-stage-${portraitLayout ? "portrait" : "landscape"}" style="--designer-stage-width:${sourceWidth}px;--designer-stage-height:${sourceHeight}px;--designer-frame-width:${designerFrameWidth}px;--designer-screen-width:${sourceWidth}px;--designer-screen-height:${sourceHeight}px">
              <div class="designer-device-screen">
                <canvas data-device-preview="${this._escape(address)}" data-source-width="${sourceWidth}" data-source-height="${sourceHeight}" width="${sourceWidth}" height="${sourceHeight}"></canvas>
              </div>
            </div>
          </foreignObject>
        </svg>${emptyOverlay}${bezelClose()}
    </div>`;
  },

  _deviceMatchesSearch(device, query) {
    const size = this._devicePreviewSize(device);
    const haystack = [
      device.display_name,
      device.model,
      device.address,
      device.physical_code,
      `${size.width}x${size.height}`,
      `${size.width}×${size.height}`,
    ].filter(Boolean).join(" ").toLowerCase();
    return haystack.includes(query);
  },

  _formatCountdownTime(seconds) {
    const sec = Math.max(0, Math.round(Number(seconds) || 0));
    if (sec >= 3600) {
      const h = Math.floor(sec / 3600);
      const m = Math.floor((sec % 3600) / 60);
      return `${h}h ${m}m`;
    }
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  },

  _startCountdownTicker() {
    if (this._countdownTicker) return;
    this._countdownTicker = window.setInterval(() => {
      this._tickCountdowns?.();
    }, 1000);
  },

  _stopCountdownTicker() {
    if (this._countdownTicker) {
      window.clearInterval(this._countdownTicker);
      this._countdownTicker = null;
    }
  },

  _tickCountdowns() {
    const root = this.shadowRoot;
    if (!root) return;
    const now = Date.now();

    root.querySelectorAll("[data-automation-countdown]").forEach((el) => {
      if (el.classList.contains("is-writing")) return;
      const nextTime = Number(el.dataset.nextTime) || 0;
      const interval = Math.max(10, Number(el.dataset.interval) || 600);
      let remainingSec = 0;
      if (nextTime > 0) {
        remainingSec = Math.max(0, Math.round((nextTime - now) / 1000));
      }
      const percent = Math.max(0, Math.min(100, Math.round((remainingSec / interval) * 100)));
      const tone = percent > 50 ? "good" : percent > 20 ? "warn" : "critical";

      const digitalEl = el.querySelector(".countdown-digital");
      if (digitalEl) digitalEl.textContent = this._formatCountdownTime(remainingSec);

      const fillEl = el.querySelector(".automation-progress-fill");
      if (fillEl) fillEl.style.width = `${percent}%`;

      el.classList.remove("tone-good", "tone-warn", "tone-critical");
      el.classList.add(`tone-${tone}`);
    });
  },

  // The cenovka dialog and the AKCE badge on a device card both belong to one
  // specific display, which is not necessarily the panel's globally selected
  // one - opening them straight from the device list used to show (and then
  // save) whatever display happened to be selected elsewhere. Both read that
  // display's own draft first and fall back to the live editor state only for
  // the display currently open in the editor, whose unsaved edits win.
  // Which key each field of the cenovka dialog has to be written under.
  //
  // This is the bug the whole dialog was built on. The renderer resolves a
  // template variable through _templateVariableMeta, whose key is derived from
  // the variable's *label* and its index - "price:0-nazev-zbozi",
  // "price:1-cena" and so on. The dialog instead wrote "price:tag-outline",
  // "price:currency-usd", ... - the variables' MDI *icon* names, which nothing
  // ever reads. It round-tripped perfectly (it read its own keys straight back)
  // so the dialog always showed what you last typed, and the display always
  // showed the sample apples. Only the AKCE switch worked, because an option
  // travels a different path entirely.
  //
  // Derived from the catalogue rather than restated as four literals, so
  // renaming a variable moves the dialog with it instead of silently
  // disconnecting it again.
  _priceTemplateBindingKeys() {
    const variables = DISPLAY_TEMPLATES_BY_ID?.price?.catalog?.variables || [];
    const keyAt = (index) => {
      const variable = variables[index];
      return variable ? `price:${this._templateVariableMeta(variable, index).key}` : "";
    };
    return {
      title: keyAt(0),
      price: keyAt(1),
      was: keyAt(2),
      code: keyAt(3),
      amount: keyAt(4),
      unitPrice: keyAt(5),
      origin: keyAt(6),
      grade: keyAt(7),
      validity: keyAt(8),
      lowest: keyAt(9),
      club: keyAt(10),
    };
  },

  // Reading a field back for the dialog, newest storage shape first.
  //
  // Drafts written before the key fix carry the icon-named keys. They are still
  // read here - not to render from, but so reopening the dialog shows the text
  // whoever set it up actually typed, and saving once moves it onto the key the
  // renderer reads.
  _devicePriceSaleField(bindings, key, legacyIcon, fallback = "") {
    for (const candidate of [key, key.replace(/^price:/, ""), `price:${legacyIcon}`, legacyIcon]) {
      if (candidate && bindings[candidate] !== undefined && bindings[candidate] !== "") {
        const stored = String(bindings[candidate]);
        // Stored the way the designer stores a typed value. The dialog shows
        // the text, not the storage form.
        if (stored.startsWith("literal:")) return stored.slice("literal:".length);
        // An entity binding is not editable text - the field stays on its
        // placeholder rather than offering an entity id to type over.
        if (stored.includes(".") || stored.startsWith("internal:")) return fallback;
        return stored;
      }
    }
    return fallback;
  },

  _devicePriceSaleBindings(address) {
    const upperAddr = String(address || "").toUpperCase();
    const draft = this._deviceDrafts?.[upperAddr] || {};
    const isSelected = !!upperAddr && upperAddr === String(this._selectedDeviceAddress || "").toUpperCase();
    return {
      ...(draft.template_config?.bindings || {}),
      ...(draft.bindings || {}),
      ...(isSelected ? this._displayTemplateBindings || {} : {}),
    };
  },

  // Delegated rather than restated: the badge and the tag it describes have to
  // answer from the same store in the same order, and keeping two copies of
  // that rule is exactly how they came to disagree.
  _devicePriceSaleActive(address) {
    return this._templateOptionState({ id: "price" }, "sale", address);
  },

  // Co se z napsaného kódu doopravdy vytiskne.
  //
  // Renderer si kontrolní číslici EAN dopočítá sám a případně přepíše - kód s
  // vadnou poslední číslicí se totiž načte na zboží, které neexistuje, což je
  // horší než cenovka bez kódu. Tichá oprava by ale byla past, takže dialog
  // rovnou ukazuje výsledek: typ symbolu a číslice, které pod ním budou.
  _priceSaleCodeNote(value) {
    const raw = String(value ?? "").trim();
    if (!raw) return this._escape("Bez kódu se čárový kód na cenovku nevytiskne.");
    const encoded = this._barcodeModules?.(raw);
    if (!encoded) return this._escape("Tenhle kód nelze zakódovat - použijte číslice nebo běžné znaky bez diakritiky.");
    const kind = { ean13: "EAN-13", ean8: "EAN-8", code128: "Code 128" }[encoded.kind] || encoded.kind;
    if (encoded.text !== raw.replace(/\s/g, "")) {
      return `${this._escape(kind)} · ${this._escape("kontrolní číslice opravena na")} <strong>${this._escape(encoded.text)}</strong>`;
    }
    return `${this._escape(kind)} · ${this._escape("vytiskne se")} <strong>${this._escape(encoded.text)}</strong>`;
  },

  _renderPriceSaleDialog() {
    const address = this._activePriceSaleDeviceAddress;
    if (!address) return "";
    const devices = this._result?.devices || (typeof this._devices === "function" ? this._devices() : []);
    const device = devices.find((d) => String(d.address || "").toUpperCase() === String(address).toUpperCase())
      || { address, display_name: address };

    const bindings = this._devicePriceSaleBindings(address);
    const keys = this._priceTemplateBindingKeys();
    const field = (key, legacyIcon, fallback) => this._devicePriceSaleField(bindings, key, legacyIcon, fallback);

    const productTitle = field(keys.title, "tag-outline", "Jablka Golden");
    const oldPriceVal = field(keys.was, "cash-multiple", "199,90");
    const newPriceVal = field(keys.price, "currency-usd", "149,90");
    const productCode = field(keys.code, "barcode", "8594001234561");
    const amount = field(keys.amount, "weight", "");
    const unitPrice = field(keys.unitPrice, "scale-balance", "");
    const origin = field(keys.origin, "earth", "");
    const grade = field(keys.grade, "medal-outline", "");
    const validity = field(keys.validity, "calendar-range", "");
    const lowest = field(keys.lowest, "chart-timeline-variant", "");
    const club = field(keys.club, "card-account-details-outline", "");

    const summary = this._priceSaleSummary(oldPriceVal, newPriceVal);
    const derivedUnit = this._priceTagUnitPrice?.(newPriceVal, amount, "Kč") || "";

    const textField = (id, label, icon, value, placeholder, note = "") => `
      <div class="price-sale-input-group">
        <label for="${id}"><ha-icon icon="mdi:${icon}"></ha-icon> ${label}</label>
        <div class="price-sale-input-wrap">
          <input type="text" id="${id}" value="${this._escape(value)}" placeholder="${this._escape(placeholder)}">
        </div>
        ${note ? `<p class="price-sale-code-note" id="${id}Note">${note}</p>` : ""}
      </div>`;

    return `<div class="modal-backdrop price-sale-dialog-backdrop" data-price-sale-close>
      <section class="price-sale-dialog card" role="dialog" aria-modal="true">
        <header class="price-sale-header">
          <div class="price-sale-header-left">
            <span class="price-sale-badge-icon"><ha-icon icon="mdi:tag-outline"></ha-icon></span>
            <div class="price-sale-header-text">
              <h2>Nastavení Cenovky</h2>
              <p>${this._escape(device.display_name || device.address)} · Nastavení údajů a akce</p>
            </div>
          </div>
          <button type="button" class="price-sale-close-btn" data-price-sale-close aria-label="Zavřít"><ha-icon icon="mdi:close"></ha-icon></button>
        </header>

        <div class="price-sale-body">
          <div class="price-sale-full-field">
            <label for="priceSaleTitle"><ha-icon icon="mdi:format-title"></ha-icon> Název produktu</label>
            <div class="price-sale-input-wrap">
              <input type="text" id="priceSaleTitle" value="${this._escape(productTitle)}" placeholder="Např. Jablka Golden">
            </div>
          </div>

          <div class="price-sale-inputs-grid">
            ${textField("priceSaleOldPrice", "Běžná / Původní cena", "currency-usd-off", oldPriceVal, "199,90")}
            ${textField("priceSaleNewPrice", "Akční cena (sleva)", "tag-text-outline", newPriceVal, "149,90")}
          </div>

          <div class="price-sale-inputs-grid">
            ${textField("priceSaleAmount", "Množství balení", "weight", amount, "1 kg / 0,75 l / 6 ks",
              this._priceSaleUnitNote(derivedUnit, unitPrice))}
            ${textField("priceSaleUnitPrice", "Měrná cena (nepovinné)", "scale-balance", unitPrice, derivedUnit || "149,90 Kč/kg")}
          </div>

          <div class="price-sale-inputs-grid">
            ${textField("priceSaleOrigin", "Země původu", "earth", origin, "ČR")}
            ${textField("priceSaleGrade", "Třída jakosti", "medal-outline", grade, "I. jakost")}
          </div>

          <div class="price-sale-full-field">
            <label for="priceSaleCode"><ha-icon icon="mdi:barcode"></ha-icon> Kód zboží / EAN (volitelné)</label>
            <div class="price-sale-input-wrap">
              <input type="text" id="priceSaleCode" value="${this._escape(productCode)}" placeholder="8594001234561">
            </div>
            <p class="price-sale-code-note" id="priceSaleCodeNote">${this._priceSaleCodeNote(productCode)}</p>
          </div>

          <div class="price-sale-inputs-grid">
            ${textField("priceSaleValidity", "Platnost akce", "calendar-range", validity, "do 15. 9.")}
            ${textField("priceSaleLowest", "Nejnižší cena za 30 dní", "chart-timeline-variant", lowest, "179,90 Kč")}
          </div>

          <div class="price-sale-full-field">
            <label for="priceSaleClub"><ha-icon icon="mdi:card-account-details-outline"></ha-icon> Klubová cena s věrnostní kartou (nepovinné)</label>
            <div class="price-sale-input-wrap">
              <input type="text" id="priceSaleClub" value="${this._escape(club)}" placeholder="129,90">
            </div>
          </div>

          <div class="price-sale-hero-summary">
            <div class="price-sale-summary-icon"><ha-icon icon="mdi:ticket-percent-outline"></ha-icon></div>
            <div class="price-sale-summary-text">
              <div class="summary-discount-row">
                <span class="summary-discount-badge">- ${summary.percent} %</span>
                <span class="summary-save-text">Ušetříte <strong>${this._escape(summary.saved)}</strong></span>
              </div>
              <small>Akce vysází cenu červeně, přeškrtne původní a přidá červený štítek se slevou. Podklad zůstane bílý, aby cenovka zůstala čitelná i z dálky.</small>
            </div>
          </div>
        </div>

        <footer class="price-sale-actions">
          <button type="button" class="price-sale-btn save-sale" data-price-sale-apply="${this._escape(address)}">
            <ha-icon icon="mdi:lightning-bolt"></ha-icon> Zapnout slevu (Červená AKCE na displej)
          </button>
          <button type="button" class="price-sale-btn turn-off" data-price-sale-disable="${this._escape(address)}">
            <ha-icon icon="mdi:circle-outline"></ha-icon> Použít běžnou cenu (Černobílá cenovka)
          </button>
        </footer>
      </section>
    </div>`;
  },

  // Both prices arrive as whatever a person typed, so the arithmetic is done on
  // the digits dug out of them rather than on a strict parse.
  _priceSaleSummary(oldValue, newValue) {
    const toNumber = (value) => {
      const match = String(value ?? "").replace(/\s| /g, "").replace(",", ".").match(/\d+(\.\d+)?/);
      return match ? Number(match[0]) : NaN;
    };
    const was = toNumber(oldValue);
    const now = toNumber(newValue);
    if (!Number.isFinite(was) || !Number.isFinite(now) || was <= 0 || now < 0 || now >= was) {
      return { percent: 0, saved: "0,00 Kč" };
    }
    return {
      percent: Math.round(((was - now) / was) * 100),
      saved: `${(was - now).toFixed(2).replace(".", ",")} Kč`,
    };
  },

  _priceSaleUnitNote(derived, stated) {
    if (stated) return this._escape("Měrnou cenu jste zadali ručně, dopočet se nepoužije.");
    if (derived) return `${this._escape("Dopočítá se na")} <strong>${this._escape(derived)}</strong>`;
    return this._escape("Doplňte jednotku (kg, g, l, ml, ks, m), ať jde měrná cena dopočítat.");
  },

  _renderDisplayDetailSettings(device, primaryTemplate, routeOnly = false) {
    const address = String(device?.address || "").toUpperCase();
    const automation = (this._automations || []).find((item) => String(item.address || "").toUpperCase() === address);
    const busy = !!automation && this._automationBusyAddress === automation.address;
    const enabled = !!automation && automation.enabled !== false;
    const writing = (this._queue?.jobs || []).some((job) => job.status === "writing" && job.operation === "entity_update" && String(job.address || "").toUpperCase() === address);
    const paths = Array.isArray(device?.paths) ? device.paths : [];
    const gatewayPaths = paths.filter((path) => path.type === "gateway");
    const manual = device?.gateway_selection === "manual";
    const selectedRoute = manual ? String(device?.selected_gateway_id || "local") : "";
    const routeOptions = [
      `<option value="" ${selectedRoute === "" ? "selected" : ""}>Automaticky – nejsilnější a nejméně vytížená cesta</option>`,
      ...gatewayPaths.map((path) => `<option value="${this._escape(path.id)}" ${selectedRoute === String(path.id) ? "selected" : ""}>${this._escape(path.name || "Gateway")}${Number.isFinite(Number(path.rssi)) ? ` (${Math.round(Number(path.rssi))} dBm)` : ""}</option>`),
    ].join("");
    const preferred = device?.preferred_path;
    const battery = this._batteryInfo(device);
    const rssi = Number(device?.rssi);
    const automationBlock = automation ? `
      <div class="card dd-card">
        <div class="dd-card-head"><span class="dd-card-icon"><ha-icon icon="mdi:calendar-sync"></ha-icon></span><div class="dd-card-title"><strong>Automatický zápis</strong><small>${writing ? "Právě zapisuje" : enabled ? "Displej se aktualizuje sám" : "Pozastaveno"}</small></div>
          ${busy ? `<span class="au-saving"><ha-icon class="spin" icon="mdi:loading"></ha-icon>Ukládám</span>` : ""}
          <span class="au-grow"></span>
          <button type="button" class="au-switch ${enabled ? "is-on" : ""}" data-automation-enabled="${this._escape(automation.address)}" data-automation-next-enabled="${enabled ? "0" : "1"}" aria-pressed="${enabled ? "true" : "false"}" title="${enabled ? "Pozastavit automatické aktualizace" : "Zapnout automatické aktualizace"}" ${busy ? "disabled" : ""}></button></div>
        ${enabled ? this._renderAutomationCountdown(automation, writing) : ""}
        ${this._renderAutomationControls(automation, busy)}
        <button type="button" class="au-delete" data-automation-delete="${this._escape(automation.address)}" ${busy ? "disabled" : ""}><ha-icon icon="mdi:trash-can-outline"></ha-icon>Smazat automatický zápis</button>
      </div>` : `
      <div class="card dd-card">
        <div class="dd-card-head"><span class="dd-card-icon"><ha-icon icon="mdi:calendar-sync"></ha-icon></span><div class="dd-card-title"><strong>Automatický zápis</strong><small>Zatím není zapnutý</small></div></div>
        <p class="au-help">Automatický zápis se objeví po prvním odeslání návrhu s napojenými hodnotami. Pak tu nastavíte, co aktualizaci spouští a jak často.</p>
        <button type="button" class="dd-link" data-display-detail-tab="templates"><ha-icon icon="mdi:view-grid-outline"></ha-icon>Vybrat šablonu</button>
      </div>`;
    return `<div class="dd-settings">
      ${routeOnly ? "" : automationBlock}
      <div class="dd-column">
        <div class="card dd-card">
          <div class="dd-card-head"><span class="dd-card-icon"><ha-icon icon="mdi:router-wireless"></ha-icon></span><div class="dd-card-title"><strong>Připojení</strong><small>Kudy se do displeje zapisuje</small></div></div>
          <label class="au-label" for="ddRoute">Trasa zápisu</label>
          <select id="ddRoute" class="dd-select" data-display-route-select="${this._escape(device.address)}" ${gatewayPaths.length ? "" : "disabled"}>${routeOptions}</select>
          <p class="au-help">${gatewayPaths.length ? "Automaticky vybírá nejsilnější a nejméně vytíženou gateway. Pevná gateway se zamkne, dokud ji nevrátíte na automatiku." : "Zatím tento displej neslyší žádná gateway. Zapisuje se přes Bluetooth Home Assistantu."}</p>
          <div class="dd-facts">
            <span><small>Právě používá</small><strong>${this._escape(preferred?.name || "Nedostupné")}</strong></span>
            <span><small>Signál</small><strong>${signalChip(rssi)}</strong></span>
            <span><small>Baterie</small><strong>${this._batteryChip(device)}</strong></span>
          </div>
        </div>
        ${routeOnly ? "" : `<div class="card dd-card">
          <div class="dd-card-head"><span class="dd-card-icon"><ha-icon icon="mdi:database-cog-outline"></ha-icon></span><div class="dd-card-title"><strong>Zdroje dat</strong><small>Které entity plní šablonu</small></div></div>
          ${primaryTemplate ? `<p class="au-help">Šablona <b>${this._escape(primaryTemplate.title)}</b> čte hodnoty z Home Assistantu.</p><button type="button" class="dd-link" data-display-template-configure="${this._escape(primaryTemplate.id)}"><ha-icon icon="mdi:database-cog-outline"></ha-icon>Nastavit zdroje dat</button>` : `<p class="au-help">Nejdřív vyberte šablonu.</p><button type="button" class="dd-link" data-display-detail-tab="templates"><ha-icon icon="mdi:view-grid-outline"></ha-icon>Vybrat šablonu</button>`}
        </div>`}
      </div>
    </div>`;
  },

  _renderDisplaySettingsPage() {
    const device = this._device();
    if (!device) {
      return `<section class="display-settings-page">
        <div class="card display-settings-panel"><h1>Displej nebyl nalezen</h1><p>Vraťte se na hlavní stránku a vyberte dostupný displej.</p></div>
      </section>`;
    }
    if (!["templates", "designer"].includes(this._displaySettingsView)) this._displaySettingsView = "templates";
    // Editor šablon je plnohodnotný i na mobilu (panel-editor-v3.mixin.js), dřívější upozornění zrušeno.
    return `<section class="display-settings-page">
      ${this._displaySettingsView === "templates" ? this._renderDisplayTemplatesSection(device) : ""}
      ${this._displaySettingsView === "designer" ? this._renderDisplayTemplateEditor(device) : ""}
      ${this._renderTemplatePlacementDialog(device)}
      ${this._renderPriceSaleDialog()}
    </section>`;
  },

  // ------------------------------------------------------- setup guidance ---

  // What each template needs before it can show anything real.
  //
  // The three generic steps that used to sit in a hover tooltip were true of every
  // template and therefore told you nothing: a calendar template is useless until a
  // calendar integration exists, and nothing in the panel said so. Every entry below
  // names the integrations that produce the entities the template binds to, so the
  // answer to "why is this still showing sample data" is one click away.
  //
  // `domain` is what the integration puts in the entity id, which is also how the
  // dialog checks whether it is already installed. `core: true` means Home Assistant
  // ships it, so a documentation link is safe to offer; everything else is named
  // without a link, because promising a URL for a community integration that may have
  // moved is worse than not linking at all.
  _templateSetupRecipes() {
    return Object.fromEntries(DISPLAY_TEMPLATES.map((entry) => [entry.catalog.id, entry.setup]));
  },

  _hasEntityDomain(domain) {
    const states = this._hass?.states || {};
    const prefix = `${domain}.`;
    return Object.keys(states).some((entityId) => entityId.startsWith(prefix));
  },

  // One requirement per card, even when several integrations satisfy it.
  //
  // Alternatives used to be listed as separate cards, each with its own
  // status. Because the status is a domain check and alternatives share a
  // domain, they always agreed - so one missing weather integration showed as
  // three red "Chybí" badges, and installing Met.no turned AccuWeather and
  // OpenWeatherMap green too, claiming integrations the user does not have.
  // Entries that carry the same `oneOf` label are one requirement with one
  // status and the options listed inside it.
  _templateIntegrationGroups(recipe) {
    const states = this._hass?.states || {};
    const normalize = (value) => String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    const groups = [];
    const byLabel = new Map();
    for (const item of recipe.integrations || []) {
      const friendlyNames = new Set((item.entityFriendlyNames || []).map(normalize));
      const foundByPrefix = Array.isArray(item.entityPrefixes) && item.entityPrefixes.length
        && Object.keys(states).some((entityId) => item.entityPrefixes.some((prefix) => entityId.startsWith(prefix)));
      const foundByName = friendlyNames.size > 0 && Object.values(states).some((state) => friendlyNames.has(normalize(state?.attributes?.friendly_name)));
      const found = item.internal || ((item.entityPrefixes || []).length || friendlyNames.size
        ? foundByPrefix || foundByName
        : this._hasEntityDomain(item.domain));
      const documentationUrl = item.url || (item.core && !item.helper ? `https://www.home-assistant.io/integrations/${item.domain}/` : "");
      const option = { name: item.name, why: item.why, domain: item.domain, documentationUrl, linkLabel: item.linkLabel || "Dokumentace" };
      const label = item.oneOf || "";
      if (!label) {
        groups.push({ label: item.name, domain: item.domain, found, choice: false, options: [option] });
        continue;
      }
      const existing = byLabel.get(label);
      if (existing) {
        existing.options.push(option);
        // Any one of them satisfies the requirement.
        existing.found = existing.found || found;
        continue;
      }
      const group = { label, domain: item.domain, found, choice: true, options: [option] };
      byLabel.set(label, group);
      groups.push(group);
    }
    return groups;
  },

  // A miniature of the actual split: both templates rendered through the same
  // catalog-thumbnail renderer used everywhere else, just sized to the half
  // (or whole) they would occupy. This is what makes the choice legible - a
  // label like "Nahoře" does not say whether the weather template's footer
  // survives being squeezed into a quarter of the display, but the thumbnail
  // does.
  _renderTemplatePlacementPreview(slotIndex, assigned, templates, nextTemplate, width, height, layout) {
    const preview = (template, slotWidth, slotHeight) => this._renderDisplayTemplateCatalogPreview(
      template, slotWidth >= slotHeight ? "landscape" : "portrait", { width: slotWidth, height: slotHeight },
    );
    const slots = this._displayTemplateLayoutSlots(layout, width, height);
    const blank = templates.find((item) => item.id === "blank");
    const bodies = slots.map((slot, index) => {
      const current = templates.find((item) => item.id === assigned[index]) || blank;
      const template = index === slotIndex ? nextTemplate : current;
      const style = `left:${slot.x / width * 100}%;top:${slot.y / height * 100}%;width:${slot.w / width * 100}%;height:${slot.h / height * 100}%`;
      return `<span class="template-placement-slot ${index === slotIndex ? "is-incoming" : "is-existing"}" style="${style}">${preview(template, slot.w, slot.h)}<b>${index + 1}</b></span>`;
    }).join("");
    return `<span class="template-placement-preview layout-${layout}" style="aspect-ratio:${width}/${height}">${bodies}</span>`;
  },

  // Where a second (or third, replacing one of two) template goes when the
  // display already carries at least one full-size one. Dragging straight
  // onto an edge of the preview picks this in one gesture already (see the
  // drop-zone cross in the dropzone markup below); this dialog is the same
  // five choices for anyone who clicked the template tile instead of
  // dragging it.
  _renderTemplatePlacementDialog(device) {
    const pending = this._pendingDisplayTemplateConflict;
    if (!pending?.templateId) return "";
    const templates = this._displayTemplateCards();
    const nextTemplate = templates.find((item) => item.id === pending.templateId);
    if (!nextTemplate) return "";
    const assigned = this._assignedDisplayTemplates(device);
    const size = this._devicePreviewSize(device);
    const orientation = this._displayTemplateOrientation === "landscape" ? "landscape" : "portrait";
    const long = Math.max(size.width, size.height);
    const short = Math.min(size.width, size.height);
    const previewWidth = orientation === "landscape" ? long : short;
    const previewHeight = orientation === "landscape" ? short : long;
    // A "single" layout with its one slot already occupied no longer opens
    // this dialog at all - hasTemplateSlotConflict in panel-inspector.mixin.js
    // treats "single" as a plain replace regardless of occupancy, and the
    // drag/drop path assigns straight into slot-0 without ever going through
    // _pendingDisplayTemplateConflict. This stand-in is kept only as a defensive
    // fallback in case something else sets that state for a "single" layout in
    // the future; it swaps in the two-up split so the picker would have a real
    // second destination instead of a lone "Celý displej" that would just
    // replace what's already there.
    const dialogLayoutId = assigned.length && this._displayTemplateLargeLayout === "single"
      ? "side-by-side"
      : this._displayTemplateLargeLayout;
    const layoutDefinition = this._displayTemplateLayoutDefinition(dialogLayoutId);
    const slots = this._displayTemplateLayoutSlots(layoutDefinition.id, previewWidth, previewHeight);
    const options = slots.map((slot, index) => {
      const current = templates.find((item) => item.id === assigned[index]);
      const orientationLabel = slot.w >= slot.h ? "na šířku" : "na výšku";
      const hint = current && current.id !== "blank"
        ? `Nahradí šablonu „${this._escape(current.title)}“.`
        : `Volné místo · ${orientationLabel}.`;
      return { index, label: layoutDefinition.id === "single" ? "Celý displej" : `${index + 1}. pozice`, hint };
    });
    const description = `Aktivní rozložení <strong>${this._escape(layoutDefinition.label)}</strong>. Vyberte přímo místo, do kterého se šablona vloží.`;
    return `<div class="modal-backdrop template-space-dialog-backdrop">
      <section class="template-space-dialog" role="dialog" aria-modal="true" aria-labelledby="templateSpaceDialogTitle">
        <span class="template-space-dialog-icon"><ha-icon icon="mdi:view-dashboard-edit-outline"></ha-icon></span>
        <div>
          <small>Umístění do rozložení</small>
          <h2 id="templateSpaceDialogTitle">Kam umístit šablonu „${this._escape(nextTemplate.title)}“?</h2>
          <p>${description}</p>
        </div>
        <div class="template-placement-options">
          ${options.map(({ index, label, hint }) => `<button type="button" class="template-placement-option is-slot" data-template-placement="slot-${index}">
            ${this._renderTemplatePlacementPreview(index, assigned, templates, nextTemplate, previewWidth, previewHeight, layoutDefinition.id)}
            <span class="template-placement-option-text"><strong>${label}</strong><small>${hint}</small></span>
          </button>`).join("")}
        </div>
        <div class="template-space-dialog-actions">
          <button type="button" class="ghost" data-template-placement="cancel">Zrušit</button>
        </div>
      </section>
    </div>`;
  },

  _displayTemplateCards() {
    const userTemplates = (this._userDisplayTemplates || [])
      .filter((template) => template
        && String(template.id || "").startsWith("user-template-")
        && template.action !== "dratek_logo_broadcast")
      .map((template) => ({
        ...structuredClone(template),
        broadcast: template.action === "dratek_logo_broadcast",
        id: String(template.id),
        title: String(template.title || "Vlastní šablona"),
        variables: Array.isArray(template.variables) ? template.variables : [],
        user_created: true,
        kind: "custom",
      }));
    const templates = [
      { id: "blank", number: "00", category: "custom", title: "Prázdná šablona", variables: [] },
      ...userTemplates,
      ...DISPLAY_TEMPLATE_CATALOG,
    ];
    const prepared = new Set(["blank", ...DISPLAY_TEMPLATES.filter((entry) => entry.prepared).map((entry) => entry.catalog.id)]);

    return templates.map((template) => ({
      ...template,
      kind: template.user_created ? "custom" : prepared.has(template.id) ? "prepared" : "custom",
    }));
  },

  _prepareDisplayTemplateBindings(template) {
    if (!template) return;
    this._displayTemplateBindings ||= {};
    // Weather template: the first weather.* entity that works; none -> the built-in source (Open-Meteo,
    // see panel-weather-builtin.mixin.js). Before Home Assistant's states have arrived nothing is chosen yet.
    const knownStates = Object.keys(this._hass?.states || {});
    const weatherEntity = (template.id === "weather" || template.id === "v2_weather")
      ? (knownStates.find((entityId) => entityId.startsWith("weather.") && !this._weatherEntityUnavailable(entityId))
        || (knownStates.length ? "builtin:weather" : ""))
      : "";
    const czSpotBindings = template.id === "cz_spot_prices" ? this._czSpotTemplateBindings() : {};
    template.variables.forEach((variable, index) => {
      const meta = this._templateVariableMeta(variable, index);
      const key = `${template.id}:${meta.key}`;
      if (Object.prototype.hasOwnProperty.call(this._displayTemplateBindings, key) && this._displayTemplateBindings[key] && template.id !== "cz_spot_prices") return;
      if (meta.automatic) {
        this._displayTemplateBindings[key] = `internal:${meta.key}`;
        return;
      }
      const suggested = weatherEntity || czSpotBindings[index] || (template.id === "cz_spot_prices" ? "" : this._suggestTemplateEntity(meta, template.id));
      if (suggested || !this._displayTemplateBindings[key]) this._displayTemplateBindings[key] = suggested;
    });
  },

  // Whether a template's data slots actually point at real entities yet, as
  // opposed to still showing sample data. Automatic slots (time, date, …) do
  // not count - they never need a user choice. A template with no non-automatic
  // slots at all (blank, a user-drawn template, the radar map) has nothing to
  // configure, so it is reported as "complete" rather than "empty": there is no
  // unset state for a card that never asks for one.
  _templateBindingStatus(template) {
    if (template?.id === "transport") {
      // The second stop is optional, so it is never counted as missing - a
      // board watching one stop is a finished configuration, not a half one.
      const configured = Boolean(String(this._displayTemplateConfig?.transit_stop_id || "").trim());
      return { total: 1, done: configured ? 1 : 0, state: configured ? "complete" : "empty" };
    }
    const variables = Array.isArray(template?.variables) ? template.variables : [];
    const bindings = this._displayTemplateBindings || {};
    let total = 0;
    let done = 0;
    variables.forEach((variable, index) => {
      const meta = this._templateVariableMeta(variable, index);
      if (meta.automatic) return;
      total += 1;
      const value = bindings[`${template.id}:${meta.key}`];
      if (typeof value === "string" && value.trim()) done += 1;
    });
    if (!total) return { total: 0, done: 0, state: "complete" };
    if (done >= total) return { total, done, state: "complete" };
    if (done > 0) return { total, done, state: "partial" };
    return { total, done, state: "empty" };
  },

  // A visible warning, not a lock. Sample data is still a valid thing to send
  // to an eInk display, so only its explicit Configure button catches pointer
  // events and the send button remains governed solely by whether a template
  // is present. The same fragment is used in the catalog and on the physical
  // display preview.
  //
  // There is no longer a "you can still send it" chip beside the button. It
  // was reassurance for a restriction that does not exist - nothing here has
  // ever been disabled - and it read as a second, competing action next to
  // the one button that actually does something. The layer itself carries
  // that meaning now by being mostly transparent: you can see the template
  // through it, so it does not look like a blocked screen.
  _renderTemplateConfigurationWarning(template, status = null) {
    const current = status || this._templateBindingStatus(template);
    if (!current || current.state === "complete") return "";
    const partial = current.state === "partial";
    return `<span class="template-unconfigured-warning is-${partial ? "partial" : "empty"}" aria-label="${partial ? "Nastavení šablony není dokončené" : "Šablona není nastavená"}">
      <span class="template-unconfigured-warning-content">
        <ha-icon icon="mdi:${partial ? "progress-alert" : "alert-circle-outline"}"></ha-icon>
        <strong>${partial ? "Nastavení není dokončené" : "Šablona není nastavená"}</strong>
        <small>${partial ? "Část hodnot stále používá ukázková data" : "Zobrazuje zatím ukázková data"}</small>
        <span class="template-unconfigured-warning-actions">
          <button type="button" data-display-template-configure="${this._escape(template.id)}" title="Nastavit zdroje dat šablony ${this._escape(template.title)}"><ha-icon icon="mdi:database-cog-outline"></ha-icon>Nastavit</button>
        </span>
      </span>
    </span>`;
  },

  _czSpotTemplateBindings() {
    const states = this._hass?.states;
    if (!states) return {};
    if (this._czSpotCacheStates === states && this._czSpotCacheResult) {
      return this._czSpotCacheResult;
    }
    const entityIds = Object.keys(states);
    const usable = (entityId) => entityId && states[entityId] && !["unavailable", "unknown"].includes(String(states[entityId].state).toLowerCase());

    const findEntity = (base, duplicate = "") => {
      const preferred = duplicate ? `${base}${duplicate}` : base;
      if (usable(preferred)) return preferred;
      if (usable(base)) return base;
      return entityIds.find((entityId) => entityId === preferred || entityId.startsWith(`${base}_`)) || "";
    };

    let sensorEntries = null;
    const getSensorEntries = () => {
      if (sensorEntries) return sensorEntries;
      const normalize = (value) => String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
      sensorEntries = entityIds
        .filter((entityId) => entityId.startsWith("sensor.") && usable(entityId))
        .filter((entityId) => {
          const fn = states[entityId]?.attributes?.friendly_name || "";
          return /spot|electr|elektr|cena|price/i.test(entityId) || /spot|electr|elektr|cena|price/i.test(fn);
        })
        .map((entityId) => {
          const friendlyName = normalize(states[entityId]?.attributes?.friendly_name);
          return { entityId, friendlyName, searchable: normalize(`${entityId} ${friendlyName}`) };
        });
      return sensorEntries;
    };

    const findNamedEntity = (aliases, excluded = []) => {
      const entries = getSensorEntries();
      const normalize = (value) => String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
      const wanted = aliases.map(normalize);
      const rejected = excluded.map(normalize);
      const allowed = (entry) => !rejected.some((term) => entry.searchable.includes(term));
      return entries.find((entry) => allowed(entry) && wanted.includes(entry.friendlyName))?.entityId
        || entries.find((entry) => allowed(entry) && wanted.some((term) => entry.searchable.includes(term)))?.entityId
        || "";
    };

    const currentCandidates = [
      "sensor.current_buy_electricity_price_15min",
      "sensor.current_buy_electricity_price",
      "sensor.current_spot_electricity_price_15min",
      "sensor.current_spot_electricity_price",
    ];
    let current = currentCandidates.map((base) => findEntity(base)).find(Boolean) || "";
    if (!current) current = findNamedEntity(["Aktuální spotová cena elektřiny", "Current spot electricity price"], ["je nejlevnější", "is cheapest"]);
    if (!current) {
      current = entityIds.find((entityId) => {
        if (!entityId.startsWith("sensor.")) return false;
        const state = states[entityId];
        const attributes = state?.attributes || {};
        const timestampCount = Object.keys(attributes).filter((key) => (key.startsWith("20") || key.includes("T")) && !Number.isNaN(Date.parse(key))).length;
        const name = `${entityId} ${attributes.friendly_name || ""}`.toLowerCase();
        return timestampCount >= 20 && name.includes("electric") && name.includes("price");
      }) || "";
    }
    const match = current ? current.match(/^sensor\.current_(buy|spot)_electricity_price(_15min)?(_\d+)?$/) : null;
    let result;
    if (match) {
      const trade = match[1];
      const interval = match[2] || "";
      const duplicate = match[3] || "";
      const orderInterval = interval ? "15min" : "hour";
      const tMin = findEntity(`sensor.${trade}_cheapest_electricity_today${interval}`, duplicate);
      const tMax = findEntity(`sensor.${trade}_most_expensive_electricity_today${interval}`, duplicate);
      const tmMin = findEntity(`sensor.${trade}_cheapest_electricity_tomorrow${interval}`, duplicate);
      const tOrder = findEntity(`sensor.current_${trade}_electricity_${orderInterval}_order`, duplicate);
      if (tMin && tMax && tmMin && tOrder) {
        result = { 0: current, 1: current, 2: tMin, 3: tMax, 4: tmMin, 5: tOrder };
      }
    }
    if (!result) {
      const named = {
        todayMin: findNamedEntity(["Dnešní nejlevnější spotová cena elektřiny", "Spot cheapest electricity today"]),
        todayMax: findNamedEntity(["Dnešní nejdražší spotová cena elektřiny", "Spot most expensive electricity today"]),
        tomorrowMin: findNamedEntity(["Zítřejší nejlevnější spotová cena elektřiny", "Spot cheapest electricity tomorrow"]),
        todayOrder: findNamedEntity(["Dnešní pořadí hodin spotových cen elektřiny", "Current spot electricity hour order", "Current spot electricity 15min order"]),
      };
      if (!match) {
        result = { 0: current, 1: current, 2: named.todayMin, 3: named.todayMax, 4: named.tomorrowMin, 5: named.todayOrder };
      } else {
        const trade = match[1];
        const interval = match[2] || "";
        const duplicate = match[3] || "";
        const orderInterval = interval ? "15min" : "hour";
        result = {
          0: current,
          1: current,
          2: findEntity(`sensor.${trade}_cheapest_electricity_today${interval}`, duplicate) || named.todayMin,
          3: findEntity(`sensor.${trade}_most_expensive_electricity_today${interval}`, duplicate) || named.todayMax,
          4: findEntity(`sensor.${trade}_cheapest_electricity_tomorrow${interval}`, duplicate) || named.tomorrowMin,
          5: findEntity(`sensor.current_${trade}_electricity_${orderInterval}_order`, duplicate) || named.todayOrder,
        };
      }
    }
    this._czSpotCacheStates = states;
    this._czSpotCacheResult = result;
    return result;
  },

  _templateLiveDataChanged(previousHass, nextHass) {
    if (!previousHass?.states || !nextHass?.states || this._activeTab !== "display-settings") return false;
    const watched = new Set(Object.values(this._displayTemplateBindings || {}).filter((value) => typeof value === "string" && !value.startsWith("internal:") && !value.startsWith("literal:")));
    const templates = this._currentDisplayTemplateSvgRequest?.()?.templates || [];
    for (const template of templates) {
      for (const item of this._templateEditorElementsFor(template)) {
        for (const cell of item.block?.footer || []) if (cell.entityId) watched.add(cell.entityId);
      }
    }
    Object.keys(nextHass.states)
      .filter((entityId) => /^(sensor|binary_sensor)\.(?:current_)?(?:buy|spot)_.*electricity|^sensor\.(?:buy|spot)_(?:cheapest|most_expensive)_electricity/.test(entityId))
      .forEach((entityId) => watched.add(entityId));
    return [...watched].some((entityId) => previousHass.states[entityId] !== nextHass.states[entityId]);
  },

  // The catalog tile shows the very drawing the display will get, laid out at the
  // panel's own resolution. It used to be a second, hand-written HTML rendering of
  // all twenty templates: the tile you picked and the picture that arrived on the
  // tag were two different designs by two different code paths, so every change to
  // one drifted silently from the other. There is now one renderer.
  _renderDisplayTemplateCatalogPreview(template, orientation, size) {
    const base = size && size.width && size.height ? size : { width: 250, height: 128 };
    const long = Math.max(base.width, base.height);
    const short = Math.min(base.width, base.height);
    const width = orientation === "landscape" ? long : short;
    const height = orientation === "landscape" ? short : long;
    if (template?.user_created) return this._renderUserDisplayTemplateCatalogPreview(template, orientation, width, height);
    // Meteoradar: karta ukazuje stejný render, jaký displej dostane (viz _radarSampleThumbnail).
    if (String(template?.id || "").includes("radar")) return this._radarSampleThumbnail(width, height, template.id);
    return this._templateSvgThumbnail(template, width, height);
  },

  // Karta Meteoradaru v galerii ukazuje to, co displej opravdu dostane: stejný render jako při
  // odeslání, pro rozměr, orientaci, paletu a nastavení vybraného displeje (stát / dosah, šipky).
  // Dokud obrázek nedorazí, drží místo světlý rámeček; když se stažení nepodaří (HA bez internetu,
  // kamera ještě neexistuje), nastoupí předrenderovaný vzorek nejbližšího tvaru.
  _radarSampleThumbnail(width, height, templateId = "radar") {
    const mode = String(templateId).includes("local") ? "local" : "country";
    const entry = this._meteoradarCacheEntry(this._meteoradarRequestSpec(width, height, mode).key);
    this._meteoradarWarm?.(width, height, mode);
    const frame = (href, attr, smooth = false) => `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" viewBox="0 0 ${width} ${height}" preserveAspectRatio="xMidYMid meet" ${attr}>`
      + `<rect width="${width}" height="${height}" fill="#fff"/>`
      + (href ? `<image x="0" y="0" width="${width}" height="${height}" preserveAspectRatio="xMidYMid meet" image-rendering="${smooth ? "auto" : "pixelated"}" href="${href}"></image>` : "")
      + "</svg>";
    // Jen náhled na obrazovce: při zmenšení měkký obraz (viz _meteoradarSoftSrc); displej dostane původní snímek.
    if (entry?.dataUrl) {
      const soft = this._meteoradarSoftSrc?.(entry, width, height, 280) || "";
      return soft ? frame(soft, 'data-radar-live="1" data-radar-soft="1"', true) : frame(entry.dataUrl, 'data-radar-live="1"');
    }
    if (!entry || !entry.error) return frame("", 'data-radar-loading="1"');
    const palette = this._displayPaletteKey?.() || "bwr";
    const samples = RADAR_SAMPLES[templateId] || RADAR_SAMPLES.radar;
    const set = samples[palette === "bw" ? "bw" : "bwr"];
    const ratio = width / Math.max(1, height);
    const shape = ratio >= 1.9 ? set.wide : ratio >= 0.9 ? set.card : set.tall;
    return frame(shape.src, 'data-radar-sample="1"');
  },

  _renderDisplayTemplateCatalogPreviewSlot(template, orientation, size) {
    const base = size && size.width && size.height ? size : { width: 250, height: 128 };
    const long = Math.max(base.width, base.height);
    const short = Math.min(base.width, base.height);
    const width = orientation === "landscape" ? long : short;
    const height = orientation === "landscape" ? short : long;
    if (template?.user_created && this._hasTrustedUserTemplatePreview(template)) {
      return this._renderDisplayTemplateCatalogPreview(template, orientation, base);
    }
    if (template?.id === "blank") {
      return `<span class="template-catalog-empty-preview"><ha-icon icon="mdi:plus"></ha-icon><small>Nová šablona</small></span>`;
    }
    // No "add a photo" empty state here: the card should read as a working
    // sample from the very first render, not an unfinished form field. The
    // bundled parrot (customImage()'s own fallback in _templateSvgSpecs) fills
    // this same lazy-preview slot until a real photo replaces it - the card
    // never has to know which of the two it is currently drawing.
    return `<span class="template-catalog-lazy-preview" data-template-preview-palette="${this._escape(this._previewPaletteFor(this._selectedDevice()) || "")}" data-template-catalog-preview="${this._escape(template?.id || "")}" data-template-preview-orientation="${orientation}" data-template-preview-width="${width}" data-template-preview-height="${height}"><span class="template-catalog-preview-skeleton"><i></i><i></i><i></i></span></span>`;
  },

  _hasTrustedUserTemplatePreview(template) {
    if (!String(template?.preview_image || "").startsWith("data:image/")) return false;
    // šablona s barevnými variantami: zachycený náhled platí jen pro paletu, pro kterou vznikl
    if (Object.keys(template.palette_variants || {}).length && (template.preview_palette || "") !== (this._variantKeyNow?.() || "")) return false;
    // A legacy self-reference (or missing base) may have baked the fallback
    // icon and catalog title into the snapshot. Rebuild from editable data.
    if (template?.base_template_id) {
      const base = this._templateBaseDefinition(template);
      if (!base || base.user_created || base.id === "blank") return false;
    }
    // Older derived templates already identify the prepared template beneath
    // them. A from-scratch template did not carry any preview provenance, and
    // the old save path could therefore capture whatever unrelated template
    // was still assigned to the display. Trust a blank-based raster only when
    // the save path explicitly records that it rendered this very template;
    // otherwise the live compositor below reconstructs it from editor_elements.
    return Boolean(template?.base_template_id)
      || String(template?.preview_template_id || "") === String(template?.id || "");
  },

  _renderUserDisplayTemplateCatalogPreview(template, orientation = template?.orientation, width = 250, height = 128) {
    if (this._hasTrustedUserTemplatePreview(template)) {
      return `<span class="user-template-catalog-canvas has-captured-preview"><img class="user-template-captured-preview" src="${this._escape(template.preview_image)}" alt="Náhled ${this._escape(template.title || "vlastní šablony")}"></span>`;
    }
    const elements = this._variantElementsFor(template, Array.isArray(template?.editor_elements) ? template.editor_elements : [], template?.palette_variants);
    const baseMarkup = template?.base_template_id ? this._templateSvgThumbnail(template, width, height) : "";
    const canvasRotation = this._userTemplateCanvasRotationStyle(template, orientation);
    const markup = elements.map((source) => {
      const item = this._orientedUserTemplateElement(source, template, orientation);
      const style = `left:${item.x}%;top:${item.y}%;width:${item.w}%;height:${item.h}%;transform:rotate(${item.rotation}deg);--element-color:${item.color};--element-fill:${item.fill};--element-stroke:${item.stroke};--element-stroke-width:${item.strokeWidth}px;--element-radius:${item.radius}px;--element-font-size:${item.fontSize}px;--element-font-weight:${item.fontWeight};--element-font-family:${item.fontFamily};--element-font-style:${item.fontStyle};--element-text-decoration:${item.textDecoration};--element-text-outline-width:${item.textOutlineWidth}px;--element-text-outline-color:${item.textOutlineColor};--element-text-border-width:${item.textBorderWidth}px;--element-text-border-color:${item.textBorderColor};--element-overlay-opacity:${item.overlayOpacity}%;${this._overlayFillScreenStyle(item.fill, item.overlayOpacity)};--element-text-align:${item.textAlign};--element-value:${Math.max(0, Math.min(100, item.value))}%`;
      let content = "";
      if (item.type === "image") content = `<img src="${this._escape(this._paletteImageSrc(item))}" alt="">`;
      // Composite elements are one SVG drawn by the component renderer;
      // the same markup is rasterised for the bitmap, so preview and print
      // cannot drift apart the way they had.
      else if (this._isTemplateComponentKind(item.type)) content = this._renderTemplateComponentSvg(item, width, height);
      else if (item.type === "text") content = `<span>${this._escape(item.text || item.label)}</span>`;
      else if (item.type === "block") content = this._renderTemplateBlockVisual(item, width, height);
      return `<span class="template-overlay template-overlay-${item.type} variant-${this._escape(item.blockKind || item.variant || "default")}" style="${style}" aria-hidden="true">${content}</span>`;
    }).join("");
    return `<span class="user-template-catalog-canvas">${baseMarkup}<span class="user-template-rotated-canvas ${canvasRotation.turn ? "is-whole-canvas-rotated" : ""}" style="${canvasRotation.style}">${markup}</span></span>`;
  },

  _renderDisplayTemplatesSection(device) {
    const size = this._devicePreviewSize(device);
    const editing = this._editingDeviceAddress === device.address;
    const largeDisplay = Math.max(size.width, size.height) >= 400 && Math.min(size.width, size.height) >= 300;
    const assignedTemplates = this._assignedDisplayTemplates(device);
    const cards = this._displayTemplateCards();
    const primaryTemplate = cards.find((item) => item.id === assignedTemplates[0]);
    const assignedTemplateCards = assignedTemplates.map((id) => cards.find((item) => item.id === id)).filter(Boolean);
    const orientation = this._displayTemplateOrientation === "landscape" ? "landscape" : "portrait";
    const layout = largeDisplay
      ? this._displayTemplateLayoutDefinition(this._displayTemplateLargeLayout).id
      : "single";
    const previewZoom = Math.max(0.5, Math.min(16, Number(this._displayTemplatePreviewZoom || 1)));
    const imageNavigation = assignedTemplates.includes("custom_image");
    const detailState = this._studioDisplayState(device);
    const detailTab = this._detailTabId(device);
    return `<section class="display-templates-inline detail-v2${detailTab === "look" ? " is-gal-step" : ""}">
      ${this._renderDetailHeader(device, detailState, editing)}
      ${this._renderDetailTrouble(detailState)}
      <div class="detail-grid">
        <aside class="detail-side ${largeDisplay ? "is-large-display" : "is-small-display"}">
          <div class="card display-template-drop-panel detail-preview-card is-${orientation} ${largeDisplay ? "is-large-display" : "is-small-display"}">
            ${largeDisplay ? this._renderDisplayTemplateLayoutControls(layout, orientation) : ""}
            <div class="display-template-dropzone ${assignedTemplates.length ? "has-template" : ""} ${imageNavigation ? "is-image-navigation" : ""}" data-display-template-dropzone tabindex="0" aria-label="Náhled displeje. Sem můžete přetáhnout šablonu.">
              ${primaryTemplate
                ? this._renderTemplatePhysicalDevicePreview(device, assignedTemplateCards, orientation, layout, true)
                : this._renderDevicePreview(device, "template")}
              ${largeDisplay ? this._renderDisplayTemplateDropZones(layout, orientation) : ""}
            </div>
            ${this._renderDetailMeta(device)}
            ${this._renderGalPreviewNote(device)}
            <div class="display-template-drop-controls">
              <strong class="detail-preview-title">Náhled displeje</strong>
              ${primaryTemplate ? `<span class="template-preview-mouse-hint"><ha-icon icon="mdi:mouse"></ha-icon>Kolečko: zoom až na pixely · levé tlačítko: posun · <b data-template-preview-zoom-value>${Math.round(previewZoom * 100)} %</b></span>` : `<span></span>`}
              <div class="display-template-orientation" role="group" aria-label="Orientace displeje">
                <button type="button" class="${orientation === "portrait" ? "is-active" : ""}" data-template-orientation="portrait" title="Na výšku"><ha-icon icon="mdi:phone-rotate-portrait"></ha-icon><span>Na výšku</span></button>
                <button type="button" class="${orientation === "landscape" ? "is-active" : ""}" data-template-orientation="landscape" title="Na šířku"><ha-icon icon="mdi:phone-rotate-landscape"></ha-icon><span>Na šířku</span></button>
              </div>
            </div>
          </div>
          <div class="card detail-send-card">
            <div class="detail-sendbar${detailTab === "look" ? " is-gal" : ""}">
            ${detailTab === "look" ? this._renderGalNext(this._galCtx(device)) : ""}
            <button type="button" class="display-template-send-button" ${this._isDisplayLocked?.(device) ? "data-dl-locked" : ""} data-template-send ${assignedTemplates.length && !this._templateSending ? "" : "disabled"} title="${assignedTemplates.length ? "Poslat obsah na displej" : "Nejdřív vyberte, co se má zobrazit"}">
              <ha-icon icon="mdi:${this._templateSending ? "loading" : this._isDisplayLocked?.(device) ? "lock-outline" : "send"}" ${this._templateSending ? 'class="spin"' : ""}></ha-icon>
              <span><strong>${this._templateSending ? "Odesílám…" : "Poslat na displej"}</strong></span>
            </button>
            </div>
            <p class="detail-send-hint">${assignedTemplates.length ? "Překreslení e-inku trvá asi 20 sekund, displej při něm krátce bliká." : "Nejdřív vyberte, co se má zobrazit."}</p>
            ${this._renderDetailLockSwitch?.(device) || ""}
            ${this._renderDetailRefreshCard(device)}
          </div>
        </aside>
        <div class="detail-main display-template-library">
          ${this._renderDetailTabs(device, primaryTemplate)}
          ${detailTab === "values" ? this._renderDetailValuesPanel(device, primaryTemplate) : ""}
          ${detailTab === "refresh" ? this._renderDetailRefreshPanel(device) : ""}
          ${detailTab !== "look" ? "" : `<section class="card step-card" id="detailPanel-look" role="tabpanel" aria-labelledby="detailTab-look" data-step="choose">
            ${this._renderGallery(this._galCtx(device))}
          </section>`}
        </div>
      </div>
      ${this._renderDetailAdvanced(device, primaryTemplate)}
    </section>${this._renderSendDialog()}`;
  },

  // _displayTemplateAssignments is filled by _applyDisplayTemplateConfig, which
  // only ever runs for the display open in the editor. The overview renders
  // every card, so asking this there used to answer "no templates" for every
  // display but the one last opened - which is why the AKCE / SLEVA button on a
  // cenovka card appeared only after you had been inside that display's editor
  // at least once, and vanished again after a reload.
  //
  // The drafts are loaded for all displays up front (_loadDevicePreviewDrafts),
  // and template_config.assignments in a draft is the very list this map is
  // rebuilt from, so it is the right fallback. Same precedence as
  // _devicePriceSaleActive: the live editor state wins for the selected
  // display, the stored draft answers for all the others.
  _assignedDisplayTemplates(device = this._device()) {
    const address = String(device?.address || this._selectedDeviceAddress || "").toUpperCase();
    const isSelected = !!address && address === String(this._selectedDeviceAddress || "").toUpperCase();
    const assigned = this._displayTemplateAssignments?.[address];
    if (Array.isArray(assigned) && assigned.length) return assigned.filter(Boolean).slice(0, 6);
    if (isSelected && Array.isArray(assigned)) return [];
    const draft = this._deviceDrafts?.[address] || {};
    const stored = draft.template_config?.assignments;
    if (Array.isArray(stored) && stored.length) return stored.filter((id) => typeof id === "string" && id).slice(0, 6);
    // Drafts written before template_config existed carry the flat shape.
    const legacy = Array.isArray(draft.assigned_templates) ? draft.assigned_templates : [];
    if (legacy.length) return legacy.filter((id) => typeof id === "string" && id).slice(0, 6);
    return typeof draft.template === "string" && draft.template ? [draft.template] : [];
  },

  _sentDisplayTemplates(device = this._device()) {
    const address = String(device?.address || this._selectedDeviceAddress || "").toUpperCase();
    const sent = this._deviceDrafts?.[address]?.sent_template_ids;
    if (Array.isArray(sent)) return sent.filter(Boolean).slice(0, 6);
    return [];
  },

  // What is really on the display, as opposed to the working draft. The draft
  // (template_config) is autosaved on every change, so it also carries
  // half-finished choices that were never sent. The send flow therefore keeps a
  // copy of the template_config it rendered and wrote (sent_template_config);
  // opening or leaving a display's detail puts the editor back to that copy.
  //   snapshot present  -> that is what the display shows
  //   snapshot null     -> something else was sent (the brand logo): empty state
  //   no snapshot, no preview image -> never sent anything: empty state
  //   no snapshot, but a preview exists -> sent before snapshots existed; the
  //     real config is unknown, so the stored draft is kept as it was.
  // Only the template config is touched; objects/variables of the classic
  // designer are left alone. Returns true when the editor state was reset.
  //
  // options.opening: the call comes from OPENING the detail (the editor was just
  // filled from the stored draft). A display that was sent before snapshots
  // existed has no snapshot; the stored draft is then the best knowledge of
  // what is on it, so it is adopted as the snapshot right now (and saved).
  // Every later unsent change of that display is then dropped on the next
  // visit like for any other display. Never done when leaving, because by then
  // the editor holds the user's unsent edits.
  _discardUnsentTemplateConcept(address = this._selectedDeviceAddress, options = {}) {
    const upper = String(address || "").toUpperCase();
    if (!upper || upper !== String(this._selectedDeviceAddress || "").toUpperCase()) return false;
    if (upper !== this._loadedDraftAddress) return false;
    const draft = this._deviceDrafts?.[upper] || null;
    const hasSnapshot = !!draft && Object.prototype.hasOwnProperty.call(draft, "sent_template_config");
    let config = null;
    if (hasSnapshot) {
      const snap = draft.sent_template_config;
      config = snap && typeof snap === "object" && !Array.isArray(snap) ? structuredClone(snap) : null;
    } else if (draft?.preview_image) {
      if (options.opening && draft.template_config && typeof draft.template_config === "object") {
        draft.sent_template_config = structuredClone(draft.template_config);
        this._draftDirty = true;
      }
      return false;
    }
    this._restoringDraft = true;
    try {
      this._restoreDisplayTemplateConfig(config);
    } finally {
      this._restoringDraft = false;
    }
    // Persisting the reset is the caller's business (and only worth a request
    // when it really changed something): it used to be an unconditional,
    // serialized save of the whole draft - two copies of every image in it -
    // on every open and every close of a display.
    try {
      if (this._compactStateKey(this._displayTemplateDraftPayload()) !== this._compactStateKey(draft?.template_config ?? null)) {
        this._draftDirty = true;
      }
    } catch (_error) {
      this._draftDirty = true;
    }
    return true;
  },

  _displayTemplateLayoutDefinitions() {
    return [
      { id: "single", label: "1 šablona", detail: "Celý displej", columns: 1, rows: 1, capacity: 1, icon: "rectangle-outline" },
      { id: "side-by-side", label: "2 vedle sebe", detail: "2 sloupce × 1 řádek", columns: 2, rows: 1, capacity: 2, icon: "view-column-outline" },
      { id: "stacked", label: "2 pod sebou", detail: "1 sloupec × 2 řádky", columns: 1, rows: 2, capacity: 2, icon: "view-agenda-outline" },
      { id: "columns-3", label: "3 vedle sebe", detail: "3 sloupce × 1 řádek", columns: 3, rows: 1, capacity: 3, icon: "view-column-outline" },
      { id: "columns-4", label: "4 vedle sebe", detail: "4 sloupce × 1 řádek", columns: 4, rows: 1, capacity: 4, icon: "view-column-outline" },
      { id: "grid-4", label: "2 × 2 na ležato", detail: "2 sloupce × 2 řádky", columns: 2, rows: 2, capacity: 4, icon: "view-grid-outline" },
      { id: "grid-6", label: "2 × 3 na ležato", detail: "3 sloupce × 2 řádky", columns: 3, rows: 2, capacity: 6, icon: "view-grid-plus-outline" },
      { id: "mixed-5", label: "2 nahoře + 3 dole", detail: "2 široké a 3 vysoké", columns: 6, rows: 3, capacity: 5, mixed: true, icon: "view-dashboard-outline" },
    ];
  },

  _displayTemplateLayoutDefinition(layout = this._displayTemplateLargeLayout) {
    const aliases = { "columns-2": "side-by-side", "rows-2": "stacked", "rows-3": "columns-3" };
    const requested = String(layout || "single");
    const normalized = aliases[requested] || requested;
    return this._displayTemplateLayoutDefinitions().find((item) => item.id === normalized)
      || this._displayTemplateLayoutDefinitions()[0];
  },

  // Both edges of a slot are rounded independently, never its width - so two
  // neighbours always agree on the boundary they share and the whole row still
  // adds up to the panel exactly (400 px in three columns becomes 133/133/134,
  // not 133.33 three times).
  //
  // Fractional geometry is what made the same photo look different in every
  // column. A slot starting at x=133.33 forces the renderer to resample
  // everything inside it a third of a pixel across; for text that is invisible,
  // but the custom-image template's content is already a black/red/white
  // halftone, and resampling blends neighbouring dots into greys that the final
  // e-ink quantisation then snaps somewhere else entirely. Column 1 (x=0, whole
  // pixel) kept its dots and its red; columns 2 and 3 lost well over half of it.
  // Layouts whose columns happened to divide evenly - 2 or 4 across a 400 px
  // panel - never showed the fault at all, which is why it looked like an image
  // problem rather than a geometry one.
  _snapLayoutSlot(x, y, w, h, width, height, index) {
    const left = Math.round(x * width);
    const top = Math.round(y * height);
    return {
      x: left,
      y: top,
      w: Math.round((x + w) * width) - left,
      h: Math.round((y + h) * height) - top,
      index,
    };
  },

  _displayTemplateLayoutSlots(layout, width, height) {
    const definition = this._displayTemplateLayoutDefinition(layout);
    const transposed = Number(height) > Number(width);
    if (definition.id === "mixed-5") {
      const normalized = [
        { x: 0, y: 0, w: 1 / 2, h: 1 / 3, index: 0 },
        { x: 1 / 2, y: 0, w: 1 / 2, h: 1 / 3, index: 1 },
        { x: 0, y: 1 / 3, w: 1 / 3, h: 2 / 3, index: 2 },
        { x: 1 / 3, y: 1 / 3, w: 1 / 3, h: 2 / 3, index: 3 },
        { x: 2 / 3, y: 1 / 3, w: 1 / 3, h: 2 / 3, index: 4 },
      ];
      return normalized.map((slot) => transposed
        ? this._snapLayoutSlot(slot.y, slot.x, slot.h, slot.w, width, height, slot.index)
        : this._snapLayoutSlot(slot.x, slot.y, slot.w, slot.h, width, height, slot.index));
    }
    const columns = transposed ? definition.rows : definition.columns;
    const rows = transposed ? definition.columns : definition.rows;
    return Array.from({ length: definition.capacity }, (_unused, index) => this._snapLayoutSlot(
      (index % columns) / columns,
      Math.floor(index / columns) / rows,
      1 / columns,
      1 / rows,
      width,
      height,
      index,
    ));
  },

  _renderDisplayTemplateLayoutControls(activeLayout, orientation = this._displayTemplateOrientation) {
    const definition = this._displayTemplateLayoutDefinition(activeLayout);
    const transposed = orientation === "portrait";
    const miniature = `<span class="display-grid-layout-mini layout-${definition.id} ${transposed ? "is-transposed" : ""}" style="--layout-columns:${transposed ? definition.rows : definition.columns};--layout-rows:${transposed ? definition.columns : definition.rows}">${Array.from({ length: definition.capacity }, () => "<i></i>").join("")}</span>`;
    const menu = this._displayTemplateLayoutMenuOpen
      ? `<button type="button" class="display-grid-layout-menu-scrim" data-display-grid-layout-menu-close tabindex="-1" aria-label="Zavřít nabídku rozložení"></button><div class="display-grid-layout-popup" data-display-grid-layout-popup role="menu" aria-label="Seznam rozložení velkého displeje">${this._displayTemplateLayoutDefinitions().map((item) => {
        const selected = item.id === definition.id;
        const itemMiniature = `<span class="display-grid-layout-mini layout-${item.id} ${transposed ? "is-transposed" : ""}" style="--layout-columns:${transposed ? item.rows : item.columns};--layout-rows:${transposed ? item.columns : item.rows}">${Array.from({ length: item.capacity }, () => "<i></i>").join("")}</span>`;
        return `<button type="button" class="display-grid-layout-popup-option ${selected ? "is-active" : ""}" data-display-grid-layout-choice="${item.id}" role="menuitemradio" aria-checked="${selected}">${itemMiniature}<span><strong>${this._escape(item.label)}</strong><small>${this._escape(item.detail)}</small></span><ha-icon icon="mdi:check-circle"></ha-icon></button>`;
      }).join("")}</div>`
      : "";
    return `<section class="display-grid-layout-controls"><header><span><ha-icon icon="mdi:view-dashboard-edit-outline"></ha-icon></span><div><strong>Rozložení velkého displeje</strong><small>Pozice pro kliknutí i přetažení šablony.</small></div></header><div class="display-grid-layout-picker ${this._displayTemplateLayoutMenuOpen ? "is-open" : ""}"><button type="button" class="display-grid-layout-trigger" data-display-grid-layout-menu aria-haspopup="menu" aria-expanded="${Boolean(this._displayTemplateLayoutMenuOpen)}">${miniature}<span><small>Aktivní rozložení</small><strong>${this._escape(definition.label)}</strong><em>${this._escape(definition.detail)}</em></span><ha-icon icon="mdi:chevron-${this._displayTemplateLayoutMenuOpen ? "up" : "down"}"></ha-icon></button>${menu}</div></section>`;
  },

  _renderDisplayTemplateDropZones(layout, orientation = this._displayTemplateOrientation) {
    const slots = this._displayTemplateLayoutSlots(layout, orientation === "portrait" ? 60 : 100, orientation === "portrait" ? 100 : 60);
    const width = orientation === "portrait" ? 60 : 100;
    const height = orientation === "portrait" ? 100 : 60;
    return `<div class="display-template-drop-zones layout-${layout}" data-display-template-drop-zones aria-hidden="true">${slots.map((slot, index) => `<span class="display-template-drop-zone" data-display-template-drop-zone="slot-${index}" title="Umístit do pozice ${index + 1}" style="left:${slot.x / width * 100}%;top:${slot.y / height * 100}%;width:${slot.w / width * 100}%;height:${slot.h / height * 100}%"><b>${index + 1}</b></span>`).join("")}</div>`;
  },

  _assignDisplayTemplate(device, templateId, replaceIndex = null) {
    const address = String(device?.address || this._selectedDeviceAddress || "").toUpperCase();
    if (!address || !templateId) return [];
    const size = this._devicePreviewSize(device);
    const largeDisplay = Math.max(size.width, size.height) >= 400 && Math.min(size.width, size.height) >= 300;
    const current = this._assignedDisplayTemplates(device);
    let next;
    if (!largeDisplay) {
      next = [templateId];
    } else if (current.includes(templateId)) {
      next = current;
    } else if (Number.isInteger(replaceIndex) && replaceIndex >= 0 && replaceIndex < current.length) {
      next = [...current];
      next[replaceIndex] = templateId;
    } else if (current.length < this._displayTemplateLayoutDefinition().capacity) {
      next = [...current, templateId];
    } else {
      // No free slot and no explicit replaceIndex - the layout is already at
      // capacity (e.g. "single" with its one slot occupied), so the new
      // template takes the first slot instead of silently growing the
      // assignment list past what the layout can actually show.
      next = [...current];
      next[0] = templateId;
    }
    this._displayTemplateAssignments ||= {};
    this._displayTemplateAssignments[address] = next;
    return next;
  },

  // Puts exactly one template on the display, discarding whatever else was
  // there. This is the "whole screen" placement choice - the other four
  // (left/right/top/bottom) keep the display's other slot intact instead.
  _assignDisplayTemplateFull(device, templateId) {
    const address = String(device?.address || this._selectedDeviceAddress || "").toUpperCase();
    if (!address || !templateId) return [];
    this._displayTemplateAssignments ||= {};
    this._displayTemplateAssignments[address] = [templateId];
    return [templateId];
  },

  // Puts a template into a specific half (index 0 = left/top, index 1 =
  // right/bottom) while keeping whatever already occupies the other half.
  // _assignDisplayTemplate cannot do this: its replaceIndex only overwrites a
  // slot that already exists in the current array, so handing it index 0 while
  // only one template is assigned collapses the array back to length 1 and
  // silently drops that other template instead of shifting it aside.
  _placeDisplayTemplateInSlot(device, templateId, index) {
    const address = String(device?.address || this._selectedDeviceAddress || "").toUpperCase();
    if (!address || !templateId) return [];
    const current = this._assignedDisplayTemplates(device);
    let next;
    if (current.length >= 2) {
      // Both slots already have a fixed position; only the requested one changes.
      next = [current[0], current[1]];
      next[index] = templateId;
    } else {
      // Fewer than two slots exist yet, so the sole occupant (if any) is not
      // reliably at the position it conceptually belongs to - a single template
      // always sits at array index 0 regardless of which half it visually
      // occupies. Find it by identity instead of by index, so it lands in
      // whichever slot this placement did not ask for.
      const other = current.find((id) => id !== templateId) || null;
      next = index === 0 ? [templateId, other] : [other, templateId];
    }
    const deduped = next.filter((id, position) => id && next.indexOf(id) === position).slice(0, 2);
    this._displayTemplateAssignments ||= {};
    this._displayTemplateAssignments[address] = deduped;
    return deduped;
  },

  _placeDisplayTemplateInLayoutSlot(device, templateId, index) {
    const address = String(device?.address || this._selectedDeviceAddress || "").toUpperCase();
    const definition = this._displayTemplateLayoutDefinition();
    if (!address || !templateId || !Number.isInteger(index) || index < 0 || index >= definition.capacity) return [];
    const current = this._assignedDisplayTemplates(device);
    const next = Array.from({ length: definition.capacity }, (_unused, position) => current[position] || "blank");
    next[index] = templateId;
    this._displayTemplateAssignments ||= {};
    this._displayTemplateAssignments[address] = next;
    return next;
  },

  _activeTemplateEditorStateId() {
    return String(
      this._selectedTemplateCanvasSlot === "secondary"
        ? this._selectedDisplayTemplateSecondaryId
        : this._selectedDisplayTemplateId
    );
  },

  _rememberActiveTemplateEditorState(templateId = this._activeTemplateEditorStateId()) {
    const id = String(templateId || "");
    if (!id) return;
    this._templateEditorStates ||= {};
    const data = this._variantState();
    this._templateEditorStates[id] = {
      editor_elements: structuredClone(data.elements),
      element_adjustments: structuredClone(data.adjustments),
      palette_variants: structuredClone(data.variants),
      designer_viewport: this._templateDesignerViewport || "wide",
    };
    this._pruneForeignTemplateElements();
  },

  // Which user templates each element id belongs to. An element is created
  // inside one template and keeps its id; only user templates can own elements
  // this way, so the ids found in their saved elements and in the editor state
  // kept for them are the ownership record.
  _templateElementOwners() {
    const owners = new Map();
    const add = (templateId, elements) => {
      if (!String(templateId || "").startsWith("user-template-")) return;
      for (const element of Array.isArray(elements) ? elements : []) {
        if (!element?.id) continue;
        if (!owners.has(element.id)) owners.set(element.id, new Set());
        owners.get(element.id).add(String(templateId));
      }
    };
    for (const template of this._userDisplayTemplates || []) add(template?.id, template?.editor_elements);
    for (const [templateId, state] of Object.entries(this._templateEditorStates || {})) add(templateId, state?.editor_elements);
    for (const [templateId, variants] of [...(this._userDisplayTemplates || []).map((t) => [t?.id, t?.palette_variants]), ...Object.entries(this._templateEditorStates || {}).map(([k, v]) => [k, v?.palette_variants])]) {
      for (const variant of Object.values(variants || {})) add(templateId, variant?.added);
    }
    return owners;
  },

  // Older builds stored the elements of the template that had just been open
  // under whichever template was opened next (a custom template's label and
  // gauges ended up in the picture template, the sign, ...), and those stored
  // copies came back on every load. An element belonging to a user template
  // has no business in the state of a template that is not a user template, so
  // it is dropped from there - from the stored states and from the live editor.
  _pruneForeignTemplateElements() {
    const owners = this._templateElementOwners();
    if (!owners.size) return;
    const isForeign = (templateId, element) =>
      !String(templateId || "").startsWith("user-template-") && owners.has(element?.id);
    const prune = (templateId, elements, adjustments) => {
      const kept = (Array.isArray(elements) ? elements : []).filter((element) => !isForeign(templateId, element));
      if (kept.length === (elements || []).length) return null;
      const dropped = new Set((elements || []).filter((element) => isForeign(templateId, element)).map((element) => element.id));
      const keptAdjustments = Object.fromEntries(Object.entries(adjustments || {}).filter(([key]) => !dropped.has(key)));
      return { kept, keptAdjustments };
    };
    for (const [templateId, state] of Object.entries(this._templateEditorStates || {})) {
      const result = prune(templateId, state?.editor_elements, state?.element_adjustments);
      if (!result) continue;
      state.editor_elements = result.kept;
      state.element_adjustments = result.keptAdjustments;
    }
    const activeId = this._activeTemplateEditorStateId?.();
    if (activeId) {
      const live = prune(activeId, this._templateEditorElements, this._templateElementAdjustments);
      if (live) {
        this._templateEditorElements = live.kept;
        this._templateElementAdjustments = live.keptAdjustments;
        if (!live.kept.some((element) => element.id === this._selectedTemplateEditorElementId)) {
          this._selectedTemplateEditorElementId = "";
        }
      }
    }
  },

  _templateDesignerViewportSize(viewport) {
    return {
      narrow: { width: 128, height: 296 },
      wide: { width: 296, height: 128 },
      large: { width: 800, height: 480 },
      "large-portrait": { width: 480, height: 800 },
    }[viewport] || null;
  },

  // Elements are stored as percentages of the canvas, so changing the canvas
  // from wide to narrow (or the other way) used to keep the percentages and
  // stretch every box with them: a 47x41 px QR code became a 20x95 px box
  // while its content was still drawn square, and the selection handles no
  // longer matched what they were selecting. The panel is the same one in both
  // orientations, so an element keeps its size in pixels and its centre keeps
  // its relative place; only an element that no longer fits the new canvas is
  // scaled down, with its aspect ratio intact. Moving between a small and a
  // large panel scales by the change in pixel density instead.
  _reflowTemplateEditorElements(fromViewport, toViewport) {
    if (this._variantView || Object.keys(this._templateVariants || {}).length) { this._variantReflow(fromViewport, toViewport); return; }
    this._reflowElementsPlain(fromViewport, toViewport);
  },

  _reflowElementsPlain(fromViewport, toViewport) {
    const from = this._templateDesignerViewportSize(fromViewport);
    const to = this._templateDesignerViewportSize(toViewport);
    if (!from || !to || (from.width === to.width && from.height === to.height)) return;
    const density = Math.sqrt((to.width * to.height) / (from.width * from.height));
    const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
    const round = (value) => Math.round(value * 100) / 100;
    this._templateEditorElements = (this._templateEditorElements || []).map((element) => {
      let widthPx = (Number(element.w) / 100) * from.width * density;
      let heightPx = (Number(element.h) / 100) * from.height * density;
      if (!(widthPx > 0) || !(heightPx > 0)) return element;
      const fit = Math.min(1, to.width / widthPx, to.height / heightPx);
      widthPx *= fit;
      heightPx *= fit;
      const centreX = ((Number(element.x) + Number(element.w) / 2) / 100) * to.width;
      const centreY = ((Number(element.y) + Number(element.h) / 2) / 100) * to.height;
      const w = clamp((widthPx / to.width) * 100, 2, 100);
      const h = clamp((heightPx / to.height) * 100, 2, 100);
      const next = {
        ...element,
        w: round(w),
        h: round(h),
        x: round(clamp((centreX / to.width) * 100 - w / 2, 0, 100 - w)),
        y: round(clamp((centreY / to.height) * 100 - h / 2, 0, 100 - h)),
      };
      const scale = density * fit;
      if (Math.abs(scale - 1) > 0.001) {
        for (const key of ["fontSize", "minFontSize", "strokeWidth", "radius", "textOutlineWidth", "textBorderWidth"]) {
          const value = Number(element[key]);
          if (Number.isFinite(value) && value > 0) next[key] = round(Math.max(key === "fontSize" ? 6 : 0.5, value * scale));
        }
      }
      return next;
    });
  },

  _restoreTemplateEditorState(templateId, template = null) {
    this._pruneForeignTemplateElements();
    const id = String(templateId || "");
    // znovunačtení téže šablony v otevřeném editoru zůstane ve zvolené barevné variantě
    const keepVariant = this._e3Open && this._variantOwner === id ? this._variantView : null;
    this._variantOwner = id;
    const saved = this._templateEditorStates?.[id];
    const sourceElements = saved?.editor_elements
      ?? (template?.user_created ? template.editor_elements : []);
    const sourceAdjustments = saved?.element_adjustments
      ?? (template?.user_created ? template.element_adjustments : {});
    const requestedViewport = saved?.designer_viewport || template?.designer_viewport || "wide";
    this._templateDesignerViewport = ["narrow", "wide", "large", "large-portrait"].includes(requestedViewport)
      ? requestedViewport
      : "wide";
    this._templateEditorElements = Array.isArray(sourceElements)
      ? structuredClone(sourceElements).map((item) => this._normalizeTemplateEditorElement(item))
      : [];
    this._templateElementAdjustments = structuredClone(sourceAdjustments || {});
    this._variantReset(saved?.palette_variants ?? template?.palette_variants);
    this._selectedTemplateEditorElementId = "";
    this._selectedTemplatePart = "";
    this._templateOverlayDrag = null;
    if (keepVariant) this._variantEnter(keepVariant);
    this._refreshTemplateEntityElements?.();
  },

  _displayTemplateDraftPayload(device = this._selectedDevice()) {
    const address = String(device?.address || this._selectedDeviceAddress || "").toUpperCase();
    this._rememberActiveTemplateEditorState();
    const data = this._variantState();
    return {
      assignments: address ? [...(this._displayTemplateAssignments?.[address] || [])] : [],
      selected_primary: this._selectedDisplayTemplateId || "",
      selected_secondary: this._selectedDisplayTemplateSecondaryId || "",
      orientation: this._displayTemplateOrientation === "landscape" ? "landscape" : "portrait",
      layout: this._displayTemplateLargeLayout || "single",
      bindings: structuredClone(this._displayTemplateBindings || {}),
      // Template switches such as "price:sale" used to live only in memory, so
      // the red AKCE cenovka fell back to plain black and white on every
      // reload. They travel with the draft like the bindings they belong to.
      options: structuredClone(this._displayTemplateOptions || {}),
      editor_elements: structuredClone(data.elements),
      element_adjustments: structuredClone(data.adjustments),
      ...(Object.keys(data.variants || {}).length ? { palette_variants: structuredClone(data.variants) } : {}),
      template_states: structuredClone(this._templateEditorStates || {}),
      formats: structuredClone(this._displayTemplateFormats || {}),
      sizes: structuredClone(this._displayTemplateSizes || {}),
      placements: structuredClone(this._templateCanvasPlacements || {}),
      image_library: structuredClone(this._templateImageLibrary || []),
      designer_viewport: this._templateDesignerViewport || "wide",
      meteoradar_country: this._activeMeteoradarCountry(),
      meteoradar_show_flow: this._displayTemplateConfig?.meteoradar_show_flow !== false,
      meteoradar_flow_density: this._meteoradarFlowDensity(),
      meteoradar_range_km: [50, 100, 200].includes(Number(this._displayTemplateConfig?.meteoradar_range_km)) ? Number(this._displayTemplateConfig.meteoradar_range_km) : 100,
      transit_stop_id: this._displayTemplateConfig?.transit_stop_id || "",
      transit_stop_name: this._displayTemplateConfig?.transit_stop_name || "",
      // The optional second stop. A village where the train halt and the bus
      // stop are a hundred metres apart is one place to a person waiting there,
      // and the board merges both by departure time.
      transit_stop_id_2: this._displayTemplateConfig?.transit_stop_id_2 || "",
      transit_stop_name_2: this._displayTemplateConfig?.transit_stop_name_2 || "",
      custom_image_data: this._customImageDataUrl || "",
      custom_image_source: this._customImageSourceUrl || "",
      custom_image_variants: structuredClone(this._customImageVariants || {}),
      custom_image_renderer_version: this._customImageRendererVersion || "",
      custom_image_name: this._customImageName || "",
      custom_image_active_id: this._customImageActiveId || "",
      custom_image_cycle_ids: [...(this._customImageCycleIds || [])],
      custom_image_cycle_enabled: this._customImageCycleEnabled === true,
      custom_image_cycle_minutes: Math.max(1, Math.min(1440, Number(this._customImageCycleMinutes) || 10)),
      custom_image_fit_mode: ["cover", "contain", "stretch"].includes(this._customImageFitMode)
        ? this._customImageFitMode
        : "cover",
    };
  },

  // The one place the radar's country is read from. _displayTemplateConfig is
  // rebuilt wholesale from the draft every time a display is opened, so it is
  // the authority; _meteoradarCountry is the mirror the click handler and the
  // draft payload keep alongside it, and is only a fallback here. Reading the
  // mirror first meant a value left over from the previously opened display
  // could win over the config just loaded for this one.
  _activeMeteoradarCountry() {
    return this._displayTemplateConfig?.meteoradar_country || this._meteoradarCountry || "cz";
  },

  _restoreDisplayTemplateConfig(config) {
    try { migrateTemplateConfigToCatalog(config); } catch (error) { console.warn("DRATEK eInk: migrace šablon selhala", error); }
    this._templateUndoStack = [];
    this._templateRedoStack = [];
    this._templatePropertyHistoryKey = "";
    this._meteoradarCountry = config?.meteoradar_country || "cz";
    this._displayTemplateConfig = {
      meteoradar_country: this._meteoradarCountry,
      // The old "Srážky" / "Vítr" layers of Meteoradar v2 are gone: rain is always drawn, the wind tag became
      // the field of flow arrows (one switch, on by default - also for projects saved before it existed).
      meteoradar_show_flow: config?.meteoradar_show_flow !== false,
      meteoradar_flow_density: this._meteoradarFlowDensity(config),
      meteoradar_range_km: [50, 100, 200].includes(Number(config?.meteoradar_range_km)) ? Number(config.meteoradar_range_km) : 100,
      transit_stop_id: String(config?.transit_stop_id || ""),
      transit_stop_name: String(config?.transit_stop_name || ""),
      transit_stop_id_2: String(config?.transit_stop_id_2 || ""),
      transit_stop_name_2: String(config?.transit_stop_name_2 || ""),
    };
    this._customImageDataUrl = String(config?.custom_image_data || "").startsWith("data:image/")
      ? String(config.custom_image_data)
      : "";
    const hasStoredOriginal = String(config?.custom_image_source || "").startsWith("data:image/");
    this._customImageSourceUrl = hasStoredOriginal
      ? String(config.custom_image_source)
      : this._customImageDataUrl;
    this._customImageVariants = config?.custom_image_variants && typeof config.custom_image_variants === "object"
      ? structuredClone(config.custom_image_variants)
      : {};
    this._customImageRendererVersion = String(config?.custom_image_renderer_version || "");
    this._customImageDataUrl = this._paletteImageSrc({
      src: this._customImageDataUrl,
      source: this._customImageSourceUrl,
      variants: this._customImageVariants,
    });
    this._customImageName = String(config?.custom_image_name || "");
    this._customImageActiveId = String(config?.custom_image_active_id || "");
    this._customImageCycleIds = Array.isArray(config?.custom_image_cycle_ids)
      ? config.custom_image_cycle_ids.map(String)
      : [];
    this._customImageCycleEnabled = config?.custom_image_cycle_enabled === true;
    this._customImageCycleMinutes = Math.max(1, Math.min(1440, Number(config?.custom_image_cycle_minutes) || 10));
    this._customImageFitMode = ["cover", "contain", "stretch"].includes(config?.custom_image_fit_mode)
      ? config.custom_image_fit_mode
      : "cover";
    if (hasStoredOriginal && this._customImageRendererVersion !== this._importedImageRendererVersion()) {
      const source = this._customImageSourceUrl;
      const name = this._customImageName;
      Promise.resolve().then(() => this._convertCustomImageTemplateSource(source, name)).catch((error) => {
        console.warn("DRATEK eInk image palette refresh failed:", error);
      });
    }
    const address = String(this._selectedDeviceAddress || "").toUpperCase();
    if (!config || typeof config !== "object") {
      if (address) {
        this._displayTemplateAssignments ||= {};
        this._displayTemplateAssignments[address] = [];
      }
      this._selectedDisplayTemplateId = "";
      this._selectedDisplayTemplateSecondaryId = "";
      this._displayTemplateBindings = {};
      this._displayTemplateOptions = {};
      this._templateEditorElements = [];
      this._templateEditorStates = {};
      this._selectedTemplateEditorElementId = "";
      this._templateOverlayDrag = null;
      this._templateElementAdjustments = {};
      this._variantReset({});
      this._templateImageLibrary = [];
      this._templateDesignerViewport = "wide";
      this._customImageDataUrl = "";
      this._customImageSourceUrl = "";
      this._customImageVariants = {};
      this._customImageRendererVersion = "";
      this._customImageName = "";
      this._customImageActiveId = "";
      this._customImageCycleIds = [];
      this._customImageCycleEnabled = false;
      this._customImageCycleMinutes = 10;
      this._customImageFitMode = "cover";
      this._displayTemplateLargeLayout = "single";
      this._selectedTemplatePart = "";
      return;
    }
    const assignments = Array.isArray(config.assignments) ? config.assignments.filter((item) => typeof item === "string") : [];
    this._displayTemplateAssignments ||= {};
    if (address) this._displayTemplateAssignments[address] = assignments.slice(0, 6);
    this._selectedDisplayTemplateId = String(config.selected_primary || assignments[0] || "");
    this._selectedDisplayTemplateSecondaryId = String(config.selected_secondary || assignments[1] || "");
    this._displayTemplateOrientation = config.orientation === "landscape" ? "landscape" : "portrait";
    this._displayTemplateLargeLayout = this._displayTemplateLayoutDefinition(config.layout).id;
    this._templateDesignerViewport = ["narrow", "wide", "large", "large-portrait"].includes(config.designer_viewport)
      ? config.designer_viewport
      : "wide";
    this._displayTemplateBindings = structuredClone(config.bindings || {});
    this._displayTemplateOptions = structuredClone(config.options || {});
    this._templateEditorStates = {};
    if (config.template_states && typeof config.template_states === "object" && !Array.isArray(config.template_states)) {
      for (const [templateId, state] of Object.entries(config.template_states)) {
        if (!templateId || !state || typeof state !== "object") continue;
        this._templateEditorStates[templateId] = {
          editor_elements: Array.isArray(state.editor_elements) ? structuredClone(state.editor_elements) : [],
          element_adjustments: structuredClone(state.element_adjustments || {}),
          ...(state.palette_variants ? { palette_variants: structuredClone(state.palette_variants) } : {}),
          designer_viewport: ["narrow", "wide", "large", "large-portrait"].includes(state.designer_viewport)
            ? state.designer_viewport
            : this._templateDesignerViewport,
        };
      }
    }
    const restoredTemplateId = this._selectedDisplayTemplateId || assignments[0] || "";
    if (restoredTemplateId && !this._templateEditorStates[restoredTemplateId]
      && (Array.isArray(config.editor_elements) || config.element_adjustments)) {
      // Legacy drafts had one global editor state. It belongs only to the
      // template that was selected when that draft was saved.
      this._templateEditorStates[restoredTemplateId] = {
        editor_elements: Array.isArray(config.editor_elements) ? structuredClone(config.editor_elements) : [],
        element_adjustments: structuredClone(config.element_adjustments || {}),
        ...(config.palette_variants ? { palette_variants: structuredClone(config.palette_variants) } : {}),
        designer_viewport: this._templateDesignerViewport,
      };
    }
    this._restoreTemplateEditorState(restoredTemplateId);
    const embeddedUserTemplates = Array.isArray(config.user_templates)
      ? structuredClone(config.user_templates).filter((template) => template && String(template.id || "").startsWith("user-template-"))
      : [];
    const sharedTemplatesBeforeMigration = [...(this._userDisplayTemplates || [])];
    this._userDisplayTemplates = this._mergeUserDisplayTemplates
      ? this._mergeUserDisplayTemplates(this._userDisplayTemplates, embeddedUserTemplates)
      : embeddedUserTemplates;
    for (const template of embeddedUserTemplates) {
      const shared = sharedTemplatesBeforeMigration.find((item) => item.id === template.id);
      const embeddedUpdated = Date.parse(template.updated_at || "") || Number(template.updated_at || 0);
      const sharedUpdated = Date.parse(shared?.updated_at || "") || Number(shared?.updated_at || 0);
      if (!shared || embeddedUpdated > sharedUpdated) this._saveUserDisplayTemplate?.(template).catch(() => {});
    }
    this._pruneForeignTemplateElements();
    this._templateImageLibrary = Array.isArray(config.image_library)
      ? structuredClone(config.image_library).filter((asset) => asset?.id && String(asset.src || "").startsWith("data:image/"))
      : [];
    const availableImageIds = new Set(this._templateImageLibrary.map((asset) => String(asset.id)));
    this._customImageCycleIds = this._customImageCycleIds.filter((id) => availableImageIds.has(id));
    if (!availableImageIds.has(this._customImageActiveId)) this._customImageActiveId = this._customImageCycleIds[0] || "";
    this._displayTemplateFormats = { primary: "narrow", secondary: "narrow", ...(config.formats || {}) };
    this._displayTemplateSizes = { primary: "large", secondary: "small", ...(config.sizes || {}) };
    this._templateCanvasPlacements = {
      primary: { x: 9, y: 9 },
      secondary: { x: 9, y: 9 },
      ...(config.placements || {}),
    };
    this._selectedTemplatePart = "";
    this._refreshTemplateEntityElements?.();
  },

  _nextUserDisplayTemplateTitle() {
    const names = new Set((this._userDisplayTemplates || []).map((template) => String(template.title || "").trim()));
    if (!names.has("Vlastní šablona")) return "Vlastní šablona";
    let index = 2;
    while (names.has(`Vlastní šablona ${index}`)) index += 1;
    return `Vlastní šablona ${index}`;
  },

  _storeCurrentUserDisplayTemplate(device = this._device()) {
    // ukládá se z podoby „základ + rozdíly“; po uložení se editor vrátí do zvolené varianty
    const variantView = this._variantView;
    if (variantView) this._variantSwitch(null);
    const selectedId = String(this._selectedDisplayTemplateId || "");
    const existing = (this._userDisplayTemplates || []).find((template) => template.id === selectedId);
    const sourceTemplate = this._displayTemplateCards().find((template) => template.id === selectedId);
    if (!sourceTemplate) { if (variantView) this._variantSwitch(variantView); return null; }
    const id = existing?.id || `user-template-${globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`}`;
    // Název z hlavičky editoru (přejmenování) má přednost; po zapsání se čekající název maže.
    const pendingTitle = String(this._e3PendingTitle || "").replace(/\s+/g, " ").trim().slice(0, 80);
    const title = pendingTitle || existing?.title || (selectedId === "blank" ? this._nextUserDisplayTemplateTitle() : `${sourceTemplate.title} – upravená`);
    if (pendingTitle) this._e3PendingTitle = "";
    const now = new Date().toISOString();
    const viewport = this._templateDesignerViewport || "wide";
    const viewportSize = {
      narrow: { width: 128, height: 296 },
      wide: { width: 296, height: 128 },
      large: { width: 800, height: 480 },
      "large-portrait": { width: 480, height: 800 },
    }[viewport] || { width: 296, height: 128 };
    const remappedAdjustments = Object.fromEntries(Object.entries(this._templateElementAdjustments || {}).map(([key, adjustment]) => [
      key.replace(`:${selectedId}:`, `:${id}:`), structuredClone(adjustment),
    ]));
    this._templateElementAdjustments = remappedAdjustments;
    this._templateVariants = this._variantRename(this._templateVariants, selectedId, id);
    const { palette_variants: _oldVariants, ...kept } = existing || {};
    const stored = {
      ...kept,
      ...(Object.keys(this._templateVariants || {}).length ? { palette_variants: structuredClone(this._templateVariants) } : {}),
      id,
      title,
      user_created: true,
      // An empty base is intentional. Re-saving a blank-based template must
      // not turn it into its own base; also repair the old self-reference.
      base_template_id: existing
        ? (existing.base_template_id === existing.id ? "" : existing.base_template_id || "")
        : (selectedId === "blank" ? "" : selectedId),
      variables: structuredClone(existing?.variables || sourceTemplate.variables || []),
      options: structuredClone(existing?.options || sourceTemplate.options || []),
      editor_elements: structuredClone(this._templateEditorElements || []),
      element_adjustments: structuredClone(remappedAdjustments),
      orientation: this._displayTemplateOrientation === "landscape" ? "landscape" : "portrait",
      design_orientation: viewport === "narrow" || viewport === "large-portrait" ? "portrait" : "landscape",
      designer_viewport: viewport,
      design_width: viewportSize.width,
      design_height: viewportSize.height,
      formats: structuredClone(this._displayTemplateFormats || {}),
      sizes: structuredClone(this._displayTemplateSizes || {}),
      placements: structuredClone(this._templateCanvasPlacements || {}),
      created_at: existing?.created_at || now,
      updated_at: now,
    };
    this._userDisplayTemplates = existing
      ? this._userDisplayTemplates.map((template) => template.id === id ? stored : template)
      : [...(this._userDisplayTemplates || []), stored];
    const address = String(device?.address || this._selectedDeviceAddress || "").toUpperCase();
    if (address) {
      this._displayTemplateAssignments ||= {};
      const currentAssignments = this._assignedDisplayTemplates(device);
      const selectedWasAssigned = currentAssignments.includes(selectedId);
      // Opening "Nová šablona" intentionally does not replace the display
      // before the user saves. Consequently "blank" is usually absent from
      // currentAssignments and the old map-only update left the previous
      // display template in place. The preview capture that runs immediately
      // after this method then rasterised that old template and merely painted
      // the new Designer elements over it. A design opened outside the active
      // assignment becomes the single active template at save time; editing a
      // template already present in a multi-slot layout still preserves the
      // other slots.
      const nextAssignments = selectedWasAssigned
        ? currentAssignments.map((templateId) => templateId === selectedId ? id : templateId)
        : [id];
      this._displayTemplateAssignments[address] = nextAssignments;
      this._selectedDisplayTemplateSecondaryId = nextAssignments[1] || "";
      if (!selectedWasAssigned) {
        this._selectedTemplateCanvasSlot = "primary";
        this._displayTemplateLargeLayout = "single";
      }
    }
    this._selectedDisplayTemplateId = id;
    this._rememberActiveTemplateEditorState(id);
    if (selectedId === "blank" && id !== selectedId) delete this._templateEditorStates.blank;
    this._projectName = title;
    this._selectedTemplateEditorElementId = "";
    this._variantOwner = id;
    if (variantView) this._variantSwitch(variantView);
    return stored;
  },

  _applyUserDisplayTemplate(template) {
    if (!template?.user_created) return;
    this._templateUndoStack = [];
    this._templateRedoStack = [];
    this._templatePropertyHistoryKey = "";
    this._pushHistory();
    this._objects = [];
    this._variables = {};
    this._restoreTemplateEditorState(template.id, template);
    this._displayTemplateFormats = { primary: "narrow", secondary: "narrow", ...(template.formats || {}) };
    this._displayTemplateSizes = { primary: "large", secondary: "small", ...(template.sizes || {}) };
    this._templateCanvasPlacements = {
      primary: { x: 9, y: 9 },
      secondary: { x: 9, y: 9 },
      ...(template.placements || {}),
    };
    this._selectedTemplateEditorElementId = "";
    this._selectedTemplatePart = "";
    this._selectedProjectId = "";
    this._projectName = template.title || "Vlastní šablona";
    this._nextId = 1;
    this._refreshTemplateEntityElements?.();
  },

  _currentUserDisplayTemplate() {
    const selectedId = String(this._selectedDisplayTemplateId || "");
    return (this._userDisplayTemplates || []).find((template) => template?.user_created && template.id === selectedId) || null;
  },

  // The orientation a user template's elements are laid out in. That is the
  // designer viewport they were placed in: the live one for the template that is
  // open in the editor, the viewport stored with its state or its saved copy for
  // any other. Reading the stored design_orientation instead - which was fixed
  // when the template was first saved - made a template that was switched to
  // portrait in the designer count as landscape-authored, so the preview turned
  // its elements by a quarter on top of the canvas that already was portrait.
  _userTemplateAuthoredOrientation(template) {
    const id = String(template?.id || "");
    const active = id && id === String(this._activeTemplateEditorStateId?.() || "");
    const viewport = active
      ? this._templateDesignerViewport
      : (this._templateEditorStates?.[id]?.designer_viewport || template?.designer_viewport);
    if (viewport === "narrow" || viewport === "large-portrait") return "portrait";
    if (viewport === "wide" || viewport === "large") return "landscape";
    return ["portrait", "landscape"].includes(template?.design_orientation)
      ? template.design_orientation
      : template?.orientation;
  },

  _userTemplateQuarterTurn(template, targetOrientation = this._displayTemplateOrientation) {
    if (!template?.user_created) return 0;
    const sourceOrientation = this._userTemplateAuthoredOrientation(template);
    const source = sourceOrientation === "landscape" ? "landscape" : "portrait";
    const target = targetOrientation === "landscape" ? "landscape" : "portrait";
    if (source === target) return 0;
    return source === "portrait" ? 1 : -1;
  },

  // Stored elements always remain in their authored coordinate system. The live
  // preview rotates one wrapper around the complete canvas instead of rewriting
  // every child, so text, images and charts behave like one finished picture.
  _orientedUserTemplateElement(source, template = this._currentUserDisplayTemplate(), targetOrientation = this._displayTemplateOrientation) {
    return this._normalizeTemplateEditorElement(source);
  },

  _quarterTurnedUserTemplateElement(source, template = this._currentUserDisplayTemplate(), targetOrientation = this._displayTemplateOrientation) {
    const item = this._normalizeTemplateEditorElement(source);
    const turn = this._userTemplateQuarterTurn(template, targetOrientation);
    if (turn === 1) {
      return { ...item, x: 100 - item.y - item.h, y: item.x, w: item.h, h: item.w, rotation: item.rotation + 90 };
    }
    if (turn === -1) {
      return { ...item, x: item.y, y: 100 - item.x - item.w, w: item.h, h: item.w, rotation: item.rotation - 90 };
    }
    return item;
  },

  _userTemplateCanvasRotationStyle(template = this._currentUserDisplayTemplate(), targetOrientation = this._displayTemplateOrientation, targetRatio = 0) {
    const turn = this._userTemplateQuarterTurn(template, targetOrientation);
    if (!turn) return { turn: 0, style: "" };
    const base = this._baseDisplaySize?.(this._device?.()) || { width: 296, height: 128 };
    const long = Math.max(1, Number(base.width || 296), Number(base.height || 128));
    const short = Math.max(1, Math.min(Number(base.width || 296), Number(base.height || 128)));
    const ratio = Number(targetRatio) > 0 ? Number(targetRatio) : targetOrientation === "landscape" ? long / short : short / long;
    return {
      turn,
      style: `left:50%;top:50%;right:auto;bottom:auto;width:${100 / ratio}%;height:${100 * ratio}%;transform:translate(-50%,-50%) rotate(${turn * 90}deg)`,
    };
  },

  async _saveDisplayTemplateDraft() {
    const device = this._device();
    if (!device || !this._hass) return false;
    window.clearTimeout(this._draftSaveTimer);
    this._draftSaveTimer = null;
    const payload = this._projectPayload(device);
    return this._queueDeviceDraftSave(device, payload);
  },

  _renderCustomImageStudio(device) {
    const assets = this._templateImageLibrary || [];
    const physical = this._devicePreviewSize(device) || { width: 296, height: 128 };
    const portrait = this._displayTemplateOrientation === "portrait";
    const stageWidth = portrait ? Math.min(physical.width, physical.height) : Math.max(physical.width, physical.height);
    const stageHeight = portrait ? Math.max(physical.width, physical.height) : Math.min(physical.width, physical.height);
    const fitMode = ["cover", "contain", "stretch"].includes(this._customImageFitMode) ? this._customImageFitMode : "cover";
    const active = (this._customImageCycleEnabled ? this._activeCustomImageAsset() : null)
      || assets.find((asset) => asset.id === this._customImageActiveId)
      || this._activeCustomImageAsset()
      || null;
    const activePreview = active ? this._paletteImageSrc(active, device) : this._customImageDataUrl;
    const selected = new Set(this._customImageCycleIds || []);
    const cycleMinutes = Math.max(1, Math.min(1440, Number(this._customImageCycleMinutes) || 10));
    return `<section class="custom-image-studio">
      <header class="card custom-image-studio-header">
        <button type="button" class="custom-image-studio-back" data-template-editor-back title="Zpět k šablonám"><ha-icon icon="mdi:arrow-left"></ha-icon></button>
        <span class="custom-image-studio-title"><small>Šablona vlastního obrázku</small><strong>Obrázkové studio</strong><em>${assets.length} ${assets.length === 1 ? "uložený obrázek" : "uložených obrázků"}</em></span>
        <div class="custom-image-studio-actions">
          <button type="button" data-custom-image-download ${activePreview ? "" : "disabled"}><ha-icon icon="mdi:download-outline"></ha-icon><span>Stáhnout</span></button>
          <button type="button" class="is-primary" data-custom-image-studio-upload><ha-icon icon="mdi:image-edit-outline"></ha-icon><span>Změnit / přidat obrázek</span></button>
          <button type="button" data-custom-image-gallery-focus><ha-icon icon="mdi:image-multiple-outline"></ha-icon><span>Galerie</span></button>
          <input id="customImageStudioFile" type="file" accept="image/png,image/jpeg,image/webp" multiple hidden>
        </div>
      </header>
      <div class="custom-image-studio-layout">
        <main class="card custom-image-stage-card">
          <div class="custom-image-stage" data-custom-image-stage>
            ${activePreview ? `<div class="custom-image-stage-screen" style="aspect-ratio:${stageWidth}/${stageHeight}"><img class="fit-${fitMode}" src="${this._escape(activePreview)}" alt="Aktivní obrázek ${this._escape(active?.name || this._customImageName || "")}"></div>` : `<div class="custom-image-stage-empty"><ha-icon icon="mdi:image-plus-outline"></ha-icon><strong>Přidejte první obrázek</strong></div>`}
          </div>
          <footer><span><ha-icon icon="mdi:gesture-tap-hold"></ha-icon>Kolečkem až na pixely, levým tlačítkem posun · <b data-image-stage-zoom-value>${Math.round(Math.max(0.5, Math.min(16, Number(this._customImageStudioZoom || 1))) * 100)} %</b></span><strong>${this._escape(active?.name || this._customImageName || "Bez obrázku")}</strong></footer>
        </main>
        <aside class="card custom-image-gallery" data-custom-image-gallery>
          <header><span><small>Knihovna pro tento displej</small><strong>Galerie obrázků</strong></span><b>${selected.size}/12 ve slideshow</b></header>
          <div class="custom-image-gallery-grid">${assets.length ? assets.map((asset) => `<article class="custom-image-gallery-item ${asset.id === active?.id ? "is-active" : ""}">
            <button type="button" class="custom-image-gallery-select" data-custom-image-select="${this._escape(asset.id)}"><img src="${this._escape(this._paletteImageSrc(asset, device))}" alt="${this._escape(asset.name || "Obrázek")}"><span><strong>${this._escape(asset.name || "Obrázek")}</strong><small>${asset.id === active?.id ? "Aktivní" : "Použít obrázek"}</small></span></button>
            <label title="Zařadit do automatického střídání"><input type="checkbox" data-custom-image-cycle="${this._escape(asset.id)}" ${selected.has(asset.id) ? "checked" : ""}><span><ha-icon icon="mdi:autorenew"></ha-icon>Slideshow</span></label>
            <button type="button" class="custom-image-gallery-remove" data-custom-image-remove="${this._escape(asset.id)}" title="Odstranit obrázek" aria-label="Odstranit ${this._escape(asset.name || "obrázek")}"><ha-icon icon="mdi:trash-can-outline"></ha-icon></button>
          </article>`).join("") : `<div class="custom-image-gallery-empty"><ha-icon icon="mdi:image-multiple-outline"></ha-icon><p>Galerie je prázdná. Přidejte PNG, JPEG nebo WebP.</p></div>`}</div>
          <section class="custom-image-cycle-settings">
            <label><span>Přizpůsobení displeji</span><select data-custom-image-fit-mode>
              <option value="cover" ${this._customImageFitMode === "cover" ? "selected" : ""}>Vyplnit celou plochu</option>
              <option value="contain" ${this._customImageFitMode === "contain" ? "selected" : ""}>Zobrazit celý obrázek</option>
              <option value="stretch" ${this._customImageFitMode === "stretch" ? "selected" : ""}>Roztáhnout na displej</option>
            </select></label>
            <label class="custom-image-cycle-switch"><input type="checkbox" data-custom-image-cycle-enabled ${this._customImageCycleEnabled ? "checked" : ""} ${selected.size < 2 ? "disabled" : ""}><span><i></i><strong>Automaticky střídat vybrané obrázky</strong></span></label>
            <label><span>Interval změny</span><select data-custom-image-cycle-minutes ${this._customImageCycleEnabled ? "" : "disabled"}>${[[1,"1 minuta"],[5,"5 minut"],[10,"10 minut"],[15,"15 minut"],[30,"30 minut"],[60,"1 hodina"]].map(([value,label]) => `<option value="${value}" ${cycleMinutes === value ? "selected" : ""}>${label}</option>`).join("")}</select></label>
            <p><ha-icon icon="mdi:information-outline"></ha-icon>Po odeslání displej přejde na intervalové aktualizace a střídá až 12 vybraných snímků.</p>
          </section>
          <div class="custom-image-studio-submit">
            <button type="button" class="primary" data-custom-image-save><ha-icon icon="mdi:content-save-outline"></ha-icon><span>Uložit</span></button>
          </div>
          ${this._templateSendResult ? `<div class="template-send-result ${this._templateSendResult.ok ? "is-success" : "is-error"}"><ha-icon icon="mdi:${this._templateSendResult.ok ? "check-circle-outline" : "alert-circle-outline"}"></ha-icon><span>${this._escape(this._templateSendResult.message)}</span></div>` : ""}
          ${this._templateSaveResult ? `<div class="template-send-result ${this._templateSaveResult.ok ? "is-success" : "is-error"}"><ha-icon icon="mdi:${this._templateSaveResult.ok ? "content-save-check-outline" : "alert-circle-outline"}"></ha-icon><span>${this._escape(this._templateSaveResult.message)}</span></div>` : ""}
        </aside>
      </div>
    </section>`;
  },


  // Geometry and markup shared by every variable's crop in one dialog, built
  // once instead of once per variable: the SVG layout pass and icon warm-up
  // are the same regardless of which variable is asking.
  _templateVariableCropContext(template) {
    const size = this._devicePreviewSize(this._device()) || { width: 296, height: 128 };
    const orientation = this._displayTemplateOrientation === "landscape" ? "landscape" : "portrait";
    const long = Math.max(size.width, size.height);
    const short = Math.min(size.width, size.height);
    const width = orientation === "landscape" ? long : short;
    const height = orientation === "landscape" ? short : long;
    const rows = this._templateSvgRows(template, width, height);
    this._requestTemplateIcons(rows);
    this._requestTemplateRadarImage(rows, width, height);
    this._requestTemplateTransitBoard(rows);
    return { width, height, markup: this._layoutTemplateSvg(rows, width, height), boxes: this._templateVariableCropBoxes(template, width, height) };
  },

  _countryFlagSvg(countryId, width = 24, height = 16) {
    const id = String(countryId || "").toLowerCase();
    const w = width;
    const h = height;
    const r = Math.min(3, w * 0.15);
    let inner = "";
    if (id === "cz") {
      inner = `<rect width="${w}" height="${h/2}" fill="#ffffff"/>`
        + `<rect y="${h/2}" width="${w}" height="${h/2}" fill="#d41414"/>`
        + `<polygon points="0,0 ${w*0.48},${h/2} 0,${h}" fill="#11457e"/>`;
    } else if (id === "sk") {
      const shieldX = h * 0.24;
      const shieldY = h * 0.24;
      const shieldW = h * 0.43;
      const shieldH = h * 0.52;
      const crossX = shieldX + shieldW * 0.5;
      inner = `<rect width="${w}" height="${h/3}" fill="#ffffff"/>`
        + `<rect y="${h/3}" width="${w}" height="${h/3}" fill="#0b4ea2"/>`
        + `<rect y="${(h*2)/3}" width="${w}" height="${h/3}" fill="#ee1c25"/>`
        + `<path d="M ${shieldX} ${shieldY} H ${shieldX + shieldW} V ${shieldY + shieldH * 0.55} Q ${shieldX + shieldW} ${shieldY + shieldH * 0.84} ${crossX} ${shieldY + shieldH} Q ${shieldX} ${shieldY + shieldH * 0.84} ${shieldX} ${shieldY + shieldH * 0.55} Z" fill="#ee1c25" stroke="#ffffff" stroke-width="${Math.max(0.55, h * 0.04)}"/>`
        + `<path d="M ${shieldX + shieldW * 0.08} ${shieldY + shieldH * 0.79} Q ${shieldX + shieldW * 0.24} ${shieldY + shieldH * 0.62} ${shieldX + shieldW * 0.38} ${shieldY + shieldH * 0.78} Q ${crossX} ${shieldY + shieldH * 0.54} ${shieldX + shieldW * 0.62} ${shieldY + shieldH * 0.78} Q ${shieldX + shieldW * 0.78} ${shieldY + shieldH * 0.62} ${shieldX + shieldW * 0.92} ${shieldY + shieldH * 0.79} V ${shieldY + shieldH * 0.9} H ${shieldX + shieldW * 0.08} Z" fill="#0b4ea2"/>`
        + `<path d="M ${crossX} ${shieldY + shieldH * 0.19} V ${shieldY + shieldH * 0.72} M ${shieldX + shieldW * 0.27} ${shieldY + shieldH * 0.36} H ${shieldX + shieldW * 0.73} M ${shieldX + shieldW * 0.34} ${shieldY + shieldH * 0.52} H ${shieldX + shieldW * 0.66}" stroke="#ffffff" stroke-width="${Math.max(0.75, h * 0.055)}" stroke-linecap="round" fill="none"/>`;
    } else if (id === "de") {
      inner = `<rect width="${w}" height="${h/3}" fill="#000000"/>`
        + `<rect y="${h/3}" width="${w}" height="${h/3}" fill="#dd0000"/>`
        + `<rect y="${(h*2)/3}" width="${w}" height="${h/3}" fill="#ffce00"/>`;
    } else if (id === "pl") {
      inner = `<rect width="${w}" height="${h/2}" fill="#ffffff"/>`
        + `<rect y="${h/2}" width="${w}" height="${h/2}" fill="#dc143c"/>`;
    } else if (id === "at") {
      inner = `<rect width="${w}" height="${h/3}" fill="#ed2939"/>`
        + `<rect y="${h/3}" width="${w}" height="${h/3}" fill="#ffffff"/>`
        + `<rect y="${(h*2)/3}" width="${w}" height="${h/3}" fill="#ed2939"/>`;
    } else if (id === "eu") {
      inner = `<rect width="${w}" height="${h}" fill="#003399"/>`
        + `<circle cx="${w/2}" cy="${h/2}" r="${h*0.28}" fill="none" stroke="#ffcc00" stroke-width="1.2" stroke-dasharray="1 2.2"/>`;
    } else {
      inner = `<rect width="${w}" height="${h}" fill="#718096"/>`;
    }
    return `<svg class="flag-svg-icon" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" style="border-radius:${r}px;overflow:hidden;box-shadow:0 1px 3px rgba(0,0,0,0.3);vertical-align:middle;display:inline-block;">${inner}<rect width="${w}" height="${h}" fill="none" stroke="rgba(0,0,0,0.25)" stroke-width="1" rx="${r}"/></svg>`;
  },

  _toggleModalScrollLock(active) {
    try {
      const lock = !!active;
      if (typeof document !== "undefined" && document.body) {
        document.body.classList.toggle("has-dratek-modal-open", lock);
        if (lock) {
          document.body.style.overflow = "hidden";
        } else {
          document.body.style.overflow = "";
        }
      }
      if (this && this.classList) {
        this.classList.toggle("has-dratek-modal-open", lock);
      }
    } catch (_err) {}
  },

  // Which of the two stop slots the next search result is filed under. Slot 2
  // is optional and only offered once slot 1 holds something - "druhá
  // zastávka" is meaningless without a first one.
  _transitStopSlotTarget() {
    const config = this._displayTemplateConfig || {};
    const slot = Number(this._transitStopSlot) === 2 ? 2 : 1;
    return String(config.transit_stop_id || "").trim() ? slot : 1;
  },

  _renderTransitStopSlot(slot) {
    const config = this._displayTemplateConfig || {};
    const suffix = slot === 2 ? "_2" : "";
    const name = String(config[`transit_stop_name${suffix}`] || "");
    if (!name) return "";
    return `<div class="template-setup-status-banner is-complete">
      <ha-icon icon="mdi:${slot === 2 ? "bus-multiple" : "bus-stop-covered"}"></ha-icon>
      <span><strong>${this._escape(name)}</strong><small>${slot === 2 ? "Druhá zastávka – odjezdy se slučují do jedné tabule." : "Zastávka je uložená pro tento displej."}</small></span>
      <span class="transit-stop-slot-actions">
        <button type="button" class="ghost" data-transit-stop-slot="${slot}">Změnit</button>
        ${slot === 2 ? `<button type="button" class="ghost" data-transit-stop-clear="2">Odebrat</button>` : ""}
      </span>
    </div>`;
  },

  _renderTransitStopPicker() {
    const config = this._displayTemplateConfig || {};
    const first = String(config.transit_stop_name || "");
    const second = String(config.transit_stop_name_2 || "");
    const target = this._transitStopSlotTarget();
    const results = Array.isArray(this._transitStopResults) ? this._transitStopResults : [];
    const error = this._transitSearchError
      ? `<div class="template-setup-note-card"><ha-icon icon="mdi:alert-circle-outline"></ha-icon><span>${this._escape(this._transitSearchError)}</span></div>`
      : "";
    // Offered, not forced: most displays watch one stop, and the second slot
    // stays out of the way until it is asked for.
    const addSecond = first && !second && target !== 2
      ? `<button type="button" class="ghost transit-stop-add" data-transit-stop-slot="2"><ha-icon icon="mdi:plus"></ha-icon>Přidat druhou zastávku</button>`
      : "";
    const searchTitle = target === 2 ? "Najít druhou zastávku" : "Najít zastávku";
    return `<section class="transit-stop-picker">
      ${error}
      ${this._renderTransitStopSlot(1)}
      ${this._renderTransitStopSlot(2)}
      ${addSecond}
      <label><strong>${searchTitle}</strong><span><input type="search" data-transit-stop-query value="${this._escape(this._transitStopQuery || "")}" placeholder="např. Brno, Česká"><button type="button" class="primary-action" data-transit-stop-search ${this._transitSearchLoading ? "disabled" : ""}><ha-icon icon="mdi:${this._transitSearchLoading ? "loading" : "magnify"}"></ha-icon>Hledat</button></span></label>
      ${results.length ? `<div class="transit-stop-results">${results.map((stop) => `<button type="button" data-transit-stop-id="${this._escape(stop.id)}" data-transit-stop-name="${this._escape(stop.name)}"><ha-icon icon="mdi:bus-stop"></ha-icon><span><strong>${this._escape(stop.name)}</strong><small>${this._escape([stop.locality, stop.country].filter(Boolean).join(" · "))}</small></span><ha-icon icon="mdi:chevron-right"></ha-icon></button>`).join("")}</div>` : ""}
      <small class="template-picker-help">Data poskytuje Transitous z otevřených jízdních řádů dopravců. <a href="https://transitous.org/sources/" target="_blank" rel="noopener noreferrer">Použité zdroje</a></small>
    </section>`;
  },

  _setTransitStopSlot(slot) {
    this._transitStopSlot = Number(slot) === 2 ? 2 : 1;
    this._transitStopResults = [];
    this._transitSearchError = "";
    this._render();
    this._paint();
  },

  _clearTransitStop(slot) {
    if (Number(slot) !== 2) return;
    this._displayTemplateConfig ||= {};
    this._displayTemplateConfig.transit_stop_id_2 = "";
    this._displayTemplateConfig.transit_stop_name_2 = "";
    this._transitStopSlot = 1;
    // The merged board is cached under a key naming both stops, so dropping
    // one has to invalidate it or the removed stop keeps printing.
    this._transitPreview = null;
    this._rememberTransitStopInDraft();
    this._scheduleDraftSave?.();
    this._render();
    this._paint();
  },

  async _searchTransitStops() {
    const input = this.shadowRoot?.querySelector("[data-transit-stop-query]");
    const query = String(input?.value || this._transitStopQuery || "").trim();
    this._transitStopQuery = query;
    if (query.length < 2) {
      this._transitSearchError = "Napište alespoň dva znaky názvu zastávky.";
      this._render();
      return;
    }
    this._transitSearchLoading = true;
    this._transitSearchError = "";
    this._render();
    try {
      const response = await this._hass.callWS({ type: "dratek_eink/transit/search_stops", query, limit: 10 });
      this._transitStopResults = Array.isArray(response?.stops) ? response.stops : [];
      if (!this._transitStopResults.length) this._transitSearchError = "Žádná zastávka s tímto názvem nebyla nalezena.";
    } catch (error) {
      this._transitSearchError = this._message?.(error) || String(error?.message || error);
    } finally {
      this._transitSearchLoading = false;
      this._render();
      this._paint();
    }
  },

  // Mirrors the chosen stop into this display's cached draft, exactly the way
  // the meteoradar country and the custom-image data do. _scheduleDraftSave
  // rebuilds the payload from _displayTemplateConfig on its own, but it also
  // refuses to run at all until this device's stored draft has been read back
  // (_draftIsLoadedForSelectedDevice) - and the picker is reachable in that
  // window. Without the mirror the stop was then held only in a field nothing
  // persists, so it survived until the next reload and no further.
  _rememberTransitStopInDraft() {
    const address = String(this._selectedDeviceAddress || "").toUpperCase();
    if (!address) return;
    this._deviceDrafts ||= {};
    const draft = this._deviceDrafts[address] || {};
    draft.template_config ||= {};
    draft.template_config.transit_stop_id = String(this._displayTemplateConfig?.transit_stop_id || "");
    draft.template_config.transit_stop_name = String(this._displayTemplateConfig?.transit_stop_name || "");
    draft.template_config.transit_stop_id_2 = String(this._displayTemplateConfig?.transit_stop_id_2 || "");
    draft.template_config.transit_stop_name_2 = String(this._displayTemplateConfig?.transit_stop_name_2 || "");
    this._deviceDrafts[address] = draft;
  },

  async _selectTransitStop(stopId, stopName) {
    this._displayTemplateConfig ||= {};
    const suffix = this._transitStopSlotTarget() === 2 ? "_2" : "";
    this._displayTemplateConfig[`transit_stop_id${suffix}`] = String(stopId || "");
    this._displayTemplateConfig[`transit_stop_name${suffix}`] = String(stopName || "");
    // The board is cached under a key naming both stops; changing either one
    // has to drop it rather than let the old pair keep printing.
    this._transitPreview = null;
    this._transitStopSlot = 1;
    this._transitStopResults = [];
    this._transitSearchError = "";
    // Persisted before the live board is fetched, not after it. The fetch is a
    // call to a public timetable server that legitimately fails (it is down,
    // it rate-limits, the HA host is offline) - and while the save sat behind
    // it, every one of those failures threw the user's choice away as well as
    // the preview, so the picker came back empty on the next open.
    this._rememberTransitStopInDraft();
    this._scheduleDraftSave?.();
    try {
      const response = await this._hass.callWS({
        type: "dratek_eink/transit/departures", stop_id: stopId, limit: 4,
      });
      // The provider's own spelling of the stop wins over the search result's,
      // so the board's header reads the same as the departures under it.
      const providerName = String(response?.stop_name || stopName || "");
      if (providerName) this._displayTemplateConfig[`transit_stop_name${suffix}`] = providerName;
      // Deliberately not written into _transitPreview: that cache now holds the
      // merged board for both stops, and a single stop's response is not it.
      // _ensureTemplateTransitBoard refetches on the next repaint, which is the
      // only thing that knows how to merge.
      this._rememberTransitStopInDraft();
      this._scheduleDraftSave?.();
    } catch (error) {
      this._transitSearchError = this._message?.(error) || String(error?.message || error);
    }
    this._render();
    this._paint();
  },





  // Resolves the fallback SVG renderer request. The normal send path captures
  // the visible HTML template so the editor and physical display stay WYSIWYG.
  _currentDisplayTemplateSvgRequest(device = this._device()) {
    if (!device) return null;
    const cards = this._displayTemplateCards();
    const assigned = this._assignedDisplayTemplates(device);
    // Keep "blank" (and any unresolved id) as an explicit gap instead of
    // dropping it - _buildDisplayTemplateSvg zips this array against the
    // layout's slots by index, so compacting it here used to shift every
    // template after the first blank slot forward onto the wrong position by
    // the time the image was actually built. The live editor preview never
    // went through this compaction (it draws straight from
    // _displayTemplateAssignments), which is why only the physically
    // sent/rendered image ever landed templates in the wrong spot, not the
    // editor.
    const templates = assigned.map((id) => cards.find((item) => item.id === id) || null);
    const realCount = templates.filter(Boolean).length;
    if (!realCount) return null;
    const base = this._baseDisplaySize(device);
    const portrait = this._displayTemplateOrientation === "portrait";
    const width = portrait ? Math.min(base.width, base.height) : Math.max(base.width, base.height);
    const height = portrait ? Math.max(base.width, base.height) : Math.min(base.width, base.height);
    const size = this._devicePreviewSize(device);
    const largeDisplay = Math.max(size.width, size.height) >= 400 && Math.min(size.width, size.height) >= 300;
    const layout = largeDisplay && realCount > 1
      ? this._displayTemplateLayoutDefinition(this._displayTemplateLargeLayout).id
      : "single";
    // "single" always means exactly one slot - grab whichever real template
    // exists regardless of which array position it happens to sit at, the
    // same as before this kept blank gaps around.
    const visibleTemplates = layout === "single"
      ? [templates.find(Boolean)]
      : templates.slice(0, this._displayTemplateLayoutDefinition(layout).capacity);
    return { templates: visibleTemplates, width, height, layout };
  },

  // The image the panel receives comes from the same builder that draws the
  // preview, at the display's exact resolution.
  //
  // It used to be a screenshot of the live DOM: the visible preview was cloned
  // into a foreignObject and rasterised. That clone lost the scale transform and
  // the positioning context of the parent it was cut away from, so the drawing
  // landed off-centre inside the exported bitmap - 7 px of blank down the left of
  // a portrait tag and 51 px, a sixth of the panel, on a landscape one, while the
  // preview on screen looked correct. Building the SVG directly has no DOM to
  // lose: what the renderer lays out is what the panel gets, to the pixel.
  _customImageCycleAssets() {
    const assets = this._templateImageLibrary || [];
    return (this._customImageCycleIds || [])
      .map((id) => assets.find((asset) => asset.id === id))
      .filter(Boolean);
  },

  _activeCustomImageAsset(now = this._customImagePreviewNow || Date.now()) {
    const assets = this._templateImageLibrary || [];
    const selected = this._customImageCycleAssets();
    if (this._customImageCycleEnabled && selected.length > 1) {
      const interval = Math.max(1, Number(this._customImageCycleMinutes) || 10) * 60 * 1000;
      return selected[Math.floor(now / interval) % selected.length];
    }
    // A single library image the user never explicitly marked "active" or
    // added to the cycle list is still the only sensible image to show - the
    // catalog preview otherwise sits on the empty "Přidat obrázek" placeholder
    // forever despite the gallery already holding a photo.
    return assets.find((asset) => asset.id === this._customImageActiveId) || selected[0] || assets[0] || null;
  },

  _scheduleCustomImageCyclePreview(now = Date.now()) {
    window.clearTimeout(this._customImageCyclePreviewTimer);
    this._customImageCyclePreviewTimer = null;
    if (!this._customImageCycleEnabled || this._customImageCycleAssets().length < 2) return;
    const interval = Math.max(1, Number(this._customImageCycleMinutes) || 10) * 60 * 1000;
    const delay = Math.max(50, interval - (now % interval) + 25);
    this._customImageCyclePreviewTimer = window.setTimeout(() => {
      this._customImageCyclePreviewTimer = null;
      this._render();
      this._paint();
    }, delay);
  },

  async _renderCurrentDisplayTemplateImage(device = this._device(), customSourceOverride = "", previewPalette = null, variant = undefined) {
    const request = this._currentDisplayTemplateSvgRequest(device);
    if (!request) throw new Error("Není vybrána žádná šablona.");
    const previousCustomImage = this._customImageDataUrl;
    const usesCustomImage = request.templates.some((template) =>
      template?.id === "custom_image" || template?.base_template_id === "custom_image"
    );
    // Rebuild from the untouched source for every physical render. Cached BWR
    // and BWRY thumbnails are UI accelerators only; they are never an input to
    // the bitmap sent to a display.
    const activeAsset = customSourceOverride ? null : this._activeCustomImageAsset(Date.now());
    const activeSource = customSourceOverride || activeAsset?.source || this._customImageSourceUrl;
    const activeVariants = activeAsset?.variants || this._customImageVariants;
    const targetCustomImage = usesCustomImage && activeSource
      ? await this._renderCustomImageTemplateForDevice(activeSource, device)
      : this._paletteImageSrc({
        src: previousCustomImage,
        source: activeSource,
        variants: activeVariants,
      }, device);
    if (targetCustomImage) this._customImageDataUrl = targetCustomImage;
    return this._withRenderingDevice(device?.address, async () => {
    try {
      // Uvnitř kontextu displeje: barevná varianta a barvy prvků patří právě jemu.
      const overlays = this._collectTemplateOverlayBoxes(request);
      // Template blocks draw themselves as SVG, which has to be decoded into an
      // image before the painter - which is synchronous - can put it on the
      // canvas. Inside the try so a failure here still restores the rendering
      // device and the custom image below.
      await this._prepareTemplateOverlayImages(overlays, request.width, request.height);
      return await this._rasterizeDisplayTemplateSvg(
        request.templates,
        request.width,
        request.height,
        request.layout,
        overlays.length ? (context, width, height) => this._paintTemplateOverlays(context, overlays, width, height) : null,
      );
    } finally {
      this._customImageDataUrl = previousCustomImage;
    }
    }, previewPalette, variant);
  },

  // Which elements a slot's template carries. Exactly the resolution
  // _renderTemplateEditorOverlays and the automation bindings already use:
  // _templateEditorElements holds only the template currently open in the
  // editor, every other one keeps its own list in _templateEditorStates (put
  // there by _rememberActiveTemplateEditorState the instant editing moves
  // away) or, for a saved template never opened this session, on the template
  // itself.
  _templateEditorElementsFor(template) {
    if (!template) return [];
    const id = String(template.id || "");
    if (id && id === this._activeTemplateEditorStateId()) return this._variantActiveElements();
    const state = this._templateEditorStates?.[id];
    const elements = state?.editor_elements
      || (template.user_created ? template.editor_elements : null)
      || [];
    return this._variantElementsFor(template, elements, state?.palette_variants ?? template.palette_variants);
  },

  // The overlay elements, in fractions of the whole panel, ready for the
  // painter.
  //
  // This used to measure the DOM: it looked up the designer's own surface and
  // walked the .template-overlay nodes inside it. That made the bitmap depend
  // on what happened to be on screen, and it dropped elements in three
  // different ways. With the designer stage not mounted - which is the case
  // for every device-preview thumbnail, since those render from the overview
  // and the settings pane - there is no surface, so it returned nothing at all
  // and the custom elements were missing from the preview. It read only
  // _templateEditorElements, so a multi-slot layout kept the elements of
  // whichever template was open and silently lost every other slot's. And it
  // took the first surface only, so slot 1's percentages were applied to the
  // whole display rather than to that slot's rectangle.
  //
  // Reading the model instead makes the send and the preview independent of
  // the DOM, and lets each slot's elements land inside their own slot.
  _collectTemplateOverlayBoxes(request, skip = null) {
    this._pruneForeignTemplateElements();
    const templates = request?.templates || [];
    if (!templates.length) return [];
    const width = Math.max(1, Number(request.width) || 1);
    const height = Math.max(1, Number(request.height) || 1);
    const slots = this._displayTemplateLayoutSlots(request.layout, width, height);
    const boxes = [];
    templates.forEach((template, slotIndex) => {
      if (!template) return;
      const slot = slots[slotIndex] || slots[0] || { x: 0, y: 0, w: width, h: height };
      for (const source of this._templateEditorElementsFor(template)) {
        if (skip && skip(source)) continue;
        boxes.push(this._templateOverlayBox(source, template, slot, width, height));
      }
    });
    return boxes;
  },

  _templateOverlayBox(source, template, slot, width, height) {
    const model = this._quarterTurnedUserTemplateElement(source, template);
    return {
      kind: model.type || "rect",
      // Starší ukazatele a grafy kreslí widget; ten čte entitu stejně jako automatická obnova.
      entityId: String(model.entityId || ""), entityAttribute: String(model.entityAttribute || ""), min: model.min, max: model.max,
      widget: model.type === "widget" ? String(model.widget || "") : "",
      props: model.type === "widget" ? structuredClone(model.props || {}) : null,
      bindings: model.type === "widget" ? structuredClone(model.bindings || {}) : null,
      blockKind: String(model.blockKind || ""),
      gridColor: model.gridColor || "", labelColor: model.labelColor || "",
      valueColor: model.valueColor || "", pointColor: model.pointColor || "", trackColor: model.trackColor || "",
      block: model.block && typeof model.block === "object" ? structuredClone(model.block) : null,
      // Element coordinates are percentages of the slot they were designed
      // in; the painter wants fractions of the whole panel.
      x: (slot.x + (Number(model.x || 0) / 100) * slot.w) / width,
      y: (slot.y + (Number(model.y || 0) / 100) * slot.h) / height,
      w: ((Number(model.w || 2) / 100) * slot.w) / width,
      h: ((Number(model.h || 2) / 100) * slot.h) / height,
      text: model.text || model.label || "",
      unit: String(model.unit || ""), chartTitle: String(model.chartTitle || ""),
      chartMin: model.chartMin ?? "", chartMax: model.chartMax ?? "",
      // The palette-matched variant, the same one the preview's <img> shows.
      src: this._paletteImageSrc(model),
      source: String(model.source || ""),
      icon: model.icon || "star", color: model.color || "#111111", fill: model.fill || "transparent",
      variant: model.variant || "default",
      stroke: model.stroke || "#111111", strokeWidth: Number(model.strokeWidth ?? 2), radius: Number(model.radius || 0),
      fontSize: Number(model.fontSize || 16), fontWeight: String(model.fontWeight || "700"), fontFamily: String(model.fontFamily || "DRATEK eInk Sans"), fontStyle: model.fontStyle === "italic" ? "italic" : "normal", textDecoration: model.textDecoration || "none", textAlign: model.textAlign || "center",
      textOutlineWidth: Number(model.textOutlineWidth || 0), textOutlineColor: model.textOutlineColor || "#ffffff", textBorderWidth: Number(model.textBorderWidth || 0), textBorderColor: model.textBorderColor || "#111111", overlayOpacity: Number(model.overlayOpacity ?? 100),
      value: Number.isFinite(Number(model.value)) ? Number(model.value) : 50, rotation: Number(model.rotation || 0),
      showValue: model.showValue !== false, showPercent: model.showPercent !== false, showLabel: model.showLabel !== false,
      showGrid: model.showGrid !== false, showPoints: model.showPoints !== false, showFill: model.showFill !== false,
      showTrack: model.showTrack !== false, showScale: model.showScale !== false, showIcon: model.showIcon !== false, showState: model.showState !== false,
      historyLimit: Number(model.historyLimit || 10), historyValues: structuredClone(model.historyValues || []),
      resolvedActive: typeof model.resolvedActive === "boolean" ? model.resolvedActive : undefined,
    };
  },

  // Opacity means nothing to a panel with three inks: the quantizer has no
  // shade between ink and paper to give it. A background at 50% black was
  // filled with rgb(128) and thresholded straight to solid black, and one at
  // 30% landed on rgb(178) and thresholded to nothing at all - the box simply
  // was not on the printed picture. Snapping to the four ordered screens the
  // preview's CSS draws too gives a density the hardware can print, in pixels
  // that are already pure ink or pure paper and so survive the quantizer
  // untouched.
  //
  // The pattern is anchored to the canvas origin rather than to the box, which
  // is what keeps two adjacent screened boxes in phase with each other.
  _overlayFillStyle(context, color, opacity) {
    const density = Math.round(Math.max(0, Math.min(100, Number(opacity ?? 100))) / 25) * 25;
    if (density >= 100) return color;
    if (density <= 0) return null;
    const cell = document.createElement("canvas");
    cell.width = 2;
    cell.height = 2;
    const cellContext = cell.getContext("2d");
    cellContext.fillStyle = color;
    ({ 25: [[0, 0]], 50: [[0, 0], [1, 1]], 75: [[0, 0], [1, 1], [1, 0]] }[density] || [])
      .forEach(([dx, dy]) => cellContext.fillRect(dx, dy, 1, 1));
    return context.createPattern(cell, "repeat");
  },

  // The CSS half of the same four screens, so the designer shows a halftone
  // where the panel prints one. `transparent` in a gradient interpolates
  // through transparent black in some engines, so the stops are hard and the
  // unpainted quadrants are left to the element's own background.
  _overlayFillScreenStyle(fill, opacity) {
    const density = Math.round(Math.max(0, Math.min(100, Number(opacity ?? 100))) / 25) * 25;
    if (fill === "transparent" || density <= 0) return "--element-fill-screen:none;--element-fill-screen-color:transparent";
    if (density >= 100) return "--element-fill-screen:none;--element-fill-screen-color:var(--element-fill)";
    // One quadrant of the 2px cell per 25%, written out as explicit stops
    // rather than leaning on the spec's clamping of an out-of-order position.
    const ink = "var(--element-fill)";
    const stops = {
      25: `${ink} 0deg 90deg,transparent 90deg 360deg`,
      50: `${ink} 0deg 90deg,transparent 90deg 180deg,${ink} 180deg 270deg,transparent 270deg 360deg`,
      75: `${ink} 0deg 270deg,transparent 270deg 360deg`,
    }[density];
    return `--element-fill-screen:conic-gradient(${stops});--element-fill-screen-color:transparent`;
  },

  // The lines one text element draws. A textarea hands back \r\n on Windows and
  // the same string travels to render.py, whose PIL text renderer splits on \n
  // alone - so the newlines are normalised in exactly one place, here, and both
  // renderers see the same list. An empty string is still one (empty) line so a
  // blank element keeps its box rather than collapsing.
  _templateTextLines(value) {
    return String(value ?? "").replace(/\r\n?/g, "\n").split("\n");
  },

  _paintTemplateOverlays(context, overlays, width, height) {
    const paintRichText = (item, x, y, w, h, padding = 0) => {
      const size = Math.max(7, item.fontSize * Math.min(width, height) / 300);
      const family = String(item.fontFamily || "DRATEK eInk Sans").replace(/["']/g, "");
      const textX = item.textAlign === "left" ? x + padding : item.textAlign === "right" ? x + w - padding : x + w / 2;
      const textY = y + h / 2;
      if (item.fill !== "transparent") {
        const style = this._overlayFillStyle(context, item.fill, item.overlayOpacity);
        if (style) { context.save(); context.fillStyle = style; context.fillRect(x, y, w, h); context.restore(); }
      }
      if (Number(item.textBorderWidth || 0) > 0) {
        context.strokeStyle = item.textBorderColor || "#111111"; context.lineWidth = Math.max(1, Number(item.textBorderWidth) * Math.min(width, height) / 300); context.strokeRect(x, y, w, h);
      }
      context.font = `${item.fontStyle === "italic" ? "italic " : ""}${item.fontWeight} ${size}px "${family}", Arial, Helvetica, sans-serif`;
      context.textBaseline = "middle"; context.textAlign = item.textAlign || "center";
      // Enter in the content field means a real second line, so the run is
      // drawn line by line and the block is centred on the box - 1.12 is the
      // same line-height the preview's CSS uses, which is what keeps the two
      // pictures on top of each other.
      const lines = this._templateTextLines(item.text);
      const lineHeight = size * 1.12;
      const firstY = textY - (lines.length - 1) * lineHeight / 2;
      const maxTextWidth = Math.max(1, w - padding * 2);
      lines.forEach((line, index) => {
        const lineY = firstY + index * lineHeight;
        if (Number(item.textOutlineWidth || 0) > 0) {
          context.strokeStyle = item.textOutlineColor || "#ffffff"; context.lineWidth = Math.max(1, Number(item.textOutlineWidth) * Math.min(width, height) / 300); context.strokeText(line, textX, lineY, maxTextWidth);
        }
        context.fillStyle = item.color || "#111111"; context.fillText(line, textX, lineY, maxTextWidth);
        if (["underline", "line-through"].includes(item.textDecoration)) {
          const measured = Math.min(maxTextWidth, context.measureText(line).width);
          const startX = item.textAlign === "left" ? textX : item.textAlign === "right" ? textX - measured : textX - measured / 2;
          const ruleY = item.textDecoration === "underline" ? lineY + size * .42 : lineY;
          context.strokeStyle = item.color || "#111111"; context.lineWidth = Math.max(1, size * .07); context.beginPath(); context.moveTo(startX, ruleY); context.lineTo(startX + measured, ruleY); context.stroke();
        }
      });
    };
    context.save();
    for (const item of overlays) {
      // Whole pixels, and the same rounding _prepareTemplateOverlayImages used
      // to pick the raster size. A blit onto a fractional offset, or at a size
      // half a pixel away from the bitmap's own, makes the browser resample -
      // and resampling a one-pixel halftone screen turns it back into the grey
      // the screen exists to avoid.
      const x = Math.round(item.x * width);
      const y = Math.round(item.y * height);
      const w = Math.max(1, Math.round(item.w * width));
      const h = Math.max(1, Math.round(item.h * height));
      context.save();
      context.translate(x + w / 2, y + h / 2);
      context.rotate((item.rotation || 0) * Math.PI / 180);
      context.translate(-(x + w / 2), -(y + h / 2));
      context.fillStyle = item.color || "#111111";
      context.strokeStyle = item.stroke || "#111111";
      context.lineWidth = Math.max(1, item.strokeWidth * Math.min(width, height) / 300);
      if (item.kind === "image") {
        // _prepareTemplateOverlayPhotos re-dithered the original at exactly
        // this box; it waited for the decode, so unlike the `new Image()` this
        // used to build here - whose .complete was still false on the very
        // first send, which quietly dropped the picture - there is something
        // to draw.
        if (item.overlayImage) {
          const smoothing = context.imageSmoothingEnabled;
          // The source is already exactly black/white/red. Interpolation would
          // invent warm edge colours and the final quantizer could turn those
          // into false red pixels, so scale it like actual eInk pixels.
          context.imageSmoothingEnabled = false;
          context.drawImage(item.overlayImage, x, y, w, h);
          context.imageSmoothingEnabled = smoothing;
        }
      } else if (item.kind === "block" || this._isTemplateComponentKind(item.kind)) {
        // Already rasterised at exactly w x h from the same SVG the preview
        // shows, so this is a straight blit. It replaces a canvas
        // re-implementation per kind that had drifted badly from the preview -
        // the icon branch drew a "◆" because it could not reach the glyph.
        //
        // Smoothing off and on whole pixels: the block and component markup
        // now carries one-pixel halftone screens, and resampling those turns
        // a halftone back into the grey it exists to avoid.
        if (item.overlayImage) {
          const smoothing = context.imageSmoothingEnabled;
          context.imageSmoothingEnabled = false;
          context.drawImage(item.overlayImage, x, y, w, h);
          context.imageSmoothingEnabled = smoothing;
        }
      } else if (item.kind === "text") {
        paintRichText(item, x, y, w, h);
      } else if (item.kind === "line") {
        context.beginPath();
        context.moveTo(x, y + h / 2);
        context.lineTo(x + w, y + h / 2);
        context.stroke();
      } else if (item.kind === "circle") {
        if (item.fill !== "transparent") { context.fillStyle = item.fill; context.beginPath(); context.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2); context.fill(); }
        context.beginPath();
        context.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
        context.stroke();
      } else {
        if (item.fill !== "transparent") { context.fillStyle = item.fill; context.fillRect(x, y, w, h); }
        context.strokeRect(x, y, w, h);
      }
      context.restore();
    }
    context.restore();
  },

  _templateAutomationNodeOffset(node) {
    let x = 0;
    let y = 0;
    for (let parent = node?.parentElement; parent; parent = parent.parentElement) {
      const transform = String(parent.getAttribute?.("transform") || "");
      const match = transform.match(/translate\(\s*(-?[\d.]+)(?:[ ,]+(-?[\d.]+))?\s*\)/);
      if (match) {
        x += Number(match[1] || 0);
        y += Number(match[2] || 0);
      }
    }
    return { x, y };
  },

  _templateAutomationPalette(value, fallback = "black") {
    const normalized = String(value || "").trim().toLowerCase();
    if (["#fff", "#ffffff", "white", "rgb(255,255,255)"].includes(normalized.replace(/\s/g, ""))) return "white";
    if (["#e31b1b", "#d71912", "#dc140c", "red", "rgb(220,20,12)"].includes(normalized.replace(/\s/g, ""))) return "red";
    if (["#000", "#000000", "black", "#111", "#111111"].includes(normalized.replace(/\s/g, ""))) return "black";
    return fallback;
  },

  // Builds the automation binding for one series()/ratio()/day()/event()-driven
  // row, keyed by the row's own `group` name. `group` alone is enough for a
  // forecast strip ("forecast") or a calendar entry ("event-0"/"event-1") -
  // both resolve their entity the same way the live helpers already do
  // (_templateEntityForKind), and the index rides on the group suffix. A
  // ratio()/series() row also needs template.automation (declared next to
  // design() in the template file) to know which variable index feeds it,
  // since by the time a row exists ratio()/series() have already collapsed
  // to a plain number and there is no trace of where it came from.
  // Where a template's `automation` block is read from.
  //
  // It is declared on the template module, beside `catalog` - but what reaches
  // this method is a catalog *card*: id, number, category, title, variables,
  // kind, and nothing else (see _displayTemplateCards). `template.automation`
  // was therefore undefined for every template that declares one, so the ratio
  // and chart branches below returned null and no gauge or chart in the
  // catalog was ever redrawn by an automatic refresh - each stayed frozen at
  // whatever the manual send happened to draw. Looked up by id instead, which
  // works whichever of the two shapes the caller has.
  _templateAutomationDeclarations(template) {
    const id = String(template?.id || "");
    return DISPLAY_TEMPLATES_BY_ID[id]?.automation || template?.automation || null;
  },

  _templateAutomationGraphicBinding(template, group, row, geometry) {
    // Část šablony kreslená widgetem: automatická obnova ji nakreslí stejným widgetem.
    // Bez napojené entity se nemění, zůstává v pozadí tak, jak byla odeslána.
    if (row?.widget && typeof row.widget === "object") {
      if (!this._widgetIsLive(row.widget)) return null;
      return { ...this._widgetAutomationBinding(row.widget, "", geometry.x, geometry.y, geometry.w, geometry.h), lang: "cs" };
    }
    // Piktogram aktuálního počasí; jen pro backend, který ho po automatické obnově umí nakreslit.
    if (row?.weatherIcon) {
      const entityId = this._backendFeatures?.weather_icon ? this._templateEntityForKind(template, ["weather"]) : "";
      if (!entityId) return null;
      const condition = this._builtinWeatherApplies(entityId) ? this._builtinWeather()?.current?.condition : this._hass?.states?.[entityId]?.state;
      return { type: "weather_icon", entity_id: entityId, fallback: String(condition || ""), ...geometry };
    }
    if (group === "transport-board") {
      const stopId = String(this._displayTemplateConfig?.transit_stop_id || "").trim();
      if (!stopId) return null;
      return {
        type: "transit",
        stop_id: stopId,
        stop_name: String(this._displayTemplateConfig?.transit_stop_name || ""),
        // The optional second stop travels with the binding so an automatic
        // refresh merges the same pair the manual send did - a board that
        // dropped back to one stop overnight is worse than no board.
        stop_id_2: String(this._displayTemplateConfig?.transit_stop_id_2 || "").trim(),
        stop_name_2: String(this._displayTemplateConfig?.transit_stop_name_2 || ""),
        limit: Array.isArray(row.board) ? row.board.length : 4,
        compact: !!row.compact,
        // Which of the two board layouts this panel's design() chose. The
        // backend cannot work it out from the box alone - a portrait tag and a
        // small landscape tag can hand it the same rectangle.
        two_line: !!row.twoLine,
        // Vzhled tabule (transport.js kreslí vlastní, backend ho podle toho překreslí stejně).
        board_style: String(row.style || ""),
        // Every vehicle glyph, not only the kinds currently on the board: the
        // next refresh can bring back a trolleybus where a tram stood, and
        // svg_blocks.py has no ha-icon to resolve a name with. Empty when the
        // icons have not resolved yet, which draws no glyph rather than a wrong
        // one - the same thing the panel itself does in that state.
        icons: this._transitKindIconPaths(),
        fallback: JSON.stringify(Array.isArray(row.board) ? row.board.map((item) => ({
          line: String(item.badge || "–"), destination: String(item.label || "Spoj"),
          time: String(item.value || ""), departure: String(item.clock || ""),
        })) : []),
        ...geometry,
      };
    }
    if (group === "shopping-list") {
      const entityId = this._templateEntityForKind(template, ["todo_list"]);
      if (!entityId) return null;
      const items = Array.isArray(row.checklist) ? row.checklist : [];
      return {
        type: "todo",
        entity_id: entityId,
        // design() already decided how many rows this particular panel has
        // room for and how they are columned; the backend must reproduce that
        // decision rather than re-derive it from the box, which cannot tell a
        // portrait tag from a small landscape one.
        limit: items.length || 1,
        columns: Math.max(1, Number(row.columns) || 1),
        // The grid shape, not just its width: render.py has to transpose the
        // refreshed items into columns exactly as shopping.js's columnMajor
        // did for this send, and the number of lines is what that needs.
        lines: Math.max(1, Math.ceil((items.length || 1) / Math.max(1, Number(row.columns) || 1))),
        marker: row.marker === "dot" ? "dot" : "box",
        strike: !!row.strike,
        compact: !!row.compact,
        // Whether the first outstanding item is the red one. Recorded rather
        // than recomputed for the same reason as `columns`.
        highlight_first: items[0]?.color === "red",
        fallback: JSON.stringify(items.map((item) => ({
          summary: String(item.label || ""),
          status: item.done ? "completed" : "needs_action",
        }))),
        ...geometry,
      };
    }
    if (group === "forecast") {
      const entityId = this._templateEntityForKind(template, ["forecast", "weather"]);
      if (!entityId) return null;
      // weather.js sizes `row.strip` to the panel's own width (design()'s
      // `dayCount`) rather than always building four cells - capturing that
      // same length here is what lets an automatic refresh ask
      // weather.get_forecasts for as many days as this specific panel
      // actually shows instead of always fetching (and fitting) four.
      const days = Array.isArray(row.strip) && row.strip.length ? row.strip.length : 4;
      return { type: "forecast", entity_id: entityId, days, fallback: "", ...geometry };
    }
    const eventMatch = group.match(/^event-(\d+)$/);
    if (eventMatch) {
      const entityId = this._templateEntityForKind(template, ["calendar"]);
      if (!entityId) return null;
      return {
        type: "calendar", entity_id: entityId, index: Number(eventMatch[1]), fallback: "",
        // _blockDatebox reads row.datebox.color for the header band and the
        // first detail line - never captured before, so an automatic refresh
        // always painted a manual send's red date box (calendar.js's event-0)
        // black instead.
        color: row.datebox?.color === "red" ? "red" : "black",
        ...geometry,
      };
    }
    if (group === "ratio") {
      const declared = this._templateAutomationDeclarations(template)?.ratio;
      if (!Array.isArray(declared) || !declared.length) return null;
      let visual = "bars";
      let sources = [];
      if (row.dial) { visual = "dial"; sources = [row.dial]; }
      else if (row.ring) { visual = "ring"; sources = [row.ring]; }
      else if (row.meters) { visual = "bars"; sources = row.meters; }
      // automation.ratio is one list for the whole template, but a template's
      // compact layout may draw fewer gauges than its full-size one. Without
      // this the backend redrew every declared entry and an automatic refresh
      // put bars on the page that the manual send never had.
      const meters = declared
        .slice(0, sources.length || declared.length)
        .map((entry, index) => {
          const variableIndex = Number(entry.variableIndex);
          const variable = template?.variables?.[variableIndex];
          if (!variable) return null;
          const meta = this._templateVariableMeta(variable, variableIndex);
          const entityId = String(this._templateBinding(template, meta) || "").trim();
          if (!entityId.includes(".") || entityId.startsWith("internal:") || entityId.startsWith("literal:")) return null;
          const source = sources[index] || {};
          return {
            entity_id: entityId,
            divisor: Number(entry.divisor) || 1,
            label: source.label != null ? String(source.label) : "",
            color: source.color === "red" ? "red" : "black",
            // How the backend is to turn the entity into a fill. Empty is the
            // usual "read the state as a number"; "thermostat" means read
            // current_temperature and scale it between min_temp and max_temp,
            // because a climate entity's own state is "heat"/"off" and the
            // numeric path resolves that to an empty dial.
            source: ["thermostat", "power"].includes(entry.source) ? entry.source : "",
            // Watts that fill a "power" ring completely (see _templatePercent).
            full: entry.source === "power" ? Number(entry.full) || 0 : 0,
          };
        })
        .filter(Boolean);
      if (!meters.length) return null;
      const single = sources[0] || {};
      return {
        type: "ratio", visual, meters,
        caption: single.caption != null ? String(single.caption) : "",
        min: single.min != null ? String(single.min) : "0",
        max: single.max != null ? String(single.max) : "100",
        // Whether this row may print its fill in yellow. The decision belongs
        // to the panel (a protected template never takes the four-colour
        // accent, and only the rows _fourColorTemplateRows picked carry it),
        // and svg_blocks.py has no way to recover it from the row, so it
        // travels with the binding - otherwise every automatic refresh
        // repainted a yellow gauge black.
        accent: this._ratioAccent(row, visual, single),
        fallback: "", ...geometry,
      };
    }
    if (group === "chart") {
      // Two ways a chart is fed. `series` is an entity that publishes its own
      // array of numbers and needs no fetch at all; `history` is an entity
      // that publishes only the present, and whose past has to come out of the
      // recorder (thermostat.js - see _templateHistorySeries for why a
      // climate.* entity can never take the first route).
      const automation = this._templateAutomationDeclarations(template);
      const declared = automation?.series?.[0] || automation?.history;
      if (!declared) return null;
      const fromHistory = !automation?.series?.[0] && !!automation?.history;
      const index = Number(declared.variableIndex);
      const variable = template?.variables?.[index];
      if (!variable) return null;
      const meta = this._templateVariableMeta(variable, index);
      const entityId = String(this._templateBinding(template, meta) || "").trim();
      if (!entityId.includes(".") || entityId.startsWith("internal:") || entityId.startsWith("literal:")) return null;
      const chartType = row.bars ? "bar" : "line";
      const caption = row.spark?.caption != null ? String(row.spark.caption) : "";
      // _blockBars reads row.bars.labels/highlight to draw the tick labels and
      // pick out the current-interval bar in red (cz_spot_prices.js, energy.js)
      // - neither was ever captured, so an automatic refresh drew every bar in
      // the same row's chart-widget style with no labels and no highlight.
      const labels = Array.isArray(row.bars?.labels) ? row.bars.labels.map((label) => String(label ?? "")) : [];
      const highlightIndex = Number.isInteger(row.bars?.highlight) ? row.bars.highlight : -1;
      return {
        type: fromHistory ? "history" : "series",
        // How far back and how many points - the panel resampled the recorder's
        // rows into evenly spaced buckets to draw this, and a refresh that
        // picked its own numbers would redraw the same twelve hours at a
        // different resolution every time.
        ...(fromHistory ? {
          hours: Math.max(1, Number(declared.hours) || 12),
          points: Math.max(2, Number(declared.points) || 24),
          daily: !!declared.daily,
        } : {}),
        entity_id: entityId, chartType, caption, labels, highlight: highlightIndex,
        // See the ratio binding: yellow is the panel's decision, not something
        // the backend can work out from the row.
        accent: this._ratioAccent(row, chartType === "bar" ? "bars" : "spark", row.spark || {}),
        maxPoints: 96, fallback: "[]", ...geometry,
      };
    }
    return null;
  },

  // Doplní vazbě textu šablony recept sazby: obyčejný text (run) nebo číslo s jednotkou (figure).
  // Vrací samostatný text jednotky, který se má z podkladu pro automatickou obnovu odstranit.
  // Pole „svg“ se u čísla s jednotkou nastaví na celý údaj, takže ho jedním textem a jen jednou
  // nakreslí i backend, který recept ještě nezná (před restartem Home Assistantu).
  _templateAutomationTextRecipe(binding, node, shown) {
    const run = String(node.getAttribute("data-run") || "").split(",");
    if (run.length !== 6) return null;
    const offset = this._templateAutomationNodeOffset(node);
    const figure = String(node.getAttribute("data-fig") || "").split(",");
    if (figure.length !== 9) {
      const [x, y, v, size, minSize, maxW] = run;
      binding.run = { x: Number(x), y: Number(y), v, size: Number(size), min_size: Number(minSize), max_width: Number(maxW), ox: offset.x, oy: offset.y };
      return null;
    }
    const [x, y, v, anchor, size, unitSize, gap, maxW, minSize] = figure;
    const unit = String(node.getAttribute("data-unit") || "");
    const next = node.nextElementSibling;
    const unitNode = unit && next?.hasAttribute?.("data-figunit") ? next : null;
    const parts = String(shown || "").trim().match(/^([+\-−]?\d[\d\s ]*(?:[.,]\d+)?)\s*(.*)$/);
    const valueUnit = parts ? parts[2].trim() : "";
    binding.figure = {
      x: Number(x), y: Number(y), v, anchor, size: Number(size), unit_size: Number(unitSize), gap: Number(gap),
      max_width: Number(maxW), min_size: Number(minSize), unit, value_unit: valueUnit,
      unit_color: String(node.getAttribute("data-unit-color") || "#444444"), ox: offset.x, oy: offset.y,
    };
    const number = String(node.textContent || "");
    binding.fallback = [number, valueUnit].filter(Boolean).join(" ");
    const bold = binding.svg.bold;
    const whole = this._svgTextWidth(number, binding.svg.size, bold)
      + (unitNode ? Number(gap) + this._svgTextWidth(unit, Number(unitNode.getAttribute("font-size")) || 11, bold) : 0);
    const room = Number(maxW) || whole + 2;
    const at = offset.x + Math.round(Number(x));
    binding.svg.anchor = anchor;
    binding.svg.cx = at;
    binding.svg.maxWidth = room;
    binding.textAlign = anchor === "end" ? "right" : anchor === "start" ? "left" : "center";
    binding.x = Math.max(0, Math.round(anchor === "middle" ? at - room / 2 : anchor === "end" ? at - room : at));
    binding.w = Math.max(8, Math.round(room));
    binding.svg.x = binding.x;
    binding.svg.w = binding.w;
    return unitNode;
  },

  _templateAutomationTextBinding(documentNode, textNode, entityId, meta, occurrence, width, height, valuePrefix = "", valueSuffix = "", slotIndex = 0) {
    const offset = this._templateAutomationNodeOffset(textNode);
    const centerX = offset.x + Number(textNode.getAttribute("x") || 0);
    const centerY = offset.y + Number(textNode.getAttribute("y") || 0);
    const fontSize = Math.max(6, Number(textNode.getAttribute("font-size") || 12));
    const anchor = String(textNode.getAttribute("text-anchor") || "middle");
    const bold = Number(textNode.getAttribute("font-weight") || 400) >= 600;
    const currentText = String(textNode.textContent || "");
    // Distance to whichever panel edge this run's anchor faces. Correct for
    // "middle" (bounded on both sides), but for "end"/"start" it measures
    // all the way back to the panel origin - a right-aligned value sitting
    // well clear of the left edge (a list row's number, after its label)
    // gets a "space available" reading of hundreds of pixels that has
    // nothing to do with how much room it actually has before the label.
    const geometricMaxWidth = anchor === "middle"
      ? Math.max(1, Math.min(width, 2 * Math.min(centerX, width - centerX)))
      : Math.max(1, anchor === "end" ? centerX : width - centerX);
    // The backend's PIL tier treats this box as an autoFit *target* - it
    // grows the font to fill whatever width it's given, not just shrinks to
    // avoid overflow. Driving the box off this run's own current width (with
    // a small fixed margin, not a multiple of it - a multiple scales with
    // font size, so a big headline number with only two or three digits got
    // handed a huge absolute margin and autoFit grew it well past its
    // captured size) keeps that autoFit a no-op instead of inflating a
    // short value to fill unused row width.
    // autoFit's shrink-to-fit already keeps a longer future value from
    // overflowing (it searches for the largest font that still fits), so
    // this margin only has to absorb the gap between _svgTextWidth's glyph
    // table and the bundled font's real metrics - not leave room to grow.
    // Two adjacent short lines in the same row (a band's label above its
    // value, a footer's label above its number) sit close enough that even
    // a modest few-pixel-per-character margin was enough for the value's
    // box to grow into the label above it.
    const currentTextWidth = this._svgTextWidth(currentText, fontSize, bold);
    const maxWidth = Math.min(geometricMaxWidth, currentTextWidth + Math.max(6, fontSize * 0.3));
    const boxWidth = Math.max(8, Math.min(maxWidth, fontSize * 13));
    const boxHeight = Math.max(8, Math.min(height, Math.ceil(fontSize * 1.65)));
    const x = Math.max(0, Math.min(width - boxWidth,
      anchor === "middle" ? centerX - boxWidth / 2 : anchor === "end" ? centerX - boxWidth : centerX));
    const y = Math.max(0, Math.min(height - boxHeight, centerY - boxHeight / 2));
    const color = this._templateAutomationPalette(textNode.getAttribute("fill"), "black");
    // The exact hex the panel drew this run through, kept verbatim so the backend
    // SVG rasteriser reproduces the manual send pixel for pixel rather than
    // re-deriving it from a colour name.
    const colorHex = String(textNode.getAttribute("fill") || "#000000");

    let backgroundColor = "white";
    // The base image the backend composites over still carries the previous
    // value's pixels, so each slot has to repaint its own background exactly the
    // way _render_bound_text does. Default to white, then adopt the covering
    // rect's real fill when the slot sits on a coloured band.
    let backgroundHex = "#ffffff";
    const allNodes = [...documentNode.querySelectorAll("rect, text")];
    const textIndex = allNodes.indexOf(textNode);
    for (let index = textIndex - 1; index >= 0; index -= 1) {
      const rect = allNodes[index];
      if (rect.tagName?.toLowerCase() !== "rect") continue;
      const rectOffset = this._templateAutomationNodeOffset(rect);
      const rx = rectOffset.x + Number(rect.getAttribute("x") || 0);
      const ry = rectOffset.y + Number(rect.getAttribute("y") || 0);
      const rw = Number(rect.getAttribute("width") || 0);
      const rh = Number(rect.getAttribute("height") || 0);
      if (centerX >= rx && centerX <= rx + rw && centerY >= ry && centerY <= ry + rh) {
        backgroundColor = this._templateAutomationPalette(rect.getAttribute("fill"), "white");
        backgroundHex = String(rect.getAttribute("fill") || "#ffffff");
        break;
      }
    }

    const state = this._hass?.states?.[entityId];
    const kind = this._templateSlotKind(meta.label, meta.icon);
    const weatherTemperature = (String(entityId).startsWith("weather.") || entityId === "builtin:weather") && kind === "temperature";
    // A max width that never shrinks the value the panel just showed: the box
    // bound, but at least this run's own text width, so re-rendering the current
    // value through svg_text.py is a no-op fit and stays byte-identical, while a
    // future longer value is still clamped instead of overflowing.
    const svgMaxWidth = Math.max(maxWidth, currentTextWidth + 1);
    // The slot belongs in the id, exactly as it does for the graphic rows: the
    // same template in two slots would otherwise be tagged with one id twice,
    // and a duplicate id leaves the second slot unbound.
    const bindingId = `template-${String(meta.templateId || "slot")}-${meta.key}-s${slotIndex}-${occurrence}`;
    // Stamped onto the live node so the caller's captured svg_template can be
    // searched for this exact element later - the backend replaces it by this
    // id when an automatic refresh substitutes a fresh value.
    textNode.setAttribute("id", bindingId);
    return {
      id: bindingId,
      type: "text",
      entity_id: entityId,
      entity_attribute: weatherTemperature ? "temperature" : "",
      // Home-Assistant-internal states ("sunny", "not_home", "on") read as
      // Czech words on a manual send (_templateStateWords, driven by this
      // same kind) - without it riding along, an automatic refresh had no
      // way to tell a word-translated slot from a plain numeric one and
      // fell back to the raw state.
      kind,
      // The slot's own label, for the few values the backend has to work out
      // per slot (waste.js's three dates off one calendar).
      label: String(meta.label || ""),
      x: Math.round(x), y: Math.round(y), w: Math.round(boxWidth), h: Math.round(boxHeight),
      fallback: currentText,
      include_unit: !weatherTemperature,
      value_prefix: valuePrefix,
      value_suffix: valueSuffix,
      backgroundColor,
      color,
      fontSize: Math.round(fontSize),
      minFontSize: 6,
      bold,
      autoFit: true,
      textAlign: anchor === "end" ? "right" : anchor === "start" ? "left" : "center",
      verticalAlign: "middle",
      // Everything the backend needs to rebuild this exact <text> (and cover the
      // stale pixels underneath it) when the SVG rasteriser is available. Falls
      // back to the box fields above when it is not.
      svg: {
        cx: centerX, cy: centerY,
        size: fontSize,
        maxWidth: svgMaxWidth,
        anchor,
        bold,
        color: colorHex,
        bg: backgroundHex,
        x: Math.round(x), y: Math.round(y), w: Math.round(boxWidth), h: Math.round(boxHeight),
      },
    };
  },

  // Pair up the <text> runs of the marker-injected document with the ones the
  // template actually renders right now.
  //
  // These used to be walked by position, which silently assumed both documents
  // hold the same runs in the same order. They do not: a value that is empty at
  // this moment (an unavailable entity, a sensor that has not reported yet)
  // produces no <text> element at all - _svgText returns "" rather than an empty
  // element - so injecting a marker *adds* a run, and every run after it shifted
  // by one. Each of those shifted runs then compared unequal and was credited to
  // the variable being probed, complete with the geometry of whichever run now
  // sat at its index. On the weather template one unavailable value was enough to
  // hand eleven runs to one entity, eight of them cells of the forecast strip - so
  // every automatic refresh painted that entity's value on top of the days and
  // temperatures the strip itself draws.
  //
  // A longest common subsequence over the run texts pairs the untouched runs
  // (identical text on both sides) and leaves exactly the marker-changed slots
  // unpaired, which is what the caller wants to look at. A slot with no current
  // counterpart is one that renders nothing today: there is no run on the display
  // to bind, and the caller skips it instead of stealing a neighbour's.
  _alignTemplateTextRuns(markedTexts, currentTexts) {
    const textOf = (node) => String(node?.textContent || "");
    const rows = markedTexts.length;
    const cols = currentTexts.length;
    const lengths = Array.from({ length: rows + 1 }, () => new Uint16Array(cols + 1));
    for (let i = rows - 1; i >= 0; i -= 1) {
      for (let j = cols - 1; j >= 0; j -= 1) {
        lengths[i][j] = textOf(markedTexts[i]) === textOf(currentTexts[j])
          ? lengths[i + 1][j + 1] + 1
          : Math.max(lengths[i + 1][j], lengths[i][j + 1]);
      }
    }
    const operations = [];
    let i = 0;
    let j = 0;
    while (i < rows || j < cols) {
      if (i < rows && j < cols && textOf(markedTexts[i]) === textOf(currentTexts[j])) {
        operations.push({ kind: "same", marked: markedTexts[i], current: currentTexts[j] });
        i += 1; j += 1;
      } else if (i < rows && (j >= cols || lengths[i + 1][j] >= lengths[i][j + 1])) {
        operations.push({ kind: "added", marked: markedTexts[i] });
        i += 1;
      } else {
        operations.push({ kind: "removed", current: currentTexts[j] });
        j += 1;
      }
    }
    // A slot whose text merely changed shows up as an added run next to a removed
    // one; rejoining those two recovers the run's current node, which is the whole
    // point - that node carries the geometry and the value on the display today.
    const pairs = [];
    for (let index = 0; index < operations.length; index += 1) {
      const operation = operations[index];
      if (operation.kind === "same") {
        pairs.push({ marked: operation.marked, current: operation.current });
        continue;
      }
      if (operation.kind !== "added") continue;
      const neighbour = operations[index + 1];
      if (neighbour?.kind === "removed") {
        pairs.push({ marked: operation.marked, current: neighbour.current });
        index += 1;
        continue;
      }
      pairs.push({ marked: operation.marked, current: null });
    }
    return pairs;
  },

  async _preparedTemplateEntityBindings(device, width, height) {
    return this._withRenderingDevice(device?.address, async () => {
      const request = this._currentDisplayTemplateSvgRequest(device);
    if (!request?.templates?.length || typeof DOMParser === "undefined") return { bindings: [], svgTemplate: "" };
    const currentSvg = await this._buildDisplayTemplateSvg(request.templates, width, height, request.layout);
    const currentDocument = new DOMParser().parseFromString(currentSvg, "image/svg+xml");
    // Scoped per slot, the same way the graphic rows below are and for the same
    // reason. The whole-document list made two problems. A template placed in
    // two slots produced one set of ids for both - a duplicate id means the
    // backend's substitution only ever finds the first, so the second slot went
    // out with none of its values, which on a dashboard tile is the whole tile.
    // And the run alignment compared every run on the panel at once, so
    // injecting a marker into one slot could shift how another slot's runs
    // paired up.
    const textsInSlot = (documentNode, slotIndex) => {
      const root = documentNode.querySelector(`[data-template-slot="${slotIndex}"]`);
      return [...(root || documentNode).querySelectorAll("text")];
    };
    const bindings = [];
    // Jednotky, které k číslu přikreslí backend sám: z podkladu pro obnovu se odstraní.
    const figureUnits = [];
    this._templateAutomationBindingOverrides ||= {};

    for (let slotIndex = 0; slotIndex < request.templates.length; slotIndex += 1) {
      const template = request.templates[slotIndex];
      if (!template) continue;
      const currentTexts = textsInSlot(currentDocument, slotIndex);
      // A ratio()-driven dial/ring/meter row is fully redrawn by its own
      // "ratio" binding below (fill, label AND the value text together, the
      // same way _blockDial/_blockRing/_blockMeters draw it as one shape) -
      // the variable indices it declares must NOT also get an independent
      // "text" binding here, or the value would be painted twice: once
      // small and precisely positioned by this loop, once again as part of
      // the full row by the ratio renderer.
      const ratioClaimedIndices = new Set(
        (this._templateAutomationDeclarations(template)?.ratio || []).map((entry) => Number(entry.variableIndex))
      );
      for (let index = 0; index < (template.variables || []).length; index += 1) {
        if (ratioClaimedIndices.has(index)) continue;
        const meta = { ...this._templateVariableMeta(template.variables[index], index), templateId: template.id };
        const rawBinding = String(this._templateBinding(template, meta) || "").trim();
        const entityId = rawBinding || (meta.automatic ? `internal:${meta.key}` : "");
        if (!entityId || entityId.startsWith("literal:") || (!entityId.includes(".") && !entityId.startsWith("internal:") && entityId !== "builtin:weather")) continue;
        const bindingKey = `${template.id}:${meta.key}`;
        // Malé písmeno ve značce prozradí šablonu, která hodnotu sází verzálkami.
        const marker = `Qz${index}x`;
        this._templateAutomationBindingOverrides[bindingKey] = marker;
        let markedSvg = "";
        try {
          markedSvg = await this._buildDisplayTemplateSvg(request.templates, width, height, request.layout);
        } finally {
          delete this._templateAutomationBindingOverrides[bindingKey];
        }
        const markedDocument = new DOMParser().parseFromString(markedSvg, "image/svg+xml");
        // The marker override is keyed by template id, so it lands in every
        // slot holding that template; only this slot's copy is looked at here.
        const markedTexts = textsInSlot(markedDocument, slotIndex);
        let occurrence = 0;
        for (const { marked: markedNode, current: currentText } of this._alignTemplateTextRuns(markedTexts, currentTexts)) {
          const markedText = String(markedNode?.textContent || "");
          // Jednotka vysázená zvlášť patří k vazbě svého čísla.
          if (currentText?.hasAttribute?.("data-figunit")) continue;
          // A slot belongs to this variable when injecting the marker changed the
          // rendered text - whether the marker survived verbatim or the block
          // reformatted it (a number slot, an ellipsis clip, an empty value). The
          // old test only matched a verbatim marker, so those reformatting slots
          // produced no binding and silently never auto-updated.
          const drivenByVariable =
            markedText.includes(marker) || markedText !== String(currentText?.textContent || "");
          if (!drivenByVariable) continue;
          // Nothing is rendered for this slot today, so there is no run on the
          // display to bind - and no geometry to bind it at.
          if (!currentText) continue;
          // A run inside a series()/ratio()/day()/event() row is redrawn by that
          // row's own binding further down, value text and all - the whole row is
          // one shape to _blockBars/_blockDial/_blockStrip/_blockDatebox. Capturing
          // it here as well would paint the entity's value a second time, on top of
          // what the row draws. This is the general form of the ratioClaimedIndices
          // guard above, which only ever covered ratio() rows.
          if (currentText.closest?.("[data-template-block]")) continue;
          // A row that writes a literal alongside the bound value in the same
          // run (security.js's checklist: `Dveře · ${v(1, "Zamčeno")}`) diffs
          // out as one binding for the *whole* run - substituting only the
          // resolved value during an automatic refresh would silently drop
          // "Dveře · ". Splitting the marked text on the still-verbatim
          // marker recovers exactly what surrounded it, empty for the (far
          // more common) case where the variable is the entire run. Only
          // possible when the marker survived intact - a reformatting slot
          // (number/ellipsis) has nothing stable to split on and gets none.
          let valuePrefix = "";
          let valueSuffix = "";
          // Šablona v2 u zkráceného textu nese i celé znění (data-raw), takže se z něj „akt. “
          // a podobné doplňky poznají, i když se na displej nevešly.
          const markedFull = String(markedNode?.getAttribute?.("data-raw") ?? markedText);
          const found = [marker, marker.toUpperCase()].find((item) => markedFull.includes(item)) || "";
          if (found) {
            const markerIndex = markedFull.indexOf(found);
            valuePrefix = markedFull.slice(0, markerIndex);
            valueSuffix = markedFull.slice(markerIndex + found.length);
          }
          const binding = this._templateAutomationTextBinding(
            currentDocument, currentText, entityId, meta, occurrence++, width, height, valuePrefix, valueSuffix, slotIndex
          );
          if (found && found !== marker) binding.upper = true;
          const unitNode = this._templateAutomationTextRecipe(binding, currentText, this._templateDisplayValue(template, index, ""));
          if (unitNode) figureUnits.push(unitNode);
          bindings.push(binding);
        }
      }
    }
    // series()/ratio()/day()/event() rows (a sparkline, a gauge, a forecast
    // strip, a calendar entry) never produce a <text> node whose content is
    // the raw bound value - a chart draws numbers as bar heights, day()/
    // event() call a service the backend cannot reach from inside the plain
    // v()-marker loop above - so none of them were ever captured for
    // automatic refresh; they stayed frozen at whatever was true on the last
    // manual send. Each such row is tagged with a `group` in its template's
    // design() (see air.js and weather.js), wrapped by _stackTemplateBlocks
    // in <g data-template-block="...">, and resolved here into its own
    // binding the same way camera/text bindings are.
    const slots = this._displayTemplateLayoutSlots(request.layout, width, height);
    const graphicOccurrences = {};
    request.templates.forEach((template, slotIndex) => {
      if (!template) return;
      const slot = slots[slotIndex] || slots[0];
      const graphicRows = this._templateGraphicRowBoxes(template, slot.w, slot.h);
      for (const [group, { box, row }] of Object.entries(graphicRows)) {
        // Scope both the search and the occurrence counter to this slot. They
        // used to disagree: the counter was per template, the node list was
        // the whole document. Two templates using the same block name each
        // took nodes[0] - the first slot's - so the second overwrote the
        // first's id and its own node was never tagged. Only one template then
        // refreshed, and every other slot went out with no values and no
        // chart.
        const slotRoot = currentDocument.querySelector(`[data-template-slot="${slotIndex}"]`) || currentDocument;
        const occurrenceKey = `${slotIndex}:${group}`;
        const occurrence = graphicOccurrences[occurrenceKey] || 0;
        graphicOccurrences[occurrenceKey] = occurrence + 1;
        const nodes = [...slotRoot.querySelectorAll(`[data-template-block="${group}"]`)];
        const node = nodes[occurrence];
        if (!node) continue;
        const binding = this._templateAutomationGraphicBinding(template, group, row, {
          x: Math.round(slot.x + box.x), y: Math.round(slot.y + box.y),
          w: Math.round(box.w), h: Math.round(box.h),
        });
        if (!binding) continue;
        // The slot index belongs in the id now that occurrences are counted
        // per slot: the same template placed in two slots would otherwise
        // produce the same id twice, and a duplicate id means the backend's
        // substitution only ever finds the first of them.
        binding.id = `template-${template.id}-${group}-s${slotIndex}-${occurrence}`;
        // Stamps which generation of the row-measuring code recorded this box.
        // Up to 0.1.345 _templateGraphicRowBoxes laid the rows out without
        // `compact`, so the box it wrote here was inset a few pixels from
        // where the row had actually been drawn. The clean-background tier
        // trusts that box completely - it clears it and redraws into it - so
        // an automation saved back then leaves a frame of the old departures
        // board behind and prints the new rows slightly above it. render.py
        // reads this stamp and sends those captures down the SVG-substitution
        // tier instead, which replaces the whole tagged group and therefore
        // cannot leave anything stale behind, whatever the box says.
        binding.capture = GRAPHIC_BINDING_CAPTURE_VERSION;
        // Blok na rozděleném displeji se velikostí i tvarem řídí svou buňkou, ne celým displejem.
        binding.canvas = [Math.round(slot.w), Math.round(slot.h)];
        node.setAttribute("id", binding.id);
        bindings.push(binding);
      }
    });
    // The Meteoradar row (and anything else built from _blockRadarMap) embeds
    // its map and its info sidebar as two plain <image> elements, not bound HA
    // entity values, so each is tagged and captured the same way but carries
    // its own binding type: an automatic refresh re-fetches the camera/sidebar
    // rather than reading entity state. data-radar-part tells them apart -
    // _blockRadarMap stamps it on both, and it never appears on an ordinary
    // customImage/dither block's <image>.
    const radarImages = [...currentDocument.querySelectorAll("image[data-radar-part]")];
    // The tier of the whole radar slot (both blocks together), the same number
    // _ensureTemplateRadarImage sent for the live preview.
    let radarTier = 0;
    if (radarImages.length) {
      const boxes = radarImages.map((node) => {
        const offset = this._templateAutomationNodeOffset(node);
        const bx = offset.x + (Number(node.getAttribute("x")) || 0);
        const by = offset.y + (Number(node.getAttribute("y")) || 0);
        return [bx, by, bx + (Number(node.getAttribute("width")) || 0), by + (Number(node.getAttribute("height")) || 0)];
      });
      const totalW = Math.max(...boxes.map((b) => b[2])) - Math.min(...boxes.map((b) => b[0]));
      const totalH = Math.max(...boxes.map((b) => b[3])) - Math.min(...boxes.map((b) => b[1]));
      radarTier = this._radarTier(Math.round(totalW), Math.round(totalH));
    }
    radarImages.forEach((radarImage, index) => {
      const part = radarImage.getAttribute("data-radar-part");
      const radarId = `template-radar-${part}-${index}`;
      radarImage.setAttribute("id", radarId);
      const radarWidth = Math.round(Number(radarImage.getAttribute("width")) || width);
      const radarHeight = Math.round(Number(radarImage.getAttribute("height")) || height);
      // The <image>'s own x/y are relative to its slot: every layout cell is
      // wrapped in <g data-template-slot transform="translate(slot.x,slot.y)">
      // (_buildDisplayTemplateSvg), so a radar placed anywhere but the first
      // cell records x/y near zero. The clean_background tier pastes the fresh
      // frame at exactly these coordinates, which sent a radar in the bottom
      // row of a 2+3 layout back up to the top of the panel on every automatic
      // refresh, while a manual send - which never reads this binding - stayed
      // correct. Resolved to panel coordinates the same way a text run's box
      // is, by walking the ancestor translates.
      const radarOffset = this._templateAutomationNodeOffset(radarImage);
      const binding = {
        id: radarId,
        type: "camera",
        entity_id: "camera.meteoradar",
        width: radarWidth,
        height: radarHeight,
        // x/y/w/h let the backend's clean_background tier paste the fresh
        // frame at the exact spot the <image> occupied - the other
        // (SVG-substitution) tier does not need these, it just swaps the
        // href of the very same element and keeps its original geometry.
        x: Math.round(radarOffset.x + (Number(radarImage.getAttribute("x")) || 0)),
        y: Math.round(radarOffset.y + (Number(radarImage.getAttribute("y")) || 0)),
        w: radarWidth,
        h: radarHeight,
      };
      // Palette, language and proportion tier: the redesigned renderer draws
      // them into the picture, so an automatic refresh has to ask for the same.
      binding.palette = this._radarPaletteKey();
      binding.language = this._uiLanguage?.() === "en" ? "en" : "cs";
      binding.tier = radarTier;
      if (part === "sidebar") {
        binding.radar_part = "sidebar";
      } else {
        binding.country = this._activeMeteoradarCountry();
        const radarMode = radarImage.getAttribute("data-radar-mode");
        if (radarMode === "country" || radarMode === "local") {
          binding.mode = radarMode;
          if (radarMode === "local") binding.range_km = Number(radarImage.getAttribute("data-radar-range")) || 100;
        }
        binding.show_flow = this._displayTemplateConfig?.meteoradar_show_flow !== false;
        binding.flow_density = this._meteoradarFlowDensity();
      }
      bindings.push(binding);
    });
    // currentDocument's tagged nodes are what the backend substitutes fresh
    // values into - text runs and the radar image alike - so this capture of the
    // whole template (background art, icons and all) is what makes an automatic
    // refresh reproduce a manual send exactly instead of guessing at what should
    // sit behind each value.
    figureUnits.forEach((node) => node.remove());
    const svgTemplate = bindings.length ? currentDocument.documentElement.outerHTML : "";
    const cleanBackground = await this._blankedDisplayTemplateBackground(currentDocument, bindings, width, height, device);
    return { bindings, svgTemplate, cleanBackground };
    });
  },

  // Builds the true, value-free background an automatic refresh composites
  // fresh values onto (automation.py's clean_background tier): a clone of the
  // exact document captured above with every dynamic binding's footprint
  // removed - tagged <text> runs and the radar <image> href - then rasterised
  // WITHOUT paintOverlay, so free-form chart/gauge/signal/slider widgets (which
  // only ever reach the canvas through that callback, see
  // _rasterizeDisplayTemplateSvg) are absent too. Nothing here is guessed: this
  // is the same real background a manual send draws behind every value, so an
  // automatic refresh can match it exactly on any platform, with no dependency
  // on the backend's optional SVG rasteriser.
  //
  // Not gated on text/camera bindings existing (unlike svgTemplate above) - a
  // chart/gauge-only design still benefits from a real clean background, since
  // paintOverlay is what would have baked their stale values in otherwise.
  async _blankedDisplayTemplateBackground(currentDocument, bindings, width, height, device = null) {
    const clone = currentDocument.cloneNode(true);
    for (const binding of bindings) {
      const elementId = String(binding.id || "");
      if (!elementId) continue;
      const node = clone.getElementById(elementId);
      if (!node) continue; // best-effort, mirrors the backend's own id-collision tolerance
      if (binding.type === "camera") {
        node.removeAttribute("href");
        continue;
      }
      if (["text", "ratio", "series", "history", "forecast", "calendar", "transit", "todo", "widget", "weather_icon"].includes(binding.type)) {
        node.remove();
      }
    }
    // A manual send paints every designer element - lines, rectangles, circles,
    // static text, pictures, blocks - on top of the template through
    // paintOverlay. Leaving the callback out removed all of them, not just the
    // bound widgets, so after the first automatic refresh only the bound values
    // were left standing on an empty page. Only the elements the backend redraws
    // itself (an entity-bound text/chart/gauge/signal/slider, see the bindings
    // built in _displayTemplateEntityAutomation) stay out; everything else is
    // static and belongs in the background.
    const bound = (source) => (source?.type === "widget" ? this._widgetIsLive(source)
      : Boolean(String(source?.entityId || "").trim()) && ["text", "chart", "gauge", "signal", "slider"].includes(source?.type));
    try {
      const request = this._currentDisplayTemplateSvgRequest(device);
      const overlays = request ? this._collectTemplateOverlayBoxes({ ...request, width, height }, bound) : [];
      if (overlays.length) await this._prepareTemplateOverlayImages(overlays, width, height);
      return await this._rasterizeSvgStringToPng(
        clone.documentElement.outerHTML,
        width,
        height,
        overlays.length ? (context, w, h) => this._paintTemplateOverlays(context, overlays, w, h) : null,
      );
    } catch {
      return ""; // falls back to the older tiers on the backend, same as a missing svg_template
    }
  },

  // `width`/`height` are the caller's own, not request.width/height: a display
  // with a drafted resolution renders at the draft, and every other binding in
  // _displayTemplateEntityAutomation is already placed against it. Measuring
  // the footer against the SDK's stock size instead would put it at the wrong
  // coordinates on exactly those displays.
  async _templateFooterAutomationBindings(request, width, height) {
    const bindings = [];
    const boxes = this._collectTemplateOverlayBoxes({ ...request, width, height });
    for (const [index, item] of boxes.entries()) {
      if (item.kind !== "block" || !item.block?.footer?.some((cell) => cell.entityId)) continue;
      const w = Math.max(1, Math.round(item.w * width));
      const h = Math.max(1, Math.round(item.h * height));
      const row = this._templateBlockElementRow(item, h);
      await this._preloadTemplateIcons([row]);
      const slots = [];
      const markup = this._layoutTemplateFooter(row, w, h, h, null, slots).join("");
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${markup}</svg>`;
      const clean = new DOMParser().parseFromString(svg, "image/svg+xml");
      for (const slot of slots) clean.getElementById(slot.id)?.remove();
      bindings.push({
        id: `designer-footer-${index}`, type: "footer",
        x: Math.round(item.x * width), y: Math.round(item.y * height), w, h,
        rotation: item.rotation || 0, cells: structuredClone(item.block.footer), slots,
        svg_template: svg,
        background_image: await this._rasterizeSvgStringToPng(clean.documentElement.outerHTML, w, h),
        fallback: JSON.stringify(row.footer.map((cell) => String(cell.value ?? ""))),
      });
    }
    return bindings;
  },

  async _displayTemplateEntityAutomation(image, device, gatewayId = "") {
    const request = this._currentDisplayTemplateSvgRequest(device);
    const routing = this._displayAutomationRouting(device, gatewayId);
    const usesCustomImage = request?.templates?.some((template) =>
      template?.id === "custom_image" || template?.base_template_id === "custom_image"
    );
    if (usesCustomImage) {
      const assets = (this._customImageCycleIds || []).slice(0, 12)
        .map((id) => (this._templateImageLibrary || []).find((asset) => asset.id === id))
        .filter((asset) => Boolean(asset?.source || asset?.src));
      if (!this._customImageCycleEnabled || assets.length < 2) return undefined;
      const cycleImages = [];
      for (const asset of assets) {
        cycleImages.push(await this._renderCurrentDisplayTemplateImage(device, asset.source || asset.src));
      }
      const intervalSeconds = Math.max(60, Math.min(86400, Number(this._customImageCycleMinutes) * 60 || 600));
      return {
        enabled: true,
        base_image: image,
        image_cycle: cycleImages,
        image_cycle_ids: assets.map((asset) => asset.id),
        image_cycle_interval_seconds: intervalSeconds,
        bindings: [],
        layout: request?.layout || "single",
        template_ids: (request?.templates || []).filter(Boolean).map((template) => template.id),
        sdk_type: Number(device.sdk_type),
        software_version: Number(device.sw || 0),
        orientation: this._displayTemplateOrientation === "portrait" ? "portrait" : "landscape",
        transform: this._displayTransform || "rotate_cw",
        refresh_interval_seconds: intervalSeconds,
        refresh_trigger_mode: "interval_only",
        ...routing,
      };
    }
    const size = this._devicePreviewSize(device);
    const landscape = this._displayTemplateOrientation !== "portrait";
    const width = landscape ? Math.max(size.width, size.height) : Math.min(size.width, size.height);
    const height = landscape ? Math.min(size.width, size.height) : Math.max(size.width, size.height);
    const px = (value, extent, minimum = 0) => Math.max(minimum, Math.round(Number(value || 0) * extent / 100));
    const bindings = [];

    const prepared = await this._preparedTemplateEntityBindings(device, width, height);
    bindings.push(...prepared.bindings);

    // Designer elements (chart/gauge/signal/slider/text) live in
    // _templateEditorElements only while their own template is the one open
    // in the editor - every other slot's template keeps its saved elements in
    // _templateEditorStates (see _rememberActiveTemplateEditorState), which is
    // where they land the instant editing moves to a different template. A
    // multi-slot layout (grid-6 etc.) must read every assigned slot's own
    // elements here, not just whichever one happens to be open right now, or
    // charts/gauges placed in slot 2+ never produce a binding at all - not
    // "silently dropped", never created in the first place.
    const automationSlots = this._displayTemplateLayoutSlots(request.layout, width, height);
    let widgetCount = 0;
    for (const [slotIndex, slotTemplate] of (request.templates || []).entries()) {
      if (!slotTemplate) continue;
      const slot = automationSlots[slotIndex] || automationSlots[0] || { x: 0, y: 0, w: width, h: height };
      // prvky barevné varianty cílového displeje: automatická obnova musí kreslit totéž co odeslání
      const variantScope = this._pushRenderingDevice(device?.address, null);
      let slotElements;
      try { slotElements = this._templateEditorElementsFor(slotTemplate); } finally { this._popRenderingDevice(variantScope); }
      for (const source of slotElements) {
      const item = this._quarterTurnedUserTemplateElement(source);
      const entityId = String(item.entityId || "").trim();
      if (item.type === "widget") {
        // Živý widget (vázaná entita / čas): po automatickém obnovení ho kreslí backend stejným interpretem.
        if (this._widgetIsLive(item) && widgetCount < 64) {
          const box = this._widgetPixelBox(item, slot);
          bindings.push(this._widgetAutomationBinding(
            item, `${String(item.id || `widget-${bindings.length + 1}`)}-slot${slotIndex}`, box.x, box.y, box.w, box.h,
          ));
          widgetCount += 1;
        }
        continue;
      }
      if (!entityId || !["text", "chart", "gauge", "signal", "slider"].includes(item.type)) continue;
      const x = slot.x + px(item.x, slot.w);
      const y = slot.y + px(item.y, slot.h);
      const w = Math.min(slot.x + slot.w - x, px(item.w, slot.w, 1));
      const h = Math.min(slot.y + slot.h - y, px(item.h, slot.h, 1));
      const common = {
        // Slot-suffixed: the same reusable template can occupy more than one
        // slot, and each occurrence needs its own binding id.
        id: `${String(item.id || `entity-${bindings.length + 1}`)}-slot${slotIndex}`,
        entity_id: entityId,
        entity_attribute: String(item.entityAttribute || ""),
        x, y, w, h,
        fallback: String(item.value ?? ""),
        backgroundColor: "white",
        rotation: Number(item.rotation || 0),
      };

      if (item.type === "text") {
        bindings.push({
          ...common,
          type: "text",
          fallback: String(item.text || ""),
          include_unit: true,
          fontSize: Math.max(8, Math.round(Number(item.fontSize || 17) * height / 128)),
          minFontSize: 7,
          bold: ["700", "900"].includes(String(item.fontWeight)),
          textAlign: item.textAlign || "left",
          verticalAlign: "middle",
          color: this._templateAutomationPalette(item.color, "black"),
        });
        continue;
      }

      // Ukazatel, průběh, graf a signalizace: po automatické obnově je kreslí backend stejným
      // interpretem widgetů jako náhled i ruční odeslání (panel-widgets-legacy.js).
      await this._widgetsLoad();
      await this._widgetPrepareIcons([item]);
      const mapped = this._legacyWidget(item, true);
      if (mapped) {
        const box = this._widgetPixelBox(item, slot);
        const binding = this._widgetAutomationBinding(mapped, common.id, box.x, box.y, box.w, box.h);
        if (common.rotation) binding.rotation = common.rotation;
        bindings.push(binding);
      }
      }
    }

    bindings.push(...await this._templateFooterAutomationBindings(request, width, height));
    if (!bindings.length) return undefined;
    return {
      enabled: true,
      base_image: image,
      // The full template SVG, with every bound value's <text> node tagged by
      // id. An automatic refresh substitutes fresh values into this document
      // and rasterises the whole thing, so its background art, icons and
      // colours always match what a manual send draws - base_image alone
      // cannot reconstruct that once it is baked to a bitmap.
      svg_template: prepared.svgTemplate,
      // A real, value-free render of this exact template (icons/gradients/photos
      // included, chart/gauge/signal/slider widgets excluded since they never
      // reach this document) captured by the panel itself. An automatic refresh
      // composites fresh values on top of this instead of guessing a flat
      // rectangle for whatever the value's box actually sits on - unlike
      // svg_template, this needs no backend SVG rasteriser, so it works the
      // same on every Home Assistant platform.
      clean_background: prepared.cleanBackground || "",
      bindings,
      layout: request?.layout || "single",
      template_ids: (request?.templates || []).filter(Boolean).map((t) => t.id),
      sdk_type: Number(device.sdk_type),
      software_version: Number(device.sw || 0),
      orientation: landscape ? "landscape" : "portrait",
      transform: this._displayTransform || "rotate_cw",
      ...this._automationRefreshSettings(bindings),
      ...routing,
    };
  },

  // How often and by what the display refreshes itself. The built-in weather (Open-Meteo) has no entity
  // whose change could be watched and its data only moves every 10 minutes, so a display using it
  // refreshes by time: mode "interval_only" (never "change_only") and an interval of at least 10 minutes.
  _automationRefreshSettings(bindings) {
    let seconds = Math.max(30, Math.min(86400, Number(this._refreshIntervalSeconds) || 600));
    let mode = ["both", "change_only", "interval_only"].includes(this._refreshTriggerMode) ? this._refreshTriggerMode : "interval_only";
    const builtin = (bindings || []).some((binding) => binding?.entity_id === "builtin:weather"
      || Object.values(binding?.slots || {}).some((cfg) => cfg?.entityId === "builtin:weather"));
    if (builtin) {
      seconds = Math.max(600, seconds);
      if (mode === "change_only") mode = "interval_only";
    }
    return { refresh_interval_seconds: seconds, refresh_trigger_mode: mode };
  },

  _displayAutomationRouting(device, gatewayId = "") {
    const activeGatewayId = String(gatewayId || "");
    const manuallyLocked = device?.gateway_selection === "manual";
    const manualRoute = manuallyLocked
      ? String(device?.selected_gateway_id || (activeGatewayId ? activeGatewayId : "local"))
      : "";
    return {
      gateway_selection: manuallyLocked ? "manual" : "auto",
      manual_gateway_id: manualRoute,
      route_type: activeGatewayId ? "gateway" : "local",
      gateway_id: activeGatewayId,
      transport_name: activeGatewayId ? "DRATEK eInk gateway" : "Home Assistant Bluetooth",
    };
  },

  async _sendLocalDisplayDesignChunked(payload) {
    const encoded = String(payload.image || "").replace(/^data:[^,]*,/, "");
    if (!encoded) throw new Error("Vykreslený obrázek je prázdný.");
    const chunkSize = 64 * 1024;
    const total = Math.ceil(encoded.length / chunkSize);
    const uploadId = globalThis.crypto?.randomUUID?.()
      || `dratek-${Date.now()}-${Math.random().toString(16).slice(2)}`;
    for (let index = 0; index < total; index += 1) {
      try {
        await this._hass.callWS({
          type: "dratek_eink/upload_design_chunk",
          upload_id: uploadId,
          index,
          total,
          data: encoded.slice(index * chunkSize, (index + 1) * chunkSize),
        });
      } catch (err) {
        throw new Error(
          `Home Assistant nepřijal část obrázku ${index + 1}/${total}: ${this._message(err)}`
        );
      }
    }
    const commit = (withKeep) => this._hass.callWS({
        type: "dratek_eink/commit_design_upload",
        upload_id: uploadId,
        address: payload.address,
        sdk_type: payload.sdk_type,
        software_version: payload.software_version,
        orientation: payload.orientation,
        transform: payload.transform,
        automation: payload.automation,
        template_ids: Array.isArray(payload.template_ids) ? payload.template_ids : [],
        wait_for_completion: payload.wait_for_completion === true,
        // How many times the queue may put this back at its own end if the
        // write fails. Absent or 0 keeps the old behaviour: fail once, stay
        // failed. See MAX_RETRY_BUDGET in ws_sending.py for the ceiling.
        retry_budget: Number(payload.retry_budget) || 0,
        // Only sent when set: a backend that has not been restarted yet since the
        // lock was added rejects keys it does not know.
        ...(payload.override_lock === true ? { override_lock: true } : {}),
        ...(withKeep && payload.keep_automation === true ? { keep_automation: true } : {}),
      });
    try {
      try {
        return await commit(true);
      } catch (err) {
        // A backend that has not been restarted since keep_automation was added
        // rejects the whole call for the unknown key: send the old way instead of failing.
        if (payload.keep_automation === true && /extra keys not allowed|keep_automation/i.test(String(this._message(err)))) {
          return await commit(false);
        }
        throw err;
      }
    } catch (err) {
      throw new Error(`Home Assistant nezařadil přijatý obrázek do fronty: ${this._message(err)}`);
    }
  },

  async _sendDisplayTemplatePreview() {
    const device = this._device();
    if (!device || !this._hass || this._templateSending) return;
    // Every path to this send (button, retry in the send dialog) ends here. A locked
    // display takes new content only after the user's confirmation and stays locked;
    // the button asks before the send starts, other paths are asked here.
    let overrideLock = false;
    if (this._isDisplayLocked?.(device)) {
      overrideLock = this._dlOverride === this._dlAddress(device) || await this._dlConfirmSendLocked(device);
      this._dlOverride = "";
      if (!overrideLock || this._templateSending) return;
    }
    this._templateSending = true;
    this._templateSendResult = null;
    let image = "";
    let sentConfig = null;
    const sendButton = this.shadowRoot.querySelector("[data-template-send]");
    if (sendButton) {
      sendButton.disabled = true;
      sendButton.querySelector("ha-icon")?.setAttribute("icon", "mdi:loading");
      sendButton.querySelector("ha-icon")?.classList.add("spin");
      const label = sendButton.querySelector("strong");
      if (label) label.textContent = "Odesílám náhled…";
    }
    try {
      if (this._assignedDisplayTemplates(device).includes("custom_image")) {
        await this._useBundledCustomImageTemplate();
      }
      await this._saveDisplayTemplateDraft();
      image = await this._renderCurrentDisplayTemplateImage(device);
      // Exactly the configuration this image was rendered from; stored with the
      // draft once the write succeeds so a later visit can show what is on the display.
      sentConfig = structuredClone(this._displayTemplateDraftPayload(device));
      const gatewayId = String(this._selectedGatewayId || "");
      const payload = {
        address: device.address,
        sdk_type: Number(device.sdk_type),
        software_version: Number(device.sw || 0),
        image,
        orientation: this._displayTemplateOrientation === "portrait" ? "portrait" : "landscape",
        transform: this._displayTransform || "rotate_cw",
        template_ids: [...this._assignedDisplayTemplates(device)],
        ...(overrideLock ? { override_lock: true } : {}),
      };
      payload.automation = await this._displayTemplateEntityAutomation(image, device, gatewayId);
      // A design with nothing bound has nothing to refresh, so any automation
      // left over from whatever this display carried before is not merely idle
      // - it still holds that older design's artwork and bindings, and the next
      // time one of those entities changes it repaints the display with it. A
      // sign or a logo sent over a weather panel would quietly turn back into
      // the weather panel. Clearing it is part of sending a static design.
      if (!payload.automation) {
        try {
          await this._hass.callWS({ type: "dratek_eink/automations/delete", address: device.address });
        } catch (_error) {
          // No automation to delete answers ok:false; a websocket failure here
          // must not fail a send that otherwise worked.
        }
      }
      // The backend creates the automatic update once the write is confirmed;
      // step 3 of the detail shows "will be switched on" until the record appears.
      if (payload.automation) this._autoExpectStart?.(device.address);
      else this._autoExpectClear?.(device.address);
      const result = gatewayId
        ? await this._hass.callWS({
          type: "dratek_eink/gateways/send_design",
          gateway_id: gatewayId,
          ...payload,
        })
        : await this._sendLocalDisplayDesignChunked(payload);
      if (result?.ok === false) throw new Error(result.error || "Odeslání se nezdařilo.");
      if (result?.queued) {
        // Accepted by Home Assistant's write queue: the display will show this
        // configuration, so it is the one to restore (the preview image is only
        // remembered once the write itself is known to have finished).
        this._rememberSentTemplateConfig(device, sentConfig);
        this._templateSendResult = {
          ok: true,
          message: `Náhled byl zařazen do fronty přes ${gatewayId ? "zvolenou gateway" : "Home Assistant Bluetooth"}. Průběh a případnou chybu uvidíte na kartě Fronta zápisu.`,
        };
      } else {
        this._rememberSentDisplayPreview(device, image, sentConfig);
        this._saveCurrentDeviceDraft();
        this._templateSendResult = {
          ok: true,
          message: `Náhled byl úspěšně zapsán přes ${gatewayId ? "zvolenou gateway" : "Home Assistant Bluetooth"}.${payload.automation ? " Navázané hodnoty se nyní aktualizují automaticky po změně." : " Další zápis proběhne pouze ručně."}`,
        };
      }
      await this._loadQueue?.(true);
      if (payload.automation) {
        // Not queued = already written, so the record must exist by now.
        await this._loadAutomations?.(false);
        this._autoSettleAll?.(result?.queued ? "" : String(device.address || "").toUpperCase());
      }
    } catch (err) {
      const websocketMessage = this._message(err);
      await this._loadQueue?.(false);
      const address = String(device.address || "").toUpperCase();
      const latestJob = (this._queue?.jobs || []).find((job) =>
        String(job.address || "").toUpperCase() === address
        && ["design", "partial_design"].includes(job.operation)
      );
      if (latestJob?.status === "succeeded") {
        this._rememberSentDisplayPreview(device, image, sentConfig);
        this._saveCurrentDeviceDraft();
        this._templateSendResult = {
          ok: true,
          message: "Přenos byl dokončen. Home Assistant pouze ztratil odpověď websocketu.",
        };
      } else if (latestJob?.status === "writing" || latestJob?.status === "queued") {
        this._templateSendResult = {
          ok: true,
          message: "Přenos pokračuje ve frontě Home Assistantu. Stav najdete na kartě Fronta.",
        };
      } else {
        const transferMessage = String(
          latestJob?.error
          || [...(latestJob?.log || [])].reverse().find((line) => String(line || "").trim())
          || websocketMessage
        ).trim();
        this._templateSendResult = { ok: false, message: `Odeslání selhalo: ${transferMessage}` };
        this._autoExpectClear?.(device.address);
      }
    } finally {
      this._templateSending = false;
      this._render();
      this._paint();
      window.clearTimeout(this._templateSendResultTimer);
      const displayedResult = this._templateSendResult;
      if (displayedResult) {
        this._templateSendResultTimer = window.setTimeout(() => {
          if (this._templateSendResult !== displayedResult) return;
          this._templateSendResult = null;
          this._render();
          this._paint();
        }, displayedResult.ok ? 4500 : 8000);
      }
    }
  },

  _rememberSentDisplayPreview(device, image, sentConfig = null) {
    const address = String(device?.address || "").toUpperCase();
    if (!address || !String(image || "").startsWith("data:image/")) return;
    const base = this._baseDisplaySize(device);
    const portrait = this._displayTemplateOrientation === "portrait";
    const width = portrait ? Math.min(base.width, base.height) : Math.max(base.width, base.height);
    const height = portrait ? Math.max(base.width, base.height) : Math.min(base.width, base.height);
    const previous = this._deviceDrafts?.[address] || {};
    this._deviceDrafts ||= {};
    this._deviceDrafts[address] = {
      ...previous,
      width,
      height,
      orientation: portrait ? "portrait" : "landscape",
      preview_image: image,
      preview_updated_at: Date.now(),
      preview_width: width,
      preview_height: height,
      preview_orientation: portrait ? "portrait" : "landscape",
      sent_template_ids: [...this._assignedDisplayTemplates(device)],
      ...(sentConfig ? { sent_template_config: sentConfig } : {}),
    };
    this._forgetCachedDisplayImages(address);
    this._saveCachedDeviceDrafts?.();
  },

  _rememberSentTemplateConfig(device, sentConfig) {
    const address = String(device?.address || "").toUpperCase();
    if (!address || !sentConfig) return;
    this._deviceDrafts ||= {};
    this._deviceDrafts[address] = { ...(this._deviceDrafts[address] || {}), sent_template_config: sentConfig };
    this._saveCurrentDeviceDraft();
  },

  _findSvgDeep(root) {
    if (!root) return null;
    const direct = root.querySelector("svg");
    if (direct) return direct;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    let node = walker.nextNode();
    while (node) {
      if (node.shadowRoot) {
        const found = this._findSvgDeep(node.shadowRoot);
        if (found) return found;
      }
      node = walker.nextNode();
    }
    return null;
  },

  _findRenderedIconSvg(root) {
    const svg = this._findSvgDeep(root);
    return svg?.querySelector("path[d],circle,rect,polygon,polyline,ellipse,line,text,image,use") ? svg : null;
  },

  // Everything this panel remembers about how a display currently looks. A fresh
  // upload replaces the picture on the hardware, so every cached rendering of the
  // previous one has to go with it or the cards keep showing a stale image.
  _forgetCachedDisplayImages(address) {
    const key = String(address || "").toUpperCase();
    if (!key) return;
    this._devicePreviewImages?.delete(key);
    this._devicePreviewRequests?.delete(key);
    if (this._ditheredPreviewCache) delete this._ditheredPreviewCache[key];
    if (this._ditheredPreviewPending) delete this._ditheredPreviewPending[key];
  },

  _renderTemplatePhysicalDevicePreview(device, templates, orientation, layout, autoFit = false) {
    const address = String(device.address || "").toUpperCase();
    const previewPalette = this._previewPaletteFor(device);
    const renderingScope = this._pushRenderingDevice(address, previewPalette);
    try {
      const base = this._baseDisplaySize(device);
      const sourceWidth = orientation === "portrait" ? Math.min(base.width, base.height) : Math.max(base.width, base.height);
      const sourceHeight = orientation === "portrait" ? Math.max(base.width, base.height) : Math.min(base.width, base.height);
      const large400Layout = this._isLarge400Device(device);
      const wide800Layout = this._isWide800Device(device);
      const labelledLargeLayout = large400Layout || wide800Layout;
      const pe29Layout = this._isPe29Device(device);
      const baseWidth = Math.max(base.width, base.height);
      const baseHeight = Math.min(base.width, base.height);
      const frameRatio = wide800Layout ? 1014 / 658 : large400Layout ? 1039 / 898 : Math.max(0.48, Math.min(3.7, (baseWidth / baseHeight) / 0.95));
      const frameWidth = Math.max(150, Math.round(baseWidth / (wide800Layout ? 0.9142 : large400Layout ? 0.77 : 0.76)));
      const frameHeight = Math.round(frameWidth / frameRatio);
      const outerWidth = orientation === "portrait" ? frameHeight : frameWidth;
      const outerHeight = orientation === "portrait" ? frameWidth : frameHeight;
      const frameRadius = Math.max(4, Math.min(28, Math.round(Math.min(frameWidth, frameHeight) * 0.06)));
      const physicalCode = device.physical_code || "00.00.00.00";
      const previewZoom = Math.max(0.5, Math.min(16, Number(this._displayTemplatePreviewZoom || 1)));
      const layoutDefinition = this._displayTemplateLayoutDefinition(layout);
      const layoutTransposed = sourceHeight > sourceWidth;
      const layoutColumns = layoutTransposed ? layoutDefinition.rows : layoutDefinition.columns;
      const layoutRows = layoutTransposed ? layoutDefinition.columns : layoutDefinition.rows;
      const visibleTemplates = (Array.isArray(templates) ? templates : [templates]).filter(Boolean).slice(0, layoutDefinition.capacity);
      const hasConfigWarning = visibleTemplates.some((template) => this._templateBindingStatus(template).state !== "complete");
      const layoutSlots = this._displayTemplateLayoutSlots(layout, sourceWidth, sourceHeight);
      const primaryFillsDisplay = autoFit || !large400Layout;
      const ditherKey = autoFit ? this._escape(this._compactStateKey({
        t: visibleTemplates.map((template) => template.id),
        o: orientation,
        l: layout,
        b: this._displayTemplateBindings || null,
        a: this._templateElementAdjustments || null,
        e: this._templateEditorElements || null,
        d: this._deviceDrafts?.[address] || null,
        p: previewPalette || null,
      })) : "";
      return `<div class="template-physical-preview device-preview-wrap preview-template" style="--template-preview-zoom:${previewZoom}">
        ${bezelOpen(sourceWidth, sourceHeight, "", address)}<svg class="dz-bz-svg" viewBox="0 0 ${sourceWidth} ${sourceHeight}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Náhled šablony v rámečku displeje">
            <foreignObject x="0" y="0" width="${sourceWidth}" height="${sourceHeight}">
              <div xmlns="http://www.w3.org/1999/xhtml" class="designer-device-stage device-preview-designer-copy designer-stage-${orientation}" style="--designer-stage-width:${sourceWidth}px;--designer-stage-height:${sourceHeight}px;--designer-frame-width:${frameWidth}px;--designer-screen-width:${sourceWidth}px;--designer-screen-height:${sourceHeight}px">
                <div class="designer-device-screen template-designer-screen" data-has-config-warning="${hasConfigWarning ? "true" : "false"}">
                  <div class="template-device-layout layout-${layout} ${layoutTransposed ? "is-layout-transposed" : ""} ${large400Layout ? "is-large-display" : "is-small-display"}" style="--layout-columns:${layoutColumns};--layout-rows:${layoutRows}">
                    ${visibleTemplates.map((template, index) => {
                      const slotGeometry = layoutSlots[index] || layoutSlots[0];
                      const slotFormat = slotGeometry.w >= slotGeometry.h ? "wide" : "narrow";
                      return this._renderDisplayTemplateSurface(template, large400Layout ? (autoFit ? slotFormat : template?.user_created ? (orientation === "landscape" ? "wide" : "narrow") : (index ? "narrow" : (this._displayTemplateFormats?.primary || "narrow"))) : (orientation === "landscape" ? "wide" : "narrow"), index === 0, index === 0 ? "primary" : index === 1 ? "secondary" : `slot-${index + 1}`, autoFit || !large400Layout, large400Layout ? (index ? "small" : (this._displayTemplateSizes?.primary || "large")) : "large", autoFit, primaryFillsDisplay ? slotGeometry.w : 0, primaryFillsDisplay ? slotGeometry.h : 0);
                    }).join("")}
                  </div>
                  ${autoFit ? `<canvas class="template-dithered-preview" data-dithered-preview="${ditherKey}" data-dithered-address="${this._escape(address)}" data-dithered-palette="${this._escape(previewPalette || "")}" width="${sourceWidth}" height="${sourceHeight}"></canvas>` : ""}
                </div>
              </div>
            </div>
          </foreignObject>
        </svg>${bezelClose()}
    </div>`;
    } finally {
      this._popRenderingDevice(renderingScope);
    }
  },


  _renderTemplateElementPalette() {
    const category = String(this._templateElementPaletteCategory || "");
    if (!category) return "";
    const meta = {
      blocks: ["Prvky šablon", "Stejné bloky, ze kterých jsou složené připravené šablony"],
      text: ["Text", "Texty a popisky"], shapes: ["Tvary", "Základní geometrické prvky"], icons: ["Ikony", "Symboly Material Design"],
      codes: ["QR a čárové kódy", "Generované kódy s upravitelným obsahem"],
      charts: ["Grafy", "Vizuální průběhy, sloupce a podíly"], gauges: ["Ukazatele", "Hodnoty, kapacita a průběh"], controls: ["Signalizace", "Stavy zapnuto, vypnuto a aktivita"],
      images: ["Obrázky", "Vlastní soubor z počítače"], layers: ["Vrstvy", "Pořadí objektů na displeji"],
    };
    const [title, description] = meta[category] || meta.shapes;
    const anchorIndex = ["blocks", "text", "shapes", "icons", "codes", "charts", "gauges", "controls", "images", "layers"].indexOf(category);
    const toolPreview = (type, settings) => {
      const item = this._normalizeTemplateEditorElement({ type, ...settings });
      const style = `--element-color:${item.color};--element-fill:${item.fill};--element-stroke:${item.stroke};--element-stroke-width:${item.strokeWidth}px;--element-radius:${item.radius}px;--element-font-size:${item.fontSize}px;--element-font-weight:${item.fontWeight};--element-value:${Math.max(0, Math.min(100, item.value))}%`;
      let preview = "";
      if (item.type === "text") preview = `<b class="template-palette-text-sample">${this._escape(item.text || item.label)}</b>`;
      else if (item.type === "rect") preview = `<i class="template-palette-shape-sample is-rect"></i>`;
      else if (item.type === "circle") preview = `<i class="template-palette-shape-sample is-circle"></i>`;
      else if (item.type === "line") preview = `<i class="template-palette-line-sample"></i>`;
      // The tile is the component itself, at the proportions it will land in.
      else if (this._isTemplateComponentKind(item.type)) {
        const canvas = this._templateBlockPaletteCanvas();
        preview = this._renderTemplateComponentSvg(item, canvas.width, canvas.height);
      }
      const componentClass = this._isTemplateComponentKind(item.type) ? ` template-overlay-${item.type}` : "";
      return `<span class="template-palette-visual template-palette-preview${componentClass} variant-${this._escape(item.variant || item.type)}" data-template-palette-bitmap="${this._escape(JSON.stringify({ type, ...settings }))}" style="${style}">${preview}</span>`;
    };
    const tool = (type, icon, label, preset = {}) => {
      const settings = typeof preset === "string" ? { icon: preset } : { ...preset };
      settings.label ||= label;
      return `<button type="button" class="template-palette-item variant-${this._escape(settings.variant || type)}" draggable="true" data-template-editor-tool="${type}" data-template-editor-icon="${this._escape(settings.icon || "")}" data-template-editor-preset="${this._escape(JSON.stringify(settings))}" title="Vložit ${this._escape(label)}">${toolPreview(type, settings)}<span>${this._escape(label)}</span></button>`;
    };
    const iconNames = TEMPLATE_ICON_CHOICES;
    let content = "";
    if (category === "blocks") content = this._renderTemplateBlockPalette();
    else if (category === "text") content = [
      tool("text", "format-title", "Nadpis", { text: "Nadpis", fontSize: 28, fontWeight: "900", h: 13, variant: "heading" }),
      tool("text", "format-text", "Běžný text", { text: "Vlastní text", fontSize: 17, fontWeight: "400", variant: "body" }),
      tool("text", "numeric", "Velká hodnota", { text: "24,5 °C", fontSize: 32, fontWeight: "900", h: 16, variant: "value" }),
      tool("button", "label-outline", "Text v rámečku", { text: "Popisek", fontSize: 14, radius: 7, variant: "label" }),
      tool("text", "database-search-outline", "Proměnný text", { text: "Proměnná", fontSize: 20, fontWeight: "700", variant: "variable" }),
    ].join("");
    else if (category === "shapes") content = [
      tool("rect", "rectangle-outline", "Obdélník", { variant: "outline" }),
      tool("rect", "rectangle", "Plný blok", { fill: "#111111", stroke: "#111111", variant: "filled" }),
      tool("rect", "rectangle-rounded-outline", "Zaoblený blok", { radius: 12, variant: "rounded" }),
      tool("circle", "circle-outline", "Kruh", { variant: "circle" }),
      tool("circle", "circle", "Plný kruh", { fill: "#111111", variant: "circle-filled" }),
      tool("line", "vector-line", "Čára", { variant: "line" }),
    ].join("");
    else if (category === "icons") content = iconNames.map(([icon, label]) => tool("icon", icon, label, icon)).join("");
    else if (category === "codes") content = [
      tool("qr", "qrcode", "QR kód", { text: "https://dratek.cz", variant: "qr" }),
      tool("qr", "wifi", "QR pro Wi-Fi", { text: "WIFI:T:WPA;S:MojeWiFi;P:heslo;;", variant: "wifi" }),
      tool("qr", "link-variant", "QR odkaz", { text: "https://", variant: "url" }),
      tool("barcode", "barcode", "EAN-13", { text: "859123456789", variant: "ean13" }),
    ].join("");
    else if (category === "charts") content = [
      tool("chart", "chart-bar", "Sloupcový graf", { variant: "bars", color: "#111111" }),
      tool("chart", "chart-line-variant", "Trend", { variant: "spark", color: "#d71912" }),
    ].join("");
    else if (category === "gauges") content = [
      tool("gauge", "gauge", "Kruhový ukazatel", { variant: "ring", value: 68, color: "#d71912" }),
      tool("gauge", "gauge-low", "Půlkruhový ukazatel", { variant: "dial", value: 54, color: "#d71912" }),
      tool("slider", "progress-check", "Průběh", { value: 68, color: "#d71912" }),
    ].join("");
    else if (category === "controls") content = [
      tool("signal", "toggle-switch", "Zapnuto", { variant: "on", text: "Stav", color: "#111111" }),
      tool("signal", "toggle-switch-off-outline", "Vypnuto", { variant: "off", text: "Stav", color: "#111111" }),
      tool("signal", "alert-circle", "Výstraha", { variant: "on", text: "Výstraha", color: "#d71912" }),
    ].join("");
    else if (category === "images") {
      const assets = this._templateImageLibrary || [];
      content = `<button type="button" class="template-palette-item is-import" data-template-editor-import><ha-icon icon="mdi:image-plus"></ha-icon><span>Nahrát obrázek</span></button><input id="templateEditorImage" type="file" accept="image/*" hidden>${assets.map((asset) => `<span class="template-library-image"><button type="button" data-template-library-image="${this._escape(asset.id)}" title="Vložit ${this._escape(asset.name || "obrázek")}"><img src="${this._escape(this._paletteImageSrc(asset))}" alt=""><span>${this._escape(asset.name || "Obrázek")}</span></button><button type="button" class="template-library-image-remove" data-template-library-remove="${this._escape(asset.id)}" title="Odstranit z knihovny" aria-label="Odstranit ${this._escape(asset.name || "obrázek")} z knihovny"><ha-icon icon="mdi:close"></ha-icon></button></span>`).join("")}`;
    }
    else if (category === "layers") {
      const selected = String(this._selectedTemplateEditorElementId || "");
      content = `<div class="template-palette-layers">${(this._templateEditorElements || []).length ? [...this._templateEditorElements].reverse().map((item) => `<div class="${selected === item.id ? "is-selected" : ""}" data-template-editor-select="${this._escape(item.id)}"><ha-icon icon="mdi:${item.type === "block" ? (this._templateBlockSpec(item.blockKind)?.icon || "view-dashboard-variant-outline") : item.type === "image" ? "image-outline" : item.icon || ({ text: "format-text", rect: "rectangle-outline", circle: "circle-outline", line: "vector-line", button: "label-outline", slider: "progress-check", chart: "chart-box-outline", gauge: "gauge", signal: "toggle-switch-outline" }[item.type] || "shape-outline")}"></ha-icon><button type="button" class="template-layer-name" data-template-editor-select="${this._escape(item.id)}">${this._escape(item.label)}</button><button type="button" data-template-editor-remove="${this._escape(item.id)}" title="Odstranit"><ha-icon icon="mdi:trash-can-outline"></ha-icon></button></div>`).join("") : `<p class="template-layers-empty">Na plátně zatím nejsou žádné vlastní prvky.</p>`}</div>`;
    }
    return `<section class="card template-bottom-palette is-${category}" aria-label="Paleta ${this._escape(title)}" style="--palette-anchor:${Math.max(0, anchorIndex)}"><header><span><strong>${this._escape(title)}</strong><small>${this._escape(description)}</small></span><button type="button" data-template-palette-close title="Zavřít paletu" aria-label="Zavřít paletu"><ha-icon icon="mdi:close"></ha-icon></button></header><div class="template-palette-items ${category === "layers" ? "is-layers" : ""}" data-scroll-key="template-palette:${category}">${content}</div></section>`;
  },

  _templateEditorElement() {
    return (this._templateEditorElements || []).find((item) => item.id === this._selectedTemplateEditorElementId) || null;
  },

  _renderTemplateElementInspector() {
    const item = this._templateEditorElement();
    if (!item) {
      this._selectedTemplateEditorElementId = "";
      return "";
    }
    const number = (value, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) : fallback;
    const field = (title, prop, value, min = 0, max = 100, step = 1, suffix = "%") => `<label class="template-property-field"><span>${title}</span><div><input type="number" min="${min}" max="${max}" step="${step}" value="${Math.round(number(value) * 100) / 100}" data-template-element-prop="${prop}"><small>${suffix}</small></div></label>`;
    const textField = (title, prop, value, placeholder = "") => `<label class="template-property-wide"><span>${title}</span><input type="text" value="${this._escape(value ?? "")}" data-template-element-prop="${prop}" placeholder="${this._escape(placeholder)}"></label>`;
    const freeNumber = (title, prop, value, placeholder = "Automaticky") => `<label class="template-property-wide"><span>${title}</span><input type="number" step="any" value="${value === "" || value == null ? "" : this._escape(value)}" data-template-element-prop="${prop}" placeholder="${placeholder}"></label>`;
    const editorColors = this._activePreviewPalette() === "bw" ? [["#111111", "Černá"], ["#ffffff", "Bílá"]] : [["#111111", "Černá"], ["#d71912", "Červená"], ...(this._displaySupportsYellow() ? [["#f4c400", "Žlutá"]] : []), ...(this._extendedPaletteKey() ? [["#1a8f3c", "Zelená"], ["#1c4fa0", "Modrá"], ...(this._extendedPaletteKey() === "bwrgbyo" ? [["#f07800", "Oranžová"]] : [])] : []), ["#ffffff", "Bílá"]];
    const colors = (prop, value, allowTransparent = false, inheritTitle = "") => `<div class="template-property-colors" data-template-color-group="${prop}">${inheritTitle ? `<button type="button" class="is-inherit ${value === "" ? "is-selected" : ""}" data-template-element-color="${prop}:" title="${this._escape(inheritTitle)}"><ha-icon icon="mdi:link-variant"></ha-icon></button>` : ""}${allowTransparent ? `<button type="button" class="is-transparent ${value === "transparent" ? "is-selected" : ""}" data-template-element-color="${prop}:transparent" title="Bez barvy"><ha-icon icon="mdi:water-off-outline"></ha-icon></button>` : ""}${editorColors.map(([color, title]) => `<button type="button" style="--swatch:${color}" class="${value === color ? "is-selected" : ""}" data-template-element-color="${prop}:${color}" title="${title}"></button>`).join("")}</div>`;
    const toggles = (items) => `<div class="template-component-toggles">${items.map(([prop, label]) => `<label><input type="checkbox" data-template-element-toggle="${prop}" ${item[prop] !== false ? "checked" : ""}><span><i></i>${label}</span></label>`).join("")}</div>`;
    const intervalOptions = [["change", "Při každé změně"], ["minute", "Nejvýše 1× za minutu"], ["hour", "Nejvýše 1× za hodinu"], ["day", "Nejvýše 1× denně"], ["week", "Nejvýše 1× týdně"]];
    const resetOptions = [["never", "Nemazat automaticky"], ["hour", "Vymazat po hodině"], ["day", "Vymazat po dni"], ["week", "Vymazat po týdnu"]];
    const select = (title, prop, value, options) => `<label class="template-property-wide"><span>${title}</span><select data-template-element-prop="${prop}">${options.map(([key, label]) => `<option value="${key}" ${value === key ? "selected" : ""}>${label}</option>`).join("")}</select></label>`;
    const entity = item.entityId ? this._hass?.states?.[item.entityId] : null;
    const entityValue = this._templateElementEntityRaw?.(item);
    const propertyTab = (title, content, open = false, extraClass = "") => `<details class="template-property-section ${extraClass}" ${open ? "open" : ""}><summary><span>${title}</span><ha-icon icon="mdi:chevron-down"></ha-icon></summary><div class="template-property-section-body">${content}</div></details>`;
    const entityBinding = ["text", "chart", "gauge", "signal", "slider"].includes(item.type) ? propertyTab("Home Assistant", `<label class="template-property-wide"><span>Entita nebo pomocník</span><ha-selector data-template-element-entity-picker="${this._escape(item.id)}"></ha-selector></label><label class="template-property-wide"><span>Entity ID</span><input type="text" value="${this._escape(item.entityId || "")}" data-template-element-entity-id placeholder="sensor.teplota"></label><label class="template-property-wide"><span>Atribut (volitelné)</span><input type="text" value="${this._escape(item.entityAttribute || "")}" data-template-element-prop="entityAttribute" placeholder="Například prices"></label>${item.entityId ? `<div class="template-entity-current"><ha-icon icon="mdi:home-assistant"></ha-icon><span><strong>${this._escape(entity?.attributes?.friendly_name || item.entityId)}</strong><small>${this._escape(entityValue === undefined ? "Entita nemá hodnotu" : String(entityValue))}</small></span></div>` : `<p class="template-entity-help">Bez vybrané entity se používá ručně nastavená hodnota.</p>`}`, true, "template-ha-binding") : "";
    const textTypes = ["text", "button", "signal"];
    const shapeTypes = ["rect", "circle", "button", "signal"];
    return `<div class="template-element-inspector">
      <div class="template-editor-panel-heading"><ha-icon icon="mdi:tune-vertical-variant"></ha-icon><span><strong>Vlastnosti prvku</strong><small>${this._escape(item.label)}</small></span></div>
      <div class="template-inspector-actions"><button type="button" data-template-element-duplicate><ha-icon icon="mdi:content-duplicate"></ha-icon>Duplikovat</button><button type="button" class="is-danger" data-template-element-delete><ha-icon icon="mdi:trash-can-outline"></ha-icon>Smazat</button></div>
      ${propertyTab("Umístění, velikost a barva", `<div class="template-property-row">${field("X", "x", item.x, 0, 100, .1, "%")}${field("Y", "y", item.y, 0, 100, .1, "%")}</div><div class="template-property-row">${field("Šířka", "w", item.w, 2, 100, .1, "%")}${field("Výška", "h", item.h, 2, 100, .1, "%")}</div>${field("Natočení", "rotation", item.rotation, -180, 180, 1, "°")}${item.type === "block" ? "" : `<label class="template-property-wide"><span>Barva podkladu</span>${colors("fill", item.fill, true)}</label>`}`, true)}
      ${item.type === "block" ? this._renderTemplateBlockInspector(item) : ""}
      ${this._isTemplateComponentKind(item.type) ? propertyTab("Barvy jednotlivých částí", `${this._templateComponentParts(item.type).map(([prop, title, inherits]) => `<label class="template-property-wide"><span>${this._escape(title)}</span>${colors(prop, item[prop] || "", true, inherits ? "Podle hlavní barvy" : "")}</label>`).join("")}<p class="template-entity-help">${this._displaySupportsYellow() ? "Displej tiskne jen černou, bílou, červenou a žlutou - jiné odstíny na něm neexistují." : "Displej tiskne jen černou, bílou a červenou - jiné odstíny na něm neexistují."}</p>`, true) : ""}
      ${["qr", "barcode"].includes(item.type) ? propertyTab(item.type === "qr" ? "Obsah QR kódu" : "Data EAN-13", `<label class="template-property-wide"><span>${item.type === "qr" ? "Text, URL nebo Wi-Fi konfigurace" : "12 nebo 13 číslic"}</span><input type="text" value="${this._escape(item.text || "")}" data-template-element-prop="text"></label><p class="template-entity-help">Kód se po změně automaticky znovu vygeneruje.</p>`, true) : ""}
      ${textTypes.includes(item.type) ? `${propertyTab("Text a typografie", `
        <label class="template-property-wide"><span>Obsah</span>${item.type === "text"
          // A textarea, so Enter makes a second line instead of doing nothing.
          // Only the free text element gets one: a button caption is a single
          // centred run, and a signal label is composed into "Stav  ON" before
          // it is drawn, so a newline in either would be dropped further down.
          ? `<textarea rows="2" data-template-element-prop="text" data-template-element-multiline>${this._escape(item.text || "")}</textarea>`
          : `<input type="text" value="${this._escape(item.text || "")}" data-template-element-prop="text">`}</label>
        ${item.type === "text" ? `<p class="template-entity-help">Enter vloží nový řádek. Text se na displeji vysází na tolik řádků, kolik jich napíšete.</p>` : ""}
        <div class="template-property-row">${field("Velikost", "fontSize", item.fontSize, 6, 72, 1, "px")}${select("Řez", "fontWeight", String(item.fontWeight), [["400", "Normální"], ["700", "Tučný"], ["900", "Extra tučný"]])}</div>
        <label class="template-property-wide"><span>Zarovnání</span><div class="template-align-buttons">${[["left", "format-align-left"], ["center", "format-align-center"], ["right", "format-align-right"]].map(([value, icon]) => `<button type="button" class="${item.textAlign === value ? "is-selected" : ""}" data-template-element-align="${value}"><ha-icon icon="mdi:${icon}"></ha-icon></button>`).join("")}</div></label>
        <label class="template-property-wide"><span>Barva textu</span>${colors("color", item.color)}</label>
      `, true)}` : ""}
      ${["icon", "signal"].includes(item.type) ? propertyTab("Ikona", `<label class="template-property-wide"><span>Název MDI ikony</span><input type="text" value="${this._escape(item.icon || "star")}" data-template-element-prop="icon"></label><label class="template-property-wide"><span>Barva</span>${colors("color", item.color)}</label>`, true) : ""}
      ${shapeTypes.includes(item.type) && item.type !== "signal" ? propertyTab("Vzhled", `<label class="template-property-wide"><span>Výplň</span>${colors("fill", item.fill, true)}</label><label class="template-property-wide"><span>Rámeček</span>${colors("stroke", item.stroke)}</label>${field("Tloušťka rámečku", "strokeWidth", item.strokeWidth, 0, 12, 1, "px")}`, true) : ""}
      ${item.type === "signal" ? propertyTab("Stav", `${textField("Popisek", "text", item.text || "", "Stav")}<label class="template-property-wide"><span>Barva</span>${colors("color", item.color)}</label>`, true) : ""}
      ${item.type === "slider" ? propertyTab("Průběh a hodnota", `${textField("Popisek", "text", item.text || "", "Průběh")}${field("Hodnota", "value", item.value, 0, 100, 1, "%")}${textField("Jednotka", "unit", item.unit || "%", "%")}<label class="template-property-wide"><span>Barva</span>${colors("color", item.color)}</label>`, true) : ""}
      ${item.type === "chart" ? propertyTab("Graf", `${select("Typ grafu", "variant", item.variant, [["bars", "Sloupcový"], ["spark", "Trend"]])}${textField("Nadpis", "chartTitle", item.chartTitle || "", "Např. Teplota")}<label class="template-property-wide"><span>Barva</span>${colors("color", item.color)}</label>`, true) : ""}
      ${item.type === "gauge" ? propertyTab("Ukazatel", `${select("Typ ukazatele", "variant", item.variant, [["ring", "Kruh"], ["dial", "Půlkruh"]])}${textField("Popisek", "text", item.text || "", "Hodnota")}${textField("Jednotka", "unit", item.unit || "%", "%")}${field("Hodnota", "value", item.value, 0, 100, 1, "%")}<label class="template-property-wide"><span>Barva</span>${colors("color", item.color)}</label>`, true) : ""}
      ${entityBinding}
      ${item.type === "chart" ? propertyTab("Data grafu", `<label class="template-property-wide"><span>Vlastní hodnoty oddělené čárkou</span><textarea rows="3" data-template-chart-values placeholder="18, 24, 21, 32">${this._escape((item.historyValues || []).join(", "))}</textarea></label>${field("Počet posledních hodnot", "historyLimit", item.historyLimit, 2, 20, 1, "")} ${select("Interval ukládání hodnot", "sampleInterval", item.sampleInterval, intervalOptions)}<button type="button" class="template-history-clear" data-template-element-history-clear><ha-icon icon="mdi:delete-sweep-outline"></ha-icon>Vymazat uložené hodnoty</button><small class="template-history-count">Uloženo ${(item.historyValues || []).length} z ${item.historyLimit} hodnot</small>`, true) : ""}
      ${item.type === "chart" && item.variant === "spark" ? propertyTab("Popisky", toggles([["showLabel", "Popisek"]])) : ""}
      ${item.type === "gauge" ? propertyTab("Popisky", toggles([["showValue", "Hodnota"], ["showLabel", "Popisek"]])) : ""}
      ${item.type === "signal" ? propertyTab("Popisky", toggles([["showLabel", "Popisek"], ["showState", "Stav"]])) : ""}
      ${item.type === "slider" ? propertyTab("Popisky", toggles([["showValue", "Hodnota"], ["showLabel", "Popisek"]])) : ""}
      ${propertyTab("Pořadí vrstev", `<div class="template-layer-order"><button type="button" data-template-element-order="back"><ha-icon icon="mdi:arrange-send-backward"></ha-icon>Dozadu</button><button type="button" data-template-element-order="front"><ha-icon icon="mdi:arrange-bring-forward"></ha-icon>Dopředu</button></div><p class="template-entity-help">Polohu, velikost a orientaci upravíte v úzkém panelu nad náhledem displeje.</p>`)}
      <button type="button" class="template-inspector-close" data-template-element-deselect><ha-icon icon="mdi:arrow-left"></ha-icon>Zpět k nastavení šablony</button>
    </div>`;
  },

  _renderTemplatePartInspector(activeTemplate) {
    const key = String(this._selectedTemplatePart || "");
    const adjustment = this._templateElementAdjustments?.[key];
    if (!key || !adjustment) return "";
    const partNumber = Number(key.split(":").at(-1)) + 1;
    const field = (label, prop, value, min, max, suffix = "") => `<label class="template-property-field"><span>${label}</span><div><input type="number" min="${min}" max="${max}" step="1" value="${Math.round(Number(value || 0))}" data-template-part-prop="${prop}"><small>${suffix}</small></div></label>`;
    const selectedColor = adjustment.color || "black";
    return `<div class="template-element-inspector template-built-in-inspector">
      <div class="template-editor-panel-heading"><ha-icon icon="mdi:vector-selection"></ha-icon><span><strong>Vlastnosti prvku šablony</strong><small>${this._escape(activeTemplate?.title || "Šablona")} · prvek ${partNumber}</small></span></div>
      <div class="template-inspector-actions"><button type="button" data-template-element-duplicate><ha-icon icon="mdi:content-duplicate"></ha-icon>Duplikovat</button><button type="button" class="is-danger" data-template-element-delete><ha-icon icon="mdi:trash-can-outline"></ha-icon>Skrýt</button></div>
      <details class="template-property-section" open><summary><span>Poloha a transformace</span><ha-icon icon="mdi:chevron-down"></ha-icon></summary><div class="template-property-section-body">
        <div class="template-property-row">${field("Posun X", "x", adjustment.x, -1000, 1000, "px")}${field("Posun Y", "y", adjustment.y, -1000, 1000, "px")}</div>
        <div class="template-property-row">${field("Velikost", "scale", Number(adjustment.scale ?? 1) * 100, 20, 300, "%")}${field("Otočení", "rotation", adjustment.rotation, -180, 180, "°")}</div>
        <button type="button" class="template-history-clear" data-template-part-reset="${this._escape(key)}"><ha-icon icon="mdi:restore"></ha-icon>Obnovit původní stav</button>
      </div></details>
      <details class="template-property-section" open><summary><span>Vzhled a viditelnost</span><ha-icon icon="mdi:chevron-down"></ha-icon></summary><div class="template-property-section-body">
        <label class="template-property-wide"><span>Barva prvku</span><div class="template-property-colors"><button type="button" style="--swatch:#111111" class="${selectedColor === "black" ? "is-selected" : ""}" data-template-part-color="black" title="Černá"></button><button type="button" style="--swatch:#d71912" class="${selectedColor === "red" ? "is-selected" : ""}" data-template-part-color="red" title="Červená"></button>${this._displaySupportsYellow() ? `<button type="button" style="--swatch:#f4c400" class="${selectedColor === "yellow" ? "is-selected" : ""}" data-template-part-color="yellow" title="Žlutá"></button>` : ""}<button type="button" style="--swatch:#ffffff" class="${selectedColor === "white" ? "is-selected" : ""}" data-template-part-color="white" title="Bílá"></button></div></label>
        <div class="template-component-toggles"><label><input type="checkbox" data-template-part-toggle="hidden" ${adjustment.hidden ? "" : "checked"}><span><i></i>Viditelný</span></label><label><input type="checkbox" data-template-part-toggle="locked" ${adjustment.locked ? "checked" : ""}><span><i></i>Zamknutý</span></label></div>
      </div></details>
      <details class="template-property-section"><summary><span>Pořadí vrstev</span><ha-icon icon="mdi:chevron-down"></ha-icon></summary><div class="template-property-section-body"><div class="template-layer-order"><button type="button" data-template-element-order="back"><ha-icon icon="mdi:arrange-send-backward"></ha-icon>Dozadu</button><button type="button" data-template-element-order="front"><ha-icon icon="mdi:arrange-bring-forward"></ha-icon>Dopředu</button></div></div></details>
      <button type="button" class="template-inspector-close" data-template-part-deselect><ha-icon icon="mdi:arrow-left"></ha-icon>Zrušit výběr</button>
    </div>`;
  },

  _applyTemplatePartAdjustment(element, surface, adjustment) {
    const x = Number(adjustment.x || 0);
    const y = Number(adjustment.y || 0);
    const scale = Math.max(.2, Math.min(3, Number(adjustment.scale ?? 1)));
    const rotation = Number(adjustment.rotation || 0);
    if (typeof element.setAttribute === "function") {
      element.setAttribute("transform", `translate(${x}, ${y}) rotate(${rotation}) scale(${scale})`);
    }
    element.style.transform = `translate(${x}px, ${y}px) rotate(${rotation}deg) scale(${scale})`;
    element.style.transformOrigin = "center";
    element.style.display = adjustment.hidden ? "none" : "";
    element.style.pointerEvents = adjustment.locked ? "none" : "";
    element.style.position = "relative";
    element.style.zIndex = String(Number(adjustment.order || 0));
    element.classList.toggle("is-locked", !!adjustment.locked);
    const color = { black: "#111111", red: "#d71912", yellow: this._displaySupportsYellow() ? "#f4c400" : "#d71912", green: this._extendedPaletteKey() ? "#1a8f3c" : "#111111", blue: this._extendedPaletteKey() ? "#1c4fa0" : "#111111", white: "#ffffff" }[adjustment.color];
    if (color) {
      element.style.color = color;
      [element, ...element.querySelectorAll("path,rect,circle,ellipse,line,polyline,polygon,text")].forEach((node) => {
        const fill = node.getAttribute?.("fill");
        const stroke = node.getAttribute?.("stroke");
        if (fill && fill !== "none" && !["#fff", "#ffffff", "white"].includes(fill.toLowerCase())) node.style.fill = color;
        if (stroke && stroke !== "none" && !["#fff", "#ffffff", "white"].includes(stroke.toLowerCase())) node.style.stroke = color;
      });
    }
  },

  _bindTemplatePartEditor() {
    if (this._activeTab !== "display-settings" || this._displaySettingsView !== "designer") return;
    this._templateElementAdjustments ||= {};
    this.shadowRoot.querySelectorAll(".display-template-editor-stage .display-template-surface").forEach((surface) => {
      const templateId = surface.dataset.previewTemplate || "";
      const slot = surface.dataset.templateCanvasSlot || "primary";
      const templateRoot = surface.querySelector(".tpl") || surface.querySelector(".template-responsive-preview-body") || surface.querySelector("svg.template-responsive-preview");
      if (!templateRoot) return;
      const parts = [...templateRoot.children].filter((child) => child.tagName !== "rect" || child.getAttribute("fill") !== "#ffffff");
      parts.forEach((element, index) => {
        const key = `${slot}:${templateId}:${index}`;
        const adjustment = this._templateElementAdjustments[key] || { x: 0, y: 0, scale: 1, rotation: 0 };
        this._templateElementAdjustments[key] = adjustment;
        const nativeBounds = element.getBBox?.();
        const visualBounds = element.getBoundingClientRect?.();
        adjustment.baseX ??= Number(nativeBounds?.x || 0);
        adjustment.baseY ??= Number(nativeBounds?.y || 0);
        adjustment.baseWidth ||= Number(nativeBounds?.width || visualBounds?.width || 1);
        adjustment.baseHeight ||= Number(nativeBounds?.height || visualBounds?.height || 1);
        element.dataset.templateEditablePart = key;
        element.classList.add("template-editable-part");
        element.classList.toggle("is-selected", this._selectedTemplatePart === key);
        this._applyTemplatePartAdjustment(element, surface, adjustment);
        element.addEventListener("pointerdown", (event) => {
          if (event.button !== 0 || adjustment.locked) return;
          event.preventDefault();
          event.stopPropagation();
          this._selectedTemplatePart = key;
          this._selectedTemplateEditorElementId = "";
          this.shadowRoot.querySelectorAll(".template-editable-part.is-selected").forEach((item) => item.classList.remove("is-selected"));
          element.classList.add("is-selected");

          const svg = surface.querySelector("svg.template-responsive-preview") || surface.querySelector("svg");
          const bounds = (svg || surface).getBoundingClientRect();
          const viewBox = svg?.viewBox?.baseVal;
          const nativeWidth = viewBox?.width || Number(svg?.getAttribute("width")) || bounds.width || 1;
          const nativeHeight = viewBox?.height || Number(svg?.getAttribute("height")) || bounds.height || 1;
          const ctm = svg?.getScreenCTM?.();
          const scaleX = ctm?.a ? (1 / ctm.a) : (bounds.width > 0 ? (nativeWidth / bounds.width) : 1);
          const scaleY = ctm?.d ? (1 / ctm.d) : (bounds.height > 0 ? (nativeHeight / bounds.height) : 1);

          this._templatePartDrag = {
            key,
            pointerId: event.pointerId,
            startX: event.clientX,
            startY: event.clientY,
            originX: Number(adjustment.x || 0),
            originY: Number(adjustment.y || 0),
            scaleX,
            scaleY,
            historyPushed: false,
          };
          element.setPointerCapture?.(event.pointerId);
        });
        element.addEventListener("pointermove", (event) => {
          const drag = this._templatePartDrag;
          if (!drag || drag.key !== key || drag.pointerId !== event.pointerId) return;
          if (!drag.historyPushed) {
            this._pushTemplateHistory();
            drag.historyPushed = true;
          }
          const dxScreen = event.clientX - drag.startX;
          const dyScreen = event.clientY - drag.startY;
          adjustment.x = drag.originX + (dxScreen * drag.scaleX);
          adjustment.y = drag.originY + (dyScreen * drag.scaleY);
          this._applyTemplatePartAdjustment(element, surface, adjustment);
        });
        const finish = (event) => {
          const drag = this._templatePartDrag;
          if (!drag || drag.key !== key || drag.pointerId !== event.pointerId) return;
          this._templatePartDrag = null;
          element.releasePointerCapture?.(event.pointerId);
          this._templateSaveResult = null;
          this._render();
          this._paint();
        };
        element.addEventListener("pointerup", finish);
        element.addEventListener("pointercancel", finish);
      });
    });
  },

  _normalizeTemplateEditorElement(source = {}) {
    const type = String(source.type || "rect");
    const defaults = {
      text: { w: 42, h: 10, text: "Vlastní text", fontSize: 18, fill: "transparent", fontFamily: "DRATEK eInk Sans", fontStyle: "normal", textDecoration: "none", textOutlineWidth: 0, textOutlineColor: "#ffffff", textBorderWidth: 0, textBorderColor: "#111111", overlayOpacity: 100 },
      rect: { w: 36, h: 22, fill: "transparent" }, circle: { w: 25, h: 25, fill: "transparent" },
      line: { w: 42, h: 4, fill: "#111111" }, icon: { w: 18, h: 18, icon: "star", fill: "transparent" },
      qr: { w: 30, h: 30, text: "https://dratek.cz", fill: "#ffffff", color: "#111111", strokeWidth: 0 },
      barcode: { w: 52, h: 24, text: "859123456789", fill: "#ffffff", color: "#111111", strokeWidth: 0 },
      image: { w: 34, h: 28, fill: "transparent" }, button: { w: 42, h: 14, text: "Popisek", fontSize: 15, fill: "#ffffff", radius: 6 },
      slider: { w: 48, h: 15, value: 60, unit: "%", fill: "#ffffff", radius: 0, strokeWidth: 2, entityId: "", entityAttribute: "", showValue: true, showPercent: true, showScale: true, showTrack: true },
      chart: { w: 52, h: 32, value: 68, fill: "#ffffff", radius: 0, strokeWidth: 2, entityId: "", entityAttribute: "", chartTitle: "Vývoj hodnoty", unit: "%", chartMin: "", chartMax: "", barColor: "#d71912", historyLimit: 10, sampleInterval: "change", resetInterval: "never", historyValues: [], historyUpdatedAt: 0, historyResetAt: 0, showValue: true, showPercent: false, showLabel: true, showGrid: true, showPoints: true, showFill: true, showTrack: true },
      gauge: { w: 26, h: 34, value: 72, text: "Hodnota", unit: "%", fill: "#ffffff", radius: 0, strokeWidth: 2, entityId: "", entityAttribute: "", variant: "ring", showValue: true, showPercent: true, showLabel: true, showTrack: true },
      signal: { w: 40, h: 14, value: 100, text: "Aktivní", icon: "check-circle", fontSize: 9, fill: "#ffffff", radius: 6, strokeWidth: 2, entityId: "", entityAttribute: "", variant: "active", showIcon: true, showLabel: true, showState: true },
      // A template block carries its own spec in `block` and paints itself
      // through _renderTemplateBlock, so the overlay wrapper must add nothing:
      // a fill or a border here would frame every block with a box no prepared
      // template has.
      block: { w: 70, h: 20, fill: "transparent", stroke: "transparent", strokeWidth: 0, radius: 0, blockKind: "text" },
      widget: { w: 30, h: 30, fill: "transparent", stroke: "transparent", strokeWidth: 0, radius: 0, widget: "", props: {}, bindings: {} },
    }[type] || { w: 30, h: 20, fill: "transparent" };
    const legacy = source.w === undefined || source.h === undefined;
    const w = Math.max(2, Math.min(100, Number(source.w ?? defaults.w)));
    const h = Math.max(2, Math.min(100, Number(source.h ?? defaults.h)));
    const sourceX = Number(source.x ?? 50);
    const sourceY = Number(source.y ?? 50);
    const paletteColor = (value, fallback, transparent = false) => {
      const normalized = String(value ?? fallback).toLowerCase();
      if (transparent && normalized === "transparent") return "transparent";
      if (["#fff", "#ffffff", "white"].includes(normalized)) return "#ffffff";
      if (this._activePreviewPalette?.() === "bw") return "#111111";
      if (["#e31b1b", "#d71912", "#f00", "#ff0000", "red"].includes(normalized)) return "#d71912";
      if (["#f4c400", "#ffd400", "#ffff00", "yellow"].includes(normalized)) return this._displaySupportsYellow() ? "#f4c400" : "#d71912";
      if (this._extendedPaletteKey()) {
        if (["#1a8f3c", "green"].includes(normalized)) return "#1a8f3c";
        if (["#1c4fa0", "blue"].includes(normalized)) return "#1c4fa0";
        if (["#f07800", "orange"].includes(normalized) && this._extendedPaletteKey() === "bwrgbyo") return "#f07800";
      }
      return "#111111";
    };
    // Part colours are stored empty when untouched, which is what "inherit
    // from the main colour" means. Running them through paletteColor instead
    // would turn every unset part black and repaint every template already
    // saved.
    const partColor = (value) => {
      const normalized = String(value ?? "").trim().toLowerCase();
      return ["#111111", "#d71912", "#f4c400", "#ffffff", "#1a8f3c", "#1c4fa0", "#f07800", "transparent"].includes(normalized) ? normalized : "";
    };
    // A textarea hands back \r\n on Windows, and the same string is what
    // render.py splits on \n alone. Normalising once, here, is what keeps a
    // two-line element two lines on the panel and on the display alike. Left
    // untouched when the kind has no text at all, so a rect does not gain the
    // key it never had.
    const storedText = source.text ?? defaults.text;
    return {
      ...defaults, ...source, type, w, h,
      ...(storedText === undefined ? {} : { text: this._templateTextLines(storedText).join("\n") }),
      gridColor: partColor(source.gridColor), labelColor: partColor(source.labelColor),
      valueColor: partColor(source.valueColor), pointColor: partColor(source.pointColor),
      trackColor: partColor(source.trackColor),
      x: Math.max(0, Math.min(100 - w, legacy ? sourceX - w / 2 : sourceX)),
      y: Math.max(0, Math.min(100 - h, legacy ? sourceY - h / 2 : sourceY)),
      rotation: Number(source.rotation || 0), color: paletteColor(source.color, "#111111"), fill: paletteColor(source.fill, defaults.fill ?? "transparent", true),
      stroke: paletteColor(source.stroke, "#111111"), strokeWidth: Number(source.strokeWidth ?? 3), radius: Number(source.radius ?? defaults.radius ?? 0),
      fontSize: Number(source.fontSize ?? defaults.fontSize ?? 16), fontWeight: String(source.fontWeight || "700"), fontFamily: ["DRATEK eInk Sans", "Arial", "Georgia", "Courier New"].includes(source.fontFamily) ? source.fontFamily : (defaults.fontFamily || "DRATEK eInk Sans"), fontStyle: source.fontStyle === "italic" ? "italic" : "normal", textDecoration: ["underline", "line-through"].includes(source.textDecoration) ? source.textDecoration : "none", textAlign: source.textAlign || "center",
      textOutlineWidth: Math.max(0, Math.min(6, Number(source.textOutlineWidth ?? defaults.textOutlineWidth ?? 0))), textOutlineColor: paletteColor(source.textOutlineColor, defaults.textOutlineColor || "#ffffff"), textBorderWidth: Math.max(0, Math.min(12, Number(source.textBorderWidth ?? defaults.textBorderWidth ?? 0))), textBorderColor: paletteColor(source.textBorderColor, defaults.textBorderColor || "#111111"), overlayOpacity: Math.max(0, Math.min(100, Number(source.overlayOpacity ?? defaults.overlayOpacity ?? 100))),
      value: Number(source.value ?? defaults.value ?? 50), historyLimit: Math.max(1, Math.min(20, Number(source.historyLimit ?? defaults.historyLimit ?? 10))),
    };
  },

  _templateHistorySnapshot() {
    return {
      elements: structuredClone(this._templateEditorElements || []),
      adjustments: structuredClone(this._templateElementAdjustments || {}),
      selectedElementId: String(this._selectedTemplateEditorElementId || ""),
      selectedPart: String(this._selectedTemplatePart || ""),
      multi: [...(this._e3Multi || [])],
      variantView: this._variantView || null,
      variantBase: this._variantView ? structuredClone(this._variantBase) : null,
      variants: structuredClone(this._templateVariants || {}),
      // Zdroje dat a nastavení šablony (undo je vrací stejně jako prvky).
      bindings: structuredClone(this._displayTemplateBindings || {}),
      options: structuredClone(this._displayTemplateOptions || {}),
      config: structuredClone(this._displayTemplateConfig || {}),
    };
  },

  _pushTemplateHistory() {
    this._templateUndoStack ||= [];
    this._templateRedoStack ||= [];
    const snapshot = this._templateHistorySnapshot();
    const last = this._templateUndoStack.at(-1);
    if (last && JSON.stringify(last) === JSON.stringify(snapshot)) return;
    this._templateUndoStack.push(snapshot);
    if (this._templateUndoStack.length > (this._templateHistoryLimit || 60)) this._templateUndoStack.shift();
    this._templateRedoStack = [];
  },

  _restoreTemplateHistory(snapshot) {
    if (!snapshot) return;
    this._templateEditorElements = structuredClone(snapshot.elements || []);
    this._templateElementAdjustments = structuredClone(snapshot.adjustments || {});
    this._variantView = snapshot.variantView || null;
    this._variantBase = snapshot.variantView ? structuredClone(snapshot.variantBase) : null;
    this._templateVariants = structuredClone(snapshot.variants || {});
    if (snapshot.bindings) this._displayTemplateBindings = structuredClone(snapshot.bindings);
    if (snapshot.options) this._displayTemplateOptions = structuredClone(snapshot.options);
    if (snapshot.config) this._displayTemplateConfig = structuredClone(snapshot.config);
    this._selectedTemplateEditorElementId = String(snapshot.selectedElementId || "");
    this._selectedTemplatePart = String(snapshot.selectedPart || "");
    this._e3Multi = Array.isArray(snapshot.multi) ? [...snapshot.multi] : [];
    this._templateOverlayDrag = null;
    this._templatePropertyHistoryKey = "";
    this._templateSaveResult = null;
    this._render();
    this._paint();
  },

  _undoTemplateHistory() {
    if (!this._templateUndoStack?.length) return;
    this._templateRedoStack ||= [];
    this._templateRedoStack.push(this._templateHistorySnapshot());
    this._restoreTemplateHistory(this._templateUndoStack.pop());
  },

  _redoTemplateHistory() {
    if (!this._templateRedoStack?.length) return;
    this._templateUndoStack ||= [];
    this._templateUndoStack.push(this._templateHistorySnapshot());
    this._restoreTemplateHistory(this._templateRedoStack.pop());
  },

  _deleteSelectedTemplateElement() {
    const id = String(this._selectedTemplateEditorElementId || "");
    if (!id || !(this._templateEditorElements || []).some((item) => item.id === id)) return;
    this._pushTemplateHistory();
    this._templateEditorElements = this._templateEditorElements.filter((item) => item.id !== id);
    this._selectedTemplateEditorElementId = "";
    this._templateSaveResult = null;
    this._render();
    this._paint();
  },

  _addTemplateEditorElement(type, icon = "", position = null, preset = {}) {
    const settings = preset && typeof preset === "object" && !Array.isArray(preset) ? preset : {};
    const labels = { text: "Vlastní text", rect: "Obdélník", circle: "Kruh", line: "Čára", icon: "Ikona", qr: "QR kód", barcode: "EAN-13", button: "Text v rámečku", slider: "Stupnice", chart: "Graf", gauge: "Ukazatel", signal: "Signalizace", block: "Prvek šablony" };
    this._templateEditorElements ||= [];
    this._pushTemplateHistory();
    const item = this._normalizeTemplateEditorElement({
      ...settings,
      id: `template-element-${Date.now()}-${this._templateEditorElements.length}`,
      type, icon: settings.icon || icon || undefined, label: settings.label || (type === "icon" ? `Ikona ${icon || "star"}` : labels[type] || "Prvek"),
      x: position?.x, y: position?.y,
    });
    // Circular primitives start with an exact visual selection. Users can still
    // resize width and height independently afterwards.
    if (["icon", "circle", "qr"].includes(type) || (type === "chart" && item.variant === "donut") || (type === "gauge" && ["ring", "semicircle"].includes(item.variant))) this._fitTemplateElementVisualAspect(item, 1);
    // A block whose drawing is a circle (the ring gauge, a lone icon) is only
    // round if its box is - every other block wants the width the palette
    // proposed for it.
    if (type === "block" && this._templateBlockSpec?.(item.blockKind)?.square) this._fitTemplateElementVisualAspect(item, 1);
    item.x = Math.max(0, Math.min(100 - item.w, Number(position?.x ?? 50) - item.w / 2));
    item.y = Math.max(0, Math.min(100 - item.h, Number(position?.y ?? 50) - item.h / 2));
    if (type === "widget" && !position && this._widgetFreeSpot) Object.assign(item, this._widgetFreeSpot(item));
    this._templateEditorElements.push(item);
    this._selectedTemplateEditorElementId = item.id;
    this._selectedTemplatePart = "";
    this._templateSaveResult = null;
    this._render();
    this._paint();
  },

  _ditherImportedTemplateImageData(pixels, width, height, paletteKey = "") {
    const supportsYellow = paletteKey === "bwry" || paletteKey === "bwrgby" || paletteKey === "bwrgbyo"
      || (paletteKey !== "bwr" && this._displaySupportsYellow?.(this._device?.() ?? null) === true);
    // Keep the natural v0.1.292 colour mapping: choose the physically nearest
    // ink in plain RGB space, then distribute only the quantization error.
    // The only change is that each hardware family gets its own real palette.
    const extendedKey = paletteKey === "bwrgby" || paletteKey === "bwrgbyo" ? paletteKey : "";
    const palette = extendedKey
      ? [INKS.white, INKS.black, INKS.red, INKS.yellow, ...PALETTES[extendedKey].slice(4).map((name) => INKS[name])].map((ink) => ink.master)
      : supportsYellow
        ? [[255, 255, 255], [0, 0, 0], [220, 20, 12], [244, 196, 0]]
        : [[255, 255, 255], [0, 0, 0], [220, 20, 12]];
    const original = new Uint8ClampedArray(pixels.data);
    const work = new Float32Array(pixels.data.length);
    // Recover depth before reducing the photograph to physical inks. A small
    // local-contrast pass separates feather/face/branch midtones that would
    // otherwise collapse into one bright dither pattern. The summed-area table
    // keeps this linear even on a 400x300 panel.
    const luminance = new Float32Array(width * height);
    const integral = new Float32Array((width + 1) * (height + 1));
    for (let y = 0; y < height; y += 1) {
      let rowSum = 0;
      for (let x = 0; x < width; x += 1) {
        const pixel = y * width + x;
        const offset = pixel * 4;
        const value = (0.2126 * original[offset]
          + 0.7152 * original[offset + 1]
          + 0.0722 * original[offset + 2]) / 255;
        luminance[pixel] = value;
        rowSum += value;
        integral[(y + 1) * (width + 1) + x + 1] = integral[y * (width + 1) + x + 1] + rowSum;
      }
    }
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const pixel = y * width + x;
        const offset = pixel * 4;
        const left = Math.max(0, x - 2);
        const right = Math.min(width - 1, x + 2);
        const top = Math.max(0, y - 2);
        const bottom = Math.min(height - 1, y + 2);
        const stride = width + 1;
        const localSum = integral[(bottom + 1) * stride + right + 1]
          - integral[top * stride + right + 1]
          - integral[(bottom + 1) * stride + left]
          + integral[top * stride + left];
        const localAverage = localSum / ((right - left + 1) * (bottom - top + 1));
        const sourceLuminance = luminance[pixel];
        const localContrast = (sourceLuminance - localAverage) * 0.55;
        const shapedLuminance = Math.max(0, Math.min(1,
          0.42 + (sourceLuminance - 0.42) * 1.10 - 0.015 + localContrast));
        for (let channel = 0; channel < 3; channel += 1) {
          const chroma = original[offset + channel] - sourceLuminance * 255;
          work[offset + channel] = Math.max(0, Math.min(255, shapedLuminance * 255 + chroma * 0.96));
        }
        work[offset + 3] = original[offset + 3];
      }
    }
    // All physical inks participate at every pixel. This is intentional:
    // Floyd-Steinberg error diffusion uses sparse red/black/white dots to
    // reproduce hue, brightness, shadows and highlights as an optical mixture.
    const chooseInk = (source) => palette.reduce((best, color) => {
        const distance = (source[0] - color[0]) ** 2
          + (source[1] - color[1]) ** 2
          + (source[2] - color[2]) ** 2;
        return distance < best.distance ? { color, distance } : best;
      }, { color: palette[0], distance: Number.POSITIVE_INFINITY }).color;
    // A regular 8x8 threshold pattern adds a controlled amount of red ink to
    // saturated BWR colours (especially greens/blues). At normal viewing
    // distance those sparse red dots optically mix with black and white. The
    // density is deliberately derived from the untouched source pixel, so the
    // Floyd error feedback cannot turn the complete picture solid red.
    const opticalThreshold = [
      0, 48, 12, 60, 3, 51, 15, 63,
      32, 16, 44, 28, 35, 19, 47, 31,
      8, 56, 4, 52, 11, 59, 7, 55,
      40, 24, 36, 20, 43, 27, 39, 23,
      2, 50, 14, 62, 1, 49, 13, 61,
      34, 18, 46, 30, 33, 17, 45, 29,
      10, 58, 6, 54, 9, 57, 5, 53,
      42, 26, 38, 22, 41, 25, 37, 21,
    ];
    const redInk = palette[2];
    const addError = (x, y, error, weight) => {
      if (x < 0 || x >= width || y < 0 || y >= height) return;
      const offset = (y * width + x) * 4;
      for (let channel = 0; channel < 3; channel += 1) work[offset + channel] += error[channel] * weight;
    };
    for (let y = 0; y < height; y += 1) {
      const reverse = y % 2 === 1;
      for (let step = 0; step < width; step += 1) {
        const x = reverse ? width - 1 - step : step;
        const offset = (y * width + x) * 4;
        if (work[offset + 3] < 40) {
          [work[offset], work[offset + 1], work[offset + 2], work[offset + 3]] = [255, 255, 255, 255];
          continue;
        }
        const source = [work[offset], work[offset + 1], work[offset + 2]];
        let chosen = chooseInk(source);
        if (!supportsYellow && chosen !== redInk) {
          const red = original[offset];
          const green = original[offset + 1];
          const blue = original[offset + 2];
          const maximum = Math.max(red, green, blue);
          const saturation = maximum > 0
            ? (maximum - Math.min(red, green, blue)) / maximum
            : 0;
          const luminance = (0.2126 * red + 0.7152 * green + 0.0722 * blue) / 255;
          const redDensity = saturation * 0.45 * (0.35 + 0.65 * luminance);
          const threshold = (opticalThreshold[(y % 8) * 8 + (x % 8)] + 0.5) / 64;
          if (threshold < redDensity) chosen = redInk;
        }
        const error = source.map((value, channel) => value - chosen[channel]);
        [work[offset], work[offset + 1], work[offset + 2], work[offset + 3]] = [...chosen, 255];
        const direction = reverse ? -1 : 1;
        addError(x + direction, y, error, 7 / 16);
        addError(x - direction, y + 1, error, 3 / 16);
        addError(x, y + 1, error, 5 / 16);
        addError(x + direction, y + 1, error, 1 / 16);
      }
    }
    for (let index = 0; index < pixels.data.length; index += 1) pixels.data[index] = Math.max(0, Math.min(255, Math.round(work[index])));
    return pixels;
  },

  _renderCustomImageTemplateForDevice(source, device = this._device()) {
    return new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => {
        const physical = this._devicePreviewSize?.(device) || { width: 296, height: 128 };
        const portrait = this._displayTemplateOrientation === "portrait";
        const width = Math.max(1, Math.round(portrait ? Math.min(physical.width, physical.height) : Math.max(physical.width, physical.height)));
        const height = Math.max(1, Math.round(portrait ? Math.max(physical.width, physical.height) : Math.min(physical.width, physical.height)));
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext("2d", { willReadFrequently: true });
        context.fillStyle = "#fff";
        context.fillRect(0, 0, width, height);
        context.imageSmoothingEnabled = true;
        context.imageSmoothingQuality = "high";
        this._drawCustomImageFitted(context, image, width, height);
        const pixels = context.getImageData(0, 0, width, height);
        this._ditherImportedTemplateImageData(pixels, width, height, this._displayPaletteKey(device));
        context.putImageData(pixels, 0, 0);
        resolve(canvas.toDataURL("image/png"));
      };
      image.onerror = () => reject(new Error("Obrázek se nepodařilo načíst."));
      image.src = source;
    });
  },

  _drawCustomImageFitted(context, image, width, height, fitMode = this._customImageFitMode) {
    const mode = ["cover", "contain", "stretch"].includes(fitMode) ? fitMode : "cover";
    if (mode === "stretch") {
      context.drawImage(image, 0, 0, width, height);
      return;
    }
    const scale = mode === "contain"
      ? Math.min(width / image.width, height / image.height)
      : Math.max(width / image.width, height / image.height);
    const drawWidth = image.width * scale;
    const drawHeight = image.height * scale;
    context.drawImage(image, (width - drawWidth) / 2, (height - drawHeight) / 2, drawWidth, drawHeight);
  },

  // Rotating the device in settings changes the exact pixel canvas an image is
  // fitted to. The stored bitmaps are already dithered to the old canvas size,
  // so without this the panel just stretches or squashes those pixels into the
  // new frame instead of re-cropping the original photo for it.
  _renderCustomImageOrientedVariants(source, fitMode, device = this._device()) {
    return new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => {
        const physical = this._devicePreviewSize?.(device) || { width: 296, height: 128 };
        const portrait = this._displayTemplateOrientation === "portrait";
        const width = Math.max(1, Math.round(portrait ? Math.min(physical.width, physical.height) : Math.max(physical.width, physical.height)));
        const height = Math.max(1, Math.round(portrait ? Math.max(physical.width, physical.height) : Math.min(physical.width, physical.height)));
        const renderVariant = (paletteKey) => {
          const canvas = document.createElement("canvas");
          canvas.width = width;
          canvas.height = height;
          const context = canvas.getContext("2d", { willReadFrequently: true });
          context.fillStyle = "#fff";
          context.fillRect(0, 0, width, height);
          context.imageSmoothingEnabled = true;
          context.imageSmoothingQuality = "high";
          this._drawCustomImageFitted(context, image, width, height, fitMode);
          const pixels = context.getImageData(0, 0, width, height);
          this._ditherImportedTemplateImageData(pixels, width, height, paletteKey);
          context.putImageData(pixels, 0, 0);
          return canvas.toDataURL("image/png");
        };
        resolve({ bwr: renderVariant("bwr"), bwry: renderVariant("bwry") });
      };
      image.onerror = () => reject(new Error("Obrázek se nepodařilo načíst."));
      image.src = source;
    });
  },

  // ----------------------------------------------- per-slot custom image dither ---

  // The size custom_image_data/variants were dithered at - the same computation
  // _renderCustomImageTemplateForDevice and _renderCustomImageOrientedVariants
  // use to pick a canvas. A slot this size is already showing the correct
  // bitmap; only a smaller slot (one of several templates sharing a large
  // display) needs its own re-dithered copy.
  _customImageFullDeviceSize(device = this._device()) {
    const physical = this._devicePreviewSize?.(device) || { width: 296, height: 128 };
    const portrait = this._displayTemplateOrientation === "portrait";
    return {
      width: Math.max(1, Math.round(portrait ? Math.min(physical.width, physical.height) : Math.max(physical.width, physical.height))),
      height: Math.max(1, Math.round(portrait ? Math.max(physical.width, physical.height) : Math.min(physical.width, physical.height))),
    };
  },

  // null means "row.customImage.src (customImage()'s own result) is already
  // the correct bitmap for this size, nothing to redo" - the common
  // single-template case with a real uploaded photo stays exactly as fast as
  // it was before per-slot dithering existed. A template that was never
  // customized has no such bitmap at any size - customImage() can only offer
  // the raw, undithered parrot-source.png as an immediate placeholder (see its
  // own comment) - so that case always needs a real dither pass, even at the
  // full device size.
  _customImageSlotDitherSpec(width, height, device = this._device()) {
    const active = this._activeCustomImageAsset?.();
    const customSource = active?.source || this._customImageSourceUrl || "";
    const hasCustomSource = !!customSource;
    const source = customSource || this._frontendAssetUrl("images/parrot-source.png");
    const w = Math.max(1, Math.round(width));
    const h = Math.max(1, Math.round(height));
    if (hasCustomSource) {
      const full = this._customImageFullDeviceSize(device);
      if (w === full.width && h === full.height) return null;
    }
    const paletteKey = this._displayPaletteKey(device);
    const fitMode = ["cover", "contain", "stretch"].includes(this._customImageFitMode) ? this._customImageFitMode : "cover";
    return { source, paletteKey, fitMode, w, h, cacheKey: `${paletteKey}:${fitMode}:${w}x${h}:${hasCustomSource ? "u" : "d"}:${source.length}:${source.slice(-40)}` };
  },

  _customImageSlotDitherEntry(width, height, device = this._device()) {
    const spec = this._customImageSlotDitherSpec(width, height, device);
    if (!spec) return "";
    return this._customImageSlotDitherCache?.get(spec.cacheKey) || "";
  },

  _renderCustomImageBitmapAtSize(source, fitMode, width, height, paletteKey) {
    return new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => {
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext("2d", { willReadFrequently: true });
        context.fillStyle = "#fff";
        context.fillRect(0, 0, width, height);
        context.imageSmoothingEnabled = true;
        context.imageSmoothingQuality = "high";
        this._drawCustomImageFitted(context, image, width, height, fitMode);
        const pixels = context.getImageData(0, 0, width, height);
        this._ditherImportedTemplateImageData(pixels, width, height, paletteKey);
        context.putImageData(pixels, 0, 0);
        resolve(canvas.toDataURL("image/png"));
      };
      image.onerror = () => reject(new Error("Obrázek se nepodařilo načíst."));
      image.src = source;
    });
  },

  _rememberCustomImageSlotDither(cacheKey, dataUrl) {
    this._customImageSlotDitherCache ||= new Map();
    this._customImageSlotDitherCache.set(cacheKey, dataUrl);
    // A large display's own layouts top out at six slots; a handful of past
    // sizes (rotations, layout switches) is plenty of history to keep around.
    if (this._customImageSlotDitherCache.size > 16) {
      this._customImageSlotDitherCache.delete(this._customImageSlotDitherCache.keys().next().value);
    }
  },

  // Non-blocking: the live designer/catalog preview must never stall layout on
  // a redither, so it draws the full-display bitmap once more (already correct
  // for most templates, just soft for this one slot) and repaints once the
  // slot-sized version is ready - the same trade _requestTemplateRadarImage
  // makes for the meteoradar's live fetch.
  _requestCustomImageSlotDither(width, height, device = this._device()) {
    const spec = this._customImageSlotDitherSpec(width, height, device);
    if (!spec) return;
    this._customImageSlotDitherCache ||= new Map();
    if (this._customImageSlotDitherCache.has(spec.cacheKey)) return;
    this._customImageSlotDitherPending ||= new Set();
    if (this._customImageSlotDitherPending.has(spec.cacheKey)) return;
    this._customImageSlotDitherPending.add(spec.cacheKey);
    this._renderCustomImageBitmapAtSize(spec.source, spec.fitMode, spec.w, spec.h, spec.paletteKey)
      .then((dataUrl) => {
        this._rememberCustomImageSlotDither(spec.cacheKey, dataUrl);
        this._scheduleTemplateIconRepaint?.();
      })
      .catch(() => {})
      .finally(() => this._customImageSlotDitherPending.delete(spec.cacheKey));
  },

  // Blocking counterpart for a manual send: it must never go out with a slot
  // image still scaled down from the full-display bitmap, so it waits for the
  // redither instead of drawing whatever _requestCustomImageSlotDither last
  // cached - the same distinction _preloadTemplateRadarImage draws against
  // _requestTemplateRadarImage for the meteoradar frame.
  async _preloadCustomImageForSlot(rows, width, height, device = this._device()) {
    if (!rows.some((row) => row.customImage)) return;
    const spec = this._customImageSlotDitherSpec(width, height, device);
    if (!spec) return;
    if (this._customImageSlotDitherCache?.has(spec.cacheKey)) return;
    const dataUrl = await this._renderCustomImageBitmapAtSize(spec.source, spec.fitMode, spec.w, spec.h, spec.paletteKey);
    this._rememberCustomImageSlotDither(spec.cacheKey, dataUrl);
  },

  async _resyncCustomImagesForOrientation(device = this._device()) {
    const assets = this._templateImageLibrary || [];
    if (!assets.length) return;
    await Promise.all(assets.map(async (asset) => {
      if (!String(asset.source || "").startsWith("data:image/")) return;
      try {
        asset.variants = await this._renderCustomImageOrientedVariants(asset.source, asset.fit_mode || "cover", device);
        asset.src = this._paletteImageSrc({ source: asset.source, variants: asset.variants });
      } catch (error) {
        console.warn("DRATEK eInk image orientation refresh failed:", error);
      }
    }));
    const active = this._activeCustomImageAsset?.();
    if (active?.variants) {
      this._customImageVariants = { bwr: active.variants.bwr, bwry: active.variants.bwry };
      this._customImageDataUrl = this._paletteImageSrc(active, device);
    }
    this._displayTemplateConfig ||= {};
    this._displayTemplateConfig.custom_image_data = this._customImageDataUrl;
    this._displayTemplateConfig.custom_image_variants = structuredClone(this._customImageVariants || {});
    const address = String(this._selectedDeviceAddress || "").toUpperCase();
    if (address) {
      this._deviceDrafts ||= {};
      const draft = this._deviceDrafts[address] || {};
      draft.template_config ||= {};
      draft.template_config.custom_image_data = this._customImageDataUrl;
      draft.template_config.custom_image_variants = structuredClone(this._customImageVariants || {});
      draft.template_config.image_library = structuredClone(this._templateImageLibrary || []);
      this._deviceDrafts[address] = draft;
    }
    this._scheduleDraftSave();
    this._render();
    this._paint();
  },

  _storeCustomImageTemplateData(source, variants, name, aspect = 1) {
    const asset = this._rememberTemplateImageAsset(source, variants, name, aspect);
    this._customImageActiveId = asset.id;
    this._customImageCycleIds ||= [];
    if (!this._customImageCycleIds.includes(asset.id)) this._customImageCycleIds.push(asset.id);
    this._customImageSourceUrl = source;
    this._customImageVariants = { bwr: variants.bwr, bwry: variants.bwry };
    this._customImageRendererVersion = this._importedImageRendererVersion();
    this._customImageDataUrl = this._paletteImageSrc({ source, variants: this._customImageVariants });
    this._customImageName = String(name || "Vlastní obrázek");
    this._displayTemplateConfig ||= {};
    this._displayTemplateConfig.custom_image_data = this._customImageDataUrl;
    this._displayTemplateConfig.custom_image_source = this._customImageSourceUrl;
    this._displayTemplateConfig.custom_image_variants = structuredClone(this._customImageVariants);
    this._displayTemplateConfig.custom_image_renderer_version = this._customImageRendererVersion;
    this._displayTemplateConfig.custom_image_name = this._customImageName;
    const address = String(this._selectedDeviceAddress || "").toUpperCase();
    if (address) {
      this._deviceDrafts ||= {};
      const draft = this._deviceDrafts[address] || {};
      draft.template_config ||= {};
      draft.template_config.custom_image_data = this._customImageDataUrl;
      draft.template_config.custom_image_source = this._customImageSourceUrl;
      draft.template_config.custom_image_variants = structuredClone(this._customImageVariants);
      draft.template_config.custom_image_renderer_version = this._customImageRendererVersion;
      draft.template_config.custom_image_name = this._customImageName;
      this._deviceDrafts[address] = draft;
    }
    this._scheduleDraftSave();
    this._render();
    this._paint();
    return this._customImageDataUrl;
  },

  _convertCustomImageTemplateSource(source, name = "Vlastní obrázek") {
    return new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => {
        const device = this._device?.();
        const physical = this._devicePreviewSize?.(device) || { width: 296, height: 128 };
        const portrait = this._displayTemplateOrientation === "portrait";
        const width = Math.max(1, Math.round(portrait ? Math.min(physical.width, physical.height) : Math.max(physical.width, physical.height)));
        const height = Math.max(1, Math.round(portrait ? Math.max(physical.width, physical.height) : Math.min(physical.width, physical.height)));
        const renderVariant = (paletteKey) => {
          const canvas = document.createElement("canvas");
          canvas.width = width;
          canvas.height = height;
          const context = canvas.getContext("2d", { willReadFrequently: true });
          context.fillStyle = "#fff";
          context.fillRect(0, 0, width, height);
          context.imageSmoothingEnabled = true;
          context.imageSmoothingQuality = "high";
          this._drawCustomImageFitted(context, image, width, height);
          const pixels = context.getImageData(0, 0, width, height);
          this._ditherImportedTemplateImageData(pixels, width, height, paletteKey);
          context.putImageData(pixels, 0, 0);
          return canvas.toDataURL("image/png");
        };
        // Generate each hardware palette directly from the decoded original.
        // Never quantize an already quantized variant into the other palette.
        const variants = { bwr: renderVariant("bwr"), bwry: renderVariant("bwry") };
        const storedSource = this._downscaleImageSourceForStorage(image, source);
        resolve(this._storeCustomImageTemplateData(storedSource, variants, name, image.width / Math.max(1, image.height)));
      };
      image.onerror = () => reject(new Error("Obrázek se nepodařilo načíst."));
      image.src = source;
    });
  },

  // A phone photo saved as-is (several MB, more as base64) blows well past
  // the websocket connection's message-size limit once it rides along in
  // the device draft on every save, closing the connection ("Connection
  // lost") before the gallery can be written. The palette variants are
  // already downsized to the display's own resolution; only the kept
  // "original" (used later to re-derive variants after a fit/orientation
  // change) needs shrinking here.
  _downscaleImageSourceForStorage(image, originalSource) {
    const MAX_DIMENSION = 1600;
    const longest = Math.max(Number(image.width) || 0, Number(image.height) || 0);
    if (!longest || longest <= MAX_DIMENSION) return originalSource;
    const scale = MAX_DIMENSION / longest;
    const width = Math.max(1, Math.round(image.width * scale));
    const height = Math.max(1, Math.round(image.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";
    context.drawImage(image, 0, 0, width, height);
    return canvas.toDataURL("image/jpeg", 0.85);
  },

  async _useBundledCustomImageTemplate(force = false) {
    if (this._customImageDataUrl && !force) return this._customImageDataUrl;
    if (this._bundledCustomImagePromise && !force) return this._bundledCustomImagePromise;
    const pending = this._convertCustomImageTemplateSource(
      this._frontendAssetUrl("images/parrot-source.png"),
      "Ukázkový papoušek",
    );
    this._bundledCustomImagePromise = pending;
    try {
      return await pending;
    } finally {
      if (this._bundledCustomImagePromise === pending) this._bundledCustomImagePromise = null;
    }
  },

  // Nahrávané obrázky: jen skutečné obrázky a rozumná velikost (dataURL se ukládá do konceptu).
  _imageFileProblem(file) {
    if (!file) return "Nebyl vybrán žádný soubor.";
    if (file.type && !/^image\//i.test(file.type)) return "Soubor není obrázek. Vyberte prosím PNG, JPG, GIF nebo WebP.";
    if (Number(file.size) > 20 * 1024 * 1024) return "Obrázek je příliš velký (limit 20 MB).";
    return "";
  },

  _importCustomImageTemplate(file) {
    if (!file) return;
    const problem = this._imageFileProblem(file);
    if (problem) {
      this._templateSendResult = { ok: false, message: problem };
      this._render();
      this._paint?.();
      return;
    }
    const reader = new FileReader();
    reader.onload = () => this._convertCustomImageTemplateSource(reader.result, file.name || "Vlastní obrázek")
      .catch((error) => {
        this._templateSendResult = { ok: false, message: this._message(error) };
        this._render();
      });
    reader.readAsDataURL(file);
  },

  _templateEditorSurfaceRatio() {
    const surface = this.shadowRoot?.querySelector(".display-template-editor-stage .display-template-surface");
    const bounds = surface?.getBoundingClientRect?.();
    if (bounds?.width > 0 && bounds?.height > 0) return bounds.width / bounds.height;
    const size = this._devicePreviewSize?.(this._device?.()) || { width: 296, height: 128 };
    const long = Math.max(1, Number(size.width || 296), Number(size.height || 128));
    const short = Math.max(1, Math.min(Number(size.width || 296), Number(size.height || 128)));
    return this._displayTemplateOrientation === "portrait" ? short / long : long / short;
  },

  _fitTemplateElementVisualAspect(item, visualAspect = 1) {
    const surfaceRatio = Math.max(.05, this._templateEditorSurfaceRatio());
    const aspect = Math.max(.05, Number(visualAspect || 1));
    let width = Math.max(2, Number(item.w || 2));
    let height = Math.max(2, Number(item.h || 2));
    const currentAspect = width * surfaceRatio / height;
    if (currentAspect > aspect) width = height * aspect / surfaceRatio;
    else height = width * surfaceRatio / aspect;
    item.w = Math.round(Math.max(2, Math.min(100, width)) * 100) / 100;
    item.h = Math.round(Math.max(2, Math.min(100, height)) * 100) / 100;
    item.visualAspect = aspect;
    return item;
  },

  _rememberTemplateImageAsset(source, variants, name = "Obrázek", aspect = 1) {
    this._templateImageLibrary ||= [];
    const existing = this._templateImageLibrary.find((asset) => (asset.source || asset.src) === source);
    if (existing) {
      existing.variants = { bwr: variants.bwr, bwry: variants.bwry };
      existing.src = this._paletteImageSrc({ source, variants });
      existing.fit_mode = this._customImageFitMode || "cover";
      return existing;
    }
    const asset = {
      id: `template-library-image-${globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`}`,
      name: String(name || "Obrázek"),
      source,
      variants: { bwr: variants.bwr, bwry: variants.bwry },
      src: this._paletteImageSrc({ source, variants }),
      aspect: Math.max(.05, Number(aspect || 1)),
      created_at: new Date().toISOString(),
      fit_mode: this._customImageFitMode || "cover",
    };
    this._templateImageLibrary = [asset, ...this._templateImageLibrary].slice(0, 30);
    return asset;
  },

  _insertTemplateLibraryImage(asset, position = null) {
    const src = this._paletteImageSrc(asset);
    if (!src) return null;
    this._templateEditorElements ||= [];
    this._pushTemplateHistory();
    const aspect = Math.max(.05, Number(asset.aspect || 1));
    const item = this._normalizeTemplateEditorElement({ id: `template-image-${Date.now()}-${this._templateEditorElements.length}`, type: "image", label: asset.name || "Obrázek", src, source: asset.source || asset.src, variants: structuredClone(asset.variants || {}) });
    item.w = Math.min(55, Math.max(18, aspect >= 1 ? 38 : 26));
    item.h = Math.min(55, Math.max(14, item.w / Math.max(.3, aspect)));
    this._fitTemplateElementVisualAspect(item, aspect);
    item.x = Math.max(0, Math.min(100 - item.w, Number(position?.x ?? 50) - item.w / 2));
    item.y = Math.max(0, Math.min(100 - item.h, Number(position?.y ?? 50) - item.h / 2));
    this._templateEditorElements.push(item);
    this._selectedTemplateEditorElementId = item.id;
    this._templateSaveResult = null;
    this._render();
    this._paint();
    return item;
  },

  _importTemplateEditorImage(file, position = null) {
    if (!file) return;
    const problem = this._imageFileProblem(file);
    if (problem) {
      this._templateSaveResult = { ok: false, message: problem };
      this._render();
      this._paint?.();
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const image = new Image();
      image.onerror = () => {
        this._templateSaveResult = { ok: false, message: "Obrázek se nepodařilo načíst. Zkuste jiný soubor." };
        this._render();
        this._paint?.();
      };
      image.onload = () => {
        const scale = Math.min(1, 240 / Math.max(image.width, image.height));
        const width = Math.max(1, Math.round(image.width * scale));
        const height = Math.max(1, Math.round(image.height * scale));
        const renderVariant = (paletteKey) => {
          const canvas = document.createElement("canvas");
          canvas.width = width;
          canvas.height = height;
          const context = canvas.getContext("2d", { willReadFrequently: true });
          context.imageSmoothingEnabled = false;
          context.drawImage(image, 0, 0, width, height);
          const pixels = context.getImageData(0, 0, width, height);
          this._ditherImportedTemplateImageData(pixels, width, height, paletteKey);
          context.putImageData(pixels, 0, 0);
          return canvas.toDataURL("image/png");
        };
        const variants = { bwr: renderVariant("bwr"), bwry: renderVariant("bwry") };
        const aspect = width / Math.max(1, height);
        const asset = this._rememberTemplateImageAsset(reader.result, variants, file.name || "Obrázek", aspect);
        this._templateElementPaletteCategory = "";
        this._insertTemplateLibraryImage(asset, position);
        this._saveDisplayTemplateDraft?.().catch((err) => this._reportDraftSaveFailure?.(err));
      };
      image.src = reader.result;
    };
    reader.readAsDataURL(file);
  },

  _templateElementEntityRaw(item) {
    const entityId = String(item?.entityId || "").trim();
    if (!entityId) return undefined;
    const state = this._hass?.states?.[entityId];
    if (!state) return undefined;
    const attribute = String(item.entityAttribute || "").trim();
    return attribute ? state.attributes?.[attribute] : state.state;
  },

  // Mirrors _state_value in automation.py: word translation for known
  // domains (light/lock/person/...) when reading the bare state, otherwise a
  // Czech-formatted number with the entity's own unit appended. Manual sends
  // and automatic refreshes must format an entity-bound text element the
  // same way, so this and the backend function stay in lockstep.
  _templateElementEntityText(item) {
    const entityId = String(item?.entityId || "").trim();
    if (!entityId) return undefined;
    const state = this._hass?.states?.[entityId];
    const attribute = String(item.entityAttribute || "").trim();
    const raw = attribute ? state?.attributes?.[attribute] : state?.state;
    if (raw === undefined || raw === null || ["", "unknown", "unavailable"].includes(String(raw).toLowerCase())) return undefined;
    if (!attribute) {
      const words = this._templateStateWords(entityId, state, "");
      if (words) return words;
    }
    const numeric = Number(raw);
    if (Number.isFinite(numeric)) {
      const unit = String(state?.attributes?.unit_of_measurement || "").trim();
      const text = new Intl.NumberFormat("cs-CZ", { maximumFractionDigits: 2 }).format(numeric);
      return unit ? `${text} ${unit}` : text;
    }
    return String(raw);
  },

  _templateEntityIntervalMs(interval) {
    return { minute: 60_000, hour: 3_600_000, day: 86_400_000, week: 604_800_000 }[interval] || 0;
  },

  _templateEntityIsActive(value) {
    const normalized = String(value ?? "").trim().toLowerCase();
    return !["", "0", "off", "false", "no", "closed", "unavailable", "unknown", "none", "null"].includes(normalized);
  },

  _refreshTemplateEntityElements(now = Date.now(), list = null) {
    let changed = !list && this._variantView && this._variantBase ? Boolean(this._refreshTemplateEntityElements(now, this._variantBase.elements)) : false;
    for (const item of list || this._templateEditorElements || []) {
      if (!["text", "chart", "gauge", "signal", "slider"].includes(item.type) || !item.entityId) continue;
      if (item.type === "text") {
        const text = this._templateElementEntityText(item);
        if (text !== undefined && item.text !== text) { item.text = text; changed = true; }
        continue;
      }
      const raw = this._templateElementEntityRaw(item);
      if (raw === undefined || raw === null) continue;
      if (item.type === "signal") {
        const active = this._templateEntityIsActive(raw);
        if (item.resolvedActive !== active || item.value !== (active ? 100 : 0)) {
          item.resolvedActive = active; item.value = active ? 100 : 0; changed = true;
        }
        continue;
      }
      const array = Array.isArray(raw) ? raw : typeof raw === "object" && raw ? Object.values(raw) : null;
      if (item.type === "chart" && array) {
        const values = array.map(Number).filter(Number.isFinite).slice(-item.historyLimit);
        if (values.length && JSON.stringify(values) !== JSON.stringify(item.historyValues || [])) {
          item.historyValues = values; item.value = values.at(-1); item.historyUpdatedAt = now; changed = true;
        }
        continue;
      }
      const numeric = Number(String(raw).replace(",", "."));
      if (!Number.isFinite(numeric)) continue;
      if (item.type !== "chart") {
        // skutečná hodnota entity (rozsah ukazatele ořízne jen kresbu, ne vypsané číslo)
        if (item.value !== numeric) { item.value = numeric; changed = true; }
        continue;
      }
      item.historyValues = Array.isArray(item.historyValues) ? item.historyValues.map(Number).filter(Number.isFinite) : [];
      const resetMs = this._templateEntityIntervalMs(item.resetInterval);
      const resetAt = Number(item.historyResetAt || item.historyUpdatedAt || now);
      if (resetMs && now - resetAt >= resetMs) {
        item.historyValues = []; item.historyResetAt = now; changed = true;
      } else if (!item.historyResetAt) item.historyResetAt = now;
      const sampleMs = this._templateEntityIntervalMs(item.sampleInterval);
      const last = item.historyValues.at(-1);
      const due = !item.historyValues.length || (sampleMs ? now - Number(item.historyUpdatedAt || 0) >= sampleMs : numeric !== last);
      if (due) {
        item.historyValues = [...item.historyValues, numeric].slice(-item.historyLimit);
        item.historyUpdatedAt = now; changed = true;
      }
      if (item.value !== numeric) { item.value = numeric; changed = true; }
    }
    if (changed && this._rendered && !list) {
      window.clearTimeout(this._templateEntityHistorySaveTimer);
      this._templateEntityHistorySaveTimer = window.setTimeout(() => this._saveDisplayTemplateDraft?.().catch((err) => this._reportDraftSaveFailure?.(err)), 1200);
    }
    return changed;
  },

  _templateElementSeries(item) {
    const values = (Array.isArray(item?.historyValues) ? item.historyValues : []).map(Number).filter(Number.isFinite).slice(-Math.max(1, Math.min(20, Number(item?.historyLimit || 10))));
    return values.length ? values : [18, 34, 27, 58, 43, 76, Number(item?.value ?? 68)];
  },

  _templateChartNormalizedPoints(item) {
    const values = this._templateElementSeries(item);
    const requestedMin = Number(item?.chartMin);
    const requestedMax = Number(item?.chartMax);
    const automaticMin = Math.min(...values);
    const automaticMax = Math.max(...values);
    let min = item?.chartMin !== "" && Number.isFinite(requestedMin) ? requestedMin : automaticMin;
    let max = item?.chartMax !== "" && Number.isFinite(requestedMax) ? requestedMax : automaticMax;
    if (max <= min) { min = automaticMin; max = automaticMax; }
    const span = Math.max(1e-9, max - min);
    return values.map((value, index) => {
      const ratio = Math.max(0, Math.min(1, (value - min) / span));
      return { value, x: values.length === 1 ? 50 : 2 + (index / (values.length - 1)) * 96, y: 54 - ratio * 44 };
    });
  },

  // These four delegate straight to the same block-drawing functions every
  // built-in template uses (_blockBars/_blockSpark/_blockRing/_blockDial/
  // _blockBand/_blockMeters in panel-template-svg.mixin.js) instead of
  // maintaining a second, parallel set of chart/gauge/signal graphics - one
  // drawing routine per shape, reused by both the free-form designer and
  // every prepared template.
  _renderTemplateEditorOverlays(template = this._currentUserDisplayTemplate(), targetOrientation = this._displayTemplateOrientation, targetRatio = 0, canvasWidth = 0, canvasHeight = 0) {
    const handles = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];
    const canvasRotation = this._userTemplateCanvasRotationStyle(template, targetOrientation, targetRatio);
    const sourceElements = String(template?.id || "") === String(this._selectedDisplayTemplateId || "")
      ? this._variantActiveElements()
      : this._variantElementsFor(template, template?.editor_elements || this._templateEditorStates?.[template?.id]?.editor_elements || [], template?.palette_variants ?? this._templateEditorStates?.[template?.id]?.palette_variants);
    return `<div class="template-editor-overlays ${canvasRotation.turn ? "is-whole-canvas-rotated" : ""}" style="${canvasRotation.style}">${sourceElements.map((raw) => {
      const normalized = this._normalizeTemplateEditorElement(raw);
      if (String(template?.id || "") === String(this._selectedDisplayTemplateId || "")) Object.assign(raw, normalized);
      const item = this._orientedUserTemplateElement(normalized, template, targetOrientation);
      const selected = item.id === this._selectedTemplateEditorElementId;
      const style = `left:${item.x}%;top:${item.y}%;width:${item.w}%;height:${item.h}%;transform:rotate(${item.rotation}deg);--element-color:${item.color};--element-fill:${item.fill};--element-stroke:${item.stroke};--element-stroke-width:${item.strokeWidth}px;--element-radius:${item.radius}px;--element-font-size:${item.fontSize}px;--element-font-weight:${item.fontWeight};--element-font-family:${item.fontFamily};--element-font-style:${item.fontStyle};--element-text-decoration:${item.textDecoration};--element-text-outline-width:${item.textOutlineWidth}px;--element-text-outline-color:${item.textOutlineColor};--element-text-border-width:${item.textBorderWidth}px;--element-text-border-color:${item.textBorderColor};--element-overlay-opacity:${item.overlayOpacity}%;${this._overlayFillScreenStyle(item.fill, item.overlayOpacity)};--element-text-align:${item.textAlign};--element-value:${Math.max(0, Math.min(100, item.value))}%`;
      let content = "";
      if (item.type === "image") content = `<img src="${this._escape(this._paletteImageSrc(item))}" alt="${this._escape(item.label)}">`;
      // Composite elements are one SVG drawn by the component renderer;
      // the same markup is rasterised for the bitmap, so preview and print
      // cannot drift apart the way they had.
      else if (this._isTemplateComponentKind(item.type)) content = this._renderTemplateComponentSvg(item, canvasWidth, canvasHeight);
      else if (item.type === "text") content = `<span>${this._escape(item.text || item.label)}</span>`;
      else if (item.type === "block") content = this._renderTemplateBlockVisual(item, canvasWidth, canvasHeight);
      return `<span class="template-overlay template-overlay-${item.type} variant-${this._escape(item.blockKind || item.variant || "default")} ${selected ? "is-selected" : ""}" data-template-overlay-id="${this._escape(item.id)}" style="${style}" role="button" tabindex="0" aria-label="${this._escape(item.label)}">${content}${selected ? `<span class="template-overlay-selection">${handles.map((name) => `<i class="template-resize-handle is-${name}" data-template-resize-handle="${name}"></i>`).join("")}</span>` : ""}</span>`;
    }).join("")}</div>`;
  },

  async _templatePaletteBitmap(source) {
    const item = this._normalizeTemplateEditorElement(source);
    const { width, height } = this._templateBlockPaletteCanvas();
    if (["icon", "circle", "qr"].includes(item.type)
      || (item.type === "chart" && item.variant === "donut")
      || (item.type === "gauge" && ["ring", "semicircle"].includes(item.variant))
      || (item.type === "block" && this._templateBlockSpec(item.blockKind)?.square)) {
      this._fitTemplateElementVisualAspect(item, 1);
    }
    item.x = 0; item.y = 0; item.rotation = 0;
    const overlay = this._templateOverlayBox(item, {}, { x: 0, y: 0, w: width, h: height }, width, height);
    await document.fonts?.ready;
    await this._prepareTemplateOverlayImages([overlay], width, height);
    // Paint at the actual display resolution, then crop without rescaling.
    // Text, shapes, QR codes and blocks all use the send path's painter.
    const canvas = document.createElement("canvas");
    canvas.width = width; canvas.height = height;
    const context = canvas.getContext("2d");
    context.fillStyle = "#fff"; context.fillRect(0, 0, width, height);
    this._paintTemplateOverlays(context, [overlay], width, height);
    const w = Math.max(1, Math.round(overlay.w * width));
    const h = Math.max(1, Math.round(overlay.h * height));
    const pixels = context.getImageData(0, 0, w, h);
    for (let i = 0; i < pixels.data.length; i += 4) {
      const ink = this._quantizeEinkPixel(...pixels.data.slice(i, i + 3));
      pixels.data[i] = ink[0]; pixels.data[i + 1] = ink[1]; pixels.data[i + 2] = ink[2];
      pixels.data[i + 3] = 255;
    }
    const cropped = document.createElement("canvas");
    cropped.width = w; cropped.height = h;
    cropped.getContext("2d").putImageData(pixels, 0, 0);
    return cropped.toDataURL("image/png");
  },

  _paintTemplatePalettePreviews() {
    this._templatePaletteBitmapCache ||= new Map();
    const canvas = this._templateBlockPaletteCanvas();
    this.shadowRoot.querySelectorAll("[data-template-palette-bitmap]").forEach((node) => {
      const raw = node.dataset.templatePaletteBitmap;
      const key = `${canvas.width}x${canvas.height}:${this._displayPaletteKey()}:${raw}`;
      let pending = this._templatePaletteBitmapCache.get(key);
      if (!pending) {
        pending = this._templatePaletteBitmap(JSON.parse(raw));
        this._templatePaletteBitmapCache.set(key, pending);
        if (this._templatePaletteBitmapCache.size > 200) this._templatePaletteBitmapCache.delete(this._templatePaletteBitmapCache.keys().next().value);
      }
      pending.then((src) => {
        if (!node.isConnected) return;
        const image = document.createElement("img");
        image.src = src; image.alt = "";
        node.replaceChildren(image);
      }).catch(() => this._templatePaletteBitmapCache.delete(key));
    });
  },

  _bindTemplateEditorOverlays() {
    if (this._activeTab !== "display-settings" || this._displaySettingsView !== "designer") return;
    this._paintTemplatePalettePreviews();
    const surfaces = [...this.shadowRoot.querySelectorAll(".display-template-editor-stage .display-template-surface")];
    const pointInSurface = (event, surface) => {
      const box = surface.getBoundingClientRect();
      const targetX = ((event.clientX - box.left) / Math.max(1, box.width)) * 100;
      const targetY = ((event.clientY - box.top) / Math.max(1, box.height)) * 100;
      const surfaceOrientation = surface.classList.contains("format-wide") ? "landscape" : "portrait";
      const turn = this._userTemplateQuarterTurn(this._currentUserDisplayTemplate(), surfaceOrientation);
      if (turn === 1) return { x: targetY, y: 100 - targetX, box };
      if (turn === -1) return { x: 100 - targetY, y: targetX, box };
      return { x: targetX, y: targetY, box };
    };
    this.shadowRoot.querySelectorAll("[data-template-editor-tool]").forEach((button) => {
      button.addEventListener("dragstart", (event) => {
        event.dataTransfer.effectAllowed = "copy";
        let preset = {};
        try { preset = JSON.parse(button.dataset.templateEditorPreset || "{}"); } catch (_err) { /* Invalid third-party preset. */ }
        event.dataTransfer.setData("application/x-dratek-template-element", JSON.stringify({ type: button.dataset.templateEditorTool, icon: button.dataset.templateEditorIcon || "", preset }));
      });
    });
    surfaces.forEach((surface) => {
      surface.addEventListener("dragover", (event) => {
        if ([...(event.dataTransfer?.types || [])].some((type) => type === "Files" || type === "application/x-dratek-template-element")) {
          event.preventDefault();
          event.dataTransfer.dropEffect = "copy";
          surface.classList.add("is-element-drag-over");
        }
      });
      surface.addEventListener("dragleave", () => surface.classList.remove("is-element-drag-over"));
      surface.addEventListener("drop", (event) => {
        event.preventDefault();
        surface.classList.remove("is-element-drag-over");
        const position = pointInSurface(event, surface);
        const file = [...(event.dataTransfer?.files || [])].find((item) => item.type.startsWith("image/"));
        if (file) return this._importTemplateEditorImage(file, position);
        try {
          const payload = JSON.parse(event.dataTransfer.getData("application/x-dratek-template-element") || "{}");
          if (payload.type) this._addTemplateEditorElement(payload.type, payload.icon || "", position, payload.preset || {});
        } catch (_err) { /* Ignore foreign drag data. */ }
      });
      surface.addEventListener("pointerdown", (event) => {
        if (event.target.closest(".template-overlay") || event.target.closest(".template-editable-part")) return;
        if (this._selectedTemplateEditorElementId) {
          this._selectedTemplateEditorElementId = "";
          this._render();
          this._paint();
        }
      });
    });
    this.shadowRoot.querySelectorAll("[data-template-overlay-id]").forEach((element) => {
      element.addEventListener("pointerdown", (event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        event.stopPropagation();
        const id = element.dataset.templateOverlayId;
        const item = (this._templateEditorElements || []).find((entry) => entry.id === id);
        const surface = element.closest(".display-template-surface");
        if (!item || !surface) return;
        const handle = event.target.closest("[data-template-resize-handle]")?.dataset.templateResizeHandle || "";
        this._selectedTemplateEditorElementId = id;
        this._selectedTemplatePart = "";
        const position = pointInSurface(event, surface);
        const viewItem = this._normalizeTemplateEditorElement(item);
        this._templateOverlayDrag = { id, pointerId: event.pointerId, mode: handle ? "resize" : "move", handle, startX: position.x, startY: position.y, origin: { x: viewItem.x, y: viewItem.y, w: viewItem.w, h: viewItem.h }, historyPushed: false };
        element.setPointerCapture?.(event.pointerId);
        if (!element.classList.contains("is-selected")) {
          element.classList.add("is-selected");
          this.shadowRoot.querySelectorAll("[data-template-overlay-id].is-selected").forEach((other) => { if (other !== element) other.classList.remove("is-selected"); });
        }
      });
      element.addEventListener("pointermove", (event) => {
        const drag = this._templateOverlayDrag;
        if (!drag || drag.id !== element.dataset.templateOverlayId || drag.pointerId !== event.pointerId) return;
        const item = (this._templateEditorElements || []).find((entry) => entry.id === drag.id);
        const surface = element.closest(".display-template-surface");
        if (!item || !surface) return;
        if (!drag.historyPushed) {
          this._pushTemplateHistory();
          drag.historyPushed = true;
        }
        const point = pointInSurface(event, surface);
        const dx = point.x - drag.startX;
        const dy = point.y - drag.startY;
        let viewItem;
        if (drag.mode === "move") {
          const x = Math.max(0, Math.min(100 - drag.origin.w, drag.origin.x + dx));
          const y = Math.max(0, Math.min(100 - drag.origin.h, drag.origin.y + dy));
          viewItem = { ...this._normalizeTemplateEditorElement(item), x, y, w: drag.origin.w, h: drag.origin.h };
        } else {
          let { x, y, w, h } = drag.origin;
          if (drag.handle.includes("w")) { x += dx; w -= dx; }
          if (drag.handle.includes("e")) w += dx;
          if (drag.handle.includes("n")) { y += dy; h -= dy; }
          if (drag.handle.includes("s")) h += dy;
          if (w < 2) { if (drag.handle.includes("w")) x -= 2 - w; w = 2; }
          if (h < 2) { if (drag.handle.includes("n")) y -= 2 - h; h = 2; }
          x = Math.max(0, Math.min(98, x)); y = Math.max(0, Math.min(98, y));
          w = Math.max(2, Math.min(100 - x, w)); h = Math.max(2, Math.min(100 - y, h));
          viewItem = { ...this._normalizeTemplateEditorElement(item), x, y, w, h };
        }
        Object.assign(item, { x: viewItem.x, y: viewItem.y, w: viewItem.w, h: viewItem.h });
        element.style.left = `${viewItem.x}%`; element.style.top = `${viewItem.y}%`; element.style.width = `${viewItem.w}%`; element.style.height = `${viewItem.h}%`;
      });
      const finish = (event) => {
        const drag = this._templateOverlayDrag;
        if (!drag || drag.id !== element.dataset.templateOverlayId || drag.pointerId !== event.pointerId) return;
        this._templateOverlayDrag = null;
        element.releasePointerCapture?.(event.pointerId);
        this._templateSaveResult = null;
        this._render(); this._paint();
      };
      element.addEventListener("pointerup", finish);
      element.addEventListener("pointercancel", finish);
      element.addEventListener("keydown", (event) => {
        if (!["Enter", " "].includes(event.key)) return;
        event.preventDefault(); this._selectedTemplateEditorElementId = element.dataset.templateOverlayId; this._render(); this._paint();
      });
    });
  },

  // --------------------------------------------------- template switches ---

  // Some templates carry a state that is a decision rather than a reading: a price
  // tag is on promotion because someone says so, not because a sensor changed. Such
  // a switch can still be driven by an entity - a helper toggle, a binary sensor
  // from the till system - so the manual switch and the bound entity are ORed: the
  // shop can flip it by hand today and automate it tomorrow without rebuilding.
  // Whether one template switch is on, for one display.
  //
  // This is the single reader. It used to be two: the renderer asked here and
  // the AKCE badge on a device card asked _devicePriceSaleActive, and the two
  // walked different stores in different orders - so they disagreed in both
  // directions at once. Turning the switch off in the designer left the drawn
  // tag on promotion (a stale flat `options.sale` in the draft outranked the
  // live editor state here), while a sale set from a card and then autosaved -
  // which drops that flat key, since _projectPayload never writes one - left
  // the badge lit over a tag drawn without it, because this function never
  // looked at template_config.options at all.
  //
  // Order, newest and most specific first:
  //   1. the live editor state, but only for the display the editor has open;
  //   2. that display's stored draft, in the shape a draft is reloaded from;
  //   3. the same draft's flat legacy key, written by panels before 0.1.356;
  //   4. an entity bound to the switch.
  _templateOptionState(template, option, address = "") {
    const device = (typeof this._device === "function" ? this._device() : null);
    const upperAddr = String(address || device?.address || this._selectedDeviceAddress || "").toUpperCase();
    const key = `${template?.id ?? ""}:${option}`;
    const isSelected = !!upperAddr && upperAddr === String(this._selectedDeviceAddress || "").toUpperCase();
    if (isSelected && this._displayTemplateOptions?.[key] !== undefined) {
      return !!this._displayTemplateOptions[key];
    }
    const draft = this._deviceDrafts?.[upperAddr] || {};
    const stored = draft.template_config?.options?.[key];
    if (stored !== undefined) return !!stored;
    const legacy = draft.options?.[option];
    if (typeof legacy === "boolean") return legacy;
    const entity = this._templateEntityForKind(template, [option]);
    if (!entity) return this._templateOptionDefault(template, option);
    const state = this._hass?.states?.[entity];
    return ["on", "true", "1", "akce", "sale"].includes(String(state?.state ?? "").toLowerCase());
  },

  // A switch that starts on. "Akce" on a price tag is off until someone runs a
  // promotion, but a sign's picture is the thing the template *is* - a board
  // that arrives blank until its one switch is found reads as broken, so an
  // option may declare its own starting state as a fourth element.
  _templateOptionDefault(template, option) {
    const spec = (template?.options || []).find(([name]) => name === option);
    return spec?.[3] === true;
  },

  _templateOptionActive(template, option) {
    return this._templateOptionState(template, option);
  },

  // ------------------------------------------------------- live template data ---

  // Home Assistant stopped publishing forecasts as a weather attribute in 2024.4;
  // they come from the weather.get_forecasts service now, which is why the forecast
  // row of the weather template had been showing sample data on every install since.
  // Rendering is synchronous, so the fetch fills a cache and asks for a repaint when
  // it lands - the same shape the icon warm-up uses.
  _templateForecast(entityId) {
    // The built-in source (or a weather entity that is not available): same rows as weather.get_forecasts.
    if (entityId && this._builtinWeatherApplies(entityId)) return this._builtinWeatherEntries("daily");
    if (!entityId || !this._hass?.callService) return null;
    this._templateForecastCache ||= new Map();
    if (this._templateForecastCache.has(entityId)) return this._templateForecastCache.get(entityId);
    this._templateForecastCache.set(entityId, null);
    if (this._templateForecastCache.size > 64) {
      this._templateForecastCache.delete(this._templateForecastCache.keys().next().value);
    }
    Promise.resolve()
      .then(() => this._hass.callService("weather", "get_forecasts", { type: "daily" }, { entity_id: entityId }, false, true))
      .then((result) => {
        const forecast = result?.response?.[entityId]?.forecast;
        if (Array.isArray(forecast) && forecast.length) {
          this._templateForecastCache.set(entityId, forecast);
          this._scheduleTemplateDataRepaint();
        }
      })
      .catch(() => {
        // An installation too old for response data, or a weather integration
        // without a daily forecast. The sample row stays, which is honest.
      });
    return null;
  },

  _templateCalendarEvents(entityId) {
    if (!entityId || !this._hass?.callService) return null;
    this._templateCalendarCache ||= new Map();
    if (this._templateCalendarCache.has(entityId)) return this._templateCalendarCache.get(entityId);
    this._templateCalendarCache.set(entityId, null);
    if (this._templateCalendarCache.size > 64) {
      this._templateCalendarCache.delete(this._templateCalendarCache.keys().next().value);
    }
    Promise.resolve()
      // A duration avoids formatting a local timestamp by hand, which is the part
      // of calendar.get_events that goes wrong across time zones.
      .then(() => this._hass.callService("calendar", "get_events", { duration: { days: 21 } }, { entity_id: entityId }, false, true))
      .then((result) => {
        const events = result?.response?.[entityId]?.events;
        if (Array.isArray(events)) {
          this._templateCalendarCache.set(entityId, events);
          this._scheduleTemplateDataRepaint();
        }
      })
      .catch(() => {});
    return null;
  },

  // The items of a todo.* list. Same shape of fetch as the calendar above and
  // for the same reason: a todo entity's state is the number of items left, and
  // the items themselves are not in its attributes at all - `todo.get_items` is
  // the only way to read them.
  _templateTodoItems(entityId) {
    if (!entityId || !this._hass?.callService) return null;
    this._templateTodoCache ||= new Map();
    if (this._templateTodoCache.has(entityId)) return this._templateTodoCache.get(entityId);
    this._templateTodoCache.set(entityId, null);
    if (this._templateTodoCache.size > 64) {
      this._templateTodoCache.delete(this._templateTodoCache.keys().next().value);
    }
    Promise.resolve()
      // No `status` filter: a shopping list that shows only what is left has
      // nothing to strike through, and the struck rows are what make the page
      // read as a list being worked through rather than a list being retyped.
      .then(() => this._hass.callService("todo", "get_items", {}, { entity_id: entityId }, false, true))
      .then((result) => {
        const items = result?.response?.[entityId]?.items;
        if (Array.isArray(items)) {
          this._templateTodoCache.set(entityId, items);
          this._scheduleTemplateDataRepaint();
        }
      })
      .catch(() => {
        // An installation too old for response data, or a list that has since
        // been removed. The sample list stays, which is honest.
      });
    return null;
  },

  // A recorded series for one entity, for the templates that draw a graph of
  // something Home Assistant does not keep in an attribute.
  //
  // _templateSeries covers the other case - an entity that publishes its own
  // array (spot prices, a soil-moisture list) - and needs no call at all. A
  // thermostat has neither: `climate.*` carries one number for right now, and
  // the only place its past lives is the recorder.
  _templateHistorySeries(entityId, hours = 12, points = 24, daily = false) {
    if (!entityId || !this._hass?.callWS) return null;
    const key = `${entityId}:${hours}:${points}${daily ? ":daily" : ""}`;
    this._templateHistoryCache ||= new Map();
    if (this._templateHistoryCache.has(key)) return this._templateHistoryCache.get(key);
    this._templateHistoryCache.set(key, null);
    if (this._templateHistoryCache.size > 32) {
      this._templateHistoryCache.delete(this._templateHistoryCache.keys().next().value);
    }
    const climate = entityId.startsWith("climate.");
    Promise.resolve()
      .then(() => this._hass.callWS({
        type: "history/history_during_period",
        start_time: new Date(Date.now() - hours * 3600 * 1000).toISOString(),
        entity_ids: [entityId],
        // A climate entity keeps the room temperature in an attribute, so the
        // minimal response - which is state strings only - would come back as
        // a list of "heat" with no number in it anywhere.
        minimal_response: !climate,
        no_attributes: !climate,
        significant_changes_only: false,
      }))
      .then((response) => {
        const rows = response?.[entityId];
        if (!Array.isArray(rows)) return;
        if (daily) {
          // One value per local calendar day: the day's peak, which for a
          // daily-reset counter is that day's total.
          const peaks = new Map();
          for (const entry of rows) {
            const value = Number(entry?.s ?? entry?.state);
            const stamp = entry?.lu ?? entry?.last_updated ?? entry?.lc ?? entry?.last_changed;
            const time = typeof stamp === "number" ? stamp * 1000 : Date.parse(stamp);
            if (!Number.isFinite(value) || !Number.isFinite(time)) continue;
            const day = new Date(time);
            const dayKey = `${day.getFullYear()}-${day.getMonth()}-${day.getDate()}`;
            peaks.set(dayKey, Math.max(peaks.has(dayKey) ? peaks.get(dayKey) : -Infinity, value));
          }
          const week = [...peaks.values()].slice(-Math.max(2, points));
          if (week.length < 2) return;
          this._templateHistoryCache.set(key, week);
          this._scheduleTemplateDataRepaint();
          return;
        }
        const numbers = rows
          .map((entry) => Number(climate ? (entry?.a?.current_temperature ?? entry?.attributes?.current_temperature) : (entry?.s ?? entry?.state)))
          .filter(Number.isFinite);
        if (numbers.length < 2) return;
        this._templateHistoryCache.set(key, this._resampleSeries(numbers, points));
        this._scheduleTemplateDataRepaint();
      })
      .catch(() => {
        // No recorder, an entity excluded from it, or an installation too old
        // for this message. The sample curve stays, which is honest.
      });
    return null;
  },

  // Evenly spaced buckets rather than the raw recorder rows: a thermostat can
  // report twice a minute or twice an hour, and a graph drawn straight from
  // those rows would show the sampling rate rather than the temperature. Each
  // bucket is its own mean, so a dense stretch cannot outvote a sparse one.
  _resampleSeries(numbers, points) {
    if (numbers.length <= points) return numbers;
    const out = [];
    for (let index = 0; index < points; index += 1) {
      const from = Math.floor((index * numbers.length) / points);
      const to = Math.max(from + 1, Math.floor(((index + 1) * numbers.length) / points));
      const slice = numbers.slice(from, to);
      out.push(slice.reduce((sum, value) => sum + value, 0) / slice.length);
    }
    return out;
  },

  // Both fetches land independently; coalescing the repaint keeps a template with a
  // forecast and a calendar from redrawing the whole panel twice.
  _scheduleTemplateDataRepaint() {
    if (this._templateDataRepaintPending) return;
    this._templateDataRepaintPending = true;
    setTimeout(() => {
      this._templateDataRepaintPending = false;
      this._render();
      this._paint();
    }, 0);
  },

  // The entity bound to the first slot of a template that asks for one of `kinds`.
  _templateEntityForKind(template, kinds) {
    const variables = template?.variables || [];
    for (let index = 0; index < variables.length; index++) {
      const meta = this._templateVariableMeta(variables[index], index);
      if (!kinds.includes(this._templateSlotKind(meta.label, meta.icon))) continue;
      const binding = this._templateBinding(template, meta);
      if (binding && !binding.startsWith("internal:") && !binding.startsWith("literal:")) return binding;
    }
    return "";
  },

  _weatherConditionIcon(condition) {
    return {
      "clear-night": "weather-night",
      cloudy: "weather-cloudy",
      exceptional: "alert-circle-outline",
      fog: "weather-fog",
      hail: "weather-hail",
      lightning: "weather-lightning",
      "lightning-rainy": "weather-lightning-rainy",
      partlycloudy: "weather-partly-cloudy",
      pouring: "weather-pouring",
      rainy: "weather-rainy",
      snowy: "weather-snowy",
      "snowy-rainy": "weather-snowy-rainy",
      sunny: "weather-sunny",
      windy: "weather-windy",
      "windy-variant": "weather-windy",
    }[String(condition || "")] || "";
  },

  _weatherConditionLabel(condition) {
    return {
      "clear-night": "Jasná noc",
      cloudy: "Zataženo",
      exceptional: "Výjimečné",
      fog: "Mlha",
      hail: "Krupobití",
      lightning: "Bouřky",
      "lightning-rainy": "Bouřky s deštěm",
      partlycloudy: "Polojasno",
      pouring: "Vydatný déšť",
      rainy: "Déšť",
      snowy: "Sněžení",
      "snowy-rainy": "Déšť se sněhem",
      sunny: "Jasno",
      windy: "Větrno",
      "windy-variant": "Větrno",
    }[String(condition || "")] || "";
  },

  // One column of the forecast strip. Falls back to the sample day so the template
  // still reads as a weather template before the service call returns.
  _templateForecastDay(template, index) {
    // Seven entries, not four: weather.js can now ask for up to a full
    // week's worth of cells on a wide panel, and a sample day() should look
    // like real data at every length it might be called with, not fall back
    // to blank cards past the fourth one.
    const sample = [
      { label: "PÁ", icon: "weather-partly-cloudy", value: "22°C" },
      { label: "SO", icon: "weather-sunny", value: "25°C" },
      { label: "NE", icon: "weather-rainy", value: "18°C" },
      { label: "PO", icon: "weather-cloudy", value: "20°C" },
      { label: "ÚT", icon: "weather-lightning-rainy", value: "17°C" },
      { label: "ST", icon: "weather-snowy", value: "12°C" },
      { label: "ČT", icon: "weather-windy", value: "19°C" },
    ][index] || { label: "", icon: "", value: "" };
    const forecast = this._templateForecast(this._templateEntityForKind(template, ["forecast", "weather"]));
    const entry = Array.isArray(forecast) ? forecast[index] : null;
    if (!entry) return sample;
    const date = new Date(entry.datetime);
    const temperature = Number(entry.temperature);
    return {
      label: Number.isNaN(date.getTime())
        ? sample.label
        : new Intl.DateTimeFormat("cs-CZ", { weekday: "short" }).format(date).replace(/\./g, "").toLocaleUpperCase("cs"),
      icon: this._weatherConditionIcon(entry.condition) || sample.icon,
      // Unit on every cell, matching render.py's _temperature and
      // automation.py - an automatic refresh redraws this exact strip.
      value: Number.isFinite(temperature) ? `${Math.round(temperature)}°C` : sample.value,
    };
  },

  // The glyph for weather.js's top icon row: the same weather.* entity as
  // "Stav počasí" (v(1)), read as an icon name instead of its translated
  // Czech word. That row used to hardcode "weather-partly-cloudy" and so
  // never reflected the bound entity's real condition, no matter what was
  // bound or how the forecast changed.
  _templateCurrentConditionIcon(template, fallback) {
    const binding = this._templateEntityForKind(template, ["weather"]);
    if (binding && this._builtinWeatherApplies(binding)) {
      return this._weatherConditionIcon(this._builtinWeather()?.current?.condition) || fallback;
    }
    const state = binding ? this._hass?.states?.[binding] : null;
    return this._weatherConditionIcon(state?.state) || fallback;
  },

  // One entry of the calendar template: a boxed date beside what is happening.
  _templateCalendarEntry(template, index) {
    const samples = [
      { day: "23", month: "KVĚ", title: "Schůzka", detail: "15:00 · kancelář" },
      { day: "24", month: "KVĚ", title: "Narozeniny", detail: "Tomáš · celý den" },
      { day: "26", month: "KVĚ", title: "Zubař", detail: "09:30 · poliklinika" },
      { day: "28", month: "KVĚ", title: "Třídní schůzky", detail: "17:00 · škola" },
      { day: "30", month: "KVĚ", title: "Víkend na chatě", detail: "celý den" },
      { day: "02", month: "ČVN", title: "Servis kotle", detail: "08:00 · doma" },
      { day: "05", month: "ČVN", title: "Dětský den", detail: "celý den" },
    ];
    // Past the last sample there is nothing more to invent: an empty entry
    // rather than the first one again, which showed one event several times.
    const sample = samples[index] || { day: "", month: "", title: "", detail: "" };
    const events = this._templateCalendarEvents(this._templateEntityForKind(template, ["calendar"]));
    const event = Array.isArray(events) ? events[index] : null;
    if (!event) return sample;
    const start = new Date(event.start);
    if (Number.isNaN(start.getTime())) return { ...sample, title: event.summary || sample.title };
    const allDay = !String(event.start).includes("T");
    const time = new Intl.DateTimeFormat("cs-CZ", { hour: "2-digit", minute: "2-digit" }).format(start);
    return {
      day: String(start.getDate()),
      month: new Intl.DateTimeFormat("cs-CZ", { month: "short" }).format(start).replace(/\./g, "").slice(0, 3).toLocaleUpperCase("cs"),
      title: event.summary || sample.title,
      detail: [allDay ? "celý den" : time, event.location].filter(Boolean).join(" · "),
    };
  },

  // thermostat.js's whole page: where the room is inside the range the
  // thermostat itself works over, and how it got there.
  //
  // The dial used to be `percent: 0.5` with the scale ends written out as
  // "15°"/"28°" - a drawing of a gauge rather than a reading of one. Every
  // number here comes off the bound entity, and the span is the thermostat's
  // own min_temp/max_temp so the needle and the numbers under it agree.
  _templateThermostat(template) {
    const binding = this._templateEntityForKind(template, ["temperature"]);
    const state = binding ? this._hass?.states?.[binding] : null;
    const climate = String(binding || "").startsWith("climate.");
    const attributes = state?.attributes || {};
    const number = (value) => {
      const parsed = Number(value);
      return Number.isFinite(parsed) ? parsed : null;
    };
    const current = climate ? number(attributes.current_temperature) : number(state?.state);
    const target = climate ? number(attributes.temperature) : null;
    // A thermostat publishes the range it can actually be set to. A plain
    // temperature sensor does not, and a domestic comfort span reads far
    // better on a half-dial than a 0-100 one would.
    const min = number(attributes.min_temp) ?? 10;
    const max = number(attributes.max_temp) ?? 30;
    const span = max - min;
    const percent = current == null || span <= 0
      ? 0
      : Math.max(0, Math.min(1, (current - min) / span));
    const degrees = (value) => (value == null ? "" : `${Math.round(value)}°`);
    return {
      current,
      target,
      min,
      max,
      percent,
      minLabel: degrees(min),
      maxLabel: degrees(max),
      // Sampled from the same entity the dial reads, so the curve and the
      // needle can never be about two different rooms.
      history: this._templateHistorySeries(binding, 12, 24),
      entityId: binding || "",
    };
  },

  // shopping.js's whole page: the bound list's real items with the unchecked
  // ones first, plus the counts the band and the footer print.
  //
  // Unchecked first is not a preference, it is what the page is for - the items
  // still to be picked up are the reason the display is on the fridge, and a
  // panel with room for six rows of a twenty-item list must not spend them on
  // the fourteen already in the basket.
  _templateShoppingList(template) {
    const sample = [
      { label: "Mléko", done: true },
      { label: "Chléb", done: true },
      { label: "Jablka", done: false },
      { label: "Káva", done: false },
      { label: "Prací gel", done: false },
      { label: "Vejce", done: false },
    ];
    const entityId = this._templateEntityForKind(template, ["todo_list"]);
    const raw = this._templateTodoItems(entityId);
    const state = entityId ? this._hass?.states?.[entityId] : null;
    const name = String(state?.attributes?.friendly_name || "").trim() || "Nákupní seznam";
    const items = Array.isArray(raw)
      ? raw
        .map((item) => ({
          label: String(item?.summary || "").trim(),
          done: String(item?.status || "").toLowerCase() === "completed",
        }))
        .filter((item) => item.label)
      : sample;
    const pending = items.filter((item) => !item.done);
    const done = items.filter((item) => item.done);
    return {
      name,
      // An empty real list is a real answer - everything is ticked off - so it
      // must not fall back to the sample the way a list still loading does.
      items: [...pending, ...done],
      remaining: pending.length,
      total: items.length,
    };
  },

  // States that are words rather than numbers. Left raw they reach the panel in
  // English - a presence template that prints "not_home" is not a finished feature.
  _templateStateWords(entityId, state, kind) {
    const domain = String(entityId || "").split(".")[0];
    const value = String(state?.state ?? "").toLowerCase();
    const deviceClass = String(state?.attributes?.device_class || "");
    if (domain === "weather") return this._weatherConditionLabel(value);
    if (domain === "person" || domain === "device_tracker") {
      // A person's own name is never their entity's *state* (that's always
      // home/not_home/a zone) - a name-seeking slot has to read friendly_name.
      if (kind === "person_name") return String(state?.attributes?.friendly_name || "");
      if (value === "home") return "Doma";
      if (value === "not_home") return "Pryč";
      return state?.state ? String(state.state) : "";
    }
    if (domain === "lock") return value === "locked" ? "Zamčeno" : value === "unlocked" ? "Odemčeno" : "";
    if (domain === "light" || domain === "switch") return value === "on" ? "Zapnuto" : value === "off" ? "Vypnuto" : "";
    if (domain === "alarm_control_panel") {
      return { disarmed: "Vypnuto", armed_home: "Doma", armed_away: "Mimo dům", armed_night: "Noc", arming: "Aktivuji", pending: "Čekám", triggered: "POPLACH" }[value] || "";
    }
    if (domain === "binary_sensor") {
      const on = value === "on";
      if (["door", "garage_door", "opening"].includes(deviceClass) || kind === "door") return on ? "Otevřeno" : "Zavřeno";
      if (["window"].includes(deviceClass) || kind === "window") return on ? "Otevřeno" : "Zavřeno";
      if (["motion", "occupancy", "presence"].includes(deviceClass) || kind === "motion") return on ? "Pohyb" : "Klid";
      if (["moisture"].includes(deviceClass)) return on ? "Vlhko" : "Sucho";
      return on ? "Ano" : "Ne";
    }
    return "";
  },

  _templateDisplayValue(template, variableIndex, fallback = "") {
    const variable = template?.variables?.[variableIndex];
    if (!variable) return fallback;
    const meta = this._templateVariableMeta(variable, variableIndex);
    const binding = this._templateBinding(template, meta);
    if (!binding) return fallback;
    if (binding.startsWith("literal:")) return binding.slice("literal:".length);
    const builtinBinding = this._isBuiltinWeather(binding);
    if (builtinBinding || this._weatherEntityUnavailable(binding)) {
      // Priority: working entity > built-in source > the slot's own fallback (sample or last manual value).
      const builtinKind = this._templateSlotKind(meta.label, meta.icon);
      const builtinLabel = String(meta.label || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
      if (["temperature", "weather", "humidity", "wind_speed", "pressure"].includes(builtinKind) || builtinLabel.includes("teplot")) {
        const text = this._builtinWeatherText(builtinKind, builtinLabel);
        return text !== undefined ? text : fallback;
      }
    }
    if (!binding.includes(".") && !binding.startsWith("internal:") && !builtinBinding) {
      return binding;
    }
    const normalized = String(meta.label || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    if (binding?.startsWith("internal:")) {
      const now = new Date();
      if (normalized.includes("datum")) {
        return new Intl.DateTimeFormat("cs-CZ", { day: "numeric", month: "long" }).format(now);
      }
      if (normalized.includes("cas") || normalized.includes("aktualizace")) {
        return new Intl.DateTimeFormat("cs-CZ", { hour: "2-digit", minute: "2-digit" }).format(now);
      }
      if (normalized.includes("interval")) {
        const next = new Date(now.getTime() + 60 * 60 * 1000);
        const format = (date) => new Intl.DateTimeFormat("cs-CZ", { hour: "2-digit", minute: "2-digit" }).format(date);
        return `${format(now)}–${format(next)}`;
      }
      if (normalized.includes("svatek")) {
        return CZECH_NAME_DAYS[now.getMonth()][now.getDate() - 1] || fallback;
      }
      return fallback;
    }
    const state = binding ? this._hass?.states?.[binding] : null;
    const kind = this._templateSlotKind(meta.label, meta.icon);
    const weatherState = String(binding || "").startsWith("weather.");
    const weatherAttributes = state?.attributes || {};
    const climateState = String(binding || "").startsWith("climate.");
    let raw = state?.state;
    let forcedUnit = "";
    if (template?.id === "cz_spot_prices" && variableIndex === 5 && Number.isFinite(Number(raw))) {
      const intervals = this._czSpotIntervalCount(binding, state);
      return `${Math.round(Number(raw))} / ${intervals}`;
    }
    if (weatherState && normalized.includes("teplot")) {
      raw = weatherAttributes.temperature;
      forcedUnit = weatherAttributes.temperature_unit || "°C";
    } else if (weatherState && kind === "humidity") {
      raw = weatherAttributes.humidity;
      forcedUnit = "%";
    } else if (weatherState && kind === "wind_speed") {
      raw = weatherAttributes.wind_speed;
      forcedUnit = weatherAttributes.wind_speed_unit || "km/h";
    } else if (weatherState && kind === "pressure") {
      raw = weatherAttributes.pressure;
      forcedUnit = weatherAttributes.pressure_unit || "hPa";
    } else if (climateState && (kind === "temperature" || kind === "target_temperature")) {
      // A climate.* entity's own `state` is its HVAC mode ("heat", "off", ...),
      // never a number - "Cílová teplota" needs the `temperature` attribute
      // (the setpoint), "Teplota" needs `current_temperature` (what the
      // thermostat is actually reading right now). Neither is the raw state.
      raw = normalized.includes("cil")
        ? state?.attributes?.temperature
        : state?.attributes?.current_temperature;
      forcedUnit = state?.attributes?.temperature_unit || "°C";
    } else if (climateState && normalized.includes("vykon")) {
      // hvac_action is what the thermostat is doing right now (heating/idle/
      // off/...) - a much more useful "Výkon topení" than the HVAC *mode*
      // (heat/auto/off) the bare state would otherwise return.
      const action = String(state?.attributes?.hvac_action || "").toLowerCase();
      return { heating: "Topí", idle: "Klid", off: "Vypnuto", cooling: "Chladí", drying: "Vysouší", fan: "Ventilace" }[action] || fallback;
    } else if (kind === "forecast") {
      // The service-backed forecast, not the attribute Home Assistant removed.
      const tomorrow = this._templateForecast(binding)?.[1];
      const high = Number(tomorrow?.temperature);
      const low = Number(tomorrow?.templow);
      raw = Number.isFinite(high)
        ? `${Math.round(high)}° / ${Number.isFinite(low) ? Math.round(low) : "-"}°`
        : undefined;
    } else if (kind === "waste" && binding.startsWith("calendar.")) {
      // A calendar's own state is "on"/"off" - whether something is on right
      // now - which is what this slot used to print. What it wants is *when*
      // the next collection is, read from the calendar's events like
      // calendar.js does. automation.py (_waste_calendar_value) mirrors it.
      const events = this._templateCalendarEvents(binding);
      if (!Array.isArray(events)) return fallback;
      return this._templateWasteCalendarValue(events, normalized);
    } else if (kind === "nameday" && binding.startsWith("calendar.")) {
      // birthdays.js's "Další narozeniny" on a calendar: the person of the next
      // event ("Další" skips today's), not the calendar's on/off state.
      const events = this._templateCalendarEvents(binding);
      if (!Array.isArray(events)) return fallback;
      raw = events[normalized.includes("dals") ? 1 : 0]?.summary;
      if (!raw) return "–";
    } else if (kind === "calendar") {
      raw = this._templateCalendarEvents(binding)?.[0]?.summary;
    } else {
      const words = this._templateStateWords(binding, state, kind);
      if (words) return words;
    }
    if (raw === undefined || raw === null || ["", "unknown", "unavailable"].includes(String(raw).toLowerCase())) return fallback;
    // A timestamp or date sensor's state is an ISO string ("2026-10-22T18:40:
    // 00+00:00") - read raw it filled a footer with the machine form of a time.
    const stamp = typeof raw === "string" ? this._templateTimestampText(raw) : "";
    if (stamp) return stamp;
    const unit = String(forcedUnit || state?.attributes?.unit_of_measurement || "").trim();
    const numeric = Number(raw);
    const text = Number.isFinite(numeric)
      ? new Intl.NumberFormat("cs-CZ", { maximumFractionDigits: 2 }).format(numeric)
      : String(raw);
    let result = unit && !String(text).toLowerCase().endsWith(unit.toLowerCase()) ? `${text} ${unit}` : text;
    for (const u of ["°C", "%", "kW", "kWh", "hPa", "bar", "V", "A", "W", "l/min", "ppm", "°", "dBm", "EUR", "Kč"]) {
      const dupe = `${u} ${u}`;
      while (result.includes(dupe)) result = result.replaceAll(dupe, u);
    }
    return result;
  },

  // An ISO date or date-time state as a person would say it: "18:40" for
  // today, "zítra 18:40", "23. 10. 18:40", and a bare "23. 10." for a date.
  // "" when `value` is not one. automation.py (_format_timestamp_state) mirrors it.
  _templateTimestampText(value) {
    const text = String(value || "").trim();
    if (!/^\d{4}-\d{2}-\d{2}/.test(text)) return "";
    const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(text);
    const date = dateOnly
      ? new Date(Number(text.slice(0, 4)), Number(text.slice(5, 7)) - 1, Number(text.slice(8, 10)))
      : new Date(text);
    if (Number.isNaN(date.getTime())) return "";
    const day = `${date.getDate()}. ${date.getMonth() + 1}.`;
    if (dateOnly) return day;
    const clock = `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
    const today = new Date();
    const days = Math.round((new Date(date.getFullYear(), date.getMonth(), date.getDate()) - new Date(today.getFullYear(), today.getMonth(), today.getDate())) / 86400000);
    if (days === 0) return clock;
    if (days === 1) return `zítra ${clock}`;
    return `${day} ${clock}`;
  },

  // The value of waste.js's three slots off a calendar of collection days:
  // "První svoz"/"Druhý svoz" are the next two events as how far away they are,
  // "Termíny svozu" is the date of the one after them. `label` is the slot's
  // label with diacritics stripped.
  _templateWasteCalendarValue(events, label) {
    const dates = (Array.isArray(events) ? events : [])
      .map((event) => String(event?.start || ""))
      .map((start) => (/^\d{4}-\d{2}-\d{2}$/.test(start)
        ? new Date(Number(start.slice(0, 4)), Number(start.slice(5, 7)) - 1, Number(start.slice(8, 10)))
        : new Date(start)))
      .filter((date) => !Number.isNaN(date.getTime()));
    if (!dates.length) return "–";
    if (label.includes("termin")) {
      const date = dates[Math.min(2, dates.length - 1)];
      const weekday = new Intl.DateTimeFormat("cs-CZ", { weekday: "short" }).format(date).replace(/\./g, "").toLocaleLowerCase("cs");
      return `${weekday} ${date.getDate()}. ${date.getMonth() + 1}.`;
    }
    const date = dates[label.includes("druh") ? 1 : 0];
    if (!date) return "–";
    const today = new Date();
    const days = Math.round((new Date(date.getFullYear(), date.getMonth(), date.getDate()) - new Date(today.getFullYear(), today.getMonth(), today.getDate())) / 86400000);
    if (days <= 0) return "DNES";
    if (days === 1) return "ZÍTRA";
    return `za ${days} ${days < 5 ? "dny" : "dní"}`;
  },

  _czSpotIntervalCount(binding, state) {
    if (/15min/i.test(String(binding || ""))) return 96;
    const timestamps = Object.keys(state?.attributes || {})
      .filter((key) => key.startsWith("20") || key.includes("T"))
      .map((key) => Date.parse(key))
      .filter(Number.isFinite)
      .sort((left, right) => left - right);
    const gaps = timestamps.slice(1)
      .map((value, index) => (value - timestamps[index]) / 60000)
      .filter((minutes) => minutes > 0 && minutes <= 120)
      .sort((left, right) => left - right);
    const typicalGap = gaps.length ? gaps[Math.floor(gaps.length / 2)] : 60;
    return typicalGap < 45 ? 96 : 24;
  },

  _templateSeries(template, variableIndex, fallback) {
    const variable = template?.variables?.[variableIndex];
    if (!variable) return fallback;
    const meta = this._templateVariableMeta(variable, variableIndex);
    const binding = this._templateBinding(template, meta);
    if (!binding || binding.startsWith("internal:")) return fallback;
    const state = this._hass?.states?.[binding];
    if (!state) return fallback;
    // A daily total (water.js) is a sensor that resets every midnight, so no
    // attribute holds its past and the bare state is one number - the week
    // comes out of the recorder, one peak per day. Until that answers, or when
    // the entity has no history, the row is empty rather than a sample curve
    // drawn beside a real reading.
    const history = this._templateAutomationDeclarations(template)?.history;
    if (history?.daily && Number(history.variableIndex) === Number(variableIndex)) {
      return this._templateHistorySeries(binding, history.hours, history.points, true) || [];
    }
    const isTimestampOrHourKey = (key) => key.startsWith("20") || key.includes("T") || /^\d{1,2}:\d{2}$/.test(key) || !Number.isNaN(Date.parse(key));
    const timestampPrices = Object.fromEntries(
      Object.entries(state.attributes || {}).filter(([key, value]) => isTimestampOrHourKey(key) && Number.isFinite(Number(value)))
    );
    if (template?.id === "cz_spot_prices") {
      const entries = Object.entries(timestampPrices).sort(([left], [right]) => (left > right ? 1 : left < right ? -1 : 0));
      const intervalCount = this._czSpotIntervalCount(binding, state);
      const today = new Date();
      const sameLocalDay = (value) => {
        const date = new Date(value);
        return date.getFullYear() === today.getFullYear() && date.getMonth() === today.getMonth() && date.getDate() === today.getDate();
      };
      const todayPrices = entries.filter(([timestamp]) => sameLocalDay(timestamp)).map(([, value]) => Number(value)).filter(Number.isFinite);
      if (todayPrices.length > 1) return todayPrices.slice(0, intervalCount);
      const allPrices = entries.map(([, value]) => Number(value)).filter(Number.isFinite);
      if (allPrices.length > 1) return allPrices.slice(0, intervalCount);
    }
    const candidates = [
      timestampPrices,
      state.attributes?.today_prices,
      state.attributes?.today,
      state.attributes?.raw_today,
      state.attributes?.current_day,
      state.attributes?.values,
      state.attributes?.prices,
      state.attributes?.data,
      state.attributes?.history,
      state.state,
    ];
    for (const candidate of candidates) {
      let value = candidate;
      if (typeof value === "string") {
        try { value = JSON.parse(value); } catch (_err) { value = value.split(/[;,\s]+/); }
      }
      if (value && !Array.isArray(value) && typeof value === "object") value = Object.values(value);
      if (!Array.isArray(value)) continue;
      const numbers = value.map((item) => Number(typeof item === "object" ? item?.value ?? item?.price ?? item?.state ?? item?.cost ?? item?.czk ?? item?.eur : item)).filter(Number.isFinite);
      if (numbers.length > 1) return numbers.slice(-96);
    }
    return fallback;
  },

  // The fill (0-100) a ratio() gauge takes from variable `variableIndex`.
  //
  // It used to parse the *display text* ("3 250 W"), and Intl's no-break-space
  // thousands separator ended the number after the "3" - a 3 % ring for a
  // 3.25 kW inverter. The bound entity's own state is read instead, and a
  // template can declare in `automation.ratio` how a power reading maps to a
  // fill (`source: "power"`, `full` = watts for a full ring), because "3250"
  // clamped to 0-100 is a full ring for anything above 100 W, and a kW sensor
  // would fill at 1/1000 of that. automation.py (_ratio_percent) does the same.
  _templatePercent(template, variableIndex, fallback = 0) {
    const variable = template?.variables?.[variableIndex];
    const meta = variable ? this._templateVariableMeta(variable, variableIndex) : null;
    const binding = meta ? String(this._templateBinding(template, meta) || "") : "";
    const state = binding.includes(".") && !binding.startsWith("internal:") && !binding.startsWith("literal:")
      ? this._hass?.states?.[binding]
      : null;
    const clamp = (value) => Math.max(0, Math.min(100, value));
    const declared = (this._templateAutomationDeclarations(template)?.ratio || [])
      .find((entry) => Number(entry.variableIndex) === Number(variableIndex));
    const reading = Number(state?.state);
    if (state && declared?.source === "power" && Number(declared.full) > 0 && Number.isFinite(reading)) {
      const unit = String(state.attributes?.unit_of_measurement || "W").trim().toLowerCase();
      const watts = reading * ({ w: 1, kw: 1000, mw: 1e6, gw: 1e9 }[unit] || 1);
      return clamp(watts / Number(declared.full) * 100);
    }
    if (state && String(state.state ?? "").trim() !== "" && Number.isFinite(reading)) return clamp(reading);
    const raw = String(this._templateDisplayValue(template, variableIndex, fallback)).replace(/\s/g, "").replace(",", ".");
    const match = raw.match(/-?\d+(?:\.\d+)?/);
    const numeric = match ? Number(match[0]) : Number(fallback);
    return clamp(Number.isFinite(numeric) ? numeric : Number(fallback) || 0);
  },

  _templateVariableMeta(variable, index = 0) {
    // A third element declares what the slot actually holds when its label
    // cannot say so: an icon variable takes an mdi name rather than a reading,
    // so it gets the designer's own gallery instead of a bare text box - and no
    // entity picker at all, because no entity produces an icon name.
    const [icon, label, valueKind] = variable;
    const normalized = String(label || "").toLocaleLowerCase("cs");
    // Word-bounded, not a bare substring test: "čas" as a plain .includes()
    // also matches inside "počasí" ("po-ČAS-í"), which silently turned
    // weather.js's "Stav počasí" into an internal/automatic slot - it could
    // never be bound to an entity at all and always showed its static
    // design-time fallback text, in a manual send as much as an automatic
    // refresh.
    const paddedLabel = ` ${normalized} `;
    const automatic = ["čas", "datum", "aktualizace", "cenový interval", "svátek"].some((part) => paddedLabel.includes(` ${part} `));
    const descriptions = {
      teplota: "Senzor teploty místnosti nebo venkovního prostoru.",
      vlhkost: "Senzor relativní vlhkosti vzduchu nebo půdy.",
      vítr: "Senzor rychlosti větru.",
      tlak: "Senzor atmosférického tlaku.",
      signál: "Síla signálu vybraného zařízení.",
      baterie: "Stav baterie zařízení v procentech.",
      cena: "Senzor aktuální ceny nebo tarifu.",
      výkon: "Senzor okamžitého výkonu.",
      spotřeba: "Senzor spotřeby za zvolené období.",
      stav: "Entita, jejíž aktuální stav chcete zobrazit.",
      program: "Entita se stavem aktuálního programu.",
      osoba: "Osoba nebo tracker přítomnosti.",
      událost: "Kalendářová entita s nejbližší událostí.",
    };
    const descriptionKey = Object.keys(descriptions).find((key) => normalized.includes(key));
    return {
      icon,
      label,
      key: `${index}-${String(label || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
      automatic,
      valueKind: String(valueKind || ""),
      description: valueKind === "icon"
        ? "Vyberte ikonu z knihovny Designeru."
        : automatic
          ? "Interní údaj Home Assistantu – není potřeba vybírat vlastní entitu."
          : descriptions[descriptionKey] || `Vyberte entitu Home Assistantu, která poskytuje hodnotu „${label}“.`,
    };
  },

  // What a template slot is actually asking for, independent of how its label reads.
  // Matching on label text alone picked the wrong entity constantly - "Teplota"
  // matched anything containing "teplo", the heating switch included - because a
  // name is a description while a device_class is a declaration.
  _templateSlotKind(label, icon = "") {
    const text = `${label} ${icon}`.toLocaleLowerCase("cs");
    const has = (...needles) => needles.some((needle) => text.includes(needle));
    if (has("akce", "sleva")) return "sale";
    if (has("název zboží", "zboží")) return "product";
    if (has("původní cena")) return "monetary";
    if (has("jednotková cena")) return "monetary";
    if (has("kód")) return "barcode";
    if (has("skladem", "zásob")) return "stock";
    if (has("předpově")) return "forecast";
    if (has("počas")) return "weather";
    if (has("narozenin")) return "nameday";
    if (has("událost", "kalend")) return "calendar";
    if (has("svátek")) return "nameday";
    // A person.*/device_tracker.* entity's *state* is always "home"/"not_home" -
    // never a name - so a slot asking for a name ("Osoby", "Jméno") and one
    // asking for a status ("Přítomnost", "Stav osoby") need different kinds:
    // only the status kind should read the entity's state, the name kind has
    // to read its friendly_name instead (see _templateStateWords).
    if (has("jméno")) return "person_name";
    if (has("osob") && !has("stav")) return "person_name";
    if (has("osob", "přítom")) return "person_status";
    if (has("cílov")) return "target_temperature";
    if (has("teplot", "termostat")) return "temperature";
    if (has("vlhkost")) return "humidity";
    if (has("tlak")) return "pressure";
    // "Úspora CO₂" (solar's cumulative kilograms saved) is a completely
    // different physical quantity from a device_class carbon_dioxide sensor
    // (a live ppm air-quality reading) despite sharing the words "CO₂" - a
    // plain sensor is the honest target, not a demand for a ppm sensor.
    if (has("úspora")) return "generic";
    if (has("co₂", "co2")) return "carbon_dioxide";
    if (has("pm2", "aqi", "kvalit")) return "air_quality";
    if (has("bateri")) return "battery";
    if (has("signál")) return "signal_strength";
    // "cena" alone misses its own adjective form: cz_spot_prices' "Cenový
    // průběh dnes" (the chart series feed) contains "cenov", never the bare
    // noun stem "cena" - so it fell all the way through to generic and lost
    // the monetary device_class/unit hint that actually finds the right
    // sensor automatically.
    if (has("cena", "cenov", "tarif", "minimum")) return "monetary";
    // A thermostat's "Výkon topení" is what the heating is doing (hvac_action
    // of a climate.* entity, or a valve position) - not the inverter's watts
    // that "výkon" alone would send it looking for.
    if (has("topení")) return "heating_power";
    if (has("výkon")) return "power";
    // "výrob" alone (solar's "Výroba …"), not "spotřeb" - that word is shared
    // with the water template's "Spotřeba vody …" labels below, and checking
    // it here first used to steal that match before "vod" ever got a turn.
    if (has("výrob")) return "energy";
    // "Další zálivka" (garden's *next scheduled watering time*) used to also
    // match here via a "zálivk" keyword - but that is a schedule, not a water
    // *consumption* reading, so it needs a timestamp/duration sensor instead
    // (matched separately below with the rest of the "next X" slots).
    // Word-initial only: "původu" (price's "Země původu") contains "vod" too.
    if (/(^|[^\p{L}])vod/u.test(text)) return "water";
    if (has("svoz", "odpad", "popelnic")) return "waste";
    if (has("zastáv", "odjezd", "link", "spoj")) return "transport";
    if (has("vzdálenost")) return "distance";
    if (has("vít")) return "wind_speed";
    if (has("světl")) return "light";
    if (has("zám")) return "lock";
    if (has("dveř")) return "door";
    if (has("okn")) return "window";
    if (has("pohyb")) return "motion";
    if (has("alarm", "režim")) return "alarm";
    if (has("zásilk", "sledovac", "doruč")) return "shipment";
    // "Položky"/"Splněné" bind one item's *name text* (see shopping.js's
    // design - a checklist row's label), not a reference to a whole todo
    // list - a todo.* entity's own state is a number (items left), which
    // would show as the item's name if suggested here. A "remaining count"
    // wording is the one case that really does want the list entity itself.
    // The full phrase "počet zbývajících", not a bare "zbývaj" stem: that stem
    // is also the start of washer's "Zbývající čas" and must still fall through
    // to the timestamp check below rather than be caught here.
    if (has("počet zbývajících")) return "todo_count";
    // The list entity itself, not one item's name. Has to be tested before the
    // todo_item line below, whose bare "seznam" stem also matches this label.
    if (has("nákupní seznam", "úkolovník")) return "todo_list";
    if (has("položk", "splněn", "seznam")) return "todo_item";
    if (has("program")) return "program";
    if (has("věk", "číslo")) return "generic";
    // Requires the full "zbývající čas" phrase, not the bare "zbývaj" stem -
    // that stem alone also shows up in the shopping template's "Počet
    // zbývajících" (a remaining-items count, not a duration), which used to
    // get misclassified as a timestamp/duration sensor because of it.
    // "zálivk" (garden's "Další zálivka") belongs here too - see the comment
    // by the water kind above for why it moved.
    // "aktualiz" (presence's "Aktualizace") is a last-updated timestamp, same
    // shape as the others on this line - it fell through to generic only
    // because none of the existing stems happened to cover that word.
    // "Další změna"/"Další zálivka" is the next *scheduled* switch of one
    // particular device - not any timestamp sensor at all (the washing
    // machine's finish time used to be offered for both).
    if (has("další změn", "další zálivk")) return "next_change";
    if (has("zbývající čas", "dokonč", "změn", "zálivk", "aktualiz")) return "timestamp";
    return "generic";
  },

  // Domains and device classes each kind accepts. A declared device_class outranks
  // any keyword match in the score below, which is what makes the binding reliable
  // on an installation whose entities are not named in Czech.
  _templateSlotTargets(kind) {
    const targets = {
      forecast: { domains: ["weather"] },
      weather: { domains: ["weather"] },
      radar: { domains: ["camera", "sensor"] },
      camera: { domains: ["camera", "sensor"] },

      calendar: { domains: ["calendar"] },
      person_name: { domains: ["person", "device_tracker"] },
      person_status: { domains: ["person", "device_tracker"] },
      temperature: { domains: ["sensor", "climate"], classes: ["temperature"] },
      // The setpoint is an attribute of a thermostat (_templateDisplayValue
      // reads it off climate.*); a plain temperature sensor has none, and
      // would only print the room temperature a second time as the "target".
      target_temperature: { domains: ["climate", "sensor", "input_number", "number"], keywords: ["cil", "target", "setpoint", "nastav", "desired"], needKeyword: false },
      humidity: { domains: ["sensor"], classes: ["humidity", "moisture"] },
      carbon_dioxide: { domains: ["sensor"], classes: ["carbon_dioxide"] },
      air_quality: { domains: ["sensor"], classes: ["aqi", "pm25"] },
      battery: { domains: ["sensor"], classes: ["battery"] },
      signal_strength: { domains: ["sensor"], classes: ["signal_strength"] },
      monetary: { domains: ["sensor"], classes: ["monetary"], units: ["kč", "czk", "eur", "/kwh"] },
      power: { domains: ["sensor"], classes: ["power"], units: ["kw", "w"] },
      // `keywords`, when given, replace the words taken from the slot's label.
      heating_power: { domains: ["climate", "sensor"], keywords: ["topen", "heat", "valve", "ventil", "radiat"] },
      energy: { domains: ["sensor"], classes: ["energy"], units: ["kwh", "wh", "mwh"] },
      water: { domains: ["sensor"], classes: ["water"], units: ["l", "m³"] },
      // Neither has a dedicated device_class - waste collection and transit
      // departures almost always come from a community integration, most
      // commonly exposed as a plain sensor (or a calendar entity for waste
      // schedules), so keyword matching against the entity id/name carries
      // more of the score here than for classes above.
      waste: { domains: ["calendar", "sensor"], keywords: ["svoz", "odpad", "popelnic", "kontejner", "waste", "trash", "garbage"] },
      transport: { domains: ["sensor"] },
      distance: { domains: ["sensor"], classes: ["distance"] },
      wind_speed: { domains: ["sensor"], classes: ["wind_speed"] },
      pressure: { domains: ["sensor"], classes: ["atmospheric_pressure", "pressure"] },
      light: { domains: ["light", "switch"] },
      lock: { domains: ["lock"] },
      door: { domains: ["binary_sensor", "cover"], classes: ["door", "garage_door", "opening"] },
      window: { domains: ["binary_sensor", "cover"], classes: ["window", "opening"] },
      motion: { domains: ["binary_sensor"], classes: ["motion", "occupancy", "presence"] },
      alarm: { domains: ["alarm_control_panel"] },
      // A todo.* list entity's own state is a number (items left) - the right
      // fit for a "how many remain" slot, but the wrong fit for a slot that
      // wants one item's name as text.
      todo_item: { domains: ["input_text", "sensor"] },
      todo_count: { domains: ["todo", "sensor", "input_number"] },
      // The list itself. Only a todo.* entity can answer todo.get_items, so
      // unlike todo_count there is nothing else worth offering here.
      todo_list: { domains: ["todo"] },
      program: { domains: ["sensor", "select", "vacuum", "humidifier"] },
      timestamp: { domains: ["sensor", "input_datetime"], classes: ["timestamp", "duration"] },
      next_change: { domains: ["sensor", "input_datetime"], keywords: ["zmen", "zaliv", "irrig", "sprinkl", "next", "dalsi", "schedul", "plan"], needKeyword: true },
      shipment: { domains: ["sensor"] },
      nameday: { domains: ["sensor", "calendar"] },
      // A promotion is a decision, so the entity that carries it is a helper the
      // shop can flip - or a binary sensor fed by the till system.
      sale: { domains: ["input_boolean", "binary_sensor", "switch"] },
      product: { domains: ["input_text", "sensor"] },
      barcode: { domains: ["input_text", "sensor"] },
      stock: { domains: ["sensor", "input_number"] },
      generic: { domains: ["sensor", "binary_sensor", "input_number", "input_text"] },
    };
    return targets[kind] || targets.generic;
  },

  _suggestTemplateEntity(meta, templateId = "") {
    const states = this._hass?.states || {};
    const entries = Object.entries(states)
      .filter(([entityId]) => !this._isDratekDisplayDiagnosticEntity(entityId));
    if (!entries.length) return "";
    const kind = this._templateSlotKind(meta.label, meta.icon);
    const { domains = [], classes = [], units = [], keywords: kindKeywords = null, needKeyword = false } = this._templateSlotTargets(kind);
    // The heating page is about one thermostat: its room temperature, its
    // setpoint and its output all live on the same climate.* entity (see the
    // setup steps in thermostat.js), so a temperature sensor from another room
    // is never the better answer for those slots.
    if (templateId === "thermostat" && ["temperature", "target_temperature", "heating_power"].includes(kind)) {
      const climate = entries.map(([entityId]) => entityId).filter((entityId) => entityId.startsWith("climate.")).sort()[0];
      if (climate) return climate;
    }
    const strip = (value) => String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    // A UI label like "CPU" or "RAM" is the abbreviation a person reads, but
    // Home Assistant's own core System Monitor integration names its entities
    // by the English word instead ("Processor use", "Memory use") - so the
    // plain keyword match below saw zero overlap and this fell back to
    // manual selection even though the right entity was sitting right there.
    // server.js's own setup guide already calls this out as a known gap; this
    // is what actually closes it instead of just warning about it.
    const SYNONYMS = { cpu: ["processor"], ram: ["memory"], disk: ["storage"] };
    const keywords = kindKeywords || strip(meta.label).split(/\s+/).filter((word) => word.length > 2)
      .flatMap((word) => [word, ...(SYNONYMS[word] || [])]);
    // Domains that hold arbitrary measurements. A domain match there says
    // nothing about *what* is measured - sensor.aqi is a sensor, and so is the
    // transport, parcel and thermostat slot's idea of one.
    const SHARED_DOMAINS = new Set(["sensor", "binary_sensor", "input_number", "input_text", "input_boolean", "number", "select", "switch"]);
    const scored = entries.map(([entityId, state]) => {
      const domain = entityId.split(".")[0];
      const attributes = state?.attributes || {};
      let score = 0;
      let keywordHit = false;
      // Evidence that this entity is what the slot is about, as opposed to
      // merely living in a domain the slot can read.
      let strong = false;
      if (domains.includes(domain)) {
        score += 6;
        if (!SHARED_DOMAINS.has(domain)) strong = true;
      }
      if (classes.length && classes.includes(String(attributes.device_class || ""))) { score += 10; strong = true; }
      if (units.length && units.some((unit) => strip(attributes.unit_of_measurement).includes(strip(unit)))) { score += 4; strong = true; }
      keywords.forEach((word) => {
        if (strip(`${entityId} ${attributes.friendly_name || ""}`).includes(word)) { score += 3; keywordHit = true; strong = true; }
      });
      if ([attributes.values, attributes.prices, attributes.data, attributes.history].some(Array.isArray)) score += 2;
      // An unavailable entity renders as its fallback anyway, so anything live is
      // a better binding than one that will show nothing.
      if (["unavailable", "unknown"].includes(String(state?.state).toLowerCase())) score -= 5;
      // Waste collection and name days live on calendar entities too, and a
      // calendar is a calendar - the family's, the birthdays', the bins'. For
      // these kinds only the one that is *about* the slot may be taken.
      if (["waste", "nameday"].includes(kind) && domain === "calendar" && !keywordHit) strong = false;
      if (needKeyword && !keywordHit) strong = false;
      return { entityId, score, keywordHit, strong };
    }).filter((entry) => entry.strong)
      .sort((a, b) => b.score - a.score || a.entityId.localeCompare(b.entityId));
    const best = scored[0];
    if (!best || best.score < 6) return "";
    // "generic" has no device_class to lean on, so its domain list (sensor,
    // binary_sensor, input_number, input_text) is broad enough that a bare
    // domain match is close to no signal at all - on a real install with
    // dozens of sensors, that used to silently wire a slot to an unrelated
    // entity just because it sorted first alphabetically among same-score
    // candidates, which is worse than leaving it unbound: a wrong answer
    // reads as configured when it is not. Require at least one keyword hit
    // (a word from the slot's own label found in the entity's id/name)
    // before trusting a generic-kind guess enough to auto-apply it.
    if (kind === "generic" && classes.length === 0 && !best.keywordHit) return "";
    return best.entityId;
  },

  _templateBinding(template, meta) {
    const overrideKey = `${template?.id}:${meta.key}`;
    if (Object.prototype.hasOwnProperty.call(this._templateAutomationBindingOverrides || {}, overrideKey)) {
      return this._templateAutomationBindingOverrides[overrideKey];
    }
    const device = (typeof this._device === "function" ? this._device() : null);
    const address = String(device?.address || this._selectedDeviceAddress || "").toUpperCase();
    const draftBindings = this._deviceDrafts?.[address]?.bindings || {};
    if (draftBindings[meta.key] !== undefined) return draftBindings[meta.key];
    if (draftBindings[`${template?.id}:${meta.key}`] !== undefined) return draftBindings[`${template?.id}:${meta.key}`];

    const key = `${template?.id}:${meta.key}`;
    if (Object.prototype.hasOwnProperty.call(this._displayTemplateBindings || {}, key)) {
      const stored = this._displayTemplateBindings[key];
      // Entity ids can change when the integration is recreated or translated.
      // A stale saved id must not permanently suppress fresh auto-discovery.
      if (template?.id === "cz_spot_prices") {
        if (stored && this._hass?.states?.[stored]) return stored;
      } else if (stored !== undefined && stored !== "") {
        return stored;
      }
    }
    if (template?.id === "cz_spot_prices") {
      const index = Number(String(meta.key || "").split("-", 1)[0]);
      return this._czSpotTemplateBindings()[index] || "";
    }
    // Wi-Fi credentials and price-tag fields are authored values first. Do
    // not guess the same generic sensor for title, price and code; the user can
    // still explicitly choose an entity in the selector next to the text box.
    if (template?.manualValues) return "";
    return meta.automatic ? `internal:${meta.key}` : this._suggestTemplateEntity(meta, template?.id);
  },

  // The gallery an icon variable picks from: the designer's own set, so a sign
  // built here and one built by dropping an icon element in the designer can be
  // made to match. The free-text box stays underneath it - the gallery is the
  // easy road, not a fence around the thirty-six names in it.
  _renderTemplateIconChoices(bindingKey, current) {
    if (this._templateIconPickerKey !== bindingKey) return "";
    return `<div class="template-icon-gallery" role="listbox">${TEMPLATE_ICON_CHOICES.map(([icon, label]) => `
      <button type="button" role="option" aria-selected="${icon === current}" class="template-icon-choice ${icon === current ? "is-selected" : ""}"
        data-template-icon-choice="${this._escape(`${bindingKey}|${icon}`)}" title="${this._escape(label)}">
        <ha-icon icon="mdi:${this._escape(icon)}"></ha-icon><span>${this._escape(label)}</span>
      </button>`).join("")}</div>`;
  },

  // Swatches rather than a text box, for the same reason the icon slot gets a
  // gallery: the panel has exactly four inks, so every legal answer fits on one
  // row and typing one of them in is only a way of getting it wrong.
  _renderTemplatePlateSetting(bindingKey, current) {
    const chosen = String(current || "yellow").toLowerCase();
    return `<div class="template-plate-setting" role="listbox">${TEMPLATE_PLATE_CHOICES.map(([value, label, swatch]) => `
      <button type="button" role="option" aria-selected="${value === chosen}" class="template-plate-choice ${value === chosen ? "is-selected" : ""}"
        data-template-icon-choice="${this._escape(`${bindingKey}|${value}`)}" title="${this._escape(label)}">
        <i style="background:${swatch}"></i><span>${this._escape(label)}</span>
      </button>`).join("")}</div>
      <small class="template-plate-help">Žlutá na tříbarevném displeji vyjde černá - žlutý pigment tam není. Bílá znamená bez plochy, jen ikona na papíře.</small>`;
  },

  _renderTemplateIconSetting(bindingKey, meta, current) {
    const open = this._templateIconPickerKey === bindingKey;
    const known = TEMPLATE_ICON_CHOICES.find(([icon]) => icon === current);
    return `<div class="template-icon-setting">
      <button type="button" class="template-icon-current ${open ? "is-open" : ""}" data-template-icon-picker="${this._escape(bindingKey)}" aria-expanded="${open}">
        <ha-icon icon="mdi:${this._escape(current || meta.icon)}"></ha-icon>
        <span><strong>${this._escape(known ? known[1] : (current || "Vyberte ikonu"))}</strong><small>${this._escape(current || "z knihovny Designeru")}</small></span>
        <ha-icon icon="mdi:${open ? "chevron-up" : "chevron-down"}"></ha-icon>
      </button>
      ${this._renderTemplateIconChoices(bindingKey, current)}
      <label class="template-literal-setting"><span>Nebo název MDI ikony</span><input type="text" data-template-literal-value="${this._escape(bindingKey)}" value="${this._escape(current)}" placeholder="cart-outline"></label>
    </div>`;
  },

  _renderDisplayTemplateSurface(template, format, primary = false, slot = "primary", fillDisplay = false, templateSize = "small", autoFit = false, slotWidth = 0, slotHeight = 0) {
    const orientation = format === "wide" ? "landscape" : "portrait";
    // Lay the preview out at the panel's own pixel size whenever it is known.
    // _layoutTemplateSvg derives padding and font sizes from these numbers, so
    // guessing them means the preview shrinks text differently than the panel.
    const nativeWidth = Math.round(Number(slotWidth) || 0);
    const nativeHeight = Math.round(Number(slotHeight) || 0);
    const templateWidth = nativeWidth > 0 ? nativeWidth : (orientation === "landscape" ? 296 : 150);
    const templateHeight = nativeHeight > 0 ? nativeHeight : (orientation === "landscape" ? 150 : 296);
    const placement = this._templateCanvasPlacements?.[slot] || { x: 9, y: 9 };
    const placementX = fillDisplay ? Math.max(0, Math.min(4, Number(placement.x || 0))) : Number(placement.x || 0);
    const placementY = fillDisplay ? Math.max(0, Math.min(4, Number(placement.y || 0))) : Number(placement.y || 0);
    const selected = !autoFit && !fillDisplay && this._selectedTemplateCanvasSlot === slot;
    // A template that covers the whole panel has nowhere to be moved to, so it
    // is drawn edge to edge and offers neither the drag handle nor the outline.
    const fullBleed = fillDisplay && !autoFit;
    const placeable = !autoFit && !fullBleed;
    return `<div class="template-display-slot" data-template-display-slot="${slot}">
      <div class="display-template-surface template-canvas-item size-${templateSize === "large" ? "large" : "small"} format-${format === "wide" ? "wide" : "narrow"} is-${orientation} ${selected ? "is-selected" : ""} ${autoFit ? "is-auto-fit" : ""} ${fullBleed ? "is-full-bleed" : ""}" data-preview-template="${template.id}" data-template-canvas-slot="${slot}" ${placeable ? `tabindex="0" role="button" aria-label="Šablona ${this._escape(template.title)}. Kliknutím vyberte a tažením přesuňte."` : ""} style="--template-item-x:${placementX}%;--template-item-y:${placementY}%">
        <svg class="template-responsive-preview" viewBox="0 0 ${templateWidth} ${templateHeight}" preserveAspectRatio="${fillDisplay ? "none" : "xMidYMid meet"}" aria-hidden="true">
          <foreignObject x="0" y="0" width="${templateWidth}" height="${templateHeight}">
            <div xmlns="http://www.w3.org/1999/xhtml" class="template-responsive-preview-body">${this._templateSvgPreviewBody(template, templateWidth, templateHeight)}</div>
          </foreignObject>
        </svg>
        ${primary && (!autoFit || template.user_created) ? this._renderTemplateEditorOverlays(template, orientation, templateWidth / Math.max(1, templateHeight), templateWidth, templateHeight) : ""}
        ${placeable ? `<span class="template-canvas-selection-label">${this._escape(template.title)}</span>` : ""}
      </div>
    </div>`;
  },

  _batteryInfo(device) {
    const raw = Number(device.battery_raw ?? device.battery);
    const reportedVoltage = Number(device.battery_voltage);
    const voltage = Number.isFinite(reportedVoltage) && reportedVoltage > 0
      ? reportedVoltage
      : Number.isFinite(raw) && raw > 0
        ? (raw > 5 ? raw / 10 : raw)
        : NaN;
    const reportedPercent = device.battery_percent === null || device.battery_percent === undefined || device.battery_percent === "" ? NaN : Number(device.battery_percent);
    const percent = Number.isFinite(reportedPercent)
      ? Math.max(0, Math.min(100, Math.round(reportedPercent)))
      : this._cr2450Percent(voltage);
    return { voltage, percent };
  },

  _cr2450Percent(voltage) {
    if (!Number.isFinite(voltage)) return NaN;
    const curve = [[3.20, 100], [3.10, 96], [3.00, 85], [2.90, 55], [2.80, 20], [2.70, 8], [2.60, 4], [2.50, 2], [2.00, 0]];
    if (voltage >= curve[0][0]) return 100;
    if (voltage <= curve[curve.length - 1][0]) return 0;
    for (let index = 0; index < curve.length - 1; index++) {
      const [highVoltage, highPercent] = curve[index];
      const [lowVoltage, lowPercent] = curve[index + 1];
      if (voltage >= lowVoltage && voltage <= highVoltage) {
        const ratio = (voltage - lowVoltage) / (highVoltage - lowVoltage);
        return Math.round(lowPercent + ratio * (highPercent - lowPercent));
      }
    }
    return 0;
  },

  _formatBatteryVoltage(voltage) {
    if (!Number.isFinite(voltage)) return "-";
    const decimals = Math.abs(voltage * 10 - Math.round(voltage * 10)) < 0.000001
      ? 1
      : Math.abs(voltage * 100 - Math.round(voltage * 100)) < 0.000001 ? 2 : 3;
    return `${voltage.toFixed(decimals).replace(".", ",")} V`;
  },

  _signalClass(rssi) {
    const tone = signalState(rssi).tone;
    return tone === "ok" ? "good-signal" : tone === "warn" ? "warn-signal" : "bad-signal";
  },

  // The whole battery / signal readout: icon, words, exact values in title + aria-label.
  _batteryChip(device) {
    const battery = this._batteryInfo(device);
    return batteryChip(battery.percent, battery.voltage, Boolean(device.charging ?? device.battery_charging));
  },

  _formatTime(timestamp) {
    if (!timestamp) return "-";
    return new Date(Number(timestamp) * 1000).toLocaleString("cs-CZ", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });
  },

};
