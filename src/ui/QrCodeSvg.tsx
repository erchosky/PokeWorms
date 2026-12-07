import { memo, useMemo } from 'react';

// Compact, zero-dependency QR Code (Level L, Byte mode, Versions 1..6 up to 134 bytes)
const VERSION_CAP_L = [0, 17, 32, 53, 78, 106, 134];
const TOTAL_CODEWORDS = [0, 26, 44, 70, 100, 134, 172];
const EC_CODEWORDS_L = [0, 7, 10, 15, 20, 26, 36]; // 1 block for v1-v5, 2 blocks of 18 for v6
const ALIGN_POS: number[][] = [[], [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34]];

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
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGenerator(degree: number): Uint8Array {
  let poly = new Uint8Array([1]);
  for (let i = 0; i < degree; i++) {
    const next = new Uint8Array(poly.length + 1);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function rsRemainder(data: Uint8Array, ecLen: number): Uint8Array {
  const gen = rsGenerator(ecLen);
  const rem = new Uint8Array(ecLen);
  for (let i = 0; i < data.length; i++) {
    const factor = data[i] ^ rem[0];
    for (let j = 0; j < ecLen - 1; j++) rem[j] = rem[j + 1];
    rem[ecLen - 1] = 0;
    if (factor !== 0) {
      for (let j = 0; j < ecLen; j++) {
        rem[j] ^= gfMul(gen[j + 1], factor);
      }
    }
  }
  return rem;
}

function encodeQrMatrix(text: string): { size: number; modules: Uint8Array } | null {
  const bytes = new TextEncoder().encode(text);
  let version = 0;
  for (let v = 1; v <= 6; v++) {
    if (bytes.length <= VERSION_CAP_L[v]) {
      version = v;
      break;
    }
  }
  if (version === 0) return null;

  const totalCw = TOTAL_CODEWORDS[version];
  const ecTotal = EC_CODEWORDS_L[version];
  const dataCwCount = totalCw - ecTotal;

  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
  };

  pushBits(0b0100, 4); // Byte mode
  pushBits(bytes.length, 8);
  for (let i = 0; i < bytes.length; i++) pushBits(bytes[i], 8);

  const maxBits = dataCwCount * 8;
  const term = Math.min(4, maxBits - bits.length);
  for (let i = 0; i < term; i++) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);

  const dataCw = new Uint8Array(dataCwCount);
  let cwIdx = 0;
  for (let i = 0; i < bits.length; i += 8) {
    let b = 0;
    for (let j = 0; j < 8; j++) b = (b << 1) | bits[i + j];
    dataCw[cwIdx++] = b;
  }
  const padBytes = [0xec, 0x11];
  let padIdx = 0;
  while (cwIdx < dataCwCount) {
    dataCw[cwIdx++] = padBytes[padIdx++ & 1];
  }

  const allCw = new Uint8Array(totalCw);
  if (version === 6) {
    // Version 6-L has 2 blocks of (68 data + 18 EC)
    const b1 = dataCw.subarray(0, 68);
    const b2 = dataCw.subarray(68, 136);
    const ec1 = rsRemainder(b1, 18);
    const ec2 = rsRemainder(b2, 18);
    let out = 0;
    for (let i = 0; i < 68; i++) {
      allCw[out++] = b1[i];
      allCw[out++] = b2[i];
    }
    for (let i = 0; i < 18; i++) {
      allCw[out++] = ec1[i];
      allCw[out++] = ec2[i];
    }
  } else {
    allCw.set(dataCw, 0);
    allCw.set(rsRemainder(dataCw, ecTotal), dataCwCount);
  }

  const size = version * 4 + 17;
  const modules = new Uint8Array(size * size);
  const isFunc = new Uint8Array(size * size);

  const setFunc = (x: number, y: number, dark: boolean) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    const idx = y * size + x;
    modules[idx] = dark ? 1 : 0;
    isFunc[idx] = 1;
  };

  const drawFinder = (cx: number, cy: number) => {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const x = cx + dx;
        const y = cy + dy;
        if (x < 0 || y < 0 || x >= size || y >= size) continue;
        const dist = Math.max(Math.abs(dx), Math.abs(dy));
        setFunc(x, y, dist !== 2 && dist !== 4);
      }
    }
  };
  drawFinder(3, 3);
  drawFinder(size - 4, 3);
  drawFinder(3, size - 4);

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    setFunc(i, 6, (i & 1) === 0);
    setFunc(6, i, (i & 1) === 0);
  }

  // Alignment pattern (versions 2..6)
  const align = ALIGN_POS[version];
  if (align.length >= 2) {
    const cx = align[1];
    const cy = align[1];
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const dist = Math.max(Math.abs(dx), Math.abs(dy));
        setFunc(cx + dx, cy + dy, dist !== 1);
      }
    }
  }

  // Reserve format info areas + dark module
  for (let i = 0; i <= 8; i++) {
    if (i !== 6) {
      setFunc(8, i, false);
      setFunc(i, 8, false);
    }
  }
  for (let i = 0; i < 8; i++) {
    setFunc(size - 1 - i, 8, false);
    setFunc(8, size - 1 - i, false);
  }
  setFunc(8, size - 8, true);

  // Place data bits (mask 0: (x + y) % 2 === 0)
  let bitIndex = 0;
  const totalBits = allCw.length * 8;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const upward = ((right + 1) & 2) === 0;
        const y = upward ? size - 1 - vert : vert;
        const idx = y * size + x;
        if (isFunc[idx]) continue;
        let bit = 0;
        if (bitIndex < totalBits) {
          bit = (allCw[bitIndex >> 3] >> (7 - (bitIndex & 7))) & 1;
          bitIndex++;
        }
        const masked = ((x + y) & 1) === 0 ? bit ^ 1 : bit;
        modules[idx] = masked;
      }
    }
  }

  // Format bits for EC Level L (01) + Mask 0 (000) -> 01000 -> BCH + XOR 0x5412 = 0x77C4 (111011111000100)
  const formatBits = 0x77c4;
  for (let i = 0; i <= 5; i++) setFunc(8, i, ((formatBits >> i) & 1) === 1);
  setFunc(8, 7, ((formatBits >> 6) & 1) === 1);
  setFunc(8, 8, ((formatBits >> 7) & 1) === 1);
  setFunc(7, 8, ((formatBits >> 8) & 1) === 1);
  for (let i = 9; i < 15; i++) setFunc(14 - i, 8, ((formatBits >> i) & 1) === 1);

  for (let i = 0; i < 8; i++) setFunc(size - 1 - i, 8, ((formatBits >> i) & 1) === 1);
  for (let i = 8; i < 15; i++) setFunc(8, size - 15 + i, ((formatBits >> i) & 1) === 1);

  return { size, modules };
}

interface QrCodeSvgProps {
  value: string;
  size?: number;
  label?: string;
}

export const QrCodeSvg = memo(function QrCodeSvg({
  value,
  size = 136,
  label = 'Código QR de invitación',
}: QrCodeSvgProps) {
  const qr = useMemo(() => encodeQrMatrix(value), [value]);

  if (!qr) return null;

  const quiet = 3;
  const viewSize = qr.size + quiet * 2;
  let path = '';
  for (let y = 0; y < qr.size; y++) {
    for (let x = 0; x < qr.size; x++) {
      if (qr.modules[y * qr.size + x]) {
        path += `M${x + quiet},${y + quiet}h1v1h-1z`;
      }
    }
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${viewSize} ${viewSize}`}
      role="img"
      aria-label={label}
      className="rounded-xl bg-white p-1 border-2 border-slate-900 shrink-0"
      shapeRendering="crispEdges"
    >
      <rect width={viewSize} height={viewSize} fill="#FFFFFF" />
      <path d={path} fill="#0F172A" />
    </svg>
  );
});
