// Plastický stínovaný styl pro VŠECHNY ikony šablon na vícebarevných displejích (BWRY, 6 a 7 barev).
// Navazuje na icons-color.js (počasí). Volá ho `c.icon` v kit.js; API ikon (jméno, poloha, velikost,
// barva) se nemění, šablony se nepřepisují. BW, BWR a tmavý styl se sem nedostanou.
//
// Systém (dvě vrstvy):
//  A) RUČNÍ KRESBY (`HAND`, 24 x 24): nejčastější ikony nakreslené po částech (každá část má vlastní
//     barvu podle významu, obrys, stín a odlesk): teploměr, kapka/vlhkost, žárovka, blesk, dům, srdce,
//     baterie, zámek, zvonek, OK, varování, list/rostlina, hvězda, Wi-Fi, kalendář, hodiny.
//     Přiřazení jména -> kresba je v `HAND_MATCH` (regulární výrazy nad jménem bez "mdi:").
//  B) GENERÁTOR pro všechny ostatní MDI ikony (tisíce): z cesty ikony (vnořené <svg> z host._svgIcon)
//     se vyrobí stejný styl: výplň barvou sémantické skupiny (iconTone v kit.js: teplo/alarm červeně,
//     voda a síť modře, příroda zeleně, energie žlutě), od 56 px tenký černý obrys, stín jako rastr 1 px
//     posunutý vpravo dolů, spodní pás stejné ikony v tmavším tónu (rastr černé na barvě; žlutá ->
//     oranžová na 7 barvách) a od 56 px světlý pruh nahoře (bílý rastr). Neutrální (inkoustové) ikony
//     jsou černé; od 32 px mají jen stínový rastr.
//
// Pravidla (stejná jako u počasí): světlo zleva nahoře; žádné přechody a antialiasing mezi tóny - stíny
// jsou plochý tón nebo rastr 1 px v souřadnicích displeje; detail podle velikosti: < 28 px ploché plochy
// (jen obrys + výplň), 28-55 px jeden stín, od 56 px odlesk a obrys; BWRY je lehčí varianta (žlutá/červená,
// černý rastr, bez modré a zelené; modrá -> černá, zelená -> žlutá).

let uid = 0;
const f = (value) => (Math.round(value * 1000) / 1000).toString();

// ---------------------------------------------------------------- malíř ---------------------------
function painter(c, S) {
  const VB = 24;
  const u = VB / S;
  const INK = c.INK;
  const full = c.pal === "color";
  const level = S < 28 ? 0 : S < 56 ? 1 : 2;
  const px = S < 56 ? 1 : Math.round(S / 40);
  const ow = px * u;
  const parts = [];
  const clips = [];
  const prim = (s, attrs) => (s.t === "c" ? `<circle cx="${f(s.cx)}" cy="${f(s.cy)}" r="${f(s.r)}" ${attrs}></circle>`
    : s.t === "r" ? `<rect x="${f(s.x)}" y="${f(s.y)}" width="${f(s.w)}" height="${f(s.h)}" rx="${f(s.rx || 0)}" ${attrs}></rect>`
      : `<path d="${s.d}" ${attrs}></path>`);
  const draw = (shapes, attrs, dx = 0, dy = 0) => (dx || dy
    ? `<g transform="translate(${f(dx)} ${f(dy)})">${shapes.map((s) => prim(s, attrs)).join("")}</g>`
    : shapes.map((s) => prim(s, attrs)).join(""));
  const pat = (kind, dot, paper) => {
    const id = `ig${S}${kind}${dot.slice(1)}${paper.slice(1)}`;
    const defs = (c.__igDefs ||= new Set());
    if (!defs.has(id)) {
      defs.add(id);
      const cell = (x, y) => `<rect x="${f(x * u)}" y="${f(y * u)}" width="${f(u)}" height="${f(u)}" fill="${dot}"></rect>`;
      const tile = kind === "chk" ? cell(0, 0) + cell(1, 1) : cell(0, 0);
      c.out.push(`<defs><pattern id="${id}" patternUnits="userSpaceOnUse" width="${f(2 * u)}" height="${f(2 * u)}" shape-rendering="crispEdges"><rect width="${f(2 * u)}" height="${f(2 * u)}" fill="${paper}"></rect>${tile}</pattern></defs>`);
    }
    return `url(#${id})`;
  };
  const clip = (shapes) => {
    const id = `igc${(uid += 1)}`;
    clips.push(`<clipPath id="${id}">${draw(shapes, "")}</clipPath>`);
    return id;
  };
  // tón stínu pro základní barvu; null = bez stínu (lehká varianta BWRY)
  const shadeOf = (face) => {
    if (face === INK.yellow) return c.orangeOk ? INK.orange : full ? pat("chk", INK.red, face) : null;
    if (face === INK.white) return pat("q", full ? INK.blue : INK.black, face);
    if (c.pal === "bwry" && face === INK.red) return null;
    return pat("chk", INK.black, face);
  };
  const api = {
    u, level, ow, parts, pat, INK, full,
    circ: (cx, cy, r) => ({ t: "c", cx, cy, r }),
    rrect: (x, y, w, h, rx = 0) => ({ t: "r", x, y, w, h, rx }),
    path: (d) => ({ t: "p", d }),
    // Barva podle významu s ohledem na paletu: BWRY nemá modrou ani zelenou.
    tone(name) {
      if (full || name === "red" || name === "yellow" || name === "white" || name === "black") return INK[name];
      if (name === "orange") return INK.yellow;
      if (name === "green") return INK.yellow;
      return INK.black; // blue
    },
    // Část ikony: obrys všech částí se kreslí dřív (union), pak výplně a stíny.
    part(shapes, face, o = {}) { parts.push({ shapes, face, ...o }); },
    // Čára (Wi-Fi, ručičky): barva s obrysem.
    stroke(d, color, width) { parts.push({ stroke: d, color, width }); },
    render() {
      const outlines = parts.filter((p) => p.shapes || p.stroke);
      const out = [];
      for (const p of outlines) {
        if (p.shapes) out.push(draw(p.shapes, `fill="#000000" stroke="#000000" stroke-width="${f(2 * ow)}" stroke-linejoin="round"`));
        else out.push(`<path d="${p.stroke}" fill="none" stroke="#000000" stroke-width="${f(p.width + 2 * ow)}" stroke-linecap="round" stroke-linejoin="round"></path>`);
      }
      for (const p of outlines) {
        if (p.stroke) { out.push(`<path d="${p.stroke}" fill="none" stroke="${p.color}" stroke-width="${f(p.width)}" stroke-linecap="round" stroke-linejoin="round"></path>`); continue; }
        out.push(draw(p.shapes, `fill="${p.face}"`));
        if (level >= 1 && p.shade !== false) {
          const tone = shadeOf(p.face);
          if (tone) {
            const depth = (p.depth || 1.4);
            const id = clip(p.shapes);
            const shifted = p.shapes.map((s) => s).slice();
            out.push(`<g clip-path="url(#${id})"><rect x="-2" y="-2" width="${VB + 4}" height="${VB + 4}" fill="${tone}"></rect>${draw(shifted, `fill="${p.face}"`, -depth, -depth * 1.1)}</g>`);
          }
        }
        if (level >= 2 && p.hl) {
          const id = clip(p.shapes);
          const [hx, hy, hr] = p.hl;
          out.push(`<g clip-path="url(#${id})"><circle cx="${f(hx)}" cy="${f(hy)}" r="${f(hr)}" fill="${pat("chk", INK.white, p.face)}"></circle><circle cx="${f(hx)}" cy="${f(hy)}" r="${f(hr * 0.55)}" fill="${INK.white}"></circle></g>`);
        }
      }
      return `<defs>${clips.join("")}</defs>` + out.join("");
    },
  };
  return api;
}

// ---------------------------------------------------------------- ruční kresby --------------------
const HAND = {
  thermo(P) {
    P.part([P.rrect(9.4, 2.5, 5.2, 12.5, 2.6)], P.INK.white, { hl: [10.8, 5, 1.6] });
    P.part([P.circ(12, 17.8, 4.4)], P.INK.red, { hl: [10.6, 16.4, 1.7] });
    P.part([P.rrect(11, 7.5, 2, 10, 1)], P.INK.red, { shade: false });
  },
  drop(P) {
    P.part([P.path("M12 2.2C14.4 6 18.2 9.8 18.2 14.2A6.2 6.2 0 0 1 5.8 14.2C5.8 9.8 9.6 6 12 2.2Z")], P.tone("blue"), { hl: [9.4, 13.4, 2.3], depth: 1.8 });
  },
  bulb(P) {
    P.part([P.rrect(8.6, 16.6, 6.8, 5, 1.6)], P.INK.white, { depth: 0.9 });
    P.part([P.circ(12, 9.4, 6.8), P.rrect(8.8, 12, 6.4, 6, 1.5)], P.INK.yellow, { hl: [9.6, 7.2, 2.4], depth: 1.6 });
  },
  bolt(P) {
    P.part([P.path("M13.6 1.8L5.2 13.2H10.6L9.2 22.2L18.8 10H13L13.6 1.8Z")], P.INK.yellow, { hl: [9.6, 11, 2], depth: 1.4 });
  },
  home(P) {
    P.part([P.rrect(5.2, 11, 13.6, 10, 1)], P.INK.white, { depth: 1.2 });
    P.part([P.path("M2.6 12.4L12 3.2L21.4 12.4Z")], P.INK.red, { hl: [8.6, 9.4, 2], depth: 1.6 });
    P.part([P.rrect(10, 15.2, 4, 5.8, 0.6)], P.tone("blue"), { shade: false });
  },
  heart(P) {
    P.part([P.path("M12 21C6 16.4 2.6 13 2.6 8.9A5 5 0 0 1 12 6.4A5 5 0 0 1 21.4 8.9C21.4 13 18 16.4 12 21Z")], P.INK.red, { hl: [7.6, 8, 2.2], depth: 1.8 });
  },
  battery(P) {
    P.part([P.rrect(2.6, 7, 17, 10, 2), P.rrect(19.6, 10, 2.2, 4, 0.8)], P.INK.white, { depth: 1.2 });
    P.part([P.rrect(4.6, 9, 11, 6, 1)], P.tone("green"), { shade: false });
  },
  lock(P) {
    P.stroke("M8 11V7.4A4 4 0 0 1 16 7.4V11", P.INK.white, 2.4);
    P.part([P.rrect(4.8, 10.6, 14.4, 10.8, 2)], P.INK.yellow, { hl: [8.4, 13.2, 2], depth: 1.6 });
  },
  bell(P) {
    P.part([P.path("M12 2.6C8.2 2.6 6.4 5.6 6.4 9.2V13.6L4 17H20L17.6 13.6V9.2C17.6 5.6 15.8 2.6 12 2.6Z"), P.circ(12, 19.4, 2.2)], P.INK.yellow, { hl: [9.6, 7.4, 2.2], depth: 1.5 });
  },
  ok(P) {
    P.part([P.circ(12, 12, 9.4)], P.tone("green"), { hl: [8.6, 8.4, 2.6], depth: 2 });
    P.stroke("M7.4 12.4L10.6 15.6L16.8 8.8", P.INK.white, 2.4);
  },
  warn(P) {
    P.part([P.path("M12 2.8L22 20H2Z")], P.INK.yellow, { hl: [9.6, 12.4, 2.4], depth: 1.8 });
    P.stroke("M12 9V14", P.INK.black, 2.2);
    P.part([P.circ(12, 17.2, 1.2)], P.INK.black, { shade: false });
  },
  leaf(P) {
    P.part([P.path("M20.6 3.4C10 3.4 3.8 8.6 3.8 15.6C3.8 17.2 4.4 18.6 5.2 19.8C6.4 20.6 7.6 21 9 21C16 21 20.6 14.4 20.6 3.4Z")], P.tone("green"), { hl: [10.2, 9.6, 2.6], depth: 1.8 });
    P.stroke("M4.6 20.6C8 14.6 12 11.4 16 9.4", P.INK.white, 1.5);
  },
  star(P) {
    P.part([P.path("M12 2.4L14.9 8.6L21.6 9.3L16.6 13.8L18 20.4L12 17L6 20.4L7.4 13.8L2.4 9.3L9.1 8.6Z")], P.INK.yellow, { hl: [10.2, 9, 2.2], depth: 1.4 });
  },
  wifi(P) {
    P.stroke("M2.8 9.2A13.6 13.6 0 0 1 21.2 9.2", P.tone("blue"), 2.4);
    P.stroke("M6 12.8A9 9 0 0 1 18 12.8", P.tone("blue"), 2.4);
    P.stroke("M9.2 16.2A4.4 4.4 0 0 1 14.8 16.2", P.tone("blue"), 2.4);
    P.part([P.circ(12, 19.4, 1.7)], P.tone("blue"), { shade: false });
  },
  calendar(P) {
    P.part([P.rrect(3.2, 4.6, 17.6, 16.4, 2)], P.INK.white, { depth: 1.2 });
    P.part([P.path("M3.2 6.6A2 2 0 0 1 5.2 4.6H18.8A2 2 0 0 1 20.8 6.6V9.8H3.2Z")], P.INK.red, { depth: 1 });
    P.part([P.rrect(7.4, 12.6, 3, 3, 0.4), P.rrect(13.6, 12.6, 3, 3, 0.4)], P.INK.black, { shade: false });
  },
  clock(P) {
    P.part([P.circ(12, 12, 9.4)], P.INK.white, { hl: [8.4, 8.2, 2.2], depth: 1.6 });
    P.stroke("M12 6.6V12L15.6 14.2", P.INK.black, 2);
  },
};

const HAND_MATCH = [
  [HAND.thermo, /^thermometer(?!-lines)|^home-thermometer/],
  [HAND.drop, /^(water|water-outline|water-percent|water-opacity|water-drop|water-check|water-thermometer)$|^(water-percent)/],
  [HAND.bulb, /^lightbulb|^lamp$|^ceiling-light/],
  [HAND.bolt, /^(lightning-bolt|flash)(?!-)|^lightning-bolt|^flash$|^flash-outline|^power-plug$/],
  [HAND.home, /^home(-outline|-variant|-variant-outline|-account)?$/],
  [HAND.heart, /^heart(-outline|-pulse)?$/],
  [HAND.battery, /^battery(-outline|-\d+|-high|-medium|-low)?$/],
  [HAND.lock, /^(lock|lock-outline|shield-lock|shield-lock-outline|door-closed-lock|lock-check|lock-check-outline)$/],
  [HAND.bell, /^bell(-outline|-ring|-ring-outline)?$/],
  [HAND.ok, /^check-circle(-outline)?$|^check-decagram|^checkbox-marked-circle(-outline)?$/],
  [HAND.warn, /^alert(-outline|-circle|-circle-outline|-decagram)?$/],
  [HAND.leaf, /^(leaf|sprout|sprout-outline|leaf-maple|flower|flower-outline|eco)$/],
  [HAND.star, /^star(-outline)?$/],
  [HAND.wifi, /^wifi$|^wi-fi$|^wifi-strength-4$/],
  [HAND.calendar, /^calendar(-outline|-month|-month-outline|-week|-today|-clock|-star|-check)?$/],
  [HAND.clock, /^clock(-outline|-check|-check-outline|-fast)?$/],
];

export const HAND_ICON_COUNT = HAND_MATCH.length;
export function handIconFor(name) {
  const base = String(name || "").replace(/^mdi:/, "");
  const hit = HAND_MATCH.find(([, rx]) => rx.test(base));
  return hit ? hit[0] : null;
}

// ---------------------------------------------------------------- generátor -----------------------
// Vrací markup stylizované ikony nebo null (volající nakreslí původní jednobarevnou).
// cx, cy: střed (celé pixely podle c.icon), S velikost, color: požadovaná barva (po c.tint).
export function drawStyledIcon(c, host, name, cx, cy, S, color) {
  if (c.dark || !(c.pal === "bwry" || c.pal === "color") || S < 16) return null;
  const INK = c.INK;
  const x0 = Math.round(cx - S / 2);
  const y0 = Math.round(cy - S / 2);
  const hand = handIconFor(name);
  if (hand) {
    const P = painter(c, S);
    hand(P);
    return `<g transform="translate(${x0} ${y0}) scale(${f(S / 24)})">${P.render()}</g>`;
  }
  // Generátor
  if (S < 24) return null; // malé ikony bez ruční kresby zůstávají jednobarevné (tónované)
  const level = S < 28 ? 0 : S < 56 ? 1 : 2;
  const neutral = color === c.ink || color === INK.text || color === INK.black;
  if (neutral && S < 32) return null; // malé neutrální ikony zůstávají čisté jednobarevné
  const face0 = neutral ? INK.black : color;
  const yellow = face0 === INK.yellow;
  // Face se kreslí s mírně odlišným odstínem žluté, aby host._svgIcon nepřidal vlastní obrys (děláme ho sami).
  const faceDraw = yellow ? "#f4c401" : face0;
  const base = host._svgIcon(name, x0 + S / 2, y0 + S / 2, S, faceDraw);
  if (!base) return null;
  const vbm = /viewBox="[-\d.]+ [-\d.]+ ([\d.]+)/.exec(base);
  if (!vbm) return null;
  const vb = Number(vbm[1]);
  const cell = vb / S;
  const idBase = `igg${S}${String(vb).replace(".", "_")}`;
  const defs = (c.__igDefs ||= new Set());
  const pat = (kind, dot, paper) => {
    const id = `${idBase}${kind}${dot.slice(1)}${paper ? paper.slice(1) : "none"}`;
    if (!defs.has(id)) {
      defs.add(id);
      const cellRect = (x, y) => `<rect x="${f(x * cell)}" y="${f(y * cell)}" width="${f(cell)}" height="${f(cell)}" fill="${dot}"></rect>`;
      const tile = kind === "chk" ? cellRect(0, 0) + cellRect(1, 1) : cellRect(0, 0);
      c.out.push(`<defs><pattern id="${id}" patternUnits="userSpaceOnUse" width="${f(2 * cell)}" height="${f(2 * cell)}" shape-rendering="crispEdges">${paper ? `<rect width="${f(2 * cell)}" height="${f(2 * cell)}" fill="${paper}"></rect>` : ""}${tile}</pattern></defs>`);
    }
    return `url(#${id})`;
  };
  const glyph = (fill, dx = 0, dy = 0, extra = "") => {
    const m = host._svgIcon(name, x0 + S / 2 + dx, y0 + S / 2 + dy, S, fill);
    return extra ? m.replace("<svg ", `<svg ${extra} `) : m;
  };
  const parts = [];
  // stín: rastr 1 px posunutý vpravo dolů (2 px od 48 px)
  const d = S >= 48 ? 2 : 1;
  if (!(c.pal === "bwry" && neutral)) parts.push(glyph(pat("chk", INK.black, null), d, d));
  // obrys: od 56 px vždy, u žluté vždy (tenká žlutá bez obrysu na bílé mizí)
  const outlinePx = S >= 56 ? Math.round(S / 40) : yellow ? 1 : 0;
  const outline = outlinePx ? `stroke="#000000" stroke-width="${f(2 * outlinePx * cell)}" stroke-linejoin="round" paint-order="stroke"` : "";
  parts.push(glyph(faceDraw, 0, 0, outline));
  if (level >= 1 && !neutral) {
    const clipId = `igk${(uid += 1)}`;
    const split = y0 + Math.round(S * 0.6);
    c.out.push(`<defs><clipPath id="${clipId}"><rect x="${x0 - 2}" y="${split}" width="${S + 4}" height="${y0 + S + 4 - split}"></rect></clipPath></defs>`);
    let tone = null;
    if (yellow) tone = c.orangeOk ? INK.orange : c.pal === "color" ? pat("chk", INK.red, "#f4c401") : null;
    else if (!(c.pal === "bwry")) tone = pat("chk", INK.black, face0);
    if (tone) parts.push(`<g clip-path="url(#${clipId})">${glyph(tone)}</g>`);
    if (level >= 2) {
      const hid = `igk${(uid += 1)}`;
      c.out.push(`<defs><clipPath id="${hid}"><rect x="${x0 - 2}" y="${y0 - 2}" width="${S + 4}" height="${Math.round(S * 0.2) + 2}"></rect></clipPath></defs>`);
      parts.push(`<g clip-path="url(#${hid})">${glyph(pat("chk", INK.white, yellow ? "#f4c401" : face0))}</g>`);
    }
  }
  return parts.join("");
}
