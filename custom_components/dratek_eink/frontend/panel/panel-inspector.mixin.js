export const inspectorMixin = {

  _bindLazyTemplateCatalogPreviews() {
    this._templateCatalogPreviewObserver?.disconnect?.();
    this._templateCatalogPreviewObserver = null;
    const nodes = [...this.shadowRoot.querySelectorAll("[data-template-catalog-preview]")];
    if (!nodes.length) return;
    const templates = this._displayTemplateCards();
    const hydrate = (node) => {
      if (!node?.isConnected || node.dataset.templatePreviewReady === "true") return;
      const template = templates.find((item) => item.id === node.dataset.templateCatalogPreview);
      if (!template) return;
      const orientation = node.dataset.templatePreviewOrientation === "portrait" ? "portrait" : "landscape";
      const width = Math.max(1, Number(node.dataset.templatePreviewWidth) || 250);
      const height = Math.max(1, Number(node.dataset.templatePreviewHeight) || 128);
      // Barevný náhled / virtuální displej: jen pro kreslení tohoto náhledu (viz _previewPaletteFor).
      const scope = this._pushRenderingDevice(this._renderingDeviceAddress || this._selectedDeviceAddress, node.dataset.templatePreviewPalette || null);
      try { node.innerHTML = this._renderDisplayTemplateCatalogPreview(template, orientation, { width, height }); } finally { this._popRenderingDevice(scope); }
      node.dataset.templatePreviewReady = "true";
      node.classList.add("is-ready");
    };
    // Náhledy se kreslí hned po vykreslení galerie, po malých dávkách (do ~12 ms na snímek), viditelné první:
    // karta nikdy nezůstane na kostře, dokud ji uživatel nedoroluje, a stránka se při tom netrhá.
    if (this._templateWarmFrame) cancelAnimationFrame(this._templateWarmFrame);
    const queue = nodes.filter((node) => node.dataset.templatePreviewReady !== "true");
    const vh = window.innerHeight || 800;
    queue.sort((a, b) => {
      const ta = a.getBoundingClientRect().top;
      const tb = b.getBoundingClientRect().top;
      const va = ta < vh + 200 && ta > -200 ? 0 : 1;
      const vb = tb < vh + 200 && tb > -200 ? 0 : 1;
      return va - vb;
    });
    const pump = () => {
      this._templateWarmFrame = 0;
      const started = performance.now();
      while (queue.length && performance.now() - started < 12) hydrate(queue.shift());
      if (queue.length) this._templateWarmFrame = requestAnimationFrame(pump);
    };
    pump();
    if (typeof IntersectionObserver !== "function") return;
    try { this._templateCatalogPreviewObserver?.disconnect(); } catch (_e) { /* ignore */ }
    this._templateCatalogPreviewObserver = new IntersectionObserver((entries, observer) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        hydrate(entry.target);
        observer.unobserve(entry.target);
      });
    }, { root: null, rootMargin: "320px 0px", threshold: 0.01 });
    nodes.forEach((node) => this._templateCatalogPreviewObserver.observe(node));
  },

  // Shared by the device list's "Upravit displej" and the write queue's
  // "Automatika" shortcut (panel-queue.mixin.js) - both just need to land the
  // user on this device's settings, where the auto-update section already
  // lives, instead of duplicating this navigation in two places.
  async _openDisplaySettings(address) {
    // A bulk preview load (or a stale localStorage cache) may not have this
    // device's full draft yet - especially its custom_image_data, which is
    // large enough that it is skipped from the local cache write entirely.
    // Going through _selectDevice fetches the authoritative draft from the
    // backend first, so the custom image preview is correct on first open
    // instead of only appearing once something else happens to reload it.
    const opened = await this._selectDevice?.(address, { render: false, useLoadedDraft: true });
    // The await above can outlast the click that started it. If the user has
    // since opened a different display, that one is the current selection and
    // this call must not drag the page back onto the display they left.
    if (String(this._selectedDeviceAddress || "").toUpperCase() !== String(address || "").toUpperCase()) return;
    // A fresh opening shows what is really on the display, not the unsent
    // concept the autosave kept from the last visit.
    this._discardUnsentTemplateConcept?.(address, { opening: true });
    // Persist the reset only if it really changed the stored draft - debounced,
    // never in the way of the first paint.
    this._deferDraftSave?.();
    this._displaySettingsView = "templates";
    this._activeTab = "display-settings";
    // _selectedDevice(), not _device(): opening a display is not a drawing
    // pass, and _device() answers for whatever render scope happens to be open
    // - a device card's preview, say, which the list renders for several
    // displays at once. Reading it here would take the orientation from a
    // display the user did not click.
    const openedDevice = this._selectedDevice();
    if (openedDevice) {
      this._displayTemplateOrientation = this._deviceFrameGeometry(openedDevice).portraitLayout ? "portrait" : "landscape";
    }
    // The left panel's auto-update section needs this device's automation
    // record (interval/trigger mode) - normally only fetched when the
    // Automatické zápisy tab itself is opened. Loaded in the background so
    // it never delays the page render; the section shows its own
    // "not sent yet" state until this resolves and re-renders.
    // Always refreshed on opening: a cached list kept step 3 of the detail on "not
    // updating by itself" for a display whose automation was created after a send.
    this._loadAutomations();
    this._render();
    this._paint();
    this.shadowRoot.querySelector(".page")?.scrollIntoView({ block: "start" });
    // Opened from the copy the list already holds: confirm it with the server
    // without blocking anything.
    if (opened === "loaded") this._revalidateDeviceDraft?.(address);
  },

  _bind() {
    this.shadowRoot.querySelector("[data-system-alert-gateways]")?.addEventListener("click", () => {
      this._activeTab = "gateways";
      this._gatewaySubtab = "manage";
      this._render();
      this._paint();
      this.shadowRoot.querySelector(".page")?.scrollIntoView({ block: "start" });
    });
    this._bindAutomationEvents?.();
    this._bindStudioOverview?.();
    this._bindGatewayWizard?.();
    this._bindNavigation?.();
    this._bindDisplayDetail?.();
    this._bindGallery?.();
    this._bindTemplateSettings?.();
    this._bindSending?.();
    this._bindWizard?.();
    this._bindParity?.();
    this._bindLazyTemplateCatalogPreviews();
    this.shadowRoot.querySelector("#scan")?.addEventListener("click", () => this._scan());
    this.shadowRoot.querySelector("#deviceSearch")?.addEventListener("input", (event) => {
      this._deviceSearchQuery = event.target.value;
      this._renderKeepingSearchFocus();
    });
    this.shadowRoot.querySelector("#queueSearch")?.addEventListener("input", (event) => {
      this._queueSearch = event.target.value;
      // The search field lives in the "Více" menu, which blocks background
      // redraws while it is open - a typed character must redraw at once.
      this._renderKeepingSearchFocus();
    });
    this.shadowRoot.querySelectorAll("[data-queue-menu]").forEach((button) => button.addEventListener("click", (event) => {
      event.stopPropagation();
      this._toggleQueueMenu(button.dataset.queueMenu);
    }));
    // Klik mimo rozbalený filtr ho zavře. Posluchač se váže jednou za život
    // komponenty, ne při každém _bind(), aby se nehromadil.
    if (!this._queueMenuDismissBound) {
      this._queueMenuDismissBound = true;
      this.shadowRoot.addEventListener("click", () => {
        if (!this._queueOpenMenu) return;
        this._queueOpenMenu = "";
        this._render();
        this._paint();
      });
      this.addEventListener("keydown", (event) => {
        if (event.key !== "Escape" || !this._queueOpenMenu) return;
        this._queueOpenMenu = "";
        this._render();
        this._paint();
      });
    }
    const resetQueueFilters = () => {
      this._queueSearch = "";
      this._queueStatusFilter = "all";
      this._queueDeviceFilter = "all";
      this._queueTransportFilter = "all";
      this._queueOperationFilter = "all";
      this._queueOpenMenu = "";
    };
    this.shadowRoot.querySelector("#resetQueueView")?.addEventListener("click", async () => {
      resetQueueFilters();
      await this._loadQueue(true);
    });
    this.shadowRoot.querySelector("#exportQueueLog")?.addEventListener("click", () => this._exportQueueLog());
    this.shadowRoot.querySelector("#clearQueueHistory")?.addEventListener("click", async () => {
      try { await this._hass.callWS({ type: "dratek_eink/queue/clear" }); } catch (err) { console.warn("DRATEK eInk: queue clear failed", err); }
      await this._loadQueue(true);
    });
    this.shadowRoot.querySelectorAll("[data-cancel-queue-job]").forEach((button) => button.addEventListener("click", async (event) => {
      event.stopPropagation();
      try { await this._hass.callWS({ type: "dratek_eink/queue/cancel", job_id: button.dataset.cancelQueueJob }); } catch (err) { console.warn("DRATEK eInk: queue cancel failed", err); }
      await this._loadQueue(true);
    }));
    this.shadowRoot.querySelector("#refreshGateways")?.addEventListener("click", () => this._loadGateways(true));
    this.shadowRoot.querySelectorAll("[data-gateway-tab]").forEach((button) => button.addEventListener("click", () => {
      this._gatewaySubtab = button.dataset.gatewayTab;
      this._advancedFrom = false;
      if (this._gatewaySubtab === "discover") { this._gwStep = "choose"; this._gwAdded = null; }
      this._gatewayResult = null;
      this._gatewayScrollTop = 0;
      this._render();
      this._paint();
    }));
    // Plocha s kartami roluje sama, ale _render() vymění celý strom. Bez tohohle
    // by odrolovaný seznam skočil zpět nahoru při každém pollu fronty.
    const gatewayScroller = this.shadowRoot.querySelector(".gateway-workspace-content");
    if (gatewayScroller) {
      if (this._gatewayScrollTop) gatewayScroller.scrollTop = this._gatewayScrollTop;
      gatewayScroller.addEventListener("scroll", () => {
        this._gatewayScrollTop = gatewayScroller.scrollTop;
      }, { passive: true });
    }
    this.shadowRoot.querySelectorAll("[data-add-discovered-gateway]").forEach((button) => button.addEventListener("click", () => this._addDiscoveredGateway(button.dataset.addDiscoveredGateway)));
    const syncFlashButton = () => {
      const flashButton = this.shadowRoot.querySelector("#flashGateway");
      const statusButton = this.shadowRoot.querySelector("#serialStatus");
      const wifiButton = this.shadowRoot.querySelector("#serialWifi");
      if (flashButton) flashButton.disabled = this._gatewayBusy || !this._flashForm.port || !this._flashForm.ssid;
      if (statusButton) statusButton.disabled = this._gatewayBusy || !this._flashForm.port;
      if (wifiButton) wifiButton.disabled = this._gatewayBusy || !this._flashForm.port || !this._flashForm.ssid;
    };
    this.shadowRoot.querySelector("#refreshSerialPorts")?.addEventListener("click", async () => { await this._loadSerialPorts(); this._render(); this._paint(); });
    this.shadowRoot.querySelector("#flashPort")?.addEventListener("change", (event) => {
      this._flashForm.port = event.target.value;
      syncFlashButton();
      // Nápověda pod výběrem popisuje zvolený port, takže ji musíme přepsat
      // ručně - plný _render() by tady sebral fokus z rozbaleného seznamu.
      const hint = this.shadowRoot.querySelector(".port-picker-hint");
      const port = (this._serialPorts || []).find((item) => item.device === this._flashForm.port);
      if (hint) hint.lastChild.textContent = port ? (port.description || port.name || port.device) : "Vyberte port, do kterého je deska zapojená";
    });
    const selectFlashBoard = (card) => {
      if (this._gatewayBusy || !card?.dataset.flashChip) return;
      this._flashForm.chip = card.dataset.flashChip;
      this._render();
      this._paint();
    };
    this.shadowRoot.querySelectorAll(".board-card[data-flash-chip]").forEach((card) => {
      card.addEventListener("click", (event) => { event.preventDefault(); selectFlashBoard(card); });
      card.addEventListener("keydown", (event) => {
        if (event.target !== card || !["Enter", " "].includes(event.key)) return;
        event.preventDefault();
        selectFlashBoard(card);
      });
    });
    this.shadowRoot.querySelector("#flashSsid")?.addEventListener("input", (event) => { this._flashForm.ssid = event.target.value; syncFlashButton(); });
    this.shadowRoot.querySelector("#flashPassword")?.addEventListener("input", (event) => { this._flashForm.password = event.target.value; });
    this.shadowRoot.querySelector("#flashHostname")?.addEventListener("input", (event) => { this._flashForm.hostname = event.target.value; });
    this.shadowRoot.querySelector("#flashGateway")?.addEventListener("click", () => this._flashGateway());
    this.shadowRoot.querySelector("#serialStatus")?.addEventListener("click", () => this._serialGatewayStatus());
    this.shadowRoot.querySelector("#serialWifi")?.addEventListener("click", () => this._serialGatewayWifi());
    const openGatewayWeb = (card) => {
      const url = card.dataset.gatewayOpen;
      if (url) window.open(url, "_blank", "noopener,noreferrer");
    };
    this.shadowRoot.querySelectorAll("[data-gateway-open]").forEach((card) => {
      card.addEventListener("click", (event) => {
        if (card.matches("button")) {
          event.preventDefault();
          openGatewayWeb(card);
          return;
        }
        if (event.target.closest("button,input,select,textarea,a,details,summary")) return;
        openGatewayWeb(card);
      });
      card.addEventListener("keydown", (event) => {
        if (event.target !== card || !["Enter", " "].includes(event.key)) return;
        event.preventDefault();
        openGatewayWeb(card);
      });
    });
    this.shadowRoot.querySelectorAll("[data-gateway-scan]").forEach((button) => button.addEventListener("click", () => this._scanGateway(button.dataset.gatewayScan)));
    this.shadowRoot.querySelectorAll("[data-gateway-ota]").forEach((button) => button.addEventListener("click", () => this._startGatewayOta(button.dataset.gatewayOta)));
    this.shadowRoot.querySelectorAll("[data-gateway-refresh]").forEach((button) => button.addEventListener("click", async () => {
      this._gatewayBusy = true;
      this._render();
      try {
        const result = await this._hass.callWS({ type: "dratek_eink/gateways/refresh", gateway_id: button.dataset.gatewayRefresh });
        const updated = result.gateways && result.gateways[0];
        if (updated) this._gateways = this._gateways.map((gateway) => gateway.id === updated.id ? updated : gateway);
      } catch (err) {
        this._gatewayResult = { ok: false, error: this._message(err) };
      } finally {
        this._gatewayBusy = false;
        this._render();
        this._paint();
      }
    }));
    this.shadowRoot.querySelectorAll("[data-gateway-delete]").forEach((button) => button.addEventListener("click", () => this._deleteGateway(button.dataset.gatewayDelete)));
    this.shadowRoot.querySelectorAll("[data-gateway-token-save]").forEach((button) => button.addEventListener("click", () => this._setGatewayToken(button.dataset.gatewayTokenSave)));
    this._bindGatewayWatchdog?.();
    this.shadowRoot.querySelectorAll("[data-gateway-rename]").forEach((button) => button.addEventListener("click", () => {
      const gateway = this._gateways.find((item) => item.id === button.dataset.gatewayRename);
      if (!gateway) return;
      this._editingGatewayId = gateway.id;
      this._gatewayNameDraft = gateway.name || "";
      this._render();
      window.requestAnimationFrame(() => this.shadowRoot.querySelector(`[data-gateway-name-input="${gateway.id}"]`)?.focus());
    }));
    this.shadowRoot.querySelectorAll("[data-gateway-name-input]").forEach((input) => input.addEventListener("input", (event) => { this._gatewayNameDraft = event.target.value; }));
    this.shadowRoot.querySelectorAll("[data-gateway-name-save]").forEach((button) => button.addEventListener("click", () => this._renameGateway(button.dataset.gatewayNameSave)));
    this.shadowRoot.querySelectorAll("[data-gateway-name-cancel]").forEach((button) => button.addEventListener("click", () => { this._editingGatewayId = ""; this._render(); this._paint(); }));
    this.shadowRoot.querySelectorAll("[data-language]").forEach((button) => button.addEventListener("click", () => this._setUiLanguage(button.dataset.language)));
    this.shadowRoot.querySelectorAll("[data-tab]").forEach((button) => button.addEventListener("click", async () => {
      const nextTab = button.dataset.tab;
      this._advancedFrom = false;
      if (nextTab === "devices") {
        // Leaving the detail drops template choices that were never sent.
        this._discardUnsentTemplateConcept?.();
        // The request snapshots the draft synchronously, so the list can be
        // shown without waiting for the websocket round trip (and the save is
        // skipped altogether when nothing was edited).
        this._saveCurrentDeviceDraft?.({ onlyIfDirty: true });
        this._selectedDeviceAddress = "";
        this._loadedDraftAddress = "";
        this._selectedGatewayId = "";
        this._selectedTemplateEditorElementId = "";
        this._selectedTemplatePart = "";
      }
      // Mapa připojení / Seznam / Podrobná mapa are three views of the "topology" tab.
      if (button.dataset.connView) this._mapView = button.dataset.connView;
      this._activeTab = nextTab;
      this._render();
      this._paint();
      // Nová záložka se otevře od začátku. Bez toho zůstane odrolovaná pozice
      // z předchozí stránky a lišta záložek působí, jako by uskočila.
      this.shadowRoot.querySelector(".page")?.scrollIntoView({ block: "start" });
      if (this._activeTab === "devices") {
        await Promise.all([
          this._loadQueue(true),
          this._scan({ background: true }),
        ]);
        this._scheduleDeviceStatusPoll();
      }
      if (this._activeTab === "queue") {
        await this._loadQueue(true);
      }
      if (this._activeTab === "automations") {
        await Promise.all([
          this._loadAutomations(false),
          this._loadQueue(false),
        ]);
        this._render();
        this._paint();
      }
      if (this._activeTab === "topology") {
        await Promise.all([
          this._loadGateways(false),
          this._loadQueue(true),
          this._scan({ background: true }),
        ]);
        this._scheduleDeviceStatusPoll();
      }
      if (this._activeTab === "gateways") {
        // Kapacita gatewaye i dlaždice "Zapisují" čtou frontu přes
        // _gatewayActiveJob(). Bez jejího načtení hlásila každá online gateway
        // "Volná pro další displej", i když zrovna zapisovala.
        await Promise.all([
          this._loadGateways(true),
          this._loadQueue(false),
          this._loadSerialPorts(),
        ]);
      }
    }));
    // The whole tile is a button that opens the display's settings, so the
    // tools inside its header have to keep their clicks to themselves.
    this.shadowRoot.querySelectorAll("[data-device-rename]").forEach((button) => button.addEventListener("click", () => {
      const device = (this._result?.devices || []).find((item) => item.address === button.dataset.deviceRename);
      if (!device) return;
      this._editingDeviceAddress = device.address;
      this._deviceNameDraft = device.display_name || "";
      this._render();
      window.requestAnimationFrame(() => {
        const input = this.shadowRoot.querySelector(`[data-device-name-input="${device.address}"]`);
        input?.focus();
        input?.select();
      });
    }));
    this.shadowRoot.querySelectorAll("[data-device-name-input]").forEach((input) => {
      input.addEventListener("click", (event) => event.stopPropagation());
      input.addEventListener("input", (event) => { this._deviceNameDraft = event.target.value; });
      input.addEventListener("keydown", (event) => {
        event.stopPropagation();
        if (event.key === "Enter") {
          event.preventDefault();
          this._saveDeviceName(input.dataset.deviceNameInput, input.value);
        } else if (event.key === "Escape") {
          event.preventDefault();
          this._editingDeviceAddress = "";
          this._deviceNameDraft = "";
          this._render();
          this._paint();
        }
      });
    });
    this.shadowRoot.querySelectorAll("[data-device-name-save]").forEach((button) => button.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      const address = button.dataset.deviceNameSave;
      const input = this.shadowRoot.querySelector(`[data-device-name-input="${address}"]`);
      this._saveDeviceName(address, input?.value ?? this._deviceNameDraft);
    }));
    // Anything carrying this attribute opens that template's data sources -
    // the device-info bar above the preview (a plain container, so a click on
    // its nested rename button must not also trigger this) and each card's
    // "Nastaveno"/"Nenastaveno" status pill (itself the button, so the guard
    // below must not reject a click landing on the trigger element itself).
    this.shadowRoot.querySelectorAll("[data-display-template-configure]").forEach((bar) => {
      const openTemplateSettings = () => {
        const templateId = bar.dataset.displayTemplateConfigure || "";
        if (!templateId) return;
        if (templateId === "custom_image") {
          this._openCustomImageStudioView?.("images");
          return;
        }
        this._openTemplateSettings?.(templateId);
      };
      bar.addEventListener("click", (event) => {
        const blocker = event.target.closest("button,input,select,textarea,a,details,summary");
        if (blocker && blocker !== bar) return;
        event.stopPropagation();
        openTemplateSettings();
      });
      bar.addEventListener("keydown", (event) => {
        if (event.target !== bar || !["Enter", " "].includes(event.key)) return;
        event.preventDefault();
        openTemplateSettings();
      });
    });
    this.shadowRoot.querySelectorAll("[data-device-settings]").forEach((button) => button.addEventListener("click", (event) => {
      event.stopPropagation();
      this._openDisplaySettings(button.dataset.deviceSettings);
    }));
    this.shadowRoot.querySelectorAll("[data-device-card-settings]").forEach((card) => {
      card.addEventListener("click", (event) => {
        if (event.target.closest("button,input,select,textarea,a,details,summary")) return;
        this._openDisplaySettings(card.dataset.deviceCardSettings);
      });
      card.addEventListener("keydown", (event) => {
        if (event.target !== card || !["Enter", " "].includes(event.key)) return;
        event.preventDefault();
        this._openDisplaySettings(card.dataset.deviceCardSettings);
      });
    });
    this.shadowRoot.querySelector("[data-display-template-search]")?.addEventListener("input", (event) => {
      this._displayTemplateSearchQuery = event.target.value;
      this._renderKeepingSearchFocus();
    });
    this.shadowRoot.querySelectorAll("[data-display-detail-tab]").forEach((button) => button.addEventListener("click", (event) => {
      event.stopPropagation();
      const next = button.dataset.displayDetailTab === "settings" ? "settings" : "templates";
      if (this._displayDetailTab === next) return;
      this._displayDetailTab = next;
      this._render();
      this._paint();
    }));
    this.shadowRoot.querySelector("[data-display-route-select]")?.addEventListener("change", (event) => {
      event.stopPropagation();
      const select = event.currentTarget;
      this._saveDeviceGateway(select.dataset.displayRouteSelect, select.value);
    });
    this.shadowRoot.querySelector("[data-display-grid-layout-menu]")?.addEventListener("click", (event) => {
      event.stopPropagation();
      this._displayTemplateLayoutMenuOpen = !this._displayTemplateLayoutMenuOpen;
      this._render();
      this._paint();
    });
    this.shadowRoot.querySelector("[data-display-grid-layout-menu-close]")?.addEventListener("click", (event) => {
      event.stopPropagation();
      this._displayTemplateLayoutMenuOpen = false;
      this._render();
      this._paint();
    });
    this.shadowRoot.querySelectorAll("[data-display-grid-layout-choice]").forEach((button) => button.addEventListener("click", (event) => {
      event.stopPropagation();
      const device = this._device();
      const address = String(device?.address || this._selectedDeviceAddress || "").toUpperCase();
      if (!address) return;
      const definition = this._displayTemplateLayoutDefinition(button.dataset.displayGridLayoutChoice);
      const current = this._assignedDisplayTemplates(device);
      const assignments = current.length
        ? Array.from({ length: definition.capacity }, (_unused, index) => current[index] || "blank")
        : [];
      this._displayTemplateAssignments ||= {};
      this._displayTemplateAssignments[address] = assignments;
      this._displayTemplateLargeLayout = definition.id;
      this._selectedDisplayTemplateId = assignments[0] || "";
      this._selectedDisplayTemplateSecondaryId = assignments[1] || "";
      this._selectedTemplateCanvasSlot = "primary";
      this._templateSendResult = null;
      this._displayTemplateLayoutMenuOpen = false;
      this._render();
      this._paint();
      this._saveDisplayTemplateDraft?.().catch((err) => this._reportDraftSaveFailure?.(err));
    }));
    // `placement` is the explicit choice from either the drop-zone cross or the
    // placement dialog: "full" replaces everything with just this template;
    // "left"/"right"/"top"/"bottom" put it in one half and keep whatever
    // already occupies the other one. Left unset, the call falls back to the
    // older replaceIndex-based behaviour used by the plain template swap
    // control.
    const openDisplayTemplate = (templateId, replaceIndex = null, stayInCatalog = false, placement = null) => {
      const device = this._device();
      const template = this._displayTemplateCards().find((item) => item.id === templateId);
      // A broadcast template is not assigned to the open display at all: it
      // resets every display the panel knows about and sends itself to all of
      // them straight away. Intercepted here rather than only at the tile's
      // click handler so dragging it onto a layout slot cannot smuggle it into
      // the ordinary assignment path either.
      if (template?.broadcast) {
        // The picker replaces the blind "send to every display": choose displays, locked ones stay out.
        if (this._dkOpen) this._dkOpen({ mode: "send", preselect: device ? [device.address] : [] });
        else this._broadcastBrandLogoToAllDisplays?.();
        return;
      }
      if (templateId === "custom_image" && !this._customImageDataUrl) {
        this._useBundledCustomImageTemplate()
          .then(() => { this._render(); this._paint(); })
          .catch((error) => {
            this._templateSendResult = { ok: false, message: this._message(error) };
            this._render();
          });
      }
      const previousAssigned = this._assignedDisplayTemplates(device);
      const layoutSlotMatch = String(placement || "").match(/^slot-(\d+)$/);
      const isPlacementMove = Boolean(layoutSlotMatch) || ["left", "right", "top", "bottom", "full"].includes(placement);
      // A template can be assigned to a display only once. Re-dropping the
      // same card used to run the complete apply flow again even though the
      // assignment itself stayed unchanged. That reset the active template
      // state and could leave the physical preview empty. Treat a duplicate
      // drop/click as a genuine no-op and keep the existing preview intact -
      // unless it is an explicit placement move, which repositions it on
      // purpose (e.g. dragging the already-assigned template to "full").
      if (previousAssigned.includes(templateId) && !isPlacementMove) {
        this._pendingDisplayTemplateConflict = null;
        this._prepareDisplayTemplateBindings(template);
        // Ensure the assignment is persisted (first-click may have only set
        // _selectedDisplayTemplateId via the fallback but never written it to
        // _displayTemplateAssignments). Without this spot-prices and similar
        // templates appeared already assigned but never rendered on the left.
        this._assignDisplayTemplate(device, templateId);
        this._selectedDisplayTemplateId = templateId;
        if (template?.user_created) {
          this._applyUserDisplayTemplate(template);
          this._render();
          this._paint();
        } else {
          // Re-render first so the dithered canvas in DOM has the correct key
          // before _applyTemplate paints into it (same guard as main path).
          this._render();
          this._applyTemplate(templateId, true);
        }
        return;
      }
      this._rememberActiveTemplateEditorState?.();
      this._prepareDisplayTemplateBindings(template);
      const size = this._devicePreviewSize(device);
      const largeDisplay = Math.max(size.width, size.height) >= 400 && Math.min(size.width, size.height) >= 300;
      let assigned;
      let forcedLayout = null;
      if (layoutSlotMatch) {
        assigned = this._placeDisplayTemplateInLayoutSlot(device, templateId, Number(layoutSlotMatch[1]));
      } else if (placement === "full") {
        assigned = this._assignDisplayTemplateFull(device, templateId);
        forcedLayout = "single";
      } else if (placement === "left" || placement === "top") {
        assigned = this._placeDisplayTemplateInSlot(device, templateId, 0);
        forcedLayout = placement === "left" ? "side-by-side" : "stacked";
      } else if (placement === "right" || placement === "bottom") {
        assigned = this._placeDisplayTemplateInSlot(device, templateId, 1);
        forcedLayout = placement === "right" ? "side-by-side" : "stacked";
      } else {
        assigned = this._assignDisplayTemplate(device, templateId, replaceIndex);
      }
      this._displayTemplateSizes ||= { primary: "large", secondary: "small" };
      if (!largeDisplay || assigned.length < 2) {
        this._displayTemplateSizes.primary = "large";
        this._displayTemplateSizes.secondary = "small";
      } else {
        this._displayTemplateSizes.primary = "small";
        this._displayTemplateSizes.secondary = "small";
      }
      this._selectedDisplayTemplateId = templateId;
      this._selectedDisplayTemplateSecondaryId = assigned[1] || "";
      if (forcedLayout) this._displayTemplateLargeLayout = forcedLayout;
      else if (!largeDisplay) this._displayTemplateLargeLayout = "single";
      this._selectedTemplateCanvasSlot = assigned.indexOf(templateId) === 1 ? "secondary" : "primary";
      if (!largeDisplay) {
        const format = this._displayTemplateOrientation === "landscape" ? "wide" : "narrow";
        this._displayTemplateFormats.primary = format;
        this._displayTemplateFormats.secondary = format;
      }
      this._pendingDisplayTemplateConflict = null;
      this._displaySettingsView = stayInCatalog ? "templates" : "designer";

      // Load template objects into canvas state. _applyTemplate ends with its
      // own render+paint; _applyUserDisplayTemplate does not, so only that
      // branch needs one here. Calling render+paint a second time regardless
      // of branch used to re-run _render() right after _applyTemplate's own,
      // replacing the canvas it had just painted with a fresh, blank one - the
      // _paint() that would have repainted it is a silent no-op, guarded
      // against running twice in the same tick. The dithered preview canvas
      // then never gets another chance to be drawn into, because nothing else
      // is pending to trigger a repaint: the first assignment of any template
      // still works, since its render arrives later through an async image
      // load that lands after the guard resets, but assigning the same
      // template again - a warm cache, no async round trip - painted the
      // canvas _render() was about to throw away and nothing else, so the
      // display outright disappeared.
      if (template?.user_created) {
        this._applyUserDisplayTemplate(template);
        this._render();
        this._paint();
      } else {
        // When staying in the catalog (drag onto device, or click on thumbnail)
        // the dithered-preview canvas key in the DOM still reflects the
        // previous template ID at the point _applyTemplate would paint into it.
        // Re-render the DOM first so the canvas carries the correct key for the
        // newly assigned template, then let _applyTemplate do its own paint.
        if (stayInCatalog) this._render();
        this._applyTemplate(templateId, true);
      }
      // Assigning a template while staying in the catalog - by clicking its
      // preview, or by dragging it onto the device preview - keeps the
      // user on the same page, so their scroll position must not move. Only
      // switching into the designer is a real page change worth resetting.
      if (!stayInCatalog) {
        this.shadowRoot.querySelector(".page")?.scrollIntoView({ block: "start" });
      }
    };
    const openTemplateDesigner = (templateId) => {
      const template = this._displayTemplateCards().find((item) => item.id === templateId);
      if (!template) return;
      if (templateId === "custom_image" && !this._customImageDataUrl) {
        this._useBundledCustomImageTemplate()
          .then(() => { this._render(); this._paint(); })
          .catch((error) => {
            this._templateSendResult = { ok: false, message: this._message(error) };
            this._render();
          });
      }
      this._rememberActiveTemplateEditorState?.();
      this._prepareDisplayTemplateBindings(template);
      this._selectedDisplayTemplateId = templateId;
      this._selectedDisplayTemplateSecondaryId = "";
      this._selectedTemplateCanvasSlot = "primary";
      this._displayTemplateLargeLayout = "single";
      this._pendingDisplayTemplateConflict = null;
      this._displaySettingsView = "designer";
      // See the matching branch in openDisplayTemplate above for why this
      // must not render+paint a second time after _applyTemplate already did.
      if (template.user_created) {
        this._applyUserDisplayTemplate(template);
        this._render();
        this._paint();
      } else {
        this._applyTemplate(templateId, true);
      }
      this.shadowRoot.querySelector(".page")?.scrollIntoView({ block: "start" });
    };
    // A large display running a multi-slot layout has no room for another
    // template without the user choosing where it goes, so both the
    // "configure" button and the selectable preview have to detect that and
    // defer to the placement dialog instead of silently doing nothing. That
    // is true both with one full-size template already there (no split
    // exists yet to drop the new one into) and with both halves of an
    // existing split already taken (a third template has nowhere free to
    // land). A large display explicitly running the "single" layout has
    // exactly one destination, occupied or not, so clicking another template
    // there always just replaces it - it must not trigger this dialog.
    const hasTemplateSlotConflict = (templateId) => {
      const device = this._device();
      const size = this._devicePreviewSize(device);
      const largeDisplay = Math.max(size.width, size.height) >= 400 && Math.min(size.width, size.height) >= 300;
      if (!templateId || !largeDisplay) return false;
      const layoutId = this._displayTemplateLayoutDefinition?.(this._displayTemplateLargeLayout)?.id;
      return layoutId !== "single";
    };
    this.shadowRoot.querySelectorAll("[data-display-template-edit-menu]").forEach((button) => {
      button.addEventListener("click", (event) => {
        event.stopPropagation();
        const templateId = button.dataset.displayTemplateEditMenu || "";
        this._setTemplateEditMenu(this._templateEditMenuId === templateId ? "" : templateId, event.detail === 0);
      });
    });
    this.shadowRoot.querySelectorAll(".tpl-more").forEach((menu) => {
      menu.addEventListener("keydown", (event) => {
        const confirmRow = event.target.closest?.("[data-tpl-del-confirm]");
        if (confirmRow) {
          // Uvnitř potvrzení smazání se Tab a šipky točí mezi dvěma tlačítky (menu zůstane otevřené).
          if (["Tab", "ArrowLeft", "ArrowRight"].includes(event.key)) {
            const buttons = [...confirmRow.querySelectorAll("button")];
            const next = buttons.indexOf(this.shadowRoot.activeElement) + (event.shiftKey || event.key === "ArrowLeft" ? -1 : 1);
            event.preventDefault();
            buttons[(next + buttons.length) % buttons.length]?.focus();
          }
          return;
        }
        const items = [...menu.querySelectorAll(".tpl-more-item:not([disabled])")];
        const at = items.indexOf(this.shadowRoot.activeElement);
        const move = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: items.length - 1 }[event.key];
        if (move !== undefined && items.length) {
          event.preventDefault();
          items[(move + items.length) % items.length].focus();
        } else if (event.key === "Tab") {
          event.preventDefault();
          this._setTemplateEditMenu("");
        }
      });
    });
    this.shadowRoot.querySelectorAll("[data-display-template-edit-choice]").forEach((button) => {
      button.addEventListener("click", (event) => {
        event.stopPropagation();
        const templateId = button.dataset.displayTemplateId || "";
        const choice = button.dataset.displayTemplateEditChoice || "designer";
        this._templateEditMenuId = "";
        if (templateId === "custom_image") {
          this._openCustomImageStudioView?.(choice);
          return;
        }
        if (choice === "variables") {
          this._displaySettingsView = "templates";
          this._openTemplateSettings?.(templateId);
          return;
        }
        openTemplateDesigner(templateId);
      });
    });
    this.shadowRoot.querySelectorAll("[data-display-template-open]").forEach((button) => {
      button.addEventListener("keydown", (event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        button.click();
      });
      button.addEventListener("click", () => {
      const templateId = button.dataset.displayTemplateOpen || "";
      openTemplateDesigner(templateId);
      });
    });
    // Clicking a template's preview thumbnail puts that template on the display
    // right away instead of opening the designer - the designer stays reachable
    // through the "Nastavit šablonu" button next to it for anyone who wants to
    // adjust bindings first.
    this.shadowRoot.querySelectorAll("[data-display-template-select]").forEach((tile) => {
      tile.addEventListener("keydown", (event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        tile.click();
      });
      tile.addEventListener("click", () => {
        const templateId = tile.dataset.displayTemplateSelect || "";
        if (!templateId) return;
        // A broadcast template never enters the assignment flow, so it can
        // never collide with a layout slot either -
        // checked before hasTemplateSlotConflict, which would otherwise open a
        // "which slot?" dialog for a template that occupies no slot.
        if (this._displayTemplateCards().find((item) => item.id === templateId)?.broadcast) {
          if (this._dkOpen) this._dkOpen({ mode: "send", preselect: this._device?.() ? [this._device().address] : [] });
          else this._broadcastBrandLogoToAllDisplays?.();
          return;
        }
        if (hasTemplateSlotConflict(templateId)) {
          this._pendingDisplayTemplateConflict = { templateId, stayInCatalog: true };
          this._render();
          this._paint();
          return;
        }
        openDisplayTemplate(templateId, null, true);
      });
    });
    this.shadowRoot.querySelectorAll("[data-display-template-drag]").forEach((card) => {
      card.addEventListener("dragstart", (event) => {
        const templateId = card.dataset.displayTemplateDrag || "";
        if (!templateId) return;
        event.dataTransfer.effectAllowed = "copy";
        event.dataTransfer.setData("application/x-dratek-display-template", templateId);
        event.dataTransfer.setData("text/plain", templateId);
        card.classList.add("is-dragging");
      });
      card.addEventListener("dragend", () => {
        card.classList.remove("is-dragging");
        const dropzone = this.shadowRoot.querySelector("[data-display-template-dropzone]");
        dropzone?.classList.remove("is-drag-over");
        dropzone?.querySelectorAll("[data-display-template-drop-zone]").forEach((zone) => zone.classList.remove("is-target"));
        this._pendingTemplateDropZone = null;
      });
    });
    const templateDropzone = this.shadowRoot.querySelector("[data-display-template-dropzone]");
    const dropZonesEl = templateDropzone?.querySelector("[data-display-template-drop-zones]");
    const dropZoneElements = dropZonesEl ? Array.from(dropZonesEl.querySelectorAll("[data-display-template-drop-zone]")) : [];
    const dropScreenEl = templateDropzone?.querySelector(".designer-device-screen, .device-preview-screen");
    const clearDropZoneHighlight = () => {
      dropZoneElements.forEach((zone) => zone.classList.remove("is-target"));
      this._pendingTemplateDropZone = null;
    };
    // The drag targets use the exact same geometry as the selected layout and
    // the click-placement dialog, including the asymmetric 2+3 arrangement.
    templateDropzone?.addEventListener("dragover", (event) => {
      event.preventDefault();
      event.dataTransfer.dropEffect = "copy";
      templateDropzone.classList.add("is-drag-over");
      if (!dropZonesEl || !dropScreenEl) return;
      const dzRect = templateDropzone.getBoundingClientRect();
      const screenRect = dropScreenEl.getBoundingClientRect();
      dropZonesEl.style.left = `${screenRect.left - dzRect.left}px`;
      dropZonesEl.style.top = `${screenRect.top - dzRect.top}px`;
      dropZonesEl.style.width = `${screenRect.width}px`;
      dropZonesEl.style.height = `${screenRect.height}px`;
      const fx = (event.clientX - screenRect.left) / (screenRect.width || 1);
      const fy = (event.clientY - screenRect.top) / (screenRect.height || 1);
      // Hit-test in the very grid _renderDisplayTemplateDropZones drew, so the
      // zone that lights up under the cursor is the zone the drop uses.
      //
      // This used to ask for the slots in a 1x1 grid, where _snapLayoutSlot's
      // Math.round pushes every edge onto 0 or 1 and most slots come out
      // zero-sized - unhittable, with `|| slots[0]` quietly absorbing the miss.
      // Only the "single" layout worked: "side-by-side" always dropped into
      // the left half, "grid-4" always into the top-left quarter, and "grid-6"
      // could never reach four of its six sections, however precisely the
      // cursor was placed over them.
      const portrait = this._displayTemplateOrientation !== "landscape";
      const zoneWidth = portrait ? 60 : 100;
      const zoneHeight = portrait ? 100 : 60;
      const slots = this._displayTemplateLayoutSlots(this._displayTemplateLargeLayout, zoneWidth, zoneHeight);
      // Clamped so the far edge belongs to the last slot rather than to nothing.
      const zx = Math.min(zoneWidth - 0.001, Math.max(0, fx * zoneWidth));
      const zy = Math.min(zoneHeight - 0.001, Math.max(0, fy * zoneHeight));
      const matchedSlot = slots.find((slot) => zx >= slot.x && zx < slot.x + slot.w && zy >= slot.y && zy < slot.y + slot.h) || slots[0];
      const zone = `slot-${matchedSlot.index}`;
      this._pendingTemplateDropZone = zone;
      dropZoneElements.forEach((element) => element.classList.toggle("is-target", element.dataset.displayTemplateDropZone === zone));
    });
    templateDropzone?.addEventListener("dragleave", (event) => {
      if (!templateDropzone.contains(event.relatedTarget)) {
        templateDropzone.classList.remove("is-drag-over");
        clearDropZoneHighlight();
      }
    });
    templateDropzone?.addEventListener("drop", (event) => {
      event.preventDefault();
      templateDropzone.classList.remove("is-drag-over");
      const templateId = event.dataTransfer.getData("application/x-dratek-display-template")
        || event.dataTransfer.getData("text/plain");
      const pendingZone = this._pendingTemplateDropZone;
      clearDropZoneHighlight();
      if (!this._displayTemplateCards().some((item) => item.id === templateId)) return;
      const device = this._device();
      const size = this._devicePreviewSize(device);
      const largeDisplay = Math.max(size.width, size.height) >= 400 && Math.min(size.width, size.height) >= 300;
      const placement = largeDisplay ? (pendingZone || "slot-0") : "full";
      openDisplayTemplate(templateId, null, true, placement);
    });
    this.shadowRoot.querySelectorAll("[data-template-placement]").forEach((button) => button.addEventListener("click", async () => {
      const pendingTemplateId = this._pendingDisplayTemplateConflict?.templateId || "";
      const placement = button.dataset.templatePlacement;
      if (!pendingTemplateId || placement === "cancel") {
        this._pendingDisplayTemplateConflict = null;
        this._render();
        this._paint();
        return;
      }
      // Resolving the placement only changes the editor draft. The user still
      // confirms the physical transfer separately with the Send button.
      const stayInCatalog = this._pendingDisplayTemplateConflict?.stayInCatalog === true;
      // The dialog stood in with a two-up split for a "single" layout that
      // already had one template on it (see _renderTemplatePlacementDialog) -
      // a chosen slot only makes sense once that becomes the real layout, or
      // _placeDisplayTemplateInLayoutSlot below would still see the old
      // "single" capacity of 1 and reject slot index 1 outright.
      if (/^slot-\d+$/.test(String(placement || "")) && this._displayTemplateLargeLayout === "single" && this._assignedDisplayTemplates().length) {
        this._displayTemplateLargeLayout = "side-by-side";
      }
      openDisplayTemplate(pendingTemplateId, null, stayInCatalog, placement);
    }));
    this.shadowRoot.querySelectorAll("[data-template-orientation]").forEach((button) => button.addEventListener("click", () => {
      const previousOrientation = this._displayTemplateOrientation;
      this._displayTemplateOrientation = button.dataset.templateOrientation === "landscape" ? "landscape" : "portrait";
      const userTemplate = this._currentUserDisplayTemplate?.();
      const device = this._device();
      const size = this._devicePreviewSize(device);
      const largeDisplay = Math.max(size.width, size.height) >= 400 && Math.min(size.width, size.height) >= 300;
      if (!largeDisplay && !userTemplate) {
        const format = this._displayTemplateOrientation === "landscape" ? "wide" : "narrow";
        this._displayTemplateFormats.primary = format;
        this._displayTemplateFormats.secondary = format;
      }
      if (this._displayTemplateOrientation !== previousOrientation) {
        // The physical canvas just changed shape - re-fit every stored custom
        // image to it instead of leaving last orientation's pixels to be
        // stretched or squashed into the new frame.
        this._resyncCustomImagesForOrientation?.(device).catch((error) => {
          console.warn("DRATEK eInk image orientation refresh failed:", error);
        });
      }
      this._render();
      this._paint();
    }));
    const imageDropzone = this.shadowRoot.querySelector(".display-template-dropzone.has-template");
    if (imageDropzone) {
      const applyImageViewport = () => {
        const zoom = Math.max(0.5, Math.min(16, Number(this._displayTemplatePreviewZoom || 1)));
        imageDropzone.style.setProperty("--template-preview-pan-x", `${this._displayTemplateViewportPan?.x || 0}px`);
        imageDropzone.style.setProperty("--template-preview-pan-y", `${this._displayTemplateViewportPan?.y || 0}px`);
        imageDropzone.querySelector(".template-physical-preview")?.style.setProperty(
          "--template-preview-zoom",
          String(zoom),
        );
        imageDropzone.classList.toggle("is-pixel-zoom", zoom >= 2);
        const value = this.shadowRoot.querySelector("[data-template-preview-zoom-value]");
        if (value) value.textContent = `${Math.round(zoom * 100)} %`;
      };
      applyImageViewport();
      imageDropzone.addEventListener("wheel", (event) => {
        event.preventDefault();
        const current = Math.max(0.5, Math.min(16, Number(this._displayTemplatePreviewZoom || 1)));
        const factor = event.deltaY < 0 ? 1.22 : 1 / 1.22;
        this._displayTemplatePreviewZoom = Math.max(0.5, Math.min(16, Math.round(current * factor * 100) / 100));
        applyImageViewport();
      }, { passive: false });
      let pan = null;
      imageDropzone.addEventListener("pointerdown", (event) => {
        if (event.button !== 0 || event.target.closest("button,input,select,a")) return;
        event.preventDefault();
        pan = { x: event.clientX, y: event.clientY, left: this._displayTemplateViewportPan?.x || 0, top: this._displayTemplateViewportPan?.y || 0 };
        imageDropzone.setPointerCapture?.(event.pointerId);
        imageDropzone.classList.add("is-panning");
      });
      imageDropzone.addEventListener("pointermove", (event) => {
        if (!pan) return;
        this._displayTemplateViewportPan = { x: pan.left + event.clientX - pan.x, y: pan.top + event.clientY - pan.y };
        applyImageViewport();
      });
      const stopPan = () => { pan = null; imageDropzone.classList.remove("is-panning"); };
      imageDropzone.addEventListener("pointerup", stopPan);
      imageDropzone.addEventListener("pointercancel", stopPan);
      imageDropzone.addEventListener("dblclick", () => {
        this._displayTemplatePreviewZoom = 1;
        this._displayTemplateViewportPan = { x: 0, y: 0 };
        applyImageViewport();
      });
    }
    // The format buttons are all on the bar now, so there is no popup to open
    // or close - picking one either changes the viewport or is already the
    // active choice, in which case there is nothing at all to do.
    this.shadowRoot.querySelectorAll("[data-template-canvas-slot]:not(.is-auto-fit):not(.is-full-bleed)").forEach((item) => {
      item.addEventListener("click", (event) => {
        event.stopPropagation();
        const slot = item.dataset.templateCanvasSlot || "primary";
        if (this._selectedTemplateCanvasSlot === slot) return;
        this._selectedTemplateCanvasSlot = slot;
        this._render();
        this._paint();
      });
      item.addEventListener("pointerdown", (event) => {
        if (event.button !== 0) return;
        if (event.target.closest?.(".template-editable-part")) return;
        event.preventDefault();
        event.stopPropagation();
        const slot = item.dataset.templateCanvasSlot || "primary";
        const host = item.closest("[data-template-display-slot]");
        const bounds = host?.getBoundingClientRect();
        const itemBounds = item.getBoundingClientRect();
        if (!bounds?.width || !bounds?.height) return;
        this._selectedTemplateCanvasSlot = slot;
        this.shadowRoot.querySelectorAll("[data-template-canvas-slot].is-selected").forEach((selectedItem) => {
          if (selectedItem !== item) selectedItem.classList.remove("is-selected");
        });
        const placement = this._templateCanvasPlacements?.[slot] || { x: 9, y: 9 };
        this._templateCanvasDrag = {
          slot,
          pointerId: event.pointerId,
          startX: event.clientX,
          startY: event.clientY,
          originX: Number.isFinite(Number.parseFloat(item.style.getPropertyValue("--template-item-x"))) ? Number.parseFloat(item.style.getPropertyValue("--template-item-x")) : Number(placement.x || 0),
          originY: Number.isFinite(Number.parseFloat(item.style.getPropertyValue("--template-item-y"))) ? Number.parseFloat(item.style.getPropertyValue("--template-item-y")) : Number(placement.y || 0),
          width: bounds.width,
          height: bounds.height,
          itemWidth: (itemBounds.width / bounds.width) * 100,
          itemHeight: (itemBounds.height / bounds.height) * 100,
        };
        item.setPointerCapture?.(event.pointerId);
        item.classList.add("is-dragging");
        item.classList.add("is-selected");
      });
      item.addEventListener("pointermove", (event) => {
        const drag = this._templateCanvasDrag;
        if (!drag || drag.pointerId !== event.pointerId || drag.slot !== item.dataset.templateCanvasSlot) return;
        const x = Math.max(0, Math.min(100 - drag.itemWidth, drag.originX + ((event.clientX - drag.startX) / drag.width) * 100));
        const y = Math.max(0, Math.min(100 - drag.itemHeight, drag.originY + ((event.clientY - drag.startY) / drag.height) * 100));
        this._templateCanvasPlacements ||= {};
        this._templateCanvasPlacements[drag.slot] = { x, y };
        item.style.setProperty("--template-item-x", `${x}%`);
        item.style.setProperty("--template-item-y", `${y}%`);
      });
      const finishTemplateDrag = (event) => {
        if (!this._templateCanvasDrag || this._templateCanvasDrag.pointerId !== event.pointerId) return;
        this._templateCanvasDrag = null;
        item.classList.remove("is-dragging");
        item.releasePointerCapture?.(event.pointerId);
      };
      item.addEventListener("pointerup", finishTemplateDrag);
      item.addEventListener("pointercancel", finishTemplateDrag);
    });
    // Built-in weather (Open-Meteo): one click binds the slot to builtin:weather, a second one lets go of it.
    this.shadowRoot.querySelectorAll("[data-template-builtin-weather]").forEach((button) => button.addEventListener("click", () => {
      const bindingKey = button.dataset.templateBuiltinWeather;
      this._pushTemplateHistory?.();
      this._displayTemplateBindings ||= {};
      this._displayTemplateBindings[bindingKey] = this._isBuiltinWeather(this._displayTemplateBindings[bindingKey]) ? "" : "builtin:weather";
      this._render();
      this._paint();
    }));
    this.shadowRoot.querySelectorAll("[data-template-entity-picker]").forEach((picker) => {
      const bindingKey = picker.dataset.templateEntityPicker;
      picker.hass = this._hass;
      picker.selector = this._variableEntitySelector();
      const storedBinding = this._displayTemplateBindings?.[bindingKey] || picker.dataset.templateDefaultEntity || "";
      picker.value = String(storedBinding).startsWith("literal:") || this._isBuiltinWeather(storedBinding) ? "" : storedBinding;
      picker.required = false;
      picker.addEventListener("value-changed", (event) => {
        if (String(this._displayTemplateBindings?.[bindingKey] || "") !== String(event.detail?.value || "")) this._pushTemplateHistory?.();
        this._displayTemplateBindings ||= {};
        this._displayTemplateBindings[bindingKey] = String(event.detail?.value || "");
        this._render();
        this._paint();
      });
    });
    this.shadowRoot.querySelector("[data-transit-stop-search]")?.addEventListener("click", () => this._searchTransitStops?.());
    this.shadowRoot.querySelector("[data-transit-stop-query]")?.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        this._searchTransitStops?.();
      }
    });
    this.shadowRoot.querySelectorAll("[data-transit-stop-id]").forEach((button) => button.addEventListener("click", () => {
      this._selectTransitStop?.(button.dataset.transitStopId, button.dataset.transitStopName);
    }));
    this.shadowRoot.querySelectorAll("[data-transit-stop-slot]").forEach((button) => button.addEventListener("click", () => {
      this._setTransitStopSlot?.(button.dataset.transitStopSlot);
    }));
    this.shadowRoot.querySelectorAll("[data-transit-stop-clear]").forEach((button) => button.addEventListener("click", () => {
      this._clearTransitStop?.(button.dataset.transitStopClear);
    }));
    this.shadowRoot.querySelectorAll("[data-template-icon-picker]").forEach((button) => button.addEventListener("click", () => {
      const key = button.dataset.templateIconPicker;
      // One gallery open at a time: the settings column is narrow, and two of
      // them stacked push the field being edited off the bottom of it.
      this._templateIconPickerKey = this._templateIconPickerKey === key ? "" : key;
      this._render();
    }));
    this.shadowRoot.querySelectorAll("[data-template-icon-choice]").forEach((button) => button.addEventListener("click", () => {
      const [bindingKey, icon] = String(button.dataset.templateIconChoice).split("|");
      if (!bindingKey || !icon) return;
      this._pushTemplateHistory?.();
      this._displayTemplateBindings ||= {};
      // Stored exactly like a typed name: the gallery is a way of writing the
      // value, not a second kind of value the rest of the panel has to know about.
      this._displayTemplateBindings[bindingKey] = `literal:${icon}`;
      this._templateIconPickerKey = "";
      this._render();
      this._paint();
    }));
    this.shadowRoot.querySelectorAll("[data-template-literal-value]").forEach((input) => {
      const bindingKey = input.dataset.templateLiteralValue;
      input.addEventListener("input", () => {
        // jeden krok zpět na celé psaní do jednoho pole
        const historyKey = `binding:${bindingKey}`;
        if (this._templatePropertyHistoryKey !== historyKey) { this._pushTemplateHistory?.(); this._templatePropertyHistoryKey = historyKey; }
        this._displayTemplateBindings ||= {};
        const value = String(input.value || "");
        this._displayTemplateBindings[bindingKey] = value ? `literal:${value}` : "";
        this._paint();
      });
      input.addEventListener("change", () => {
        this._templatePropertyHistoryKey = "";
        this._render();
        this._paint();
      });
    });
    // Smazání vlastní šablony se nejdřív potvrdí inline (karta / menu „⋯“); Escape nebo klepnutí jinam to zruší.
    this.shadowRoot.querySelectorAll("[data-delete-user-template]").forEach((button) => button.addEventListener("click", (event) => {
      event.stopPropagation();
      const templateId = button.dataset.deleteUserTemplate;
      if (!templateId) return;
      const fromMenu = !!button.closest(".tpl-more");
      if (!fromMenu) this._templateEditMenuId = "";
      this._confirmDeleteTemplateId = templateId;
      this._confirmDeleteWhere = fromMenu ? "menu" : "card";
      this._confirmDeleteFocus = true;
      this._render();
      this._paint();
    }));
    this.shadowRoot.querySelectorAll("[data-delete-user-template-yes]").forEach((button) => button.addEventListener("click", (event) => {
      event.stopPropagation();
      const templateId = button.dataset.deleteUserTemplateYes;
      this._confirmDeleteTemplateId = "";
      this._confirmDeleteWhere = "";
      this._templateEditMenuId = "";
      if (templateId) this._deleteUserDisplayTemplate?.(templateId);
      else { this._render(); this._paint(); }
    }));
    this.shadowRoot.querySelectorAll("[data-delete-user-template-cancel]").forEach((button) => button.addEventListener("click", (event) => {
      event.stopPropagation();
      this._cancelTemplateDeleteConfirm(true);
    }));
    this.shadowRoot.querySelectorAll("[data-tpl-del-confirm]").forEach((group) => group.addEventListener("keydown", (event) => {
      if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); this._cancelTemplateDeleteConfirm(true); }
    }));
    if (this._confirmDeleteTemplateId) {
      if (this._confirmDeleteFocus) {
        this._confirmDeleteFocus = false;
        this.shadowRoot.querySelector("[data-delete-user-template-cancel]")?.focus({ preventScroll: true });
      }
      if (!this._confirmDeleteDismissBound) {
        this._confirmDeleteDismissBound = true;
        // Klepnutí mimo potvrzovací řádek (a mimo tlačítka smazání) potvrzení zruší.
        this.shadowRoot.addEventListener("pointerdown", (event) => {
          if (!this._confirmDeleteTemplateId) return;
          const path = typeof event.composedPath === "function" ? event.composedPath() : [event.target];
          if (path.some((node) => node?.matches?.("[data-tpl-del-confirm],[data-delete-user-template]"))) return;
          this._cancelTemplateDeleteConfirm(false);
        }, true);
      }
    }
    this.shadowRoot.querySelectorAll("[data-display-template-export]").forEach((button) => button.addEventListener("click", (event) => {
      event.stopPropagation();
      const templateId = button.dataset.displayTemplateExport;
      if (this._templateEditMenuId) this._setTemplateEditMenu("", event.detail === 0);
      this._exportDisplayTemplate?.(templateId);
    }));
    const importTrigger = this.shadowRoot.querySelector("[data-display-template-import-trigger]");
    const fileInput = this.shadowRoot.querySelector("#displayTemplateFileInput");
    if (importTrigger && fileInput) {
      importTrigger.addEventListener("click", (event) => {
        event.stopPropagation();
        fileInput.click();
      });
      fileInput.addEventListener("change", (event) => {
        const file = event.target.files?.[0];
        if (file) {
          this._importDisplayTemplateFile?.(file);
          fileInput.value = "";
        }
      });
    }
    this.shadowRoot.querySelector("[data-template-palette-close]")?.addEventListener("click", () => {
      this._templateElementPaletteCategory = "";
      this._render();
      this._paint();
    });
    this.shadowRoot.querySelectorAll("[data-template-editor-tool]").forEach((button) => button.addEventListener("click", () => {
      this._templateElementPaletteCategory = "";
      let preset = {};
      try { preset = JSON.parse(button.dataset.templateEditorPreset || "{}"); } catch (_err) { /* Invalid third-party preset. */ }
      this._addTemplateEditorElement(button.dataset.templateEditorTool, button.dataset.templateEditorIcon || "", null, preset);
    }));
    this.shadowRoot.querySelector("#templateEditorImage")?.addEventListener("change", (event) => {
      this._importTemplateEditorImage(event.target.files?.[0]);
    });
    this.shadowRoot.querySelector("[data-template-editor-import]")?.addEventListener("click", () => {
      this.shadowRoot.querySelector("#templateEditorImage")?.click();
    });
    this.shadowRoot.querySelectorAll("[data-template-library-image]").forEach((button) => button.addEventListener("click", () => {
      const asset = (this._templateImageLibrary || []).find((item) => item.id === button.dataset.templateLibraryImage);
      if (asset) {
        this._templateElementPaletteCategory = "";
        this._insertTemplateLibraryImage(asset);
      }
    }));
    this.shadowRoot.querySelectorAll("[data-template-library-remove]").forEach((button) => button.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      this._templateImageLibrary = (this._templateImageLibrary || []).filter((asset) => asset.id !== button.dataset.templateLibraryRemove);
      this._render();
      this._paint();
      this._saveDisplayTemplateDraft?.().catch((err) => this._reportDraftSaveFailure?.(err));
    }));
    this.shadowRoot.querySelectorAll("[data-template-editor-remove]").forEach((button) => button.addEventListener("click", () => {
      this._pushTemplateHistory?.();
      this._templateEditorElements = (this._templateEditorElements || []).filter((item) => item.id !== button.dataset.templateEditorRemove);
      if (this._selectedTemplateEditorElementId === button.dataset.templateEditorRemove) this._selectedTemplateEditorElementId = "";
      this._render();
      this._paint();
    }));
    this.shadowRoot.querySelectorAll("[data-template-editor-select]").forEach((button) => button.addEventListener("click", (event) => {
      if (event.target.closest("[data-template-editor-remove]")) return;
      event.stopPropagation();
      this._selectedTemplateEditorElementId = button.dataset.templateEditorSelect || "";
      this._selectedTemplatePart = "";
      this._render();
      this._paint();
    }));
    const updateTemplateElement = (prop, rawValue, shouldRender = true) => {
      const item = this._templateEditorElement?.();
      if (!item && prop === "rotation" && this._selectedTemplatePart) {
        const adjustment = this._templateElementAdjustments?.[this._selectedTemplatePart];
        if (!adjustment) return;
        adjustment.rotation = Number(rawValue || 0);
        this._templateSaveResult = null;
        const element = this.shadowRoot.querySelector(`[data-template-editable-part="${CSS.escape(this._selectedTemplatePart)}"]`);
        const surface = element?.closest(".display-template-surface");
        if (element && surface) this._applyTemplatePartAdjustment(element, surface, adjustment);
        if (shouldRender) { this._render(); this._paint(); }
        return;
      }
      if (!item || !prop) return;
      const numeric = ["x", "y", "w", "h", "rotation", "fontSize", "strokeWidth", "radius", "value", "historyLimit", "overlayOpacity", "textBorderWidth", "textOutlineWidth"].includes(prop);
      item[prop] = numeric ? Number(rawValue) : rawValue;
      if (prop === "historyLimit") {
        item.historyLimit = Math.max(1, Math.min(20, Number(item.historyLimit || 10)));
        item.historyValues = (item.historyValues || []).slice(-item.historyLimit);
      }
      item.w = Math.max(2, Math.min(100, Number(item.w || 2)));
      item.h = Math.max(2, Math.min(100, Number(item.h || 2)));
      item.x = Math.max(0, Math.min(100 - item.w, Number(item.x || 0)));
      item.y = Math.max(0, Math.min(100 - item.h, Number(item.y || 0)));
      this._templateSaveResult = null;
      if (prop === "entityAttribute" || prop === "sampleInterval" || prop === "resetInterval") this._refreshTemplateEntityElements?.();
      // A component is one piece of SVG built from all of its properties at
      // once, so there is no single node to patch the way a text overlay has -
      // it has to be drawn again. The caret and scroll position survive it;
      // _captureUiState puts them back.
      if (shouldRender || this._isTemplateComponentKind?.(item.type) || item.type === "block") {
        this._render(); this._paint();
        return;
      }
      const element = this.shadowRoot.querySelector(`[data-template-overlay-id="${CSS.escape(item.id)}"]`);
      if (!element) return;
      element.style.left = `${item.x}%`; element.style.top = `${item.y}%`; element.style.width = `${item.w}%`; element.style.height = `${item.h}%`;
      element.style.transform = `rotate(${item.rotation}deg)`;
      element.style.setProperty("--element-color", item.color); element.style.setProperty("--element-fill", item.fill); element.style.setProperty("--element-stroke", item.stroke);
      element.style.setProperty("--element-stroke-width", `${item.strokeWidth}px`); element.style.setProperty("--element-radius", `${item.radius}px`); element.style.setProperty("--element-font-size", `${item.fontSize}px`); element.style.setProperty("--element-font-weight", item.fontWeight); element.style.setProperty("--element-text-align", item.textAlign); element.style.setProperty("--element-value", `${item.value}%`);
      element.style.setProperty("--element-font-family", item.fontFamily); element.style.setProperty("--element-font-style", item.fontStyle); element.style.setProperty("--element-text-decoration", item.textDecoration); element.style.setProperty("--element-text-outline-width", `${item.textOutlineWidth}px`); element.style.setProperty("--element-text-outline-color", item.textOutlineColor); element.style.setProperty("--element-text-border-width", `${item.textBorderWidth}px`); element.style.setProperty("--element-text-border-color", item.textBorderColor); element.style.setProperty("--element-overlay-opacity", `${item.overlayOpacity}%`);
      // The tint is an ordered screen now, so the live drag has to restate
      // both halves of it or the box keeps the density it had until the next
      // full re-render.
      this._overlayFillScreenStyle(item.fill, item.overlayOpacity).split(";").forEach((rule) => {
        const separator = rule.indexOf(":");
        if (separator > 0) element.style.setProperty(rule.slice(0, separator), rule.slice(separator + 1));
      });
      if (["text", "button"].includes(item.type)) element.querySelector(":scope > span:not(.template-overlay-selection)")?.replaceChildren(document.createTextNode(item.text || item.label));
      if (item.type === "icon") element.querySelector("ha-icon")?.setAttribute("icon", `mdi:${item.icon || "star-outline"}`);
      if (item.type === "signal") {
        const label = element.querySelector(".template-signal-visual .eink-signal-label");
        if (label) label.textContent = item.text || item.label;
        element.querySelector(".template-signal-visual ha-icon")?.setAttribute("icon", `mdi:${item.icon || "check-circle"}`);
      }
    };
    this.shadowRoot.querySelectorAll("[data-template-element-prop]").forEach((input) => {
      const historyKey = `${this._selectedTemplateEditorElementId || this._selectedTemplatePart}:${input.dataset.templateElementProp}`;
      input.addEventListener("input", () => {
        if (this._templatePropertyHistoryKey !== historyKey) {
          this._pushTemplateHistory?.();
          this._templatePropertyHistoryKey = historyKey;
        }
        updateTemplateElement(input.dataset.templateElementProp, input.value, false);
      });
      input.addEventListener("change", () => {
        if (this._templatePropertyHistoryKey !== historyKey) this._pushTemplateHistory?.();
        this._templatePropertyHistoryKey = "";
        updateTemplateElement(input.dataset.templateElementProp, input.value);
      });
    });
    this.shadowRoot.querySelector("[data-template-chart-values]")?.addEventListener("change", (event) => {
      const item = this._templateEditorElement?.();
      if (!item || item.type !== "chart") return;
      const values = String(event.currentTarget.value || "")
        .split(/[;,\n]+/)
        .map((value) => Number(String(value).trim().replace(",", ".")))
        .filter(Number.isFinite)
        .slice(-Math.max(2, Math.min(20, Number(item.historyLimit || 10))));
      this._pushTemplateHistory?.();
      item.historyValues = values;
      if (values.length) item.value = values.at(-1);
      item.historyUpdatedAt = Date.now();
      this._templateSaveResult = null;
      this._render(); this._paint();
      this._saveDisplayTemplateDraft?.().catch((err) => this._reportDraftSaveFailure?.(err));
    });
    this.shadowRoot.querySelectorAll("[data-template-element-toggle]").forEach((input) => input.addEventListener("change", () => {
      this._pushTemplateHistory?.();
      updateTemplateElement(input.dataset.templateElementToggle, input.checked);
    }));
    const setTemplateElementEntity = (rawValue) => {
      const item = this._templateEditorElement?.();
      if (!item) return;
      const entityId = String(rawValue || "").trim();
      if (item.entityId === entityId) return;
      this._pushTemplateHistory?.();
      item.entityId = entityId;
      item.historyValues = [];
      item.historyUpdatedAt = 0;
      item.historyResetAt = 0;
      item.resolvedActive = undefined;
      this._refreshTemplateEntityElements?.();
      this._render(); this._paint();
      this._saveDisplayTemplateDraft?.().catch((err) => this._reportDraftSaveFailure?.(err));
    };
    this.shadowRoot.querySelectorAll("[data-template-element-entity-picker]").forEach((picker) => {
      const item = this._templateEditorElement?.();
      if (!item || item.id !== picker.dataset.templateElementEntityPicker) return;
      picker.hass = this._hass;
      picker.selector = this._variableEntitySelector();
      picker.value = item.entityId || "";
      picker.required = false;
      picker.addEventListener("value-changed", (event) => setTemplateElementEntity(event.detail?.value));
    });
    this.shadowRoot.querySelectorAll("[data-template-element-entity-id]").forEach((input) => {
      input.addEventListener("change", () => setTemplateElementEntity(input.value));
      input.addEventListener("keydown", (event) => { if (event.key === "Enter") { event.preventDefault(); setTemplateElementEntity(input.value); } });
    });
    this.shadowRoot.querySelector("[data-template-element-history-clear]")?.addEventListener("click", () => {
      const item = this._templateEditorElement?.();
      if (!item) return;
      this._pushTemplateHistory?.();
      item.historyValues = []; item.historyUpdatedAt = 0; item.historyResetAt = Date.now();
      this._render(); this._paint();
      this._saveDisplayTemplateDraft?.().catch((err) => this._reportDraftSaveFailure?.(err));
    });
    this.shadowRoot.querySelectorAll("[data-template-element-color]").forEach((button) => button.addEventListener("click", () => {
      const [prop, value] = String(button.dataset.templateElementColor || "").split(":");
      this._pushTemplateHistory?.();
      updateTemplateElement(prop, value);
    }));
    this.shadowRoot.querySelectorAll("[data-template-element-align]").forEach((button) => button.addEventListener("click", () => {
      this._pushTemplateHistory?.();
      updateTemplateElement("textAlign", button.dataset.templateElementAlign);
    }));
    this.shadowRoot.querySelector("[data-template-element-deselect]")?.addEventListener("click", () => { this._selectedTemplateEditorElementId = ""; this._render(); this._paint(); });
    this.shadowRoot.querySelector("[data-template-element-delete]")?.addEventListener("click", () => {
      if (!this._selectedTemplateEditorElementId && this._selectedTemplatePart) {
        const adjustment = this._templateElementAdjustments?.[this._selectedTemplatePart];
        if (!adjustment) return;
        this._pushTemplateHistory?.();
        adjustment.hidden = true;
        this._selectedTemplatePart = "";
        this._render(); this._paint();
        return;
      }
      this._deleteSelectedTemplateElement?.();
    });
    this.shadowRoot.querySelector("[data-template-element-duplicate]")?.addEventListener("click", () => {
      const item = this._templateEditorElement?.();
      if (!item && this._selectedTemplatePart) {
        const element = this.shadowRoot.querySelector(`[data-template-editable-part="${CSS.escape(this._selectedTemplatePart)}"]`);
        const surface = element?.closest(".display-template-surface");
        const frame = surface?.getBoundingClientRect();
        const rect = element?.getBoundingClientRect();
        if (!element || !frame?.width || !frame?.height || !rect) return;
        this._pushTemplateHistory?.();
        const text = String(element.textContent || "").replace(/\s+/g, " ").trim();
        const clone = this._normalizeTemplateEditorElement({
          id: `template-element-${Date.now()}-${this._templateEditorElements.length}`,
          type: text ? "text" : "rect", label: text ? `${text.slice(0, 24)} kopie` : "Kopie prvku", text: text || undefined,
          x: Math.max(0, Math.min(96, ((rect.left - frame.left) / frame.width) * 100 + 3)),
          y: Math.max(0, Math.min(96, ((rect.top - frame.top) / frame.height) * 100 + 3)),
          w: Math.max(4, Math.min(100, (rect.width / frame.width) * 100)),
          h: Math.max(4, Math.min(100, (rect.height / frame.height) * 100)),
          color: ({ black: "#111111", red: "#d71912", white: "#ffffff" })[this._templateElementAdjustments?.[this._selectedTemplatePart]?.color] || "#111111",
        });
        this._templateEditorElements.push(clone);
        this._selectedTemplateEditorElementId = clone.id;
        this._selectedTemplatePart = "";
        this._render(); this._paint();
        return;
      }
      if (!item) return;
      this._pushTemplateHistory?.();
      const clone = structuredClone(item); clone.id = `template-element-${Date.now()}-${this._templateEditorElements.length}`; clone.label = `${item.label} kopie`; clone.x = Math.min(100 - clone.w, clone.x + 4); clone.y = Math.min(100 - clone.h, clone.y + 4);
      this._templateEditorElements.push(clone); this._selectedTemplateEditorElementId = clone.id; this._render(); this._paint();
    });
    this.shadowRoot.querySelectorAll("[data-template-element-order]").forEach((button) => button.addEventListener("click", () => {
      const index = (this._templateEditorElements || []).findIndex((item) => item.id === this._selectedTemplateEditorElementId);
      if (index < 0 && this._selectedTemplatePart) {
        const adjustment = this._templateElementAdjustments?.[this._selectedTemplatePart];
        if (!adjustment) return;
        this._pushTemplateHistory?.();
        adjustment.order = button.dataset.templateElementOrder === "front" ? 100 : -100;
        this._render(); this._paint();
        return;
      }
      if (index < 0) return;
      this._pushTemplateHistory?.();
      const [item] = this._templateEditorElements.splice(index, 1);
      if (button.dataset.templateElementOrder === "front") this._templateEditorElements.push(item); else this._templateEditorElements.unshift(item);
      this._render(); this._paint();
    }));
    this._bindTemplatePartEditor?.();
    this._bindTemplateBlockInspector?.();
    this._bindTemplateEditorOverlays?.();
    this.shadowRoot.querySelectorAll("[data-template-part-prop]").forEach((input) => {
      const key = String(this._selectedTemplatePart || "");
      const prop = input.dataset.templatePartProp || "";
      const historyKey = `${key}:${prop}`;
      const update = (render = false) => {
        const adjustment = this._templateElementAdjustments?.[key];
        if (!adjustment) return;
        adjustment[prop] = prop === "scale" ? Math.max(.2, Math.min(3, Number(input.value) / 100)) : Number(input.value || 0);
        const selected = this.shadowRoot.querySelector(`[data-template-editable-part="${CSS.escape(key)}"]`);
        const surface = selected?.closest(".display-template-surface");
        if (selected && surface) this._applyTemplatePartAdjustment(selected, surface, adjustment);
        this._templateSaveResult = null;
        if (render) { this._render(); this._paint(); }
      };
      input.addEventListener("input", () => {
        if (this._templatePropertyHistoryKey !== historyKey) { this._pushTemplateHistory?.(); this._templatePropertyHistoryKey = historyKey; }
        update(false);
      });
      input.addEventListener("change", () => { this._templatePropertyHistoryKey = ""; update(true); });
    });
    this.shadowRoot.querySelectorAll("[data-template-part-toggle]").forEach((input) => input.addEventListener("change", () => {
      const key = String(this._selectedTemplatePart || "");
      const adjustment = this._templateElementAdjustments?.[key];
      if (!adjustment) return;
      this._pushTemplateHistory?.();
      if (input.dataset.templatePartToggle === "hidden") adjustment.hidden = !input.checked;
      else adjustment.locked = input.checked;
      this._render(); this._paint();
    }));
    this.shadowRoot.querySelector("[data-template-part-deselect]")?.addEventListener("click", () => {
      this._selectedTemplatePart = "";
      this._render(); this._paint();
    });
    this.shadowRoot.querySelectorAll("[data-template-part-reset]").forEach((button) => button.addEventListener("click", () => {
      const key = button.dataset.templatePartReset || "";
      this._pushTemplateHistory?.();
      this._templateElementAdjustments[key] = { x: 0, y: 0, scale: 1, rotation: 0 };
      this._render();
      this._paint();
    }));
    this.shadowRoot.querySelector("[data-template-send]")?.addEventListener("click", () => this._sendDisplayTemplatePreview());
    this.shadowRoot.querySelectorAll("[data-template-part-color]").forEach((button) => {
      button.addEventListener("click", () => {
        const key = String(this._selectedTemplatePart || "");
        if (!key) return;
        this._templateElementAdjustments ||= {};
        this._templateElementAdjustments[key] ||= { x: 0, y: 0, scale: 1 };
        this._pushTemplateHistory?.();
        this._templateElementAdjustments[key].color = button.dataset.templatePartColor;
        this._render();
        this._paint();
      });
    });
    const priceSaleFieldValues = () => {
      const read = (id, fallback = "") => this.shadowRoot.querySelector(id)?.value?.trim() ?? fallback;
      return {
        title: read("#priceSaleTitle", "Jablka Golden") || "Jablka Golden",
        oldPrice: read("#priceSaleOldPrice", "199,90") || "199,90",
        newPrice: read("#priceSaleNewPrice", "149,90") || "149,90",
        code: read("#priceSaleCode"),
        amount: read("#priceSaleAmount"),
        unitPrice: read("#priceSaleUnitPrice"),
        origin: read("#priceSaleOrigin"),
        grade: read("#priceSaleGrade"),
        validity: read("#priceSaleValidity"),
        lowest: read("#priceSaleLowest"),
        club: read("#priceSaleClub"),
      };
    };

    // The dialog is opened from one device card, which is not necessarily the
    // display open in the editor, so the values are written into that card's
    // own draft. template_config is the shape a draft is reloaded from; the
    // flat keys stay written for drafts saved by older versions.
    //
    // The keys come from _priceTemplateBindingKeys, which derives them the same
    // way the renderer resolves them. They used to be four hand-written
    // literals named after the variables' MDI icons - keys nothing reads - so
    // the dialog round-tripped its own values and the display kept printing the
    // sample apples. Never restate them here.
    const writePriceSaleDraft = (address, values) => {
      const upperAddr = String(address).toUpperCase();
      this._deviceDrafts ||= {};
      this._deviceDrafts[upperAddr] ||= { template: "price", assigned_templates: ["price"] };
      const draft = this._deviceDrafts[upperAddr];
      draft.template_config ||= {};
      const keys = this._priceTemplateBindingKeys();
      // Manual values are stored with the "literal:" prefix, exactly as the
      // designer's own "Ruční hodnota" field stores them. Without it anything
      // containing a dot is taken for an entity id - both by
      // _templateDisplayValue here and by automation.py on the backend - so
      // "I. jakost", "do 15. 9." and any price written with a decimal point
      // were looked up as entities, found nothing, and printed as blank.
      const literal = (value) => (String(value ?? "").trim() ? `literal:${String(value).trim()}` : "");
      const byKey = {
        [keys.title]: literal(values.title),
        [keys.price]: literal(values.newPrice),
        [keys.was]: literal(values.oldPrice),
        [keys.code]: literal(values.code),
        [keys.amount]: literal(values.amount),
        [keys.unitPrice]: literal(values.unitPrice),
        [keys.origin]: literal(values.origin),
        [keys.grade]: literal(values.grade),
        [keys.validity]: literal(values.validity),
        [keys.lowest]: literal(values.lowest),
        [keys.club]: literal(values.club),
      };
      delete byKey[""];
      draft.template_config.bindings = { ...(draft.template_config.bindings || {}), ...byKey };
      // The same values under the unprefixed keys, which _templateBinding
      // consults first for a draft saved by an older panel.
      const flat = {};
      for (const [key, value] of Object.entries(byKey)) flat[key.replace(/^price:/, "")] = value;
      draft.bindings = { ...(draft.bindings || {}), ...flat };
      // ...and into the live editor state only when this really is the display
      // the editor has open. Writing it unconditionally pushed the values typed
      // for one card onto whichever other display happened to be selected, and
      // the next autosave of that display then persisted them.
      if (upperAddr === String(this._selectedDeviceAddress || "").toUpperCase()) {
        this._displayTemplateBindings = { ...(this._displayTemplateBindings || {}), ...byKey };
      }
      return draft;
    };

    const updateLiveDiscount = () => {
      const address = this._activePriceSaleDeviceAddress;
      if (!address) return;
      const values = priceSaleFieldValues();
      const summary = this._priceSaleSummary(values.oldPrice, values.newPrice);

      const pctEl = this.shadowRoot.querySelector(".summary-discount-badge");
      const saveEl = this.shadowRoot.querySelector(".summary-save-text strong");
      if (pctEl) pctEl.textContent = `- ${summary.percent} %`;
      if (saveEl) saveEl.textContent = summary.saved;
      // Which symbol the code will become, and whether its check digit had to
      // be corrected, while it is still being typed.
      const noteEl = this.shadowRoot.querySelector("#priceSaleCodeNote");
      if (noteEl) noteEl.innerHTML = this._priceSaleCodeNote(values.code);

      writePriceSaleDraft(address, values);
      this._paint();
    };

    // Bound here on every render the dialog is part of, rather than from a
    // timer started by the opening click: a repaint landing inside that delay
    // left the fields without their live recalculation.
    [
      "#priceSaleTitle", "#priceSaleOldPrice", "#priceSaleNewPrice", "#priceSaleCode",
      "#priceSaleAmount", "#priceSaleUnitPrice", "#priceSaleOrigin", "#priceSaleGrade",
      "#priceSaleValidity", "#priceSaleLowest", "#priceSaleClub",
    ].forEach((selector) => {
      this.shadowRoot.querySelector(selector)?.addEventListener("input", updateLiveDiscount);
    });

    this.shadowRoot.querySelectorAll("[data-device-price-sale]").forEach((button) => {
      button.addEventListener("click", (e) => {
        e.stopPropagation();
        this._activePriceSaleDeviceAddress = button.dataset.devicePriceSale;
        this._render();
        this._paint();
      });
    });
    this.shadowRoot.querySelectorAll("[data-price-sale-close]").forEach((closeBtn) => {
      closeBtn.addEventListener("click", (e) => {
        if (e.target === closeBtn || closeBtn.classList.contains("price-sale-close-btn")) {
          this._activePriceSaleDeviceAddress = null;
          this._render();
          this._paint();
        }
      });
    });

    const applyPriceSale = async (isSaleActive) => {
      const address = this._activePriceSaleDeviceAddress;
      if (!address) return;

      const draft = writePriceSaleDraft(address, priceSaleFieldValues());
      draft.template_config.options = {
        ...(draft.template_config.options || {}),
        "price:sale": isSaleActive,
      };
      draft.options = { ...(draft.options || {}), sale: isSaleActive };
      const upperAddr = String(address).toUpperCase();
      // Same reason as in writePriceSaleDraft: the editor's live switch belongs
      // to the display the editor has open, not to whichever card was clicked.
      if (upperAddr === String(this._selectedDeviceAddress || "").toUpperCase()) {
        this._displayTemplateOptions ||= {};
        this._displayTemplateOptions["price:sale"] = isSaleActive;
      }

      this._activePriceSaleDeviceAddress = null;
      const device = (this._result?.devices || [])
        .find((item) => String(item.address || "").toUpperCase() === upperAddr) || { address };
      try {
        // _saveCurrentDeviceDraft() writes _selectedDeviceAddress only, so a
        // sale set straight from a device card was dropped without a trace
        // whenever a different display (or none) was open in the editor.
        await this._queueDeviceDraftSave?.(device, draft);
      } catch (err) {
        this._error = this._message(err);
      }
      this._render();
      this._paint();
    };

    this.shadowRoot.querySelector("[data-price-sale-apply]")?.addEventListener("click", (e) => {
      e.stopPropagation();
      applyPriceSale(true);
    });
    this.shadowRoot.querySelector("[data-price-sale-disable]")?.addEventListener("click", (e) => {
      e.stopPropagation();
      applyPriceSale(false);
    });
    this.shadowRoot.querySelectorAll("[data-topology-device]").forEach((card) => {
      card.addEventListener("dragstart", (event) => {
        const address = card.dataset.topologyDevice;
        this._topologyDraggingAddress = address;
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", address);
        card.classList.add("is-dragging");
      });
      card.addEventListener("dragend", () => {
        this._topologyDraggingAddress = "";
        card.classList.remove("is-dragging");
        this.shadowRoot.querySelectorAll(".connection-group.is-drag-over").forEach((group) => group.classList.remove("is-drag-over"));
      });
    });
    this.shadowRoot.querySelectorAll("[data-topology-gateway]").forEach((group) => {
      group.addEventListener("dragover", (event) => {
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
        group.classList.add("is-drag-over");
      });
      group.addEventListener("dragleave", (event) => {
        if (!group.contains(event.relatedTarget)) group.classList.remove("is-drag-over");
      });
      group.addEventListener("drop", async (event) => {
        event.preventDefault();
        event.stopPropagation();
        const address = this._topologyDraggingAddress || event.dataTransfer.getData("text/plain");
        this._topologyDraggingAddress = "";
        group.classList.remove("is-drag-over");
        if (address) await this._saveDeviceGateway(address, group.dataset.topologyGateway);
      });
    });
    this.shadowRoot.querySelectorAll("[data-topology-lock]").forEach((button) => {
      button.addEventListener("click", async (event) => {
        event.preventDefault();
        event.stopPropagation();
        if (button.disabled) return;
        const locked = button.dataset.topologyLocked === "1";
        const gatewayId = button.dataset.topologyLockGateway || "";
        if (!locked && !gatewayId) return;
        await this._saveDeviceGateway(button.dataset.topologyLock, locked ? "" : gatewayId);
      });
    });
    this.shadowRoot.querySelectorAll("[data-meteoradar-country]").forEach((element) => {
      element.addEventListener("click", (event) => {
        event.stopPropagation();
        const country = element.dataset.meteoradarCountry || "cz";
        this._pushTemplateHistory?.();
        this._meteoradarCountry = country;
        if (!this._displayTemplateConfig) this._displayTemplateConfig = {};
        this._displayTemplateConfig.meteoradar_country = country;
        const address = element.dataset.deviceAddress || this._selectedDeviceAddress;
        const upperAddr = String(address || "").toUpperCase();
        if (upperAddr) {
          if (!this._deviceDrafts) this._deviceDrafts = {};
          const draft = this._deviceDrafts[upperAddr] || {};
          if (!draft.template_config) draft.template_config = {};
          draft.template_config.meteoradar_country = country;
          this._deviceDrafts[upperAddr] = draft;
        }
        this._scheduleDraftSave();
        this._render();
        this._paint();
      });
    });
    this.shadowRoot.querySelectorAll("[data-meteoradar-range]").forEach((element) => {
      element.addEventListener("click", (event) => {
        event.stopPropagation();
        const rangeKm = [50, 100, 200].includes(Number(element.dataset.meteoradarRange)) ? Number(element.dataset.meteoradarRange) : 100;
        this._pushTemplateHistory?.();
        if (!this._displayTemplateConfig) this._displayTemplateConfig = {};
        this._displayTemplateConfig.meteoradar_range_km = rangeKm;
        const upperAddr = String(element.dataset.deviceAddress || this._selectedDeviceAddress || "").toUpperCase();
        if (upperAddr) {
          if (!this._deviceDrafts) this._deviceDrafts = {};
          const draft = this._deviceDrafts[upperAddr] || {};
          if (!draft.template_config) draft.template_config = {};
          draft.template_config.meteoradar_range_km = rangeKm;
          this._deviceDrafts[upperAddr] = draft;
        }
        this._scheduleDraftSave();
        this._render();
        this._paint();
      });
    });
    this.shadowRoot.querySelectorAll("[data-meteoradar-flow-density]").forEach((element) => {
      element.addEventListener("click", (event) => {
        event.stopPropagation();
        const density = this._meteoradarFlowDensity({ meteoradar_flow_density: element.dataset.meteoradarFlowDensity });
        this._pushTemplateHistory?.();
        if (!this._displayTemplateConfig) this._displayTemplateConfig = {};
        this._displayTemplateConfig.meteoradar_flow_density = density;
        const upperAddr = String(element.dataset.deviceAddress || this._selectedDeviceAddress || "").toUpperCase();
        if (upperAddr) {
          if (!this._deviceDrafts) this._deviceDrafts = {};
          const draft = this._deviceDrafts[upperAddr] || {};
          if (!draft.template_config) draft.template_config = {};
          draft.template_config.meteoradar_flow_density = density;
          this._deviceDrafts[upperAddr] = draft;
        }
        this._scheduleDraftSave();
        this._render();
        this._paint();
      });
    });
    this.shadowRoot.querySelectorAll("[data-custom-image-template-upload]").forEach((button) => {
      button.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        this.shadowRoot.querySelector("#customImageTemplateFile")?.click();
      });
    });
    this.shadowRoot.querySelectorAll("[data-custom-image-template-default]").forEach((button) => {
      button.addEventListener("click", async (event) => {
        event.preventDefault();
        event.stopPropagation();
        button.disabled = true;
        try {
          await this._useBundledCustomImageTemplate(true);
          await this._saveDisplayTemplateDraft?.();
        } catch (error) {
          this._templateSendResult = { ok: false, message: this._message(error) };
          this._render();
        } finally {
          button.disabled = false;
        }
      });
    });
    this.shadowRoot.querySelector("#customImageTemplateFile")?.addEventListener("change", (event) => {
      const file = event.target.files?.[0];
      if (file) this._importCustomImageTemplate(file);
      event.target.value = "";
    });
    this.shadowRoot.querySelector("[data-custom-image-studio-upload]")?.addEventListener("click", () => {
      this.shadowRoot.querySelector("#customImageStudioFile")?.click();
    });
    this.shadowRoot.querySelector("#customImageStudioFile")?.addEventListener("change", async (event) => {
      for (const file of [...(event.target.files || [])]) await this._importCustomImageTemplate(file);
      event.target.value = "";
    });
    this.shadowRoot.querySelector("[data-custom-image-save]")?.addEventListener("click", async () => {
      try {
        await this._saveDisplayTemplateDraft();
        this._templateSaveResult = { ok: true, message: "Galerie a nastavení střídání byly uloženy pro tento displej." };
      } catch (err) {
        this._templateSaveResult = { ok: false, message: `Uložení galerie selhalo: ${this._message(err)}` };
      }
      this._render();
      this._paint();
    });
    this.shadowRoot.querySelector("[data-custom-image-download]")?.addEventListener("click", () => {
      const active = this._activeCustomImageAsset();
      const source = active ? this._paletteImageSrc(active) : this._customImageDataUrl;
      if (!source) return;
      const anchor = document.createElement("a");
      anchor.href = source;
      anchor.download = String(active?.name || this._customImageName || "dratek-eink.png").replace(/\.[^.]+$/, "") + "-eink.png";
      anchor.click();
    });
    this.shadowRoot.querySelector("[data-custom-image-gallery-focus]")?.addEventListener("click", () => {
      this.shadowRoot.querySelector("[data-custom-image-gallery]")?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    this.shadowRoot.querySelectorAll("[data-custom-image-select]").forEach((button) => button.addEventListener("click", async () => {
      const asset = (this._templateImageLibrary || []).find((item) => item.id === button.dataset.customImageSelect);
      if (!asset) return;
      this._customImageActiveId = asset.id;
      this._customImageSourceUrl = asset.source || asset.src;
      this._customImageVariants = structuredClone(asset.variants || {});
      this._customImageDataUrl = this._paletteImageSrc(asset);
      this._customImageName = asset.name || "Obrázek";
      this._render();
      this._paint();
      try {
        if (asset.fit_mode !== this._customImageFitMode && (asset.source || asset.src)) {
          await this._convertCustomImageTemplateSource(asset.source || asset.src, asset.name || "Obrázek");
        }
        await this._saveDisplayTemplateDraft?.();
      } catch (error) {
        this._templateSaveResult = { ok: false, message: `Přizpůsobení obrázku selhalo: ${this._message(error)}` };
        this._render();
      }
    }));
    this.shadowRoot.querySelectorAll("[data-custom-image-cycle]").forEach((input) => input.addEventListener("change", () => {
      const id = input.dataset.customImageCycle;
      const ids = new Set(this._customImageCycleIds || []);
      if (input.checked && ids.size < 12) ids.add(id);
      else ids.delete(id);
      this._customImageCycleIds = [...ids];
      if (this._customImageCycleIds.length < 2) this._customImageCycleEnabled = false;
      this._render();
      this._paint();
      this._saveDisplayTemplateDraft?.().catch((err) => this._reportDraftSaveFailure?.(err));
    }));
    this.shadowRoot.querySelector("[data-custom-image-cycle-enabled]")?.addEventListener("change", (event) => {
      this._customImageCycleEnabled = event.target.checked && (this._customImageCycleIds || []).length > 1;
      this._render();
      this._paint();
      this._saveDisplayTemplateDraft?.().catch((err) => this._reportDraftSaveFailure?.(err));
    });
    this.shadowRoot.querySelector("[data-custom-image-cycle-minutes]")?.addEventListener("change", (event) => {
      this._customImageCycleMinutes = Math.max(1, Math.min(1440, Number(event.target.value) || 10));
      this._render();
      this._paint();
      this._saveDisplayTemplateDraft?.().catch((err) => this._reportDraftSaveFailure?.(err));
    });
    this.shadowRoot.querySelector("[data-custom-image-fit-mode]")?.addEventListener("change", async (event) => {
      this._customImageFitMode = ["cover", "contain", "stretch"].includes(event.target.value)
        ? event.target.value
        : "cover";
      const activeId = this._customImageActiveId;
      const assets = [...(this._templateImageLibrary || [])];
      try {
        for (const asset of assets) {
          if (asset?.source || asset?.src) {
            await this._convertCustomImageTemplateSource(asset.source || asset.src, asset.name || "Obrázek");
          }
        }
        const active = (this._templateImageLibrary || []).find((asset) => asset.id === activeId)
          || this._activeCustomImageAsset();
        if (active) {
          this._customImageActiveId = active.id;
          this._customImageSourceUrl = active.source || active.src;
          this._customImageVariants = structuredClone(active.variants || {});
          this._customImageDataUrl = this._paletteImageSrc(active);
          this._customImageName = active.name || "Obrázek";
        }
        await this._saveDisplayTemplateDraft?.();
        this._templateSaveResult = { ok: true, message: "Všechny obrázky byly znovu přizpůsobeny rozměrům displeje." };
      } catch (error) {
        this._templateSaveResult = { ok: false, message: `Přizpůsobení obrázku selhalo: ${this._message(error)}` };
      }
      this._render();
      this._paint();
    });
    this.shadowRoot.querySelectorAll("[data-custom-image-remove]").forEach((button) => button.addEventListener("click", async () => {
      const id = button.dataset.customImageRemove;
      const address = String(this._selectedDeviceAddress || "").toUpperCase();
      button.disabled = true;
      try {
        if (address && this._hass) {
          await this._hass.callWS({
            type: "dratek_eink/device_drafts/delete_image",
            address,
            image_id: id,
          });
        }
        this._templateImageLibrary = (this._templateImageLibrary || []).filter((asset) => asset.id !== id);
        this._customImageCycleIds = (this._customImageCycleIds || []).filter((assetId) => assetId !== id);
        if (this._customImageActiveId === id) {
          const next = this._templateImageLibrary[0];
          this._customImageActiveId = next?.id || "";
          this._customImageSourceUrl = next?.source || "";
          this._customImageVariants = structuredClone(next?.variants || {});
          this._customImageDataUrl = next ? this._paletteImageSrc(next) : "";
          this._customImageName = next?.name || "";
        }
        if (this._customImageCycleIds.length < 2) this._customImageCycleEnabled = false;
        await this._saveDisplayTemplateDraft?.();
        this._templateSaveResult = { ok: true, message: "Obrázek i jeho uložená data byly trvale odstraněny." };
      } catch (error) {
        this._templateSaveResult = { ok: false, message: `Smazání obrázku selhalo: ${this._message(error)}` };
      }
      this._render();
      this._paint();
    }));
    const imageStage = this.shadowRoot.querySelector("[data-custom-image-stage]");
    if (imageStage) {
      const image = imageStage.querySelector("img");
      const applyStageTransform = () => {
        const zoom = Math.max(0.5, Math.min(16, Number(this._customImageStudioZoom || 1)));
        image?.style.setProperty("--image-zoom", String(zoom));
        image?.style.setProperty("--image-pan-x", `${this._customImageViewportPan?.x || 0}px`);
        image?.style.setProperty("--image-pan-y", `${this._customImageViewportPan?.y || 0}px`);
        imageStage.classList.toggle("is-pixel-zoom", zoom >= 2);
        const value = this.shadowRoot.querySelector("[data-image-stage-zoom-value]");
        if (value) value.textContent = `${Math.round(zoom * 100)} %`;
      };
      applyStageTransform();
      imageStage.addEventListener("wheel", (event) => {
        event.preventDefault();
        const current = Math.max(0.5, Math.min(16, Number(this._customImageStudioZoom || 1)));
        const factor = event.deltaY < 0 ? 1.22 : 1 / 1.22;
        this._customImageStudioZoom = Math.max(0.5, Math.min(16, Math.round(current * factor * 100) / 100));
        applyStageTransform();
      }, { passive: false });
      let stagePan = null;
      imageStage.addEventListener("pointerdown", (event) => {
        if (event.button !== 0) return;
        stagePan = { x: event.clientX, y: event.clientY, left: this._customImageViewportPan?.x || 0, top: this._customImageViewportPan?.y || 0 };
        imageStage.setPointerCapture?.(event.pointerId);
        imageStage.classList.add("is-panning");
      });
      imageStage.addEventListener("pointermove", (event) => {
        if (!stagePan) return;
        this._customImageViewportPan = { x: stagePan.left + event.clientX - stagePan.x, y: stagePan.top + event.clientY - stagePan.y };
        applyStageTransform();
      });
      const stopStagePan = () => { stagePan = null; imageStage.classList.remove("is-panning"); };
      imageStage.addEventListener("pointerup", stopStagePan);
      imageStage.addEventListener("pointercancel", stopStagePan);
    }
    [
      { id: "mrOptFlow", key: "meteoradar_show_flow" },
    ].forEach(({ id, key }) => {
      const input = this.shadowRoot.querySelector(`#${id}`);
      if (input) {
        input.addEventListener("change", () => {
          const checked = input.checked;
          this._pushTemplateHistory?.();
          if (!this._displayTemplateConfig) this._displayTemplateConfig = {};
          this._displayTemplateConfig[key] = checked;
          const address = input.dataset.deviceAddress || this._selectedDeviceAddress;
          const upperAddr = String(address || "").toUpperCase();
          if (upperAddr) {
            if (!this._deviceDrafts) this._deviceDrafts = {};
            const draft = this._deviceDrafts[upperAddr] || {};
            if (!draft.template_config) draft.template_config = {};
            draft.template_config[key] = checked;
            this._deviceDrafts[upperAddr] = draft;
          }
          this._scheduleDraftSave();
          this._render();
          this._paint();
        });
      }
    });
    this.shadowRoot.querySelectorAll("[data-view-scope]").forEach((button) => button.addEventListener("click", () => {
      const scope = button.dataset.viewScope;
      const mode = button.dataset.viewMode;
      if (scope === "devices") this._deviceViewMode = mode;
      else this._topologyViewMode = mode;
      this._saveUiPreference(`${scope === "devices" ? "device" : "topology"}-view-mode`, mode);
      this._render();
      this._paint();
    }));
    this.shadowRoot.querySelectorAll("[data-map-focus-device]").forEach((node) => node.addEventListener("click", () => {
      const address = node.dataset.mapFocusDevice;
      this._gatewayMapFocusAddress = this._gatewayMapFocusAddress === address ? "" : address;
      this._render();
      this._paint();
    }));
    this.shadowRoot.querySelector("[data-map-reset-view]")?.addEventListener("click", () => {
      this._gatewayMapView = { scale: 1, x: 0, y: 0 };
      this._render();
      this._paint();
    });
    this.shadowRoot.querySelector("[data-map-show-alternatives]")?.addEventListener("change", (event) => {
      this._gatewayMapShowAlternatives = event.target.checked === true;
      this._saveUiPreference("gateway-map-show-alternatives", this._gatewayMapShowAlternatives ? "1" : "0");
      this._render();
      this._paint();
    });
    // Stary uzel se vzdy zahodi spolu s .page - listenery zavesene na nem same
    // odejdou s nim, ale ty pripojene na window (kolo/tazeni presahujici svg)
    // je treba odpojit rucne, jinak by se pri kazdem _bind() hromadily.
    if (this._gwmapPanMove) window.removeEventListener("mousemove", this._gwmapPanMove);
    if (this._gwmapPanEnd) window.removeEventListener("mouseup", this._gwmapPanEnd);
    const gwmapSvg = this.shadowRoot.querySelector(".gwmap-svg");
    if (gwmapSvg) this._bindGatewayMapViewport(gwmapSvg);
  },
};
