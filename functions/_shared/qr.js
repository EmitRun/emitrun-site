// Compact QR encoder (byte mode, ECC M, versions 1-6). Self-written; no third-party code.
// Used only to draw a passport URL as an SVG. Not a general-purpose library.

const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
})();

function gfMul(a, b) {
  if (!a || !b) return 0;
  return EXP[LOG[a] + LOG[b]];
}

function rsGenerator(ecLen) {
  let poly = [1];
  for (let i = 0; i < ecLen; i++) {
    const next = new Array(poly.length + 1).fill(0);
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], EXP[i]);
    }
    poly = next;
  }
  return poly;
}

function rsEncode(data, ecLen) {
  const gen = rsGenerator(ecLen);
  const res = new Uint8Array(ecLen);
  for (const b of data) {
    const factor = b ^ res[0];
    res.copyWithin(0, 1);
    res[ecLen - 1] = 0;
    if (!factor) continue;
    for (let i = 0; i < ecLen; i++) res[i] ^= gfMul(gen[i + 1], factor);
  }
  return res;
}

// versions 1-6, ECC M: [total codewords, ec per block, blocks]
const VERSIONS = {
  1: { size: 21, data: 16, ec: 10, blocks: 1, align: [] },
  2: { size: 25, data: 28, ec: 16, blocks: 1, align: [18] },
  3: { size: 29, data: 44, ec: 26, blocks: 1, align: [22] },
  4: { size: 33, data: 64, ec: 18, blocks: 2, align: [26] },
  5: { size: 37, data: 86, ec: 24, blocks: 2, align: [30] },
  6: { size: 41, data: 108, ec: 16, blocks: 4, align: [34] }
};

function pickVersion(len) {
  for (const v of [1, 2, 3, 4, 5, 6]) {
    const cap = VERSIONS[v].data - 2;
    if (len <= cap) return v;
  }
  return 0;
}

function bitsToBytes(bits) {
  const out = [];
  for (let i = 0; i < bits.length; i += 8) {
    let b = 0;
    for (let j = 0; j < 8; j++) b = (b << 1) | (bits[i + j] || 0);
    out.push(b);
  }
  return out;
}

function encodeData(text, version) {
  const bytes = new TextEncoder().encode(text);
  const bits = [];
  const push = (val, n) => { for (let i = n - 1; i >= 0; i--) bits.push((val >> i) & 1); };
  push(0b0100, 4);
  push(bytes.length, version < 10 ? 8 : 16);
  for (const b of bytes) push(b, 8);
  const capBits = VERSIONS[version].data * 8;
  const term = Math.min(4, capBits - bits.length);
  for (let i = 0; i < term; i++) bits.push(0);
  while (bits.length % 8) bits.push(0);
  const data = bitsToBytes(bits);
  const pads = [0xec, 0x11];
  let p = 0;
  while (data.length < VERSIONS[version].data) data.push(pads[p++ % 2]);
  return data;
}

function interleave(data, version) {
  const info = VERSIONS[version];
  const shortLen = Math.floor(info.data / info.blocks);
  const longBlocks = info.data % info.blocks;
  const blocks = [];
  let offset = 0;
  for (let i = 0; i < info.blocks; i++) {
    const len = shortLen + (i >= info.blocks - longBlocks ? 1 : 0);
    const chunk = data.slice(offset, offset + len);
    offset += len;
    blocks.push({ data: chunk, ec: rsEncode(chunk, info.ec) });
  }
  const out = [];
  const maxData = Math.max(...blocks.map((b) => b.data.length));
  for (let i = 0; i < maxData; i++) for (const b of blocks) if (i < b.data.length) out.push(b.data[i]);
  for (let i = 0; i < info.ec; i++) for (const b of blocks) out.push(b.ec[i]);
  return out;
}

function placeFinders(mod, size) {
  const draw = (r, c) => {
    for (let y = -1; y <= 7; y++) for (let x = -1; x <= 7; x++) {
      const rr = r + y, cc = c + x;
      if (rr < 0 || cc < 0 || rr >= size || cc >= size) continue;
      const on = x >= 0 && x <= 6 && y >= 0 && y <= 6 && (x === 0 || x === 6 || y === 0 || y === 6 || (x >= 2 && x <= 4 && y >= 2 && y <= 4));
      mod[rr][cc] = on ? 1 : 0;
    }
  };
  draw(0, 0); draw(0, size - 7); draw(size - 7, 0);
}

function placeAlign(mod, size, centers) {
  for (const r of centers) for (const c of centers) {
    if ((r < 9 && c < 9) || (r < 9 && c > size - 10) || (r > size - 10 && c < 9)) continue;
    for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) {
      const on = Math.max(Math.abs(x), Math.abs(y)) !== 1;
      mod[r + y][c + x] = on ? 1 : 0;
    }
  }
}

function reserveFormat(mod, size) {
  for (let i = 0; i < 9; i++) {
    if (mod[8][i] === null) mod[8][i] = 0;
    if (mod[i][8] === null) mod[i][8] = 0;
  }
  for (let i = 0; i < 8; i++) {
    if (mod[8][size - 1 - i] === null) mod[8][size - 1 - i] = 0;
    if (mod[size - 1 - i][8] === null) mod[size - 1 - i][8] = 0;
  }
  mod[size - 8][8] = 1;
}

function maskFn(id, r, c) {
  switch (id) {
    case 0: return (r + c) % 2 === 0;
    case 1: return r % 2 === 0;
    case 2: return c % 3 === 0;
    case 3: return (r + c) % 3 === 0;
    case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
    case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
    case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
    default: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
  }
}

function formatBits(mask) {
  let data = (0b00 << 3) | mask; // ECC M = 00
  let d = data << 10;
  for (let i = 14; i >= 10; i--) if ((d >> i) & 1) d ^= 0x537 << (i - 10);
  return ((data << 10) | d) ^ 0x5412;
}

function applyFormat(mod, size, mask) {
  const bits = formatBits(mask);
  const put = (r, c, i) => { mod[r][c] = (bits >> i) & 1; };
  for (let i = 0; i <= 5; i++) put(8, i, i);
  put(8, 7, 6); put(8, 8, 7); put(7, 8, 8);
  for (let i = 9; i <= 14; i++) put(14 - i, 8, i);
  for (let i = 0; i <= 7; i++) put(size - 1 - i, 8, i);
  for (let i = 8; i <= 14; i++) put(8, size - 15 + i, i);
}

function penalty(mod, size) {
  let score = 0;
  for (let r = 0; r < size; r++) {
    let run = 1;
    for (let c = 1; c < size; c++) {
      if (mod[r][c] === mod[r][c - 1]) { run++; if (run === 5) score += 3; else if (run > 5) score++; }
      else run = 1;
    }
  }
  for (let c = 0; c < size; c++) {
    let run = 1;
    for (let r = 1; r < size; r++) {
      if (mod[r][c] === mod[r - 1][c]) { run++; if (run === 5) score += 3; else if (run > 5) score++; }
      else run = 1;
    }
  }
  for (let r = 0; r < size - 1; r++) for (let c = 0; c < size - 1; c++) {
    const v = mod[r][c];
    if (v === mod[r][c + 1] && v === mod[r + 1][c] && v === mod[r + 1][c + 1]) score += 3;
  }
  let dark = 0;
  for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) if (mod[r][c]) dark++;
  score += Math.floor(Math.abs(dark * 100 / (size * size) - 50) / 5) * 10;
  return score;
}

function buildMatrix(codewords, version, mask) {
  const size = VERSIONS[version].size;
  const reserved = Array.from({ length: size }, () => Array(size).fill(null));
  placeFinders(reserved, size);
  for (let i = 8; i < size - 8; i++) {
    reserved[6][i] = i % 2 === 0 ? 1 : 0;
    reserved[i][6] = i % 2 === 0 ? 1 : 0;
  }
  placeAlign(reserved, size, VERSIONS[version].align);
  reserveFormat(reserved, size);
  const bits = [];
  for (const b of codewords) for (let i = 7; i >= 0; i--) bits.push((b >> i) & 1);
  let k = 0;
  let up = true;
  for (let col = size - 1; col > 0; col -= 2) {
    if (col === 6) col--;
    for (let i = 0; i < size; i++) {
      const row = up ? size - 1 - i : i;
      for (const c of [col, col - 1]) {
        if (reserved[row][c] !== null) continue;
        const bit = bits[k++] || 0;
        reserved[row][c] = maskFn(mask, row, c) ? bit ^ 1 : bit;
      }
    }
    up = !up;
  }
  applyFormat(reserved, size, mask);
  return reserved.map((row) => row.map((v) => v ? 1 : 0));
}

export function qrMatrix(text) {
  const version = pickVersion(new TextEncoder().encode(String(text || "")).length);
  if (!version) return null;
  const data = encodeData(String(text), version);
  const codewords = interleave(data, version);
  let best = null;
  let bestScore = Infinity;
  for (let mask = 0; mask < 8; mask++) {
    const matrix = buildMatrix(codewords, version, mask);
    const score = penalty(matrix, matrix.length);
    if (score < bestScore) { bestScore = score; best = matrix; }
  }
  return best;
}

export function qrSvg(text, sizePx = 168) {
  const matrix = qrMatrix(text);
  if (!matrix) return "";
  const n = matrix.length;
  const quiet = 4;
  const dim = n + quiet * 2;
  let path = "";
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    if (matrix[r][c]) path += "M" + (c + quiet) + " " + (r + quiet) + "h1v1h-1z";
  }
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + dim + " " + dim + '" width="' + sizePx + '" height="' + sizePx + '" role="img" aria-label="QR code for this part passport" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path fill="#111" d="' + path + '"/></svg>';
}
