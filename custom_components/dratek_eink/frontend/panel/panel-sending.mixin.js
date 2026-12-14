// Odesílání (dříve Automatika > Odesílání): the sending queue is the first tab
// of the section, "Automatické aktualizace" (panel-automations.mixin.js) is the second one.
//
// One calm page, top to bottom:
//   1. one sentence that says what is going on ("Odesílá se na 2 displeje · 1 čeká"),
//      with a quiet Obnovit beside it;
//   2. a three-way filter (Vše · Probíhá/čeká · Selhalo) and one menu "Více" that
//      holds everything else: search, display / route / operation / count, a
//      shortcut to a display's settings, Stáhnout protokol, Vyčistit historii;
//   3. the list: running sends as prominent cards with a progress bar, waiting
//      sends as compact numbered rows with Zrušit, the last sends as one-line rows.
// Every row opens (a <details>) into the timeline, route and data, the raw error
// and the log with Kopírovat; a failed row shows a human sentence and Zkusit znovu
// without opening anything.
//
// The handlers for the search box, the menu toggle, cancel, export and clear are
// the ones in panel-inspector.mixin.js (they key on the same ids / data attributes),
// the rest is bound in _bindSending().
//
// PROGRESS. The backend (transfer_progress.py, filled by the queue from the
// transfer's log lines, in memory only) puts job.progress on a running job:
//   { phase: prepare|connect|transfer|finish, blocks_done, blocks_total, percent,
//     bytes_done, bytes_total, block_size, first_block_at, first_block_done, updated_at }
// where unknown values are null. So the bar is
//   - exact   when job.progress knows the block count (or bytes / percent), or
//             when the log contains "block N/M" (older backend, copied logs):
//             "blok N z M · P %" and, from the block rate, "zbývá ~N s", and
//   - an estimate otherwise: the phase (příprava / spojení / přenos / dokončení)
//             is read from the log lines and the bar says "orientační odhad".
// It never pretends to be a percentage that the backend did not report.

import { agoWords, humanizeError } from "./panel-human-status.js?v=redesign-22";
import { registerRedesignStrings } from "./panel-i18n-redesign.js?v=redesign-22-cp1";

const OPERATION_LABELS = {
  design: "Návrh",
  partial_design: "Částečný zápis",
  text: "Text",
  service_text: "HA služba",
  entity_update: "Změna entity",
};

const PHASES = ["Příprava", "Spojení", "Přenos dat", "Dokončení"];
const PHASE_KEYS = ["prepare", "connect", "transfer", "finish"];
const DAY_MS = 24 * 3600 * 1000;
const SD_ESTIMATE_HINT = "Přesný průběh (blok N z M) zatím není k dispozici, ukazatel je odhad podle kroků ze záznamu.";

// The only three views of the list; everything else lives in the "Více" menu.
const VIEWS = [
  ["all", "Vše"],
  ["active", "Probíhá/čeká"],
  ["failed", "Selhalo"],
];

const upper = (value) => String(value || "").toUpperCase();
const csDisplays = (n) => (n === 1 ? "displej" : n >= 2 && n <= 4 ? "displeje" : "displejů");

function fmtSeconds(value) {
  const s = Math.max(0, Math.round(Number(value) || 0));
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min${s % 60 ? ` ${s % 60} s` : ""}`;
  const h = Math.floor(m / 60);
  return `${h} h${m % 60 ? ` ${m % 60} min` : ""}`;
}

const median = (values) => {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

const jobStart = (job) => Number(job.transfer_started_at || job.started_at || 0);
const jobEnd = (job) => Number(job.finished_at || 0);
const isCancelled = (job) => job.status === "failed" && /cancel/i.test(String(job.error || ""));

// queued / writing / succeeded / failed / other (skipped or cancelled)
function statusGroup(job) {
  if (isCancelled(job) || job.status === "skipped") return "other";
  return String(job.status || "");
}

// Which phase (0-3) the log says the transfer reached, ignoring the lines that
// are written before the attempt really starts (waiting for the previous display
// or for the cooldown after it).
function phaseFromLog(lines) {
  let from = 0;
  lines.forEach((line, index) => { if (/will retry|retrying|nový pokus/i.test(line)) from = index + 1; });
  let phase = 0;
  for (const raw of lines.slice(from)) {
    const line = String(raw);
    if (/^Waited \d+s|^Waiting [\d.]+s for physical/i.test(line)) continue;
    if (/design sent|text sent|partial design sent|completed successfully|transfer finished|display confirmed|refresh: ok|překreslen/i.test(line)) phase = Math.max(phase, 3);
    else if (/accepted transfer job|block size|^write|blok|block|přenos dat|resuming/i.test(line)) phase = Math.max(phase, 2);
    else if (/payload size|streaming binary|mtu|connect|připoj|gateway upload/i.test(line)) phase = Math.max(phase, 1);
  }
  return phase;
}

function blocksFromLog(lines) {
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    const line = String(lines[i]);
    const a = line.match(/(?:block|blok)\w*\s+(\d+)\s*(?:\/|of|z)\s*(\d+)/i) || line.match(/(\d+)\s*\/\s*(\d+)\s*(?:block|blok)/i);
    if (a && Number(a[2]) > 0) return { done: Math.min(Number(a[1]), Number(a[2])), total: Number(a[2]) };
  }
  return null;
}

function factsFromLog(lines) {
  const text = lines.map(String).join("\n");
  const bytes = text.match(/Payload size: (\d+) bytes/i) || text.match(/Payload: (\d+) bytes/i);
  const blocks = text.match(/(\d+) blocks\b/i);
  const waited = text.match(/Waited (\d+)s for/i);
  return { bytes: bytes ? Number(bytes[1]) : 0, blocks: blocks ? Number(blocks[1]) : 0, waited: waited ? Number(waited[1]) : 0 };
}

export const sendingMixin = {
  _sendingName(address) {
    const device = (this._result?.devices || []).find((item) => upper(item.address) === upper(address));
    return device ? this._deviceTitle(device) : String(address || "displej");
  },

  _sdDevice(address) {
    return (this._result?.devices || []).find((item) => upper(item.address) === upper(address));
  },

  _sendingRoute(job) {
    const name = String(job.transport_name || "").trim();
    if (!name) return job.transport_type === "gateway" ? "DRATEK gateway" : "Home Assistant Bluetooth";
    return name;
  },

  // Typical duration of a transfer on this kind of route, from the finished
  // ones in the history. null when there is nothing to base an estimate on.
  _sdTypicalSeconds(job, jobs) {
    const type = job.transport_type || "local";
    const values = jobs
      .filter((item) => item.status === "succeeded" && (item.transport_type || "local") === type && jobStart(item) && jobEnd(item))
      .sort((a, b) => jobEnd(b) - jobEnd(a))
      .slice(0, 10)
      .map((item) => jobEnd(item) - jobStart(item))
      .filter((value) => value > 0 && value < 900);
    return median(values);
  },

  // Exact numbers from the backend when it sends them, else from the log, else
  // the phase read from the log. See the header comment. `eta` is the estimated
  // remaining seconds (from the block rate) or null.
  _sdProgress(job) {
    const lines = Array.isArray(job.log) ? job.log : [];
    const p = job.progress && typeof job.progress === "object" ? job.progress : null;
    const num = (value) => (value === null || value === undefined || value === "" || !Number.isFinite(Number(value)) ? null : Number(value));
    const nowSec = Date.now() / 1000;
    const memos = this._sdMemo || (this._sdMemo = new Map());
    const id = String(job.id || "");
    let memo = memos.get(id);
    if (!memo) { memo = { firstDone: null, firstAt: 0, updated: null, seenAt: nowSec }; memos.set(id, memo); }
    if (memos.size > 60) [...memos.keys()].slice(0, memos.size - 40).forEach((key) => { if (key !== id) memos.delete(key); });

    let exact = null;
    if (p) {
      const total = num(p.blocks_total);
      const done = num(p.blocks_done) ?? 0;
      const bytesTotal = num(p.bytes_total);
      const bytesDone = num(p.bytes_done);
      const percent = num(p.percent);
      if (total > 0) {
        exact = { frac: done / total, done, total, blocks: true, first: num(p.first_block_done), firstAt: num(p.first_block_at), updated: num(p.updated_at) };
      } else if (bytesTotal > 0 && bytesDone !== null) exact = { frac: bytesDone / bytesTotal };
      else if (percent !== null) exact = { frac: percent / (percent > 1 ? 100 : 1) };
    }
    if (!exact) {
      const blocks = blocksFromLog(lines);
      if (blocks) exact = { frac: blocks.done / blocks.total, done: blocks.done, total: blocks.total, blocks: true };
    }
    const pIndex = p ? PHASE_KEYS.indexOf(String(p.phase || "")) : -1;
    // The backend phase wins when it sends one (it also steps back on a retry);
    // the log-based phase is the fallback for older backends.
    const phase = Math.min(PHASES.length - 1, Math.max(0, pIndex >= 0 ? pIndex : Math.max(phaseFromLog(lines), Number(p?.phase_index) || 0)));
    if (!exact) return { exact: false, percent: (phase + 0.5) / PHASES.length, phase, label: "orientační odhad", eta: null };

    const frac = Math.max(0, Math.min(1, exact.frac));
    const pct = Math.round(frac * 100);
    let eta = null;
    if (exact.blocks) {
      // The browser's own first sighting is the fallback sample when the backend
      // sends no first_block_*; a sighting is also when "updated" last changed,
      // which keeps the countdown independent of the clock of the server.
      const stamp = exact.updated !== undefined && exact.updated !== null ? exact.updated : exact.done;
      if (memo.updated !== stamp) { memo.updated = stamp; memo.seenAt = nowSec; }
      if (memo.firstDone === null || exact.done < memo.firstDone) { memo.firstDone = exact.done; memo.firstAt = nowSec; }
      let rate = null;
      if (exact.first !== null && exact.first !== undefined && exact.firstAt && exact.updated && exact.done > exact.first && exact.updated > exact.firstAt) {
        rate = (exact.done - exact.first) / (exact.updated - exact.firstAt);
      } else if (exact.done > memo.firstDone && memo.seenAt > memo.firstAt) {
        rate = (exact.done - memo.firstDone) / (memo.seenAt - memo.firstAt);
      }
      if (rate && rate > 0 && exact.done < exact.total && job.status === "writing") {
        eta = Math.max(1, (exact.total - exact.done) / rate - Math.max(0, nowSec - memo.seenAt));
      }
    }
    const label = exact.blocks ? `blok ${exact.done} z ${exact.total} · ${pct}\u00a0%` : `${pct}\u00a0%`;
    return { exact: true, percent: frac, phase, label, eta };
  },

  _sdElapsed(job) {
    const start = jobStart(job);
    return start ? Math.max(0, Math.round(Date.now() / 1000 - start)) : 0;
  },

  // Position and estimated start for every waiting job. Jobs share a transport
  // (one gateway, or the local Bluetooth adapter) and are written one at a time
  // there, in order of creation; different gateways write in parallel.
  _sdQueueInfo(jobs) {
    const info = new Map();
    const groups = new Map();
    jobs.filter((job) => ["queued", "writing"].includes(job.status)).forEach((job) => {
      const key = job.resource || (job.transport_type === "gateway" ? `gateway:${job.transport_name || ""}` : "local");
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(job);
    });
    groups.forEach((group) => {
      group.sort((a, b) => (a.status === "writing" ? -1 : 0) - (b.status === "writing" ? -1 : 0) || Number(a.created_at || 0) - Number(b.created_at || 0));
      let eta = 0;
      let known = true;
      let place = 0;
      group.forEach((job) => {
        const typical = this._sdTypicalSeconds(job, jobs);
        if (job.status === "queued") { place += 1; info.set(job.id, { position: place, eta: known ? eta : null }); }
        if (typical === null) known = false;
        else eta += job.status === "writing" ? Math.max(3, typical - this._sdElapsed(job)) : typical;
      });
    });
    return info;
  },

  _sdMatchingJobs(jobs, filters) {
    return this._matchingQueueJobs(jobs, { ...filters, status: "all" });
  },

  // Heading shared by both tabs of the section.
  _renderSendingHead(description) {
    return `<div class="studio-head"><div class="studio-head-title"><h1>Odesílání</h1><span>${this._escape(description)}</span></div></div>`;
  },

  // The one sentence at the top of the page.
  _sdStatusLine(allJobs) {
    const writing = allJobs.filter((job) => job.status === "writing");
    const queued = allJobs.filter((job) => job.status === "queued");
    if (writing.length) {
      const displays = new Set(writing.map((job) => upper(job.address))).size;
      const n = queued.length;
      const waiting = n ? ` · ${n === 1 ? "1 čeká" : n < 5 ? `${n} čekají` : `${n} jich čeká`}` : "";
      return { tone: "teal", icon: "mdi:progress-upload", text: `Odesílá se na ${displays} ${csDisplays(displays)}${waiting}` };
    }
    if (queued.length) return { tone: "warn", icon: "mdi:tray-full", text: `Ve frontě: ${queued.length} odeslání` };
    const failed = allJobs.filter((job) => statusGroup(job) === "failed" && Number(job.finished_at || job.created_at || 0) * 1000 >= Date.now() - DAY_MS).length;
    if (failed) return { tone: "warn", icon: "mdi:alert-circle-outline", text: `Nic se neodesílá · za 24 h selhalo: ${failed}` };
    if (!allJobs.length) return { tone: "ok", icon: "mdi:check-circle-outline", text: "Nic se neodesílá" };
    return { tone: "ok", icon: "mdi:check-circle-outline", text: "Nic se neodesílá – všechny displeje jsou aktuální" };
  },

  _sdFacts(job) {
    const lines = Array.isArray(job.log) ? job.log : [];
    const facts = factsFromLog(lines);
    const start = jobStart(job);
    const end = jobEnd(job);
    const gateway = job.transport_type === "gateway";
    const rows = [
      ["Displej", `${this._sendingName(job.address)} · ${upper(job.address)}`],
      ["Operace", OPERATION_LABELS[job.operation] || job.operation || "Zápis"],
      ["Trasa", `${this._sendingRoute(job)} (${gateway ? "DRATEK gateway" : "Home Assistant Bluetooth"})`],
      ["Pokus", `${Math.max(1, Number(job.attempt) || 1)}${Number(job.retry_budget) > 0 ? `, zbývá opakování: ${Number(job.retry_budget)}` : ""}`],
      ["Trvání", end && start ? fmtSeconds(end - start) : job.status === "writing" ? `${fmtSeconds(this._sdElapsed(job))} a stále běží` : "–"],
      ["Velikost dat", facts.bytes ? `${facts.bytes.toLocaleString("cs-CZ")} B${facts.blocks ? `, ${facts.blocks} bloků` : ""}` : "není v záznamu"],
    ];
    if (job.status === "succeeded") rows.push(["Potvrzení displejem", job.confirmed === false ? "nepotvrzeno" : job.confirmed === true ? "potvrzeno" : "–"]);
    rows.push(["Číslo úlohy", job.id || "–"]);
    return `<dl class="sd-facts">${rows.map(([k, v]) => `<div><dt>${this._escape(k)}</dt><dd>${this._escape(v)}</dd></div>`).join("")}</dl>`;
  },

  _sdTimeline(job) {
    const lines = Array.isArray(job.log) ? job.log : [];
    const facts = factsFromLog(lines);
    const time = (ts) => (ts ? this._formatTime(ts) : "");
    const steps = [];
    steps.push(["done", "Zařazeno do fronty", time(job.created_at)]);
    if (facts.waited) steps.push(["done", "Čekání na uvolnění trasy", fmtSeconds(facts.waited)]);
    const start = jobStart(job);
    if (job.status === "queued") {
      steps.push(["now", job.waiting_for_display ? "Čeká, až se displej ozve" : "Čeká na odeslání", ""]);
    } else {
      if (start) steps.push(["done", "Začátek odesílání", time(start)]);
      const phase = phaseFromLog(lines);
      const reached = job.status === "succeeded" ? PHASES.length - 1 : phase;
      PHASES.forEach((name, index) => {
        if (index > reached) return;
        const running = job.status === "writing" && index === reached;
        steps.push([running ? "now" : "done", name, running ? "právě teď" : "podle záznamu"]);
      });
      if (job.status === "writing" && reached < PHASES.length - 1) steps.push(["todo", PHASES[PHASES.length - 1], ""]);
      if (job.status === "succeeded") steps.push(["ok", job.confirmed === false ? "Hotovo, displej nepotvrdil příjem" : "Hotovo", time(job.finished_at)]);
      if (job.status === "failed") steps.push(["bad", isCancelled(job) ? "Zrušeno" : "Selhalo", time(job.finished_at)]);
      if (job.status === "skipped") steps.push(["done", "Přeskočeno", time(job.finished_at)]);
    }
    return `<ol class="sd-timeline">${steps.map(([tone, label, when]) => `<li class="is-${tone}"><i></i><span>${this._escape(label)}</span>${when ? `<small>${this._escape(when)}</small>` : ""}</li>`).join("")}</ol>`;
  },

  // Everything that is only shown after a row is opened.
  _sdBody(job) {
    const lines = Array.isArray(job.log) ? job.log : [];
    const id = this._escape(job.id || "");
    const addr = this._escape(job.address);
    const count = lines.length || Number(job.log_lines || 0);
    const hint = job.status === "writing" ? "Probíhající přenos nejde bezpečně přerušit."
      : isCancelled(job) ? "Zápis byl zrušen dřív, než se dokončil." : "";
    return `<div class="sd-body">
      ${hint ? `<p class="sd-hint">${this._escape(hint)}</p>` : ""}
      <div class="sd-cols">
        <div><h4>Časová osa</h4>${this._sdTimeline(job)}</div>
        <div><h4>Trasa a údaje</h4>${this._sdFacts(job)}</div>
      </div>
      ${job.error && !isCancelled(job) ? `<div class="sd-error"><strong>Chyba</strong><code>${this._escape(job.error)}</code></div>` : ""}
      <div>
        <div class="sd-log-head"><h4>Záznam (log) <span class="sd-count">${count}</span></h4><button type="button" class="studio-btn sd-small" data-sd-copy-log="${id}"><ha-icon icon="mdi:content-copy"></ha-icon>Kopírovat</button></div>
        <pre class="sd-log" data-sd-log="${id}" tabindex="0">${lines.length ? this._escape(lines.join("\n")) : this._escape("Záznam je prázdný.")}</pre>
      </div>
      <div class="sd-links">
        <button type="button" class="studio-btn sd-small" data-device-settings="${addr}" title="Otevřít detail displeje"><ha-icon icon="mdi:monitor"></ha-icon>Detail displeje</button>
        <button type="button" class="studio-btn sd-small" data-sd-open-auto="${addr}" title="Zobrazit automatické aktualizace tohoto displeje"><ha-icon icon="mdi:autorenew"></ha-icon>Automatické aktualizace displeje</button>
      </div>
    </div>`;
  },

  _sdProgressHtml(job) {
    const progress = this._sdProgress(job);
    const typical = this._sdTypicalSeconds(job, this._queue?.jobs || []);
    const pct = Math.round(progress.percent * 100);
    const text = `${PHASES[progress.phase]} · ${progress.label}`;
    return `<div class="sd-progress" data-sd-progress="${this._escape(job.id)}">
      <div class="sd-bar ${progress.exact ? "is-exact" : "is-estimate"}" role="progressbar" aria-label="Průběh odesílání" aria-valuemin="0" aria-valuemax="100" ${progress.exact ? `aria-valuenow="${pct}"` : ""} aria-valuetext="${this._escape(text)}"><i data-sd-bar style="width:${pct}%"></i></div>
      <div class="sd-pmeta"><span class="sd-phase"><b data-sd-phase>${this._escape(PHASES[progress.phase])}</b><span data-sd-detail title="${progress.exact ? "" : this._escape(SD_ESTIMATE_HINT)}">${this._escape(progress.label)}</span></span><span class="sd-elapsed" data-sd-elapsed>${this._escape(this._sdElapsedText(job, typical, progress.eta))}</span></div>
    </div>`;
  },

  _sdElapsedText(job, typical, eta = null) {
    const elapsed = fmtSeconds(this._sdElapsed(job));
    if (eta) return `${elapsed} · zbývá ~${fmtSeconds(eta)}`;
    return typical ? `${elapsed} · obvykle ~${fmtSeconds(typical)}` : elapsed;
  },

  // One row, three shapes: a running send (card with progress), a waiting send
  // (numbered row with Zrušit) and a finished one (icon, name, when, how long).
  _sdItem(job, ctx) {
    const device = this._sdDevice(job.address);
    const name = this._sendingName(job.address);
    const status = String(job.status || "");
    const group = statusGroup(job);
    const op = OPERATION_LABELS[job.operation] || job.operation || "Zápis";
    const id = this._escape(job.id || "");
    const attempt = Math.max(1, Number(job.attempt) || 1);
    const sub = (parts, extra = []) => `<span class="sd-sub">${parts.filter(Boolean).map((part) => (part.startsWith("<") ? part : `<span>${this._escape(part)}</span>`)).join("\u00a0· ")}${extra.filter(Boolean).join("")}</span>`;
    const tags = [
      attempt > 1 ? `<span class="sd-tag" title="${this._escape("Předchozí zápis do tohoto displeje selhal, fronta ho zkouší znovu.")}">${attempt}. pokus</span>` : "",
      status === "succeeded" && job.confirmed === false ? `<span class="sd-tag" title="${this._escape("Displej nepotvrdil, že obraz přijal a překreslil se. Přenos doběhl, ale potvrzovací paket 05 08 nedorazil – obvykle na místním Bluetooth, kde se čeká jen krátce.")}">Nepotvrzeno displejem</span>` : "",
    ];
    const chev = `<ha-icon class="sd-chev" icon="mdi:chevron-down"></ha-icon>`;
    const wrap = (cls, summary) => `<article class="sd-row ${cls}" data-sd-job="${id}"><details class="sd-item" id="sd-d-${id}"><summary class="sd-sum">${summary}${chev}</summary>${this._sdBody(job)}</details></article>`;

    if (status === "writing") {
      const thumb = `<span class="sd-thumb">${device ? this._renderDevicePreview(device, "mini") : `<ha-icon icon="mdi:monitor"></ha-icon>`}</span>`;
      return `<article class="sd-card is-writing" data-sd-job="${id}"><details class="sd-item" id="sd-d-${id}"><summary class="sd-sum">${thumb}<span class="sd-main"><strong class="sd-name">${this._escape(name)}</strong>${sub([op, this._sendingRoute(job)], tags)}${this._sdProgressHtml(job)}</span>${chev}</summary>${this._sdBody(job)}</details></article>`;
    }
    if (status === "queued") {
      const q = ctx.queue.get(job.id) || {};
      const holding = job.waiting_for_display === true;
      const note = typeof this._queueWaitingNote === "function" ? this._queueWaitingNote(job) : "";
      const eta = q.eta === null || q.eta === undefined ? "" : `<span class="sd-nw">${this._escape(q.eta < 5 ? "začne za chvíli" : `začne za ~${fmtSeconds(q.eta)}`)}</span>`;
      const since = `<span data-sd-since="${Number(job.created_at) || 0}">${this._escape(`čeká ${fmtSeconds(Date.now() / 1000 - Number(job.created_at || 0))}`)}</span>`;
      const state = holding ? `<span class="sd-state is-warn" title="Čeká na displej"><ha-icon icon="mdi:bluetooth-off"></ha-icon></span>` : `<span class="sd-state is-warn" title="${this._escape(`Pořadí ${q.position || 1}`)}"><b>${q.position || 1}</b></span>`;
      const cancel = `<span class="sd-act"><button type="button" class="studio-btn sd-small" data-cancel-queue-job="${id}" title="${job.waiting_for_display ? "Zrušit čekající nahrání" : "Zrušit tento zápis"}" aria-label="${job.waiting_for_display ? "Zrušit čekající nahrání" : "Zrušit tento zápis"}"><ha-icon icon="mdi:close"></ha-icon><span>Zrušit</span></button></span>`;
      return wrap("is-queued", `${state}<span class="sd-main"><strong class="sd-name">${this._escape(name)}</strong>${sub([op, holding ? "Čeká na displej" : eta, since], tags)}${note ? `<span class="sd-line">${this._escape(note)}</span>` : ""}</span>${cancel}`);
    }
    // finished: succeeded / failed / skipped / cancelled
    const [tone, icon, word] = status === "succeeded" ? ["ok", "mdi:check", "Hotovo"]
      : status === "skipped" ? ["", "mdi:skip-next-circle-outline", "Přeskočeno"]
        : isCancelled(job) ? ["", "mdi:cancel", "Zrušeno"] : ["bad", "mdi:alert-circle-outline", "Selhalo"];
    const finishedMs = Number(job.finished_at || job.created_at || 0) * 1000;
    const took = jobEnd(job) && jobStart(job) ? `<span class="sd-nw">${this._escape(fmtSeconds(jobEnd(job) - jobStart(job)))}</span>` : "";
    const ago = finishedMs ? `<span data-sd-ago="${finishedMs}">${this._escape(agoWords(finishedMs))}</span>` : "";
    const failed = group === "failed";
    const retry = failed ? `<span class="sd-act"><button type="button" class="studio-btn is-primary-soft sd-small" data-device-settings="${this._escape(job.address)}" title="Otevře detail displeje, kde ho můžete poslat znovu"><ha-icon icon="mdi:refresh"></ha-icon>Zkusit znovu</button></span>` : "";
    return wrap(`is-${group}`, `<span class="sd-state ${tone ? `is-${tone}` : ""}" title="${word}"><ha-icon icon="${icon}"></ha-icon></span><span class="sd-main"><strong class="sd-name">${this._escape(name)}</strong>${sub([tone === "ok" ? "" : word, op, ago, took], tags)}${failed ? `<span class="sd-line is-bad">${this._escape(humanizeError(job.error, name))}</span>` : ""}</span>${retry}`);
  },

  _sdSelect(key, label, current, options) {
    return `<label class="sd-field"><span>${this._escape(label)}</span><select id="sdSel-${key}" data-sd-select="${key}" aria-label="${this._escape(label)}">${options.map(([value, text]) => `<option value="${this._escape(String(value))}" ${String(value) === String(current) ? "selected" : ""}>${this._escape(text)}</option>`).join("")}</select></label>`;
  },

  // Everything that is not the three-way filter. Native <select>s are fine here:
  // while this menu is open the page is not redrawn by polling (see
  // _renderQueueKeepingFocus), so an open list is never torn down under the hand.
  _sdMoreMenu(allJobs, filters, queue) {
    const open = this._queueOpenMenu === "more";
    const deviceAddresses = [...new Set(allJobs.map((job) => upper(job.address)))].filter(Boolean).sort();
    const operations = [...new Set(allJobs.map((job) => String(job.operation || "")))].filter(Boolean).sort();
    const devices = [...(this._result?.devices || [])].sort((a, b) => this._deviceTitle(a).localeCompare(this._deviceTitle(b), "cs"));
    const hidden = this._sdHiddenFiltersActive(filters);
    const fields = [
      this._sdSelect("device", "Displej", filters.device, [["all", "Všechny displeje"], ...deviceAddresses.map((addr) => [addr, this._queueDeviceLabel(addr)])]),
      this._sdSelect("transport", "Trasa", filters.transport, [["all", "Všechny trasy"], ["gateway", "DRATEK gateway"], ["local", "Home Assistant Bluetooth"]]),
      this._sdSelect("operation", "Operace", filters.operation, [["all", "Všechny operace"], ...operations.map((operation) => [operation, OPERATION_LABELS[operation] || operation])]),
      this._sdSelect("limit", "Počet", String(filters.limit), [["20", "20 záznamů"], ["50", "50 záznamů"], ["100", "100 záznamů"], ["0", "Bez omezení"]]),
    ].join("");
    return `<div class="sd-more">
      <button type="button" class="sd-more-btn ${open ? "is-open" : ""} ${hidden ? "has-filter" : ""}" data-queue-menu="more" aria-haspopup="true" aria-expanded="${open}" title="Hledání, filtry, protokol a vyčištění historie"><ha-icon icon="mdi:dots-horizontal"></ha-icon><span>Více</span></button>
      <div class="sd-pop" role="dialog" aria-label="Více" ${open ? "" : "hidden"}>
        <label class="sd-search"><ha-icon icon="mdi:magnify"></ha-icon><input type="search" id="queueSearch" placeholder="Hledat displej, trasu nebo chybu..." aria-label="Hledat v odesílání" value="${this._escape(this._queueSearch || "")}"></label>
        <div class="sd-fields">${fields}</div>
        <label class="sd-field"><span>Nastavení displeje</span><select id="sdSel-open" data-sd-open-display aria-label="Otevřít nastavení displeje"><option value="">Vybrat displej…</option>${devices.map((device) => `<option value="${this._escape(device.address)}">${this._escape(this._deviceTitle(device))}</option>`).join("")}</select></label>
        <div class="sd-pop-actions">
          ${hidden ? `<button type="button" class="studio-btn" data-sd-clear><ha-icon icon="mdi:filter-remove-outline"></ha-icon>Zrušit filtry</button>` : ""}
          <button type="button" id="exportQueueLog" class="studio-btn"><ha-icon icon="mdi:download-outline"></ha-icon>Stáhnout protokol</button>
          <button type="button" id="clearQueueHistory" class="studio-btn is-danger"><ha-icon icon="mdi:delete-sweep-outline"></ha-icon>Vyčistit historii</button>
        </div>
        <small class="sd-foot">${allJobs.length} ${this._plural(allJobs.length, "záznam", "záznamy", "záznamů")} v paměti · ${queue.backend_version ? `backend v${this._escape(queue.backend_version)}` : "starší backend"}</small>
      </div>
    </div>`;
  },

  // Search, display, route and operation are hidden behind "Více"; when one of
  // them narrows the list the page says so next to the filter.
  _sdHiddenFiltersActive(filters) {
    return Boolean(filters.search) || filters.device !== "all" || filters.transport !== "all" || filters.operation !== "all";
  },

  _sdEmpty(icon, title, text, button = "") {
    return `<section class="sd-empty"><span class="sd-empty-icon"><ha-icon icon="${icon}"></ha-icon></span><h2>${this._escape(title)}</h2><p>${this._escape(text)}</p>${button}</section>`;
  },

  _renderSending() {
    const queue = this._queue || { jobs: [] };
    const allJobs = Array.isArray(queue.jobs) ? queue.jobs : [];
    const filters = this._queueFilters();
    const view = filters.status === "active" || filters.status === "failed" ? filters.status : "all";
    const hidden = this._sdHiddenFiltersActive(filters);
    const base = this._sdMatchingJobs(allJobs, filters);
    const when = (job) => Number(job.finished_at || job.created_at || 0);
    const isActive = (job) => ["queued", "writing"].includes(job.status);
    const counts = { all: base.length, active: base.filter(isActive).length, failed: base.filter((job) => statusGroup(job) === "failed").length };
    const info = this._sdQueueInfo(allJobs);
    const writing = base.filter((job) => job.status === "writing").sort((a, b) => Number(a.created_at) - Number(b.created_at));
    const waiting = base.filter((job) => job.status === "queued")
      .sort((a, b) => (info.get(a.id)?.position || 0) - (info.get(b.id)?.position || 0) || Number(a.created_at) - Number(b.created_at));
    let done = base.filter((job) => !isActive(job)).sort((a, b) => when(b) - when(a));
    if (view === "failed") done = done.filter((job) => statusGroup(job) === "failed");
    const limited = filters.limit > 0 ? done.slice(0, filters.limit) : done;
    const ctx = { queue: info };
    const showActive = view !== "failed";
    const showDone = view !== "active";

    const line = this._sdStatusLine(allJobs);
    const tabs = VIEWS.map(([key, label]) => {
      const n = counts[key];
      const badge = key === "all" || !n ? "" : `<b>${n}</b>`;
      return `<button type="button" class="sd-tab ${view === key ? "on" : ""} ${key === "failed" && n ? "is-bad" : ""}" data-sd-filter="${key}" aria-pressed="${view === key}">${label}${badge}</button>`;
    }).join("");

    const group = (title, count, extra, inner) => `<section class="sd-section"><div class="sd-section-head"><h2>${title}</h2><span class="sd-section-count">${count}</span>${extra || ""}</div>${inner}</section>`;
    let sections = "";
    if (showActive && writing.length) sections += group("Právě se odesílá", String(writing.length), "", `<div class="sd-cards">${writing.map((job) => this._sdItem(job, ctx)).join("")}</div>`);
    if (showActive && waiting.length) {
      const cancelAll = waiting.length > 1 ? `<button type="button" class="sd-link" data-sd-cancel-all>Zrušit všechna čekající</button>` : "";
      sections += group("Čeká na odeslání", String(waiting.length), cancelAll, `<div class="sd-group">${waiting.map((job) => this._sdItem(job, ctx)).join("")}</div>`);
    }
    if (showDone && limited.length) {
      sections += group(view === "failed" ? "Selhalo" : "Poslední odeslání", limited.length < done.length ? `${limited.length} z ${done.length}` : String(limited.length), "", `<div class="sd-group">${limited.map((job) => this._sdItem(job, ctx)).join("")}</div>`);
    }
    if (!sections) {
      if (!allJobs.length) sections = this._sdEmpty("mdi:send", "Zatím se nic neodeslalo", "Jakmile pošlete obsah na displej, objeví se tu záznam s průběhem a logem.", `<button type="button" class="studio-btn is-primary-soft" data-tab="devices"><ha-icon icon="mdi:monitor"></ha-icon>Vybrat displej</button>`);
      else if (hidden) sections = this._sdEmpty("mdi:filter-remove-outline", "Nic neodpovídá hledání a filtrům", "Zkuste hledání změnit, nebo filtry zrušte.", `<button type="button" class="studio-btn" data-sd-clear><ha-icon icon="mdi:filter-remove-outline"></ha-icon>Zrušit filtry</button>`);
      else if (view === "failed") sections = this._sdEmpty("mdi:check-circle-outline", "Nic nselhalo", "Všechna poslední odeslání proběhla v pořádku.");
      else sections = this._sdEmpty("mdi:check-circle-outline", "Právě se nic neodesílá", "Všechny displeje jsou aktuální. Nová odeslání se objeví tady.");
    }

    return `<div class="sending-page sd-page">
      ${this._sdStyle()}
      ${this._renderSendingHead("Co se posílá na displeje a jak to dopadlo.")}
      ${this._renderSubNav("automation")}
      ${queue.error ? `<div class="sd-banner"><ha-icon icon="mdi:alert-circle-outline"></ha-icon>${this._escape(queue.error)}</div>` : ""}
      <div class="sd-status"><div class="sd-status-main"><span class="sd-status-icon is-${line.tone}"><ha-icon icon="${line.icon}"></ha-icon></span><strong class="sd-status-text" role="status">${this._escape(line.text)}</strong></div>
        <button type="button" id="resetQueueView" class="sd-ghost" title="Zrušit hledání i filtry a načíst frontu znovu"><ha-icon icon="mdi:refresh"></ha-icon><span>Obnovit</span></button></div>
      <div class="sd-tabbar"><div class="sd-tabs" role="group" aria-label="Filtr podle stavu">${tabs}</div>${this._sdMoreMenu(allJobs, filters, queue)}</div>
      ${hidden ? `<p class="sd-active-note"><ha-icon icon="mdi:filter-outline"></ha-icon><span>Seznam je zúžený hledáním nebo filtrem.</span><button type="button" class="sd-link" data-sd-clear>Zrušit filtry</button></p>` : ""}
      <div class="sd-sections" aria-live="off">${sections}</div>
    </div>`;
  },

  // Called after every poll that did not redraw the page: moves the progress
  // bars, timers and logs without touching the layout.
  _sendingLiveUpdate() {
    const root = this.shadowRoot;
    if (!root || this._activeTab !== "queue") return;
    const jobs = new Map((this._queue?.jobs || []).map((job) => [String(job.id || ""), job]));
    const all = this._queue?.jobs || [];
    const tr = (text) => (this._translateUiValue ? this._translateUiValue(text) : text);
    const setText = (node, text) => { if (node && node.textContent !== tr(text)) node.textContent = tr(text); };
    root.querySelectorAll("[data-sd-progress]").forEach((box) => {
      const job = jobs.get(box.dataset.sdProgress);
      if (!job || job.status !== "writing") return;
      const progress = this._sdProgress(job);
      const bar = box.querySelector(".sd-bar");
      const fill = box.querySelector("[data-sd-bar]");
      const pct = Math.round(progress.percent * 100);
      if (fill) fill.style.width = `${pct}%`;
      const detail = box.querySelector("[data-sd-detail]");
      if (detail) detail.title = progress.exact ? "" : tr(SD_ESTIMATE_HINT);
      if (bar) {
        bar.classList.toggle("is-exact", progress.exact);
        bar.classList.toggle("is-estimate", !progress.exact);
        if (progress.exact) bar.setAttribute("aria-valuenow", String(pct)); else bar.removeAttribute("aria-valuenow");
        bar.setAttribute("aria-valuetext", tr(`${PHASES[progress.phase]} · ${progress.label}`));
      }
      setText(box.querySelector("[data-sd-phase]"), PHASES[progress.phase]);
      setText(box.querySelector("[data-sd-detail]"), progress.label);
      setText(box.querySelector("[data-sd-elapsed]"), this._sdElapsedText(job, this._sdTypicalSeconds(job, all), progress.eta));
    });
    root.querySelectorAll("[data-sd-log]").forEach((pre) => {
      const job = jobs.get(pre.dataset.sdLog);
      const lines = Array.isArray(job?.log) ? job.log : [];
      if (!job || !lines.length) return;
      const next = lines.join("\n");
      if (pre.textContent === next) return;
      const atEnd = pre.scrollTop + pre.clientHeight >= pre.scrollHeight - 4;
      pre.textContent = next;
      if (atEnd) pre.scrollTop = pre.scrollHeight;
      const count = pre.closest(".sd-body")?.querySelector(".sd-count");
      if (count) count.textContent = String(lines.length);
    });
    root.querySelectorAll("[data-sd-ago]").forEach((node) => setText(node, agoWords(Number(node.dataset.sdAgo))));
    root.querySelectorAll("[data-sd-since]").forEach((node) => setText(node, `čeká ${fmtSeconds(Date.now() / 1000 - Number(node.dataset.sdSince))}`));
  },

  _bindSending() {
    const root = this.shadowRoot;
    const redraw = () => { this._render(); this._paint(); };
    const resetFilters = () => {
      this._queueSearch = "";
      this._queueStatusFilter = "all";
      this._queueDeviceFilter = "all";
      this._queueTransportFilter = "all";
      this._queueOperationFilter = "all";
    };
    root.querySelectorAll("[data-sd-filter]").forEach((button) => button.addEventListener("click", () => {
      this._queueStatusFilter = button.dataset.sdFilter;
      this._queueOpenMenu = "";
      redraw();
    }));
    root.querySelectorAll("[data-sd-clear]").forEach((button) => button.addEventListener("click", (event) => {
      event.stopPropagation();
      resetFilters();
      this._queueOpenMenu = "";
      redraw();
    }));
    // The menu stays open while a field in it is changed; a click inside it must
    // not reach the "click outside closes" listener.
    root.querySelectorAll(".sd-pop").forEach((pop) => pop.addEventListener("click", (event) => event.stopPropagation()));
    const properties = { device: "_queueDeviceFilter", transport: "_queueTransportFilter", operation: "_queueOperationFilter", limit: "_queueLimit" };
    root.querySelectorAll("[data-sd-select]").forEach((select) => select.addEventListener("change", () => {
      const key = select.dataset.sdSelect;
      this[properties[key]] = key === "limit" ? Number(select.value) : select.value;
      redraw();
    }));
    root.querySelectorAll("[data-sd-open-display]").forEach((select) => select.addEventListener("change", () => {
      if (!select.value) return;
      this._queueOpenMenu = "";
      this._openDisplaySettings(select.value);
    }));
    ["exportQueueLog", "clearQueueHistory"].forEach((id) => root.querySelector(`#${id}`)?.addEventListener("click", () => {
      this._queueOpenMenu = "";
      window.setTimeout(redraw, 0);
    }));
    root.querySelectorAll("[data-sd-cancel-all]").forEach((button) => button.addEventListener("click", async () => {
      const waiting = (this._queue?.jobs || []).filter((job) => job.status === "queued");
      if (!waiting.length || !window.confirm(`Zrušit všechna čekající odeslání (${waiting.length})? Probíhající se nepřeruší.`)) return;
      for (const job of waiting) {
        try { await this._hass.callWS({ type: "dratek_eink/queue/cancel", job_id: job.id }); } catch (_err) { /* already started */ }
      }
      await this._loadQueue(true);
    }));
    root.querySelectorAll("[data-sd-open-auto]").forEach((button) => button.addEventListener("click", async () => {
      const address = button.dataset.sdOpenAuto;
      this._activeTab = "automations";
      redraw();
      if (!this._automations) await this._loadAutomations?.(false);
      redraw();
      const card = [...this.shadowRoot.querySelectorAll("[data-automation-card]")].find((el) => upper(el.dataset.automationCard) === upper(address));
      if (card) card.scrollIntoView({ block: "center" });
    }));
    root.querySelectorAll("[data-sd-copy-log]").forEach((button) => button.addEventListener("click", async () => {
      const job = (this._queue?.jobs || []).find((item) => String(item.id) === button.dataset.sdCopyLog);
      const text = (job?.log || []).join("\n");
      try { await navigator.clipboard.writeText(text); } catch (_err) { /* clipboard may be blocked */ }
    }));
  },

  _sdStyle() {
    return `<style>${SENDING_CSS}</style>`;
  },
};

const SENDING_CSS = `
.sd-page{display:grid;gap:var(--s4);align-content:start;min-width:0}
.sd-page>*{min-width:0}
.sd-page .sub-nav{margin:0}
.sd-banner{display:flex;align-items:center;gap:var(--s2);padding:var(--s3) var(--s4);border-radius:var(--r-m);background:var(--bad-soft);color:var(--bad);font-size:var(--fs-m);font-weight:700}
.sd-status{display:flex;align-items:center;justify-content:space-between;gap:var(--s4);min-height:48px}
.sd-status-main{display:flex;align-items:center;gap:var(--s3);min-width:0}
.sd-status-icon{display:grid;place-items:center;flex:none;width:40px;height:40px;border-radius:50%;background:var(--surface-2);color:var(--text-2)}
.sd-status-icon.is-teal{background:var(--primary-soft);color:var(--primary-ink)}
.sd-status-icon.is-ok{background:var(--ok-soft);color:var(--ok)}
.sd-status-icon.is-warn{background:var(--warn-soft);color:var(--warn)}
.sd-status-text{font-size:var(--fs-xl);line-height:1.3;font-weight:700;overflow-wrap:anywhere}
.sd-ghost,.sd-more-btn{display:inline-flex;align-items:center;gap:var(--s2);flex:none;height:40px;min-height:40px;padding:0 var(--s3);border:0;border-radius:var(--r-pill);background:none;color:var(--text-2);font-size:var(--fs-m);font-weight:700;box-shadow:none;cursor:pointer}
.sd-ghost ha-icon,.sd-more-btn ha-icon{--mdc-icon-size:20px}
.sd-ghost:hover,.sd-more-btn:hover,.sd-more-btn.is-open{background:var(--primary-soft);color:var(--primary-ink)}
.sd-more-btn.has-filter{color:var(--primary-ink)}
.sd-more-btn.has-filter::after{content:"";width:8px;height:8px;border-radius:50%;background:var(--primary)}
.sd-tabbar{position:relative;display:flex;align-items:center;justify-content:space-between;gap:var(--s3);border-bottom:1px solid var(--line)}
.sd-tabs{display:flex;gap:var(--s4);min-width:0}
.sd-tab{display:inline-flex;align-items:center;gap:6px;height:44px;min-height:44px;min-width:40px;justify-content:center;padding:0 4px;margin-bottom:-1px;border:0;border-bottom:3px solid transparent;border-radius:0;background:none;color:var(--text-2);font-size:var(--fs-m);font-weight:700;box-shadow:none;cursor:pointer;white-space:nowrap}
.sd-tab b{padding:0 8px;border-radius:var(--r-pill);background:var(--surface-2);color:var(--text-2);font-size:var(--fs-xs);line-height:20px}
.sd-tab:hover{color:var(--primary-ink)}
.sd-tab.on{color:var(--text);border-bottom-color:var(--primary)}
.sd-tab.is-bad b{background:var(--bad-soft);color:var(--bad)}
.sd-more{position:static}
.sd-pop{position:absolute;z-index:var(--dratek-z-menu,200);right:0;top:calc(100% + var(--s2));display:grid;gap:var(--s3);width:min(420px,100%);padding:var(--s4);background:var(--surface);border:1px solid var(--line);border-radius:var(--r-m);box-shadow:0 14px 34px rgba(0,0,0,.28)}
.sd-pop[hidden]{display:none}
.sd-search{display:flex;align-items:center;gap:var(--s2);height:44px;padding:0 var(--s3);border:1px solid var(--line);border-radius:var(--r-s);background:var(--surface-2);color:var(--text-2)}
.sd-search:focus-within{border-color:var(--primary)}
.sd-search input{flex:1;min-width:0;height:100%;border:0;outline:0;background:none;color:var(--text);font:inherit;font-size:var(--fs-m);padding:0;box-shadow:none}
.sd-fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--s3)}
.sd-field{display:grid;gap:var(--s1);min-width:0}
.sd-field>span{font-size:var(--fs-xs);font-weight:700;color:var(--text-2)}
.sd-field select{width:100%;min-width:0;height:44px;padding:0 var(--s3);border:1px solid var(--line);border-radius:var(--r-s);background:var(--surface);color:var(--text);font:inherit;font-size:var(--fs-m);box-shadow:none}
.sd-pop-actions{display:flex;flex-wrap:wrap;gap:var(--s2);padding-top:var(--s3);border-top:1px solid var(--line)}
.studio-btn.is-danger{color:var(--bad)}
.studio-btn.is-danger:hover{border-color:var(--bad);color:var(--bad)}
.sd-foot{color:var(--text-2);font-size:var(--fs-xs)}
.sd-active-note{display:flex;align-items:center;gap:var(--s2);margin:0;color:var(--text-2);font-size:var(--fs-s)}
.sd-active-note ha-icon{--mdc-icon-size:18px;flex:none}
.sd-link{min-height:40px;padding:0 var(--s2);border:0;background:none;color:var(--primary-ink);font-size:var(--fs-s);font-weight:700;box-shadow:none;cursor:pointer}
.sd-link:hover{text-decoration:underline}
.sd-sections{display:grid;gap:var(--s5)}
.sd-section{display:grid;gap:var(--s3);min-width:0}
.sd-section-head{display:flex;align-items:center;gap:var(--s2);min-height:40px}
.sd-section-head h2{margin:0;font-size:var(--fs-m);line-height:1.3;font-weight:700;text-transform:none;letter-spacing:0;color:var(--text-2)}
.sd-section-count{font-size:var(--fs-s);font-weight:700;color:var(--text-2);opacity:.8}
.sd-section-head .sd-link{margin-left:auto}
.sd-cards{display:grid;gap:var(--s3)}
.sd-card,.sd-group{background:var(--surface);border:1px solid var(--line);border-radius:var(--r-m);box-shadow:var(--shadow-1);min-width:0}
.sd-card{overflow:hidden}
.sd-card.is-writing{border-color:var(--primary);box-shadow:0 0 0 2px var(--primary-soft),var(--shadow-1)}
.sd-group{overflow:hidden}
.sd-row+.sd-row{border-top:1px solid var(--line)}
.sd-item>summary{list-style:none;cursor:pointer}
.sd-item>summary::-webkit-details-marker{display:none}
.sd-item>summary:focus-visible{outline:3px solid var(--focus);outline-offset:-3px;border-radius:var(--r-m)}
.sd-sum{display:grid;grid-template-columns:auto minmax(0,1fr) auto auto;grid-template-areas:"lead main act chev";align-items:center;gap:var(--s3) var(--s4);padding:var(--s3) var(--s4);min-height:64px}
.sd-row .sd-sum:hover{background:var(--surface-2)}
.sd-card .sd-sum{align-items:start;padding:var(--s4);grid-template-columns:auto minmax(0,1fr) auto;grid-template-areas:"lead main chev"}
.sd-sum>:first-child{grid-area:lead}
.sd-main{grid-area:main;display:grid;gap:2px;min-width:0}
.sd-act{grid-area:act}
.sd-chev{grid-area:chev;color:var(--text-2);transition:transform .15s}
.sd-item[open] .sd-chev{transform:rotate(180deg)}
.sd-name{font-size:var(--fs-m);font-weight:700;line-height:1.35;overflow-wrap:anywhere}
.sd-card .sd-name{font-size:var(--fs-l)}
.sd-sub{display:block;font-size:var(--fs-s);line-height:1.6;color:var(--text-2)}
.sd-sub>.sd-tag{margin-left:var(--s2);white-space:nowrap}
.sd-sub>.sd-nw,.sd-sub>[data-sd-ago],.sd-sub>[data-sd-since]{white-space:nowrap}
.sd-tag{padding:0 8px;border-radius:var(--r-pill);background:var(--warn-soft);color:var(--warn);font-size:var(--fs-xs);font-weight:700;line-height:20px}
.sd-line{font-size:var(--fs-s);color:var(--text-2)}
.sd-line.is-bad{color:var(--bad);font-weight:600}
.sd-state{display:grid;place-items:center;flex:none;width:36px;height:36px;border-radius:50%;background:var(--surface-2);color:var(--text-2);font-size:var(--fs-s)}
.sd-state ha-icon{--mdc-icon-size:20px}
.sd-state.is-ok{background:var(--ok-soft);color:var(--ok)}
.sd-state.is-bad{background:var(--bad-soft);color:var(--bad)}
.sd-state.is-warn{background:var(--warn-soft);color:var(--warn)}
.sd-row.is-failed .sd-sum{box-shadow:inset 3px 0 0 var(--bad)}
.sd-thumb{display:grid;place-items:center;width:88px;padding:var(--s2);border-radius:var(--r-s);background:var(--bezel)}
.sd-thumb .device-preview-fit{max-width:100%}
.sd-small{height:40px;min-height:40px;padding:0 var(--s3);font-size:var(--fs-s);white-space:nowrap}
.sd-progress{display:grid;gap:var(--s2);margin-top:var(--s2)}
.sd-bar{position:relative;height:10px;border-radius:var(--r-pill);background:var(--line);overflow:hidden}
.sd-bar i{display:block;height:100%;border-radius:var(--r-pill);background:var(--primary);transition:width 1s linear}
.sd-bar.is-exact i{will-change:width}
.sd-bar.is-estimate i{background:repeating-linear-gradient(135deg,var(--primary) 0 8px,var(--primary-hover) 8px 16px);background-size:23px 23px;animation:sd-stripes 1s linear infinite;opacity:.8}
@keyframes sd-stripes{to{background-position:23px 0}}
@media (prefers-reduced-motion:reduce){.sd-bar.is-estimate i{animation:none}.sd-chev{transition:none}}
.sd-pmeta{display:flex;flex-wrap:wrap;justify-content:space-between;gap:var(--s1) var(--s3);font-size:var(--fs-s);color:var(--text-2)}
.sd-phase b{color:var(--text);font-weight:700}
.sd-phase span::before{content:"·";margin:0 var(--s2)}
.sd-body{display:grid;gap:var(--s4);padding:var(--s4);border-top:1px solid var(--line);background:var(--surface-2)}
.sd-hint{margin:0;font-size:var(--fs-s);color:var(--text-2)}
.sd-body h4{margin:0 0 var(--s2);font-size:var(--fs-xs);font-weight:700;color:var(--text-2);text-transform:uppercase;letter-spacing:.05em}
.sd-cols{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.4fr);gap:var(--s5)}
.sd-timeline{list-style:none;margin:0;padding:0;display:grid;gap:0}
.sd-timeline li{position:relative;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:var(--s1) var(--s3);padding:0 0 var(--s3) 24px;font-size:var(--fs-s)}
.sd-timeline li::before{content:"";position:absolute;left:5px;top:16px;bottom:-2px;width:2px;background:var(--line)}
.sd-timeline li:last-child::before{display:none}
.sd-timeline li i{position:absolute;left:0;top:4px;width:12px;height:12px;border-radius:50%;background:var(--primary);border:2px solid var(--surface-2);box-shadow:0 0 0 1px var(--primary)}
.sd-timeline li.is-todo i{background:var(--surface-2);box-shadow:0 0 0 1px var(--line)}
.sd-timeline li.is-now i{background:var(--surface-2);box-shadow:0 0 0 2px var(--primary)}
.sd-timeline li.is-ok i{background:var(--ok);box-shadow:0 0 0 1px var(--ok)}
.sd-timeline li.is-bad i{background:var(--bad);box-shadow:0 0 0 1px var(--bad)}
.sd-timeline li.is-todo span{color:var(--text-2)}
.sd-timeline small{color:var(--text-2);font-size:var(--fs-xs);text-align:right}
.sd-facts{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--s3) var(--s4);margin:0}
.sd-facts div{min-width:0}
.sd-facts dt{font-size:var(--fs-xs);color:var(--text-2)}
.sd-facts dd{margin:0;font-size:var(--fs-s);font-weight:600;overflow-wrap:anywhere}
.sd-error{display:grid;gap:var(--s1);padding:var(--s3);border-radius:var(--r-s);background:var(--bad-soft);color:var(--bad);font-size:var(--fs-s)}
.sd-error code{white-space:pre-wrap;overflow-wrap:anywhere;font-size:var(--fs-s);background:none;padding:0;color:inherit}
.sd-log-head{display:flex;align-items:center;justify-content:space-between;gap:var(--s3);margin-bottom:var(--s2)}
.sd-log-head h4{margin:0}
.sd-count{margin-left:var(--s1);padding:1px 8px;border-radius:var(--r-pill);background:var(--surface);font-size:var(--fs-xs);letter-spacing:0}
.sd-log{margin:0;max-height:220px;min-height:64px;overflow:auto;padding:var(--s3);border-radius:var(--r-s);background:var(--bezel);color:var(--text);border:1px solid var(--line);font-size:var(--fs-xs);line-height:1.5;white-space:pre-wrap;overflow-wrap:anywhere}
.sd-links{display:flex;flex-wrap:wrap;gap:var(--s2)}
.sd-empty{display:grid;justify-items:center;gap:var(--s2);padding:var(--s6) var(--s5);background:var(--surface);border:1px solid var(--line);border-radius:var(--r-m);box-shadow:var(--shadow-1);text-align:center}
.sd-empty-icon{display:grid;place-items:center;width:56px;height:56px;border-radius:50%;background:var(--primary-soft);color:var(--primary-ink)}
.sd-empty-icon ha-icon{--mdc-icon-size:28px}
.sd-empty h2{margin:var(--s2) 0 0;color:var(--text);font-size:var(--fs-xl);line-height:1.3;font-weight:700;text-transform:none;letter-spacing:0}
.sd-empty p{margin:0;max-width:46ch;color:var(--text-2);font-size:var(--fs-m);font-weight:400}
.sd-empty .studio-btn{margin-top:var(--s3)}
:host([data-w~="m1000"]) .sd-cols{grid-template-columns:minmax(0,1fr)}
:host([data-w~="m760"]) .sd-thumb{width:72px}
:host([data-w~="m620"]) .sd-thumb{width:56px}
:host([data-w~="m620"]) .sd-status-text{font-size:var(--fs-l)}
:host([data-w~="m620"]) .sd-status-icon{width:36px;height:36px}
:host([data-w~="m620"]) .sd-tabs{gap:var(--s2)}
:host([data-w~="m620"]) .sd-more-btn span{display:none}
:host([data-w~="m620"]) .sd-more-btn{min-width:40px;justify-content:center;padding:0 var(--s2)}
:host([data-w~="m620"]) .sd-fields,:host([data-w~="m620"]) .sd-facts{grid-template-columns:minmax(0,1fr)}
:host([data-w~="m620"]) .sd-row .sd-sum{grid-template-columns:auto minmax(0,1fr) auto;grid-template-areas:"lead main chev" ". act act"}
:host([data-w~="m620"]) .sd-act .studio-btn{width:100%}
:host([data-w~="m620"]) .sd-row.is-queued .sd-sum{grid-template-columns:auto minmax(0,1fr) auto auto;grid-template-areas:"lead main act chev"}
:host([data-w~="m620"]) .sd-row.is-queued .sd-act .studio-btn{width:40px;padding:0}
:host([data-w~="m620"]) .sd-row.is-queued .sd-act .studio-btn span{display:none}
:host([data-w~="m620"]) .sd-row .sd-sum{gap:var(--s3)}
`;

registerRedesignStrings({
  "Odesílání": "Sending",
  "Fronta": "Queue",
  "Co se posílá na displeje a jak to dopadlo.": "What is being sent to the displays and how it went.",
  "Vše": "All",
  "Probíhá/čeká": "Active",
  "Selhalo": "Failed",
  "Filtr podle stavu": "Filter by status",
  "Nic se neodesílá": "Nothing is being sent",
  "Automatické aktualizace jsou vypnuté": "Automatic updates are off",
  "Nic se neodesílá – všechny displeje jsou aktuální": "Nothing is being sent – all displays are up to date",
  "Obnovit": "Refresh",
  "Zrušit hledání i filtry a načíst frontu znovu": "Clear search and filters and reload the queue",
  "Více": "More",
  "Hledání, filtry, protokol a vyčištění historie": "Search, filters, log and clearing the history",
  "Hledat displej, trasu nebo chybu...": "Search display, route or error...",
  "Hledat v odesílání": "Search sending",
  "Displej": "Display",
  "Trasa": "Route",
  "Operace": "Operation",
  "Počet": "Count",
  "Všechny displeje": "All displays",
  "Všechny trasy": "All routes",
  "Všechny operace": "All operations",
  "20 záznamů": "20 records",
  "50 záznamů": "50 records",
  "100 záznamů": "100 records",
  "Bez omezení": "No limit",
  "Nastavení displeje": "Display settings",
  "Otevřít nastavení displeje": "Open display settings",
  "Vybrat displej…": "Choose a display…",
  "Vybrat displej": "Choose a display",
  "Zrušit filtry": "Clear filters",
  "Stáhnout protokol": "Download log",
  "Vyčistit historii": "Clear history",
  "Seznam je zúžený hledáním nebo filtrem.": "The list is narrowed by a search or filter.",
  "Právě se odesílá": "Being sent now",
  "Čeká na odeslání": "Waiting to be sent",
  "Poslední odeslání": "Latest sends",
  "Zrušit všechna čekající": "Cancel all waiting",
  "Zrušit": "Cancel",
  "Zrušit tento zápis": "Cancel this write",
  "Zrušit čekající nahrání": "Cancel the waiting upload",
  "Čeká na displej": "Waiting for the display",
  "Hotovo": "Done",
  "Přeskočeno": "Skipped",
  "Zrušeno": "Cancelled",
  "Zkusit znovu": "Try again",
  "Otevře detail displeje, kde ho můžete poslat znovu": "Opens the display detail where you can send again",
  "Detail displeje": "Display detail",
  "Otevřít detail displeje": "Open display detail",
  "Automatické aktualizace displeje": "Automatic updates of the display",
  "Zobrazit automatické aktualizace tohoto displeje": "Show this display's automatic updates",
  "Nepotvrzeno displejem": "Not confirmed by display",
  "Předchozí zápis do tohoto displeje selhal, fronta ho zkouší znovu.": "The previous write to this display failed; the queue is trying again.",
  "Displej nepotvrdil, že obraz přijal a překreslil se. Přenos doběhl, ale potvrzovací paket 05 08 nedorazil – obvykle na místním Bluetooth, kde se čeká jen krátce.": "The display did not confirm that it received the image and redrew. The transfer finished but the confirmation packet 05 08 did not arrive – usually on local Bluetooth, where the wait is short.",
  "začne za chvíli": "starts in a moment",
  "orientační odhad": "approximate estimate",
  "Příprava": "Preparing",
  "Spojení": "Connecting",
  "Přenos dat": "Transferring data",
  "Dokončení": "Finishing",
  "Průběh odesílání": "Sending progress",
  [SD_ESTIMATE_HINT]: "Exact progress (block N of M) is not available yet; the bar is an estimate based on the steps in the log.",
  "Probíhající přenos nejde bezpečně přerušit.": "A transfer in progress cannot be interrupted safely.",
  "Zápis byl zrušen dřív, než se dokončil.": "The write was cancelled before it finished.",
  "Časová osa": "Timeline",
  "Trasa a údaje": "Route and data",
  "Záznam (log)": "Log",
  "Kopírovat": "Copy",
  "Chyba": "Error",
  "Záznam je prázdný.": "The log is empty.",
  "Zařazeno do fronty": "Added to the queue",
  "Čekání na uvolnění trasy": "Waiting for the route to free up",
  "Čeká, až se displej ozve": "Waiting for the display to answer",
  "Začátek odesílání": "Sending started",
  "právě teď": "right now",
  "podle záznamu": "per the log",
  "Hotovo, displej nepotvrdil příjem": "Done, the display did not confirm receipt",
  "Operace": "Operation",
  "Pokus": "Attempt",
  "Trvání": "Duration",
  "Velikost dat": "Data size",
  "není v záznamu": "not in the log",
  "Potvrzení displejem": "Confirmed by display",
  "nepotvrzeno": "not confirmed",
  "potvrzeno": "confirmed",
  "Číslo úlohy": "Job number",
  "Návrh": "Design",
  "Částečný zápis": "Partial write",
  "Text": "Text",
  "HA služba": "HA service",
  "Změna entity": "Entity change",
  "Zatím se nic neodeslalo": "Nothing has been sent yet",
  "Jakmile pošlete obsah na displej, objeví se tu záznam s průběhem a logem.": "Once you send content to a display, a record with progress and log appears here.",
  "Nic neodpovídá hledání a filtrům": "Nothing matches the search and filters",
  "Zkuste hledání změnit, nebo filtry zrušte.": "Try a different search, or clear the filters.",
  "Nic nselhalo": "Nothing has failed",
  "Všechna poslední odeslání proběhla v pořádku.": "All the latest sends went fine.",
  "Právě se nic neodesílá": "Nothing is being sent right now",
  "Všechny displeje jsou aktuální. Nová odeslání se objeví tady.": "All displays are up to date. New sends will appear here.",
  "Fronta odesílání a protokol": "Sending queue and log",
  "Technický záznam všech odeslání ke stažení pro podporu.": "Technical record of all sends, downloadable for support.",
}, [
  [/^Odesílá se na (\d+) (?:displej|displeje|displejů)(?: · (\d+)(?: jich)? (?:čeká|čekají))?$/, (_m, n, w) => `Sending to ${n} display${n === "1" ? "" : "s"}${w ? ` · ${w} waiting` : ""}`],
  [/^Ve frontě: (\d+) odeslání$/, (_m, n) => `${n} ${n === "1" ? "send" : "sends"} in the queue`],
  [/^Nic se neodesílá · za 24 h selhalo: (\d+)$/, (_m, n) => `Nothing is being sent · failed in the last 24 h: ${n}`],
  [/^Automaticky se aktualizuje (\d+) z (\d+) displejů$/, (_m, a, b) => `Automatically updating ${a} of ${b} displays`],
  [/^Pořadí (\d+)$/, (_m, n) => `Position ${n}`],
  [/^začne za ~(.+)$/, (_m, t) => `starts in ~${t}`],
  [/^čeká (.+)$/, (_m, t) => `waiting ${t}`],
  [/^(\d+)\. pokus$/, (_m, n) => `attempt ${n}`],
  [/^(.+) · obvykle ~(.+)$/, (_m, a, b) => `${a} · usually ~${b}`],
  [/^(.+) a stále běží$/, (_m, t) => `${t} and still running`],
  [/^(\d+) z (\d+)$/, (_m, a, b) => `${a} of ${b}`],
  [/^(\d+), zbývá opakování: (\d+)$/, (_m, a, b) => `${a}, retries left: ${b}`],
  [/^(\d+(?:[  ]\d+)*) B(?:, (\d+) bloků)?$/, (_m, a, b) => `${a} B${b ? `, ${b} blocks` : ""}`],
  [/^blok (\d+) z (\d+)(?: · (\d+)\s%)?$/, (_m, a, b, c) => `block ${a} of ${b}${c ? ` · ${c}\u00a0%` : ""}`],
  [/^(.+) · zbývá ~(.+)$/, (_m, a, b) => `${a} · ~${b} left`],
  [/^(Příprava|Spojení|Přenos dat|Dokončení) · (.+)$/, (_m, name, rest) => `${{ "Příprava": "Preparing", "Spojení": "Connecting", "Přenos dat": "Transferring data", "Dokončení": "Finishing" }[name]} · ${/^blok (\d+) z (\d+)( · \d+\s%)?$/.test(rest) ? rest.replace(/^blok (\d+) z (\d+)/, "block $1 of $2") : rest === "orientační odhad" ? "approximate estimate" : rest}`],
  [/^(\d+) (?:záznam|záznamy|záznamů) v paměti · (?:backend v(.+)|starší backend)$/, (_m, n, v) => `${n} ${n === "1" ? "record" : "records"} in memory · ${v ? `backend v${v}` : "older backend"}`],
  [/^Zrušit všechna čekající odeslání \((\d+)\)\? Probíhající se nepřeruší\.$/, (_m, n) => `Cancel all waiting sends (${n})? Sends in progress will not be interrupted.`],
]);
