// Zdroje dat pro seznamové widgety (předpověď, kalendář, odjezdy, ceny) - dvojče widget_data.py.
// Čisté normalizátory: surová data z Home Assistantu -> malé řádky, které specifikace čte přes get(item, "klíč").
const ISO = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?(Z|[+-]\d{2}:?\d{2})?)?/;
const PRICE_LISTS = ["today_prices", "today", "raw_today", "prices", "data"];
const fdiv = (a, b) => Math.floor(a / b);
const mod = (a, b) => a - Math.floor(a / b) * b;

export function daysFromCivil(year, month, day) {
  const y2 = month <= 2 ? year - 1 : year;
  const era = fdiv(y2, 400);
  const yoe = y2 - era * 400;
  const doy = fdiv(153 * ((month + 9) % 12) + 2, 5) + day - 1;
  return era * 146097 + yoe * 365 + fdiv(yoe, 4) - fdiv(yoe, 100) + doy;
}
export function civilFromDays(days) {
  const era = fdiv(days, 146097);
  const doe = days - era * 146097;
  const yoe = fdiv(doe - fdiv(doe, 1460) + fdiv(doe, 36524) - fdiv(doe, 146096), 365);
  const doy = doe - (365 * yoe + fdiv(yoe, 4) - fdiv(yoe, 100));
  const mp = fdiv(5 * doy + 2, 153);
  const day = doy - fdiv(153 * mp + 2, 5) + 1;
  const month = mp < 10 ? mp + 3 : mp - 9;
  return [yoe + era * 400 + (month <= 2 ? 1 : 0), month, day];
}
export const weekday = (days) => mod(days - 719468 + 3, 7);

export function localFields(text, offsetMin) {
  const m = ISO.exec(String(text ?? ""));
  if (!m) return null;
  const year = Number(m[1]), month = Number(m[2]), day = Number(m[3]);
  if (m[4] === undefined) {
    const n = daysFromCivil(year, month, day);
    return { y: year, mo: month, d: day, h: 0, mi: 0, wd: weekday(n), allday: true, n: n * 1440 };
  }
  const hour = Number(m[4]), minute = Number(m[5]);
  let minutes = daysFromCivil(year, month, day) * 1440 + hour * 60 + minute;
  const zone = m[7];
  if (zone) {
    let zoneOff = 0;
    if (zone !== "Z") { const digits = zone.slice(1).replace(":", ""); zoneOff = (zone[0] === "-" ? -1 : 1) * (Number(digits.slice(0, 2)) * 60 + Number(digits.slice(2, 4))); }
    minutes += offsetMin - zoneOff;
  }
  const days = fdiv(minutes, 1440), rest = mod(minutes, 1440);
  const [y2, m2, d2] = civilFromDays(days);
  return { y: y2, mo: m2, d: d2, h: fdiv(rest, 60), mi: rest % 60, wd: weekday(days), allday: false, n: minutes };
}
const num = (v) => { if (typeof v === "boolean" || v === null || v === undefined || (typeof v === "string" && v.trim() === "")) return null; const n = Number(v); return Number.isFinite(n) ? n : null; };
const round1 = (v) => Math.floor(v * 10 + 0.5) / 10;

export function normalizeForecast(raw, offsetMin, limit = 5) {
  const out = [];
  for (const entry of (Array.isArray(raw) ? raw : []).slice(0, Math.max(1, Math.min(24, Math.trunc(limit))))) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
    const f = localFields(entry.datetime, offsetMin) || {};
    const temp = num(entry.temperature), low = num(entry.templow), rain = num(entry.precipitation_probability);
    out.push({ wd: f.wd ?? 0, d: f.d ?? 0, mo: f.mo ?? 0, h: f.h ?? 0, temp: temp === null ? null : round1(temp), low: low === null ? null : round1(low), cond: String(entry.condition || ""), precip: rain === null ? null : Math.floor(rain + 0.5) });
  }
  return out;
}

export function normalizeCalendar(raw, now, offsetMin, limit = 6) {
  const today = daysFromCivil(Number(now.y ?? 1970), Number(now.mo ?? 1), Number(now.d ?? 1));
  const nowMinutes = Number(now.h ?? 0) * 60 + Number(now.mi ?? 0);
  const rows = [];
  for (const event of Array.isArray(raw) ? raw : []) {
    if (!event || typeof event !== "object" || Array.isArray(event)) continue;
    const start = localFields(event.start, offsetMin);
    if (!start) continue;
    const day = daysFromCivil(start.y, start.mo, start.d);
    let days = day - today;
    const end = localFields(event.end, offsetMin);
    if (days < 0) {
      const last = end ? daysFromCivil(end.y, end.mo, end.d) - (end.allday ? 1 : 0) : day;
      if (last < today) continue;
      days = 0;
    } else if (days === 0 && !start.allday && end && !end.allday && end.n < today * 1440 + nowMinutes) continue;
    rows.push([day * 1440 + start.h * 60 + start.mi, { days, allday: Boolean(start.allday), d: start.d, mo: start.mo, wd: start.wd, h: start.h, mi: start.mi, title: String(event.summary || ""), loc: String(event.location || "") }]);
  }
  rows.sort((a, b) => a[0] - b[0]);
  return rows.slice(0, Math.max(1, Math.min(12, Math.trunc(limit)))).map((r) => r[1]);
}

export function normalizeTransit(rows, limit = 4) {
  const out = [];
  for (const row of (Array.isArray(rows) ? rows : []).slice(0, Math.max(1, Math.min(8, Math.trunc(limit))))) {
    if (!row || typeof row !== "object" || Array.isArray(row)) continue;
    const minutes = num(row.minutes);
    out.push({ line: String(row.line || "–"), dest: String(row.destination || ""), min: minutes === null ? null : Math.trunc(minutes), clock: String(row.departure || ""), rt: Boolean(row.realtime), kind: String(row.kind || row.mode || "") });
  }
  return out;
}

export function priceSeries(attributes, now, offsetMin, limit = 96) {
  const attrs = attributes && typeof attributes === "object" && !Array.isArray(attributes) ? attributes : {};
  const today = [Number(now.y ?? 0), Number(now.mo ?? 0), Number(now.d ?? 0)];
  const stamped = [];
  for (const [key, value] of Object.entries(attrs)) {
    const n = num(value);
    const f = key.includes("T") ? localFields(key, offsetMin) : null;
    if (n !== null && f) stamped.push([f.n, [f.y, f.mo, f.d], n]);
  }
  if (stamped.length > 1) {
    stamped.sort((a, b) => a[0] - b[0]);
    const mine = stamped.filter((s) => s[1][0] === today[0] && s[1][1] === today[1] && s[1][2] === today[2]).map((s) => s[2]);
    return (mine.length > 1 ? mine : stamped.map((s) => s[2])).slice(0, limit);
  }
  for (const name of PRICE_LISTS) {
    let value = attrs[name];
    if (value && typeof value === "object" && !Array.isArray(value)) value = Object.values(value);
    if (!Array.isArray(value)) continue;
    const numbers = [];
    for (let item of value) {
      if (item && typeof item === "object" && !Array.isArray(item)) item = item.value ?? item.price;
      const n = num(item);
      if (n !== null) numbers.push(n);
    }
    if (numbers.length > 1) return numbers.slice(0, limit);
  }
  return [];
}

// ------------------------------------------------------------------ historie pro grafy (dvojče widget_data.py)
export const HISTORY_BLANK = -1e12; // políčko týdenní mřížky bez dat
const round6 = (v) => Math.floor(v * 1000000 + 0.5) / 1000000;

// Hodnota drží do další změny (schodově). Vrátí { mean, min, max } v úseku [a, b), nebo null bez dat.
function heldStats(rows, a, b) {
  let held = null;
  let i = 0;
  while (i < rows.length && rows[i][0] <= a) { held = rows[i][1]; i += 1; }
  let sum = 0, span = 0, low = null, high = null, at = a;
  const take = (v) => { low = low === null || v < low ? v : low; high = high === null || v > high ? v : high; };
  if (held !== null) take(held);
  while (i < rows.length && rows[i][0] < b) {
    const [t, v] = rows[i];
    if (held !== null) { sum += held * (t - at); span += t - at; }
    held = v; at = t; take(v); i += 1;
  }
  if (held !== null) { sum += held * (b - at); span += b - at; }
  if (low === null) return null;
  return { mean: span > 0 ? sum / span : held, min: low, max: high, last: held };
}

// rows: [[čas v sekundách, číslo], …] vzestupně. agg: mean | max | min | delta. Po dnech od 168 hodin.
export function historyBuckets(rows, start, end, points, agg, daily, dayKey) {
  const count = Math.max(2, Math.min(96, Math.trunc(points)));
  const pickOf = (s) => (agg === "max" ? s.max : agg === "min" ? s.min : agg === "delta" ? s.max - s.min : s.mean);
  const out = [];
  if (daily) {
    const days = new Map();
    for (const [t, v] of rows) {
      const key = dayKey(t);
      const d = days.get(key);
      if (!d) days.set(key, { min: v, max: v, sum: v, n: 1 });
      else { d.min = Math.min(d.min, v); d.max = Math.max(d.max, v); d.sum += v; d.n += 1; }
    }
    for (const key of Array.from(days.keys()).sort((a, b) => a - b)) {
      const d = days.get(key);
      out.push(round6(pickOf({ min: d.min, max: d.max, mean: d.sum / d.n })));
    }
    const cut = out.slice(-count);
    return cut.length >= 2 ? cut : null;
  }
  const width = (end - start) / count;
  let latest = null;
  for (let i = 0; i < count; i += 1) {
    const stats = heldStats(rows, start + i * width, i === count - 1 ? end : start + (i + 1) * width);
    if (!stats) continue;
    latest = stats.last;
    out.push(round6(pickOf(stats)));
  }
  // poslední bod průměrové řady je aktuální hodnota (tu ukazuje i nadpis grafu)
  if (out.length && agg !== "max" && agg !== "min" && agg !== "delta" && latest !== null) out[out.length - 1] = round6(latest);
  return out.length >= 2 ? out : null;
}

// Týdenní mřížka: 7 dní × 24 hodin (nejstarší den první). cellStart(den 0–6, hodina 0–24) -> čas v sekundách.
export function historyGrid(rows, end, cellStart) {
  const out = [];
  let known = 0;
  for (let day = 0; day < 7; day += 1) {
    for (let hour = 0; hour < 24; hour += 1) {
      const a = cellStart(day, hour);
      const b = Math.min(end, cellStart(day, hour + 1));
      const stats = a < end && b > a ? heldStats(rows, a, b) : null;
      out.push(stats ? round6(stats.mean) : HISTORY_BLANK);
      if (stats) known += 1;
    }
  }
  return known >= 2 ? out : null;
}
