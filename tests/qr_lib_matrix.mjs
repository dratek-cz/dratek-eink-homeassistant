// Matice QR z knihovny frontend/qrcode-generator.js (referenční výsledek pro tests/test_qr_code.py a qr.js).
import path from "node:path";
import { fileURLToPath } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url));
const lib = (await import(path.resolve(here, "..", "custom_components", "dratek_eink", "frontend", "qrcode-generator.js"))).default;
let input = ""; for await (const c of process.stdin) input += c;
const { items } = JSON.parse(input);
const out = items.map(([text, level]) => { const q = lib(0, level); q.addData(text, "Byte"); q.make(); const n = q.getModuleCount(); const rows = []; for (let r = 0; r < n; r++) { const row = []; for (let c = 0; c < n; c++) row.push(q.isDark(r, c) ? 1 : 0); rows.push(row); } return rows; });
process.stdout.write(JSON.stringify(out));
