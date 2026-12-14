"""Ink palettes of the supported displays, and which of them can really be sent.

Two different questions are answered here, and they must not be confused:

* ``physical_palette``  - the inks the panel can show, derived from the vendor
  model name in ``SDK_MODELS`` ("BWRGBY" = black, white, red, green, blue,
  yellow). For the generic "Color" models the name says nothing about the
  pigments; they are assumed to be Spectra 6 style (black, white, red, yellow,
  green, blue) and flagged ``assumed``.
* ``send_palette``      - the palette the panel UI and the quantiser may use
  for this display today. It is the physical palette only when this integration
  has a packer for it. The vendor byte layout of the six/seven-colour panels is
  not implemented (``pack_bwr_image`` has only two-bit-plane BWR and 2 bpp BWRY
  packers), so for those models the send palette stays at the long-standing
  three-colour fallback and the flow that exists today is untouched.

To enable a six-colour model: implement and verify its packer on hardware, then
add its SDK type to ``SIX_COLOUR_WIRE_READY``. Nothing else needs to change; the
panel follows ``palette_send``.

Pure data, no Pillow or Home Assistant imports, so it is importable anywhere.
"""

from __future__ import annotations

import re

from .const import SDK_MODELS

# Pipeline ("master") values. These are the exact RGB triples the quantiser
# emits and the packers classify. They are deliberately saturated: the packers
# and the panel threshold on channel values, so a muted tone would fall into the
# wrong class. BWR_RED / BWR_YELLOW in render.py are the same triples.
INK_MASTER: dict[str, tuple[int, int, int]] = {
    "black": (0, 0, 0),
    "white": (255, 255, 255),
    "red": (220, 20, 12),
    "yellow": (244, 196, 0),
    "green": (26, 143, 60),
    "blue": (28, 79, 160),
    "orange": (240, 120, 0),
}

PALETTES: dict[str, tuple[str, ...]] = {
    "bw": ("black", "white"),
    "bwr": ("black", "white", "red"),
    "bwry": ("black", "white", "red", "yellow"),
    "bwrgby": ("black", "white", "red", "yellow", "green", "blue"),
    "bwrgbyo": ("black", "white", "red", "yellow", "green", "blue", "orange"),
}

# Palettes the quantiser/packers of this integration support end to end.
SEND_READY_PALETTES = frozenset({"bw", "bwr", "bwry"})

# SDK types whose six/seven-colour packer is implemented AND verified on
# hardware. Empty on purpose: see the module docstring.
SIX_COLOUR_WIRE_READY: frozenset[int] = frozenset()

_NAME_RE = re.compile(r"\b(BWRGBYO|BWRGBY|BWRY|BWR|BW|Color)\b")


def physical_palette(sdk_type: int) -> tuple[str, bool]:
    """(palette key, assumed) for a model; unknown models count as BWR."""
    match = _NAME_RE.search(SDK_MODELS.get(int(sdk_type), ""))
    token = match.group(1) if match else "BWR"
    if token == "Color":
        return "bwrgby", True
    return token.lower(), False


def send_palette(sdk_type: int) -> str:
    """The palette the UI/quantiser may use for this display (see module doc)."""
    key, _assumed = physical_palette(sdk_type)
    if key in SEND_READY_PALETTES:
        return key
    if int(sdk_type) in SIX_COLOUR_WIRE_READY:
        return key
    return "bwr"


def palette_info(sdk_type: int) -> dict[str, object]:
    """Fields added to a discovered display's websocket payload."""
    key, assumed = physical_palette(sdk_type)
    return {
        "palette": key,
        "palette_assumed": assumed,
        "palette_send": send_palette(sdk_type),
    }
