// playwright-core: nainstalovaný vedle skriptu, jinak cesta v PLAYWRIGHT_CORE (např. /cesta/node_modules/playwright-core/index.mjs)
const { chromium } = await import(process.env.PLAYWRIGHT_CORE || "playwright-core");
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
export const ROOT = process.env.QA_ROOT || "/data/projects/aktivni/dratek-eink-redesign";
const types = { ".html":"text/html", ".js":"text/javascript", ".mjs":"text/javascript", ".css":"text/css", ".png":"image/png", ".json":"application/json", ".ttf":"font/ttf", ".svg":"image/svg+xml", ".webp":"image/webp", ".woff2":"font/woff2" };
export async function start() {
  const srv = http.createServer((req,res)=>{ const u = decodeURIComponent(req.url.split("?")[0]); const f = path.join(ROOT,u); if(!f.startsWith(ROOT)||!fs.existsSync(f)||fs.statSync(f).isDirectory()){res.writeHead(404);res.end();return;} res.writeHead(200,{"Content-Type":types[path.extname(f)]||"application/octet-stream","Cache-Control":"no-store"}); fs.createReadStream(f).pipe(res); });
  await new Promise((r)=>srv.listen(0,"127.0.0.1",r));
  const port = srv.address().port;
  const b = await chromium.launch({ headless:true, executablePath: process.env.QA_CHROMIUM || process.env.HOME+"/.cache/ms-playwright/chromium_headless_shell-1148/chrome-linux/headless_shell", args:["--no-sandbox","--disable-dev-shm-usage"] });
  const url = `http://127.0.0.1:${port}/tests/dratek-eink-panel-harness.html`;
  const open = async (w,h,query="") => {
    const page = await b.newPage({ viewport:{ width:w, height:h } });
    page.errors = [];
    page.on("pageerror", e=>page.errors.push("pageerror "+e.message));
    page.on("console", m=>{ if (m.type()==="error") page.errors.push("console "+m.text().slice(0,200)); });
    await page.goto(url+query); await page.waitForTimeout(2500);
    return page;
  };
  return { b, srv, port, url, open, stop: async()=>{ await b.close(); srv.close(); } };
}
