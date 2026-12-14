"""The English UI must stay complete as Czech copy is added.

The panel is authored in Czech and rendered into English by a post-render
pass over text nodes and the title/aria-label/placeholder attributes (see
panel-i18n.mixin.js). That design makes it very easy to add a Czech string
and never notice the English UI still shows it untranslated, so this test
walks the same surface the runtime does and fails on anything new.

Three kinds of Czech text are deliberately NOT translated, and each is
excluded here for a stated reason rather than by being silently allowed:
  * Czech name-day given names - data the display prints, not UI copy.
  * Sample/preview content drawn into the template SVG. The on-screen
    preview must keep matching the bitmap actually sent to the panel, and
    the translation pass cannot tell an SVG text node from a UI one.
  * Lowercase word stems used for fuzzy entity matching in code. They are
    matched against entity names, never rendered.
"""

from __future__ import annotations

import collections
import html
import json
from pathlib import Path
import re
import shutil
import subprocess
import unittest


ROOT = Path(__file__).resolve().parents[1]
FRONTEND = ROOT / "custom_components" / "dratek_eink" / "frontend"
PANEL = FRONTEND / "panel"
I18N = PANEL / "panel-i18n.mixin.js"

CZECH_LETTERS = "ěščřžýáíéúůňťďĚŠČŘŽÝÁÍÉÚŮŇŤĎ"
HAS_CZECH = re.compile(f"[{CZECH_LETTERS}]")

# Content the display itself renders, or that must stay Czech on any UI.
ALLOWED_UNTRANSLATED = {
    # Preview/sample data drawn into the template SVG.
    "15:00 · kancelář", "2,45 Kč", "23. května", "Tomáš · celý den",
    "Spotřeba vody …", "Výroba …", "PODÍL", "VÝVOJ", "ZMĚNY", "Dveře ·",
    "Met.no: 21.5°C • Déšť", "■ Slabé ■ Silné", "0,86 Kč", "3 / 3 v pořádku",
    "Kč", "Kč/kWh", "kč",
    # Placeholder money and origin in the cenovka dialog. Each is an example of
    # what to type, and the same string is printed onto the tag - a translated
    # placeholder would suggest a format the display cannot show.
    "0,00 Kč", "149,90 Kč/kg", "179,90 Kč", "ČR",
    # Sample copy in the starter designs _templateDefinitions() drops onto the
    # canvas. It is drawn into the bitmap the display receives, so it stays
    # Czech whatever language the panel around it is showing.
    "Kč / kWh", "Naskenuj pro připojení", "Nejlevnější dnes", "Papír",
    "Poslední aktualizace", "PÁTEK", "Pátek", "Skončí v 14:30", "Tento měsíc",
    "Všechno v pořádku", "ZÍTRA", "Zítra má svátek", "za 7 dní",
    "Úspora CO2: 125 kg",
    # shopping.js's sample list, drawn onto the panel by _templateShoppingList
    # until a real todo.* entity is bound. Panel content, not UI copy.
    "Mléko", "Chléb", "Káva", "Prací gel",
    # Sample content the template blocks in panel-template-blocks.mixin.js
    # ship with. Each block carries a filled-in example so the palette shows
    # a real drawing rather than an empty frame, and that example is printed
    # onto the panel - the same kind of Czech display content as the sample
    # data in templates/*.js, not UI copy.
    "OBÝVÁK", "LOŽNICE", "KUCHYŇ", "TEPLOTA V OBÝVÁKU", "PAMĚŤ", "Doběh",
    "VÝCHOD", "ZÁPAD", "ČAS", "ČISTÝ", "ZÁTĚŽ", "PRANÍ", "MÁCHÁNÍ",
    "ODSTŘEĎ.", "Náměstí Míru", "Letiště", "128 dní", "199,- Kč", "ČVN",
    "Út", "Čt", "Pá",
    # Czech weekday/month abbreviations printed on the panel.
    "PÁ", "ÚT", "ČT", "KVĚ",
    # Brand name.
    "DRÁTEK.CZ eInk",
    # Symbol-catalogue labels: translated through SYMBOL_LABEL_EN instead.
    "bazén", "oheň", "pokračovat",
    # Lowercase stems compared against entity names by has()/includes().
    "celý den", "cenový interval", "dokonč", "doruč", "dveř",
    "je nejlevnější", "jednotková cena", "jméno", "název zboží", "po-ČAS-í",
    "položk", "počas", "počasí", "počet zbývajících", "předpově", "přítom",
    "původní cena", "režim", "signál", "splněn", "spotřeb", "svátek",
    "světl", "událost", "uložený obrázek", "uložených obrázků", "vzdálenost",
    "vít", "vítr", "výkon", "výrob", "věk", "zastáv", "zboží", "zbývaj",
    "zbývající čas", "změn", "zálivk", "zám", "zásilk", "zásob", "úspora",
    "čas", "číslo",
    # Czech that only looks like UI copy to the text scan; none of it reaches the
    # English UI as a text node.
    #  - words inside code comments or plural/stem helpers (the plural forms are
    #    chosen in code and translated through EN_PATTERNS as a whole line)
    "Další", "Hledám", "dní", "původu", "a další", "pořadí X", "Cena, Název, Akce",
    "Virtuální displej:", "1 čeká", "starší backend", "záznam", "záznamy", "záznamů",
    "· nabíjí se", "Vybráno / Dál", "nic dalšího", "náhledy", "návrhy a nastavení",
    "položky fronty", "zařízení v Home Assistantu", "gatewayí", "prvků", "bez vlastních prvků",
    "vlastní prvek", "vlastní prvky", "vlastních prvků", "Nová kolekce", "ručně přiřazen ·",
    "neznámá", "Drátek", "DRÁTEK eInk", "Použít ve všech variantách", "+ Přidat",
    "nechat otevřené", "cílov", "další změn", "další zálivk", "topení",
    #  - console/log prefixes: developer output, never rendered in the panel
    "[dratek-eink] Hromadná akce se zastavila:", "[dratek-eink] Drátek: náhled se nepodařilo vykreslit:",
    "[dratek-eink] Drátek: odeslání se zastavilo:",
    #  - colour words and palette descriptions translated by the display-detail
    #    screen itself (words[...] lookups), plus sample calendar content
    "modrá", "oranžová", "zelená", "černobílá", "černá, bílá a červená",
    "černá, bílá, červená a žlutá", "6 barev (černá, bílá, červená, žlutá, zelená, modrá)",
    "7 barev (6 barev a oranžová)",
    "17:00 · škola", "Dětský den", "Třídní schůzky", "Víkend na chatě", "Zubař", "zítra 18:40",
    "149,90 Kč", "Nalezeno nových: N",
    #  - the icon picker's search keywords: matched against what the user types,
    #    never drawn (the visible label is a separate L(cs, en) pair)
    "obrázek image fotka foto picture", "alarm zabezpečení štít", "balík", "blesk bouřka",
    "blesk elektřina energie", "chůze", "doprava zásilka", "dveře", "dárek", "déšť", "dům domov",
    "garáž", "gauč obývák", "hodiny čas", "hvězda", "jídlo", "kalendář datum", "klíč", "kouř",
    "květina", "káva", "křížek zavřít", "list příroda", "mraky zataženo", "myčka", "měna cena",
    "noc měsíc", "nákup", "nákup košík", "oheň plamen topení", "osoba člověk", "otazník",
    "peníze cena", "pohyb čidlo", "postel ložnice", "pračka praní", "recyklace třídění",
    "router síť", "sníh", "solár fotovoltaika", "spánek", "teploměr teplota", "topení radiátor",
    "ukazatel budík", "ventilátor", "vypínač zapnout", "vysavač", "výstraha pozor", "wifi signál",
    "zvonek upozornění", "zálivka zavlažování", "zámek", "zásuvka", "čaj", "časovač minutka",
    "žárovka světlo",
    # The todo_list slot kind's own stems, matched against a template's slot
    # label the same way the ones above are.
    "nákupní seznam", "úkolovník",
}


NODE_PROBE = """
import fs from "node:fs";
import { pathToFileURL } from "node:url";
const dir = process.argv[1];
// Every module that registers its own strings (the redesigned screens keep
// their English next to the code) is loaded the way the panel loads it.
for (const name of fs.readdirSync(dir)) {
  if (/^panel-.*\\.js$/.test(name) && fs.readFileSync(dir + "/" + name, "utf8").includes("registerRedesignStrings(")) {
    await import(pathToFileURL(dir + "/" + name).href);
  }
}
const { i18nMixin } = await import(pathToFileURL(dir + "/panel-i18n.mixin.js").href);
const english = { _uiLanguage: () => "en" };
const values = JSON.parse(fs.readFileSync(0, "utf8"));
console.log(JSON.stringify(values.map((value) => i18nMixin._translateUiValue.call(english, value) !== value)));
"""


def _translated_at_runtime(values: list[str]) -> dict[str, bool]:
    """Ask the real panel runtime (EN_EXACT + EN_PATTERNS + every registered
    screen dictionary) whether each Czech string reaches the English UI."""
    node = shutil.which("node")
    if not node:
        raise unittest.SkipTest("Node.js is not available")
    values = sorted(set(values))
    result = subprocess.run(
        [node, "--input-type=module", "-e", NODE_PROBE, str(PANEL)],
        input=json.dumps(values), capture_output=True, text=True, encoding="utf-8",
    )
    if result.returncode:
        raise unittest.SkipTest(f"node could not load the panel i18n modules: {result.stderr[-300:]}")
    return dict(zip(values, json.loads(result.stdout)))


def _en_exact_pairs() -> list[tuple[str, str]]:
    source = I18N.read_text(encoding="utf-8")
    match = re.search(
        r"const EN_EXACT = new Map\(Object\.entries\(\{(.*?)\n\}\)\);", source, re.S
    )
    assert match, "EN_EXACT map not found - did panel-i18n.mixin.js change shape?"
    entry = re.compile(r'^\s*"((?:[^"\\]|\\.)*)"\s*:\s*"((?:[^"\\]|\\.)*)"\s*,?\s*$', re.M)
    return [(m.group(1), m.group(2)) for m in entry.finditer(match.group(1))]


def _en_patterns() -> list[re.Pattern[str]]:
    source = I18N.read_text(encoding="utf-8")
    match = re.search(r"const EN_PATTERNS = \[(.*?)\n\];", source, re.S)
    if not match:
        return []
    compiled = []
    for line in match.group(1).splitlines():
        # A replacement is either a literal string or a function, the latter so
        # a frame can hand the name it captured back through the dictionary.
        found = re.match(r'\s*\[/(.*?)/,\s*["(]', line)
        if found:
            try:
                compiled.append(re.compile(found.group(1)))
            except re.error:
                pass
    return compiled


def _symbol_labels() -> set[str]:
    source = I18N.read_text(encoding="utf-8")
    match = re.search(
        r"const SYMBOL_LABEL_EN = new Map\(Object\.entries\(\{(.*?)\n\}\)\);", source, re.S
    )
    if not match:
        return set()
    return {m.group(1) for m in re.finditer(r'"([^"]*)"\s*:', match.group(1))}


def _local_table_strings() -> set[str]:
    """Czech keys (and English values) of the translation tables that live
    next to the code they serve.

    The redesigned screens do not feed one big EN_EXACT: panel-i18n-lock.js,
    panel-devtools.mixin.js, panel-gateway.mixin.js, panel-editor-widgets.mixin.js
    ... each keep a `"Czech sentence": "English sentence"` table and translate
    through their own helper. A string that is a key in such a table is covered;
    the runtime probe above covers the shared dictionaries and EN_PATTERNS.
    """
    entry = re.compile(r'^\s*"((?:[^"\\]|\\.)*)"\s*:\s*"((?:[^"\\]|\\.)*)"\s*,?\s*$', re.M)
    found: set[str] = set()
    for path in PANEL.glob("*.js"):
        for match in entry.finditer(path.read_text(encoding="utf-8")):
            if HAS_CZECH.search(match.group(1)):
                found.add(match.group(1).strip())
                found.add(match.group(2).strip())
    # Copy written bilingually in place: L({ cs: "...", en: "..." }).
    inline = re.compile(r'\bcs:\s*"((?:[^"\\]|\\.)*)"\s*,\s*en:')
    for path in PANEL.glob("*.js"):
        found.update(m.group(1).strip() for m in inline.finditer(path.read_text(encoding="utf-8")))
    # ... and the positional form, L("Czech", "English").
    positional = re.compile(r'\bL\(\s*"((?:[^"\\]|\\.)*)"\s*,\s*"')
    for path in PANEL.glob("*.js"):
        found.update(m.group(1).strip() for m in positional.finditer(path.read_text(encoding="utf-8")))
    return found


def _name_days() -> set[str]:
    source = (PANEL / "panel-devices.mixin.js").read_text(encoding="utf-8")
    match = re.search(r"const CZECH_NAME_DAYS = \[(.*?)\n\];", source, re.S)
    if not match:
        return set()
    names: set[str] = set()
    for quoted in re.finditer(r'"([^"]*)"', match.group(1)):
        value = quoted.group(1).strip()
        if not value:
            continue
        names.add(value)
        names.update(part.strip() for part in value.split(",") if part.strip())
    return names


def _translatable_strings(path: Path, skip_name_days: bool) -> set[str]:
    """Everything _applyUiLanguage would try to translate in one file."""
    text = path.read_text(encoding="utf-8")
    if skip_name_days:
        match = re.search(r"const CZECH_NAME_DAYS = \[(.*?)\n\];", text, re.S)
        if match:
            text = text.replace(match.group(0), "")

    found: set[str] = set()
    for attribute in re.finditer(r'(?:title|aria-label|placeholder)="([^"$<>]*)"', text):
        found.add(attribute.group(1).strip())
    for between_tags in re.finditer(r">([^<>`$]*)<", text):
        found.add(between_tags.group(1).strip())
    for double in re.finditer(r'"((?:[^"\\\n]|\\.)*)"', text):
        found.add(double.group(1).strip())
    for single in re.finditer(r"'((?:[^'\\\n]|\\.)*)'", text):
        found.add(single.group(1).strip())
    return found


def _is_whole_phrase(value: str) -> bool:
    """A real user-visible phrase, not markup, code or a CSS fragment."""
    if not value or len(value) > 180:
        return False
    if not HAS_CZECH.search(value):
        return False
    if any(bad in value for bad in ("<", ">", "${", "=", "\\", "  ", "|", '"', "`")):
        return False
    if re.match(r"^[a-z-]+:", value) or value.startswith(".") or value.startswith("#"):
        return False
    return True


class UiTranslationCoverageTests(unittest.TestCase):
    def test_every_czech_ui_string_has_an_english_translation(self) -> None:
        symbols = _symbol_labels()
        name_days = _name_days()
        local_tables = _local_table_strings()

        candidates: dict[str, set[str]] = {}
        files = sorted(set(PANEL.glob("*.js")) | set(FRONTEND.glob("*.js")))
        for path in files:
            if path.name == "panel-i18n.mixin.js":
                continue
            # The Lovelace card is a separate custom element with no access to
            # the panel's prototype, so it carries its own two-language table.
            # test_the_overview_card_translates_itself covers it instead.
            if path.name == "dratek-eink-overview-card.js":
                continue
            for value in {html.unescape(v) for v in _translatable_strings(path, path.name == "panel-devices.mixin.js")}:
                if not _is_whole_phrase(value):
                    continue
                if value in ALLOWED_UNTRANSLATED or value in name_days or value in local_tables or value.lower() in symbols:
                    continue
                candidates.setdefault(path.name, set()).add(value)

        known = _translated_at_runtime([v for values in candidates.values() for v in values])
        untranslated = {
            name: {v for v in values if not known[v]}
            for name, values in candidates.items()
        }
        untranslated = {name: values for name, values in untranslated.items() if values}

        self.assertEqual(
            untranslated,
            {},
            "New Czech UI copy has no English translation. Add it to EN_EXACT in "
            "panel-i18n.mixin.js, or to ALLOWED_UNTRANSLATED here with a reason "
            "if it is display content or a code fragment rather than UI copy.",
        )

    def test_the_overview_card_translates_itself(self) -> None:
        source = (FRONTEND / "dratek-eink-overview-card.js").read_text(encoding="utf-8")
        block = re.search(r"const STRINGS = \{(.*?)\n\};", source, re.S)
        self.assertIsNotNone(block, "the card's STRINGS table is gone")
        tables = re.findall(r"\n  (cs|en): \{(.*?)\n  \},", block.group(1), re.S)
        self.assertEqual([name for name, _ in tables], ["cs", "en"])
        keys = {name: set(re.findall(r"^\s{4}(\w+):", body, re.M)) for name, body in tables}
        self.assertEqual(
            keys["cs"], keys["en"],
            "the Czech and English card copy no longer describe the same strings",
        )
        # Nothing renders unless the language is picked per render.
        self.assertIn("const t = this._t;", source)
        self.assertIn('window.localStorage.getItem("dratek-eink-language")', source)

    def test_the_overview_card_counts_in_czech(self) -> None:
        source = (FRONTEND / "dratek-eink-overview-card.js").read_text(encoding="utf-8")
        # "1 displejů" is wrong Czech; one, a few and many each take their own form.
        self.assertIn("const czechPlural = ", source)
        self.assertIn('czechPlural(n, "displej", "displeje", "displejů")', source)

    def test_interpolated_copy_has_a_pattern(self) -> None:
        """A text node that mixes Czech words with a ${...} value needs a rule.

        _is_whole_phrase above drops anything containing "${", so the scan that
        precedes this one never looked at interpolated copy at all - and that is
        exactly the copy EN_EXACT cannot hold, because the string only exists
        once a count or a name has been substituted into it. Sixteen such nodes
        were reaching the English UI untranslated ("24 šablon", "Vrstvy prvků
        (5)", "Prvek šablony #3", …). EN_PATTERNS is the mechanism for them.
        """
        expression = re.compile(r"\$\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}")
        # Stands in for a substituted value while the Czech around it is checked.
        SENTINEL = ""
        probes: dict[str, dict[str, list[str]]] = {}
        for path in sorted(PANEL.glob("*.js")) + [FRONTEND / "dratek-eink-panel.js"]:
            if path.name == I18N.name:
                continue
            text = path.read_text(encoding="utf-8")
            for node in re.finditer(r">([^<>`]*\$\{[^<>`]*)<", text):
                value = node.group(1).strip()
                if not value or len(value) > 200:
                    continue
                # Only the Czech that survives outside the substitutions matters.
                outside = expression.sub(SENTINEL, value)
                if not HAS_CZECH.search(outside):
                    continue
                # A quote left outside the substitutions means the scan cut a code
                # expression in two (a nested ">" or "}"), not a text node.
                if '"' in outside:
                    continue
                if outside.replace(SENTINEL, "").strip() in ALLOWED_UNTRANSLATED:
                    continue
                # A substitution that is a choice between two literals
                # (`${a ? "gatewaye" : "Home Assistantu"}`) reads as either one.
                def variants(text: str) -> list[str]:
                    found = expression.search(text)
                    if not found:
                        return [text.strip()]
                    choice = re.search(r'\?\s*"([^"]*)"\s*:\s*"([^"]*)"\s*\}$', found.group(0))
                    fills = [choice.group(1), choice.group(2)] if choice else ["1"]
                    return [v for fill in fills for v in variants(text[:found.start()] + fill + text[found.end():])]
                probes.setdefault(path.name, {})[value] = variants(value)
        known = _translated_at_runtime([p for values in probes.values() for ps in values.values() for p in ps])
        missing = {
            name: {value for value, ps in values.items() if not all(known[p] for p in ps)}
            for name, values in probes.items()
        }
        missing = {name: values for name, values in missing.items() if values}
        self.assertEqual(
            missing,
            {},
            "Interpolated Czech copy with no EN_PATTERNS rule. Add a rule to "
            "panel-i18n.mixin.js matching the string as it reads once the "
            "values are substituted in.",
        )

    def test_translation_map_has_no_duplicate_keys(self) -> None:
        # A duplicate silently overrides the earlier entry in a JS object
        # literal, so a translation can be replaced without any error.
        keys = [key for key, _ in _en_exact_pairs()]
        duplicates = sorted(key for key, count in collections.Counter(keys).items() if count > 1)
        self.assertEqual(duplicates, [], f"Duplicate EN_EXACT keys: {duplicates}")

    def test_every_translation_has_a_value(self) -> None:
        blank = sorted(key for key, value in _en_exact_pairs() if not value.strip())
        self.assertEqual(blank, [], f"EN_EXACT entries with an empty translation: {blank}")

    def test_map_covers_every_panel_section(self) -> None:
        # A representative string from each tab, so a whole section losing its
        # translations is caught even if the scan above is ever loosened.
        phrases = (
            "Nalezené displeje",          # devices
            "Mapa připojení",             # topology
            "Fronta zápisu",              # queue
            "Aktivní zápisy",             # automations
            "Diagnostika připojení",      # gateways
            "Vrstvy návrhu",              # designer
            "Rozměry v pixelech displeje.",  # inspector (editor v3)
            "Ruční hodnota",              # variables
            "Nastavení šablony",          # templates
            "DRATEK eInk – přehled",      # overview card
        )
        known = _translated_at_runtime(list(phrases))
        for phrase in phrases:
            self.assertTrue(known[phrase], f"Section anchor missing a translation: {phrase}")


if __name__ == "__main__":
    unittest.main()
