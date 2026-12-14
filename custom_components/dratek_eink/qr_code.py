"""Minimal QR code encoder (byte mode, versions 1-10, levels L/M/Q/H), pure Python, deterministic.

A port of the structure of frontend/qrcode-generator.js (Kazuhiko Arase, MIT) limited to what widgets need:
the mask is chosen with the same penalty rules, so the matrix is identical to that library's for the same
input (tests/test_qr_code.py compares them). frontend/widgets/qr.js is the JavaScript twin used by the
widget engine; widgets draw the matrix as one SVG path.
"""

from __future__ import annotations

from typing import Optional

# [count, total, data(, count, total, data)] per (version-1)*4 + level (L, M, Q, H)
RS_BLOCKS = [[1, 26, 19], [1, 26, 16], [1, 26, 13], [1, 26, 9], [1, 44, 34], [1, 44, 28], [1, 44, 22], [1, 44, 16], [1, 70, 55], [1, 70, 44], [2, 35, 17], [2, 35, 13], [1, 100, 80], [2, 50, 32], [2, 50, 24], [4, 25, 9], [1, 134, 108], [2, 67, 43], [2, 33, 15, 2, 34, 16], [2, 33, 11, 2, 34, 12], [2, 86, 68], [4, 43, 27], [4, 43, 19], [4, 43, 15], [2, 98, 78], [4, 49, 31], [2, 32, 14, 4, 33, 15], [4, 39, 13, 1, 40, 14], [2, 121, 97], [2, 60, 38, 2, 61, 39], [4, 40, 18, 2, 41, 19], [4, 40, 14, 2, 41, 15], [2, 146, 116], [3, 58, 36, 2, 59, 37], [4, 36, 16, 4, 37, 17], [4, 36, 12, 4, 37, 13], [2, 86, 68, 2, 87, 69], [4, 69, 43, 1, 70, 44], [6, 43, 19, 2, 44, 20], [6, 43, 15, 2, 44, 16]]
POSITIONS = [[], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]]
LEVEL_BITS = {"L": 1, "M": 0, "Q": 3, "H": 2}
LEVEL_INDEX = {"L": 0, "M": 1, "Q": 2, "H": 3}

_EXP = [0] * 256
_LOG = [0] * 256
for _i in range(8):
    _EXP[_i] = 1 << _i
for _i in range(8, 256):
    _EXP[_i] = _EXP[_i - 4] ^ _EXP[_i - 5] ^ _EXP[_i - 6] ^ _EXP[_i - 8]
for _i in range(255):
    _LOG[_EXP[_i]] = _i


def _mul(a: int, b: int) -> int:
    return 0 if a == 0 or b == 0 else _EXP[(_LOG[a] + _LOG[b]) % 255]


def _bch_digit(value: int) -> int:
    digit = 0
    while value:
        digit += 1
        value >>= 1
    return digit


def _bch_info(data: int) -> int:
    g15 = (1 << 10) | (1 << 8) | (1 << 5) | (1 << 4) | (1 << 2) | (1 << 1) | 1
    d = data << 10
    while _bch_digit(d) - _bch_digit(g15) >= 0:
        d ^= g15 << (_bch_digit(d) - _bch_digit(g15))
    return ((data << 10) | d) ^ ((1 << 14) | (1 << 12) | (1 << 10) | (1 << 4) | (1 << 1))


def _bch_version(data: int) -> int:
    g18 = (1 << 12) | (1 << 11) | (1 << 10) | (1 << 9) | (1 << 8) | (1 << 5) | (1 << 2) | 1
    d = data << 12
    while _bch_digit(d) - _bch_digit(g18) >= 0:
        d ^= g18 << (_bch_digit(d) - _bch_digit(g18))
    return (data << 12) | d


def _mask(pattern: int, i: int, j: int) -> bool:
    return (
        (i + j) % 2 == 0, i % 2 == 0, j % 3 == 0, (i + j) % 3 == 0, (i // 2 + j // 3) % 2 == 0,
        (i * j) % 2 + (i * j) % 3 == 0, ((i * j) % 2 + (i * j) % 3) % 2 == 0, ((i * j) % 3 + (i + j) % 2) % 2 == 0,
    )[pattern]


def _blocks(version: int, level: str) -> list[tuple[int, int]]:
    row = RS_BLOCKS[(version - 1) * 4 + LEVEL_INDEX[level]]
    out: list[tuple[int, int]] = []
    for index in range(0, len(row), 3):
        out.extend([(row[index + 1], row[index + 2])] * row[index])
    return out


def _rs_poly(count: int) -> list[int]:
    poly = [1]
    for i in range(count):
        nxt = [0] * (len(poly) + 1)
        for k, coef in enumerate(poly):
            nxt[k] ^= coef
            nxt[k + 1] ^= _mul(coef, _EXP[i])
        poly = nxt
    return poly


def _ec_bytes(data: list[int], count: int) -> list[int]:
    gen = _rs_poly(count)
    work = list(data) + [0] * count
    for k in range(len(data)):
        lead = work[k]
        if lead:
            for m, coef in enumerate(gen):
                work[k + m] ^= _mul(coef, lead)
    return work[len(data):]


def _codewords(payload: bytes, version: int, level: str) -> Optional[list[int]]:
    blocks = _blocks(version, level)
    capacity = sum(d for _t, d in blocks) * 8
    bits: list[int] = []

    def put(value: int, length: int) -> None:
        for i in range(length - 1, -1, -1):
            bits.append((value >> i) & 1)

    put(4, 4)
    put(len(payload), 8 if version < 10 else 16)
    for byte in payload:
        put(byte, 8)
    if len(bits) > capacity:
        return None
    if len(bits) + 4 <= capacity:
        put(0, 4)
    while len(bits) % 8:
        bits.append(0)
    pad = 0
    while len(bits) < capacity:
        put(0xEC if pad % 2 == 0 else 0x11, 8)
        pad += 1
    data = [int("".join(str(b) for b in bits[i:i + 8]), 2) for i in range(0, len(bits), 8)]
    dc: list[list[int]] = []
    ec: list[list[int]] = []
    offset = 0
    for total, count in blocks:
        chunk = data[offset:offset + count]
        offset += count
        dc.append(chunk)
        ec.append(_ec_bytes(chunk, total - count))
    out: list[int] = []
    for i in range(max(len(c) for c in dc)):
        for chunk in dc:
            if i < len(chunk):
                out.append(chunk[i])
    for i in range(max(len(c) for c in ec)):
        for chunk in ec:
            if i < len(chunk):
                out.append(chunk[i])
    return out


def _build(version: int, level: str, codewords: list[int], pattern: int, test: bool) -> list[list[Optional[bool]]]:
    n = version * 4 + 17
    m: list[list[Optional[bool]]] = [[None] * n for _ in range(n)]

    def probe(row: int, col: int) -> None:
        for r in range(-1, 8):
            if row + r <= -1 or n <= row + r:
                continue
            for c in range(-1, 8):
                if col + c <= -1 or n <= col + c:
                    continue
                m[row + r][col + c] = (0 <= r <= 6 and c in (0, 6)) or (0 <= c <= 6 and r in (0, 6)) or (2 <= r <= 4 and 2 <= c <= 4)

    probe(0, 0)
    probe(n - 7, 0)
    probe(0, n - 7)
    pos = POSITIONS[version - 1]
    for row in pos:
        for col in pos:
            if m[row][col] is not None:
                continue
            for r in range(-2, 3):
                for c in range(-2, 3):
                    m[row + r][col + c] = r in (-2, 2) or c in (-2, 2) or (r == 0 and c == 0)
    for r in range(8, n - 8):
        if m[r][6] is None:
            m[r][6] = r % 2 == 0
    for c in range(8, n - 8):
        if m[6][c] is None:
            m[6][c] = c % 2 == 0
    bits = _bch_info((LEVEL_BITS[level] << 3) | pattern)
    for i in range(15):
        mod = (not test) and ((bits >> i) & 1) == 1
        if i < 6:
            m[i][8] = mod
        elif i < 8:
            m[i + 1][8] = mod
        else:
            m[n - 15 + i][8] = mod
        if i < 8:
            m[8][n - i - 1] = mod
        elif i < 9:
            m[8][15 - i - 1 + 1] = mod
        else:
            m[8][15 - i - 1] = mod
    m[n - 8][8] = not test
    if version >= 7:
        vbits = _bch_version(version)
        for i in range(18):
            mod = (not test) and ((vbits >> i) & 1) == 1
            m[i // 3][i % 3 + n - 8 - 3] = mod
            m[i % 3 + n - 8 - 3][i // 3] = mod
    inc, row, bit, byte = -1, n - 1, 7, 0
    col = n - 1
    while col > 0:
        if col == 6:
            col -= 1
        while True:
            for c in range(2):
                if m[row][col - c] is None:
                    dark = byte < len(codewords) and ((codewords[byte] >> bit) & 1) == 1
                    if _mask(pattern, row, col - c):
                        dark = not dark
                    m[row][col - c] = dark
                    bit -= 1
                    if bit == -1:
                        byte += 1
                        bit = 7
            row += inc
            if row < 0 or n <= row:
                row -= inc
                inc = -inc
                break
        col -= 2
    return m


def _lost_point(m: list[list[Optional[bool]]]) -> float:
    n = len(m)
    lost = 0
    for row in range(n):
        for col in range(n):
            same = 0
            dark = m[row][col]
            for r in range(-1, 2):
                if row + r < 0 or n <= row + r:
                    continue
                for c in range(-1, 2):
                    if col + c < 0 or n <= col + c or (r == 0 and c == 0):
                        continue
                    if dark == m[row + r][col + c]:
                        same += 1
            if same > 5:
                lost += 3 + same - 5
    for row in range(n - 1):
        for col in range(n - 1):
            count = sum(1 for v in (m[row][col], m[row + 1][col], m[row][col + 1], m[row + 1][col + 1]) if v)
            if count in (0, 4):
                lost += 3
    pattern = (True, False, True, True, True, False, True)
    for row in range(n):
        for col in range(n - 6):
            if all(bool(m[row][col + k]) == pattern[k] for k in range(7)):
                lost += 40
    for col in range(n):
        for row in range(n - 6):
            if all(bool(m[row + k][col]) == pattern[k] for k in range(7)):
                lost += 40
    dark_count = sum(1 for row in m for v in row if v)
    lost += abs(100 * dark_count / n / n - 50) / 5 * 10
    return lost


def make_matrix(text: str, level: str = "M") -> Optional[list[list[int]]]:
    """Rows of 0/1 modules for the UTF-8 bytes of `text`, or None when it does not fit versions 1-10."""
    level = level if level in LEVEL_BITS else "M"
    payload = text.encode("utf-8")
    for version in range(1, 11):
        words = _codewords(payload, version, level)
        if words is None:
            continue
        best, best_lost = 0, 0.0
        for pattern in range(8):
            lost = _lost_point(_build(version, level, words, pattern, True))
            if pattern == 0 or best_lost > lost:
                best, best_lost = pattern, lost
        return [[1 if v else 0 for v in row] for row in _build(version, level, words, best, False)]
    return None
