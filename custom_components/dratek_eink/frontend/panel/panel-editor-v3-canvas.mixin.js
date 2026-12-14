// Editor šablon v3 - plátno: pohled (zoom, posun, pinch), výběr, přesun, změna velikosti, vodítka, šipky.
//
// Plátno je HTML (stejné jako dřív, kreslí ho _renderDisplayTemplateSurface). Pohled je jedna transformace
// elementu .e3-world; během tažení se mění jen style jednoho prvku a rámečku, stránka se přestaví až po puštění.
// Rámeček výběru a vodítka žijí ve vrstvě .e3-fx, která má stejné otočení jako vrstva prvků, takže fungují
// i u šablon otočených o čtvrt otáčky a nejsou oříznuté okrajem plátna.

const MIN_ZOOM = 0.4;
const MAX_ZOOM = 16;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export const editorV3CanvasMixin = {
  // ------------------------------------------------------------- pohled ---
  _e3Fit() {
    const stage = this._e3("[data-e3-stage]");
    const { refW, refH } = this._e3Ref();
    if (!stage) return { fit: 1, refW, refH, offY: 0, sw: 0, sh: 0 };
    const sw = stage.clientWidth, sh = stage.clientHeight;
    const dock = this._e3IsDock();
    const top = dock ? 62 : 78;
    const bottom = dock ? 14 : 78;
    const availW = Math.max(40, sw - (dock ? 20 : 48));
    const availH = Math.max(40, sh - top - bottom);
    return { fit: Math.max(0.05, Math.min(availW / refW, availH / refH)), refW, refH, offY: (top - bottom) / 2, sw, sh };
  },

  // Nastaví transformaci světa a CSS proměnnou --e3-s (obrácená hodnota drží úchyty a čáry stejně velké na obrazovce).
  _e3ApplyView() {
    const world = this._e3("[data-e3-world]");
    const stage = this._e3("[data-e3-stage]");
    if (!world || !stage) return;
    const { fit, refW, refH, offY } = this._e3Fit();
    const z = clamp(this._e3Zoom || 1, MIN_ZOOM, MAX_ZOOM);
    const s = fit * z;
    const pan = this._e3Pan || { x: 0, y: 0 };
    world.style.transform = `translate(${(-refW * s) / 2 + pan.x}px, ${(-refH * s) / 2 + offY + pan.y}px) scale(${s})`;
    stage.style.setProperty("--e3-s", String(s));
    this._e3("[data-e3-shell]")?.style.setProperty("--e3-s", String(s));
    const readout = this._e3("[data-e3-zoomval]");
    if (readout) readout.textContent = `${Math.round(z * 100)} %`;
    this._e3PlaceCtx();
  },

  _e3SetZoom(next, anchor = null) {
    const { fit, refW, refH, offY, sw, sh } = this._e3Fit();
    const z0 = clamp(this._e3Zoom || 1, MIN_ZOOM, MAX_ZOOM);
    const z1 = clamp(Math.round(next * 1000) / 1000, MIN_ZOOM, MAX_ZOOM);
    if (z1 === z0) return;
    const pan = this._e3Pan || { x: 0, y: 0 };
    const s0 = fit * z0, s1 = fit * z1;
    // Bod pod kurzorem (vůči středu stage) zůstane na místě.
    const p = anchor || { x: 0, y: offY };
    const t0x = (-refW * s0) / 2 + pan.x, t0y = (-refH * s0) / 2 + offY + pan.y;
    const ux = (p.x - t0x) / s0, uy = (p.y - t0y) / s0;
    this._e3Pan = { x: p.x - ux * s1 + (refW * s1) / 2, y: p.y - uy * s1 + (refH * s1) / 2 - offY };
    this._e3Zoom = z1;
    this._e3ApplyView();
  },

  _e3ZoomBy(factor, anchor = null) { this._e3SetZoom((this._e3Zoom || 1) * factor, anchor); },

  _e3ZoomFit() {
    this._e3Zoom = 1;
    this._e3Pan = { x: 0, y: 0 };
    this._e3ApplyView();
  },

  // ------------------------------------------------------ souřadnice ---
  _e3SurfaceEl() { return this._e3("[data-e3-art] .display-template-surface"); },

  // Bod události v souřadnicích uložených prvků (% plátna) - stejně jako starý editor kvůli otočeným šablonám.
  _e3Point(event) {
    const art = this._e3("[data-e3-art]");
    const box = art.getBoundingClientRect();
    const tx = ((event.clientX - box.left) / Math.max(1, box.width)) * 100;
    const ty = ((event.clientY - box.top) / Math.max(1, box.height)) * 100;
    const surface = this._e3SurfaceEl();
    const orientation = surface?.classList.contains("format-wide") ? "landscape" : "portrait";
    let turn = 0;
    try { turn = this._userTemplateQuarterTurn(this._currentUserDisplayTemplate(), orientation); } catch (_e) { turn = 0; }
    const swap = Math.abs(turn) === 1;
    const k = { x: (swap ? box.height : box.width) / 100, y: (swap ? box.width : box.height) / 100 };
    if (turn === 1) return { x: ty, y: 100 - tx, k };
    if (turn === -1) return { x: 100 - ty, y: tx, k };
    return { x: tx, y: ty, k };
  },

  // ------------------------------------------------ rámeček a vodítka ---
  _e3Fx() {
    const world = this._e3("[data-e3-world]");
    if (!world) return null;
    const layer = this._e3("[data-e3-art] .template-editor-overlays");
    let fx = world.querySelector(".e3-fx");
    if (!fx) {
      fx = document.createElement("div");
      fx.className = "e3-fx";
      fx.dataset.e3Fx = "";
      fx.style.cssText = "position:absolute;inset:0;pointer-events:none;z-index:50;";
      world.appendChild(fx);
    }
    // Stejné otočení jako vrstva prvků (u šablon otočených o čtvrt otáčky).
    const style = layer?.getAttribute("style") || "";
    const cls = layer?.classList.contains("is-whole-canvas-rotated") ? "e3-fx is-whole-canvas-rotated" : "e3-fx";
    if (fx.className !== cls) fx.className = cls;
    const base = "position:absolute;inset:0;pointer-events:none;z-index:50;";
    if (fx.getAttribute("style") !== base + style) fx.setAttribute("style", base + style);
    if (cls.includes("rotated")) fx.style.transformOrigin = "center";
    return fx;
  },

  // Sestaví (nebo posune) rámeček u vybraného prvku. Volá se po vykreslení, při tažení a při změně pohledu.
  _e3SyncFrame() {
    const world = this._e3("[data-e3-world]");
    if (!world) return;
    const id = String(this._selectedTemplateEditorElementId || "");
    const item = id ? (this._templateEditorElements || []).find((entry) => entry.id === id) : null;
    const fx = this._e3Fx();
    // Víc vybraných prvků: obrysy prvků a rámeček celku (panel-editor-v3-multi.mixin.js), bez úchytů.
    if (this._e3IsMulti?.()) { this._e3DrawMulti(this._e3Multi); return; }
    fx?.querySelectorAll(".e3-msel,.e3-gframe").forEach((node) => node.remove());
    fx?.querySelectorAll(".e3-frame").forEach((frame) => { if (!item || this._e3Precise) frame.remove(); });
    if (!item || this._e3Precise || !fx) return;
    // Rámeček se řídí uloženými daty prvku a kopíruje i jeho zobrazený tvar z vrstvy prvků (pro otočené šablony).
    const el = this._e3(`[data-e3-art] [data-template-overlay-id="${CSS.escape(id)}"]`);
    let frame = fx.querySelector(".e3-frame");
    if (!frame) {
      frame = document.createElement("div");
      frame.className = "e3-frame";
      frame.innerHTML = ["nw", "n", "ne", "e", "se", "s", "sw", "w"].map((h) => `<i class="e3-h is-${h}" data-e3-h="${h}"></i>`).join("");
      fx.appendChild(frame);
    }
    const x = el ? el.style.left : `${item.x}%`;
    const y = el ? el.style.top : `${item.y}%`;
    const w = el ? el.style.width : `${item.w}%`;
    const h = el ? el.style.height : `${item.h}%`;
    const rot = el ? el.style.transform : `rotate(${item.rotation || 0}deg)`;
    frame.style.cssText = `left:${x};top:${y};width:${w};height:${h};transform:${rot}`;
    const rect = (el || frame).getBoundingClientRect();
    frame.classList.toggle("is-small", rect.width < 72 || rect.height < 72);
  },

  _e3SetGuides(guides) {
    const fx = this._e3Fx();
    if (!fx) return;
    const want = guides || [];
    const have = [...fx.querySelectorAll(".e3-guide")];
    have.forEach((g, index) => { if (index >= want.length) g.remove(); });
    want.forEach((guide, index) => {
      let node = have[index];
      if (!node) { node = document.createElement("div"); fx.appendChild(node); }
      node.className = `e3-guide is-${guide.axis}`;
      if (guide.axis === "v") { node.style.left = `${guide.at}%`; node.style.top = ""; } else { node.style.top = `${guide.at}%`; node.style.left = ""; }
    });
  },

  // Plovoucí lišta u prvku (na mobilu je v doku, tam se nepolohuje).
  _e3PlaceCtx() {
    const ctx = this._e3("[data-e3-ctx]");
    if (!ctx || ctx.hidden) return;
    if (this._e3IsDock()) { ctx.style.left = ctx.style.top = ""; return; }
    const main = this._e3(".e3-main");
    if (!main) return;
    const id = String(this._selectedTemplateEditorElementId || "");
    const part = String(this._selectedTemplatePart || "");
    const target = this._e3IsMulti?.() ? this._e3(".e3-gframe")
      : id
      ? this._e3(`[data-e3-art] [data-template-overlay-id="${CSS.escape(id)}"]`)
      : (part ? this._e3(`[data-e3-art] [data-template-editable-part="${CSS.escape(part)}"]`) : null);
    const mr = main.getBoundingClientRect();
    const cw = ctx.offsetWidth, ch = ctx.offsetHeight;
    let left, top;
    if (target) {
      const r = target.getBoundingClientRect();
      left = r.left + r.width / 2 - mr.left - cw / 2;
      top = r.top - mr.top - ch - 12;
      if (top < 70) {
        top = r.bottom - mr.top + 12;
        if (top + ch > mr.height - 76) top = Math.max(70, r.top - mr.top + 8);
      }
    } else {
      left = (mr.width - cw) / 2; top = 70;
    }
    left = clamp(left, 8, Math.max(8, mr.width - cw - 8));
    top = clamp(top, 8, Math.max(8, mr.height - ch - 8));
    // Nezakrývá tlačítko Přidat.
    if (top < 68 && left < 168) left = 168;
    ctx.style.left = `${Math.round(left)}px`;
    ctx.style.top = `${Math.round(top)}px`;
  },

  // ------------------------------------------------------------ navázání ---
  _e3BindDynamic(shell) {
    this._e3Resize?.disconnect?.();
    this._e3Resize = null;
    const stage = shell.querySelector("[data-e3-stage]");
    if (stage && typeof ResizeObserver === "function") {
      let first = true;
      this._e3Resize = new ResizeObserver(() => {
        if (first) { first = false; return; }
        this._e3ApplyView(); this._e3SyncFrame();
      });
      this._e3Resize.observe(stage);
    }
    this._e3ApplyView();
    this._e3SyncFrame();
    this._e3PlaceCtx();
    try { this._paintTemplatePalettePreviews?.(); } catch (_e) { /* náhledy dlaždic jsou jen ozdoba */ }
    this._e3BindPickers(shell);
    this._e3FillParts?.();
    this._e3FitThumbs?.(shell);
    if (this._e3PendingFocus) {
      const want = this._e3PendingFocus;
      this._e3PendingFocus = null;
      window.setTimeout(() => {
        const field = this._e3(want === "text" ? "[data-e3-text]" : want);
        if (field) { field.focus({ preventScroll: true }); field.select?.(); }
      }, 30);
    }
  },

  // --------------------------------------------------------- tažení a gesta ---
  _e3BindStage(stage) {
    if (!stage) return;
    this._e3Ptrs = new Map();
    stage.addEventListener("pointerdown", (event) => this._e3Down(event, stage), true);
    stage.addEventListener("pointermove", (event) => this._e3Move(event, stage));
    stage.addEventListener("pointerup", (event) => this._e3Up(event, stage));
    stage.addEventListener("pointercancel", (event) => this._e3Up(event, stage, true));
    stage.addEventListener("lostpointercapture", (event) => { this._e3Ptrs?.delete(event.pointerId); });
    stage.addEventListener("wheel", (event) => {
      event.preventDefault();
      const rect = stage.getBoundingClientRect();
      const anchor = { x: event.clientX - rect.left - rect.width / 2, y: event.clientY - rect.top - rect.height / 2 };
      const delta = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaY;
      this._e3ZoomBy(Math.exp(-delta * (event.ctrlKey ? 0.01 : 0.0022)), anchor);
    }, { passive: false });
    stage.addEventListener("dblclick", (event) => {
      if (event.target.closest("[data-template-overlay-id]")) { this._e3FocusText?.(); return; }
      if (!event.target.closest(".template-editable-part")) this._e3ZoomFit();
    });
    // Rozlišení přetažené položky z palety: vložení na místo puštění (stejná logika jako dřív).
    const surface = this._e3SurfaceEl();
    if (surface) {
      surface.addEventListener("dragover", (event) => {
        if ([...(event.dataTransfer?.types || [])].some((type) => type === "Files" || type === "application/x-dratek-template-element")) {
          event.preventDefault();
          event.dataTransfer.dropEffect = "copy";
        }
      });
    }
  },

  _e3Down(event, stage) {
    if (this._e3Precise) return;
    if (event.pointerType === "mouse" && event.button !== 0 && event.button !== 1) return;
    this._e3Ptrs ||= new Map();
    this._e3Ptrs.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const target = event.target;
    if (this._e3Ptrs.size === 2) { this._e3StartPinch(stage); event.preventDefault(); event.stopPropagation(); return; }
    if (this._e3Ptrs.size > 2) return;
    this._e3ClosePop();
    this._e3CloseMenu();
    try { this.shadowRoot.activeElement?.blur?.(); } catch (_e) { /* nic */ }
    const handle = target.closest?.("[data-e3-h]");
    const overlay = target.closest?.("[data-template-overlay-id]");
    const part = target.closest?.(".template-editable-part");
    if (part && !overlay && !handle) return; // části hotové šablony obslouží původní logika
    event.preventDefault();
    event.stopPropagation();
    stage.setPointerCapture?.(event.pointerId);
    const base = { pointerId: event.pointerId, sx: event.clientX, sy: event.clientY, moved: false, touch: event.pointerType !== "mouse" };
    // Shift / Ctrl / Cmd nebo režim „Vybrat více“ přidává do výběru; prvek ve víceprvkovém výběru se táhne celý.
    const additive = !!(event.shiftKey || event.ctrlKey || event.metaKey || this._e3MultiMode);
    if (handle || overlay) {
      const id = handle ? String(this._selectedTemplateEditorElementId || "") : overlay.dataset.templateOverlayId;
      const item = (this._templateEditorElements || []).find((entry) => entry.id === id);
      if (!item) return;
      if (!handle) {
        const sel = this._e3SelIds();
        if (additive || (sel.length >= 2 && sel.includes(id)) || this._e3Expand([id]).length >= 2) {
          this._e3StartGroupDrag(event, stage, base, id, additive, sel);
          return;
        }
      }
      const wasSelected = this._selectedTemplateEditorElementId === id;
      if (!wasSelected) {
        this._e3Multi = [];
        this._selectedTemplateEditorElementId = id;
        this._selectedTemplatePart = "";
        stage.querySelectorAll(".template-overlay.is-selected").forEach((n) => n.classList.remove("is-selected"));
        overlay?.classList.add("is-selected");
        this._e3SyncFrame();
      }
      const normalized = this._normalizeTemplateEditorElement(item);
      const start = this._e3Point(event);
      this._e3Drag = {
        ...base, kind: handle ? "resize" : "move", id, handle: handle?.dataset.e3H || "", start, wasSelected, selectedNow: !wasSelected,
        origin: { x: normalized.x, y: normalized.y, w: normalized.w, h: normalized.h, rot: Number(normalized.rotation || 0) },
        targets: this._e3SnapTargets(id), hist: false, type: item.type,
      };
      return;
    }
    // Prázdné místo: myš kreslí výběrový obdélník (lasso), prostřední tlačítko / mezerník / dotyk posouvá pohled; klepnutí zruší výběr.
    this._e3StartEmptyDrag(event, stage, base, additive);
  },

  _e3Move(event, stage) {
    const ptr = this._e3Ptrs?.get(event.pointerId);
    if (ptr) { ptr.x = event.clientX; ptr.y = event.clientY; }
    if (this._e3Pinch) { this._e3PinchMove(stage); return; }
    const drag = this._e3Drag;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const dist = Math.hypot(event.clientX - drag.sx, event.clientY - drag.sy);
    if (!drag.moved) {
      if (dist < (drag.touch ? 7 : 3)) return;
      drag.moved = true;
      this._e3("[data-e3-shell]")?.classList.add("is-dragging");
    }
    if (drag.kind === "pan") {
      this._e3Pan = { x: drag.panX + event.clientX - drag.sx, y: drag.panY + event.clientY - drag.sy };
      this._e3ApplyView();
      return;
    }
    if (drag.kind === "lasso") { this._e3MoveLasso(drag, event); return; }
    if (drag.kind === "gmove") { this._e3MoveGroup(drag, event); return; }
    const item = (this._templateEditorElements || []).find((entry) => entry.id === drag.id);
    if (!item) return;
    if (!drag.hist) { this._pushTemplateHistory?.(); drag.hist = true; }
    const point = this._e3Point(event);
    const snapOff = event.altKey || this._e3SnapOff;
    const result = drag.kind === "move"
      ? this._e3CalcMove(drag, point, snapOff, event)
      : this._e3CalcResize(drag, point, snapOff, event);
    Object.assign(item, { x: result.x, y: result.y, w: result.w, h: result.h });
    const el = this._e3(`[data-e3-art] [data-template-overlay-id="${CSS.escape(drag.id)}"]`);
    if (el) { el.style.left = `${result.x}%`; el.style.top = `${result.y}%`; el.style.width = `${result.w}%`; el.style.height = `${result.h}%`; }
    if (item.type === "widget" && drag.kind === "resize") this._e3wRepaintSoon(item);
    this._e3SyncFrame();
    this._e3SetGuides(result.guides);
  },

  _e3Up(event, stage, cancelled = false) {
    this._e3Ptrs?.delete(event.pointerId);
    if (this._e3Pinch) {
      if (this._e3Ptrs.size < 2) { this._e3Pinch = null; this._e3Drag = null; stage.classList.remove("is-panning"); }
      return;
    }
    const drag = this._e3Drag;
    if (!drag || drag.pointerId !== event.pointerId) return;
    this._e3Drag = null;
    stage.classList.remove("is-panning");
    this._e3("[data-e3-shell]")?.classList.remove("is-dragging");
    this._e3SetGuides([]);
    try { stage.releasePointerCapture?.(event.pointerId); } catch (_e) { /* už uvolněno */ }
    if (drag.kind === "pan") {
      if (!drag.moved && !cancelled && drag.hadSel) {
        this._selectedTemplateEditorElementId = ""; this._selectedTemplatePart = ""; this._e3Multi = [];
        this._render(); this._paint();
      }
      return;
    }
    if (drag.kind === "lasso") { this._e3UpLasso(drag, cancelled); return; }
    if (drag.kind === "gmove") { this._e3UpGroup(drag, cancelled); return; }
    if (drag.moved || drag.selectedNow) {
      this._templateSaveResult = null;
      this._render(); this._paint();
      return;
    }
    // Klepnutí na už vybraný text = psaní.
    if (drag.wasSelected && drag.kind === "move" && !cancelled && ["text", "button", "signal"].includes(drag.type) && drag.touch) this._e3FocusText?.();
  },

  // ----------------------------------------------------------- pinch ---
  _e3StartPinch(stage) {
    const [a, b] = [...this._e3Ptrs.values()];
    // Rozpracované tažení prvku se dokončí tak, jak je (historie už je uložená).
    if (this._e3Drag && this._e3Drag.kind !== "pan" && this._e3Drag.moved) { this._e3SetGuides([]); }
    if (this._e3Drag?.kind === "lasso") { this._e3SetLasso(null); this._e3SyncFrame(); }
    this._e3Drag = null;
    this._e3("[data-e3-shell]")?.classList.remove("is-dragging");
    const rect = stage.getBoundingClientRect();
    const { fit, refW, refH, offY } = this._e3Fit();
    const z = clamp(this._e3Zoom || 1, MIN_ZOOM, MAX_ZOOM);
    const s = fit * z;
    const pan = this._e3Pan || { x: 0, y: 0 };
    const c = { x: (a.x + b.x) / 2 - rect.left - rect.width / 2, y: (a.y + b.y) / 2 - rect.top - rect.height / 2 };
    const t0 = { x: (-refW * s) / 2 + pan.x, y: (-refH * s) / 2 + offY + pan.y };
    this._e3Pinch = { d0: Math.max(10, Math.hypot(a.x - b.x, a.y - b.y)), z0: z, ux: (c.x - t0.x) / s, uy: (c.y - t0.y) / s, fit, refW, refH, offY };
  },

  _e3PinchMove(stage) {
    const pinch = this._e3Pinch;
    if (!pinch || this._e3Ptrs.size < 2) return;
    const [a, b] = [...this._e3Ptrs.values()];
    const rect = stage.getBoundingClientRect();
    const c = { x: (a.x + b.x) / 2 - rect.left - rect.width / 2, y: (a.y + b.y) / 2 - rect.top - rect.height / 2 };
    const z = clamp(pinch.z0 * Math.hypot(a.x - b.x, a.y - b.y) / pinch.d0, MIN_ZOOM, MAX_ZOOM);
    const s = pinch.fit * z;
    this._e3Zoom = z;
    this._e3Pan = { x: c.x - pinch.ux * s + (pinch.refW * s) / 2, y: c.y - pinch.uy * s + (pinch.refH * s) / 2 - pinch.offY };
    this._e3ApplyView();
  },

  // ---------------------------------------------- přichytávání, výpočty ---
  _e3SnapTargets(excludeId) {
    const xs = new Set([0, 50, 100]), ys = new Set([0, 50, 100]);
    for (const raw of this._templateEditorElements || []) {
      if (Array.isArray(excludeId) ? excludeId.includes(raw.id) : raw.id === excludeId) continue;
      const n = this._normalizeTemplateEditorElement(raw);
      xs.add(round2(n.x)); xs.add(round2(n.x + n.w / 2)); xs.add(round2(n.x + n.w));
      ys.add(round2(n.y)); ys.add(round2(n.y + n.h / 2)); ys.add(round2(n.y + n.h));
    }
    return { xs: [...xs], ys: [...ys] };
  },

  // Najde nejbližší cíl pro některou z hran; vrací posun a čáru vodítka.
  _e3SnapAxis(edges, targets, threshold) {
    let best = null;
    for (const edge of edges) {
      for (const target of targets) {
        const d = target - edge;
        if (Math.abs(d) <= threshold && (!best || Math.abs(d) < Math.abs(best.d))) best = { d, at: target };
      }
    }
    return best;
  },

  _e3CalcMove(drag, point, snapOff, event) {
    const o = drag.origin;
    let dx = point.x - drag.start.x, dy = point.y - drag.start.y;
    if (event.shiftKey) { if (Math.abs(dx * point.k.x) > Math.abs(dy * point.k.y)) dy = 0; else dx = 0; }
    let x = o.x + dx, y = o.y + dy;
    const guides = [];
    if (!snapOff) {
      const tx = 7 / point.k.x, ty = 7 / point.k.y;
      const sx = this._e3SnapAxis([x, x + o.w / 2, x + o.w], drag.targets.xs, tx);
      const sy = this._e3SnapAxis([y, y + o.h / 2, y + o.h], drag.targets.ys, ty);
      if (sx) { x += sx.d; guides.push({ axis: "v", at: sx.at }); }
      if (sy) { y += sy.d; guides.push({ axis: "h", at: sy.at }); }
    }
    return { x: round2(clamp(x, 0, 100 - o.w)), y: round2(clamp(y, 0, 100 - o.h)), w: o.w, h: o.h, guides };
  },

  // Změna velikosti v rovině prvku (i otočeného): protější hrana/roh zůstane na místě.
  _e3CalcResize(drag, point, snapOff, event) {
    const o = drag.origin;
    const k = point.k;
    const handle = drag.handle;
    const sx = handle.includes("e") ? 1 : handle.includes("w") ? -1 : 0;
    const sy = handle.includes("s") ? 1 : handle.includes("n") ? -1 : 0;
    const rad = (o.rot * Math.PI) / 180;
    const cos = Math.cos(rad), sin = Math.sin(rad);
    // Posun ukazatele v pixelech obrazovky uložené roviny, převedený do os prvku.
    const dxPx = (point.x - drag.start.x) * k.x, dyPx = (point.y - drag.start.y) * k.y;
    const lx = dxPx * cos + dyPx * sin, ly = -dxPx * sin + dyPx * cos;
    const w0 = o.w * k.x, h0 = o.h * k.y;
    let w1 = w0 + sx * lx, h1 = h0 + sy * ly;
    const lock = (event.shiftKey || ["icon", "circle", "qr", "image"].includes(drag.type)) && sx !== 0 && sy !== 0;
    if (lock) {
      const ratio = w0 / Math.max(1, h0);
      if (Math.abs(w1 - w0) / w0 >= Math.abs(h1 - h0) / h0) h1 = w1 / ratio; else w1 = h1 * ratio;
    }
    const minW = 2 * k.x, minH = 2 * k.y;
    w1 = Math.max(minW, w1); h1 = Math.max(minH, h1);
    let guides = [];
    const unrotated = Math.abs(o.rot % 180) < 0.01;
    if (!snapOff && unrotated && !lock) {
      // Přichytávání pohybující se hrany (bez otočení).
      let left = o.x, top = o.y, right = o.x + w1 / k.x * (1), bottom = o.y + h1 / k.y;
      if (sx < 0) { left = o.x + o.w - w1 / k.x; right = o.x + o.w; } else { right = o.x + w1 / k.x; }
      if (sy < 0) { top = o.y + o.h - h1 / k.y; bottom = o.y + o.h; } else { bottom = o.y + h1 / k.y; }
      if (sx !== 0) {
        const hit = this._e3SnapAxis([sx < 0 ? left : right], drag.targets.xs, 7 / k.x);
        if (hit) { if (sx < 0) left += hit.d; else right += hit.d; w1 = (right - left) * k.x; guides.push({ axis: "v", at: hit.at }); }
      }
      if (sy !== 0) {
        const hit = this._e3SnapAxis([sy < 0 ? top : bottom], drag.targets.ys, 7 / k.y);
        if (hit) { if (sy < 0) top += hit.d; else bottom += hit.d; h1 = (bottom - top) * k.y; guides.push({ axis: "h", at: hit.at }); }
      }
      w1 = Math.max(minW, w1); h1 = Math.max(minH, h1);
    }
    // Střed se posune o polovinu změny rozměru ve směru tažené hrany (v osách prvku).
    const dw = w1 - w0, dh = h1 - h0;
    const cxl = sx * dw / 2, cyl = sy * dh / 2;
    const cx = (o.x + o.w / 2) * k.x + cxl * cos - cyl * sin;
    const cy = (o.y + o.h / 2) * k.y + cxl * sin + cyl * cos;
    const w = round2(clamp(w1 / k.x, 2, 100)), h = round2(clamp(h1 / k.y, 2, 100));
    return { x: round2(clamp(cx / k.x - w / 2, 0, 100 - w)), y: round2(clamp(cy / k.y - h / 2, 0, 100 - h)), w, h, guides };
  },

  // ----------------------------------------------------------------- šipky ---
  // Šipky posunou vybraný prvek o 1 pixel displeje, Shift o 10 px. Plynule: jen style, stránka až po krátké pauze.
  _e3Nudge(event) {
    const delta = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
    if (!delta || event.ctrlKey || event.metaKey || event.altKey) return;
    if (this._e3IsMulti?.() && this._e3NudgeMulti(event, delta)) return;
    const item = this._templateEditorElement?.();
    if (!item) return;
    const { shape } = this._e3Ref();
    const step = event.shiftKey ? 10 : 1;
    const w = Number(item.w || 0), h = Number(item.h || 0);
    const nx = clamp(Number(item.x || 0) + (delta[0] * step * 100) / shape.width, 0, 100 - w);
    const ny = clamp(Number(item.y || 0) + (delta[1] * step * 100) / shape.height, 0, 100 - h);
    event.preventDefault();
    event.stopPropagation();
    if (nx === item.x && ny === item.y) return;
    const now = Date.now();
    if (!this._e3NudgeAt || now - this._e3NudgeAt > 700) this._pushTemplateHistory?.();
    this._e3NudgeAt = now;
    item.x = round2(nx); item.y = round2(ny);
    const el = this._e3(`[data-e3-art] [data-template-overlay-id="${CSS.escape(item.id)}"]`);
    if (el) { el.style.left = `${item.x}%`; el.style.top = `${item.y}%`; }
    this._e3SyncFrame();
    this._e3PlaceCtx();
    this._e3Touch();
    window.clearTimeout(this._e3NudgeTimer);
    this._e3NudgeTimer = window.setTimeout(() => { if (this._e3Open) { this._render(); this._paint(); } }, 350);
  },
};

const round2 = (v) => Math.round(v * 100) / 100;
