// Widgety v panelu: spojení interpretu (../widgets/engine.js) s editorem a odesláním.
// Prvek šablony: { type: "widget", widget: "<id>", props: {...}, bindings: { <slot>: { entityId, attribute, decimals, unit, mult, invert } }, x, y, w, h (% plátna) }.
// Staré prvky a bloky se nemění; widget jde stejnou cestou jako „komponenty“ (SVG -> bitmapa o přesné velikosti).
import { loadWidgets, widgetsReady, widgetSpec, widgetList, renderWidget } from "../widgets/registry.js?v=w3";
import { resolvePalette } from "./templates-v2/kit.js";
import { normalizeForecast, normalizeCalendar, normalizeTransit, priceSeries, historyBuckets, historyGrid } from "../widgets/data.js?v=w2";
import { legacyWidgetOf } from "./panel-widgets-legacy.js?v=w3";

export const widgetsMixin = {
  // Widgety uvnitř hotových šablon se použijí jen tehdy, když je umí i běžící backend (po restartu HA).
  // Do té doby se šablony kreslí postaru, aby ruční odeslání a automatická obnova vypadaly stejně.
  _featuresEnsure() {
    if (this._backendFeatures || !this._hass?.callWS) return this._featuresLoading || Promise.resolve(this._backendFeatures || null);
    if (this._featuresLoading) return this._featuresLoading;
    if (Date.now() - (this._backendFeaturesAt || 0) < 60000) return Promise.resolve(null);
    this._featuresLoading = Promise.resolve()
      .then(() => this._hass.callWS({ type: "dratek_eink/features" }))
      .then((result) => {
        this._backendFeatures = result || {};
        if (this._backendFeatures.template_widgets) {
          this._templateThumbnailMarkupCache?.clear?.();
          this._scheduleTemplateDataRepaint?.();
        }
        return this._backendFeatures;
      })
      .catch(() => null) // starší backend příkaz nezná; za minutu to panel zkusí znovu (po restartu HA)
      .finally(() => { this._featuresLoading = null; this._backendFeaturesAt = Date.now(); });
    return this._featuresLoading;
  },

  _templateWidgetsOn() {
    if (!this._backendFeatures) this._featuresEnsure();
    if (!this._backendFeatures?.template_widgets) return false;
    if (!widgetsReady()) { this._widgetsEnsure(); return false; }
    return true;
  },

  // Zdroj údaje šablony pro widget: napojená entita, ručně napsaná hodnota, nebo nic (ukázka).
  _templateWidgetSource(template, index) {
    const variable = template?.variables?.[index];
    if (!variable) return null;
    const binding = String(this._templateBinding(template, this._templateVariableMeta(variable, index)) || "").trim();
    if (!binding || binding.startsWith("internal:")) return null;
    if (binding.startsWith("literal:")) return { literal: binding.slice("literal:".length) };
    if (!binding.includes(".") || binding.startsWith("builtin:")) return { literal: String(this._templateDisplayValue(template, index, "")) };
    return { entityId: binding, unit: String(this._hass?.states?.[binding]?.attributes?.unit_of_measurement || "") };
  },

  // Widget šablony jako vnořené <svg> v souřadnicích šablony; "" = použít dosavadní kresbu (příliš malá plocha apod.).
  _templateWidgetMarkup(item, box, pal) {
    if (!this._templateWidgetsOn()) return "";
    const spec = widgetSpec(item?.widget);
    if (!spec || box.w < (spec.min?.[0] || 8) || box.h < (spec.min?.[1] || 8)) return "";
    return renderWidget(
      { widget: item.widget, props: item.props || {}, bindings: item.bindings || {} },
      { w: box.w, h: box.h, pal, states: this._widgetStates(item), now: this._widgetNow(), lang: "cs", preview: false, origin: [box.x, box.y] },
    );
  },

  // Před sestavením obrazu k odeslání: načíst katalog widgetů a počkat na historii grafů v šablonách.
  async _templateWidgetsPrepare(templates, width, height, layout) {
    await Promise.race([this._featuresEnsure(), new Promise((resolve) => setTimeout(resolve, 4000))]);
    if (!this._backendFeatures?.template_widgets) return;
    await this._widgetsLoad();
    const slots = this._displayTemplateLayoutSlots?.(layout, width, height) || [{ w: width, h: height }];
    const waiting = [];
    (templates || []).forEach((template, index) => {
      const slot = slots[index] || slots[0];
      if (!template || !slot) return;
      let rows = {};
      try { rows = this._templateGraphicRowBoxes(template, slot.w, slot.h); } catch (_error) { return; }
      for (const { row } of Object.values(rows)) {
        const item = row?.widget && typeof row.widget === "object" ? row.widget : null;
        if (!item) continue;
        for (const request of this._widgetHistoryRequests(widgetSpec(item.widget), item)) {
          this._widgetHistory(request);
          const promise = this._widgetHistoryPending?.get(this._widgetHistoryKey(request));
          if (promise) waiting.push(promise);
        }
      }
    });
    if (waiting.length) await Promise.race([Promise.all(waiting), new Promise((resolve) => setTimeout(resolve, 4000))]);
  },

  _widgetsEnsure() {
    if (widgetsReady() || this._widgetsLoading) return;
    this._widgetsLoading = true;
    loadWidgets().then(() => {
      this._widgetsLoading = false;
      this._widgetsRevision = (this._widgetsRevision || 0) + 1;
      try { this._render?.(); this._paint?.(); } catch (_error) { /* panel ještě není připravený */ }
    }).catch(() => { this._widgetsLoading = false; });
  },

  async _widgetsLoad() {
    try { await loadWidgets(); } catch (_error) { /* bez katalogu se widgety vykreslí jako chyba */ }
  },

  // SVG načtený jako obrázek nevidí písma stránky, proto se pro rastrování widgetů vloží Arimo přímo do SVG
  // (shoda s backendem, který kreslí stejným souborem). Načte se jednou.
  async _widgetFontStyle() {
    if (this._widgetFontCss !== undefined) return this._widgetFontCss;
    try {
      const response = await fetch(this._frontendAssetUrl("fonts/Arimo-wght.ttf"));
      const bytes = new Uint8Array(await response.arrayBuffer());
      let binary = "";
      for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      this._widgetFontCss = `<style>@font-face{font-family:"Arimo";font-weight:400 700;src:url(data:font/ttf;base64,${btoa(binary)}) format("truetype")}</style>`;
    } catch (_error) { this._widgetFontCss = ""; }
    return this._widgetFontCss;
  },

  _widgetSpec(id) { return widgetSpec(id); },
  _widgetList() { this._widgetsEnsure(); return widgetList(); },

  _widgetPalette() {
    try { return resolvePalette(this); } catch (_error) { return "bwr"; }
  },

  _widgetNow() {
    const d = new Date();
    return { y: d.getFullYear(), mo: d.getMonth() + 1, d: d.getDate(), h: d.getHours(), mi: d.getMinutes(), s: d.getSeconds(), wd: (d.getDay() + 6) % 7, ts: d.getTime() / 1000, off: -d.getTimezoneOffset() };
  },

  // Stavy jen vázaných entit ve tvaru, který čte engine (last_changed v sekundách); u grafů i řada z historie.
  _widgetStates(item) {
    const out = {};
    const states = this._hass?.states || {};
    for (const cfg of Object.values(item?.bindings || {})) {
      const id = cfg && String(cfg.entityId || "").trim();
      const s = id ? states[id] : null;
      if (s) out[id] = { state: s.state, attributes: s.attributes || {}, last_changed: Date.parse(s.last_changed) / 1000 };
      // Built-in weather (Open-Meteo) for a builtin:weather binding or a weather entity that is not available.
      if (id && this._builtinWeatherApplies(id) && (this._isBuiltinWeather(id) || String(out[id]?.state ?? "unavailable").toLowerCase() === "unavailable" || !out[id])) {
        const current = this._builtinWeather()?.current;
        if (current) {
          const attributes = { temperature_unit: "°C", wind_speed_unit: "km/h", pressure_unit: "hPa" };
          for (const key of ["temperature", "humidity", "wind_speed", "pressure"]) if (current[key] !== null && current[key] !== undefined) attributes[key] = current[key];
          out[id] = { state: current.condition || "unknown", attributes, last_changed: Date.now() / 1000 };
        }
      }
    }
    const spec = widgetSpec(item?.widget);
    for (const [slot, def] of Object.entries(spec?.slots || {})) {
      const entity = String(item?.bindings?.[slot]?.entityId || "").trim();
      if (!entity || !def.source) continue;
      const entry = out[entity] || { state: "unknown", attributes: {} };
      if (def.source === "prices") {
        const state = states[entity];
        entry.series = priceSeries(state?.attributes || {}, this._widgetNow(), -new Date().getTimezoneOffset());
      } else if (def.source !== "history") {
        const key = def.limit_from;
        const source = def.source === "forecast" ? (item.props?.mode === "hourly" ? "forecast_hourly" : "forecast_daily") : def.source;
        const limit = Math.max(1, Math.min(12, Number(item.props?.[key] ?? spec.props?.[key]?.default ?? 5) || 5));
        const items = this._widgetListData(source, entity, limit);
        if (items) entry.items = items;
      }
      out[entity] = entry;
    }
    for (const request of this._widgetHistoryRequests(spec, item)) {
      const series = this._widgetHistory(request);
      const entry = out[request.entity] || { state: "unknown", attributes: {} };
      out[request.entity] = series ? { ...entry, by_slot: { ...(entry.by_slot || {}), [request.slot]: series } } : entry;
    }
    return out;
  },

  // Které řady z historie widget potřebuje (dvojče widget_specs.history_requests).
  _widgetHistoryRequests(spec, item) {
    const history = spec?.history;
    const entries = Array.isArray(history) ? history : history ? [history] : [];
    const bindings = item?.bindings || {};
    const props = item?.props || {};
    const out = [];
    for (const entry of entries) {
      const number = (name, fallback) => {
        if (name in entry) return Math.trunc(Number(entry[name]));
        const key = entry[`${name}_from`];
        const fallbackValue = spec.props?.[key]?.default ?? fallback;
        const value = Number(props[key] ?? fallbackValue);
        return Math.trunc(Number.isFinite(value) ? value : Number(fallbackValue) || fallback);
      };
      let cfg = bindings[entry.slot] || {};
      if (cfg.rolling) continue;
      if (!String(cfg.entityId || "").trim() && entry.from) {
        if (cfg.values) continue;
        cfg = { entityId: bindings[entry.from]?.entityId, attribute: bindings[entry.from]?.attribute };
      }
      const entity = String(cfg.entityId || "").trim();
      if (!entity) continue;
      const hours = Math.max(1, Math.min(24 * 14, number("hours", 24) * (Number(entry.hours_mult) || 1)));
      const points = Math.max(2, Math.min(entry.agg === "grid" ? 168 : 96, number("points", 24)));
      let agg = entry.agg ?? (entry.agg_from ? (props[entry.agg_from] ?? spec.props?.[entry.agg_from]?.default) : "auto");
      const daily = agg !== "grid" && hours >= 168;
      if (!["mean", "max", "min", "delta", "grid"].includes(agg)) agg = daily ? "max" : "mean";
      out.push({ slot: entry.slot, entity, attribute: String(cfg.attribute || ""), hours, points, agg, daily });
    }
    return out;
  },

  // Řada z historie Home Assistantu (cache 5 minut). Stejné shlukování jako backend (_async_widget_history).
  _widgetHistory(request) {
    if (!this._hass?.callWS) return null;
    this._widgetHistoryCache ||= new Map();
    const attribute = request.attribute || (request.entity.startsWith("climate.") ? "current_temperature" : "");
    const key = this._widgetHistoryKey(request);
    const hit = this._widgetHistoryCache.get(key);
    if (hit && (hit.pending || Date.now() - hit.at < 300000)) return hit.series;
    const previous = hit?.series || null;
    this._widgetHistoryCache.set(key, { at: hit?.at || 0, series: previous, pending: true });
    if (this._widgetHistoryCache.size > 64) this._widgetHistoryCache.delete(this._widgetHistoryCache.keys().next().value);
    const end = Date.now() / 1000;
    const today = new Date(end * 1000);
    const cellStart = (day, hour) => new Date(today.getFullYear(), today.getMonth(), today.getDate() - 6 + day, hour).getTime() / 1000;
    const start = request.agg === "grid" ? cellStart(0, 0) : end - request.hours * 3600;
    const done = (series) => {
      this._widgetHistoryCache.set(key, { at: Date.now(), series: series || previous, pending: false });
      this._widgetHistoryPending?.delete(key);
      if (series) { this._templateThumbnailMarkupCache?.clear?.(); this._scheduleTemplateDataRepaint?.(); }
    };
    this._widgetHistoryPending ||= new Map();
    this._widgetHistoryPending.set(key, Promise.resolve()
      .then(() => this._hass.callWS({
        type: "history/history_during_period",
        start_time: new Date(start * 1000).toISOString(),
        entity_ids: [request.entity],
        minimal_response: !attribute,
        no_attributes: !attribute,
        significant_changes_only: false,
      }))
      .then((response) => {
        const rows = [];
        for (const entry of Array.isArray(response?.[request.entity]) ? response[request.entity] : []) {
          const raw = attribute ? (entry?.a?.[attribute] ?? entry?.attributes?.[attribute]) : (entry?.s ?? entry?.state);
          const stamp = entry?.lu ?? entry?.last_updated ?? entry?.lc ?? entry?.last_changed;
          const time = typeof stamp === "number" ? stamp : Date.parse(stamp) / 1000;
          const value = raw === null || raw === undefined || typeof raw === "boolean" || String(raw).trim() === "" ? NaN : Number(raw);
          if (Number.isFinite(value) && Number.isFinite(time)) rows.push([time, value]);
        }
        rows.sort((x, y) => x[0] - y[0]);
        const dayKey = (time) => { const d = new Date(time * 1000); return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); };
        done(request.agg === "grid" ? historyGrid(rows, end, cellStart) : historyBuckets(rows, start, end, request.points, request.agg, request.daily, dayKey));
      })
      .catch(() => done(null))); // bez recorderu zůstane stav „bez dat“
    return previous;
  },

  _widgetHistoryKey(request) {
    const attribute = request.attribute || (request.entity.startsWith("climate.") ? "current_temperature" : "");
    return `${request.entity}|${attribute}|${request.hours}|${request.points}|${request.agg}`;
  },

  // Starší prvek designeru (ukazatel, průběh, graf, signalizace) jako widget: kreslí ho tentýž interpret
  // jako backend, takže po automatické obnově vypadá stejně. Data uloženého prvku se nemění.
  _legacyWidget(item, forAutomation = false) {
    return legacyWidgetOf(this, item, forAutomation);
  },

  // Před rastrováním a před uložením automatizace: ikony starších signalizací musí být načtené.
  async _widgetPrepareIcons(items) {
    this._widgetIconPaths ||= new Map();
    const names = [...new Set((items || []).filter((item) => String(item?.type || item?.kind) === "signal" && item.icon).map((item) => String(item.icon)))];
    await Promise.all(names.map(async (name) => {
      if (this._widgetIconPaths.get(name) || !this._mdiIconPath) return;
      const resolved = await this._mdiIconPath(name);
      const paths = [...String(resolved?.inner || "").matchAll(/\sd="([^"]+)"/g)].map((m) => m[1]);
      if (paths.length) this._widgetIconPaths.set(name, paths.join(" "));
    }));
  },

  // Geometrie MDI ikony mimo katalog widgetů (starší signalizace, vlastní ikony); načte se přes ha-icon.
  _widgetIconPathFor(name) {
    this._widgetIconPaths ||= new Map();
    if (this._widgetIconPaths.has(name)) return this._widgetIconPaths.get(name);
    if (!this._mdiIconPath) return "";
    this._widgetIconPaths.set(name, "");
    Promise.resolve(this._mdiIconPath(name)).then((resolved) => {
      const paths = [...String(resolved?.inner || "").matchAll(/\sd="([^"]+)"/g)].map((m) => m[1]);
      if (paths.length) { this._widgetIconPaths.set(name, paths.join(" ")); this._scheduleTemplateIconRepaint?.(); }
      else this._widgetIconPaths.delete(name);
    }).catch(() => this._widgetIconPaths.delete(name));
    return "";
  },

  // Seznamová data (předpověď, kalendář, odjezdy): z cache, jinak se na pozadí dotáhnou a panel se překreslí.
  _widgetListData(source, entity, limit) {
    if ((source === "forecast_daily" || source === "forecast_hourly") && this._builtinWeatherApplies(entity)) {
      const rows = this._builtinWeatherEntries(source === "forecast_hourly" ? "hourly" : "daily");
      return rows ? normalizeForecast(rows, -new Date().getTimezoneOffset(), limit) : null;
    }
    this._widgetListCache ||= new Map();
    const key = `${source}|${entity}|${limit}`;
    const hit = this._widgetListCache.get(key);
    const fresh = hit && Date.now() - hit.at < 600000;
    if (!fresh && !hit?.pending && this._hass?.callWS) {
      this._widgetListCache.set(key, { at: hit?.at || 0, items: hit?.items || null, pending: true });
      const offset = -new Date().getTimezoneOffset();
      const call = (domain, service, data) => this._hass.callWS({ type: "call_service", domain, service, service_data: data, target: { entity_id: entity }, return_response: true });
      const task = source === "transit"
        ? this._hass.callWS({ type: "dratek_eink/transit/departures", stop_id: entity.replace(/^transit:/, ""), limit }).then((r) => normalizeTransit(r?.departures, limit))
        : source === "calendar"
          ? call("calendar", "get_events", { duration: { days: 30 } }).then((r) => normalizeCalendar(r?.response?.[entity]?.events, this._widgetNow(), offset, limit))
          : call("weather", "get_forecasts", { type: source === "forecast_hourly" ? "hourly" : "daily" }).then((r) => normalizeForecast(r?.response?.[entity]?.forecast, offset, limit));
      task.then((items) => { this._widgetListCache.set(key, { at: Date.now(), items, pending: false }); this._scheduleTemplateDataRepaint?.(); })
        .catch(() => { this._widgetListCache.set(key, { at: Date.now(), items: hit?.items || null, pending: false }); });
    }
    return hit?.items || null;
  },

  // SVG widgetu o rozměru w x h px displeje. `bare` = bez xmlns/width/height (dosadí je odeslání nebo CSS).
  _widgetSvg(item, w, h, options = {}) {
    this._widgetsEnsure();
    const lang = this._uiLanguage?.() === "en" ? "en" : "cs";
    return renderWidget(
      { widget: item.widget, props: item.props || {}, bindings: item.bindings || {} },
      { w, h, pal: options.pal || this._widgetPalette(), states: this._widgetStates(item), now: this._widgetNow(), lang, preview: Boolean(options.preview), bare: options.bare !== false },
    );
  },

  // Volá _renderTemplateComponentSvg (plátno, miniatury, odeslání) pro type "widget".
  _renderWidgetComponent(item, canvasWidth, canvasHeight) {
    const w = Math.max(8, Math.round((Math.max(1, Number(canvasWidth) || 296) * (Number(item.w) || 20)) / 100));
    const h = Math.max(8, Math.round((Math.max(1, Number(canvasHeight) || 128) * (Number(item.h) || 12)) / 100));
    return this._widgetSvg(item, w, h);
  },

  // Widget se po automatickém obnovení kreslí na backendu (živý), když má vázanou entitu nebo je závislý na čase.
  _widgetIsLive(item) {
    const spec = widgetSpec(item?.widget);
    if (spec?.time) return true;
    return Object.values(item?.bindings || {}).some((cfg) => cfg && String(cfg.entityId || "").trim());
  },

  // Obdélník prvku v pixelech displeje se stejným zaokrouhlením, jakým ho kreslí ruční odeslání
  // (_templateOverlayBox + _paintTemplateOverlays); jinak se po obnově widget o pixel liší.
  _widgetPixelBox(item, slot) {
    const at = (value, origin, extent) => Math.round(origin + (Number(value || 0) / 100) * extent);
    const size = (value, extent) => Math.max(8, Math.round((Number(value || 2) / 100) * extent));
    return { x: at(item.x, slot.x, slot.w), y: at(item.y, slot.y, slot.h), w: size(item.w, slot.w), h: size(item.h, slot.h) };
  },

  _widgetAutomationBinding(item, id, x, y, w, h) {
    const slots = {};
    for (const [key, cfg] of Object.entries(item.bindings || {})) {
      if (!cfg) continue;
      const entityId = String(cfg.entityId || "").trim();
      const fixed = (cfg.value !== undefined && cfg.value !== null && cfg.value !== "") || (cfg.values !== undefined && cfg.values !== null && String(cfg.values) !== "");
      if (!entityId && !fixed) continue;
      const slot = entityId
        ? { entityId, attribute: String(cfg.attribute || ""), decimals: cfg.decimals ?? null, unit: cfg.unit ?? "", mult: cfg.mult ?? null, invert: Boolean(cfg.invert) }
        : { value: cfg.value ?? null, values: cfg.values ?? null, decimals: cfg.decimals ?? null, unit: cfg.unit ?? "", invert: Boolean(cfg.invert), name: String(cfg.name || "") };
      for (const extra of ["name", "no_unit", "on_mode", "rolling", "group"]) if (cfg[extra] !== undefined) slot[extra] = structuredClone(cfg[extra]);
      slots[key] = slot;
    }
    return {
      id, type: "widget", widget: String(item.widget || ""), props: structuredClone(item.props || {}), slots,
      palette: this._widgetPalette(), lang: this._uiLanguage?.() === "en" ? "en" : "cs",
      x, y, w, h, fallback: "{}",
    };
  },
};
