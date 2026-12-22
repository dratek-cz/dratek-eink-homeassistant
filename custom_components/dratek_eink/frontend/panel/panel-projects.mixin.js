import { migrateDraftToCatalog, migrateTemplateConfigToCatalog } from "./templates/index.js?v=thermostat-live-dial-1";
export const projectsMixin = {


  _mergeUserDisplayTemplates(...collections) {
    const templates = new Map();
    for (const collection of collections) {
      for (const source of Array.isArray(collection) ? collection : []) {
        const id = String(source?.id || "");
        if (!id.startsWith("user-template-")) continue;
        const candidate = { ...structuredClone(source), id, user_created: true };
        const current = templates.get(id);
        const candidateUpdated = Date.parse(candidate.updated_at || "") || Number(candidate.updated_at || 0);
        const currentUpdated = Date.parse(current?.updated_at || "") || Number(current?.updated_at || 0);
        if (!current || candidateUpdated >= currentUpdated) templates.set(id, candidate);
      }
    }
    return [...templates.values()].sort((left, right) => {
      const leftCreated = Date.parse(left.created_at || "") || Number(left.created_at || 0);
      const rightCreated = Date.parse(right.created_at || "") || Number(right.created_at || 0);
      return leftCreated - rightCreated || String(left.title || "").localeCompare(String(right.title || ""), "cs");
    });
  },

  async _loadUserDisplayTemplates() {
    if (!this._hass) return;
    try {
      const result = await this._hass.callWS({ type: "dratek_eink/user_templates/list" });
      this._userDisplayTemplates = this._mergeUserDisplayTemplates(
        this._userDisplayTemplates,
        result?.templates,
      );
      this._render();
      this._paint();
    } catch (_err) {
      // Older integration backends do not expose the shared library yet. The
      // embedded copy in a device draft remains available for migration.
    }
  },

  // Největší uložená šablona (JSON, včetně náhledu a vložených obrázků). Server .storage by jinak bobtnal a seznam se načítal pomalu.
  _userTemplateMaxBytes() { return 2 * 1024 * 1024; },

  async _saveUserDisplayTemplate(template) {
    if (!this._hass || !template) return template;
    const snapshot = structuredClone(template);
    const limit = this._userTemplateMaxBytes();
    let size = JSON.stringify(snapshot).length;
    // Náhled se dopočítá z katalogu, takže při překročení jde obětovat jako první.
    if (size > limit && snapshot.preview_image) {
      delete snapshot.preview_image;
      size = JSON.stringify(snapshot).length;
    }
    if (size > limit) {
      const mb = (value) => (value / (1024 * 1024)).toFixed(1);
      throw new Error(`Šablona je příliš velká (${mb(size)} MB, limit ${mb(limit)} MB). Odeberte velké obrázky.`);
    }
    const save = async () => {
      const result = await this._hass.callWS({
        type: "dratek_eink/user_templates/save",
        template: snapshot,
      });
      const saved = result?.template || snapshot;
      this._userDisplayTemplates = this._mergeUserDisplayTemplates(
        this._userDisplayTemplates,
        [saved],
      );
      return saved;
    };
    const queued = (this._userTemplateSavePromise || Promise.resolve())
      .catch(() => {})
      .then(save);
    this._userTemplateSavePromise = queued.catch(() => {});
    return queued;
  },

  // Nejdřív smaž na serveru; při chybě šablona zůstane v UI a ukáže se chyba (jinak by se po obnovení vrátila).
  // Starý backend bez sdílené knihovny (unknown_command) nemá co mazat, tam stačí lokální smazání.
  async _deleteUserDisplayTemplate(templateId) {
    if (!templateId || !String(templateId).startsWith("user-template-")) return false;
    if (this._hass) {
      try {
        await this._hass.callWS({
          type: "dratek_eink/user_templates/delete",
          template_id: templateId,
        });
      } catch (err) {
        if (err?.code !== "unknown_command") {
          this._error = `Šablonu se nepodařilo smazat: ${this._message ? this._message(err) : (err?.message || err)}`;
          this._render();
          this._paint();
          return false;
        }
      }
    }
    this._userDisplayTemplates = (this._userDisplayTemplates || []).filter((t) => t.id !== templateId);
    if (this._selectedDisplayTemplateId === templateId) this._selectedDisplayTemplateId = "";
    if (this._selectedDisplayTemplateSecondaryId === templateId) this._selectedDisplayTemplateSecondaryId = "";
    this._render();
    this._paint();
    return true;
  },

  _exportDisplayTemplate(templateId) {
    if (!templateId) return;
    const cards = typeof this._displayTemplateCards === "function" ? this._displayTemplateCards() : [];
    const template = cards.find((t) => t.id === templateId);
    if (!template) return;

    const payload = {
      type: "dratek_eink_template",
      version: 1,
      exported_at: new Date().toISOString(),
      template: {
        id: template.id,
        title: template.title || "Šablona eInk",
        category: template.category || "custom",
        number: template.number || "0",
        variables: template.variables || [],
        elements: template.editor_elements || template.elements || [],
        editor_elements: template.editor_elements || template.elements || [],
        action: template.action === "dratek_logo_broadcast" ? template.action : "",
        base_template_id: template.base_template_id || "",
        design_width: template.design_width || 296,
        design_height: template.design_height || 128,
        design_orientation: template.design_orientation || "landscape",
        element_adjustments: template.element_adjustments || {},
        ...(template.palette_variants ? { palette_variants: template.palette_variants } : {}),
        user_created: true,
      },
    };

    const jsonString = JSON.stringify(payload, null, 2);
    const blob = new Blob([jsonString], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const safeTitle = String(template.title || "sablona").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
    a.href = url;
    a.download = `${safeTitle || "sablona"}.dratek-template.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  },

  async _importDisplayTemplateFile(file) {
    if (!file) return;
    try {
      if (Number(file.size) > 5 * 1024 * 1024) { alert(this._nativeText("Soubor je příliš velký (limit 5 MB).")); return; }
      const text = await file.text();
      const data = this._safeJsonParse(text);
      const rawTemplate = data?.template || data;
      if (!rawTemplate || typeof rawTemplate !== "object" || Array.isArray(rawTemplate) || (!rawTemplate.title && !rawTemplate.id)) {
        alert(this._nativeText("Neplatný soubor šablony JSON."));
        return;
      }

      const newId = `user-template-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
      const variants = this._variantRename(this._variantSanitize(rawTemplate.palette_variants), String(rawTemplate.id || ""), newId);
      const importedTemplate = {
        id: newId,
        title: String(rawTemplate.title || "Importovaná šablona"),
        category: String(rawTemplate.category || "custom"),
        variables: Array.isArray(rawTemplate.variables) ? rawTemplate.variables.slice(0, 200) : [],
        editor_elements: (Array.isArray(rawTemplate.editor_elements) ? rawTemplate.editor_elements
          : Array.isArray(rawTemplate.elements) ? rawTemplate.elements : [])
          .filter((item) => item && typeof item === "object" && !Array.isArray(item)).slice(0, 500),
        action: rawTemplate.action === "dratek_logo_broadcast" ? rawTemplate.action : "",
        base_template_id: String(rawTemplate.base_template_id || ""),
        design_width: Number(rawTemplate.design_width) || 296,
        design_height: Number(rawTemplate.design_height) || 128,
        design_orientation: rawTemplate.design_orientation === "portrait" ? "portrait" : "landscape",
        // klíče částí šablony obsahují id šablony - po importu pod novým id se přejmenují
        element_adjustments: Object.fromEntries(Object.entries(rawTemplate.element_adjustments && typeof rawTemplate.element_adjustments === "object" && !Array.isArray(rawTemplate.element_adjustments) ? rawTemplate.element_adjustments : {})
          .map(([key, value]) => [rawTemplate.id ? key.replace(`:${rawTemplate.id}:`, `:${newId}:`) : key, value])),
        ...(Object.keys(variants).length ? { palette_variants: variants } : {}),
        user_created: true,
        created_at: Math.floor(Date.now() / 1000),
        updated_at: Math.floor(Date.now() / 1000),
      };

      await this._saveUserDisplayTemplate(importedTemplate);
      this._displayTemplateSearchQuery = "";
      this._render();
      this._paint();
      alert(this._nativeText(`Šablona "${importedTemplate.title}" byla úspěšně importována do vaší knihovny!`));
    } catch (err) {
      alert(this._nativeText(`Chyba při importu šablony: ${err.message || err}`));
    }
  },


  _applyDraft(draft) {
    this._restoringDraft = true;
    const device = this._device();
    const source = this._normalizeStoredDraft(draft) || this._emptyDeviceDraft(device);
    this._orientation = source.orientation === "portrait" ? "portrait" : "landscape";
    this._displayTransform = source.display_transform || "rotate_cw";
    this._refreshIntervalSeconds = Math.max(30, Math.min(86400, Number(source.refresh_interval_seconds) || 600));
    this._refreshTriggerMode = ["both", "change_only", "interval_only"].includes(source.refresh_trigger_mode)
      ? source.refresh_trigger_mode
      : "interval_only";
    // The backend automation is the source of truth once it exists; a stored
    // draft can still carry the value from before the card was edited.
    this._adoptAutomationRefreshSettings?.();
    this._invertColors = false;
    this._backgroundColor = ["white", "black", "red"].includes(source.background_color) ? source.background_color : "white";
    const size = this._displaySize(device);
    this._objects = structuredClone(source.objects);
    this._variables = structuredClone(source.variables);
    this._meteoradarCountry = source.template_config?.meteoradar_country || "cz";
    try { migrateTemplateConfigToCatalog(source.template_config); } catch (error) { console.warn("DRATEK eInk: migrace šablon selhala", error); }
    this._restoreDisplayTemplateConfig?.(source.template_config);
    this._selectedIds = [];
    this._selectedProjectId = source.id || "";
    this._projectName = source.name || (device ? `Navrh ${this._deviceTitle(device)}` : "Novy navrh");
    this._nextId = this._nextObjectId();
    if ((source.width && source.width !== size.width) || (source.height && source.height !== size.height)) {
      this._scaleDesign({ width: source.width || size.width, height: source.height || size.height }, size);
      this._selectedProjectId = "";
    }
    this._restoringDraft = false;
  },

  async _loadDeviceDraft(address) {
    if (!this._hass || !address) {
      this._applyDraft(null);
      return;
    }
    // Every load takes a ticket, and only the newest one may touch shared
    // state. _applyDraft writes the canvas, the template config and the
    // orientation, none of which are per-address - so a slow response for a
    // display the user had already navigated away from landed on top of the
    // one they actually opened. Going back to the list and picking a different
    // display then showed the first display's design, and the next autosave
    // would have written it under the second display's address.
    const normalizedAddress = String(address).toUpperCase();
    const ticket = (this._draftLoadTicket = (this._draftLoadTicket || 0) + 1);
    const superseded = () => this._draftLoadTicket !== ticket;
    this._loadingDraft = true;
    try {
      const result = await this._hass.callWS({ type: "dratek_eink/device_drafts/load", address });
      // Caching it is keyed by address and therefore always safe - and worth
      // keeping, since the list view paints its preview from exactly this.
      this._deviceDrafts[normalizedAddress] = this._mergeDraftWithSentPreview(normalizedAddress, result.draft || null);
      this._saveCachedDeviceDrafts();
      if (superseded()) return;
      this._applyDraft(result.draft || null);
      this._loadedDraftAddress = normalizedAddress;
      this._draftDirty = false;
      (this._serverDraftAt ||= {})[normalizedAddress] = Date.now();
    } catch (err) {
      // A failure for a display the user has already left must not blank the
      // one they are looking at, nor raise an error banner about it.
      if (superseded()) return;
      // Do NOT clear the canvas here. _applyDraft(null) would blank it, and the
      // next edit would then autosave that blank over the stored design - one
      // dropped websocket call (HA restarting, connection blip) used to destroy
      // the saved layout permanently. Leaving _loadedDraftAddress empty also
      // blocks autosave for this device until a load actually succeeds.
      this._loadedDraftAddress = "";
      this._sendResult = {
        ok: false,
        error: `Nepodařilo se načíst návrh displeje: ${this._message(err)}. Uložený návrh zůstává zachován, zkuste displej otevřít znovu.`,
        log: [],
      };
    } finally {
      if (!superseded()) this._loadingDraft = false;
    }
  },

  async _loadDevicePreviewDrafts(devices) {
    if (!this._hass || !Array.isArray(devices) || !devices.length) return;
    try {
      // Light list first: long strings (embedded images) come back as placeholders
      // and the draft is flagged `_light`; the full draft is fetched on demand
      // (_selectDevice / _prefetchHeavyDrafts). A backend that does not know the
      // command yet (Home Assistant not restarted after the update) answers with an
      // error and the old, whole-draft list is used instead.
      let result = null;
      if (!this._draftListLightUnsupported) {
        try {
          result = await this._hass.callWS({ type: "dratek_eink/device_drafts/list_light" });
          this._draftApiLight = true;
        } catch (_lightError) {
          this._draftListLightUnsupported = true;
          this._draftApiLight = false;
        }
      }
      if (!result) result = await this._hass.callWS({ type: "dratek_eink/device_drafts/list" });
      for (const [address, draft] of Object.entries(result.drafts || {})) {
        const normalizedAddress = String(address).toUpperCase();
        const local = this._deviceDrafts[normalizedAddress];
        if (draft?._light && local && !local._light && (
          normalizedAddress === this._loadedDraftAddress
          || Number(local.updated_at || 0) >= Number(draft.updated_at || 0)
        )) {
          // A whole local copy is at least as new: keep it (a light copy must never
          // replace the draft the editor is working on) and take only the preview fields.
          for (const key of ["preview_image", "preview_updated_at", "preview_width", "preview_height", "preview_orientation", "sent_template_ids"]) {
            if (draft[key] !== undefined) local[key] = draft[key];
          }
          if (normalizedAddress !== this._loadedDraftAddress) (this._serverDraftAt ||= {})[normalizedAddress] = Date.now();
          continue;
        }
        this._deviceDrafts[normalizedAddress] = this._mergeDraftWithSentPreview(normalizedAddress, draft);
        if (!draft?._light) (this._serverDraftAt ||= {})[normalizedAddress] = Date.now();
      }
      this._prefetchHeavyDrafts();
    } catch (_bulkError) {
      const entries = await Promise.all(devices.map(async (device) => {
        const address = String(device.address || "").toUpperCase();
        if (!address) return null;
        try {
          const result = await this._hass.callWS({ type: "dratek_eink/device_drafts/load", address });
          return [address, result.draft || null];
        } catch (_err) {
          return null;
        }
      }));
      for (const entry of entries.filter(Boolean)) {
        this._deviceDrafts[entry[0]] = this._mergeDraftWithSentPreview(entry[0], entry[1]);
      }
    } finally {
      this._saveCachedDeviceDrafts();
    }
  },

  // After a light list: fetch the whole draft of the few most recently changed
  // displays in the background (one at a time, idle) so opening their detail is
  // instant. Other displays are fetched when opened (_selectDevice).
  _prefetchHeavyDrafts() {
    if (this._draftPrefetchTimer || !this._hass) return;
    const queue = Object.entries(this._deviceDrafts || {})
      .filter(([address, draft]) => draft?._light && address !== this._loadedDraftAddress)
      .sort((a, b) => Number(b[1].updated_at || 0) - Number(a[1].updated_at || 0))
      .slice(0, 6)
      .map(([address]) => address);
    if (!queue.length) return;
    const step = async () => {
      this._draftPrefetchTimer = null;
      const address = queue.shift();
      if (!address) return;
      if (this._deviceDrafts?.[address]?._light && !this._loadingDraft) {
        try {
          const result = await this._hass.callWS({ type: "dratek_eink/device_drafts/load", address });
          const now = this._deviceDrafts?.[address];
          if (now?._light && result?.draft && !result.draft._light
            && Number(now.updated_at || 0) === Number(result.draft.updated_at || 0)) {
            this._deviceDrafts[address] = this._mergeDraftWithSentPreview(address, result.draft);
            (this._serverDraftAt ||= {})[address] = Date.now();
          }
        } catch (_error) { /* opened on demand instead */ }
      }
      if (queue.length) this._draftPrefetchTimer = window.setTimeout(step, 400);
    };
    this._draftPrefetchTimer = window.setTimeout(step, 800);
  },

  _mergeDraftWithSentPreview(address, draft) {
    // Koncept se zrušenou šablonou (sloučenou do nástupce) se přemapuje už při načtení ze serveru.
    try { migrateDraftToCatalog(draft); } catch (error) { console.warn("DRATEK eInk: migrace šablon konceptu selhala", error); }
    const local = this._deviceDrafts?.[String(address || "").toUpperCase()];
    const serverPreviewAt = Number(draft?.preview_updated_at || 0);
    const localPreviewAt = Number(local?.preview_updated_at || 0);
    if (!local?.preview_image || serverPreviewAt >= localPreviewAt) return draft || null;
    return {
      ...(draft || {}),
      preview_image: local.preview_image,
      preview_updated_at: local.preview_updated_at,
      preview_width: local.preview_width || local.width,
      preview_height: local.preview_height || local.height,
      preview_orientation: local.preview_orientation || local.orientation,
    };
  },

  /**
   * True once this device's stored draft has actually been read back.
   *
   * Autosave must never run before that: the canvas still holds whatever was
   * there previously (or nothing at all), and writing it out would overwrite
   * the design saved for this display.
   */
  _draftIsLoadedForSelectedDevice() {
    const selected = String(this._selectedDeviceAddress || "").toUpperCase();
    return !!selected && this._loadedDraftAddress === selected;
  },

  _scheduleDraftSave() {
    if (this._restoringDraft || !this._hass || !this._selectedDeviceAddress) return;
    if (!this._draftIsLoadedForSelectedDevice()) return;
    const device = this._selectedDevice();
    this._draftDirty = true;
    this._draftEditSeq = (this._draftEditSeq || 0) + 1;
    if (device) this._deviceDrafts[String(device.address).toUpperCase()] = structuredClone(this._draftPayload(device));
    window.clearTimeout(this._draftSaveTimer);
    this._draftSaveTimer = window.setTimeout(() => this._saveCurrentDeviceDraft(), 700);
  },

  // Save a draft that was changed by the panel itself (not by an edit): later,
  // off the click path, and only if it is still needed then. Unlike
  // _scheduleDraftSave it leaves the cached draft alone until the server
  // answers, so the sent-preview fields stay in it.
  _deferDraftSave(delay = 400) {
    if (!this._draftDirty) return;
    window.clearTimeout(this._draftSaveTimer);
    this._draftSaveTimer = window.setTimeout(() => this._saveCurrentDeviceDraft({ onlyIfDirty: true }), delay);
  },

  _queueDeviceDraftSave(device, payload = this._projectPayload(device)) {
    if (!device || !this._hass) return Promise.resolve(false);
    const address = String(device.address || "").toUpperCase();
    // A draft carries the state of whichever display is open, so it may only
    // ever be written under that display's own address. Everything upstream
    // resolves the device through _selectedDevice() now, but this is the check
    // that makes "editing one display can never change another" a property of
    // the code rather than of every caller remembering to.
    const loaded = String(this._loadedDraftAddress || "").toUpperCase();
    if (loaded && address !== loaded) {
      console.warn(
        `DRATEK eInk: refusing to save the draft of ${loaded} under ${address}.`,
      );
      return Promise.resolve(false);
    }
    const snapshot = structuredClone(payload);
    const revision = Number(this._draftSaveRevision || 0) + 1;
    this._draftSaveRevision = revision;
    const save = async () => {
      const result = await this._hass.callWS({
        type: "dratek_eink/device_drafts/save",
        address: device.address,
        draft: snapshot,
        // Only when the backend is known to support it: the answer then carries
        // just the preview fields instead of the whole draft with its images.
        ...(this._draftApiLight ? { light_response: true } : {}),
      });
      // Draft writes are deliberately serialized. The revision guard also
      // prevents an older response from replacing the local copy if a custom
      // websocket implementation resolves requests out of order.
      if (revision >= Number(this._draftSavedRevision || 0)) {
        this._draftSavedRevision = revision;
        this._deviceDrafts[address] = result?.partial ? { ...snapshot, ...(result.draft || {}) } : (result?.draft || snapshot);
        (this._serverDraftAt ||= {})[address] = Date.now();
        this._saveCachedDeviceDrafts?.();
      }
      return true;
    };
    const queued = (this._draftSavePromise || Promise.resolve())
      .catch(() => {})
      .then(save);
    this._draftSavePromise = queued.catch(() => {});
    return queued;
  },

  // options.onlyIfDirty: skip the request when nothing was edited since the
  // draft was loaded/saved (opening and leaving a display used to write the
  // untouched draft - megabytes with images - back to the server every time).
  async _saveCurrentDeviceDraft(options = {}) {
    if (this._restoringDraft || !this._hass || !this._selectedDeviceAddress) return;
    if (!this._draftIsLoadedForSelectedDevice()) return;
    window.clearTimeout(this._draftSaveTimer);
    this._draftSaveTimer = null;
    if (options.onlyIfDirty && !this._draftDirty) return;
    const device = this._selectedDevice();
    if (!device) return;
    this._draftDirty = false;
    try {
      await this._queueDeviceDraftSave(device, this._draftPayload(device));
    } catch (err) {
      this._draftDirty = true;
      this._error = `Pracovní návrh displeje se nepodařilo uložit: ${this._message(err)}`;
      // Bez dalšího zásahu uživatele zkusit znovu (data zůstávají v paměti panelu, dokud se nezapíšou).
      window.clearTimeout(this._draftRetryTimer);
      const attempt = Math.min(Number(this._draftRetryCount) || 0, 4);
      this._draftRetryCount = (Number(this._draftRetryCount) || 0) + 1;
      this._draftRetryTimer = window.setTimeout(() => this._saveCurrentDeviceDraft({ onlyIfDirty: true }), Math.min(30000, 3000 * 2 ** attempt));
      return;
    }
    this._draftRetryCount = 0;
  },

  // Chyba uložení konceptu z vedlejších cest (inspektor, bloky): neztratit ji; v editoru se ukáže ve stavu a spustí se opakování.
  _reportDraftSaveFailure(err) {
    const detail = this._message ? this._message(err) : (err?.message || String(err));
    this._error = `Pracovní návrh displeje se nepodařilo uložit: ${detail}`;
    if (this._e3Open) {
      this._e3SaveError = detail || "?";
      this._e3ScheduleRetry?.();
      this._e3SetStatus?.();
    }
  },

  _projectPayload(device = this._selectedDevice()) {
    const size = this._displaySize(device);
    return {
      id: this._selectedProjectId || undefined,
      version: 1,
      name: this._projectName || "DRATEK eInk projekt",
      device_address: device ? device.address : this._selectedDeviceAddress,
      physical_code: device ? device.physical_code : "",
      sdk_type: device ? Number(device.sdk_type) : 75,
      orientation: this._orientation,
      display_transform: this._displayTransform,
      refresh_interval_seconds: this._refreshIntervalSeconds,
      refresh_trigger_mode: this._refreshTriggerMode,
      invert_colors: this._invertColors,
      background_color: this._backgroundColor,
      width: size.width,
      height: size.height,
      variables: this._variables,
      objects: this._objects.map(({ _img, ...object }) => object),
      template_config: this._displayTemplateDraftPayload?.(device),
    };
  },

  // The autosaved draft = the project payload + the record of what was last
  // sent (sent_template_config), which the editor never edits and which must
  // survive every autosave. Kept out of _projectPayload so that saved/exported
  // projects do not carry it.
  _draftPayload(device = this._selectedDevice()) {
    const payload = this._projectPayload(device);
    const previous = this._deviceDrafts?.[String(device?.address || this._selectedDeviceAddress || "").toUpperCase()];
    if (previous && Object.prototype.hasOwnProperty.call(previous, "sent_template_config")) {
      payload.sent_template_config = previous.sent_template_config;
    }
    return payload;
  },
};
