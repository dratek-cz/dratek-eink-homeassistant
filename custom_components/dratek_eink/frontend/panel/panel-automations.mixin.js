import { inWords } from "./panel-human-status.js?v=redesign-22";

export const automationsMixin = {
  async _loadAutomations(render = true) {
    if (!this._hass || this._automationsLoading) return;
    this._automationsLoading = true;
    this._automationsError = "";
    if (render) this._render();
    try {
      const result = await this._hass.callWS({ type: "dratek_eink/automations/list" });
      this._automations = Array.isArray(result?.automations) ? result.automations : [];
      this._adoptAutomationRefreshSettings();
      this._autoSettleAll?.();
    } catch (err) {
      this._automationsError = this._message(err);
    } finally {
      this._automationsLoading = false;
      if (render) {
        this._render();
        this._paint();
      }
    }
  },

  // ---- "the send should have created an automatic update" bookkeeping ----
  // The backend writes the automation record only once the design is confirmed
  // written (see _activate_entity_automation in ws_shared.py), which for a queued
  // job is seconds to minutes after the send button returned. The detail's step 3
  // used to read a list of automations loaded once and never refreshed, so it kept
  // saying "not updating by itself" for a display that already had one.
  // _autoExpect[ADDRESS] = { state: "pending" | "error", at, message } is set when
  // a send carried bound values and cleared as soon as the record shows up.
  _autoExpectStart(address) {
    const key = String(address || "").toUpperCase();
    if (!key) return;
    this._autoExpect ||= {};
    this._autoExpect[key] = { state: "pending", at: Date.now(), message: "" };
  },

  _autoExpectClear(address) {
    const key = String(address || "").toUpperCase();
    if (this._autoExpect) delete this._autoExpect[key];
  },

  _autoExpectFor(address) {
    return this._autoExpect?.[String(address || "").toUpperCase()] || null;
  },

  // Looks at the loaded automations and the queue and settles every expectation:
  // record found -> done; write still queued -> keep waiting; write failed -> the
  // send error is already shown, nothing to expect; write succeeded without a
  // record -> tell the user (never silently).
  _autoSettleAll(sendCompleted = "") {
    const expect = this._autoExpect;
    if (!expect) return;
    Object.keys(expect).forEach((address) => {
      const item = expect[address];
      if (!item || item.state !== "pending") return;
      if ((this._automations || []).some((a) => String(a.address || "").toUpperCase() === address)) {
        delete expect[address];
        return;
      }
      const jobs = (this._queue?.jobs || []).filter((job) =>
        String(job.address || "").toUpperCase() === address
        && ["design", "partial_design"].includes(job.operation)
        && Number(job.created_at || 0) * 1000 >= item.at - 60000);
      const latest = jobs.sort((a, b) => Number(b.created_at || 0) - Number(a.created_at || 0))[0];
      if (latest && ["queued", "writing"].includes(latest.status)) return;
      if (latest && ["failed", "cancelled"].includes(latest.status)) {
        delete expect[address];
        return;
      }
      if (latest?.status === "succeeded" || sendCompleted === address) {
        item.state = "error";
        item.message = this._automationsError || "Home Assistant záznam po odeslání nevytvořil.";
      }
    });
  },

  // "Zkusit znovu zapnout": an existing but switched-off record is switched on;
  // when there is none the template is sent again, which is what creates it (works
  // on every backend version).
  async _autoRetryEnable(address) {
    const key = String(address || "").toUpperCase();
    this._autoExpectClear(key);
    await this._loadAutomations(false);
    const found = (this._automations || []).find((a) => String(a.address || "").toUpperCase() === key);
    if (found) {
      if (found.enabled === false) {
        try {
          await this._hass.callWS({ type: "dratek_eink/automations/update_enabled", address: found.address, enabled: true });
          await this._loadAutomations(false);
        } catch (err) {
          this._autoExpect ||= {};
          this._autoExpect[key] = { state: "error", at: Date.now(), message: this._message(err) };
        }
      }
      this._render();
      this._paint();
      return;
    }
    await this._sendDisplayTemplatePreview?.();
  },

  // The automation's interval and trigger mode live in the backend and are
  // edited on its card, but every device draft carries a copy of both and
  // _scheduleDraftSave pushes that copy back to the backend. A copy that was
  // not refreshed after a card edit silently reverted the user's choice on the
  // next draft save or send, so whenever the backend value is learned the
  // drafts (and the open editor's fields) are brought in line with it.
  _adoptAutomationRefreshSettings() {
    const selected = String(this._selectedDeviceAddress || "").toUpperCase();
    (this._automations || []).forEach((automation) => {
      const address = String(automation?.address || "").toUpperCase();
      if (!address) return;
      const seconds = Math.max(30, Math.min(86400, Number(automation.refresh_interval_seconds) || 0));
      const mode = ["both", "change_only", "interval_only"].includes(automation.refresh_trigger_mode)
        ? automation.refresh_trigger_mode
        : "";
      const draft = this._deviceDrafts?.[address];
      if (draft) {
        if (seconds) draft.refresh_interval_seconds = seconds;
        if (mode) draft.refresh_trigger_mode = mode;
      }
      if (address === selected) {
        if (seconds) this._refreshIntervalSeconds = seconds;
        if (mode) this._refreshTriggerMode = mode;
      }
    });
  },

  // Applies a just-saved card edit locally right away. Re-listing alone is not
  // enough: _loadAutomations returns early while a poll is already in flight,
  // which would leave the stale draft copy to overwrite the edit.
  _rememberAutomationRefreshSetting(address, patch) {
    const normalized = String(address || "").toUpperCase();
    const automation = (this._automations || []).find((item) => String(item.address || "").toUpperCase() === normalized);
    if (automation) Object.assign(automation, patch);
    this._adoptAutomationRefreshSettings();
  },

  _automationDevice(address) {
    const normalized = String(address || "").toUpperCase();
    return (this._result?.devices || []).find(
      (device) => String(device.address || "").toUpperCase() === normalized
    );
  },

  _renderAutomationCountdown(automation, isWriting = false) {
    if (automation.enabled === false) return "";
    const interval = Math.max(10, Number(automation.refresh_interval_seconds) || 600);
    const nextTime = Number(automation.next_refresh_time) * 1000 || 0;
    const now = Date.now();
    let remainingSec = 0;
    if (nextTime > now) {
      remainingSec = Math.round((nextTime - now) / 1000);
    } else if (Number.isFinite(automation.remaining_seconds)) {
      remainingSec = Math.max(0, Number(automation.remaining_seconds));
    }
    const percent = Math.max(0, Math.min(100, Math.round((remainingSec / interval) * 100)));
    const tone = percent > 50 ? "good" : percent > 20 ? "warn" : "critical";

    return `<div class="automation-countdown-widget ${isWriting ? "is-writing" : ""} tone-${tone}" data-automation-countdown="${this._escape(automation.address)}" data-next-time="${nextTime}" data-interval="${interval}">
      <div class="automation-countdown-header">
        <span class="countdown-badge"><ha-icon icon="${isWriting ? "mdi:progress-upload" : "mdi:clock-fast"}"></ha-icon>${isWriting ? "Probíhá nahrávání..." : "Další aktualizace za"}</span>
        <strong class="countdown-digital">${isWriting ? "Zápis" : this._formatCountdownTime(remainingSec)}</strong>
      </div>
      <div class="automation-progress-track">
        <div class="automation-progress-fill" style="width: ${isWriting ? 100 : percent}%;"></div>
      </div>
    </div>`;
  },

  // The writes this display still has outstanding, and a way to call off the
  // ones that have not started. Only a job still waiting can be cancelled -
  // async_cancel_job refuses anything already "writing", because a BLE or
  // gateway transfer may be mid-block and dropping it there leaves the
  // display's controller frozen rather than failing cleanly - so a write in
  // progress is shown without a button rather than with one that would fail.
  //
  // The button carries the same data-cancel-queue-job the queue tab uses, and
  // is wired by the same handler in _bind; there is no second code path to
  // keep in step.
  _renderAutomationQueue(jobs) {
    if (!jobs.length) return "";
    const labels = { design: "Návrh", partial_design: "Částečný zápis", text: "Text", service_text: "HA služba", entity_update: "Změna entity" };
    return `<section class="automation-queue" aria-label="Zápisy ve frontě">${jobs.map((job) => {
      const waiting = job.status === "queued";
      const operation = labels[job.operation] || job.operation || "Zápis";
      return `<span class="automation-queue-job ${waiting ? "is-queued" : "is-writing"}">
        <ha-icon icon="mdi:${waiting ? "tray-full" : "progress-upload"}"></ha-icon>
        <span><strong>${waiting ? "Čeká ve frontě" : "Právě zapisuje"}</strong><small>${this._escape(operation)}</small></span>
        ${waiting ? `<button type="button" class="automation-queue-cancel" data-cancel-queue-job="${this._escape(job.id || "")}" title="Zrušit tento zápis" aria-label="Zrušit tento zápis"><ha-icon icon="mdi:close"></ha-icon></button>` : ""}
      </span>`;
    }).join("")}</section>`;
  },

  // The tab is a master-detail view: the list of automatic writes on the left,
  // everything about the selected one on the right. What triggers a write and
  // how often are the two decisions people actually come here to make, so they
  // are laid out openly as choices - they used to sit inside a collapsed
  // "Aktualizované entity" disclosure, which is why the setting was so easy to
  // never find.
  _automationHistory(address) {
    const key = String(address || "").toUpperCase();
    return (this._queue?.jobs || [])
      .filter((job) => String(job.address || "").toUpperCase() === key && job.operation === "entity_update")
      .sort((a, b) => Number(b.finished_at || b.created_at || 0) - Number(a.finished_at || a.created_at || 0));
  },

  // Trigger, interval and send-when-unchanged for one automation. Used by the
  // Automatic writes tab and by the display's own settings page, so the same
  // choices look and behave the same wherever they are.
  _renderAutomationControls(selected, busy) {
    const mode = ["both", "change_only", "interval_only"].includes(selected.refresh_trigger_mode) ? selected.refresh_trigger_mode : "both";
    const seconds = Math.max(30, Math.min(86400, Number(selected.refresh_interval_seconds) || 600));
    const options = [
      ["change_only", "mdi:lightning-bolt-outline", "Při změně hodnoty", "Zapíše, když se napojená entita změní. Šetří baterii."],
      ["interval_only", "mdi:clock-outline", "Podle času", "Zapíše v pevném intervalu, i když se nic nezměnilo."],
      ["both", "mdi:sync", "Obojí", "Při změně a navíc pravidelně podle intervalu."],
    ];
    const presets = [[30, "30 s"], [60, "1 min"], [300, "5 min"], [600, "10 min"], [900, "15 min"], [1800, "30 min"], [3600, "1 hod"], [7200, "2 hod"], [21600, "6 hod"], [43200, "12 hod"], [86400, "24 hod"]];
    const intervalHelp = ({
      change_only: "Nejkratší odstup mezi dvěma zápisy. Rychle se měnící hodnota tak displej nepřepisuje pořád dokola.",
      interval_only: "Jak často se displej zapisuje. Změny entity se mezitím ignorují.",
      both: "Zápis při změně nejdřív za zvolený odstup a nejpozději po jeho uplynutí i bez změny.",
    })[mode];
    return `        <div class="au-label">Co spouští aktualizaci</div>
        <div class="au-options" role="radiogroup" aria-label="Co spouští aktualizaci">${options.map(([value, icon, title, text]) => `<button type="button" role="radio" aria-checked="${mode === value}" class="au-option ${mode === value ? "is-on" : ""}" data-automation-choice="trigger" data-automation-address="${this._escape(selected.address)}" data-automation-value="${value}" ${busy ? "disabled" : ""}><span class="au-option-icon"><ha-icon icon="${icon}"></ha-icon></span><strong>${title}</strong><small>${text}</small></button>`).join("")}</div>
        <div class="au-label">${mode === "interval_only" ? "Interval zápisu" : "Nejkratší odstup mezi zápisy"}</div>
        <div class="au-presets" role="radiogroup" aria-label="Interval">${presets.map(([value, label]) => `<button type="button" role="radio" aria-checked="${seconds === value}" class="au-preset ${seconds === value ? "is-on" : ""}" data-automation-choice="interval" data-automation-address="${this._escape(selected.address)}" data-automation-value="${value}" ${busy ? "disabled" : ""}>${label}</button>`).join("")}</div>
        <p class="au-help">${intervalHelp}</p>
        <label class="au-toggle-row"><input type="checkbox" data-automation-always-send="${this._escape(selected.address)}" ${selected.always_send !== false ? "checked" : ""} ${busy ? "disabled" : ""}><span class="au-switch-look"></span><span><strong>Odesílat i beze změny obrazu</strong><small>Vypnuto: displej se nepřepisuje, když by vyšel stejně. Šetří baterii, ale displej se pak nemusí přepsat vůbec.</small></span></label>`;
  },

  _renderAutomations() {
    const automations = this._automations || [];
    if (this._automationsLoading && !automations.length) {
      return `<div class="card automation-empty"><ha-icon class="spin" icon="mdi:loading"></ha-icon><h2>Načítám automatické zápisy</h2></div>`;
    }
    const writingAddresses = new Set(
      (this._queue?.jobs || [])
        .filter((job) => job.status === "writing" && job.operation === "entity_update")
        .map((job) => String(job.address || "").toUpperCase()),
    );
    const activeJobs = new Map();
    for (const job of this._queue?.jobs || []) {
      if (!["queued", "writing"].includes(job.status)) continue;
      const key = String(job.address || "").toUpperCase();
      if (!activeJobs.has(key)) activeJobs.set(key, []);
      activeJobs.get(key).push(job);
    }
    const entityCount = automations.reduce(
      (total, item) => total + Math.max(
        Array.isArray(item.entity_ids) ? item.entity_ids.length : 0,
        Number(item.binding_count || 0),
      ),
      0,
    );
    const gatewayCount = automations.filter((item) => item.route_type === "gateway").length;
    const activeCount = automations.filter((item) => item.enabled !== false).length;
    const figure = (tone, icon, value, label) => `<div class="studio-stat is-${tone}"><span class="studio-stat-icon"><ha-icon icon="${icon}"></ha-icon></span><div><strong>${value}</strong><small>${label}</small></div></div>`;
    const status = this._automationsError
      ? `<div class="automation-notice bad"><ha-icon icon="mdi:alert-circle-outline"></ha-icon>${this._escape(this._automationsError)}</div>`
      : this._automationsResult
        ? `<div class="automation-notice good"><ha-icon icon="mdi:check-circle-outline"></ha-icon>${this._escape(this._automationsResult)}</div>`
        : "";
    if (!automations.length) {
      return `<div class="automations-page">
        ${this._renderSendingHead("Displeje se mohou aktualizovat samy. Tady vidíte, co se děje.")}
        ${this._renderSubNav("automation")}
        <section class="card automation-empty"><span class="automation-empty-icon"><ha-icon icon="mdi:calendar-blank-outline"></ha-icon></span><h2>Nic se zatím neaktualizuje samo</h2><p>Pošlete na displej šablonu s údaji z Home Assistantu (například teplotou). Jeho automatické aktualizace se objeví tady.</p></section>
      </div>`;
    }
    const statusLabel = { succeeded: "Hotovo", failed: "Selhalo", writing: "Odesílá se", queued: "Čeká", cancelled: "Zrušeno", skipped: "Přeskočeno" };
    const statusTone = { succeeded: "ok", failed: "bad", writing: "teal", queued: "warn", cancelled: "", skipped: "" };
    const when = (job) => {
      const value = Number(job.finished_at || job.created_at || 0) * 1000;
      return value ? new Date(value).toLocaleTimeString("cs-CZ", { hour: "2-digit", minute: "2-digit" }) : "—";
    };
    const cards = automations.map((automation) => {
      const address = String(automation.address || "").toUpperCase();
      const device = this._automationDevice(automation.address);
      const name = device?.display_name || device?.name || "eInk displej";
      const enabled = automation.enabled !== false;
      const busy = this._automationBusyAddress === automation.address;
      const writing = writingAddresses.has(address);
      let lookTitle = "";
      try {
        const assigned = device ? this._assignedDisplayTemplates(device) : [];
        lookTitle = this._displayTemplateCards().find((item) => item.id === assigned[0])?.title || "";
      } catch (_err) { lookTitle = ""; }
      const remaining = Number(automation.remaining_seconds);
      const next = Number.isFinite(remaining) && remaining > 0 ? ` Další aktualizace ${inWords(remaining)}.` : "";
      const mode = automation.refresh_trigger_mode;
      const note = mode === "interval_only"
        ? `Displej se aktualizuje podle zvoleného času.${next}`
        : `Aktualizuje se také okamžitě, když se změní zobrazená hodnota.${next}`;
      const entities = Array.isArray(automation.entity_ids) ? automation.entity_ids : [];
      const cycleImages = Math.max(0, Number(automation.image_cycle_count || 0));
      const bindings = Math.max(entities.length, Number(automation.binding_count || 0));
      const route = automation.transport_name || (automation.route_type === "gateway" ? "DRATEK eInk gateway" : "Home Assistant Bluetooth");
      const history = this._automationHistory(automation.address).slice(0, 6);
      const historyRows = history.length
        ? history.map((job) => `<div class="au-hist"><span class="au-hist-time">${when(job)}</span><div class="au-hist-copy"><strong>Aktualizace displeje</strong><small>${this._escape(job.error || job.transport_name || "")}</small></div><span class="studio-chip ${statusTone[job.status] || ""}">${statusLabel[job.status] || this._escape(job.status || "")}</span></div>`).join("")
        : `<div class="au-empty-note">Zatím žádný zápis z automatiky.</div>`;
      return `<article class="auto-card ${enabled ? "" : "is-paused"} ${busy ? "is-busy" : ""}" data-automation-card="${this._escape(automation.address)}">
        <div class="auto-thumb">${device ? this._renderDevicePreview(device, "large") : `<ha-icon icon="mdi:monitor-off"></ha-icon>`}</div>
        <div class="auto-main">
          <div class="auto-top">
            <div class="auto-title"><h3>${this._escape(name)}</h3>${device ? this._dlLockChip?.(device) || "" : ""}${lookTitle ? `<p>${this._escape(lookTitle)}</p>` : ""}</div>
            <div class="auto-switch">${busy ? `<span class="au-saving"><ha-icon class="spin" icon="mdi:loading"></ha-icon>Ukládám</span>` : `<span>${writing ? "Odesílá se" : enabled ? "Zapnuto" : "Vypnuto"}</span>`}<button type="button" class="au-switch ${enabled ? "is-on" : ""}" data-automation-enabled="${this._escape(automation.address)}" data-automation-next-enabled="${enabled ? "0" : "1"}" role="switch" aria-checked="${enabled ? "true" : "false"}" aria-label="Automatické aktualizace pro ${this._escape(name)}" title="${enabled ? "Vypnout automatické aktualizace" : "Zapnout automatické aktualizace"}" ${busy ? "disabled" : ""}></button></div>
          </div>
          ${enabled
            ? `<div class="auto-freq"><div class="auto-freq-label">Jak často?</div>${this._renderRefreshChips(automation, busy)}<p class="auto-note">${this._escape(note)}</p></div>`
            : `<p class="auto-note">Displej se změní jen když ho sami pošlete. Zapněte, aby se obsah aktualizoval sám.</p>`}
          ${this._renderAutomationQueue(activeJobs.get(address) || [])}
          <details class="au-adv"><summary><ha-icon icon="mdi:cog-outline"></ha-icon>Pokročilé nastavení</summary>
            ${this._renderAutomationControls(automation, busy)}
            <div class="au-label">${cycleImages ? "Obrázky v cyklu" : "Napojené hodnoty"}</div>
            ${cycleImages ? `<div class="au-empty-note"><ha-icon icon="mdi:image-multiple-outline"></ha-icon>Obrázků v cyklu: ${cycleImages}</div>`
              : entities.length ? entities.map((entityId) => `<code class="au-entity"><i></i>${this._escape(entityId)}</code>`).join("") : `<div class="au-empty-note">Interní nebo složené hodnoty (${bindings}).</div>`}
            <div class="au-facts"><span><small>Cesta</small><strong><ha-icon icon="mdi:${automation.route_type === "gateway" ? "router-wireless" : "bluetooth"}"></ha-icon>${this._escape(route)}</strong></span></div>
            <div class="au-label">Poslední aktualizace</div>
            ${historyRows}
            <button type="button" class="au-delete" data-automation-delete="${this._escape(automation.address)}" ${busy ? "disabled" : ""}><ha-icon icon="mdi:trash-can-outline"></ha-icon>Smazat automatické aktualizace</button>
          </details>
        </div>
      </article>`;
    }).join("");
    return `<div class="automations-page">
      ${this._renderSendingHead("Displeje se mohou aktualizovat samy. Tady vidíte, co se děje.")}
      ${this._renderSubNav("automation")}
      ${this._sdStyle()}
      <div class="sd-status"><div class="sd-status-main"><span class="sd-status-icon ${activeCount ? "is-ok" : "is-warn"}"><ha-icon icon="mdi:autorenew"></ha-icon></span><strong class="sd-status-text">${activeCount ? `Automaticky se aktualizuje ${activeCount} z ${automations.length} displejů` : "Automatické aktualizace jsou vypnuté"}</strong></div></div>
      ${status}
      <div class="auto-list">${cards}</div>
    </div>`;
  },

  _bindAutomationEvents() {
    // The open choices for trigger and interval go through the same websocket
    // calls as the selects used elsewhere (the display page), so there is one
    // source of truth for what is saved.
    this.shadowRoot.querySelectorAll("[data-automation-choice]").forEach((button) => {
      button.addEventListener("click", async () => {
        const address = button.dataset.automationAddress;
        const kind = button.dataset.automationChoice;
        const value = button.dataset.automationValue;
        this._automationBusyAddress = address;
        this._automationsError = "";
        this._automationsResult = "";
        this._render(); this._paint();
        try {
          if (kind === "trigger") {
            await this._hass.callWS({ type: "dratek_eink/automations/update_trigger_mode", address, refresh_trigger_mode: value });
            this._rememberAutomationRefreshSetting(address, { refresh_trigger_mode: value });
            this._automationsResult = "Způsob spouštění aktualizace byl uložen.";
          } else {
            await this._hass.callWS({ type: "dratek_eink/automations/update_interval", address, refresh_interval_seconds: Number(value) });
            this._rememberAutomationRefreshSetting(address, { refresh_interval_seconds: Number(value) });
            this._automationsResult = "Interval automatického zápisu byl uložen.";
          }
          await this._loadAutomations(false);
        } catch (err) {
          this._automationsError = this._message(err);
        } finally {
          this._automationBusyAddress = "";
          this._render(); this._paint();
        }
      });
    });
    this.shadowRoot.querySelectorAll("[data-automation-enabled]").forEach((button) => {
      button.addEventListener("click", async () => {
        const address = button.dataset.automationEnabled;
        const enabled = button.dataset.automationNextEnabled === "1";
        this._automationBusyAddress = address;
        this._automationsError = "";
        this._automationsResult = "";
        this._render(); this._paint();
        try {
          await this._hass.callWS({
            type: "dratek_eink/automations/update_enabled",
            address,
            enabled,
          });
          this._automationsResult = enabled
            ? "Automatické aktualizace byly zapnuty."
            : "Automatické aktualizace byly pozastaveny.";
          await this._loadAutomations(false);
        } catch (err) {
          this._automationsError = this._message(err);
        } finally {
          this._automationBusyAddress = "";
          this._render(); this._paint();
        }
      });
    });
    this.shadowRoot.querySelectorAll("[data-automation-always-send]").forEach((checkbox) => {
      checkbox.addEventListener("change", async () => {
        const address = checkbox.dataset.automationAlwaysSend;
        this._automationBusyAddress = address;
        this._automationsError = "";
        this._automationsResult = "";
        this._render(); this._paint();
        try {
          await this._hass.callWS({
            type: "dratek_eink/automations/update_always_send",
            address,
            always_send: checkbox.checked,
          });
          this._automationsResult = checkbox.checked
            ? "Displej se teď bude přepisovat i tehdy, když se obrázek nezmění."
            : "Zápis se přeskočí, pokud je obrázek stejný jako na displeji.";
          await this._loadAutomations(false);
        } catch (err) {
          this._automationsError = this._message(err);
        } finally {
          this._automationBusyAddress = "";
          this._render(); this._paint();
        }
      });
    });
    this.shadowRoot.querySelectorAll("[data-automation-delete]").forEach((button) => {
      button.addEventListener("click", async () => {
        const address = button.dataset.automationDelete;
        const device = this._automationDevice(address);
        const label = device?.display_name || address;
        if (!window.confirm(`Opravdu smazat automatický zápis pro ${label}?`)) return;
        this._automationBusyAddress = address;
        this._automationsError = "";
        this._automationsResult = "";
        this._render(); this._paint();
        try {
          await this._hass.callWS({ type: "dratek_eink/automations/delete", address });
          this._automationsResult = `Automatický zápis pro ${label} byl smazán.`;
          await this._loadAutomations(false);
        } catch (err) {
          this._automationsError = this._message(err);
        } finally {
          this._automationBusyAddress = "";
          this._render(); this._paint();
        }
      });
    });
  },
};
