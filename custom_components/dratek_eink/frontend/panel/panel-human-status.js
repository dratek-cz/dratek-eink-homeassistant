// One place for every sentence the panel says to a customer about the state of a
// display, a connection or a failed write (DESIGN.md chapter 6). The rule for each
// line is: what happened + why it probably is + what to do, in at most two
// sentences, and never a technical code in the main text.
//
// The functions here are pure: the panel gathers the facts (battery, signal,
// queue jobs ...) and passes them in, so the wording can be changed - or tested -
// without touching any markup.

import { signalState, SIGNAL_GOOD_DBM } from "./panel-status-icons.js?v=redesign-22";

export const LOW_BATTERY_PERCENT = 15;
export const WEAK_SIGNAL_DBM = SIGNAL_GOOD_DBM;

// Words and levels come from the one shared threshold function (panel-status-icons.js).
export function signalInfo(rssi) {
  const state = signalState(rssi);
  return { level: state.level, label: state.word.toLowerCase(), tone: state.tone, bars: state.bars };
}

// How long ago, in words a person would use.
export function agoWords(timestampMs, now = Date.now()) {
  const seconds = Math.max(0, Math.round((now - timestampMs) / 1000));
  if (seconds < 60) return "před chvílí";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `před ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `před ${hours} h`;
  const days = Math.round(hours / 24);
  return days === 1 ? "včera" : `před ${days} dny`;
}

export function inWords(seconds) {
  const value = Math.max(0, Math.round(Number(seconds) || 0));
  if (value < 60) return "za chvíli";
  const minutes = Math.round(value / 60);
  if (minutes < 60) return `za ${minutes} min`;
  return `za ${Math.round(minutes / 60)} h`;
}

export function intervalWords(seconds) {
  const minutes = Math.round(Number(seconds || 0) / 60);
  if (minutes <= 0) return "";
  if (minutes === 60) return "každou hodinu";
  if (minutes > 60 && minutes % 60 === 0) return `každé ${minutes / 60} h`;
  return `každých ${minutes} min`;
}

// Kinds, in the order a person would want to hear about them. The panel's own
// filter "Vyžadují pozornost" is exactly the kinds with attention = true.
// "look" is how a card on the Displeje page is dressed for the state (tint, top
// stripe, corner badge): ok = unchanged, warn = amber, bad = red, busy = teal and
// animated, wait = blue-grey, neutral = plain. "tone" feeds the chips elsewhere.
export const STATUS_KINDS = {
  writing: { tone: "info", look: "busy", label: "Odesílá se", icon: "mdi:progress-upload", attention: false },
  queued: { tone: "info", look: "wait", label: "Čeká na odeslání", icon: "mdi:tray-full", attention: false },
  unseen: { tone: "bad", look: "bad", label: "Nehlásí se", icon: "mdi:bluetooth-off", attention: true },
  failed: { tone: "bad", look: "bad", label: "Nepodařilo se odeslat", icon: "mdi:alert-circle-outline", attention: true },
  gateway: { tone: "bad", look: "bad", label: "Gateway nedostupná", icon: "mdi:router-wireless-off", attention: true },
  battery: { tone: "warn", look: "warn", label: "Slabá baterie", icon: "mdi:battery-alert-variant-outline", attention: true },
  signal: { tone: "warn", look: "warn", label: "Slabý signál", icon: "mdi:wifi-alert", attention: true },
  brief: { tone: "neutral", look: "wait", label: "Chvíli se neozval", icon: "mdi:clock-alert-outline", attention: false },
  empty: { tone: "neutral", look: "neutral", label: "Připraven", icon: "mdi:image-plus", attention: false },
  ok: { tone: "ok", look: "ok", label: "V pořádku", icon: "mdi:check-circle-outline", attention: false },
};

// "Co zkusit": two or three numbered steps shown in the detail of a display.
export const TRY_STEPS = {
  unseen: [
    "Zkontrolujte baterii.",
    "Ujistěte se, že je displej do 10 metrů od gatewaye nebo od Home Assistantu.",
    "Počkejte minutu a spusťte hledání znovu. Displej se hlásí sám.",
  ],
  battery: [
    "Vyměňte baterii do týdne, jinak displej přestane reagovat.",
    "Po výměně se displej sám znovu připojí.",
  ],
  failed: [
    "Nic dělat nemusíte, zkusíme to znovu automaticky, jakmile se spojení vrátí.",
    "Chcete to hned? Použijte tlačítko Poslat na displej.",
    "Pokud to nepomůže, zkontrolujte, že je displej v dosahu.",
  ],
  signal: [
    "Přemístěte displej blíž ke gateway.",
    "Nebo přidejte další gateway blízko displeje.",
  ],
  gateway: [
    "Zkontrolujte, že je gateway zapojená do napájení (svítí LED).",
    "Po zapojení se připojí sama do 1 minuty.",
  ],
};

// The quiet line under a card's name: when the display was last redrawn and how
// it refreshes, short; the full sentence goes into the tooltip.
function finePrint(facts, now) {
  if (!facts.hasContent) return { text: "", title: "" };
  const written = Number(facts.writtenAt) > 0 ? agoWords(facts.writtenAt, now) : "";
  const automation = String(facts.automationText || "");
  const refresh = automation.replace(/^obnovuje se /, "").replace(/ a při změně hodnoty$/, "") || "jen ručně";
  const title = `${written ? `Zobrazeno ${written}` : "Zobrazuje váš obsah"} · ${automation || "obnovuje se jen ručně"}`;
  return { text: [written, refresh].filter(Boolean).join(" · "), title };
}

// facts: {
//   name, batteryPercent, rssi, outOfRange, writing, queued, failedMessage,
//   hasContent, automationText (already a sentence, may be ""), writtenAt (ms),
//   pathUnavailable (the gateway the display is routed through is down),
//   unseenWords ("3 min": the display has been quiet for a moment, not yet out of range),
//   weakSignal (optional boolean: warn about the signal; without it the current reading decides)
// }
export function statusFor(facts, now = Date.now()) {
  const name = String(facts.name || "displej");
  const percent = Number(facts.batteryPercent);
  const lowBattery = Number.isFinite(percent) && percent <= LOW_BATTERY_PERCENT;
  const rssi = Number(facts.rssi);
  // The caller may say whether the signal has been weak for long enough to be worth a warning.
  const weakSignal = typeof facts.weakSignal === "boolean" ? facts.weakSignal : Number.isFinite(rssi) && rssi < WEAK_SIGNAL_DBM;
  let kind = "ok";
  if (facts.writing) kind = "writing";
  else if (facts.queued) kind = "queued";
  else if (facts.outOfRange) kind = "unseen";
  else if (facts.failedMessage !== undefined && facts.failedMessage !== null && facts.failedMessage !== false) kind = "failed";
  else if (facts.pathUnavailable) kind = "gateway";
  else if (lowBattery) kind = "battery";
  else if (weakSignal) kind = "signal";
  else if (facts.unseenWords) kind = "brief";
  else if (!facts.hasContent) kind = "empty";

  const base = STATUS_KINDS[kind];
  const label = kind === "battery" && Number.isFinite(percent) ? `Slabá baterie (${percent} %)` : base.label;
  const fine = finePrint(facts, now);
  let text;
  let note = "";
  let cta = { id: "settings", label: "Nastavení" };
  switch (kind) {
    case "writing":
      text = "Právě se posílá na displej. Může při překreslení blikat, to je v pořádku.";
      note = "Může při překreslení blikat, to je v pořádku.";
      cta = { id: "wait", label: "Odesílá se…" };
      break;
    case "queued":
      text = "Čeká na odeslání. Pošle se, jakmile bude displej k dispozici.";
      note = "Pošle se, jakmile bude displej k dispozici.";
      cta = { id: "cancel", label: "Zrušit odeslání" };
      break;
    case "unseen":
      text = "Displej se nehlásí. Zkontrolujte baterii a že je v dosahu (do 10 metrů).";
      note = "Zkontrolujte baterii a že je v dosahu (do 10 metrů).";
      cta = { id: "try", label: "Co zkusit" };
      break;
    case "failed":
      text = `Nepodařilo se poslat na „${name}“. Zkusíme to znovu automaticky, jakmile se spojení vrátí.`;
      note = "Zkusíme to znovu automaticky, jakmile se spojení vrátí.";
      cta = { id: "try", label: "Co zkusit" };
      break;
    case "battery":
      text = `Slabá baterie${Number.isFinite(percent) ? ` (${percent} %)` : ""}. Vyměňte ji do týdne, jinak displej přestane reagovat.`;
      note = "Vyměňte ji do týdne, jinak displej přestane reagovat.";
      cta = { id: "try", label: "Co zkusit" };
      break;
    case "signal":
      text = "Slabý signál. Přemístěte displej blíž ke gateway nebo přidejte další.";
      note = "Přemístěte displej blíž ke gateway nebo přidejte další.";
      cta = { id: "try", label: "Co zkusit" };
      break;
    case "gateway":
      text = "Gateway nedostupná. Zkontrolujte, že je zapojená do napájení (svítí LED).";
      note = "Zkontrolujte, že je zapojená do napájení (svítí LED).";
      cta = { id: "try", label: "Co zkusit" };
      break;
    case "brief":
      text = `Displej se chvíli neozval (před ${facts.unseenWords}). Většinou se ozve sám.`;
      note = `Neozval se před ${facts.unseenWords}. Většinou se ozve sám.`;
      break;
    case "empty":
      text = "Zatím nic nezobrazuje. Vyberte, co se má zobrazit.";
      note = text;
      cta = { id: "choose", label: "Vybrat obsah" };
      break;
    default:
      text = fine.title || "Zobrazuje váš obsah · obnovuje se jen ručně";
  }
  return {
    kind,
    tone: base.tone,
    icon: base.icon,
    look: base.look,
    label,
    text,
    note,
    fine,
    flags: { battery: lowBattery, signal: weakSignal },
    cta,
    attention: base.attention,
    steps: TRY_STEPS[kind] || [],
  };
}

// Technical failure text -> the sentence a customer should read. The original text is
// never lost: callers keep it for "Zkopírovat diagnostiku pro podporu".
const ERROR_RULES = [
  [/timeout|timed out|nedostupn|unreachable|offline|no route|connection refused|neodpov/i,
    "Gateway neodpovídá. Zkontrolujte, že je zapojená do napájení (svítí LED). Po zapojení se připojí sama do 1 minuty."],
  [/restart|reboot|ota/i,
    "Gateway se restartuje. Trvá to asi 30 sekund, nevypínejte ji."],
  [/bluetooth|bluez|adapter/i,
    "Bluetooth není k dispozici. Přidejte gateway DRÁTEK nebo Bluetooth adaptér."],
  [/image|obr[aá]z|format|too large|velk/i,
    "Obrázek se nepodařilo použít. Zkuste JPG nebo PNG do 5 MB."],
  [/unseen|not seen|nehl[aá]s|out of range|v dosahu|confirm|potvrd/i,
    "Displej se nehlásí. Zkontrolujte baterii a že je v dosahu gatewaye (do 10 metrů)."],
];

export function humanizeError(raw, displayName = "") {
  const text = String(raw || "").trim();
  if (!text) return displayName ? `Nepodařilo se poslat na „${displayName}“. Zkusíme to znovu automaticky.` : "Nepodařilo se odeslat. Zkusíme to znovu automaticky.";
  for (const [pattern, sentence] of ERROR_RULES) {
    if (pattern.test(text)) return sentence;
  }
  return displayName
    ? `Nepodařilo se poslat na „${displayName}“. Zkusíme to znovu automaticky, jakmile se spojení vrátí.`
    : "Nepodařilo se odeslat. Zkusíme to znovu automaticky, jakmile se spojení vrátí.";
}
