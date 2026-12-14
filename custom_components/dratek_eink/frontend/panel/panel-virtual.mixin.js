// Virtuální testovací displeje (Pokročilé > Zařízení > Virtuální testovací displeje).
//
// The set itself lives in the backend (virtual_displays.py): "Přidat sadu"
// switches it on, "Odebrat všechny" removes every trace of it. This file only
// adds the controls, the "Virtuální" label shown on a card / in the detail and
// the English wording. Everything is opt-in; with the set switched off the
// panel looks and behaves exactly as before.
import { registerRedesignStrings } from "./panel-i18n-redesign.js?v=redesign-22-cp1";

registerRedesignStrings({
  "Virtuální": "Virtual",
  "Virtuální testovací displeje": "Virtual test displays",
  "Vyzkoušejte panel, šablony a odesílání bez skutečného displeje": "Try the panel, templates and sending without a real display",
  "Vyzkoušejte panel, šablony, editor a odesílání bez skutečného hardwaru. Displeje jsou jen simulované: nic se neodesílá přes Bluetooth ani přes gateway.": "Try the panel, templates, the editor and sending without real hardware. The displays are only simulated: nothing is sent over Bluetooth or through a gateway.",
  "Simulovaný displej pro testování, nejde o skutečný hardware": "Simulated display for testing, not real hardware",
  "Přidat sadu": "Add the set",
  "Odebrat všechny": "Remove all",
  "Sada je zapnutá.": "The set is switched on.",
  "Sada je vypnutá.": "The set is switched off.",
  "Co sada obsahuje": "What the set contains",
  "Adresa": "Address",
  "Rozlišení": "Resolution",
  "Paleta": "Palette",
  "Scénář": "Scenario",
  "Název": "Name",
  "Načítám…": "Loading…",
  "Přidávám…": "Adding…",
  "Odebírám…": "Removing…",
  "Odebrání smaže i náhledy, fronta a nastavení vytvořená pro virtuální displeje. Skutečné displeje se nijak nemění.": "Removing also deletes the previews, queue entries and settings made for the virtual displays. Real displays are not touched.",
  "Odeslání na virtuální displej se jen simuluje. Průběh uvidíte ve frontě, náhled se uloží jako po skutečném odeslání.": "Sending to a virtual display is only simulated. You see the progress in the queue and the preview is saved as after a real send.",
  "Virtuální displeje jsou i v Home Assistantu jako zařízení se senzory. Po přidání nebo odebrání sady se senzory úplně obnoví po restartu Home Assistantu.": "The virtual displays also appear in Home Assistant as devices with sensors. After adding or removing the set, the sensors are fully refreshed after a Home Assistant restart.",
}, [
  [/^Virtuální displej: (.+)$/, (_m, note) => `Virtual display: ${note}`],
  [/^Sada je zapnutá: (\d+) displejů\.$/, (_m, n) => `The set is switched on: ${n} displays.`],
  [/^Přidáno (\d+) virtuálních displejů\.$/, (_m, n) => `${n} virtual displays added.`],
  [/^Odebráno\. Smazáno: (.+)\.$/, (_m, rest) => `Removed. Deleted: ${rest}.`],
]);

const VIRTUAL_PREFIX = "VR:TU:AL:";

export function isVirtualDevice(device) {
  return device?.virtual === true || String(device?.address || "").toUpperCase().startsWith(VIRTUAL_PREFIX);
}

export const virtualMixin = {
  // The small "Virtuální" label shown on a card, in the detail and in tables.
  _virtualBadge(device, extraClass = "") {
    if (!isVirtualDevice(device)) return "";
    return `<span class="virtual-badge ${extraClass}" title="Simulovaný displej pro testování, nejde o skutečný hardware">Virtuální</span>`;
  },

  async _loadVirtualStatus() {
    if (!this._hass) return;
    this._virtualBusy = this._virtualBusy || "";
    try {
      this._virtualStatus = await this._hass.callWS({ type: "dratek_eink/virtual_displays/status" });
      this._virtualError = "";
    } catch (err) {
      this._virtualError = this._message(err);
    }
    if (this._activeTab === "advanced" && this._advancedView === "virtual") {
      this._render();
      this._paint();
    }
  },

  // Puts the backend's answer into the device list straight away, because a
  // normal scan keeps removed devices around for its 30 minute grace period.
  async _applyVirtualDevices(devices, { removed = false } = {}) {
    const current = this._result?.devices || [];
    const real = current.filter((device) => !isVirtualDevice(device));
    if (removed) {
      for (const address of Object.keys(this._deviceDrafts || {})) {
        if (address.toUpperCase().startsWith(VIRTUAL_PREFIX)) delete this._deviceDrafts[address];
      }
      if (String(this._selectedDeviceAddress || "").toUpperCase().startsWith(VIRTUAL_PREFIX)) this._selectedDeviceAddress = "";
      this._result = { ...(this._result || {}), devices: real };
    } else {
      const known = new Set(current.map((device) => String(device.address || "").toUpperCase()));
      const merged = this._mergeScanResult({ ...(this._result || {}), devices: [...real, ...devices] });
      this._result = merged;
      if (devices.some((device) => !known.has(String(device.address || "").toUpperCase()))) {
        try { await this._loadDevicePreviewDrafts?.(devices); } catch (_err) { /* previews are optional */ }
      }
    }
    this._saveCachedScanResult(this._result);
  },

  async _virtualAction(kind) {
    if (!this._hass || this._virtualBusy) return;
    this._virtualBusy = kind;
    this._virtualError = "";
    this._virtualNote = "";
    this._render();
    this._paint();
    try {
      const result = await this._hass.callWS({ type: `dratek_eink/virtual_displays/${kind}` });
      this._virtualStatus = result;
      if (kind === "add") {
        await this._applyVirtualDevices(result.devices || []);
        this._virtualNote = `Přidáno ${result.count} virtuálních displejů.`;
      } else {
        await this._applyVirtualDevices([], { removed: true });
        const removed = result.removed || {};
        const parts = [
          [removed.queue_jobs, "položky fronty"],
          [removed.previews, "náhledy"],
          [removed.automations, "automatiky"],
          [removed.drafts_and_names, "návrhy a nastavení"],
          [removed.ha_devices, "zařízení v Home Assistantu"],
        ].filter(([count]) => Number(count) > 0).map(([count, label]) => `${count} ${label}`);
        this._virtualNote = `Odebráno. Smazáno: ${parts.join(", ") || "nic dalšího"}.`;
      }
    } catch (err) {
      this._virtualError = this._message(err);
    } finally {
      this._virtualBusy = "";
      this._render();
      this._paint();
      window.clearTimeout(this._virtualNoteTimer);
      this._virtualNoteTimer = window.setTimeout(() => {
        this._virtualNote = "";
        if (this._activeTab === "advanced" && this._advancedView === "virtual") { this._render(); this._paint(); }
      }, 12000);
    }
  },

  _renderAdvancedVirtual() {
    const status = this._virtualStatus;
    const busy = this._virtualBusy || "";
    const enabled = status?.enabled === true;
    const catalog = Array.isArray(status?.catalog) ? status.catalog : [];
    const state = !status
      ? (this._virtualError ? "" : "Načítám…")
      : enabled ? `Sada je zapnutá: ${status.count} displejů.` : "Sada je vypnutá.";
    const rows = catalog.map((item) => `<tr><th scope="row">${this._escape(item.default_name)}</th><td><code>${this._escape(item.address)}</code></td><td>${item.width} × ${item.height} px</td><td>${this._escape(item.palette)}</td><td>${this._escape(item.scenario_label)}</td></tr>`).join("");
    const error = this._virtualError ? `<p class="adv-toast virtual-error" role="alert">${this._escape(this._virtualError)}</p>` : "";
    const note = this._virtualNote ? `<p class="adv-toast" role="status" aria-live="polite">${this._escape(this._virtualNote)}</p>` : "";
    return `<div class="adv-panel card virtual-panel">
      <p class="adv-note">Vyzkoušejte panel, šablony, editor a odesílání bez skutečného hardwaru. Displeje jsou jen simulované: nic se neodesílá přes Bluetooth ani přes gateway.</p>
      <p class="virtual-state" role="status" aria-live="polite"><b>${this._escape(state)}</b></p>
      ${note}${error}
      <div class="adv-actions">
        <button type="button" class="studio-btn is-teal" data-virtual-add ${busy || enabled ? "disabled" : ""}><ha-icon icon="mdi:plus"></ha-icon>${busy === "add" ? "Přidávám…" : "Přidat sadu"}</button>
        <button type="button" class="studio-btn" data-virtual-remove ${busy || !enabled ? "disabled" : ""}><ha-icon icon="mdi:trash-can-outline"></ha-icon>${busy === "remove" ? "Odebírám…" : "Odebrat všechny"}</button>
      </div>
      <p class="adv-note">Odeslání na virtuální displej se jen simuluje. Průběh uvidíte ve frontě, náhled se uloží jako po skutečném odeslání.</p>
      <p class="adv-note">Odebrání smaže i náhledy, fronta a nastavení vytvořená pro virtuální displeje. Skutečné displeje se nijak nemění.</p>
      <p class="adv-note">Virtuální displeje jsou i v Home Assistantu jako zařízení se senzory. Po přidání nebo odebrání sady se senzory úplně obnoví po restartu Home Assistantu.</p>
      <h2 class="virtual-subhead">Co sada obsahuje</h2>
      <div class="adv-table-wrap" data-scroll-key="adv-virtual"><table class="adv-table"><thead><tr><th>Název</th><th>Adresa</th><th>Rozlišení</th><th>Paleta</th><th>Scénář</th></tr></thead><tbody>${rows || `<tr><td colspan="5">${this._escape(state || "Načítám…")}</td></tr>`}</tbody></table></div>
    </div>`;
  },

  _bindVirtual() {
    const root = this.shadowRoot;
    root.querySelectorAll("[data-virtual-add]").forEach((button) => button.addEventListener("click", () => this._virtualAction("add")));
    root.querySelectorAll("[data-virtual-remove]").forEach((button) => button.addEventListener("click", () => this._virtualAction("remove")));
  },
};

export const VIRTUAL_CSS = `
/* ---- Virtuální testovací displeje ---- */
.virtual-badge{display:inline-flex;align-items:center;justify-self:start;width:max-content;max-width:100%;min-height:22px;padding:0 var(--s2);border-radius:var(--r-pill);background:var(--accent-soft);color:var(--accent-ink);border:1px dashed currentColor;font-size:13px;font-weight:700;letter-spacing:.02em;line-height:1.2;white-space:nowrap}
.virtual-panel{max-width:1100px}
.virtual-state{margin:0;font-size:var(--fs-m)}
.virtual-subhead{margin:var(--s2) 0 0;font-size:var(--fs-l);line-height:1.3;font-weight:700}
.virtual-error{background:var(--bad-soft);color:var(--text)}
.adv-table .virtual-badge{margin-left:var(--s2)}
.virtual-panel .studio-btn[disabled]{opacity:.55;cursor:not-allowed}
`;
