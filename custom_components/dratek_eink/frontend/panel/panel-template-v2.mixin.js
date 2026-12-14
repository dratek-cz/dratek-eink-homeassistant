// Vykreslení šablon "Nová kolekce" (v2). Připojuje do panelu jediný nový blok
// (`v2`) a detekci palety; ostatní (rozložení, náhled, odeslání, kvantizace)
// zůstává beze změny. Viz design-proposal/templates-v2/DESIGN-SABLONY.md.
import { makeCtx, resolvePalette } from "./templates-v2/kit.js";
import { V2_DRAWERS } from "./templates-v2/index.js";

export const templateV2Mixin = {

  // Řádek { v2: { id, icons, data } } - data jsou čistá data (řádky se klonují přes
  // structuredClone, funkce by ho shodila), kreslení je ve V2_DRAWERS podle id.
  // Živé bloky (data-template-block) uvnitř šablony v2: kreslicí funkce je zaregistruje
  // v context.live; sem se vrátí jejich obdélníky, aby je automatické obnovování
  // (panel-devices: _templateAutomationGraphicBinding) našlo stejně jako u starších šablon.
  _v2LiveBoxes(row, width, height) {
    const spec = row?.v2;
    const draw = spec && V2_DRAWERS[spec.id];
    if (!draw) return {};
    try {
      const data = spec.data || {};
      const context = makeCtx(this, Math.round(width), Math.round(height), { dark: !!data.dark, id: spec.id });
      draw(context, data);
      return context.live;
    } catch (_error) {
      return {};
    }
  },

  _blockV2(row, box) {
    const spec = row?.v2;
    const draw = spec && V2_DRAWERS[spec.id];
    if (!draw) return "";
    const width = Math.max(1, Math.round(box.w));
    const height = Math.max(1, Math.round(box.h));
    try {
      const data = spec.data || {};
      const context = makeCtx(this, width, height, { dark: !!data.dark, id: spec.id });
      if (context.dark) context.rect(0, 0, width, height, context.bg);
      if (spec.id !== "v2_label") context.ribbon(spec.id);
      draw(context, data);
      const sink = globalThis.__DRATEK_V2_AUDIT;
      if (Array.isArray(sink)) sink.push({ id: spec.id, w: width, h: height, pal: context.pal, issues: context.audit() });
      return `<g data-v2="${spec.id}" transform="translate(${Math.round(box.x)},${Math.round(box.y)})">${context.markup()}</g>`;
    } catch (error) {
      // Chyba v jedné šabloně nesmí shodit celý panel: vykreslí se prázdná plocha.
      if (Array.isArray(globalThis.__DRATEK_V2_AUDIT)) globalThis.__DRATEK_V2_AUDIT.push({ id: spec.id, w: box.w, h: box.h, pal: "?", issues: [`výjimka: ${error?.stack || error}`] });
      return "";
    }
  },
};
