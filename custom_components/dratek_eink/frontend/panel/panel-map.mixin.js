import { batteryChip, signalChip, batteryState, signalState, batteryIcon, signalIcon } from "./panel-status-icons.js?v=redesign-22";
// Connection map: a real map opened on the Home Assistant server location, where
// customers drag every gateway and display to where it really stands. Links are
// drawn from each display to the gateway (or Home Assistant Bluetooth) that
// serves it, coloured by signal strength; dropping a display on a gateway locks
// its route to that gateway.
//
// Leaflet is bundled in frontend/vendor/leaflet (no CDN). Its container lives in
// one element that survives the panel's re-renders - the page markup is replaced
// on every refresh, which would otherwise destroy the map and any drag in
// progress.
const METERS_PER_DEGREE = 111320;
const SNAP_PIXELS = 46;

export const mapMixin = {
  // Four tabs sit on top of Připojení (Gatewaye, Mapa připojení, Seznam, Podrobná mapa); the
  // last three are the same page with three views of the connections:
  //   mindmap  - the thought map of the published version: Home Assistant / Bluetooth and
  //              the gateways as bubbles, the displays around the gateway that serves them
  //              (zoom, pan, click a display to see all its routes, earlier seen routes)
  //   list     - every display under the gateway that serves it, with a lock that pins its
  //              route and drag and drop onto another gateway (the older "Klasické zobrazení")
  //   detailed - the real map with draggable positions
  // The switch itself is the sub navigation (panel-navigation.mixin.js); this._mapView keeps the choice.
  _mapViewValue() {
    return this._mapView === "list" || this._mapView === "detailed" ? this._mapView : "mindmap";
  },

  _renderConnectionRouteList(devices) {
    const groups = this._topologyGroups(devices);
    return `<div class="card connection-map-card map-route-list">
      <div class="section-title"><div><h2>Seznam s trasami</h2><small>Každý displej je pod gatewayí, přes kterou se obsluhuje. Zámek u displeje přepíná mezi automatickým výběrem nejsilnější trasy a ručním zamčením. Když displej přetáhnete na jinou gateway, zamkne se k ní.</small></div></div>
      ${this._renderTopology(devices, groups)}
    </div>`;
  },

  _renderConnectionMap(devices) {
    const view = this._mapViewValue();
    if (view === "detailed") return this._renderConnectionMapDetailed(devices);
    if (view === "list") return this._renderConnectionRouteList(devices);
    return `<div class="card connection-map-card is-graph-mode map-mindmap">${this._renderGatewayMindMap(devices)}</div>`;
  },

  _renderConnectionMapDetailed(devices) {
    const groups = this._topologyGroups(devices);
    const gatewayCount = groups.filter((group) => group.path?.type === "gateway").length;
    return `<div class="card connection-map-card studio-map">
      <div class="section-title"><div><h2>Mapa</h2><small>Ukazuje, přes co se který displej obsluhuje. Přetažením displeje na gateway ho k ní přiřadíte. Klepnutím na displej se dozvíte, jak je připojen.</small></div><span class="pill muted">${gatewayCount} ${gatewayCount === 1 ? "gateway" : "gatewayů"} · ${devices.length} ${devices.length === 1 ? "displej" : "displejů"}</span></div>
      <div class="map-toolbar">
        <span class="map-legend"><i class="ok"></i>silný signál<i class="mid"></i>dobrý signál<i class="bad"></i>slabý signál<i class="bt"></i>Bluetooth<i class="off"></i>nespojeno</span>
        <span class="grow"></span>
        <label class="map-check"><input type="checkbox" data-map-backup ${this._mapShowBackup ? "checked" : ""}>Ukázat i další možné trasy</label>
        <button type="button" class="map-btn" data-map-fit title="Zobrazit všechny uzly"><ha-icon icon="mdi:fit-to-screen-outline"></ha-icon>Zobrazit vše</button>
        <button type="button" class="map-btn" data-map-home title="Přejít na polohu Home Assistantu"><ha-icon icon="mdi:home-map-marker"></ha-icon>Domů</button>
      </div>
      <div class="map-stage" data-map-slot></div>
      <p class="map-note" data-map-note aria-live="polite">${this._mapNote || (devices.length ? "" : "Žádný displej se teď nehlásí (gateway je nejspíš offline nebo se hledání ještě nedokončilo). Uložené polohy zůstávají zachované a displeje se na mapě znovu objeví, jakmile je gateway uvidí.")}</p>
    </div>`;
  },

  async _ensureLeaflet() {
    if (window.L?.map) return window.L;
    if (!this._leafletPromise) {
      this._leafletPromise = new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = this._frontendAssetUrl("vendor/leaflet/leaflet.js");
        script.onload = () => (window.L?.map ? resolve(window.L) : reject(new Error("Leaflet se nenačetl.")));
        script.onerror = () => reject(new Error("Leaflet se nepodařilo stáhnout."));
        document.head.appendChild(script);
      });
    }
    return this._leafletPromise;
  },

  async _mapStyles() {
    if (this._mapCssText === undefined) {
      try {
        const response = await fetch(this._frontendAssetUrl("vendor/leaflet/leaflet.css"));
        this._mapCssText = response.ok ? await response.text() : "";
      } catch (_error) {
        this._mapCssText = "";
      }
    }
    return this._mapCssText;
  },

  _mapTileUrl() {
    return this._mapTilesFallback
      ? "https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}"
      : "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
  },

  _mapOffset(center, dxMeters, dyMeters) {
    const lat = center.lat + dyMeters / METERS_PER_DEGREE;
    const lng = center.lng + dxMeters / (METERS_PER_DEGREE * Math.max(0.2, Math.cos((center.lat * Math.PI) / 180)));
    return { lat, lng };
  },

  _mapNodes(devices) {
    const groups = this._topologyGroups(devices);
    const home = this._mapHome || { lat: 50.0755, lng: 14.4378 };
    const saved = this._mapPositions || {};
    const nodes = [];
    const hubs = groups.filter((group) => group.path?.type === "gateway" || group.path?.type === "local");
    const hubKey = (group) => (group.path?.type === "local" ? "ha" : `gw:${group.path.id}`);
    const place = (key, fallback) => saved[key] || fallback;
    const gateways = hubs.filter((group) => group.path.type === "gateway");
    hubs.forEach((group) => {
      const key = hubKey(group);
      let fallback = home;
      if (group.path.type === "gateway") {
        const index = gateways.indexOf(group);
        const angle = (index / Math.max(1, gateways.length)) * Math.PI * 2 - Math.PI / 2;
        fallback = this._mapOffset(home, Math.cos(angle) * 240, Math.sin(angle) * 240);
      }
      nodes.push({ key, kind: group.path.type === "local" ? "ha" : "gateway", group, position: place(key, fallback) });
    });
    groups.forEach((group) => {
      const hub = nodes.find((node) => node.group === group);
      const around = hub?.position || home;
      group.devices.forEach((entry, index) => {
        const total = Math.max(1, group.devices.length);
        const angle = (index / total) * Math.PI * 2;
        const key = `dev:${String(entry.device.address || "").toUpperCase()}`;
        nodes.push({
          key,
          kind: "device",
          device: entry.device,
          rssi: entry.rssi,
          hubKey: hub?.key || "",
          position: place(key, this._mapOffset(around, Math.cos(angle) * 85, Math.sin(angle) * 85 + 30)),
        });
      });
    });
    return nodes;
  },

  _mapSignalWord(rssi) {
    return signalState(rssi).word.toLowerCase();
  },

  // The sentence a customer reads after clicking a node: what it is connected to.
  _mapNodeSentence(node) {
    if (node.kind === "device") {
      const hub = this._mapMarkers?.get(node.hubKey)?.__node;
      const name = this._deviceTitle(node.device);
      if (!hub) return `${name} zatím není s ničím spojen.`;
      const via = hub.kind === "ha" ? "Bluetooth Home Assistantu" : hub.group.path.name || "gateway";
      return `${name} je připojen přes ${via} – ${this._mapSignalWord(node.rssi)}.`;
    }
    const count = node.group.devices.length;
    const name = node.kind === "ha" ? "Home Assistant (Bluetooth)" : node.group.path.name || "Gateway";
    return `${name} obsluhuje ${count} ${count === 1 ? "displej" : count >= 2 && count <= 4 ? "displeje" : "displejů"}.`;
  },

  _mapSignalColour(rssi) {
    // Leaflet needs a real colour, so read the same state tokens the icons use.
    const tone = signalState(rssi).tone;
    const token = { ok: "--ok", warn: "--warn", bad: "--bad", unknown: "--text-2" }[tone];
    const fallback = { ok: "#17794a", warn: "#c98a00", bad: "#c62828", unknown: "#8b98a5" }[tone];
    try { return getComputedStyle(this).getPropertyValue(token).trim() || fallback; } catch (_e) { return fallback; }
  },

  _mapNodeHtml(node) {
    const escape = (value) => this._escape(value);
    if (node.kind === "device") {
      const device = node.device;
      const locked = device.gateway_selection === "manual";
      const rssi = this._mapSignalWord(node.rssi);
      const hint = this._translateUiValue(`${locked ? "ručně přiřazen · " : ""}${rssi}`);
      return `<div class="mm-card mm-display" title="${escape(`${this._deviceTitle(device)} · ${hint}`)}"><div class="mm-thumb">${this._renderDevicePreview(device, "mini")}</div><div class="mm-label"><strong>${escape(this._deviceTitle(device))}</strong></div></div>`;
    }
    const icon = node.kind === "ha" ? "mdi:home-assistant" : "mdi:router-wireless";
    const name = node.kind === "ha" ? "Home Assistant" : node.group.path.name || "Gateway";
    return `<div class="mm-card mm-hub ${node.kind === "ha" ? "is-ha" : ""}"><span class="mm-hub-icon"><ha-icon icon="${icon}"></ha-icon></span><div class="mm-label"><strong>${escape(name)}</strong><small>${escape(this._translateUiValue(`${node.group.devices.length} ${node.group.devices.length === 1 ? "displej" : "displejů"}`))}</small></div></div>`;
  },

  async _mountConnectionMap() {
    const slot = this.shadowRoot?.querySelector("[data-map-slot]");
    if (!slot || this._activeTab !== "topology") return;
    try {
      const L = await this._ensureLeaflet();
      if (!this._mapPositionsLoaded && this._hass) {
        this._mapPositionsLoaded = true;
        try {
          const result = await this._hass.callWS({ type: "dratek_eink/map/get" });
          this._mapPositions = result?.positions || {};
          this._mapHome = result?.home || null;
        } catch (_error) {
          this._mapPositions = this._mapPositions || {};
        }
      }
      if (!this._mapHome) {
        const config = this._hass?.config || {};
        if (Number.isFinite(Number(config.latitude)) && Number.isFinite(Number(config.longitude))) {
          this._mapHome = { lat: Number(config.latitude), lng: Number(config.longitude) };
        }
      }
      const current = this.shadowRoot.querySelector("[data-map-slot]");
      if (!current) return;
      if (!this._mapHost) {
        const host = document.createElement("div");
        host.className = "map-host";
        const style = document.createElement("style");
        style.textContent = `${await this._mapStyles()}
:host([data-dratek-dark="true"]) .map-tiles{filter:invert(1) hue-rotate(180deg) brightness(.85) contrast(.9)}`;
        const canvas = document.createElement("div");
        canvas.className = "map-canvas";
        host.append(style, canvas);
        this._mapHost = host;
        const home = this._mapHome || { lat: 50.0755, lng: 14.4378 };
        const map = L.map(canvas, { zoomControl: true, maxZoom: 23, attributionControl: true }).setView([home.lat, home.lng], 19);
        // CARTO's basemaps now answer "API KEY REQUIRED", so the plain OpenStreetMap
        // tiles are used. They refuse browsers that send no referrer, hence
        // referrerPolicy "origin". Dark mode inverts them with a CSS filter.
        this._mapTiles = L.tileLayer(this._mapTileUrl(), {
          maxZoom: 23,
          maxNativeZoom: 19,
          referrerPolicy: "origin",
          className: "map-tiles",
          attribution: "© přispěvatelé OpenStreetMap",
        }).addTo(map);
        // If the browser cannot load OpenStreetMap tiles (blocked, offline, refused),
        // fall back to Esri's street map, which needs neither a key nor a referrer.
        let tileErrors = 0;
        this._mapTiles.on("tileerror", () => {
          tileErrors += 1;
          if (tileErrors !== 3 || this._mapTilesFallback) return;
          this._mapTilesFallback = true;
          this._mapTiles.setUrl("https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}");
          this._mapTiles.options.attribution = "Tiles © Esri";
          map.attributionControl.removeAttribution("© přispěvatelé OpenStreetMap");
          map.attributionControl.addAttribution("Tiles © Esri");
        });
        this._map = map;
        this._mapMarkers = new Map();
        this._mapLines = [];
        this._mapLayer = L.layerGroup().addTo(map);
        this._mapFitted = false;
      }
      if (this._mapHost.parentElement !== current) current.appendChild(this._mapHost);
      this._map.invalidateSize();
      if (this._mapTiles && this._mapTiles._url !== this._mapTileUrl()) this._mapTiles.setUrl(this._mapTileUrl());
      this._syncMapNodes(L);
    } catch (error) {
      this._mapNote = `Mapu se nepodařilo načíst: ${this._message(error)}`;
      const note = this.shadowRoot.querySelector("[data-map-note]");
      if (note) note.textContent = this._mapNote;
    }
  },

  _syncMapNodes(L) {
    const devices = this._result?.devices || [];
    const nodes = this._mapNodes(devices);
    const keep = new Set(nodes.map((node) => node.key));
    for (const [key, marker] of this._mapMarkers) {
      if (!keep.has(key)) { this._mapLayer.removeLayer(marker); this._mapMarkers.delete(key); }
    }
    nodes.forEach((node) => {
      let marker = this._mapMarkers.get(node.key);
      const html = this._mapNodeHtml(node);
      if (!marker) {
        marker = L.marker([node.position.lat, node.position.lng], {
          draggable: true,
          autoPan: true,
          icon: L.divIcon({ className: "mm-icon", html, iconSize: [0, 0] }),
        });
        marker.__html = html;
        marker.on("click", () => {
          const note = this.shadowRoot.querySelector("[data-map-note]");
          this._mapNote = this._mapNodeSentence(marker.__node);
          if (note) note.textContent = this._translateUiValue(this._mapNote);
        });
        marker.on("dragstart", () => { this._mapDragging = true; });
        marker.on("drag", () => this._drawMapLinks(L));
        marker.on("dragend", () => this._onMapDragEnd(marker.__key));
        marker.addTo(this._mapLayer);
        this._mapMarkers.set(node.key, marker);
      } else {
        if (marker.__html !== html) {
          marker.setIcon(L.divIcon({ className: "mm-icon", html, iconSize: [0, 0] }));
          marker.__html = html;
        }
        if (!this._mapDragging && !(this._mapPositions || {})[node.key]) marker.setLatLng([node.position.lat, node.position.lng]);
      }
      marker.__key = node.key;
      marker.__node = node;
    });
    this._drawMapLinks(L);
    // markers and the attribution are drawn by Leaflet after the page was translated
    this._applyUiLanguage?.(this._mapHost);
    if (!this._mapFitted && nodes.length) {
      // Fit only once the container has a real size; with none, Leaflet
      // would pick the lowest zoom (the whole world).
      const fitWhenSized = (attempts) => {
        this._map.invalidateSize();
        const size = this._map.getSize();
        if ((size.x < 50 || size.y < 50) && attempts > 0) { window.setTimeout(() => fitWhenSized(attempts - 1), 120); return; }
        this._mapFitted = true;
        this._fitMapToNodes(L);
      };
      this._mapFitted = "pending";
      fitWhenSized(20);
    }
  },

  _fitMapToNodes(L = window.L) {
    const points = [...this._mapMarkers.values()].map((marker) => marker.getLatLng());
    if (!points.length) return;
    if (points.length === 1) { this._map.setView(points[0], 19); return; }
    this._map.fitBounds(L.latLngBounds(points).pad(0.35), { maxZoom: 20, animate: false });
  },

  _drawMapLinks(L) {
    (this._mapLines || []).forEach((line) => this._mapLayer.removeLayer(line));
    this._mapLines = [];
    const markers = this._mapMarkers;
    for (const marker of markers.values()) {
      const node = marker.__node;
      if (node?.kind !== "device") continue;
      const device = node.device;
      const from = marker.getLatLng();
      const preferred = markers.get(node.hubKey);
      if (preferred) {
        const locked = device.gateway_selection === "manual";
        const bluetooth = preferred.__node?.kind === "ha";
        const offline = Boolean(this._displayIsOutOfRange?.(device));
        const line = L.polyline([from, preferred.getLatLng()], {
          color: offline ? "#8b98a5" : this._mapSignalColour(node.rssi),
          weight: locked ? 5 : 4,
          opacity: 0.9,
          dashArray: offline ? "10 8" : bluetooth ? "1 9" : null,
          lineCap: bluetooth && !offline ? "round" : "butt",
          interactive: false,
        });
        line.addTo(this._mapLayer);
        this._mapLines.push(line);
      }
      if (this._mapShowBackup) {
        (device.paths || []).forEach((path) => {
          const key = path.type === "local" ? "ha" : `gw:${path.id || path.gateway_id}`;
          if (key === node.hubKey) return;
          const hub = markers.get(key);
          if (!hub) return;
          const line = L.polyline([from, hub.getLatLng()], { color: "#8b98a5", weight: 2, opacity: 0.55, dashArray: "4 8", interactive: false });
          line.addTo(this._mapLayer);
          this._mapLines.push(line);
        });
      }
    }
  },

  async _onMapDragEnd(key) {
    const marker = this._mapMarkers.get(key);
    this._mapDragging = false;
    if (!marker || !this._hass) return;
    const point = marker.getLatLng();
    this._mapPositions = { ...(this._mapPositions || {}), [key]: { lat: point.lat, lng: point.lng } };
    try {
      await this._hass.callWS({ type: "dratek_eink/map/save", key, lat: point.lat, lng: point.lng });
    } catch (error) {
      this._mapNote = `Polohu se nepodařilo uložit: ${this._message(error)}`;
      const noteEl = this.shadowRoot?.querySelector("[data-map-note]");
      if (noteEl) noteEl.textContent = this._translateUiValue?.(this._mapNote) ?? this._mapNote;
    }
    const node = marker.__node;
    if (node?.kind === "device") {
      // Dropped on a gateway (or on Home Assistant): lock the display to it.
      const here = this._map.latLngToContainerPoint(point);
      let target = null;
      let best = SNAP_PIXELS;
      for (const [otherKey, other] of this._mapMarkers) {
        if (otherKey === key || other.__node?.kind === "device") continue;
        const distance = here.distanceTo(this._map.latLngToContainerPoint(other.getLatLng()));
        if (distance < best) { best = distance; target = other.__node; }
      }
      if (target) {
        const gatewayId = target.kind === "ha" ? "local" : String(target.group.path.id);
        const already = node.device.gateway_selection === "manual" && String(node.device.selected_gateway_id || "") === gatewayId;
        if (!already) {
          this._mapNote = `Displej ${this._deviceTitle(node.device)} je zamčený na ${target.kind === "ha" ? "Bluetooth Home Assistantu" : target.group.path.name || "gateway"}.`;
          await this._saveDeviceGateway(node.device.address, gatewayId);
          return;
        }
      }
    }
    this._render();
    this._paint();
  },

  _bindMapEvents() {
    const root = this.shadowRoot;
    root.querySelector("[data-map-fit]")?.addEventListener("click", () => { if (this._map) this._fitMapToNodes(); });
    root.querySelector("[data-map-home]")?.addEventListener("click", () => {
      if (!this._map) return;
      const home = this._mapHome || this._mapMarkers?.get("ha")?.getLatLng() || { lat: 50.0755, lng: 14.4378 };
      this._map.setView([home.lat, home.lng], 19);
    });
    root.querySelector("[data-map-backup]")?.addEventListener("change", (event) => {
      this._mapShowBackup = event.target.checked;
      if (window.L && this._map) this._drawMapLinks(window.L);
    });
  },
};
