// Vypíše JSON {key: [indexy inků]} pro pixely z argv[2] (soubor s RGB bajty) - protějšek quantize_to_palette.
import fs from "node:fs";
import { quantizeExtendedPixel, PALETTES, INKS } from "../custom_components/dratek_eink/frontend/panel/panel-palettes.js";
const data = fs.readFileSync(process.argv[2]);
const out = {};
for (const key of ["bwrgby", "bwrgbyo"]) {
  const names = PALETTES[key]; const res = [];
  for (let i = 0; i < data.length; i += 3) {
    const c = quantizeExtendedPixel(data[i], data[i + 1], data[i + 2], key);
    res.push(c.join(","));
  }
  out[key] = res;
}
console.log(JSON.stringify(out));
