import { navigationMixin } from "./panel/panel-navigation.mixin.js?v=virtual-1";
import { parityMixin } from "./panel/panel-parity.mixin.js?v=redesign-14";
import { gatewayWizardMixin } from "./panel/panel-gateway-wizard.mixin.js?v=redesign-21-pro2";
import { displayDetailMixin } from "./panel/panel-display-detail.mixin.js?v=virtual-1-tpl2-cp1-lk1";
import { sendingMixin } from "./panel/panel-sending.mixin.js?v=redesign-22";
import { wizardMixin } from "./panel/panel-wizard.mixin.js?v=redesign-11";
import { brandLogoMixin } from "./panel/panel-brand-logo.mixin.js?v=base-lk1";
import { overviewMixin } from "./panel/panel-overview.mixin.js?v=virtual-1-bz1-lk1";
import { storageMixin } from "./panel/panel-storage.mixin.js?v=virtual-1";
import { queueMixin } from "./panel/panel-queue.mixin.js?v=waiting-for-display-1-lk1";
import { automationsMixin } from "./panel/panel-automations.mixin.js?v=redesign-22-lk1";
import { mapMixin } from "./panel/panel-map.mixin.js?v=redesign-22";
import { gatewayMixin } from "./panel/panel-gateway.mixin.js?v=redesign-22-wd2-pro2";
import { devicesMixin } from "./panel/panel-devices.mixin.js?v=redesign-22-tpl2-cp1-bz1-mr1-w1-lk1-pv1-g1-tw1";
import { projectsMixin } from "./panel/panel-projects.mixin.js?v=per-display-isolation-1-tpl2";
import { canvasInteractionMixin } from "./panel/panel-canvas-interaction.mixin.js";
import { historyMixin } from "./panel/panel-history.mixin.js?v=template-history-3";
import { templatesMixin } from "./panel/panel-templates.mixin.js?v=radar-direct-dither-1";
import { variablesMixin } from "./panel/panel-variables.mixin.js?v=readable-chart-type-2";
import { previewMixin } from "./panel/panel-preview.mixin.js?v=device-preview-quality-1-cp1";
import { renderUiMixin } from "./panel/panel-render-ui.mixin.js?v=redesign-22-cp1-bz1-lk1-wd2-pro2";
import { i18nMixin } from "./panel/panel-i18n.mixin.js?v=redesign-13";
import { inspectorMixin } from "./panel/panel-inspector.mixin.js?v=redesign-21-cp1-mr1-lk1-pv1-wd1-pro2";
import { drawBasicMixin } from "./panel/panel-draw-basic.mixin.js?v=templates-4c-1";
import { templateSvgMixin } from "./panel/panel-template-svg.mixin.js?v=radar-cache-per-display-1-tpl2-mr1-tw1";
import { widgetsMixin } from "./panel/panel-widgets.mixin.js?v=w3-pv1-tw1";
import { editorVariantsMixin } from "./panel/panel-editor-variants.mixin.js?v=var-1";
import { editorWidgetsMixin } from "./panel/panel-editor-widgets.mixin.js?v=w3";
import { editorWidgetsPickerMixin } from "./panel/panel-editor-widgets-picker.mixin.js?v=w4";
import { templateV2Mixin } from "./panel/panel-template-v2.mixin.js?v=v2-1-tpl2-cp1";
import { templateBlocksMixin } from "./panel/panel-template-blocks.mixin.js?v=template-blocks-2-w3";
import { templateComponentsMixin } from "./panel/panel-template-components.mixin.js?v=component-parts-2-w3";
import { editorV3Mixin } from "./panel/panel-editor-v3.mixin.js?v=e3-3";
import { editorV3CanvasMixin } from "./panel/panel-editor-v3-canvas.mixin.js?v=e3-2";
import { editorV3PropsMixin } from "./panel/panel-editor-v3-props.mixin.js?v=e3-2";
import { editorV3ViewsMixin } from "./panel/panel-editor-v3-views.mixin.js?v=e3-3";
import { editorV3MultiMixin } from "./panel/panel-editor-v3-multi.mixin.js?v=e3-3";
import { virtualMixin } from "./panel/panel-virtual.mixin.js?v=virtual-1";
import { templateSettingsMixin } from "./panel/panel-template-settings.mixin.js?v=tset-1-mr1-pv1";
import { weatherBuiltinMixin } from "./panel/panel-weather-builtin.mixin.js?v=pv1";
import { displayLockMixin } from "./panel/panel-display-lock.mixin.js?v=lock-1";
import { dratekSendMixin } from "./panel/panel-dratek-send.mixin.js?v=lock-1";
import { devToolsMixin } from "./panel/panel-devtools.mixin.js?v=devtools-1";
import { galleryMixin } from "./panel/panel-gallery.mixin.js?v=gal-1-lk1";

import { DRATEK_EINK_VERSION, CURRENT_GATEWAY_FIRMWARES } from "./panel/panel-constants.js?v=1.1.1-beta.1";

class DratekEinkPanel extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._loading = false;
    this._scanInProgress = false;
    this._deviceCacheLoadedAt = 0;
    this._result = this._loadCachedScanResult();
    this._error = "";
    this._sendResult = null;
    this._selectedDeviceAddress = "";
    this._displaySettingsView = "templates";
    this._displayTemplateSearchQuery = "";
    this._selectedDisplayTemplateId = "";
    this._selectedDisplayTemplateSecondaryId = "";
    this._displayTemplateOrientation = "portrait";
    this._displayTemplateLargeLayout = "single";
    this._displayTemplateBindings = {};
    this._displayTemplateConfig = {};
    this._templateEditorElements = [];
    this._templateEditorStates = {};
    this._userDisplayTemplates = [];
    this._selectedTemplateEditorElementId = "";
    this._templateElementPaletteCategory = "";
    this._templateImageLibrary = [];
    this._customImageDataUrl = "";
    this._customImageSourceUrl = "";
    this._customImageVariants = {};
    this._customImageRendererVersion = "";
    this._customImageName = "";
    this._customImageActiveId = "";
    this._customImageCycleIds = [];
    this._customImageCycleEnabled = false;
    this._customImageCycleMinutes = 10;
    this._customImageFitMode = "cover";
    this._customImagePreviewNow = Date.now();
    this._customImageCyclePreviewTimer = null;
    this._customImageStudioZoom = 1;
    this._customImageViewportPan = { x: 0, y: 0 };
    this._templateOverlayDrag = null;
    this._templateUndoStack = [];
    this._templateRedoStack = [];
    this._templateHistoryLimit = 60;
    this._templatePropertyHistoryKey = "";
    this._templateElementAdjustments = {};
    this._selectedTemplatePart = "";
    this._templatePartDrag = null;
    this._templateSaveResult = null;
    this._templateEditMenuId = "";
    this._confirmDeleteTemplateId = "";
    this._confirmDeleteWhere = "";
    this._selectedTemplateCanvasSlot = "";
    this._templateCanvasPlacements = {
      primary: { x: 9, y: 9 },
      secondary: { x: 9, y: 9 },
    };
    this._displayTemplateFormats = {
      primary: "narrow",
      secondary: "narrow",
    };
    this._displayTemplateSizes = {
      primary: "large",
      secondary: "small",
    };
    this._displayTemplatePreviewZoom = 1;
    this._displayTemplateViewportPan = { x: 0, y: 0 };
    this._templateDesignerViewport = "wide";
    this._templateCanvasDrag = null;
    this._displayTemplateAssignments = {};
    this._pendingDisplayTemplateConflict = null;
    this._templateSending = false;
    this._templateSendResult = null;
    this._editingDeviceAddress = "";
    this._deviceNameDraft = "";
    this._objects = [];
    this._deviceDrafts = this._loadCachedDeviceDrafts();
    this._selectedIds = [];
    this._nextId = 1;
    this._backgroundColor = "white";
    this._snap = true;
    // Legacy layered objects keep their embedded customLayers data so existing
    // display drafts remain renderable after removal of the HA element designer.
    this._selectedProjectId = "";
    this._projectName = "Novy navrh";
    this._invertColors = false;
    this._variables = {};
    this._orientation = "landscape";
    this._displayTransform = "rotate_cw";
    this._refreshIntervalSeconds = 600;
    this._activeTab = "devices";
    this._language = this._loadUiPreference("language", "cs") === "en" ? "en" : "cs";
    this._deviceViewMode = this._loadUiPreference("device-view-mode", "auto");
    this._deviceSearchQuery = "";
    this._studioFilter = this._loadUiPreference("studio-device-filter", "all");
    this._studioSort = this._loadUiPreference("studio-device-sort", "attention");
    this._topologyViewMode = this._loadUiPreference("topology-view-mode", "auto");
    // Off by default: drawing every gateway that merely hears a display buried
    // the one line that matters under a mesh of grey alternatives.
    this._gatewayMapShowAlternatives = this._loadUiPreference("gateway-map-show-alternatives", "0") === "1";
    this._gatewayMapFocusAddress = "";
    this._gatewayMapView = { scale: 1, x: 0, y: 0 };
    this._queue = { jobs: [], queued: 0, writing: 0, succeeded: 0, failed: 0 };
    this._queuePollTimer = null;
    this._automations = [];
    this._automationsLoading = false;
    this._automationsError = "";
    this._automationsResult = "";
    this._automationBusyAddress = "";
    this._deviceStatusPollTimer = null;
    this._gateways = [];
    this._gatewayResult = null;
    this._gatewayBusy = false;
    this._gatewayStatusPollTimer = null;
    this._gatewayDiscovery = [];
    this._gatewaySubtab = "manage";
    this._editingGatewayId = "";
    this._gatewayNameDraft = "";
    this._selectedGatewayId = "";
    this._serialPorts = [];
    this._serialPortsLoaded = false;
    this._gatewayForm = { name: "DRATEK eInk gateway", host: "dratek-eink-gateway.local" };
    this._flashForm = { port: "", ssid: "", password: "", hostname: this._defaultGatewayName(), chip: "esp32s3" };
    this._flashResult = null;
    this._flashJobId = "";
    this._flashPollTimer = null;
    this._otaResult = null;
    this._otaJobId = "";
    this._otaPollTimer = null;
    this._serialResult = null;
    this._draftSaveTimer = null;
    this._draftSavePromise = Promise.resolve();
    this._draftSaveRevision = 0;
    this._draftSavedRevision = 0;
    this._userTemplateSavePromise = Promise.resolve();
    this._loadingDraft = false;
    this._loadedDraftAddress = "";
    this._restoringDraft = false;
    this._undoStack = [];
    this._historyLimit = 60;
    this._propertyEditTimer = null;
    this._designerFontReady = false;
    this._designerFontLoading = null;
    this._devicePreviewImages = new Map();
    this._devicePreviewRequests = new Map();
    this._pendingDeepLinkAddress = "";
  }

  // The Lovelace overview card links to one display as /dratek-eink?device=AA:BB.
  // The address is consumed once and stripped from the URL, so a later reload
  // of the panel does not keep dragging the user back onto that display.
  _captureDeepLinkAddress() {
    let address = "";
    try {
      const params = new URLSearchParams(window.location.search);
      address = params.get("device") || "";
      if (address) {
        params.delete("device");
        const query = params.toString();
        window.history.replaceState(null, "", `${window.location.pathname}${query ? `?${query}` : ""}`);
      }
    } catch (_err) {
      address = "";
    }
    if (address) this._pendingDeepLinkAddress = address;
    return address;
  }

  // The pending address is re-read after every await, and the whole thing
  // loops, because the user can click a second display in the overview card
  // while this is still waiting on the scan for the first one.
  //
  // Reading the address once into a local and clearing the slot when that run
  // finished is what made the panel open the display the user had already
  // navigated away from: the second click stored its address, found this
  // already in progress and returned, and then the first run's own
  // `_pendingDeepLinkAddress = ""` threw that second address away before
  // opening the first display. Every later click behaved the same way, because
  // the panel was by then holding a display the URL no longer named.
  async _applyPendingDeepLink() {
    if (!this._hass || this._deepLinkInProgress) return;
    this._deepLinkInProgress = true;
    try {
      while (this._pendingDeepLinkAddress) {
        const address = this._pendingDeepLinkAddress;
        const matches = (item) => String(item?.address || "").toUpperCase() === String(address).toUpperCase();
        // The cached scan result can predate the display the card was showing,
        // so one scan is given a chance before the link is dropped.
        if (!(this._result?.devices || []).some(matches)) await this._scan({ background: true });
        // Superseded while the scan ran - start again on the newer address
        // rather than clearing it below and opening the older one.
        if (this._pendingDeepLinkAddress !== address) continue;
        this._pendingDeepLinkAddress = "";
        const device = (this._result?.devices || []).find(matches);
        if (device) await this._openDisplaySettings(device.address);
      }
    } finally {
      this._deepLinkInProgress = false;
    }
  }

  _openCustomImageStudioView(choice = "images") {
    if (choice === "download") {
      const active = this._activeCustomImageAsset?.();
      const source = active ? this._paletteImageSrc?.(active) : this._customImageDataUrl;
      if (!source) return;
      const anchor = document.createElement("a");
      anchor.href = source;
      anchor.download = String(active?.name || this._customImageName || "dratek-eink.png").replace(/\.[^.]+$/, "") + "-eink.png";
      anchor.click();
      if (this._templateEditMenuId) this._setTemplateEditMenu("", false);
      return;
    }
    if (!this._customImageDataUrl) {
      this._useBundledCustomImageTemplate?.().catch((error) => {
        this._templateSendResult = { ok: false, message: this._message?.(error) || String(error) };
        this._render();
      });
    }
    this._selectedDisplayTemplateId = "custom_image";
    this._selectedDisplayTemplateSecondaryId = "";
    this._selectedTemplateCanvasSlot = "primary";
    this._displayTemplateLargeLayout = "single";
    this._templateEditMenuId = "";
    this._pendingDisplayTemplateConflict = null;
    this._displaySettingsView = "designer";
    this._render();
    this._paint();
    this.shadowRoot.querySelector(".page")?.scrollIntoView({ block: "start" });
    if (choice === "gallery") {
      requestAnimationFrame(() => this.shadowRoot.querySelector("[data-custom-image-gallery]")?.scrollIntoView({ behavior: "smooth", block: "start" }));
    }
  }

  connectedCallback() {
    this._watchSystemTheme?.();
    // Keyboard shortcuts must also work after a pointer click on the canvas.
    // Such a click does not necessarily focus the custom element, so a listener
    // attached only to `this` never sees Delete/Backspace in that common case.
    if (!this._designerGlobalKeyHandler) {
      this._designerGlobalKeyHandler = (event) => this._onKeyDown?.(event);
      window.addEventListener("keydown", this._designerGlobalKeyHandler, true);
    }
    // The template catalog is replaced wholesale on every render. Keep the
    // custom-image card controls on the stable shadow root so they cannot lose
    // their click handler while a lazy preview or an image import is repainting
    // the catalog underneath the pointer.
    if (!this._customImageCardClickHandler) {
      this._customImageCardClickHandler = (event) => {
        const back = event.composedPath().find((node) => node?.hasAttribute?.("data-template-editor-back"));
        if (back && this._selectedDisplayTemplateId === "custom_image") {
          event.preventDefault();
          event.stopImmediatePropagation();
          this._templateEditMenuId = "";
          this._displaySettingsView = "templates";
          this._render();
          this._paint();
          this.shadowRoot.querySelector('[data-display-template-drag="custom_image"]')?.scrollIntoView({ block: "center" });
          return;
        }
        const menu = event.composedPath().find((node) => node?.dataset?.displayTemplateEditMenu === "custom_image");
        if (menu) {
          event.preventDefault();
          event.stopImmediatePropagation();
          this._setTemplateEditMenu(this._templateEditMenuId === "custom_image" ? "" : "custom_image", event.detail === 0);
          return;
        }
        const choice = event.composedPath().find((node) => node?.dataset?.displayTemplateId === "custom_image" && node?.dataset?.displayTemplateEditChoice);
        const configure = event.composedPath().find((node) => node?.dataset?.displayTemplateConfigure === "custom_image");
        if (!choice && !configure) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        const picked = choice?.dataset?.displayTemplateEditChoice || "images";
        if (picked !== "download") this._templateEditMenuId = "";
        this._openCustomImageStudioView(picked);
      };
      this.shadowRoot.addEventListener("click", this._customImageCardClickHandler, true);
    }
    // Home Assistant keeps this element alive across navigation, so a second
    // click on a display in the overview card arrives as location-changed
    // rather than as a fresh connectedCallback.
    if (!this._deepLinkLocationHandler) {
      this._deepLinkLocationHandler = () => {
        if (this._captureDeepLinkAddress()) this._applyPendingDeepLink();
      };
      window.addEventListener("location-changed", this._deepLinkLocationHandler);
    }
    this._captureDeepLinkAddress();
    // disconnectedCallback removed the window listeners (gallery keys, editor keys, scroll lock). _render() skips
    // _bind() when the markup is unchanged, so without this the kept DOM would come back without them.
    this._lastRenderKey = "";
    this._render();
    this._paint();
    this._lastRenderedDeviceSignature = this._deviceStatusSignature?.(this._result) || "";
    this._startCountdownTicker?.();
    this._scheduleDeviceStatusPoll(1000);
    this._scheduleGatewayStatusPoll?.(1500);
    if (!this._automations) this._loadAutomations?.(false);
    if (this._hass) this._applyPendingDeepLink();
  }

  disconnectedCallback() {
    this._unwatchSystemTheme?.();
    if (this._galKeyHandler) {
      window.removeEventListener("keydown", this._galKeyHandler);
      window.removeEventListener("resize", this._galResizeHandler);
      this._galKeyHandler = null;
      this._galResizeHandler = null;
      this._galKeysBound = false;
    }
    if (this._onWindowResize) {
      window.removeEventListener("resize", this._onWindowResize);
      this._onWindowResize = null;
      this._stickyOffsetBound = false;
    }
    if (this._esKeyHandler) {
      window.removeEventListener("keydown", this._esKeyHandler, true);
      this._esKeyHandler = null;
    }
    if (this._designerGlobalKeyHandler) {
      window.removeEventListener("keydown", this._designerGlobalKeyHandler, true);
      this._designerGlobalKeyHandler = null;
    }
    if (this._customImageCardClickHandler) {
      this.shadowRoot.removeEventListener("click", this._customImageCardClickHandler, true);
      this._customImageCardClickHandler = null;
    }
    if (this._deepLinkLocationHandler) {
      window.removeEventListener("location-changed", this._deepLinkLocationHandler);
      this._deepLinkLocationHandler = null;
    }
    if (this._stickyHeaderObserver) {
      this._stickyHeaderObserver.disconnect();
      this._stickyHeaderObserver = null;
      this._observedStickyHeader = null;
    }
    this._stopCountdownTicker?.();
    this._toggleModalScrollLock?.(false);
    window.clearTimeout(this._propertyEditTimer);
    window.clearTimeout(this._templateEntityHistorySaveTimer);
    window.clearTimeout(this._flashPollTimer);
    window.clearTimeout(this._otaPollTimer);
    window.clearTimeout(this._queuePollTimer);
    window.clearTimeout(this._deviceStatusPollTimer);
    window.clearTimeout(this._gatewayStatusPollTimer);
    window.clearTimeout(this._customImageCyclePreviewTimer);
    // Okenní posluchače a časovače editoru a dialogu odeslání nesmí přežít odchod z panelu.
    this._e3Teardown?.();
    if (this._sendDialogKeyHandler) { window.removeEventListener("keydown", this._sendDialogKeyHandler); this._sendDialogKeyHandler = null; }
    if (this._dkWindowKey) { window.removeEventListener("keydown", this._dkWindowKey, true); this._dkWindowKey = null; }
    for (const name of ["_sendDialogTimer", "_scanStatusTimer", "_wizardTimer", "_virtualNoteTimer", "_advancedNoteTimer", "_templateSendResultTimer", "_draftPrefetchTimer"]) {
      window.clearTimeout(this[name]);
      this[name] = null;
    }
    try { this._hostObserver?.disconnect(); } catch (_e) { /* ignore */ }
    this._hostObserver = null;
    try { this._templateCatalogPreviewObserver?.disconnect(); } catch (_e) { /* ignore */ }
    this._templateCatalogPreviewObserver = null;
    if (this._gwmapPanMove) window.removeEventListener("mousemove", this._gwmapPanMove);
    if (this._gwmapPanEnd) window.removeEventListener("mouseup", this._gwmapPanEnd);
    // A draft save is debounced by 700 ms. Leaving the panel inside that window
    // used to drop the edit silently, so flush it instead of clearing it.
    if (this._draftSaveTimer) {
      window.clearTimeout(this._draftSaveTimer);
      this._draftSaveTimer = null;
      this._saveCurrentDeviceDraft();
    }
  }


  // Home Assistant sets this when its sidebar is hidden (phones, narrow windows): a custom
  // panel then has to offer the button that opens it.
  set narrow(value) {
    const narrow = Boolean(value);
    if (this._haNarrow === narrow) return;
    this._haNarrow = narrow;
    if (this.shadowRoot?.querySelector(".page")) { this._render?.(); this._paint?.(); }
  }

  get narrow() {
    return Boolean(this._haNarrow);
  }

  set hass(hass) {
    const templateLiveDataChanged = this._templateLiveDataChanged?.(this._hass, hass) || false;
    this._hass = hass;
    // Mirror Home Assistant's own light/dark choice onto the host so the
    // stylesheet can key off it. A media query alone is not enough: Home
    // Assistant's theme is chosen in its own settings and can be dark while the
    // operating system is light, or the other way round. Written as "true"/
    // "false" rather than toggled, so the prefers-color-scheme fallback (which
    // the standalone test harness relies on, having no hass to ask) can tell
    // "Home Assistant says light" apart from "nobody has said anything yet".
    // The user's own light/dark choice (top-bar button, Pokročilé > Vzhled a jazyk) wins
    // over Home Assistant's; in automatic mode HA's state (or prefers-color-scheme) rules.
    this._watchSystemTheme?.();
    if (this._applyThemePreference() && this._rendered) this._syncThemeToggle?.();
    if (!this._rendered) {
      this._rendered = true;
      this._render();
      this._paint();
      this._lastRenderedDeviceSignature = this._deviceStatusSignature?.(this._result) || "";
      this._loadQueue(false);
      this._loadAutomations?.(false);
      this._loadDisplayLocks?.();
      this._scheduleDeviceStatusPoll(1000);
      this._scheduleGatewayStatusPoll?.(1500);
      this._loadUserDisplayTemplates?.();
      if (this._result?.devices?.length) {
        this._loadDevicePreviewDrafts(this._result.devices).then(() => {
          this._render();
          this._paint();
        });
      }
      this._applyPendingDeepLink();
    } else if (this._refreshTemplateEntityElements?.() || templateLiveDataChanged) {
      if (this._backgroundUiCanRender?.() !== false) {
        this._render();
        this._paint();
      } else {
        // Model values are already updated. Keep the current dialog, menu or
        // focused field alive and repaint only the stable canvas underneath.
        this._pendingLiveDataBackgroundRender = true;
        this._paint();
      }
    } else if (this._pendingLiveDataBackgroundRender && this._backgroundUiCanRender?.() !== false) {
      this._pendingLiveDataBackgroundRender = false;
      this._render();
      this._paint();
    }
  }

}

Object.assign(
  DratekEinkPanel.prototype,
  storageMixin,
  queueMixin,
  automationsMixin,
  gatewayMixin,
  mapMixin,
  devicesMixin,
  projectsMixin,
  canvasInteractionMixin,
  historyMixin,
  templatesMixin,
  variablesMixin,
  previewMixin,
  i18nMixin,
  renderUiMixin,
  inspectorMixin,
  drawBasicMixin,
  templateSvgMixin,
  widgetsMixin,
  editorVariantsMixin,
  editorWidgetsMixin,
  editorWidgetsPickerMixin,
  templateV2Mixin,
  templateBlocksMixin,
  templateComponentsMixin,
  brandLogoMixin,
  overviewMixin,
  navigationMixin,
  displayDetailMixin,
  sendingMixin,
  wizardMixin,
  parityMixin,
  gatewayWizardMixin,
  editorV3Mixin,
  editorV3CanvasMixin,
  editorV3PropsMixin,
  editorV3ViewsMixin,
  editorV3MultiMixin,
  virtualMixin,
  templateSettingsMixin,
  weatherBuiltinMixin,
  galleryMixin,
  displayLockMixin,
  dratekSendMixin,
  devToolsMixin
);

if (!customElements.get("dratek-eink-panel")) {
  customElements.define("dratek-eink-panel", DratekEinkPanel);
}
