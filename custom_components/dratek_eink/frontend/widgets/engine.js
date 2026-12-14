// Interpret widgetů (JS polovina). Jedna deklarativní specifikace -> SVG, shodné s widget_engine.py.
//
// Widget je data (widgets/<id>.json): sloty (vazby na entity), props (pole formuláře) a strom `draw`
// z několika primitiv (rect, text, para, bignum, line, circle, arc, poly, icon, group, cols, rows,
// let, if, for), jejichž atributy jsou drobné výrazy. Editor kreslí widget tímto souborem, automatické
// obnovení Pythonem (widget_engine.py); obě strany vyrobí TENTÝŽ řetězec SVG - testy
// (tests/test_widget_engine.py) to ověřují nad každým widgetem, velikostí a paletou.
//
// Pravidla shody: čísla se tisknou přes `fmt` (3 desetinná místa, bez koncových nul), zaokrouhluje se
// půl nahoru (r0), šířky textu dává pevná tabulka znaků (žádné měření fontu), dělení nulou = 0,
// aritmetika bere null jako 0, porovnání je číselné, `&&`/`||`/`!` vrací vždy bool.
// Modul je čistá funkce bez DOM, běží i v Node (testy).

import { makeMatrix } from "./qr.js";
import { localFields } from "./data.js?v=w2";
import { boxRuns, sectorRuns, traceRuns, regionRuns } from "./shapes.js?v=w2";

export const CAP = 0.716;
export const MIN_TEXT = 10;
export const INK = {
  black: "#000000", white: "#ffffff", text: "#444444", red: "#e31b1b", yellow: "#f4c400",
  green: "#1a8f3c", blue: "#1c4fa0", orange: "#f07800",
};
const FONT = "Arimo, Arial, Helvetica, sans-serif";
const MAX_STEPS = 6000;
const MAX_LOOP = 120;
const MAX_SIDE = 2400;
export const COLOR_NAMES = ["auto", "black", "white", "red", "yellow", "green", "blue", "orange"];
const OFF_STATES = new Set(["", "0", "off", "false", "no", "closed", "unavailable", "unknown", "none", "null"]);
const MAX_PIXELS = 12000000;
const ON_STATES = new Set(["on", "true", "open", "home", "unlocked", "active", "playing", "heat", "heating", "detected", "yes", "1", "opening", "armed_home", "armed_away", "triggered"]);
const UNAVAILABLE = new Set(["unavailable", "unknown", "none", ""]);
const WD = { cs: ["Po", "Út", "St", "Čt", "Pá", "So", "Ne"], en: ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"] };
const WD_LONG = { cs: ["Pondělí", "Úterý", "Středa", "Čtvrtek", "Pátek", "Sobota", "Neděle"], en: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] };
const MON = { cs: ["led", "úno", "bře", "dub", "kvě", "čvn", "čvc", "srp", "zář", "říj", "lis", "pro"], en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] };
const MON_LONG = { cs: ["ledna", "února", "března", "dubna", "května", "června", "července", "srpna", "září", "října", "listopadu", "prosince"], en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"] };

let ICONS = {};
export function setIcons(map) { ICONS = map && typeof map === "object" ? map : {}; }
export const iconMap = () => ICONS;
const has = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
const iconPath = (name) => (has(ICONS, name) ? ICONS[name] : name.startsWith("path:") ? name.slice(5) : null);
// Ikona mimo katalog widgetů přichází s prvkem jako cesta (props.<pole>_d), ať ji nakreslí i backend.
const PATH_RE = /^[Mm][MmLlHhVvCcSsQqTtAaZz0-9eE.,\s+-]{1,8000}$/;

export class WidgetError extends Error {}

// ------------------------------------------------------------------ čísla a text
export const r0 = (value) => Math.floor(value + 0.5);
export function fmt(value) {
  let text = (Math.floor(value * 1000 + 0.5) / 1000).toFixed(3).replace(/0+$/, "").replace(/\.$/, "");
  if (text === "" || text === "-0") text = "0";
  return text;
}

export const GOOD_SIZES = (() => {
  const out = [];
  for (let size = MIN_TEXT; size <= 400; size += 1) {
    const fraction = CAP * size - Math.floor(CAP * size);
    if (fraction < 0.3 || fraction > 0.66) out.push(size);
  }
  return out;
})();

// Tabulka šířek znaků: stejná jako svg_text.glyph_width (Python) a glyphWidth v panelu.
const G_MW = /[mwMW]/, G_NARROW_CAP = /[IJLT]/, G_NARROW = /[fijlrt]/, G_DIGIT = /[0-9]/, G_PUNCT = /[\s.,:;'`|!]/, G_DASH = /[-–·/()[\]]/, G_WIDE = /[—%@]/;
function glyphWidth(ch, bold) {
  if (G_MW.test(ch)) return bold ? 0.87 : 0.83;
  if (G_NARROW_CAP.test(ch)) return bold ? 0.52 : 0.49;
  if (G_NARROW.test(ch)) return bold ? 0.32 : 0.27;
  if (G_DIGIT.test(ch)) return 0.56;
  if (G_PUNCT.test(ch)) return 0.28;
  if (G_DASH.test(ch)) return 0.36;
  if (G_WIDE.test(ch)) return 0.95;
  if (ch !== ch.toLowerCase()) return bold ? 0.72 : 0.70;
  return bold ? 0.58 : 0.53;
}
export function textWidth(value, size, bold) {
  let ems = 0;
  // „…“ a „–“ jsou ve skutečnosti širší, než říká společná tabulka; bez opravy zkrácený text přetékal
  for (const ch of String(value ?? "")) ems += ch === "…" ? 1 : ch === "–" ? 0.56 : glyphWidth(ch, bold);
  return ems * size;
}
const escapeXml = (value) => String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const NUMBER_RE = /^\s*-?\d+(?:\.\d+)?\s*$/;
export function truthy(value) {
  if (value === null || value === undefined || value === false) return false;
  if (value === true) return true;
  if (typeof value === "number") return value === value && value !== 0;
  if (typeof value === "string" || Array.isArray(value)) return value.length > 0;
  return true;
}
export function tonum(value) {
  if (typeof value === "boolean") return value ? 1 : 0;
  if (typeof value === "number") return value === value ? value : 0;
  if (typeof value === "string" && NUMBER_RE.test(value)) return Number(value);
  return 0;
}
export function tostr(value) {
  if (value === null || value === undefined) return "";
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return "";
    if (value === Math.floor(value) && Math.abs(value) < 1e15) return String(Math.trunc(value));
    return fmt(value);
  }
  if (Array.isArray(value)) return value.map(tostr).join(",");
  return String(value);
}
const kindOf = (v) => (v === null || v === undefined ? "null" : typeof v === "boolean" ? "bool" : typeof v === "number" ? "num" : typeof v === "string" ? "str" : "arr");
function equals(a, b) {
  const ka = kindOf(a), kb = kindOf(b);
  if (ka !== kb) return false;
  if (ka === "null") return true;
  return a === b;
}
const isNum = (v) => typeof v === "number" && v === v;

export function nf(value, decimals = null, lang = "cs") {
  if (value === null || value === undefined || typeof value !== "number" || value !== value) return "–";
  const auto = decimals === null || decimals === undefined || decimals === "" || decimals === "auto";
  const places = auto ? (Math.abs(value) < 100 ? 1 : 0) : Math.max(0, Math.min(4, Math.trunc(tonum(decimals))));
  const scale = 10 ** places;
  const count = Math.floor(Math.abs(value) * scale + 0.5);
  const whole = Math.floor(count / scale);
  const frac = count % scale;
  let digits = String(whole);
  if (digits.length > 4) {
    const groups = [];
    while (digits) { groups.unshift(digits.slice(-3)); digits = digits.slice(0, -3); }
    digits = groups.join(" ");
  }
  let text = digits;
  if (places) {
    let fracText = String(frac).padStart(places, "0");
    if (auto) fracText = fracText.replace(/0+$/, "");
    if (fracText) text += (lang !== "en" ? "," : ".") + fracText;
  }
  return value < 0 && count > 0 ? `-${text}` : text;
}

function snapDown(size, minimum = MIN_TEXT) {
  let best = null;
  for (const candidate of GOOD_SIZES) {
    if (candidate <= size + 0.01) best = candidate; else break;
  }
  if (best === null) best = GOOD_SIZES[0];
  return Math.max(minimum, best);
}
function fsOf(value) {
  const size = tonum(value);
  let best = GOOD_SIZES[0], distance = Infinity;
  for (const candidate of GOOD_SIZES) {
    const gap = Math.abs(candidate - size);
    if (gap < distance) { best = candidate; distance = gap; }
  }
  return Math.max(MIN_TEXT, best);
}
function fitSize(text, maxW, size, minimum = MIN_TEXT, bold = true) {
  text = tostr(text);
  const min = tonum(minimum);
  const want = Math.max(min, tonum(size));
  const top = snapDown(want, min);
  const limit = tonum(maxW);
  if (!limit || !text) return top;
  let index = 0;
  GOOD_SIZES.forEach((candidate, position) => { if (candidate <= top) index = position; });
  let guard = 0;
  while (guard < 600 && index > 0 && GOOD_SIZES[index] > min && textWidth(text, GOOD_SIZES[index], truthy(bold)) > limit) { index -= 1; guard += 1; }
  return Math.max(min, Math.min(top, GOOD_SIZES[index]));
}
function truncText(text, maxW, size, bold = true) {
  let shown = tostr(text);
  const limit = tonum(maxW);
  if (!limit || textWidth(shown, tonum(size), truthy(bold)) <= limit + 0.5) return shown;
  const chars = Array.from(shown);
  while (chars.length > 1 && textWidth(`${chars.join("")}…`, tonum(size), truthy(bold)) > limit) chars.pop();
  return `${chars.join("").trimEnd()}…`;
}
function wrapText(text, maxW, size, bold = true, maxLines = 0) {
  const limit = tonum(maxW), px = tonum(size), strong = truthy(bold);
  const cap = Math.trunc(tonum(maxLines)) || 99;
  const words = tostr(text).replace(/\n/g, " ").split(" ").filter((w) => w !== "");
  const lines = [];
  let current = "";
  let index = 0;
  let truncated = false;
  while (index < words.length) {
    const word = words[index];
    const trial = !current ? word : `${current} ${word}`;
    if (textWidth(trial, px, strong) <= limit) { current = trial; index += 1; continue; }
    if (current) {
      lines.push(current);
      current = "";
      if (lines.length >= cap) { truncated = true; break; }
      continue;
    }
    const chars = Array.from(word);
    while (chars.length > 1 && textWidth(chars.join(""), px, strong) > limit) chars.pop();
    const cut = chars.join("");
    lines.push(cut);
    const rest = Array.from(word).slice(chars.length).join("");
    if (rest) words[index] = rest; else index += 1;
    if (lines.length >= cap) { truncated = index < words.length; break; }
  }
  if (current && lines.length < cap) lines.push(current);
  if (truncated && lines.length) {
    const chars = Array.from(lines[lines.length - 1]);
    while (chars.length > 1 && textWidth(`${chars.join("")}…`, px, strong) > limit) chars.pop();
    lines[lines.length - 1] = `${chars.join("").trimEnd()}…`;
  }
  return lines.slice(0, cap);
}
function statusOf(value, warn, bad, direction = "hi") {
  if (!isNum(value)) return "none";
  const v = value;
  if (tostr(direction) === "lo") return v <= tonum(bad) ? "bad" : v <= tonum(warn) ? "warn" : "ok";
  return v >= tonum(bad) ? "bad" : v >= tonum(warn) ? "warn" : "ok";
}
const numList = (value) => (Array.isArray(value) ? value.filter(isNum) : []);
function sparkPoints(series, x, y, w, h, lo = null, hi = null) {
  const values = numList(series);
  if (!values.length) return [];
  let low = lo === null || lo === undefined ? Math.min(...values) : tonum(lo);
  let high = hi === null || hi === undefined ? Math.max(...values) : tonum(hi);
  if (high - low < 1e-9) { low -= 1; high += 1; }
  const count = values.length;
  const out = [];
  values.forEach((value, index) => {
    const px = tonum(x) + (count > 1 ? (tonum(w) * index) / (count - 1) : tonum(w) / 2);
    const py = tonum(y) + tonum(h) - ((Math.min(high, Math.max(low, value)) - low) / (high - low)) * tonum(h);
    out.push(r0(px * 100) / 100, r0(py * 100) / 100);
  });
  return out;
}
function agoText(seconds, lang = "cs") {
  if (seconds === null || seconds === undefined) return "–";
  const s = Math.max(0, tonum(seconds));
  if (s < 60) return lang === "en" ? "now" : "teď";
  if (s < 3600) return `${Math.floor(s / 60)} min`;
  if (s < 86400) return `${Math.floor(s / 3600)} h`;
  return `${Math.floor(s / 86400)} d`;
}
const pick = (table, scope, index, full) => {
  const list = (full ? table.long : table.short)[scope.lang === "en" ? "en" : "cs"];
  const n = Math.trunc(tonum(index));
  return list[((n % list.length) + list.length) % list.length];
};

// ------------------------------------------------------------------ výrazy
const TOKEN = /\s*(?:(\d+(?:\.\d+)?)|('(?:[^'\\]|\\.)*')|([A-Za-z_][A-Za-z0-9_]*)|(&&|\|\||==|!=|<=|>=|[-+*/%<>!?:,()[\]]))/y;
const BINARY = { "||": 1, "&&": 2, "==": 3, "!=": 3, "<": 4, ">": 4, "<=": 4, ">=": 4, "+": 5, "-": 5, "*": 6, "/": 6, "%": 6 };
const AST = new Map();
const DURATION_RE = /^\s*(\d+):(\d{2}):(\d{2})/;
const DATE_RE = /^\s*(\d{4})-(\d{1,2})-(\d{1,2})/;

function tokenize(source) {
  const out = [];
  const text = source.replace(/\s+$/, "");
  TOKEN.lastIndex = 0;
  let pos = 0;
  while (pos < text.length) {
    TOKEN.lastIndex = pos;
    const m = TOKEN.exec(text);
    if (!m) throw new WidgetError(`bad token in expression: ${source}`);
    if (m[1] !== undefined) out.push(["num", Number(m[1])]);
    else if (m[2] !== undefined) out.push(["str", m[2].slice(1, -1).replace(/\\(.)/g, "$1")]);
    else if (m[3] !== undefined) out.push(["id", m[3]]);
    else out.push(["op", m[4]]);
    pos = TOKEN.lastIndex;
  }
  return out;
}

class Parser {
  constructor(source) { this.source = source; this.tokens = tokenize(source); this.pos = 0; }
  peek() { return this.pos < this.tokens.length ? this.tokens[this.pos] : null; }
  take() {
    const token = this.peek();
    if (token === null) throw new WidgetError(`unexpected end of expression: ${this.source}`);
    this.pos += 1;
    return token;
  }
  isOp(value) { const t = this.peek(); return t !== null && t[0] === "op" && t[1] === value; }
  expect(value) {
    const t = this.take();
    if (t[0] !== "op" || t[1] !== value) throw new WidgetError(`expected ${value} in ${this.source}`);
  }
  parse() {
    const node = this.ternary();
    if (this.peek() !== null) throw new WidgetError(`trailing input in expression: ${this.source}`);
    return node;
  }
  ternary() {
    const cond = this.binary(1);
    if (this.isOp("?")) {
      this.take();
      const yes = this.ternary();
      this.expect(":");
      const no = this.ternary();
      return ["?", cond, yes, no];
    }
    return cond;
  }
  binary(level) {
    let left = this.unary();
    for (;;) {
      const t = this.peek();
      if (t === null || t[0] !== "op" || (BINARY[t[1]] || 0) < level) return left;
      const op = t[1];
      this.take();
      const right = this.binary(BINARY[op] + 1);
      left = ["b", op, left, right];
    }
  }
  unary() {
    if (this.isOp("-") || this.isOp("!")) {
      const op = this.take()[1];
      return ["u", op, this.unary()];
    }
    return this.primary();
  }
  list(close) {
    const items = [];
    if (!this.isOp(close)) {
      items.push(this.ternary());
      while (this.isOp(",")) { this.take(); items.push(this.ternary()); }
    }
    this.expect(close);
    return items;
  }
  primary() {
    const [kind, value] = this.take();
    if (kind === "num" || kind === "str") return ["lit", value];
    if (kind === "id") {
      if (this.isOp("(")) { this.take(); return ["call", value, this.list(")")]; }
      if (value === "true") return ["lit", true];
      if (value === "false") return ["lit", false];
      if (value === "null") return ["lit", null];
      return ["var", value];
    }
    if (kind === "op" && value === "(") { const node = this.ternary(); this.expect(")"); return node; }
    if (kind === "op" && value === "[") return ["arr", this.list("]")];
    throw new WidgetError(`unexpected ${value} in ${this.source}`);
  }
}
export function parseExpression(source) {
  let ast = AST.get(source);
  if (ast === undefined) {
    if (AST.size > 4000) AST.clear();
    ast = new Parser(source).parse();
    AST.set(source, ast);
  }
  return ast;
}

function shadeFill(out, level, color, paper) {
  const ident = `ws-${level}-${color.slice(1)}-${paper ? paper.slice(1) : "none"}`;
  if (!(ident in out.defs)) {
    const cell = (px, py) => `<rect x="${px}" y="${py}" width="1" height="1" fill="${color}"/>`;
    let size = 2, tile = "";
    if (level === "light") tile = cell(0, 0);
    else if (level === "mid") tile = cell(0, 0) + cell(1, 1);
    else if (level === "dark") tile = cell(0, 0) + cell(1, 1) + cell(1, 0);
    else if (level === "stripe") { size = 4; tile = cell(0, 0) + cell(1, 0) + cell(1, 1) + cell(2, 1) + cell(2, 2) + cell(3, 2) + cell(3, 3) + cell(0, 3); }
    else { size = 4; tile = cell(0, 3) + cell(1, 2) + cell(2, 1) + cell(3, 0); }
    const back = paper ? `<rect width="${size}" height="${size}" fill="${paper}"/>` : "";
    out.defs[ident] = `<pattern id="${ident}" patternUnits="userSpaceOnUse" width="${size}" height="${size}" shape-rendering="crispEdges">${back}${tile}</pattern>`;
  }
  return `url(#${ident})`;
}

function callFunction(name, a, scope) {
  const n = a.length;
  switch (name) {
    case "min": return a.length ? Math.min(...a.map(tonum)) : 0;
    case "max": return a.length ? Math.max(...a.map(tonum)) : 0;
    case "abs": return Math.abs(tonum(a[0]));
    case "round": return r0(tonum(a[0]));
    case "floor": return Math.floor(tonum(a[0]));
    case "ceil": return Math.ceil(tonum(a[0]));
    case "clamp": return Math.max(tonum(a[1]), Math.min(tonum(a[2]), tonum(a[0])));
    case "sqrt": return Math.sqrt(Math.max(0, tonum(a[0])));
    case "pct": { const lo = tonum(a[1]), hi = tonum(a[2]); return hi === lo || a[0] === null || a[0] === undefined ? 0 : Math.max(0, Math.min(1, (tonum(a[0]) - lo) / (hi - lo))); }
    case "lerp": return tonum(a[0]) + (tonum(a[1]) - tonum(a[0])) * tonum(a[2]);
    case "num": return (typeof a[0] === "number" || typeof a[0] === "string") ? tonum(a[0]) : null;
    case "str": return tostr(a[0]);
    case "isnull": return a[0] === null || a[0] === undefined;
    case "coalesce": for (const v of a) if (v !== null && v !== undefined && v !== "") return v; return null;
    case "len": return Array.isArray(a[0]) || typeof a[0] === "string" ? Array.from(a[0]).length : 0;
    case "at": { if (!Array.isArray(a[0])) return null; const i = Math.trunc(tonum(a[1])); return i >= 0 && i < a[0].length ? a[0][i] : null; }
    case "sum": return numList(a[0]).reduce((x, y) => x + y, 0);
    case "amin": { const v = numList(a[0]); return v.length ? Math.min(...v) : null; }
    case "amax": { const v = numList(a[0]); return v.length ? Math.max(...v) : null; }
    case "last": return Array.isArray(a[0]) && a[0].length ? a[0][a[0].length - 1] : null;
    case "upper": return tostr(a[0]).toUpperCase();
    case "lower": return tostr(a[0]).toLowerCase();
    case "cat": return a.map(tostr).join("");
    case "tw": return textWidth(tostr(a[0]), tonum(a[1]), n > 2 ? truthy(a[2]) : true);
    case "fit": return fitSize(a[0], a[1], a[2], n > 3 ? a[3] : MIN_TEXT, n > 4 ? a[4] : true);
    case "fs": return fsOf(a[0]);
    case "cap": return r0(tonum(a[0]) * CAP);
    case "trunc": return truncText(a[0], a[1], a[2], n > 3 ? a[3] : true);
    case "wrap": return wrapText(a[0], a[1], a[2], n > 3 ? a[3] : true, n > 4 ? a[4] : 0);
    case "nf": return nf(a[0], n > 1 ? a[1] : null, scope.lang || "cs");
    case "two": return String(Math.trunc(tonum(a[0]))).padStart(2, "0");
    case "wd": return pick({ short: WD, long: WD_LONG }, scope, a[0], n > 1 && truthy(a[1]));
    case "mon": return pick({ short: MON, long: MON_LONG }, scope, tonum(a[0]) - 1, n > 1 && truthy(a[1]));
    case "ago": return agoText(a[0], scope.lang || "cs");
    case "status": return statusOf(a[0], a[1], a[2], n > 3 ? a[3] : "hi");
    case "tone": { const t = scope._tones; return has(t, tostr(a[0])) ? t[tostr(a[0])] : t.none; }
    case "tonet": { const t = scope._tonest; return has(t, tostr(a[0])) ? t[tostr(a[0])] : t.none; }
    case "onc": { const f = tostr(a[0]); return f === INK.yellow || f === INK.white ? INK.black : f === scope.bg ? scope.ink : INK.white; }
    case "spark": return sparkPoints(a[0], a[1], a[2], a[3], a[4], n > 5 ? a[5] : null, n > 6 ? a[6] : null);
    case "rep": return tostr(a[0]).split(tostr(a[1])).join(tostr(a[2]));
    case "isomin": { const f = localFields(tostr(a[0]), Math.trunc(tonum(scope.now_off))); return f ? f.n : null; }
    case "dmin": { const m = DURATION_RE.exec(tostr(a[0])); return m ? Number(m[1]) * 60 + Number(m[2]) + Number(m[3]) / 60 : null; }
    case "get": { const o = a[0]; return o && typeof o === "object" && !Array.isArray(o) && has(o, tostr(a[1])) ? (o[tostr(a[1])] ?? null) : null; }
    case "qrn": { const m = makeMatrix(tostr(a[0]), n > 1 ? tostr(a[1]) : "M"); return m ? m.length : 0; }
    case "concat": { const out = []; for (const v of a) { if (Array.isArray(v)) out.push(...v); else out.push(v); } return out; }
    case "lookup": {
      const key = tostr(a[0]);
      for (const pair of tostr(a[1]).split(";")) {
        const at = pair.indexOf("=");
        if (at >= 0 && pair.slice(0, at) === key) return pair.slice(at + 1);
      }
      return n > 2 ? a[2] : null;
    }
    case "dpart": { const m = DATE_RE.exec(tostr(a[0])); return m ? parseInt(m[(Math.trunc(tonum(a[1])) % 3 + 3) % 3 + 1], 10) : 0; }
    case "jd": {
      const year = Math.trunc(tonum(a[0])), month = Math.trunc(tonum(a[1])), day = Math.trunc(tonum(a[2]));
      const year2 = month <= 2 ? year - 1 : year;
      const era = Math.floor(year2 / 400);
      const yoe = year2 - era * 400;
      const doy = Math.floor((153 * ((month + 9) % 12) + 2) / 5) + day - 1;
      return era * 146097 + yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
    }
    case "shade": return shadeFill(scope._out, tostr(a[0]), n > 1 ? tostr(a[1]) : scope.fg, n > 2 ? (a[2] === "none" ? null : tostr(a[2])) : null);
    case "sind": return round9(Math.sin(tonum(a[0]) * (Math.PI / 180)));
    case "cosd": return round9(Math.cos(tonum(a[0]) * (Math.PI / 180)));
    // vlastní text z prvku (props.tx_<klíč>), jinak výchozí
    case "tx": { const own = scope._props ? scope._props[`tx_${tostr(a[0])}`] : null; return typeof own === "string" && own !== "" ? own : a[1]; }
    case "ink": return inkOf(a[0], n > 1 ? a[1] : scope.fg, scope);
    case "serie": return serieOf(a[0], scope);
    case "resample": return resampleList(a[0], a[1], n > 2 ? a[2] : "mean");
    case "slice": { if (!Array.isArray(a[0])) return []; const from = Math.max(0, Math.trunc(tonum(a[1]))); return a[0].slice(from, n > 2 ? from + Math.max(0, Math.trunc(tonum(a[2]))) : undefined); }
    case "nice": return niceScale(a[0], a[1], n > 2 ? a[2] : 4);
    case "hist": return histogram(a[0], a[1], a[2], a[3]);
    case "valid": return numList(a[0]).filter((v) => v > -100000000000);
    case "amean": { const v = numList(a[0]); return v.length ? v.reduce((x, y) => x + y, 0) / v.length : null; }
    case "zipsum": { const x = numList(a[0]), y = numList(a[1]); const n3 = Math.max(x.length, y.length); return Array.from({ length: n3 }, (_, i) => Math.max(0, x[i - (n3 - x.length)] ?? 0) + Math.max(0, y[i - (n3 - y.length)] ?? 0)); }
    case "indexof": { if (!Array.isArray(a[0])) return -1; return a[0].indexOf(a[1]); }
    case "stair": { const v = numList(a[0]); const o = v.slice(0, 2); for (let i = 2; i + 1 < v.length; i += 2) o.push(v[i], v[i - 1], v[i], v[i + 1]); return o; }
    case "range": { const c = Math.trunc(Math.max(0, Math.min(MAX_LOOP, tonum(a[0])))); return Array.from({ length: c }, (_, i) => i); }
    default: throw new WidgetError(`unknown function ${name}`);
  }
}

function evaluate(node, scope) {
  switch (node[0]) {
    case "lit": return node[1];
    case "var": { const v = has(scope, node[1]) ? scope[node[1]] : undefined; return v === undefined ? null : v; }
    case "u": { const v = evaluate(node[2], scope); return node[1] === "!" ? !truthy(v) : -tonum(v); }
    case "b": {
      const op = node[1];
      if (op === "&&") return truthy(evaluate(node[2], scope)) && truthy(evaluate(node[3], scope));
      if (op === "||") return truthy(evaluate(node[2], scope)) || truthy(evaluate(node[3], scope));
      const left = evaluate(node[2], scope), right = evaluate(node[3], scope);
      if (op === "==") return equals(left, right);
      if (op === "!=") return !equals(left, right);
      if (op === "+") {
        if (typeof left === "string" || typeof right === "string") return tostr(left) + tostr(right);
        return tonum(left) + tonum(right);
      }
      const x = tonum(left), y = tonum(right);
      switch (op) {
        case "-": return x - y;
        case "*": return x * y;
        case "/": return y !== 0 ? x / y : 0;
        case "%": return y !== 0 ? x % y : 0;
        case "<": return x < y;
        case ">": return x > y;
        case "<=": return x <= y;
        default: return x >= y;
      }
    }
    case "?": return evaluate(truthy(evaluate(node[1], scope)) ? node[2] : node[3], scope);
    case "arr": return node[1].map((item) => evaluate(item, scope));
    case "call": return callFunction(node[1], node[2].map((arg) => evaluate(arg, scope)), scope);
    default: throw new WidgetError("bad expression node");
  }
}
export const ev = (value, scope) => (typeof value === "string" ? evaluate(parseExpression(value), scope) : value);
export const evalExpression = (source, scope) => ev(source, scope);

// ------------------------------------------------------------------ paleta
export function paletteKey(pal) {
  const key = String(pal || "bwr").toLowerCase();
  if (key === "bwrgby" || key === "bwrgbyo" || key === "coloro") return "color";
  return ["bw", "bwr", "bwry", "color"].includes(key) ? key : "bwr";
}

const DARK_BG = new Set(["black", "red", "green", "blue", "orange"]);
// Vlastní podklad prvku (props.c_bg): barvy textu a prahů se vezmou z motivu, který se k němu hodí.
function backgroundColors(colors, pal, theme, name, orangeOk) {
  if (!name || name === "auto" || !COLOR_NAMES.includes(name)) return colors;
  const probe = { pal, bg: "", ink: "", orange_ok: orangeOk };
  const color = inkOf(name, null, probe);
  if (!color) return colors;
  const dark = color !== INK.white && color !== INK.yellow;
  const base = themeColors(pal, !dark ? "simple" : color === INK.black ? "dark" : "bold");
  const out = { ...base, panel: color, bg: color };
  if (dark) Object.assign(out, { fg: INK.white, ink: INK.white, dark: true });
  return out;
}

// Obecné barvy prvku (nastavitelné u každého widgetu): text, zvýraznění a stavy. Bez nich beze změny.
function ownColors(colors, pal, props, orangeOk) {
  const pick = (key) => {
    const name = String(props[key] || "");
    return name && name !== "auto" && COLOR_NAMES.includes(name) ? inkOf(name, null, { pal, bg: colors.bg, ink: colors.ink, orange_ok: orangeOk }) : null;
  };
  const text = pick("c_text"), accent = pick("c_accent"), okc = pick("c_ok"), warnc = pick("c_warn"), badc = pick("c_bad");
  if (!text && !accent && !okc && !warnc && !badc) return colors;
  const out = { ...colors, _tones: { ...colors._tones }, _tonest: { ...colors._tonest } };
  if (text) {
    Object.assign(out, { fg: text, ink: text });
    for (const key of ["ok", "warn", "bad", "none", "info", "hot"]) {
      if (out._tonest[key] === colors.ink) out._tonest[key] = text;
      if (out._tones[key] === colors.fg) out._tones[key] = text;
    }
    if (out.ok === colors.fg) out.ok = text;
    if (out.info === colors.fg) out.info = text;
  }
  if (accent) {
    Object.assign(out, { hot: accent, hott: accent, info: accent });
    Object.assign(out._tones, { hot: accent, info: accent });
    out._tonest.hot = accent;
  }
  if (okc) { out.ok = okc; out._tones.ok = okc; out._tonest.ok = okc; }
  if (warnc) { out.warn = warnc; out._tones.warn = warnc; out._tonest.warn = warnc; }
  if (badc) { out.bad = badc; out._tones.bad = badc; out._tonest.bad = badc; }
  return out;
}

export function themeColors(pal, theme) {
  const { black, white, text, red } = { black: INK.black, white: INK.white, text: INK.text, red: INK.red };
  const bold = theme === "bold";
  const dark = theme === "dark" || (bold && pal === "bw");
  let panel, fg, ink;
  if (bold && pal !== "bw") { panel = red; fg = white; ink = white; }
  else if (dark) { panel = black; fg = white; ink = white; }
  else { panel = theme === "contrast" ? white : null; fg = black; ink = text; }
  const bg = panel || white;
  const colorOk = pal === "color";
  const onRed = bold && pal !== "bw";
  const hot = pal === "bw" || onRed ? fg : red;
  const good = colorOk && !onRed ? INK.green : fg;
  const cool = colorOk && !onRed ? INK.blue : fg;
  let warnFill, badFill;
  if (pal === "bw" || onRed) {
    warnFill = badFill = fg;
    if (onRed && (pal === "bwry" || pal === "color")) warnFill = INK.yellow;
  } else if (pal === "bwr") { warnFill = badFill = red; } else { warnFill = INK.yellow; badFill = red; }
  let hotText;
  if (dark && pal === "bwr") hotText = ink;
  else if (dark && (pal === "bwry" || pal === "color")) hotText = INK.yellow;
  else if (pal === "bw" || onRed) hotText = ink;
  else hotText = red;
  const tones = { ok: colorOk && !onRed ? INK.green : fg, warn: warnFill, bad: badFill, none: fg, info: cool, hot };
  if (pal === "bw") tones.ok = fg;
  else if ((pal === "bwr" || pal === "bwry") && !onRed) tones.ok = fg;
  const tonest = { ok: ink, warn: pal !== "bwr" || dark || onRed ? ink : red, bad: hotText, none: ink, info: ink, hot: hotText };
  return { dark, panel, fg, ink, bg, hot, hott: hotText, ok: good, info: cool, warn: warnFill, bad: badFill, _tones: tones, _tonest: tonest };
}

// Barva podle jména, jen z inkoustů dané palety; "auto" = fallback. Barva shodná s podkladem se otočí.
function inkOf(name, fallback, scope) {
  const key = tostr(name);
  if (!has(INK, key) || key === "text") return fallback;
  const pal = scope.pal;
  let use = key;
  if (use === "orange" && !scope.orange_ok) use = "red";
  if ((use === "green" || use === "blue") && pal !== "color") use = "black";
  if (use === "yellow" && pal === "bwr") use = "red";
  if ((use === "yellow" || use === "red") && pal === "bw") use = "black";
  const color = INK[use];
  return color === scope.bg ? scope.ink : color;
}
// Výplň i-té datové řady: na barevných paletách barvy, na ČB a BWR rastry, které se dají rozlišit.
function serieOf(index, scope) {
  const fg = scope.fg, bg = scope.bg, pal = scope.pal;
  const onColor = scope.theme === "bold" && pal !== "bw";
  const screen = (level, color) => shadeFill(scope._out, level, color, bg);
  let list;
  if (onColor) list = [fg, INK.black, pal === "bwr" ? () => screen("mid", fg) : INK.yellow, () => screen("stripe", fg), () => screen("light", fg)];
  else if (pal === "color") list = scope.orange_ok ? [INK.blue, INK.orange, INK.green, INK.yellow, INK.red] : [INK.blue, INK.red, INK.green, INK.yellow, fg];
  else if (pal === "bwry") list = [fg, INK.red, INK.yellow, () => screen("mid", fg), () => screen("mid", INK.red)];
  else if (pal === "bwr") list = [fg, INK.red, () => screen("mid", fg), () => screen("mid", INK.red), () => screen("light", fg)];
  else list = [fg, () => screen("mid", fg), () => screen("stripe", fg), () => screen("light", fg), () => screen("dark", fg)];
  const n = list.length;
  const item = list[((Math.trunc(tonum(index)) % n) + n) % n];
  return typeof item === "function" ? item() : item;
}

function resampleList(value, count, mode) {
  const list = numList(value);
  const n = Math.trunc(tonum(count));
  if (n <= 0 || list.length <= n) return list.slice();
  const out = [];
  for (let i = 0; i < n; i += 1) {
    const from = Math.floor((i * list.length) / n);
    const to = Math.max(from + 1, Math.floor(((i + 1) * list.length) / n));
    const part = list.slice(from, to);
    const kind = tostr(mode);
    out.push(kind === "max" ? Math.max(...part) : kind === "min" ? Math.min(...part) : kind === "sum" ? part.reduce((a, b) => a + b, 0) : part.reduce((a, b) => a + b, 0) / part.length);
  }
  return out;
}
// "Hezké" meze a krok osy; jen násobení a dělení deseti, ať se obě implementace shodnou na bit.
function niceScale(low, high, count) {
  let lo = tonum(low), hi = tonum(high);
  if (hi < lo) { const t = lo; lo = hi; hi = t; }
  if (hi - lo < 1e-9) { const pad = Math.max(1, Math.abs(lo) * 0.1); lo -= pad; hi += pad; }
  const rough = (hi - lo) / Math.max(1, tonum(count));
  let mag = 1;
  for (let i = 0; i < 40 && mag * 10 <= rough; i += 1) mag *= 10;
  for (let i = 0; i < 40 && mag > rough; i += 1) mag /= 10;
  const f = rough / mag;
  const step = mag * (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10);
  return [Math.floor(lo / step + 1e-9) * step, Math.ceil(hi / step - 1e-9) * step, step];
}
function histogram(value, bins, low, high) {
  const list = numList(value).filter((v) => v > -1e11);
  const n = Math.max(1, Math.min(60, Math.trunc(tonum(bins))));
  const out = new Array(n).fill(0);
  const lo = tonum(low), hi = tonum(high);
  for (const v of list) {
    if (v < lo || v > hi) continue;
    const i = hi > lo ? Math.min(n - 1, Math.floor(((v - lo) / (hi - lo)) * n)) : 0;
    out[i] += 1;
  }
  return out;
}
const round9 = (v) => Math.floor(v * 1000000000 + 0.5) / 1000000000;

// ------------------------------------------------------------------ sloty
export function parseValues(source) {
  if (Array.isArray(source)) return source.map((v) => (typeof v === "number" ? v : NUMBER_RE.test(String(v).replace(",", ".")) ? Number(String(v).replace(",", ".")) : null)).filter(isNum);
  const text = String(source ?? "").trim();
  if (!text) return [];
  const parts = text.includes(";") ? text.split(";") : /\s/.test(text) ? text.split(/,?\s+/) : text.split(",");
  const out = [];
  for (const part of parts.slice(0, 600)) {
    const t = part.trim().replace(",", ".");
    if (NUMBER_RE.test(t)) out.push(Number(t));
  }
  return out;
}
// Pevná hodnota zapsaná přímo v prvku (bez entity).
export function fixedValue(cfg, kind) {
  if (String(cfg.entityId || "").trim()) return null;
  if (kind === "series") { const list = parseValues(cfg.values); return list.length ? list : null; }
  const value = cfg.value;
  return value === null || value === undefined || value === "" ? null : value;
}
function entityValue(entity, attribute) {
  if (!entity || typeof entity !== "object") return [null, {}];
  const attrs = entity.attributes && typeof entity.attributes === "object" ? entity.attributes : (entity.attrs && typeof entity.attrs === "object" ? entity.attrs : {});
  const raw = attribute ? attrs[attribute] : entity.state;
  return [raw === undefined ? null : raw, attrs];
}

export function resolveSlot(name, spec, cfg, states, now, preview, unbound = true) {
  const kind = spec.type || "number";
  const entityId = String(cfg.entityId || "").trim();
  const entity = entityId && !preview ? (states[entityId] ?? null) : null;
  const fixed = preview ? null : fixedValue(cfg, kind);
  const sample = Boolean(preview) || (!entityId && fixed === null && unbound);
  const out = {};
  let raw, unit, label, age, ok;
  if (fixed !== null) {
    raw = fixed; unit = String(cfg.unit || ""); label = String(cfg.name || ""); age = null; ok = true;
  } else if (!sample && !entityId) {
    raw = null; unit = ""; label = ""; age = null; ok = false;
  } else if (sample) {
    raw = spec.sample ?? null; unit = String(spec.unit || ""); label = String(spec.name || ""); age = spec.age ?? null; ok = true;
  } else {
    let attrs;
    [raw, attrs] = entityValue(entity, String(cfg.attribute || ""));
    const text = raw === null ? "" : String(raw);
    ok = entity !== null && !UNAVAILABLE.has(text.trim().toLowerCase());
    unit = cfg.attribute ? "" : String(attrs.unit_of_measurement || "");
    label = String(attrs.friendly_name || entityId);
    const changed = entity ? entity.last_changed : null;
    age = typeof changed === "number" && now.ts !== null && now.ts !== undefined ? tonum(now.ts) - changed : null;
    if (spec.unit_attr) unit = String(attrs[spec.unit_attr] || spec.unit_fallback || "");
    if (!ok) raw = null;
  }
  if (cfg.unit !== null && cfg.unit !== undefined && cfg.unit !== "") unit = String(cfg.unit);
  if (cfg.no_unit === true) unit = "";
  if (typeof cfg.name === "string" && cfg.name !== "") label = cfg.name; // vlastní popisek místo názvu entity
  if (kind === "number") {
    let value = null;
    if (raw !== null && typeof raw !== "boolean") {
      if (typeof raw === "number") value = raw;
      else { const t = String(raw).trim().replace(",", "."); value = NUMBER_RE.test(t) ? Number(t) : null; }
    }
    if (value !== null && value === value) {
      const mult = cfg.mult;
      if (mult !== null && mult !== undefined && mult !== "" && mult !== 0) value *= tonum(mult);
    } else { value = null; ok = false; }
    out[name] = value;
    let places = cfg.decimals;
    if (places === null || places === undefined) places = spec.decimals ?? null;
    out[`${name}_t`] = value !== null ? nf(value, places, now.lang || "cs") : "–";
    // hotové šablony píšou i čtyřmístná čísla s mezerou („3 420“), stejně jako jejich ostatní údaje
    if (truthy(cfg.group)) out[`${name}_t`] = out[`${name}_t`].replace(/^(-?\d)(\d{3})(?=$|[.,])/, "$1\u00a0$2");
  } else if (kind === "list") {
    const source = fixed !== null ? fixed : sample ? spec.sample : (entity ? entity.items : null);
    const items = Array.isArray(source) ? source.filter((v) => v && typeof v === "object" && !Array.isArray(v)) : [];
    ok = items.length > 0;
    out[name] = items;
    out[`${name}_t`] = String(items.length);
  } else if (kind === "series") {
    const own = entity && entity.by_slot && typeof entity.by_slot === "object" && has(entity.by_slot, name) ? entity.by_slot[name] : (entity ? entity.series : null);
    const source = fixed !== null ? fixed : sample ? spec.sample : own;
    const numbers = Array.isArray(source) ? source.filter(isNum) : [];
    ok = numbers.length >= 2;
    out[name] = numbers;
    out[`${name}_t`] = numbers.length ? nf(numbers[numbers.length - 1], cfg.decimals ?? null, now.lang || "cs") : "–";
  } else if (kind === "any") {
    let value = null;
    if (raw !== null && typeof raw !== "boolean") {
      const probe = typeof raw === "number" ? raw : String(raw).trim().replace(",", ".");
      if (typeof probe === "number" || NUMBER_RE.test(probe)) value = Number(probe);
    }
    let places = cfg.decimals;
    if (places === null || places === undefined) places = spec.decimals ?? null;
    out[name] = value;
    out[`${name}_t`] = value !== null ? nf(value, places, now.lang || "cs") : (raw !== null && ok ? String(raw) : "–");
  } else if (kind === "bool") {
    const text = raw === null ? "" : String(raw).trim().toLowerCase();
    let on = raw === true || (cfg.on_mode === "legacy" ? !OFF_STATES.has(text) : ON_STATES.has(text));
    if (truthy(cfg.invert)) on = !on;
    out[name] = Boolean(on) && ok;
    out[`${name}_t`] = ok ? text : "–";
  } else {
    const text = raw === null || !ok ? "" : String(raw);
    out[name] = ok ? text : "";
    out[`${name}_t`] = text || "–";
  }
  out[`${name}_u`] = unit;
  out[`${name}_n`] = label;
  out[`${name}_ok`] = Boolean(ok);
  out[`${name}_on`] = kind === "bool" ? out[name] : (Boolean(ok) && (raw !== null ? ON_STATES.has(String(raw).trim().toLowerCase()) : false));
  out[`${name}_age`] = age;
  out[`${name}_s`] = Boolean(sample);
  out[`${name}_has`] = Boolean((sample && !(spec.optional && (spec.sample === null || spec.sample === undefined))) || entityId || fixed !== null);
  out[`${name}_f`] = fixed !== null;
  return out;
}

function coerceProp(def, value, path = null) {
  const kind = def.type || "text";
  const dflt = def.default ?? null;
  if (value === null || value === undefined) value = dflt;
  if (kind === "number" || kind === "int") {
    let number = (typeof value === "number" || typeof value === "string") ? tonum(value) : tonum(dflt);
    if ("min" in def) number = Math.max(tonum(def.min), number);
    if ("max" in def) number = Math.min(tonum(def.max), number);
    return kind === "int" ? Math.floor(number + 0.5) : number;
  }
  if (kind === "bool") return typeof value === "boolean" ? value : Boolean(dflt);
  if (kind === "color") return COLOR_NAMES.includes(value) ? value : (dflt ?? "auto");
  if (kind === "onum") {
    if (typeof value === "number") return value === value ? value : null;
    const t = typeof value === "string" ? value.trim().replace(",", ".") : "";
    return NUMBER_RE.test(t) ? Number(t) : null;
  }
  if (kind === "select") {
    const options = (def.options || []).map((o) => (Array.isArray(o) ? o[0] : o));
    return options.includes(value) ? value : dflt;
  }
  if (kind === "icon") {
    if (value === "none") return "none";
    if (value === "auto" && dflt === "auto") return "auto";
    if (typeof value === "string" && has(ICONS, value)) return value;
    if (typeof path === "string" && PATH_RE.test(path)) return `path:${path}`;
    return has(ICONS, String(dflt)) || dflt === "none" || dflt === "auto" ? dflt : "help-circle-outline";
  }
  return value === null || value === undefined ? "" : String(value);
}

// ------------------------------------------------------------------ kreslení
class Out {
  constructor() { this.parts = []; this.defs = {}; this.steps = 0; this.pixels = 0; }
  step() { this.steps += 1; if (this.steps > MAX_STEPS) throw new WidgetError("widget too complex"); }
  runs(runs, fill) {
    this.pixels += runs.cost;
    if (this.pixels > MAX_PIXELS) throw new WidgetError("widget too complex");
    if (!fill) return;
    const d = runs.path();
    if (d) this.parts.push(`<path d="${d}" fill="${fill}" shape-rendering="crispEdges"/>`);
  }
}

function shapeNode(out, node, kind, scope, ox, oy) {
  const num = (key, dflt = 0) => tonum(attr(node, key, scope, dflt));
  if (kind === "box") {
    const sw = num("sw", 0);
    const stroke = paint(node, scope, "stroke", null);
    const { fill, edge } = boxRuns(r0(ox + num("x")), r0(oy + num("y")), num("w", scope.w), num("h", scope.h), num("r"), stroke ? Math.max(1, sw) : 0);
    out.runs(fill, paint(node, scope, "fill", null));
    if (stroke) out.runs(edge, stroke);
  } else if (kind === "sector") {
    const r = num("r");
    out.runs(sectorRuns(ox + num("cx"), oy + num("cy"), r, num("th", r), num("a0"), num("a1", 360)), paint(node, scope, "fill", scope.fg));
  } else {
    const source = numList(attr(node, "pts", scope, []));
    const pts = source.map((v, i) => v + (i % 2 ? oy : ox));
    if (kind === "trace") out.runs(traceRuns(pts, num("sw", 1)), paint(node, scope, "color", scope.fg));
    else out.runs(regionRuns(pts), paint(node, scope, "fill", scope.fg));
  }
}
const strokeAttr = (stroke, width) => (stroke ? ` stroke="${stroke}" stroke-width="${fmt(width)}"` : "");
function attr(node, key, scope, dflt = null) {
  if (!(key in node)) return dflt;
  const value = ev(node[key], scope);
  return value === null || value === undefined ? dflt : value;
}
function paint(node, scope, key, dflt) {
  const value = attr(node, key, scope, dflt);
  if (value === null || value === undefined || value === "" || value === "none" || value === false) return null;
  return String(value);
}

function textNode(out, ox, oy, text, x, y, size, v, anchor, color, maxW, minimum, bold) {
  if (!text) return;
  let shown = text, size3 = size;
  if (maxW) {
    const limit = maxW * 0.97; // rezerva: tabulka šířek je odhad, skutečné Arimo je až ~3 % širší
    size3 = fitSize(text, limit, Math.max(minimum, size), minimum, bold);
    if (textWidth(shown, size3, bold) > limit + 0.5) shown = truncText(shown, limit, size3, bold);
  }
  if (size3 <= 12) bold = true; // tenké tahy 10-12 px kvantizér ztratí (u "i" zmizí dřík); malý text je vždy tučný
  const cap = size3 * CAP;
  const base = r0(oy + (v === "base" ? y : v === "top" ? y + cap : y + cap / 2));
  const px = r0(ox + x);
  const anchorAttr = anchor === "start" ? "" : ` text-anchor="${anchor}"`;
  out.parts.push(`<text x="${px}" y="${base}" font-size="${fmt(size3)}" font-weight="${bold ? 700 : 400}" fill="${color}"${anchorAttr}>${escapeXml(shown)}</text>`);
}

function draw(nodes, scope, ox, oy, out) {
  if (!Array.isArray(nodes)) return;
  for (const node of nodes) {
    if (!node || typeof node !== "object" || Array.isArray(node)) continue;
    out.step();
    const kind = node.t;
    const W = scope.w, H = scope.h;
    const num = (key, dflt = 0) => tonum(attr(node, key, scope, dflt));
    if (kind === "rect") {
      const x = num("x"), y = num("y"), w = num("w", W), h = num("h", H);
      const sw = num("sw", 1), rx = num("rx");
      const shade = attr(node, "shade", scope);
      let fill;
      if (shade) fill = shadeFill(out, tostr(shade), tostr(attr(node, "color", scope, scope.fg)), node.paper === "none" ? null : tostr(attr(node, "paper", scope, scope.bg)));
      else fill = paint(node, scope, "fill", null);
      const stroke = paint(node, scope, "stroke", null);
      if (w <= 0 || h <= 0) continue;
      const inner = stroke ? sw / 2 : 0;
      const crisp = rx ? "" : ' shape-rendering="crispEdges"';
      const rxAttr = rx ? ` rx="${fmt(rx)}"` : "";
      out.parts.push(`<rect x="${fmt(r0(ox + x) + inner)}" y="${fmt(r0(oy + y) + inner)}" width="${fmt(Math.max(0, r0(w) - inner * 2))}" height="${fmt(Math.max(0, r0(h) - inner * 2))}"${rxAttr} fill="${fill || "none"}"${strokeAttr(stroke, sw)}${crisp}/>`);
    } else if (kind === "text") {
      textNode(out, ox, oy, tostr(attr(node, "text", scope, "")), num("x"), num("y"), num("size", 12), tostr(attr(node, "v", scope, "mid")),
        tostr(attr(node, "anchor", scope, "start")), tostr(attr(node, "color", scope, scope.ink)), num("maxw"), num("min", MIN_TEXT), truthy(attr(node, "bold", scope, true)));
    } else if (kind === "para") {
      const size = num("size", 12), x = num("x"), y = num("y"), width = num("w", W);
      const bold = truthy(attr(node, "bold", scope, true));
      const lines = wrapText(attr(node, "text", scope, ""), width, size, bold, num("lines", 0));
      const step = r0(size * num("lh", 1.2));
      const anchor = tostr(attr(node, "anchor", scope, "start"));
      const ax = x + (anchor === "middle" ? width / 2 : anchor === "end" ? width : 0);
      const color = tostr(attr(node, "color", scope, scope.ink));
      lines.forEach((line, index) => textNode(out, ox, oy, line, ax, y + index * step, size, "top", anchor, color, 0, MIN_TEXT, bold));
    } else if (kind === "bignum") {
      bignum(out, node, scope, ox, oy);
    } else if (kind === "line") {
      const x1 = num("x1"), y1 = num("y1"), x2 = num("x2"), y2 = num("y2");
      const color = tostr(attr(node, "color", scope, scope.fg)), sw = Math.max(1, num("sw", 1));
      if (x1 === x2) out.parts.push(`<rect x="${r0(ox + x1 - sw / 2)}" y="${r0(oy + Math.min(y1, y2))}" width="${fmt(r0(sw))}" height="${r0(Math.abs(y2 - y1))}" fill="${color}" shape-rendering="crispEdges"/>`);
      else if (y1 === y2) out.parts.push(`<rect x="${r0(ox + Math.min(x1, x2))}" y="${r0(oy + y1 - sw / 2)}" width="${r0(Math.abs(x2 - x1))}" height="${fmt(r0(sw))}" fill="${color}" shape-rendering="crispEdges"/>`);
      else out.parts.push(`<line x1="${fmt(ox + x1)}" y1="${fmt(oy + y1)}" x2="${fmt(ox + x2)}" y2="${fmt(oy + y2)}" stroke="${color}" stroke-width="${fmt(sw)}"/>`);
    } else if (kind === "circle") {
      const shade = attr(node, "shade", scope);
      const fill = shade ? shadeFill(out, tostr(shade), tostr(attr(node, "color", scope, scope.fg)), null) : paint(node, scope, "fill", null);
      const stroke = paint(node, scope, "stroke", null);
      const sw = num("sw", 1);
      const r = num("r") - (stroke ? sw / 2 : 0);
      if (r > 0) out.parts.push(`<circle cx="${fmt(ox + num("cx"))}" cy="${fmt(oy + num("cy"))}" r="${fmt(r)}" fill="${fill || "none"}"${strokeAttr(stroke, sw)}/>`);
    } else if (kind === "arc") {
      const cx = ox + num("cx"), cy = oy + num("cy"), r = num("r"), a0 = num("a0"), a1 = num("a1");
      const sw = Math.max(1, num("sw", 2)), color = tostr(attr(node, "color", scope, scope.fg));
      const cap = tostr(attr(node, "cap", scope, "butt")) === "round" ? "round" : "butt";
      if (r <= 0 || a1 - a0 <= 0.01) continue;
      if (a1 - a0 >= 359.99) out.parts.push(`<circle cx="${fmt(cx)}" cy="${fmt(cy)}" r="${fmt(r)}" fill="none" stroke="${color}" stroke-width="${fmt(sw)}"/>`);
      else {
        const pt = (angle) => { const rad = angle * (Math.PI / 180); return [cx + r * Math.sin(rad), cy - r * Math.cos(rad)]; };
        const [sx, sy] = pt(a0), [ex, ey] = pt(a1);
        out.parts.push(`<path d="M${fmt(sx)} ${fmt(sy)}A${fmt(r)} ${fmt(r)} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${fmt(ex)} ${fmt(ey)}" fill="none" stroke="${color}" stroke-width="${fmt(sw)}" stroke-linecap="${cap}"/>`);
      }
    } else if (kind === "poly") {
      const pts = numList(attr(node, "pts", scope, []));
      if (pts.length < 4) continue;
      const coords = [];
      for (let i = 0; i < pts.length - 1; i += 2) coords.push(`${fmt(ox + pts[i])},${fmt(oy + pts[i + 1])}`);
      const fill = paint(node, scope, "fill", null), stroke = paint(node, scope, "stroke", null);
      const tag = truthy(attr(node, "close", scope, false)) ? "polygon" : "polyline";
      const lineAttr = stroke ? `${strokeAttr(stroke, num("sw", 2))} stroke-linejoin="round" stroke-linecap="round"` : "";
      out.parts.push(`<${tag} points="${coords.join(" ")}" fill="${fill || "none"}"${lineAttr}/>`);
    } else if (kind === "box" || kind === "sector" || kind === "trace" || kind === "region") {
      shapeNode(out, node, kind, scope, ox, oy);
    } else if (kind === "icon") {
      iconNode(out, node, scope, ox, oy);
    } else if (kind === "qr") {
      qrNode(out, node, scope, ox, oy);
    } else if (["group", "cols", "rows", "let", "if", "for"].includes(kind)) {
      container(out, node, kind, scope, ox, oy);
    } else throw new WidgetError(`unknown node ${kind}`);
  }
}

function qrNode(out, node, scope, ox, oy) {
  const matrix = makeMatrix(tostr(attr(node, "text", scope, "")), tostr(attr(node, "level", scope, "M")));
  if (!matrix) return;
  const x = tonum(attr(node, "x", scope, 0)), y = tonum(attr(node, "y", scope, 0)), size = tonum(attr(node, "size", scope, 64));
  const quiet = Math.trunc(tonum(attr(node, "quiet", scope, 1)));
  const count = matrix.length;
  const px = Math.floor(size / (count + 2 * quiet));
  if (px < 1) return;
  const total = px * (count + 2 * quiet);
  const left = r0(ox + x + (size - total) / 2), top = r0(oy + y + (size - total) / 2);
  const paper = paint(node, scope, "paper", scope.bg);
  if (paper) out.parts.push(`<rect x="${left}" y="${top}" width="${total}" height="${total}" fill="${paper}" shape-rendering="crispEdges"/>`);
  const d = [];
  matrix.forEach((row, r) => {
    let c = 0;
    while (c < count) {
      if (row[c]) {
        const start = c;
        while (c < count && row[c]) c += 1;
        d.push(`M${left + (start + quiet) * px} ${top + (r + quiet) * px}h${(c - start) * px}v${px}h-${(c - start) * px}z`);
      } else c += 1;
    }
  });
  out.parts.push(`<path d="${d.join("")}" fill="${tostr(attr(node, "color", scope, scope.fg))}" shape-rendering="crispEdges"/>`);
}

function iconNode(out, node, scope, ox, oy) {
  const name = tostr(attr(node, "name", scope, ""));
  if (name === "none") return;
  const path = iconPath(name) || iconPath("help-circle-outline");
  if (!path) return;
  const size = Math.max(8, r0(tonum(attr(node, "size", scope, 24))));
  const x = r0(ox + tonum(attr(node, "x", scope, 0))), y = r0(oy + tonum(attr(node, "y", scope, 0)));
  const color = tostr(attr(node, "color", scope, scope.fg));
  const scale = fmt(size / 24);
  const plastic = (scope.pal === "bwry" || scope.pal === "color") && size >= 28 && truthy(attr(node, "shadow", scope, true)) && scope.fg === INK.black;
  const px = size < 56 ? 1 : r0(size / 40);
  if (plastic) { // stejná pravidla jako icons-glyph.js: 28-55 px jeden stín, od 56 px obrys a světlý pruh nahoře
    const shade = shadeFill(out, "mid", INK.black, null);
    out.parts.push(`<path d="${path}" transform="translate(${x + px} ${y + px}) scale(${scale})" fill="${shade}"/>`);
  }
  const outline = plastic && size >= 56 ? ` stroke="${INK.black}" stroke-width="${fmt((px * 24) / size)}" stroke-linejoin="round"` : "";
  out.parts.push(`<path d="${path}" transform="translate(${x} ${y}) scale(${scale})" fill="${color}"${outline}/>`);
  if (plastic && size >= 56) {
    const ident = `ws-hl-${x}-${y}-${size}`;
    out.defs[ident] = `<clipPath id="${ident}"><rect x="${x}" y="${y}" width="${size}" height="${r0(size * 0.3)}"/></clipPath>`;
    out.parts.push(`<path d="${path}" transform="translate(${x} ${y}) scale(${scale})" fill="${shadeFill(out, "light", INK.white, null)}" clip-path="url(#${ident})"/>`);
  }
}

function bignum(out, node, scope, ox, oy) {
  const g = (k, d) => tonum(attr(node, k, scope, d));
  const x = g("x", 0), y = g("y", 0), w = g("w", scope.w), h = g("h", scope.h);
  const number = tostr(attr(node, "text", scope, "")), unit = tostr(attr(node, "unit", scope, ""));
  const anchor = tostr(attr(node, "anchor", scope, "start"));
  const v = tostr(attr(node, "v", scope, "mid"));
  const color = tostr(attr(node, "color", scope, scope.ink));
  const ucolor = tostr(attr(node, "ucolor", scope, color));
  const topSize = tonum(attr(node, "max", scope, 400));
  const gap = tonum(attr(node, "gap", scope, 0));
  const ratio = tonum(attr(node, "uratio", scope, 0.42));
  let index = 0;
  GOOD_SIZES.forEach((candidate, position) => { if (candidate <= Math.min(topSize, h / CAP)) index = position; });
  let size = GOOD_SIZES[index];
  const minimum = tonum(attr(node, "min", scope, MIN_TEXT));
  while (index > 0 && GOOD_SIZES[index] > minimum) {
    size = GOOD_SIZES[index];
    const usize = unit ? Math.max(MIN_TEXT, snapDown(size * ratio)) : 0;
    const width = textWidth(number, size, true) + (unit ? (gap || Math.max(2, Math.floor(size / 8))) + textWidth(unit, usize, true) : 0);
    if (width <= w * 0.97 && size * CAP <= h + 0.01) break;
    index -= 1;
  }
  size = Math.max(minimum, GOOD_SIZES[index]);
  const usize = unit ? Math.max(MIN_TEXT, snapDown(size * ratio)) : 0;
  const gapPx = unit ? (gap || Math.max(2, Math.floor(size / 8))) : 0;
  const nw = textWidth(number, size, true);
  const uw = unit ? textWidth(unit, usize, true) : 0;
  const total = nw + (unit ? gapPx + uw : 0);
  const left = anchor === "middle" ? x + (w - total) / 2 : anchor === "end" ? x + w - total : x;
  const cap = size * CAP;
  const base = y + (v === "bottom" ? h : v === "mid" ? cap + (h - cap) / 2 : cap);
  textNode(out, ox, oy, number, left, base, size, "base", "start", color, 0, minimum, true);
  if (unit) textNode(out, ox, oy, unit, left + nw + gapPx, base, usize, "base", "start", ucolor, Math.max(0, x + w - (left + nw + gapPx)), MIN_TEXT, true);
}

function container(out, node, kind, scope, ox, oy) {
  const children = node.children || [];
  if (kind === "let") {
    const inner = { ...scope };
    for (const [key, expression] of Object.entries(node.vars || {})) inner[key] = ev(expression, inner);
    draw(children, inner, ox, oy, out);
  } else if (kind === "if") {
    draw(truthy(ev(node.cond ?? false, scope)) ? children : (node.else || []), scope, ox, oy, out);
  } else if (kind === "for") {
    const source = node.in !== undefined && node.in !== null ? ev(node.in, scope) : null;
    const items = Array.isArray(source) ? source : Array.from({ length: Math.trunc(Math.max(0, Math.min(MAX_LOOP, tonum(ev(node.n ?? 0, scope))))) }, (_, i) => i);
    items.slice(0, MAX_LOOP).forEach((item, index) => {
      const inner = { ...scope };
      inner[String(node.i ?? "i")] = index;
      inner[String(node.item ?? "item")] = item;
      draw(children, inner, ox, oy, out);
    });
  } else if (kind === "group") {
    const x = tonum(ev(node.x ?? 0, scope)), y = tonum(ev(node.y ?? 0, scope));
    const w = tonum(ev(node.w ?? scope.w, scope)), h = tonum(ev(node.h ?? scope.h, scope));
    const inner = { ...scope, w: Math.max(0, w), h: Math.max(0, h) };
    if (truthy(ev(node.clip ?? false, scope))) {
      const sub = new Out();
      sub.defs = out.defs; sub.steps = out.steps; sub.pixels = out.pixels;
      draw(children, inner, 0, 0, sub);
      out.steps = sub.steps; out.pixels = sub.pixels;
      out.parts.push(`<svg x="${r0(ox + x)}" y="${r0(oy + y)}" width="${r0(w)}" height="${r0(h)}" viewBox="0 0 ${r0(w)} ${r0(h)}" overflow="hidden">${sub.parts.join("")}</svg>`);
    } else draw(children, inner, ox + x, oy + y, out);
  } else {
    const fr = ev(node.fr ?? [1], scope);
    const fractions = (Array.isArray(fr) && fr.length ? fr : [1]).map(tonum);
    const gap = tonum(ev(node.gap ?? 0, scope));
    const horizontal = kind === "cols";
    const total = fractions.reduce((a, b) => a + b, 0) || 1;
    const full = horizontal ? scope.w : scope.h;
    const room = Math.max(0, full - gap * (fractions.length - 1));
    let pos = 0;
    fractions.forEach((fraction, index) => {
      const size = index === fractions.length - 1 ? full - pos : r0((room * fraction) / total);
      const child = children[index];
      if (child !== undefined && child !== null) {
        const inner = { ...scope, w: horizontal ? size : scope.w, h: horizontal ? scope.h : size };
        draw(Array.isArray(child) ? child : [child], inner, ox + (horizontal ? pos : 0), oy + (horizontal ? 0 : pos), out);
      }
      pos += size + gap;
    });
  }
}

export function sizeClass(w, h) {
  let cls;
  if (w < 64 || h < 32) cls = 0; else if (h < 56 || w < 110) cls = 1; else if (h < 96 || w < 170) cls = 2; else if (h < 170) cls = 3; else cls = 4;
  const aspect = w / Math.max(1, h);
  const shape = aspect >= 1.9 ? "wide" : aspect >= 1.45 ? "land" : aspect >= 0.87 ? "square" : "tall";
  return [["xs", "s", "m", "l", "xl"][cls], cls, shape];
}

function buildScope(spec, element, ctx, w, h, pal, theme, out) {
  const orangeOk = ["coloro", "bwrgbyo"].includes(String(ctx.pal || "").toLowerCase());
  const own = element.props && typeof element.props === "object" ? String(element.props.c_bg || "") : "";
  const colors = ownColors(backgroundColors(themeColors(pal, theme), pal, theme, own, orangeOk), pal, element.props && typeof element.props === "object" ? element.props : {}, orangeOk);
  const g = Math.max(4, Math.min(16, r0(Math.min(w, h) / 16 / 4) * 4));
  const pad = theme === "simple" ? 0 : g;
  const innerW = Math.max(1, w - pad * 2), innerH = Math.max(1, h - pad * 2);
  const [sz, szi, shape] = sizeClass(innerW, innerH);
  const scope = {
    w: innerW, h: innerH, W: w, H: h, g, p: Math.max(2, r0(g / 2)), pad,
    sz, szi, shape, pal, theme, lang: ctx.lang || "cs",
    yellow: INK.yellow, red: INK.red, green: INK.green, blue: INK.blue, white: INK.white, black: INK.black,
    _out: out, PI: Math.PI, stroke: Math.min(innerW, innerH) < 100 ? 1 : 2,
    orange: INK.orange, orange_ok: orangeOk, custom_bg: Boolean(own && own !== "auto"),
    _props: element.props && typeof element.props === "object" ? element.props : {},
  };
  Object.assign(scope, colors);
  scope.accent = colors.hot;
  const now = ctx.now || {};
  for (const key of ["y", "mo", "d", "h", "mi", "s", "wd", "off"]) scope[`now_${key}`] = Number(now[key] ?? 0);
  const props = element.props && typeof element.props === "object" ? element.props : {};
  for (const [key, def] of Object.entries(spec.props || {})) scope[key] = coerceProp(def, props[key], props[`${key}_d`]);
  const bindings = element.bindings && typeof element.bindings === "object" ? element.bindings : {};
  const states = ctx.states && typeof ctx.states === "object" ? ctx.states : {};
  const slotCtx = { ...now, lang: scope.lang };
  const cfgs = {};
  for (const [key, def] of Object.entries(spec.slots || {})) {
    let cfg = bindings[key] && typeof bindings[key] === "object" ? bindings[key] : {};
    if (def.link && !String(cfg.entityId || "").trim()) {
      const parent = bindings[def.link] && typeof bindings[def.link] === "object" ? bindings[def.link] : {};
      cfg = { ...cfg, entityId: parent.entityId, attribute: def.attribute ?? "" };
    }
    cfgs[key] = cfg;
  }
  const unbound = !Object.entries(cfgs).some(([key, cfg]) => String(cfg.entityId || "").trim() || fixedValue(cfg, spec.slots[key].type || "number") !== null);
  for (const [key, def] of Object.entries(spec.slots || {})) Object.assign(scope, resolveSlot(key, def, cfgs[key], states, slotCtx, Boolean(ctx.preview), unbound));
  for (const [key, expression] of Object.entries(spec.let || {})) scope[key] = ev(expression, scope);
  return scope;
}

function wrapSvg(w, h, origin, defs, body, bare = false) {
  if (bare) return `<svg class="template-component-visual" viewBox="0 0 ${w} ${h}" font-family="${FONT}" overflow="hidden">${defs ? `<defs>${defs}</defs>` : ""}${body}</svg>`;
  const place = origin ? ` x="${origin[0]}" y="${origin[1]}"` : ' xmlns="http://www.w3.org/2000/svg"';
  return `<svg${place} width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" font-family="${FONT}" overflow="hidden">${defs ? `<defs>${defs}</defs>` : ""}${body}</svg>`;
}

export function errorSvg(w, h, origin = null, text = "Chyba widgetu", bare = false) {
  const size = Math.max(MIN_TEXT, Math.min(14, Math.floor(h / 3)));
  return wrapSvg(w, h, origin, "", `<rect x="0.5" y="0.5" width="${Math.max(0, w - 1)}" height="${Math.max(0, h - 1)}" fill="#ffffff" stroke="#000000"/>`
    + `<text x="${Math.floor(w / 2)}" y="${Math.floor(h / 2) + Math.floor(size / 3)}" font-size="${size}" font-weight="700" fill="#000000" text-anchor="middle">${escapeXml(text)}</text>`, bare);
}

// Celý widget jako jeden <svg> o rozměru w x h. ctx: w, h, pal, states, now, lang, preview, origin.
export function renderWidget(spec, element, ctx) {
  const w = Math.max(8, Math.min(MAX_SIDE, r0(tonum(ctx.w ?? 148))));
  const h = Math.max(8, Math.min(MAX_SIDE, r0(tonum(ctx.h ?? 64))));
  const origin = ctx.origin || null;
  try {
    const pal = paletteKey(ctx.pal);
    const props = element.props && typeof element.props === "object" ? element.props : {};
    let theme = String(props.theme || element.theme || "simple");
    if (!["simple", "contrast", "bold", "dark"].includes(theme)) theme = "simple";
    const out = new Out();
    const scope = buildScope(spec, element, ctx, w, h, pal, theme, out);
    const pad = scope.pad;
    const rx = Math.max(2, r0(scope.g * 0.75));
    if (scope.custom_bg && scope.panel) {
      // vlastní podklad: u jednoduchého motivu pravoúhlá plocha, jinak zaoblení motivu
      out.parts.push(`<rect x="0" y="0" width="${w}" height="${h}"${theme === "simple" ? ' shape-rendering="crispEdges"' : ` rx="${fmt(rx)}"`} fill="${scope.panel}"/>`);
      if (theme === "contrast") out.parts.push(`<rect x="1" y="1" width="${w - 2}" height="${h - 2}" rx="${fmt(rx)}" fill="none" stroke="${scope.fg}" stroke-width="2"/>`);
    } else if (scope.panel) {
      if (theme === "contrast") out.parts.push(`<rect x="1" y="1" width="${w - 2}" height="${h - 2}" rx="${fmt(rx)}" fill="${scope.panel}" stroke="${scope.fg}" stroke-width="2"/>`);
      else {
        out.parts.push(`<rect x="0" y="0" width="${w}" height="${h}" rx="${fmt(rx)}" fill="${scope.panel}"/>`);
        if (theme === "bold" && pal === "bw") out.parts.push(`<rect x="3" y="3" width="${w - 6}" height="${h - 6}" rx="${fmt(Math.max(1, rx - 2))}" fill="none" stroke="${scope.fg}" stroke-width="1"/>`);
      }
    }
    draw(spec.draw, scope, pad, pad, out);
    return wrapSvg(w, h, origin, Object.values(out.defs).join(""), out.parts.join(""), Boolean(ctx.bare));
  } catch (error) {
    if (typeof console !== "undefined" && console.warn) console.warn("Widget failed:", spec && spec.id, error && error.message);
    return errorSvg(w, h, origin, "Chyba widgetu", Boolean(ctx.bare));
  }
}
