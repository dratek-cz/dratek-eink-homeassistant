// QA výběru widgetů v editoru (Playwright, harness): hledání, kategorie, velikost a motiv na kartě, přidání klepnutím,
// přetažením, klávesnice, "nechat otevřené", základní prvky a starší bloky. Vypíše jen nálezy.
//   PLAYWRIGHT_CORE=/cesta/playwright-core/index.mjs node tests/qa_picker.mjs
import { start } from "./qa_lib.mjs";

const CONFIGS = [[1400, 900, "cs", "light"], [820, 1100, "cs", "dark"], [390, 844, "en", "dark"], [2000, 1000, "en", "light"]];
const s = await start();
const findings = [];
for (const [vw, vh, lang, mode] of CONFIGS) {
  const cfg = `${vw}/${lang}/${mode}`;
  const note = (t) => findings.push(`${cfg}: ${t}`);
  const page = await s.open(vw, vh);
  const R = (fn, arg) => page.evaluate(fn, arg);
  const sel = (q) => `[data-e3p] ${q}`;
  try {
    await R(async ([lang, mode]) => { const p = document.querySelector("dratek-eink-panel"); p._setUiLanguage(lang); p._setThemePreference(mode); window.__q = await import("/tests/qa_editor.js?t=" + Date.now()); await window.__q.open({ template: "presence", blank: true }); }, [lang, mode]);
    await page.waitForTimeout(500);
    const root = () => `document.querySelector("dratek-eink-panel").shadowRoot`;
    const open = async () => { if (!(await R(() => !!document.querySelector("dratek-eink-panel").shadowRoot.querySelector("[data-e3p]")))) { await R(() => document.querySelector("dratek-eink-panel").shadowRoot.querySelector("[data-e3-act=add]").click()); await page.waitForTimeout(500); } };
    const count = (q) => R((q) => document.querySelector("dratek-eink-panel").shadowRoot.querySelectorAll(q).length, q);
    const visible = (q) => R((q) => [...document.querySelector("dratek-eink-panel").shadowRoot.querySelectorAll(q)].filter((e) => !e.hidden && e.getClientRects().length).length, q);
    await open();
    if ((await count(".e3p-card")) < 20) note("v katalogu je méně než 20 karet");
    const scanOpen = await R(() => window.__q.scan()); if (scanOpen.length) note(`sken výběru: ${JSON.stringify(scanOpen.slice(0, 3))}`);
    // doporučené nahoře
    const firstSection = await R(() => document.querySelector("dratek-eink-panel").shadowRoot.querySelector(".e3p-sec")?.dataset.e3pSec);
    if (firstSection !== "featured") note(`první sekce není Nejpoužívanější (${firstSection})`);
    // hledání
    await page.fill("[data-e3p-search]", lang === "en" ? "battery" : "baterie");
    await page.waitForTimeout(250);
    const hits = await visible(".e3p-card");
    if (hits < 1 || hits > 3) note(`hledání "baterie": ${hits} karet`);
    await page.fill("[data-e3p-search]", "zzzzqq"); await page.waitForTimeout(200);
    if ((await visible("[data-e3p-none]")) !== 1) note("hledání bez výsledku nehlásí nic nenalezeno");
    await page.fill("[data-e3p-search]", lang === "en" ? "rectangle" : "obdélník"); await page.waitForTimeout(250);
    if ((await visible("[data-e3p-extra] .e3-tile")) < 1) note("hledání nenašlo základní prvek (obdélník)");
    await page.fill("[data-e3p-search]", ""); await page.waitForTimeout(200);
    // kategorie
    const cats = await R(() => [...document.querySelector("dratek-eink-panel").shadowRoot.querySelectorAll("[data-e3p-cat]")].map((b) => b.dataset.e3pCat));
    if (cats.length < 8) note(`kategorií ${cats.length}`);
    await R(() => document.querySelector("dratek-eink-panel").shadowRoot.querySelector('[data-e3p-cat="energy"]').click()); await page.waitForTimeout(700);
    const active = await R(() => document.querySelector("dratek-eink-panel").shadowRoot.querySelector(".e3p-nav-item.is-on")?.dataset.e3pCat);
    if (active !== "energy") note(`aktivní kategorie po kliknutí: ${active}`);
    // velikost a motiv na kartě
    const before = await R(() => { const c = document.querySelector("dratek-eink-panel").shadowRoot.querySelector('.e3p-card[data-e3p-card="big_value"]'); return { vb: c.querySelector("svg").getAttribute("viewBox"), p: JSON.parse(c.querySelector(".e3p-main").dataset.templateEditorPreset) }; });
    await R(() => { const c = document.querySelector("dratek-eink-panel").shadowRoot.querySelector('.e3p-card[data-e3p-card="big_value"]'); c.querySelector('[data-e3p-size="l"]').click(); c.querySelector('[data-e3p-theme="dark"]').click(); });
    await page.waitForTimeout(250);
    const after = await R(() => { const c = document.querySelector("dratek-eink-panel").shadowRoot.querySelector('.e3p-card[data-e3p-card="big_value"]'); return { vb: c.querySelector("svg").getAttribute("viewBox"), p: JSON.parse(c.querySelector(".e3p-main").dataset.templateEditorPreset), dark: /fill="#000000"/.test(c.querySelector("svg").innerHTML) }; });
    if (before.vb === after.vb) note("přepnutí velikosti nezměnilo náhled");
    if (after.p.props.theme !== "dark" || !after.dark) note("přepnutí motivu nezměnilo náhled/předvolbu");
    if (!(after.p.w > before.p.w)) note("Velký není větší než Střední");
    // přidání klepnutím = zvolená velikost a motiv; výběr se zavře
    await R(() => document.querySelector("dratek-eink-panel").shadowRoot.querySelector('.e3p-card[data-e3p-card="big_value"] .e3p-main').click());
    await page.waitForTimeout(700);
    const added = await R(() => window.__q.widgets().at(-1));
    if (!added || added.theme !== "dark" || Math.abs(added.w - after.p.w) > 0.5) note(`přidaný widget nemá zvolenou velikost/motiv: ${JSON.stringify(added)}`);
    if (await R(() => !!document.querySelector("dratek-eink-panel").shadowRoot.querySelector("[data-e3p]"))) note("výběr se po přidání nezavřel");
    // klávesnice: otevřít, "/" -> hledání, Esc smaže a zavře
    await open();
    await page.keyboard.press("Escape"); await page.waitForTimeout(250);
    if (await R(() => !!document.querySelector("dratek-eink-panel").shadowRoot.querySelector("[data-e3p]"))) note("Esc nezavřel výběr");
    await open();
    await R(() => document.querySelector("dratek-eink-panel").shadowRoot.querySelector(".e3p-main").focus());
    await page.keyboard.press("/"); await page.waitForTimeout(150);
    if (!(await R(() => document.querySelector("dratek-eink-panel").shadowRoot.activeElement?.matches("[data-e3p-search]")))) note('"/" nepřesunulo fokus do hledání');
    await page.keyboard.press("Escape"); await page.waitForTimeout(250); // prázdné hledání: Esc zavře výběr
    await open();
    await R(() => document.querySelector("dratek-eink-panel").shadowRoot.querySelector(".e3p-main").focus());
    await page.keyboard.press("ArrowRight"); await page.waitForTimeout(100);
    const moved = await R(() => document.querySelector("dratek-eink-panel").shadowRoot.activeElement?.closest?.(".e3p-card")?.dataset.e3pCard);
    if (vw >= 820 && !moved) note("šipka doprava nepřesunula fokus na další kartu");
    const n0 = (await R(() => window.__q.widgets())).length;
    await page.keyboard.press("Enter"); await page.waitForTimeout(600);
    if ((await R(() => window.__q.widgets())).length !== n0 + 1) note("Enter na kartě nepřidal widget");
    // nechat otevřené (jen desktop/tablet nad 900 px)
    if (vw >= 900) {
      await open();
      await R(() => { const k = document.querySelector("dratek-eink-panel").shadowRoot.querySelector("[data-e3p-keep]"); k.checked = true; k.dispatchEvent(new Event("change", { bubbles: true })); });
      const n1 = (await R(() => window.__q.widgets())).length;
      await R(() => document.querySelector("dratek-eink-panel").shadowRoot.querySelector('.e3p-card[data-e3p-card="clock"] .e3p-main').click()); await page.waitForTimeout(700);
      if (!(await R(() => !!document.querySelector("dratek-eink-panel").shadowRoot.querySelector("[data-e3p]")))) note("s volbou 'nechat otevřené' se výběr zavřel");
      if ((await R(() => window.__q.widgets())).length !== n1 + 1) note("s volbou 'nechat otevřené' se widget nepřidal");
      await R(() => { const k = document.querySelector("dratek-eink-panel").shadowRoot.querySelector("[data-e3p-keep]"); k.checked = false; k.dispatchEvent(new Event("change", { bubbles: true })); });
      await page.keyboard.press("Escape"); await page.waitForTimeout(200);
    }
    // přetažení na plátno (jen s myší)
    if (vw >= 900) {
      await open();
      const n2 = (await R(() => window.__q.widgets())).length;
      const from = await R(() => { const r = document.querySelector("dratek-eink-panel").shadowRoot.querySelector('.e3p-card[data-e3p-card="battery"] .e3p-main').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 3 }; });
      const to = await R(() => { const r = document.querySelector("dratek-eink-panel").shadowRoot.querySelector("[data-e3-art]").getBoundingClientRect(); return { x: r.x + r.width * 0.55, y: r.y + r.height * 0.5 }; });
      await page.mouse.move(from.x, from.y); await page.mouse.down(); await page.mouse.move(from.x + 12, from.y + 8, { steps: 4 });
      await page.waitForTimeout(150);
      if (!(await R(() => document.querySelector("dratek-eink-panel").shadowRoot.querySelector("[data-e3p]")?.classList.contains("is-dragging")))) note("při přetahování se výběr neskryl");
      await page.mouse.move(to.x, to.y, { steps: 8 }); await page.mouse.up();
      await page.waitForTimeout(700);
      if ((await R(() => window.__q.widgets())).length !== n2 + 1) note("přetažením se widget nepřidal");
    }
    // základní prvky a starší bloky
    await open();
    await R(() => document.querySelector("dratek-eink-panel").shadowRoot.querySelector('[data-e3p-view="basic"]').click()); await page.waitForTimeout(300);
    const subs = await count("[data-e3p-sub]"); if (subs < 6) note(`základní prvky mají ${subs} podskupin`);
    const e0 = await R(() => document.querySelector("dratek-eink-panel")._templateEditorElements.length);
    await R(() => document.querySelector("dratek-eink-panel").shadowRoot.querySelector('.e3p-legacy [data-template-editor-tool]').click()); await page.waitForTimeout(600);
    if ((await R(() => document.querySelector("dratek-eink-panel")._templateEditorElements.length)) !== e0 + 1) note("základní prvek se nepřidal");
    await open();
    await R(() => document.querySelector("dratek-eink-panel").shadowRoot.querySelector('[data-e3p-view="legacy"]').click()); await page.waitForTimeout(300);
    if ((await count(".e3p-legacy [data-template-editor-tool]")) < 10) note("starší bloky se nezobrazily");
    const e1 = await R(() => document.querySelector("dratek-eink-panel")._templateEditorElements.length);
    await R(() => document.querySelector("dratek-eink-panel").shadowRoot.querySelector('.e3p-legacy [data-template-editor-tool]').click()); await page.waitForTimeout(600);
    if ((await R(() => document.querySelector("dratek-eink-panel")._templateEditorElements.length)) !== e1 + 1) note("starší blok se nepřidal");
    if (await R(() => window.__q.brokenWidgets())) note("widget vykreslen jako chyba");
  } catch (error) { note(`výjimka: ${String(error).slice(0, 220)}`); }
  if (page.errors.length) note(`chyby stránky: ${JSON.stringify(page.errors.slice(0, 3))}`);
  await page.close();
}
await s.stop();
console.log(findings.length ? findings.join("\n") : "bez nálezů");
