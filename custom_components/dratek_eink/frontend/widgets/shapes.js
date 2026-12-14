// Pixelově přesné tvary widgetů (JS polovina; dvojče widget_shapes.py).
//
// Ukazatele a grafy se nekreslí vektorovými oblouky a čarami (ty by prohlížeč i resvg vyhladily
// každý po svém a po převodu na paletu eInk by hrany byly zubaté a po automatické obnově jiné),
// ale rovnou po celých pixelech: výsledkem je jedna cesta z obdélníčků s crispEdges.
// Obě poloviny počítají jen se sčítáním, násobením, dělením a odmocninou (v obou jazycích přesně
// zaokrouhlované), úhly se zaokrouhlují na celá čísla - výstup je proto znak po znaku shodný.

const LIMIT = 2416;
const r0 = (v) => Math.floor(v + 0.5);
export const quarter = (v) => r0(v * 4) / 4;
const clampN = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

export class Runs {
  constructor() { this.rows = new Map(); this.cost = 0; }
  // pixely [x0, x1) na řádku y
  add(y, x0, x1) {
    const a = Math.max(-16, x0), b = Math.min(LIMIT, x1);
    if (b <= a || y < -16 || y >= LIMIT) return;
    let row = this.rows.get(y);
    if (!row) { row = []; this.rows.set(y, row); }
    row.push([a, b]);
  }
  path() {
    const ys = Array.from(this.rows.keys()).sort((a, b) => a - b);
    const done = [];
    let open = new Map();
    let last = null;
    for (const y of ys) {
      const spans = this.rows.get(y).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      const merged = [];
      for (const span of spans) {
        const tail = merged[merged.length - 1];
        if (tail && span[0] <= tail[1]) { if (span[1] > tail[1]) tail[1] = span[1]; } else merged.push([span[0], span[1]]);
      }
      const next = new Map();
      for (const [a, b] of merged) {
        const key = `${a}:${b}`;
        const prev = last === y - 1 ? open.get(key) : undefined;
        if (prev) { next.set(key, prev); open.delete(key); } else next.set(key, [y, a, b, y]);
        next.get(key)[3] = y;
      }
      for (const rect of open.values()) done.push(rect);
      open = next;
      last = y;
    }
    for (const rect of open.values()) done.push(rect);
    done.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
    return done.map(([y0, a, b, y1]) => `M${a} ${y0}h${b - a}v${y1 - y0 + 1}h${a - b}z`).join("");
  }
}

// ---------------------------------------------------------------- obdélník se zaoblenými rohy
function insetOf(row, h, r) {
  if (r <= 0) return 0;
  const centre = row + 0.5;
  let dy = 0;
  if (centre < r) dy = r - centre; else if (centre > h - r) dy = centre - (h - r);
  if (dy <= 0) return 0;
  return Math.max(0, r0(r - Math.sqrt(Math.max(0, r * r - dy * dy))));
}
export function boxRuns(x, y, w, h, radius, sw) {
  const fill = new Runs(), edge = new Runs();
  const X = r0(x), Y = r0(y), W = r0(w), H = r0(h);
  if (W <= 0 || H <= 0) return { fill, edge };
  const r = clampN(r0(radius), 0, Math.floor(Math.min(W, H) / 2));
  const s = Math.max(0, r0(sw));
  const iw = W - 2 * s, ih = H - 2 * s, ir = Math.max(0, r - s);
  const y0 = Math.max(0, -16 - Y), y1 = Math.min(H, LIMIT - Y);
  for (let row = y0; row < y1; row += 1) {
    const inset = insetOf(row, H, r);
    const a = X + inset, b = X + W - inset;
    fill.cost += 1;
    const inner = row - s;
    if (s > 0 && inner >= 0 && inner < ih && iw > 0) {
      const ii = insetOf(inner, ih, ir);
      const c = X + s + ii, d = X + s + iw - ii;
      fill.add(Y + row, c, d);
      edge.add(Y + row, a, c);
      edge.add(Y + row, d, b);
    } else if (s > 0) edge.add(Y + row, a, b);
    else fill.add(Y + row, a, b);
  }
  return { fill, edge };
}

// ---------------------------------------------------------------- mezikruží / výseč
const direction = (deg) => [r0(Math.sin(deg * (Math.PI / 180)) * 100000), -r0(Math.cos(deg * (Math.PI / 180)) * 100000)];
// Úhly ve stupních po směru hodin od dvanáctky; th >= r = plná výseč.
export function sectorRuns(cx, cy, r, th, a0, a1) {
  const out = new Runs();
  const X = quarter(cx), Y = quarter(cy), R = quarter(r), T = quarter(th);
  const sweep = a1 - a0;
  if (!(R > 0) || !(T > 0) || !(sweep > 0.01)) return out;
  const full = sweep >= 359.99;
  const [ux, uy] = direction(a0), [vx, vy] = direction(a1);
  const inner = Math.max(0, R - T);
  const outer2 = R * R, inner2 = inner * inner;
  let top = Math.max(-16, Math.floor(Y - R)), bottom = Math.min(LIMIT, Math.ceil(Y + R));
  let minX = -16, maxX = LIMIT;
  if (!full) { // úzká výseč: prochází se jen její obálka
    const xs = [], ys = [];
    for (const [dx, dy] of [[ux, uy], [vx, vy]]) for (const rad of [R, inner]) { xs.push(X + (rad * dx) / 100000); ys.push(Y + (rad * dy) / 100000); }
    for (let k = Math.ceil(a0 / 90); k * 90 <= a1; k += 1) {
      const [dx, dy] = [[0, -1], [1, 0], [0, 1], [-1, 0]][((k % 4) + 4) % 4];
      xs.push(X + R * dx); ys.push(Y + R * dy);
    }
    top = Math.max(top, Math.floor(Math.min(...ys) - 1.5)); bottom = Math.min(bottom, Math.ceil(Math.max(...ys) + 1.5));
    minX = Math.max(minX, Math.floor(Math.min(...xs) - 1.5)); maxX = Math.min(maxX, Math.ceil(Math.max(...xs) + 1.5));
  }
  for (let row = top; row < bottom; row += 1) {
    const py = row + 0.5 - Y;
    if (py * py > outer2) continue;
    const half = Math.sqrt(outer2 - py * py);
    const left = Math.max(minX, Math.floor(X - half - 0.5)), right = Math.min(maxX, Math.ceil(X + half + 0.5));
    const hole = py * py < inner2 ? Math.sqrt(inner2 - py * py) : 0;
    let start = null;
    let col = left;
    while (col < right) {
      const px = col + 0.5 - X;
      const d2 = px * px + py * py;
      let inside = d2 <= outer2 && d2 >= inner2;
      if (inside && !full) {
        const c0 = ux * py - uy * px, c1 = vx * py - vy * px;
        inside = sweep <= 180 ? c0 >= 0 && c1 < 0 : c0 >= 0 || c1 < 0;
      }
      out.cost += 1;
      if (inside) { if (start === null) start = col; } else if (start !== null) { out.add(row, start, col); start = null; }
      // prostředek díry se přeskočí
      if (hole > 2 && start === null && px < 0 && -px < hole - 1) { col = Math.max(col + 1, Math.floor(X + hole - 1.5)); continue; }
      col += 1;
    }
    if (start !== null) out.add(row, start, right);
  }
  return out;
}

// ---------------------------------------------------------------- tlustá lomená čára
export function traceRuns(points, sw) {
  const out = new Runs();
  const pts = [];
  for (let i = 0; i + 1 < points.length; i += 2) pts.push([quarter(points[i]), quarter(points[i + 1])]);
  if (!pts.length) return out;
  const radius = Math.max(1, r0(sw)) / 2;
  const limit2 = radius * radius + radius * 0.5;
  const reach = radius + 1;
  const segments = Math.max(1, pts.length - 1);
  for (let k = 0; k < segments; k += 1) {
    const [ax, ay] = pts[k];
    const [bx, by] = pts[Math.min(k + 1, pts.length - 1)];
    const dx = bx - ax, dy = by - ay;
    const len2 = dx * dx + dy * dy;
    const top = Math.max(-16, Math.floor(Math.min(ay, by) - reach)), bottom = Math.min(LIMIT, Math.ceil(Math.max(ay, by) + reach));
    for (let row = top; row < bottom; row += 1) {
      const yc = row + 0.5;
      let lo = Math.min(ax, bx), hi = Math.max(ax, bx);
      if (dy !== 0) {
        let t0 = (yc - reach - ay) / dy, t1 = (yc + reach - ay) / dy;
        if (t0 > t1) { const t = t0; t0 = t1; t1 = t; }
        t0 = clampN(t0, 0, 1); t1 = clampN(t1, 0, 1);
        const p = ax + dx * t0, q = ax + dx * t1;
        lo = Math.min(p, q); hi = Math.max(p, q);
      }
      const left = Math.max(-16, Math.floor(lo - reach)), right = Math.min(LIMIT, Math.ceil(hi + reach));
      let start = null;
      for (let col = left; col < right; col += 1) {
        const xc = col + 0.5;
        const t = len2 > 0 ? clampN(((xc - ax) * dx + (yc - ay) * dy) / len2, 0, 1) : 0;
        const ex = xc - (ax + dx * t), ey = yc - (ay + dy * t);
        const inside = ex * ex + ey * ey <= limit2;
        out.cost += 1;
        if (inside) { if (start === null) start = col; } else if (start !== null) { out.add(row, start, col); start = null; }
      }
      if (start !== null) out.add(row, start, right);
    }
    if (out.cost > 6000000) break;
  }
  return out;
}

// ---------------------------------------------------------------- vyplněný mnohoúhelník
export function regionRuns(points) {
  const out = new Runs();
  const pts = [];
  for (let i = 0; i + 1 < points.length; i += 2) pts.push([quarter(points[i]), quarter(points[i + 1])]);
  if (pts.length < 3) return out;
  let low = pts[0][1], high = pts[0][1];
  for (const [, y] of pts) { if (y < low) low = y; if (y > high) high = y; }
  const top = Math.max(-16, Math.floor(low)), bottom = Math.min(LIMIT, Math.ceil(high));
  for (let row = top; row < bottom; row += 1) {
    const yc = row + 0.5;
    const cuts = [];
    for (let i = 0; i < pts.length; i += 1) {
      const [ax, ay] = pts[i];
      const [bx, by] = pts[(i + 1) % pts.length];
      out.cost += 1;
      if ((ay <= yc && yc < by) || (by <= yc && yc < ay)) cuts.push(ax + ((yc - ay) * (bx - ax)) / (by - ay));
    }
    cuts.sort((a, b) => a - b);
    for (let i = 0; i + 1 < cuts.length; i += 2) out.add(row, Math.ceil(cuts[i] - 0.5), Math.ceil(cuts[i + 1] - 0.5));
    if (out.cost > 6000000) break;
  }
  return out;
}
