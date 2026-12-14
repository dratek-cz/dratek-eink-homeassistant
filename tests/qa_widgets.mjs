// QA editoru šablon s widgety (Playwright, harness). Spuštění z adresáře s playwright-core (NODE_PATH):
//   QA_ROOT=/cesta/k/repu node tests/qa_widgets.mjs [rychle]
// Pro každou kombinaci (okno, plátno, paleta, jazyk, režim): vloží widgety, skenuje rozvržení editoru, přesun a změna velikosti tažením,
// navázání entity, změna motivu, vrácení/znovu, export a import šablony se widgety, uložení a znovuotevření. Vypíše jen nálezy.
import { start } from "./qa_lib.mjs";

const CONFIGS = [
  // [šířka okna, výška okna, plátno, paleta, jazyk, režim]
  [1400, 900, "wide", "bwr", "cs", "light"],
  [1400, 900, "large", "bwry", "cs", "dark"],
  [2000, 1000, "large", "coloro", "en", "light"],
  [820, 1100, "narrow", "bw", "cs", "light"],
  [390, 844, "wide", "bwr", "en", "dark"],
  [390, 844, "large-portrait", "color", "cs", "light"],
];
const WIDGETS = ["big_value", "weather_now", "list_values", "forecast", "qr_code", "spot_price"];
const quick = process.argv.includes("rychle");
const s = await start();
const findings = [];
const note = (cfg, text) => findings.push(`${cfg.join("/")}: ${text}`);
for (const cfg of (quick ? CONFIGS.slice(0, 2) : CONFIGS)) {
  const [vw, vh, canvas, pal, lang, mode] = cfg;
  const page = await s.open(vw, vh);
  const R = (fn, arg) => page.evaluate(fn, arg);
  try {
    await R(async ([pal, lang, mode, canvas]) => {
      globalThis.__DRATEK_V2_PALETTE = pal;
      const p = document.querySelector("dratek-eink-panel");
      p._setUiLanguage(lang);
      p._setThemePreference(mode);
      p._templateDesignerViewport = canvas;
      window.__q = await import("/tests/qa_editor.js?t=" + Date.now());
      await window.__q.open({ template: "presence", blank: true });
    }, [pal, lang, mode, canvas]);
    await page.waitForTimeout(500);
    const scan = async (label) => { const r = await R(() => window.__q.scan()); if (r.length) note(cfg, `${label}: ${JSON.stringify(r.slice(0, 4))}`); };
    await scan("prázdný editor");
    await R(() => document.querySelector("dratek-eink-panel").shadowRoot.querySelector("[data-e3-act=add]").click());
    await page.waitForTimeout(500); await scan("galerie");
    for (const id of WIDGETS) { if (!(await R((id) => window.__q.addWidget(id), id))) note(cfg, `chybí dlaždice ${id}`); await scan(`vložen ${id}`); }
    const widgets = await R(() => window.__q.widgets());
    if (widgets.length !== WIDGETS.length) note(cfg, `vloženo ${widgets.length} z ${WIDGETS.length}`);
    if (await R(() => window.__q.brokenWidgets())) note(cfg, "widget vykreslen jako chyba");
    // přesun a změna velikosti tažením (poslední vložený widget je vybraný)
    const box = await R(() => { const r = document.querySelector("dratek-eink-panel").shadowRoot; const el = r.querySelector("[data-e3-art] .template-overlay.is-selected"); const b = el.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; });
    const before = (await R(() => window.__q.widgets())).at(-1);
    await page.mouse.move(box.x, box.y); await page.mouse.down(); await page.mouse.move(box.x - 40, box.y - 30, { steps: 5 }); await page.mouse.up(); await page.waitForTimeout(250);
    const moved = (await R(() => window.__q.widgets())).at(-1);
    if (moved.x === before.x && moved.y === before.y) note(cfg, "přesun tažením nezměnil polohu");
    const h = await R(() => { const e = document.querySelector("dratek-eink-panel").shadowRoot.querySelector('[data-e3-h="se"]'); if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; });
    if (h) {
      await page.mouse.move(h.x, h.y); await page.mouse.down(); await page.mouse.move(h.x + 30, h.y + 20, { steps: 5 }); await page.mouse.up(); await page.waitForTimeout(250);
      const sized = (await R(() => window.__q.widgets())).at(-1);
      if (sized.w === moved.w && sized.h === moved.h) note(cfg, "změna velikosti tažením nezměnila rozměr");
    } else note(cfg, "chybí úchyt změny velikosti");
    // vazba entity, motiv, vrátit/znovu
    const entity = await R(() => Object.keys(document.querySelector("dratek-eink-panel")._hass.states).find((id) => id.startsWith("sensor.")));
    await R((id) => { const p = document.querySelector("dratek-eink-panel"); p._selectedTemplateEditorElementId = p._templateEditorElements.find((e) => e.widget === "big_value").id; p._render(); p._paint(); return id; }, entity);
    await page.waitForTimeout(300);
    await R((id) => document.querySelector("dratek-eink-panel")._e3wSetEntity("value", id), entity);
    await R(() => document.querySelector("dratek-eink-panel").shadowRoot.querySelector('[data-e3w-theme="bold"]')?.click());
    await page.waitForTimeout(300);
    if ((await R(() => window.__q.widgets())).find((w) => w.widget === "big_value")?.theme !== "bold") note(cfg, "motiv se nezměnil");
    await R(() => document.querySelector("dratek-eink-panel").shadowRoot.querySelector("[data-e3-act=undo]").click()); await page.waitForTimeout(200);
    await R(() => document.querySelector("dratek-eink-panel").shadowRoot.querySelector("[data-e3-act=redo]").click()); await page.waitForTimeout(200);
    await scan("panel widgetu");
    // export a import šablony se widgety
    const countBefore = (await R(() => window.__q.widgets())).length;
    const [download] = await Promise.all([page.waitForEvent("download", { timeout: 5000 }), R(() => { const r = document.querySelector("dratek-eink-panel").shadowRoot; r.querySelector("[data-e3-act=menu]").click(); r.querySelector("[data-e3-act=export]").click(); })]);
    const fs = await import("node:fs");
    const file = await download.path();
    const exported = JSON.parse(fs.readFileSync(file, "utf8"));
    const els = exported.template?.editor_elements || [];
    if (els.filter((e) => e.type === "widget" && e.widget && e.props).length !== countBefore) note(cfg, "export nezachoval všechny widgety");
    await page.setInputFiles("#e3ImportFile", file).catch(() => R(() => 0));
    await page.waitForTimeout(600);
    const after = (await R(() => window.__q.widgets())).length;
    if (after !== countBefore * 2) note(cfg, `import: ${after} místo ${countBefore * 2} widgetů`);
    if (await R(() => window.__q.brokenWidgets())) note(cfg, "po importu widget vykreslen jako chyba");
    // uložení do seznamu šablon a znovuotevření (uložená šablona projde JSON, jako by přišla z úložiště HA, a vykreslí se znovu)
    await R(() => document.querySelector("dratek-eink-panel")._e3Save?.());
    await page.waitForTimeout(1000);
    const reopen = await R(() => {
      const p = document.querySelector("dratek-eink-panel");
      const widgetsOf = (list) => (list || []).filter((e) => e.type === "widget").map((e) => [e.widget, e.props, e.bindings]);
      const live = JSON.stringify(widgetsOf(p._templateEditorElements));
      const stored = (p._userDisplayTemplates || []).at(-1);
      if (!stored) return { error: "šablona se neuložila do seznamu" };
      const copy = JSON.parse(JSON.stringify(stored));
      const same = JSON.stringify(widgetsOf(copy.editor_elements)) === live;
      delete copy.preview_template_id; delete copy.base_template_id; // bez uloženého náhledu se kreslí živě z prvků
      const html = p._renderUserDisplayTemplateCatalogPreview(copy);
      const svgCount = (html.match(/template-component-visual/g) || []).length;
      return { same, svgCount, broken: /Chyba widgetu|Widget\?/.test(html), expected: widgetsOf(copy.editor_elements).length };
    });
    if (reopen.error) note(cfg, reopen.error);
    else {
      if (!reopen.same) note(cfg, "uložená šablona nemá stejné widgety");
      if (reopen.svgCount !== reopen.expected) note(cfg, `náhled uložené šablony: ${reopen.svgCount} z ${reopen.expected} widgetů`);
      if (reopen.broken) note(cfg, "náhled uložené šablony obsahuje chybový widget");
    }
    // přesný náhled
    await R(() => { const r = document.querySelector("dratek-eink-panel").shadowRoot; r.querySelector("[data-e3-act=menu]").click(); r.querySelector("[data-e3-act=precise]").click(); });
    await page.waitForTimeout(1500); await scan("přesný náhled");
  } catch (error) { note(cfg, `výjimka: ${String(error).slice(0, 200)}`); }
  if (page.errors.length) note(cfg, `chyby stránky: ${JSON.stringify(page.errors.slice(0, 3))}`);
  await page.close();
}
// Fáze 2: čtyři displeje (model, paleta a velikost zařízení) - widgety musí použít jen barvy palety displeje
const DISPLAYS = [
  ["EPA LCD 296x128 BWR", "bwr", 43, "wide"], ["EPA LCD 400x300 BWRY", "bwry", 46, "large"],
  ["EPA LCD 800x480 BWRGBYO ZP", "bwrgbyo", 4408, "large"], ["TFT LCD 168x384 BWR", "bwr", 386, "narrow"],
];
const ALLOWED = { bwr: ["#e31b1b"], bwry: ["#e31b1b", "#f4c400"], bwrgbyo: ["#e31b1b", "#f4c400", "#1a8f3c", "#1c4fa0", "#f07800"] };
const ALL_COLORS = ["#e31b1b", "#f4c400", "#1a8f3c", "#1c4fa0", "#f07800"];
for (const [model, palette, sdk, canvas] of DISPLAYS) {
  const cfg = ["virtuální", model, canvas];
  const page = await s.open(1400, 900);
  const R = (fn, arg) => page.evaluate(fn, arg);
  try {
    await R(async ([model, palette, sdk, canvas]) => {
      globalThis.__DRATEK_V2_PALETTE = undefined;
      const p = document.querySelector("dratek-eink-panel");
      window.__q = await import("/tests/qa_editor.js?t=" + Date.now());
      await window.__q.open({ template: "presence", blank: true });
      p._result.devices[0] = { ...p._result.devices[0], model, palette, palette_send: palette, sdk_type: sdk };
      p._templateDesignerViewport = canvas;
      p._render(); p._paint();
    }, [model, palette, sdk, canvas]);
    await page.waitForTimeout(500);
    for (const id of ["weather_now", "battery", "spot_price", "device_state", "forecast"]) await R((id) => window.__q.addWidget(id), id);
    const colors = await R(() => [...document.querySelector("dratek-eink-panel").shadowRoot.querySelectorAll("[data-e3-art] svg.template-component-visual")].map((s) => s.innerHTML.toLowerCase()).join(" "));
    const used = ALL_COLORS.filter((c) => colors.includes(c));
    const bad = used.filter((c) => !(ALLOWED[palette] || []).includes(c));
    if (bad.length) note(cfg, `widgety použily barvy mimo paletu ${palette}: ${bad.join(", ")}`);
    if (palette === "bwr" && !used.includes("#e31b1b")) note(cfg, "BWR displej bez červené (widgety vypadají bez akcentu)");
    if (await R(() => window.__q.brokenWidgets())) note(cfg, "widget vykreslen jako chyba");
    const r = await R(() => window.__q.scan()); if (r.length) note(cfg, `sken: ${JSON.stringify(r.slice(0, 3))}`);
  } catch (error) { note(cfg, `výjimka: ${String(error).slice(0, 200)}`); }
  if (page.errors.length) note(cfg, `chyby stránky: ${JSON.stringify(page.errors.slice(0, 3))}`);
  await page.close();
}
await s.stop();
console.log(findings.length ? findings.join("\n") : "bez nálezů");
