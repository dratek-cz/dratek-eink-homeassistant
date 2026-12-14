// Display lock ("Zamknout displej"): a locked display is never repainted by the
// integration - not by its automation, not by a bulk send, not by a service or
// a websocket command (the backend answers `display_locked`, see
// display_locks.py). The lock does not touch what the display shows or its
// automation; it only blocks writing. Unlocking restores the old behaviour.
//
// This mixin owns the state (one map ADDRESS -> locked-at, loaded from the
// backend and mirrored from every scan), the small controls that show it (the
// lock button on a display card, the switch and chip in the detail) and the
// "Unlock and send" confirmation. The multi-display picker lives in
// panel-dratek-send.mixin.js and reuses these calls.

import { dkText } from "./panel-i18n-lock.js?v=lock-1";

export const displayLockMixin = {
  _dlT(cs, vars) {
    return dkText(this._uiLanguage?.() || "cs", cs, vars);
  },

  _dlAddress(deviceOrAddress) {
    const raw = typeof deviceOrAddress === "string" ? deviceOrAddress : deviceOrAddress?.address;
    return String(raw || "").trim().toUpperCase();
  },

  // The backend answer wins once it has been loaded; until then (and in a
  // panel talking to an older backend) the flag on the scanned device is used.
  _isDisplayLocked(deviceOrAddress) {
    const address = this._dlAddress(deviceOrAddress);
    if (!address) return false;
    if (this._displayLocksKnown && this._displayLocks) return address in this._displayLocks;
    return typeof deviceOrAddress === "object" && deviceOrAddress?.locked === true;
  },

  async _loadDisplayLocks() {
    if (!this._hass) return;
    try {
      const result = await this._hass.callWS({ type: "dratek_eink/devices/get_locks" });
      this._applyDisplayLocks(result?.locks);
      if (this._rendered) { this._render(); this._paint(); }
    } catch (error) {
      // An older backend has no such command: locks are hidden until it is restarted.
      if (this._dkIsUnknownCommand?.(error)) {
        this._lockBackendMissing = true;
        if (this._rendered) { this._render(); this._paint(); }
      }
    }
  },

  _applyDisplayLocks(locks) {
    const next = {};
    for (const [address, since] of Object.entries(locks && typeof locks === "object" ? locks : {})) {
      next[this._dlAddress(address)] = Number(since) || 0;
    }
    this._displayLocks = next;
    this._displayLocksKnown = true;
    for (const device of this._result?.devices || []) device.locked = this._dlAddress(device) in next;
  },

  // Called after every scan: the scan carries `locked` for each display it lists.
  _syncDisplayLocksFromScan(result) {
    const devices = Array.isArray(result?.devices) ? result.devices : [];
    if (!devices.some((device) => typeof device?.locked === "boolean")) return;
    this._displayLocks ||= {};
    for (const device of devices) {
      const address = this._dlAddress(device);
      if (!address || typeof device.locked !== "boolean") continue;
      if (device.locked) this._displayLocks[address] = Number(device.locked_at) || this._displayLocks[address] || 0;
      else delete this._displayLocks[address];
    }
    this._displayLocksKnown = true;
  },

  // Lock or unlock one or many displays. Resolves {ok, error?, changed?}; the
  // panel state is updated only after the backend has confirmed.
  async _setDisplayLocks(addresses, locked) {
    const list = [...new Set((addresses || []).map((item) => this._dlAddress(item)).filter(Boolean))];
    if (!list.length || !this._hass) return { ok: false, error: "" };
    try {
      const result = await this._hass.callWS({ type: "dratek_eink/devices/set_lock", addresses: list, locked: !!locked });
      this._applyDisplayLocks(result?.locks);
      return { ok: true, changed: result?.changed || [] };
    } catch (error) {
      return { ok: false, error: String(this._message?.(error) || error) };
    }
  },

  _dlLockButton(device, mode) {
    if (this._lockBackendMissing === true) return "";
    const address = this._escape(this._dlAddress(device));
    const on = this._isDisplayLocked(device);
    const title = this._escape(on
      ? this._dlT("Obsah displeje je zamčený. Klepnutím ho odemknete.")
      : this._dlT("Zamknout obsah displeje proti přepsání."));
    const tag = on && mode === "large" ? `<span class="sc-dlock-tag">${this._escape(this._dlT("Zamčeno"))}</span>` : "";
    return `<button type="button" class="sc-dlock${on ? " is-on" : ""}${tag ? " has-tag" : ""}" data-dl-toggle="${address}" role="switch" aria-checked="${on}" title="${title}" aria-label="${this._escape(this._dlT("Zamknout obsah displeje"))}"><span class="sc-dlock-dot"><ha-icon icon="mdi:${on ? "lock" : "lock-open-variant-outline"}"></ha-icon>${tag}</span></button>`;
  },

  _dlLockChip(device) {
    if (!this._isDisplayLocked(device)) return "";
    return `<span class="studio-chip is-wait dl-chip"><ha-icon icon="mdi:lock"></ha-icon>${this._escape(this._dlT("Zamčeno"))}</span>`;
  },

  // The switch in the display detail, with the one-sentence explanation.
  _renderDetailLockSwitch(device) {
    if (this._lockBackendMissing === true) return "";
    const on = this._isDisplayLocked(device);
    const address = this._escape(this._dlAddress(device));
    return `<div class="dl-switch-row${on ? " is-on" : ""}">
      <button type="button" class="dl-switch" role="switch" aria-checked="${on}" data-dl-detail-switch="${address}" aria-describedby="dlSwitchHelp">
        <span class="dl-switch-track" aria-hidden="true"><i></i></span>
        <span class="dl-switch-text"><strong>${this._escape(this._dlT("Zamknout obsah displeje"))}</strong></span>
      </button>
      <p id="dlSwitchHelp" class="dl-switch-help">${this._escape(this._dlT("Obsah je chráněný před přepsáním: hromadné odeslání displej přeskočí a ruční odeslání se nejdřív zeptá. Automatické aktualizace běží dál."))}</p>
    </div>`;
  },

  async _dlToggle(address, force = null, restoreFocus = false) {
    const key = this._dlAddress(address);
    if (!key || this._dlBusy?.has(key)) return;
    this._dlBusy ||= new Set();
    this._dlBusy.add(key);
    const next = force === null ? !this._isDisplayLocked(key) : !!force;
    const result = await this._setDisplayLocks([key], next);
    this._dlBusy.delete(key);
    if (!result.ok) {
      this._templateSendResult = { ok: false, message: this._dlT("Zámek se nepodařilo změnit: {error}", { error: result.error }) };
    }
    // Focus goes back to the control only for keyboard users; after a click the ring would just be noise.
    this._dlFocus = restoreFocus ? `[data-dl-toggle="${key}"],[data-dl-detail-switch="${key}"]` : "";
    this._render();
    this._paint();
  },

  // Sending to a locked display (detail / editor / retry): confirmed in the
  // panel's own dialog. The display stays locked afterwards.
  async _dlConfirmSendLocked(device) {
    return this._dkConfirm?.({
      icon: "mdi:lock-open-variant-outline",
      title: this._dlT("Displej je zamčený"),
      text: this._dlT("Displej {name} je zamčený. Odeslat na něj nový obsah? Zůstane zamčený.", { name: this._deviceTitle(device) }),
      confirm: this._dlT("Odeslat"),
      cancel: this._dlT("Zrušit"),
    }) ?? false;
  },

  _bindDisplayLock() {
    const root = this.shadowRoot;
    if (!root) return;
    root.querySelectorAll("[data-dl-toggle]").forEach((button) => button.addEventListener("click", (event) => {
      event.stopPropagation();
      this._dlToggle(button.dataset.dlToggle, null, event.detail === 0);
    }));
    root.querySelectorAll("[data-dl-detail-switch]").forEach((button) => button.addEventListener("click", (event) => {
      this._dlToggle(button.dataset.dlDetailSwitch, null, event.detail === 0);
    }));
    // "Poslat na displej" of a locked display: caught on the way down, before the
    // send handlers on the button itself see the click, so the question comes
    // first. After "Odeslat" the button is pressed again with a one-shot pass.
    root.querySelectorAll(".detail-send-card").forEach((card) => card.addEventListener("click", async (event) => {
      const button = event.target?.closest?.("[data-dl-locked]");
      if (!button) return;
      const device = this._device?.();
      if (device && this._dlOverride === this._dlAddress(device)) return;
      event.stopImmediatePropagation();
      event.preventDefault();
      if (!device || this._templateSending || button.disabled) return;
      if (!(await this._dlConfirmSendLocked(device))) return;
      this._dlOverride = this._dlAddress(device);
      this.shadowRoot.querySelector("[data-template-send]")?.click();
    }, true));
    if (this._dlFocus) {
      const selector = this._dlFocus;
      this._dlFocus = "";
      window.requestAnimationFrame(() => root.querySelector(selector)?.focus({ preventScroll: true }));
    }
    this._bindDkDialog?.();
  },
};

export const DISPLAY_LOCK_CSS = `
/* ---- display lock: the lock lives on the card's preview corner, so no card gets taller ---- */
.sc-dlock{position:absolute;left:-12px;top:-12px;z-index:4;display:grid;place-items:center;min-width:44px;height:44px;min-height:44px;padding:0;border:0;border-radius:var(--r-pill);background:none;box-shadow:none;color:var(--text-2);cursor:pointer;opacity:.78;transition:opacity .15s}
.sc-dlock-dot{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-width:32px;height:32px;border:1px solid var(--line);border-radius:var(--r-pill);background:var(--surface);box-shadow:var(--shadow-1);transition:background .15s,border-color .15s}
.sc-dlock ha-icon{--mdc-icon-size:18px;flex:none}
.sc-dlock:hover:not(:disabled),.sc-dlock:focus-visible{opacity:1;transform:none;filter:none;background:none}
.sc-dlock:hover:not(:disabled) .sc-dlock-dot,.sc-dlock:focus-visible .sc-dlock-dot{border-color:var(--wait);color:var(--wait)}
.sc-dlock.is-on,.sc-dlock.is-on:hover:not(:disabled){opacity:1;background:none}
.sc-dlock.is-on .sc-dlock-dot,.sc-dlock.is-on:hover:not(:disabled) .sc-dlock-dot{background:var(--wait);border-color:var(--wait);color:var(--surface)}
.sc-dlock.has-tag .sc-dlock-dot{padding:0 12px 0 8px;font-size:14px;font-weight:700;line-height:1}
.sc-dlock-tag{white-space:nowrap}
/* The wider locked pill starts exactly where the round unlocked button does (6px inside the 44px hit area). */
.sc-dlock.has-tag{padding:0 6px}
.studio-card[data-locked="true"]{border-color:color-mix(in srgb,var(--wait) 55%,var(--line));box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--wait) 40%,transparent),var(--studio-shadow)}
.studio-card[data-locked="true"]:hover{box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--wait) 40%,transparent),var(--shadow-2)}
.studio-grid.mode-list .sc-dlock{left:auto;right:-12px;top:-12px}
.dl-chip{--chip:var(--wait);background:var(--wait-soft);color:var(--wait);border-color:color-mix(in srgb,var(--wait) 40%,transparent)}
.dl-switch-row{display:grid;gap:var(--s1);padding:var(--s3) 0 0;border-top:1px solid var(--line);margin-top:var(--s3)}
.dl-switch{display:flex;align-items:center;justify-content:flex-start;gap:var(--s3);width:100%;min-height:44px;padding:var(--s1) 0;border:0;border-radius:var(--r-s);background:none;box-shadow:none;color:var(--text);text-align:left;cursor:pointer;font-size:var(--fs-m)}
.dl-switch:hover:not(:disabled){background:none;transform:none;filter:none}
.dl-switch-track{position:relative;flex:none;width:48px;height:28px;border-radius:var(--r-pill);background:var(--line);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--text-2) 35%,transparent);transition:background .15s}
.dl-switch-track i{position:absolute;left:3px;top:3px;width:22px;height:22px;border-radius:50%;background:var(--surface);box-shadow:0 1px 3px rgba(0,0,0,.3);transition:transform .15s}
.dl-switch[aria-checked="true"] .dl-switch-track{background:var(--wait)}
.dl-switch[aria-checked="true"] .dl-switch-track i{transform:translateX(20px)}
.dl-switch-text strong{font-weight:700}
.dl-inline{display:flex;align-items:flex-start;gap:6px;padding-left:0;margin-top:var(--s2)}
.dl-inline ha-icon{--mdc-icon-size:16px;flex:none;margin-top:2px}
.dl-switch-help{margin:0;padding-left:60px;color:var(--text-2);font-size:var(--fs-s);line-height:1.45}
@media(prefers-reduced-motion:reduce){.sc-dlock,.dl-switch-track,.dl-switch-track i{transition:none}}
`;
