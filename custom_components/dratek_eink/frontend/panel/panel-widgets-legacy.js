// Starší prvky designeru (type gauge / slider / chart / signal) převedené na widgety.
//
// Dřív je kreslil jeden kód v panelu (náhled, odeslání) a úplně jiný v Pythonu po automatické obnově
// (jiný tvar, napevno červená i na černobílém displeji, sloupce se měnily v čáru). Teď obě strany
// kreslí týž widget. Uložený prvek se nemění - převod proběhne jen při kreslení.
import { widgetIcons } from "../widgets/registry.js?v=w3";

export const LEGACY_WIDGET_TYPES = new Set(["gauge", "slider", "chart", "signal"]);

const INK_NAMES = {
  "#111111": "black", "#000000": "black", "#000": "black", black: "black",
  "#d71912": "red", "#e31b1b": "red", "#dc140c": "red", red: "red",
  "#f4c400": "yellow", yellow: "yellow", "#ffffff": "white", "#fff": "white", white: "white",
  "#1a8f3c": "green", green: "green", "#1c4fa0": "blue", blue: "blue", "#f07800": "orange", orange: "orange",
};
const inkName = (value) => INK_NAMES[String(value ?? "").trim().toLowerCase()] || "auto";
const finite = (value, fallback) => (value !== "" && value !== null && value !== undefined && Number.isFinite(Number(value)) ? Number(value) : fallback);

export function legacyWidgetOf(panel, item, forAutomation = false) {
  const type = String(item?.type || "");
  const variant = String(item?.variant || "");
  const entityId = String(item?.entityId || "").trim();
  const attribute = String(item?.entityAttribute || "");
  const shown = (key) => item?.[key] !== false;
  const colors = {
    c_main: inkName(item?.color || "#111111"),
    c_value: inkName(item?.valueColor || item?.stroke || "#111111"),
    c_label: inkName(item?.labelColor || item?.stroke || "#111111"),
    c_bg: inkName(item?.fill ?? "#ffffff"),
  };
  const track = shown("showTrack") ? inkName(item?.trackColor) : "white";
  // Jednotka: vlastní jednotka prvku; výchozí „%“ ustoupí jednotce entity.
  const unitFields = () => {
    if (item?.showPercent === false) return { no_unit: true };
    const own = String(item?.unit ?? "%");
    if (entityId && own === "%" && panel._hass?.states?.[entityId]?.attributes?.unit_of_measurement) return {};
    return own ? { unit: own } : { no_unit: true };
  };
  const number = () => (entityId ? { entityId, attribute, ...unitFields() } : { value: finite(item?.value, 50), ...unitFields() });
  const widget = (id, props, bindings) => ({ type: "widget", widget: id, props: { ...props }, bindings });

  if (type === "gauge" || (type === "chart" && variant === "donut")) {
    const label = type === "chart" ? (item?.chartTitle || item?.text || "PODÍL") : (item?.text || "Hodnota");
    const base = { label, show_label: shown("showLabel"), show_value: shown("showValue"), min: finite(item?.min, 0), max: finite(item?.max, 100), ...colors };
    const bound = type === "chart" && !entityId ? { value: finite(item?.value, 68), ...unitFields() } : number();
    if (variant === "battery") return widget("battery", { ...base, warn: -1e12, bad: -1e12 }, { level: bound });
    if (variant === "thermometer") return widget("column_gauge", { ...base, form: "thermo", show_scale: false }, { value: bound });
    if (variant === "dial" || variant === "semicircle") return widget("gauge_half", { ...base, show_scale: false, c_track: track }, { value: bound });
    return widget("ring_gauge", { ...base, c_track: track, thick: variant === "donut" ? "thick" : "normal" }, { value: bound });
  }
  if (type === "slider") {
    return widget("bar_value", {
      label: item?.text || "Průběh", show_label: shown("showLabel"), show_value: shown("showValue"), show_scale: shown("showScale"),
      bar: "round", min: finite(item?.min, 0), max: finite(item?.max, 100), c_track: track, ...colors,
    }, { value: number() });
  }
  if (type === "chart") {
    const kind = variant === "bars" || variant === "bar" ? "bars" : variant === "area" ? "area" : variant === "steps" ? "step" : "line";
    const values = panel._templateElementSeries(item);
    const title = String(item?.chartTitle ?? "");
    const slot = entityId && forAutomation
      ? { entityId, attribute, ...unitFields(), rolling: { max: Math.max(2, Math.min(96, finite(item?.historyLimit, 10))), values: (Array.isArray(item?.historyValues) ? item.historyValues : []).map(Number).filter(Number.isFinite) } }
      : { values: values.slice(-96), ...unitFields() };
    return widget("chart", {
      label: title, show_label: shown("showLabel") && Boolean(title), show_value: shown("showValue"), kind, points: 96,
      ymin: finite(item?.chartMin, null), ymax: finite(item?.chartMax, null),
      show_grid: variant !== "spark" && shown("showGrid"), show_axis: false, show_x: false, show_range: false,
      show_points: variant === "line" && shown("showPoints"), ...colors,
    }, { series: slot });
  }
  if (type === "signal") {
    const active = typeof item?.resolvedActive === "boolean" ? item.resolvedActive : !["off", "inactive"].includes(variant);
    const icon = String(item?.icon || "");
    const props = {
      label: item?.text || item?.label || "Stav", show_label: shown("showLabel"), show_state: shown("showState"),
      show_icon: shown("showIcon") && Boolean(icon), icon: icon || "power", ...colors, c_off: inkName(item?.trackColor || "#111111"),
    };
    if (icon && !widgetIcons()[icon]) {
      const path = panel._widgetIconPathFor?.(icon);
      if (path) props.icon_d = path;
    }
    return widget("toggle_state", props, { value: entityId ? { entityId, attribute, on_mode: "legacy" } : { value: active ? "on" : "off" } });
  }
  return null;
}
