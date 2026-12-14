// Editor šablon v3 - vícenásobný výběr, společné úpravy, zarovnání, rozmístění a dočasné seskupení.
//
// Datový model se nemění: prvky jsou dál v _templateEditorElements (% plátna), jediný výběr drží
// _selectedTemplateEditorElementId. Při výběru dvou a více prvků je jejich seznam v _e3Multi a
// _selectedTemplateEditorElementId je prázdné (stará logika jednoho prvku se tak nijak nemění).
// Seskupení (_e3Groups) je jen v paměti po dobu otevřeného editoru: neukládá se do šablony, takže
// export, import ani vykreslení šablon se nedotkne. Každá akce nad výběrem je jeden krok historie.

import { e3esc, E3_TYPE_NAMES } from "./panel-editor-v3.mixin.js?v=e3-3";

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const round2 = (v) => Math.round(v * 100) / 100;

// Typy, které mají danou vlastnost (společné pole se ukáže jen když ho mají všechny vybrané prvky).
const COLOR_TYPES = new Set(["text", "button", "signal", "icon", "rect", "circle", "line", "qr", "barcode", "chart", "gauge", "slider"]);
const FILL_TYPES = new Set(["text", "button", "rect", "circle"]);
const FONT_TYPES = new Set(["text", "button"]);
const ALIGN_TYPES = new Set(["text"]);

const plural = (n) => (n >= 2 && n <= 4 ? "prvky" : "prvků");

export const editorV3MultiMixin = {
  // ---------------------------------------------------------------- stav ---
  _e3IsMulti() { return Array.isArray(this._e3Multi) && this._e3Multi.length >= 2; },

  _e3SelIds() {
    if (this._e3IsMulti()) return [...this._e3Multi];
    const id = String(this._selectedTemplateEditorElementId || "");
    return id ? [id] : [];
  },

  // Vybrané prvky ve stejném pořadí jako na plátně (vrstvy).
  _e3Items(ids = this._e3SelIds()) {
    const set = new Set(ids);
    return (this._templateEditorElements || []).filter((item) => set.has(item.id));
  },

  // Po každé změně dat (zpět, mazání, import…) zahodí neplatná id; výběr jednoho prvku má přednost před seznamem.
  _e3NormalizeSel() {
    const exist = new Set((this._templateEditorElements || []).map((item) => item.id));
    this._e3Groups = (this._e3Groups || []).map((g) => g.filter((id) => exist.has(id))).filter((g) => g.length >= 2);
    if (this._selectedTemplateEditorElementId || this._selectedTemplatePart) { this._e3Multi = []; return; }
    const list = (this._e3Multi || []).filter((id) => exist.has(id));
    this._e3Multi = list.length >= 2 ? list : [];
    if (list.length === 1) this._selectedTemplateEditorElementId = list[0];
  },

  _e3Expand(ids) {
    const out = new Set(ids);
    for (const group of this._e3Groups || []) if (group.some((id) => out.has(id))) group.forEach((id) => out.add(id));
    return [...out];
  },

  // Nastaví výběr (0 / 1 / více prvků); render=false jen pro rozpracovaná gesta (stránku přestaví až puštění).
  _e3SetSel(ids, { render = true, expand = true } = {}) {
    const exist = new Set((this._templateEditorElements || []).map((item) => item.id));
    let list = [...new Set((ids || []).filter(Boolean))];
    if (expand) list = this._e3Expand(list);
    list = list.filter((id) => exist.has(id));
    this._selectedTemplatePart = "";
    if (list.length >= 2) { this._e3Multi = list; this._selectedTemplateEditorElementId = ""; }
    else { this._e3Multi = []; this._selectedTemplateEditorElementId = list[0] || ""; }
    if (render) { this._render(); this._paint(); }
  },

  _e3SelectAll() {
    const ids = (this._templateEditorElements || []).map((item) => item.id);
    if (!ids.length) return;
    this._e3SetSel(ids, { expand: false });
  },

  // ---------------------------------------------------------- geometrie ---
  // Pixely displeje na 1 % plátna v uložené rovině (stejně jako k v _e3Point; kvůli otočeným prvkům).
  _e3K() {
    const art = this._e3("[data-e3-art]");
    const box = art?.getBoundingClientRect?.();
    const { shape } = this._e3Ref();
    if (!box || !box.width) return { x: shape.width / 100, y: shape.height / 100 };
    const surface = this._e3SurfaceEl?.();
    const orientation = surface?.classList.contains("format-wide") ? "landscape" : "portrait";
    let turn = 0;
    try { turn = this._userTemplateQuarterTurn(this._currentUserDisplayTemplate(), orientation); } catch (_e) { turn = 0; }
    const swap = Math.abs(turn) === 1;
    return { x: (swap ? box.height : box.width) / 100, y: (swap ? box.width : box.height) / 100 };
  },

  // Obalový obdélník prvku (v % plátna) včetně otočení.
  _e3Bounds(item, k = this._e3K()) {
    const w = Number(item.w || 0), h = Number(item.h || 0), x = Number(item.x || 0), y = Number(item.y || 0);
    const rot = Number(item.rotation || 0);
    if (!rot || rot % 180 === 0) return { l: x, t: y, r: x + w, b: y + h };
    const rad = (rot * Math.PI) / 180;
    const c = Math.abs(Math.cos(rad)), s = Math.abs(Math.sin(rad));
    const hw = (w * k.x) / 2, hh = (h * k.y) / 2;
    const ex = (hw * c + hh * s) / k.x, ey = (hw * s + hh * c) / k.y;
    const cx = x + w / 2, cy = y + h / 2;
    return { l: cx - ex, t: cy - ey, r: cx + ex, b: cy + ey };
  },

  _e3GroupBox(items) {
    const k = this._e3K();
    const box = { l: Infinity, t: Infinity, r: -Infinity, b: -Infinity };
    for (const item of items) {
      const b = this._e3Bounds(item, k);
      box.l = Math.min(box.l, b.l); box.t = Math.min(box.t, b.t); box.r = Math.max(box.r, b.r); box.b = Math.max(box.b, b.b);
    }
    return box;
  },

  // ------------------------------------------------- rámečky a lasso (fx) ---
  _e3DrawMulti(ids) {
    const fx = this._e3Fx?.();
    if (!fx) return;
    fx.querySelectorAll(".e3-frame").forEach((n) => n.remove());
    const items = this._e3Precise ? [] : this._e3Items(ids);
    const have = [...fx.querySelectorAll(".e3-msel")];
    have.slice(items.length).forEach((n) => n.remove());
    items.forEach((item, index) => {
      let node = have[index];
      if (!node) { node = document.createElement("div"); node.className = "e3-msel"; fx.appendChild(node); }
      const el = this._e3(`[data-e3-art] [data-template-overlay-id="${CSS.escape(item.id)}"]`);
      node.style.cssText = `left:${el ? el.style.left : `${item.x}%`};top:${el ? el.style.top : `${item.y}%`};width:${el ? el.style.width : `${item.w}%`};height:${el ? el.style.height : `${item.h}%`};transform:${el ? el.style.transform : `rotate(${item.rotation || 0}deg)`}`;
    });
    let group = fx.querySelector(".e3-gframe");
    if (items.length >= 2) {
      const box = this._e3GroupBox(items);
      if (!group) { group = document.createElement("div"); group.className = "e3-gframe"; fx.appendChild(group); }
      group.style.cssText = `left:${box.l}%;top:${box.t}%;width:${box.r - box.l}%;height:${box.b - box.t}%`;
    } else group?.remove();
  },

  _e3SetLasso(rect) {
    const fx = this._e3Fx?.();
    if (!fx) return;
    let node = fx.querySelector(".e3-lasso");
    if (!rect) { node?.remove(); return; }
    if (!node) { node = document.createElement("div"); node.className = "e3-lasso"; fx.appendChild(node); }
    node.style.cssText = `left:${rect.l}%;top:${rect.t}%;width:${rect.r - rect.l}%;height:${rect.b - rect.t}%`;
  },

  // ----------------------------------------------------------- gesta ---
  // Stisk na prvku s Shift/Ctrl, v režimu „Vybrat více“ nebo na prvku ve víceprvkovém výběru: přidání do výběru a tažení celku.
  _e3StartGroupDrag(event, stage, base, id, additive, sel) {
    const inSel = sel.includes(id);
    let changed = false, toggleOffOnTap = false, collapseOnTap = false;
    if (additive) {
      if (!inSel) { this._e3SetSel([...sel, id], { render: false }); changed = true; } else toggleOffOnTap = true;
    } else if (!inSel) {
      this._e3SetSel([id], { render: false }); changed = true;
    } else collapseOnTap = true;
    const ids = this._e3SelIds();
    const items = this._e3Items(ids);
    const box = this._e3GroupBox(items);
    this._e3Drag = {
      ...base, kind: "gmove", id, ids, start: this._e3Point(event), box,
      origins: new Map(items.map((item) => [item.id, { x: Number(item.x || 0), y: Number(item.y || 0) }])),
      targets: this._e3SnapTargets(ids), hist: false, changed, toggleOffOnTap, collapseOnTap, type: "group",
    };
    this._e3SyncFrame();
  },

  _e3MoveGroup(drag, event) {
    const items = this._e3Items(drag.ids);
    if (!items.length) return;
    if (!drag.hist) { this._pushTemplateHistory?.(); drag.hist = true; }
    const point = this._e3Point(event);
    const snapOff = event.altKey || this._e3SnapOff;
    const origin = { x: drag.box.l, y: drag.box.t, w: drag.box.r - drag.box.l, h: drag.box.b - drag.box.t };
    const result = this._e3CalcMove({ origin, start: drag.start, targets: drag.targets }, point, snapOff, event);
    const dx = result.x - origin.x, dy = result.y - origin.y;
    for (const item of items) {
      const from = drag.origins.get(item.id);
      if (!from) continue;
      item.x = round2(from.x + dx); item.y = round2(from.y + dy);
      const el = this._e3(`[data-e3-art] [data-template-overlay-id="${CSS.escape(item.id)}"]`);
      if (el) { el.style.left = `${item.x}%`; el.style.top = `${item.y}%`; }
    }
    this._e3SyncFrame();
    this._e3SetGuides(result.guides);
  },

  _e3UpGroup(drag, cancelled) {
    if (drag.moved) { this._templateSaveResult = null; this._render(); this._paint(); return; }
    if (drag.changed) { this._render(); this._paint(); return; }
    if (cancelled) return;
    if (drag.toggleOffOnTap) {
      const drop = new Set(this._e3Expand([drag.id]));
      this._e3SetSel(this._e3SelIds().filter((id) => !drop.has(id)), { expand: false });
    } else if (drag.collapseOnTap) this._e3SetSel([drag.id]);
  },

  // Tažení prázdného místa: lasso (myš, nebo dotyk v režimu „Vybrat více“); jinak posun pohledu.
  _e3StartEmptyDrag(event, stage, base, additive) {
    const mousePan = event.pointerType === "mouse" && (event.button === 1 || this._e3SpaceDown);
    const lasso = !mousePan && (event.pointerType === "mouse" || this._e3MultiMode);
    const hadSel = !!(this._selectedTemplateEditorElementId || this._selectedTemplatePart || this._e3IsMulti());
    if (lasso) {
      this._e3Drag = { ...base, kind: "lasso", start: this._e3Point(event), add: additive, baseIds: this._e3SelIds(), hadSel, hit: [], bounds: null };
      return;
    }
    const pan = this._e3Pan || { x: 0, y: 0 };
    this._e3Drag = { ...base, kind: "pan", panX: pan.x, panY: pan.y, hadSel };
    stage.classList.add("is-panning");
  },

  _e3MoveLasso(drag, event) {
    const p = this._e3Point(event);
    const rect = { l: Math.min(drag.start.x, p.x), r: Math.max(drag.start.x, p.x), t: Math.min(drag.start.y, p.y), b: Math.max(drag.start.y, p.y) };
    if (!drag.bounds) {
      const k = this._e3K();
      drag.bounds = (this._templateEditorElements || []).map((item) => [item.id, this._e3Bounds(item, k)]);
    }
    drag.hit = drag.bounds.filter(([, b]) => b.l <= rect.r && b.r >= rect.l && b.t <= rect.b && b.b >= rect.t).map(([id]) => id);
    this._e3SetLasso(rect);
    const preview = drag.add ? [...new Set([...drag.baseIds, ...drag.hit])] : drag.hit;
    this._e3DrawMulti(this._e3Expand(preview));
  },

  _e3UpLasso(drag, cancelled) {
    this._e3SetLasso(null);
    if (drag.moved && !cancelled) {
      this._e3SetSel(drag.add ? [...drag.baseIds, ...drag.hit] : drag.hit);
      return;
    }
    if (drag.moved) { this._e3SetSel(drag.baseIds, { expand: false }); return; }
    // Klepnutí na prázdné místo zruší výběr (se Shiftem a v režimu „Vybrat více“ ho nechá).
    if (!cancelled && drag.hadSel && !drag.add) { this._e3SetSel([], {}); }
  },

  // Šipky posunou celý výběr o 1 px displeje (Shift 10 px); jeden krok historie na sérii.
  _e3NudgeMulti(event, delta) {
    const items = this._e3Items();
    if (items.length < 2) return false;
    const { shape } = this._e3Ref();
    const step = event.shiftKey ? 10 : 1;
    const box = this._e3GroupBox(items);
    const dx = clamp((delta[0] * step * 100) / shape.width, -box.l, 100 - box.r);
    const dy = clamp((delta[1] * step * 100) / shape.height, -box.t, 100 - box.b);
    event.preventDefault();
    event.stopPropagation();
    if (!dx && !dy) return true;
    const now = Date.now();
    if (!this._e3NudgeAt || now - this._e3NudgeAt > 700) this._pushTemplateHistory?.();
    this._e3NudgeAt = now;
    for (const item of items) {
      item.x = round2(Number(item.x || 0) + dx); item.y = round2(Number(item.y || 0) + dy);
      const el = this._e3(`[data-e3-art] [data-template-overlay-id="${CSS.escape(item.id)}"]`);
      if (el) { el.style.left = `${item.x}%`; el.style.top = `${item.y}%`; }
    }
    this._e3SyncFrame();
    this._e3PlaceCtx();
    this._e3Touch();
    window.clearTimeout(this._e3NudgeTimer);
    this._e3NudgeTimer = window.setTimeout(() => { if (this._e3Open) { this._render(); this._paint(); } }, 350);
    return true;
  },

  // Mezerník + tažení posouvá pohled (levé tlačítko jinak kreslí lasso).
  _e3BindMulti() {
    if (this._e3KeyUpHandler) return;
    this._e3KeyUpHandler = (event) => { if (event.key === " ") this._e3EndSpace(); };
    this._e3BlurHandler = () => this._e3EndSpace();
    window.addEventListener("keyup", this._e3KeyUpHandler, true);
    window.addEventListener("blur", this._e3BlurHandler);
  },

  _e3EndSpace() {
    this._e3SpaceDown = false;
    this._e3("[data-e3-stage]")?.classList.remove("is-space");
  },

  _e3MultiTeardown() {
    if (this._e3KeyUpHandler) { window.removeEventListener("keyup", this._e3KeyUpHandler, true); this._e3KeyUpHandler = null; }
    if (this._e3BlurHandler) { window.removeEventListener("blur", this._e3BlurHandler); this._e3BlurHandler = null; }
    this._e3SpaceDown = false;
  },

  // --------------------------------------------------- akce nad výběrem ---
  _e3MultiLabel(n = this._e3SelIds().length) { return `Vybráno ${n} ${plural(n)}`; },

  // Jedna změna pro všechny vybrané prvky = jeden krok historie (série stejného klíče do 1,5 s se sloučí).
  _e3MultiApply(patchOf, { key = "", render = true } = {}) {
    const items = this._e3Items();
    if (!items.length) return;
    const now = Date.now();
    if (!(key && key === this._e3PatchKey && now - (this._e3PatchAt || 0) < 1500)) this._pushTemplateHistory?.();
    this._e3PatchKey = key; this._e3PatchAt = now;
    for (const item of items) {
      const patch = typeof patchOf === "function" ? patchOf(item) : patchOf;
      if (patch) Object.assign(item, patch);
    }
    this._templateSaveResult = null;
    if (render) { this._render(); this._paint(); } else this._e3Touch();
  },

  _e3AlignMulti(mode) {
    const items = this._e3Items();
    if (items.length < 2) return;
    const k = this._e3K();
    const bounds = new Map(items.map((item) => [item, this._e3Bounds(item, k)]));
    const box = this._e3GroupBox(items);
    this._pushTemplateHistory?.();
    for (const item of items) {
      const b = bounds.get(item);
      let dx = 0, dy = 0;
      if (mode === "left") dx = box.l - b.l;
      else if (mode === "hcenter") dx = (box.l + box.r) / 2 - (b.l + b.r) / 2;
      else if (mode === "right") dx = box.r - b.r;
      else if (mode === "top") dy = box.t - b.t;
      else if (mode === "vcenter") dy = (box.t + box.b) / 2 - (b.t + b.b) / 2;
      else if (mode === "bottom") dy = box.b - b.b;
      item.x = round2(clamp(Number(item.x || 0) + dx, 0, 100 - Number(item.w || 0)));
      item.y = round2(clamp(Number(item.y || 0) + dy, 0, 100 - Number(item.h || 0)));
    }
    this._templateSaveResult = null;
    this._render(); this._paint();
  },

  // Rovnoměrné rozmístění (stejné mezery mezi prvky); krajní prvky zůstanou na místě.
  _e3DistributeMulti(axis) {
    const items = this._e3Items();
    if (items.length < 3) return;
    const k = this._e3K();
    const horizontal = axis === "h";
    const rows = items.map((item) => ({ item, b: this._e3Bounds(item, k) }));
    const lo = (r) => (horizontal ? r.b.l : r.b.t), hi = (r) => (horizontal ? r.b.r : r.b.b);
    rows.sort((a, b) => (lo(a) + hi(a)) - (lo(b) + hi(b)));
    const span = hi(rows.reduce((m, r) => (hi(r) > hi(m) ? r : m), rows[0])) - lo(rows.reduce((m, r) => (lo(r) < lo(m) ? r : m), rows[0]));
    const sizes = rows.reduce((sum, r) => sum + (hi(r) - lo(r)), 0);
    const gap = (span - sizes) / (rows.length - 1);
    this._pushTemplateHistory?.();
    let pos = lo(rows.reduce((m, r) => (lo(r) < lo(m) ? r : m), rows[0]));
    for (const row of rows) {
      const d = pos - lo(row);
      if (horizontal) row.item.x = round2(clamp(Number(row.item.x || 0) + d, 0, 100 - Number(row.item.w || 0)));
      else row.item.y = round2(clamp(Number(row.item.y || 0) + d, 0, 100 - Number(row.item.h || 0)));
      pos += hi(row) - lo(row) + gap;
    }
    this._templateSaveResult = null;
    this._render(); this._paint();
  },

  _e3DuplicateMulti() {
    const items = this._e3Items();
    if (!items.length) return;
    this._pushTemplateHistory?.();
    const box = this._e3GroupBox(items);
    const dx = clamp(3, -box.l, 100 - box.r), dy = clamp(4, -box.t, 100 - box.b);
    const stamp = Date.now();
    const map = new Map();
    const clones = items.map((item, index) => {
      const clone = structuredClone(item);
      clone.id = `template-element-${stamp}-${(this._templateEditorElements || []).length + index}`;
      clone.label = `${item.label || ""} kopie`.trim();
      clone.x = round2(Number(item.x || 0) + dx); clone.y = round2(Number(item.y || 0) + dy);
      map.set(item.id, clone.id);
      return clone;
    });
    this._templateEditorElements.push(...clones);
    // Kopie jednoho seskupení zůstane seskupená.
    (this._e3Groups || []).slice().forEach((group) => {
      if (group.length >= 2 && group.every((id) => map.has(id))) this._e3Groups.push(group.map((id) => map.get(id)));
    });
    this._templateSaveResult = null;
    this._e3SetSel(clones.map((c) => c.id), { expand: false });
  },

  _e3DeleteMulti() {
    const ids = new Set(this._e3SelIds());
    if (!ids.size) return;
    this._pushTemplateHistory?.();
    this._templateEditorElements = (this._templateEditorElements || []).filter((item) => !ids.has(item.id));
    this._e3Multi = [];
    this._selectedTemplateEditorElementId = "";
    this._templateSaveResult = null;
    this._render(); this._paint();
  },

  _e3Group() {
    const ids = this._e3SelIds();
    if (ids.length < 2) return;
    const set = new Set(ids);
    this._e3Groups = (this._e3Groups || []).map((g) => g.filter((id) => !set.has(id))).filter((g) => g.length >= 2);
    this._e3Groups.push(ids);
    this._e3Toast(true, "Prvky jsou seskupené. Seskupení platí jen do zavření editoru (neukládá se do šablony).");
  },

  _e3Ungroup() {
    const set = new Set(this._e3SelIds());
    const before = (this._e3Groups || []).length;
    this._e3Groups = (this._e3Groups || []).filter((g) => !g.some((id) => set.has(id)));
    if (this._e3Groups.length !== before) this._e3Toast(true, "Seskupení je zrušené.");
    else { this._render(); this._paint(); }
  },

  _e3InGroup() {
    const set = new Set(this._e3SelIds());
    return (this._e3Groups || []).some((g) => g.some((id) => set.has(id)));
  },

  // Přepínač „Vybrat více“ (hlavně pro dotyk): klepnutí na prvky přidává do výběru, tažení prázdného místa kreslí lasso.
  _e3ToggleMultiMode() {
    this._e3MultiMode = !this._e3MultiMode;
    this._e3("[data-e3-shell]")?.classList.toggle("is-multimode", this._e3MultiMode);
    const button = this._e3("[data-e3-act=multi-mode]");
    button?.setAttribute("aria-pressed", String(this._e3MultiMode));
    button?.classList.toggle("is-active", this._e3MultiMode);
  },

  // Akce z lišty a panelu; vrací true, když je akce multi-výběru obsloužila.
  _e3MultiAct(act, el, _event) {
    const d = el.dataset;
    switch (act) {
      case "multi-mode": this._e3ToggleMultiMode(); return true;
      case "m-deselect": this._e3SetSel([]); return true;
      case "m-group": this._e3Group(); return true;
      case "m-ungroup": this._e3Ungroup(); return true;
      case "m-align": this._e3ClosePop(); this._e3AlignMulti(d.a); return true;
      case "m-dist": this._e3ClosePop(); this._e3DistributeMulti(d.axis); return true;
      case "pop-mcolor": this._e3OpenPop("mcolor", el, { prop: d.prop }); return true;
      case "pop-malign": this._e3OpenPop("malign", el, { prop: "malign" }); return true;
      case "m-color-set": {
        this._e3ClosePop();
        const prop = d.prop, val = d.val;
        this._e3MultiApply((item) => {
          if (prop === "fill") return FILL_TYPES.has(item.type) ? { fill: val } : null;
          return COLOR_TYPES.has(item.type) ? (item.type === "rect" || item.type === "circle" ? { stroke: val } : { color: val }) : null;
        });
        return true;
      }
      case "m-size": {
        const dir = Number(d.d);
        this._e3MultiApply((item) => (FONT_TYPES.has(item.type)
          ? { fontSize: clamp(Math.round(Number(item.fontSize || 16)) + dir * (Number(item.fontSize) >= 40 ? 4 : 2), 6, 120) } : null));
        return true;
      }
      case "m-bold": {
        const items = this._e3Items().filter((item) => FONT_TYPES.has(item.type));
        const allBold = items.length && items.every((item) => Number(item.fontWeight) >= 700);
        this._e3MultiApply((item) => (FONT_TYPES.has(item.type) ? { fontWeight: allBold ? "400" : "700" } : null));
        return true;
      }
      case "m-talign": this._e3MultiApply((item) => (ALIGN_TYPES.has(item.type) ? { textAlign: d.v } : null)); return true;
      default: return false;
    }
  },

  // Posuvník / číslo velikosti písma ve společném panelu.
  _e3OnMultiInput(el, final) {
    const value = Number(el.value);
    if (!Number.isFinite(value)) return;
    const prop = el.dataset.e3Mprop;
    if (prop !== "fontSize") return;
    const v = clamp(Math.round(value), 6, 120);
    this._e3MultiApply((item) => (FONT_TYPES.has(item.type) ? { fontSize: v } : null), { key: "m-fontSize", render: false });
    this.shadowRoot.querySelectorAll(`[data-e3-mprop="${prop}"]`).forEach((o) => { if (o !== el) o.value = v; });
    for (const item of this._e3Items()) {
      if (!FONT_TYPES.has(item.type)) continue;
      this._e3(`[data-e3-art] [data-template-overlay-id="${CSS.escape(item.id)}"]`)?.style.setProperty("--element-font-size", `${v}px`);
    }
    if (final) { this._render(); this._paint(); }
  },

  // ------------------------------------------------- lišta, panel, popovery ---
  _e3MultiCaps(items = this._e3Items()) {
    const all = (set) => items.length > 0 && items.every((item) => set.has(item.type));
    return { color: all(COLOR_TYPES), fill: all(FILL_TYPES), font: all(FONT_TYPES), align: all(ALIGN_TYPES) };
  },

  // Hodnota společná všem prvkům, jinak null.
  _e3Common(items, get) {
    const values = items.map(get);
    return values.every((v) => v === values[0]) ? values[0] : null;
  },

  _e3CtxMulti() {
    const ib = (...args) => this._e3Ib(...args);
    const items = this._e3Items();
    const caps = this._e3MultiCaps(items);
    const swatch = (prop, title, hex, none) => `<button type="button" class="e3-ib" data-e3-act="pop-mcolor" data-prop="${prop}" title="${e3esc(title)}" aria-label="${e3esc(title)}"><span class="e3-swatch ${none ? "is-none" : ""}" style="--c:${hex}"></span></button>`;
    const color = this._e3Common(items, (item) => (item.type === "rect" || item.type === "circle" ? item.stroke : item.color));
    const fill = this._e3Common(items, (item) => item.fill);
    const fontSize = this._e3Common(items, (item) => Math.round(Number(item.fontSize || 0)));
    const bold = items.every((item) => Number(item.fontWeight) >= 700);
    const talign = this._e3Common(items, (item) => item.textAlign || "center");
    const aligns = ["left", "center", "right"].map((a) => ib("m-talign", `format-align-${a}`, { left: "Zarovnat vlevo", center: "Na střed", right: "Zarovnat vpravo" }[a], `data-v="${a}"`, talign === a ? "is-active" : "")).join("");
    const n = items.length;
    return `<span class="e3-multi-chip" data-e3-multi-chip><ha-icon icon="mdi:select-multiple"></ha-icon>${this._e3MultiLabel(n)}</span>
      ${caps.color ? swatch("color", "Barva", color || "#888888", false) : ""}
      ${caps.fill ? swatch("fill", "Výplň", fill && fill !== "transparent" ? fill : "#ffffff", fill === "transparent") : ""}
      ${caps.font ? `${ib("m-size", "format-font-size-decrease", "Menší písmo", `data-d="-1"`)}<span class="e3-val" title="Velikost písma">${fontSize ?? "–"}</span>${ib("m-size", "format-font-size-increase", "Větší písmo", `data-d="1"`)}${ib("m-bold", "format-bold", "Tučně", "", bold ? "is-active" : "")}` : ""}
      ${caps.align ? aligns : ""}
      <span class="e3-sep"></span>
      ${ib("pop-malign", "align-horizontal-left", "Zarovnat a rozmístit prvky")}
      ${this._e3InGroup() ? ib("m-ungroup", "ungroup", "Zrušit seskupení (Ctrl+Shift+G)") : ib("m-group", "group", "Seskupit (Ctrl+G)")}
      ${ib("dup", "content-duplicate", "Duplikovat (Ctrl+D)")}${ib("del", "trash-can-outline", "Smazat (Delete)", "", "is-danger")}${ib("m-deselect", "selection-off", "Zrušit výběr (Esc)")}${ib("panel", "tune-variant", "Další vlastnosti")}`;
  },

  // Tlačítka zarovnání a rozmístění (v popoveru z lišty i v panelu Poloha).
  _e3AlignButtons() {
    const n = this._e3SelIds().length;
    const tr = (v) => this._e3Tr(v);
    const a = (mode, icon, label) => `<button type="button" class="e3-ib e3-border" data-e3-act="m-align" data-a="${mode}" title="${e3esc(tr(label))}" aria-label="${e3esc(tr(label))}"><ha-icon icon="mdi:${icon}"></ha-icon></button>`;
    const dist = (axis, icon, label) => `<button type="button" class="e3-btn" data-e3-act="m-dist" data-axis="${axis}" ${n < 3 ? "disabled" : ""} title="${e3esc(n < 3 ? tr("Rozmístění potřebuje alespoň 3 prvky") : tr(label))}"><ha-icon icon="mdi:${icon}"></ha-icon>${tr(label)}</button>`;
    return `<div class="e3-act-row is-tight" role="group" aria-label="${e3esc(tr("Zarovnat prvky"))}">${a("left", "align-horizontal-left", "Zarovnat doleva")}${a("hcenter", "align-horizontal-center", "Zarovnat na střed vodorovně")}${a("right", "align-horizontal-right", "Zarovnat doprava")}${a("top", "align-vertical-top", "Zarovnat nahoru")}${a("vcenter", "align-vertical-center", "Zarovnat na střed svisle")}${a("bottom", "align-vertical-bottom", "Zarovnat dolů")}</div>
      <div class="e3-act-row">${dist("h", "distribute-horizontal-center", "Rozmístit vodorovně")}${dist("v", "distribute-vertical-center", "Rozmístit svisle")}</div>
      ${n < 3 ? `<p class="e3-empty-note">${tr("Rozmístění potřebuje alespoň 3 prvky")}</p>` : ""}`;
  },

  _e3MultiPopHtml(kind, data = {}) {
    const tr = (v) => this._e3Tr(v);
    if (kind === "malign") return `<h4>${tr("Zarovnání a rozmístění")}</h4>${this._e3AlignButtons()}`;
    const prop = data.prop === "fill" ? "fill" : "color";
    const items = this._e3Items();
    const current = String(this._e3Common(items, (item) => (prop === "fill" ? item.fill : (item.type === "rect" || item.type === "circle" ? item.stroke : item.color))) ?? "").toLowerCase();
    const sw = this._e3Colors().map(([hex, label]) => `<button type="button" class="e3-sw ${current === hex ? "is-on" : ""}" style="--c:${hex}" data-e3-act="m-color-set" data-prop="${prop}" data-val="${hex}" title="${e3esc(tr(label))}" aria-label="${e3esc(tr(label))}"></button>`);
    if (prop === "fill") sw.unshift(`<button type="button" class="e3-sw is-none ${current === "transparent" ? "is-on" : ""}" data-e3-act="m-color-set" data-prop="fill" data-val="transparent" title="${tr("Bez výplně")}" aria-label="${tr("Bez výplně")}"></button>`);
    return `<h4>${tr(prop === "fill" ? "Výplň" : "Barva")}</h4><div class="e3-swatches">${sw.join("")}</div>`;
  },

  _e3MultiPanel(template) {
    const items = this._e3Items();
    const n = items.length;
    const caps = this._e3MultiCaps(items);
    const tr = (v) => this._e3Tr(v);
    const names = new Map();
    for (const item of items) names.set(item.type, (names.get(item.type) || 0) + 1);
    const summary = [...names.entries()].map(([type, count]) => `${this._e3Tr(E3_TYPE_NAMES[type] || type)}${count > 1 ? ` ×${count}` : ""}`).join(", ");
    const colors = (prop, none) => {
      const cur = String(this._e3Common(items, (item) => (prop === "fill" ? item.fill : (item.type === "rect" || item.type === "circle" ? item.stroke : item.color))) ?? "").toLowerCase();
      const list = this._e3Colors().map(([hex, label]) => `<button type="button" class="e3-sw ${cur === hex ? "is-on" : ""}" style="--c:${hex}" data-e3-act="m-color-set" data-prop="${prop}" data-val="${hex}" title="${e3esc(tr(label))}" aria-label="${e3esc(tr(label))}" aria-pressed="${cur === hex}"></button>`);
      if (none) list.unshift(`<button type="button" class="e3-sw is-none ${cur === "transparent" ? "is-on" : ""}" data-e3-act="m-color-set" data-prop="fill" data-val="transparent" title="${tr("Bez výplně")}" aria-label="${tr("Bez výplně")}" aria-pressed="${cur === "transparent"}"></button>`);
      return `<div class="e3-swatches">${list.join("")}</div>`;
    };
    const fontSize = this._e3Common(items, (item) => Math.round(Number(item.fontSize || 0)));
    const talign = this._e3Common(items, (item) => item.textAlign || "center");
    let look = "";
    if (caps.color) look += this._e3Field("Barva", colors("color", false));
    if (caps.fill) look += this._e3Field("Výplň", colors("fill", true));
    if (caps.font) {
      const v = fontSize ?? Math.round(Number(items[0].fontSize || 16));
      look += this._e3Field("Velikost písma", `<div class="e3-slider"><input type="range" min="6" max="72" step="1" value="${clamp(v, 6, 72)}" data-e3-mprop="fontSize" aria-label="${e3esc(tr("Velikost písma"))}"><span class="e3-num"><input type="number" inputmode="decimal" min="6" max="120" step="1" value="${fontSize ?? ""}" placeholder="–" data-e3-mprop="fontSize" aria-label="${e3esc(tr("Velikost písma"))}"><small>px</small></span></div>`);
      look += `<div class="e3-row">${this._e3Field("Řez písma", `<div class="e3-act-row is-tight">${this._e3Ib("m-bold", "format-bold", "Tučně", "", items.every((item) => Number(item.fontWeight) >= 700) ? "is-active e3-border" : "e3-border")}</div>`)}${caps.align ? this._e3Field("Zarovnání", this._e3Seg("m-talign", [["left", "", "format-align-left", "Vlevo"], ["center", "", "format-align-center", "Na střed"], ["right", "", "format-align-right", "Vpravo"]], talign || "")) : ""}</div>`;
    }
    if (!look) look = `<p class="e3-empty-note">${tr("Vybrané prvky nemají žádné společné vlastnosti. Zarovnání a rozmístění najdete níže.")}</p>`;
    const grouped = this._e3InGroup();
    const count = (this._templateEditorElements || []).length;
    return `<div class="e3-ph"><span class="e3-thumb is-mini is-icon" style="width:56px;aspect-ratio:56/40"><ha-icon icon="mdi:select-multiple"></ha-icon></span><span><strong>${this._e3MultiLabel(n)}</strong><small>${e3esc(summary)}${grouped ? ` · ${e3esc(tr("seskupeno"))}` : ""}</small></span>
        ${this._e3Ib("dup", "content-duplicate", "Duplikovat (Ctrl+D)")}${this._e3Ib("del", "trash-can-outline", "Smazat (Delete)", "", "is-danger")}</div>
      <div class="e3-act-row"><button type="button" class="e3-btn" data-e3-act="${grouped ? "m-ungroup" : "m-group"}"><ha-icon icon="mdi:${grouped ? "ungroup" : "group"}"></ha-icon>${tr(grouped ? "Zrušit seskupení" : "Seskupit")}<kbd>${grouped ? "Ctrl+Shift+G" : "Ctrl+G"}</kbd></button><button type="button" class="e3-btn" data-e3-act="m-deselect"><ha-icon icon="mdi:selection-off"></ha-icon>${tr("Zrušit výběr")}</button></div>
      ${this._e3Sec("look", "Společný vzhled", look, { open: true })}
      ${this._e3Sec("geo", "Poloha: zarovnání a rozmístění", `${this._e3AlignButtons()}${this._e3Field("Seskupení", `<p class="e3-empty-note">${tr("Seskupení platí jen do zavření editoru (neukládá se do šablony).")}</p>`)}`, { open: true })}
      ${this._e3Sec("layers", "Prvky a vrstvy", this._e3LayersHtml(), { hint: count ? String(count) : "" })}`;
  },
};
