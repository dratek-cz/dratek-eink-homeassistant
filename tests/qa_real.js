// Puts the user's real display (FF:FF:92:81:40:88, 296x128 BWR, "testovací gateway", look "Domácnost / 3 osoby")
// into the harness and opens its detail. Usage: await (await import("/tests/qa_real.js?t="+Date.now())).open()
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export async function open(opts = {}) {
  document.body.style.paddingLeft = (opts.sidebar || 0) + "px";
  if (opts.sidebar && !document.getElementById("qa-sidebar")) { const sb = document.createElement("div"); sb.id = "qa-sidebar"; sb.style.cssText = `position:fixed;left:0;top:0;bottom:0;width:${opts.sidebar}px;background:#1c1c1c;z-index:5`; document.body.appendChild(sb); }
  const p = document.querySelector("dratek-eink-panel");
  p._scan = async () => {};
  const address = "FF:FF:92:81:40:88";
  const base = JSON.parse(JSON.stringify(p._result.devices[0]));
  const device = { ...base, address, physical_code: "92.81.40.88", display_name: "testovací gateway", model: "EPA LCD 296x128 BWR", sdk_type: 51, virtual: false, palette: "bwr", palette_send: "bwr", palette_assumed: false, battery_percent: 85, rssi: -62,
    preferred_path: { type: "gateway", id: "gateway-workshop", name: "dratek-eink-gateway", rssi: -62 }, paths: [{ type: "gateway", id: "gateway-workshop", name: "dratek-eink-gateway", rssi: -62 }] };
  p._result = { ...p._result, devices: [device] };
  p._deviceDrafts = { ...p._deviceDrafts, [address]: { width: 296, height: 128, background_color: "white", invert_colors: false, preview_updated_at: Date.now(), preview_width: 296, preview_height: 128, preview_orientation: "landscape", sent_template_ids: ["presence"],
    template_config: { assignments: ["presence"], selected_primary: "presence", orientation: "landscape", layout: "single", bindings: {}, editor_elements: [], element_adjustments: {}, formats: { primary: "wide" }, sizes: { primary: "large" }, placements: {} } } };
  p._automations = [{ address, enabled: true, refresh_interval_seconds: 600, refresh_trigger_mode: "both", entity_ids: [] }];
  p._activeTab = "devices"; p._render(); await wait(300);
  if (opts.overview) { p._activeTab = "devices"; p._render(); await wait(500); p.shadowRoot.querySelector(".system-alert-stack")?.remove(); return "overview"; }
  await p._openDisplaySettings(address); await wait(1500);
  p._galCat = "all"; p._render(); p._paint(); await wait(400); // galerie šablon: kategorie „Všechny“, ať je v DOM každá karta
  p.shadowRoot.querySelector(`[data-display-template-select="${opts.template || "presence"}"]`)?.click(); await wait(1000);
  if (opts.portrait) { p.shadowRoot.querySelector('[data-template-orientation="portrait"]')?.click(); await wait(1200); }
  p.shadowRoot.querySelector(".system-alert-stack")?.remove();
  return "ok";
}
