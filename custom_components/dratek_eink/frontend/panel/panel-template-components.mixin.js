// One drawing of every composite designer element - chart, gauge, progress
// bar, indicator, QR, barcode, button, icon - used both for the preview and
// for the bitmap the display receives. Charts, gauges, progress bars and
// indicators are drawn by the widget interpreter (panel-widgets-legacy.js maps
// them), so an automatic refresh on the backend draws the very same picture.
//
// It used to be two. The preview drew a chart by borrowing a template block
// (_renderTemplateChartVisual built a `{spark:…}` row), while the send path
// repainted it from scratch with canvas calls in _paintTemplateOverlays. The
// two had drifted a long way apart: the canvas knew line/area/steps/donut,
// battery and thermometer gauges; the preview knew none of them and drew every
// component into a fixed 100x60 box whatever shape the element actually was.
// The icon was the plainest symptom - on screen a real Material Design glyph,
// on the panel a "◆" typed in Arial, because the canvas branch had no way to
// reach the icon geometry.
//
// So there is one renderer now, it draws at the element's true pixel size, and
// every part of it takes its own colour. Fully separate colours are the reason
// the split had to go first: a caption colour would otherwise have had to be
// implemented twice and kept in step by hand.
//
// A note on "any colour": the panel has three or four physical inks and
// thresholds every pixel it is given. Black, red, white and - on BWRY panels -
// yellow are the whole range; anything else is not a paler shade, it is one of
// those four chosen for you by the threshold. The pickers therefore offer the
// inks that exist, and yellow falls back to red where the panel has no yellow.

import qrcode from "../qrcode-generator.js";
import { LEGACY_WIDGET_TYPES } from "./panel-widgets-legacy.js?v=w3";

const COMPONENT_KINDS = new Set(["chart", "gauge", "slider", "signal", "qr", "barcode", "button", "icon", "widget"]);

const INK_BLACK = "#111111";
const INK_RED = "#d71912";
const INK_YELLOW = "#f4c400";
const INK_WHITE = "#ffffff";
const COMPONENT_FONT = "Arimo, Arial, Helvetica, sans-serif";
// The height a band needs before it is worth putting type in it (_svgText never draws below 10 px).
const MIN_TEXT_BAND = 11;

// Which parts each kind lets you colour, in the order the inspector shows
// them. `from` is the field it inherits when left unset, so a template saved
// before any of this existed keeps exactly the look it had.
const COMPONENT_PARTS = {
  chart: [
    ["color", "Data (čára, sloupce)", ""],
    ["labelColor", "Nadpis", "stroke"],
    ["valueColor", "Hodnota", "stroke"],
    ["fill", "Podklad", ""],
  ],
  gauge: [
    ["color", "Ukazatel", ""],
    ["trackColor", "Dráha pod ukazatelem", "stroke"],
    ["valueColor", "Hodnota", "stroke"],
    ["labelColor", "Popisek", "stroke"],
    ["fill", "Podklad", ""],
  ],
  slider: [
    ["color", "Naplněná část", ""],
    ["trackColor", "Dráha", "stroke"],
    ["valueColor", "Hodnota", "stroke"],
    ["labelColor", "Popisek", "stroke"],
    ["fill", "Podklad", ""],
  ],
  signal: [
    ["color", "Zapnutý přepínač", ""],
    ["labelColor", "Popisek", "stroke"],
    ["valueColor", "Text stavu", "stroke"],
    ["trackColor", "Vypnutý přepínač", "stroke"],
    ["fill", "Podklad", ""],
  ],
  qr: [
    ["color", "Body kódu", ""],
    ["fill", "Podklad", ""],
    ["stroke", "Rámeček", ""],
  ],
  barcode: [
    ["color", "Čáry", ""],
    ["valueColor", "Číslice", "color"],
    ["fill", "Podklad", ""],
  ],
  button: [
    ["color", "Text", ""],
    ["fill", "Výplň", ""],
    ["stroke", "Rámeček", ""],
  ],
  icon: [
    ["color", "Ikona", ""],
  ],
};

export const templateComponentsMixin = {
  _isTemplateComponentKind(type) {
    return COMPONENT_KINDS.has(String(type || ""));
  },

  _templateComponentParts(type) {
    return COMPONENT_PARTS[String(type || "")] || [];
  },

  // Resolve one part's colour: its own choice, else the field it inherits from,
  // else black. Yellow is mapped to red on a panel that has no yellow ink - the
  // same substitution the rest of the panel makes, made here rather than left
  // to the display, so the preview tells the truth.
  _componentColor(item, field, fallbackField = "", fallback = INK_BLACK) {
    const pick = (value) => {
      const raw = String(value ?? "").trim().toLowerCase();
      return raw && raw !== "inherit" ? raw : "";
    };
    const chosen = pick(item?.[field]) || pick(fallbackField && item?.[fallbackField]) || fallback;
    if (chosen === INK_YELLOW && !this._displaySupportsYellow?.()) return INK_RED;
    return chosen;
  },

  // A stroke thinner than about two device pixels disappears when the panel
  // thresholds it, so every line the components draw has a floor rather than a
  // width that shrinks with the box.
  _componentStroke(item, box, factor = 1) {
    const requested = Number(item?.strokeWidth);
    const base = Number.isFinite(requested) && requested > 0 ? requested : 2;
    return Math.max(1.6, Math.min(box.w, box.h) * 0.012 * base * factor);
  },

  // -------------------------------------------------------------- code ---

  // The modules as one path rather than a rect each: a 45x45 symbol is two
  // thousand rectangles, and the browser has to keep every one of them alive
  // for as long as the element is on the canvas.
  _qrModulePath(text, box, color) {
    if (!text) return "";
    const code = qrcode(0, String(this._qrCorrection || "M"));
    code.addData(String(text));
    try {
      code.make();
    } catch (_error) {
      // More data than the largest symbol holds. A missing code beats one
      // that scans to something else.
      return "";
    }
    const modules = code.getModuleCount();
    const quiet = 2;
    const side = Math.min(box.w, box.h);
    // Whole pixels per module, or the panel's threshold turns a half-pixel
    // seam into a module of its own and the code stops scanning.
    const cell = Math.max(1, Math.floor(side / (modules + quiet * 2)));
    const drawn = cell * modules;
    const x = Math.round(box.x + (box.w - drawn) / 2);
    const y = Math.round(box.y + (box.h - drawn) / 2);
    let path = "";
    for (let row = 0; row < modules; row++) {
      for (let column = 0; column < modules; column++) {
        if (code.isDark(row, column)) path += `M${x + column * cell} ${y + row * cell}h${cell}v${cell}h${-cell}z`;
      }
    }
    return `<path d="${path}" fill="${color}" shape-rendering="crispEdges"></path>`;
  },

  _componentQr(item, box) {
    const modules = this._componentColor(item, "color");
    const frame = this._componentColor(item, "stroke", "", "transparent");
    const text = String(item.text || "https://dratek.cz");
    const markup = this._qrModulePath?.(text, box, modules);
    if (!markup) return "";
    const border = frame !== "transparent" && Number(item.strokeWidth) > 0
      ? `<rect x="${(box.x + 0.5).toFixed(2)}" y="${(box.y + 0.5).toFixed(2)}" width="${Math.max(1, box.w - 1).toFixed(2)}" height="${Math.max(1, box.h - 1).toFixed(2)}" rx="${Number(item.radius || 0).toFixed(2)}" fill="none" stroke="${frame}" stroke-width="${this._componentStroke(item, box, 0.8).toFixed(2)}"></rect>`
      : "";
    return markup + border;
  },

  _componentBarcode(item, box) {
    const bars = this._componentColor(item, "color");
    const digitsInk = this._componentColor(item, "valueColor", "color", bars);
    const digits = this._normalizeEan13?.(item?.text || "859123456789") || "8591234567890";
    const pattern = this._ean13Pattern?.(digits) || "1010101";
    // The digit row asked for 20% of the height but never less than 7 px, and
    // then wrote type into it that _svgText will not draw below 10 - so on a
    // short element the numerals hung below the bars and off the bottom of the
    // symbol. It gets a band that can hold them, or it does not get drawn.
    let captionHeight = item.showValue === false ? 0 : Math.max(MIN_TEXT_BAND, box.h * 0.2);
    if (captionHeight && box.h - captionHeight < 8) captionHeight = 0;
    const barsHeight = Math.max(4, box.h - captionHeight);
    const unit = box.w / Math.max(1, pattern.length);
    let path = "";
    [...pattern].forEach((bit, index) => {
      if (bit !== "1") return;
      path += `M${(box.x + index * unit).toFixed(2)} ${box.y.toFixed(2)}h${unit.toFixed(2)}v${barsHeight.toFixed(2)}h${(-unit).toFixed(2)}z`;
    });
    const parts = [`<path d="${path}" fill="${bars}" shape-rendering="crispEdges"></path>`];
    if (captionHeight) {
      parts.push(this._svgText(digits, box.x + box.w / 2, box.y + barsHeight + captionHeight / 2, captionHeight * 0.82, { color: digitsInk, maxWidth: box.w * 0.9 }));
    }
    return parts.join("");
  },

  // ------------------------------------------------------ button, icon ---

  _componentButton(item, box) {
    const text = this._componentColor(item, "color");
    const fill = this._componentColor(item, "fill", "", "transparent");
    const stroke = this._componentColor(item, "stroke", "", "transparent");
    const width = Number(item.strokeWidth) > 0 ? this._componentStroke(item, box, 0.8) : 0;
    const radius = Math.max(0, Math.min(Number(item.radius) || 0, Math.min(box.w, box.h) / 2));
    const parts = [];
    if (fill !== "transparent" || (stroke !== "transparent" && width > 0)) {
      parts.push(`<rect x="${(box.x + width / 2).toFixed(2)}" y="${(box.y + width / 2).toFixed(2)}"`
        + ` width="${Math.max(1, box.w - width).toFixed(2)}" height="${Math.max(1, box.h - width).toFixed(2)}"`
        + ` rx="${radius.toFixed(2)}" fill="${fill}"`
        + `${stroke !== "transparent" && width > 0 ? ` stroke="${stroke}" stroke-width="${width.toFixed(2)}"` : ""}></rect>`);
    }
    const size = Math.max(8, Math.min(Number(item.fontSize) || 15, box.h * 0.62));
    parts.push(this._svgText(item.text || item.label || "Popisek", box.x + box.w / 2, box.y + box.h / 2, size, {
      bold: Number(item.fontWeight) >= 700, color: text, maxWidth: box.w - Math.max(6, radius),
    }));
    return parts.join("");
  },

  _componentIcon(item, box) {
    return this._svgIcon(item.icon || "star", box.x + box.w / 2, box.y + box.h / 2, Math.min(box.w, box.h) * 0.94,
      this._componentColor(item, "color"));
  },

  // ------------------------------------------------------------ shared ---

  _templateComponentBody(item, box) {
    switch (String(item.type)) {
      case "qr": return this._componentQr(item, box);
      case "barcode": return this._componentBarcode(item, box);
      case "button": return this._componentButton(item, box);
      case "icon": return this._componentIcon(item, box);
      default: return "";
    }
  },

  // The component drawn at the pixel size it occupies on the panel. Font
  // floors inside _svgText are absolute, so a fixed viewBox would lay every
  // component out for a display it is not going on - which is exactly what the
  // old 100x60 preview box did.
  _renderTemplateComponentSvg(item, canvasWidth = 296, canvasHeight = 128) {
    if (!this._isTemplateComponentKind(item?.type)) return "";
    if (item.type === "widget") return this._renderWidgetComponent(item, canvasWidth, canvasHeight);
    const w = Math.max(8, Math.round((Math.max(1, Number(canvasWidth) || 296) * (Number(item.w) || 20)) / 100));
    const h = Math.max(8, Math.round((Math.max(1, Number(canvasHeight) || 128) * (Number(item.h) || 12)) / 100));
    if (LEGACY_WIDGET_TYPES.has(String(item.type))) return this._widgetSvg(this._legacyWidget(item), w, h);
    // The glyph comes from a cache filled by a live <ha-icon>, so a component
    // naming one it has not seen draws nothing until the fetch lands. Asking
    // here covers the palette tile, the canvas and the catalogue thumbnail at
    // once; _requestTemplateIcons repaints the panel when the geometry
    // arrives and does nothing at all for a name it already holds.
    if (item.icon && String(item.type) === "icon") this._requestTemplateIcons?.([{ icon: item.icon }]);
    const background = this._componentColor(item, "fill", "", "transparent");
    // A frame is the button's and the QR's own business; everything else is
    // drawn inside a margin so a stroke or a glyph never sits on the edge.
    const framed = item.type === "button" || item.type === "qr";
    // The margin has to clear the heaviest stroke the body will draw, not just
    // be a fraction of the box: an SVG stroke straddles its path, so a grid
    // line on the plot's own edge, a bar chart's baseline or the top of a
    // thermometer's tube each lost half their width off the side of the
    // element. At the small end the old 5% came to barely a pixel, which is
    // less than half of any line here.
    const pad = framed ? 0 : Math.max(1, this._componentStroke(item, { w, h }) / 2 + 0.5, Math.min(w, h) * 0.05);
    const box = { x: pad, y: pad, w: Math.max(4, w - pad * 2), h: Math.max(4, h - pad * 2), fullX: 0, fullW: w };
    const plate = background !== "transparent" && !framed
      ? `<rect x="0" y="0" width="${w}" height="${h}" rx="${Math.max(0, Math.min(Number(item.radius) || 0, Math.min(w, h) / 2)).toFixed(2)}" fill="${background}"></rect>`
      : item.type === "qr" && background !== "transparent"
        ? `<rect x="0" y="0" width="${w}" height="${h}" fill="${background}"></rect>`
        : "";
    const body = this._templateComponentBody(item, box);
    return `<svg class="template-component-visual" viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMidYMid meet"`
      + ` font-family="${COMPONENT_FONT}" aria-hidden="true">${plate}${body}</svg>`;
  },

  // Icons resolve from a cache that a closed SVG document cannot reach, so the
  // ones a component names have to be warm before its markup is built.
  _templateComponentIconNames(items) {
    return [...new Set((items || [])
      .filter((item) => item?.icon && ["icon", "signal"].includes(String(item.type)))
      .map((item) => String(item.icon)))];
  },
};
