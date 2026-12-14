// DRATEK display bezel: one component that draws the plastic cradle around EVERY display preview
// (overview cards Velke/Male/Seznam, detail, empty/loading states, gateway/map/queue thumbnails).
//
// The bezel is built from the resolution only (no backend data needed) and is modelled on the
// Picksmart ESL product photos (https://www.picksmarten.com/electronic-shelf-label). Details of the
// per-variant measurements: design-proposal/screens/RAMY-MAPOVANI.md.
//
// How the size class is derived (documented here, used everywhere):
//   1. Physical diagonal in inches. The SDK model names carry only the resolution ("EPA LCD 296x128
//      BWR"), so the diagonal comes from a table of well known panels (KNOWN_INCH) and otherwise from
//      the pixel count: diagonal = hypot(w, h) / ppi, with ppi 112 (<=45k px), 119 (<=200k px),
//      125 (<=700k px) and 150 above (e-paper panels get denser as they grow; 296x128 -> 2.9", 400x300
//      -> 4.2", 800x480 -> 7.5", 1600x1200 -> 13.3" all come out right).
//   2. Class: s (<=3") / m (<=6.8") / l (<=12") / xl (>12"). Each class copies one reference photo:
//      s = 2.13"/2.9" tag (rear plate + LED), m = 4.2" tag (thick sides), l = 7.3"/7.5"/10.2" (grey,
//      thin, barcode sticker), xl = 13.3" (black, thin, barcode sticker).
//   3. The frame is measured in PIXELS OF THE REFERENCE PANEL (pad = fraction * ref long side), not as
//      a fraction of the actual screen, because the plastic border has the same millimetres on every
//      panel of a class while only the pixel density differs slightly.
// Portrait displays are the same hardware turned 90 degrees clockwise: every rectangle (rear plate,
// LED, sticker) is rotated with it.

const KNOWN_INCH = {
  "212x104": 2.13, "250x122": 2.13, "250x128": 2.13, "250x132": 2.6, "296x128": 2.9, "196x96": 1.9, "200x200": 1.54,
  "400x300": 4.2, "400x600": 6.0, "640x384": 7.5, "800x480": 7.5, "960x640": 10.2, "1600x1200": 13.3,
};

export function bezelInches(width, height) {
  const w = Math.max(width, height);
  const h = Math.min(width, height);
  const known = KNOWN_INCH[`${w}x${h}`];
  if (known) return known;
  const px = w * h;
  const ppi = px <= 45000 ? 112 : px <= 200000 ? 119 : px <= 700000 ? 125 : 150;
  return Math.hypot(w, h) / ppi;
}

export function bezelClassFor(width, height) {
  const inch = bezelInches(width, height);
  return inch <= 3 ? "s" : inch <= 6.8 ? "m" : inch <= 12 ? "l" : "xl";
}

// Landscape geometry per class. Lengths are fractions of `ref` (the class' reference long side in
// pixels); t/r/b/l = plastic width around the screen, rear = rear plate peeking out on the left (s only),
// R = outer corner radius, Rs = display corner radius, led/tag in the same fractions.
export const BEZEL_SPECS = {
  s: { ref: 296, t: 0.077, r: 0.112, b: 0.072, l: 0.084, rear: 0.096, R: 0.062, Rs: 0.007, ccw: true, led: { w: 0.034, h: 0.034, kind: "side" }, tag: { w: 0.085, h: 0.37, side: "right", rot: 90 }, photo: "2.9\" / 2.13\" BLE (i124, i62)" },
  m: { ref: 400, t: 0.184, r: 0.148, b: 0.184, l: 0.148, rear: 0, R: 0.066, Rs: 0, led: { w: 0.024, h: 0.024, kind: "side" }, tag: { w: 0.4, h: 0.109, by: 0.059 }, photo: "4.2\" BLE (drawing as in the public integration v1.0.5-beta.3, class large400)" },
  l: { ref: 800, t: 0.096, r: 0.047, b: 0.093, l: 0.047, rear: 0, R: 0.036, Rs: 0.004, led: { w: 0.02, h: 0.016, kind: "top" }, tag: { w: 0.175, h: 0.034 }, photo: "7.3\" / 10.2\" (esl73, i1)" },
  xl: { ref: 1600, t: 0.036, r: 0.047, b: 0.05, l: 0.049, rear: 0, R: 0.017, Rs: 0.002, led: { w: 0.012, h: 0.012, kind: "top" }, tag: { w: 0.12, h: 0.035 }, photo: "13.3\" black (esl133)" },
};

const pct = (value, total) => `${((value / total) * 100).toFixed(3)}%`;

// All numbers are computed in the landscape frame and rotated clockwise for portrait.
export function bezelSpec(width, height) {
  const sw = Math.max(1, Number(width) || 296);
  const sh = Math.max(1, Number(height) || 128);
  const portrait = sh > sw;
  const cls = bezelClassFor(sw, sh);
  const S = BEZEL_SPECS[cls];
  const LW = Math.max(sw, sh);
  const LH = Math.min(sw, sh);
  const k = S.ref;
  const pad = { t: S.t * k, r: S.r * k, b: S.b * k, l: S.l * k };
  const rear = S.rear * k;
  const W = LW + pad.l + pad.r + rear;
  const H = LH + pad.t + pad.b;
  const screen = { x: rear + pad.l, y: pad.t, w: LW, h: LH };
  const face = { x: rear, y: 0, w: W - rear, h: H };
  const ledW = S.led.w * k;
  const ledH = S.led.h * k;
  const led = S.led.kind === "side"
    ? { x: W - pad.r / 2 - ledW / 2, y: pad.t + 0.009 * k, w: ledW, h: ledH }
    : { x: screen.x + screen.w - ledW, y: pad.t / 2 - ledH / 2, w: ledW, h: ledH };
  const tag = S.tag ? { w: S.tag.w * k, h: S.tag.h * k } : null;
  if (tag && S.tag.side === "right") { tag.x = screen.x + screen.w + pad.r / 2 - tag.w / 2; tag.y = screen.y + screen.h / 2 - tag.h / 2; }
  else if (tag) { tag.x = screen.x + screen.w / 2 - tag.w / 2; tag.y = S.tag.by != null ? H - S.tag.by * k - tag.h : H - pad.b / 2 - tag.h / 2; }
  // clockwise quarter turn of a rectangle inside a W x H box
  const rot = (r) => ({ x: H - r.y - r.h, y: r.x, w: r.h, h: r.w });
  // s (the 2.9" tag): portrait is the native orientation, landscape = portrait turned clockwise, so portrait = landscape turned counter-clockwise
  const rotCcw = (r) => ({ x: r.y, y: W - r.x - r.w, w: r.h, h: r.w });
  const place = portrait ? (S.ccw ? rotCcw : rot) : (r) => r;
  const TW = portrait ? H : W;
  const TH = portrait ? W : H;
  const scr = place(screen);
  const fc = place(face);
  const ld = place(led);
  const tg = tag ? place(tag) : null;
  const R = S.R * k;
  const Rs = S.Rs * k;
  const style = [
    `--frame-ratio:${(TW / TH).toFixed(4)}`,
    `--bz-ratio:${(TW / TH).toFixed(4)}`,
    `aspect-ratio:${(TW / TH).toFixed(4)}`,
    `--bz-sx:${pct(scr.x, TW)}`, `--bz-sy:${pct(scr.y, TH)}`, `--bz-sw:${pct(scr.w, TW)}`, `--bz-sh:${pct(scr.h, TH)}`,
    `--bz-rx:${pct(R, TW)}`, `--bz-ry:${pct(R, TH)}`,
    `--bz-srx:${pct(Rs, scr.w)}`, `--bz-sry:${pct(Rs, scr.h)}`,
    `--bz-fl:${pct(fc.x, TW)}`, `--bz-ft:${pct(fc.y, TH)}`, `--bz-fr:${pct(TW - fc.x - fc.w, TW)}`, `--bz-fb:${pct(TH - fc.y - fc.h, TH)}`, `--bz-frx:${pct(R, fc.w)}`, `--bz-fry:${pct(R, fc.h)}`,
    `--bz-lx:${pct(ld.x, TW)}`, `--bz-ly:${pct(ld.y, TH)}`, `--bz-lw:${pct(ld.w, TW)}`, `--bz-lh:${pct(ld.h, TH)}`,
  ];
  if (tg) style.push(`--bz-tx:${pct(tg.x, TW)}`, `--bz-ty:${pct(tg.y, TH)}`, `--bz-tw:${pct(tg.w, TW)}`, `--bz-th:${pct(tg.h, TH)}`);
  // clockwise turn of the (horizontal, bars on top) label drawing: s = 90 in landscape / 0 in portrait, the others 0 / 90
  const tagRot = tg ? (((S.tag.rot || 0) + (portrait ? (S.ccw ? -90 : 90) : 0)) % 360 + 360) % 360 : 0;
  return { cls, portrait, ratio: TW / TH, hasTag: !!tg, tagRot, tagNat: S.tag ? { w: S.tag.side === "right" ? S.tag.h : S.tag.w, h: S.tag.side === "right" ? S.tag.w : S.tag.h } : null, style: style.join(";"), inches: bezelInches(sw, sh) };
}

// Label with a bar code and the last four address bytes ("92.81.43.69"): the bars are generated from the
// address (same display = same code, no library), without a known address a neutral pattern and no number.
// Drawn in its natural horizontal layout (bars on top, number below) and turned inside the SVG.
function bezelBars(seedText) {
  let h = 2166136261;
  for (const ch of String(seedText)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; }
  const rnd = () => { h = (h + 0x6d2b79f5) >>> 0; let t = Math.imul(h ^ (h >>> 15), 1 | h); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const bars = [];
  let x = 0;
  const total = 110;
  while (x < total) {
    const wb = Math.min(total - x, 1 + Math.floor(rnd() * 3));
    bars.push([x, wb]);
    x += wb + 1 + Math.floor(rnd() * 2);
  }
  return bars;
}
export function bezelAddressNumber(address) {
  const parts = String(address || "").split(":");
  const last = parts.slice(-4);
  return parts.length >= 4 && last.every((part) => /^[0-9A-Fa-f]{2}$/.test(part)) ? last.map((part) => part.toUpperCase()).join(".") : "";
}
function bezelTagSvg(spec, address) {
  const num = bezelAddressNumber(address);
  const NW = 100;
  const NH = Math.round(NW * spec.tagNat.h / spec.tagNat.w * 100) / 100;
  const rot = spec.tagRot;
  const vw = rot % 180 ? NH : NW;
  const vh = rot % 180 ? NW : NH;
  const unit = NW / 110;
  const bh = (num ? NH * 0.56 : NH * 0.8);
  const d = bezelBars(num || "neutral").map(([bx, bw]) => `M${(bx * unit).toFixed(2)} ${(NH * 0.1).toFixed(2)}h${(bw * unit).toFixed(2)}v${bh.toFixed(2)}h${(-bw * unit).toFixed(2)}z`).join("");
  const text = num ? `<text class="dz-bz-num" x="${NW / 2}" y="${(NH * 0.93).toFixed(2)}" text-anchor="middle" font-family="ui-monospace,SFMono-Regular,Menlo,Consolas,monospace" font-size="${(NH * 0.25).toFixed(2)}" font-weight="600" fill="#2a2a2a">${num}</text>` : "";
  const tf = rot === 90 ? ` transform="translate(${NH} 0) rotate(90)"` : rot === 270 ? ` transform="translate(0 ${NW}) rotate(-90)"` : "";
  return `<svg viewBox="0 0 ${vw} ${vh}" preserveAspectRatio="xMidYMid meet" width="100%" height="100%" shape-rendering="crispEdges"><g${tf}><path d="${d}" fill="#1c1c1c"/>${text}</g></svg>`;
}

// Opening part of the bezel (the box, rear plate, LED, sticker and the display slot); the caller puts
// the display (SVG) in and closes with bezelClose(). The element keeps the class `device-preview-fit`
// so every existing sizing rule of cards / detail / thumbnails keeps working.
export function bezelOpen(width, height, extraClass = "", address = "") {
  const spec = bezelSpec(width, height);
  return `<div class="device-preview-fit dz-bz dz-bz-${spec.cls}${spec.portrait ? " dz-bz-rot" : ""} ${extraClass}" data-bezel="${spec.cls}" style="${spec.style}">`
    + `<span class="dz-bz-led" aria-hidden="true"></span>${spec.hasTag ? `<span class="dz-bz-tag" aria-hidden="true">${bezelTagSvg(spec, address)}</span>` : ""}<div class="dz-bz-screen">`;
}
export function bezelClose() { return "</div></div>"; }

export const BEZEL_CSS = `
/* ---- display bezel (panel-bezel.js): physical label, white/grey in both themes ---- */
.device-preview-wrap{grid-template-columns:minmax(0,100%)}
.dz-bz{--bz-edge:rgba(60,72,78,.26);--bz-face:linear-gradient(180deg,#fcfcfc 0%,#f1f3f3 58%,#e5e8e8 100%);--bz-rear:linear-gradient(180deg,#f6f7f7,#e2e5e6);
  --bz-shadow:0 1px 1px rgba(10,30,35,.16),0 6px 14px -6px rgba(10,30,35,.42);
  position:relative;display:block;box-sizing:border-box;width:calc(var(--bz-h,190px) * var(--frame-ratio,2.2));max-width:100%;height:auto;min-width:0;min-height:0;
  border-radius:var(--bz-rx,6%)/var(--bz-ry,12%);background:var(--bz-face);isolation:isolate;margin-inline:auto;
  box-shadow:0 0 0 1px var(--bz-edge),inset 0 1px 0 rgba(255,255,255,.95),inset 0 -2px 3px rgba(0,0,0,.06),var(--bz-shadow)}
.preview-mini .dz-bz{--bz-h:30px}.preview-compact .dz-bz{--bz-h:112px}.preview-large .dz-bz,.preview-full .dz-bz{--bz-h:190px}.preview-template .dz-bz{--bz-h:470px}
.display-template-dropzone:not(.is-image-navigation){overflow:visible!important}
.dz-bz-s{background:var(--bz-rear)}
.dz-bz-s::before{content:"";position:absolute;left:var(--bz-fl,0);top:var(--bz-ft,0);right:var(--bz-fr,0);bottom:var(--bz-fb,0);z-index:0;border-radius:var(--bz-frx,6%)/var(--bz-fry,12%);background:var(--bz-face);
  box-shadow:-1px 0 0 rgba(30,45,50,.22),-3px 0 4px -1px rgba(10,30,35,.12),inset 0 1px 0 rgba(255,255,255,.95),inset 0 -2px 3px rgba(0,0,0,.07)}
.dz-bz-m{--bz-face:linear-gradient(180deg,#ffffff 0%,#f6f7f7 60%,#ecefef 100%)}
.dz-bz-l{--bz-edge:rgba(60,70,75,.2);--bz-face:linear-gradient(180deg,#eceeee 0%,#e6e8e8 60%,#dfe2e2 100%)}
.dz-bz-xl{--bz-edge:rgba(0,0,0,.65);--bz-face:linear-gradient(180deg,#17191c 0%,#0c0d0f 100%);
  box-shadow:0 0 0 1px var(--bz-edge),inset 0 1px 0 rgba(255,255,255,.14),var(--bz-shadow)}
.dz-bz-screen{position:absolute;z-index:2;left:var(--bz-sx);top:var(--bz-sy);width:var(--bz-sw);height:var(--bz-sh);overflow:hidden;container-type:inline-size;
  border-radius:var(--bz-srx,1%)/var(--bz-sry,1%);background:#eeeeea;box-shadow:0 0 0 1px rgba(0,0,0,.13)}
.dz-bz-xl .dz-bz-screen{box-shadow:0 0 0 1px rgba(0,0,0,.7)}
.dz-bz-screen::after{content:"";position:absolute;inset:0;z-index:6;border-radius:inherit;pointer-events:none;box-shadow:inset 0 1px 2px rgba(0,0,0,.24),inset 0 0 0 1px rgba(0,0,0,.07)}
.dz-bz-screen>.dz-bz-svg{display:block;width:100%;height:100%}
.dz-bz-screen .designer-device-stage>.designer-device-screen{border:0!important;box-shadow:none!important}
.dz-bz-led{position:absolute;z-index:3;left:var(--bz-lx);top:var(--bz-ly);width:var(--bz-lw);height:var(--bz-lh);border-radius:22%;
  background:#6fe6f2;box-shadow:0 0 0 1px rgba(0,60,70,.14),0 0 4px rgba(60,215,235,.75)}
.dz-bz-s .dz-bz-led,.dz-bz-m .dz-bz-led{display:none}
.dz-bz-l .dz-bz-led{background:transparent;box-shadow:inset 0 0 0 1px rgba(0,0,0,.3);border-radius:18%}
.dz-bz-xl .dz-bz-led{background:#f2f2f2;box-shadow:none;border-radius:12%}
.dz-bz-tag{position:absolute;z-index:3;left:var(--bz-tx);top:var(--bz-ty);width:var(--bz-tw);height:var(--bz-th);border-radius:2px;background:linear-gradient(180deg,#d4d5d4,#bfc0bf);
  box-shadow:0 0 0 1px rgba(0,0,0,.28)}
.dz-bz-m{--bz-face:#fbfbfb;--bz-edge:rgba(60,72,78,.22);box-shadow:0 0 0 1px var(--bz-edge),inset 0 0 0 calc(var(--bz-h,190px) * .015) #eee8e8,var(--bz-shadow)}
.dz-bz-m::before{content:"";position:absolute;z-index:1;left:11.4%;right:11.4%;top:3.5%;bottom:4.1%;border-radius:5.3%/5.1%;background:#bababa}
.dz-bz-m.dz-bz-rot::before{left:4.1%;right:3.5%;top:11.4%;bottom:11.4%}
.dz-bz-m .dz-bz-tag{background:#fff;box-shadow:none;border-radius:1px}
.dz-bz-s .dz-bz-tag{background:none;box-shadow:none;border-radius:0}
.dz-bz-tag>svg{display:block}
.dz-bz-s.dz-bz-rot::before{box-shadow:0 1px 0 rgba(30,45,50,.22),0 3px 4px -1px rgba(10,30,35,.12),inset 0 1px 0 rgba(255,255,255,.95),inset 0 -2px 3px rgba(0,0,0,.07)}
.preview-mini .dz-bz-tag{display:none}
.preview-mini .dz-bz{box-shadow:0 0 0 1px var(--bz-edge),0 1px 2px rgba(10,30,35,.25)}
.preview-mini .dz-bz-screen::after{box-shadow:inset 0 0 0 1px rgba(0,0,0,.12)}
/* empty display: paper with a faint hatch, never a bare hatch without a frame */
.dz-bz-screen>.device-preview-empty{position:absolute;inset:0;z-index:4;display:grid;place-items:center;margin:0;padding:0;
  background:repeating-linear-gradient(135deg,transparent 0 7px,rgba(0,40,45,.035) 7px 8px),linear-gradient(180deg,#f9f9f6,#efefea);color:#6b777a}
.dz-bz-screen>.device-preview-empty span{display:grid;justify-items:center;gap:.35em;font-size:clamp(9px,4.6cqw,15px);font-weight:700;color:#6b777a;text-align:center}
.dz-bz-screen>.device-preview-empty ha-icon{--mdc-icon-size:clamp(14px,9cqw,30px);color:#7d8b8e}
.preview-mini .dz-bz-screen>.device-preview-empty span{font-size:0;gap:0}.preview-mini .dz-bz-screen>.device-preview-empty ha-icon{--mdc-icon-size:12px}
@container (max-width:90px){.dz-bz-screen>.device-preview-empty span{font-size:0;gap:0}}
/* invitation inside the paper of an empty large card */
.dz-bz-screen .studio-empty-preview{position:absolute;inset:0;width:100%;height:100%!important;min-height:0;margin:0;aspect-ratio:auto!important;padding:3%;border:0;border-radius:0;box-shadow:none;
  background:repeating-linear-gradient(135deg,transparent 0 7px,rgba(0,40,45,.04) 7px 8px),linear-gradient(180deg,#f9f9f6,#efefea);color:#00666a;gap:2%}
.dz-bz-screen .studio-empty-preview:hover{background:repeating-linear-gradient(135deg,transparent 0 7px,rgba(0,40,45,.05) 7px 8px),linear-gradient(180deg,#eaf6f6,#dcefef);border:0}
.dz-bz-screen .studio-empty-preview strong{font-size:clamp(11px,5.4cqw,19px);color:#00666a}
.dz-bz-screen .studio-empty-preview small{font-size:clamp(9px,3.4cqw,13px);color:#4a5a5d;max-width:none}
.dz-bz-screen .studio-empty-preview .ep-art svg{width:clamp(16px,11cqw,44px);height:clamp(16px,11cqw,44px)}
@container (max-width:170px){.dz-bz-screen .studio-empty-preview small{display:none}}
/* dark theme: the label stays a light physical object, it only gets a thin light outline and a deeper shadow */
:host([data-dratek-dark="true"]) .dz-bz{--bz-edge:rgba(255,255,255,.42);--bz-shadow:0 0 0 3px rgba(255,255,255,.06),0 8px 18px -4px rgba(0,0,0,.75)}
:host([data-dratek-dark="true"]) .dz-bz-xl{--bz-edge:rgba(255,255,255,.5)}
@media(prefers-color-scheme:dark){:host(:not([data-dratek-dark])) .dz-bz{--bz-edge:rgba(255,255,255,.42);--bz-shadow:0 0 0 3px rgba(255,255,255,.06),0 8px 18px -4px rgba(0,0,0,.75)}
:host(:not([data-dratek-dark])) .dz-bz-xl{--bz-edge:rgba(255,255,255,.5)}}
`;
