// English wording for the template editor (panel-editor-v3*.mixin.js) and the inspector parts
// it reuses). Czech is the source language of the code; panel-i18n.mixin.js translates the
// rendered text through these tables when the panel language is English.
// Palette tooltips are composed ("Vložit <name> - <description>"), so they are patterns.

import { registerRedesignStrings, trDeep } from "./panel-i18n-redesign.js?v=redesign-22-cp1";

// A name that came back unchanged and still has Czech letters is not ours to translate ("Vložit šablonu ze souboru (.json)" has its own entry elsewhere).
const CZECH = /[áčďéěíňóřšťúůýž]/i;

const DESCRIPTIONS = {
  "Jeden řádek textu přes celou šířku": "One line of text across the full width",
  "Hlavička sekce s ikonou a hodnotou": "Section header with an icon and a value",
  "Tenká vodorovná linka": "A thin horizontal line",
  "Samostatný symbol Material Design": "A standalone Material Design symbol",
  "Údaj s jednotkou a popiskem pod ním": "A value with a unit and a caption below it",
  "Popisek vlevo, hodnota vpravo": "Label on the left, value on the right",
  "Vedle sebe: popisek nad hodnotou": "Side by side: label above the value",
  "Ohraničené buňky s ikonou, hodnotou a popiskem": "Bordered cells with an icon, a value and a label",
  "Rozdělený řádek s tenkými předěly": "A split row with thin dividers",
  "Nákupní seznam, úkoly": "Shopping list, to-dos",
  "Řetěz kroků s tečkami, splněné jsou plné": "A chain of steps with dots, completed ones are filled",
  "Odjezdy, přítomnost - štítek, název, čas": "Departures, presence - badge, name, time",
  "Trhací kalendář a text vedle něj": "A tear-off calendar with text beside it",
  "Několik kalendářů vedle sebe": "Several calendars side by side",
  "Výseč se stupnicí, hodnotou a popiskem": "A sector with a scale, a value and a label",
  "Mezikruží s hodnotou uprostřed": "A ring with the value in the middle",
  "Popisek, hodnota a vodorovný sloupec": "Label, value and a horizontal bar",
  "Sloupce s popisky pod osou": "Bars with labels below the axis",
  "Spojnicový průběh s popiskem nad ním": "A line trend with a label above it",
  "Libovolná dvojice bloků s předělem": "Any pair of blocks with a divider",
  "Cena, měna a přeškrtnutá původní cena": "Price, currency and a struck-through original price",
  "Skutečný EAN-13, EAN-8 nebo Code 128": "A real EAN-13, EAN-8 or Code 128",
  "Červený pruh s údaji na spodním okraji": "A red bar with details along the bottom edge",
};

registerRedesignStrings({
  ...DESCRIPTIONS,
  // top bar and canvas tools
  "Znovu (Ctrl+Y)": "Redo (Ctrl+Y)",
  "Uložit a zavřít editor": "Save and close the editor",
  "Zpět na detail displeje (koncept se uloží)": "Back to the display detail (the draft is saved)",
  "neuložené změny": "unsaved changes",
  "Nástroje plátna": "Canvas tools",
  "Přiblížení": "Zoom",
  "Vybraný prvek": "Selected element",
  "Ukáže obraz přesně tak, jak se pošle na displej (barvy a rozptyl)": "Shows the image exactly as it is sent to the display (colors and dithering)",
  "Přesný náhled se nepodařilo spočítat.": "The exact preview could not be computed.",
  "Šablona a její úpravy byly uloženy pro tento displej.": "The template and its changes were saved for this display.",
  "Soubor neobsahuje žádné prvky.": "The file contains no elements.",
  "Tato šablona nemá samostatně upravitelné části.": "This template has no separately editable parts.",
  "Začněte přidáním prvku z levého panelu – třeba Text nebo Tvary.": "Start by adding an element from the left panel – for example Text or Shapes.",
  "hodnot je napojeno, zbytek zatím ukazuje ukázková data.": "values are connected, the rest still shows sample data.",
  "Prvek s vlastní hodnotou z Home Assistantu (text, graf, ukazatel, signalizace) napojíte v záložce Prvek, sekce Home Assistant.": "You connect an element to its own Home Assistant value (text, chart, gauge, signal) in the Element tab, Home Assistant section.",
  // right panel
  "Vlastnosti": "Properties",
  "Rozbalit nebo sbalit vlastnosti": "Expand or collapse the properties",
  "Vlastnosti prvku": "Element properties",
  "Skrýt": "Hide", "Zobrazit": "Show", "Zamknout": "Lock", "Odemknout": "Unlock",
  "zamčeno": "locked", "· zamčeno": "· locked",
  "Ikona": "Icon", "Barva": "Color", "Odebrat": "Remove", "Den": "Day",
  "Dozadu": "Backward",
  "Malý cenovkový tag": "Small price tag", "Velký displej": "Large display",
  "Blok šablony": "Template block",
  "Barva podkladu": "Background color",
  "Text a typografie": "Text and typography",
  "Posun X": "Offset X", "Posun Y": "Offset Y",
  "Kroky": "Steps", "Datumy": "Dates", "Sloupce": "Columns", "Pole": "Fields",
  // palette
  "Texty a popisky": "Texts and labels",
  "Symboly Material Design": "Material Design symbols",
  "Stavy zapnuto, vypnuto a aktivita": "On, off and activity states",
  "Prvky šablon": "Template elements",
  "Ikony": "Icons",
  "QR a čárové kódy": "QR and barcodes",
  "Signalizace": "Signals",
  "Kruh": "Circle", "Srdce": "Heart", "Osoba": "Person", "Slunce": "Sun", "Mrak": "Cloud",
  "Okno": "Window", "Zvonek": "Doorbell", "Kamera": "Camera",
  "QR pro Wi-Fi": "Wi-Fi QR", "QR odkaz": "QR link",
  "Obsah QR kódu": "QR code content",
  "Text, URL nebo Wi-Fi konfigurace": "Text, URL or Wi-Fi configuration",
  "Data EAN-13": "EAN-13 data",
  "Typ grafu": "Chart type", "Data grafu": "Chart data", "Popisky": "Labels",
  "Typ ukazatele": "Gauge type",
}, [
  [/^Plátno šablony (.+)$/, (_m, name) => `${trDeep(name)} template canvas`],
  [/^Paleta (.+)$/, (_m, name) => `Palette: ${trDeep(name)}`],
  // Only when the name is known: "Vložit šablonu ze souboru (.json)" has its own entry in the older table.
  [/^Vložit (.+?) - (.+)$/, (m, name, description) => { const a = trDeep(name); const b = trDeep(description); return (a === name.trim() && CZECH.test(name)) || (b === description.trim() && CZECH.test(description)) ? m : `Insert ${a} - ${b}`; }],
  [/^Vložit (.+)$/, (m, name) => { const a = trDeep(name); return a === name.trim() && CZECH.test(name) ? m : `Insert ${a}`; }],
  [/^Odebrat položku (\d+)$/, (_m, n) => `Remove item ${n}`],
  [/^Prvek (\d+)$/, (_m, n) => `Element ${n}`],
  [/^Část šablony (\d+)$/, (_m, n) => `Template part ${n}`],
  [/^(Malý cenovkový tag|Velký displej|Na šířku|Na výšku) – (.+)$/, (_m, kind, size) => `${trDeep(kind)} – ${size}`],
  [/^Šablona „(.+)“ byla uložena do seznamu\.( Displej nyní používá tuto šablonu\.)?$/, (_m, name, note) => `Template “${trDeep(name)}” was saved to the list.${note ? " The display now uses this template." : ""}`],
  [/^Uloženo jako Moje šablona „(.+)“\.( Displej nyní používá tuto šablonu\.)?$/, (_m, name, note) => `Saved as My template “${trDeep(name)}”.${note ? " The display now uses this template." : ""}`],
  [/^(.+) – upravená$/, (_m, name) => `${trDeep(name)} – edited`],
  [/^Uložení selhalo: (.+)$/, (_m, why) => `Saving failed: ${why}`],
  [/^Soubor se nepodařilo vložit: (.+)$/, (_m, why) => `The file could not be inserted: ${why}`],
  [/^Vloženo prvků: (\d+)\.$/, (_m, n) => `Elements inserted: ${n}.`],
  [/^Přesný náhled se nepodařilo spočítat: (.+)$/, (_m, why) => `The exact preview could not be computed: ${why}`],
]);
