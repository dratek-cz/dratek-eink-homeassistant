// Pokročilé > „Nástroje pro vývojáře“: akce, které mění víc displejů najednou.
//
// Nic tu nemá vlastní cestu k displeji: zámky, automatiky, fronta i odeslání obrázku jdou přes
// stejné příkazy jako zbytek panelu. Každá změna má potvrzení s počtem dotčených displejů a
// seznamem, co se s kterým stane, a po dokončení výsledek po displejích. Dialog je stejný jako
// u „Odeslat šablonu Drátek“ (panel-dratek-send.mixin.js, kind "tool"), takže naráz může běžet
// jen jedna hromadná akce.

import { dkText, dkDisplays } from "./panel-i18n-lock.js?v=lock-1";
import { registerRedesignStrings } from "./panel-i18n-redesign.js?v=redesign-22-cp1";
import { MAX_PER_REQUEST } from "./panel-dratek-send.mixin.js?v=lock-1";

// Kolikrát smí fronta nepovedený zápis zařadit znovu na konec (strop hlídá backend).
const RETRY_BUDGET = 3;
const FOLLOW_INTERVAL_MS = 2000;

// Popisky v rozcestníku Pokročilé překládá společný DOM překlad panelu.
registerRedesignStrings({
  "Nástroje pro vývojáře": "Developer tools",
  "Hromadné akce": "Bulk actions",
  "Zámky, vyčištění, odeslání a automatiky pro všechny displeje": "Locks, clearing, sending and automations for every display",
  "Akce, které mění víc displejů najednou. Před každou změnou se ukáže potvrzení.": "Actions that change several displays at once. Every change is confirmed first.",
});

const EN = {
  "Tyto akce mění víc displejů najednou. Každá změna se nejdřív potvrdí a po dokončení uvidíte výsledek po displejích.": "These actions change several displays at once. Every change is confirmed first and you then see the result display by display.",
  "Obnovit údaje": "Refresh data",
  "Displeje": "Displays",
  "Zamčené": "Locked",
  "Automatiky": "Automations",
  "Čekající úlohy": "Waiting jobs",
  "Obsah displejů": "Display content",
  "Automatiky a fronta": "Automations and queue",
  "Diagnostika": "Diagnostics",
  "Vyhledat displeje": "Search for displays",
  "Znovu prohledá okolí přes Bluetooth a gatewaye. Nic nemění.": "Scans again over Bluetooth and the gateways. Changes nothing.",
  "Vyhledat": "Search",
  "Zamknout všechny displeje": "Lock all displays",
  "Hromadné odeslání je pak přeskočí. Automatické aktualizace běží dál.": "Bulk sends then skip them. Automatic updates keep running.",
  "Zamknout vše": "Lock all",
  "Odemknout všechny displeje": "Unlock all displays",
  "Zruší všechny zámky obsahu, i u displejů, které teď nejsou v dosahu.": "Removes every content lock, also on displays that are not in range now.",
  "Odemknout vše": "Unlock all",
  "Odeslat šablonu Drátek na všechny": "Send the Drátek template to all",
  "Otevře výběr variant s předvybranými displeji. Zamčené jen po výslovném zapnutí.": "Opens the variant picker with the displays preselected. Locked ones only when you turn that on.",
  "Vybrat a odeslat…": "Choose and send…",
  "Znovu odeslat poslední obsah": "Send the last content again",
  "Zapíše na displeje znovu poslední úspěšně zapsaný obraz. Automatiky zůstanou.": "Writes the last successfully written image to the displays again. Automations stay.",
  "Odeslat znovu…": "Send again…",
  "Vyčistit všechny displeje": "Clear all displays",
  "Zapíše na displeje bílou obrazovku. Dosavadní obsah z nich zmizí.": "Writes a white screen to the displays. Their current content disappears.",
  "Vyčistit…": "Clear…",
  "Zrušit všechny automatické aktualizace": "Cancel all automatic updates",
  "Smaže nastavení automatik. Displeje si ponechají to, co právě ukazují.": "Deletes the automation settings. The displays keep what they show now.",
  "Zrušit automatiky…": "Cancel automations…",
  "Zrušit čekající úlohy ve frontě": "Cancel waiting queue jobs",
  "Zruší zápisy, které ještě nezačaly. Probíhající zápis se nepřerušuje.": "Cancels writes that have not started. A running write is not interrupted.",
  "Zrušit čekající…": "Cancel waiting…",
  "Vymazat historii fronty": "Clear the queue history",
  "Odstraní dokončené a neúspěšné záznamy. Displejů se nedotkne.": "Removes finished and failed records. Does not touch the displays.",
  "Vymazat…": "Clear…",
  "Stáhnout diagnostiku": "Download diagnostics",
  "Soubor s přehledem displejů, gatewayí, zámků, automatik a fronty.": "A file with displays, gateways, locks, automations and the queue.",
  "Stáhnout": "Download",
  "Stáhnout záznam fronty": "Download the queue log",
  "Textový soubor se všemi úlohami fronty a jejich protokolem.": "A text file with every queue job and its log.",
  "Vyžaduje restart Home Assistantu (zámky displejů).": "Needs a Home Assistant restart (display locks).",
  "Žádné displeje nejsou známé.": "No display is known.",
  "Všechny známé displeje už jsou zamčené.": "Every known display is locked already.",
  "Žádný displej není zamčený.": "No display is locked.",
  "Žádná automatika není nastavená.": "No automation is set up.",
  "Ve frontě nic nečeká.": "Nothing is waiting in the queue.",
  "Historie fronty je prázdná.": "The queue history is empty.",
  "Probíhá hromadná akce: {title}": "A bulk action is running: {title}",
  "Zobrazit průběh": "Show progress",
  "Diagnostika je stažená.": "Diagnostics downloaded.",
  "Načítám aktuální stav…": "Loading the current state…",
  "Nepodařilo se načíst aktuální stav: {error}": "The current state could not be loaded: {error}",
  "Zkontrolujte, čeho se akce dotkne.": "Check what the action is going to touch.",
  "Akce probíhá. Okno můžete zavřít, poběží dál.": "The action is running. You can close this window, it carries on.",
  "Hotovo. Výsledek po displejích je níže.": "Done. The result for each display is below.",
  "Zrušit": "Cancel",
  "Zavřít": "Close",
  "Hotovo": "Done",
  "Fronta zápisu": "Write queue",
  "Zavřít, pokračuje na pozadí": "Close, it continues in the background",
  "Co se stane": "What happens",
  "Dotčeno: {n}": "Affected: {n}",
  "Přeskočí se: {n}": "Skipped: {n}",
  "Dotčené záznamy: {n}": "Affected records: {n}",
  "Není co udělat.": "There is nothing to do.",
  "Zamkne se obsah {n}.": "The content of {n} gets locked.",
  "Hromadné odeslání je pak přeskočí a ruční odeslání se nejdřív zeptá. Automatické aktualizace běží dál.": "Bulk sends then skip them and a manual send asks first. Automatic updates keep running.",
  "Odemkne se {n}.": "{n} get unlocked.",
  "Jejich obsah pak půjde přepsat bez dalšího dotazu, i hromadným odesláním.": "Their content can then be overwritten without asking, also by a bulk send.",
  "Zámky nejde obnovit jedním krokem: které displeje byly zamčené, ukazuje seznam níže.": "The locks cannot be restored in one step: the list below shows which displays were locked.",
  "Na {n} se zapíše bílá obrazovka.": "A white screen is written to {n}.",
  "Dosavadní obsah z displejů zmizí. Tuto akci nelze vzít zpět.": "The current content disappears from the displays. This cannot be undone.",
  "Jejich čekající úlohy ve frontě se zruší.": "Their waiting queue jobs are cancelled.",
  "Automatické aktualizace vybraných displejů se zruší ({n}).": "Automatic updates of these displays are cancelled ({n}).",
  "POZOR: automatika zůstane u {n} a bílou obrazovku brzy znovu přepíše.": "WARNING: {n} keep their automation, which soon overwrites the white screen.",
  "Vybrané displeje nemají žádnou automatiku.": "These displays have no automation.",
  "Automatické aktualizace vybraných displejů se zruší ({n}): běžící Home Assistant je ponechat neumí, půjde to po restartu.": "Automatic updates of these displays are cancelled ({n}): the running Home Assistant cannot keep them, it will after a restart.",
  "Má automatiku a běžící Home Assistant by ji tímto zápisem smazal. Půjde po restartu.": "It has an automation and the running Home Assistant would delete it with this write. Works after a restart.",
  "Zamčené displeje po zápisu zůstanou zamčené ({n}).": "Locked displays stay locked after the write ({n}).",
  "Zamčené displeje se přeskočí ({n}).": "Locked displays are skipped ({n}).",
  "Na {n} se znovu zapíše poslední obraz.": "The last image is written again to {n}.",
  "Automatické aktualizace i zámky zůstanou, jak jsou.": "Automatic updates and locks stay as they are.",
  "Smaže se automatika u {n}.": "The automation of {n} gets deleted.",
  "Displeje se pak samy nebudou obnovovat. Nastavení automatik nejde obnovit, je potřeba šablonu odeslat znovu.": "The displays then no longer refresh by themselves. Automation settings cannot be restored; send the template again.",
  "Zruší se čekající úlohy: {n}.": "Waiting jobs to cancel: {n}.",
  "Obsah, který na displej ještě nedorazil, se nezapíše.": "Content that has not reached a display is not written.",
  "Probíhající zápisy doběhnou.": "Writes in progress finish.",
  "Z historie fronty se odstraní dokončené záznamy: {n}.": "Finished records removed from the queue history: {n}.",
  "Čekající a probíhající úlohy zůstanou.": "Waiting and running jobs stay.",
  "Zahrnout i zamčené displeje": "Include locked displays",
  "Zamčených: {n}. Přepíše se jejich obsah a zůstanou zamčené.": "Locked: {n}. Their content is replaced and they stay locked.",
  "Zamčených: {n}. Zapíše se jim znovu poslední obsah a zůstanou zamčené.": "Locked: {n}. Their last content is written again and they stay locked.",
  "Zrušit automatické aktualizace": "Cancel automatic updates",
  "S automatikou: {n}. Bez zrušení by bílou obrazovku brzy přepsala.": "With automation: {n}. Without cancelling, it would soon overwrite the white screen.",
  "Ano, zamknout {n}": "Yes, lock {n}",
  "Ano, odemknout {n}": "Yes, unlock {n}",
  "Ano, vyčistit {n}": "Yes, clear {n}",
  "Ano, odeslat znovu na {n}": "Yes, send again to {n}",
  "Ano, zrušit automatiky ({n})": "Yes, cancel automations ({n})",
  "Ano, zrušit úlohy ({n})": "Yes, cancel jobs ({n})",
  "Ano, vymazat historii": "Yes, clear the history",
  "Už je zamčený.": "Locked already.",
  "Teď není v seznamu displejů.": "Not in the display list right now.",
  "Jen náhled: na 6/7barevný displej zatím nelze zapisovat.": "Preview only: a 6/7-colour display cannot be written yet.",
  "Zamčený.": "Locked.",
  "Zamčený: přepíše se a zůstane zamčený.": "Locked: gets overwritten and stays locked.",
  "Virtuální displej: jen simulace.": "Virtual display: simulation only.",
  "Nehlásí se: zapíše se, až se ozve.": "Not responding: written when it reports in.",
  "Automatika se zruší.": "Its automation is cancelled.",
  "Automatika zůstane a obsah brzy přepíše.": "Its automation stays and soon overwrites the content.",
  "Zatím na něj nebylo nic úspěšně zapsáno.": "Nothing has been written to it successfully yet.",
  "Už má úlohu ve frontě.": "It already has a job in the queue.",
  "Automatika je pozastavená.": "The automation is paused.",
  "Automatika už neexistuje.": "The automation no longer exists.",
  "Právě se zapisuje, nelze bezpečně přerušit.": "Being written now, it cannot be interrupted safely.",
  "Úloha už začala nebo skončila.": "The job has already started or finished.",
  "Displej se mezitím zamkl.": "The display was locked meanwhile.",
  "Neplatná adresa displeje.": "Invalid display address.",
  "Displej už není v seznamu.": "The display is no longer in the list.",
  "Čeká": "Waiting",
  "Provádí se…": "Working…",
  "Bude provedeno": "Will be done",
  "Přeskočeno": "Skipped",
  "Provedeno": "Done",
  "Chyba": "Error",
  "Ve frontě": "Queued",
  "Zapisuje se": "Writing",
  "Zapsáno": "Written",
  "Čeká na další pokus": "Waiting for another try",
  "Nalezen": "Found",
  "Nehlásí se": "Not responding",
  "hotovo {n}": "{n} done",
  "ve frontě {n}": "{n} queued",
  "chyba {n}": "{n} failed",
  "přeskočeno {n}": "{n} skipped",
  "nehlásí se {n}": "{n} not responding",
  "zbývá {n}": "{n} to go",
  "Hledám displeje…": "Searching for displays…",
};

// Akce nástrojů. `danger` = výrazně varovný vzhled potvrzení; `run` = text potvrzovacího tlačítka.
const ACTIONS = {
  scan: { icon: "mdi:radar", title: "Vyhledat displeje", text: "Znovu prohledá okolí přes Bluetooth a gatewaye. Nic nemění.", button: "Vyhledat" },
  lock_all: { icon: "mdi:lock-outline", title: "Zamknout všechny displeje", text: "Hromadné odeslání je pak přeskočí. Automatické aktualizace běží dál.", button: "Zamknout vše", run: "Ano, zamknout {n}", needsLocks: true },
  unlock_all: { icon: "mdi:lock-open-variant-outline", title: "Odemknout všechny displeje", text: "Zruší všechny zámky obsahu, i u displejů, které teď nejsou v dosahu.", button: "Odemknout vše", run: "Ano, odemknout {n}", danger: true, needsLocks: true },
  dratek: { icon: "mdi:broadcast", title: "Odeslat šablonu Drátek na všechny", text: "Otevře výběr variant s předvybranými displeji. Zamčené jen po výslovném zapnutí.", button: "Vybrat a odeslat…" },
  resend: { icon: "mdi:send-circle-outline", title: "Znovu odeslat poslední obsah", text: "Zapíše na displeje znovu poslední úspěšně zapsaný obraz. Automatiky zůstanou.", button: "Odeslat znovu…", run: "Ano, odeslat znovu na {n}", needsLocks: true },
  clear: { icon: "mdi:eraser", title: "Vyčistit všechny displeje", text: "Zapíše na displeje bílou obrazovku. Dosavadní obsah z nich zmizí.", button: "Vyčistit…", run: "Ano, vyčistit {n}", danger: true },
  auto_off: { icon: "mdi:timer-off-outline", title: "Zrušit všechny automatické aktualizace", text: "Smaže nastavení automatik. Displeje si ponechají to, co právě ukazují.", button: "Zrušit automatiky…", run: "Ano, zrušit automatiky ({n})", danger: true, records: true },
  queue_cancel: { icon: "mdi:tray-remove", title: "Zrušit čekající úlohy ve frontě", text: "Zruší zápisy, které ještě nezačaly. Probíhající zápis se nepřerušuje.", button: "Zrušit čekající…", run: "Ano, zrušit úlohy ({n})", records: true },
  queue_clear: { icon: "mdi:broom", title: "Vymazat historii fronty", text: "Odstraní dokončené a neúspěšné záznamy. Displejů se nedotkne.", button: "Vymazat…", run: "Ano, vymazat historii", records: true },
  diag: { icon: "mdi:file-download-outline", title: "Stáhnout diagnostiku", text: "Soubor s přehledem displejů, gatewayí, zámků, automatik a fronty.", button: "Stáhnout" },
  queue_log: { icon: "mdi:text-box-outline", title: "Stáhnout záznam fronty", text: "Textový soubor se všemi úlohami fronty a jejich protokolem.", button: "Stáhnout" },
};

const GROUPS = [
  { id: "displays", title: "Displeje", actions: ["scan", "lock_all", "unlock_all"] },
  { id: "content", title: "Obsah displejů", actions: ["dratek", "resend", "clear"] },
  { id: "automation", title: "Automatiky a fronta", actions: ["auto_off", "queue_cancel", "queue_clear"] },
  { id: "diagnostics", title: "Diagnostika", actions: ["diag", "queue_log"] },
];

const STATES = {
  plan: ["mdi:arrow-right-circle-outline", "Bude provedeno", "is-plan"],
  wait: ["mdi:clock-outline", "Čeká", ""],
  working: ["mdi:loading", "Provádí se…", "is-busy"],
  ok: ["mdi:check-circle-outline", "Provedeno", "is-ok"],
  queued: ["mdi:tray-full", "Ve frontě", "is-busy"],
  writing: ["mdi:loading", "Zapisuje se", "is-busy"],
  retry: ["mdi:autorenew", "Čeká na další pokus", "is-lock"],
  written: ["mdi:check-circle-outline", "Zapsáno", "is-ok"],
  found: ["mdi:check-circle-outline", "Nalezen", "is-ok"],
  offline: ["mdi:wifi-off", "Nehlásí se", "is-lock"],
  failed: ["mdi:alert-circle-outline", "Chyba", "is-bad"],
  skip: ["mdi:debug-step-over", "Přeskočeno", "is-lock"],
};
const PENDING_STATES = new Set(["queued", "writing", "retry"]);
const SUMMARY = [
  [["wait", "working"], "zbývá {n}"],
  [["ok", "written", "found"], "hotovo {n}"],
  [["queued", "writing", "retry"], "ve frontě {n}"],
  [["failed"], "chyba {n}"],
  [["skip"], "přeskočeno {n}"],
  [["offline"], "nehlásí se {n}"],
];

export const devToolsMixin = {
  _dtT(cs, vars) {
    const language = this._uiLanguage?.() || "cs";
    return dkText(language, (language === "en" && EN[cs]) || cs, vars);
  },

  _dtCount(n) {
    return dkDisplays(this._uiLanguage?.() || "cs", n);
  },

  // ---------------------------------------------------------------- the page ---

  _dtOverview() {
    const rows = this._dkRows();
    const locked = Object.keys(this._displayLocks || {});
    const jobs = this._queue?.jobs || [];
    return {
      displays: rows.length,
      unlocked: rows.filter((row) => !row.locked).length,
      locked: this._displayLocksKnown ? locked.length : rows.filter((row) => row.locked).length,
      automations: (this._automations || []).length,
      queued: jobs.filter((job) => job.status === "queued").length,
      done: jobs.filter((job) => !["queued", "writing"].includes(job.status)).length,
    };
  },

  // Why a tool cannot be used right now ("" = it can).
  _dtUnavailable(id, overview) {
    if (ACTIONS[id].needsLocks && this._lockBackendMissing === true) return "Vyžaduje restart Home Assistantu (zámky displejů).";
    if (["lock_all", "dratek", "resend", "clear"].includes(id) && !overview.displays) return "Žádné displeje nejsou známé.";
    if (id === "lock_all" && !overview.unlocked) return "Všechny známé displeje už jsou zamčené.";
    if (id === "unlock_all" && !overview.locked) return "Žádný displej není zamčený.";
    if (id === "auto_off" && !overview.automations) return "Žádná automatika není nastavená.";
    if (id === "queue_cancel" && !overview.queued) return "Ve frontě nic nečeká.";
    if (id === "queue_clear" && !overview.done) return "Historie fronty je prázdná.";
    return "";
  },

  _renderAdvancedTools() {
    const T = (cs, vars) => this._dtT(cs, vars);
    const e = (value) => this._escape(value);
    const overview = this._dtOverview();
    const running = this._dk?.kind === "tool" && this._dk.running ? this._dk : null;
    const stat = (icon, label, value) => `<li><ha-icon icon="${icon}"></ha-icon><span>${e(T(label))}</span><b>${value}</b></li>`;
    const groups = GROUPS.map((group) => `<section class="card adv-section dt-group" aria-labelledby="dt-${group.id}"><h2 id="dt-${group.id}">${e(T(group.title))}</h2>${group.actions.map((id) => {
      const action = ACTIONS[id];
      const why = this._dtUnavailable(id, overview);
      return `<div class="dt-row${action.danger ? " is-danger" : ""}">
        <span class="adv-row-icon"><ha-icon icon="${action.icon}"></ha-icon></span>
        <span class="adv-row-copy"><b id="dtName-${id}">${e(T(action.title))}</b><small>${e(T(action.text))}</small>${why ? `<small class="dt-why" id="dtWhy-${id}"><ha-icon icon="mdi:information-outline"></ha-icon>${e(T(why))}</small>` : ""}</span>
        <button type="button" class="studio-btn dt-btn${action.danger ? " is-danger-soft" : ""}" data-dt-action="${id}" aria-describedby="dtName-${id}${why ? ` dtWhy-${id}` : ""}" ${why ? "disabled" : ""}>${e(T(action.button))}</button>
      </div>`;
    }).join("")}</section>`).join("");
    return `<div class="dt-tools">
      <p class="dt-warning" role="note"><ha-icon icon="mdi:alert-outline"></ha-icon><span>${e(T("Tyto akce mění víc displejů najednou. Každá změna se nejdřív potvrdí a po dokončení uvidíte výsledek po displejích."))}</span></p>
      ${running ? `<p class="dt-running" role="status"><ha-icon icon="mdi:loading" class="spin"></ha-icon><span>${e(T("Probíhá hromadná akce: {title}", { title: T(ACTIONS[running.action].title) }))}</span><button type="button" class="studio-btn" data-dt-show>${e(T("Zobrazit průběh"))}</button></p>` : ""}
      <div class="dt-stats"><ul>${stat("mdi:monitor", "Displeje", overview.displays)}${stat("mdi:lock-outline", "Zamčené", overview.locked)}${stat("mdi:autorenew", "Automatiky", overview.automations)}${stat("mdi:tray-full", "Čekající úlohy", overview.queued)}</ul><button type="button" class="studio-btn" data-dt-refresh><ha-icon icon="mdi:refresh"></ha-icon>${e(T("Obnovit údaje"))}</button></div>
      <p class="dt-note" role="status" aria-live="polite">${e(this._dtNote || "")}</p>
      <div class="dt-groups">${groups}</div>
    </div>`;
  },

  async _dtRefresh() {
    for (const load of [() => this._loadDisplayLocks?.(), () => this._loadAutomations?.(false), () => this._loadQueue?.(false)]) {
      try { await load(); } catch (_error) { /* each loader reports its own failure */ }
    }
    if (this._activeTab === "advanced" && this._advancedView === "tools") { this._render(); this._paint(); }
  },

  _bindDevTools() {
    const root = this.shadowRoot;
    if (!root) return;
    root.querySelectorAll("[data-dt-action]").forEach((button) => button.addEventListener("click", () => this._dtStart(button.dataset.dtAction)));
    root.querySelector("[data-dt-refresh]")?.addEventListener("click", () => this._dtRefresh());
    root.querySelector("[data-dt-show]")?.addEventListener("click", () => {
      if (!this._dk) return;
      this._dk.open = true;
      this._dkMount({ focus: true });
    });
  },

  _dtSetNote(text) {
    this._dtNote = text;
    this._render();
    this._paint();
    window.clearTimeout(this._dtNoteTimer);
    this._dtNoteTimer = window.setTimeout(() => {
      this._dtNote = "";
      this._render();
      this._paint();
    }, 8000);
  },

  // ------------------------------------------------------------ opening a tool ---

  async _dtStart(id) {
    const action = ACTIONS[id];
    if (!action || !this._hass) return;
    if (id === "diag") { await this._dtDownloadDiagnostics(); return; }
    if (id === "queue_log") { await this._exportQueueLog(); return; }
    // One bulk operation at a time: a running one (also a Drátek send) comes back instead.
    if (this._dk?.running) { this._dk.open = true; this._dkMount({ focus: true }); return; }
    if (id === "dratek") {
      this._dkOpen({ mode: "send", preselectAll: true });
      if (this._dk) this._dk.returnFocus = '[data-dt-action="dratek"]';
      return;
    }
    const dk = {
      open: true, kind: "tool", action: id, step: "loading", running: false, scroll: 0,
      options: { includeLocked: false, cancelAuto: true }, items: [], data: null, error: "",
      returnFocus: `[data-dt-action="${id}"]`, opener: "tool",
    };
    this._dk = dk;
    if (id === "scan") { await this._dtRunScan(dk); return; }
    this._dkMount({ focus: true });
    try {
      dk.data = await this._dtLoadData(id);
    } catch (error) {
      dk.error = this._dtT("Nepodařilo se načíst aktuální stav: {error}", { error: String(this._message?.(error) || error) });
    }
    if (this._dk !== dk) return;
    dk.step = "confirm";
    this._dkMount({ focus: true });
  },

  // The confirmation is built from the state of this very moment, not from what the page happened to hold.
  async _dtLoadData(id) {
    const call = (message) => this._hass.callWS(message);
    const [automations, queue] = await Promise.all([
      call({ type: "dratek_eink/automations/list" }),
      call({ type: "dratek_eink/queue/list", include_logs: false }),
    ]);
    try {
      const locks = await call({ type: "dratek_eink/devices/get_locks" });
      this._applyDisplayLocks(locks?.locks);
      this._dkReadFeatures(locks);
    } catch (error) {
      if (!this._dkIsUnknownCommand?.(error)) throw error;
      this._lockBackendMissing = true;
    }
    this._automations = Array.isArray(automations?.automations) ? automations.automations : [];
    this._queue = queue;
    let drafts = null;
    if (id === "resend") drafts = (await call({ type: "dratek_eink/device_drafts/list_light" }))?.drafts || {};
    return { automations: this._automations, jobs: queue?.jobs || [], drafts };
  },

  // -------------------------------------------------------------------- the plan ---

  // What the action would do right now with the chosen options: one item per display (or job).
  _dtPlan(dk, rows = this._dkRows()) {
    const T = (cs, vars) => this._dtT(cs, vars);
    const id = dk.action;
    const options = dk.options;
    const data = dk.data || { automations: [], jobs: [], drafts: null };
    const titleOf = (address) => rows.find((row) => row.address === address)?.title || address;
    const item = (address, title, state, reason = "", notes = [], extra = {}) => ({ key: address, address, title, state, reason, notes, ...extra });
    let items = [];
    const bullets = [];
    const switches = [];
    const count = () => items.filter((entry) => entry.state !== "skip").length;
    const bullet = (icon, text, warn = false) => bullets.push({ icon, text, warn });
    const jobItem = (job, state, reason = "") => {
      const address = this._dlAddress(job.address);
      return item(address, titleOf(address), state, reason, [], { key: String(job.id), jobId: job.id });
    };

    if (id === "lock_all") {
      items = rows.map((row) => (row.locked ? item(row.address, row.title, "skip", T("Už je zamčený.")) : item(row.address, row.title, "plan", "", row.virtual ? [T("Virtuální displej: jen simulace.")] : [])));
      bullet("mdi:lock-outline", T("Zamkne se obsah {n}.", { n: this._dtCount(count()) }));
      bullet("mdi:autorenew", T("Hromadné odeslání je pak přeskočí a ruční odeslání se nejdřív zeptá. Automatické aktualizace běží dál."));
    } else if (id === "unlock_all") {
      items = Object.keys(this._displayLocks || {}).map((address) => item(address, titleOf(address), "plan", "", rows.some((row) => row.address === address) ? [] : [T("Teď není v seznamu displejů.")]))
        .sort((a, b) => a.title.localeCompare(b.title, undefined, { numeric: true }));
      bullet("mdi:lock-open-variant-outline", T("Odemkne se {n}.", { n: this._dtCount(count()) }), true);
      bullet("mdi:alert-outline", T("Jejich obsah pak půjde přepsat bez dalšího dotazu, i hromadným odesláním."), true);
      bullet("mdi:information-outline", T("Zámky nejde obnovit jedním krokem: které displeje byly zamčené, ukazuje seznam níže."));
    } else if (id === "clear" || id === "resend") {
      const lockBackend = this._lockBackendMissing !== true;
      const canKeep = lockBackend && this._dkCanKeepAutomation();
      const automated = new Set((data.automations || []).map((entry) => this._dlAddress(entry.address)));
      const busy = new Set((data.jobs || []).filter((job) => ["queued", "writing"].includes(job.status)).map((job) => this._dlAddress(job.address)));
      items = rows.map((row) => {
        const skip = (reason) => item(row.address, row.title, "skip", reason, [], { locked: row.locked });
        if (row.unsupported) return skip(T("Jen náhled: na 6/7barevný displej zatím nelze zapisovat."));
        if (id === "resend") {
          if (!String(data.drafts?.[row.address]?.preview_image || "").startsWith("data:image/")) return skip(T("Zatím na něj nebylo nic úspěšně zapsáno."));
          if (busy.has(row.address)) return skip(T("Už má úlohu ve frontě."));
          if (!canKeep && automated.has(row.address)) return skip(T("Má automatiku a běžící Home Assistant by ji tímto zápisem smazal. Půjde po restartu."));
        }
        if (row.locked && !options.includeLocked) return skip(T("Zamčený."));
        const notes = [];
        if (row.locked) notes.push(T("Zamčený: přepíše se a zůstane zamčený."));
        if (row.virtual) notes.push(T("Virtuální displej: jen simulace."));
        else if (!row.online) notes.push(T("Nehlásí se: zapíše se, až se ozve."));
        if (id === "clear" && automated.has(row.address)) notes.push(options.cancelAuto || !canKeep ? T("Automatika se zruší.") : T("Automatika zůstane a obsah brzy přepíše."));
        return item(row.address, row.title, "plan", "", notes, { locked: row.locked, automated: automated.has(row.address) });
      });
      const targets = items.filter((entry) => entry.state === "plan");
      const withAuto = targets.filter((entry) => entry.automated).length;
      const lockedIncluded = targets.filter((entry) => entry.locked).length;
      const lockedAll = rows.filter((row) => row.locked && !row.unsupported).length;
      if (id === "clear") {
        bullet("mdi:eraser", T("Na {n} se zapíše bílá obrazovka.", { n: this._dtCount(targets.length) }), true);
        bullet("mdi:alert-outline", T("Dosavadní obsah z displejů zmizí. Tuto akci nelze vzít zpět."), true);
        bullet("mdi:tray-remove", T("Jejich čekající úlohy ve frontě se zruší."));
        if (!canKeep && withAuto) bullet("mdi:timer-off-outline", T("Automatické aktualizace vybraných displejů se zruší ({n}): běžící Home Assistant je ponechat neumí, půjde to po restartu.", { n: withAuto }), true);
        else if (!withAuto) bullet("mdi:autorenew", T("Vybrané displeje nemají žádnou automatiku."));
        else if (options.cancelAuto) bullet("mdi:timer-off-outline", T("Automatické aktualizace vybraných displejů se zruší ({n}).", { n: withAuto }));
        else bullet("mdi:alert", T("POZOR: automatika zůstane u {n} a bílou obrazovku brzy znovu přepíše.", { n: this._dtCount(withAuto) }), true);
      } else {
        bullet("mdi:send", T("Na {n} se znovu zapíše poslední obraz.", { n: this._dtCount(targets.length) }));
        bullet("mdi:autorenew", T("Automatické aktualizace i zámky zůstanou, jak jsou."));
      }
      if (lockedIncluded) bullet("mdi:lock-alert-outline", T("Zamčené displeje po zápisu zůstanou zamčené ({n}).", { n: lockedIncluded }), true);
      else if (lockedAll) bullet("mdi:lock-outline", T("Zamčené displeje se přeskočí ({n}).", { n: lockedAll }));
      if (lockBackend) {
        switches.push({
          key: "includeLocked", label: T("Zahrnout i zamčené displeje"), on: options.includeLocked, disabled: !lockedAll,
          help: !lockedAll ? T("Žádný displej není zamčený.") : id === "clear"
            ? T("Zamčených: {n}. Přepíše se jejich obsah a zůstanou zamčené.", { n: lockedAll })
            : T("Zamčených: {n}. Zapíše se jim znovu poslední obsah a zůstanou zamčené.", { n: lockedAll }),
        });
        if (id === "clear" && canKeep && withAuto) switches.push({ key: "cancelAuto", label: T("Zrušit automatické aktualizace"), on: options.cancelAuto, help: T("S automatikou: {n}. Bez zrušení by bílou obrazovku brzy přepsala.", { n: withAuto }) });
      }
    } else if (id === "auto_off") {
      items = (data.automations || []).map((automation) => {
        const address = this._dlAddress(automation.address);
        return item(address, titleOf(address), "plan", "", automation.enabled === false ? [T("Automatika je pozastavená.")] : []);
      });
      bullet("mdi:timer-off-outline", T("Smaže se automatika u {n}.", { n: this._dtCount(count()) }), true);
      bullet("mdi:alert-outline", T("Displeje se pak samy nebudou obnovovat. Nastavení automatik nejde obnovit, je potřeba šablonu odeslat znovu."), true);
    } else if (id === "queue_cancel") {
      items = (data.jobs || []).filter((job) => ["queued", "writing"].includes(job.status))
        .map((job) => (job.status === "queued" ? jobItem(job, "plan") : jobItem(job, "skip", T("Právě se zapisuje, nelze bezpečně přerušit."))));
      bullet("mdi:tray-remove", T("Zruší se čekající úlohy: {n}.", { n: count() }), true);
      bullet("mdi:alert-outline", T("Obsah, který na displej ještě nedorazil, se nezapíše."));
      bullet("mdi:progress-check", T("Probíhající zápisy doběhnou."));
    } else if (id === "queue_clear") {
      items = (data.jobs || []).filter((job) => !["queued", "writing"].includes(job.status)).map((job) => jobItem(job, "plan"));
      bullet("mdi:broom", T("Z historie fronty se odstraní dokončené záznamy: {n}.", { n: count() }));
      bullet("mdi:tray-full", T("Čekající a probíhající úlohy zůstanou."));
    }
    return { items, bullets, switches, run: count(), skip: items.length - count() };
  },

  // ------------------------------------------------------------------ the dialog ---

  _dtStateHtml(entry) {
    const e = (value) => this._escape(value);
    const [icon, label, cls] = STATES[entry.state] || STATES.wait;
    const spin = ["working", "writing"].includes(entry.state) ? ' class="spin"' : "";
    const reason = entry.reason ? `<small class="${entry.state === "failed" ? "dk-error" : "dk-sim"}">${e(entry.reason)}</small>` : "";
    const notes = (entry.notes || []).map((line) => `<small class="dk-sim">${e(line)}</small>`).join("");
    return `<span class="dk-state ${cls}"><ha-icon icon="${icon}"${spin}></ha-icon>${e(this._dtT(label))}</span>${reason}${notes}`;
  },

  _dtItemHtml(entry) {
    const e = (value) => this._escape(value);
    return `<li class="dk-row dt-item" data-dt-item="${e(entry.key)}"><span class="dt-item-name"><strong>${e(entry.title)}</strong>${entry.title !== entry.address ? `<small>${e(entry.address)}</small>` : ""}</span><span class="dk-statewrap" data-dt-state>${this._dtStateHtml(entry)}</span></li>`;
  },

  _dtSummary(items) {
    return SUMMARY.map(([states, text]) => [items.filter((entry) => states.includes(entry.state)).length, text])
      .filter(([value]) => value)
      .map(([value, text]) => this._dtT(text, { n: value }))
      .join(" · ");
  },

  _dtProgress(items) {
    return items.length ? Math.round((items.filter((entry) => !["wait", "working"].includes(entry.state)).length / items.length) * 100) : 0;
  },

  _dtRenderDialog() {
    const dk = this._dk;
    const T = (cs, vars) => this._dtT(cs, vars);
    const e = (value) => this._escape(value);
    const action = ACTIONS[dk.action];
    const list = (items) => (items.length ? `<ul class="dk-list" data-dk-list role="list">${items.map((entry) => this._dtItemHtml(entry)).join("")}</ul>` : "");
    const closeButton = (label, primary = false) => `<button type="button" class="studio-btn${primary ? " is-primary" : ""}" data-dk-close>${e(T(label))}</button>`;
    let sub = "";
    let body = "";
    let foot = "";
    if (dk.step === "loading") {
      sub = T("Načítám aktuální stav…");
      body = `<p class="dk-empty"><ha-icon icon="mdi:loading" class="spin"></ha-icon></p>`;
      foot = closeButton("Zrušit");
    } else if (dk.step === "confirm" && dk.error) {
      sub = T("Zkontrolujte, čeho se akce dotkne.");
      body = `<p class="dk-warn" role="alert"><ha-icon icon="mdi:alert-outline"></ha-icon>${e(dk.error)}</p>`;
      foot = closeButton("Zavřít", true);
    } else if (dk.step === "confirm") {
      sub = T("Zkontrolujte, čeho se akce dotkne.");
      const plan = this._dtPlan(dk);
      const bullets = plan.bullets.map((entry) => `<li class="${entry.warn ? "is-warn" : ""}"><ha-icon icon="${entry.icon}"></ha-icon><span>${e(entry.text)}</span></li>`).join("");
      const switches = plan.switches.map((entry) => `<div class="dk-opt"><button type="button" class="dl-switch" role="switch" aria-checked="${!!entry.on}" data-dt-opt="${entry.key}" aria-describedby="dtHelp-${entry.key}" ${entry.disabled ? "disabled" : ""}><span class="dl-switch-track" aria-hidden="true"><i></i></span><span class="dl-switch-text"><strong>${e(entry.label)}</strong></span></button><p class="dl-switch-help" id="dtHelp-${entry.key}">${e(entry.help)}</p></div>`).join("");
      const counted = action.records ? plan.run : this._dtCount(plan.run);
      body = `${switches ? `<div class="dt-switches">${switches}</div>` : ""}
        <div class="dk-confirm"><h3>${e(T("Co se stane"))}</h3><ul class="dk-sum">${bullets}</ul></div>
        <p class="dk-count" data-dt-count>${e(T(action.records ? "Dotčené záznamy: {n}" : "Dotčeno: {n}", { n: counted }))}${plan.skip ? ` · ${e(T("Přeskočí se: {n}", { n: plan.skip }))}` : ""}</p>
        ${plan.run ? "" : `<p class="dk-empty">${e(T("Není co udělat."))}</p>`}
        ${list(plan.items)}`;
      foot = `${closeButton("Zrušit")}<button type="button" class="studio-btn ${action.danger ? "is-danger" : "is-primary"}" data-dt-run ${plan.run ? "" : "disabled"}><ha-icon icon="${action.icon}"></ha-icon>${e(T(action.run, { n: counted }))}</button>`;
    } else {
      sub = T(!dk.running ? "Hotovo. Výsledek po displejích je níže." : dk.action === "scan" ? "Hledám displeje…" : "Akce probíhá. Okno můžete zavřít, poběží dál.");
      body = `<div class="dk-progress"><div class="dk-bar" aria-hidden="true"><i data-dt-bar style="width:${this._dtProgress(dk.items)}%"></i></div><p class="dk-count" data-dt-summary role="status" aria-live="polite">${e(this._dtSummary(dk.items))}</p></div>
        ${dk.notice ? `<p class="dk-warn" role="status"><ha-icon icon="mdi:alert-outline"></ha-icon>${e(dk.notice)}</p>` : ""}
        ${list(dk.items)}`;
      const queued = dk.items.some((entry) => entry.jobSent);
      foot = dk.running ? closeButton("Zavřít, pokračuje na pozadí")
        : `${queued ? `<button type="button" class="studio-btn" data-dk-queue><ha-icon icon="mdi:tray-full"></ha-icon>${e(T("Fronta zápisu"))}</button>` : ""}${closeButton("Hotovo", true)}`;
    }
    return `<div class="dk-backdrop" data-dk-backdrop>
      <section class="dk-dialog dt-dialog${action.danger ? " is-danger" : ""}" role="${action.danger && dk.step === "confirm" ? "alertdialog" : "dialog"}" aria-modal="true" aria-labelledby="dkTitle" aria-describedby="dkDesc" tabindex="-1" data-dk-step="${e(dk.step)}" data-dt-dialog="${dk.action}">
        <header class="dk-head">
          <span class="dk-head-icon"><ha-icon icon="${action.danger ? "mdi:alert" : action.icon}"></ha-icon></span>
          <div class="dk-head-text"><h2 id="dkTitle">${e(T(action.title))}</h2><p id="dkDesc">${e(sub)}</p></div>
          <button type="button" class="dk-x" data-dk-close aria-label="${e(T("Zavřít"))}" title="${e(T("Zavřít"))}"><ha-icon icon="mdi:close"></ha-icon></button>
        </header>
        <div class="dk-body" data-dk-body>${body}</div>
        <footer class="dk-foot">${foot}</footer>
      </section></div>`;
  },

  // Called by _bindDkDialog, which has already wired the close buttons, backdrop and keys.
  _dtBindDialog(root) {
    const dk = this._dk;
    root.querySelectorAll("[data-dt-opt]").forEach((button) => button.addEventListener("click", (event) => {
      const key = button.dataset.dtOpt;
      dk.options[key] = !dk.options[key];
      this._dkMount();
      if (event.detail === 0) this.shadowRoot.querySelector(`[data-dt-opt="${key}"]`)?.focus({ preventScroll: true });
    }));
    root.querySelector("[data-dt-run]")?.addEventListener("click", () => this._dtRun(dk));
    root.querySelector("[data-dk-queue]")?.addEventListener("click", () => {
      this._dkClose({ restoreFocus: false });
      this._activeTab = "queue";
      this._render();
      this._paint();
      this._loadQueue?.(true);
    });
    const body = root.querySelector("[data-dk-body]");
    body?.addEventListener("scroll", () => { dk.scroll = body.scrollTop; }, { passive: true });
  },

  // Results are patched in place, the list keeps its scroll position.
  _dtPatch(dk) {
    if (this._dk !== dk || !dk.open) return;
    const root = this.shadowRoot;
    for (const entry of dk.items) {
      const holder = root?.querySelector(`[data-dt-item="${CSS.escape(String(entry.key))}"] [data-dt-state]`);
      if (!holder) continue;
      const html = this._dtStateHtml(entry);
      if (holder.dataset.dtHtml === html) continue;
      holder.dataset.dtHtml = html;
      holder.innerHTML = html;
    }
    const bar = root?.querySelector("[data-dt-bar]");
    if (bar) bar.style.width = `${this._dtProgress(dk.items)}%`;
    const summary = root?.querySelector("[data-dt-summary]");
    if (summary) summary.textContent = this._dtSummary(dk.items);
  },

  _dtSet(dk, entry, state, reason = "", notes = entry.notes) {
    Object.assign(entry, { state, reason, notes });
    this._dtPatch(dk);
  },

  // ------------------------------------------------------------------ running ---

  async _dtRun(dk) {
    if (dk !== this._dk || dk.running || dk.step !== "confirm") return;
    const plan = this._dtPlan(dk);
    if (!plan.run) return;
    // Frozen here: exactly what the confirmation listed is what happens.
    dk.items = plan.items.map((entry) => ({ ...entry, state: entry.state === "plan" ? "wait" : entry.state }));
    const targets = dk.items.filter((entry) => entry.state === "wait");
    dk.running = true;
    dk.step = "run";
    dk.scroll = 0;
    dk.notice = "";
    this._dkMount({ focus: true });
    try {
      if (dk.action === "lock_all" || dk.action === "unlock_all") await this._dtRunLocks(dk, targets, dk.action === "lock_all");
      else if (dk.action === "clear") await this._dtRunClear(dk, targets);
      else if (dk.action === "resend") await this._dtRunResend(dk, targets);
      else if (dk.action === "auto_off") await this._dtRunAutomations(dk, targets);
      else if (dk.action === "queue_cancel") await this._dtRunQueueCancel(dk, targets);
      else if (dk.action === "queue_clear") await this._dtRunQueueClear(dk, targets);
    } catch (error) {
      console.error("[dratek-eink] Hromadná akce se zastavila:", error);
      const reason = String(this._message?.(error) || error);
      for (const entry of targets) if (["wait", "working"].includes(entry.state)) Object.assign(entry, { state: "failed", reason });
    }
    await this._dtFinish(dk);
  },

  async _dtFinish(dk) {
    try { await this._loadQueue?.(false); } catch (_error) { /* shown on the queue tab */ }
    try { await this._loadAutomations?.(false); } catch (_error) { /* shown on the automation tab */ }
    dk.running = false;
    dk.step = "done";
    if (this._dk === dk && !dk.open) {
      // Closed while it ran: say how it went where the user is.
      this._dk = null;
      this._dtSetNote(`${this._dtT(ACTIONS[dk.action].title)}: ${this._dtSummary(dk.items)}`);
      return;
    }
    this._render();
    this._paint();
    if (this._dk === dk) {
      this._dkMount({ focus: true });
      this._dtFollow(dk);
    }
  },

  // Queued writes go on after the command returned: the open result list follows the queue.
  async _dtFollow(dk) {
    while (this._dk === dk && dk.open && this.isConnected && dk.items.some((entry) => entry.jobId && PENDING_STATES.has(entry.state))) {
      await new Promise((resolve) => { window.setTimeout(resolve, FOLLOW_INTERVAL_MS); });
      if (this._dk !== dk || !dk.open) return;
      try {
        const queue = await this._hass.callWS({ type: "dratek_eink/queue/list", include_logs: false });
        this._dtApplyJobs(dk, queue?.jobs || []);
      } catch (_error) {
        // Home Assistant is briefly unreachable: ask again next round.
      }
    }
  },

  _dtApplyJobs(dk, jobs) {
    for (const entry of dk.items) {
      if (!entry.jobId || !PENDING_STATES.has(entry.state)) continue;
      const first = jobs.find((job) => job.id === entry.jobId);
      if (!first) continue;
      // A failed write with retry budget comes back as a new job with a higher attempt number.
      const job = jobs.filter((candidate) => candidate === first || (this._dlAddress(candidate.address) === entry.address
        && candidate.operation === first.operation && Number(candidate.attempt) > Number(first.attempt || 1) && Number(candidate.created_at) >= Number(first.created_at)))
        .sort((a, b) => Number(b.attempt || 1) - Number(a.attempt || 1))[0];
      if (job.status === "queued") this._dtSet(dk, entry, Number(job.attempt) > 1 ? "retry" : "queued");
      else if (job.status === "writing") this._dtSet(dk, entry, "writing");
      else if (job.status === "succeeded") this._dtSet(dk, entry, "written");
      else if (job.status === "failed") this._dtSet(dk, entry, Number(job.retry_budget) > 0 && job.error !== "Transfer cancelled." ? "retry" : "failed", String(job.error || ""));
      else if (job.status === "skipped") this._dtSet(dk, entry, "skip", String(job.error || ""));
    }
  },

  async _dtRunScan(dk) {
    dk.running = true;
    dk.step = "run";
    dk.notice = "";
    this._dkMount({ focus: true });
    try {
      await this._scan();
      // A scan that was already running answers later.
      for (let waited = 0; waited < 80 && (this._scanInProgress || this._scanQueuedForeground); waited += 1) {
        await new Promise((resolve) => { window.setTimeout(resolve, 250); });
      }
      if (this._error) dk.notice = String(this._error);
    } catch (error) {
      dk.notice = String(this._message?.(error) || error);
    }
    dk.items = this._dkRows().map((row) => ({ key: row.address, address: row.address, title: row.title, state: row.online ? "found" : "offline", reason: "", notes: row.virtual ? [this._dtT("Virtuální displej: jen simulace.")] : [] }));
    await this._dtFinish(dk);
  },

  async _dtRunLocks(dk, targets, lock) {
    for (let start = 0; start < targets.length; start += MAX_PER_REQUEST) {
      const chunk = targets.slice(start, start + MAX_PER_REQUEST);
      chunk.forEach((entry) => this._dtSet(dk, entry, "working"));
      const result = await this._setDisplayLocks(chunk.map((entry) => entry.address), lock);
      chunk.forEach((entry) => this._dtSet(dk, entry, result.ok ? "ok" : "failed", result.ok ? "" : result.error));
    }
  },

  async _dtRunAutomations(dk, targets) {
    for (const entry of targets) {
      this._dtSet(dk, entry, "working");
      try {
        const result = await this._hass.callWS({ type: "dratek_eink/automations/delete", address: entry.address });
        if (result?.ok) this._dtSet(dk, entry, "ok", "", []);
        else this._dtSet(dk, entry, "skip", this._dtT("Automatika už neexistuje."), []);
      } catch (error) {
        this._dtSet(dk, entry, "failed", String(this._message?.(error) || error));
      }
    }
  },

  async _dtRunQueueCancel(dk, targets) {
    for (const entry of targets) {
      this._dtSet(dk, entry, "working");
      try {
        const result = await this._hass.callWS({ type: "dratek_eink/queue/cancel", job_id: entry.jobId });
        if (result?.ok) this._dtSet(dk, entry, "ok");
        else this._dtSet(dk, entry, "skip", this._dtT("Úloha už začala nebo skončila."));
      } catch (error) {
        this._dtSet(dk, entry, "failed", String(this._message?.(error) || error));
      }
    }
  },

  async _dtRunQueueClear(dk, targets) {
    const result = await this._hass.callWS({ type: "dratek_eink/queue/clear" });
    if (result?.jobs) this._queue = result;
    targets.forEach((entry) => { entry.jobId = ""; this._dtSet(dk, entry, "ok"); });
  },

  _dtBlankImage(width, height) {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, width, height);
    return canvas.toDataURL("image/png");
  },

  async _dtRunClear(dk, targets) {
    const cancelAuto = this._lockBackendMissing === true || !this._dkCanKeepAutomation() || dk.options.cancelAuto;
    // Only displays the confirmation showed as locked are written despite their lock.
    const override = new Set(targets.filter((entry) => entry.locked && dk.options.includeLocked).map((entry) => entry.address));
    let prepared;
    try {
      prepared = await this._dkPrepare(targets.map((entry) => entry.address), { cancelAuto, override });
    } catch (error) {
      if (!this._dkIsUnknownCommand?.(error)) throw error;
      // A backend without broadcast_prepare: its send clears the automation itself.
      for (const entry of targets) await this._brandLogoDeleteAutomation?.(entry.address);
      prepared = { accepted: targets.map((entry) => entry.address), skipped_locked: [], skipped_unsupported: [], invalid: [] };
    }
    const accepted = new Set(prepared.accepted);
    for (const entry of targets) {
      if (accepted.has(entry.address)) continue;
      if (prepared.skipped_locked.includes(entry.address)) this._dtSet(dk, entry, "skip", this._dtT("Displej se mezitím zamkl."), []);
      else if (prepared.skipped_unsupported.includes(entry.address)) this._dtSet(dk, entry, "skip", this._dtT("Jen náhled: na 6/7barevný displej zatím nelze zapisovat."), []);
      else this._dtSet(dk, entry, "failed", this._dtT("Neplatná adresa displeje."), []);
    }
    for (const entry of targets.filter((item) => accepted.has(item.address))) {
      const device = (this._result?.devices || []).find((item) => this._dlAddress(item) === entry.address);
      if (!device) { this._dtSet(dk, entry, "failed", this._dtT("Displej už není v seznamu.")); continue; }
      this._dtSet(dk, entry, "working");
      const { portrait, width, height, transform } = this._brandLogoSendGeometry(device);
      const image = this._dtBlankImage(width, height);
      await this._dtSendImage(dk, entry, {
        address: device.address,
        sdk_type: Number(device.sdk_type),
        software_version: Number(device.sw || 0),
        image,
        orientation: portrait ? "portrait" : "landscape",
        transform,
        template_ids: [],
        keep_automation: !cancelAuto,
        ...(override.has(entry.address) ? { override_lock: true } : {}),
      }, () => this._dtRememberPreview(entry.address, image, width, height, portrait));
    }
  },

  async _dtRunResend(dk, targets) {
    for (const entry of targets) {
      const device = (this._result?.devices || []).find((item) => this._dlAddress(item) === entry.address);
      if (!device) { this._dtSet(dk, entry, "failed", this._dtT("Displej už není v seznamu.")); continue; }
      this._dtSet(dk, entry, "working");
      let draft;
      try {
        // The server's copy: the image of the last write that really succeeded.
        draft = (await this._hass.callWS({ type: "dratek_eink/device_drafts/load", address: device.address }))?.draft || {};
      } catch (error) {
        this._dtSet(dk, entry, "failed", String(this._message?.(error) || error));
        continue;
      }
      const image = String(draft.preview_image || "");
      if (!image.startsWith("data:image/")) { this._dtSet(dk, entry, "skip", this._dtT("Zatím na něj nebylo nic úspěšně zapsáno."), []); continue; }
      const orientation = draft.preview_orientation
        || (Number(draft.preview_height || draft.height) > Number(draft.preview_width || draft.width) ? "portrait" : "landscape");
      await this._dtSendImage(dk, entry, {
        address: device.address,
        sdk_type: Number(device.sdk_type),
        software_version: Number(device.sw || 0),
        image,
        orientation,
        transform: draft.display_transform || "rotate_cw",
        template_ids: Array.isArray(draft.sent_template_ids) ? draft.sent_template_ids : [],
        keep_automation: true,
        ...(entry.locked && dk.options.includeLocked ? { override_lock: true } : {}),
      });
    }
  },

  async _dtSendImage(dk, entry, payload, onQueued) {
    try {
      const result = await this._sendLocalDisplayDesignChunked({ ...payload, wait_for_completion: false, retry_budget: RETRY_BUDGET });
      if (result?.ok === false) {
        if (result.error_code === "display_locked") { this._dtSet(dk, entry, "skip", this._dtT("Displej se mezitím zamkl."), []); return; }
        throw new Error(result.error || "Odeslání se nezdařilo.");
      }
      onQueued?.();
      Object.assign(entry, { jobSent: true, jobId: result?.queue_job_id || "" });
      this._dtSet(dk, entry, result?.queued === false ? "written" : "queued");
    } catch (error) {
      // The chunked upload rewraps the error, so the backend's sentence is matched too.
      if (/display_locked|zamčený proti změně obsahu/i.test(`${error?.code || ""} ${error?.message || ""}`)) { this._dtSet(dk, entry, "skip", this._dtT("Displej se mezitím zamkl."), []); return; }
      console.error(`[dratek-eink] ${entry.title}: zápis se nepodařilo zařadit do fronty:`, error);
      this._dtSet(dk, entry, "failed", String(this._message?.(error) || error));
    }
  },

  // The list of displays paints its tiles from the last image sent.
  _dtRememberPreview(address, image, width, height, portrait) {
    this._deviceDrafts ||= {};
    this._deviceDrafts[address] = {
      ...(this._deviceDrafts[address] || {}),
      width,
      height,
      orientation: portrait ? "portrait" : "landscape",
      preview_image: image,
      preview_updated_at: Date.now(),
      preview_width: width,
      preview_height: height,
      preview_orientation: portrait ? "portrait" : "landscape",
      sent_template_ids: [],
      sent_template_config: null,
    };
    this._forgetCachedDisplayImages?.(address);
    this._saveCachedDeviceDrafts?.();
  },

  // ---------------------------------------------------------------- downloads ---

  _dtDiagnostics() {
    const report = JSON.parse(this._diagnosticsText());
    report.locked_displays = Object.keys(this._displayLocks || {}).sort();
    report.automations = (this._automations || []).map((item) => ({
      address: item.address,
      enabled: item.enabled,
      trigger_mode: item.refresh_trigger_mode,
      interval_seconds: item.refresh_interval_seconds,
      template_ids: item.template_ids,
      transport: item.transport_name || item.route_type,
    }));
    return JSON.stringify(report, null, 2);
  },

  async _dtDownloadDiagnostics() {
    try { await this._loadAutomations?.(false); } catch (_error) { /* the file carries what is known */ }
    try { await this._loadQueue?.(false); } catch (_error) { /* the file carries what is known */ }
    const blob = new Blob([this._dtDiagnostics()], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `dratek_eink_diagnostics_${Date.now()}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
    this._dtSetNote(this._dtT("Diagnostika je stažená."));
  },
};

export const DEVTOOLS_CSS = `
/* ---- Pokročilé > Nástroje pro vývojáře ---- */
.dt-tools{display:grid;gap:var(--s3);min-width:0}
.dt-warning,.dt-running{display:flex;align-items:center;gap:var(--s3);margin:0;padding:var(--s3) var(--s4);border-radius:var(--r-m);background:var(--warn-soft);color:var(--text);font-size:var(--fs-s);line-height:var(--lh-body)}
.dt-warning ha-icon{flex:none;color:var(--warn)}
.dt-running{background:var(--primary-soft)}
.dt-running span{flex:1;min-width:0;font-weight:var(--fw-bold)}
.dt-stats{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:var(--s3)}
.dt-stats ul{display:flex;flex-wrap:wrap;gap:var(--s2);list-style:none;margin:0;padding:0}
.dt-stats li{display:inline-flex;align-items:center;gap:var(--s2);min-height:var(--ctl-h);padding:0 var(--s4);border:1px solid var(--line);border-radius:var(--r-pill);background:var(--surface);color:var(--text-2);font-size:var(--fs-s)}
.dt-stats li b{color:var(--text);font-size:var(--fs-m)}
.dt-stats li ha-icon{--mdc-icon-size:18px;color:var(--primary-ink)}
.dt-note{margin:0;color:var(--text-2);font-size:var(--fs-s);font-weight:var(--fw-bold)}
.dt-note:empty{display:none}
.dt-groups{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--s4);align-items:stretch}
.dt-row{display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:var(--s3);min-height:76px;padding:var(--s3) var(--s2);border-top:1px solid var(--line)}
.dt-row.is-danger .adv-row-icon{background:var(--bad-soft);color:var(--bad)}
.dt-why{display:flex;align-items:flex-start;gap:6px}
.dt-why ha-icon{--mdc-icon-size:16px;flex:none;margin-top:1px}
.dt-btn{justify-content:center;min-width:150px}
.studio-btn.dt-btn[disabled]{opacity:1;cursor:not-allowed;background:var(--surface-2);border:1px solid var(--line);color:var(--text-2)}
.studio-btn.dt-btn.is-danger-soft:not(:disabled){border:1px solid color-mix(in srgb,var(--bad) 45%,var(--line));background:var(--surface);color:var(--bad)}
.studio-btn.dt-btn.is-danger-soft:hover:not(:disabled){background:var(--bad-soft);color:var(--bad)}
.dk-foot .studio-btn.is-danger:not(:disabled){border:1px solid var(--bad);background:var(--bad);color:var(--on-primary)}
.dk-foot .studio-btn.is-danger:hover:not(:disabled){background:var(--bad);color:var(--on-primary);filter:brightness(.92)}
.dt-dialog.is-danger{border-top:6px solid var(--bad)}
.dt-dialog.is-danger .dk-head-icon{background:var(--bad-soft);color:var(--bad)}
.dt-dialog.is-danger .dk-sum li.is-warn{background:var(--bad-soft)}
.dt-dialog.is-danger .dk-sum li.is-warn ha-icon{color:var(--bad)}
.dt-switches{display:grid;gap:var(--s2);padding:var(--s3);border:1px solid var(--line);border-radius:var(--r-m)}
.dt-switches .dl-switch:disabled{cursor:default;opacity:.6}
.dt-item{flex-wrap:wrap;align-items:center;justify-content:space-between;gap:var(--s1) var(--s3);min-height:56px;padding:var(--s2) var(--s3)}
.dt-item-name{display:grid;flex:1 1 180px;min-width:0}
.dt-item-name strong{font-size:var(--fs-m);line-height:1.3;overflow-wrap:anywhere}
.dt-item-name small{color:var(--text-2);font-size:var(--fs-xs);overflow-wrap:anywhere}
.dt-item .dk-statewrap{flex:1 1 220px;justify-items:start;min-width:0}
.dt-item .dk-statewrap small{overflow-wrap:anywhere;line-height:1.35}
.dk-state.is-plan{color:var(--primary-ink)}
:host([data-w~="m1000"]) .dt-groups{grid-template-columns:minmax(0,1fr)}
:host([data-w~="m760"]) .dt-row{grid-template-columns:auto minmax(0,1fr)}
:host([data-w~="m760"]) .dt-row .dt-btn{grid-column:1/-1;width:100%}
`;
