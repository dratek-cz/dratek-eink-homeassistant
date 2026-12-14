// Drives the "Přidat gateway" wizard in the harness with a mocked websocket.
// scenario: none | one | many | error
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const FOUND = {
  none: [],
  one: [{ name: "dratek-eink-gateway", host: "192.168.0.231", server: "dratek-novy.local", firmware: "0.1.76-gateway", gateway_id: "dratek-eink-gateway-aa11", chip: "ESP32", wifi_rssi: -52 }],
  many: [
    { name: "Gateway garáž", host: "192.168.0.232", firmware: "0.1.76-gateway", gateway_id: "g-garage", chip: "ESP32-S3", wifi_rssi: -66 },
    { name: "Gateway dílna", host: "192.168.1.41", firmware: "0.1.125", gateway_id: "gateway-workshop", chip: "ESP32-S3" },
    { name: "Gateway sklep", host: "192.168.0.233", firmware: "0.1.60-gateway", gateway_id: "g-cellar", chip: "ESP32", wifi_rssi: -83 },
  ],
};
export async function run(scenario = "one", step = "find") {
  const p = document.querySelector("dratek-eink-panel");
  const real = p._hass.callWS.bind(p._hass);
  p._hass.callWS = async (msg) => {
    if (msg.type === "dratek_eink/gateways/discover") { await wait(scenario === "error" ? 400 : 1500); return scenario === "error" ? { ok: false, error: "Hledání se nepodařilo (síť neodpovídá).", discovered: [] } : { ok: true, discovered: FOUND[scenario] || [] }; }
    if (msg.type === "dratek_eink/gateways/add") { return { gateway: { id: "gateway-new", name: msg.name, host: msg.host, status: { ok: true, firmware: "0.1.76-gateway", chip: "ESP32", wifi_rssi: -55 } } }; }
    return real(msg);
  };
  p._activeTab = "gateways"; p._gatewaySubtab = "discover"; p._gwStep = step; p._gatewayResult = null; p._gatewayDiscovery = []; p._gwSearching = false;
  p._render(); p._paint(); await wait(300);
  if (step === "find") { const done = p._gwSearch(); await wait(scenario === "error" ? 700 : 600); return { done }; }
  return "ok";
}
