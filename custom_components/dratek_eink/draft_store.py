"""Pure helpers for the display-draft storage (no Home Assistant imports).

Three jobs, all lossless and tolerant of malformed data:

* on-disk compaction: long strings (embedded images) that occur more than once in
  one draft - template_config.image_library, custom_image_data,
  custom_image_variants and the whole sent_template_config copy - are stored once in
  ``draft["_blobs"]`` and referenced by a ``@blob:<sha1>.<length>`` marker. The
  in-memory form that the rest of the integration uses is always the expanded one;
* light listing: ``light_draft`` replaces long strings with the same markers so the
  list command does not ship megabytes of images; ``resolve_markers`` turns markers
  back into the real strings (from the stored draft) when a client saves a draft
  that still contains them;
* verification: every compaction is round-trip checked, otherwise the draft is
  stored unchanged.
"""

from __future__ import annotations

import hashlib
import logging
import re
from typing import Any

_LOGGER = logging.getLogger(__name__)

STORAGE_FORMAT = 2
STORAGE_FORMAT_KEY = "storage_format"
BLOBS_KEY = "_blobs"
LIGHT_KEY = "_light"
OMITTED_BYTES_KEY = "_omitted_bytes"
# Strings shorter than this are never replaced (markers would not save anything).
MIN_BLOB_LENGTH = 2048
# Top-level keys whose strings stay inline everywhere (small previews the list needs).
INLINE_KEYS = ("preview_image",)
CLIENT_ONLY_KEYS = (BLOBS_KEY, LIGHT_KEY, OMITTED_BYTES_KEY)

_MARKER_RE = re.compile(r"@blob:[0-9a-f]{20}\.[0-9]{1,10}")
_HASH_MEMO: dict[str, str] = {}
# The memo is keyed by the full text, so it pins every string it has seen - an
# embedded image is hundreds of kilobytes. Bound it by total size, not only by
# entry count, or replaced images stay in memory until 400 others have passed.
_HASH_MEMO_MAX_ENTRIES = 400
_HASH_MEMO_MAX_CHARS = 16 * 1024 * 1024
_hash_memo_chars = 0


class UnresolvedMarker(ValueError):
    """A draft sent by a client references data the server does not hold."""


def blob_marker(text: str) -> str:
    global _hash_memo_chars
    marker = _HASH_MEMO.get(text)
    if marker is None:
        if (
            len(_HASH_MEMO) > _HASH_MEMO_MAX_ENTRIES
            or _hash_memo_chars + len(text) > _HASH_MEMO_MAX_CHARS
        ):
            _HASH_MEMO.clear()
            _hash_memo_chars = 0
        digest = hashlib.sha1(text.encode("utf-8", "surrogatepass")).hexdigest()[:20]
        marker = f"@blob:{digest}.{len(text)}"
        _HASH_MEMO[text] = marker
        _hash_memo_chars += len(text)
    return marker


def _is_marker(value: Any) -> bool:
    return isinstance(value, str) and value.startswith("@blob:") and _MARKER_RE.fullmatch(value) is not None


def _top_level_items(draft: dict[str, Any]):
    for key, value in draft.items():
        if key in INLINE_KEYS or key == BLOBS_KEY:
            continue
        yield key, value


def _walk_strings(value: Any, visit) -> None:
    """Call visit(str) for every string value (iterative: deep data cannot overflow)."""
    stack = [value]
    while stack:
        item = stack.pop()
        if isinstance(item, str):
            visit(item)
        elif isinstance(item, dict):
            stack.extend(item.values())
        elif isinstance(item, list):
            stack.extend(item)


def _map_strings(value: Any, func) -> Any:
    """Return a copy of value with func applied to every string (recursive, depth-limited)."""
    if isinstance(value, str):
        return func(value)
    if isinstance(value, dict):
        return {key: _map_strings(item, func) for key, item in value.items()}
    if isinstance(value, list):
        return [_map_strings(item, func) for item in value]
    return value


def _contains_marker(draft: dict[str, Any]) -> bool:
    found = []

    def visit(text: str) -> None:
        if text.startswith("@blob:"):
            found.append(text)

    for _key, value in _top_level_items(draft):
        _walk_strings(value, visit)
    return bool(found)


# --------------------------------------------------------------------------- disk
def compact_draft(draft: Any) -> Any:
    """Return the on-disk form of a draft (or the draft itself when nothing to gain)."""
    if not isinstance(draft, dict) or BLOBS_KEY in draft:
        return draft
    try:
        counts: dict[str, int] = {}

        def count(text: str) -> None:
            if len(text) >= MIN_BLOB_LENGTH:
                counts[text] = counts.get(text, 0) + 1

        for _key, value in _top_level_items(draft):
            _walk_strings(value, count)
        repeated = {text for text, number in counts.items() if number > 1}
        if not repeated or _contains_marker(draft):
            return draft
        blobs = {blob_marker(text): text for text in repeated}

        def replace(text: str) -> str:
            return blob_marker(text) if text in repeated else text

        compacted = {
            key: (value if key in INLINE_KEYS else _map_strings(value, replace))
            for key, value in draft.items()
        }
        compacted[BLOBS_KEY] = blobs
        if expand_draft(compacted) != draft:
            _LOGGER.warning("Draft compaction failed verification; stored unchanged")
            return draft
        return compacted
    except Exception:  # noqa: BLE001 - never let storage compaction lose a draft
        _LOGGER.exception("Draft compaction failed; stored unchanged")
        return draft


def expand_draft(draft: Any) -> Any:
    """Inverse of compact_draft. Unknown shapes and unresolved markers stay untouched."""
    if not isinstance(draft, dict) or BLOBS_KEY not in draft:
        return draft
    blobs = draft.get(BLOBS_KEY)
    if not isinstance(blobs, dict) or not blobs:
        return draft
    try:
        missing = []

        def restore(text: str) -> str:
            if text.startswith("@blob:"):
                replacement = blobs.get(text)
                if isinstance(replacement, str):
                    return replacement
                if _is_marker(text):
                    missing.append(text)
            return text

        expanded = {
            key: (value if key in INLINE_KEYS else _map_strings(value, restore))
            for key, value in draft.items()
            if key != BLOBS_KEY
        }
        if missing:
            _LOGGER.error("Draft references %d missing blobs; kept as stored", len(missing))
            return draft
        return expanded
    except Exception:  # noqa: BLE001
        _LOGGER.exception("Draft expansion failed; kept as stored")
        return draft


def serialize_project_data(data: Any, cache: dict | None = None, dirty: Any = None) -> Any:
    """Disk form of the whole project store data (drafts compacted, format marked).

    cache: {address: (draft_object, compacted)} reused for drafts that are not dirty
    (dirty is a set of addresses, or None meaning everything is dirty).
    """
    if not isinstance(data, dict):
        return data
    drafts = data.get("device_drafts")
    result = dict(data)
    if isinstance(drafts, dict):
        out: dict[str, Any] = {}
        for address, draft in drafts.items():
            hit = cache.get(address) if cache is not None else None
            if hit is not None and hit[0] is draft and dirty is not None and address not in dirty:
                out[address] = hit[1]
                continue
            compacted = compact_draft(draft)
            if cache is not None:
                cache[address] = (draft, compacted)
            out[address] = compacted
        if cache is not None:
            for address in [key for key in cache if key not in drafts]:
                del cache[address]
        result["device_drafts"] = out
    result[STORAGE_FORMAT_KEY] = STORAGE_FORMAT
    return result


def expand_project_data(raw: Any) -> tuple[Any, bool]:
    """Expand a loaded store payload. Returns (data, needs_migration)."""
    if not isinstance(raw, dict):
        return raw, False
    result = dict(raw)
    result.pop(STORAGE_FORMAT_KEY, None)
    drafts = result.get("device_drafts")
    if isinstance(drafts, dict):
        result["device_drafts"] = {address: expand_draft(draft) for address, draft in drafts.items()}
    needs_migration = raw.get(STORAGE_FORMAT_KEY) != STORAGE_FORMAT and (
        isinstance(result.get("device_drafts"), dict)
        and any(compact_draft(draft) is not draft for draft in result["device_drafts"].values())
    )
    return result, needs_migration


# --------------------------------------------------------------------- websocket
def light_draft(draft: Any) -> Any:
    """List-sized copy: long strings -> markers, flagged with _light. Small drafts unchanged."""
    if not isinstance(draft, dict):
        return draft
    omitted = 0

    def shrink(text: str) -> str:
        nonlocal omitted
        if len(text) >= MIN_BLOB_LENGTH:
            omitted += len(text)
            return blob_marker(text)
        return text

    try:
        light = {
            key: (value if key in INLINE_KEYS else _map_strings(value, shrink))
            for key, value in draft.items()
            if key != BLOBS_KEY
        }
    except RecursionError:
        return draft
    if not omitted:
        return draft
    light[LIGHT_KEY] = True
    light[OMITTED_BYTES_KEY] = omitted
    return light


def _draft_index(draft: Any) -> dict[str, str]:
    index: dict[str, str] = {}
    if isinstance(draft, dict):
        def visit(text: str) -> None:
            if len(text) >= MIN_BLOB_LENGTH:
                index.setdefault(blob_marker(text), text)

        for _key, value in _top_level_items(draft):
            _walk_strings(value, visit)
    return index


def resolve_incoming_draft(incoming: dict[str, Any], stored: Any) -> dict[str, Any]:
    """Prepare a client draft for storage: drop client-only flags, resolve markers.

    Raises UnresolvedMarker when a marker cannot be resolved from the stored draft
    (storing it would replace real data with a placeholder).
    """
    draft = {key: value for key, value in incoming.items() if key not in CLIENT_ONLY_KEYS}
    markers: set[str] = set()

    def visit(text: str) -> None:
        if text.startswith("@blob:") and _is_marker(text):
            markers.add(text)

    for _key, value in _top_level_items(draft):
        _walk_strings(value, visit)
    if not markers:
        return draft
    index = _draft_index(stored)
    unresolved = [marker for marker in markers if marker not in index]
    if unresolved:
        raise UnresolvedMarker(f"{len(unresolved)} image placeholders cannot be resolved")
    return {
        key: (value if key in INLINE_KEYS else _map_strings(value, lambda text: index.get(text, text)))
        for key, value in draft.items()
    }
