"""Bounded decoding of design images that arrive over the websocket.

A PNG of a few kilobytes can declare tens of millions of pixels. Decoding one
on the event loop would stall Home Assistant for seconds and allocate hundreds
of megabytes, so the size is read from the header first and the decode itself
runs in the executor.
"""

from __future__ import annotations

import base64
import io
from typing import Any

from PIL import Image

# The largest panel the integration drives is far below this; the cap exists
# only to refuse images that are obviously not a display design.
MAX_DESIGN_SIDE = 8192
MAX_DESIGN_PIXELS = 32 * 1024 * 1024


def decode_design_image(image_data: str, *, validate: bool = False) -> Image.Image:
    """Decode a (data URL or bare) base64 image into an RGB image.

    Raises ValueError for undecodable input or an image that is too large.
    """
    encoded = str(image_data or "")
    if "," in encoded:
        encoded = encoded.split(",", 1)[1]
    try:
        raw = base64.b64decode(encoded, validate=validate)
        image = Image.open(io.BytesIO(raw))
        width, height = image.size
        if (
            width < 1
            or height < 1
            or max(width, height) > MAX_DESIGN_SIDE
            or width * height > MAX_DESIGN_PIXELS
        ):
            raise ValueError(f"Design image of {width}x{height} px is too large.")
        return image.convert("RGB")
    except Image.DecompressionBombError as exc:
        raise ValueError("Design image is too large.") from exc
    except (OSError, TypeError) as exc:
        # binascii.Error and PIL's UnidentifiedImageError are ValueError / OSError.
        raise ValueError(f"Design image could not be read: {exc}") from exc


async def async_decode_design_image(
    hass: Any, image_data: str, *, validate: bool = False
) -> Image.Image:
    """decode_design_image off the event loop."""
    return await hass.async_add_executor_job(
        lambda: decode_design_image(image_data, validate=validate)
    )
