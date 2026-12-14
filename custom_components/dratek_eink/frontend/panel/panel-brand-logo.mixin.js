// The one-click showroom reset behind the "Logo Drátek" catalog tile.
//
// Every other template in the catalog is assigned to the display that is
// currently open. This one is not a template anyone arranges: clicking its tile
// puts every known display into the same clean state - automatic update
// cancelled, pending queue jobs cancelled, the shop's logo printed across the
// whole panel - so a shelf of displays can be reset between customers in one
// action instead of one display at a time.
//
// Deliberately its own mixin rather than a branch inside panel-devices so the
// broadcast flow stays separate from ordinary per-display template editing.

import { DISPLAY_TEMPLATES_BY_ID } from "./templates/index.js?v=thermostat-live-dial-1";
import { renderBrandArt, resolveBrandVariant } from "./panel-brand-art.js?v=brand-art-1";

export const BRAND_LOGO_TEMPLATE_ID = "dratek_logo";
// How many times a display in this broadcast may be put back at the end of the
// queue after a failed write. Must not exceed MAX_RETRY_BUDGET in
// ws_sending.py, which clamps it anyway.
export const BRAND_LOGO_RETRY_BUDGET = 3;
// Which variant each display was last sent, remembered in this browser only.
const BRAND_LOGO_VARIANT_STORAGE_KEY = "dratek-eink-brand-variants";

// The lockup is dithered at every panel size. There used to be a height below
// which it was not: the module's screen printed as plain white inside its black
// outline, so the small tags showed an empty frame where the large ones showed
// the shading, and the same logo did not look like the same logo across a shelf.
//
// That switch was the wrong answer to a real problem. The small tags did print
// the screen as a coarse mesh - but because they were dithered with a 4x4 cell,
// not because they were dithered at all. The module's grey is RGB 210,210,208,
// a light tone that wants roughly one pixel in six: a 4x4 cell can only place
// that as one dot per sixteen on a hard four-pixel pitch, which is a visible
// grid, while the 8x8 cell spreads about eleven dots through sixty-four and
// reads as a tint at any size. So the cell went, not the tone.

export const brandLogoMixin = {

  // --------------------------------------------------------- the artwork ---

  // The lockup is the integration's own icon, dithered, not a redrawing of it.
  //
  // It started as native SVG - type and rectangles that approximated the mark -
  // and an approximation of a logo is the one thing a logo may not be. The
  // logo-specific ordered pass below keeps the real shapes but does not spread
  // a coloured pixel's quantization error into the neutral module beside it.
  //
  // Two source files because the artwork has two lockups: the square one reads
  // on a tall or roomy panel, the wide one on a small landscape tag where the
  // square lockup's wordmark would shrink to a smudge.
  _brandLogoAsset(stacked) {
    return this._frontendAssetUrl(stacked ? "dratek-eink-logo.png" : "dratek-eink-header.png");
  },

  // A small tag prints the wordmark alone - no picture of an eInk module.
  //
  // Both shipped lockups pair the DRÁTEK.CZ wordmark with a drawing of the
  // product, right for a header on a screen and wrong on the product: the tag
  // in the customer's hand ends up showing a picture of a tag. The wide file is
  // the one a small landscape panel gets, and its two halves sit side by side,
  // so the wordmark is recoverable by cropping the artwork rather than by
  // redrawing it - which is still the rule this whole block is built on.
  //
  // The box is the wordmark's own ink in the shipped 1700x500 header, padded by
  // the 26px optical margin the artwork already carries down its left edge, so
  // the type is not flush against the edge of a full-bleed panel. Returns null
  // for the square lockup: it stacks the module *under* the wordmark, where no
  // rectangle separates the two, and a tall panel has the room to carry both.
  _brandLogoWordmarkCrop(sourceWidth, sourceHeight) {
    if (sourceWidth === sourceHeight) return null;
    const box = { x: 0, y: 70, right: 979, bottom: 348 };
    const right = Math.min(sourceWidth, box.right);
    const bottom = Math.min(sourceHeight, box.bottom);
    const y = Math.min(box.y, bottom);
    // A source that is not the artwork this box was measured in would be
    // cropped to nonsense; drawn whole instead, exactly as before.
    if (right <= box.x || bottom <= y) return null;
    return { x: box.x, y, width: right - box.x, height: bottom - y };
  },

  // --------------------------------------------------- palette and variant ---

  // The palette the logo is drawn in for the render in progress: a colour
  // preview wins, a black-and-white panel is black and white (the general
  // _displayPaletteKey files it under "bwr"), everything else follows the panel.
  _brandLogoPaletteFor(device = this._device?.()) {
    const preview = this._activePreviewPalette?.();
    if (preview) return preview;
    if (String(device?.palette || "") === "bw") return "bw";
    return this._displayPaletteKey?.(device) || "bwr";
  },

  // The same question asked from outside any render (dialog, send geometry):
  // a synchronous null-preview scope keeps another card's preview palette out.
  _brandLogoDevicePalette(device) {
    const scope = this._pushRenderingDevice?.(device?.address, null);
    try {
      return this._brandLogoPaletteFor(device);
    } finally {
      if (scope) this._popRenderingDevice(scope);
    }
  },

  _brandLogoStoredVariants() {
    if (!this._brandLogoVariants) {
      try {
        const stored = JSON.parse(window.localStorage.getItem(BRAND_LOGO_VARIANT_STORAGE_KEY) || "{}");
        this._brandLogoVariants = stored && typeof stored === "object" ? stored : {};
      } catch (_error) {
        this._brandLogoVariants = {};
      }
    }
    return this._brandLogoVariants;
  },

  // The variant last sent to this display ("color" when none was).
  _brandLogoStoredVariant(device) {
    return this._brandLogoStoredVariants()[String(device?.address || "").toUpperCase()] || "color";
  },

  _brandLogoStoreVariant(address, variant) {
    const key = String(address || "").toUpperCase();
    if (!key) return;
    const all = this._brandLogoStoredVariants();
    if (variant && variant !== "color") all[key] = variant; else delete all[key];
    try {
      window.localStorage.setItem(BRAND_LOGO_VARIANT_STORAGE_KEY, JSON.stringify(all));
    } catch (_error) { /* Browser storage can be disabled. */ }
  },

  // ----------------------------------------------------------- the bitmap ---

  // Everything that decides the pixels, and nothing else: preview, gallery tile
  // and send ask with the same spec and therefore get the same image.
  _brandLogoSpec(stacked, width, height, palette, variant) {
    const w = Math.max(1, Math.round(width));
    const h = Math.max(1, Math.round(height));
    const resolved = resolveBrandVariant(palette, variant);
    const source = this._brandLogoAsset(stacked);
    return { source, w, h, palette, variant: resolved, cacheKey: `${source}:${w}x${h}:${palette}:${resolved}:brand-1` };
  },

  _brandLogoSpecForSize(width, height, palette, variant) {
    // The template itself decides which lockup a panel of this size gets.
    const stacked = !!DISPLAY_TEMPLATES_BY_ID[BRAND_LOGO_TEMPLATE_ID]?.design({ width, height })?.[0]?.brandLogo?.stacked;
    return this._brandLogoSpec(stacked, width, height, palette, variant);
  },

  _brandLogoBitmap(spec) {
    const cached = this._brandLogoDitherCache?.get(spec.cacheKey);
    if (cached) return Promise.resolve(cached);
    this._brandLogoDitherPending ||= new Map();
    let pending = this._brandLogoDitherPending.get(spec.cacheKey);
    if (!pending) {
      // The three-colour colour variant stays on the original pass, pixel for pixel.
      const render = spec.palette === "bwr" && spec.variant === "color"
        ? this._renderBrandLogoBitmapAtSize(spec.source, spec.w, spec.h)
        : this._renderBrandLogoVariantBitmap(spec);
      pending = render
        .then((dataUrl) => {
          this._rememberBrandLogoDither(spec.cacheKey, dataUrl);
          return dataUrl;
        })
        .finally(() => this._brandLogoDitherPending.delete(spec.cacheKey));
      this._brandLogoDitherPending.set(spec.cacheKey, pending);
    }
    return pending;
  },

  _brandLogoSourcePixels(source) {
    this._brandLogoSources ||= new Map();
    if (!this._brandLogoSources.has(source)) {
      const loading = new Promise((resolve, reject) => {
        const image = new Image();
        image.onload = () => {
          const canvas = document.createElement("canvas");
          canvas.width = image.naturalWidth || image.width;
          canvas.height = image.naturalHeight || image.height;
          const context = canvas.getContext("2d", { willReadFrequently: true });
          context.drawImage(image, 0, 0);
          resolve(context.getImageData(0, 0, canvas.width, canvas.height));
        };
        image.onerror = () => reject(new Error("Obrázek se nepodařilo načíst."));
        image.src = source;
      });
      // A failed load must be retried next time, not remembered.
      loading.catch(() => this._brandLogoSources.delete(source));
      this._brandLogoSources.set(source, loading);
    }
    return this._brandLogoSources.get(source);
  },

  async _renderBrandLogoVariantBitmap(spec) {
    const source = await this._brandLogoSourcePixels(spec.source);
    const pixels = renderBrandArt({
      source,
      crop: this._brandLogoWordmarkCrop(source.width, source.height),
      width: spec.w,
      height: spec.h,
      palette: spec.palette,
      variant: spec.variant,
      moduleRect: (width, height) => this._brandLogoModuleRect(width, height, source.width, source.height),
    });
    const canvas = document.createElement("canvas");
    canvas.width = spec.w;
    canvas.height = spec.h;
    canvas.getContext("2d").putImageData(new ImageData(pixels, spec.w, spec.h), 0, 0);
    return canvas.toDataURL("image/png");
  },

  // One cell for every panel. 8x8 is the smallest matrix that can place a light
  // tone as something other than a regular grid, which is the whole reason the
  // small tags looked wrong under the 4x4 cell they used to get.
  _brandLogoBayerMatrix() {
    return [
      [0, 32, 8, 40, 2, 34, 10, 42], [48, 16, 56, 24, 50, 18, 58, 26],
      [12, 44, 4, 36, 14, 46, 6, 38], [60, 28, 52, 20, 62, 30, 54, 22],
      [3, 35, 11, 43, 1, 33, 9, 41], [51, 19, 59, 27, 49, 17, 57, 25],
      [15, 47, 7, 39, 13, 45, 5, 37], [63, 31, 55, 23, 61, 29, 53, 21],
    ];
  },

  _brandLogoPrepareSource(image, crop = null) {
    const canvas = document.createElement("canvas");
    canvas.width = crop ? crop.width : (image.naturalWidth || image.width);
    canvas.height = crop ? crop.height : (image.naturalHeight || image.height);
    const context = canvas.getContext("2d", { willReadFrequently: true });
    // Shifted rather than clipped: the region outside the crop lands off the
    // canvas, so what remains is exactly the box and nothing is resampled.
    context.drawImage(image, crop ? -crop.x : 0, crop ? -crop.y : 0);
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
    for (let offset = 0; offset < pixels.data.length; offset += 4) {
      const r = pixels.data[offset];
      const g = pixels.data[offset + 1];
      const b = pixels.data[offset + 2];
      if (!pixels.data[offset + 3]) continue;
      // Turquoise DRATEK and +/- become black. Orange (accent and .CZ) stays
      // untouched and is mixed from the display's physical colour inks later.
      if (g > r + 35 && b > r + 35) {
        pixels.data[offset] = 0;
        pixels.data[offset + 1] = 0;
        pixels.data[offset + 2] = 0;
      // The artwork's only deep-red region is the dot over the i in Eink.
      } else if (r > 150 && g < 70 && b < 55) {
        pixels.data[offset] = 220;
        pixels.data[offset + 1] = 20;
        pixels.data[offset + 2] = 12;
      }
    }
    context.putImageData(pixels, 0, 0);
    return canvas;
  },

  _ditherBrandLogoImageData(pixels, width, height) {
    const red = [220, 20, 12];
    const white = [255, 255, 255];
    const black = [0, 0, 0];
    const matrix = this._brandLogoBayerMatrix();
    const matrixSize = matrix.length;
    const levels = matrixSize * matrixSize;
    const thresholdAt = (x, y) => (matrix[y % matrixSize][x % matrixSize] + 0.5) / levels;
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const offset = (y * width + x) * 4;
        const alpha = pixels.data[offset + 3] / 255;
        const source = [pixels.data[offset], pixels.data[offset + 1], pixels.data[offset + 2]];
        let ink;
        // Antialiasing is used only to locate the original contour. It must not
        // survive as a grey/dotted halo around letters on the physical panel.
        if (alpha < 0.5) {
          ink = white;
        // Source-black shapes (wordmark, symbols, Eink letters and outlines)
        // get a hard one-pixel contour instead of a dithered soft edge.
        } else if (Math.max(...source) < 48) {
          ink = black;
        // Preserve the dot over i as real solid red, not a disappearing cluster.
        } else if (source[0] > 175 && source[1] < 75 && source[2] < 60) {
          ink = red;
        // The orange .CZ and the accent over the A print as solid red, filled
        // edge to edge. They used to be ordered between red and white (or, on a
        // four-colour panel, red and yellow), which is the faithful way to show
        // an orange the panel has no pigment for - and on the tag in a
        // customer's hand it read as a speckled, half-erased word standing next
        // to a solid black one. A logo may print in fewer colours than it was
        // drawn in. It may not print as texture.
        } else if (source[0] > source[1] + 8 && source[1] > source[2] + 8) {
          ink = red;
        } else {
          // Neutral parts of the module are strictly black/white. Red is not
          // eligible here, so it cannot leak into the corner underneath .CZ.
          const luminance = (0.2126 * source[0] + 0.7152 * source[1] + 0.0722 * source[2]) / 255;
          ink = luminance > thresholdAt(x, y) ? white : black;
        }
        pixels.data[offset] = ink[0];
        pixels.data[offset + 1] = ink[1];
        pixels.data[offset + 2] = ink[2];
        pixels.data[offset + 3] = 255;
      }
    }
  },

  // Bounds of the real Eink module in the square lockup, mapped into the target
  // pixels the panel is actually printed in. The outline is drawn from it after
  // the dither, so the module keeps a continuous, sharp edge around a screen
  // that is a tone rather than a solid.
  //
  // Only the square lockup has a module in the bitmap at all now: the wide one
  // is cropped down to its wordmark before it is drawn, so the bounds it used
  // to need here are gone rather than left standing unreachable.
  _brandLogoModuleRect(width, height, sourceWidth, sourceHeight) {
    const bounds = { x: 83, y: 488, right: 979, bottom: 883 };
    const scale = Math.min(width / sourceWidth, height / sourceHeight);
    const offsetX = (width - sourceWidth * scale) / 2;
    const offsetY = (height - sourceHeight * scale) / 2;
    return {
      left: Math.max(0, Math.round(offsetX + bounds.x * scale)),
      top: Math.max(0, Math.round(offsetY + bounds.y * scale)),
      right: Math.min(width - 1, Math.round(offsetX + (bounds.right + 1) * scale) - 1),
      bottom: Math.min(height - 1, Math.round(offsetY + (bounds.bottom + 1) * scale) - 1),
      radius: Math.max(2, Math.round(28 * scale)),
    };
  },

  _outlineBrandLogoModule(pixels, width, height, sourceWidth, sourceHeight) {
    // The outline is added after dithering, in target pixels, so it stays
    // continuous and sharp even on the smallest tag.
    const { left, top, right, bottom, radius } = this._brandLogoModuleRect(
      width, height, sourceWidth, sourceHeight,
    );
    const insideRoundedRect = (x, y, inset) => {
      const l = left + inset;
      const t = top + inset;
      const r = right + 1 - inset;
      const b = bottom + 1 - inset;
      const corner = Math.max(0, radius - inset);
      const px = x + 0.5;
      const py = y + 0.5;
      if (px < l || px >= r || py < t || py >= b) return false;
      if (px >= l + corner && px < r - corner) return true;
      if (py >= t + corner && py < b - corner) return true;
      const centreX = px < l + corner ? l + corner : r - corner;
      const centreY = py < t + corner ? t + corner : b - corner;
      return (px - centreX) ** 2 + (py - centreY) ** 2 <= corner ** 2;
    };
    const blacken = (x, y) => {
      const offset = (y * width + x) * 4;
      pixels.data[offset] = 0;
      pixels.data[offset + 1] = 0;
      pixels.data[offset + 2] = 0;
      pixels.data[offset + 3] = 255;
    };
    // One physical pixel: outer rounded silhouette minus the same silhouette
    // inset by one pixel. This follows the product image instead of boxing it.
    for (let y = top; y <= bottom; y += 1) {
      for (let x = left; x <= right; x += 1) {
        if (insideRoundedRect(x, y, 0) && !insideRoundedRect(x, y, 1)) {
          blacken(x, y);
        }
      }
    }
  },

  _renderBrandLogoBitmapAtSize(source, width, height) {
    return new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => {
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext("2d", { willReadFrequently: true });
        context.clearRect(0, 0, width, height);
        context.imageSmoothingEnabled = true;
        context.imageSmoothingQuality = "high";
        const sourceWidth = image.naturalWidth || image.width;
        const sourceHeight = image.naturalHeight || image.height;
        const crop = this._brandLogoWordmarkCrop(sourceWidth, sourceHeight);
        this._drawCustomImageFitted(context, this._brandLogoPrepareSource(image, crop), width, height, "contain");
        const pixels = context.getImageData(0, 0, width, height);
        this._ditherBrandLogoImageData(pixels, width, height);
        // The cropped lockup is the wordmark alone - there is no module left in
        // it to frame, and the rectangle would land on the type.
        if (!crop) this._outlineBrandLogoModule(pixels, width, height, sourceWidth, sourceHeight);
        context.putImageData(pixels, 0, 0);
        resolve(canvas.toDataURL("image/png"));
      };
      image.onerror = () => reject(new Error("Obrázek se nepodařilo načíst."));
      image.src = source;
    });
  },

  _brandLogoCurrentSpec(stacked, width, height, device = this._device?.()) {
    return this._brandLogoSpec(stacked, width, height, this._brandLogoPaletteFor(device), this._brandLogoStoredVariant(device));
  },

  _brandLogoDitherEntry(stacked, width, height, device = this._device?.()) {
    const spec = this._brandLogoCurrentSpec(stacked, width, height, device);
    return this._brandLogoDitherCache?.get(spec.cacheKey) || "";
  },

  // Non-blocking, for the interactive preview: the block that needs it is
  // synchronous, so the first pass draws blank and repaints when this lands.
  _requestBrandLogoDither(stacked, width, height, device = this._device?.()) {
    const spec = this._brandLogoCurrentSpec(stacked, width, height, device);
    if (this._brandLogoDitherCache?.has(spec.cacheKey) || this._brandLogoDitherPending?.has(spec.cacheKey)) return;
    this._brandLogoBitmap(spec)
      .then(() => {
        this._scheduleTemplateIconRepaint?.();
        this._refreshBrandLogoPreviews();
      })
      .catch(() => {});
  },

  // A repaint alone does not reach the gallery tile: its markup is the same
  // empty slot as before, so the render keeps the old node with its blank
  // drawing. The slot is filled again in place.
  _refreshBrandLogoPreviews() {
    const nodes = this.shadowRoot?.querySelectorAll('[data-template-catalog-preview="dratek_logo"]') || [];
    if (!nodes.length) return;
    nodes.forEach((node) => { delete node.dataset.templatePreviewReady; });
    this._bindLazyTemplateCatalogPreviews?.();
  },

  _rememberBrandLogoDither(cacheKey, dataUrl) {
    this._brandLogoDitherCache ||= new Map();
    this._brandLogoDitherCache.set(cacheKey, dataUrl);
    // Room for a shelf of different panels, their variants and orientations.
    if (this._brandLogoDitherCache.size > 64) {
      this._brandLogoDitherCache.delete(this._brandLogoDitherCache.keys().next().value);
    }
  },

  // Blocking counterpart for the template rasteriser: it must never produce a
  // blank panel because the bitmap had not finished yet.
  async _preloadBrandLogoDither(rows, width, height, device = this._device?.()) {
    const row = (rows || []).find((entry) => entry?.brandLogo);
    if (!row) return;
    await this._brandLogoBitmap(this._brandLogoCurrentSpec(!!row.brandLogo.stacked, width, height, device));
  },

  _brandLogoTemplateCard() {
    const builtIn = DISPLAY_TEMPLATES_BY_ID[BRAND_LOGO_TEMPLATE_ID];
    return builtIn ? { ...builtIn.catalog, user_created: false } : null;
  },

  // A display is "in use" once something other than the logo has been put on it
  // or is assigned to it and waiting to be.
  //
  // The two records are kept apart on purpose: sent_template_ids is what the
  // display is carrying right now, and the assignment is what it is configured
  // to carry next. A door plate that has been sent has the first; one set up
  // this morning and not yet sent has only the second, and overwriting that
  // still destroys work.
  //
  // The logo itself never counts. Re-running the broadcast over a shelf that
  // already carries it is the ordinary case - a fresh batch mixed in among
  // displays done last week - and treating the logo as "in use" would make
  // every broadcast after the first reach nothing.
  _brandLogoDisplayInUse(device) {
    const carries = (ids) => (ids || []).some((id) => id && id !== BRAND_LOGO_TEMPLATE_ID);
    return carries(this._sentDisplayTemplates?.(device)) || carries(this._assignedDisplayTemplates?.(device));
  },

  // Every display the panel knows about, not only the ones a gateway can see
  // right now. An unreachable display's transfer is queued and written when it
  // next reports in, which is the behaviour a shelf reset wants: nothing is
  // silently skipped because a panel happened to be asleep.
  _brandLogoKnownDisplays() {
    return (this._result?.devices || []).filter((device) => String(device?.address || "").trim());
  },

  // ...with one exception. The logo goes on stock waiting to be sold, but the
  // same displays also run the name plates on the office doors, and a broadcast
  // that reached those replaced every name with a logo - with no way back but
  // setting each one up again by hand. A display carrying something of its own
  // is left alone; send the logo to it from its own settings if wiping it is
  // genuinely what you meant.
  _brandLogoTargets() {
    // A bulk send never overwrites a locked display, so it is no target either.
    return this._brandLogoKnownDisplays().filter((device) =>
      !this._brandLogoDisplayInUse(device) && !this._isDisplayLocked?.(device));
  },

  // Orientation and transform are per display, taken from that display's own
  // saved draft rather than from whichever display is open in the designer -
  // the broadcast touches displays the user is not looking at.
  _brandLogoSendGeometry(device) {
    const address = String(device?.address || "").toUpperCase();
    const draft = this._deviceDrafts?.[address] || {};
    const base = this._baseDisplaySize(device);
    const portrait = draft.orientation === "portrait";
    return {
      portrait,
      width: portrait ? Math.min(base.width, base.height) : Math.max(base.width, base.height),
      height: portrait ? Math.max(base.width, base.height) : Math.min(base.width, base.height),
      transform: draft.display_transform || "rotate_cw",
    };
  },

  async _brandLogoCancelAllQueuedJobs(devices) {
    const targets = new Set(
      (devices || []).map((device) => String(device?.address || "").toUpperCase()).filter(Boolean),
    );
    if (!targets.size) return 0;
    let snapshot;
    try {
      snapshot = await this._hass.callWS({ type: "dratek_eink/queue/list" });
    } catch (_error) {
      return 0;
    }
    const pending = (snapshot?.jobs || []).filter((job) =>
      targets.has(String(job?.address || "").toUpperCase())
      && String(job?.status || "") === "queued"
    );
    let cancelled = 0;
    for (const job of pending) {
      try {
        const result = await this._hass.callWS({ type: "dratek_eink/queue/cancel", job_id: job.id });
        if (result?.ok) cancelled += 1;
      } catch (_error) {
        // The job may have started or finished between listing and cancelling.
      }
    }
    return cancelled;
  },

  async _brandLogoDeleteAutomation(address) {
    try {
      const result = await this._hass.callWS({ type: "dratek_eink/automations/delete", address });
      return result?.ok === true;
    } catch (_error) {
      // A display with no automation answers ok:false, and a websocket failure
      // here must not stop the logo from reaching the rest of the shelf.
      return false;
    }
  },

  // The image that goes to the display is the very bitmap the previews show: it
  // is already at the panel's size and in the panel's inks, so it is not laid
  // out or quantised a second time.
  async _brandLogoRenderFor(device, variant = this._brandLogoStoredVariant(device)) {
    const { width, height } = this._brandLogoSendGeometry(device);
    return this._brandLogoBitmap(this._brandLogoSpecForSize(width, height, this._brandLogoDevicePalette(device), variant));
  },

  async _brandLogoSendTo(device, template, options = {}) {
    const { portrait, transform } = this._brandLogoSendGeometry(device);
    // One requested variant for the whole selection; each display resolves it
    // against its own palette (a black-and-white one always prints black and white).
    const variant = options.variant || this._brandLogoStoredVariant(device);
    const image = await this._brandLogoRenderFor(device, variant);
    const payload = {
      address: device.address,
      sdk_type: Number(device.sdk_type),
      software_version: Number(device.sw || 0),
      image,
      orientation: portrait ? "portrait" : "landscape",
      transform,
      template_ids: [BRAND_LOGO_TEMPLATE_ID],
      // Queue insertion, not the finished write. The broadcast's job is to put
      // one entry per display into the transfer queue and let the backend write
      // them one at a time; awaiting each transfer instead meant a shelf of a
      // hundred displays only ever had as many queue entries as there are
      // radios, the other ninety-odd existed nowhere but this loop, and closing
      // the panel threw them away. It also silently disabled two things the
      // queue does for exactly this case: holding a job for a display that is
      // out of range (queue.py's may_wait), and keeping gateway routes in play
      // (the backoff filter in _async_submit_routed_transfer only fires when a
      // caller is waiting, so one gateway hiccup pushed the whole shelf onto
      // Home Assistant's own adapter). Flooding a dead gateway is a routing
      // problem and is solved where routing happens - see _select_gateway_route.
      wait_for_completion: false,
      // Anything that fails goes back to the end of the queue on its own.
      //
      // This send is a hundred displays written one at a time over half an
      // hour, and on a shelf that size a display losing its radio for a few
      // seconds is ordinary, not exceptional: it may be mid-refresh from the
      // previous job, or the gateway that hears it may be in its recovery
      // backoff. Failing it once and leaving it failed means hunting through a
      // hundred-row queue afterwards to find the dozen that did not land.
      //
      // The back of the queue rather than an immediate retry is the point -
      // by the time the rest of the shelf has been written, whatever was busy
      // is free. See TransferQueue._requeue_if_it_failed.
      retry_budget: BRAND_LOGO_RETRY_BUDGET,
      // Set by the Drátek picker when the display is locked right afterwards:
      // its automation then stays configured (dormant) instead of being cleared.
      keep_automation: options.keepAutomation === true,
      // Only for a locked display the user chose to overwrite in this one send: the
      // backend lets this request (and its queue retries) through; the lock stays.
      ...(options.overrideLock === true ? { override_lock: true } : {}),
      // No `automation` key at all, which is what makes the send itself clear
      // whatever automatic update the display had (see
      // _clear_previous_entity_automation in ws_sending.py). The explicit
      // delete above is still worth doing: it takes the display off the
      // Automations tab immediately, and it holds even if this transfer fails.
    };
    // The routed chunked endpoint honours automatic and manually selected
    // gateways and can fall back to another route when one fails.
    const result = await this._sendLocalDisplayDesignChunked(payload);
    if (result?.ok === false) throw new Error(result.error || "Odeslání se nezdařilo.");
    this._brandLogoStoreVariant(device.address, variant);
    this._rememberBrandLogoPreview(device, image, portrait);
    return result;
  },

  // The list view paints each display's tile from the last image it was sent,
  // so the shelf shows the logo straight away instead of the design it used to
  // carry. Deliberately not _rememberSentDisplayPreview, which reads the
  // *selected* display's orientation and assignments rather than this one's.
  _rememberBrandLogoPreview(device, image, portrait) {
    const address = String(device?.address || "").toUpperCase();
    if (!address || !String(image || "").startsWith("data:image/")) return;
    const { width, height } = this._brandLogoSendGeometry(device);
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
      sent_template_ids: [BRAND_LOGO_TEMPLATE_ID],
      // The logo is not an editor template: nothing to restore in the detail.
      sent_template_config: null,
    };
  },

  _brandLogoConfirmationText(count, skipped = 0) {
    return `Odeslat logo Drátek na ${count} volných displejů?\n\n`
      + (skipped
        ? `${skipped} displejů se přeskočí - už na nich něco je (jmenovky, cenovky a podobně) nebo jsou zamčené. `
          + "Pokud chcete logo i na některý z nich, pošlete mu ho z jeho vlastního nastavení.\n\n"
        : "")
      + "U každého odeslaného displeje se nejdřív zruší automatická aktualizace a zruší se jeho čekající úlohy ve frontě. "
      + "Displeje mimo dosah se zapíší, jakmile se ohlásí gatewayi.\n\n"
      + "Tuto akci nelze vzít zpět.";
  },

  // Progress, without walking the user through the shelf.
  //
  // Repainting per display cost two things. A full render a hundred times over
  // is work the rasteriser needs; and a render that lands while
  // _withRenderingDevice has an address pushed draws the panel as *that*
  // display, so the view jumped from one to the next as the broadcast went.
  // Both are avoided by repainting at most twice a second and never inside
  // that scope - a progress line does not need to be exact to the display.
  _renderBroadcastProgress() {
    if (this._renderingDeviceAddress) return;
    const now = Date.now();
    if (this._brandLogoProgressAt && now - this._brandLogoProgressAt < 500) return;
    this._brandLogoProgressAt = now;
    this._render();
  },

  // Three outcomes that used to collapse into one cheerful sentence: everything
  // queued, some displays refused, and the loop itself dying partway down the
  // list. The last one is the one that mattered and the one that was invisible.
  _brandLogoBroadcastOutcome(sent, total, failures, reachedEveryDisplay, skipped = 0) {
    const untouched = skipped ? ` ${skipped} displejů bylo přeskočeno, protože už na nich něco je nebo jsou zamčené.` : "";
    if (!reachedEveryDisplay) {
      return {
        ok: false,
        message: `Hromadné odeslání se zastavilo po ${sent} z ${total} displejů. `
          + "Zbývající displeje nebyly vůbec zkoušeny. "
          + "Chyba je vypsaná v konzoli prohlížeče (F12).",
      };
    }
    if (!failures.length) {
      return {
        ok: true,
        message: `Logo Drátek bylo zařazeno do fronty pro ${sent} volných displejů.${untouched} `
          + "Automatické aktualizace i dřívější čekající úlohy byly zrušeny. "
          + "Zápisy probíhají postupně přes dostupné gateway - průběh sledujte na kartě Fronta zápisu.",
      };
    }
    return {
      ok: false,
      message: `Logo zařazeno pro ${sent} z ${total} displejů. ${this._brandLogoFailureSummary(failures)}`,
    };
  },

  // Fifty identical errors are one fact, not fifty. Grouping them is the whole
  // difference between "the websocket dropped" and "these three displays have
  // no route left", without anyone having to open the console first.
  _brandLogoFailureSummary(failures) {
    const byReason = new Map();
    for (const failure of failures) {
      byReason.set(failure.reason, [...(byReason.get(failure.reason) || []), failure.label]);
    }
    const ranked = [...byReason.entries()].sort((a, b) => b[1].length - a[1].length);
    const shown = ranked.slice(0, 3).map(([reason, labels]) => {
      const names = labels.slice(0, 3).join(", ");
      const more = labels.length > 3 ? ` a ${labels.length - 3} dalších` : "";
      return `${labels.length}x ${reason} (${names}${more})`;
    });
    const hiddenKinds = ranked.length - shown.length;
    const tail = hiddenKinds > 0 ? `; a ${hiddenKinds} další druh chyby` : "";
    return `Nepovedlo se zařadit - ${shown.join("; ")}${tail}. `
      + "Úplný seznam po displejích je v konzoli prohlížeče (F12).";
  },

  // The whole reset. Every display gets its queue entry here, as fast as the
  // panel can render and upload them; the writing itself belongs to the backend
  // queue, which serialises one display at a time per radio and spreads the
  // backlog across every gateway that hears them.
  //
  // Sequential on purpose. The render is serialised anyway (_withRenderingDevice
  // holds a gate so one display's palette scope cannot overlap another's), so
  // parallel workers would only interleave the chunk uploads, and they cost the
  // one thing that matters here: submitting in list order means the queue is
  // written in list order.
  async _broadcastBrandLogoToAllDisplays() {
    // One path only: the picker, with every selectable (unlocked, supported) display ticked.
    // Displays that already carry content are NOT skipped any more; the confirmation says
    // how many will be overwritten. The code below is the fallback if the picker is missing.
    if (this._dkOpen) { this._dkOpen({ mode: "send", preselectAll: true }); return; }
    if (this._brandLogoBroadcasting || !this._hass) return;
    const template = this._brandLogoTemplateCard();
    if (!template) return;
    // Take a fresh scan first, and wait for it.
    //
    // The targets are whatever the panel has in hand, and the panel builds that
    // from live BLE advertisements - so one that was just opened knows almost
    // nothing. That is why the first click reached a single display, the next a
    // handful, and only a fourth or fifth one the whole shelf: the list was
    // filling up in the background between clicks, not the send getting better.
    this._templateSendResult = { ok: true, message: "Zjišťuji, které displeje jsou známé…" };
    this._render();
    // A scan already running would return immediately without waiting for its
    // own result, which is the same stale list one step later.
    for (let waited = 0; waited < 40 && this._scanInProgress; waited += 1) {
      await new Promise((resolve) => { window.setTimeout(resolve, 250); });
    }
    try {
      await this._scan({ background: true });
    } catch (_error) {
      // A failed scan is not a reason to refuse: whatever is already known
      // still deserves the logo.
    }

    const known = this._brandLogoKnownDisplays();
    const targets = this._brandLogoTargets();
    const skipped = known.length - targets.length;
    if (!targets.length) {
      // Two different nothings, and telling them apart is the point: "no
      // display answered" is a fault to chase, "every display is already doing
      // a job" is the safety net working.
      this._templateSendResult = skipped
        ? { ok: false, message: `Žádný volný displej - na všech ${skipped} už něco je nebo jsou zamčené. Logo jim pošlete jednotlivě z jejich nastavení.` }
        : { ok: false, message: "Není známý žádný displej, kam logo poslat." };
      this._render();
      return;
    }
    if (!confirm(this._nativeText(this._brandLogoConfirmationText(targets.length, skipped)))) return;

    this._brandLogoBroadcasting = true;
    const failures = [];
    let sent = 0;
    // Whether the list was walked to its end, as opposed to the loop dying in
    // the middle of it. Without this the finally block below cannot tell the
    // two apart, and it reported a broadcast that stopped at display 47 of 100
    // as "queued for all 47 displays" - the other 53 were never tried, and
    // nothing on screen said so.
    let reachedEveryDisplay = false;
    try {
      this._templateSendResult = {
        ok: true,
        message: `Připravuji hromadné odeslání a ruším čekající úlohy pro ${targets.length} displejů…`,
      };
      this._render();
      await this._brandLogoCancelAllQueuedJobs(targets);
      for (const device of targets) {
        await this._brandLogoDeleteAutomation(device.address);
      }
      for (const [index, device] of targets.entries()) {
        // The progress repaint belongs INSIDE the guard. It used to sit above
        // it, so anything the panel threw while redrawing - not while sending -
        // ended the whole broadcast where it stood, and the displays after that
        // one were never even attempted.
        try {
          this._templateSendResult = {
            ok: true,
            message: `Logo Drátek: zařazuji displej ${index + 1}/${targets.length} do fronty zápisu…`,
          };
          this._renderBroadcastProgress();
          await this._brandLogoSendTo(device, template);
          sent += 1;
        } catch (error) {
          const label = this._deviceTitle?.(device) || device.address;
          // The panel's own line can only carry a summary, and fifty of these
          // joined by semicolons is readable by nobody. The console keeps the
          // per-display truth, which is what a bug report actually needs.
          console.error(`[dratek-eink] Logo Drátek: ${label} se nepodařilo zařadit do fronty:`, error);
          failures.push({ label, reason: String(this._message?.(error) || error) });
        }
      }
      reachedEveryDisplay = true;
    } finally {
      this._brandLogoBroadcasting = false;
      this._brandLogoProgressAt = 0;
      await this._loadQueue?.(true);
      await this._loadAutomations?.();
      this._saveCachedDeviceDrafts?.();
      this._templateSendResult = this._brandLogoBroadcastOutcome(
        sent, targets.length, failures, reachedEveryDisplay, skipped,
      );
      this._render();
      this._paint();
    }
  },
};
