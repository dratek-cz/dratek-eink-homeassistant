// Společné součástky šablon: záhlaví, dlaždice s údajem, řádky stavů.
// Všechno staví na kitu (mřížka, „dobrá“ písma, jednotné ikony) a vrací jen kresbu.
import { cols, rows, inset, splitValue, isBlank, snapSize, capOf, GOOD_SIZES } from "./kit.js";

// Záhlaví: ikona + VERZÁLKY vlevo, volitelný údaj vpravo. Vrací výšku, kterou zabralo.
export function header(c, rect, { icon, title, right, accent } = {}) {
  const size = c.fs(10);
  const ip = icon ? c.iconSize(Math.max(16, Math.min(24, rect.h))) : 0;
  const cy = rect.y + Math.round(Math.max(ip, capOf(size)) / 2);
  let x = rect.x;
  if (icon) { c.icon(icon, x + ip / 2, cy, ip, accent ? c.hot : c.ink); x += ip + Math.round(c.grid() / 2); }
  const titleText = String(title || "").toLocaleUpperCase("cs");
  const room = rect.x + rect.w - x;
  const titleW = c.measure(titleText, size, true);
  const rightText = right ? String(right) : "";
  const rightW = rightText ? c.measure(rightText, size, true) : 0;
  if (rightText && titleW + rightW + c.grid() > room) {
    // Nevejde se obojí: zůstane to důležitější (název zastávky, stav ...), uvedené v pravé části.
    c.text(rightText, x, cy, size, { maxW: room, minSize: 10 });
  } else {
    c.text(titleText, x, cy, size, { maxW: room - (rightText ? rightW + c.grid() : 0) });
    if (rightText) c.text(rightText, rect.x + rect.w, cy, size, { anchor: "end", maxW: rect.w * 0.6 });
  }
  return Math.max(ip, capOf(size));
}

// Dlaždice s údajem: ikona, velké číslo s jednotkou, popisek. Všechna čísla mají stejnou
// velikost (nejmenší, která se vejde do všech). items: [{icon,label,value,accent,blank}].
export function tiles(c, rect, items, o = {}) {
  const n = items.length;
  if (!n) return;
  const g = c.grid();
  const columns = o.cols || n;
  const rowCount = Math.ceil(n / columns);
  const rowCells = rows(rect, new Array(rowCount).fill(1), o.rowGap ?? g);
  const cells = [];
  rowCells.forEach((row, r) => {
    const inRow = items.slice(r * columns, (r + 1) * columns).length;
    cols(row, new Array(columns).fill(1), g).slice(0, inRow).forEach((cell) => cells.push(cell));
  });
  const label = c.fs(10);
  const ip = o.icons === false || cells[0].w < 80 ? 0 : c.iconSize(cells[0].h >= 90 ? 24 : 16);
  const head = Math.max(ip, capOf(label));
  const gap = Math.max(4, g / 2);
  const heroH = Math.max(14, cells[0].h - head - gap * 2);
  const parts = items.map((item) => {
    const blank = isBlank(item.value);
    const { number, unit } = splitValue(blank ? "–" : item.value);
    return { number, unit, blank };
  });
  const size = Math.min(
    snapSize(heroH / 0.716, -1),
    o.maxSize || 999,
    ...parts.map((p, i) => c.fitFigure(p.number, p.unit, 999, cells[i].w - (o.sep === false ? 0 : g), 12)),
  );
  items.forEach((item, i) => {
    const cell = cells[i];
    const part = parts[i];
    const inkIcon = item.accent && c.pal !== "bw" ? c.hot : c.ink;
    const maxW = cell.w - (o.sep === false ? 0 : g);
    const stack = head + gap + capOf(size);
    const top = cell.y + Math.max(0, Math.round((cell.h - stack) / 2));
    let x = cell.x;
    if (ip) { c.icon(item.icon, x + ip / 2, top + head / 2, ip, inkIcon); x += ip + gap; }
    c.text(String(item.label).toLocaleUpperCase("cs"), x, top + head / 2, label, { maxW: cell.x + maxW - x });
    c.figure(part.number, part.unit, cell.x, top + head + gap, size, { v: "top", maxW, color: item.accent && !part.blank ? c.hotText : c.ink, unitColor: c.ink });
    if (o.sep !== false && i % columns > 0) c.vline(cell.x - g / 2, cell.y + 4, cell.h - 8, c.fg, 1);
  });
  return { size };
}

// Řádek stavu: ikona, název a stav vpravo; stav může být štítek v akcentní barvě.
export function statusRow(c, rect, { icon, label, value, alert, size }) {
  const fs = size || c.fs(14);
  const cy = rect.y + rect.h / 2;
  const ip = c.iconSize(Math.min(rect.h - 4, 32));
  c.icon(icon, rect.x + ip / 2, cy, ip, alert ? c.hot : c.ink);
  const tx = rect.x + ip + Math.round(c.grid() * 0.75);
  c.text(label, tx, cy, fs, { maxW: rect.w - (tx - rect.x) - rect.w * 0.4 });
  const h2 = Math.min(rect.h - 6, Math.round(fs * 1.9));
  if (alert) c.chip(value, rect.x + rect.w, cy - h2 / 2, h2, c.hot, { align: "end", size: Math.max(10, fs - 2), maxW: rect.w * 0.5 });
  else c.text(value, rect.x + rect.w, cy, fs, { anchor: "end", maxW: rect.w * 0.45 });
}

// Seznam řádků „ikona + název vlevo, hodnota vpravo“ oddělených tenkou čárou.
// items: [{icon,label,value,accent}]. Řádky mají stejnou výšku; seznam se svisle vystředí.
export function factRows(c, rect, items, o = {}) {
  if (!items.length) return;
  const g = c.grid();
  const rowH = Math.min(Math.floor(rect.h / items.length), o.maxRow || c.grid(4));
  const top = rect.y + (o.center === false ? 0 : Math.round((rect.h - rowH * items.length) / 2));
  const ip = items.some((item) => item.icon) ? c.iconSize(Math.min(32, rowH - 4)) : 0;
  const avail = rect.w - (ip ? ip + Math.round(g / 2) : 0) - g / 2;
  let size = o.size || c.fs(14);
  for (let guard = 0; guard < 80 && size > 11; guard += 1) {
    const fits = items.every((item) => c.measure(String(item.label), size, true) + c.measure(isBlank(item.value) ? "–" : String(item.value), size, true) <= avail);
    if (fits) break;
    const index = GOOD_SIZES.indexOf(size);
    size = index > 0 ? GOOD_SIZES[index - 1] : size - 1;
  }
  items.forEach((item, index) => {
    const y = top + index * rowH;
    if (index > 0 && o.lines !== false) c.hline(rect.x, y, rect.w, c.fg, 1);
    const cy = y + rowH / 2;
    let x = rect.x;
    if (ip && item.icon) { c.icon(item.icon, x + ip / 2, cy, ip, item.accent && c.pal !== "bw" ? c.hot : c.ink); }
    if (ip) x += ip + Math.round(g / 2);
    const valueText = isBlank(item.value) ? "–" : String(item.value);
    const valueW = Math.min(rect.w * 0.6, c.measure(valueText, size, true));
    c.text(String(item.label), x, cy, size, { maxW: rect.x + rect.w - x - valueW - g / 2, minSize: 11 });
    c.text(valueText, rect.x + rect.w, cy, size, { anchor: "end", maxW: rect.w * 0.6, minSize: 11, color: item.accent ? c.hotText : c.ink });
  });
}

// Údaj pro část šablony kreslenou widgetem: napojená entita, ručně napsaná hodnota, jinak ukázka.
export function widgetSlot(src, sample, extra = {}) {
  if (src?.entityId) return { entityId: src.entityId, group: true, ...extra, unit: extra.unit ?? "" };
  if (src && "literal" in src) {
    const { number, unit } = splitValue(src.literal);
    return { value: number.replace(/\s/g, ""), unit: unit || extra.unit || "", group: true };
  }
  return { group: true, ...sample, unit: sample.unit ?? extra.unit ?? "" };
}

// Jedna veličina: hlavička (ikona + popisek) a pod ní největší číslo, které se vejde.
export function stat(c, rect, { icon, label, value, accent, align = "start" }) {
  const g = c.grid();
  const lab = c.fs(10);
  const ip = icon ? c.iconSize(rect.h > 80 ? 24 : 16) : 0;
  const head = Math.max(ip, capOf(lab));
  if (ip) c.icon(icon, rect.x + ip / 2, rect.y + head / 2, ip, accent && c.pal !== "bw" ? c.hot : c.ink);
  c.text(String(label).toLocaleUpperCase("cs"), rect.x + (ip ? ip + g / 2 : 0), rect.y + head / 2, lab, { maxW: rect.w - ip });
  const body = { x: rect.x, y: rect.y + head + g, w: rect.w, h: rect.h - head - g };
  const blank = isBlank(value);
  const { number, unit } = splitValue(blank ? "–" : String(value));
  const size = Math.min(snapSize(body.h / 0.716, -1), c.fitFigure(number, unit, 999, body.w, 12));
  const base = body.y + Math.round((body.h + capOf(size)) / 2);
  c.figure(number, unit, rect.x, base, size, { v: "base", maxW: body.w, color: accent && !blank ? c.hotText : c.ink, unitColor: c.ink });
}
