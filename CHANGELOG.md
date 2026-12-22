# Changelog – DRATEK eInk Home Assistant Integration

Všechny významné změny a historie verzí v projektu DRATEK eInk.

## [1.1.1-beta.2] - 2026-12-22

Předběžné vydání (pre-release). Po aktualizaci restartujte Home Assistant a v prohlížeči obnovte panel (Ctrl+F5). Data se nemigrují. Aktualizujte i službu DRATEK Gateway PRO na Raspberry Pi na 0.1.1; starší služba s touto verzí dál funguje. **Brána PRO stále není ověřená na skutečném hardwaru.**

### Opraveno

- **Gateway PRO, čekající displeje nezabírají slot v Home Assistantu.** Když Pi cenovku odloží (`deferred_unreachable`, `waiting_adapter`, `waiting_large`), HA po dobu čekání uvolní svůj slot a při pokračování se zařadí znovu férově (FIFO). Zámek MAC, zrušení a časové limity zůstávají.
- **Služba Gateway PRO 0.1.1.** Po „device not found“ se zahodí BLE záznam a obnoví cíleným krátkým skenem (mimo zámek spojení, souběžné obnovy se sloučí), záznam platí 30 s místo 90 s. Opakování po 5/15/30 s a až 4 pokusy místo 20/60 s a 3 pokusů, nedostupná cenovka jde na konec fronty. Velké displeje (800x480) mají vlastní limit souběhu, výchozí 3 z celkových 10. Nastavení přes proměnné prostředí, viz `linux-gateway/packaging/gateway.env.example`.

## [1.1.1-beta.1] - 2026-12-22

Předběžné vydání (pre-release). Po aktualizaci restartujte Home Assistant a v prohlížeči obnovte panel (Ctrl+F5). Data se nemigrují.

### Přidáno

- **DRATEK Gateway PRO (Raspberry Pi).** Samostatná linuxová brána s párováním tokenem a až 10 současnými zápisy na bránu. Služba je ve složce `linux-gateway/` (návod v `README.md` a `INSTALL.md`). V panelu je nová karta, obrázek, volba v průvodci přidáním a nastavení tokenu. ESP32, ESP32-S3 a přímý Bluetooth fungují beze změny. **Brána PRO není ověřená na skutečném hardwaru**, testy běží proti simulaci.
- **Designér šablon.** Název šablony a jedno tlačítko Uložit v záhlaví, Poslat na displej přímo v editoru, jednodušší panel prvku, starší kategorie pod „Více“, kompaktní barevné varianty.

### Opraveno

- Ukládání v designéru: chyby uložení se už neukrývají (editor se nezavře a nabídne Zkusit znovu), automatické opakování, uložení při zavření stránky, Uložit a Zavřít jednají stejně, mazání šablony nejdřív na serveru, undo i pro zdroje dat.
- Validace HACS a hassfest: odstraněn `pyserial` z `manifest.json`, přidána závislost `network`, obrázky značky mají předepsané rozměry.

## [1.1.0] - 2026-12-15

První stabilní vydání řady 1.1. Obsahem totožné s 1.1.0-beta.2 a navíc opravy nutné pro validaci HACS a hassfest.

### Opraveno

- `manifest.json`: odstraněna závislost `pyserial`, kterou dodává sám Home Assistant (hassfest ji v custom integraci nepřijímá). Do `dependencies` přidána komponenta `network`, kterou integrace používá.
- Obrázky značky: `icon.png` a `dark_icon.png` mají nově 256×256, `icon@2x.png` a `dark_icon@2x.png` 512×512 podle pravidel Home Assistantu.
- Test hlídá, aby se do manifestu nevrátily závislosti jádra HA a aby importované komponenty HA byly deklarované.

## [1.1.0-beta.2] - 2026-12-14

Předběžné vydání (pre-release). Nová hlavní řada 1.1 s přepracovaným panelem. HACS ji nabídne jen těm, kdo mají u tohoto repozitáře zapnuté beta verze. Po aktualizaci restartujte Home Assistant a v prohlížeči obnovte panel (Ctrl+F5). Data se nemigrují.

### Přidáno

- **Zámek displeje.** Zamčený displej se nepřepisuje ručně ani automaticky z jiných zdrojů. Obnova dat již zobrazené šablony běží dál. Odeslání na zamčený displej lze výslovně potvrdit.
- **Nástroje pro vývojáře** (Pokročilé → Hromadné akce): odemknout nebo zamknout všechny displeje, vyčistit všechny displeje, odeslat šablonu Drátek na všechny včetně zamčených.
- **Watchdog gateway.** Rozpozná zaseknutou gateway (prázdné skeny, nedostupné HTTP, série selhání BLE). Automatický a preventivní restart je ve výchozím stavu vypnutý, má limity restartů a volitelnou chytrou zásuvku.
- **Nové widgety a barevné varianty** v designeru, jednodušší nastavení barev, pozic, ikon a textů, použité i v hotových šablonách (šablony v2).
- **Meteoradar na displejích s málem barev** se kreslí jemným ditheringem místo hrubých skvrn. Náhledy v panelu jsou při zmenšení hladší, odesílaný obraz se tím nemění.
- **Panel:** nová stránka Pokročilé v přehledné mřížce, karta „Právě na displeji“ s tlačítky Nastavit šablonu a Upravit rozložení šablony, barevné záložky displejů, ukazatel průběhu na horním okraji karty, upozornění na slabý signál se zpožděním (netrhá se při krátkých výpadcích), sjednocené zobrazení gateway na kartách.
- Anglické překlady konfiguračního dialogu a panelu (`translations/en.json`).

### Opraveno

- Zdvojené „°C“ u šablon s automatickou aktualizací.
- Počasí na malých displejích: zkracování data, času a větru, překrývání ikon na úzkém displeji. Odpad: přetékání hlavního údaje do zápatí.
- Vyhledávání zastávek v Dopravě: řádky výsledků se překrývaly.
- Příkazy sériového portu přijímaly libovolný port, nově platí stejná kontrola jako při flashování.
- Gateway s neplatnou adresou vrací `invalid_host`, gateway s neúplnými daty už neshodí hledání tras ani sken.
- Staré trasy displeje přes gateway se po výpadku skenu zahodí po 30 minutách.
- Senzor „Dostupnost“ zůstával zapnutý po zmizení displeje; senzor „Nastavené displeje“ už nezatěžuje databázi recorderu.
- Selhání jednoho kroku při ukončení integrace už nepřeskočí zbývající kroky; cache konceptů je omezena na 16 MB.
- Příkaz `dratek_eink/features` vyžaduje oprávnění administrátora.
- Panel: únik posluchačů událostí, zablokované rolování po odchodu z panelu, přehled „Gatewaye online: žádná“, řazení „Displej 10“ před „Displej 2“, chybějící anglické překlady.

### Známá omezení

- Typy displejů 78, 142, 270 a 302 se balí čtyřbarevně, ale panel je bere jako černobílé s červenou (obraz je správný, nelze zvolit žlutou).
- Na nejmenších displejích (104×212, 212×104, 128×296, 250×128) jsou některé popisky zkrácené.
- Změny jsou ověřeny v testovacím prostředí (1549 testů, mock panel), ne na všech typech reálných displejů.

## [1.0.5-beta.3] - 2026-10-21

Předběžné vydání. Obsahem totožné s 1.0.5-beta.2 a navíc dočištění starých dat.

### Opraveno

- **Prvky vlastní šablony, které se do konceptu displeje přilepily ve starší verzi, se teď samy odstraní.** Oprava z beta.2 zabránila novému přilepení, ale uložený koncept už obsahoval prvky vlastní šablony (popisek, budíky) ve stavech dalších šablon – obrázkové, Cedule i Spotových cen – a při jejich otevření se vrátily. Prvek patří šabloně, ve které vznikl; panel ho teď ze stavů šablon, které vlastní šablonou nejsou, odstraní při načtení konceptu, při přepnutí šablony, při uložení stavu i před sestavením odesílaného obrazu. Prvky, které si šablona vytvořila sama, zůstávají.

### Ověření

- Test spouští kód panelu v Node nad stavem, jaký zanechala chyba: obrázková šablona si ponechá jen vlastní prvek, vlastní šablona o svoje prvky nepřijde.
- Ověřeno i na skutečném konceptu z testovací instalace a po Ctrl+F5 v panelu v Home Assistantu: po otevření vlastní šablony a pak obrázkové zůstane na displeji jen obrázek.

## [1.0.5-beta.2] - 2026-10-21

Předběžné vydání. Obsahem totožné s 1.0.5-beta.1 a navíc jedna oprava.

### Opraveno

- **Šablona z katalogu se už nesloučí s tou, která byla otevřená předtím.** Po otevření vlastní šablony (popisek, hodiny, budík) a hned potom šablony „Vlastní obrázek“ zůstaly prvky vlastní šablony načtené v editoru. Panel je nakreslil přes obrázek, odeslal je i na displej a uložil je pod šablonu obrázku. Platilo to pro každou šablonu z katalogu, která není ve starém seznamu návrhářských šablon. Panel teď při přepnutí načte editor otevírané šablony, tedy její vlastní prvky nebo prázdný seznam.
- Prvky, které se do konceptu přilepily ve starší verzi, se samy neodstraní. Stačí šablonu obrázku otevřít a prvky v editoru smazat.

### Ověření

- Nový test spouští kód panelu v Node: bez opravy selže, s opravou projde.
- Ověřeno jen testy, v Home Assistantu ani na displeji zatím ne.

## [1.0.5-beta.1] - 2026-10-21

Předběžné vydání. Obsahem totožné s 1.0.4, navíc dvě dlaždice, které stabilní vydání nemá (firemní šablona DRÁTEK a Cedule s ikonou), a jedna oprava.

### Opraveno

- **Interval a způsob spouštění automatického zápisu se po změně na kartě už nevrací zpátky.** Změna se uložila do automatizace, ale koncept displeje si držel starou hodnotu (výchozí „Při změně entity i pravidelně"). Při dalším uložení konceptu nebo odeslání ji poslal zpět a nastavení se přepsalo. Panel teď po uložení na kartě, po načtení automatizací i při otevření konceptu převezme hodnotu z automatizace.

### Ověření

- Nový test spouští kód panelu v Node a ověřuje, že změna na kartě dorazí do editoru i do konceptu displeje.
- Ověřeno jen testy, v Home Assistantu ani na displeji zatím ne.

## [1.0.4] - 2026-10-13

Oprava kompatibility s Home Assistantem 2026.10: entity fyzických displejů se znovu aktualizují a nové displeje dostanou entity bez restartu.

### Opraveno

- Baterie, napětí baterie, síla signálu, poslední kontakt, dostupnost a náhled displeje se aktualizují v hlavní smyčce Home Assistantu. Aktualizace dřív běžela ve vláknu, takže Home Assistant 2026.10 hlásil `RuntimeError` (`async_write_ha_state`, `async_create_task`), hodnoty zůstávaly zastaralé, náhled se po odeslání obrazu neobnovil a v logu přibývalo varování „coroutine was never awaited“.
- Displej nalezený až za běhu dostane své entity hned, bez nového načtení integrace nebo restartu Home Assistantu.
- Přiřazení displeje k bráně používá `via_device_id` místo zastaralého `via_device`, který Home Assistant 2027.8 odstraní. Když brána v registru zařízení ještě není, displej se vytvoří bez nadřazeného zařízení a propojí se při další aktualizaci. Duplicitní zařízení nevznikají a identifikátory zařízení ani entit se nemění.

### Ověření

- Nové testy v `tests/test_display_entities_event_loop.py` (13 případů): displej nalezený při startu i později, aktualizace všech senzorů, obnova náhledu, rychlé události za sebou, odpojení a opětovné načtení bez duplicitních posluchačů, vazba na bránu, chybějící brána, žádné nezačekané korutiny a žádné chyby vlákna.
- Testy běží proti zástupným třídám Home Assistantu, které přesně napodobují jeho pravidla (obyčejná funkce běží ve vlákně, entity API mimo smyčku vyhodí `RuntimeError`). Bez `@callback` šest z nich spolehlivě selže. Na reálném Home Assistantu 2026.10 zatím ověřeno nebylo.
- Firmware gateway zůstává 0.1.76.

## [1.0.3] - 2026-09-18

Sjednocené číslování. Vydání obsahuje všechny opravy z dřívějších pracovních verzí 1.0.8 a 1.0.9-beta.*, které byly staženy.

### Přidáno

- Textový prvek v Designeru může mít víc řádků – Enter v poli Obsah vloží nový řádek. Náhled, odeslaný obraz i automatická aktualizace vysází text na tolik řádků, kolik jich napíšete.
- Buňka prvku Patička displeje umí číst entitu Home Assistantu (volitelně i její atribut). Hodnota se propíše do náhledu, do ručního odeslání i do automatických aktualizací.

### Opraveno

- Bluetooth přenos z Home Assistantu na čtyřbarevné displeje 296×128 (SDK 46) používá potvrzované GATT zápisy stejně jako SDK 51. Předchozí režim jen zařadil bloky k odeslání a mohl skončit úspěchem bez změny obrazu.
- Opakované uložení vlastní šablony vytvořené od nuly zachovává prázdný základ. Dřív vznikl odkaz šablony na sebe samotnou a do obrazu se přidávala náhradní černá ikona s názvem „Vlastní šablona“.
- Náhledy prvků a bloků v paletě Designeru už nejsou roztažené ani smrsknuté. Každá dlaždice se vykreslí v rozlišení zvoleného displeje, projde stejným vykreslovačem jako odeslaný obraz a obarví se paletou, kterou displej opravdu tiskne.
- Patička vykreslená bez SVG rasterizéru se vejde do červeného pruhu i tehdy, když je buňka vystředěná u jeho okraje; dřív taková aktualizace skončila chybou.
- Patička se měří proti rozlišení, ve kterém se displej opravdu odesílá, ne proti výchozí velikosti daného SDK. Na displejích s vlastním nastaveným rozlišením by jinak přistála na špatné souřadnice.
- Odeslání návrhu, který nemá na co navázanou žádnou entitu, zruší i starou automatickou aktualizaci. Ta v sobě držela předchozí návrh a při první změně entity displej přepsala zpátky na něj.

### Ověření

- 1 210 testů integrace.
- Ověřeno v lokálním náhledu panelu: všech 23 náhledů bloků má pixel na pixel rozměr, který blok na displeji zabere; dvouřádkový text se vykreslí do dvou řádků v náhledu i na plátně odesílaného obrazu; buňka patičky svázaná s entitou zobrazí její živou hodnotu.
- Firmware gateway zůstává 0.1.76. Přenos na SDK 46 byl ověřen na fyzickém displeji přes ESP32 gateway (všech 40 bloků potvrzeno); ostatní změny zatím jen v náhledu.

Firemní šablona DRÁTEK (hromadné odeslání) ani šablona Cedule s ikonou ve stabilním vydání nejsou – obojí je dílenský nástroj a nabízí je jen předběžná verze.

## [1.0.3-beta.1] - 2026-09-18

Totožné s 1.0.3 a navíc dvě dlaždice, které stabilní vydání nemá.

### Přidáno

- Firemní šablona **DRÁTEK** s tlačítkem pro hromadné odeslání na displeje. Nově přeskočí displeje, na kterých už něco je – jmenovky na dveřích ani cenovky hromadné odeslání nepřepíše; před odesláním se zobrazí, kolik displejů bylo přeskočeno.
- Nová šablona **Cedule s ikonou**. Ikona na barevné ploše vlevo, popisek vpravo; obojí se vypisuje ručně, displej tedy nepotřebuje žádnou entitu ani integraci. Ikona se vybírá ze stejné knihovny jako v Designeru (nebo názvem kterékoli MDI ikony), barva plochy je na výběr žlutá/červená/černá/bílá, popisek se zalamuje po slovech a přepínač „Zobrazit ikonu“ ceduli přepne na samotný popisek přes celou plochu.

- Textový prvek v Designeru může mít víc řádků – Enter v poli Obsah vloží nový řádek. Náhled, odeslaný obraz i automatická aktualizace vysází text na tolik řádků, kolik jich napíšete.
- Buňka prvku Patička displeje umí číst entitu Home Assistantu (volitelně i její atribut). Hodnota se propíše do náhledu, do ručního odeslání i do automatických aktualizací.

### Opraveno

- Bluetooth přenos z Home Assistantu na čtyřbarevné displeje 296×128 (SDK 46) používá potvrzované GATT zápisy stejně jako SDK 51. Předchozí režim jen zařadil bloky k odeslání a mohl skončit úspěchem bez změny obrazu.
- Opakované uložení vlastní šablony vytvořené od nuly zachovává prázdný základ. Dřív vznikl odkaz šablony na sebe samotnou a do obrazu se přidávala náhradní černá ikona s názvem „Vlastní šablona“.
- Náhledy prvků a bloků v paletě Designeru už nejsou roztažené ani smrsknuté. Každá dlaždice se vykreslí v rozlišení zvoleného displeje, projde stejným vykreslovačem jako odeslaný obraz a obarví se paletou, kterou displej opravdu tiskne.
- Patička vykreslená bez SVG rasterizéru se vejde do červeného pruhu i tehdy, když je buňka vystředěná u jeho okraje; dřív taková aktualizace skončila chybou.
- Patička se měří proti rozlišení, ve kterém se displej opravdu odesílá, ne proti výchozí velikosti daného SDK. Na displejích s vlastním nastaveným rozlišením by jinak přistála na špatné souřadnice.
- Odeslání návrhu, který nemá na co navázanou žádnou entitu, zruší i starou automatickou aktualizaci. Ta v sobě držela předchozí návrh a při první změně entity displej přepsala zpátky na něj.

### Ověření

- 1 210 testů integrace.
- Ověřeno v lokálním náhledu panelu: všech 23 náhledů bloků má pixel na pixel rozměr, který blok na displeji zabere; dvouřádkový text se vykreslí do dvou řádků v náhledu i na plátně odesílaného obrazu; buňka patičky svázaná s entitou zobrazí její živou hodnotu.
- Firmware gateway zůstává 0.1.76. Přenos na SDK 46 byl ověřen na fyzickém displeji přes ESP32 gateway (všech 40 bloků potvrzeno); ostatní změny zatím jen v náhledu.
- Ověřeno v náhledu: cedule vykreslí ikonu i popisek přes celou plochu displeje bez rámečku, popisek se zalomí po slovech na dva až tři řádky a všechny čtyři barvy plochy vyjdou správně (na černé a červené bílá ikona, na žluté a bílé černá).

V HACS zapněte předběžné verze, obnovte data a nainstalujte betu.

## [1.0.2-beta.1] - 2026-09-10

Předběžné vydání (pre-release). Obsahem je totožné s 1.0.1 — jediný rozdíl je jedna věc:

### Přidáno

- **Firemní šablona DRÁTEK je v katalogu k dispozici**, včetně dlaždice „Odeslat na všechny displeje". Ve stabilním 1.0.1 se nenabízí.

Nic jiného se neliší. Ostatní opravy a firmware 0.1.76 jsou v obou vydáních stejné.

## [1.0.2] - 2026-09-10

### Mrtvá gateway přestane dostávat práci

Z vašeho posledního běhu (24 minut, export 1789041159909):

| gateway | uspělo | selhalo | úspěšnost |
|---|---|---|---|
| 192.168.1.129 | 7 | 0 | 100 % |
| 192.168.1.130 | 11 | 0 | 100 % |
| **192.168.1.159** | **0** | **49** | **0 %** |
| 192.168.1.188 | 29 | 4 | 87 % |

Čtyřicet devět pokusů na jedné gatewayi a **ani jeden dokončený** — pokaždé stejná chyba `Cannot connect to host 192.168.1.159:80`. Zatímco dvě gatewaje, které neselhaly ani jednou, dostaly dohromady sedm a jedenáct úloh. Práce k té mrtvé chodila celý běh: po dvouminutových úsecích dostala 1, 2, 8, 10, 4, 5, 6, 4, 2, 3, 3, 1 úlohu.

Odstavení selhávající gatewaye ve frontě existovalo a mělo správný tvar. Špatně byla jen **délka**: pevných 180 sekund proti desce, která je nedostupná zhruba čtvrtinu času a ve výpadcích mnohem delších než tři minuty. Každé tři minuty se tedy vrátila do hry — a každý návrat stál jeden displej jeho místo ve frontě.

### Opraveno

- **Okno odstavení se s každým dalším selháním zdvojnásobuje** (180 s → 360 s → 720 s…, strop 30 minut) a **jediný úspěch ho vynuluje**. Gateway, která se vzpamatuje, se použije hned; ta, která nefunguje, vypadne po třech pokusech místo po padesáti.
- **Zůstává to pravidlo o pořadí, ne vyloučení.** Displej, který slyší jenom ta odstavená gateway, se přes ni zapíše dál — jinak by po výpadku osiřel.

## [1.0.1] - 2026-09-10

Jedno vydání se všemi dosavadními opravami. Starší dílčí verze byly sloučeny sem a jejich popisy zůstaly beze změny.

**Firemní šablona DRÁTEK se v tomto vydání nenabízí** — je v předběžném vydání (pre-release). Displeje, které ji už mají nastavenou, se dál vykreslují normálně.

### Fronta se vrací k nezdařeným displejům, a gateway pozná, že je hluchá

#### Co selže, vrátí se samo na konec fronty — a gateway pozná, že je hluchá

Nejdřív měření z vašeho běhu na 1.0.6 (100 displejů): **67 uspělo, 33 selhalo**, a práce se konečně rozdělila mezi všechny čtyři gatewaje (34 / 33 / 16 / 15) — přes Home Assistant šly už jen 2. Směrování z 1.0.6 tedy funguje.

Jenže **28 z těch 33 chyb byla jedna a ta samá věc**: `Cannot connect to host 192.168.1.188:80`. Gatewaje během běhu vypadávají ze sítě.

#### Přidáno a vylepšeno

- **Hromadná šablona si nezdařené displeje sama zařadí znovu na konec fronty.** Až třikrát. Na regálu o sto displejích je selhání kvůli krátkému výpadku rádia normální jev, ne výjimka — a hledat potom ve stovce řádků těch pár, co nedojely, je nepoužitelné.

  Na **konec** fronty, ne na začátek, a to je celý smysl: displej, který právě selhal, má ze všech nejmenší šanci uspět hned teď — jeho rádio je zaneprázdněné, gateway couvá po chybě, nebo se panel ještě překresluje. Až se mezitím zapíše zbytek regálu, všechny tři důvody pominou. A hlavně: jeden nedosažitelný displej tím nikdy nezablokuje frontu za sebou.

  Řádek ve frontě se označí jako „2. pokus", aby nevypadal jako duplikát.

#### Opraveno

- **Firmware 0.1.76: gateway si už neplete „jsem připojená" s „jde to ke mně".**

  Měřeno na regálu, okno 25 minut, čtyři gatewaje: **20 samostatných výpadků, 8 až 441 sekund dlouhých**, dohromady víc nedostupného času než kolik trvalo celé okno. A u většiny z nich si toho deska vůbec nevšimla — `uptime` běžel dál a `wifi_disconnect_count` se nepohnul, takže `WiFi.status()` po celou dobu hlásil `WL_CONNECTED`, zatímco se k desce nedostal ani ping, ani HTTP.

  Ve firmwaru nebylo nic, co by tenhle stav mohlo vidět, natož z něj odejít — `maintainNetworkServices()` se ptal jen `WiFi.status()`. Deska tedy seděla v přesvědčení, že je na síti, dokud to o minuty později nespravil někdo jiný.

  Nově se spojení **ověřuje, ne věří**: každých 20 sekund malý DNS dotaz na router. Tři ticha po sobě (tedy asi minuta skutečného mlčení) a asociace se zbourá a postaví znovu — `WiFi.reconnect()` na tohle nestačí, protože deska si myslí, že už připojená je. Během přenosu nebo OTA se neprobuje vůbec, aby to nesoupeřilo s BLE o rádio.

- **Gateway hlásí, na kterém AP a kanálu vlastně visí** (`wifi_bssid`, `wifi_channel`), plus počet vynucených obnov spojení. Když zmlkne všechno naráz, tohle je to, co odliší jedno zlobící AP od čtyř desek selhávajících nezávisle. U vás už to jednu věc ukázalo: všechny čtyři gatewaje nevisí na routeru `192.168.1.1`, ale na přístupovém bodě `74:4D:28:85:7C:BE` (`192.168.1.254`) na kanálu 5.

**Aktualizujte gatewaje na 0.1.76.** 0.1.74 stále nepoužívejte.

### Jedna ztracená odpověď už neznamená, že gateway zmizí

#### Jedna ztracená odpověď už neznamená, že gateway zmizí

Tohle je oprava toho, proč vám gatewaje vypadávaly z nabídky a proč regál zapisovala jen Home Assistant, i když všechny čtyři gatewaje fungovaly.

Nejdřív co se změřilo na vašem regálu. Všechny čtyři gatewaje na 0.1.75 odpovídají za 0,1–0,5 s a jejich sken se vrací celý. Když se na ně nepřetržitě pinguje a nic jiného se nedělá, neztratí se ani jeden paket za 25 sekund. Ale ve chvíli, kdy se všechny čtyři skenují **současně** — což integrace dělala každých 30 sekund — se ztratí právě jeden paket na **každé z nich, v tu samou sekundu**.

Ty ztráty tedy nejsou nezávislé. Gatewaje stojí na jednom regálu, dělí se o jedno pásmo 2,4 GHz mezi sebou i se stovkou displejů, které skenují, a každý ESP32 má jediné rádio pro Wi-Fi i pro BLE. Ztráty proto přicházejí pohromadě, na všech gatewayích zároveň, a přicházejí přesně tehdy, když integrace sama pošle všechna rádia do práce.

Dvě místa v kódu z toho udělala nahlášený problém:

**Jedna pomalá odpověď smazala všechny cesty a i pamět na ně.** Seznam gatewayí se načítal uvnitř stejného časového limitu jako skeny, a když limit vypršel, seznam se vyprázdnil. To vypadá jako malá škoda, ale není: přes tento seznam se dohledávají **obě** záložní cesty — třicetiminutová paměť z vyhledávání i dříve potvrzené cesty. Jeden pomalý sken tak vypnul právě ty dva mechanismy, které mají vynechaný sken zakrýt, takže nezůstala žádná cesta přes gateway — a konec toho bloku pak tímto prázdnem přepsal i cache, která si cesty pamatovala.

To není zakolísání, to je západka. Všechno spadlo na vlastní Bluetooth adaptér Home Assistanta a zůstalo tam, dokud neproběhl čistý sken **všech** gatewayí. Se čtyřmi gatewayemi v jednom pásmu se stovkou displejů se na to čeká dlouho. Proto regál zapisovala jen HA.

**A jeden neúspěšný dotaz stačil na to označit gateway za offline.** Jednou za 30 sekund, jediným požadavkem — tedy přesně tím požadavkem, který se nejspíš ztratí.

#### Opraveno

- **Seznam gatewayí přežije neúspěšný sken.** Načítá se zvlášť a mimo časový limit skenů, takže obě záložní cesty mají pořád k čemu se dohledat.
- **Každý sken má vlastní strop.** Jedna zaseknutá gateway přijde jen o svůj výsledek; ostatní si své cesty ponechají. Dřív jeden společný limit zrušil i skeny gatewayí, které už dávno odpověděly.
- **Skeny se rozprostřou v čase.** Gatewaje se už nespouští v jeden okamžik, takže si navzájem neberou pásmo — a hlavně nezhasnou všechny naráz.
- **Neúspěšný dotaz se zopakuje.** Až gateway neodpoví dvakrát, teprve pak se řeší jako nedostupná. Stojí to jeden požadavek a jen tam, kde už něco selhalo; vyhledávání přes mDNS zůstává jako druhá linie pro gateway, která se opravdu přestěhovala.

Bez změny firmwaru — 0.1.75 zůstává aktuální. **0.1.74 nepoužívejte.**

### Gatewaye zase slyší displeje

#### Gatewaye zase slyší displeje — ověřeno na hardwaru

**Firmware 0.1.74 nepoužívejte.** Byla to moje chybná oprava a rozbila sken víc, než byl rozbitý předtím. Přeskočte ji na **0.1.75**.

Sken odpovídá tak, že se JSON posílá přes web server po malých kouscích. Dvě předchozí odpovědi byly špatné:
- Sestavení celého těla do jednoho `String` potřebuje souvislý blok asi dvojnásobku délky. Tyto gatewaje mají největší volný blok okolo 8 kB, takže sken slyšící regál byl mlčky odseknutý v půlce textu a integrace ho nepřečetla vůbec.
- Serializace přímo do `server.client()` sice vyrovnávací paměť odstranila, ale zapisovala do surového neblokujícího socketu. ArduinoJson posílá po drobných kouscích a každý zápis do plného socketu vrátil `EAGAIN` — `[E][WiFiClient.cpp:429] write(): fail on fd 49, errno: 11`. Tělo odešlo krátké nebo vůbec. Odtud „gatewaye nevidí displeje a odpojují se".

`sendContent` je kód, který se socketem umí pracovat. Plněný z 512bajtové vyrovnávací paměti nepotřebuje velkou alokaci ani žádné opakování, při jakékoli délce odpovědi.

Změřeno na gatewayi po nahrání 0.1.75:

```
http 200   10234 B   8,3 s
device_count: 90 | dorazilo: 90 | shoda: ANO
z toho DRATEK: 88 displejů
```

Dva a půl násobek starého 4kB stropu, kompletní a parsovatelné. Tatáž gateway předtím nabízela **nula** tras.

### „Gateway is busy" už aktualizaci neodmítne

#### „Gateway is busy" už aktualizaci neodmítne
`busy` neznamenalo, že gateway něco dělá – znamenalo, že **tahle integrace drží její HTTP zámek**. A předchozí zaseknuté nahrávání ho drželo celých 300 sekund, takže druhý pokus dostal „gateway je zaneprázdněná", zatímco ta krabička odpovídala na `/api/status` za desetinu sekundy. Aktualizace pak odmítla začít, což je to jediné, co dělat nesmí – nahrávání si ten zámek vezme stejně a klidně počká ve řadě.

- Sonda před aktualizací je tam jen kvůli zjištění typu čipu. Když se nedostane ke slovu, použije se **typ čipu z posledního úspěšného dotazu** a aktualizace pokračuje. Obraz se proti němu pořád kontroluje a firmware 0.1.70 a novější si cizí obraz odmítne sám, ještě než zapíše bajt – ta pojistka na téhle sondě nestojí.
- Limit nahrávání snížen z **300 na 90 sekund**. Funkční nahrávání proběhne v řádu sekund (ověřeno na železe, celých 1,1 MB napoprvé). Ten dlouhý limit jsem zvolil, když jsem ještě mylně podezříval propustnost, a jediné, co určoval, bylo jak dlouho si rozbitý pokus drží gateway jako rukojmí.

### Proč tři gatewaye „neslyšely" nic

#### Proč tři gatewaye „neslyšely" nic
Mapa připojení to ukázala naostro: 35 displejů na Bluetooth Home Assistantu, 66 na jedné gatewayi a **nula na třech ostatních**, přesto že stojí vedle sebe. Nebyla to chyba směrování – integrace si opravdu myslela, že neslyší nic.

Gateway staví odpověď na `/api/scan` do jednoho `String` v paměti. Ten potřebuje souvislý blok přibližně dvojnásobku své délky, a tyto gatewaje běží s největším volným blokem okolo 8 kB, jakmile si BLE a odložený obraz vezmou své. Sken, který slyší regál displejů, se serializuje na víc než 4 kB – `String` se nedokáže zvětšit, Arduino ho mlčky odsekne, a co odejde na síť je platný JSON přeseknutý v půlce textu. Změřeno přímo: odpověď 4123 bajtů končící `Unterminated string`.

Integrace takový sken nepřečte, vyhodnotí ho jako selhaný a **ta gateway nenabídne žádnou trasu**. Gateway zmizela ze směrování *právě proto*, že slyší hodně displejů.

- Firmware **0.1.74-gateway** posílá JSON přímo do socketu místo do vyrovnávací paměti. Žádný souvislý blok už není potřeba, při jakékoli délce.
- Odpověď navíc uvádí `device_count`, takže odseknutá odpověď je rozeznatelná od tiché sítě.
- Integrace nečitelný sken **nahlásí do logu** místo aby ho spolkla. Dosud to bylo to nejtišší možné selhání.

#### Fronta
- **Zařazená úloha už netvrdí, že má trasu.** Trasa u zařazení je jen záloha pro případ, že se výběr nepovede, a zástupný klíč zámku – skutečná volba padne až při zápisu. Řádek fronty teď říká „Trasa se určí při zápisu", dokud opravdu nezačne zapisovat.

### Fronta rozhoduje o trase až když na zápis dojde řada

#### Fronta rozhoduje o trase až když na zápis dojde řada
- Dosud se rádio vybralo ve chvíli zařazení do fronty. Hromadné odeslání zařadí stovku displejů během několika sekund, takže se celý regál rozdal z jednoho snímku toho, která gateway zrovna vypadala volně – a nic pozdějšího už úlohu nepřesunulo na rádio, které se mezitím uvolnilo. Gateway stojící přímo u displejů tak mohla celý běh prostát.
- Nově se trasa volí až při spuštění přenosu: zeptej se, co je nejlepší *teď*, vezmi to rádio pokud je volné, jinak počkej, až se nějaké vrátí, a zeptej se znovu. Čekající úloha z toho těží automaticky – její další pokus je běžné spuštění, takže displej, který byl při zařazení mimo dosah a probudí se u gatewaye, zapíše ta gateway.

#### Hromadné odeslání
- **Před odesláním proběhne sken a počká se na něj.** Panel staví seznam displejů z živých BLE advertisementů, takže čerstvě otevřený jich zná pár – proto první kliknutí odeslalo na jeden displej, druhé na hrstku a teprve čtvrté na celý regál.
- **Panel už neproklikává displeje.** `_device()` odpovídá podle displeje, který se zrovna vykresluje, takže každé překreslení na pozadí – dotaz fronty, dotaz stavu – vykreslilo celý panel jako *ten* displej. Během hromadné akce se překreslování na pozadí odloží a průběh se ukazuje nejvýš dvakrát za sekundu.
- Velké a na výšku otočené displeje dostávají zpět celé logo i s obrázkem displeje, malé samotný nápis. Žlutý pruh dole na čtyřbarevných zůstává oběma.

#### Fronta zápisu
- **Úspěch, který displej nepotvrdil, je jako takový označený.** V měřeném běhu skončilo 70 zápisů s potvrzením displeje a 23 bez něj – všech 23 přes Bluetooth Home Assistantu, kde se na potvrzovací paket čeká jen krátce. Ty se nemusely na displeji projevit, a fronta je přesto hlásila jako hotové.
- **Dvě gatewaje se stejným názvem jsou v řádku fronty rozlišené adresou.** Zámky byly celou dobu správné – dvě různé krabičky, každá svůj – ale ve frontě se obě jmenovaly stejně, takže to vypadalo jako jedno rádio zapisující dva displeje naráz.

### První vydání řady 1.0

Integrace pro Home Assistant k displejům DRATEK eInk přes Bluetooth a ESP32 Wi-Fi gatewaye.

#### Displeje a šablony
- Katalog šablon s vlastním editorem, vazbami na entity Home Assistantu a automatickou aktualizací po změně hodnoty nebo v intervalu.
- Firemní šablony **Logo Drátek** (hromadné odeslání na všechny známé displeje) a **DRÁTEK.CZ** (nápis přes celý displej, na čtyřbarevných se žlutým pruhem dole).
- Nahrání vlastního obrázku s převodem do palety e-papíru, částečné překreslení oblasti, meteoradar, ceny elektřiny, kalendář, odjezdy spojů a další.

#### Fronta zápisu
- Každý zápis je úloha ve frontě. Fronta je serializuje podle rádia, rozděluje zátěž mezi všechny dostupné gatewaye podle délky jejich fronty a drží úlohu pro nedosažitelný displej až 24 hodin – před každým dalším pokusem si znovu vyžádá trasu.
- Ověřeno na regálu se **101 displeji**: 99 úspěšných zápisů rozdělených mezi tři gatewaye a místní Bluetooth.

#### Gatewaye
- Vyhledávání přes mDNS, stav, diagnostika, nahrání firmwaru přes USB i OTA.
- Každý HTTP požadavek na gateway drží zámek dané krabičky – ESP32 obsluhuje jedno spojení naráz a souběžné dotazy ho umlčí.
- OTA aktualizace kontroluje typ čipu v hlavičce obrazu proti čipu, který cíl hlásí, a to na obou stranách. Firmware **0.1.73-gateway**.

#### Poznámka k aktualizaci gatewayí
Gatewaye s firmwarem starším než 0.1.71 potřebují **jednorázové nahrání přes USB kabel**. OTA na nich fungovat nemůže – oprava, která ho zprovozní, je právě v tom firmwaru. Od 0.1.73 dál už OTA funguje, ověřeno na skutečném zařízení.
