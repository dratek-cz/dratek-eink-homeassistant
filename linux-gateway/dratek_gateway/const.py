"""Protocol constants shared by the service.

Only values that are part of the display's BLE protocol or of the gateway's
HTTP contract live here. Nothing in this module is specific to one deployment.
"""

from __future__ import annotations

SERVICE_VERSION = "0.1.1"
CHIP_FAMILY = "dratekpro"
PLATFORM = "linux"
MDNS_SERVICE_TYPE = "_dratek-eink-gateway._tcp.local."

DRATEK_COMPANY_ID = 0x5053

CONTROL_CHARS = {
    "0000fef1-0000-1000-8000-00805f9b34fb",
    "0000fdf1-0000-1000-8000-00805f9b34fb",
    "0000fcf1-0000-1000-8000-00805f9b34fb",
    "0000fbf1-0000-1000-8000-00805f9b34fb",
}

WRITE_CHARS = {
    "0000fef2-0000-1000-8000-00805f9b34fb",
    "0000fdf2-0000-1000-8000-00805f9b34fb",
    "0000fcf2-0000-1000-8000-00805f9b34fb",
    "0000fbf2-0000-1000-8000-00805f9b34fb",
}

# Highest number of simultaneous display connections that has been observed to
# work: ten, on one Raspberry Pi 3 Model B with its built-in adapter, with SDK
# type 46 displays only. It is a hard ceiling in this service, not a promise
# for other adapters or models; the effective capacity shrinks at run time when
# connections start timing out.
VERIFIED_MAX_PARALLEL = 10

# Largest payload accepted over HTTP. The biggest panel the integration packs is
# well below this; the limit only protects the Pi's memory.
MAX_PAYLOAD_BYTES = 512 * 1024

# Bit 14 of the advertised type: the display takes the packed planes verbatim.
RAW_DATA_FLAG = 0x4000

# SDK types that need an acknowledged GATT write for every block, and the large
# controllers that get a paced write-without-response stream. Copied from the
# integration's transfer code; they are protocol facts about those types.
WRITE_ACK_SDK_TYPES = {46, 51}
PACED_LARGE_STREAM_SDK_TYPES = {
    136, 139, 142, 155,
    296, 299, 302, 310, 315, 318,
    2635, 4408, 4412, 4556, 4716,
}
