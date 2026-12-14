// Aliasy zrušených šablon: staré id se při načtení projektu, konceptu nebo odeslání
// přemapuje na nástupce a převedou se vazby, volby i uložené stavy editoru.
//
// Proč migrace při načtení (a ne ponechání staré šablony skryté v galerii): hotové displeje
// i uložené koncepty tak po aktualizaci dál fungují se stejnými entitami, ale na jediné
// šabloně, kterou katalog dál rozvíjí (jedna sada piktogramů, jedna mřížka, jeden vzhled).
// Nic se na serveru nepřepisuje, dokud uživatel koncept sám neuloží nebo neodešle; Python
// o id šablon nic neví (automatika pracuje jen s obrázkem a zachycenými vazbami).
//
// `vars` mapuje pořadí starého údaje na pořadí údaje v nástupci. Klíč vazby je
// `<id šablony>:<pořadí>-<popisek>`, proto se přepočítá podle popisku nástupce.

export const TEMPLATE_ALIASES = {
  v2_weather: { to: "weather", vars: { 0: 0, 1: 1, 2: 5, 3: 6, 4: 3, 5: 2 }, options: {} },
  v2_energy: { to: "cz_spot_prices", vars: { 0: 0, 1: 1, 2: 2, 3: 3 }, options: {} },
  v2_agenda: { to: "calendar", vars: { 0: 0, 1: 1 }, options: {} },
  v2_wifi: { to: "wifi", vars: { 0: 0, 1: 1 }, options: {} },
  v2_waste: { to: "waste", vars: { 0: 0, 1: 1, 2: 3, 3: 4 }, options: {} },
  v2_openings: { to: "security", vars: { 0: 1, 1: 2, 2: 4, 3: 5 }, options: {} },
  v2_home: { to: "home", vars: { 0: 0, 1: 1, 2: 4 }, options: { dark: "dark" } },
  living: { to: "home", vars: { 0: 0, 1: 1, 2: 4 }, options: {} },
  sign: { to: "v2_label", vars: { 0: 0, 1: 1, 2: 3 }, options: {} },
};

export const resolveTemplateId = (id) => {
  const key = String(id ?? "");
  return Object.prototype.hasOwnProperty.call(TEMPLATE_ALIASES, key) ? TEMPLATE_ALIASES[key].to : key;
};

const slug = (label) => String(label || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-");
const keyOf = (index, label) => `${index}-${slug(label)}`;

// variablesOf(id) -> pole proměnných katalogu ([ikona, popisek, druh?]) nebo undefined.
// Mění objekt na místě a vrací počet přemapovaných odkazů (0 = nic se nezměnilo).
export function migrateTemplateConfig(config, variablesOf) {
  if (!config || typeof config !== "object") return 0;
  let changed = 0;
  const rename = (id) => { const next = resolveTemplateId(id); if (next !== id) changed += 1; return next; };
  const list = (values) => (Array.isArray(values) ? values.map((value) => (typeof value === "string" ? rename(value) : value)) : values);

  if (Array.isArray(config.assignments)) config.assignments = [...new Set(list(config.assignments))];
  if (typeof config.selected_primary === "string") config.selected_primary = rename(config.selected_primary);
  if (typeof config.selected_secondary === "string") config.selected_secondary = rename(config.selected_secondary);

  const mapBindings = (bindings, ownerOf = (id) => id) => {
    if (!bindings || typeof bindings !== "object") return bindings;
    const out = {};
    for (const [key, value] of Object.entries(bindings)) {
      const split = key.indexOf(":");
      const oldId = split > 0 ? key.slice(0, split) : "";
      const alias = TEMPLATE_ALIASES[ownerOf(oldId)];
      const match = alias && /^(\d+)-/.exec(key.slice(split + 1));
      if (!alias || !match) { out[key] = value; continue; }
      const newIndex = alias.vars[Number(match[1])];
      const variables = variablesOf(alias.to) || [];
      if (newIndex == null || !variables[newIndex]) { changed += 1; continue; }
      const newKey = keyOf(newIndex, variables[newIndex][1]);
      const newBindingKey = `${oldId === ownerOf(oldId) ? alias.to : oldId}:${newKey}`;
      const oldKey = key.slice(split + 1);
      let nextValue = value;
      if (typeof value === "string" && value === `internal:${oldKey}`) nextValue = `internal:${newKey}`;
      // Nástupce už má vlastní hodnotu: ta vyhrává (uživatel ji nastavil po sloučení).
      if (!(newBindingKey in out)) out[newBindingKey] = nextValue;
      changed += 1;
    }
    return out;
  };
  if (config.bindings) config.bindings = mapBindings(config.bindings);

  if (config.options && typeof config.options === "object") {
    const out = {};
    for (const [key, value] of Object.entries(config.options)) {
      const split = key.indexOf(":");
      const alias = split > 0 ? TEMPLATE_ALIASES[key.slice(0, split)] : null;
      if (!alias) { out[key] = value; continue; }
      const option = alias.options[key.slice(split + 1)];
      changed += 1;
      if (option) out[`${alias.to}:${option}`] = value;
    }
    config.options = out;
  }

  for (const field of ["template_states"]) {
    const states = config[field];
    if (!states || typeof states !== "object") continue;
    const out = {};
    for (const [id, state] of Object.entries(states)) {
      const next = rename(id);
      if (!(next in out) || next === id) out[next] = state;
    }
    config[field] = out;
  }

  // Šablony vytvořené uživatelem z některé ze zrušených: změní se základ a údaje se přečíslují.
  if (Array.isArray(config.user_templates)) {
    config.user_templates.forEach((template) => {
      const alias = template && TEMPLATE_ALIASES[template.base_template_id];
      if (!alias) return;
      const oldBase = template.base_template_id;
      template.base_template_id = alias.to;
      const variables = variablesOf(alias.to);
      if (variables) template.variables = structuredClone(variables);
      if (config.bindings) config.bindings = mapBindings(config.bindings, (id) => (id === template.id ? oldBase : id));
      changed += 1;
    });
  }
  return changed;
}

// Pro celý koncept (draft): template_config, odeslaná kopie a starší ploché tvary.
export function migrateDraft(draft, variablesOf) {
  if (!draft || typeof draft !== "object") return draft;
  let changed = 0;
  changed += migrateTemplateConfig(draft.template_config, variablesOf);
  changed += migrateTemplateConfig(draft.sent_template_config, variablesOf);
  const ids = (values) => (Array.isArray(values) ? values.map((value) => (typeof value === "string" ? resolveTemplateId(value) : value)) : values);
  if (Array.isArray(draft.sent_template_ids)) draft.sent_template_ids = ids(draft.sent_template_ids);
  if (Array.isArray(draft.assigned_templates)) draft.assigned_templates = ids(draft.assigned_templates);
  if (typeof draft.template === "string") draft.template = resolveTemplateId(draft.template);
  if (draft.bindings && typeof draft.bindings === "object") {
    const holder = { bindings: draft.bindings };
    changed += migrateTemplateConfig(holder, variablesOf);
    draft.bindings = holder.bindings;
  }
  return draft;
}
