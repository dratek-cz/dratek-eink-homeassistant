# Changelog

## 1.1.1-beta.2

Předběžné vydání (pre-release). Po aktualizaci restartujte Home Assistant a v prohlížeči obnovte panel (Ctrl+F5). Data se nemigrují. Brána PRO: aktualizujte i službu na Raspberry Pi na 0.1.1 (`sudo ./install.sh update`); starší služba s touto verzí dál funguje. Nebylo ověřeno na skutečném hardwaru.

### Opraveno a změněno
- **Gateway PRO, čekající displeje nezabírají slot**: když služba na Pi odloží cenovku (`deferred_unreachable`), čeká na adaptér (`waiting_adapter`) nebo na limit velkých displejů (`waiting_large`), Home Assistant po dobu čekání uvolní svůj slot ve frontě, takže mohou odcházet další displeje. Při pokračování se slot znovu zařadí do fronty (FIFO, bez předbíhání), zámek MAC, zrušení a časové limity zůstávají. Časový limit přenosu se o dobu odložení prodlužuje.
- **Služba na Pi 0.1.1** (viz `linux-gateway/CHANGELOG.md`): cílená obnova BLE záznamu po „device not found“, kratší čekání na opakování (5/15/30 s, 4 pokusy), nedostupná cenovka na konec fronty, samostatný limit souběhu velkých displejů 800x480 (výchozí 3).

## 1.1.1-beta.1

Předběžné vydání (pre-release). Po aktualizaci restartujte Home Assistant a v prohlížeči obnovte panel (Ctrl+F5). Data se nemigrují. Brána PRO nebyla ověřena na skutečném hardwaru.

### Opraveno a změněno
- **Designér šablon**: název šablony a jedno tlačítko Uložit v záhlaví, Poslat na displej přímo v editoru, jednodušší panel prvku, starší kategorie pod „Více“. Chyby ukládání se už neukrývají (editor se při neúspěchu nezavře), automatické opakování, uložení při zavření stránky, mazání šablony nejdřív na serveru, undo i pro zdroje dat.
- **HACS a hassfest**: z `manifest.json` odstraněn `pyserial`, přidána závislost `network`, obrázky značky mají předepsané rozměry.


### Nové
- **DRATEK Gateway PRO (Raspberry Pi)**: samostatná linuxová brána s párováním tokenem (token se ukládá jen v HA a posílá se pouze v hlavičce). Až 10 současných zápisů na bránu podle `max_parallel`/`current_capacity`; ESP32 a neznámé brány zůstávají na jednom. Fronta má atomické sloty, zámek na MAC napříč branami, výběr trasy podle RSSI, preferované brány, backoffu a volných slotů. Připojování se počítá do hlídání přenosu. Karta, průvodce („DRATEK Gateway PRO · Raspberry Pi“), mapa a topologie mají vlastní obrázek. Pro PRO se nenabízí flashování, Web Serial, Wi-Fi ani OTA (backend je odmítne). Po aktualizaci restartujte Home Assistant.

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
