"""Parsing of DRATEK manufacturer data (company id 0x5053) from BLE adverts."""

from __future__ import annotations

from .const import DRATEK_COMPANY_ID, RAW_DATA_FLAG
from .quicklz import needs_vendor_framing  # noqa: F401  (re-exported)


def sdk_type_from_raw(raw_type: int) -> int:
    """Mask the flag bits off the advertised type.

    The integration also maps the low byte through its model table; that table
    is not carried here, so the HA side supplies ``sdk_type`` explicitly and
    this value is only a cross-check and a fallback.
    """
    return raw_type & ~RAW_DATA_FLAG & 0xFFFF


def parse_manufacturer_data(data: bytes | bytearray) -> dict | None:
    """Return raw_type, sdk_type, sw, battery from the Picksmart payload."""
    if len(data) < 5:
        return None
    raw_type = (data[4] << 8) | data[0]
    return {
        "raw_type": raw_type,
        "sdk_type": sdk_type_from_raw(raw_type),
        "battery": data[1],
        "sw": data[2],
        "hw": data[3],
    }


def advertisement_entry(address: str, name: str | None, rssi: int | None, manufacturer: dict[int, bytes]) -> dict:
    """One scan entry in the ESP gateway's /api/scan format, plus parsed fields."""
    data = manufacturer.get(DRATEK_COMPANY_ID)
    entry: dict = {
        "address": address.upper(),
        "name": name or "",
        "rssi": rssi,
        "dratek": data is not None,
    }
    if manufacturer:
        first = data if data is not None else next(iter(manufacturer.values()))
        # The ESP reports the first manufacturer record as hex, company id
        # (little endian) first, exactly as NimBLE hands it over.
        company = DRATEK_COMPANY_ID if data is not None else next(iter(manufacturer))
        entry["manufacturer_data"] = (company.to_bytes(2, "little") + bytes(first)).hex().upper()
    if data is not None:
        parsed = parse_manufacturer_data(data)
        if parsed:
            entry.update(parsed)
    return entry
