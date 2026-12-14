"""Přehledové listy widgetů: skutečný Python renderer -> resvg -> kvantizace na paletu -> koláž PNG.

    PYTHONPATH=<pylib> python3 tests/widgets_sheet.py OUT.png [--widgets a,b] [--sizes 148x64,296x128] [--pals bw,bwr,bwry,color] [--theme simple] [--scale 2]
Řádek = widget x velikost, sloupec = paleta. Používá stejné vstupy jako testy parity (vzorová data widgetu).
"""
from __future__ import annotations

import argparse
import importlib
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import meteoradar_fakes as F  # noqa: E402
from PIL import Image, ImageDraw  # noqa: E402

F.load_package()
engine = importlib.import_module("dratek_eink.widget_engine")
specs_mod = importlib.import_module("dratek_eink.widget_specs")
svg_render = importlib.import_module("dratek_eink.svg_render")
render = importlib.import_module("dratek_eink.render")

PAL_RGB = {
    "bw": [(0, 0, 0), (255, 255, 255)],
    "bwr": [(0, 0, 0), (255, 255, 255), (220, 20, 12)],
    "bwry": [(0, 0, 0), (255, 255, 255), (220, 20, 12), (244, 196, 0)],
    "color": [(0, 0, 0), (255, 255, 255), (220, 20, 12), (244, 196, 0), (26, 143, 60), (28, 79, 160)],
}


def quantize(image: Image.Image, pal: str) -> Image.Image:
    """The real pipeline quantiser (render.quantize_to_palette), so the sheet shows what a display gets."""
    return render.quantize_to_palette(image, {"color": "bwrgby"}.get(pal, pal))


def raster(svg: str, w: int, h: int, pal: str) -> Image.Image:
    inner = svg.replace(' xmlns="http://www.w3.org/2000/svg"', "", 1)
    doc = f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}"><rect width="{w}" height="{h}" fill="#ffffff"/>{inner}</svg>'
    image = svg_render.rasterize_svg(doc, w, h, background="#ffffff")
    return quantize(image, pal)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("out")
    ap.add_argument("--widgets", default="")
    ap.add_argument("--sizes", default="96x48,148x64,296x128,160x160")
    ap.add_argument("--pals", default="bw,bwr,bwry,color")
    ap.add_argument("--theme", default="simple")
    ap.add_argument("--scale", type=float, default=2)
    ap.add_argument("--variant", default="")
    a = ap.parse_args()
    specs = specs_mod.load_specs()
    ids = [i for i in a.widgets.split(",") if i] or list(specs)
    sizes = [tuple(int(v) for v in s.split("x")) for s in a.sizes.split(",")]
    pals = a.pals.split(",")
    cells: list[list[Image.Image]] = []
    labels: list[str] = []
    for wid in ids:
        for (w, h) in sizes:
            row = []
            for pal in pals:
                element = {"props": {"theme": a.theme}}
                if a.variant:
                    element["props"].update(dict(kv.split("=") for kv in a.variant.split(",")))
                svg = engine.render_widget(specs[wid], element, {"w": w, "h": h, "pal": pal, "preview": True, "now": specs_mod.SAMPLE_NOW})
                row.append(raster(svg, w, h, pal))
            cells.append(row)
            labels.append(f"{wid} {w}x{h}")
    s = a.scale
    gap, label_h = 10, 14
    col_w = [int(max(r[i].width for r in cells) * s) for i in range(len(pals))]
    total_w = sum(col_w) + gap * (len(pals) + 1)
    total_h = int(sum(max(i.height for i in r) * s + label_h + gap for r in cells) + gap)
    sheet = Image.new("RGB", (total_w, total_h), (232, 232, 232))
    draw = ImageDraw.Draw(sheet)
    y = gap
    for row, label in zip(cells, labels):
        draw.text((gap, y), label, fill=(60, 60, 60))
        y += label_h
        x = gap
        for i, img in enumerate(row):
            sheet.paste(img.resize((int(img.width * s), int(img.height * s)), Image.NEAREST if s >= 1 else Image.LANCZOS), (x, y))
            x += col_w[i] + gap
        y += int(max(i.height for i in row) * s) + gap
    sheet.save(a.out)
    print(a.out, sheet.size)


main()
