// KOPIE qa_scan.js + obrazovky "v2-*" pro celý katalog šablon (galerie, krok Hodnoty každé šablony, hledání).
// QA scanner for the DRATEK panel harness (not shipped). Usage in the harness page:
//   const m = await import("/tests/qa_scan.js?t=" + Date.now()); await m.run({only:["devices"], n:30})
// Reports overlaps, overflow, off-viewport boxes, small tap targets, tiny fonts, covered buttons, sticky overlaps.
const SKIP = ".display-template-preview,.device-preview-wrap,.designer-device-stage,.designer-device-bezel,svg,canvas,.leaflet-container,.template-physical-preview,.designer-shell,.designer-stage,.custom-image-studio,.template-designer,[class*=designer-],.device-preview-fit";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const LONG = ["Velmi dlouhý název displeje v obývacím pokoji u okna na jih", "Ceník – prodejna Praha-Vinohrady, regál číslo 12", "Teplota", "Kancelář"];

function visible(el) {
  const r = el.getBoundingClientRect();
  if (r.width < 1 || r.height < 1) return false;
  const c = getComputedStyle(el);
  if (c.visibility === "hidden" || c.display === "none" || c.opacity === "0") return false;
  for (let d = el.parentElement; d; d = d.parentElement) {
    if (d.tagName === "DETAILS" && !d.open) {
      const sum = [...d.children].find((k) => k.tagName === "SUMMARY");
      if (!(sum && (sum === el || sum.contains(el)))) return false;
    }
  }
  return !el.classList.contains("sr-only");
}
const sig = (el) => {
  const cls = typeof el.className === "string" ? el.className.trim().split(/\s+/).slice(0, 2).join(".") : "";
  const t = (el.textContent || "").trim().replace(/\s+/g, " ").slice(0, 24);
  return `${el.tagName.toLowerCase()}${cls ? "." + cls : ""}${t ? `"${t}"` : ""}`;
};
function scrollParent(el, root) {
  for (let p = el.parentElement; p && p !== root; p = p.parentElement) {
    const c = getComputedStyle(p);
    if (/(auto|scroll|hidden|clip)/.test(c.overflowX)) return p;
  }
  return null;
}

function scan(root, vw, vh) {
  const out = [];
  const add = (type, el, extra = "") => out.push({ type, s: sig(el) + (extra ? " " + extra : "") });
  const doc = document.documentElement;
  if (doc.scrollWidth > doc.clientWidth + 1) out.push({ type: "hscroll", s: `scrollWidth ${doc.scrollWidth} > ${doc.clientWidth}` });
  for (const col of root.querySelectorAll(".detail-main,.detail-side,.detail-grid>*")) { const r = col.getBoundingClientRect(); if (r.width > 0 && r.right > vw + 1) out.push({ type: "column-offscreen", s: sig(col) + ` right ${Math.round(r.right)} > ${vw}` }); }
  const all = [...root.querySelectorAll(".page *, .wizard-backdrop *, .send-dialog-backdrop *, .dk-backdrop *, .template-settings-backdrop *, .template-setup-backdrop *")].filter((e) => !e.closest(SKIP) && visible(e));
  for (const el of all) {
    const c = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    const fixed = c.position === "fixed" || !!el.closest(".app-header,.wizard-backdrop,.send-dialog-backdrop,.dk-backdrop,.template-settings-backdrop,.template-setup-backdrop,.detail-sendbar");
    // outside the viewport horizontally (unless in a scroller)
    if (!fixed && (r.right > vw + 1 || r.left < -1) && !scrollParent(el, root.host)) add("offscreen", el, `x ${Math.round(r.left)}..${Math.round(r.right)}`);
    // text overflow / clipping
    const hasText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    if (hasText && c.display !== "inline") {
      if (el.scrollWidth > el.clientWidth + 1 && /(hidden|clip)/.test(c.overflowX) && c.textOverflow !== "ellipsis") add("clipped", el, `${el.scrollWidth}>${el.clientWidth}`);
      else if (el.scrollWidth > el.clientWidth + 1 && c.overflowX === "visible" && r.right > vw) add("overflow", el);
      if (c.textOverflow === "ellipsis" && el.scrollWidth > el.clientWidth + 1 && !el.closest(".studio-card-title,.tpl-name,.display-template-tile-identity,.au-row-copy")) add("ellipsis", el);
      const fs = parseFloat(c.fontSize);
      if (fs < 12.99) add("font<13", el, `${fs}px`);
    }
    // tap targets
    const tag = el.tagName;
    if ((tag === "BUTTON" || tag === "SELECT" || tag === "SUMMARY" || (tag === "INPUT" && !/checkbox|radio|file|hidden/.test(el.type)) || el.getAttribute("role") === "button") && !el.closest(".sub-nav-tab")) {
      if ((r.height < 39.5 || r.width < 39.5) && !el.classList.contains("au-switch")) add("tap<40", el, `${Math.round(r.width)}x${Math.round(r.height)}`);
    }
  }
  // sibling overlaps (both in flow)
  const parents = new Set(all.map((e) => e.parentElement).filter(Boolean));
  for (const p of parents) {
    const kids = [...p.children].filter((k) => visible(k) && !k.closest(SKIP) && ["static", "relative", "sticky"].includes(getComputedStyle(k).position) && !/^(STYLE|SCRIPT|SPAN|I|B|SMALL|STRONG|EM|LABEL|HA-ICON)$/.test(k.tagName) );
    for (let i = 0; i < kids.length; i++) for (let j = i + 1; j < kids.length; j++) {
      const a = kids[i].getBoundingClientRect(); const b = kids[j].getBoundingClientRect();
      const w = Math.min(a.right, b.right) - Math.max(a.left, b.left); const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      if (w > 3 && h > 3) add("overlap", kids[i], `with ${sig(kids[j])} ${Math.round(w)}x${Math.round(h)}`);
    }
  }
  return out;
}

// elements covered by a sticky/fixed layer, probed at three scroll positions
async function coverage(root, vw, vh) {
  const out = [];
  const max = Math.max(0, doc().scrollHeight - vh);
  for (const y of [0, Math.round(max / 2), max]) {
    window.scrollTo(0, y); await wait(120);
    const modal = root.querySelector(".wizard-backdrop,.send-dialog-backdrop,.dk-backdrop,.template-settings-backdrop,.template-setup-backdrop");
    const btns = (modal ? [] : [...root.querySelectorAll(".page button, .page a, .page input, .page select, .page summary, .wizard button, .send-dialog button")]).filter((b) => visible(b) && !b.closest(SKIP) && !b.disabled);
    for (const b of btns) {
      const r = b.getBoundingClientRect();
      if (r.bottom < 0 || r.top > vh || r.right < 0 || r.left > vw) continue;
      const cx = Math.min(vw - 2, Math.max(2, r.left + r.width / 2)); const cy = Math.min(vh - 2, Math.max(2, r.top + Math.min(r.height / 2, 12)));
      const top = root.elementFromPoint(cx, cy);
      if (top && top !== b && !b.contains(top) && !top.contains(b)) {
        const sticky = top.closest(".app-header,.tabbar,.detail-sendbar,.detail-side,.detail-tabs,.gal2-cats,.wizard,.send-dialog,.tile-menu-list");
        if (sticky && (y > 0 || sticky.matches(".tabbar,.detail-sendbar") || sticky.closest(".tabbar,.detail-sendbar"))) continue;
        if (sticky && !b.closest(".app-header,.tabbar,.detail-sendbar,.wizard,.send-dialog")) {
          // a button partially under a sticky layer is only a defect if >40% of it is hidden
          const sr = sticky.getBoundingClientRect(); const hid = Math.max(0, Math.min(r.bottom, sr.bottom) - Math.max(r.top, sr.top)) / r.height;
          if (hid > 0.4 && hid < 0.999) out.push({ type: "covered", s: `${sig(b)} by ${sig(sticky)} @y${y}` });
        } else if (!sticky && top.closest(".page")) out.push({ type: "covered", s: `${sig(b)} by ${sig(top)} @y${y}` });
      }
    }
    // sticky side column must not sit under the header
    const hdr = root.querySelector(".app-header"); const side = root.querySelector(".detail-side");
    if (hdr && side && getComputedStyle(side).position === "sticky") {
      const hb = hdr.getBoundingClientRect().bottom; const st = side.getBoundingClientRect().top;
      if (y > 400 && st < hb - 1 && side.parentElement.getBoundingClientRect().bottom > vh) out.push({ type: "sticky-under-header", s: `side top ${Math.round(st)} < header ${Math.round(hb)} @y${y}` });
    }
  }
  // last content must clear the fixed bottom bars
  window.scrollTo(0, doc().scrollHeight); await wait(350); // re-measure: the page can grow while it is scanned
  const bars = ["tabbar", "detail-sendbar"].map((c) => root.querySelector("." + c)).filter((e) => e && getComputedStyle(e).position === "fixed" && visible(e));
  const barTop = bars.length ? Math.min(...bars.map((b) => b.getBoundingClientRect().top)) : vh;
  const content = [...root.querySelectorAll(".tab-panel *, .display-templates-inline *")].filter((e) => visible(e) && !e.closest(".tabbar,.detail-sendbar") && e.children.length === 0);
  const hit = content.find((e) => { const r = e.getBoundingClientRect(); return bars.length && r.top < barTop - 1 && r.bottom > barTop + 1 && r.width > 0 && r.top >= 0 && (e.textContent || e.tagName === "IMG" || e.tagName === "HA-ICON") && coveredByBar(root, e, bars, barTop); });
  if (hit) out.push({ type: "bar-covers-end", s: sig(hit) });
  window.scrollTo(0, 0);
  return out;
}
const doc = () => document.documentElement;
// True only when a fixed bar is really the topmost layer over the part of the element that overlaps it
// (a modal drawn above the bar, or an element clipped by an overflow:hidden ancestor, is not "covered").
function coveredByBar(root, el, bars, barTop) {
  let r = el.getBoundingClientRect();
  // clip the element's box by every ancestor that scrolls or hides overflow: what is scrolled out of view cannot be covered
  for (let p = el.parentElement; p && p !== root.host && r.height > 0; p = p.parentElement) {
    if (/(auto|scroll|hidden|clip)/.test(getComputedStyle(p).overflowY)) {
      const c = p.getBoundingClientRect();
      r = { left: r.left, right: r.right, top: Math.max(r.top, c.top), bottom: Math.min(r.bottom, c.bottom), get height() { return this.bottom - this.top; }, get width() { return this.right - this.left; } };
    }
  }
  if (r.height <= 0) return false;
  const x = Math.min(window.innerWidth - 2, Math.max(2, r.left + r.width / 2));
  const y = Math.min(r.bottom - 1, Math.max(barTop + 2, r.top + 1));
  const top = root.elementFromPoint(x, y);
  return !!top && bars.some((b) => b === top || b.contains(top));
}


export async function run(opts = {}) {
  document.documentElement.style.scrollBehavior = "auto";
  document.body.style.paddingLeft = (opts.sidebar || 0) + "px";
  if (opts.sidebar) { let sb = document.getElementById("qa-sidebar"); if (!sb) { sb = document.createElement("div"); sb.id = "qa-sidebar"; sb.style.cssText = "position:fixed;left:0;top:0;bottom:0;background:#222;z-index:5"; document.body.appendChild(sb); } sb.style.width = opts.sidebar + "px"; }
  const p = document.querySelector("dratek-eink-panel");
  const root = p.shadowRoot;
  const vw = window.innerWidth; const vh = window.innerHeight;
  p._scan = async () => {};
  const base = p.__qaBase || (p.__qaBase = JSON.parse(JSON.stringify(p._result.devices)));
  const mk = (n, long) => Array.from({ length: n }, (_, i) => {
    const d = JSON.parse(JSON.stringify(base[i % base.length]));
    d.address = n === base.length && i < base.length ? d.address : `FF:FF:${String(10 + i).padStart(2, "0")}:00:00:${String(i).padStart(2, "0")}`;
    if (long) d.display_name = LONG[i % LONG.length] + (i > 3 ? ` ${i}` : "");
    return d;
  });
  const setDevices = (n, long) => { p._result = { ...p._result, devices: n ? mk(n, long) : [] }; };
  const first = () => p._result.devices[0]?.address;
  const go = async (tab) => { p._detailTab = "look"; p._sendDialogOpen = false; p._wizardOpen = false; p._activeTab = tab; p._render(); p._paint(); await wait(350); };
  // Výběr šablony přímo ve stavu panelu (bez kliku na dlaždici): klik spouští kompletní
  // otevření šablony, které se v tomto harnessu zasekává ještě před jakoukoli změnou kódu šablon.
  const pick = async (id) => {
    const card = p._displayTemplateCards().find((item) => item.id === id);
    if (!card) return;
    const address = p._selectedDeviceAddress || first();
    p._displayTemplateAssignments ||= {};
    p._displayTemplateAssignments[address] = [id];
    p._selectedDisplayTemplateId = id;
    p._prepareDisplayTemplateBindings(card);
    p._render(); p._paint(); await wait(500);
  };
  const screens = {
    "devices-0": async () => { setDevices(0); p._gateways = []; await go("devices"); },
    "devices-1": async () => { setDevices(1); await go("devices"); },
    "devices-8": async () => { setDevices(8, true); await go("devices"); },
    "devices-30": async () => { setDevices(30, true); await go("devices"); },
    "devices-8-list": async () => { setDevices(8, true); p._deviceViewMode = "list"; await go("devices"); },
    "devices-8-compact": async () => { setDevices(8, true); p._deviceViewMode = "compact"; await go("devices"); },
    "devices-30-list": async () => { setDevices(30, true); p._deviceViewMode = "list"; await go("devices"); },
    "devices-rename": async () => { setDevices(6, true); p._deviceViewMode = "large"; p._editingDeviceAddress = first(); p._deviceNameDraft = ""; await go("devices"); p._editingDeviceAddress = ""; },
    "devices-filter-empty": async () => { setDevices(6, true); p._deviceViewMode = "large"; p._deviceSearchQuery = "zzz"; await go("devices"); p._deviceSearchQuery = ""; },
    "help-open": async () => { setDevices(6, true); p._deviceViewMode = "large"; p._helpOpen = true; await go("devices"); p._helpOpen = false; },
    "detail": async () => { setDevices(6, true); await go("devices"); p._openDisplaySettings(first()); await wait(500); const d = root.querySelector("#detailAdvanced"); if (d) d.open = true; await wait(200); },
    "v2-values-weather": async () => { setDevices(6, true); await go("devices"); p._openDisplaySettings(first()); await wait(600); await pick("weather"); root.querySelector('[data-detail-tab="values"]')?.click(); await wait(700); },
    "v2-values-air": async () => { setDevices(6, true); await go("devices"); p._openDisplaySettings(first()); await wait(600); await pick("air"); root.querySelector('[data-detail-tab="values"]')?.click(); await wait(700); },
    "v2-values-garden": async () => { setDevices(6, true); await go("devices"); p._openDisplaySettings(first()); await wait(600); await pick("garden"); root.querySelector('[data-detail-tab="values"]')?.click(); await wait(700); },
    "v2-values-v2_clock": async () => { setDevices(6, true); await go("devices"); p._openDisplaySettings(first()); await wait(600); await pick("v2_clock"); root.querySelector('[data-detail-tab="values"]')?.click(); await wait(700); },
    "v2-values-calendar": async () => { setDevices(6, true); await go("devices"); p._openDisplaySettings(first()); await wait(600); await pick("calendar"); root.querySelector('[data-detail-tab="values"]')?.click(); await wait(700); },
    "v2-values-birthdays": async () => { setDevices(6, true); await go("devices"); p._openDisplaySettings(first()); await wait(600); await pick("birthdays"); root.querySelector('[data-detail-tab="values"]')?.click(); await wait(700); },
    "v2-values-home": async () => { setDevices(6, true); await go("devices"); p._openDisplaySettings(first()); await wait(600); await pick("home"); root.querySelector('[data-detail-tab="values"]')?.click(); await wait(700); },
    "v2-values-thermostat": async () => { setDevices(6, true); await go("devices"); p._openDisplaySettings(first()); await wait(600); await pick("thermostat"); root.querySelector('[data-detail-tab="values"]')?.click(); await wait(700); },
    "v2-values-security": async () => { setDevices(6, true); await go("devices"); p._openDisplaySettings(first()); await wait(600); await pick("security"); root.querySelector('[data-detail-tab="values"]')?.click(); await wait(700); },
    "v2-values-presence": async () => { setDevices(6, true); await go("devices"); p._openDisplaySettings(first()); await wait(600); await pick("presence"); root.querySelector('[data-detail-tab="values"]')?.click(); await wait(700); },
    "v2-values-waste": async () => { setDevices(6, true); await go("devices"); p._openDisplaySettings(first()); await wait(600); await pick("waste"); root.querySelector('[data-detail-tab="values"]')?.click(); await wait(700); },
    "v2-values-washer": async () => { setDevices(6, true); await go("devices"); p._openDisplaySettings(first()); await wait(600); await pick("washer"); root.querySelector('[data-detail-tab="values"]')?.click(); await wait(700); },
    "v2-values-shopping": async () => { setDevices(6, true); await go("devices"); p._openDisplaySettings(first()); await wait(600); await pick("shopping"); root.querySelector('[data-detail-tab="values"]')?.click(); await wait(700); },
    "v2-values-cz_spot_prices": async () => { setDevices(6, true); await go("devices"); p._openDisplaySettings(first()); await wait(600); await pick("cz_spot_prices"); root.querySelector('[data-detail-tab="values"]')?.click(); await wait(700); },
    "v2-values-solar": async () => { setDevices(6, true); await go("devices"); p._openDisplaySettings(first()); await wait(600); await pick("solar"); root.querySelector('[data-detail-tab="values"]')?.click(); await wait(700); },
    "v2-values-water": async () => { setDevices(6, true); await go("devices"); p._openDisplaySettings(first()); await wait(600); await pick("water"); root.querySelector('[data-detail-tab="values"]')?.click(); await wait(700); },
    "v2-values-transport": async () => { setDevices(6, true); await go("devices"); p._openDisplaySettings(first()); await wait(600); await pick("transport"); root.querySelector('[data-detail-tab="values"]')?.click(); await wait(700); },
    "v2-values-parcel": async () => { setDevices(6, true); await go("devices"); p._openDisplaySettings(first()); await wait(600); await pick("parcel"); root.querySelector('[data-detail-tab="values"]')?.click(); await wait(700); },
    "v2-values-server": async () => { setDevices(6, true); await go("devices"); p._openDisplaySettings(first()); await wait(600); await pick("server"); root.querySelector('[data-detail-tab="values"]')?.click(); await wait(700); },
    "v2-values-wifi": async () => { setDevices(6, true); await go("devices"); p._openDisplaySettings(first()); await wait(600); await pick("wifi"); root.querySelector('[data-detail-tab="values"]')?.click(); await wait(700); },
    "v2-values-v2_label": async () => { setDevices(6, true); await go("devices"); p._openDisplaySettings(first()); await wait(600); await pick("v2_label"); root.querySelector('[data-detail-tab="values"]')?.click(); await wait(700); },
    "v2-values-v2_value": async () => { setDevices(6, true); await go("devices"); p._openDisplaySettings(first()); await wait(600); await pick("v2_value"); root.querySelector('[data-detail-tab="values"]')?.click(); await wait(700); },
    "v2-values-price": async () => { setDevices(6, true); await go("devices"); p._openDisplaySettings(first()); await wait(600); await pick("price"); root.querySelector('[data-detail-tab="values"]')?.click(); await wait(700); },
    "v2-gallery-search": async () => { setDevices(6, true); await go("devices"); p._openDisplaySettings(first()); await wait(600); p._displayTemplateSearchQuery = "kalendář"; p._render(); p._paint(); await wait(400); p._displayTemplateSearchQuery = ""; },
    "detail-values": async () => { setDevices(6, true); await go("devices"); p._openDisplaySettings(first()); await wait(600); await pick("price"); root.querySelector('[data-detail-tab="values"]')?.click(); await wait(700); },
    "detail-values-portrait": async () => { setDevices(6, true); await go("devices"); p._openDisplaySettings(first()); await wait(600); await pick("presence"); root.querySelector('[data-template-orientation="portrait"]')?.click(); await wait(900); root.querySelector('[data-detail-tab="values"]')?.click(); await wait(700); },
    "detail-refresh": async () => { setDevices(6, true); await go("devices"); p._automations = [{ address: first(), enabled: true, refresh_interval_seconds: 600, refresh_trigger_mode: "both", entity_ids: [] }]; p._openDisplaySettings(first()); await wait(600); await pick("price"); p._automations = [{ address: first(), enabled: true, refresh_interval_seconds: 600, refresh_trigger_mode: "both", entity_ids: [] }]; root.querySelector('[data-detail-tab="refresh"]')?.click(); await wait(700); },
    "designer": async () => { setDevices(6, false); await go("devices"); p._openDisplaySettings(first()); await wait(600); root.querySelector('[data-display-template-open="blank"]')?.click(); await wait(1200); },
    "variables": async () => { setDevices(6, false); await go("devices"); p._openDisplaySettings(first()); await wait(600); root.querySelector('[data-display-template-configure="price"]')?.click(); await wait(900); },
    "template-menu": async () => { setDevices(6, false); await go("devices"); p._openDisplaySettings(first()); await wait(600); root.querySelector('[data-display-template-edit-menu]')?.click(); await wait(500); },
    "template-menu-used": async () => { setDevices(6, false); await go("devices"); p._openDisplaySettings(first()); await wait(600); await pick("weather"); const b = root.querySelector('[data-display-template-edit-menu="weather"]'); b?.scrollIntoView({ block: "center" }); await wait(200); b?.click(); await wait(500); },
    "detail-portrait": async () => { setDevices(6, true); await go("devices"); p._openDisplaySettings(first()); await wait(600); await pick("presence"); root.querySelector('[data-template-orientation="portrait"]')?.click(); await wait(900); },
    "gw-choose": async () => { await (await import("/tests/qa_gwizard.js?t=" + Date.now())).run("many", "choose"); await wait(300); },
    "gw-manual": async () => { await (await import("/tests/qa_gwizard.js?t=" + Date.now())).run("many", "manual"); await wait(300); },
    "gw-find-many": async () => { await (await import("/tests/qa_gwizard.js?t=" + Date.now())).run("many", "find"); await wait(2600); },
    "gw-find-none": async () => { await (await import("/tests/qa_gwizard.js?t=" + Date.now())).run("none", "find"); await wait(2600); },
    "gw-find-error": async () => { await (await import("/tests/qa_gwizard.js?t=" + Date.now())).run("error", "find"); await wait(1500); },
    "automations": async () => { setDevices(6, true); await go("automations"); },
    "queue": async () => { await go("queue"); },
    "gateways": async () => { await go("gateways"); },
    "gateways-discover": async () => { p._gatewaySubtab = "discover"; await go("gateways"); },
    "gateways-create": async () => { p._gatewaySubtab = "create"; await go("gateways"); },
    "topology": async () => { p._mapView = "mindmap"; await go("topology"); },
    "topology-list": async () => { p._mapView = "list"; await go("topology"); },
    "topology-map": async () => { p._mapView = "detailed"; await go("topology"); await wait(1200); },
    "advanced": async () => { p._advancedView = ""; await go("advanced"); },
    "advanced-devices": async () => { p._advancedView = "devices"; await go("advanced"); },
    // Virtual test displays: needs the harness opened with ?virtual=1 (38 extra displays).
    "advanced-virtual": async () => { p._virtualStatus = await p._hass.callWS({ type: "dratek_eink/virtual_displays/status" }); p._advancedView = "virtual"; await go("advanced"); },
    "devices-virtual": async () => { p._deviceViewMode = "large"; await go("devices"); },
    "devices-virtual-list": async () => { p._deviceViewMode = "list"; await go("devices"); },
    "devices-virtual-compact": async () => { p._deviceViewMode = "compact"; await go("devices"); },
    "detail-virtual": async () => { await go("devices"); p._openDisplaySettings("VR:TU:AL:00:00:17"); await wait(900); },
    "advanced-library": async () => { p._advancedView = "library"; await go("advanced"); },
    "advanced-firmware": async () => { p._advancedFrom = true; p._gatewaySubtab = "create"; await go("gateways"); p._advancedFrom = false; },
    "advanced-editor": async () => { p._advancedView = "editor"; await go("advanced"); },
    "wizard-0": async () => { await go("devices"); p._openWizard(); p._wizardStep = 0; p._render(); p._paint(); await wait(300); },
    "wizard-1": async () => { p._wizardStep = 1; p._render(); p._paint(); await wait(300); },
    "wizard-3": async () => { p._wizardStep = 3; p._render(); p._paint(); await wait(300); },
    "wizard-4": async () => { p._wizardStep = 4; p._render(); p._paint(); await wait(300); },
    "dk-send": async () => { setDevices(30, false); p._result.devices.forEach((d, i) => { d.locked = i % 7 === 3; }); p._applyDisplayLocks(Object.fromEntries(p._result.devices.filter((d) => d.locked).map((d) => [d.address, 1]))); await go("devices"); p._dk = null; p._dkOpen({ mode: "send", preselect: [first()] }); await wait(500); },
    "dk-send-sheet": async () => { await screens["dk-send"](); },
    "dk-locks": async () => { setDevices(30, false); await go("devices"); p._dk = null; p._dkOpen({ mode: "locks" }); await wait(500); },
    "dk-confirm": async () => { setDevices(8, false); await go("devices"); p._dk = null; p._dkOpen({ mode: "send", preselect: [first()], step: "confirm" }); await wait(500); },
    "dk-cards-locked": async () => { setDevices(30, false); p._applyDisplayLocks(Object.fromEntries(p._result.devices.filter((d, i) => i % 4 === 1).map((d) => [d.address, 1]))); p._dk = null; await go("devices"); await wait(300); },
    "send-dialog": async () => { setDevices(6, false); await go("devices"); p._openDisplaySettings(first()); await wait(500); p._sendDialogOpen = true; p._render(); p._paint(); await wait(300); },
  };
  const names = opts.only || Object.keys(screens);
  const report = {}; let total = 0;
  for (const name of names) {
    try {
      await screens[name]();
      window.scrollTo(0, 0); await wait(100);
      if (window.__qaHook) await window.__qaHook(name, root);
      const found = scan(root, vw, vh).concat(await coverage(root, vw, vh));
      // dedupe + group
      const g = {};
      for (const f of found) { const k = f.type; (g[k] ||= new Map()).set(f.s, 1); }
      const sum = {};
      for (const [k, m] of Object.entries(g)) sum[k] = `${m.size}: ` + [...m.keys()].slice(0, opts.examples ?? 3).join(" | ");
      if (Object.keys(sum).length) report[name] = sum;
      total += Object.values(g).reduce((a, m) => a + m.size, 0);
    } catch (e) { report[name] = { error: String(e.message || e).slice(0, 120) }; total += 1; }
  }
  p._sendDialogOpen = false; p._wizardOpen = false; p._dk = null; if (p._displayLocksKnown) { p._displayLocks = {}; }
  return JSON.stringify({ vw, total, report }, null, 0);
}
