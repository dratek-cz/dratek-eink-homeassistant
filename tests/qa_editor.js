// Opens the new template editor (panel-editor-v3.mixin.js) in the harness on the user's real display.
// Usage: const q = await import("/tests/qa_editor.js?t=" + Date.now()); await q.open({ template: "presence" });
//        await q.addElement("text", 0); q.state();
import { open as openReal } from "/tests/qa_real.js";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export const panel = () => document.querySelector("dratek-eink-panel");
export const root = () => panel().shadowRoot;
export async function open(opts = {}) {
  await openReal({ template: opts.template || "presence", portrait: opts.portrait });
  const p = panel();
  const id = opts.template || "presence";
  // Volba "designer" je uvnitř menu Upravit šablonu; pokud ještě není vykreslené, otevři ho.
  if (!opts.blank && !root().querySelector('[data-display-template-edit-choice="designer"]')) { root().querySelector(`[data-display-template-edit-menu="${id}"]`)?.click(); await wait(500); }
  const button = root().querySelector(opts.blank
    ? '[data-display-template-open="blank"]'
    : `[data-display-template-edit-choice="designer"][data-display-template-id="${id}"]`)
    || root().querySelector('[data-display-template-edit-choice="designer"]');
  button.click();
  await wait(opts.wait || 1500);
  return p._displaySettingsView;
}
// Opens "+ Přidat", picks category (text|value|icon|shape|image|chart|code|block) and clicks the n-th tile in it.
export async function addElement(category, index = 0) {
  if (root().querySelector("[data-e3-addpop]")) { root().querySelector("[data-e3-act=add-close]").click(); await wait(250); }
  root().querySelector("[data-e3-act=add]").click(); await wait(300);
  // "+ Přidat" otevírá výběr widgetů; základní prvky (text, tvar, ikona, obrázek, kód, ...) a starší bloky jsou v něm jako kategorie vlevo
  if (category === "block") root().querySelector('[data-e3p-view="legacy"]').click();
  else { root().querySelector('[data-e3p-view="basic"]').click(); await wait(250); root().querySelector(`[data-e3p-sub="${category}"]`)?.click(); }
  await wait(300);
  const tile = root().querySelectorAll(".e3-add-body [data-template-editor-tool]")[index];
  if (tile) tile.click();
  await wait(500);
  return !!tile;
}
export function state() {
  const p = panel();
  return { view: p._displaySettingsView, elements: (p._templateEditorElements || []).map((e) => `${e.type}:${e.id}`), selected: p._selectedTemplateEditorElementId, undo: (p._templateUndoStack || []).length, status: root().querySelector('[data-e3-status]')?.textContent };
}

// Cheap layout checks inside the editor shell (everything except the artboard itself):
// text under 13 px, tap targets under 40 px, boxes sticking out of the viewport, horizontal page scroll.
export function scan() {
  const shell = root().querySelector(".e3-shell");
  if (!shell) return ["no editor shell"];
  const out = [];
  const vw = innerWidth, vh = innerHeight;
  const seen = new Set();
  const vis = (el) => { const r = el.getBoundingClientRect(); const c = getComputedStyle(el); if (r.width < 1 || r.height < 1 || c.visibility === "hidden" || c.display === "none") return false; for (let d = el.parentElement; d && d !== shell; d = d.parentElement) { if (d.hidden || (d.tagName === "DETAILS" && !d.open && !(el.tagName === "SUMMARY" && el.parentElement === d))) return false; const dc = getComputedStyle(d); if (dc.display === "none" || dc.visibility === "hidden") return false; } return true; };
  const inScroller = (el) => { for (let p = el.parentElement; p && p !== shell; p = p.parentElement) { const c = getComputedStyle(p); if (/(auto|scroll|hidden)/.test(c.overflowX) || /(auto|scroll)/.test(c.overflowY)) return true; } return false; };
  const sig = (el) => `${el.tagName.toLowerCase()}.${(typeof el.className === "string" ? el.className : "").split(/\s+/).slice(0, 2).join(".")}"${(el.textContent || "").trim().replace(/\s+/g, " ").slice(0, 22)}"`;
  const doc = document.documentElement;
  if (doc.scrollWidth > doc.clientWidth + 1) out.push(`hscroll ${doc.scrollWidth}>${doc.clientWidth}`);
  shell.querySelectorAll("*").forEach((el) => {
    if (el.closest(".template-standalone-editor,.template-palette-preview,.template-palette-visual,svg,canvas,style,.e3-add-body .template-palette-visual,.template-settings-backdrop")) return;
    if (!vis(el)) return;
    const r = el.getBoundingClientRect();
    const c = getComputedStyle(el);
    const key = sig(el);
    const add = (t, x = "") => { const k = t + key; if (!seen.has(k)) { seen.add(k); out.push(`${t} ${key} ${x}`); } };
    const hasText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    if (hasText && parseFloat(c.fontSize) < 12.99) add("font<13", c.fontSize);
    const tag = el.tagName;
    if ((tag === "BUTTON" || tag === "SELECT" || tag === "SUMMARY" || (tag === "INPUT" && !/checkbox|radio|file|hidden|range/.test(el.type))) && (r.height < 39.5 || r.width < 39.5)) add("tap<40", `${Math.round(r.width)}x${Math.round(r.height)}`);
    if (!inScroller(el) && (r.right > vw + 1 || r.left < -1 || r.bottom > vh + 1) && c.position !== "fixed") add("offscreen", `x ${Math.round(r.left)}..${Math.round(r.right)} y..${Math.round(r.bottom)}`);
  });
  return out;
}

// ---- Widgety (galerie "+ Přidat" -> Widgety) ----------------------------------------------------------------
// Vloží widget podle id (big_value, weather_now, ...) klepnutím na jeho dlaždici v galerii. Vrací true, když dlaždice existovala.
export async function addWidget(id) {
  if (!root().querySelector(".e3p-main, .e3w-tile")) { root().querySelector("[data-e3-act=add]").click(); await wait(500); }
  const tile = [...root().querySelectorAll(".e3p-main, .e3w-tile")].find((t) => String(t.dataset.e3Label || "").endsWith(` ${id}`));
  if (tile) tile.click();
  await wait(500);
  return !!tile;
}
// Widgety na plátně: [{id, widget, x, y, w, h, bound}]
export function widgets() {
  return (panel()._templateEditorElements || []).filter((e) => e.type === "widget").map((e) => ({ id: e.id, widget: e.widget, x: e.x, y: e.y, w: e.w, h: e.h, theme: e.props?.theme || "simple", bound: Object.values(e.bindings || {}).filter((c) => c?.entityId).length }));
}
// Widgety, které se vykreslily jako chyba (fallback "Chyba widgetu" / "Widget?")
export function brokenWidgets() {
  return [...root().querySelectorAll("[data-e3-art] svg.template-component-visual")].filter((s) => /Chyba widgetu|Widget\?/.test(s.textContent)).length;
}
