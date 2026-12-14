// Plastická sada piktogramů počasí pro vícebarevné displeje (BWRY, 6 a 7 barev).
//
// Jen kresba; API zůstává `c.weather(key, cx, cy, size)` (kit.js). BW a BWR displeje, tmavý styl a
// vlastní barva ikony (opts) dál používají původní sadu z weather-icons.js, takže se tam nic nemění.
//
// Pravidla stínování (eInk nemá přechody, každý pixel je jedna barva palety):
//  * světlo zleva nahoře: plocha tvaru je světlá/základní, stín je srpek u pravé a spodní hrany,
//  * stín je plochá barva sousedního tónu (žlutá -> oranžová) nebo pravidelný rastr 1 px
//    (šachovnice / každý čtvrtý bod) uvnitř tvaru; rastr je v souřadnicích displeje, takže po
//    kvantizaci zůstane přesný a nevzniká šum,
//  * tenký tmavý obrys všech tvarů (union přes dva průchody: nejdřív obrysy všech částí, pak výplně,
//    takže uvnitř tvaru nezůstanou přepážky), světlý odlesk (bílá) u plných barev,
//  * míra detailu podle velikosti: < 28 px plochy bez stínu, 28-55 px jeden stín, od 56 px i odlesky
//    a doplňky (hvězdičky, krátery, lesk kapek),
//  * BWRY = lehčí varianta: žlutá + bílý odlesk + černý rastr; bez oranžové/modré. Barvy 6/7:
//    modré kapky a stíny mraků, oranžový stín slunce (jen 7 barev; v 6 barvách rastr červené a žluté).
//
// Každá barva je přesně hlavní odstín inkoustu (INK v kit.js), protože kvantizér rozhoduje prahy.

const VB = 32;
let uid = 0;
const f = (value) => (Math.round(value * 1000) / 1000).toString();

const SIZES = [16, 20, 24, 28, 32, 40, 48, 56, 64, 72, 80, 96, 112, 128, 144, 160, 192];
const nearestSize = (wanted) => SIZES.reduce((best, size) => (Math.abs(size - wanted) < Math.abs(best - wanted) ? size : best), SIZES[0]);

// ---- tvary -----------------------------------------------------------------------------------
const circ = (cx, cy, r) => ({ t: "c", cx, cy, r });
const rrect = (x, y, w, h, rx) => ({ t: "r", x, y, w, h, rx });
const pth = (d) => ({ t: "p", d });
const geo = (s) => (s.t === "c" ? `<circle cx="${f(s.cx)}" cy="${f(s.cy)}" r="${f(s.r)}"`
  : s.t === "r" ? `<rect x="${f(s.x)}" y="${f(s.y)}" width="${f(s.w)}" height="${f(s.h)}" rx="${f(s.rx || 0)}"`
    : `<path d="${s.d}"`);
const draw = (shapes, attrs) => shapes.map((s) => `${geo(s)} ${attrs}></${s.t === "c" ? "circle" : s.t === "r" ? "rect" : "path"}>`).join("");

// Mrak z kruhů a zaobleného podstavce; (ox, oy) je levý horní roh, s měřítko. Šířka 22 s, výška 16 s.
function cloudShapes(ox, oy, s) {
  const P = (x, y) => [ox + x * s, oy + y * s];
  const [bx, by] = P(1, 9);
  const [ax, ay] = P(7.4, 9.6);
  const [mx, my] = P(13, 7.2);
  const [rx, ry] = P(18.6, 10.2);
  return [rrect(bx, by, 22 * s, 7 * s, 3.5 * s), circ(ax, ay, 4.6 * s), circ(mx, my, 6.4 * s), circ(rx, ry, 4.4 * s)];
}
const shift = (shapes, dx, dy) => shapes.map((s) => (s.t === "c" ? { ...s, cx: s.cx + dx, cy: s.cy + dy }
  : s.t === "r" ? { ...s, x: s.x + dx, y: s.y + dy }
    : { t: "g", dx, dy, inner: s }));
function drawAny(shapes, attrs) {
  return shapes.map((s) => {
    if (s.t === "g") return `<g transform="translate(${f(s.dx)} ${f(s.dy)})">${draw([s.inner], attrs)}</g>`;
    return draw([s], attrs);
  }).join("");
}

export function drawColorWeatherIcon(c, key, cx, cy, wanted, opts = {}) {
  // Jen bwry / color na světlém pozadí a bez vynucené barvy; jinak vrací false (použije se stará sada).
  if (c.dark || opts.color || opts.accent || !(c.pal === "bwry" || c.pal === "color")) return false;
  const S = nearestSize(wanted);
  const x0 = Math.round(cx - S / 2);
  const y0 = Math.round(cy - S / 2);
  const u = VB / S; // jednotek mřížky na jeden pixel displeje
  const full = c.pal === "color";
  const INK = c.INK;
  const level = S < 28 ? 0 : S < 56 ? 1 : 2;
  const ow = Math.max(1, Math.round(S / 30)) * u; // viditelná šířka obrysu (px -> jednotky)
  const O = INK.black;
  const W = INK.white;
  const Y = INK.yellow;
  const cool = full ? INK.blue : INK.black; // kapky, stíny mraků, led
  const parts = [];

  // Rastr 1 px (šachovnice "chk", čtvrtina "q") v souřadnicích displeje.
  const patId = (kind, color, paper) => {
    const id = `ib${S}${kind}${color.slice(1)}${paper.slice(1)}`;
    const defs = (c.__ibDefs ||= new Set());
    if (!defs.has(id)) {
      defs.add(id);
      const dot = (x, y) => `<rect x="${f(x * u)}" y="${f(y * u)}" width="${f(u)}" height="${f(u)}" fill="${color}"></rect>`;
      const tile = kind === "chk" ? dot(0, 0) + dot(1, 1) : dot(0, 0);
      c.out.push(`<defs><pattern id="${id}" patternUnits="userSpaceOnUse" width="${f(2 * u)}" height="${f(2 * u)}" shape-rendering="crispEdges"><rect width="${f(2 * u)}" height="${f(2 * u)}" fill="${paper}"></rect>${tile}</pattern></defs>`);
    }
    return `url(#${id})`;
  };

  const clipOf = (shapes) => {
    const id = `ibc${(uid += 1)}`;
    parts.push(`<clipPath id="${id}">${drawAny(shapes, "")}</clipPath>`);
    return id;
  };
  // Obrys a výplň jedním tvarem/skupinou tvarů (union): obrysy všech částí, pak výplně.
  const outline = (shapes, thin = 1) => parts.push(drawAny(shapes, `fill="${O}" stroke="${O}" stroke-width="${f(2 * ow * thin)}" stroke-linejoin="round"`));
  const fill = (shapes, color) => parts.push(drawAny(shapes, `fill="${color}"`));
  // Stín: srpek u pravé/spodní hrany = tvar bez tvaru posunutého doleva nahoru (světlo zleva nahoře).
  const shade = (shapes, litFill, shadeFill, depth) => {
    const id = clipOf(shapes);
    parts.push(`<g clip-path="url(#${id})"><rect x="-2" y="-2" width="${VB + 4}" height="${VB + 4}" fill="${shadeFill}"></rect>${drawAny(shift(shapes, -depth, -depth * 1.1), `fill="${litFill}"`)}</g>`);
  };

  // ---- slunce ----
  const sun = (sx, sy, r, rays) => {
    const rw = Math.max(1.6 * u, r * 0.3);
    const rayLines = [];
    if (rays && level >= 1) {
      const n = 8;
      for (let i = 0; i < n; i += 1) {
        const a = (i * Math.PI * 2) / n + Math.PI / 8;
        const r1 = r + 2.4 + ow;
        const r2 = r + 4.6 + ow + (i % 2 ? 0 : 0.6);
        rayLines.push([sx + Math.cos(a) * r1, sy + Math.sin(a) * r1, sx + Math.cos(a) * r2, sy + Math.sin(a) * r2]);
      }
    }
    const rayMarkup = (stroke, width) => rayLines.map(([a, b, d, e]) => `<line x1="${f(a)}" y1="${f(b)}" x2="${f(d)}" y2="${f(e)}" stroke="${stroke}" stroke-width="${f(width)}" stroke-linecap="round"></line>`).join("");
    const disc = [circ(sx, sy, r)];
    parts.push(rayMarkup(O, rw + 2 * ow));
    outline(disc);
    parts.push(rayMarkup(Y, rw));
    fill(disc, Y);
    if (level >= 1) {
      // stín: 7 barev oranžový srpek, 6 barev rastr červené+žluté, BWRY bez stínu (lehká varianta)
      if (c.orangeOk) shade(disc, Y, INK.orange, r * 0.32);
      else if (full) shade(disc, Y, patId("chk", INK.red, Y), r * 0.3);
      // jádro: světlý odlesk vlevo nahoře (bílý rastr kolem bílé tečky)
      const hx = sx - r * 0.38;
      const hy = sy - r * 0.4;
      if (level >= 2) {
        parts.push(`<g clip-path="url(#${clipOf(disc)})"><circle cx="${f(hx)}" cy="${f(hy)}" r="${f(r * 0.46)}" fill="${patId("chk", W, Y)}"></circle><circle cx="${f(hx)}" cy="${f(hy)}" r="${f(r * 0.26)}" fill="${W}"></circle></g>`);
      } else {
        parts.push(`<g clip-path="url(#${clipOf(disc)})"><circle cx="${f(hx)}" cy="${f(hy)}" r="${f(Math.max(1.2 * u, r * 0.24))}" fill="${W}"></circle></g>`);
      }
    }
  };

  // ---- měsíc (srpek se stínem a krátery) ----
  const moon = (mx, my, R, rot = 0) => {
    // srpek = kruh R minus kruh r2 posunutý doprava nahoru; průsečíky spočítané přesně.
    const r2 = R * 0.82;
    const d = R * 0.7;
    const ang = -0.6 + rot;
    const cx2 = mx + Math.cos(ang) * d;
    const cy2 = my + Math.sin(ang) * d;
    const a = (R * R - r2 * r2 + d * d) / (2 * d);
    const h = Math.sqrt(Math.max(0, R * R - a * a));
    const px = mx + (a * (cx2 - mx)) / d;
    const py = my + (a * (cy2 - my)) / d;
    const i1 = [px + (h * (cy2 - my)) / d, py - (h * (cx2 - mx)) / d];
    const i2 = [px - (h * (cy2 - my)) / d, py + (h * (cx2 - mx)) / d];
    const crescent = [pth(`M${f(i1[0])} ${f(i1[1])}A${f(R)} ${f(R)} 0 1 0 ${f(i2[0])} ${f(i2[1])}A${f(r2)} ${f(r2)} 0 0 1 ${f(i1[0])} ${f(i1[1])}Z`)];
    outline(crescent);
    fill(crescent, Y);
    if (level >= 1) {
      if (c.orangeOk) shade(crescent, Y, INK.orange, R * 0.3);
      else if (full) shade(crescent, Y, patId("chk", INK.red, Y), R * 0.28);
      if (level >= 2) {
        const hx = mx - R * 0.55;
        const hy = my - R * 0.1;
        parts.push(`<g clip-path="url(#${clipOf(crescent)})"><circle cx="${f(hx)}" cy="${f(hy)}" r="${f(R * 0.22)}" fill="${W}"></circle></g>`);
      }
    }
  };

  // ---- mrak ----
  // back: zadní mrak (tmavší tón), front: přední (bílý, stín vpravo dole).
  const cloud = (ox, oy, s, o = {}) => {
    const front = cloudShapes(ox, oy, s);
    if (o.back) {
      const back = cloudShapes(ox + o.back[0] * s, oy + o.back[1] * s, s * (o.back[2] || 0.9));
      outline(back);
      fill(back, level >= 1 ? patId("chk", cool, W) : W);
    }
    outline(front);
    fill(front, W);
    if (level >= 1) {
      // dvě úrovně: pás vpravo dole rastrem 1/4, v 56+ px u samé hrany šachovnice
      shade(front, W, patId("q", cool, W), 1.5 * s);
      if (level >= 2) shade(front, W, patId("chk", cool, W), 0.8 * s);
    }
    return front;
  };

  // ---- kapka, vločka, blesk, kroupa ----
  const dropPath = (px, py, k) => pth(`M${f(px)} ${f(py - 3.4 * k)}C${f(px + 1.2 * k)} ${f(py - 1.6 * k)} ${f(px + 2.3 * k)} ${f(py - 0.2 * k)} ${f(px + 2.3 * k)} ${f(py + 1.2 * k)}A${f(2.3 * k)} ${f(2.3 * k)} 0 0 1 ${f(px - 2.3 * k)} ${f(py + 1.2 * k)}C${f(px - 2.3 * k)} ${f(py - 0.2 * k)} ${f(px - 1.2 * k)} ${f(py - 1.6 * k)} ${f(px)} ${f(py - 3.4 * k)}Z`);
  const drop = (px, py, k) => {
    const shape = [dropPath(px, py, k)];
    outline(shape);
    fill(shape, cool);
    if (level >= 2) {
      parts.push(`<g clip-path="url(#${clipOf(shape)})"><ellipse cx="${f(px - 0.9 * k)}" cy="${f(py + 0.6 * k)}" rx="${f(0.55 * k)}" ry="${f(0.9 * k)}" fill="${W}"></ellipse></g>`);
    }
  };
  const flake = (px, py, r) => {
    const w = Math.max(1.2 * u, r * 0.28);
    const lines = [0, 60, 120].map((deg) => {
      const a = (deg * Math.PI) / 180;
      return `<line x1="${f(px - Math.cos(a) * r)}" y1="${f(py - Math.sin(a) * r)}" x2="${f(px + Math.cos(a) * r)}" y2="${f(py + Math.sin(a) * r)}" stroke="${cool}" stroke-width="${f(w)}" stroke-linecap="round"></line>`;
    }).join("");
    parts.push(lines);
  };
  const bolt = (bx, by, k) => {
    const P = [[4, 0], [-3.4, 8.2], [0.6, 8.2], [-2.2, 15.4], [6.2, 5.4], [1.8, 5.4], [5.4, 0]].map(([x, y]) => `${f(bx + x * k)} ${f(by + y * k)}`);
    const shape = [pth(`M${P.join("L")}Z`)];
    outline(shape);
    fill(shape, Y);
    if (level >= 1) {
      if (c.orangeOk) shade(shape, Y, INK.orange, 1.1 * k);
      else if (full) shade(shape, Y, patId("chk", INK.red, Y), 1 * k);
      if (level >= 2) parts.push(`<g clip-path="url(#${clipOf(shape)})"><path d="M${f(bx + 4 * k)} ${f(by + 0.8 * k)}L${f(bx - 2 * k)} ${f(by + 8 * k)}" stroke="${W}" stroke-width="${f(1.1 * u)}" fill="none"></path></g>`);
    }
  };
  const hailstone = (px, py, r) => {
    const shape = [circ(px, py, r)];
    outline(shape);
    fill(shape, W);
    if (level >= 1) shade(shape, W, patId("chk", cool, W), r * 0.5);
  };

  // ---- skladba podle klíče (mřížka 32) ----
  const dropsRow = (n, y, k) => {
    const xs = n === 3 ? [10.5, 17, 23.5] : [8, 13, 18, 23, 28];
    xs.slice(0, n).forEach((px, i) => drop(px, y + (i % 2 ? 2.4 : 0), k));
  };
  switch (key) {
    case "sunny": sun(16, 16, 7.2, true); break;
    case "night": moon(15, 16.5, 10.2); break;
    case "partly": sun(11, 11, 5.4, true); cloud(7, 12.5, 1.02); break;
    case "nightPartly": moon(11.5, 11, 6.4); cloud(7, 12.5, 1.02); break;
    case "cloudy": case "overcast": cloud(3.5, 10.5, 1.12, { back: [-2.5, -4, 0.85] }); break;
    case "rainy": cloud(4, 2.5, 1.12, { back: [-2, -2.5, 0.82] }); dropsRow(3, 25.5, 1); break;
    case "pouring": cloud(4, 1.5, 1.12, { back: [-2, -2.5, 0.82] }); dropsRow(5, 26.2, 0.85); break;
    case "storm": cloud(4, 1.5, 1.12, { back: [-2, -2.5, 0.82] }); bolt(13.4, 17.2, 0.88); break;
    case "stormRain": cloud(4, 1.5, 1.12, { back: [-2, -2.5, 0.82] }); bolt(13.4, 17.2, 0.88); drop(7.5, 26, 0.8); drop(25, 26.5, 0.8); break;
    case "snowy": cloud(4, 2.5, 1.12, { back: [-2, -2.5, 0.82] }); flake(9.5, 26, 2.5); flake(16.5, 28, 2.5); flake(23.5, 26, 2.5); break;
    case "sleet": cloud(4, 2.5, 1.12, { back: [-2, -2.5, 0.82] }); flake(10, 26.5, 2.4); drop(17, 26.5, 0.85); flake(24, 26.5, 2.4); break;
    case "hail": cloud(4, 2.5, 1.12, { back: [-2, -2.5, 0.82] }); hailstone(10, 27, 2); hailstone(16.5, 28.6, 2); hailstone(23, 27, 2); break;
    case "fog": {
      cloud(4, 3, 1.05);
      [[5, 22.5, 22], [9, 26, 17]].forEach(([bx, by, bw]) => {
        const bar = [rrect(bx, by, bw, Math.max(1.8, 2 * u * 1.6), 0.9)];
        outline(bar, 0.6);
        fill(bar, cool);
      });
      break;
    }
    case "windy": {
      const wind = (d) => {
        const rw = Math.max(1.7 * u, 1.7);
        parts.push(`<path d="${d}" fill="none" stroke="${O}" stroke-width="${f(rw + 1.2 * ow)}" stroke-linecap="round" stroke-linejoin="round"></path>`);
        return rw;
      };
      const lines = ["M4 12H19.5a3.6 3.6 0 1 0-3.6-3.6", "M4 18.2H24.5a3.8 3.8 0 1 1-3.8 3.8", "M4 24.4H13a3 3 0 1 1-3 3"];
      const widths = lines.map((d) => wind(d));
      lines.forEach((d, i) => parts.push(`<path d="${d}" fill="none" stroke="${i === 1 ? cool : (full ? INK.blue : INK.black)}" stroke-width="${f(widths[i])}" stroke-linecap="round" stroke-linejoin="round"></path>`));
      break;
    }
    default: cloud(3.5, 10.5, 1.12, { back: [-2.5, -4, 0.85] });
  }

  c.out.push(`<g transform="translate(${x0} ${y0}) scale(${f(S / VB)})">${parts.join("")}</g>`);
  return true;
}
