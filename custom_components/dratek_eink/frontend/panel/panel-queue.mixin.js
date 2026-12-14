const OPERATION_LABELS = {
  design: "Návrh",
  partial_design: "Částečný zápis",
  text: "Text",
  service_text: "HA služba",
  entity_update: "Změna entity",
};

export const queueMixin = {

  _queueRenderSignature(queue = this._queue) {
    return JSON.stringify({
      queued: Number(queue?.queued || 0),
      writing: Number(queue?.writing || 0),
      succeeded: Number(queue?.succeeded || 0),
      failed: Number(queue?.failed || 0),
      error: queue?.error || "",
      jobs: (queue?.jobs || []).map((job) => ({
        id: job.id,
        address: job.address,
        status: job.status,
        operation: job.operation,
        transport_name: job.transport_name,
        transport_type: job.transport_type,
        created_at: job.created_at,
        started_at: job.started_at,
        finished_at: job.finished_at,
        error: job.error,
        attempt: job.attempt,
        waiting_for_display: job.waiting_for_display,
        confirmed: job.confirmed,
        resource: job.resource,
      })),
    });
  },

  // A fingerprint, not a copy. This ran JSON.stringify over every log line of
  // every job to answer one yes/no question - has anything been appended - and
  // it ran twice per poll, once a second. A hundred jobs carrying eighty lines
  // each is around 140 kB serialised, so answering "did a log change" cost more
  // than fetching the logs did, on the same thread that rasterises displays.
  // Length plus the last line catches an append, which is the only way a job's
  // log ever changes.
  _queueLogSignature(queue = this._queue) {
    return (queue?.jobs || [])
      .map((job) => {
        const lines = Array.isArray(job.log) ? job.log : [];
        const count = lines.length || Number(job.log_lines || 0);
        return `${job.id}:${count}:${lines.length ? lines[lines.length - 1] : ""}`;
      })
      .join("|");
  },

  async _loadQueue(render = true, onlyWhenChanged = false) {
    if (!this._hass) return;
    window.clearTimeout(this._queuePollTimer);
    const loadTicket = (this._queueLoadTicket = (this._queueLoadTicket || 0) + 1);
    const previousSignature = this._queueRenderSignature();
    const previousLogSignature = this._queueLogSignature();
    const previousActive = new Set(
      (this._queue?.jobs || [])
        .filter((job) => ["queued", "writing"].includes(job.status))
        .map((job) => job.id)
    );
    try {
      // Logs are only ever drawn on the queue tab, and they are most of the
      // payload. Every other tab polls the same list once a second purely to
      // keep its badge counts right, and used to carry every log line with it.
      const fresh = await this._hass.callWS({
        type: "dratek_eink/queue/list",
        include_logs: this._activeTab === "queue",
      });
      // A newer load started while this one was in flight: its answer wins.
      if (loadTicket !== this._queueLoadTicket) return;
      this._queue = fresh;
      const completedWrite = (this._queue?.jobs || []).some((job) =>
        previousActive.has(job.id) && job.status === "succeeded"
      );
      if (completedWrite && this._result?.devices?.length) {
        await this._loadDevicePreviewDrafts(this._result.devices);
      }
      // A finished design write is the moment the backend creates the display's
      // automatic update; the detail's step 3 must not keep showing an older list.
      const finishedDesign = (this._queue?.jobs || []).some((job) =>
        previousActive.has(job.id)
        && ["succeeded", "failed", "cancelled"].includes(job.status)
        && ["design", "partial_design"].includes(job.operation));
      if (finishedDesign || (this._autoExpect && Object.keys(this._autoExpect).length)) {
        const before = JSON.stringify(this._autoExpect || {}) + (this._automations || []).length;
        await this._loadAutomations?.(false);
        this._autoSettleAll?.();
        if (finishedDesign || before !== JSON.stringify(this._autoExpect || {}) + (this._automations || []).length) {
          this._pendingQueueBackgroundRender = true;
        }
      }
    } catch (err) {
      if (loadTicket !== this._queueLoadTicket) return;
      this._queue = {
        ...(this._queue || { jobs: [], queued: 0, writing: 0, succeeded: 0, failed: 0 }),
        error: this._message(err),
      };
    }
    const logChanged = previousLogSignature !== this._queueLogSignature();
    const queueChanged = previousSignature !== this._queueRenderSignature()
      || (Boolean(String(this._queueSearch || "").trim()) && logChanged);
    if (render && (!onlyWhenChanged || queueChanged || this._pendingQueueBackgroundRender)) {
      if (!onlyWhenChanged || this._backgroundUiCanRender?.() !== false) {
        this._pendingQueueBackgroundRender = false;
        this._renderQueueKeepingFocus();
      } else {
        this._pendingQueueBackgroundRender = true;
      }
    } else if (render) {
      // Odesílání: progress bars, timers and logs move without a redraw.
      this._sendingLiveUpdate?.();
    }
    // The send dialog of the display detail follows the job without a page redraw.
    this._sendDialogLiveUpdate?.();
    if (Number(this._queue?.queued || 0) + Number(this._queue?.writing || 0) > 0 || this._activeTab === "automations" || this._activeTab === "queue") {
      // A one-second poll was cheap while the queue held two or three jobs. A
      // shelf-wide broadcast now fills it with a hundred at once, each carrying
      // up to eighty log lines, and this snapshot pulls all of them and redraws
      // the whole table - on the same main thread the broadcast needs to
      // rasterise the next display. Back off while it runs; it ends with its
      // own _loadQueue, so nothing is missed, only asked for less often.
      this._queuePollTimer = window.setTimeout(() => {
        const visible = ["queue", "devices", "topology", "gateways", "automations"].includes(this._activeTab);
        this._loadQueue(visible, true);
      }, this._brandLogoBroadcasting ? 5000 : (Number(this._queue?.queued || 0) + Number(this._queue?.writing || 0) > 0 ? 1000 : 4000));
    }
  },

  _toggleQueueMenu(key) {
    this._queueOpenMenu = this._queueOpenMenu === key ? "" : key;
    this._render();
    this._paint();
  },

  // Celý shadow strom se mění jen při strukturální změně fronty. Tato cesta
  // navíc zachová fokus a otevřené protokoly při změně stavu úlohy.
  _renderQueueKeepingFocus() {
    // Otevřenou nabídku by pravidelné překreslení zavřelo pod rukama. Data už
    // jsou uložená, seznam se dorovná při prvním dalším překreslení.
    if (this._queueOpenMenu) return;
    // Otevřené protokoly i fokus drží _render() sám (viz _captureUiState
    // v panel-render-ui.mixin.js), takže tady zbyla jen ta jedna výjimka.
    this._renderKeepingSearchFocus();
  },

  // Fokus, výběr v poli i odrolování přežijí každé překreslení, takže tenhle
  // název už jen dokumentuje, proč ho volající zavolal. Zůstává, aby se
  // nemuselo přepisovat sedm volání.
  _renderKeepingSearchFocus() {
    this._render();
    this._paint();
  },

  _queueFilters() {
    return {
      search: (this._queueSearch || "").trim().toLowerCase(),
      status: this._queueStatusFilter || "all",
      device: this._queueDeviceFilter || "all",
      transport: this._queueTransportFilter || "all",
      operation: this._queueOperationFilter || "all",
      limit: Number(this._queueLimit === undefined ? 50 : this._queueLimit),
    };
  },

  _matchingQueueJobs(jobs, filters) {
    return jobs.filter((job) => {
      if (filters.status !== "all" && job.status !== filters.status) return false;
      if (filters.device !== "all" && String(job.address || "").toUpperCase() !== filters.device.toUpperCase()) return false;
      if (filters.transport !== "all" && String(job.transport_type || "local") !== filters.transport) return false;
      if (filters.operation !== "all" && String(job.operation || "") !== filters.operation) return false;
      if (filters.search) {
        // Řádek ukazuje pojmenování displeje, takže se podle něj musí dát i hledat.
        const label = OPERATION_LABELS[job.operation] || "";
        const text = `${this._queueDeviceLabel(String(job.address || "").toUpperCase())} ${job.operation} ${label} ${job.transport_name} ${job.error || ""} ${job.log ? job.log.join(" ") : ""}`.toLowerCase();
        if (!text.includes(filters.search)) return false;
      }
      return true;
    });
  },

  // Asks for a full snapshot of its own rather than dumping whatever the last
  // poll happened to carry: background polls deliberately leave the log lines
  // behind, and a dump of a hundred jobs with no logs in it is worth nothing to
  // whoever asked for it.
  async _exportQueueLog() {
    let snapshot = this._queue;
    try {
      snapshot = await this._hass.callWS({
        type: "dratek_eink/queue/list",
        include_logs: true,
      });
      this._queue = snapshot;
    } catch (_err) {
      // Fall back to what is in hand; an export is better than an error.
    }
    const jobs = snapshot?.jobs || [];
    if (!jobs.length) {
      alert(this._nativeText("Fronta je prázdná."));
      return;
    }
    const lines = [
      "=== DRATEK eInk Transfer Queue Log Dump ===",
      `Exported: ${new Date().toLocaleString()}`,
      `Backend Version: v${snapshot?.backend_version || "unknown"}`,
      `Total Jobs: ${jobs.length}`,
      "===========================================\n",
    ];
    for (const job of jobs) {
      const created = job.created_at ? new Date(job.created_at * 1000).toLocaleString() : "Unknown";
      const finished = job.finished_at ? new Date(job.finished_at * 1000).toLocaleString() : (job.started_at ? "Running" : "Queued");
      lines.push(`--- JOB ${job.id} ---`);
      lines.push(`Address: ${job.address}`);
      lines.push(`Operation: ${job.operation}`);
      lines.push(`Transport: ${job.transport_name || job.transport_type}`);
      lines.push(`Status: ${job.status}`);
      lines.push(`Created: ${created}`);
      lines.push(`Finished: ${finished}`);
      if (job.error) lines.push(`Error: ${job.error}`);
      const logLines = Array.isArray(job.log) ? job.log : [];
      if (logLines.length) {
        lines.push(`Log trace (${logLines.length} lines):`);
        for (const line of logLines) {
          lines.push(`  ${line}`);
        }
      }
      lines.push("");
    }
    const content = lines.join("\n");
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `dratek_eink_queue_log_${Date.now()}.txt`;
    anchor.click();
    URL.revokeObjectURL(url);
  },

  _queueDeviceLabel(address) {
    const device = (this._result?.devices || []).find((item) => String(item.address || "").toUpperCase() === address);
    const name = device ? this._deviceTitle(device) : "";
    const label = name && name !== address ? `${name} · ${address}` : address;
    // A locked display is marked wherever it is named: the queue can still hold work accepted before the lock.
    return this._isDisplayLocked?.(address) ? `${label} · ${this._dlT("Zamčeno")}` : label;
  },

  // A held upload is still "queued" - which is what keeps its cancel button
  // working - but "Ve frontě" says nothing about why it is not moving. It is
  // waiting for a display that is not answering, and that is the one thing
  // worth telling the user, together with how long it will keep trying.
  _queueJobIsWaitingForDisplay(job) {
    return String(job?.status || "") === "queued" && job?.waiting_for_display === true;
  },

  _queueWaitingNote(job) {
    if (!this._queueJobIsWaitingForDisplay(job)) return "";
    const until = Number(job.waiting_until || 0);
    if (!until) return "Displej se neozývá. Nahrání čeká ve frontě a odešle se, jakmile bude displej zase dostupný.";
    const remaining = Math.max(0, until - Math.round(Date.now() / 1000));
    return `Displej se neozývá. Nahrání čeká ve frontě a odešle se, jakmile bude displej zase dostupný (nejdéle ${this._formatUnseenFor(remaining)}).`;
  },
};
