export const TERRAIN_AIR = 0;

export const TERRAIN_EARTH = 1;

export const TERRAIN_ROCK = 2;

/** Soft sand, deep snow, or volcanic ash — craters carve ~26% wider */
export const TERRAIN_SOFT = 3;

/** Dense basalt, granite, or crypt stone — craters carve ~32% smaller */
export const TERRAIN_HARD = 4;

/** Glacier ice — slippery for worms, shatters easily (+15% blast radius) */
export const TERRAIN_ICE = 5;

/** Wooden bridges/arches — burns readily (+40% blast radius vs fire attacks) */
export const TERRAIN_WOOD = 6;

export const CRATER_LUT_STEPS = 64;

export const TWO_PI = Math.PI * 2;

export const INV_TWO_PI_LUT = CRATER_LUT_STEPS / TWO_PI;

export const COARSE_CELL = 8;

export interface DirtyRect {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface CraterResult extends DirtyRect {
  cx: number;
  cy: number;
  radius: number;
  pixelsRemoved: number;
  dominantMaterial: number;
}

export interface BeamCarveResult extends DirtyRect {
  pixelsRemoved: number;
  dominantMaterial: number;
}

export interface DetachedChunkDescriptor {
  minX: number;
  minY: number;
  width: number;
  height: number;
  pixelCount: number;
  dominantMaterial: number;
  pixels: Uint8Array;
}

/**
 * Deterministic multi-harmonic angular roughness factor in [0.84, 1.16] seeded
 * strictly from integer crater parameters so server & clients carve identical jagged shapes.
 */
export function craterEdgeFactor(
  cx: number,
  cy: number,
  baseRadius: number,
  angle: number,
): number {
  const seed =
    ((Math.round(cx) * 73856093) ^
      (Math.round(cy) * 19349663) ^
      (Math.round(baseRadius) * 83492791)) >>>
    0;
  const p1 = ((seed & 1023) / 1024) * TWO_PI;
  const p2 = (((seed >>> 10) & 1023) / 1024) * TWO_PI;
  const p3 = (((seed >>> 20) & 1023) / 1024) * TWO_PI;

  const w1 = Math.sin(angle * 3 + p1) * 0.065;
  const w2 = Math.sin(angle * 7 + p2) * 0.055;
  const w3 = Math.sin(angle * 13 + p3) * 0.032;
  const factor = 1 + w1 + w2 + w3;
  return Math.max(0.84, Math.min(1.16, factor));
}

export function buildCraterLut(
  cx: number,
  cy: number,
  baseRadius: number,
  out: Float32Array = new Float32Array(CRATER_LUT_STEPS),
): Float32Array {
  for (let i = 0; i < CRATER_LUT_STEPS; i++) {
    const angle = (i / CRATER_LUT_STEPS) * TWO_PI - Math.PI;
    out[i] = craterEdgeFactor(cx, cy, baseRadius, angle);
  }
  return out;
}

export function getMaterialBlastScale(mat: number, isFire: boolean = false): number {
  switch (mat) {
    case TERRAIN_SOFT:
      return 1.26;
    case TERRAIN_HARD:
      return 0.68;
    case TERRAIN_ICE:
      return 1.15;
    case TERRAIN_WOOD:
      return isFire ? 1.4 : 1.08;
    default:
      return 1.0;
  }
}

/**
 * Fast lossless RLE encoding `[material, runLength, ...]` for compact full-mask
 * recovery or chunk re-weld ops over WebSocket (~15–35 KB for an entire 2400x1100 mask).
 */
export function encodeMaskRle(data: Uint8Array): number[] {
  const out: number[] = [];
  const len = data.length;
  if (len === 0) return out;
  // Air and solid rock form long runs: compare four bytes at a time once aligned.
  // Same output as a byte-by-byte scan, about five times faster on a full map.
  const words = (data.byteOffset & 3) === 0 ? new Uint32Array(data.buffer, data.byteOffset, len >>> 2) : null;
  let i = 0;
  while (i < len) {
    const v = data[i];
    let j = i + 1;
    if (words) {
      while (j < len && (j & 3) !== 0 && data[j] === v) j++;
      if ((j & 3) === 0) {
        const pattern = Math.imul(v, 0x01010101) >>> 0;
        let w = j >>> 2;
        while (w < words.length && words[w] === pattern) w++;
        j = w << 2;
      }
    }
    while (j < len && data[j] === v) j++;
    out.push(v, j - i);
    i = j;
  }
  return out;
}

export function decodeMaskRle(rle: readonly number[], target: Uint8Array): void {
  let cursor = 0;
  const maxLen = target.length;
  for (let i = 0; i + 1 < rle.length && cursor < maxLen; i += 2) {
    const val = rle[i] & 7;
    const count = Math.min(maxLen - cursor, Math.max(0, rle[i + 1] | 0));
    target.fill(val, cursor, cursor + count);
    cursor += count;
  }
  if (cursor < maxLen) {
    target.fill(TERRAIN_AIR, cursor, maxLen);
  }
}
