// Minimální generátor QR kódu (bajtový režim, verze 1-10, úrovně L/M/Q/H) - dvojče qr_code.py (Python).
// Struktura a výběr masky odpovídají knihovně qrcode-generator.js (Kazuhiko Arase, MIT), takže matice je shodná.
const RS_BLOCKS = [[1, 26, 19], [1, 26, 16], [1, 26, 13], [1, 26, 9], [1, 44, 34], [1, 44, 28], [1, 44, 22], [1, 44, 16], [1, 70, 55], [1, 70, 44], [2, 35, 17], [2, 35, 13], [1, 100, 80], [2, 50, 32], [2, 50, 24], [4, 25, 9], [1, 134, 108], [2, 67, 43], [2, 33, 15, 2, 34, 16], [2, 33, 11, 2, 34, 12], [2, 86, 68], [4, 43, 27], [4, 43, 19], [4, 43, 15], [2, 98, 78], [4, 49, 31], [2, 32, 14, 4, 33, 15], [4, 39, 13, 1, 40, 14], [2, 121, 97], [2, 60, 38, 2, 61, 39], [4, 40, 18, 2, 41, 19], [4, 40, 14, 2, 41, 15], [2, 146, 116], [3, 58, 36, 2, 59, 37], [4, 36, 16, 4, 37, 17], [4, 36, 12, 4, 37, 13], [2, 86, 68, 2, 87, 69], [4, 69, 43, 1, 70, 44], [6, 43, 19, 2, 44, 20], [6, 43, 15, 2, 44, 16]];
const POSITIONS = [[], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];
const LEVEL_BITS = { L: 1, M: 0, Q: 3, H: 2 };
const LEVEL_INDEX = { L: 0, M: 1, Q: 2, H: 3 };
const EXP = new Array(256).fill(0);
const LOG = new Array(256).fill(0);
for (let i = 0; i < 8; i += 1) EXP[i] = 1 << i;
for (let i = 8; i < 256; i += 1) EXP[i] = EXP[i - 4] ^ EXP[i - 5] ^ EXP[i - 6] ^ EXP[i - 8];
for (let i = 0; i < 255; i += 1) LOG[EXP[i]] = i;
const mul = (a, b) => (a === 0 || b === 0 ? 0 : EXP[(LOG[a] + LOG[b]) % 255]);
const digit = (v) => { let d = 0; while (v) { d += 1; v >>>= 1; } return d; };
function bchInfo(data) {
  const g15 = (1 << 10) | (1 << 8) | (1 << 5) | (1 << 4) | (1 << 2) | (1 << 1) | 1;
  let d = data << 10;
  while (digit(d) - digit(g15) >= 0) d ^= g15 << (digit(d) - digit(g15));
  return ((data << 10) | d) ^ ((1 << 14) | (1 << 12) | (1 << 10) | (1 << 4) | (1 << 1));
}
function bchVersion(data) {
  const g18 = (1 << 12) | (1 << 11) | (1 << 10) | (1 << 9) | (1 << 8) | (1 << 5) | (1 << 2) | 1;
  let d = data << 12;
  while (digit(d) - digit(g18) >= 0) d ^= g18 << (digit(d) - digit(g18));
  return (data << 12) | d;
}
const maskAt = (p, i, j) => [
  (i + j) % 2 === 0, i % 2 === 0, j % 3 === 0, (i + j) % 3 === 0, (Math.floor(i / 2) + Math.floor(j / 3)) % 2 === 0,
  (i * j) % 2 + (i * j) % 3 === 0, ((i * j) % 2 + (i * j) % 3) % 2 === 0, ((i * j) % 3 + (i + j) % 2) % 2 === 0,
][p];
function blocks(version, level) {
  const row = RS_BLOCKS[(version - 1) * 4 + LEVEL_INDEX[level]];
  const out = [];
  for (let i = 0; i < row.length; i += 3) for (let k = 0; k < row[i]; k += 1) out.push([row[i + 1], row[i + 2]]);
  return out;
}
function rsPoly(count) {
  let poly = [1];
  for (let i = 0; i < count; i += 1) {
    const next = new Array(poly.length + 1).fill(0);
    poly.forEach((coef, k) => { next[k] ^= coef; next[k + 1] ^= mul(coef, EXP[i]); });
    poly = next;
  }
  return poly;
}
function ecBytes(data, count) {
  const gen = rsPoly(count);
  const work = data.concat(new Array(count).fill(0));
  for (let k = 0; k < data.length; k += 1) {
    const lead = work[k];
    if (lead) gen.forEach((coef, m) => { work[k + m] ^= mul(coef, lead); });
  }
  return work.slice(data.length);
}
function codewords(payload, version, level) {
  const bl = blocks(version, level);
  const capacity = bl.reduce((s, b) => s + b[1], 0) * 8;
  const bits = [];
  const put = (value, length) => { for (let i = length - 1; i >= 0; i -= 1) bits.push((value >> i) & 1); };
  put(4, 4);
  put(payload.length, version < 10 ? 8 : 16);
  payload.forEach((b) => put(b, 8));
  if (bits.length > capacity) return null;
  if (bits.length + 4 <= capacity) put(0, 4);
  while (bits.length % 8) bits.push(0);
  let pad = 0;
  while (bits.length < capacity) { put(pad % 2 === 0 ? 0xEC : 0x11, 8); pad += 1; }
  const data = [];
  for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(""), 2));
  const dc = [], ec = [];
  let offset = 0;
  for (const [total, count] of bl) { const chunk = data.slice(offset, offset + count); offset += count; dc.push(chunk); ec.push(ecBytes(chunk, total - count)); }
  const out = [];
  const maxDc = Math.max(...dc.map((c) => c.length)), maxEc = Math.max(...ec.map((c) => c.length));
  for (let i = 0; i < maxDc; i += 1) for (const chunk of dc) if (i < chunk.length) out.push(chunk[i]);
  for (let i = 0; i < maxEc; i += 1) for (const chunk of ec) if (i < chunk.length) out.push(chunk[i]);
  return out;
}
function build(version, level, words, pattern, test) {
  const n = version * 4 + 17;
  const m = Array.from({ length: n }, () => new Array(n).fill(null));
  const probe = (row, col) => {
    for (let r = -1; r <= 7; r += 1) {
      if (row + r <= -1 || n <= row + r) continue;
      for (let c = -1; c <= 7; c += 1) {
        if (col + c <= -1 || n <= col + c) continue;
        m[row + r][col + c] = (r >= 0 && r <= 6 && (c === 0 || c === 6)) || (c >= 0 && c <= 6 && (r === 0 || r === 6)) || (r >= 2 && r <= 4 && c >= 2 && c <= 4);
      }
    }
  };
  probe(0, 0); probe(n - 7, 0); probe(0, n - 7);
  const pos = POSITIONS[version - 1];
  for (const row of pos) for (const col of pos) {
    if (m[row][col] !== null) continue;
    for (let r = -2; r <= 2; r += 1) for (let c = -2; c <= 2; c += 1) m[row + r][col + c] = r === -2 || r === 2 || c === -2 || c === 2 || (r === 0 && c === 0);
  }
  for (let r = 8; r < n - 8; r += 1) if (m[r][6] === null) m[r][6] = r % 2 === 0;
  for (let c = 8; c < n - 8; c += 1) if (m[6][c] === null) m[6][c] = c % 2 === 0;
  const bits = bchInfo((LEVEL_BITS[level] << 3) | pattern);
  for (let i = 0; i < 15; i += 1) {
    const mod = !test && ((bits >> i) & 1) === 1;
    if (i < 6) m[i][8] = mod; else if (i < 8) m[i + 1][8] = mod; else m[n - 15 + i][8] = mod;
    if (i < 8) m[8][n - i - 1] = mod; else if (i < 9) m[8][15 - i - 1 + 1] = mod; else m[8][15 - i - 1] = mod;
  }
  m[n - 8][8] = !test;
  if (version >= 7) {
    const vbits = bchVersion(version);
    for (let i = 0; i < 18; i += 1) {
      const mod = !test && ((vbits >> i) & 1) === 1;
      m[Math.floor(i / 3)][(i % 3) + n - 8 - 3] = mod;
      m[(i % 3) + n - 8 - 3][Math.floor(i / 3)] = mod;
    }
  }
  let inc = -1, row = n - 1, bit = 7, byte = 0;
  for (let col = n - 1; col > 0; col -= 2) {
    if (col === 6) col -= 1;
    for (;;) {
      for (let c = 0; c < 2; c += 1) {
        if (m[row][col - c] === null) {
          let dark = byte < words.length && ((words[byte] >>> bit) & 1) === 1;
          if (maskAt(pattern, row, col - c)) dark = !dark;
          m[row][col - c] = dark;
          bit -= 1;
          if (bit === -1) { byte += 1; bit = 7; }
        }
      }
      row += inc;
      if (row < 0 || n <= row) { row -= inc; inc = -inc; break; }
    }
  }
  return m;
}
function lostPoint(m) {
  const n = m.length;
  let lost = 0;
  for (let row = 0; row < n; row += 1) for (let col = 0; col < n; col += 1) {
    let same = 0;
    const dark = m[row][col];
    for (let r = -1; r <= 1; r += 1) {
      if (row + r < 0 || n <= row + r) continue;
      for (let c = -1; c <= 1; c += 1) {
        if (col + c < 0 || n <= col + c || (r === 0 && c === 0)) continue;
        if (dark === m[row + r][col + c]) same += 1;
      }
    }
    if (same > 5) lost += 3 + same - 5;
  }
  for (let row = 0; row < n - 1; row += 1) for (let col = 0; col < n - 1; col += 1) {
    const count = [m[row][col], m[row + 1][col], m[row][col + 1], m[row + 1][col + 1]].filter(Boolean).length;
    if (count === 0 || count === 4) lost += 3;
  }
  const pattern = [true, false, true, true, true, false, true];
  for (let row = 0; row < n; row += 1) for (let col = 0; col < n - 6; col += 1) if (pattern.every((v, k) => Boolean(m[row][col + k]) === v)) lost += 40;
  for (let col = 0; col < n; col += 1) for (let row = 0; row < n - 6; row += 1) if (pattern.every((v, k) => Boolean(m[row + k][col]) === v)) lost += 40;
  let darkCount = 0;
  for (const r of m) for (const v of r) if (v) darkCount += 1;
  return lost + (Math.abs((100 * darkCount) / n / n - 50) / 5) * 10;
}
// Řádky 0/1 pro UTF-8 bajty textu, nebo null, když se nevejde do verzí 1-10.
export function makeMatrix(text, level = "M") {
  if (!(level in LEVEL_BITS)) level = "M";
  const payload = Array.from(new TextEncoder().encode(String(text)));
  for (let version = 1; version <= 10; version += 1) {
    const words = codewords(payload, version, level);
    if (words === null) continue;
    let best = 0, bestLost = 0;
    for (let pattern = 0; pattern < 8; pattern += 1) {
      const lost = lostPoint(build(version, level, words, pattern, true));
      if (pattern === 0 || bestLost > lost) { best = pattern; bestLost = lost; }
    }
    return build(version, level, words, best, false).map((row) => row.map((v) => (v ? 1 : 0)));
  }
  return null;
}
