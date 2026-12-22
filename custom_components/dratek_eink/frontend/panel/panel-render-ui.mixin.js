import { STUDIO_THEME_CSS, STUDIO_FINISH_CSS } from "./panel-studio-theme.js?v=redesign-21-cp1";
import { STUDIO_OVERVIEW_CSS } from "./panel-overview.mixin.js?v=virtual-1-bz1-lk1";
import { BEZEL_CSS } from "./panel-bezel.js?v=bezel-1";
import { NAVIGATION_CSS } from "./panel-navigation.mixin.js?v=virtual-1";
import { DETAIL_CSS } from "./panel-display-detail.mixin.js?v=virtual-1-tpl2-cp1-lk1";
import { DISPLAY_LOCK_CSS } from "./panel-display-lock.mixin.js?v=lock-1";
import { DRATEK_SEND_CSS } from "./panel-dratek-send.mixin.js?v=lock-1";
import { DEVTOOLS_CSS } from "./panel-devtools.mixin.js?v=devtools-1";
import { DS_TOKENS_CSS, DS_CSS } from "./panel-ds.js?v=ds-3";
import { GALLERY_CSS } from "./panel-gallery.mixin.js?v=gal-1-lk1";
import { TEMPLATE_SETTINGS_CSS } from "./panel-template-settings.mixin.js?v=tset-1-mr1-pv1";
import { PARITY_CSS } from "./panel-parity.mixin.js?v=redesign-14";
import { STATUS_ICONS_CSS } from "./panel-status-icons.js?v=redesign-22";
import { GATEWAY_WIZARD_CSS } from "./panel-gateway-wizard.mixin.js?v=redesign-21-pro2";
import { WIZARD_CSS } from "./panel-wizard.mixin.js?v=redesign-11";
import { DRATEK_EINK_VERSION, CURRENT_GATEWAY_FIRMWARES } from "./panel-constants.js?v=1.1.1-beta.2";

export const renderUiMixin = {

  _renderSystemAlerts(result) {
    const alerts = [];
    const bluetoothChecked = Object.prototype.hasOwnProperty.call(result || {}, "scanner_count");
    // A gateway drives displays over the network, so once one is configured
    // Home Assistant's own Bluetooth stack is not needed and this warning is
    // advice the user has already acted on. gateway_count rides along in the
    // same scan result as scanner_count rather than being read from
    // this._gateways, which is filled by a poll a second and a half after the
    // first paint - long enough for the banner to appear and then vanish on
    // every single load.
    const gatewayConfigured = Number(result?.gateway_count || 0) > 0
      || (this._gateways || []).length > 0;
    if (bluetoothChecked && !gatewayConfigured && Number(result.scanner_count || 0) < 1) {
      alerts.push(`<section class="system-alert" role="alert">
        <span class="system-alert-icon"><ha-icon icon="mdi:bluetooth-off"></ha-icon></span>
        <div class="system-alert-copy"><strong>Bluetooth není k dispozici</strong><p>Přidejte gateway DRÁTEK nebo Bluetooth adaptér, jinak nelze displeje najít ani obsluhovat.</p></div>
        <button type="button" class="system-alert-action" data-system-alert-gateways><ha-icon icon="mdi:router-wireless"></ha-icon>Přidat gateway</button>
      </section>`);
    }
    // Only a real fault earns a banner. A newer firmware is not one: it is
    // announced on the gateway's own card (Připojení), never as an alarm.
    const silent = (this._gateways || []).filter((gateway) => gateway?.status && gateway.status.ok === false);
    if (silent.length) {
      const names = silent.map((gateway) => gateway.name || gateway.host || gateway.id).filter(Boolean);
      const first = this._escape(names[0] || "Gateway");
      const text = silent.length === 1
        ? `${first} neodpovídá.`
        : `${silent.length} gatewaye neodpovídají (${this._escape(names.join(", "))}).`;
      alerts.push(`<section class="system-alert" role="alert">
        <span class="system-alert-icon"><ha-icon icon="mdi:router-wireless-off"></ha-icon></span>
        <div class="system-alert-copy"><strong>${text}</strong><p>Zkontrolujte, že je zapojená do napájení (svítí LED). Po zapojení se připojí sama do 1 minuty.</p></div>
        <button type="button" class="system-alert-action" data-system-alert-gateways><ha-icon icon="mdi:help-circle-outline"></ha-icon>Co zkusit</button>
      </section>`);
    }
    return alerts.length ? `<div class="system-alert-stack">${alerts.join("")}</div>` : "";
  },

  // The frontend directory is served under a versioned prefix
  // (/dratek_eink_panel/<version>/), so the hard-coded "/dratek_eink_panel" root
  // this used to build dropped the version segment and every asset below it 404'd
  // - which is why the header logo stopped appearing and the bundled Arimo font
  // never loaded. Resolving against this module's own URL cannot drift from
  // wherever the backend actually mounted the directory, at any version, and it
  // keeps working in the test harness where the files are served from the repo.
  _frontendAssetUrl(path) {
    const asset = new URL(`../${String(path || "").replace(/^\/+/, "")}`, import.meta.url);
    asset.searchParams.set("v", DRATEK_EINK_VERSION);
    return asset.href;
  },

  _backgroundUiCanRender() {
    const root = this.shadowRoot;
    if (!root) return true;
    // A shelf-wide broadcast rasterises one display after another, and
    // _withRenderingDevice makes _device() answer with whichever one is being
    // drawn right now. Any repaint that lands inside that window draws the
    // whole panel as that display - so the queue poll and the device poll,
    // both on their own timers, walked the user through a hundred displays
    // while they were trying to watch one. Their own progress line is the only
    // thing that needs to move.
    if (this._brandLogoBroadcasting) return false;
    const active = root.activeElement;
    if (active?.matches?.("input, textarea, select, [contenteditable='true']")) return false;
    return !root.querySelector([
      ".modal-backdrop",
      "[role='dialog']",
      "[role='alertdialog']",
      "details[open]",
      "[aria-expanded='true']",
      ".is-open",
    ].join(","));
  },

  // What a re-render used to cost the user: the caret jumped out of whatever
  // field they were typing in, long lists snapped back to the top and open
  // <details> collapsed. Each of those was patched at one call site at a time
  // (_renderKeepingSearchFocus for four known search inputs, the queue's own
  // helper for its logs); measured once here instead, it holds for every field
  // and every list without the caller having to know.
  _captureUiState() {
    const root = this.shadowRoot;
    if (!root) return null;
    const active = root.activeElement;
    const state = { activeId: active?.id || "", scroll: [], open: [] };
    if (state.activeId && typeof active.selectionStart === "number") {
      try {
        state.selectionStart = active.selectionStart;
        state.selectionEnd = active.selectionEnd;
        state.selectionDirection = active.selectionDirection || "none";
      } catch (_err) {
        // A number or colour input has no selection range to read.
      }
    }
    // Keyed by id where there is one, and by data-scroll-key where there is
    // not. Requiring an id looked harmless until a scroller turned up without
    // one: the designer's element palette is a single anonymous div, and the
    // whole left panel scrolls inside it. Every click in that panel - picking a
    // block, selecting a layer - re-renders, so the list a user had scrolled a
    // thousand pixels down snapped back to the top under their cursor.
    for (const element of root.querySelectorAll("[id],[data-scroll-key]")) {
      if (!element.scrollTop && !element.scrollLeft) continue;
      const key = element.id || (element.dataset.scrollKey ? `key:${element.dataset.scrollKey}` : "");
      if (key) state.scroll.push([key, element.scrollTop, element.scrollLeft]);
    }
    for (const details of root.querySelectorAll("details[id]")) {
      const key = details.id;
      state.open.push([key, details.open]);
    }
    return state;
  },

  _restoreUiState(state) {
    const root = this.shadowRoot;
    if (!state || !root) return;
    for (const [key, open] of state.open) {
      const details = root.getElementById?.(key) || root.querySelector(`#${CSS.escape(key)}`);
      if (details) details.open = open;
    }
    for (const [key, top, left] of state.scroll) {
      const element = key.startsWith("key:")
        ? root.querySelector(`[data-scroll-key="${CSS.escape(key.slice(4))}"]`)
        : root.querySelector(`#${CSS.escape(key)}`);
      if (!element) continue;
      element.scrollTop = top;
      element.scrollLeft = left;
    }
    if (!state.activeId) return;
    const next = root.querySelector(`#${CSS.escape(state.activeId)}`);
    if (!next || typeof next.focus !== "function") return;
    next.focus({ preventScroll: true });
    if (state.selectionStart === undefined) return;
    try {
      next.setSelectionRange(state.selectionStart, state.selectionEnd, state.selectionDirection);
    } catch (_err) {
      // Some input types carry no selection range; the focus alone is enough.
    }
  },

  _render() {
    // A marker drag is a live pointer gesture on the map; replacing the page under
    // it would drop it. The drag end renders.
    if (this._mapDragging) return;
    // Odesílací dialog patří k detailu displeje; po odchodu (nebo při jiném displeji) se ruší i jeho časovač.
    if (this._sendDialogOpen && (this._activeTab !== "display-settings" || (this._sendDialogAddress && String(this._selectedDeviceAddress || "").toUpperCase() !== this._sendDialogAddress))) this._sendDialogClose(false);
    // Barevný náhled platí jen v otevřeném detailu displeje; po odchodu se vrací paleta displeje.
    if (this._activeTab !== "display-settings" && this._colorPreview) { this._colorPreview = null; this._colorPreviewFor = null; }
    this._customImagePreviewNow = Date.now();
    this._scheduleCustomImageCyclePreview?.(this._customImagePreviewNow);
    const result = this._result || { scanner_count: 0, ble_count: 0, devices: [], ble_devices: [], debug: [] };
    const topologyGroups = this._activeTab === "topology" ? this._topologyGroups(result.devices) : [];
    const topologyGatewayCount = topologyGroups.filter((group) => group.path?.type === "gateway").length;
    const markup = `
      <style>
@keyframes salePulse{0%{box-shadow:0 0 0 0 rgba(239,68,68,.6)}70%{box-shadow:0 0 0 8px rgba(239,68,68,0)}100%{box-shadow:0 0 0 0 rgba(239,68,68,0)}}.price-sale-dialog-backdrop{position:fixed;inset:0;z-index:var(--dratek-z-modal,400);display:grid;place-items:center;background:rgba(15,23,42,.72);backdrop-filter:blur(8px);animation:fadeInBackdrop .2s ease}@keyframes fadeInBackdrop{from{opacity:0}to{opacity:1}}.price-sale-dialog{width:92%;max-width:560px;max-height:88vh;padding:24px;border-radius:var(--r-l);background:var(--card-background-color,#fff);border:1px solid var(--divider-color,#cbd5e1);box-shadow:0 25px 60px rgba(0,0,0,.35);display:flex;flex-direction:column;gap:20px;animation:popInModal .22s cubic-bezier(.16,1,.3,1)}@keyframes popInModal{from{transform:scale(.92) translateY(12px);opacity:0}to{transform:scale(1) translateY(0);opacity:1}}.price-sale-header{display:flex;align-items:center;justify-content:space-between;gap:14px;padding-bottom:14px;border-bottom:1px solid var(--divider-color,#e2e8f0)}.price-sale-header-left{display:flex;align-items:center;gap:14px}.price-sale-badge-icon{width:48px;height:48px;border-radius:14px;background:linear-gradient(135deg,#ef4444,#dc2626);color:#fff;display:grid;place-items:center;font-size:24px;box-shadow:0 6px 18px rgba(220,38,38,.35)}.price-sale-header-text h2{margin:0;font-size:18px;font-weight:700;letter-spacing:-.02em;color:var(--primary-text-color,#0f172a)}.price-sale-header-text p{margin:3px 0 0;font-size:13px;color:var(--secondary-text-color,#64748b);font-weight:600}.price-sale-close-btn{width:32px;height:32px;border-radius:50%;border:0;background:var(--secondary-background-color,#f1f5f9);color:var(--secondary-text-color,#64748b);cursor:pointer;display:grid;place-items:center;transition:background .15s ease}.price-sale-close-btn:hover{background:rgba(0,0,0,.08);color:var(--primary-text-color,#0f172a)}.price-sale-body{display:flex;flex-direction:column;gap:14px;overflow-y:auto;min-height:0}.price-sale-inputs-grid{display:grid;grid-template-columns:1fr 1fr;gap:12px}.price-sale-input-wrap input[type=text]{font-size:15px}.price-sale-full-field label{display:flex;align-items:center;gap:6px;font-size:13px;font-weight:700;color:var(--secondary-text-color,#64748b);text-transform:uppercase;margin-bottom:6px}.price-sale-input-group label{display:flex;align-items:center;gap:6px;font-size:13px;font-weight:700;color:var(--secondary-text-color,#64748b);text-transform:uppercase;margin-bottom:6px}.price-sale-input-wrap{display:flex;align-items:center;gap:6px;padding:10px 14px;border:1.5px solid var(--divider-color,#cbd5e1);border-radius:var(--r-s);background:var(--secondary-background-color,#f8fafc);transition:border-color .15s ease}.price-sale-input-wrap:focus-within{border-color:var(--dratek-teal,#00a2a5)}.price-sale-input-wrap.is-accent{border-color:rgba(239,68,68,.5);background:rgba(239,68,68,.04)}.price-sale-input-wrap.is-accent:focus-within{border-color:var(--bad)}.price-sale-input-wrap input{flex:1;border:0;background:transparent;font-size:18px;font-weight:700;color:var(--primary-text-color,#0f172a);outline:0;width:100%}.price-sale-hero-summary{display:flex;align-items:center;gap:14px;padding:14px 16px;border-radius:14px;background:linear-gradient(135deg,rgba(239,68,68,.12),rgba(220,38,38,.05));border:1px solid rgba(239,68,68,.25)}.price-sale-summary-icon{width:38px;height:38px;border-radius:var(--r-s);background:#dc2626;color:#fff;display:grid;place-items:center;flex:0 0 auto}.summary-discount-row{display:flex;align-items:center;gap:10px}.summary-discount-badge{padding:4px 10px;border-radius:999px;background:#dc2626;color:#fff;font-weight:700;font-size:13px}.summary-save-text{font-size:13px;color:var(--primary-text-color,#0f172a)}.price-sale-hero-summary small{display:block;margin-top:4px;font-size:13px;color:var(--secondary-text-color,#64748b)}.price-sale-code-note{margin:6px 2px 0;font-size:13px;font-weight:600;color:var(--secondary-text-color,#64748b)}.price-sale-code-note strong{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;color:var(--primary-text-color,#0f172a);letter-spacing:.04em}.price-sale-actions{display:flex;flex-direction:column;gap:10px}.price-sale-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;padding:12px 20px;border-radius:var(--r-s);font-size:13px;font-weight:700;cursor:pointer;border:0;transition:all .15s ease}.price-sale-btn.save-sale{background:linear-gradient(135deg,#ef4444,#dc2626);color:#fff;box-shadow:0 6px 18px rgba(220,38,38,.35)}.price-sale-btn.save-sale:hover{transform:translateY(-1px);box-shadow:0 8px 22px rgba(220,38,38,.45)}.price-sale-btn.turn-off{background:var(--secondary-background-color,#f1f5f9);color:var(--primary-text-color,#0f172a);border:1px solid var(--divider-color,#cbd5e1)}.price-sale-btn.turn-off:hover{background:var(--card-background-color,#fff);border-color:var(--dratek-teal,#00a2a5)}
        @font-face{font-family:"DRATEK eInk Sans";src:url("${this._frontendAssetUrl("fonts/Arimo-wght.ttf")}") format("truetype");font-style:normal;font-weight:400 700;font-display:block}
        :host{display:block;min-height:100vh;color:var(--primary-text-color,#1e293b);background:var(--primary-background-color,#f8fafc);font-family:Roboto,Arial,sans-serif}
        *{box-sizing:border-box} .page{max-width:1680px;margin:0 auto;padding:18px;display:grid;gap:14px}
        h1{margin:0;font-size:24px;font-weight:700;letter-spacing:0}h2{margin:0;font-size:13px;text-transform:uppercase;color:var(--secondary-text-color);letter-spacing:.08em}.subtitle{color:var(--secondary-text-color);font-size:13px;margin-top:3px}
        button,select,input{font:inherit}button{border:0;border-radius:8px;background:var(--primary-color);color:var(--text-primary-color,#fff);padding:9px 12px;font-weight:700;cursor:pointer;box-shadow:0 1px 0 rgba(0,0,0,.08);display:inline-flex;align-items:center;justify-content:center;gap:7px;min-height:38px}button:hover:not(:disabled){filter:brightness(1.03);transform:translateY(-1px)}button:disabled{opacity:.45;cursor:not-allowed;transform:none}
        ha-icon{--mdc-icon-size:18px}.primary-action{background:#0f766e}.secondary{background:var(--card-background-color);color:var(--primary-text-color);border:1px solid var(--divider-color)}.ghost{background:transparent;color:var(--primary-text-color);border:1px solid transparent;box-shadow:none}
        .topbar{display:flex;align-items:center;justify-content:space-between;gap:14px;background:var(--card-background-color);border:1px solid var(--divider-color);border-radius:8px;padding:10px 16px 10px 0;box-shadow:0 10px 30px rgba(0,0,0,.07)}.brand{display:flex;align-items:center;gap:16px;min-width:0}.header-brand-logo{display:block;width:clamp(220px,24vw,330px);height:auto;max-height:74px;flex:0 1 auto;object-fit:contain;border-radius:0;background:transparent;box-shadow:none;filter:none}.header-brand-link{display:block;flex:0 1 auto;min-width:0;border-radius:6px;text-decoration:none;cursor:pointer;transition:opacity .15s ease}.header-brand-link:hover{opacity:.82}.header-brand-link:focus-visible{outline:2px solid var(--dratek-teal);outline-offset:3px}.brand-description{display:flex;flex-direction:column;justify-content:center;min-width:0;padding-left:16px;border-left:2px solid rgba(0,162,165,.3)}.brand-description strong{color:var(--primary-text-color);font-size:13px;line-height:1.25;white-space:nowrap}.brand-description span{margin-top:3px;color:var(--secondary-text-color);font-size:13px;line-height:1.25;white-space:nowrap}.toolbar{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.version-badge{display:inline-flex;align-items:center;gap:5px;margin-left:8px;padding:3px 8px;border-radius:999px;background:var(--secondary-background-color);color:var(--secondary-text-color);border:1px solid var(--divider-color);font-size:13px;font-weight:700}
        .card{background:var(--card-background-color);border:1px solid var(--divider-color);border-radius:8px;padding:14px;box-shadow:0 10px 28px rgba(0,0,0,.06)}.metric{color:var(--secondary-text-color);font-size:13px;margin-bottom:5px}.value{font-size:25px;font-weight:700}.pill{display:inline-flex;min-height:26px;align-items:center;border-radius:999px;padding:0 10px;font-size:13px;font-weight:700}.good{background:#d7f5df;color:#0b6b2a}.warn{background:#fff2c7;color:#775500}.bad{background:#ffd9d4;color:#9d1c0f}.muted{background:var(--secondary-background-color);color:var(--secondary-text-color)}
        .system-alert-stack{display:grid;gap:9px}.system-alert{display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:13px;padding:13px 15px;border:2px solid #dc2626;border-left-width:6px;border-radius:var(--r-m);background:linear-gradient(105deg,rgba(220,38,38,.16),rgba(239,68,68,.07));color:var(--primary-text-color);box-shadow:0 8px 22px rgba(185,28,28,.14)}.system-alert-icon{width:42px;height:42px;display:grid;place-items:center;border-radius:var(--r-s);background:#dc2626;color:#fff;box-shadow:0 4px 12px rgba(220,38,38,.3)}.system-alert-icon ha-icon{--mdc-icon-size:24px}.system-alert-copy{min-width:0}.system-alert-copy strong{display:block;color:var(--dratek-ink-bad,#c62828);font-size:14px;font-weight:700}.system-alert-copy p{margin:3px 0 0;font-size:13px;line-height:1.45;color:var(--primary-text-color)}.system-alert-copy small{display:block;margin-top:5px;color:var(--dratek-ink-bad,#c62828);font-size:13px;font-weight:700}.system-alert-action{min-height:36px;padding:7px 12px;background:#dc2626;color:#fff;white-space:nowrap}.system-alert-action ha-icon{--mdc-icon-size:18px}@media(max-width:720px){.system-alert{grid-template-columns:auto minmax(0,1fr)}.system-alert-action{grid-column:1/-1;width:100%}}
        .tabbar{display:flex;gap:6px;background:var(--card-background-color);border:1px solid var(--divider-color);border-radius:8px;padding:5px;width:max-content;max-width:100%;box-shadow:0 8px 24px rgba(0,0,0,.05)}.tab{background:transparent;color:var(--secondary-text-color);box-shadow:none;border:0;border-radius:var(--r-s);padding:10px 14px}.tab.active{background:var(--primary-color);color:var(--text-primary-color,#fff)}
        .automations-page{display:grid;gap:12px}.automation-notice{display:flex;align-items:center;gap:8px;padding:10px 13px;border-radius:var(--r-m);font-size:13px;font-weight:700}.automation-empty{display:grid;place-items:center;gap:8px;min-height:220px;text-align:center}.automation-empty>ha-icon{--mdc-icon-size:40px;color:var(--secondary-text-color)}.automation-empty h2{color:var(--primary-text-color);font-size:15px;text-transform:none;letter-spacing:0}.automation-empty p{margin:0;color:var(--secondary-text-color);font-size:13px}
        /* Automation control centre: high-level health first, individual schedules second. */
        .automations-page{gap:18px}.automation-notice{border:1px solid transparent}.automation-empty{min-height:300px;padding:34px;border-style:dashed;border-radius:var(--r-m)}.automation-empty-icon{width:72px;height:72px;display:grid;place-items:center;border-radius:var(--r-l);background:rgba(0,162,165,.1);color:var(--dratek-teal-dark)}.automation-empty-icon ha-icon{--mdc-icon-size:40px}.automation-empty h2{font-size:17px}.automation-empty p{max-width:480px;font-size:13px;line-height:1.55}@media(max-width:700px){.automations-page{gap:13px}}
        /* The automation currently transferring is visible at a glance without
           confusing an active schedule with an active physical write. */
        @keyframes dratek-automation-writing{0%{background-position:100% 0}100%{background-position:-80% 0}}
        /* Dynamic countdown timer & progress bar for automatic display updates */
        .countdown-digital{font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-weight:700;font-size:13px;color:var(--primary-text-color);letter-spacing:-.01em}
        .automation-progress-track{position:relative;width:100%;height:6px;border-radius:999px;background:rgba(127,127,127,.18);overflow:hidden}
        .automation-progress-fill{height:100%;border-radius:999px;transition:width .9s linear,background .3s ease;background:linear-gradient(90deg,#00a2a5 0%,#10b981 100%)}
        .tone-good .automation-progress-fill{background:linear-gradient(90deg,#00a2a5 0%,#10b981 100%)}
        .tone-warn .automation-progress-fill{background:linear-gradient(90deg,#f59e0b 0%,#eab308 100%)}
        .tone-critical .automation-progress-fill{background:linear-gradient(90deg,#ef4444 0%,#f97316 100%)}
        .automation-countdown-widget.is-writing .automation-progress-fill{background:linear-gradient(90deg,#00a2a5 0%,#38bdf8 50%,#00a2a5 100%);background-size:200% 100%;animation:dratek-automation-writing 1.2s linear infinite}
        .automation-countdown-widget{display:flex;flex-direction:column;gap:5px;width:100%;margin-top:6px;padding:6px 9px;border-radius:8px;background:rgba(0,162,165,.07);border:1px solid rgba(0,162,165,.18)}
        .automation-countdown-header{display:flex;align-items:center;justify-content:space-between;gap:8px}
        .countdown-badge{display:inline-flex;align-items:center;gap:4px;color:var(--dratek-teal-dark,#008083);font-size:13px;font-weight:700;text-transform:uppercase;letter-spacing:.04em}
        .countdown-badge ha-icon{--mdc-icon-size:16px}
        /* The automation header follows the same restrained card language as the rest of the panel. */
        .automations-page{gap:12px}.automation-notice{min-height:38px;padding:8px 12px;border:1px solid var(--divider-color);border-radius:var(--r-m);background:var(--card-background-color);box-shadow:none;font-size:13px;font-weight:700}.automation-notice.good{border-color:rgba(34,164,71,.24);background:rgba(34,164,71,.06);color:var(--dratek-ink-ok,#16803c)}.automation-notice.bad{border-color:rgba(179,38,30,.24);background:rgba(179,38,30,.06);color:var(--dratek-ink-bad,#c62828)}
        /* Compact automatic-write cards keep the schedule and destructive action visible;
           entities and secondary routing controls stay available on demand. */
.automation-queue{display:grid;gap:6px}.automation-queue-job{display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:9px;min-height:38px;padding:6px 8px 6px 10px;border:1px solid var(--divider-color);border-radius:var(--r-s);background:color-mix(in srgb,var(--secondary-background-color) 62%,transparent)}.automation-queue-job.is-queued{border-color:color-mix(in srgb,var(--dratek-orange,#ff6b00) 32%,var(--divider-color));background:color-mix(in srgb,var(--dratek-orange,#ff6b00) 7%,transparent)}.automation-queue-job.is-writing{border-color:color-mix(in srgb,var(--dratek-teal) 34%,var(--divider-color));background:color-mix(in srgb,var(--dratek-teal) 8%,transparent)}.automation-queue-job>ha-icon{--mdc-icon-size:18px;color:var(--dratek-teal-dark)}.automation-queue-job.is-queued>ha-icon{color:var(--dratek-orange,#ff6b00)}.automation-queue-job>span{min-width:0}.automation-queue-job strong,.automation-queue-job small{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.automation-queue-job strong{font-size:13px}.automation-queue-job small{margin-top:1px;color:var(--secondary-text-color);font-size:13px}.automation-queue-cancel{width:28px;height:28px;min-height:0;display:grid;place-items:center;padding:0;border:1px solid rgba(179,38,30,.26);border-radius:8px;background:rgba(179,38,30,.07);color:var(--dratek-ink-bad,#c62828);box-shadow:none}.automation-queue-cancel:hover:not(:disabled){border-color:#b3261e;background:#b3261e;color:#fff;filter:none}.automation-queue-cancel ha-icon{--mdc-icon-size:16px}
        .ribbon{position:relative;display:flex;align-items:center;gap:6px;min-height:48px;padding:5px 8px}.battery{height:10px;border-radius:999px;background:rgba(127,127,127,.14);overflow:hidden;border:1px solid var(--divider-color)}.battery span{display:block;height:100%;background:#9ca3af}.battery.high span{background:#16a34a}.battery.medium span{background:var(--dratek-status-warn-fg)}.battery.low span{background:#dc2626}
        .device-preview-wrap{display:grid;place-items:center;min-height:118px;padding:6px;border-radius:9px;background:radial-gradient(circle at 50% 30%,rgba(255,255,255,.9),rgba(127,127,127,.08))}.device-preview-screen{position:relative;width:100%;height:100%;min-width:0;overflow:hidden;border:1px solid rgba(0,0,0,.18);background:#fff;box-shadow:inset 0 0 5px rgba(0,0,0,.12)}.device-preview-screen canvas{display:block;width:100%;height:100%;background:#fff;box-shadow:none}.device-preview-empty{position:absolute;inset:0;display:grid;place-items:center;text-align:center;padding:8px;background:repeating-linear-gradient(135deg,#fff 0 9px,#faf7f7 9px 18px);color:#777;font-size:13px;font-weight:700}.device-preview-empty ha-icon{display:block;margin:auto;--mdc-icon-size:24px;color:#b3261e}
.route{display:grid;grid-template-columns:auto minmax(0,1fr) auto auto;gap:8px;align-items:center;padding:7px 9px;border:1px solid var(--divider-color);border-radius:var(--r-s);background:var(--card-background-color);font-size:13px}.route.preferred{border-color:#0f766e;background:rgba(15,118,110,.08)}.route ha-icon{color:var(--dratek-ink-teal,#0f766e)}.topology{display:grid;gap:8px}.topology.mode-large{gap:6px}.topology.mode-compact{grid-template-columns:repeat(auto-fill,minmax(290px,1fr));gap:7px}
.gateway-name-edit{display:grid;grid-template-columns:minmax(0,1fr) auto auto;gap:6px}.gateway-name-edit input{min-width:0;border:1px solid var(--primary-color);border-radius:var(--r-s);padding:7px;background:var(--card-background-color);color:var(--primary-text-color)}.gateway-health{display:grid;grid-template-columns:1fr 1fr;gap:10px}
        /* Stránka Gatewaye. Rozvržení: vodorovné záložky, sbalený návod a široká
           karta s deskou v levém sloupci. Dřív tu byl svislý rail přes celou výšku,
           dva nadpisy o tomtéž a karta vysoká přes 690 px. */
        /* Levý rail. Dřív se jako grid item roztáhl na výšku obsahu (238 x 1562 px);
           align-self:start ho srazí na vlastní výšku a sticky ho drží u kraje. */
        .gateway-workspace{display:grid;grid-template-columns:238px minmax(0,1fr);align-items:start;gap:14px;min-width:0;width:100%}
        @media(min-width:1051px){
          .tab-panel.gateways-panel{display:grid;align-content:start;gap:14px;min-height:0}
          .gateways-panel>.gateway-workspace{align-items:start;min-height:0}
          .gateways-panel .gateway-workspace-tabs{position:sticky;top:var(--dratek-sticky-top,12px);height:auto;overflow:visible}
          .gateways-panel .gateway-workspace-content{min-height:0;height:auto;overflow:visible}
        }
        .gateway-workspace-tabs{position:sticky;top:var(--dratek-sticky-top,12px);z-index:var(--dratek-z-sticky,40);align-self:start;display:grid;align-content:start;gap:5px;padding:8px;border:1px solid var(--divider-color);border-radius:14px;background:var(--card-background-color);box-shadow:0 1px 3px rgba(15,23,42,.05);overflow:visible}
        .gateway-workspace-tabs button{position:relative;display:grid;grid-template-columns:36px minmax(0,1fr) auto;align-items:center;gap:10px;padding:9px 10px;border:0;border-radius:var(--r-s);background:transparent;color:var(--primary-text-color);box-shadow:none;text-align:left;cursor:pointer;transition:background-color .15s ease}
        .gateway-workspace-tabs button:hover:not(:disabled){transform:none;background:var(--secondary-background-color)}
        .gateway-workspace-tabs button.active{background:color-mix(in srgb,var(--dratek-teal,#009999) 11%,transparent)}
        .gateway-workspace-tabs button.active:before{content:"";position:absolute;left:0;top:9px;bottom:9px;width:3px;border-radius:0 3px 3px 0;background:var(--dratek-teal)}
        .gateway-tab-icon{width:36px;height:36px;display:grid;place-items:center;border-radius:var(--r-s);background:var(--secondary-background-color);color:var(--dratek-teal);transition:background-color .15s ease,color .15s ease}
        .gateway-tab-icon ha-icon{--mdc-icon-size:20px}
        .gateway-workspace-tabs button.active .gateway-tab-icon{background:var(--dratek-teal);color:#fff}
        .gateway-tab-copy{min-width:0}
        .gateway-tab-copy strong,.gateway-tab-copy small{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
        .gateway-tab-copy strong{font-size:13px}
        .gateway-tab-copy small{margin-top:2px;color:var(--secondary-text-color);font-size:13px;line-height:1.3}
        .gateway-tab-count{min-width:20px;height:20px;display:grid;place-items:center;padding:0 6px;border-radius:999px;background:var(--secondary-background-color);color:var(--secondary-text-color);font-size:9px;font-weight:700}
        .gateway-workspace-tabs button.active .gateway-tab-count{background:color-mix(in srgb,var(--dratek-teal,#009999) 22%,transparent);color:var(--primary-text-color)}
        /* Obsah je podnos, ne další karta - bílé karty na něm mají kontrast. */
        .gateway-workspace-content{display:grid;align-content:start;gap:12px;min-width:0;padding:13px;border:1px solid var(--divider-color);border-radius:14px;background:var(--secondary-background-color)}
        .gateway-view-head{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;min-width:0}
        .gateway-view-head>p{margin:0;color:var(--secondary-text-color);font-size:13px}
        .gateway-view-actions{display:flex;align-items:center;gap:8px;flex:0 0 auto}
        .gateway-routing-guide{min-width:0;border:1px solid var(--divider-color);border-radius:var(--r-m);background:var(--card-background-color)}
        .gateway-routing-guide summary{display:flex;align-items:center;gap:7px;padding:8px 12px;color:var(--secondary-text-color);font-size:13px;font-weight:700;cursor:pointer;list-style:none}
        .gateway-routing-guide summary::-webkit-details-marker{display:none}
        .gateway-routing-guide summary ha-icon{--mdc-icon-size:16px;color:var(--dratek-teal)}
        .gateway-routing-guide[open] summary{color:var(--primary-text-color);border-bottom:1px solid var(--divider-color)}
        .gateway-routing-steps{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:10px;padding:11px 12px}
        .gateway-routing-steps>span{display:grid;grid-template-columns:auto minmax(0,1fr);align-items:center;gap:2px 9px;min-width:0}
        .gateway-routing-steps>span>ha-icon{grid-row:1/3;--mdc-icon-size:24px;color:var(--dratek-teal)}
        .gateway-routing-steps strong,.gateway-routing-steps small{display:block;min-width:0}
        .gateway-routing-steps strong{font-size:13px}
        .gateway-routing-steps small{color:var(--secondary-text-color);font-size:13px;line-height:1.35}
        .gateway-card-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(310px,1fr));gap:12px;min-width:0}
        .gateway-compact-card{--gw-accent:var(--dratek-teal,#009999);display:grid;grid-template-rows:auto minmax(0,1fr) auto;min-width:0;border:1px solid var(--divider-color);border-top:3px solid var(--gw-accent);border-radius:14px;background:var(--card-background-color);box-shadow:0 1px 3px rgba(15,23,42,.05);overflow:hidden;transition:border-color .15s ease,box-shadow .15s ease}
        .gateway-compact-card.offline{--gw-accent:var(--dratek-status-bad-fg,#c62828)}
        .gateway-compact-card.unknown{--gw-accent:var(--dratek-status-warn-fg,#f59e0b)}
        .gateway-compact-card.is-busy{box-shadow:0 1px 3px rgba(15,23,42,.05),inset 0 0 0 1px color-mix(in srgb,var(--dratek-orange,#ff6b00) 30%,transparent)}
        .gateway-card-board{position:relative;display:grid;justify-items:center;align-content:center;gap:9px;padding:22px 14px 15px;border-bottom:1px solid var(--divider-color);background:radial-gradient(circle at 50% 30%,color-mix(in srgb,var(--gw-accent) 14%,transparent),transparent 72%),color-mix(in srgb,var(--gw-accent) 5%,transparent)}
        .gateway-card-board-art{display:grid;place-items:center;width:100%;min-height:140px}
        .gateway-card-board-art .board-preview{width:100%;height:auto;max-width:230px;filter:drop-shadow(0 6px 14px rgba(15,23,42,.18))}
        .gateway-card-chip{color:var(--secondary-text-color);font-size:13px;font-weight:700;letter-spacing:.06em;white-space:nowrap}
        .gateway-card-board .gateway-state{position:absolute;top:11px;right:11px}
        .gateway-card-body{display:grid;align-content:start;gap:9px;min-width:0;padding:12px 14px}
        .gateway-card-head{min-width:0}
        .gateway-card-title{min-width:0}
        .gateway-card-title strong,.gateway-card-title span{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
        .gateway-card-title strong{font-size:16px}
        .gateway-card-title span{margin-top:2px;color:var(--secondary-text-color);font-size:13px}
        .gateway-state{display:inline-flex;align-items:center;gap:6px;flex:0 0 auto;padding:5px 11px;border-radius:999px;background:var(--card-background-color);color:var(--gw-accent,var(--secondary-text-color));box-shadow:0 1px 5px rgba(15,23,42,.16);font-size:13px;font-weight:700}
        .gateway-state i{width:7px;height:7px;border-radius:50%;background:currentColor;box-shadow:0 0 0 3px color-mix(in srgb,currentColor 22%,transparent)}
        .gateway-routing-state{--gw-state:var(--secondary-text-color);display:grid;grid-template-columns:auto minmax(0,1fr);align-items:center;gap:10px;min-width:0;padding:10px 12px;border:1px solid;border-radius:var(--r-s)}
        .gateway-routing-state>ha-icon{--mdc-icon-size:24px}
        .gateway-routing-state small,.gateway-routing-state strong{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
        .gateway-routing-state small{font-size:13px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;opacity:.8}
        .gateway-routing-state strong{margin-top:2px;font-size:13px;font-weight:700}
        .gateway-routing-state.is-free{--gw-state:var(--dratek-status-ok-fg,#126c35)}
        .gateway-routing-state.is-busy{--gw-state:var(--dratek-orange-dark,#a84400)}
        .gateway-routing-state.is-free,.gateway-routing-state.is-busy,.gateway-routing-state.is-unavailable{border-color:color-mix(in srgb,var(--gw-state) 32%,transparent);background:color-mix(in srgb,var(--gw-state) 9%,transparent);color:var(--gw-state)}
        .gateway-routing-state.is-busy>ha-icon{animation:dratek-upload-pulse 1s ease-in-out infinite}
        .gateway-facts{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:7px 12px;min-width:0}
        .gateway-fact{display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:8px;min-width:0}
        .gateway-fact>ha-icon{--mdc-icon-size:18px;color:var(--secondary-text-color);opacity:.8}
        .gateway-fact>div{min-width:0}
        .gateway-fact small,.gateway-fact strong{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
        .gateway-fact small{color:var(--secondary-text-color);font-size:13px;font-weight:700;text-transform:uppercase;letter-spacing:.04em}
        .gateway-fact strong{margin-top:2px;font-size:13px}
        .gateway-fact strong em{color:var(--secondary-text-color);font-size:13px;font-style:normal;font-weight:600}
        .gateway-fact-signal{display:inline-flex;align-items:center;gap:6px}
        .gateway-fact-ok{--mdc-icon-size:16px;color:var(--dratek-status-ok-fg,#16803c);vertical-align:-2px}
        .gateway-fact-open{width:26px;height:26px;min-height:26px;display:grid;place-items:center;flex:0 0 auto;padding:0;border:0;border-radius:7px;background:transparent;color:var(--secondary-text-color);box-shadow:none;cursor:pointer}
        .gateway-fact-open:hover:not(:disabled){transform:none;background:color-mix(in srgb,var(--dratek-teal,#009999) 13%,transparent);color:var(--dratek-teal-dark,#007f83)}
        .gateway-fact-open ha-icon{--mdc-icon-size:16px}
        .gateway-diagnostics{border:1px solid var(--divider-color);border-radius:var(--r-s);background:var(--secondary-background-color)}
        .gateway-diagnostics summary{display:flex;align-items:center;gap:6px;padding:7px 10px;color:var(--secondary-text-color);font-size:13px;font-weight:700;cursor:pointer;list-style:none}
        .gateway-diagnostics summary::-webkit-details-marker{display:none}
        .gateway-diagnostics summary ha-icon{--mdc-icon-size:16px}
        .gateway-diagnostics-caret{margin-left:auto;transition:transform .15s ease}
        .gateway-diagnostics[open] .gateway-diagnostics-caret{transform:rotate(180deg)}
        .gateway-diagnostic-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:8px;padding:0 10px 10px}
        .gateway-diagnostic-grid span{display:grid;grid-template-columns:auto minmax(0,1fr);align-items:center;gap:7px;min-width:0}
        .gateway-diagnostic-grid span.has-action{grid-template-columns:auto minmax(0,1fr) auto}
        .gateway-diagnostic-grid span>ha-icon{--mdc-icon-size:16px;color:var(--secondary-text-color);opacity:.8}
        .gateway-diagnostic-grid small,.gateway-diagnostic-grid strong{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
        .gateway-diagnostic-grid small{color:var(--secondary-text-color);font-size:13px;font-weight:700;text-transform:uppercase}
        .gateway-diagnostic-grid strong{margin-top:1px;font-size:13px}
        /* Jediná pojmenovaná akce je OTA, protože nese stav firmwaru. Zbytek je
           ikonová lišta - pět stejně velkých tlačítek dřív zabíralo 145 px. */
        .gateway-card-actions{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;min-width:0;padding:10px 13px;border-top:1px solid var(--divider-color);background:var(--secondary-background-color)}
        .gateway-ota-action{min-height:32px;padding:6px 13px;font-size:13px}
        .gateway-ota-action ha-icon{--mdc-icon-size:16px}
        .gateway-icon-actions{display:flex;align-items:center;gap:2px;flex:0 0 auto}
        .gateway-icon-action{width:32px;height:32px;min-height:32px;display:grid;place-items:center;padding:0;border:0;border-radius:8px;background:transparent;color:var(--secondary-text-color);box-shadow:none;cursor:pointer;transition:background-color .15s ease,color .15s ease}
        .gateway-icon-action ha-icon{--mdc-icon-size:18px}
        .gateway-icon-action:hover:not(:disabled){transform:none;background:color-mix(in srgb,var(--dratek-teal,#009999) 13%,transparent);color:var(--dratek-teal-dark,#007f83)}
        .gateway-icon-action.is-danger:hover:not(:disabled){background:color-mix(in srgb,var(--dratek-status-bad-fg,#c62828) 14%,transparent);color:var(--dratek-status-bad-fg,#c62828)}
        .gateway-icon-action:disabled{opacity:.35;cursor:not-allowed}
        @media(max-width:1050px){.gateway-workspace{grid-template-columns:minmax(0,1fr)}.gateway-workspace-tabs{position:static;height:auto;overflow:visible;grid-template-columns:repeat(3,minmax(0,1fr))}.gateway-workspace-tabs button.active:before{display:none}}
        @media(max-width:900px){.gateway-card-grid{grid-template-columns:minmax(0,1fr)}}
        @media(max-width:640px){.gateway-workspace-tabs{grid-template-columns:minmax(0,1fr)}.gateway-workspace-content{padding:10px}}
        @media(max-width:560px){.gateway-card-board{padding:16px 12px 12px}.gateway-card-board-art{min-height:104px}.gateway-card-board-art .board-preview{max-width:180px}.gateway-view-head{align-items:stretch}.gateway-view-actions{width:100%}.gateway-view-actions button{flex:1}}
        @keyframes spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}.spin{animation:spin 1.2s linear infinite}
        .gateway-panel{padding:16px;border:1px solid var(--divider-color);border-radius:14px;background:var(--secondary-background-color);box-shadow:0 2px 8px rgba(0,0,0,.03)}
        .gateway-empty{display:flex;align-items:center;gap:13px}.gateway-empty>span{width:46px;height:46px;display:grid;place-items:center;border-radius:var(--r-m);background:rgba(0,162,165,.1);color:var(--dratek-teal)}.gateway-empty h2,.gateway-empty p{margin:0}.gateway-empty p{margin-top:3px;color:var(--secondary-text-color);font-size:13px}.gateway-empty button{margin-left:auto}
        
        .gateway-hero-head{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:14px;padding:16px 18px;border:1px solid var(--divider-color);border-radius:14px;background:linear-gradient(135deg,var(--card-background-color),var(--secondary-background-color))}
        .gateway-hero-title{display:flex;align-items:center;gap:12px;min-width:0}
        .hero-icon-badge{width:44px;height:44px;display:grid;place-items:center;flex:0 0 auto;border-radius:var(--r-s);background:linear-gradient(135deg,rgba(0,162,165,.18),rgba(0,162,165,.06));color:var(--dratek-teal,#009999)}
        .hero-icon-badge ha-icon{--mdc-icon-size:24px}
        .gateway-hero-title h2{margin:0;font-size:15px;font-weight:700;color:var(--primary-text-color)}
        .gateway-hero-title p{margin:2px 0 0;font-size:13px;color:var(--secondary-text-color)}
        .refresh-ports-btn{min-height:38px;padding:8px 14px;border-radius:var(--r-s);font-weight:700}

        .gateway-alert-card{margin-bottom:14px;padding:16px;border:1px solid rgba(245,158,11,.35);border-left:5px solid #f59e0b;border-radius:var(--r-m);background:linear-gradient(180deg,rgba(245,158,11,.07),rgba(245,158,11,.02))}
        .alert-icon-wrap{width:36px;height:36px;display:grid;place-items:center;flex:0 0 auto;border-radius:var(--r-s);background:rgba(245,158,11,.18);color:var(--dratek-ink-warn,#b26a00)}
        .alert-icon-wrap ha-icon{--mdc-icon-size:24px}

        .gateway-setup-grid{display:grid;grid-template-columns:minmax(300px,1.05fr) minmax(320px,1fr);gap:14px}
        .gateway-step-header{display:flex;align-items:center;gap:10px;margin:4px 0 14px}
        .gateway-step-header:not(:first-child){margin-top:20px;padding-top:16px;border-top:1px solid var(--divider-color)}
        .step-num{width:28px;height:28px;display:grid;place-items:center;flex:0 0 auto;border-radius:8px;background:linear-gradient(135deg,var(--dratek-teal,#009999),#007a7a);color:#fff;font-size:13px;font-weight:700;box-shadow:0 2px 6px rgba(0,153,153,.25)}
        .gateway-step-header strong,.gateway-step-header small{display:block}
        .gateway-step-header strong{font-size:13px;font-weight:700;color:var(--primary-text-color)}
        .gateway-step-header small{color:var(--secondary-text-color);font-size:13px;margin-top:1px}

        .field-with-icon{position:relative;display:flex;align-items:center}
        .field-with-icon .field-icon{position:absolute;left:10px;--mdc-icon-size:18px;color:var(--dratek-teal,#009999);pointer-events:none}
        .field-with-icon select,.field-with-icon input{width:100%;padding:9px 10px 9px 34px;border:1px solid var(--divider-color);border-radius:8px;background:var(--card-background-color);color:var(--primary-text-color);font-size:13px;font-weight:600;transition:border-color .15s ease,box-shadow .15s ease}
        .field-with-icon select:focus,.field-with-icon input:focus{outline:0;border-color:var(--dratek-teal,#009999);box-shadow:0 0 0 2px rgba(0,153,153,.18)}
        .port-picker-hint{display:flex;align-items:center;gap:5px;margin-top:6px;color:var(--secondary-text-color);font-size:13px;font-weight:600}
        .port-picker-hint ha-icon{--mdc-icon-size:16px;color:var(--dratek-teal,#009999);flex:0 0 auto}

        .board-picker-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
        .board-card{position:relative;display:grid;grid-template-rows:auto auto minmax(0,1fr) auto;gap:10px;padding:12px;border:1px solid var(--divider-color);border-radius:var(--r-m);background:var(--card-background-color);transition:all .15s ease}
        .board-card:hover{border-color:rgba(0,153,153,.4);transform:translateY(-1px);box-shadow:0 4px 12px rgba(0,0,0,.04)}
        .board-card.is-selected{border-color:var(--dratek-teal,#009999);box-shadow:0 0 0 2px var(--dratek-teal,#009999),0 6px 16px rgba(0,153,153,.15);background:linear-gradient(180deg,var(--card-background-color),color-mix(in srgb,var(--dratek-teal,#009999) 4%,transparent))}
        .board-card-visual{display:grid;place-items:center;height:94px;padding:6px;border:1px solid var(--divider-color);border-radius:var(--r-m);background:var(--secondary-background-color)}
        .board-card-info{min-width:0}
        .board-card-info strong{display:block;font-size:13px;font-weight:700;color:var(--primary-text-color)}
        .board-subtitle{display:block;margin-top:3px;color:var(--secondary-text-color);font-size:13px;line-height:1.3}
        .board-specs-pill{display:inline-block;margin-top:6px;padding:3px 7px;border-radius:6px;background:var(--secondary-background-color);border:1px solid var(--divider-color);color:var(--secondary-text-color);font-size:13px;font-weight:700}
        .board-card-actions{margin-top:2px}
        .board-option-pick{width:100%;min-height:34px;display:flex;align-items:center;justify-content:center;gap:6px;padding:6px 12px;border-radius:9px;font-size:13px;font-weight:700;transition:all .15s ease}
        .board-option-pick ha-icon{--mdc-icon-size:16px}
        .board-option-pick.primary{background:var(--dratek-teal,#009999);color:#fff;border-color:var(--dratek-teal,#009999)}
        
        .gateway-form-fields{display:grid;gap:10px}
        .gateway-form-fields .field label{display:flex;align-items:center;gap:6px;color:var(--secondary-text-color);font-size:13px;font-weight:700}
        .gateway-form-fields .field label ha-icon{--mdc-icon-size:16px;color:var(--dratek-teal,#009999)}
        .gateway-form-fields input{padding:9px 11px;border-radius:8px;border:1px solid var(--divider-color);background:var(--card-background-color);color:var(--primary-text-color);font-size:13px;font-weight:600}
        .gateway-form-fields input:focus{outline:0;border-color:var(--dratek-teal,#009999);box-shadow:0 0 0 2px rgba(0,153,153,.18)}

        .gateway-install-actions{display:grid;gap:10px}
        .gateway-cta-primary{width:100%;min-height:48px;display:flex;align-items:center;justify-content:center;gap:12px;padding:10px 18px;border:0;border-radius:var(--r-s);background:linear-gradient(135deg,var(--dratek-teal,#009999) 0%,#006b6e 100%);color:#fff;box-shadow:0 4px 14px rgba(0,153,153,.25);cursor:pointer;transition:transform .15s ease,box-shadow .15s ease}
        .gateway-cta-primary:hover:not(:disabled){transform:translateY(-1px);box-shadow:0 6px 18px rgba(0,153,153,.35)}
        .gateway-cta-primary:disabled{opacity:.45;cursor:not-allowed;box-shadow:none;transform:none}
        .gateway-cta-primary ha-icon{--mdc-icon-size:28px}
        .gateway-cta-primary span{display:grid;text-align:left}
        .gateway-cta-primary strong{font-size:13px;font-weight:700;line-height:1.2}
        .gateway-cta-primary small{font-size:13px;opacity:.88;font-weight:600}

        .gateway-install-sub-actions{display:grid;grid-template-columns:1fr 1fr;gap:8px}
        .gateway-install-sub-actions button{min-height:36px;border-radius:var(--r-s);font-size:13px;font-weight:700}

        .gateway-install-placeholder{display:flex;align-items:center;gap:14px;margin-top:14px;padding:14px 16px;border:1px dashed rgba(0,162,165,.35);border-radius:var(--r-m);background:var(--card-background-color);transition:all .15s ease}
        .gateway-install-placeholder.is-busy{border-style:solid;border-color:var(--dratek-teal,#009999);background:linear-gradient(135deg,var(--card-background-color),rgba(0,162,165,.06))}
        .placeholder-icon-wrap{width:42px;height:42px;display:grid;place-items:center;flex:0 0 auto;border-radius:var(--r-s);background:rgba(0,162,165,.1);color:var(--dratek-teal,#009999)}
        .placeholder-icon-wrap ha-icon{--mdc-icon-size:24px}
        .placeholder-info{min-width:0;display:grid;gap:2px}
        .placeholder-info strong{font-size:12px;font-weight:700;color:var(--primary-text-color)}
        .board-target-tag{display:inline-flex;align-items:center;gap:4px;font-size:13px;font-weight:700;color:var(--dratek-teal,#009999)}
        .board-target-tag ha-icon{--mdc-icon-size:16px}
        .placeholder-info small{color:var(--secondary-text-color);font-size:9px}

        /* USB a síť jsou v užším levém sloupci. Výběr desky a finální instalace
           dostávají větší pravou část panelu. */
        .gateway-create-block{display:flex;flex-direction:column;gap:14px;min-height:0;width:100%}
        .gateway-create-block .gateway-hero-head{display:flex;align-items:center;justify-content:space-between;gap:14px;padding:12px 16px;border-radius:14px;background:linear-gradient(135deg,var(--card-background-color),color-mix(in srgb,var(--dratek-teal,#009999) 6%,var(--card-background-color)));border:1px solid var(--divider-color)}
        .gateway-create-block .hero-icon-badge{width:40px;height:40px;border-radius:var(--r-s);background:var(--dratek-teal,#009999);color:#fff;display:grid;place-items:center;box-shadow:0 4px 12px rgba(0,153,153,.25)}.gateway-create-block .hero-icon-badge ha-icon{--mdc-icon-size:24px}
        .gateway-create-block .gateway-hero-title{display:flex;align-items:center;gap:12px}
        .gateway-create-block .gateway-hero-title h2{font-size:15px;margin:0;font-weight:700}.gateway-create-block .gateway-hero-title p{font-size:13px;margin:2px 0 0;color:var(--secondary-text-color)}
        .gateway-create-block .refresh-ports-btn{min-height:38px;padding:8px 14px;font-size:13px;border-radius:var(--r-s)}
        .gateway-step-rail{display:flex;align-items:center;justify-content:center;flex:0 0 auto;gap:0;padding:2px 4px}
        .gateway-step-rail span{display:grid;place-items:center;flex:0 0 auto;width:24px;height:24px;border-radius:50%;background:var(--secondary-background-color);color:var(--secondary-text-color);font-size:10.5px;font-weight:700;border:1px solid var(--divider-color);transition:background-color .15s ease,color .15s ease,border-color .15s ease}
        .gateway-step-rail span.is-done{background:var(--dratek-teal,#009999);border-color:var(--dratek-teal,#009999);color:#fff}
        .gateway-step-rail span.is-done ha-icon{--mdc-icon-size:16px}
        .gateway-step-rail span.is-final{background:var(--dratek-orange,#ff6b00);border-color:var(--dratek-orange,#ff6b00);color:#fff}
        .gateway-step-rail i{flex:1 1 32px;max-width:52px;height:2px;background:var(--divider-color);transition:background-color .15s ease}
        .gateway-step-rail i.is-done{background:var(--dratek-teal,#009999)}
        .gateway-alert-compact{display:grid;grid-template-columns:auto minmax(0,1fr);align-items:center;gap:10px;margin:0;padding:10px 14px;border-left-width:4px;border-radius:var(--r-m)}
        .gateway-alert-compact .alert-icon-wrap{width:32px;height:32px;border-radius:8px}.gateway-alert-compact .alert-icon-wrap ha-icon{--mdc-icon-size:18px}
        .gateway-alert-compact strong,.gateway-alert-compact small{display:block}.gateway-alert-compact strong{font-size:13px}.gateway-alert-compact small{margin-top:2px;color:var(--secondary-text-color);font-size:13px;line-height:1.35}
        /* Blokovane USB nese cely vyklad duvodu i postupu, takze na rozdil od
           ostatnich kompaktnich hlasek je to odstavcovy text - ikona patri
           nahoru k nadpisu, ne na svisly stred nekolika radku. */
        .gateway-alert-usb{align-items:start}
        .gateway-alert-usb .alert-icon-wrap{margin-top:1px}
        .gateway-alert-usb ol.gateway-alert-steps{margin:6px 0 0;padding-left:18px;display:flex;flex-direction:column;gap:5px}
        .gateway-alert-usb ol.gateway-alert-steps li{color:var(--secondary-text-color);font-size:13px;line-height:1.4}
        .gateway-alert-usb ol.gateway-alert-steps li strong{display:inline;font-size:13px;color:var(--primary-text-color)}
        .gateway-alert-usb .gateway-alert-origin{display:block;margin:5px 0 2px;padding:5px 8px;border-radius:6px;background:rgba(15,23,42,.06);border:1px solid var(--divider-color,#e2e8f0);font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:13px;color:var(--primary-text-color);word-break:break-all;user-select:all}
        .gateway-alert-usb ol.gateway-alert-steps code{padding:1px 4px;border-radius:4px;background:rgba(15,23,42,.06);font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;user-select:all}
        .gateway-create-block .gateway-setup-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:14px;min-height:0;align-items:start;width:100%;box-sizing:border-box}
        .gateway-create-block .gateway-setup-column{display:flex;flex-direction:column;gap:14px;min-width:0;width:100%;box-sizing:border-box}
        .gateway-create-block .gateway-setup-section,.gateway-create-block .gateway-install-panel{min-width:0;width:100%;box-sizing:border-box;padding:14px 16px;border:1px solid var(--divider-color);border-radius:14px;background:var(--card-background-color);box-shadow:0 3px 14px rgba(15,23,42,.04)}
        .gateway-create-block .gateway-step-header{display:flex;align-items:center;gap:10px;margin:0 0 12px;padding:0;border:0}
        .gateway-create-block .step-num{width:26px;height:26px;border-radius:8px;font-size:13px;font-weight:700;background:var(--dratek-teal,#009999);color:#fff;display:grid;place-items:center;flex:0 0 auto}
        .gateway-create-block .gateway-step-header strong{font-size:13px;display:block}.gateway-create-block .gateway-step-header small{font-size:13px;color:var(--secondary-text-color);display:block;margin-top:1px}
        .gateway-create-block .gateway-port-form{display:block;width:100%;box-sizing:border-box}.gateway-create-block .gateway-port-form .field{display:grid;gap:6px;margin:0;width:100%;box-sizing:border-box}
        .gateway-create-block .field-with-icon select{padding-top:10px;padding-bottom:10px;padding-left:36px;font-size:13px;border-radius:var(--r-s);width:100%;box-sizing:border-box}
        .gateway-create-block .port-picker-hint{display:flex;align-items:flex-start;gap:6px;margin-top:4px;padding:8px 10px;border-radius:8px;background:var(--secondary-background-color);font-size:13px;line-height:1.3;box-sizing:border-box}.gateway-create-block .port-picker-hint ha-icon{--mdc-icon-size:16px;flex:0 0 auto}.gateway-create-block .port-picker-hint.is-ready{color:var(--dratek-status-ok-fg,#16803c)}.gateway-create-block .port-picker-hint.is-empty{color:var(--dratek-status-warn-fg,#b45309)}
        .gateway-create-block .board-picker-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px;width:100%;box-sizing:border-box}
        .gateway-create-block .board-card{display:flex;flex-direction:column;justify-content:space-between;gap:8px;padding:12px;border-radius:var(--r-m);border:2px solid var(--divider-color);background:var(--secondary-background-color);transition:all .15s ease;cursor:pointer;box-sizing:border-box}
        .gateway-create-block .board-card:hover{border-color:var(--dratek-teal,#009999);background:color-mix(in srgb,var(--dratek-teal,#009999) 4%,var(--secondary-background-color));transform:translateY(-1px)}
        .gateway-create-block .board-card.active{border-color:var(--dratek-teal,#009999);background:color-mix(in srgb,var(--dratek-teal,#009999) 8%,var(--card-background-color));box-shadow:0 0 0 1px var(--dratek-teal,#009999),0 4px 16px rgba(0,153,153,.15)}
        .gateway-create-block .board-card-visual{width:100%;height:auto;min-height:72px;display:grid;place-items:center;padding:8px;border-radius:var(--r-m);background:var(--card-background-color);box-sizing:border-box}
        .gateway-create-block .board-preview{max-height:80px;object-fit:contain}
        .gateway-create-block .board-card-info{padding:2px 0}
        .gateway-create-block .board-card-info strong{font-size:13px;display:block;color:var(--primary-text-color)}.gateway-create-block .board-subtitle{display:block;margin-top:2px;font-size:13px;color:var(--secondary-text-color)}
        .gateway-create-block .board-option-pick{min-height:34px;padding:7px 10px;border-radius:8px;font-size:13px;font-weight:700;display:flex;align-items:center;justify-content:center;gap:6px;pointer-events:none;box-sizing:border-box}
        .gateway-create-block .gateway-form-fields{display:flex;flex-direction:column;gap:10px;width:100%;box-sizing:border-box}
        .gateway-create-block .gateway-form-fields .field{display:grid;gap:4px;margin:0;width:100%;box-sizing:border-box}
        .gateway-create-block .gateway-form-fields .field label{font-size:13px;font-weight:700;display:flex;align-items:center;gap:5px;color:var(--secondary-text-color)}
        .gateway-create-block .gateway-form-fields .field label ha-icon{--mdc-icon-size:16px;color:var(--dratek-teal,#009999)}
        .gateway-create-block .gateway-form-fields input{width:100%;min-height:38px;padding:9px 12px;font-size:13px;border-radius:var(--r-s);border:1px solid var(--divider-color);background:var(--secondary-background-color);color:var(--primary-text-color);box-sizing:border-box}
        .gateway-create-block .gateway-form-fields input:focus{border-color:var(--dratek-teal,#009999);outline:none;background:var(--card-background-color);box-shadow:0 0 0 2px rgba(0,153,153,.2)}
        .gateway-create-block .gateway-install-panel{background:linear-gradient(145deg,var(--card-background-color),color-mix(in srgb,var(--dratek-teal,#009999) 4%,var(--card-background-color)));border-left:4px solid var(--dratek-orange,#ff6b00)}
        .gateway-create-block .gateway-install-overview{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px;margin-bottom:12px;width:100%;box-sizing:border-box}
        .gateway-create-block .gateway-install-placeholder{display:flex;align-items:center;gap:12px;padding:12px 14px;border-radius:var(--r-m);border:1px solid var(--divider-color);background:var(--card-background-color);box-sizing:border-box}
        .gateway-create-block .placeholder-icon-wrap{width:42px;height:42px;border-radius:var(--r-s);background:color-mix(in srgb,var(--dratek-teal,#009999) 12%,var(--card-background-color));color:var(--dratek-teal,#009999);display:grid;place-items:center;flex:0 0 auto}
        .gateway-create-block .placeholder-icon-wrap ha-icon{--mdc-icon-size:24px}
        .gateway-create-block .placeholder-info>small{font-size:8.5px;font-weight:700;text-transform:uppercase;letter-spacing:.05em;color:var(--secondary-text-color);display:block}
        .gateway-create-block .placeholder-info strong{font-size:13px;display:block;color:var(--primary-text-color);margin:2px 0}
        .gateway-create-block .board-target-tag{display:inline-flex;align-items:center;gap:4px;font-size:13px;color:var(--secondary-text-color)}.gateway-create-block .placeholder-info .board-target-tag ha-icon{--mdc-icon-size:16px}
        .gateway-install-checks{display:grid;align-content:center;gap:6px;padding:10px 12px;border:1px solid var(--divider-color);border-radius:var(--r-m);background:var(--secondary-background-color);box-sizing:border-box}
        .gateway-install-checks span{display:flex;align-items:center;gap:7px;min-width:0;color:var(--secondary-text-color);font-size:13px;font-weight:700}.gateway-install-checks span ha-icon{--mdc-icon-size:16px;flex:0 0 auto}.gateway-install-checks span.is-ready{color:var(--dratek-status-ok-fg,#16803c)}.gateway-install-checks span.is-missing{color:var(--dratek-status-warn-fg,#b45309)}
        .gateway-create-block .gateway-install-actions{display:flex;flex-direction:column;gap:10px;width:100%;box-sizing:border-box}
        .gateway-create-block .gateway-cta-primary{min-height:58px;display:flex;align-items:center;justify-content:flex-start;gap:12px;padding:12px 18px;border-radius:var(--r-s);border:none;background:linear-gradient(135deg,var(--dratek-teal,#009999),#007a7a);color:#fff;font-weight:700;cursor:pointer;box-shadow:0 6px 20px rgba(0,153,153,.28);transition:all .15s ease;box-sizing:border-box;width:100%}
        .gateway-create-block .gateway-cta-primary:hover:not(:disabled){transform:translateY(-2px);box-shadow:0 8px 24px rgba(0,153,153,.36);filter:brightness(1.06)}
        .gateway-create-block .gateway-cta-primary:disabled{opacity:.45;cursor:not-allowed;box-shadow:none;transform:none}
        .gateway-create-block .gateway-cta-primary>ha-icon{--mdc-icon-size:28px;flex:0 0 auto}
        .gateway-create-block .gateway-cta-primary span{display:flex;flex-direction:column;text-align:left}
        .gateway-create-block .gateway-cta-primary strong{font-size:13px;letter-spacing:.02em}.gateway-create-block .gateway-cta-primary small{font-size:13px;opacity:.88;font-weight:600;margin-top:1px}
        .gateway-create-block .gateway-cta-arrow{margin-left:auto;--mdc-icon-size:20px!important}
        .gateway-create-block .gateway-install-sub-actions{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:10px;width:100%;box-sizing:border-box}
        .gateway-create-block .gateway-install-sub-actions button{min-height:48px;display:flex;align-items:center;gap:10px;padding:8px 12px;border-radius:var(--r-s);border:1px solid var(--divider-color);background:var(--card-background-color);text-align:left;cursor:pointer;transition:all .15s ease;box-sizing:border-box;width:100%}
        .gateway-create-block .gateway-install-sub-actions button:hover:not(:disabled){border-color:var(--dratek-teal,#009999);background:var(--secondary-background-color)}
        .gateway-create-block .gateway-install-sub-actions button>ha-icon{--mdc-icon-size:20px;color:var(--dratek-teal,#009999);flex:0 0 auto}
        .gateway-create-block .gateway-install-sub-actions button span{display:flex;flex-direction:column}
        .gateway-create-block .gateway-install-sub-actions button strong{font-size:13px;color:var(--primary-text-color)}.gateway-create-block .gateway-install-sub-actions button small{font-size:13px;color:var(--secondary-text-color)}
        .gateway-create-block .gateway-route-section{margin-bottom:14px}
        .gateway-create-block .gateway-route-section .step-num ha-icon{--mdc-icon-size:16px}
        .gateway-route-picker{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:10px;width:100%;box-sizing:border-box}
        .gateway-route-card{display:grid;gap:8px;padding:12px 14px;border-radius:var(--r-m);border:2px solid var(--divider-color);background:var(--secondary-background-color);color:var(--primary-text-color);text-align:left;cursor:pointer;transition:border-color .15s ease,background-color .15s ease,transform .15s ease;box-sizing:border-box}
        .gateway-route-card:hover:not(:disabled){border-color:var(--dratek-teal,#009999);background:color-mix(in srgb,var(--dratek-teal,#009999) 4%,var(--secondary-background-color));transform:translateY(-1px)}
        .gateway-route-card:disabled{opacity:.45;cursor:not-allowed;transform:none}
        .gateway-route-card.is-selected{border-color:var(--dratek-teal,#009999);background:color-mix(in srgb,var(--dratek-teal,#009999) 8%,var(--card-background-color));box-shadow:0 0 0 1px var(--dratek-teal,#009999),0 4px 16px rgba(0,153,153,.15)}
        .gateway-route-card small{font-size:13px;line-height:1.35;color:var(--secondary-text-color)}
        @media(max-width:920px){.gateway-create-block .gateway-setup-grid{grid-template-columns:1fr}}

        .gateway-terminal-window{width:100%;box-sizing:border-box;margin-top:12px;border:1px solid #30363d;border-radius:14px;background:#0d1117;overflow:hidden;box-shadow:0 12px 32px rgba(0,0,0,.35)}
        .terminal-header{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 16px;background:#161b22;border-bottom:1px solid #21262d;box-sizing:border-box}
        .terminal-dots{display:flex;align-items:center;gap:7px}
        .terminal-dots i{width:11px;height:11px;border-radius:50%;display:inline-block}
        .terminal-dots i:nth-child(1){background:#ff5f56}.terminal-dots i:nth-child(2){background:#ffbd2e}.terminal-dots i:nth-child(3){background:#27c93f}
        .terminal-title{display:flex;align-items:center;gap:8px;color:#8b949e;font-size:13px;font-weight:700;font-family:ui-monospace,SFMono-Regular,Consolas,monospace}
        .terminal-title ha-icon{--mdc-icon-size:16px;color:var(--dratek-teal,#009999)}
        .terminal-status-msg{display:flex;align-items:center;gap:10px;padding:12px 16px;font-size:13px;font-weight:700;border-bottom:1px solid #21262d;box-sizing:border-box}
        .terminal-status-msg ha-icon{--mdc-icon-size:20px;flex:0 0 auto}
        .terminal-status-msg.good{background:rgba(16,185,129,.12);color:#34d399}.terminal-status-msg.warn{background:rgba(245,158,11,.12);color:#fbbf24}.terminal-status-msg.bad{background:rgba(239,68,68,.14);color:#f87171}
        .terminal-facts{display:flex;flex-wrap:wrap;gap:12px;padding:10px 16px;background:#161b22;border-bottom:1px solid #21262d;font-size:13px;color:#8b949e;box-sizing:border-box}
        .terminal-facts span{display:inline-flex;align-items:center;gap:5px}
        .terminal-facts ha-icon{--mdc-icon-size:16px;color:var(--dratek-teal,#009999)}
        .gateway-log{margin:0;padding:16px;background:#090d13;color:#e6edf3;font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:13px;line-height:1.55;max-height:360px;min-height:140px;overflow-y:auto;white-space:pre-wrap;border-radius:0;box-sizing:border-box}
        @media(max-width:520px){.board-picker-grid{grid-template-columns:1fr}.gateway-install-sub-actions{grid-template-columns:1fr}}
        @media(max-width:520px){.board-picker-grid{grid-template-columns:1fr}.gateway-install-sub-actions{grid-template-columns:1fr}}

.empty-state{min-height:280px;display:grid;place-items:center;text-align:center;gap:9px;color:var(--secondary-text-color)}.empty-state h2{color:var(--primary-text-color);font-size:18px;text-transform:none;letter-spacing:0;margin:0}
.left,.right{position:sticky;top:12px}.template-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px;max-height:282px;overflow:auto;padding-right:2px}.template-hero .template-grid{grid-template-columns:repeat(auto-fill,minmax(155px,1fr));max-height:none;overflow:visible;padding-right:0}.template-card{min-height:76px;display:grid;grid-template-columns:34px 1fr;align-items:center;text-align:left;gap:9px;padding:9px;border:1px solid var(--divider-color);background:linear-gradient(180deg,var(--card-background-color),var(--secondary-background-color));color:var(--primary-text-color);box-shadow:none}.template-card ha-icon{color:var(--primary-color);--mdc-icon-size:28px}.template-card strong{display:block;font-size:13px;line-height:1.2}.template-card span{display:block;font-size:13px;color:var(--secondary-text-color);font-weight:700;text-transform:uppercase;margin-top:2px}.template-card:hover:not(:disabled){border-color:var(--primary-color);background:var(--secondary-background-color)}
.icon-btn{min-height:42px;padding:7px;font-size:16px;display:grid;place-items:center}.panel-divider{height:1px;background:var(--divider-color);margin:14px 0}.layout-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px}.layout-btn{min-height:58px;display:grid;place-items:center;border:1px solid var(--divider-color);background:var(--card-background-color);color:var(--primary-text-color);box-shadow:none}.layout-btn.active{background:var(--primary-color);color:var(--text-primary-color,#fff);border-color:var(--primary-color)}
.workspace{min-height:590px;overflow:auto;display:grid;place-items:center;background:linear-gradient(45deg,rgba(127,127,127,.08) 25%,transparent 25%),linear-gradient(-45deg,rgba(127,127,127,.08) 25%,transparent 25%);background-size:18px 18px;border:0;padding:34px}
        canvas{background:#fff;box-shadow:0 20px 54px rgba(0,0,0,.24);touch-action:none}.field{display:grid;gap:5px;margin-bottom:10px}.field label{color:var(--secondary-text-color);font-size:13px;font-weight:700}.field small{color:var(--secondary-text-color);font-size:13px;line-height:1.35}.field input,.field select,.field textarea,#deviceSelect{width:100%;box-sizing:border-box;border:1px solid var(--divider-color);border-radius:var(--r-s);background:var(--card-background-color);color:var(--primary-text-color);padding:8px;font:inherit}.field textarea{resize:vertical;min-height:62px}.row{display:grid;grid-template-columns:1fr 1fr;gap:8px}.entity-source{display:grid;gap:9px;margin:0;padding:11px;border:1px solid rgba(0,162,165,.24);border-radius:var(--r-s);background:rgba(0,162,165,.045)}.entity-source .field{margin:0}.entity-source ha-selector{display:block;width:100%;margin-top:2px}.entity-source-title{display:flex;align-items:center;gap:8px}.entity-source-title>ha-icon{color:var(--dratek-teal)}.entity-source-title strong,.entity-source-title small{display:block}.entity-source-title small{margin-top:1px;color:var(--secondary-text-color);font-size:9px}.entity-source-divider{display:flex;align-items:center;gap:7px;color:var(--secondary-text-color);font-size:8px;text-transform:uppercase}.entity-source-divider:before,.entity-source-divider:after{content:"";height:1px;flex:1;background:var(--divider-color)}.entity-auto-update{display:flex;align-items:center;gap:7px;font-size:10px;font-weight:700}.entity-auto-update input{width:16px;height:16px;accent-color:var(--dratek-teal)}.entity-current{display:grid;grid-template-columns:auto minmax(0,1fr);gap:8px;align-items:start;padding:9px;border-radius:var(--r-s);background:var(--card-background-color);font-size:12px}.entity-current ha-icon{color:var(--dratek-ink-ok,#16803c)}.entity-current.is-empty ha-icon{color:var(--secondary-text-color)}.entity-current strong,.entity-current small{display:block;overflow-wrap:anywhere}.entity-current small{color:var(--secondary-text-color);margin-top:2px}
        table{width:100%;border-collapse:collapse;font-size:13px}th,td{text-align:left;padding:8px;border-bottom:1px solid var(--divider-color);vertical-align:top}th{color:var(--secondary-text-color);font-size:13px;text-transform:uppercase}pre{overflow:auto;background:#111827;color:#e5e7eb;border-radius:8px;padding:12px;font-size:13px;line-height:1.45;max-height:320px;white-space:pre-wrap}.gateway-log{max-height:260px;min-height:96px;overflow-y:auto}.send-result{margin-top:10px}.ota-progress{height:9px;background:var(--secondary-background-color);border:1px solid var(--divider-color);border-radius:999px;overflow:hidden;margin:11px 0}.ota-progress span{display:block;height:100%;background:#0f766e;transition:width .15s ease}.format-help{display:grid;grid-template-columns:auto minmax(0,1fr);gap:9px;margin-top:9px;padding:10px;border:1px solid rgba(22,128,60,.3);border-radius:var(--r-s);background:rgba(22,128,60,.08);font-size:12px;line-height:1.45}.format-help ha-icon{color:var(--dratek-ink-ok,#16803c)}.format-help code{display:block;margin-top:4px;white-space:normal;overflow-wrap:anywhere}.modal-backdrop{position:fixed;inset:0;background:rgba(0,0,0,.42);z-index:var(--dratek-z-modal,400);display:grid;place-items:center;padding:24px}
        .section-title{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:12px}.inspector-empty{padding:18px;border:1px dashed var(--divider-color);border-radius:8px;color:var(--secondary-text-color);text-align:center;background:var(--secondary-background-color)}
.layout-menu{left:410px;min-width:340px}.layout-menu-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px}.layout-menu-button{min-height:76px;display:grid;place-items:center;background:var(--secondary-background-color);color:var(--primary-text-color);box-shadow:none}.layout-menu-button.active{background:#16803c;color:#fff}.template-dialog{width:min(980px,100%)}.template-dialog .template-grid{grid-template-columns:repeat(auto-fill,minmax(170px,1fr));max-height:none;overflow:visible}
        @media(max-width:1180px){.left,.right{position:static;grid-column:auto}.tabbar{width:100%}.tab{flex:1}.workspace{min-height:420px}}@media(max-width:1050px){.gateway-setup-grid{grid-template-columns:1fr}}
        @media(max-width:700px){.gateway-empty{align-items:flex-start;flex-wrap:wrap}.gateway-empty button{width:100%;margin-left:0}.gateway-install-actions{grid-template-columns:1fr}.gateway-install-actions button:first-child{grid-column:auto}}
        @media(max-width:720px){.ribbon{flex-wrap:wrap}.route{grid-template-columns:auto minmax(0,1fr) auto}.gateway-health{grid-template-columns:1fr}.topbar{align-items:flex-start}.brand{align-items:flex-start;flex-direction:column;gap:7px}.header-brand-logo{width:min(72vw,290px);max-height:none}.brand-description{padding-left:0;border-left:0}.brand-description strong,.brand-description span{white-space:normal}}
        .layout-menu{left:205px}
        @media(max-width:720px){.device-preview-wrap{min-height:88px}}.device-preview-wrap{display:grid;place-items:center;min-height:0;margin:2px 0;padding:0;border-radius:0;background:none}.device-preview-screen{position:absolute;inset:10% 12%;width:auto;height:auto;overflow:hidden;border:1px solid rgba(0,0,0,.2);background:#fff;box-shadow:inset 0 0 4px rgba(0,0,0,.13)}.device-preview-empty{font-size:13px}.device-preview-empty ha-icon{--mdc-icon-size:18px}
        @media(max-width:720px){}
        .display-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(360px,1fr));gap:18px}.display-health{display:grid;grid-template-columns:.8fr .8fr 1.4fr;gap:8px}
        @media(max-width:620px){.display-grid{grid-template-columns:1fr}.display-health{grid-template-columns:1fr 1fr}}
        @media(max-width:620px){.display-health{grid-template-columns:1fr 1fr}}
        .display-health{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}
        .display-settings-page{display:grid;gap:14px}.display-settings-name-button{width:28px;height:28px;min-height:28px;display:grid;place-items:center;padding:0;border:0;border-radius:7px;background:transparent;color:var(--secondary-text-color);box-shadow:none}.display-settings-name-button:hover:not(:disabled){transform:none;background:rgba(0,155,155,.09);color:var(--dratek-teal-dark,#007c7c)}.display-settings-name-button.is-save{background:var(--dratek-teal,#009b9b);color:#fff}.display-settings-name-input{box-sizing:border-box;width:min(100%,260px);min-width:130px;height:31px;padding:4px 8px;border:1.5px solid var(--dratek-teal,#009b9b);border-radius:7px;background:var(--card-background-color);color:var(--primary-text-color);font-size:16px;font-weight:700;outline:none}.display-templates-inline{display:grid;gap:14px}
.display-template-grid{display:grid;grid-template-columns:repeat(5,minmax(150px,1fr));gap:12px}.display-template-card{position:relative;display:grid;grid-template-rows:minmax(210px,1fr) auto;gap:0;min-width:0;padding:0;overflow:hidden;border:1px solid var(--divider-color);border-radius:var(--r-m);background:var(--card-background-color);color:var(--primary-text-color);box-shadow:0 5px 16px rgba(15,23,42,.06);text-align:left;cursor:default}.display-template-card:hover{transform:none;filter:none}.display-template-preview{position:relative;display:grid;grid-template-rows:auto 66px auto auto 1fr;align-items:center;justify-items:center;gap:5px;min-height:210px;padding:13px 12px 0;background:#fff;color:#101010}.display-template-preview>strong{color:#df1f1f;font-size:20px}.display-template-preview>small{font-size:9px;color:#222}
.display-template-empty{min-height:190px;display:grid;place-items:center;align-content:center;gap:7px;padding:24px;border:1px dashed var(--divider-color);border-radius:var(--r-m);background:var(--card-background-color);color:var(--secondary-text-color);text-align:center}.display-template-empty ha-icon{--mdc-icon-size:32px;color:var(--dratek-teal,#009b9b)}.display-template-empty strong{color:var(--primary-text-color);font-size:13px}.display-template-empty span{font-size:13px}
        .display-template-editor-page{display:grid;gap:14px}.display-template-editor-layout{display:grid;grid-template-columns:minmax(180px,240px) minmax(420px,1fr) minmax(200px,280px);grid-template-rows:540px 150px;gap:12px;align-items:stretch}.display-template-editor-panel{min-height:0;background:var(--card-background-color)}.display-template-editor-left{grid-column:1;grid-row:1/3;min-height:0;overflow:auto}.display-template-editor-right{grid-column:3;grid-row:1/3}.display-template-editor-canvas{grid-column:2;grid-row:1;display:grid;place-items:stretch;min-width:0;min-height:0;padding:0;background:transparent}.display-template-editor-stage{width:100%;min-height:490px;display:grid;place-items:center;border:1px dashed rgba(0,155,155,.32);border-radius:11px;background:var(--card-background-color)}
        .display-template-grid{grid-template-columns:repeat(6,minmax(0,1fr));gap:11px}.display-template-card{grid-template-rows:auto 300px auto;align-content:start;justify-items:center;padding:0}.display-template-preview{box-sizing:border-box;display:block;width:150px;min-height:300px;margin-top:7px;padding:0;border:2px solid #111;background:#fff}.display-template-variable-count{position:absolute;right:7px;top:9px;padding:4px 7px;border-radius:999px;background:#fff;color:var(--dratek-teal-dark,#007c7c);box-shadow:0 1px 4px rgba(0,0,0,.12);font-size:7px;font-weight:700;line-height:1.1;text-transform:uppercase}
        
        
        
        
        
        
        
        
        
        
        
        
        
        
        
        
        
        
        
        
        /* Modrý pás názvu je o pixel širší než vnitřek karty a jeho okraje
           se oříznou obalem. Stejně tak zůstane správně zarovnaná Wi-Fi karta
           s vloženým SVG QR kódem. */
        .template-editor-panel-heading{display:grid;grid-template-columns:34px minmax(0,1fr);align-items:center;gap:9px;padding-bottom:11px;border-bottom:1px solid var(--divider-color)}
        .template-editor-panel-heading>ha-icon{width:34px;height:34px;display:grid;place-items:center;border-radius:9px;background:rgba(0,155,155,.1);color:var(--dratek-teal-dark,#007c7c);--mdc-icon-size:20px}
        .template-editor-panel-heading strong,.template-editor-panel-heading small{display:block}.template-editor-panel-heading strong{font-size:12px}.template-editor-panel-heading small{margin-top:2px;color:var(--secondary-text-color);font-size:8px;line-height:1.3}
        .template-layout-options{display:grid;gap:7px;margin-top:12px}.template-layout-options button{justify-content:flex-start;min-height:38px;border:1px solid var(--divider-color);background:var(--card-background-color);color:var(--primary-text-color);box-shadow:none;font-size:13px}.template-layout-options button.is-active{border-color:var(--dratek-teal,#009b9b);background:rgba(0,155,155,.1);color:var(--dratek-teal-dark,#007c7c)}.template-layout-options ha-icon{--mdc-icon-size:18px}
        .template-secondary-picker{display:grid;gap:6px;margin-top:14px}.template-secondary-picker>span{color:var(--secondary-text-color);font-size:13px;font-weight:700;text-transform:uppercase;letter-spacing:.05em}.template-secondary-picker select{width:100%;min-height:38px;padding:7px 9px;border:1px solid var(--divider-color);border-radius:8px;background:var(--card-background-color);color:var(--primary-text-color);font-size:13px}
        .display-template-editor-canvas{align-items:stretch;padding:0}.display-template-preview-card{box-sizing:border-box;width:100%;height:540px;min-height:540px;display:grid;grid-template-rows:auto minmax(0,1fr);overflow:hidden;border:1px solid var(--divider-color);border-radius:12px;background:var(--card-background-color);box-shadow:0 8px 24px rgba(15,23,42,.08)}
.template-preview-zoom,.display-template-orientation{display:flex;align-items:center;gap:0;padding:3px;border:1px solid var(--divider-color);border-radius:999px;background:var(--secondary-background-color);box-shadow:inset 0 1px 3px rgba(15,23,42,.08)}.template-preview-zoom button,.display-template-orientation button{width:39px;height:31px;min-height:31px;padding:0;border:0;border-radius:999px;background:transparent;color:var(--secondary-text-color);box-shadow:none}.template-preview-zoom button:hover:not(:disabled),.display-template-orientation button:hover:not(:disabled){transform:none;background:rgba(0,155,155,.09);color:var(--dratek-teal-dark,#007c7c)}.template-preview-zoom-value{width:52px!important;font-size:9px;font-weight:700}.display-template-orientation button.is-active{background:var(--dratek-teal,#009b9b);color:#fff;box-shadow:0 2px 6px rgba(0,155,155,.25)}.template-preview-zoom ha-icon,.display-template-orientation ha-icon{--mdc-icon-size:20px}
        .display-template-editor-stage{box-sizing:border-box;height:486px;min-height:0;overflow:auto;padding:28px;background:radial-gradient(circle at 50% 34%,#fff,rgba(0,155,155,.055));border:0;border-radius:0}
        .display-template-surface{position:relative;min-width:0;min-height:0;display:grid;place-items:center;overflow:hidden;border:1px solid #111;background:#fff;color:#090909}.template-option-settings{display:grid;gap:7px;margin:10px 0}.template-option-switch{display:grid;grid-template-columns:18px minmax(0,1fr);align-items:start;gap:8px;padding:9px 10px;border:1px solid var(--divider-color);border-radius:var(--r-s);background:var(--secondary-background-color);cursor:pointer}.template-option-switch.is-active{border-color:var(--dratek-orange,#ff6b00);background:rgba(255,107,0,.08)}.template-option-switch input{width:16px;height:16px;margin:1px 0 0;accent-color:var(--dratek-orange,#ff6b00)}.template-option-switch strong,.template-option-switch small{display:block}.template-option-switch strong{font-size:10px}.template-option-switch small{margin-top:2px;color:var(--secondary-text-color);font-size:7px;line-height:1.35}.template-picker-help{color:var(--secondary-text-color);font-size:7px;line-height:1.35}.template-icon-setting{display:grid;gap:7px}.template-icon-current{width:100%;min-height:44px;display:grid;grid-template-columns:30px minmax(0,1fr) 18px;align-items:center;gap:9px;padding:6px 9px;border:1px solid var(--divider-color);border-radius:var(--r-s);background:var(--card-background-color);color:var(--primary-text-color);box-shadow:none;text-align:left;cursor:pointer}.template-icon-current:hover,.template-icon-current.is-open{border-color:var(--dratek-teal);background:rgba(0,155,155,.055)}.template-icon-current>ha-icon:first-child{--mdc-icon-size:28px;color:var(--primary-text-color)}.template-icon-current>ha-icon:last-child{--mdc-icon-size:18px;color:var(--secondary-text-color)}.template-icon-current strong,.template-icon-current small{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.template-icon-current strong{font-size:11px}.template-icon-current small{margin-top:2px;color:var(--secondary-text-color);font-size:9px}.template-icon-gallery{display:grid;grid-template-columns:repeat(auto-fill,minmax(64px,1fr));gap:5px;max-height:232px;overflow:auto;padding:7px;border:1px solid var(--divider-color);border-radius:var(--r-s);background:var(--card-background-color)}.template-icon-choice{min-height:56px;display:grid;grid-template-rows:auto auto;place-items:center;gap:3px;padding:5px 3px;border:1px solid transparent;border-radius:var(--r-s);background:var(--secondary-background-color);color:var(--primary-text-color);box-shadow:none;cursor:pointer}.template-icon-choice:hover{border-color:var(--dratek-teal);background:rgba(0,155,155,.08)}.template-icon-choice.is-selected{border-color:var(--dratek-orange,#ff6b00);background:rgba(255,107,0,.1)}.template-icon-choice ha-icon{--mdc-icon-size:24px}.template-icon-choice span{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:7px;font-weight:700;color:var(--secondary-text-color)}.template-plate-setting{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px}.template-plate-choice{min-height:56px;display:grid;grid-template-rows:auto auto;place-items:center;gap:4px;padding:6px 3px;border:1px solid var(--divider-color);border-radius:8px;background:var(--card-background-color);color:var(--primary-text-color);box-shadow:none;cursor:pointer}.template-plate-choice:hover{border-color:var(--dratek-teal)}.template-plate-choice.is-selected{border-color:var(--dratek-orange,#ff6b00);box-shadow:0 0 0 2px rgba(255,107,0,.18)}.template-plate-choice i{width:26px;height:26px;border:1px solid rgba(0,0,0,.28);border-radius:6px}.template-plate-choice span{font-size:8px;font-weight:700;color:var(--secondary-text-color)}.template-plate-help{color:var(--secondary-text-color);font-size:7px;line-height:1.35}
.template-layout-heading{margin-top:16px;padding-top:14px;border-top:1px solid var(--divider-color)}
        .template-editor-tools{display:grid}.template-editor-tool-group{display:grid;gap:7px;margin-top:11px}.template-editor-tool-group>small,.template-editor-layers>small{color:var(--secondary-text-color);font-size:7px;font-weight:700;text-transform:uppercase;letter-spacing:.06em}
        .template-editor-tool-grid{display:grid;grid-template-columns:1fr 1fr;gap:6px}.template-editor-tool-grid button{min-height:48px;display:grid;grid-template-columns:22px minmax(0,1fr);justify-content:start;padding:7px;border:1px solid var(--divider-color);background:var(--card-background-color);color:var(--primary-text-color);box-shadow:none;font-size:8px;text-align:left}.template-editor-tool-grid button:hover{border-color:var(--dratek-teal,#009b9b);background:rgba(0,155,155,.08)}.template-editor-tool-grid ha-icon{color:var(--dratek-teal-dark,#007c7c);--mdc-icon-size:20px}
        .template-editor-icon-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:5px}.template-editor-icon-grid button{min-width:0;min-height:36px;padding:4px;border:1px solid var(--divider-color);background:var(--card-background-color);color:#111;box-shadow:none}.template-editor-icon-grid ha-icon{--mdc-icon-size:20px}
        .template-editor-layers{display:grid;gap:5px;margin-top:13px}.template-editor-layers>div{display:grid;grid-template-columns:19px minmax(0,1fr) 24px;align-items:center;gap:5px;padding:5px 6px;border:1px solid var(--divider-color);border-radius:var(--r-s);background:var(--secondary-background-color);font-size:8px}.template-editor-layers>div>ha-icon{--mdc-icon-size:16px;color:var(--dratek-teal-dark,#007c7c)}.template-editor-layers button{width:24px;height:24px;min-height:24px;padding:0;background:transparent;color:var(--secondary-text-color);box-shadow:none}.template-editor-layers button ha-icon{--mdc-icon-size:16px}
        .display-template-editor-stage{position:relative}
        /* Náhled používá stejný fyzický rámeček, boční kód a proporce jako
           karty displejů na hlavní stránce. Mění se pouze obsah obrazovky. */
        .template-physical-preview{box-sizing:border-box;width:100%;height:100%;min-height:0;padding:18px;background:transparent;box-shadow:none}.template-physical-preview .device-preview-fit{width:min(100%,var(--preview-width));max-height:430px;transform:none;transform-origin:center;transition:none;will-change:transform}.template-designer-screen{box-shadow:none!important}.template-device-layout{width:100%;height:100%;display:grid;grid-template-columns:repeat(var(--layout-columns,1),minmax(0,1fr));grid-template-rows:repeat(var(--layout-rows,1),minmax(0,1fr));background:#fff}.template-device-layout.layout-side-by-side{grid-template-columns:1fr 1fr}.template-device-layout.layout-stacked{grid-template-rows:1fr 1fr}
        .display-grid-layout-controls{display:grid;gap:10px;width:100%;box-sizing:border-box;padding:11px;border:1px solid var(--divider-color);border-radius:var(--r-m);background:var(--card-background-color)}.display-grid-layout-controls>header{display:grid;grid-template-columns:32px minmax(0,1fr);align-items:center;gap:9px}.display-grid-layout-controls>header>span{width:32px;height:32px;display:grid;place-items:center;border-radius:9px;background:rgba(0,155,155,.1);color:var(--dratek-teal-dark,#007c7c)}.display-grid-layout-controls>header ha-icon{--mdc-icon-size:20px}.display-grid-layout-controls>header strong,.display-grid-layout-controls>header small{display:block}.display-grid-layout-controls>header strong{font-size:11px}.display-grid-layout-controls>header small{margin-top:2px;color:var(--secondary-text-color);font-size:8px;line-height:1.35}.display-grid-layout-mini{width:40px;height:28px;display:grid;grid-template-columns:repeat(var(--layout-columns,1),minmax(0,1fr));grid-template-rows:repeat(var(--layout-rows,1),minmax(0,1fr));gap:2px;padding:3px;box-sizing:border-box;border:1px solid rgba(15,23,42,.35);border-radius:5px;background:#fff}.display-grid-layout-mini i{display:block;min-width:0;min-height:0;border-radius:1px;background:rgba(0,155,155,.3)}
        .template-device-layout.layout-mixed-5,.display-grid-layout-mini.layout-mixed-5{grid-template-columns:repeat(6,minmax(0,1fr));grid-template-rows:repeat(3,minmax(0,1fr))}.template-device-layout.layout-mixed-5>.template-display-slot:nth-child(1),.display-grid-layout-mini.layout-mixed-5>i:nth-child(1){grid-column:1/4;grid-row:1}.template-device-layout.layout-mixed-5>.template-display-slot:nth-child(2),.display-grid-layout-mini.layout-mixed-5>i:nth-child(2){grid-column:4/7;grid-row:1}.template-device-layout.layout-mixed-5>.template-display-slot:nth-child(3),.display-grid-layout-mini.layout-mixed-5>i:nth-child(3){grid-column:1/3;grid-row:2/4}.template-device-layout.layout-mixed-5>.template-display-slot:nth-child(4),.display-grid-layout-mini.layout-mixed-5>i:nth-child(4){grid-column:3/5;grid-row:2/4}.template-device-layout.layout-mixed-5>.template-display-slot:nth-child(5),.display-grid-layout-mini.layout-mixed-5>i:nth-child(5){grid-column:5/7;grid-row:2/4}
        .display-grid-layout-picker{position:relative;z-index:1}.display-grid-layout-picker.is-open{z-index:calc(var(--dratek-z-menu,200) + 2)}.display-grid-layout-trigger{position:relative;width:100%;min-height:51px;display:grid;grid-template-columns:46px minmax(0,1fr) 20px;align-items:center;gap:9px;padding:8px 9px;border:1px solid var(--divider-color);border-radius:var(--r-s);background:var(--secondary-background-color);color:var(--primary-text-color);box-shadow:none;text-align:left}.display-grid-layout-trigger:hover,.display-grid-layout-trigger:focus-visible,.display-grid-layout-picker.is-open .display-grid-layout-trigger{transform:none;border-color:var(--dratek-teal,#009b9b);background:rgba(0,155,155,.07)}.display-grid-layout-trigger>span{display:grid;gap:1px;min-width:0}.display-grid-layout-trigger small{color:var(--secondary-text-color);font-size:7px;font-style:normal;font-weight:700;text-transform:uppercase;letter-spacing:.05em}.display-grid-layout-trigger strong,.display-grid-layout-trigger em{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.display-grid-layout-trigger strong{font-size:10px}.display-grid-layout-trigger em{color:var(--secondary-text-color);font-size:7px;font-style:normal}.display-grid-layout-trigger>ha-icon{--mdc-icon-size:18px;color:var(--dratek-teal-dark,#007c7c);pointer-events:none}.display-grid-layout-trigger .display-grid-layout-mini{width:44px;height:31px}.display-grid-layout-menu-scrim{position:fixed;z-index:var(--dratek-z-menu,200);inset:0;width:100%;height:100%;min-height:0;padding:0;border:0;border-radius:0;background:transparent;box-shadow:none}.display-grid-layout-menu-scrim:hover{transform:none;background:transparent}.display-grid-layout-popup{position:absolute;z-index:calc(var(--dratek-z-menu,200) + 1);top:calc(100% + 7px);left:0;right:0;display:grid;gap:5px;max-height:min(430px,65vh);overflow:auto;padding:7px;border:1px solid var(--divider-color);border-radius:var(--r-m);background:var(--card-background-color);box-shadow:0 14px 34px rgba(15,23,42,.22)}.display-grid-layout-popup-option{width:100%;min-height:51px;display:grid;grid-template-columns:46px minmax(0,1fr) 20px;align-items:center;gap:9px;padding:7px 8px;border:1px solid transparent;border-radius:var(--r-s);background:transparent;color:var(--primary-text-color);box-shadow:none;text-align:left}.display-grid-layout-popup-option:hover,.display-grid-layout-popup-option:focus-visible{transform:none;border-color:rgba(0,155,155,.35);background:rgba(0,155,155,.07)}.display-grid-layout-popup-option.is-active{border-color:var(--dratek-teal,#009b9b);background:rgba(0,155,155,.12)}.display-grid-layout-popup-option>span{display:grid;gap:2px;min-width:0}.display-grid-layout-popup-option strong,.display-grid-layout-popup-option small{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.display-grid-layout-popup-option strong{font-size:9px}.display-grid-layout-popup-option small{color:var(--secondary-text-color);font-size:7px}.display-grid-layout-popup-option>ha-icon{visibility:hidden;--mdc-icon-size:18px;color:var(--dratek-teal-dark,#007c7c)}.display-grid-layout-popup-option.is-active>ha-icon{visibility:visible}.display-grid-layout-popup-option.is-active .display-grid-layout-mini i{background:var(--dratek-teal,#009b9b)}.display-template-drop-zones{display:block;gap:0}.display-template-drop-zone{position:absolute;box-sizing:border-box;transform:scale(.965);transform-origin:center}.display-template-drop-zone>b{width:24px;height:24px;display:grid;place-items:center;border-radius:50%;background:rgba(255,255,255,.9);color:var(--dratek-orange-dark,#d95700);font-size:10px;box-shadow:0 2px 7px rgba(15,23,42,.18)}.display-template-drop-zone.is-target>b{background:var(--dratek-orange,#ff6b00);color:#fff}.template-placement-preview{position:relative;display:block;width:104px;flex:0 0 104px}.template-placement-preview .template-placement-slot{position:absolute;box-sizing:border-box;display:block;overflow:hidden;border:1px solid rgba(15,23,42,.3)}.template-placement-preview .template-placement-slot>b{position:absolute;z-index:4;right:2px;top:2px;width:16px;height:16px;display:grid;place-items:center;border-radius:50%;background:rgba(255,255,255,.9);color:#111;font-size:8px;line-height:1}.template-placement-preview .template-placement-slot.is-incoming>b{background:var(--dratek-orange,#ff6b00);color:#fff}.template-placement-option.is-slot{align-items:center}
        .template-display-slot{position:relative;min-width:0;min-height:0;overflow:hidden;background:#fff}.template-designer-screen .display-template-surface{position:absolute;z-index:2;left:var(--template-item-x,9%);top:var(--template-item-y,9%);width:82%;height:82%;display:block;overflow:hidden;border:1px solid rgba(17,17,17,.5);background:#fff;cursor:grab;touch-action:none;user-select:none;transition:outline-color .15s ease,box-shadow .15s ease}.template-designer-screen .display-template-surface:hover{border-color:var(--dratek-teal,#009b9b)}.template-designer-screen .display-template-surface.is-selected{z-index:4;outline:2px dashed var(--dratek-teal,#009b9b);outline-offset:2px;box-shadow:0 0 0 4px rgba(0,155,155,.14)}.template-designer-screen .display-template-surface.is-dragging{cursor:grabbing;transition:none}.template-dithered-preview{position:absolute;inset:0;z-index:6;width:100%;height:100%;image-rendering:pixelated;image-rendering:-moz-crisp-edges;image-rendering:crisp-edges}.template-designer-screen .display-template-surface.is-full-bleed{left:0;top:0;width:100%;height:100%;border:0;cursor:default;touch-action:auto}.template-designer-screen .display-template-surface.is-auto-fit{position:static!important;left:auto!important;top:auto!important;margin:0!important;width:100%!important;height:100%!important;cursor:default!important;touch-action:auto!important;border:0!important}
        .template-canvas-selection-label{position:absolute;z-index:18;left:3px;top:3px;display:none;max-width:calc(100% - 6px);overflow:hidden;padding:2px 4px;border-radius:3px;background:var(--dratek-teal,#009b9b);color:#fff;font-size:6px;font-weight:700;line-height:1.2;text-overflow:ellipsis;white-space:nowrap;pointer-events:none}.template-canvas-item.is-selected>.template-canvas-selection-label{display:block}.template-canvas-item.is-selected:after{content:"";position:absolute;z-index:19;right:2px;bottom:2px;width:5px;height:5px;border:1px solid #fff;background:var(--dratek-teal,#009b9b);box-shadow:0 0 0 1px var(--dratek-teal,#009b9b);pointer-events:none}
        .template-editor-overlays{position:absolute;z-index:12;inset:0;pointer-events:none}.template-overlay{position:absolute;transform:translate(-50%,-50%);color:#111}.template-overlay-text{padding:2px 4px;background:#fff;font-size:10px;font-weight:700;white-space:pre-wrap}.template-overlay-shape{width:25%;height:20%;border:3px solid #111;background:transparent}.template-overlay-shape.is-circle{width:18%;border-radius:50%}.template-overlay-line{width:34%;height:3px;background:#e31b1b}.template-overlay-icon ha-icon{--mdc-icon-size:32px;color:#111}.template-overlay-image{width:30%;height:34%;display:grid;place-items:center}.template-overlay-image img{display:block;max-width:100%;max-height:100%;object-fit:contain;image-rendering:pixelated}
        .display-template-editor-stage .template-responsive-preview{pointer-events:auto}.template-editable-part{cursor:move;touch-action:none;transform-origin:center;transition:outline-color .15s ease}.template-editable-part:hover{outline:1px dashed rgba(0,155,155,.7);outline-offset:1px}.template-editable-part.is-selected{position:relative;z-index:15;outline:2px dashed var(--dratek-orange,#ff6b00);outline-offset:2px}
        /* Široké varianty vycházejí ze stejného DOM, ikon a barev jako vysoké
           karty. Prvky se pouze přeskupí do horizontální mřížky. */
        
        
        
        
        
        .display-template-card{grid-template-rows:auto 300px auto auto}.display-template-card-action{box-sizing:border-box;width:calc(100% - 18px);min-height:32px;display:flex;align-items:center;justify-content:center;gap:6px;margin:2px 9px 10px;padding:6px 8px;border:1px solid rgba(0,155,155,.36);border-radius:8px;background:rgba(0,155,155,.08);color:var(--dratek-teal-dark,#007c7c);font-size:13px;font-weight:700;text-align:center}.display-template-card-action ha-icon{--mdc-icon-size:16px}.display-template-card.is-used{border-color:var(--ok);background:rgba(22,128,60,.08);box-shadow:0 0 0 2px rgba(22,128,60,.16),0 8px 20px rgba(15,23,42,.08)}.display-template-card.is-used .display-template-variable-count{color:var(--dratek-ink-ok,#16803c)}.display-template-card.is-used .display-template-card-action{border-color:var(--ok);background:#16803c;color:#fff}
        .display-template-editor-right-column{grid-column:3;grid-row:1/3;min-width:0;height:702px;max-height:702px;display:flex;flex-direction:column;gap:10px;overflow:hidden}.display-template-editor-right-column .display-template-editor-right{grid-column:auto;grid-row:auto;flex:1 1 0;min-height:0;overflow:auto}.display-template-send-button{width:100%;min-height:58px;display:grid;grid-template-columns:34px minmax(0,1fr);align-items:center;justify-content:start;gap:10px;padding:9px 12px;border:1px solid var(--dratek-orange,#ff6b00);border-radius:var(--r-s);background:var(--dratek-orange,#ff6b00);color:#fff;box-shadow:0 5px 14px rgba(255,107,0,.25);text-align:left}.display-template-send-button:hover:not(:disabled){background:var(--dratek-orange-dark,#d95700);border-color:var(--dratek-orange-dark,#d95700)}.display-template-send-button>ha-icon{--mdc-icon-size:24px}.display-template-send-button strong,.display-template-send-button small{display:block}.display-template-send-button strong{font-size:11px}.display-template-send-button small{margin-top:2px;color:#fff;font-size:8px}.display-template-send-button:disabled{opacity:.72}.display-template-send-button .spin{animation:template-send-spin .8s linear infinite}.template-send-result{display:grid;grid-template-columns:20px minmax(0,1fr);align-items:center;gap:7px;padding:8px 10px;border:1px solid;border-radius:var(--r-s);font-size:8px;font-weight:700;line-height:1.35}.template-send-result ha-icon{--mdc-icon-size:18px}.template-send-result.is-success{border-color:rgba(22,128,60,.35);background:rgba(22,128,60,.09);color:var(--dratek-ink-ok,#16803c)}.template-send-result.is-error{border-color:rgba(198,40,40,.35);background:rgba(198,40,40,.08);color:var(--dratek-ink-bad,#c62828)}@keyframes template-send-spin{to{transform:rotate(360deg)}}
.template-part-controls{display:grid;gap:9px;margin:12px 0;padding:11px;border:1px solid rgba(0,155,155,.3);border-radius:var(--r-s);background:rgba(0,155,155,.055)}.template-part-controls.is-empty{grid-template-columns:25px minmax(0,1fr);align-items:center}.template-part-controls>ha-icon,.template-part-controls-head>ha-icon{color:var(--dratek-teal-dark,#007c7c);--mdc-icon-size:24px}.template-part-controls strong,.template-part-controls small{display:block}.template-part-controls small{margin-top:2px;color:var(--secondary-text-color);font-size:13px;line-height:1.4}.template-part-controls-head{display:grid;grid-template-columns:25px minmax(0,1fr);align-items:center;gap:7px}.template-part-controls label{display:grid;gap:5px;color:var(--secondary-text-color);font-size:13px;font-weight:700}.template-part-controls label>span{display:flex;justify-content:space-between;gap:8px}.template-part-controls input[type=range]{width:100%;accent-color:var(--dratek-orange,#ff6b00)}.template-part-controls button{min-height:34px;background:var(--secondary-background-color);color:var(--primary-text-color);box-shadow:none;font-size:13px}
        .template-designer-screen .display-template-surface.size-small.format-narrow{width:46%;height:82%}.template-designer-screen .display-template-surface.size-small.format-wide{width:82%;height:46%}.template-designer-screen .display-template-surface.size-large.format-narrow{width:72%;height:94%}.template-designer-screen .display-template-surface.size-large.format-wide{width:94%;height:88%}.template-responsive-preview{display:block;width:100%;height:100%;overflow:visible;pointer-events:none}.template-responsive-preview foreignObject{overflow:hidden}.template-responsive-preview-body{width:100%;height:100%;overflow:hidden;background:#fff}
        .template-device-layout.layout-side-by-side .display-template-surface.size-small.format-narrow{width:88%;height:94%}.template-device-layout.layout-side-by-side .display-template-surface.size-small.format-wide{width:94%;height:78%}.template-device-layout.layout-stacked .display-template-surface.size-small.format-narrow{width:72%;height:94%}.template-device-layout.layout-stacked .display-template-surface.size-small.format-wide{width:94%;height:88%}
        .template-designer-screen .template-device-layout.is-small-display .display-template-surface{left:0;top:0;width:100%;height:100%;border:0}.template-device-layout.is-small-display .template-responsive-preview{width:100%;height:100%}
        .template-size-options{grid-template-columns:1fr 1fr}.template-size-options button{justify-content:center}.template-size-help{margin:9px 0 0;padding:9px;border-radius:8px;background:rgba(0,155,155,.07);color:var(--secondary-text-color);font-size:8px;line-height:1.45}.display-template-editor-right .template-layout-heading{margin-top:12px}
        .display-template-card-replace{grid-template-rows:auto 300px auto auto}
        .template-space-dialog-backdrop{z-index:var(--dratek-z-modal,400)}.template-space-dialog{width:min(560px,100%);display:grid;grid-template-columns:52px minmax(0,1fr);gap:14px;padding:20px;border:1px solid var(--divider-color);border-radius:var(--r-m);background:var(--card-background-color);box-shadow:0 28px 80px rgba(15,23,42,.38)}.template-space-dialog-icon{width:52px;height:52px;display:grid;place-items:center;border-radius:var(--r-s);background:rgba(255,107,0,.11);color:var(--dratek-orange-dark,#d95700)}.template-space-dialog-icon ha-icon{--mdc-icon-size:28px}.template-space-dialog small{color:var(--dratek-orange-dark,#d95700);font-size:9px;font-weight:700;text-transform:uppercase;letter-spacing:.05em}.template-space-dialog h2{margin-top:4px;color:var(--primary-text-color);font-size:18px;letter-spacing:0;text-transform:none}.template-space-dialog p{margin:10px 0 0;color:var(--secondary-text-color);font-size:12px;line-height:1.55}.template-space-dialog-actions{grid-column:1/-1;display:grid;grid-template-columns:1fr;gap:8px}
        .template-placement-options{grid-column:1/-1;display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:4px}.template-placement-option{display:flex;align-items:center;gap:10px;padding:8px 10px;border:1px solid var(--divider-color);border-radius:var(--r-s);background:var(--secondary-background-color);color:var(--primary-text-color);text-align:left;cursor:pointer;transition:border-color .15s ease,background .15s ease}.template-placement-option:hover,.template-placement-option:focus-visible{border-color:var(--dratek-teal,#009b9b);background:rgba(0,155,155,.08);outline:0}.template-placement-option-text{display:grid;gap:1px;min-width:0}.template-placement-option strong{font-size:11px}.template-placement-option small{color:var(--secondary-text-color);font-size:8px;line-height:1.35}.template-placement-option.is-full{grid-column:1/-1;background:rgba(0,155,155,.1);border-color:rgba(0,155,155,.4)}
        .template-placement-preview{position:relative;display:flex;flex:0 0 auto;width:60px;border-radius:6px;overflow:hidden;border:1px solid var(--divider-color);background:#fff}.template-placement-preview.layout-top,.template-placement-preview.layout-bottom,.template-placement-preview.layout-full{flex-direction:column}.template-placement-slot{position:relative;flex:1 1 50%;min-width:0;min-height:0;background:#fff;line-height:0}.template-placement-preview.layout-full .template-placement-slot{flex:1 1 100%}.template-placement-slot svg{display:block;width:100%;height:100%}.template-placement-slot.is-incoming{outline:2px solid var(--dratek-orange,#ff6b00);outline-offset:-2px;z-index:1}.template-placement-slot.is-existing{opacity:.55}
        /* A sectioned card, not the old single scrolling row: identity (icon,
           name, address) on its own line, then a clearly separated row of
           status tiles (battery, signal, resolution) - everything readable
           at once, nothing to horizontally scroll to see. */

.display-template-drop-panel{container-type:inline-size;position:sticky;top:var(--dratek-sticky-top,12px);z-index:2;display:grid;gap:12px;min-width:0;padding:14px;background:var(--primary-background-color,#edf2f2)}.display-template-drop-panel>header{display:flex;align-items:center;justify-content:space-between;gap:10px}.display-template-drop-panel>header small,.display-template-drop-panel>header strong{display:block}.display-template-drop-panel>header small{color:var(--dratek-teal-dark,#007c7c);font-size:8px;font-weight:700;text-transform:uppercase}.display-template-drop-panel>header strong{margin-top:2px;font-size:13px}.display-template-dropzone{position:relative;display:grid;place-items:center;min-height:440px;overflow:hidden;background:var(--card-background-color)}.display-template-drop-zones{position:absolute;z-index:20;display:grid;grid-template-columns:30% 1fr 30%;grid-template-rows:30% 1fr 30%;gap:4px;opacity:0;pointer-events:none;transition:opacity .15s ease}.display-template-dropzone.is-drag-over .display-template-drop-zones{opacity:1}.display-template-drop-zone{display:grid;place-items:center;border:2px dashed rgba(255,107,0,.5);border-radius:6px;color:var(--dratek-orange-dark,#d95700);transition:background .15s ease,border-color .15s ease,box-shadow .15s ease}.display-template-drop-zone ha-icon{--mdc-icon-size:18px}.display-template-drop-zone.is-target{background:rgba(255,107,0,.22);border-color:var(--dratek-orange,#ff6b00);box-shadow:inset 0 0 0 2px var(--dratek-orange,#ff6b00)}.display-template-drop-zone.is-top{grid-column:2;grid-row:1}.display-template-drop-zone.is-left{grid-column:1;grid-row:2}.display-template-drop-zone.is-full{grid-column:2;grid-row:2}.display-template-drop-zone.is-right{grid-column:3;grid-row:2}.display-template-drop-zone.is-bottom{grid-column:2;grid-row:3}.display-template-dropzone .template-physical-preview{box-sizing:border-box;min-height:0;padding:18px}.display-template-dropzone .template-physical-preview .device-preview-fit{max-height:390px}.display-template-dropzone>.device-preview-wrap{width:calc(100% - 28px)}.display-template-drop-controls{display:flex;align-items:center;justify-content:space-between;gap:8px}.display-template-drop-panel>.display-template-send-button{margin-top:1px}.display-template-library{position:relative;isolation:isolate;min-width:0;display:grid;gap:12px}.display-template-library .display-template-grid{position:relative;z-index:0;grid-template-columns:repeat(auto-fill,minmax(165px,1fr));gap:11px}.display-template-drag-card{cursor:grab;overflow:visible}.display-template-drag-card.is-dragging{opacity:.46;cursor:grabbing}.display-template-drag-card>.display-template-card-action{border:1px solid rgba(0,155,155,.36);cursor:pointer}
        .display-template-library .display-template-grid{grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:16px}.display-template-library .display-template-card{box-sizing:border-box;display:grid;grid-template-rows:auto minmax(315px,1fr) auto auto;align-content:stretch;justify-items:stretch;gap:10px;min-width:0;min-height:510px;padding:14px 14px 0;overflow:visible;border:1px solid var(--divider-color);border-radius:var(--r-l);background:var(--card-background-color);box-shadow:0 8px 28px rgba(15,23,42,.08);transition:border-color .15s ease,box-shadow .15s ease,transform .15s ease}.display-template-library .display-template-card:hover{transform:translateY(-2px);border-color:rgba(0,155,155,.44);box-shadow:0 14px 38px rgba(15,23,42,.12)}.display-template-library .display-template-card.is-used{border-color:var(--ok);box-shadow:0 0 0 2px rgba(22,128,60,.13),0 12px 34px rgba(15,23,42,.1)}.display-template-tile-header{display:grid;grid-template-columns:34px minmax(0,1fr) auto;align-items:center;gap:8px;min-width:0}.display-template-blank-card .display-template-tile-header{grid-template-columns:34px minmax(0,1fr) auto}.display-template-kind-icon{width:34px;height:34px;display:grid;place-items:center;border-radius:10px;background:rgba(0,155,155,.1);color:var(--dratek-teal-dark,#007c7c)}.display-template-kind-icon ha-icon{--mdc-icon-size:20px}.display-template-card.is-used .display-template-kind-icon{background:rgba(22,128,60,.12);color:var(--dratek-ink-ok,#16803c)}.display-template-tile-identity{min-width:0}.display-template-tile-identity strong,.display-template-tile-identity small{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.display-template-tile-identity strong{font-size:14px}.display-template-tile-identity small{margin-top:3px;color:var(--secondary-text-color);font-size:13px}.display-template-library .display-template-variable-count{position:static;align-self:center;padding:5px 7px;border-radius:999px;background:rgba(0,155,155,.09);color:var(--dratek-teal-dark,#007c7c);box-shadow:none;font-size:7px;font-weight:700;white-space:nowrap}.display-template-settings-shortcut{display:inline-flex;align-items:center;gap:4px;min-height:28px;padding:4px 7px;border:0;border-radius:8px;background:rgba(0,155,155,.09);box-shadow:none;color:var(--dratek-teal-dark,#007c7c);font-size:13px;font-weight:700;white-space:nowrap;cursor:pointer}.display-template-settings-shortcut:hover,.display-template-settings-shortcut:focus-visible{background:rgba(0,155,155,.17);outline:0}.display-template-settings-shortcut>ha-icon{--mdc-icon-size:16px}.display-template-delete-btn{position:relative;width:26px;height:26px;display:grid;place-items:center;border-radius:8px;border:0;background:transparent;color:var(--secondary-text-color);cursor:pointer;box-shadow:none;padding:0}.display-template-delete-btn:hover,.display-template-delete-btn:focus{background:rgba(212,20,20,.12);color:var(--dratek-ink-danger,#dc2626);outline:0}.display-template-delete-btn>ha-icon{--mdc-icon-size:18px}.display-template-tile-preview{position:relative;display:grid;place-items:center;min-height:315px;padding:10px;overflow:hidden;border-radius:13px;background:linear-gradient(145deg,rgba(127,127,127,.06),rgba(127,127,127,.015));cursor:pointer;transition:box-shadow .15s ease}.display-template-gear{position:absolute;top:8px;left:8px;z-index:3;width:34px;height:34px;display:grid;place-items:center;padding:0;border:1px solid var(--divider-color,#d8dfdf);border-radius:10px;background:var(--card-background-color,#fff);color:var(--secondary-text-color,#64727b);cursor:pointer;opacity:.9;box-shadow:0 2px 6px rgba(0,0,0,.14);transition:background .15s ease,color .15s ease,opacity .15s ease,transform .15s ease}.display-template-gear:hover,.display-template-gear:focus-visible{background:var(--dratek-teal,#009b9b);border-color:var(--dratek-teal,#009b9b);color:#fff;opacity:1;transform:rotate(30deg)}.display-template-gear ha-icon{--mdc-icon-size:20px;width:19px;height:19px}.display-template-tile-preview:hover,.display-template-tile-preview:focus-visible{box-shadow:inset 0 0 0 2px var(--dratek-teal,#009b9b);outline:0}.display-template-library .display-template-preview{display:block;width:150px;min-height:300px;margin:0;padding:0;border:2px solid #111;background:#fff}.display-template-tile-meta{min-width:0;border-top:1px solid var(--divider-color);padding-top:8px}.display-template-meta-row{display:flex;align-items:center;gap:7px;min-width:0}.display-template-variables-row{display:flex;align-items:center;gap:5px;min-width:0;padding:2px 1px}.display-template-variable-icon{flex:0 0 auto;display:grid;place-items:center;width:22px;height:22px;border-radius:50%;background:var(--secondary-background-color);color:var(--dratek-teal-dark,#007c7c)}.display-template-variable-icon ha-icon{--mdc-icon-size:16px}
        .display-template-variable-overflow{position:relative;flex:0 0 auto}.display-template-variable-overflow-badge{display:grid;place-items:center;width:22px;height:22px;border-radius:50%;background:rgba(0,155,155,.14);color:var(--dratek-teal-dark,#007c7c);font-size:7px;font-weight:700;cursor:default}.display-template-variable-overflow-menu{position:absolute;z-index:var(--dratek-z-menu,200);left:0;bottom:calc(100% + 6px);display:none;min-width:150px;max-width:220px;padding:8px 10px;border:1px solid var(--divider-color);border-radius:var(--r-m);background:var(--card-background-color);box-shadow:0 10px 26px rgba(15,23,42,.18);text-align:left}.display-template-variable-overflow:hover .display-template-variable-overflow-menu,.display-template-variable-overflow:focus-within .display-template-variable-overflow-menu{display:block}.display-template-variable-overflow-menu strong{display:block;margin-bottom:5px;color:var(--secondary-text-color);font-size:7px;font-weight:700;text-transform:uppercase;letter-spacing:.04em}.display-template-variable-overflow-menu ul{list-style:none;margin:0;padding:0;display:grid;gap:5px}.display-template-variable-overflow-menu li{display:flex;align-items:center;gap:6px;color:var(--primary-text-color);font-size:9px;white-space:nowrap}.display-template-variable-overflow-menu li ha-icon{--mdc-icon-size:16px;color:var(--dratek-teal-dark,#007c7c);flex:0 0 auto}.display-template-tile-actions{display:grid;grid-template-columns:1fr;margin:0 -14px;padding:0 14px 14px}.display-template-library .display-template-card-action{box-sizing:border-box;width:100%;min-height:36px;display:flex;align-items:center;justify-content:center;gap:6px;margin:0;padding:7px 10px;border:1px solid var(--dratek-teal,#009b9b);border-radius:var(--r-m);background:var(--dratek-teal,#009b9b);color:#fff;font-size:13px;font-weight:700;cursor:pointer}.display-template-library .display-template-card-action:hover{background:var(--dratek-teal-dark,#007c7c)}.display-template-library .display-template-card.is-used .display-template-card-action{border-color:var(--ok);background:#16803c}
        .display-template-tile-preview.is-landscape{min-height:190px}.display-template-tile-preview.is-landscape .display-template-preview{width:min(296px,100%);min-height:150px;aspect-ratio:296/150}
        .display-template-library .display-template-card.is-on-display{border-color:var(--ok);background:linear-gradient(145deg,rgba(104,211,145,.3),rgba(225,250,234,.72) 58%,var(--card-background-color));box-shadow:0 0 0 2px rgba(22,128,60,.17),0 14px 36px rgba(22,128,60,.15)}
        .display-template-card.is-config-empty{border-top:3px solid #d95700}.display-template-card.is-config-partial{border-top:3px solid #e0a300}.display-template-card.is-config-complete{border-top:3px solid #16803c}
        .display-template-broadcast-card{border-color:rgba(220,38,38,.45)!important;box-shadow:0 0 0 1px rgba(220,38,38,.12),0 8px 28px rgba(15,23,42,.08)!important}
        .display-template-broadcast-card .display-template-kind-icon.is-broadcast-icon{background:rgba(220,38,38,.12);color:var(--dratek-ink-danger,#dc2626)}
        .display-template-broadcast-warning{display:flex;align-items:center;gap:6px;color:var(--dratek-ink-danger,#dc2626);font-size:13px;font-weight:700;line-height:1.35}
        .display-template-broadcast-warning ha-icon{--mdc-icon-size:16px;flex:0 0 auto}
        .display-template-card-action.is-broadcast-action{border-color:var(--bad)!important;background:rgba(220,38,38,.08);color:var(--dratek-ink-danger,#dc2626);font-weight:700}
        .display-template-card-action.is-broadcast-action:hover:not([disabled]){background:#dc2626;color:#fff}
        .display-template-card-action.is-broadcast-action[disabled]{opacity:.6;cursor:progress}
        .display-template-config-status{flex:0 0 88px;width:88px;height:22px;min-height:22px;box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;gap:4px;padding:0 6px;border:0;border-radius:999px;background:rgba(127,127,127,.14);color:var(--primary-text-color);font-size:7px;line-height:1;font-weight:700;text-transform:uppercase;letter-spacing:.02em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;cursor:pointer;transition:filter .15s ease}.display-template-config-status:hover,.display-template-config-status:focus-visible{filter:brightness(0.93);outline:0}.display-template-config-status ha-icon{--mdc-icon-size:16px}.display-template-config-status.is-complete{background:rgba(22,128,60,.15);color:var(--dratek-ink-ok,#16803c)}.display-template-config-status.is-partial{background:rgba(224,163,0,.18);color:#8a5700}.display-template-config-status.is-empty{background:rgba(217,87,0,.15);color:var(--accent-ink)}
        .display-template-library .display-template-card.is-on-display:hover{border-color:var(--ok);background:linear-gradient(145deg,rgba(104,211,145,.38),rgba(225,250,234,.82) 58%,var(--card-background-color));box-shadow:0 0 0 3px rgba(22,128,60,.2),0 16px 40px rgba(22,128,60,.18)}
        .display-template-library .display-template-card.is-on-display .display-template-tile-preview{background:rgba(22,128,60,.08)}
        .display-template-library .display-template-card.is-on-display .display-template-kind-icon,.display-template-library .display-template-card.is-on-display .display-template-variable-count{background:rgba(22,128,60,.16);color:var(--dratek-ink-ok,#16803c)}
        .display-template-library .display-template-card.is-on-display .display-template-card-action{border-color:var(--ok);background:#16803c}
        @media(max-width:1280px){.display-template-grid{grid-template-columns:repeat(5,minmax(0,1fr))}}
        @media(max-width:1050px){.display-template-grid{grid-template-columns:repeat(4,minmax(0,1fr))}.display-template-editor-layout{grid-template-columns:170px minmax(360px,1fr) 190px}}
        @media(max-width:800px){.display-template-drop-panel{position:relative;top:auto}.display-template-dropzone{min-height:390px}.display-template-grid{grid-template-columns:repeat(2,minmax(140px,1fr))}.display-template-editor-layout{grid-template-columns:1fr;grid-template-rows:auto minmax(480px,auto) auto auto}.display-template-editor-left,.display-template-editor-canvas,.display-template-editor-right,.display-template-editor-right-column{grid-column:1;grid-row:auto;height:auto;max-height:none;overflow:visible}.display-template-editor-right-column .display-template-editor-right{flex:auto;overflow:visible}}
        @media(max-width:480px){.display-template-grid{grid-template-columns:1fr}}
        @media(max-width:380px){.display-health{grid-template-columns:1fr}}
        :host{--dratek-teal:#00a2a5;--dratek-teal-dark:#007f83;--dratek-orange:#ff6b00;--dratek-orange-dark:#d95700;--dratek-ink:#172033;--primary-color:var(--dratek-teal);--accent-color:var(--dratek-orange)}
        .page{background:linear-gradient(145deg,rgba(0,162,165,.045),transparent 34%,rgba(255,107,0,.035));border-radius:var(--r-l)}.topbar{border-top:4px solid var(--dratek-teal);border-radius:var(--r-m)}.brand h1{color:var(--dratek-teal-dark)}.version-badge{border-color:rgba(255,107,0,.35);background:rgba(255,107,0,.1);color:var(--dratek-orange-dark)}button{background:var(--dratek-teal)}.primary-action{background:var(--dratek-teal);border-color:var(--dratek-teal)}.tab.active{background:var(--dratek-teal)}.route ha-icon,.format-help ha-icon{color:var(--dratek-teal)}.route.preferred{border-color:var(--dratek-teal)}.layout-btn.active,.layout-menu-button.active{background:var(--dratek-teal);border-color:var(--dratek-teal)}.battery.high span{background:var(--dratek-teal)}.battery.medium span{background:var(--dratek-orange)}
.workspace{min-width:0;padding:32px;overflow:auto;background:linear-gradient(45deg,rgba(0,162,165,.055) 25%,transparent 25%),linear-gradient(-45deg,rgba(255,107,0,.045) 25%,transparent 25%);background-size:20px 20px}.designer-device-bezel{position:relative;display:inline-block;flex:0 0 auto;padding:var(--designer-frame-y) var(--designer-frame-x);border:8px solid #eee8e8;border-radius:18px;background:#fff;box-shadow:0 18px 46px rgba(23,32,51,.2),inset 0 0 0 1px rgba(0,0,0,.045)}.designer-device-screen{position:relative;overflow:hidden;border:1px solid rgba(0,0,0,.22);background:#fff;box-shadow:inset 0 0 5px rgba(0,0,0,.13)}.designer-device-screen canvas{display:block;background:#fff;box-shadow:none}
        @media(max-width:1280px){.workspace{padding:24px}}
        
        @media(max-width:980px){.workspace{min-height:430px}}
        @media(max-width:720px){.page{padding:10px}.workspace{min-height:330px;padding:18px}.designer-device-bezel{border-width:6px;border-radius:13px}}
        :host{--dratek-teal:#009999;--dratek-teal-dark:#007a7a;--dratek-orange:#ff6600;--dratek-orange-dark:#d95700}
/* Two shared ladders live on :host below.
   --dratek-ink-* are the accent inks: a dark green/amber/red literal reads on a
   light card but sinks into a dark one, so each family is declared once here
   and swapped for a light ink on the dark theme.
   --dratek-z-* are the stacking tiers. Only layers that actually compete are on
   them - sticky chrome, floating menus, full-surface scrims, modal dialogs -
   because a modal backdrop at 20 sat underneath a header at 40 and a scrim at
   80. Values below 10 order children inside one card and stay as they are.

   Status colours for the template and display card badges. They used to be
   hardcoded as a dark ink on a nearly transparent tint, which only works on a
   light card: on a dark theme the tint let the dark card through and the dark
   green/orange text on top of it was unreadable. Declaring them once here lets
   the dark theme swap in a light ink over a stronger tint, which reads on both.
   The dark values are picked up from Home Assistant's own theme through the
   data-dratek-dark attribute the panel mirrors hass.themes.darkMode onto;
   prefers-color-scheme is the fallback for the standalone test harness, which
   has no hass object to ask. */
:host{--dratek-status-ok-fg:#2e7d32;--dratek-status-ok-bg:rgba(46,125,50,.15);--dratek-status-ok-line:rgba(46,125,50,.35);--dratek-status-warn-fg:#d97706;--dratek-status-warn-bg:rgba(230,160,0,.16);--dratek-status-warn-line:rgba(230,160,0,.35);--dratek-status-missing-fg:#e65100;--dratek-status-missing-bg:rgba(230,81,0,.15);--dratek-status-missing-line:rgba(230,81,0,.35);--dratek-status-note-bg:rgba(255,152,0,.08);--dratek-status-note-line:rgba(255,152,0,.3);--dratek-status-bad-fg:#c62828;--dratek-teal-fg:#007a7a;--dratek-ink-ok:#16803c;--dratek-ink-teal:#0f766e;--dratek-ink-warn:#b26a00;--dratek-ink-bad:#c62828;--dratek-ink-danger:#dc2626;--dratek-z-sticky:40;--dratek-z-menu:200;--dratek-z-overlay:300;--dratek-z-modal:400}
:host([data-dratek-dark="true"]){--dratek-status-ok-fg:#7ddb85;--dratek-status-ok-bg:rgba(105,220,120,.18);--dratek-status-ok-line:rgba(105,220,120,.42);--dratek-status-warn-fg:#f7c65a;--dratek-status-warn-bg:rgba(247,198,90,.18);--dratek-status-warn-line:rgba(247,198,90,.42);--dratek-status-missing-fg:#ff9d6b;--dratek-status-missing-bg:rgba(255,157,107,.18);--dratek-status-missing-line:rgba(255,157,107,.42);--dratek-status-note-bg:rgba(255,175,90,.14);--dratek-status-note-line:rgba(255,175,90,.36);--dratek-status-bad-fg:#ff8a80;--dratek-teal-fg:#4dd0d0;--dratek-ink-ok:#7ddb85;--dratek-ink-teal:#4dd0d0;--dratek-ink-warn:#f7c65a;--dratek-ink-bad:#ff8a80;--dratek-ink-danger:#ff7a70}
@media(prefers-color-scheme:dark){:host(:not([data-dratek-dark="false"])){--dratek-status-ok-fg:#7ddb85;--dratek-status-ok-bg:rgba(105,220,120,.18);--dratek-status-ok-line:rgba(105,220,120,.42);--dratek-status-warn-fg:#f7c65a;--dratek-status-warn-bg:rgba(247,198,90,.18);--dratek-status-warn-line:rgba(247,198,90,.42);--dratek-status-missing-fg:#ff9d6b;--dratek-status-missing-bg:rgba(255,157,107,.18);--dratek-status-missing-line:rgba(255,157,107,.42);--dratek-status-note-bg:rgba(255,175,90,.14);--dratek-status-note-line:rgba(255,175,90,.36);--dratek-status-bad-fg:#ff8a80;--dratek-teal-fg:#4dd0d0;--dratek-ink-ok:#7ddb85;--dratek-ink-teal:#4dd0d0;--dratek-ink-warn:#f7c65a;--dratek-ink-bad:#ff8a80;--dratek-ink-danger:#ff7a70}}
        .connection-map-card{padding:18px;border-radius:var(--r-m)}.connection-map-card>.section-title{align-items:flex-start;margin-bottom:16px}.connection-map-card>.section-title h2{color:var(--primary-text-color);font-size:15px;text-transform:none;letter-spacing:0}.connection-map-card>.section-title small{display:block;margin-top:4px;color:var(--secondary-text-color);font-size:11px;font-weight:600}.connection-map{display:grid;gap:10px}.scan-debug{margin-top:12px}.scan-debug summary{cursor:pointer;color:var(--secondary-text-color);font-size:13px;font-weight:700}.scan-debug ul{margin:8px 0 0;padding-left:18px;color:var(--secondary-text-color);font-size:13px;line-height:1.5}.connection-group{--conn-accent:var(--dratek-teal,#009999);display:grid;grid-template-columns:minmax(216px,272px) 42px minmax(0,1fr);align-items:center;min-width:0;padding:12px 14px;border:1px solid var(--divider-color);border-left:3px solid var(--conn-accent);border-radius:14px;background:color-mix(in srgb,var(--conn-accent) 5%,var(--card-background-color));box-shadow:0 1px 3px rgba(15,23,42,.05);transition:border-color .15s ease,background-color .15s ease,box-shadow .15s ease}.connection-group.is-local{--conn-accent:#3d7bfd}.connection-group.is-unavailable{--conn-accent:#c62828}.connection-hub{display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:11px;min-width:0;padding:10px 12px;border:1px solid color-mix(in srgb,var(--conn-accent) 26%,transparent);border-radius:var(--r-m);background:var(--card-background-color)}.connection-hub-icon{width:40px;height:40px;display:grid;place-items:center;border-radius:var(--r-s);background:color-mix(in srgb,var(--conn-accent) 12%,transparent);color:var(--conn-accent)}.connection-hub-icon ha-icon{--mdc-icon-size:24px}.connection-hub-icon.is-board{width:82px;height:54px;padding:0;border:0;border-radius:0;background:transparent;box-shadow:none}.connection-hub-icon.is-board .board-preview{width:100%;height:auto;max-height:100%}.connection-hub-copy{min-width:0}.connection-hub-copy small,.connection-hub-copy strong{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.connection-hub-copy small{color:var(--conn-accent);font-size:9px;font-weight:700;text-transform:uppercase;letter-spacing:.07em}.connection-hub-copy strong{margin-top:2px;font-size:13px}.connection-hub-meta{display:flex;align-items:center;flex-wrap:wrap;gap:3px 9px;margin-top:4px;min-width:0;color:var(--secondary-text-color);font-size:10px;font-weight:600}.connection-hub-meta:empty{display:none}.connection-hub-meta>span{display:inline-flex;align-items:center;gap:3px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.connection-hub-meta ha-icon{--mdc-icon-size:16px;flex:0 0 auto;opacity:.75}.connection-hub-state i{width:6px;height:6px;flex:0 0 auto;border-radius:50%;background:var(--secondary-text-color)}.connection-hub-state.is-online{color:var(--dratek-status-ok-fg,#2e7d32)}.connection-hub-state.is-online i{background:var(--dratek-status-ok-fg,#2e7d32);box-shadow:0 0 0 3px color-mix(in srgb,var(--dratek-status-ok-fg,#2e7d32) 22%,transparent)}.connection-hub-state.is-offline{color:var(--dratek-ink-bad,#c62828)}.connection-hub-state.is-offline i{background:#c62828}.connection-hub-state.is-unknown{color:var(--dratek-status-warn-fg,#d97706)}.connection-hub-state.is-unknown i{background:var(--dratek-status-warn-fg,#d97706)}.connection-hub-drop{display:none;align-items:center;gap:4px;margin-top:4px;color:var(--dratek-orange-dark,#d95700);font-size:10px;font-weight:700}.connection-hub-drop ha-icon{--mdc-icon-size:16px}.connection-count{min-width:26px;height:26px;display:grid;place-items:center;padding:0 8px;border-radius:999px;background:color-mix(in srgb,var(--conn-accent) 15%,transparent);color:var(--conn-accent);font-size:12px;font-weight:700}.connection-bus{position:relative;height:100%;min-height:44px}.connection-bus:before{content:"";position:absolute;left:0;right:7px;top:50%;height:2px;background:var(--conn-accent);opacity:.45;transform:translateY(-50%)}.connection-bus span{position:absolute;right:0;top:50%;width:7px;height:7px;border-radius:50%;background:var(--conn-accent);opacity:.75;transform:translateY(-50%)}.connection-devices{position:relative;display:grid;gap:6px;min-width:0;padding-left:22px}.connection-devices:before{content:"";position:absolute;left:0;top:23px;bottom:23px;width:2px;background:var(--conn-accent);opacity:.45}.connection-device{position:relative;display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:9px;width:100%;min-width:0;min-height:46px;box-sizing:border-box;padding:6px 9px;border:1px solid var(--divider-color);border-radius:var(--r-s);background:var(--card-background-color);color:var(--primary-text-color);box-shadow:none;text-align:left;transition:border-color .15s ease,background-color .15s ease}.connection-device:before{content:"";position:absolute;left:-22px;top:50%;width:22px;height:2px;background:var(--conn-accent);opacity:.45;transform:translateY(-50%)}.connection-device:after{display:none}.connection-device:hover{transform:none}.connection-device:hover:not(:disabled){border-color:color-mix(in srgb,var(--conn-accent) 52%,var(--divider-color));background:color-mix(in srgb,var(--conn-accent) 5%,var(--card-background-color))}.connection-device-thumb{display:grid;place-items:center;flex:0 0 auto}.connection-device-thumb .device-preview-wrap{min-height:0;padding:0}.connection-device-thumb .device-preview-empty{display:none}.connection-device-copy{min-width:0}.connection-device-copy strong,.connection-device-copy small{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.connection-device-copy strong{font-size:11.5px}.connection-device-copy small{margin-top:2px;color:var(--secondary-text-color);font-size:9px;font-weight:600}.connection-device-signal{display:grid;grid-template-columns:auto auto auto;align-items:center;gap:8px;min-width:0}.connection-device-signal>small{min-width:46px;font-size:9px;font-weight:700;text-align:right;white-space:nowrap}.connection-route-lock{width:30px;height:30px;min-height:30px;display:grid;place-items:center;flex:0 0 auto;padding:0;border:0;border-radius:8px;background:transparent;color:var(--secondary-text-color);box-shadow:none;cursor:pointer;transition:background-color .15s ease,color .15s ease}.connection-route-lock.is-locked{color:var(--dratek-teal-dark,#007f83)}.connection-route-lock:hover:not(:disabled){transform:none;background:color-mix(in srgb,var(--conn-accent) 14%,transparent);color:var(--conn-accent)}.connection-route-lock:disabled{opacity:.34;cursor:not-allowed}.connection-route-lock ha-icon{--mdc-icon-size:20px}.connection-device.is-locked{border-color:color-mix(in srgb,var(--conn-accent) 58%,var(--divider-color));background:color-mix(in srgb,var(--conn-accent) 9%,var(--card-background-color));box-shadow:inset 3px 0 0 var(--dratek-teal,#00a2a5)}.connection-group:not(.is-gateway) .connection-device.is-locked{box-shadow:inset 3px 0 0 var(--conn-accent)}.connection-device[draggable=true]{cursor:grab}.connection-device[draggable=true]:active{cursor:grabbing}.connection-device.is-dragging{opacity:.45}.connection-group.is-drag-over{border-color:var(--dratek-orange)!important;background:color-mix(in srgb,var(--dratek-orange,#ff6b00) 9%,var(--card-background-color))!important;box-shadow:inset 0 0 0 2px color-mix(in srgb,var(--dratek-orange,#ff6b00) 32%,transparent),0 8px 24px rgba(190,78,0,.12)}.connection-group.is-drag-over .connection-hub{border-color:var(--dratek-orange)}.connection-group.is-drag-over .connection-hub-meta{display:none}.connection-group.is-drag-over .connection-hub-drop{display:flex}.connection-drop-empty{display:flex;align-items:center;justify-content:center;gap:7px;min-height:46px;border:2px dashed color-mix(in srgb,var(--conn-accent) 32%,transparent);border-radius:var(--r-m);color:var(--secondary-text-color);font-size:10px;font-weight:700}.connection-drop-empty ha-icon{--mdc-icon-size:18px;color:var(--conn-accent)}.connection-device.is-writing{border-color:color-mix(in srgb,var(--dratek-orange,#ff6b00) 68%,var(--divider-color));background:color-mix(in srgb,var(--dratek-orange,#ff6b00) 13%,var(--card-background-color));box-shadow:inset 3px 0 0 var(--dratek-orange)}.connection-device.is-uploaded{border-color:color-mix(in srgb,var(--dratek-status-ok-fg,#16803c) 58%,var(--divider-color));background:color-mix(in srgb,var(--dratek-status-ok-fg,#16803c) 11%,var(--card-background-color));box-shadow:inset 3px 0 0 var(--dratek-status-ok-fg,#16803c)}.connection-transfer-state{display:flex!important;align-items:center;gap:4px;margin-top:3px!important;font-size:8.5px!important;font-weight:700!important}.connection-transfer-state ha-icon{--mdc-icon-size:16px;flex:0 0 auto}.connection-transfer-state.writing{color:var(--dratek-orange-dark)!important}.connection-transfer-state.uploaded{color:var(--dratek-status-ok-fg,#16803c)!important}
        .connection-map-card.is-graph-mode{display:flex;flex-direction:column;min-height:0;height:calc(100vh - var(--dratek-sticky-top,72px) - 34px);max-height:calc(100vh - var(--dratek-sticky-top,72px) - 34px)}.connection-map-card.is-graph-mode>.section-title{flex:0 0 auto}.connection-map-card.is-graph-mode>.gwmap-wrap{flex:1 1 auto;min-height:0;display:flex;flex-direction:column;gap:8px}.connection-map-card.is-graph-mode .gwmap-svg{flex:1 1 auto;min-height:0;height:auto;max-height:none}.connection-map-card.is-graph-mode .gwmap-legend{flex:0 0 auto}
        .gwmap-wrap{position:relative;display:grid;gap:10px}.gwmap-svg{display:block;width:100%;height:calc(100vh - 250px);min-height:520px;max-height:920px;overflow:hidden;border-radius:14px;background:radial-gradient(circle at 50% 42%,color-mix(in srgb,var(--dratek-teal,#009999) 4%,transparent),transparent 62%)}.gwmap-svg.is-panning{cursor:grabbing}.gwmap-viewport{transition:transform .02s linear}.gwmap-edge{fill:none;stroke:var(--divider-color);stroke-width:1.3;opacity:.4;transition:opacity .15s ease,stroke .15s ease,stroke-width .15s ease}.gwmap-edge.gwmap-edge-active{stroke:var(--dratek-teal,#009999);stroke-width:2.6;opacity:.92}.gwmap-edge.is-focus-highlight{stroke:var(--dratek-orange,#ff6b00);stroke-width:2.2;opacity:.85}.gwmap-edge.is-dimmed{opacity:.06}.gwmap-hub-wrap,.gwmap-device-wrap{transition:opacity .15s ease}.gwmap-hub-wrap.is-dimmed,.gwmap-device-wrap.is-dimmed{opacity:.22}.gwmap-hub{fill:color-mix(in srgb,var(--dratek-teal,#009999) 12%,var(--card-background-color));stroke:var(--dratek-teal,#009999);stroke-width:2}.gwmap-hub.is-local{fill:color-mix(in srgb,#3d7bfd 12%,var(--card-background-color));stroke:#3d7bfd}.gwmap-hub.is-offline{fill:color-mix(in srgb,#c62828 12%,var(--card-background-color));stroke:#c62828}.gwmap-hub.is-unknown{fill:color-mix(in srgb,var(--dratek-status-warn-fg,#d97706) 12%,var(--card-background-color));stroke:var(--dratek-status-warn-fg,#d97706)}.gwmap-hub-icon-slot,.gwmap-hub-board-slot{overflow:visible;pointer-events:none}.gwmap-hub-icon{display:flex;align-items:center;justify-content:center;width:32px;height:32px;color:var(--dratek-teal-dark,#007f83)}.gwmap-hub-wrap:has(.is-local) .gwmap-hub-icon{color:#3d7bfd}.gwmap-hub-wrap:has(.is-offline) .gwmap-hub-icon{color:var(--dratek-ink-bad,#c62828)}.gwmap-hub-icon ha-icon{--mdc-icon-size:20px}.gwmap-hub-board{display:flex;align-items:center;justify-content:center;width:100%;height:100%;filter:drop-shadow(0 2px 4px rgba(15,23,42,.18))}.gwmap-hub-board .board-preview{width:100%;height:100%;display:block}.gwmap-hub-label{display:flex;flex-direction:column;align-items:center;text-align:center;gap:1px;font-family:inherit}.gwmap-hub-label strong{max-width:116px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--primary-text-color);font-size:11.5px;font-weight:700}.gwmap-hub-label small{color:var(--secondary-text-color);font-size:9.5px;font-weight:600}.gwmap-device-wrap{cursor:pointer}.gwmap-device{fill:var(--card-background-color);stroke:#9aa0a6;stroke-width:2}.gwmap-device.good-signal{stroke:var(--dratek-status-ok-fg,#2e7d32)}.gwmap-device.warn-signal{stroke:var(--dratek-status-warn-fg,#d97706)}.gwmap-device.bad-signal{stroke:var(--dratek-status-bad-fg,#c62828)}.gwmap-device.is-locked{stroke-width:3}.gwmap-device-wrap.is-unrouted .gwmap-device{fill:color-mix(in srgb,var(--dratek-status-bad-fg,#c62828) 10%,var(--card-background-color));stroke:var(--dratek-status-bad-fg,#c62828);stroke-dasharray:3 2}.gwmap-device-thumb-slot{overflow:visible;pointer-events:none}.gwmap-device-thumb{display:flex;align-items:center;justify-content:center;width:100%;height:100%;overflow:hidden;border-radius:6px}.gwmap-device-thumb .device-preview-wrap{width:auto;height:100%;min-height:0}.gwmap-device-thumb .device-preview-fit{height:100%;min-height:0}.gwmap-device-wrap:hover .gwmap-device,.gwmap-device-wrap.is-focused .gwmap-device{stroke-width:3.4;filter:drop-shadow(0 0 4px color-mix(in srgb,var(--dratek-teal,#009999) 55%,transparent))}.gwmap-device-label{fill:var(--secondary-text-color);font-size:10px;font-weight:600;font-family:inherit;pointer-events:none}.gwmap-device-wrap.is-focused .gwmap-device-label,.gwmap-device-wrap:hover .gwmap-device-label{fill:var(--primary-text-color);font-weight:700}
        .gwmap-reset-view{position:absolute;z-index:2;top:10px;left:10px;width:36px;height:36px;min-height:36px;display:grid;place-items:center;padding:0;border-radius:var(--r-s);background:var(--card-background-color);color:var(--secondary-text-color);border:1px solid var(--divider-color);box-shadow:0 2px 8px rgba(15,23,42,.12)}.gwmap-reset-view:hover:not(:disabled){transform:none;border-color:var(--dratek-teal,#009999);color:var(--dratek-teal-dark,#007f83)}.gwmap-reset-view ha-icon{--mdc-icon-size:20px}
        .gwmap-legend{display:flex;flex-wrap:wrap;align-items:center;gap:6px 16px;padding:10px 14px;border:1px solid var(--divider-color);border-radius:var(--r-m);background:var(--secondary-background-color);color:var(--secondary-text-color);font-size:10.5px;font-weight:600}.gwmap-legend>span{display:inline-flex;align-items:center;gap:6px}.gwmap-legend-dot{width:10px;height:10px;border-radius:50%;background:color-mix(in srgb,var(--dratek-teal,#009999) 16%,var(--card-background-color));border:2px solid var(--dratek-teal,#009999)}.gwmap-legend-dot.is-local{background:color-mix(in srgb,#3d7bfd 16%,var(--card-background-color));border-color:#3d7bfd}.gwmap-legend-line{width:22px;height:0;border-top:2px solid var(--divider-color);opacity:.55}.gwmap-legend-line.is-active{border-top-color:var(--dratek-teal,#009999);border-top-width:3px;opacity:1}.gwmap-legend-toggle{display:inline-flex;align-items:center;gap:6px;cursor:pointer;-webkit-user-select:none;user-select:none}.gwmap-legend-toggle input{margin:0;width:13px;height:13px;cursor:pointer;accent-color:var(--dratek-teal,#009999)}.gwmap-legend-hint{margin-left:auto;color:var(--secondary-text-color);opacity:.85}.gwmap-legend-hint ha-icon{--mdc-icon-size:16px}.gwmap-legend-clear{min-height:26px;padding:4px 11px;border-radius:999px;background:var(--card-background-color);color:var(--primary-text-color);border:1px solid var(--divider-color);font-size:10px;font-weight:700;box-shadow:none}.gwmap-legend-clear:hover:not(:disabled){transform:none;border-color:var(--dratek-teal,#009999);color:var(--dratek-teal-dark,#007f83)}
        @media(max-width:760px){.gwmap-hub-label strong{max-width:88px;font-size:10px}.gwmap-device-label{font-size:9px}.gwmap-legend-hint{display:none}.gwmap-svg{height:calc(100vh - 300px);min-height:420px}}
        @media(max-width:1050px){.connection-group{grid-template-columns:minmax(190px,236px) 32px minmax(0,1fr);padding:11px 12px}.connection-hub-icon.is-board{width:70px;height:46px}}
        @media(max-width:760px){.connection-group,.connection-group.is-gateway,.connection-group.is-local,.connection-group.is-unavailable{grid-template-columns:1fr;padding:12px}.connection-bus{width:2px;height:20px;min-height:20px;justify-self:start;margin-left:20px}.connection-bus:before{left:50%;right:auto;top:0;bottom:0;width:2px;height:auto;opacity:.45;transform:translateX(-50%)}.connection-bus span{left:50%;right:auto;top:auto;bottom:0;transform:translateX(-50%)}.connection-devices{padding-left:40px}.connection-devices:before{left:20px;top:0;bottom:23px}.connection-device:before{left:-20px;width:20px}.connection-device-signal{gap:6px}.connection-device-signal>small{min-width:0}}
.workspace{display:flex;align-items:center;justify-content:center;min-height:570px}
        @media(max-width:1050px){.workspace{min-height:430px}}
        @media(max-width:760px){.workspace{min-height:330px;padding:18px}}
.panel-divider{margin:10px 0}
.workspace{min-height:570px;padding:30px;background:var(--secondary-background-color)}.designer-device-bezel{border-color:#ece9e9;box-shadow:0 12px 30px rgba(15,23,42,.15),inset 0 0 0 1px rgba(0,0,0,.04)}
.inspector-empty{border:0;border-radius:var(--r-m);background:var(--secondary-background-color)}.field input,.field select,.field textarea{border-radius:8px}
        @media(max-width:760px){.workspace{padding:14px}}
        /* 800x480 body proportions are taken from the supplied 1080px SVG:
           outer body 1014x658, screen 927x504 and the lower label 173x40. */
        .designer-device-bezel{position:relative;display:block;flex:0 0 auto;width:var(--designer-frame-width);max-width:none;aspect-ratio:var(--designer-frame-ratio);padding:0;border:8px solid #eee8e8;border-radius:18px;background:#fff;box-shadow:0 12px 30px rgba(15,23,42,.15),inset 0 0 0 1px rgba(0,0,0,.04)}.designer-device-screen{position:absolute;inset:10% 12%;width:auto;height:auto}.designer-device-screen canvas{display:block;width:100%;height:100%}.designer-device-screen #editorSelection{position:absolute;z-index:3;inset:0;background:transparent;pointer-events:none}
.tabbar .tab[data-tab=custom]{margin-left:0;border-left:0;box-shadow:none;filter:none;transform:none}.tabbar .tab[data-tab=custom].active{background:var(--dratek-teal);box-shadow:none}
        @media(max-width:1000px){.tabbar{width:100%;overflow-x:auto}.tabbar .tab{flex:0 0 auto}}
        .display-health{grid-template-columns:minmax(70px,.72fr) minmax(70px,.72fr) minmax(120px,1.56fr);align-items:stretch;gap:7px}.template-component-library{display:grid;gap:12px}.template-component-grid{display:grid;gap:7px}.template-component-card{box-sizing:border-box;width:100%;min-height:58px;display:grid;grid-template-columns:42px minmax(0,1fr) 18px;align-items:center;gap:9px;padding:7px 8px;border:1px solid var(--divider-color);border-radius:var(--r-m);background:var(--card-background-color);color:var(--primary-text-color);box-shadow:none;text-align:left;cursor:grab}.template-component-card:hover{transform:translateY(-1px);border-color:var(--dratek-teal);background:rgba(0,155,155,.055)}.template-component-card>span:nth-child(2) strong,.template-component-card>span:nth-child(2) small{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.template-component-card strong{font-size:10px}.template-component-card small{margin-top:3px;color:var(--secondary-text-color);font-size:7px}.template-component-preview{width:40px;height:40px;display:grid;place-items:center;border-radius:8px;background:var(--secondary-background-color);color:var(--dratek-teal-dark)}.template-component-preview ha-icon{--mdc-icon-size:24px}.template-component-preview.is-button{border:1px solid var(--dratek-teal)}.template-component-preview.is-slider:after{content:"";width:25px;height:4px;border-radius:9px;background:linear-gradient(90deg,var(--dratek-teal) 60%,#cbd5e1 60%)}.template-component-preview.is-slider ha-icon{display:none}.template-component-drag{color:var(--secondary-text-color);--mdc-icon-size:16px}.template-layers-title{display:flex!important;grid-template-columns:none!important;justify-content:space-between;padding:0!important;border:0!important;background:transparent!important}.template-layers-title span{min-width:20px;padding:2px 6px;border-radius:999px;background:rgba(0,155,155,.1);color:var(--dratek-teal-dark);font-size:7px;font-weight:700;text-align:center}.template-editor-layers>div.is-selected{border-color:var(--dratek-teal);background:rgba(0,155,155,.1)}.template-layer-name{width:auto!important;min-width:0;justify-self:stretch;overflow:hidden;padding:0!important;color:inherit!important;font-size:8px;text-align:left;text-overflow:ellipsis;white-space:nowrap}.template-layers-empty{margin:4px 0 0;padding:10px;border:1px dashed var(--divider-color);border-radius:8px;color:var(--secondary-text-color);font-size:8px;line-height:1.45}.display-template-editor-stage .display-template-surface.is-element-drag-over{outline:3px solid var(--dratek-orange)!important;outline-offset:2px}.template-editor-overlays{pointer-events:none}.template-overlay{box-sizing:border-box;z-index:1;display:grid;place-items:center;transform-origin:center;color:var(--element-color);touch-action:none;user-select:none;pointer-events:auto;cursor:move}.template-overlay:hover{outline:1px dashed rgba(0,155,155,.75);outline-offset:2px}.template-overlay.is-selected{z-index:30;outline:2px solid #1296db;outline-offset:1px}.template-overlay-text{padding:2px 4px;background:var(--element-fill);font-size:var(--element-font-size);font-weight:var(--element-font-weight);text-align:var(--element-text-align);white-space:pre-wrap;overflow:hidden}.template-overlay-text>span,.template-overlay-button>span{box-sizing:border-box;width:100%;overflow:hidden;color:var(--element-color);font-size:var(--element-font-size);font-weight:var(--element-font-weight);line-height:1.12;text-align:var(--element-text-align);text-overflow:ellipsis;white-space:pre-wrap}.template-overlay-rect,.template-overlay-circle,.template-overlay-button,.template-overlay-gauge{border:var(--element-stroke-width) solid var(--element-stroke);border-radius:var(--element-radius);background:var(--element-fill)}.template-overlay-circle{border-radius:50%}.template-overlay-line{border:0;background:var(--element-color)}.template-overlay-icon ha-icon{width:100%;height:100%;display:grid;place-items:center;color:var(--element-color);--mdc-icon-size:min(100%,48px)}.template-overlay-image img{width:100%;height:100%;max-width:none;max-height:none;object-fit:contain;pointer-events:none}.template-overlay-button{padding:3px 6px}.template-slider-track{position:relative;width:100%;height:30%;min-height:6px;border-radius:999px;background:var(--element-stroke)}.template-slider-track i{position:absolute;inset:0 auto 0 0;width:var(--element-value);border-radius:inherit;background:var(--element-color)}.template-slider-track b{position:absolute;left:var(--element-value);top:50%;width:65%;max-width:20px;aspect-ratio:1;border:3px solid #fff;border-radius:50%;background:var(--element-color);box-shadow:0 1px 4px rgba(0,0,0,.28);transform:translate(-50%,-50%)}.template-overlay-chart{border:var(--element-stroke-width) solid var(--element-stroke);background:var(--element-fill)}.template-overlay-chart svg{width:100%;height:100%;overflow:visible}.template-overlay-chart polyline{fill:none;stroke:var(--element-color);stroke-width:5;vector-effect:non-scaling-stroke}.template-gauge-ring{width:78%;height:78%;display:grid;place-items:center;border:5px solid var(--element-stroke);border-radius:50%;box-shadow:inset 5px 0 0 var(--element-color)}.template-gauge-ring b{color:var(--element-color);font-size:9px}.template-overlay-selection{position:absolute;inset:-2px;pointer-events:none}.template-resize-handle{position:absolute;box-sizing:border-box;width:10px;height:10px;border:2px solid #fff;border-radius:2px;background:#1296db;box-shadow:0 0 0 1px #0877b2;pointer-events:auto}.template-resize-handle.is-nw{left:0;top:0;cursor:nwse-resize;transform:translate(-50%,-50%)}.template-resize-handle.is-n{left:50%;top:0;cursor:ns-resize;transform:translate(-50%,-50%)}.template-resize-handle.is-ne{right:0;top:0;cursor:nesw-resize;transform:translate(50%,-50%)}.template-resize-handle.is-e{right:0;top:50%;cursor:ew-resize;transform:translate(50%,-50%)}.template-resize-handle.is-se{right:0;bottom:0;cursor:nwse-resize;transform:translate(50%,50%)}.template-resize-handle.is-s{left:50%;bottom:0;cursor:ns-resize;transform:translate(-50%,50%)}.template-resize-handle.is-sw{left:0;bottom:0;cursor:nesw-resize;transform:translate(-50%,50%)}.template-resize-handle.is-w{left:0;top:50%;cursor:ew-resize;transform:translate(-50%,-50%)}.template-element-inspector{display:grid;gap:12px}.template-inspector-actions,.template-layer-order{display:grid;grid-template-columns:1fr 1fr;gap:7px}.template-inspector-actions button,.template-layer-order button,.template-inspector-close{min-height:34px;display:flex;align-items:center;justify-content:center;gap:5px;padding:6px;border:1px solid var(--divider-color);border-radius:8px;background:var(--secondary-background-color);color:var(--primary-text-color);box-shadow:none;font-size:8px}.template-inspector-actions button.is-danger{color:var(--dratek-ink-bad,#c62828)}.template-property-section{display:grid;gap:9px;padding-top:11px;border-top:1px solid var(--divider-color)}.template-property-section h4{margin:0;color:var(--secondary-text-color);font-size:8px;font-weight:700;letter-spacing:.07em;text-transform:uppercase}.template-property-row,.template-property-grid{display:grid;grid-template-columns:1fr 1fr;gap:7px}.template-property-field,.template-property-wide{display:grid;gap:5px;color:var(--secondary-text-color);font-size:8px;font-weight:700}.template-property-field>div{display:grid;grid-template-columns:minmax(0,1fr) 25px;align-items:center}.template-property-field>div small{height:30px;display:grid;place-items:center;border:1px solid var(--divider-color);border-left:0;border-radius:0 7px 7px 0;background:var(--secondary-background-color);font-size:7px}.template-property-field input,.template-property-field select,.template-property-wide input{box-sizing:border-box;width:100%;height:30px;padding:5px 7px;border:1px solid var(--divider-color);border-radius:7px;background:var(--card-background-color);color:var(--primary-text-color);font-size:9px}.template-property-field>div input{border-radius:7px 0 0 7px}.template-property-colors,.template-align-buttons{display:flex;gap:6px}.template-property-colors button,.template-align-buttons button{width:34px;height:30px;min-height:30px;display:grid;place-items:center;padding:0;border:2px solid var(--divider-color);border-radius:7px;background:var(--swatch,transparent);box-shadow:none}.template-property-colors button.is-selected,.template-align-buttons button.is-selected{border-color:var(--dratek-teal);box-shadow:0 0 0 2px rgba(0,155,155,.18)}.template-property-colors button.is-transparent{background:repeating-linear-gradient(45deg,#fff 0 5px,#ddd 5px 10px);color:#555}.template-inspector-close{width:100%}
        @media(max-width:1050px){}
        @media(max-width:800px){}
        @media(max-width:760px){.display-health{grid-template-columns:minmax(58px,.65fr) minmax(58px,.65fr) minmax(90px,1.7fr)}}
        @media(max-width:390px){.display-health{grid-template-columns:56px 56px minmax(0,1fr);gap:4px}}
        .designer-device-screen{box-sizing:content-box;inset:auto;left:50%;top:50%;width:var(--designer-screen-width);height:var(--designer-screen-height);transform:translate(-50%,-50%)}
        /* Fyzický rámeček má vždy jedinou základní geometrii na šířku. Při
           orientaci na výšku se celý rámeček včetně štítků pouze otočí; plátno
           zůstává samostatně uprostřed, protože jeho souřadnice už otočila
           funkce _rotateDesignLayout(). */
        .designer-device-stage{position:relative;display:block;flex:0 0 auto;width:var(--designer-stage-width);height:var(--designer-stage-height)}
        .designer-device-stage>.designer-device-bezel{position:absolute;left:50%;top:50%;width:var(--designer-frame-width);height:calc(var(--designer-frame-width) / var(--designer-frame-ratio));transform:translate(-50%,-50%) rotate(var(--designer-frame-rotation,0deg));transform-origin:center}
        .designer-device-stage>.designer-device-screen{position:absolute;z-index:4;box-sizing:content-box;left:50%;top:50%;width:var(--designer-screen-width);height:var(--designer-screen-height);transform:translate(-50%,-50%);overflow:hidden;border:1px solid rgba(0,0,0,.22);background:#fff;box-shadow:inset 0 0 5px rgba(0,0,0,.13)}
        .designer-device-stage>.designer-device-screen canvas{display:block;width:100%;height:100%}
        .designer-device-stage>.designer-device-screen #editorSelection{position:absolute;z-index:3;inset:0;background:transparent;pointer-events:none}
        canvas,#editor,#editorSelection,.designer-device-screen canvas,.device-preview-screen canvas{image-rendering:-moz-crisp-edges!important;image-rendering:pixelated!important}
        .workspace{min-height:600px;overflow:auto;display:grid;place-items:center;background-color:var(--secondary-background-color,#1e293b);background-image:radial-gradient(circle,rgba(148,163,184,.25) 1.2px,transparent 1.2px);background-size:16px 16px;border-radius:var(--r-m);padding:36px;box-shadow:inset 0 2px 10px rgba(0,0,0,.12)}
        .topbar{padding:8px 18px 8px 0}.brand>.version-badge{margin-left:8px;flex:0 0 auto}.header-actions{display:flex;align-items:center;gap:10px;flex:0 0 auto}
        .tabbar{width:100%;min-width:0;border-radius:14px;padding:6px;overflow-x:auto}
        .tabbar .tab{flex:1 1 0;justify-content:center;white-space:nowrap;border-radius:var(--r-s)}
        @media(max-width:700px){.page>*{min-width:0;max-width:100%}.app-header,.topbar{min-width:0;max-width:100%}.topbar{width:100%;display:grid;grid-template-columns:minmax(0,1fr);gap:10px;padding:10px 12px}.topbar .brand{width:100%;min-width:0}.topbar .header-brand-logo{width:min(100%,250px)}.topbar .header-actions{width:100%;min-width:0;justify-content:space-between}.tabbar{width:calc(100vw - 36px);max-width:calc(100vw - 36px)}.automations-page{min-width:0;max-width:100%}}
        .display-health{padding:6px 10px 4px;gap:4px}
        .display-grid{grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:16px}
.device-preview-designer-copy{margin:0;transform:none;transform-origin:0 0}.device-preview-designer-copy .designer-device-screen canvas[data-device-preview]{image-rendering:pixelated}.device-preview-designer-copy .device-preview-empty{z-index:4}
        .designer-device-bezel{border-radius:var(--device-frame-radius,18px)}
        @keyframes dratek-upload-pulse{0%,100%{transform:translateY(1px);opacity:.55}50%{transform:translateY(-2px);opacity:1}}
        .display-health{margin:0 -14px;padding:8px 10px 6px;background:none;gap:6px}
        .display-health{grid-template-columns:minmax(0,1fr) minmax(0,1fr) minmax(0,1.25fr);gap:8px}
        .display-grid .display-health{width:95%;max-width:370px;grid-template-columns:minmax(78px,.9fr) minmax(90px,1fr) minmax(108px,1.2fr);align-items:center;justify-self:center;gap:3px;margin:0!important;padding:7px 0}
        .display-grid:not(.density-list) .display-health{padding:3px 0 2px}
        @media(max-width:390px){.display-grid .display-health{grid-template-columns:minmax(68px,.85fr) minmax(82px,1fr) minmax(100px,1.2fr);gap:3px}}
        .app-header{position:sticky;z-index:var(--dratek-z-sticky,40);top:0;display:grid;gap:10px;margin:-6px 0 0;padding:6px 0 14px;background:var(--primary-background-color,#f8fafc)}
        .device-preview-fit{width:100%;height:100%;display:grid;place-items:center;min-width:0;min-height:0}
        @keyframes dratek-spin{from{transform:rotate(0)}to{transform:rotate(360deg)}}
        /* Sdílený pruh dlaždic. Vznikl ve frontě zápisu a stejný se používá
           i na stránce Gatewaye a v Designeru HA prvků. */
        /* Nadpis stránky nad pruhem dlaždic - plochý, bez gradientního panelu. */
        .gateways-panel{display:grid;align-content:start;gap:12px}
        /* Designer HA prvků: stejný plochý vzhled jako pruh dlaždic, tedy
           bez gradientu a barevného pruhu vlevo. */
        /* Užší vyhledávání - dřív si bralo veškeré volné místo v liště. */
        /* Každá záložka je aspoň na výšku okna, takže se stránka při přepínání
           nesmrskne a lepicí lišta záložek nepodskočí. */
        .tab-panel{min-height:calc(100vh - 190px)}.tab-panel:has(.connection-map-card.is-graph-mode){min-height:0}
        /* Hlavička: popisek drží u loga, ne pod ním s mezerou. */
        .brand{gap:1px}.brand-description strong{font-size:13px;line-height:1.2}.brand-description span{font-size:13px}@media(max-width:720px){.brand>.version-badge{margin-left:0}.header-actions{align-self:flex-start;gap:7px}}
        /* Stav displeje: ukazatele u sebe a bez podkladu, místo tří roztažených sloupců. */
        .display-grid .display-health{width:auto;max-width:none;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);align-items:center;justify-self:stretch;gap:10px;margin:0!important;padding:6px 2px;border:0;background:none;box-shadow:none}
        /* Krajní sloupce jsou stejně široké, takže signál padne přesně na střed karty. */
        /* Baterie blíž k levému kraji, ale ne nalepená. Kladný okraj vpravo je
           kvůli výstupku baterie (::after), který přesahuje 6 px za rámeček
           a jinak by do něj vlezla procenta. */
        /* The element library is a compact, scannable tile grid: label first,
           then one large visual symbol, with no secondary copy or drag chrome. */
        .template-component-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
        .template-component-card{aspect-ratio:1;min-height:0;grid-template-columns:1fr;grid-template-rows:auto 1fr;place-items:center;gap:6px;padding:9px 6px 8px;border-radius:10px;text-align:center}
        .template-component-card>strong{max-width:100%;overflow:hidden;font-size:9px;text-overflow:ellipsis;white-space:nowrap}
        .template-component-card>.template-component-preview{width:46px;height:46px;align-self:start;border-radius:9px}
        /* Studio workspace: a narrow category rail, the canvas, and one focused
           inspector. Category contents open below the physical display preview. */
        /* Keep the editing surface in view while the long inspector scrolls. */
        .template-tool-rail{display:grid;grid-template-columns:1fr;gap:6px}
        .template-tool-rail button{box-sizing:border-box;width:44px;height:44px;min-height:44px;display:grid;place-items:center;padding:0;border:1px solid transparent;border-radius:var(--r-s);background:transparent;color:var(--secondary-text-color);box-shadow:none}
        .template-tool-rail button:hover{transform:none;border-color:rgba(0,155,155,.28);background:rgba(0,155,155,.07);color:var(--dratek-teal-dark)}
        .template-tool-rail button.is-active{border-color:rgba(0,155,155,.45);background:rgba(0,155,155,.13);color:var(--dratek-teal-dark);box-shadow:inset 3px 0 0 var(--dratek-teal)}
        .template-tool-rail ha-icon{--mdc-icon-size:24px}
        .template-selection-bar{box-sizing:border-box;min-height:54px;display:flex;align-items:center;gap:10px;padding:7px 9px;border:1px solid rgba(0,153,153,.22);border-radius:var(--r-s);background:var(--card-background-color);box-shadow:0 4px 14px rgba(15,23,42,.055)}
        .template-selection-title{min-width:125px;display:flex;align-items:center;gap:7px;padding-right:9px;border-right:1px solid var(--divider-color)}.template-selection-title>ha-icon{color:var(--dratek-teal-dark);--mdc-icon-size:24px}.template-selection-title span,.template-selection-title small,.template-selection-title strong{display:block;min-width:0}.template-selection-title small{color:var(--secondary-text-color);font-size:7px;font-weight:700;text-transform:uppercase}.template-selection-title strong{max-width:120px;overflow:hidden;font-size:9px;text-overflow:ellipsis;white-space:nowrap}
        .template-selection-hint{min-width:0;flex:1;color:var(--secondary-text-color);font-size:8px;line-height:1.35}
        .template-selection-fields{display:grid;grid-template-columns:repeat(5,minmax(61px,1fr));gap:5px;flex:1;min-width:0}.template-selection-field{min-width:0;display:grid;grid-template-columns:auto minmax(0,1fr);align-items:center;gap:4px;color:var(--secondary-text-color);font-size:7px;font-weight:700}.template-selection-field>div{display:grid;grid-template-columns:minmax(0,1fr) 18px}.template-selection-field input{box-sizing:border-box;width:100%;height:30px;min-width:0;padding:4px 5px;border:1px solid var(--divider-color);border-radius:7px 0 0 7px;background:var(--secondary-background-color);color:var(--primary-text-color);font-size:9px;font-weight:700}.template-selection-field small{height:30px;display:grid;place-items:center;border:1px solid var(--divider-color);border-left:0;border-radius:0 7px 7px 0;background:var(--card-background-color);font-size:7px}
        .template-selection-toolbar{box-sizing:border-box;width:100%;display:flex;align-items:center;justify-content:space-between;gap:8px;padding-top:7px;border-top:1px solid var(--divider-color)}.template-selection-tool-group{display:flex;align-items:center;gap:4px}.template-selection-tool-group.is-text-tools{min-width:0;flex:1}.template-selection-tool-group>button,.template-toolbar-colors>button{box-sizing:border-box;width:32px;height:32px;min-height:32px;display:grid;place-items:center;padding:0;border:1px solid var(--divider-color);border-radius:7px;background:var(--secondary-background-color);color:var(--secondary-text-color);box-shadow:none}.template-selection-tool-group>button:hover{transform:none;border-color:var(--dratek-teal);color:var(--dratek-teal-dark)}.template-selection-tool-group>button.is-active{border-color:var(--dratek-teal);background:rgba(0,155,155,.12);color:var(--dratek-teal-dark)}.template-selection-tool-group>button.is-danger{color:var(--dratek-ink-bad,#c62828)}.template-selection-tool-group>button.is-danger:hover{border-color:var(--bad);background:rgba(198,40,40,.08)}.template-selection-tool-group ha-icon{--mdc-icon-size:18px}.template-toolbar-number{box-sizing:border-box;height:32px;display:grid;grid-template-columns:25px 42px 20px;align-items:center;border:1px solid var(--divider-color);border-radius:7px;background:var(--secondary-background-color);overflow:hidden}.template-toolbar-number>ha-icon{justify-self:center;color:var(--secondary-text-color);--mdc-icon-size:18px}.template-toolbar-number input{box-sizing:border-box;width:42px;height:30px;padding:3px 4px;border:0;border-left:1px solid var(--divider-color);background:var(--card-background-color);color:var(--primary-text-color);font-size:9px;font-weight:700}.template-toolbar-number small{display:grid;place-items:center;color:var(--secondary-text-color);font-size:7px}.template-toolbar-colors{display:flex;gap:3px;padding-left:4px}.template-toolbar-colors>button{width:25px;height:25px;min-height:25px;border-width:2px;border-radius:50%}.template-toolbar-colors>button.is-black{background:#111}.template-toolbar-colors>button.is-red{background:#d71912}.template-toolbar-colors>button.is-white{background:#fff}.template-toolbar-colors>button.is-active{border-color:var(--dratek-teal);box-shadow:0 0 0 2px rgba(0,155,155,.2)}.template-selection-bar.is-global-controls{justify-content:flex-end;min-height:48px}.template-selection-global-tools{display:flex;justify-content:flex-end;width:100%}
        .template-selection-toolbar{justify-content:flex-end}.template-selection-tool-group>button:disabled{opacity:.32;cursor:not-allowed}.template-selection-global-tools{align-items:center;gap:10px}.template-selection-disabled-size{display:grid;grid-template-columns:auto 32px auto 32px;align-items:center;gap:4px;color:var(--secondary-text-color);font-size:7px;font-weight:700}.template-selection-disabled-size strong{height:30px;display:grid;place-items:center;border:1px solid var(--divider-color);border-radius:7px;background:var(--secondary-background-color);font-size:10px}.template-selection-global-tools>.template-selection-tool-group{margin-left:auto}
        .template-selection-bar.is-locked-controls{min-height:0;display:grid;grid-template-columns:minmax(0,1fr);padding:0;overflow:visible;border:0;border-radius:0;background:transparent;box-shadow:none}
        .template-selection-fixed-tools{grid-column:1;grid-row:1;box-sizing:border-box;min-width:0;min-height:54px;display:flex;align-items:center;gap:5px;padding:7px 9px;border:1px solid var(--divider-color);border-radius:var(--r-s);background:var(--card-background-color);box-shadow:0 7px 16px rgba(15,23,42,.06)}.template-selection-fixed-tools>.template-selection-tool-group{margin-left:auto}.template-selection-divider{flex:0 0 1px;width:1px;height:22px;margin:0 2px;background:var(--divider-color)}
        .template-format-control{display:flex;align-items:center;gap:7px;flex:0 0 auto}.template-format-group{display:inline-flex;padding:2px;border:1px solid var(--studio-line,var(--divider-color));border-radius:var(--r-s);background:var(--studio-soft,var(--secondary-background-color))}.template-format-group>button{height:28px;min-height:28px;display:inline-flex;align-items:center;gap:5px;padding:0 9px;border:0;border-radius:7px;background:transparent;color:var(--secondary-text-color);box-shadow:none;font-size:8px;font-weight:700;white-space:nowrap}.template-toolbar-cluster .template-format-group>button ha-icon{--mdc-icon-size:18px}.template-format-group>button:hover{transform:none;background:rgba(0,155,155,.1);color:var(--primary-text-color)}.template-format-group>button.is-active{background:var(--card-background-color);color:var(--dratek-teal-dark);box-shadow:0 1px 3px rgba(15,23,42,.14)}.template-format-size{padding:3px 8px;border-radius:var(--r-s);background:rgba(0,155,155,.09);color:var(--dratek-teal-dark);font-size:8px;font-weight:700;white-space:nowrap;font-variant-numeric:tabular-nums}.template-zoom-control{display:inline-flex;align-items:center;gap:5px;flex:0 0 auto;color:var(--secondary-text-color)}.template-toolbar-cluster .template-zoom-control ha-icon{--mdc-icon-size:18px}.template-zoom-control>button{height:28px;min-height:28px;padding:0 9px;border:1px solid var(--studio-line,var(--divider-color));border-radius:8px;background:var(--card-background-color);color:var(--primary-text-color);box-shadow:none}.template-zoom-control>button:hover{transform:none;border-color:var(--dratek-teal);background:rgba(0,155,155,.1)}.template-zoom-control b{font-size:9px;font-weight:700;font-variant-numeric:tabular-nums}.template-selection-fixed-tools{overflow-x:auto;scrollbar-width:none}.template-selection-fixed-tools::-webkit-scrollbar{height:0}@media(max-width:1180px){.template-format-group.is-orientation>button>span{display:none}.template-format-group>button{padding:0 8px}.template-format-size{display:none}.template-toolbar-cluster.is-view{gap:7px}}
        .template-selection-fixed-tools>.template-preview-zoom{flex:0 0 auto;padding:2px}.template-selection-fixed-tools>.template-preview-zoom button{width:28px;height:28px;min-height:28px}.template-selection-fixed-tools>.template-preview-zoom .template-preview-zoom-value{width:43px!important;font-size:8px}.template-toolbar-rotation{flex:0 0 auto;width:74px;height:34px;grid-template-columns:24px 31px 17px}.template-toolbar-rotation input{width:31px}.template-selection-fixed-tools>.template-selection-tool-group{flex:0 0 auto;gap:3px}.template-selection-fixed-tools>.template-selection-tool-group>button{width:29px;height:29px;min-height:29px}.template-selection-fixed-tools>.template-selection-tool-group ha-icon{--mdc-icon-size:18px}
        .template-overlay-text{border:var(--element-text-border-width,0) solid var(--element-text-border-color,#111);background-color:var(--element-fill-screen-color,var(--element-fill));background-image:var(--element-fill-screen,none);background-size:2px 2px;font-family:var(--element-font-family,"DRATEK eInk Sans"),Arial,sans-serif;font-style:var(--element-font-style,normal);text-decoration:var(--element-text-decoration,none)}.template-overlay-text>span,.template-overlay-button>span{font-family:var(--element-font-family,"DRATEK eInk Sans"),Arial,sans-serif;font-style:var(--element-font-style,normal);text-decoration:var(--element-text-decoration,none);-webkit-text-stroke:var(--element-text-outline-width,0) var(--element-text-outline-color,#fff);paint-order:stroke fill}.template-overlay-button{background-color:var(--element-fill-screen-color,var(--element-fill));background-image:var(--element-fill-screen,none);background-size:2px 2px}
        .template-properties-empty{min-height:300px;display:grid;place-items:center;align-content:center;gap:9px;padding:18px;text-align:center}.template-properties-empty>ha-icon{color:var(--dratek-teal-dark);--mdc-icon-size:32px}.template-properties-empty strong{font-size:13px}.template-properties-empty p{max-width:220px;margin:0;color:var(--secondary-text-color);font-size:13px;line-height:1.5}.template-properties-empty button{margin-top:5px}
        details.template-property-section{display:block;padding-top:0;border:1px solid var(--divider-color);border-radius:var(--r-m);background:var(--card-background-color);overflow:hidden}.template-property-section>summary{min-height:38px;display:flex;align-items:center;justify-content:space-between;gap:8px;padding:0 10px;color:var(--secondary-text-color);font-size:8px;font-weight:700;letter-spacing:.07em;text-transform:uppercase;cursor:pointer;list-style:none}.template-property-section>summary::-webkit-details-marker{display:none}.template-property-section>summary ha-icon{--mdc-icon-size:18px;transition:transform .15s ease}.template-property-section[open]>summary{border-bottom:1px solid var(--divider-color);background:rgba(0,155,155,.055);color:var(--dratek-teal-dark)}.template-property-section[open]>summary ha-icon{transform:rotate(180deg)}.template-property-section-body{display:grid;gap:9px;padding:10px}
        body.has-dratek-modal-open,:host(.has-dratek-modal-open),:host(.has-dratek-modal-open) .display-template-editor-page,:host(.has-dratek-modal-open) main{overflow:hidden!important}.template-setup-status-banner{display:flex;align-items:center;gap:10px;padding:10px 13px;border-radius:var(--r-s);border:1px solid transparent}.template-setup-status-banner ha-icon{flex:0 0 auto;--mdc-icon-size:24px}.template-setup-status-banner strong{display:block;font-size:11px;font-weight:700}.template-setup-status-banner small{display:block;margin-top:2px;font-size:9px;line-height:1.4;font-weight:600;color:var(--secondary-text-color)}.template-setup-status-banner.is-complete{background:var(--dratek-status-ok-bg);border-color:var(--dratek-status-ok-line)}.template-setup-status-banner.is-complete ha-icon,.template-setup-status-banner.is-complete strong{color:var(--dratek-status-ok-fg)}.template-setup-status-banner.is-partial{background:var(--dratek-status-warn-bg);border-color:var(--dratek-status-warn-line)}.template-setup-status-banner.is-partial ha-icon,.template-setup-status-banner.is-partial strong{color:var(--dratek-status-warn-fg)}.template-setup-status-banner.is-empty{background:var(--dratek-status-missing-bg);border-color:var(--dratek-status-missing-line)}.template-setup-status-banner.is-empty ha-icon,.template-setup-status-banner.is-empty strong{color:var(--dratek-status-missing-fg)}.template-setup-note-card{display:flex;align-items:flex-start;gap:8px;padding:9px 11px;border:1px solid var(--dratek-status-note-line);border-radius:var(--r-m);background:var(--dratek-status-note-bg);color:var(--primary-text-color);font-size:9px;line-height:1.35}.template-setup-note-card ha-icon{flex:0 0 auto;color:var(--dratek-status-missing-fg);--mdc-icon-size:18px}.display-interval-control{display:inline-flex;align-items:center;gap:4px;padding:3px 7px;border:1px solid var(--divider-color);border-radius:8px;background:var(--card-background-color);color:var(--primary-text-color);font-size:13px;font-weight:700}.display-interval-control ha-icon{--mdc-icon-size:16px;color:var(--dratek-teal-dark,#007c7c);flex:0 0 auto}.display-refresh-interval-select{border:0;background:transparent;color:var(--primary-text-color);font:inherit;font-size:13px;font-weight:700;cursor:pointer;outline:0;padding:0}.interactive-country-map-widget{display:flex;flex-direction:column;gap:10px;padding:12px;border:1px solid rgba(0,155,155,.28);border-radius:14px;background:var(--card-background-color);box-shadow:0 6px 20px rgba(0,0,0,.06);margin-bottom:10px}.country-map-header{display:flex;align-items:center;gap:8px;font-size:11px;font-weight:700;color:var(--primary-text-color)}.country-map-header ha-icon{--mdc-icon-size:18px;color:var(--dratek-teal-dark,#007c7c)}.active-country-pill{margin-left:auto;padding:3px 9px;border-radius:999px;background:rgba(0,155,155,.14);color:var(--dratek-teal-dark,#007c7c);font-size:10px;font-weight:700}.country-map-svg-wrap{width:100%;border-radius:var(--r-m);background:#0f172a;overflow:hidden;padding:10px;box-sizing:border-box}.country-map-svg{width:100%;height:auto;max-height:220px;display:block}.map-country-group{cursor:pointer;transition:transform .15s ease}.map-country-shape{fill:#1e293b;stroke:#475569;stroke-width:2;stroke-linejoin:round;transition:fill .15s ease,stroke .15s ease,filter .15s ease}.map-country-group:hover .map-country-shape{fill:#334155;stroke:#00a2a5}.map-country-group.is-active .map-country-shape{fill:rgba(0,162,165,.35);stroke:#00a2a5;stroke-width:3;filter:url(#mapGlow)}.map-country-flag{font-size:22px;pointer-events:none;text-anchor:middle;filter:drop-shadow(0 1px 3px rgba(0,0,0,.7))}.map-country-group.is-active .map-country-flag{font-size:26px}.map-country-label{fill:#e2e8f0;font-size:13px;font-weight:700;font-family:sans-serif;letter-spacing:.04em;pointer-events:none;text-anchor:middle}.map-country-group.is-active .map-country-label{fill:#fff;font-size:14px;filter:drop-shadow(0 2px 4px rgba(0,0,0,.8))}.country-buttons-row{display:grid;grid-template-columns:repeat(auto-fit,minmax(95px,1fr));gap:6px}.country-pick-btn{display:inline-flex;align-items:center;gap:5px;padding:5px 8px;border:1px solid var(--divider-color);border-radius:8px;background:var(--secondary-background-color);color:var(--primary-text-color);font-size:10px;font-weight:700;cursor:pointer;box-shadow:none;transition:border-color .15s ease,background .15s ease}.country-pick-btn:hover{border-color:var(--dratek-teal,#009b9b);background:rgba(0,155,155,.08)}.country-pick-btn.is-active{border-color:var(--dratek-teal-dark,#007c7c);background:rgba(0,155,155,.16);color:var(--dratek-teal-dark,#007c7c);font-weight:700}.meteoradar-layers-card{display:grid;gap:9px;padding:11px 13px;border:1px solid var(--divider-color);border-radius:var(--r-m);background:var(--secondary-background-color)}.meteoradar-layers-card>strong{display:flex;align-items:center;gap:7px;color:var(--primary-text-color);font-size:11px;font-weight:700;letter-spacing:.03em;text-transform:uppercase}.meteoradar-layers-card>strong ha-icon{--mdc-icon-size:18px;color:var(--dratek-teal-dark,#007c7c)}.meteoradar-layers-options{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:8px}.meteoradar-layer-toggle{display:flex;align-items:center;gap:8px;padding:8px 10px;border:1px solid var(--divider-color);border-radius:var(--r-s);background:var(--card-background-color);color:var(--primary-text-color);font-size:10px;font-weight:700;cursor:pointer}.meteoradar-layer-toggle:hover{border-color:var(--dratek-teal,#009b9b)}.meteoradar-layer-toggle ha-icon{--mdc-icon-size:18px;color:var(--dratek-teal-dark,#007c7c);flex:0 0 auto}.meteoradar-layer-toggle input{margin:0;flex:0 0 auto;accent-color:var(--dratek-teal-dark,#007c7c)}.meteoradar-layer-toggle small{display:block;margin-top:2px;color:var(--secondary-text-color);font-size:9px;font-weight:600}.meteoradar-home-note{display:flex;align-items:center;gap:8px;padding:9px 11px;border:1px solid var(--dratek-status-note-line);border-radius:var(--r-m);background:var(--dratek-status-note-bg);color:var(--secondary-text-color);font-size:9px;line-height:1.4}.meteoradar-home-note ha-icon{--mdc-icon-size:18px;color:var(--dratek-teal-dark,#007c7c);flex:0 0 auto}.template-card-status-pill{display:inline-flex;align-items:center;gap:3px;padding:3px 7px;border-radius:999px;font-size:8px;font-weight:700;text-transform:uppercase;letter-spacing:.02em;white-space:nowrap}.template-card-status-pill.is-complete{background:var(--dratek-status-ok-bg);color:var(--dratek-status-ok-fg)}.template-card-status-pill.is-partial{background:var(--dratek-status-warn-bg);color:var(--dratek-status-warn-fg)}.template-card-status-pill.is-empty{background:var(--dratek-status-missing-bg);color:var(--dratek-status-missing-fg)}.template-card-status-pill ha-icon{--mdc-icon-size:16px}.template-literal-setting{display:grid;gap:4px}.template-literal-setting>span{font-size:8px;font-weight:700;color:var(--primary-text-color)}.template-literal-setting>input{box-sizing:border-box;width:100%;height:34px;padding:6px 9px;border:1px solid var(--divider-color);border-radius:8px;background:var(--card-background-color);color:var(--primary-text-color);font:500 11px/1.2 Arial,sans-serif}.template-literal-setting>input:focus{outline:2px solid rgba(0,155,155,.24);border-color:var(--dratek-teal,#009b9b)}
        .display-template-tile-actions{position:relative}.display-template-card{position:relative!important;isolation:isolate!important}.display-template-card.has-edit-overlay{overflow:hidden!important;border-color:var(--dratek-teal,#009b9b)!important;box-shadow:0 12px 32px rgba(0,155,155,.22)!important}.display-template-card-edit-view{position:absolute!important;inset:0!important;z-index:var(--dratek-z-menu,200)!important;width:100%!important;height:100%!important;box-sizing:border-box!important;background:var(--card-background-color)!important;display:flex!important;flex-direction:column!important;justify-content:space-between!important;padding:12px 14px!important;gap:8px!important;border-radius:inherit!important}
        /* An unfinished template may still be sent, but it must not masquerade
           as live data in either preview. The layer is deliberately visual
           only (pointer-events:none), leaving selection, configuration and the
           orange send button fully usable.

           The wash used to be a ~70 % opaque cream over a diagonal hatch,
           which hid the very thing it was captioning: the template came out
           as a cream rectangle with a warning printed on it, and that reads
           as a screen that has been switched off rather than as one running
           on sample data. It is a light tint now - the artwork stays legible
           straight through it - and the copy sits on a small card of its own
           so it keeps its contrast over whatever the template happens to be
           drawing underneath. */
        .template-unconfigured-warning{position:absolute;inset:0;z-index:40;box-sizing:border-box;display:grid;place-items:center;padding:10px;pointer-events:none;overflow:hidden;background:rgba(255,247,230,.3);color:#7c2d12;box-shadow:inset 0 0 0 2px #f59e0b;text-align:center}
        .template-unconfigured-warning.is-partial{background:rgba(255,250,224,.28);color:#713f12;box-shadow:inset 0 0 0 2px #d9a400}
        /* The card sits ON the tint, not in it: opaque white, so none of the
           amber wash bleeds up through the notice and nothing on it is being
           read through a colour cast. The tint is for the artwork behind. */
        .template-unconfigured-warning-content{width:min(92%,260px);display:grid;place-items:center;gap:6px;box-sizing:border-box;padding:11px 13px;border:1px solid rgba(180,83,9,.22);border-radius:var(--r-m);background:#ffffff;box-shadow:0 6px 18px rgba(120,53,15,.16)}
        .template-unconfigured-warning-content>ha-icon{color:var(--accent-ink);--mdc-icon-size:32px}
        .template-unconfigured-warning.is-partial .template-unconfigured-warning-content>ha-icon{color:#b77900}
        .template-unconfigured-warning-content strong{display:block;max-width:100%;font-size:13px;font-weight:700;line-height:1.1;text-wrap:balance}
        .template-unconfigured-warning-content small{display:block;max-width:100%;color:#854d0e;font-size:9px;font-weight:700;line-height:1.25;text-wrap:balance}
        .template-unconfigured-warning-actions{display:flex;align-items:center;justify-content:center;flex-wrap:wrap;gap:5px;margin-top:4px;pointer-events:none}
        /* The one thing on this layer that can be clicked, so it is sized like
           it: it used to be a 25 px chip in 9 px type, smaller than the label
           above it and no bigger than the passive "you can still send it" pill
           it sat next to. */
        .template-unconfigured-warning-actions>button{min-height:36px;display:inline-flex;align-items:center;justify-content:center;gap:6px;padding:9px 17px;border:1px solid #b45309;border-radius:var(--r-s);background:#b45309;color:#fff;box-shadow:0 3px 8px rgba(120,53,15,.26);font:inherit;font-size:12px;font-weight:700;line-height:1;cursor:pointer;pointer-events:auto}
        .template-unconfigured-warning-actions>button:hover{background:#92400e;border-color:#92400e;transform:translateY(-1px)}
        .template-unconfigured-warning-actions>button ha-icon{--mdc-icon-size:18px}
        .display-template-tile-preview .template-unconfigured-warning{border-radius:13px}
        .display-template-tile-preview .display-template-gear{z-index:50}
        .designer-device-screen[data-has-config-warning="true"] .template-device-layout{position:relative;z-index:7}
        .template-overlay-text{border-radius:var(--element-radius,0)}
        @media(max-width:1180px){.template-selection-toolbar{flex-wrap:wrap}.template-selection-toolbar>.template-selection-tool-group:last-child{margin-left:auto}.template-selection-global-tools{flex-wrap:wrap}}
        .template-standalone-editor{position:relative;box-sizing:border-box;width:min(92%,var(--template-canvas-width,780px));height:auto;max-height:none;aspect-ratio:var(--template-canvas-ratio);overflow:hidden;border:2px solid #111;border-radius:3px;background:#fff;box-shadow:0 12px 32px rgba(15,23,42,.16);transition:width .15s ease,aspect-ratio .15s ease}.template-standalone-editor>.template-display-slot{position:absolute;inset:0;width:100%;height:100%;transform:scale(var(--template-preview-zoom,1));transform-origin:center;transition:transform .15s ease}.template-standalone-editor .display-template-surface{position:absolute;inset:0;width:100%!important;height:100%!important}.template-standalone-editor .template-responsive-preview{width:100%;height:100%}
        .template-preview-history-actions{position:absolute;z-index:95;top:10px;right:10px;display:flex;gap:5px;padding:4px;border:1px solid rgba(15,23,42,.12);border-radius:10px;background:rgba(255,255,255,.94);box-shadow:0 5px 16px rgba(15,23,42,.14);backdrop-filter:blur(5px)}
        .template-preview-history-actions button{box-sizing:border-box;width:32px;height:32px;min-height:32px;display:grid;place-items:center;padding:0;border:0;border-radius:7px;background:transparent;color:var(--primary-text-color);box-shadow:none}
        .template-preview-history-actions button:hover:not(:disabled){transform:none;background:rgba(0,155,155,.11);color:var(--dratek-teal-dark)}
        .template-preview-history-actions button:disabled{opacity:.32;cursor:not-allowed}.template-preview-history-actions ha-icon{--mdc-icon-size:20px}
        .template-designer-save-row{box-sizing:border-box;min-height:54px;display:flex;align-items:center;justify-content:flex-end;margin-bottom:6px}
        .template-designer-save-btn{background:var(--dratek-orange,#ff6b00);color:#fff;box-shadow:0 4px 12px rgba(255,107,0,.28)}
        .template-designer-save-btn:hover:not(:disabled){background:var(--dratek-orange-dark,#d95700)}
        .template-bottom-palette{position:absolute;z-index:90;left:68px;top:clamp(0px,calc(var(--palette-anchor,0) * 50px),260px);box-sizing:border-box;width:min(640px,calc(100vw - 170px));max-height:620px;display:grid;gap:9px;padding:12px 14px;border:1px solid rgba(0,155,155,.3);border-radius:var(--r-m);background:var(--card-background-color);box-shadow:0 18px 48px rgba(15,23,42,.2)}
        .template-bottom-palette.is-text,.template-bottom-palette.is-shapes{width:min(390px,calc(100vw - 170px))}.template-bottom-palette.is-charts,.template-bottom-palette.is-gauges,.template-bottom-palette.is-controls{width:min(460px,calc(100vw - 170px))}
        .template-bottom-palette>header{display:flex;align-items:center;justify-content:space-between;gap:12px}
        .template-bottom-palette>header span strong,.template-bottom-palette>header span small{display:block}
        .template-bottom-palette>header span strong{font-size:11px}.template-bottom-palette>header span small{margin-top:2px;color:var(--secondary-text-color);font-size:8px}
        .template-bottom-palette>header button{width:30px;height:30px;min-height:30px;display:grid;place-items:center;padding:0;border:0;border-radius:8px;background:var(--secondary-background-color);color:var(--secondary-text-color);box-shadow:none}
        .template-bottom-palette>header button:hover{transform:none;background:rgba(0,155,155,.1);color:var(--dratek-teal-dark)}
        .template-palette-items{display:grid;grid-template-columns:repeat(auto-fill,minmax(76px,1fr));gap:8px;max-height:520px;overflow:auto}
        .template-palette-item{box-sizing:border-box;min-width:0;min-height:68px;display:grid;grid-template-rows:32px auto;place-items:center;gap:4px;padding:7px 5px;border:1px solid var(--divider-color);border-radius:var(--r-s);background:var(--secondary-background-color);color:var(--primary-text-color);box-shadow:none;text-align:center;cursor:grab}
        .template-palette-item:hover{transform:translateY(-1px);border-color:var(--dratek-teal);background:rgba(0,155,155,.07)}
        .template-palette-item ha-icon{color:var(--dratek-teal-dark);--mdc-icon-size:28px}.template-palette-item span{max-width:100%;overflow:hidden;font-size:8px;font-weight:700;text-overflow:ellipsis;white-space:nowrap}
        .template-palette-items.is-layers{display:block}.template-palette-layers{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:6px}
        .template-palette-layers>div{display:grid;grid-template-columns:22px minmax(0,1fr) 30px;align-items:center;gap:6px;padding:6px 7px;border:1px solid var(--divider-color);border-radius:8px;background:var(--secondary-background-color)}
        .template-palette-layers>div.is-selected{border-color:var(--dratek-teal);background:rgba(0,155,155,.1)}
        .template-library-image{position:relative;box-sizing:border-box;min-width:0;min-height:92px;display:block;border:1px solid var(--divider-color);border-radius:var(--r-s);background:var(--secondary-background-color);overflow:hidden}
        .template-library-image>button:first-child{box-sizing:border-box;width:100%;height:100%;min-height:92px;display:grid;grid-template-rows:62px auto;place-items:center;gap:4px;padding:6px;border:0;background:transparent;color:var(--primary-text-color);box-shadow:none}
        .template-library-image>button:first-child:hover{transform:none;background:rgba(0,155,155,.06)}
        .template-library-image img{display:block;max-width:100%;width:100%;height:62px;object-fit:contain;image-rendering:pixelated;background:#fff}
        .template-library-image>button:first-child span{max-width:100%;overflow:hidden;font-size:8px;font-weight:700;text-overflow:ellipsis;white-space:nowrap}
        .template-library-image-remove{position:absolute;z-index:2;right:4px;top:4px;width:24px;height:24px;min-height:24px;display:grid;place-items:center;padding:0;border:1px solid rgba(198,40,40,.3);border-radius:7px;background:rgba(255,255,255,.94);color:var(--dratek-ink-bad,#c62828);box-shadow:0 2px 7px rgba(15,23,42,.14)}
        .template-library-image-remove:hover{transform:none;background:#c62828;color:#fff}.template-library-image-remove ha-icon{--mdc-icon-size:16px}
        .template-overlay-image img{object-fit:fill}
        .template-generated-code,.template-overlay-qr svg,.template-overlay-barcode svg{width:100%;height:100%;display:block;background:#fff;shape-rendering:crispEdges;pointer-events:none}
        .template-palette-visual{width:34px;height:30px;display:grid;place-items:center;border-radius:8px;background:linear-gradient(145deg,rgba(0,155,155,.12),rgba(0,155,155,.025));color:var(--dratek-teal-dark)}
        .template-palette-item:hover .template-palette-visual{background:rgba(0,155,155,.18)}.template-palette-visual ha-icon{--mdc-icon-size:24px!important}
        .template-palette-item:has(.template-palette-preview){min-height:96px;grid-template-rows:58px auto;padding:7px}.template-palette-preview{box-sizing:border-box;width:100%;height:58px;display:grid;place-items:center;overflow:hidden;border:1px solid #d7d7d7;border-radius:5px;background:#fff!important;color:#111;--element-color:#111;--element-fill:#fff;--element-stroke:#111}.template-palette-preview span{max-width:none;overflow:visible;font-size:inherit;font-weight:inherit;text-overflow:clip;white-space:normal}.template-palette-preview>ha-icon{color:#111;--mdc-icon-size:32px!important}.template-palette-text-sample{max-width:100%;overflow:hidden;color:#111;font-size:clamp(9px,var(--element-font-size),20px);line-height:1.05;text-overflow:ellipsis;white-space:nowrap}.template-palette-button-sample{box-sizing:border-box;max-width:94%;padding:6px 9px;border:3px solid #111;border-radius:var(--element-radius);color:#111;font-size:10px;font-weight:700;white-space:nowrap}.template-palette-shape-sample{box-sizing:border-box;width:70%;height:70%;border:2px solid var(--element-stroke);border-radius:var(--element-radius);background:var(--element-fill)}.template-palette-shape-sample.is-circle{width:43px;border-radius:50%}.template-palette-line-sample{width:82%;height:3px;background:#111;transform:rotate(-12deg)}
        .template-palette-preview.template-overlay-chart,.template-palette-preview.template-overlay-gauge,.template-palette-preview.template-overlay-slider,.template-palette-preview.template-overlay-signal{padding:5px!important}.template-palette-preview .eink-chart-visual,.template-palette-preview .eink-gauge-visual,.template-palette-preview .eink-progress-visual,.template-palette-preview .template-signal-visual{width:100%;height:100%}.template-palette-preview .eink-component-value{font-size:11px}.template-palette-preview .eink-component-label{font-size:5px}.template-palette-preview .template-signal-visual{padding:3px 5px}.template-palette-preview .template-signal-visual>.eink-signal-label{left:20px;right:24px;font-size:7px}.template-palette-preview .template-signal-visual>i{width:22px;min-width:22px;height:12px}.template-palette-preview .template-signal-visual>i em{width:6px;height:6px}
        .template-overlay-chart{padding:5px;border-radius:var(--element-radius);overflow:hidden}.template-overlay-chart.variant-sparkline{padding:2px;border-color:transparent;background:transparent}
        .template-overlay-chart svg{display:block;width:100%;height:100%;overflow:visible}.template-overlay-chart polyline{fill:none;stroke:var(--element-color);stroke-width:3;stroke-linecap:round;stroke-linejoin:round;vector-effect:non-scaling-stroke}
        .template-overlay-gauge .template-gauge-ring{box-shadow:none!important}
        .template-gauge-ring{position:relative;width:78%;height:78%;display:grid;place-items:center;border:0;border-radius:50%;background:conic-gradient(var(--element-color) var(--gauge-value),var(--element-stroke) 0)}.template-gauge-ring:after{content:"";position:absolute;inset:9%;border-radius:50%;background:var(--element-fill)}.template-gauge-ring b{position:relative;z-index:1;color:var(--element-color);font-size:11px;font-weight:700}
        .template-semicircle-gauge{position:relative;width:88%;height:58%;align-self:end;overflow:hidden}.template-semicircle-gauge:before{content:"";position:absolute;left:5%;right:5%;bottom:-75%;aspect-ratio:1;border:10px solid var(--element-stroke);border-radius:50%}.template-semicircle-gauge i{position:absolute;left:50%;bottom:4px;width:42%;height:5px;border-radius:999px;background:var(--element-color);transform:rotate(calc(-90deg + var(--gauge-value)));transform-origin:left center}.template-semicircle-gauge b{position:absolute;left:0;right:0;bottom:7px;color:var(--element-color);font-size:11px;font-weight:700;text-align:center}
        .template-battery-gauge{position:relative;box-sizing:border-box;width:82%;height:62%;display:grid;place-items:center;border:4px solid var(--element-stroke);border-radius:4px;background:var(--element-fill)}.template-battery-gauge:after{content:"";position:absolute;right:-7px;width:5px;height:44%;border-radius:0 2px 2px 0;background:var(--element-stroke)}.template-battery-gauge i{position:absolute;inset:3px auto 3px 3px;max-width:calc(100% - 6px);background:var(--element-color)}.template-battery-gauge b{position:relative;z-index:1;padding:1px 3px;background:#fff;color:#111;font-size:8px}
        .template-thermometer-gauge{position:relative;width:38%;height:88%;border:4px solid var(--element-stroke);border-radius:999px;background:var(--element-fill)}.template-thermometer-gauge:after{content:"";position:absolute;left:50%;bottom:-6px;width:19px;height:19px;border:4px solid var(--element-stroke);border-radius:50%;background:var(--element-color);transform:translateX(-50%)}.template-thermometer-gauge i{position:absolute;left:50%;bottom:5px;width:6px;max-height:calc(100% - 8px);border-radius:999px;background:var(--element-color);transform:translateX(-50%)}.template-thermometer-gauge b{position:absolute;left:calc(100% + 7px);top:40%;color:var(--element-color);font-size:8px;white-space:nowrap}
        .template-overlay-slider.variant-progress .template-slider-track{height:60%;min-height:8px;border:2px solid var(--element-stroke);background:var(--element-fill);overflow:hidden}.template-overlay-slider.variant-progress .template-slider-track b{display:none}
        .template-overlay-signal{padding:3px 7px;border:var(--element-stroke-width) solid var(--element-stroke);border-radius:var(--element-radius);background:var(--element-fill)}.template-signal-visual{box-sizing:border-box;width:100%;height:100%;display:flex;align-items:center;justify-content:center;gap:6px;min-width:0}.template-signal-visual ha-icon{flex:0 0 auto;color:var(--element-color);--mdc-icon-size:min(42%,22px)}.template-signal-visual b{overflow:hidden;color:var(--element-color);font-size:var(--element-font-size);font-weight:var(--element-font-weight);text-overflow:ellipsis;white-space:nowrap}.template-signal-visual>i{position:relative;width:30%;min-width:25px;height:62%;min-height:12px;margin-left:auto;border:2px solid var(--element-stroke);border-radius:999px;background:#fff}.template-signal-visual>i em{position:absolute;left:2px;top:50%;height:72%;aspect-ratio:1;border-radius:50%;background:var(--element-stroke);transform:translateY(-50%)}.template-overlay-signal.variant-on .template-signal-visual>i em{left:auto;right:2px;background:var(--element-color)}.template-overlay-signal.variant-picture{padding:4px}.template-overlay-signal.variant-picture .template-signal-visual{display:grid;grid-template-rows:1fr auto;gap:1px}.template-overlay-signal.variant-picture ha-icon{--mdc-icon-size:min(65%,32px)}.template-overlay-signal.variant-picture b{font-size:8px}
        /* Grafy a ukazatele jsou samostatné stavební prvky, nikoli miniaturní
           šablony. Obrys výběru patří editoru; samotný objekt žádnou kartu nemá. */
        .template-overlay-chart,.template-overlay-gauge,.template-overlay-slider{padding:0!important;border:0!important;border-radius:0!important;background:transparent!important;overflow:visible}.template-overlay-signal{padding:0!important;border:0!important;background:transparent!important;overflow:visible}
        /* Prvky šablon. Blok si celý svůj vzhled kreslí sám přes
           _renderTemplateBlock, takže obal nesmí přidat rámeček ani podklad -
           jinak by měl na displeji krabičku, kterou žádná připravená šablona
           nemá. */
        /* Composite elements draw their own frame, fill and every line
           inside them, so the overlay that carries them must add nothing.
           The CSS box they used to be built from is gone. */
        .template-overlay-chart,.template-overlay-gauge,.template-overlay-slider,.template-overlay-signal,.template-overlay-qr,.template-overlay-barcode,.template-overlay-button,.template-overlay-icon{padding:0!important;border:0!important;border-radius:0!important;background:transparent!important;overflow:visible}
        .template-component-visual{width:100%;height:100%;display:block;overflow:visible}
        .template-property-colors button.is-inherit{border-style:dashed;background:transparent;color:var(--secondary-text-color)}.template-property-colors button.is-inherit ha-icon{--mdc-icon-size:16px}.template-property-colors button.is-inherit.is-selected{border-style:solid;color:var(--dratek-teal-dark)}
        .template-palette-visual .template-component-visual{width:100%;height:100%}
        .template-overlay-block{padding:0!important;border:0!important;border-radius:0!important;background:transparent!important;overflow:visible}
        .template-block-visual{width:100%;height:100%;display:block;overflow:visible}
        .template-bottom-palette.is-blocks .template-palette-items{display:grid;grid-template-columns:1fr;gap:10px}
        .template-block-group{display:grid;gap:6px}
        .template-block-group>small{color:var(--secondary-text-color);font-size:7px;font-weight:700;letter-spacing:.06em;text-transform:uppercase}
        .template-block-group-items{display:grid;grid-template-columns:repeat(auto-fill,minmax(96px,1fr));gap:6px}
        .template-palette-item.is-block-tool{display:grid;grid-template-rows:auto auto;gap:5px;align-content:start;padding:6px}
        .template-block-tile{box-sizing:border-box;width:100%;height:58px;display:grid;place-items:center;padding:3px;border:1px solid var(--divider-color);border-radius:6px;background:#fff;overflow:hidden}
        [data-template-palette-bitmap]>img{display:block;width:100%;height:100%;min-width:0;min-height:0;object-fit:contain;image-rendering:pixelated}
        .template-block-tile svg{width:100%;height:100%}
        .template-block-section .template-property-section-body{gap:10px}
        .template-block-check{display:flex;align-items:center;gap:6px;color:var(--secondary-text-color);font-size:8px;font-weight:700}
        .template-block-repeat{display:grid;gap:7px}
        .template-block-entries{display:grid;gap:7px}
        .template-block-entry{display:grid;gap:6px;padding:7px;border:1px solid var(--divider-color);border-radius:8px;background:var(--secondary-background-color)}
        .template-block-entry>header{display:flex;align-items:center;justify-content:space-between;color:var(--secondary-text-color);font-size:8px;font-weight:700}
        .template-block-entry>header button{width:22px;height:22px;min-height:22px;display:grid;place-items:center;padding:0;border:0;border-radius:6px;background:transparent;color:var(--secondary-text-color);box-shadow:none}
        .template-block-entry>header button:hover{background:rgba(199,32,32,.12);color:var(--dratek-ink-bad,#c62828)}
        .template-block-entry>header button ha-icon{--mdc-icon-size:16px}
        .template-block-entry-fields{display:grid;gap:6px}
        .template-block-add{width:100%;min-height:32px;display:flex;align-items:center;justify-content:center;gap:5px;padding:6px;border:1px dashed var(--divider-color);border-radius:8px;background:transparent;color:var(--primary-text-color);box-shadow:none;font-size:8px}
        .template-block-add[disabled]{opacity:.45;cursor:not-allowed}
        .template-block-add ha-icon{--mdc-icon-size:16px}
        .template-block-side{display:grid;gap:7px;padding-top:9px;border-top:1px dashed var(--divider-color)}
        .template-block-side h5{margin:0;color:var(--secondary-text-color);font-size:8px;font-weight:700;letter-spacing:.06em;text-transform:uppercase}
        .eink-chart-visual,.eink-gauge-visual,.eink-progress-visual{position:relative;box-sizing:border-box;width:100%;height:100%;display:block;min-width:0;min-height:0;background:transparent}
        .eink-chart-visual>svg{box-sizing:border-box;width:100%!important;height:100%!important;display:block;padding:2px}.eink-chart-visual.variant-donut>svg{padding:0}
        .eink-component-label{position:absolute;z-index:2;left:2px;top:1px;max-width:52%;overflow:hidden;color:#111;font-size:7px;font-weight:700;letter-spacing:.04em;line-height:1;text-overflow:ellipsis;text-transform:uppercase;white-space:nowrap}
        .eink-component-value{position:absolute;z-index:2;right:2px;top:0;color:#111;font-size:17px;font-weight:700;line-height:1}.eink-component-value em,.eink-progress-visual strong em{margin-left:1px;font-size:8px;font-style:normal;font-weight:700}
        .eink-chart-visual.variant-donut .eink-component-value{left:50%;right:auto;top:50%;transform:translate(-50%,-50%);font-size:16px}.eink-chart-visual.variant-donut .eink-component-label{left:50%;bottom:-1px;transform:translateX(-50%);white-space:nowrap}
.template-overlay-chart polyline{fill:none;stroke:var(--element-color);stroke-width:var(--element-stroke-width);stroke-linecap:square;stroke-linejoin:round;vector-effect:non-scaling-stroke}
        .eink-gauge-visual{display:grid;place-items:center}.eink-gauge-visual>.eink-component-label{left:50%;top:auto;bottom:0;transform:translateX(-50%);white-space:nowrap}.eink-gauge-visual>.template-gauge-ring{box-sizing:border-box;width:100%;height:100%;background:conic-gradient(var(--element-color) var(--gauge-value),var(--element-stroke) 0)}.eink-gauge-visual>.template-gauge-ring:after{background:var(--element-fill)}
        .eink-gauge-visual>.template-semicircle-gauge,.eink-gauge-visual>.template-battery-gauge,.eink-gauge-visual>.template-thermometer-gauge{max-width:90%;max-height:86%}.eink-gauge-visual .eink-gauge-value{position:absolute;z-index:2;left:50%;top:50%;display:flex;align-items:baseline;transform:translate(-50%,-50%);color:#111}.eink-gauge-value strong{font-size:17px;font-weight:700;line-height:1}.eink-gauge-value em{font-size:8px;font-style:normal;font-weight:700}.eink-gauge-visual.variant-battery .eink-gauge-value,.eink-gauge-visual.variant-thermometer .eink-gauge-value{left:auto;right:0;transform:translateY(-50%)}
        .template-signal-visual{position:relative;box-sizing:border-box;width:100%;height:100%;display:flex;align-items:center;justify-content:flex-start;gap:6px;min-width:0;padding:4px 8px;border:max(3px,var(--element-stroke-width)) solid var(--element-stroke);border-radius:var(--element-radius);background:var(--element-fill)}.template-signal-visual.is-active{background:var(--element-color);border-color:var(--element-color)}.template-signal-visual.is-active>ha-icon,.template-signal-visual.is-active>.eink-signal-label,.template-signal-visual.is-active>small{color:#fff}.template-signal-visual.is-inactive{border-color:#111;color:#111}.template-signal-visual ha-icon{flex:0 0 auto;color:var(--element-color);--mdc-icon-size:min(55%,22px)}.template-signal-visual>.eink-signal-label{position:absolute;z-index:2;left:22px;right:28px;top:50%;display:block;overflow:hidden;color:var(--element-color);font-size:var(--element-font-size);font-weight:700;line-height:1;text-align:center;text-overflow:ellipsis;white-space:nowrap;transform:translateY(-50%);pointer-events:none}.template-signal-visual>small{margin-left:auto;color:var(--element-color);font-size:8px;font-weight:700}.template-signal-visual>i{position:relative;width:34px;min-width:34px;height:19px;margin-left:auto;border:3px solid var(--element-stroke);border-radius:999px;background:#fff}.template-signal-visual>i em{position:absolute;left:2px;top:50%;width:11px;height:11px;border-radius:50%;background:var(--element-stroke);transform:translateY(-50%)}.template-signal-visual.is-active>i{border-color:#fff;background:transparent}.template-signal-visual.is-active>i em{left:auto;right:2px;background:#fff;transform:translateY(-50%)}
        .eink-progress-visual{display:grid;grid-template-rows:auto minmax(7px,1fr) auto;align-items:center}.eink-progress-visual>strong{justify-self:end;color:var(--element-stroke);font-size:15px;font-weight:700;line-height:1}.eink-progress-visual .template-slider-track{box-sizing:border-box;width:100%;height:12px;min-height:12px;border:3px solid var(--element-stroke);border-radius:999px;background:var(--element-fill)}.eink-progress-visual .template-slider-track i{border-radius:999px;background:var(--element-color)}.eink-progress-scale{display:flex;justify-content:space-between;color:var(--element-stroke);font-size:6px;font-weight:700}
        .template-component-toggles{display:grid;grid-template-columns:1fr 1fr;gap:6px}.template-component-toggles label{min-width:0}.template-component-toggles input{position:absolute;opacity:0;pointer-events:none}.template-component-toggles span{box-sizing:border-box;min-height:30px;display:flex;align-items:center;gap:6px;padding:5px 7px;border:1px solid var(--divider-color);border-radius:7px;background:var(--secondary-background-color);color:var(--secondary-text-color);font-size:8px;font-weight:700;cursor:pointer}.template-component-toggles i{box-sizing:border-box;width:13px;height:13px;flex:0 0 13px;border:2px solid #9ca3af;border-radius:3px;background:#fff}.template-component-toggles input:checked+span{border-color:rgba(0,155,155,.45);background:rgba(0,155,155,.08);color:var(--primary-text-color)}.template-component-toggles input:checked+span i{border-color:var(--dratek-teal);background:var(--dratek-teal);box-shadow:inset 0 0 0 2px #fff}
        .template-property-wide select,.template-property-wide textarea{box-sizing:border-box;width:100%;padding:5px 7px;border:1px solid var(--divider-color);border-radius:var(--r-s);background:var(--card-background-color);color:var(--primary-text-color);font:inherit;font-size:9px}.template-property-wide select{height:32px}.template-property-wide textarea{min-height:62px;resize:vertical;line-height:1.45}.template-ha-binding ha-selector{display:block;width:100%}.template-entity-current{display:grid;grid-template-columns:27px minmax(0,1fr);align-items:center;gap:7px;padding:8px;border:1px solid rgba(0,155,155,.28);border-radius:8px;background:rgba(0,155,155,.06)}.template-entity-current ha-icon{color:var(--dratek-teal-dark);--mdc-icon-size:20px}.template-entity-current span,.template-entity-current strong,.template-entity-current small{display:block;min-width:0}.template-entity-current strong,.template-entity-current small{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.template-entity-current strong{font-size:9px}.template-entity-current small,.template-entity-help,.template-history-count{margin:2px 0 0;color:var(--secondary-text-color);font-size:7px;line-height:1.4}.template-history-clear{min-height:32px;display:flex;align-items:center;justify-content:center;gap:6px;border:1px solid var(--divider-color);border-radius:7px;background:var(--secondary-background-color);color:var(--primary-text-color);font-size:8px;font-weight:700}.template-history-clear ha-icon{--mdc-icon-size:16px}
        /* One visual language for the entire template studio. The compact
           category rail is the reference: white surfaces, quiet borders,
           teal active states and no oversized floating action blocks. */
        .display-template-drop-panel>.display-template-send-button.is-success{border-color:var(--ok);background:#16803c;color:#fff;box-shadow:0 7px 18px rgba(22,128,60,.24)}.display-template-drop-panel>.display-template-send-button.is-success:hover:not(:disabled){border-color:#126c33;background:#126c33}.display-template-drop-panel>.display-template-send-button.is-error{border-color:var(--bad);background:#c62828;color:#fff;box-shadow:0 7px 18px rgba(198,40,40,.2)}
        .template-selection-title,.template-selection-fixed-head,.template-selection-fixed-tools{border-color:var(--studio-line);background:var(--studio-surface);box-shadow:var(--studio-shadow)}
        .template-selection-fixed-head{background:var(--studio-surface)}.template-selection-fixed-tools{background:var(--studio-surface)}
        .template-viewport-switch{border-color:transparent;background:var(--studio-soft)}.template-viewport-switch button{border:1px solid transparent;border-radius:var(--r-s)}.template-viewport-switch button:hover{border-color:rgba(0,155,155,.25);background:rgba(0,155,155,.06)}.template-viewport-switch button.is-active{border-color:rgba(0,155,155,.4);background:rgba(0,155,155,.12);color:var(--dratek-teal-dark);box-shadow:inset 3px 0 0 var(--dratek-teal)}
        .template-selection-fixed-tools .template-selection-field input{border-color:var(--studio-line);background:var(--studio-soft)}.template-selection-fixed-tools .template-selection-field small{border-color:var(--studio-line);background:var(--studio-surface)}
        .template-selection-fixed-tools .template-selection-tool-group>button{border-color:transparent;border-radius:var(--r-s);background:transparent}.template-selection-fixed-tools .template-selection-tool-group>button:hover:not(:disabled){border-color:rgba(0,155,155,.28);background:rgba(0,155,155,.07);color:var(--dratek-teal-dark)}
        .template-selection-fixed-tools{gap:8px;padding:6px 9px}.template-toolbar-cluster{box-sizing:border-box;height:32px;display:flex;align-items:center;gap:3px;padding:0;border:0;background:transparent}.template-toolbar-cluster.is-actions{margin-left:auto}.template-toolbar-cluster .template-selection-divider{height:21px;margin-inline:3px;background:var(--studio-line)}
        .template-toolbar-cluster.is-view{gap:9px}
        .template-toolbar-cluster>.template-preview-zoom{height:30px;padding:0;border:0;border-radius:0;background:transparent;box-shadow:none}.template-toolbar-cluster>.template-preview-zoom button{width:29px;height:29px;min-height:29px;border:0;border-radius:0;background:transparent}.template-toolbar-cluster>.template-preview-zoom button:hover:not(:disabled){background:transparent;color:var(--dratek-teal)}.template-toolbar-cluster>.template-preview-zoom .template-preview-zoom-value{width:45px!important;color:var(--primary-text-color);font-size:8px;font-weight:700}
        .template-toolbar-cluster.is-actions>button{width:30px;height:30px;min-height:30px;border:0;border-radius:0;background:transparent}.template-toolbar-cluster.is-actions>button:hover:not(:disabled){border:0;background:transparent;color:var(--dratek-teal);box-shadow:none}.template-toolbar-cluster.is-actions>button.is-danger:hover:not(:disabled){border:0;background:transparent;color:var(--dratek-ink-bad,#c62828)}.template-selection-fixed-tools button:focus-visible{outline:2px solid var(--dratek-teal);outline-offset:1px;border-radius:3px}
        .template-toolbar-cluster{height:36px}.template-toolbar-cluster ha-icon{--mdc-icon-size:24px}.template-toolbar-cluster .template-format-group>button{height:32px;min-height:32px}.template-toolbar-cluster .template-zoom-control>button{height:32px;min-height:32px}.template-toolbar-cluster>.template-preview-zoom{height:34px}.template-toolbar-cluster>.template-preview-zoom button{width:34px;height:34px;min-height:34px}.template-toolbar-cluster.is-actions>button{width:34px;height:34px;min-height:34px}.template-selection-fixed-tools>.template-toolbar-cluster.is-actions ha-icon{--mdc-icon-size:24px}.template-selection-fixed-tools>.template-toolbar-cluster.is-actions>button.is-danger ha-icon{--mdc-icon-size:20px}
        .template-standalone-editor{border-width:1px;border-radius:2px;box-shadow:0 8px 22px rgba(15,23,42,.14)}
        .template-bottom-palette{border-color:var(--studio-line);background:var(--studio-surface);box-shadow:0 16px 42px rgba(15,23,42,.16)}.template-palette-item{border-color:transparent;border-radius:var(--r-s);background:var(--studio-soft)}.template-palette-item:hover{border-color:rgba(0,155,155,.35);background:rgba(0,155,155,.08);box-shadow:inset 3px 0 0 var(--dratek-teal)}
        @media(max-width:1050px){.template-selection-fields{order:3;flex-basis:100%}}
        @media(max-width:800px){.template-tool-rail button{width:38px;height:40px;min-height:40px}.template-bottom-palette{left:52px;width:min(520px,calc(100vw - 82px))}.template-bottom-palette.is-text,.template-bottom-palette.is-shapes,.template-bottom-palette.is-charts,.template-bottom-palette.is-gauges,.template-bottom-palette.is-controls{width:min(420px,calc(100vw - 82px))}.template-selection-bar{flex-wrap:wrap}.template-selection-title{min-width:0}.template-selection-hint{flex-basis:calc(100% - 150px)}.template-selection-fields{grid-template-columns:repeat(3,minmax(58px,1fr));flex-basis:100%}}
        @media(max-width:800px){.template-selection-bar.is-locked-controls{display:grid;grid-template-columns:minmax(0,1fr)}.template-selection-fixed-tools{display:flex;gap:4px;padding-inline:6px}.template-toolbar-cluster{gap:2px}.template-selection-fixed-tools>.template-selection-tool-group{margin-left:auto;gap:2px}.template-selection-fixed-tools>.template-selection-tool-group>button{width:32px;height:32px;min-height:32px}.template-selection-fixed-tools>.template-preview-zoom button{width:32px;height:32px;min-height:32px}.template-selection-fixed-tools>.template-preview-zoom .template-preview-zoom-value{width:39px!important}.template-selection-divider{margin-inline:1px}.template-format-control{gap:5px}.template-format-group.is-orientation>button>span{display:none}.template-format-group>button{padding:0 7px}.template-format-size{display:none}}
        /* User-created cards stay directly behind the create tile and carry the
           same teal shop identity as the rest of the DRATEK interface. */
        .display-template-library .display-template-card.is-user-created{border-color:rgba(0,155,155,.34);background:linear-gradient(145deg,rgba(0,155,155,.075),rgba(221,249,247,.34) 58%,var(--card-background-color));box-shadow:0 0 0 1px rgba(0,155,155,.055),0 10px 28px rgba(0,124,124,.065)}
        .display-template-library .display-template-card.is-user-created:hover{border-color:rgba(0,155,155,.58);background:linear-gradient(145deg,rgba(0,155,155,.12),rgba(221,249,247,.5) 58%,var(--card-background-color));box-shadow:0 0 0 2px rgba(0,155,155,.08),0 12px 32px rgba(0,124,124,.09)}
        .display-template-card.is-user-created .display-template-kind-icon{background:var(--dratek-teal);color:#fff}
        .user-template-owner-mark{width:26px;height:26px;display:grid;place-items:center;border-radius:8px;background:rgba(0,155,155,.13);color:var(--dratek-teal-dark)}
        .user-template-owner-mark ha-icon{--mdc-icon-size:18px}
        .user-template-catalog-canvas{position:absolute;inset:0;display:block;overflow:hidden;background:#fff}
        .user-template-captured-preview{width:100%;height:100%;display:block;object-fit:fill;image-rendering:pixelated}
        .user-template-rotated-canvas{position:absolute;inset:0;display:block;transform-origin:center}
        .template-editor-overlays.is-whole-canvas-rotated,.user-template-rotated-canvas.is-whole-canvas-rotated{transform-origin:center}
        .user-template-catalog-canvas .template-overlay{pointer-events:none;cursor:default}
        .user-template-created-note{display:flex;align-items:center;gap:6px;min-height:28px;color:var(--dratek-teal-dark);font-size:8px;font-weight:700}
        .user-template-created-note ha-icon{--mdc-icon-size:16px}
        /* Seznam displejů: každý řádek používá stejné čitelné sloupce a údaje
           jednoho displeje už nejsou roztržené mezi okraje karty. */
        @media(max-width:1180px){
        }
        @media(max-width:820px){
        }
        @media(max-width:520px){
        }
        /* Seznam na hlavní stránce je skutečný jednořádkový přehled. Všechny
           části zůstávají vystředěné a žádný breakpoint kartu znovu nerozbalí. */
        .display-template-drop-zones{display:block;grid-template-columns:none;grid-template-rows:none;gap:0}.display-template-drop-zone{position:absolute;box-sizing:border-box;transform:scale(.965);transform-origin:center}.template-placement-preview{position:relative;display:block;flex:0 0 104px;width:104px}.template-placement-preview .template-placement-slot{position:absolute;box-sizing:border-box;display:block;flex:none;overflow:hidden}.template-placement-option.is-slot{align-items:center}
        /* Template placement follows the application's blue/teal interaction
           colour in the click dialog and in both drag-and-drop surfaces. */
        .template-space-dialog-icon{background:rgba(0,155,155,.11);color:var(--dratek-teal-dark,#007c7c)}
        .template-space-dialog small{color:var(--dratek-teal-dark,#007c7c)}
        .template-placement-slot.is-incoming{outline-color:var(--dratek-teal,#009b9b)}
        .template-placement-preview .template-placement-slot.is-incoming>b{background:var(--dratek-teal,#009b9b)}
        .display-template-drop-zone{border-color:rgba(0,155,155,.5);color:var(--dratek-teal-dark,#007c7c)}
        .display-template-drop-zone>b{color:var(--dratek-teal-dark,#007c7c)}
        .display-template-drop-zone.is-target{background:rgba(0,155,155,.2);border-color:var(--dratek-teal,#009b9b);box-shadow:inset 0 0 0 2px var(--dratek-teal,#009b9b)}
        .display-template-drop-zone.is-target>b{background:var(--dratek-teal,#009b9b)}
        .display-template-editor-stage .display-template-surface.is-element-drag-over{outline-color:var(--dratek-teal,#009b9b)!important}
        /* The display configurator remains inside the visible viewport. Its
           compact heading leaves the flexible middle row to the device preview. */
        @media(min-width:801px){.display-template-drop-panel{box-sizing:border-box;height:calc(100dvh - var(--dratek-sticky-top,12px) - 28px);max-height:calc(100dvh - var(--dratek-sticky-top,12px) - 28px);grid-template-rows:auto auto minmax(0,1fr) auto auto;gap:7px;padding:9px;overflow:visible}.display-template-drop-panel.is-small-display{grid-template-rows:auto minmax(0,1fr) auto auto}.display-template-dropzone{min-height:0;height:100%}.display-template-dropzone .template-physical-preview{height:100%;padding:4px}.display-template-dropzone .template-physical-preview .device-preview-fit{height:100%;max-height:100%;display:grid;place-items:center}}
        .display-grid-layout-controls{gap:6px;padding:7px}.display-grid-layout-controls>header{grid-template-columns:25px minmax(0,1fr);gap:6px}.display-grid-layout-controls>header>span{width:25px;height:25px;border-radius:7px}.display-grid-layout-controls>header ha-icon{--mdc-icon-size:16px}.display-grid-layout-controls>header strong{font-size:9px}.display-grid-layout-controls>header small{margin-top:1px;font-size:6px}.display-grid-layout-trigger{min-height:40px;grid-template-columns:39px minmax(0,1fr) 16px;gap:6px;padding:5px 7px}.display-grid-layout-trigger .display-grid-layout-mini{width:37px;height:27px}.display-grid-layout-trigger small{font-size:6px}.display-grid-layout-trigger strong{font-size:9px}.display-grid-layout-trigger em{font-size:6px}.display-grid-layout-trigger>ha-icon{--mdc-icon-size:16px}
        .display-grid-layout-popup{grid-template-columns:repeat(2,minmax(0,1fr));gap:5px;max-height:min(360px,62vh)}.display-grid-layout-popup-option{min-width:0;min-height:48px;grid-template-columns:38px minmax(0,1fr) 15px;gap:6px;padding:6px}.display-grid-layout-popup-option .display-grid-layout-mini{width:36px;height:26px}.display-grid-layout-popup-option strong{font-size:8px}.display-grid-layout-popup-option small{font-size:6px}.display-grid-layout-popup-option>ha-icon{--mdc-icon-size:16px}
        @container (min-width:340px){.display-grid-layout-controls{grid-template-columns:minmax(125px,.75fr) minmax(0,1.25fr);align-items:center}.display-grid-layout-popup{left:auto;right:0;width:min(430px,calc(100cqw - 2px))}}
        .template-device-layout.layout-mixed-5.is-layout-transposed,.display-grid-layout-mini.layout-mixed-5.is-transposed{grid-template-columns:repeat(3,minmax(0,1fr));grid-template-rows:repeat(6,minmax(0,1fr))}.template-device-layout.layout-mixed-5.is-layout-transposed>.template-display-slot:nth-child(1),.display-grid-layout-mini.layout-mixed-5.is-transposed>i:nth-child(1){grid-column:1;grid-row:1/4}.template-device-layout.layout-mixed-5.is-layout-transposed>.template-display-slot:nth-child(2),.display-grid-layout-mini.layout-mixed-5.is-transposed>i:nth-child(2){grid-column:1;grid-row:4/7}.template-device-layout.layout-mixed-5.is-layout-transposed>.template-display-slot:nth-child(3),.display-grid-layout-mini.layout-mixed-5.is-transposed>i:nth-child(3){grid-column:2/4;grid-row:1/3}.template-device-layout.layout-mixed-5.is-layout-transposed>.template-display-slot:nth-child(4),.display-grid-layout-mini.layout-mixed-5.is-transposed>i:nth-child(4){grid-column:2/4;grid-row:3/5}.template-device-layout.layout-mixed-5.is-layout-transposed>.template-display-slot:nth-child(5),.display-grid-layout-mini.layout-mixed-5.is-transposed>i:nth-child(5){grid-column:2/4;grid-row:5/7}
        .custom-image-template-widget{display:grid;gap:10px;padding:13px;border:1px solid var(--divider-color);border-radius:var(--r-m);background:var(--secondary-background-color)}.custom-image-template-preview{overflow:hidden;border:1px solid var(--divider-color);border-radius:8px;background:#fff}.custom-image-template-preview img{display:block;width:100%;height:100%;object-fit:contain;image-rendering:auto}.custom-image-template-widget button{display:flex;align-items:center;justify-content:center;gap:7px}.custom-image-template-widget>small{overflow:hidden;color:var(--secondary-text-color);font-size:13px;font-weight:700;text-overflow:ellipsis;white-space:nowrap}.custom-image-template-widget>p{margin:0;color:var(--secondary-text-color);font-size:13px;line-height:1.45}
        /* Dithered images are normally shown smaller than their physical pixel
           dimensions in settings and catalog cards. Smooth downsampling blends
           the physical ink dots into the intended optical colour instead of
           producing uneven pixel clusters and moire. Pixelated rendering remains
           available in the editor when the user deliberately zooms in. */
        canvas[data-device-preview],.display-template-dropzone .template-dithered-preview,.display-template-tile-preview .user-template-captured-preview{image-rendering:auto!important}.display-template-dropzone.is-pixel-zoom .template-dithered-preview{image-rendering:-moz-crisp-edges!important;image-rendering:pixelated!important}.display-template-dropzone.has-template{cursor:grab;touch-action:none}.display-template-dropzone.has-template.is-panning{cursor:grabbing}.display-template-dropzone.has-template .device-preview-fit{transform:translate(var(--template-preview-pan-x,0px),var(--template-preview-pan-y,0px)) scale(var(--template-preview-zoom,1));transform-origin:center}.template-preview-mouse-hint b{color:var(--dratek-teal-dark,#007c7c);font-variant-numeric:tabular-nums}
        .custom-image-studio{display:grid;gap:12px;min-height:calc(100dvh - 150px)}.custom-image-studio-header{display:grid;grid-template-columns:40px minmax(220px,1fr) auto;align-items:center;gap:12px;padding:11px 13px}.custom-image-studio-back{width:38px;height:38px;min-height:38px;display:grid;place-items:center;padding:0;border:1px solid var(--divider-color);border-radius:var(--r-s);background:var(--secondary-background-color);color:var(--primary-text-color);box-shadow:none}.custom-image-studio-title small,.custom-image-studio-title strong,.custom-image-studio-title em{display:block}.custom-image-studio-title small{color:var(--dratek-teal-dark);font-size:8px;font-weight:700;text-transform:uppercase;letter-spacing:.08em}.custom-image-studio-title strong{margin-top:2px;font-size:17px}.custom-image-studio-title em{margin-top:2px;color:var(--secondary-text-color);font-size:9px;font-style:normal}.custom-image-studio-actions{display:flex;gap:7px}.custom-image-studio-actions button{min-height:38px;display:flex;align-items:center;gap:6px;padding:7px 10px;border:1px solid var(--divider-color);border-radius:var(--r-s);background:var(--secondary-background-color);color:var(--primary-text-color);box-shadow:none;font-size:9px;font-weight:700}.custom-image-studio-actions button.is-primary{border-color:var(--dratek-teal);background:var(--dratek-teal);color:#fff}.custom-image-studio-layout{display:grid;grid-template-columns:minmax(0,1.45fr) minmax(330px,.85fr);gap:12px;min-height:610px}.custom-image-stage-card{min-width:0;display:grid;grid-template-rows:minmax(0,1fr) auto;padding:12px;overflow:hidden;background:linear-gradient(145deg,var(--secondary-background-color),var(--card-background-color))}.custom-image-stage{position:relative;display:grid;place-items:center;min-height:520px;overflow:hidden;border:1px solid var(--divider-color);border-radius:12px;background-color:#dfe5e7;background-image:linear-gradient(45deg,#eef1f2 25%,transparent 25%),linear-gradient(-45deg,#eef1f2 25%,transparent 25%),linear-gradient(45deg,transparent 75%,#eef1f2 75%),linear-gradient(-45deg,transparent 75%,#eef1f2 75%);background-size:22px 22px;background-position:0 0,0 11px,11px -11px,-11px 0;cursor:grab;touch-action:none}.custom-image-stage.is-panning{cursor:grabbing}.custom-image-stage img{display:block;max-width:92%;max-height:92%;object-fit:contain;image-rendering:auto;transform:translate(var(--image-pan-x,0px),var(--image-pan-y,0px)) scale(var(--image-zoom,1));transform-origin:center;will-change:transform;pointer-events:none}.custom-image-stage-empty{display:grid;justify-items:center;gap:8px;color:var(--secondary-text-color)}.custom-image-stage-empty ha-icon{--mdc-icon-size:48px}.custom-image-stage-card>footer{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 3px 0;font-size:9px}.custom-image-stage-card>footer span{display:flex;align-items:center;gap:5px;color:var(--secondary-text-color)}.custom-image-stage-card>footer ha-icon{--mdc-icon-size:16px}.custom-image-gallery{min-width:0;display:grid;grid-template-rows:auto minmax(0,1fr) auto auto;gap:10px;padding:12px}.custom-image-gallery>header{display:flex;align-items:center;justify-content:space-between;gap:10px}.custom-image-gallery>header small,.custom-image-gallery>header strong{display:block}.custom-image-gallery>header small{color:var(--secondary-text-color);font-size:13px;font-weight:700;text-transform:uppercase}.custom-image-gallery>header strong{margin-top:2px;font-size:13px}.custom-image-gallery>header>b{padding:4px 7px;border-radius:999px;background:rgba(0,155,155,.11);color:var(--dratek-teal-dark);font-size:13px}.custom-image-gallery-grid{align-content:start;display:grid;grid-template-columns:1fr 1fr;gap:8px;max-height:360px;overflow:auto;padding:1px}.custom-image-gallery-item{position:relative;display:grid;grid-template-rows:auto auto;overflow:hidden;border:1px solid var(--divider-color);border-radius:var(--r-s);background:var(--secondary-background-color)}.custom-image-gallery-item.is-active{border-color:var(--dratek-teal);box-shadow:0 0 0 2px rgba(0,155,155,.12)}.custom-image-gallery-select{display:grid;grid-template-rows:88px auto;min-width:0;padding:0;border:0;border-radius:0;background:transparent;color:var(--primary-text-color);box-shadow:none;text-align:left}.custom-image-gallery-select img{width:100%;height:88px;display:block;object-fit:cover;image-rendering:auto;background:#fff}.custom-image-gallery-select>span{min-width:0;padding:7px}.custom-image-gallery-select strong,.custom-image-gallery-select small{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.custom-image-gallery-select strong{font-size:13px}.custom-image-gallery-select small{margin-top:2px;color:var(--secondary-text-color);font-size:13px}.custom-image-gallery-item>label{display:flex;align-items:center;padding:0 7px 7px}.custom-image-gallery-item>label>input{position:absolute;opacity:0}.custom-image-gallery-item>label>span{display:flex;align-items:center;gap:4px;padding:4px 6px;border-radius:var(--r-s);background:var(--card-background-color);color:var(--secondary-text-color);font-size:13px;font-weight:700;cursor:pointer}.custom-image-gallery-item>label>input:checked+span{background:rgba(0,155,155,.14);color:var(--dratek-teal-dark)}.custom-image-gallery-item>label ha-icon{--mdc-icon-size:16px}.custom-image-gallery-remove{position:absolute;right:5px;top:5px;width:25px;height:25px;min-height:25px;display:grid;place-items:center;padding:0;border:0;border-radius:7px;background:rgba(255,255,255,.9);color:var(--dratek-ink-bad,#c62828);box-shadow:0 2px 7px rgba(0,0,0,.15)}.custom-image-gallery-remove ha-icon{--mdc-icon-size:16px}.custom-image-gallery-empty{grid-column:1/-1;display:grid;justify-items:center;gap:5px;padding:30px;color:var(--secondary-text-color);text-align:center}.custom-image-gallery-empty ha-icon{--mdc-icon-size:32px}.custom-image-cycle-settings{display:grid;gap:8px;padding:10px;border:1px solid var(--divider-color);border-radius:var(--r-s);background:var(--secondary-background-color)}.custom-image-cycle-switch>input{position:absolute;opacity:0}.custom-image-cycle-switch>span{display:grid;grid-template-columns:31px minmax(0,1fr);align-items:center;gap:8px}.custom-image-cycle-switch i{position:relative;width:31px;height:18px;border-radius:999px;background:#aeb7ba}.custom-image-cycle-switch i:after{content:"";position:absolute;left:2px;top:2px;width:14px;height:14px;border-radius:50%;background:#fff;transition:left .15s}.custom-image-cycle-switch>input:checked+span i{background:var(--dratek-teal)}.custom-image-cycle-switch>input:checked+span i:after{left:15px}.custom-image-cycle-switch strong{font-size:13px}.custom-image-cycle-settings>label:not(.custom-image-cycle-switch){display:grid;grid-template-columns:1fr 120px;align-items:center;gap:8px;font-size:13px;font-weight:700}.custom-image-cycle-settings select{height:31px;border:1px solid var(--divider-color);border-radius:7px;background:var(--card-background-color);color:var(--primary-text-color);font-size:13px}.custom-image-cycle-settings p{display:flex;gap:5px;margin:0;color:var(--secondary-text-color);font-size:13px;line-height:1.4}.custom-image-cycle-settings p ha-icon{flex:0 0 auto;--mdc-icon-size:16px}.custom-image-gallery>.template-save-row{margin:0}.display-template-dropzone.is-image-navigation{cursor:grab;touch-action:none}.display-template-dropzone.is-image-navigation.is-panning{cursor:grabbing}.display-template-dropzone.is-image-navigation .device-preview-fit{transform:translate(var(--template-preview-pan-x,0px),var(--template-preview-pan-y,0px));transform-origin:center}.template-preview-mouse-hint{display:flex;align-items:center;gap:5px;color:var(--secondary-text-color);font-size:8px;font-weight:700}.template-preview-mouse-hint ha-icon{--mdc-icon-size:16px}@media(max-width:900px){.custom-image-studio-header{grid-template-columns:38px minmax(0,1fr)}.custom-image-studio-actions{grid-column:1/-1;display:grid;grid-template-columns:repeat(3,1fr)}.custom-image-studio-actions button{justify-content:center}.custom-image-studio-layout{grid-template-columns:1fr}.custom-image-stage{min-height:390px}.custom-image-gallery-grid{grid-template-columns:repeat(3,1fr);max-height:none}}@media(max-width:560px){.custom-image-studio-actions{grid-template-columns:1fr}.custom-image-gallery-grid{grid-template-columns:1fr 1fr}.custom-image-stage{min-height:300px}}
        .display-template-dropzone.is-image-navigation .device-preview-fit{transform:translate(var(--template-preview-pan-x,0px),var(--template-preview-pan-y,0px)) scale(var(--template-preview-zoom,1))}
        .custom-image-stage-screen{width:92%;max-height:92%;display:grid;overflow:hidden;border:2px solid #1f2937;border-radius:5px;background:#fff;box-shadow:0 12px 30px rgba(15,23,42,.18)}.custom-image-stage-screen img{display:block;width:100%;height:100%;max-width:none;max-height:none}.custom-image-stage.is-pixel-zoom img{image-rendering:-moz-crisp-edges;image-rendering:pixelated}.custom-image-stage-screen img.fit-cover{object-fit:cover}.custom-image-stage-screen img.fit-contain{object-fit:contain}.custom-image-stage-screen img.fit-stretch{object-fit:fill}
        .custom-image-studio-submit{display:grid;grid-template-columns:1fr;gap:8px}.custom-image-studio-submit button{min-height:46px;display:flex;align-items:center;justify-content:center;gap:6px;border-radius:var(--r-s);font-size:11px;font-weight:700}.custom-image-studio-submit button.primary{border:1px solid var(--dratek-orange,#ff6b00);background:var(--dratek-orange,#ff6b00);color:#fff}.custom-image-studio-submit ha-icon{--mdc-icon-size:20px}
        .template-catalog-lazy-preview{position:absolute;inset:0;display:grid;place-items:center;overflow:hidden;background:#fff}.template-catalog-lazy-preview>svg{width:100%;height:100%;display:block}.template-catalog-preview-skeleton{width:72%;display:grid;gap:8px;opacity:.48}.template-catalog-preview-skeleton i{display:block;height:8px;border-radius:999px;background:linear-gradient(90deg,#e5eaeb 20%,#f7f9f9 48%,#e5eaeb 76%);background-size:220% 100%;animation:template-preview-pulse 1.1s ease-in-out infinite}.template-catalog-preview-skeleton i:nth-child(2){width:54%}.template-catalog-preview-skeleton i:nth-child(3){width:82%}@keyframes template-preview-pulse{to{background-position:-220% 0}}.template-catalog-empty-preview{position:absolute;inset:0;display:grid;place-content:center;justify-items:center;gap:7px;border:1px dashed rgba(0,155,155,.35);background:linear-gradient(145deg,rgba(0,155,155,.04),#fff);color:var(--secondary-text-color)}.template-catalog-empty-preview ha-icon{--mdc-icon-size:28px;color:var(--dratek-teal)}.template-catalog-empty-preview small{font-size:8px;font-weight:700}.display-template-editor-stage[data-template-designer-viewport-canvas]{overflow:hidden;cursor:grab;touch-action:none}.display-template-editor-stage[data-template-designer-viewport-canvas].is-panning{cursor:grabbing}.template-standalone-editor[data-template-designer-artboard]{transform:translate(var(--template-designer-pan-x,0px),var(--template-designer-pan-y,0px)) scale(var(--template-preview-zoom,1));transform-origin:center;transition:width .15s ease,aspect-ratio .15s ease;will-change:transform}.template-standalone-editor[data-template-designer-artboard]>.template-display-slot{transform:none}
        .transit-stop-picker{display:grid;gap:10px}.transit-stop-picker>label{display:grid;gap:6px;font-size:10px}.transit-stop-picker>label>span{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:7px}.transit-stop-picker input{box-sizing:border-box;min-width:0;height:38px;padding:7px 10px;border:1px solid var(--divider-color);border-radius:var(--r-s);background:var(--card-background-color);color:var(--primary-text-color);font:500 12px Arial,sans-serif}.transit-stop-picker button.primary-action{display:flex;align-items:center;gap:5px}.transit-stop-results{display:grid;grid-auto-rows:max-content;align-content:start;gap:6px;max-height:310px;overflow:auto}.transit-stop-results>button{display:grid;min-height:54px;box-sizing:border-box;grid-template-columns:24px minmax(0,1fr) 18px;align-items:center;gap:8px;padding:9px 10px;border:1px solid var(--divider-color);border-radius:var(--r-s);background:var(--secondary-background-color);color:var(--primary-text-color);text-align:left;cursor:pointer}.transit-stop-results>button:hover{border-color:var(--dratek-teal,#009b9b);background:rgba(0,155,155,.08)}.transit-stop-results strong,.transit-stop-results small{display:block}.transit-stop-results small{margin-top:3px;color:var(--secondary-text-color);font-size:11px;line-height:1.3}.transit-stop-results ha-icon{--mdc-icon-size:18px;color:var(--dratek-teal-dark,#007c7c)}
        ${STUDIO_THEME_CSS}
        ${STUDIO_OVERVIEW_CSS}
        ${NAVIGATION_CSS}
        ${DETAIL_CSS}
        ${GALLERY_CSS}
        ${TEMPLATE_SETTINGS_CSS}
        ${WIZARD_CSS}
        ${STUDIO_FINISH_CSS}
        ${BEZEL_CSS}
        ${GATEWAY_WIZARD_CSS}
        ${STATUS_ICONS_CSS}
        ${PARITY_CSS}
        ${DISPLAY_LOCK_CSS}
        ${DRATEK_SEND_CSS}
        ${DEVTOOLS_CSS}
        ${DS_TOKENS_CSS}
        ${DS_CSS}
      </style>
      <div class="page">
        <div class="app-header">
          <div class="topbar">
            <div class="brand"><a class="header-brand-link" href="https://dratek.cz/" target="_blank" rel="noopener noreferrer" title="Otevřít e-shop DRATEK.CZ v nové záložce"><img class="header-brand-logo" src="${this._frontendAssetUrl("dratek-eink-header.png")}" alt="DRÁTEK.CZ eInk"><img class="header-brand-mark" src="${this._frontendAssetUrl("dratek-eink-logo.png")}" alt="DRÁTEK.CZ eInk"></a><div class="brand-description"><strong>Správa eInk displejů</strong><span>BLE diagnostika · správa připojení</span></div><span class="version-badge">v${DRATEK_EINK_VERSION}</span></div>
            <div class="header-actions">${this._renderLanguageSwitch()}${this._renderThemeToggle()}${this._renderHelpButton()}${this._renderMenuButton()}</div>
          </div>
          ${this._renderPrimaryNav()}
        </div>
        ${this._renderSystemAlerts(result)}
        ${this._activeTab === "devices" ? `<div class="tab-panel studio-devices">
          ${this._renderStudioDevicesTab(result)}
        </div>` : ""}
        ${this._activeTab === "topology" ? `<div class="tab-panel">
          <div class="studio-head"><div class="studio-head-title"><h1>Připojení</h1><span>Jak se obsah dostává z Home Assistantu na displeje.</span></div>${this._renderGatewayRefreshButton()}</div>
          ${this._renderSubNav("connection")}
          ${typeof this._renderConnectionMap === "function"
            ? this._renderConnectionMap(result.devices)
            : `<div class="card connection-map-card is-graph-mode">${this._renderGatewayMindMap(result.devices, topologyGroups)}</div>`}
          ${this._renderScanDebug(result)}
        </div>` : ""}
        ${this._activeTab === "display-settings" ? `<div class="tab-panel">
          ${this._renderDisplaySettingsPage()}
        </div>` : ""}
        ${this._activeTab === "queue" ? `<div class="tab-panel">
          ${this._renderSending()}
        </div>` : ""}
        ${this._activeTab === "automations" ? `<div class="tab-panel">
          ${this._renderAutomations()}
        </div>` : ""}
        ${this._activeTab === "advanced" ? `<div class="tab-panel advanced-panel">
          ${this._renderAdvancedPage()}
        </div>` : ""}
        ${this._activeTab === "gateways" ? `<div class="tab-panel gateways-panel">
          ${(() => {
            const online = this._gateways.filter((gateway) => gateway.status && gateway.status.ok).length;
            const free = this._gateways.filter((gateway) => gateway.status?.ok && !this._gatewayActiveJob(gateway)).length;
            const busy = this._gateways.filter((gateway) => Boolean(this._gatewayActiveJob(gateway))).length;
            const total = this._gateways.length;
            const sentence = !total ? "Zatím žádná" : online === total ? `${total} ${this._plural(total, "gateway", "gatewaye", "gatewayí")} · všechny fungují` : `${total} ${this._plural(total, "gateway", "gatewaye", "gatewayí")} · <b class="studio-attention">${total - online} neodpovídá</b>`;
            const manage = this._gatewaySubtab !== "discover" && this._gatewaySubtab !== "create";
            // Opened from Pokročilé > Firmware gatewayí: same header as the other inner pages there.
            if (this._advancedFrom && this._gatewaySubtab === "create") return `${this._renderAdvancedBack()}<div class="studio-head"><div class="studio-head-title"><h1>Firmware gatewayí</h1><span>Nahrání firmwaru a nastavení Wi-Fi přes USB.</span></div></div>`;
            return `<div class="studio-head"><div class="studio-head-title"><h1>Připojení</h1><span>${sentence}</span></div>${manage ? this._renderGatewayRefreshButton() : ""}</div>${manage ? this._renderSubNav("connection") : ""}`;
          })()}
          ${this._renderGatewayWorkspace()}
        </div>` : ""}
        ${this._renderWizard()}
        ${this._renderDkRoot?.() || ""}
      </div>
      `;
    // A render that produces the very same markup has nothing to swap in, and
    // the swap is not free: it throws away every canvas (each one then has to
    // be redrawn), every scroll position and the focused field. Polling, live
    // entity updates and repeated interactions all land here with unchanged
    // output, so the cheap string compare pays for itself many times over.
    // The nodes that stay also keep the listeners _bind() gave them, which is
    // why binding and the language pass are skipped along with the swap.
    // The markup is authored in Czech and translated in place afterwards, so
    // the language belongs in the key: without it, switching to English would
    // produce the same markup, skip the swap, and never run the pass that does
    // the translating.
    const renderKey = `${this._uiLanguage()} ${markup}`;
    if (this._staticStylesReady && renderKey === this._lastRenderKey && this.shadowRoot.querySelector(".page")) {
      this._syncStickyOffset();
      this._paint();
      return;
    }
    this._lastRenderKey = renderKey;

    const uiState = this._captureUiState();
    if (!this._staticStylesReady) {
      this.shadowRoot.innerHTML = markup;
      this._staticStylesReady = true;
    } else {
      const pageStart = markup.indexOf('<div class="page">');
      const template = document.createElement("template");
      template.innerHTML = markup.slice(pageStart);
      const nextPage = template.content.firstElementChild;
      const currentPage = this.shadowRoot.querySelector(".page");
      if (currentPage && nextPage) currentPage.replaceWith(nextPage);
      else this.shadowRoot.innerHTML = markup;
    }
    this._applyUiLanguage();
    this._restoreUiState(uiState);
    this._bind();
    this._bindDisplayLock?.();
    this._bindEditorV3?.();
    this._bindMapEvents?.();
    this._mountConnectionMap?.();
    this._syncStickyOffset();
    this._ensureDesignerFont();
    // Every canvas in the page was just replaced by the swap above, so whatever
    // an earlier _paint() in this same task drew is gone. _paint() dedupes
    // itself per task, which is right for repeated paints but wrong across a
    // render: without clearing the flag here the paint below (and any the
    // caller makes afterwards) silently does nothing and the new canvases stay
    // blank. That is what made the display preview vanish when the same
    // template was applied twice in a row - the second apply renders, and its
    // dithered image is already cached, so no async image load ever arrives to
    // trigger the late repaint that hides the problem on a first apply.
    this._paintedInCurrentTask = false;
    this._paint();
    this._balanceGalleryGrids();
  },

  // The last row of a gallery group is stretched so the block ends flush: with 4 columns and 6 looks the two
  // in the last row take two columns each, with 7 looks the last three take 1 + 1 + 2. A lone card stays as it is.
  _balanceGalleryGrids() {
    const root = this.shadowRoot;
    if (!root) return;
    root.querySelectorAll(".display-template-grid").forEach((grid) => {
      const cards = [...grid.children];
      cards.forEach((card) => { card.style.gridColumn = ""; card.classList.remove("is-span"); });
      const columns = getComputedStyle(grid).gridTemplateColumns.split(" ").filter(Boolean).length;
      const remainder = cards.length % columns;
      if (columns < 2 || remainder < 2) return;
      const last = cards.slice(-remainder);
      const base = Math.floor(columns / remainder);
      let extra = columns - base * remainder;
      last.forEach((card, index) => {
        const span = base + (index >= remainder - extra ? 1 : 0);
        if (span > 1) { card.style.gridColumn = `span ${span}`; card.classList.add("is-span"); }
      });
    });
  },

  // The catalog's search bar and the template drop panel stick to the top of the
  // page - but so does the panel's own header, and it is taller than they allowed
  // for, so both pinned themselves 12 px from the viewport and ended up completely
  // behind it. Measured here rather than guessed: the header's height depends on
  // how its brand, actions and tab bar wrap, which changes with the window.
  // The panel does not own the window: Home Assistant docks its own sidebar (256 px) to the
  // left, so the room the panel really has is the host's width, not the viewport's. Every
  // responsive rule of the Studio layer therefore keys off data-w on the host (tokens m520 ..
  // m1300 mean "the host is at most that wide"), and the fixed bottom bars of the phone
  // layout are placed over the host, not over the whole screen.
  _syncLayoutWidth() {
    const page = this.shadowRoot?.querySelector(".page");
    const box = (page && page.getBoundingClientRect().width > 0 ? page : this).getBoundingClientRect();
    const width = Math.round(box.width) || window.innerWidth;
    const tokens = [520, 620, 760, 900, 1000, 1100, 1200, 1300].filter((limit) => width <= (limit === 760 ? 900 : limit)).map((limit) => `m${limit}`).join(" ");
    if (this.getAttribute("data-w") !== tokens) { this.setAttribute("data-w", tokens); this._balanceGalleryGrids?.(); }
    this.style.setProperty("--dratek-left", `${Math.max(0, Math.round(box.left))}px`);
    this.style.setProperty("--dratek-w", `${width}px`);
    if (typeof ResizeObserver === "function" && !this._hostObserver) {
      this._hostObserver = new ResizeObserver(() => this._syncLayoutWidth());
      this._hostObserver.observe(this);
    }
  },

  _syncStickyOffset() {
    this._syncLayoutWidth();
    const root = this.shadowRoot;
    const page = root?.querySelector(".page");
    const header = root?.querySelector(".app-header") || root?.querySelector(".topbar");
    if (!page) return;
    // In the Studio layout the header is a navigation rail down the left edge, so
    // it takes no height away from anything that sticks to the top. Measuring
    // it anyway made every sticky bar park a whole screen down and collapsed
    // the heights that are computed from this offset (the connection map).
    const headerBox = header ? header.getBoundingClientRect() : null;
    const pageWidth = page.getBoundingClientRect().width || 0;
    const isRail = !!headerBox && pageWidth > 0 && headerBox.width < pageWidth * 0.4;
    const height = headerBox && !isRail ? Math.round(headerBox.height) : (isRail ? 12 : 0);
    // The header pads its own bottom by 10px, so a bar parked exactly at the
    // header's edge still gets the same air above it - and the air is opaque.
    const value = `${height}px`;
    if (page.style.getPropertyValue("--dratek-sticky-top") !== value) {
      page.style.setProperty("--dratek-sticky-top", value);
    }
    // Measuring once per render is too early: the header is still growing while
    // its webfont arrives and while the tab bar works out whether it wraps, and
    // after that only a window resize measured it again. Every sticky section
    // below then parked at that first, too-small offset and slid underneath the
    // header - which is what made list content show through the search bar.
    // Watching the header keeps the offset honest through font loading,
    // wrapping, a language switch and anything else that changes its height.
    if (header && typeof ResizeObserver === "function") {
      this._stickyHeaderObserver ||= new ResizeObserver(() => this._syncStickyOffset());
      if (this._observedStickyHeader !== header) {
        this._stickyHeaderObserver.disconnect();
        this._stickyHeaderObserver.observe(header);
        this._observedStickyHeader = header;
      }
    }
    // Kept on the instance, not anonymous. disconnectedCallback removes
    // `this._onWindowResize` - a property nothing ever assigned - so the arrow
    // function added here outlived every panel that added it, and each new
    // panel element (Home Assistant builds a fresh one when you navigate back)
    // left the previous one, its device drafts and its cached preview bitmaps
    // reachable from the window forever.
    if (this._onWindowResize) return;
    this._onWindowResize = () => this._syncStickyOffset();
    this._stickyOffsetBound = true;
    window.addEventListener("resize", this._onWindowResize);
  },

  _ensureDesignerFont() {
    if (!document.fonts || this._designerFontReady || this._designerFontLoading) return;
    const source = `url("${this._frontendAssetUrl("fonts/Arimo-wght.ttf")}") format("truetype")`;
    const faces = [
      new FontFace("DRATEK eInk Sans", source, { style: "normal", weight: "600" }),
      new FontFace("DRATEK eInk Sans", source, { style: "normal", weight: "700" }),
      // Same file under its own name: the SVG blocks ask for "Arimo, Arial, ..." (see FONT in panel-template-svg).
      new FontFace("Arimo", source, { style: "normal", weight: "400 700" }),
    ];
    this._designerFontLoading = Promise.all(faces.map((face) => face.load())).then(async (loadedFaces) => {
      loadedFaces.forEach((face) => document.fonts.add(face));
      await Promise.all([
        document.fonts.load('600 24px "DRATEK eInk Sans"'),
        document.fonts.load('700 24px "DRATEK eInk Sans"'),
      ]);
      this._designerFontReady = true;
      this._designerFontLoading = null;
      this._paint();
    }).catch(() => {
      // Kreslení nesmí zůstat zablokované, pokud prohlížeč vlastní font
      // odmítne načíst. V takovém případě jednou použijeme systémový fallback.
      this._designerFontReady = true;
      this._designerFontLoading = null;
      this._paint();
    });
  },

  _hash(text) {
    let hash = 0;
    for (let i = 0; i < text.length; i++) hash = ((hash << 5) - hash + text.charCodeAt(i)) | 0;
    return Math.abs(hash);
  },

  _message(err) {
    const candidates = [
      err?.body?.message,
      err?.body?.error,
      err?.error?.message,
      typeof err?.error === "string" ? err.error : "",
      err?.message,
      err?.code,
    ].map((value) => String(value || "").trim()).filter(Boolean);
    const generic = new Set([
      "unknown error",
      "unknown_error",
      "unknown-error",
      "error",
    ]);
    const specific = candidates.find((value) => !generic.has(value.toLowerCase()));
    if (specific) return specific;
    const fallback = String(err || "").trim();
    if (fallback && fallback !== "[object Object]" && !generic.has(fallback.toLowerCase())) return fallback;
    return "Home Assistant ukončil požadavek bez podrobností. Zkontrolujte poslední přenos ve frontě a protokol integrace.";
  },

  // Přístupnost modálních dialogů (průvodce, umístění šablony, prodejní cena, katalog):
  // fokus se při otevření přesune dovnitř, Tab zůstává uvnitř dialogu, Escape zavře dialogy bez
  // vlastní obsluhy a po zavření se fokus vrátí na prvek, ze kterého se dialog otevřel.
  _syncModalFocus() {
    const root = this.shadowRoot;
    if (!root) return;
    if (!this._modalFocusWatch) {
      this._modalFocusWatch = true;
      root.addEventListener("focusin", (event) => {
        const target = event.composedPath?.()[0];
        if (!target?.closest || target.closest(".wizard-backdrop,.price-sale-dialog-backdrop,.template-space-dialog-backdrop")) return;
        let sel = "";
        try {
          if (target.id) sel = `#${CSS.escape(target.id)}`;
          else {
            const attr = [...target.attributes].find((a) => a.name.startsWith("data-") && a.value.length < 120);
            if (attr) sel = `${target.tagName.toLowerCase()}[${attr.name}="${CSS.escape(attr.value)}"]`;
          }
        } catch (_e) { sel = ""; }
        this._lastOutsideFocus = sel;
      }, true);
    }
    const modal = root.querySelector(".wizard-backdrop,.price-sale-dialog-backdrop,.template-space-dialog-backdrop");
    if (!modal) {
      if (this._modalOpenerSel !== undefined && this._modalOpenerSel !== null) {
        const sel = this._modalOpenerSel;
        this._modalOpenerSel = null;
        const active = root.activeElement;
        if (sel && (!active || active === root.querySelector("body") || !active.closest?.("input,textarea,select"))) {
          try { root.querySelector(sel)?.focus?.({ preventScroll: true }); } catch (_e) { /* opener is gone */ }
        }
      }
      return;
    }
    if (this._modalOpenerSel === undefined || this._modalOpenerSel === null) this._modalOpenerSel = this._lastOutsideFocus || "";
    const box = modal.querySelector("[role=dialog],[role=alertdialog]") || modal;
    if (!box.hasAttribute("tabindex")) box.setAttribute("tabindex", "-1");
    const focusables = () => [...box.querySelectorAll('button,[href],input,select,textarea,summary,[tabindex]:not([tabindex="-1"])')].filter((el) => !el.disabled && el.getClientRects().length);
    if (!modal.dataset.focusTrap) {
      modal.dataset.focusTrap = "1";
      modal.addEventListener("keydown", (event) => {
        if (event.key === "Escape") {
          const close = box.querySelector("[data-price-sale-close],[data-template-placement=cancel]");
          if (close) { event.preventDefault(); event.stopPropagation(); close.click(); }
          return;
        }
        if (event.key !== "Tab") return;
        const list = focusables();
        const active = this.shadowRoot.activeElement;
        if (!list.length) { event.preventDefault(); box.focus(); return; }
        const first = list[0];
        const last = list[list.length - 1];
        if (event.shiftKey && (active === first || !box.contains(active))) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && (active === last || !box.contains(active))) { event.preventDefault(); first.focus(); }
      });
    }
    const active = root.activeElement;
    if (!active || !box.contains(active)) {
      const list = focusables();
      (list.find((el) => el.matches("input:not([type=hidden]),button.is-primary-soft,button[data-wizard-next]")) || list[0] || box).focus({ preventScroll: true });
    }
  },

  // Text pro nativní alert/confirm: v angličtině se přeloží po odstavcích.
  _nativeText(text) {
    const raw = String(text ?? "");
    if (this._uiLanguage?.() !== "en") return raw;
    return raw.split("\n\n").map((part) => this._translateUiValue(part)).join("\n\n");
  },

  // JSON ze souboru: bez klíčů __proto__/constructor/prototype (ochrana před prototype pollution)
  // a s limitem velikosti. Vrací prostý objekt nebo vyhodí srozumitelnou chybu.
  _safeJsonParse(text, maxBytes = 5 * 1024 * 1024) {
    const raw = String(text ?? "");
    if (raw.length > maxBytes) throw new Error("Soubor je příliš velký (limit 5 MB).");
    return JSON.parse(raw, (key, value) => (key === "__proto__" || key === "constructor" || key === "prototype" ? undefined : value));
  },

  _escape(value) {
    return String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  },
};
