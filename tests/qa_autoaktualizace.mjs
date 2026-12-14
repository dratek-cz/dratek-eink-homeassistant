import { start } from "./lib.mjs";
import { setup, job, ADDR } from "./odl.mjs";
const S = await start();
const out = [];
const ok = (n, c) => { out.push((c ? "OK   " : "FAIL ") + n); };
try {
  const page = await setup(S, 1400, 900);
  const P = (fn, arg) => page.evaluate(fn, arg);
  await P(() => {
    const p = document.querySelector("dratek-eink-panel");
    window.__autos = []; window.__autoFail = false;
    const prev = p._hass.callWS;
    p._hass.callWS = async (msg) => {
      if (msg.type === "dratek_eink/automations/list") { if (window.__autoFail) throw new Error("boom"); return { automations: JSON.parse(JSON.stringify(window.__autos)) }; }
      return prev(msg);
    };
    p._automations = []; p._detailTab = "refresh"; p._render(); p._paint();
  });
  const text = () => P(() => document.querySelector("dratek-eink-panel").shadowRoot.querySelector("#detailPanel-refresh")?.innerText || "");
  const tab = () => P(() => document.querySelector("dratek-eink-panel").shadowRoot.querySelector("#detailTab-refresh small")?.innerText || "");
  let t = await text(); ok("start: 'Zatím se displej sám neaktualizuje' + Nastavit údaje", /Zatím se displej sám neaktualizuje/.test(t) && /Nastavit údaje/.test(t));
  // send the weather template
  await P(() => document.querySelector("dratek-eink-panel")._sendDisplayTemplatePreview());
  await page.waitForTimeout(600);
  const sent = await P(() => window.__sends);
  ok("send went out", sent >= 1);
  // still queued -> pending message
  await P(() => { window.__setJobs([{ id: "j9", address: "FF:FF:92:81:40:88", status: "writing", operation: "design", created_at: Date.now()/1000, log: [] }]); });
  await P(() => document.querySelector("dratek-eink-panel")._loadQueue(true));
  t = await text(); const exp = await P(() => JSON.stringify(document.querySelector("dratek-eink-panel")._autoExpect));
  console.log("expect after send:", exp);
  const hadAuto = /AUTO/.test(exp) || exp.includes("pending");
  ok("pending state while the write runs", /zapnou po dokončení odeslání/.test(t) || !hadAuto);
  console.log("TEXT pending:", t.replace(/\n+/g, " | ").slice(0, 200), "| TAB:", await tab());
  // job done + backend record
  await P(() => { window.__autos = [{ address: "FF:FF:92:81:40:88", enabled: true, refresh_interval_seconds: 600, refresh_trigger_mode: "both", template_ids: ["weather"] }]; window.__setJobs([{ id: "j9", address: "FF:FF:92:81:40:88", status: "succeeded", operation: "design", created_at: Date.now()/1000, finished_at: Date.now()/1000, log: [] }]); });
  await P(() => document.querySelector("dratek-eink-panel")._loadQueue(true));
  await page.waitForTimeout(500);
  t = await text();
  console.log("TEXT done:", t.replace(/\n+/g, " | ").slice(0, 300), "| TAB:", await tab());
  ok("after job: shows enabled automation", /Zapnuto/.test(t) && !/Zatím se displej sám neaktualizuje/.test(t));
  ok("tab note 'Zapnuto · …'", /Zapnuto/.test(await tab()));
  // error case: job succeeded but no record
  await P(() => { const p = document.querySelector("dratek-eink-panel"); window.__autos = []; p._automations = []; p._autoExpectStart("FF:FF:92:81:40:88"); window.__setJobs([{ id: "j10", address: "FF:FF:92:81:40:88", status: "succeeded", operation: "design", created_at: Date.now()/1000, log: [] }]); });
  await P(async () => { const p = document.querySelector("dratek-eink-panel"); await p._loadQueue(true); await p._loadAutomations(true); });
  await page.waitForTimeout(300);
  t = await text();
  ok("error: message + retry button", /Odeslání proběhlo, ale automatické aktualizace se nepodařilo zapnout/.test(t) && /Zkusit znovu zapnout/.test(t));
  console.log("TEXT err:", t.replace(/\n+/g, " | ").slice(0, 300));
  // retry -> resends and later fixes
  await P(() => { window.__sends = 0; });
  await page.click("[data-auto-retry]").catch(async () => { await P(() => document.querySelector("dratek-eink-panel").shadowRoot.querySelector("[data-auto-retry]").click()); });
  await page.waitForTimeout(900);
  ok("retry resends template (no record)", (await P(() => window.__sends)) >= 1);
  // static template: no expectation, explanation
  await P(() => { const p = document.querySelector("dratek-eink-panel"); p._autoExpect = {}; p._automations = []; window.__autos = []; p._render(); p._paint(); });
  console.log("errors:", page.errors);
  ok("no page errors", page.errors.length === 0);
  await page.close();
} catch (e) { out.push("EXC " + e.stack); }
await S.stop();
console.log(out.join("\n"));
