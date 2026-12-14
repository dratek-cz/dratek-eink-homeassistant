// Everything about the "Nákupní seznam" (Shopping list) display template.
//
// It used to be a picture of a shopping list: five hardcoded item names, with
// three text slots that could be pointed at input_text helpers if you wanted
// two of those names to be real. The only genuinely live thing on the page was
// the remaining-items count, because a todo.* entity's state is a number and
// its items are not in its attributes at all - they come back from the
// `todo.get_items` service, the same shape of fetch calendar.js already makes
// for `calendar.get_events`.
//
// Now it makes that fetch. One slot, "Nákupní seznam", takes the todo.* entity
// itself, and the rows below are the list: its real items, unchecked ones
// first, as many as the panel has room to print legibly.
// _blockChecklist fills its grid row by row, so three columns come out reading
// "Mléko, Chléb, Jablka" across the top. Nobody reads a shopping list that way -
// a column is a column - so the items are transposed before they go in, and the
// shared block stays exactly as every other template already knows it.
//
// Columns are filled as evenly as the list divides, longest first, which means
// the cells that end up empty are always the trailing ones of the last rows -
// so writing the transposed items out in row order lands each of them on the
// grid position it was aimed at, with no gap to skip over.
//
// render.py's `todo` slot repeats this for an automatic refresh, which is why
// the binding records `lines` as well as `columns`; tests/test_shopping_list.py
// pins the two together.
export const columnMajor = (items, lines, columns) => {
  if (columns <= 1) return items;
  const slices = [];
  let cursor = 0;
  for (let column = 0; column < columns; column += 1) {
    const size = Math.min(lines, Math.ceil((items.length - cursor) / (columns - column)));
    slices.push(items.slice(cursor, cursor + size));
    cursor += size;
  }
  const ordered = [];
  for (let line = 0; line < lines; line += 1) {
    for (let column = 0; column < columns; column += 1) {
      if (slices[column][line]) ordered.push(slices[column][line]);
    }
  }
  return ordered;
};

import { inset, capOf } from "./kit.js";
import { header } from "./parts.js";


export const template = {
  catalog: {
    id: "shopping",
    number: "17",
    category: "home",
    title: "Nákupní seznam",
    keywords: ["nákup", "seznam", "todo", "úkoly", "potraviny"],
    // The single slot is the list itself. The three text slots this replaced
    // ("Položky", "Splněné", "Počet zbývajících") were only ever a way to get
    // two real names onto a page that could not read the list; a display still
    // bound to them falls back to the sample list until the todo entity is
    // picked, which _suggestTemplateEntity does by itself on any install that
    // has one.
    variables: [
      ["format-list-checks", "Nákupní seznam"],
    ],
  },
  prepared: true,
  setup: {
    summary: "Papírově čistý nákupní lístek: skutečné položky vašeho seznamu z Home Assistantu, nesplněné napřed, odškrtnuté přeškrtnuté.",
    integrations: [
      {
        name: "Nákupní seznam",
        domain: "todo",
        core: true,
        entityPrefixes: ["todo.shopping_list"],
        why: "Klasická vestavěná integrace Home Assistantu - po zapnutí vytvoří entitu todo.shopping_list, ze které se čtou jednotlivé položky.",
      },
      { name: "Místní úkolovník", domain: "todo", core: true, why: "Obecný seznam úkolů přímo v Home Assistantu - vhodný, pokud chcete nákupní seznam nazvat a spravovat sám. Funguje stejně, stačí ho vybrat." },
    ],
    steps: [
      "Přidejte integraci Nákupní seznam (nebo Místní úkolovník) v Nastavení → Zařízení a služby.",
      "V Nastavit vyberte u údaje Nákupní seznam svou entitu todo.* - obvykle ji Drátek najde a předvyplní sám.",
      "Odešlete šablonu do displeje a zapněte automatickou aktualizaci v kartě Automatizace; seznam se pak překresluje sám při každé změně.",
    ],
    note: "Položky se čtou službou todo.get_items. Kolik jich displej ukáže, si šablona spočítá sama z rozměrů panelu - malá cenovka zobrazí několik nejnutnějších ve sloupcích, velký panel celý seznam pod sebou. Nesplněné jsou vždy nahoře; odškrtnuté se doplní jen tam, kde na ně zbylo místo.",
  },
  design: ({ shoppingList }) => {
    const list = shoppingList();
    return [{
      v2: {
        id: "shopping",
        icons: ["cart-outline"],
        data: { name: list.name, items: list.items, remaining: list.remaining, total: list.total },
      },
      h: 1,
      pixelPerfect: true,
    }];
  },
};

// Seznam je živý blok „shopping-list“ (checklist panelu; po obnovení ho znovu načte backend z todo.*).
export function draw(c, d) {
  const g = c.grid();
  const area = inset({ x: 0, y: 0, w: c.w, h: c.h }, g);
  const label = c.fs(10);
  const headH = Math.max(capOf(label), c.iconSize(24));
  header(c, { x: area.x, y: area.y, w: area.w, h: headH }, { icon: "cart-outline", title: "Nákup", right: String(d.name || ""), accent: true });
  const box = { x: area.x, y: area.y + headH + g, w: area.w, h: area.h - headH - g };
  const smallLandscape = c.h <= 160 && c.w >= c.h;
  const lines = Math.max(1, Math.floor(box.h / 17));
  const maxColumns = Math.max(1, Math.min(3, Math.floor(box.w / 84)));
  const items = d.items || [];
  const columns = Math.min(maxColumns, Math.max(1, Math.ceil(items.length / lines)));
  const ordered = columnMajor(items.slice(0, lines * columns), lines, columns);
  const rowsOut = ordered.map((item, index) => ({
    label: item.label,
    done: !!item.done,
    color: !item.done && index === 0 && ordered.length <= 8 ? "red" : undefined,
  }));
  c.live("shopping-list", box, { checklist: rowsOut, columns, marker: "box", strike: true, compact: smallLandscape });
}
