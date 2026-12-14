// Načtení katalogu widgetů (index.json + <id>.json + icons.json) a vykreslení s cache.
// Specifikace jsou jediný zdroj pravdy sdílený s backendem (widget_specs.py).
import * as engine from "./engine.js?v=w3";

const BASE = new URL("./", import.meta.url);
// Specifikace aktuální generace interpretu jsou ve v2/. Složku widgets/*.json čte už jen backend,
// který ještě nebyl po aktualizaci restartován - proto zůstává beze změny.
const SPECS = new URL("v2/", BASE);
let specs = null;
let order = [];
let groups = [];
let categories = [];
let loading = null;
const cache = new Map();
const CACHE_MAX = 400;

export const widgetsReady = () => specs !== null;
export const widgetSpec = (id) => (specs ? specs[id] || null : null);
export const widgetList = () => order.map((id) => specs[id]).filter(Boolean);
export const widgetGroups = () => groups;
export const widgetCategories = () => categories;

export function loadWidgets() {
  if (loading) return loading;
  const fetchJson = async (name, base = SPECS) => {
    const response = await fetch(new URL(`${name}?v=${Date.now() >> 14}`, base), { cache: "no-cache" });
    if (!response.ok) throw new Error(`${name}: ${response.status}`);
    return response.json();
  };
  loading = (async () => {
    const [icons, index] = await Promise.all([fetchJson("icons.json", BASE), fetchJson("index.json")]);
    engine.setIcons(icons);
    const loaded = {};
    await Promise.all((index.widgets || []).map(async (id) => {
      try { const spec = await fetchJson(`${id}.json`); if (spec && spec.id === id && Array.isArray(spec.draw)) loaded[id] = spec; } catch (_error) { /* přeskočit rozbitý widget */ }
    }));
    order = (index.widgets || []).filter((id) => loaded[id]);
    groups = index.groups || [];
    categories = index.categories || [];
    specs = loaded;
    return specs;
  })().catch((error) => { loading = null; throw error; });
  return loading;
}

// Pro Node/testy a galerii: vlož hotová data.
export function setWidgets(map, list, icons) {
  specs = map; order = list; if (icons) engine.setIcons(icons);
}

export function renderWidget(element, ctx) {
  const spec = specs ? specs[element?.widget] : null;
  const w = Math.round(ctx.w), h = Math.round(ctx.h);
  if (!spec) return engine.errorSvg(Math.max(8, w), Math.max(8, h), ctx.origin || null, specs ? "Widget?" : "…", Boolean(ctx.bare));
  let key = "";
  try {
    const states = {};
    for (const cfg of Object.values(element.bindings || {})) { const id = cfg && cfg.entityId; if (id && ctx.states && ctx.states[id]) states[id] = ctx.states[id]; }
    key = JSON.stringify([spec.id, element.props, element.bindings, w, h, ctx.pal, ctx.lang, ctx.preview, ctx.bare, states, spec.time ? ctx.now : null, ctx.origin]);
    const hit = cache.get(key);
    if (hit !== undefined) return hit;
    ctx = { ...ctx, states };
  } catch (_error) { key = ""; }
  const svg = engine.renderWidget(spec, element, ctx);
  if (key) {
    cache.set(key, svg);
    if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
  }
  return svg;
}
export const widgetIcons = () => engine.iconMap();
