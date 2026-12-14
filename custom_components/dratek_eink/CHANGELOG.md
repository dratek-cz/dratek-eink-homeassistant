# Changelog

## 1.1.0-beta.2

Beta před stabilním vydáním 1.1.0 (nahrazuje 1.1.0-beta.1). Po aktualizaci restartujte Home Assistant a v prohlížeči obnovte panel (Ctrl+F5). Data se nemigrují, upgrade z beta verze nevyžaduje žádný zásah.

### Nové
- **Zámek displeje**: zamčený displej se nepřepisuje ručně ani automaticky z jiných zdrojů. Obnova dat již zobrazené šablony běží dál. Odeslání na zamčený displej lze výslovně potvrdit.
- **Nástroje pro vývojáře** (Drátek → Pokročilé): odemknout nebo zamknout všechny displeje, vyčistit všechny displeje, odeslat šablonu Drátek na všechny včetně zamčených.
- **Watchdog gateway**: detekce zaseknuté gateway (prázdné skeny, nedostupné HTTP, série selhání BLE), volitelný automatický a preventivní restart (ve výchozím stavu vypnuto), limity restartů, volitelná chytrá zásuvka.
- **Nové widgety a barevné varianty** v designeru (intuitivnější nastavení barev, pozice, ikon a textů) a jejich použití v hotových šablonách.
- **Panel**: barevné záložky displejů jako plovoucí obdélník, ukazatel průběhu na horním okraji karty, upozornění na slabý signál se zpožděním (netrhá se při krátkých výpadcích), sjednocené zobrazení gateway na kartách, karta „Právě na displeji“ s tlačítky **Nastavit šablonu** a **Upravit rozložení šablony**.
- **Meteoradar**: hladší náhledy v panelu při zmenšení (obraz odesílaný na displej se nemění).
- Anglické překlady konfiguračního dialogu (`translations/en.json`).

### Opraveno
- Zdvojené „°C“ u šablon s automatickou aktualizací.
- Počasí na malých displejích: zkracování data, času a větru, překrývání ikon na úzkém displeji.
- Odpad: přetékání hlavního údaje do zápatí u barevných displejů.
- Příkazy sériového portu přijímaly libovolný port, nově platí stejná kontrola jako při flashování.
- Přidání gateway s neplatnou adresou vrací `invalid_host` místo neznámé chyby.
- Senzor „Dostupnost“ zůstával zapnutý po zmizení displeje.
- Selhání jednoho kroku při ukončení integrace už nepřeskočí zbývající kroky (plánovač, session).
- Gateway s neúplnými daty už neshodí hledání tras ani sken.
- Smazání obrázku z konceptu s prázdnou knihovnou obrázků.
- Paměťová cache konceptů je omezena na 16 MB.
- `send_text` hlásí selhání jako `HomeAssistantError`.
- Senzor „Nastavené displeje“ už nezatěžuje databázi recorderu měnícím se atributem.

### Známá omezení
- Typy displejů 78, 142, 270 a 302 se balí čtyřbarevně, ale v panelu se berou jako černobílé s červenou (obraz je správný, nelze zvolit žlutou).
- Na nejmenších displejích (104×212, 212×104, 128×296, 250×128) jsou některé popisky zkrácené.
- Po výpadku skenu gateway se staré trasy displejů drží bez časového limitu.
