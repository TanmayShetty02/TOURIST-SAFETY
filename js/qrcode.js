/**
 * YatraGuard — Self-Contained Offline QR Code Generator (ISO/IEC 18004)
 * Pure ES Module with zero external dependencies so YatraGuard Safety Passport
 * works 100% without internet. Supports UTF-8 byte mode, Versions 1–10, EC Level L/M.
 */

const EXP_TABLE = new Array(256);
const LOG_TABLE = new Array(256);
(function initGF() {
  for (let i = 0; i < 8; i++) EXP_TABLE[i] = 1 << i;
  for (let i = 8; i < 256; i++) {
    EXP_TABLE[i] = EXP_TABLE[i - 4] ^ EXP_TABLE[i - 5] ^ EXP_TABLE[i - 6] ^ EXP_TABLE[i - 8];
  }
  for (let i = 0; i < 255; i++) LOG_TABLE[EXP_TABLE[i]] = i;
})();

function glog(n) {
  if (n < 1) throw new Error('glog(' + n + ')');
  return LOG_TABLE[n];
}
function gexp(n) {
  while (n < 0) n += 255;
  while (n >= 256) n -= 255;
  return EXP_TABLE[n];
}

class Poly {
  constructor(num, shift = 0) {
    let offset = 0;
    while (offset < num.length && num[offset] === 0) offset++;
    this.num = new Array(num.length - offset + shift).fill(0);
    for (let i = 0; i < num.length - offset; i++) this.num[i] = num[i + offset];
  }
  get(i) { return this.num[i]; }
  getLength() { return this.num.length; }
  multiply(e) {
    const out = new Array(this.getLength() + e.getLength() - 1).fill(0);
    for (let i = 0; i < this.getLength(); i++) {
      for (let j = 0; j < e.getLength(); j++) {
        if (this.get(i) && e.get(j)) {
          out[i + j] ^= gexp(glog(this.get(i)) + glog(e.get(j)));
        }
      }
    }
    return new Poly(out, 0);
  }
  mod(e) {
    if (this.getLength() - e.getLength() < 0) return this;
    const ratio = glog(this.get(0)) - glog(e.get(0));
    const num = this.num.slice();
    for (let i = 0; i < e.getLength(); i++) {
      if (e.get(i)) num[i] ^= gexp(glog(e.get(i)) + ratio);
    }
    return new Poly(num, 0).mod(e);
  }
}

function getErrorCorrectPoly(ecLen) {
  let a = new Poly([1], 0);
  for (let i = 0; i < ecLen; i++) a = a.multiply(new Poly([1, gexp(i)], 0));
  return a;
}

// EC Level L (code 1) RS block definitions: [count, totalCount, dataCount]
const RS_BLOCKS_L = {
  1:  [[1, 26, 19]],
  2:  [[1, 44, 34]],
  3:  [[1, 70, 55]],
  4:  [[1, 100, 80]],
  5:  [[1, 134, 108]],
  6:  [[2, 86, 68]],
  7:  [[2, 98, 78]],
  8:  [[2, 121, 97]],
  9:  [[2, 146, 116]],
  10: [[2, 86, 68], [2, 87, 69]],
  11: [[4, 101, 81]],
  12: [[2, 116, 92], [2, 117, 93]]
};

// Alignment pattern center positions per version
const ALIGN_POS = [
  [], [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34],
  [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50],
  [6, 30, 54], [6, 32, 58]
];

function expandBlocks(version) {
  const specs = RS_BLOCKS_L[version];
  const out = [];
  for (const [count, totalCount, dataCount] of specs) {
    for (let i = 0; i < count; i++) out.push({ totalCount, dataCount });
  }
  return out;
}

function getBCHDigit(d) {
  let digit = 0;
  while (d !== 0) { digit++; d >>>= 1; }
  return digit;
}

const G15 = (1 << 10) | (1 << 8) | (1 << 5) | (1 << 4) | (1 << 2) | (1 << 1) | (1 << 0);
const G15_MASK = (1 << 14) | (1 << 12) | (1 << 10) | (1 << 4) | (1 << 1);
const G18 = (1 << 12) | (1 << 11) | (1 << 10) | (1 << 9) | (1 << 8) | (1 << 5) | (1 << 2) | (1 << 0);

function getBCHTypeInfo(data) {
  let d = data << 10;
  while (getBCHDigit(d) - getBCHDigit(G15) >= 0) {
    d ^= (G15 << (getBCHDigit(d) - getBCHDigit(G15)));
  }
  return ((data << 10) | d) ^ G15_MASK;
}

function getBCHTypeNumber(data) {
  let d = data << 12;
  while (getBCHDigit(d) - getBCHDigit(G18) >= 0) {
    d ^= (G18 << (getBCHDigit(d) - getBCHDigit(G18)));
  }
  return (data << 12) | d;
}

class BitBuffer {
  constructor() { this.buf = []; this.len = 0; }
  put(num, length) {
    for (let i = 0; i < length; i++) this.putBit(((num >>> (length - i - 1)) & 1) === 1);
  }
  putBit(bit) {
    const idx = Math.floor(this.len / 8);
    if (this.buf.length <= idx) this.buf.push(0);
    if (bit) this.buf[idx] |= (0x80 >>> (this.len % 8));
    this.len++;
  }
}

function maskFunc(pattern, r, c) {
  switch (pattern) {
    case 0: return (r + c) % 2 === 0;
    case 1: return r % 2 === 0;
    case 2: return c % 3 === 0;
    case 3: return (r + c) % 3 === 0;
    case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
    case 5: return ((r * c) % 2 + (r * c) % 3) === 0;
    case 6: return (((r * c) % 2 + (r * c) % 3) % 2) === 0;
    case 7: return (((r * c) % 3 + (r + c) % 2) % 2) === 0;
    default: return false;
  }
}

function chooseVersion(byteLen) {
  for (let v = 1; v <= 12; v++) {
    const blocks = expandBlocks(v);
    const totalData = blocks.reduce((s, b) => s + b.dataCount, 0);
    const headerBits = 4 + (v < 10 ? 8 : 16);
    if (headerBits + byteLen * 8 <= totalData * 8) return v;
  }
  return 12;
}

function buildDataBytes(bytes, version) {
  const blocks = expandBlocks(version);
  const bb = new BitBuffer();
  const maxBytes = blocks.reduce((s, b) => s + b.dataCount, 0);
  const headerLen = version < 10 ? 8 : 16;
  const maxPayload = maxBytes - Math.ceil((4 + headerLen) / 8);
  const clipped = bytes.slice(0, maxPayload);

  bb.put(4, 4); // byte mode
  bb.put(clipped.length, headerLen);
  for (const b of clipped) bb.put(b, 8);

  const totalBits = maxBytes * 8;
  if (bb.len + 4 <= totalBits) bb.put(0, 4);
  while (bb.len % 8 !== 0) bb.putBit(false);
  while (bb.len < totalBits) {
    bb.put(0xEC, 8);
    if (bb.len >= totalBits) break;
    bb.put(0x11, 8);
  }

  let offset = 0;
  let maxDc = 0, maxEc = 0;
  const dcdata = [];
  const ecdata = [];

  for (let r = 0; r < blocks.length; r++) {
    const dcCount = blocks[r].dataCount;
    const ecCount = blocks[r].totalCount - dcCount;
    maxDc = Math.max(maxDc, dcCount);
    maxEc = Math.max(maxEc, ecCount);
    dcdata[r] = new Array(dcCount);
    for (let i = 0; i < dcCount; i++) dcdata[r][i] = 0xff & bb.buf[i + offset];
    offset += dcCount;

    const rsPoly = getErrorCorrectPoly(ecCount);
    const rawPoly = new Poly(dcdata[r], rsPoly.getLength() - 1);
    const modPoly = rawPoly.mod(rsPoly);
    ecdata[r] = new Array(rsPoly.getLength() - 1);
    for (let i = 0; i < ecdata[r].length; i++) {
      const modIdx = i + modPoly.getLength() - ecdata[r].length;
      ecdata[r][i] = modIdx >= 0 ? modPoly.get(modIdx) : 0;
    }
  }

  const out = [];
  for (let i = 0; i < maxDc; i++) {
    for (let r = 0; r < blocks.length; r++) {
      if (i < dcdata[r].length) out.push(dcdata[r][i]);
    }
  }
  for (let i = 0; i < maxEc; i++) {
    for (let r = 0; r < blocks.length; r++) {
      if (i < ecdata[r].length) out.push(ecdata[r][i]);
    }
  }
  return out;
}

function makeMatrix(version, dataBytes, maskPattern) {
  const n = version * 4 + 17;
  const m = Array.from({ length: n }, () => new Array(n).fill(null));

  const placeProbe = (row, col) => {
    for (let r = -1; r <= 7; r++) {
      if (row + r <= -1 || n <= row + r) continue;
      for (let c = -1; c <= 7; c++) {
        if (col + c <= -1 || n <= col + c) continue;
        const dark = (0 <= r && r <= 6 && (c === 0 || c === 6)) ||
          (0 <= c && c <= 6 && (r === 0 || r === 6)) ||
          (2 <= r && r <= 4 && 2 <= c && c <= 4);
        m[row + r][col + c] = dark;
      }
    }
  };

  placeProbe(0, 0);
  placeProbe(n - 7, 0);
  placeProbe(0, n - 7);

  // Alignment patterns
  const pos = ALIGN_POS[version] || [];
  for (let i = 0; i < pos.length; i++) {
    for (let j = 0; j < pos.length; j++) {
      const r0 = pos[i], c0 = pos[j];
      if (m[r0][c0] !== null) continue;
      for (let r = -2; r <= 2; r++) {
        for (let c = -2; c <= 2; c++) {
          m[r0 + r][c0 + c] = (r === -2 || r === 2 || c === -2 || c === 2 || (r === 0 && c === 0));
        }
      }
    }
  }

  // Timing patterns
  for (let i = 8; i < n - 8; i++) {
    if (m[i][6] === null) m[i][6] = i % 2 === 0;
    if (m[6][i] === null) m[6][i] = i % 2 === 0;
  }

  // Format info (EC Level L = 1)
  const formatBits = getBCHTypeInfo((1 << 3) | maskPattern);
  for (let i = 0; i < 15; i++) {
    const mod = ((formatBits >> i) & 1) === 1;
    if (i < 6) m[i][8] = mod;
    else if (i < 8) m[i + 1][8] = mod;
    else m[n - 15 + i][8] = mod;
    if (i < 8) m[8][n - i - 1] = mod;
    else if (i < 9) m[8][15 - i - 1 + 1] = mod;
    else m[8][15 - i - 1] = mod;
  }
  m[n - 8][8] = true;

  // Version info (version >= 7)
  if (version >= 7) {
    const bits = getBCHTypeNumber(version);
    for (let i = 0; i < 18; i++) {
      const mod = ((bits >> i) & 1) === 1;
      m[Math.floor(i / 3)][i % 3 + n - 8 - 3] = mod;
      m[i % 3 + n - 8 - 3][Math.floor(i / 3)] = mod;
    }
  }

  // Map data bits
  let inc = -1;
  let row = n - 1;
  let bitIdx = 7;
  let byteIdx = 0;
  for (let col = n - 1; col > 0; col -= 2) {
    if (col === 6) col--;
    while (true) {
      for (let c = 0; c < 2; c++) {
        if (m[row][col - c] === null) {
          let dark = false;
          if (byteIdx < dataBytes.length) {
            dark = (((dataBytes[byteIdx] >>> bitIdx) & 1) === 1);
          }
          if (maskFunc(maskPattern, row, col - c)) dark = !dark;
          m[row][col - c] = dark;
          bitIdx--;
          if (bitIdx === -1) { byteIdx++; bitIdx = 7; }
        }
      }
      row += inc;
      if (row < 0 || row >= n) {
        row -= inc;
        inc = -inc;
        break;
      }
    }
  }

  return m;
}

function scoreMatrix(m) {
  const n = m.length;
  let lost = 0;
  // Adjacent same color
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      let same = 0;
      const dark = m[r][c];
      for (let dr = -1; dr <= 1; dr++) {
        if (r + dr < 0 || r + dr >= n) continue;
        for (let dc = -1; dc <= 1; dc++) {
          if (c + dc < 0 || c + dc >= n || (dr === 0 && dc === 0)) continue;
          if (m[r + dr][c + dc] === dark) same++;
        }
      }
      if (same > 5) lost += 3 + same - 5;
    }
  }
  // 2x2 blocks
  for (let r = 0; r < n - 1; r++) {
    for (let c = 0; c < n - 1; c++) {
      const cnt = (m[r][c] ? 1 : 0) + (m[r + 1][c] ? 1 : 0) + (m[r][c + 1] ? 1 : 0) + (m[r + 1][c + 1] ? 1 : 0);
      if (cnt === 0 || cnt === 4) lost += 3;
    }
  }
  // Finder-like patterns
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n - 6; c++) {
      if (m[r][c] && !m[r][c+1] && m[r][c+2] && m[r][c+3] && m[r][c+4] && !m[r][c+5] && m[r][c+6]) lost += 40;
    }
  }
  for (let c = 0; c < n; c++) {
    for (let r = 0; r < n - 6; r++) {
      if (m[r][c] && !m[r+1][c] && m[r+2][c] && m[r+3][c] && m[r+4][c] && !m[r+5][c] && m[r+6][c]) lost += 40;
    }
  }
  // Dark ratio
  let darkCount = 0;
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (m[r][c]) darkCount++;
  const ratio = Math.abs(100 * darkCount / (n * n) - 50) / 5;
  lost += ratio * 10;
  return lost;
}

export function encodeQR(text) {
  const bytes = Array.from(new TextEncoder().encode(String(text || '')));
  const version = chooseVersion(bytes.length);
  const dataBytes = buildDataBytes(bytes, version);

  let bestMask = 0;
  let bestScore = Infinity;
  let bestMatrix = null;
  for (let mask = 0; mask < 8; mask++) {
    const mat = makeMatrix(version, dataBytes, mask);
    const sc = scoreMatrix(mat);
    if (sc < bestScore) {
      bestScore = sc;
      bestMask = mask;
      bestMatrix = mat;
    }
  }
  return { version, mask: bestMask, modules: bestMatrix, size: bestMatrix.length };
}

export function renderQrToCanvas(canvas, text, { size = 260, quietZone = 4, darkColor = '#0F291E', lightColor = '#FFFFFF' } = {}) {
  if (!canvas) return null;
  const qr = encodeQR(text);
  const total = qr.size + quietZone * 2;
  const cell = Math.max(2, Math.floor(size / total));
  const actual = cell * total;
  canvas.width = actual;
  canvas.height = actual;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = lightColor;
  ctx.fillRect(0, 0, actual, actual);
  ctx.fillStyle = darkColor;
  for (let r = 0; r < qr.size; r++) {
    for (let c = 0; c < qr.size; c++) {
      if (qr.modules[r][c]) {
        ctx.fillRect((c + quietZone) * cell, (r + quietZone) * cell, cell, cell);
      }
    }
  }
  return qr;
}
