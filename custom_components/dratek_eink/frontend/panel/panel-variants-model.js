// Barevné varianty šablon - datový model (čisté funkce bez DOM, testují se v Node).
//
// Šablona má základní podobu (editor_elements + element_adjustments) a volitelně pole
//   palette_variants: { "<paleta>": { elements: { id: změny }, hidden: [id], added: [prvek], order: [id], adjustments: { klíč: změny } } }
// kde <paleta> je bw | bwr | bwry | bwrgby | bwrgbyo. Ukládají se jen rozdíly: co varianta nezměnila,
// přebírá se dál ze základní podoby. Šablona bez pole (všechny dosavadní) se chová beze změny.

export const VARIANT_KEYS = ["bw", "bwr", "bwry", "bwrgby", "bwrgbyo"];
// Hodnota, kterou doplňuje panel sám za běhu (historie, stav entity) - není to úprava uživatele.
const RUNTIME = new Set(["historyValues", "historyUpdatedAt", "historyResetAt", "resolvedActive"]);
const NESTED = new Set(["props", "bindings"]);
const ADJUSTMENT_DEFAULTS = { x: 0, y: 0, scale: 1, rotation: 0, color: null, hidden: false, locked: false, order: 0 };
const UNSET = "__unset__";
const isObject = (v) => Boolean(v) && typeof v === "object" && !Array.isArray(v);
const clone = (v) => (v === undefined ? undefined : structuredClone(v));

function stable(value) {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (isObject(value)) return `{${Object.keys(value).filter((k) => value[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${stable(value[k])}`).join(",")}}`;
  return JSON.stringify(value) ?? "undefined";
}
export const same = (a, b) => stable(a) === stable(b);

function runtimeKey(key, item) {
  if (RUNTIME.has(key)) return true;
  if (!String(item?.entityId || "").trim()) return false;
  return key === "value" || (key === "text" && item.type === "text");
}

// Rozdíl jednoho prvku (view proti základu).
export function elementPatch(base, view) {
  const patch = {};
  for (const key of new Set([...Object.keys(base || {}), ...Object.keys(view || {})])) {
    if (key === "id" || runtimeKey(key, view) || same(base?.[key], view?.[key])) continue;
    if (NESTED.has(key) && isObject(view?.[key]) && (base?.[key] === undefined || isObject(base?.[key]))) {
      const part = {};
      for (const sub of new Set([...Object.keys(base?.[key] || {}), ...Object.keys(view[key])])) {
        if (!same(base?.[key]?.[sub], view[key][sub])) part[sub] = view[key][sub] === undefined ? UNSET : clone(view[key][sub]);
      }
      if (Object.keys(part).length) patch[key] = part;
      continue;
    }
    patch[key] = view?.[key] === undefined ? UNSET : clone(view[key]);
  }
  return patch;
}

export function applyElementPatch(base, patch) {
  const out = clone(base);
  for (const [key, value] of Object.entries(patch || {})) {
    if (key === "__proto__" || key === "constructor" || key === "prototype" || key === "id") continue;
    if (NESTED.has(key) && isObject(value)) {
      const merged = isObject(out[key]) ? out[key] : {};
      for (const [sub, v] of Object.entries(value)) {
        if (sub === "__proto__" || sub === "constructor" || sub === "prototype") continue;
        if (v === UNSET) delete merged[sub]; else merged[sub] = clone(v);
      }
      out[key] = merged;
    } else if (value === UNSET) delete out[key];
    else out[key] = clone(value);
  }
  return out;
}

const adjustmentValue = (adjustment, key) => adjustment?.[key] ?? ADJUSTMENT_DEFAULTS[key];

// Změny částí hotové šablony (poloha, měřítko, barva, skrytí…).
export function diffAdjustments(base, view) {
  const out = {};
  for (const key of new Set([...Object.keys(base || {}), ...Object.keys(view || {})])) {
    const patch = {};
    for (const field of Object.keys(ADJUSTMENT_DEFAULTS)) {
      if (same(adjustmentValue(base?.[key], field), adjustmentValue(view?.[key], field))) continue;
      const value = view?.[key]?.[field];
      patch[field] = value === undefined || value === null ? (ADJUSTMENT_DEFAULTS[field] ?? UNSET) : value;
    }
    if (Object.keys(patch).length) out[key] = patch;
  }
  return out;
}

export function resolveAdjustments(base, variant) {
  const out = clone(base || {});
  for (const [key, patch] of Object.entries(variant?.adjustments || {})) {
    if (key === "__proto__" || key === "constructor" || key === "prototype" || !isObject(patch)) continue;
    const merged = { x: 0, y: 0, scale: 1, rotation: 0, ...(out[key] || {}) };
    for (const [field, value] of Object.entries(patch)) {
      if (!(field in ADJUSTMENT_DEFAULTS)) continue;
      if (value === UNSET) delete merged[field]; else merged[field] = value;
    }
    out[key] = merged;
  }
  return out;
}

// Prvky šablony tak, jak je má vidět daná varianta.
export function resolveElements(base, variant, normalize = null) {
  const prepare = (item) => (normalize ? normalize(clone(item)) : clone(item));
  if (!variant) return (base || []).map(prepare);
  const hidden = new Set(variant.hidden || []);
  let list = (base || []).filter((item) => item && !hidden.has(item.id)).map((item) => {
    const patch = variant.elements?.[item.id];
    const prepared = prepare(item);
    return patch ? prepare(applyElementPatch(prepared, patch)) : prepared;
  });
  const present = new Set(list.map((item) => item.id));
  for (const item of variant.added || []) if (isObject(item) && item.id && !present.has(item.id)) list.push(prepare(item));
  if (Array.isArray(variant.order) && variant.order.length) {
    const rank = new Map(variant.order.map((id, index) => [id, index]));
    list = list.map((item, index) => [item, index]).sort((a, b) => (rank.get(a[0].id) ?? 1e6 + a[1]) - (rank.get(b[0].id) ?? 1e6 + b[1])).map(([item]) => item);
  }
  return list;
}

// Rozdíly zobrazené varianty proti základu; null = varianta se od základu neliší (zůstává automatická).
export function diffVariant(base, view, baseAdjustments, viewAdjustments, normalize = null) {
  const prepare = (item) => (normalize ? normalize(clone(item)) : item);
  const byId = new Map((base || []).filter((item) => item?.id).map((item) => [item.id, item]));
  const out = {};
  const elements = {};
  const added = [];
  const seen = new Set();
  for (const item of view || []) {
    if (!item?.id) continue;
    seen.add(item.id);
    const original = byId.get(item.id);
    if (!original) { added.push(clone(item)); continue; }
    const patch = elementPatch(prepare(original), item);
    if (Object.keys(patch).length) elements[item.id] = patch;
  }
  const hidden = [...byId.keys()].filter((id) => !seen.has(id));
  if (Object.keys(elements).length) out.elements = elements;
  if (hidden.length) out.hidden = hidden;
  if (added.length) out.added = added;
  const natural = [...[...byId.keys()].filter((id) => seen.has(id)), ...added.map((item) => item.id)];
  const actual = (view || []).map((item) => item?.id).filter(Boolean);
  if (!same(natural, actual)) out.order = actual;
  const adjustments = diffAdjustments(baseAdjustments, viewAdjustments);
  if (Object.keys(adjustments).length) out.adjustments = adjustments;
  return Object.keys(out).length ? out : null;
}

export const isVariantEmpty = (variant) => !variant || !["elements", "hidden", "added", "order", "adjustments"].some((key) => {
  const value = variant[key];
  return Array.isArray(value) ? value.length : isObject(value) && Object.keys(value).length;
});

// Uložená data z cizího zdroje (import, starší koncept): jen známé klíče a tvary.
export function sanitizeVariants(source) {
  const out = {};
  if (!isObject(source)) return out;
  for (const key of VARIANT_KEYS) {
    const variant = source[key];
    if (!isObject(variant)) continue;
    const clean = {};
    if (isObject(variant.elements)) clean.elements = Object.fromEntries(Object.entries(variant.elements).filter(([id, patch]) => id !== "__proto__" && isObject(patch)).slice(0, 500).map(([id, patch]) => [id, clone(patch)]));
    if (Array.isArray(variant.hidden)) clean.hidden = variant.hidden.filter((id) => typeof id === "string").slice(0, 500);
    if (Array.isArray(variant.added)) clean.added = variant.added.filter((item) => isObject(item) && typeof item.id === "string").slice(0, 200).map(clone);
    if (Array.isArray(variant.order)) clean.order = variant.order.filter((id) => typeof id === "string").slice(0, 700);
    if (isObject(variant.adjustments)) clean.adjustments = Object.fromEntries(Object.entries(variant.adjustments).filter(([id, patch]) => id !== "__proto__" && isObject(patch)).slice(0, 500).map(([id, patch]) => [id, clone(patch)]));
    if (!isVariantEmpty(clean)) out[key] = clean;
  }
  return out;
}

// Přejmenování klíčů částí šablony po uložení pod novým id ("slot:šablona:index").
export function renameVariantTemplate(variants, from, to) {
  const out = clone(variants || {});
  for (const variant of Object.values(out)) {
    if (variant.adjustments) variant.adjustments = Object.fromEntries(Object.entries(variant.adjustments).map(([key, value]) => [key.replace(`:${from}:`, `:${to}:`), value]));
  }
  return out;
}

// "Použít ve všech variantách": základ převezme podobu varianty; ostatní varianty přestanou
// přebíjet právě to, co se tím změnilo, takže změnu zdědí.
export function promoteVariant(base, adjustments, variants, key, normalize = null) {
  const source = variants?.[key];
  if (!source) return { elements: clone(base || []), adjustments: clone(adjustments || {}), variants: clone(variants || {}) };
  // základ se mění jen v dotčených polích (normalizace pro paletu zdroje se do něj nepropíše)
  const hidden = new Set(source.hidden || []);
  let elements = (base || []).filter((item) => !hidden.has(item.id)).map((item) => (source.elements?.[item.id] ? applyElementPatch(item, source.elements[item.id]) : clone(item)));
  elements.push(...(source.added || []).map(clone));
  if (source.order) elements = resolveElements(elements, { order: source.order });
  const nextAdjustments = resolveAdjustments(adjustments, source);
  const others = {};
  for (const [name, variant] of Object.entries(variants || {})) {
    if (name === key) continue;
    const next = clone(variant);
    for (const [id, patch] of Object.entries(source.elements || {})) {
      const target = next.elements?.[id];
      if (!target) continue;
      for (const [field, value] of Object.entries(patch)) {
        if (NESTED.has(field) && isObject(value) && isObject(target[field])) {
          for (const sub of Object.keys(value)) delete target[field][sub];
          if (!Object.keys(target[field]).length) delete target[field];
        } else delete target[field];
      }
      if (!Object.keys(target).length) delete next.elements[id];
    }
    for (const [id, patch] of Object.entries(source.adjustments || {})) {
      const target = next.adjustments?.[id];
      if (!target) continue;
      for (const field of Object.keys(patch)) delete target[field];
      if (!Object.keys(target).length) delete next.adjustments[id];
    }
    if (next.added) next.added = next.added.filter((item) => !elements.some((e) => e.id === item.id));
    if (!isVariantEmpty(next)) others[name] = next;
  }
  return { elements, adjustments: nextAdjustments, variants: others };
}
