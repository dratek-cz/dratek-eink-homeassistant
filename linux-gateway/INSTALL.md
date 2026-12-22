# Instalace DRATEK Gateway PRO na Raspberry Pi

Postup pro Raspberry Pi OS Lite 64 bit (Debian 13), Python 3.11+, vestavěný
Bluetooth (hci0), síť po kabelu. Služba běží pod uživatelem `dratek-gateway`
bez root oprávnění a k BlueZ se dostává přes D-Bus (skupina `bluetooth`).
Root je potřeba jen při instalaci.

## Před instalací

1. `systemctl status bluetooth` – musí běžet `bluetooth.service`.
2. `rfkill list bluetooth` – Bluetooth nesmí být blokovaný (po startu ho dnes
   odblokovává `dratek-radio.service`; tu nijak neměníme).
3. `sudo vcgencmd get_throttled` – hodnota `0x0` je v pořádku. `0x50000` nebo
   podobné znamená (historické) podpětí; před trvalým provozem zkontrolujte
   napájení, jinak jsou výpadky spojení pravděpodobné.
4. Pokud na Pi běží starý prototyp, který drží Bluetooth, zastavte ho (jinak se
   o adaptér perou dva procesy).

## První instalace

Zkopírujte adresář `linux-gateway/` na Pi (např. `scp -r`, `git clone` repa)
a v něm:

    sudo ./install.sh install

Instalátor: doinstaluje `python3-venv`, `bluez`, `curl` (vynechá `--no-apt`),
založí uživatele `dratek-gateway`, vytvoří novou verzi v
`/opt/dratek-gateway/releases/<verze>-<čas>/` s vlastním virtualenv, nastaví
odkaz `current`, nainstaluje `dratek-gateway.service`, spustí ji a ověří
odpověď `/api/status`. Na konci vypíše **párovací token**. Zobrazit ho později
lze `sudo ./install.sh token`.

Nastavení (volitelné) je v `/etc/dratek-gateway/gateway.env`, příklady jsou
v `packaging/gateway.env.example`; po změně `sudo systemctl restart dratek-gateway`.
Výchozí port je 8080 (bez root nelze 80).

Kontrola:

    systemctl status dratek-gateway
    journalctl -u dratek-gateway -f
    curl -s http://127.0.0.1:8080/api/status        # bez tokenu jen identita

## Přidání do Home Assistantu

V panelu DRATEK eInk zvolte „DRATEK Gateway PRO · Raspberry Pi“, „Vyhledat v síti“
(mDNS `_dratek-eink-gateway._tcp`) nebo „Přidat ručně“ (`<ip-nebo-jméno>:8080`)
a zadejte token z konzole. Token se do Home Assistantu zadává jednou.

## Aktualizace

Nový adresář `linux-gateway/` (nová verze) nakopírujte na Pi a spusťte:

    sudo ./install.sh update

Vznikne nová verze vedle staré, služba se přepne a restartuje. Pokud nenaběhne
(do 30 s neodpoví `/api/status`), instalátor sám vrátí předchozí verzi.
Stav (`/var/lib/dratek-gateway`: identita, token, úlohy) a nastavení
(`/etc/dratek-gateway`) se při aktualizaci nemění, takže se nemění ani
identita brány ani token. Rozpracované úlohy se řídí pravidly obnovy z README.
Ponechají se poslední 3 verze.

Verze 0.1.1 přidává volitelné proměnné (`DRATEK_GATEWAY_MAX_ATTEMPTS`,
`DEFER_BACKOFF`, `DEVICE_CACHE_MAX_AGE`, `MAX_PARALLEL_LARGE`,
`LARGE_PAYLOAD_BYTES`, viz `packaging/gateway.env.example`); bez nich platí
výchozí hodnoty a nic se nemusí upravovat. Služba po aktualizaci vyžaduje
restart (`install.sh update` ho provede).

## Návrat zpět

    sudo ./install.sh rollback

Přepne `current` na předchozí verzi a restartuje službu. Dalším spuštěním se
vrátíte zase dopředu. `sudo ./install.sh status` ukáže aktuální a předchozí verzi.

## Odinstalace

    sudo ./install.sh uninstall            # ponechá stav, token a nastavení
    sudo ./install.sh uninstall --purge    # smaže i je (brána dostane novou identitu a token)

## Řešení potíží

- `radio_state: unavailable` ve stavu: adaptér je vypnutý nebo ho BlueZ
  nepouští; zkontrolujte `bluetoothctl show`, `rfkill`, `journalctl -u bluetooth`.
  Služba se po návratu adaptéru zotaví sama a kapacitu vrací postupně.
- `capacity_reduced: true`: opakovaná timeouty při navazování spojení; služba
  sama sníží souběh a po klidném období ho zvedá zpět.
- Chyby HCI nebo podpětí v `dmesg` → napájení / kabel.
- `install.sh` lze nanečisto spustit jako `DRY_RUN=1 ./install.sh install --no-apt`
  (jen vypíše kroky).

Instalátor ani služba nebyly dosud spuštěny na skutečném Raspberry Pi; první
nasazení proveďte při dozoru a zkontrolujte výstup `journalctl`.
