# DRATEK Gateway PRO (Linux / Raspberry Pi)

Samostatná brána mezi Home Assistantem a cenovkami DRATEK eInk. Běží jako služba
na Raspberry Pi, mluví s displeji přes Bluetooth LE (BlueZ + bleak) a s Home
Assistantem přes stejné HTTP API jako brána na ESP32, rozšířené o schopnosti PRO.
ESP32, ESP32-S3 a přímý Bluetooth v Home Assistantu zůstávají beze změny.

Verze služby: **0.1.1** (viz CHANGELOG.md a „Co je a není ověřeno“).

## Co dělá

- **HTTP API** (aiohttp) kompatibilní s ESP: `/api/status`, `/api/scan`,
  `/api/transfer/upload`, `/api/transfer/status`, `/api/transfer/cancel`.
- **mDNS** `_dratek-eink-gateway._tcp.local.` s TXT `id`, `fw`, `chip=dratekpro`,
  `ota=0` (bez tokenu, bez IP adresy). Identita brány `pro-<12 hex>` je odvozená
  z `/etc/machine-id` (zahashovaná), nezávisí na IP ani na přeinstalaci služby.
- **Párování tokenem**: token vznikne při prvním startu, leží v
  `/var/lib/dratek-gateway/token` (0600), zobrazí se na konzoli Pi. Posílá se jen
  v hlavičce `Authorization: Bearer ...` (nebo `X-Dratek-Token`), nikdy v URL,
  TXT ani logu. Porovnání je v konstantním čase, špatné pokusy se omezují.
  Bez tokenu odpoví jen `/api/status`, a to jen identitou (chip, verze, id).
- **Fronta s řízeným souběhem**: Home Assistant drží jedinou hlavní frontu,
  Pi přijme nejvýš `MAX_PENDING` (40) rozpracovaných úloh, dál odpovídá
  `409 gateway_busy` (stejně jako ESP, když je zaneprázdněné). Souběh nejvýš 10
  (pevný strop), zmenšuje se při opakovaných timeoutech připojení a po klidném
  období se po jednom kroku vrací. Jedna MAC = jeden zámek. Nedostupné MAC se
  odloží (20 s, 60 s) a po 3 pokusech selžou jako `display_unreachable`; ostatní
  přenosy tím netrpí. Dávku Pi sbírá nejvýš `BATCH_WINDOW` (1 s), jediná cenovka
  se odešle sama.
- **Odolnost proti restartu**: každá přijatá úloha se před odpovědí `202` uloží
  (fsync). Po restartu se úlohy, u nichž se ještě nic nezapsalo do displeje,
  vrátí do fronty; úlohy, které už zapisovaly, skončí jako `failed` s chybou
  `gateway_transfer_lost_after_restart` (stav displeje Pi nezná) a o opakování
  rozhoduje Home Assistant.
- **Přenos**: sdílený kód z integrace (`dratek_gateway/transfer.py`) posílá už
  PŘIPRAVENÉ bajty (balení, orientace, QuickLZ udělal Home Assistant); nic se
  nepřevádí podruhé. Zachované: GATT potvrzování pro SDK 46/51, `05 08`,
  `vendor_framed`, `sdk_type`, `raw_type`, `software_version`, oblast (partial).
- **Spojení BLE** má jednoho vlastníka (`radio.py`): spojení vytvoří, předá a
  uvolní stejná úloha, odpojení je odolné proti zrušení. Navazování spojení je
  řazené (BlueZ vytváří jedno LE spojení naráz), zápisy běží souběžně.
- **Sken**: souběžné požadavky sdílejí jeden sken, výsledek se drží `SCAN_CACHE_TTL`
  (15 s) a je označen `cached`, `merged`, `stale`, `cache_age_seconds`. Za běhu
  přenosů se nový sken nespouští (vrátí se označená cache, bez cache `409`).

## Kontrakt API (zkráceně)

Všechny odpovědi jsou JSON. Chyby: `{"ok":false,"error":"<kód>","message":"..."}`.
Autorizace: `Authorization: Bearer <token>`.

`GET /api/status` (s tokenem; bez něj jen `ok, gateway_id, hostname, firmware,
chip, platform, ota_supported, auth_required, authorized:false`)

    ok, gateway_id, hostname, firmware, service_version, chip="dratekpro",
    platform="linux", model, ip, mac(null), uptime_ms, ble_initialized,
    mdns_started, ota_supported=false, ota_status, ota_error, partial_update,
    max_upload_payload_bytes, flash_payload_staging=false,
    max_parallel (strop, 10), current_capacity (aktuální), capacity_reduced,
    max_parallel_large (souběh velkých displejů, výchozí 3), active_large,
    queued_large,
    max_pending, active_transfers (drží slot = connecting + transferring),
    connecting, transferring, queued (čeká na Pi, včetně odložených), deferred,
    adapters[{id, powered, capacity}], radio_state ("ok"|"degraded"|"unavailable"),
    last_error, last_scan_age_seconds,
    transfer_status, transfer_job_id, transfer_phase, transfer_last_block,
    transfer_total_blocks, transfer_stall_ms, auth_required, authorized

`GET /api/scan?seconds=1..30[&fresh=1]` → `ok, gateway_id, scan_seconds,
device_count, devices[{address, name, rssi, dratek, manufacturer_data (hex,
company id 5350 první), raw_type, sdk_type, battery, sw, hw}], cached, merged,
stale, cache_age_seconds`. Chyby: `409 gateway_busy`, `503 adapter_unavailable`.

`POST /api/transfer/upload?address=&id=&software_version=&size=` + multipart pole
`payload` (soubor `display.bin`). Volitelně `sdk_type`, `raw_type`,
`vendor_framed=0|1`. Odpověď `202`: `ok, job_id, status:"queued", payload_bytes,
transport, queue_position, queued, active_transfers[, duplicate:true]`.
Stejné `id` + stejný obsah → stejná úloha (`duplicate`), jiný obsah →
`409 job_id_conflict`. Chyby `400`: `invalid_address, invalid_id, invalid_size,
payload_size_mismatch, empty_payload, invalid_software_version, invalid_sdk_type,
invalid_vendor_framed, partial_not_supported`; `413 payload_too_large`;
`409 gateway_busy` (plná fronta, `queue_full:true`, `Retry-After`).
Partial je vypnutý (`partial_update:false`), dokud není ověřen na hardwaru.

`GET /api/transfer/status?id=` → `ok` (true jen při `succeeded`), `job_id,
status` (`queued|running|cancelling|succeeded|failed`), `error, address, phase`
(`queued, waiting_large, scanning, waiting_connect, connecting, negotiating, transferring, writing,
deferred_unreachable, waiting_adapter, done`), `last_block, total_blocks,
progress_percent, stall_ms, created_ms, updated_ms, log[], attempt,
max_attempts, queue_position, retry_in_seconds, restored,
recovery_restart_pending:false`. Neznámé id: `404 transfer_job_not_found`.

`POST /api/transfer/cancel?id=` → `{"ok":true,"status":"cancelled"|"cancelling",
"restart_required":false}` (`already_finished:true` u hotové úlohy). Ruší jedinou
úlohu, ostatní běží dál.

Fáze `deferred_unreachable`, `waiting_adapter` a `waiting_large` jsou ve stavu
`queued`: úloha nedrží slot na Pi, Home Assistant ji nemusí držet ani u sebe.

Provoz (0.1.1): nedostupná cenovka se zkusí až `DRATEK_GATEWAY_MAX_ATTEMPTS`
(4) krát s čekáním `DRATEK_GATEWAY_DEFER_BACKOFF` (výchozí `5,15,30` s) a po
každém neúspěchu se řadí na konec fronty; po chybě „device not found“ se BLE
záznam zahodí a před dalším pokusem se krátce vyhledá cíleným skenem (mimo
zámek spojení; souběžné obnovy téže MAC se sloučí). Záznam z inzerátu platí
`DRATEK_GATEWAY_DEVICE_CACHE_MAX_AGE` (30 s). Velké displeje (payload od
`DRATEK_GATEWAY_LARGE_PAYLOAD_BYTES`, 40000 B, např. 800x480) běží nejvýše
`DRATEK_GATEWAY_MAX_PARALLEL_LARGE` (3) současně v rámci celkového stropu 10.

Chybové kódy úloh: `ble_transfer_failed, display_unreachable, transfer_cancelled,
gateway_transfer_timeout, gateway_transfer_lost_after_restart, queue_timeout,
radio_unavailable`.

## Co je a není ověřeno

Ověřeno (automatické testy, bez hardwaru): fronta, strop 10, souběh, zámek MAC,
odložení, zmenšení a obnova kapacity, zrušení, obnova po restartu, idempotence,
validace, párování, sloučení skenů a shoda odesílaných bajtů s protokolem
displeje na simulátoru (SDK 46 běžný i `vendor_framed`).

**Není ověřeno na hardwaru**: celá tato služba, instalátor a mDNS na skutečném
Pi nebyly spuštěny. Z měření s prototypem je známo jen toto: deset souběžných
spojení a zápisů na jednom Raspberry Pi 3 Model B s vestavěným hci0, SDK 46,
displeje 296 × 128. Jiné modely Pi, SDK, velikosti, USB adaptéry, partial update,
vizuální výsledek na displeji a série 300 cenovek ověřeny nejsou.

## Bezpečnost

Služba je pro důvěryhodnou LAN, **ne pro internet**. HTTP není šifrované, token
putuje v hlavičce v čistém textu po lokální síti; nepřeposílejte port ven a
případně službu dejte za reverzní proxy s TLS. Token lze vyměnit:
`sudo ./install.sh token` zobrazí, `python -m dratek_gateway rotate-token`
vytvoří nový.

## Vývoj a testy

    cd linux-gateway
    python3 -m unittest discover -s tests -t .

Testy nepotřebují aiohttp, bleak ani zeroconf (vrstvy se importují líně a testují
přes simulátor). Instalace na Pi a aktualizace: viz [INSTALL.md](INSTALL.md).
