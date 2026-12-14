// Vykreslí widgety interpretem engine.js (Node, bez DOM). Vstup (stdin): {"cases":[{widget,element,ctx}]}, výstup: JSON pole SVG.
// Používá tests/test_widget_engine.py a widgets_sheet.py (parita JS x Python).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = path.resolve(here, "..", "custom_components", "dratek_eink", "frontend", "widgets");
const engine = await import(path.join(dir, "engine.js"));
engine.setIcons(JSON.parse(fs.readFileSync(path.join(dir, "icons.json"), "utf8")));
const specs = {};
// The specs of the current interpreter live in widgets/v2 (the same ones the panel and
// widget_specs.py load); only the icon catalogue stays one level up.
const specDir = path.join(dir, "v2");
for (const file of fs.readdirSync(specDir)) {
  if (!file.endsWith(".json") || ["icons.json", "index.json"].includes(file)) continue;
  const spec = JSON.parse(fs.readFileSync(path.join(specDir, file), "utf8"));
  specs[spec.id] = spec;
}
let input = "";
for await (const chunk of process.stdin) input += chunk;
const { cases } = JSON.parse(input);
process.stdout.write(JSON.stringify(cases.map((c) => engine.renderWidget(c.spec || specs[c.widget], c.element || {}, c.ctx || {}))));
