// Battery and signal, drawn once and used everywhere a device status is shown.
// One set of thresholds lives here; every screen asks these functions, so the
// word, the colour and the number of bars can never disagree.
//
//   battery: >= 50 % ok (green), 20-49 % warn (yellow), < 20 % bad (red), unknown grey
//   signal : >= -67 dBm strong (3-4 bars, green), -68..-80 good (2 bars, yellow),
//            below -80 weak (1 bar, red), unknown grey (0 bars)

export const BATTERY_OK_PERCENT = 50;
export const BATTERY_LOW_PERCENT = 20;
export const SIGNAL_FULL_DBM = -55;
export const SIGNAL_STRONG_DBM = -67;
export const SIGNAL_GOOD_DBM = -80;

const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const volts = (v) => `${(Math.round(v * 100) / 100).toString().replace(".", ",")} V`;

export function signalState(rssi) {
  const value = rssi === null || rssi === undefined || rssi === "" ? NaN : Number(rssi);
  if (!Number.isFinite(value)) {
    return { known: false, rssi: NaN, bars: 0, level: "unknown", tone: "unknown", word: "Signál neznámý", text: "Signál neznámý", title: "Síla signálu není známá" };
  }
  const bars = value >= SIGNAL_FULL_DBM ? 4 : value >= SIGNAL_STRONG_DBM ? 3 : value >= SIGNAL_GOOD_DBM ? 2 : 1;
  const level = bars >= 3 ? "strong" : bars === 2 ? "good" : "weak";
  const tone = bars >= 3 ? "ok" : bars === 2 ? "warn" : "bad";
  const word = level === "strong" ? "Silný signál" : level === "good" ? "Dobrý signál" : "Slabý signál";
  return { known: true, rssi: Math.round(value), bars, level, tone, word, text: word, title: `Signál ${Math.round(value)} dBm · ${word.toLowerCase()} (${bars} ze 4 dílků)` };
}

export function batteryState(percent, voltage, charging = false) {
  const value = percent === null || percent === undefined || percent === "" ? NaN : Number(percent);
  const volt = Number(voltage);
  const hasVolt = Number.isFinite(volt) && volt > 0;
  if (!Number.isFinite(value)) {
    return { known: false, percent: NaN, fill: 0, tone: "unknown", charging: Boolean(charging), text: "—", title: `Stav baterie není znám${hasVolt ? ` · ${volts(volt)}` : ""}` };
  }
  const p = Math.max(0, Math.min(100, Math.round(value)));
  const tone = p >= BATTERY_OK_PERCENT ? "ok" : p >= BATTERY_LOW_PERCENT ? "warn" : "bad";
  return {
    known: true, percent: p, fill: p / 100, tone, charging: Boolean(charging), text: `${p} %`,
    title: `Baterie ${p} %${hasVolt ? ` · ${volts(volt)}` : ""}${charging ? " · nabíjí se" : ""}`,
  };
}

export function batteryIcon(state) {
  const width = Math.max(state.known && state.fill > 0 ? 1.5 : 0, 16 * (state.fill || 0));
  const fill = state.known && state.fill > 0 ? `<rect class="st-fill" x="3" y="3" width="${width.toFixed(1)}" height="8" rx="1.2"/>` : "";
  const unknown = state.known ? "" : `<path class="st-dash" d="M8 7h8"/>`;
  const bolt = state.charging ? `<path class="st-bolt" d="M13 2.4 7.6 7.8h3.4L10 11.6l5.4-5.4H12z"/>` : "";
  return `<svg class="st-svg st-batt" viewBox="0 0 26 14" width="26" height="14" aria-hidden="true" focusable="false"><rect class="st-body" x="1" y="1" width="21" height="12" rx="3"/><rect class="st-nub" x="23" y="4.5" width="2" height="5" rx="1"/>${fill}${unknown}${bolt}</svg>`;
}

export function signalIcon(state) {
  const heights = [4, 7, 10, 13];
  const bars = heights.map((h, i) => `<rect class="${i < state.bars ? "st-on" : "st-off"}" x="${i * 5}" y="${14 - h}" width="3" height="${h}" rx="1"/>`).join("");
  return `<svg class="st-svg st-sig" viewBox="0 0 18 14" width="18" height="14" aria-hidden="true" focusable="false">${bars}</svg>`;
}

// Icon plus its words. title/aria-label always carry the exact values.
export function batteryChip(percent, voltage, charging = false, { text } = {}) {
  const s = batteryState(percent, voltage, charging);
  return `<span class="st-chip st-battery is-${s.tone}" role="img" title="${esc(s.title)}" aria-label="${esc(s.title)}">${batteryIcon(s)}<span class="st-text">${esc(text ?? s.text)}</span></span>`;
}

export function signalChip(rssi, { text, bare = false } = {}) {
  const s = signalState(rssi);
  const words = bare ? "" : `<span class="st-text">${esc(text ?? s.word)}</span>`;
  return `<span class="st-chip st-signal is-${s.tone}" role="img" title="${esc(s.title)}" aria-label="${esc(s.title)}">${signalIcon(s)}${words}</span>`;
}

export const STATUS_ICONS_CSS = `
.st-chip{--st:var(--text-2);--st-off:color-mix(in srgb,var(--text-2) 32%,transparent);display:inline-flex;align-items:center;gap:6px;min-width:0;max-width:100%;color:var(--text);font-weight:600;white-space:nowrap;vertical-align:middle}
.st-chip.is-ok{--st:var(--ok)}
.st-chip.is-warn{--st:var(--warn)}
.st-chip.is-bad{--st:var(--bad)}
.st-chip.is-unknown{--st:var(--text-2)}
.st-chip .st-text{overflow:hidden;text-overflow:ellipsis}
.st-chip.is-bad .st-text,.st-chip.is-warn .st-text{color:inherit}
.st-svg{flex:none;display:block;overflow:visible}
.st-svg.st-batt{height:16px;width:30px}
.st-svg.st-sig{height:16px;width:21px}
.st-batt .st-body{fill:none;stroke:var(--st);stroke-width:1.6}
.st-batt .st-nub{fill:var(--st)}
.st-batt .st-fill{fill:var(--st)}
.st-batt .st-dash{stroke:var(--st);stroke-width:1.6;stroke-linecap:round;fill:none}
.st-batt .st-bolt{fill:var(--surface,#fff);stroke:var(--text,#111);stroke-width:.8;stroke-linejoin:round}
.st-batt.is-unknown .st-body,.st-chip.is-unknown .st-body{stroke:var(--st-off)}
.st-sig .st-on{fill:var(--st)}
.st-sig .st-off{fill:var(--st-off)}
.st-chip.is-unknown .st-text{color:var(--text-2)}
.detail-meta span.detail-meta-st{padding:4px 12px}
.detail-meta .st-chip,.detail-meta .st-chip .st-text,.gw-meta .st-chip .st-text,.studio-card-health .st-chip .st-text,.connection-device-signal .st-chip .st-text,.dd-facts .st-chip .st-text{padding:0;border:0;background:none;min-height:0;border-radius:0;box-shadow:none;font-size:inherit;color:inherit}
.detail-meta .st-chip{font-size:var(--fs-xs,12px);color:var(--text)}
.connection-device-signal{display:flex;flex-wrap:wrap;align-items:center;gap:4px 12px}
.connection-device-signal .st-chip{flex:none}
.dd-facts strong:has(.st-chip){white-space:normal;overflow:visible}
.dd-facts .st-chip{white-space:normal;flex-wrap:wrap}
.dd-facts .st-chip .st-text{overflow:visible;white-space:normal}
.st-chip.is-lg .st-svg{transform-origin:left center}
@media(max-width:520px){.st-chip{gap:5px}}
`;
