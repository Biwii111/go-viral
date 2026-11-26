// Pure-JS ISO/IEC 18004 QR Code SVG Generator (Versions 1..6, EC Level L, Byte Mode)
// Zero external dependencies or third-party network calls.

const VERSION_SPECS = [
  null,
  { size: 21, totalCodewords: 26, ecCodewords: 7, align: [] },
  { size: 25, totalCodewords: 44, ecCodewords: 10, align: [6, 18] },
  { size: 29, totalCodewords: 70, ecCodewords: 15, align: [6, 22] },
  { size: 33, totalCodewords: 100, ecCodewords: 20, align: [6, 26] },
  { size: 37, totalCodewords: 134, ecCodewords: 26, align: [6, 30] },
  { size: 41, totalCodewords: 172, ecCodewords: 36, align: [6, 34] }, // 2 blocks of (68, 18) -> handled below
];

// Exact single-block / 2-block EC table for Level L
const LEVEL_L_BLOCKS = [
  null,
  { blocks: 1, dataPerBlock: 19, ecPerBlock: 7 },
  { blocks: 1, dataPerBlock: 34, ecPerBlock: 10 },
  { blocks: 1, dataPerBlock: 55, ecPerBlock: 15 },
  { blocks: 1, dataPerBlock: 80, ecPerBlock: 20 },
  { blocks: 1, dataPerBlock: 108, ecPerBlock: 26 },
  { blocks: 2, dataPerBlock: 68, ecPerBlock: 18 },
];

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

function gfMul(a, b) {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree) {
  let poly = new Uint8Array([1]);
  for (let i = 0; i < degree; i++) {
    const next = new Uint8Array(poly.length + 1);
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], GF_EXP[i]);
    }
    poly = next;
  }
  return poly;
}

function rsRemainder(data, ecLen) {
  const gen = rsGeneratorPoly(ecLen);
  const rem = new Uint8Array(ecLen);
  for (let i = 0; i < data.length; i++) {
    const factor = data[i] ^ rem[0];
    rem.copyWithin(0, 1);
    rem[ecLen - 1] = 0;
    for (let j = 0; j < ecLen; j++) {
      rem[j] ^= gfMul(gen[j + 1], factor);
    }
  }
  return rem;
}

function encodeBytesToCodewords(text) {
  const bytes = new TextEncoder().encode(text);
  let version = 1;
  while (version <= 6) {
    const cap = LEVEL_L_BLOCKS[version].blocks * LEVEL_L_BLOCKS[version].dataPerBlock;
    // 4 bits mode + 8 bits length + 8*N + up to 4 terminator = 2 + bytes.length
    if (bytes.length + 2 <= cap) break;
    version++;
  }
  if (version > 6) {
    throw new Error('QR payload too long');
  }

  const spec = LEVEL_L_BLOCKS[version];
  const totalData = spec.blocks * spec.dataPerBlock;
  const bits = [];
  const pushBits = (val, len) => {
    for (let i = len - 1; i >= 0; i--) {
      bits.push((val >>> i) & 1);
    }
  };

  pushBits(0b0100, 4); // Byte mode
  pushBits(bytes.length, 8);
  for (const b of bytes) pushBits(b, 8);

  const maxBits = totalData * 8;
  const term = Math.min(4, maxBits - bits.length);
  pushBits(0, term);
  while (bits.length % 8 !== 0) bits.push(0);

  const dataBytes = new Uint8Array(totalData);
  for (let i = 0; i < bits.length / 8; i++) {
    let v = 0;
    for (let b = 0; b < 8; b++) v = (v << 1) | bits[i * 8 + b];
    dataBytes[i] = v;
  }
  const padBytes = [0xec, 0x11];
  for (let i = bits.length / 8, p = 0; i < totalData; i++, p ^= 1) {
    dataBytes[i] = padBytes[p];
  }

  const dataBlocks = [];
  const ecBlocks = [];
  let offset = 0;
  for (let b = 0; b < spec.blocks; b++) {
    const slice = dataBytes.subarray(offset, offset + spec.dataPerBlock);
    offset += spec.dataPerBlock;
    dataBlocks.push(slice);
    ecBlocks.push(rsRemainder(slice, spec.ecPerBlock));
  }

  const finalBytes = [];
  for (let i = 0; i < spec.dataPerBlock; i++) {
    for (let b = 0; b < spec.blocks; b++) finalBytes.push(dataBlocks[b][i]);
  }
  for (let i = 0; i < spec.ecPerBlock; i++) {
    for (let b = 0; b < spec.blocks; b++) finalBytes.push(ecBlocks[b][i]);
  }

  return { version, codewords: finalBytes };
}

function buildMatrix(version, codewords) {
  const { size, align } = VERSION_SPECS[version];
  const modules = Array.from({ length: size }, () => new Uint8Array(size));
  const reserved = Array.from({ length: size }, () => new Uint8Array(size));

  const setModule = (r, c, dark) => {
    if (r < 0 || r >= size || c < 0 || c >= size) return;
    modules[r][c] = dark ? 1 : 0;
    reserved[r][c] = 1;
  };

  const placeFinder = (top, left) => {
    for (let r = -1; r <= 7; r++) {
      for (let c = -1; c <= 7; c++) {
        const inOuter = r >= 0 && r <= 6 && c >= 0 && c <= 6;
        const onBorder = r === 0 || r === 6 || c === 0 || c === 6;
        const inCenter = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        setModule(top + r, left + c, inOuter && (onBorder || inCenter));
      }
    }
  };

  placeFinder(0, 0);
  placeFinder(0, size - 7);
  placeFinder(size - 7, 0);

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    setModule(6, i, i % 2 === 0);
    setModule(i, 6, i % 2 === 0);
  }

  // Alignment patterns (skip the 3 finder corners)
  for (const r of align) {
    for (const c of align) {
      const isFinderCorner =
        (r === 6 && c === 6) ||
        (r === 6 && c === size - 7) ||
        (r === size - 7 && c === 6);
      if (isFinderCorner) continue;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const dark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
          setModule(r + dr, c + dc, dark);
        }
      }
    }
  }

  // Reserve format info & dark module
  for (let i = 0; i < 9; i++) {
    if (!reserved[8][i]) reserved[8][i] = 1;
    if (!reserved[i][8]) reserved[i][8] = 1;
  }
  for (let i = 0; i < 8; i++) {
    reserved[8][size - 1 - i] = 1;
    reserved[size - 1 - i][8] = 1;
  }
  setModule(size - 8, 8, true);

  // Data zigzag placement
  let bitIdx = 0;
  const totalBits = codewords.length * 8;
  let upward = true;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      const r = upward ? size - 1 - vert : vert;
      for (let j = 0; j < 2; j++) {
        const c = right - j;
        if (!reserved[r][c]) {
          let dark = false;
          if (bitIdx < totalBits) {
            dark = ((codewords[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1) === 1;
            bitIdx++;
          }
          modules[r][c] = dark ? 1 : 0;
        }
      }
    }
    upward = !upward;
  }

  // Apply Mask 0 ((r + c) % 2 === 0) and write Format Info for Level L (01) + Mask 0 (000)
  // Precomputed BCH(15,5) masked with 0x5412 for EC=01 (L), mask=000 => 0x77c4
  const formatBits = 0x77c4;
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (!reserved[r][c] && (r + c) % 2 === 0) {
        modules[r][c] ^= 1;
      }
    }
  }

  const getFmtBit = (i) => ((formatBits >>> i) & 1) === 1;
  // Around top-left
  for (let i = 0; i <= 5; i++) modules[8][i] = getFmtBit(14 - i) ? 1 : 0;
  modules[8][7] = getFmtBit(8) ? 1 : 0;
  modules[8][8] = getFmtBit(7) ? 1 : 0;
  modules[7][8] = getFmtBit(6) ? 1 : 0;
  for (let i = 0; i <= 5; i++) modules[5 - i][8] = getFmtBit(5 - i) ? 1 : 0;

  // Split copies
  for (let i = 0; i < 8; i++) modules[8][size - 1 - i] = getFmtBit(i) ? 1 : 0;
  for (let i = 0; i < 7; i++) modules[size - 7 + i][8] = getFmtBit(8 + i) ? 1 : 0;

  return { size, modules };
}

export function renderQrSvg(text, { darkColor = '#2A2E35', lightColor = '#FFFFFF', margin = 4 } = {}) {
  const { version, codewords } = encodeBytesToCodewords(text);
  const { size, modules } = buildMatrix(version, codewords);
  const viewSize = size + margin * 2;

  let pathData = '';
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (modules[r][c]) {
        const x = c + margin;
        const y = r + margin;
        pathData += `M${x} ${y}h1v1h-1z`;
      }
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${viewSize} ${viewSize}" width="220" height="220" shape-rendering="crispEdges" role="img" aria-label="QR code to join room">
    <rect width="${viewSize}" height="${viewSize}" fill="${lightColor}"/>
    <path d="${pathData}" fill="${darkColor}"/>
  </svg>`;
}
