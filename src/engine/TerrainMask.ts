import { WORLD_HEIGHT, WORLD_WIDTH } from './types';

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
const TWO_PI = Math.PI * 2;
const INV_TWO_PI_LUT = CRATER_LUT_STEPS / TWO_PI;
const COARSE_CELL = 8;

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
  let cur = data[0];
  let count = 1;
  for (let i = 1; i < len; i++) {
    const v = data[i];
    if (v === cur) {
      count++;
    } else {
      out.push(cur, count);
      cur = v;
      count = 1;
    }
  }
  out.push(cur, count);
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

/**
 * Pixel-level destructible terrain mask backed by a single Uint8Array.
 * 0 = air, 1 = earth, 2 = indestructible rock, 3 = soft (snow/sand/ash),
 * 4 = hard stone, 5 = slippery ice, 6 = wooden bridge.
 */
export class TerrainMask {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8Array;
  private readonly craterLut = new Float32Array(CRATER_LUT_STEPS);
  private readonly matCounts = new Int32Array(8);
  private readonly surfaceNormalOut = { nx: 0, ny: -1 };

  // Preallocated full-map coarse connectivity buffers (zero per-explosion heap allocations!)
  readonly coarseCols: number;
  readonly coarseRows: number;
  private readonly anchorCells: Uint8Array;
  private readonly coarseSolid: Uint8Array;
  private readonly coarseVisited: Uint8Array;
  private readonly coarseQueue: Int32Array;
  private readonly coarseComp: Int32Array;
  private hasCustomAnchors: boolean = false;

  constructor(width: number = WORLD_WIDTH, height: number = WORLD_HEIGHT) {
    this.width = width;
    this.height = height;
    this.data = new Uint8Array(width * height);
    this.coarseCols = Math.ceil(width / COARSE_CELL);
    this.coarseRows = Math.ceil(height / COARSE_CELL);
    const totalCoarse = this.coarseCols * this.coarseRows;
    this.anchorCells = new Uint8Array(totalCoarse);
    this.coarseSolid = new Uint8Array(totalCoarse);
    this.coarseVisited = new Uint8Array(totalCoarse);
    this.coarseQueue = new Int32Array(totalCoarse);
    this.coarseComp = new Int32Array(totalCoarse);
  }

  clear(): void {
    this.data.fill(TERRAIN_AIR);
    this.anchorCells.fill(0);
    this.hasCustomAnchors = false;
    this.markCoarseDirty();
  }

  /**
   * Marks the entire coarse connectivity cache as stale (call after full RLE decode or terrain regen).
   */
  markCoarseDirty(): void {
    this.coarseSolidInitialized = false;
    this.dirtyMinC = 0;
    this.dirtyMaxC = -1;
    this.dirtyMinR = 0;
    this.dirtyMaxR = -1;
  }

  private markCoarseDirtyRect(minX: number, minY: number, maxX: number, maxY: number): void {
    if (!this.coarseSolidInitialized) return;
    const cMin = Math.max(0, Math.floor(minX / COARSE_CELL));
    const cMax = Math.min(this.coarseCols - 1, Math.floor(maxX / COARSE_CELL));
    const rMin = Math.max(0, Math.floor(minY / COARSE_CELL));
    const rMax = Math.min(this.coarseRows - 1, Math.floor(maxY / COARSE_CELL));
    if (cMin > cMax || rMin > rMax) return;
    if (this.dirtyMaxC < 0) {
      this.dirtyMinC = cMin;
      this.dirtyMaxC = cMax;
      this.dirtyMinR = rMin;
      this.dirtyMaxR = rMax;
    } else {
      if (cMin < this.dirtyMinC) this.dirtyMinC = cMin;
      if (cMax > this.dirtyMaxC) this.dirtyMaxC = cMax;
      if (rMin < this.dirtyMinR) this.dirtyMinR = rMin;
      if (rMax > this.dirtyMaxR) this.dirtyMaxR = rMax;
    }
  }

  /**
   * Marks a world-space point (e.g. a floating island's core) as an anchor so intact
   * floating islands stay afloat while severed overhangs/halves detach and collapse cleanly!
   */
  addAnchorPoint(wx: number, wy: number, radiusPx: number = 12): void {
    this.hasCustomAnchors = true;
    const minC = Math.max(0, Math.floor((wx - radiusPx) / COARSE_CELL));
    const maxC = Math.min(this.coarseCols - 1, Math.floor((wx + radiusPx) / COARSE_CELL));
    const minR = Math.max(0, Math.floor((wy - radiusPx) / COARSE_CELL));
    const maxR = Math.min(this.coarseRows - 1, Math.floor((wy + radiusPx) / COARSE_CELL));
    for (let r = minR; r <= maxR; r++) {
      const off = r * this.coarseCols;
      for (let c = minC; c <= maxC; c++) {
        this.anchorCells[off + c] = 1;
      }
    }
  }

  inBounds(x: number, y: number): boolean {
    return x >= 0 && x < this.width && y >= 0 && y < this.height;
  }

  get(x: number, y: number): number {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) {
      return TERRAIN_AIR;
    }
    return this.data[(y | 0) * this.width + (x | 0)];
  }

  set(x: number, y: number, value: number): void {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) {
      return;
    }
    const ix = x | 0;
    const iy = y | 0;
    this.data[iy * this.width + ix] = value;
    this.markCoarseDirtyRect(ix, iy, ix, iy);
  }

  isSolid(x: number, y: number): boolean {
    return this.get(x, y) !== TERRAIN_AIR;
  }

  isDestructible(x: number, y: number): boolean {
    const mat = this.get(x, y);
    return mat !== TERRAIN_AIR && mat !== TERRAIN_ROCK;
  }

  /**
   * Carves a deterministic jagged crater using EXACT integer coordinates & radius
   * so server and clients carve identical pixels and TerrainVisuals repaints the exact dirty rect!
   */
  carveCircle(
    rawCx: number,
    rawCy: number,
    rawRadius: number,
    isFire: boolean = false,
  ): CraterResult {
    const cx = Math.round(rawCx);
    const cy = Math.round(rawCy);
    const radius = Math.max(1, Math.round(rawRadius));
    const lut = buildCraterLut(cx, cy, radius, this.craterLut);
    const maxScale = isFire ? 1.4 : 1.26;
    const maxR = Math.max(1, Math.ceil(radius * maxScale * 1.16));
    const minX = Math.max(0, cx - maxR);
    const maxX = Math.min(this.width - 1, cx + maxR);
    const minY = Math.max(0, cy - maxR);
    const maxY = Math.min(this.height - 1, cy + maxR);

    let pixelsRemoved = 0;
    const w = this.width;
    const data = this.data;
    const counts = this.matCounts;
    counts.fill(0);

    for (let y = minY; y <= maxY; y++) {
      const dy = y - cy;
      const dySq = dy * dy;
      const rowOffset = y * w;
      for (let x = minX; x <= maxX; x++) {
        const idx = rowOffset + x;
        const mat = data[idx];
        if (mat === TERRAIN_AIR || mat === TERRAIN_ROCK) continue;

        const dx = x - cx;
        const distSq = dx * dx + dySq;
        const lutIdx =
          ((Math.atan2(dy, dx) + Math.PI) * INV_TWO_PI_LUT) &
          (CRATER_LUT_STEPS - 1);
        const effR = radius * getMaterialBlastScale(mat, isFire) * lut[lutIdx];
        if (distSq <= effR * effR) {
          data[idx] = TERRAIN_AIR;
          pixelsRemoved++;
          if (mat < counts.length) counts[mat]++;
        }
      }
    }

    let dominantMaterial = TERRAIN_EARTH;
    let bestCount = 0;
    for (let m = 1; m < counts.length; m++) {
      if (counts[m] > bestCount) {
        bestCount = counts[m];
        dominantMaterial = m;
      }
    }

    if (pixelsRemoved > 0) {
      this.markCoarseDirtyRect(minX, minY, maxX, maxY);
    }

    return { cx, cy, radius, pixelsRemoved, dominantMaterial, minX, minY, maxX, maxY };
  }

  /**
   * Carves a thick tunnel segment (Dig & Hyper Beam) with tight per-row slab bounds,
   * exact integer endpoints, material responsiveness, and guaranteed worm clearance (>= 18px) in hard stone.
   */
  carveBeam(
    rawX0: number,
    rawY0: number,
    rawX1: number,
    rawY1: number,
    rawRadius: number,
    isFire: boolean = false,
  ): BeamCarveResult {
    const x0 = Math.round(rawX0);
    const y0 = Math.round(rawY0);
    const x1 = Math.round(rawX1);
    const y1 = Math.round(rawY1);
    const r = Math.max(1, Math.round(rawRadius));
    const maxScale = isFire ? 1.32 : 1.18;
    const maxR = Math.ceil(r * maxScale);
    const minX = Math.max(0, Math.min(x0, x1) - maxR);
    const maxX = Math.min(this.width - 1, Math.max(x0, x1) + maxR);
    const minY = Math.max(0, Math.min(y0, y1) - maxR);
    const maxY = Math.min(this.height - 1, Math.max(y0, y1) + maxR);

    const vx = x1 - x0;
    const vy = y1 - y0;
    const lenSq = vx * vx + vy * vy;
    const absVy = Math.abs(vy);
    let pixelsRemoved = 0;
    const w = this.width;
    const data = this.data;
    const counts = this.matCounts;
    counts.fill(0);

    // Guarantee tunnel diameter >= 36px even in TERRAIN_HARD when r >= 16 so worms never get embedded!
    const hardR = r >= 16 ? Math.max(18, r * 0.85) : r * 0.8;
    const softR = r * 1.16;
    const iceR = r * 1.12;
    const woodR = isFire ? r * 1.32 : r * 1.06;

    for (let y = minY; y <= maxY; y++) {
      let rowMinX = minX;
      let rowMaxX = maxX;
      if (absVy > 0.001) {
        let t0 = (y - maxR - y0) / vy;
        let t1 = (y + maxR - y0) / vy;
        if (t0 > t1) {
          const tmp = t0;
          t0 = t1;
          t1 = tmp;
        }
        const ct0 = Math.max(0, Math.min(1, t0));
        const ct1 = Math.max(0, Math.min(1, t1));
        const xa = x0 + vx * ct0;
        const xb = x0 + vx * ct1;
        rowMinX = Math.max(minX, Math.floor(Math.min(xa, xb) - maxR));
        rowMaxX = Math.min(maxX, Math.ceil(Math.max(xa, xb) + maxR));
      }

      const rowOffset = y * w;
      const py = y - y0;
      for (let x = rowMinX; x <= rowMaxX; x++) {
        const idx = rowOffset + x;
        const mat = data[idx];
        if (mat === TERRAIN_AIR || mat === TERRAIN_ROCK) continue;
        const px = x - x0;
        const t =
          lenSq > 0.0001
            ? Math.max(0, Math.min(1, (px * vx + py * vy) / lenSq))
            : 0;
        const dx = px - vx * t;
        const dy = py - vy * t;
        const matR =
          mat === TERRAIN_HARD
            ? hardR
            : mat === TERRAIN_SOFT
              ? softR
              : mat === TERRAIN_ICE
                ? iceR
                : mat === TERRAIN_WOOD
                  ? woodR
                  : r;
        if (dx * dx + dy * dy <= matR * matR) {
          data[idx] = TERRAIN_AIR;
          pixelsRemoved++;
          if (mat < counts.length) counts[mat]++;
        }
      }
    }

    let dominantMaterial = TERRAIN_EARTH;
    let bestCount = 0;
    for (let m = 1; m < counts.length; m++) {
      if (counts[m] > bestCount) {
        bestCount = counts[m];
        dominantMaterial = m;
      }
    }

    if (pixelsRemoved > 0) {
      this.markCoarseDirtyRect(minX, minY, maxX, maxY);
    }

    return { pixelsRemoved, dominantMaterial, minX, minY, maxX, maxY };
  }

  /**
   * Full-map coarse connectivity check (8x8 cells, zero per-call heap allocations):
   * - Tracks exact dirty cell bounds across ALL mutations (crater, beam, dig, girder, weld, RLE)
   *   so incremental cell refresh is 100% mathematically identical to a full-map rescan!
   * - Never falsely anchors overhangs on a small ROI perimeter (large overhangs & bridges collapse!).
   */
  private coarseSolidInitialized: boolean = false;
  private coarseBedrock: Uint8Array | null = null;
  private dirtyMinC: number = 0;
  private dirtyMaxC: number = -1;
  private dirtyMinR: number = 0;
  private dirtyMaxR: number = -1;

  extractDetachedChunks(
    cx: number,
    cy: number,
    blastRadius: number,
    maxCellsPerChunk: number = 320,
    maxChunks: number = 8,
  ): DetachedChunkDescriptor[] {
    const cols = this.coarseCols;
    const rows = this.coarseRows;
    const totalCells = cols * rows;
    const solid = this.coarseSolid;
    const visited = this.coarseVisited;
    const queue = this.coarseQueue;
    const compCells = this.coarseComp;
    const anchors = this.anchorCells;
    if (!this.coarseBedrock || this.coarseBedrock.length !== totalCells) {
      this.coarseBedrock = new Uint8Array(totalCells);
    }
    const bedrock = this.coarseBedrock;

    visited.fill(0);

    const w = this.width;
    const h = this.height;
    const data = this.data;
    let qHead = 0;
    let qTail = 0;

    // 1) Classify coarse 8x8 cells: full pass once, then refresh the EXACT union of all dirty rects
    //    since the last check PLUS the caller's blast ROI (100% equivalent to full rescan!).
    let rMin = 0;
    let rMax = rows - 1;
    let cMin = 0;
    let cMax = cols - 1;
    let hasCellsToRefresh = true;

    if (!this.coarseSolidInitialized) {
      solid.fill(0);
      bedrock.fill(0);
      this.coarseSolidInitialized = true;
    } else {
      let minC = this.dirtyMaxC >= 0 ? this.dirtyMinC : cols;
      let maxC = this.dirtyMaxC >= 0 ? this.dirtyMaxC : -1;
      let minR = this.dirtyMaxR >= 0 ? this.dirtyMinR : rows;
      let maxR = this.dirtyMaxR >= 0 ? this.dirtyMaxR : -1;

      if (
        Number.isFinite(cx) &&
        Number.isFinite(cy) &&
        Number.isFinite(blastRadius) &&
        blastRadius > 0
      ) {
        const pad = Math.ceil(blastRadius) + COARSE_CELL * 3;
        const bcMin = Math.max(0, Math.floor((cx - pad) / COARSE_CELL));
        const bcMax = Math.min(cols - 1, Math.floor((cx + pad) / COARSE_CELL));
        const brMin = Math.max(0, Math.floor((cy - pad) / COARSE_CELL));
        const brMax = Math.min(rows - 1, Math.floor((cy + pad) / COARSE_CELL));
        if (bcMin < minC) minC = bcMin;
        if (bcMax > maxC) maxC = bcMax;
        if (brMin < minR) minR = brMin;
        if (brMax > maxR) maxR = brMax;
      }

      if (minC <= maxC && minR <= maxR) {
        cMin = minC;
        cMax = maxC;
        rMin = minR;
        rMax = maxR;
      } else {
        hasCellsToRefresh = false;
      }
    }
    this.dirtyMinC = 0;
    this.dirtyMaxC = -1;
    this.dirtyMinR = 0;
    this.dirtyMaxR = -1;

    if (hasCellsToRefresh) {
      for (let r = rMin; r <= rMax; r++) {
        const py0 = r * COARSE_CELL;
        const pyEnd = Math.min(h, py0 + COARSE_CELL);
        const isCavernBedrockRow = py0 < 24;
        const rOff = r * cols;

        for (let c = cMin; c <= cMax; c++) {
          const px0 = c * COARSE_CELL;
          const pxEnd = Math.min(w, px0 + COARSE_CELL);
          let hasSolid = false;
          let hasBedrock = false;

          for (let py = py0; py < pyEnd; py += 2) {
            const rowOff = py * w;
            for (let px = px0; px < pxEnd; px += 2) {
              const m = data[rowOff + px];
              if (m !== TERRAIN_AIR) {
                hasSolid = true;
                if (m === TERRAIN_ROCK && isCavernBedrockRow) {
                  hasBedrock = true;
                }
              }
            }
          }

          const cIdx = rOff + c;
          solid[cIdx] = hasSolid ? 1 : 0;
          bedrock[cIdx] = hasBedrock ? 1 : 0;
        }
      }
    }

    // Seed BFS queue from all solid anchored cells (ground row, cavern roof bedrock, or custom island anchors)
    const groundStartRow = Math.max(0, Math.floor((h - 10) / COARSE_CELL));
    for (let r = 0; r < rows; r++) {
      const rOff = r * cols;
      const isGroundRow = r >= groundStartRow;
      for (let c = 0; c < cols; c++) {
        const cIdx = rOff + c;
        if (solid[cIdx] === 0) continue;
        if (isGroundRow || bedrock[cIdx] === 1 || (this.hasCustomAnchors && anchors[cIdx] === 1)) {
          visited[cIdx] = 1;
          queue[qTail++] = cIdx;
        }
      }
    }

    // 2) BFS from true anchors across the entire map
    while (qHead < qTail) {
      const curr = queue[qHead++];
      const cr = (curr / cols) | 0;
      const cc = curr - cr * cols;
      if (cc > 0) {
        const n = curr - 1;
        if (solid[n] && !visited[n]) {
          visited[n] = 1;
          queue[qTail++] = n;
        }
      }
      if (cc + 1 < cols) {
        const n = curr + 1;
        if (solid[n] && !visited[n]) {
          visited[n] = 1;
          queue[qTail++] = n;
        }
      }
      if (cr > 0) {
        const n = curr - cols;
        if (solid[n] && !visited[n]) {
          visited[n] = 1;
          queue[qTail++] = n;
        }
      }
      if (cr + 1 < rows) {
        const n = curr + cols;
        if (solid[n] && !visited[n]) {
          visited[n] = 1;
          queue[qTail++] = n;
        }
      }
    }

    // 3) Collect unvisited (detached) components
    const chunks: DetachedChunkDescriptor[] = [];
    for (let i = 0; i < totalCells && chunks.length < maxChunks; i++) {
      if (!solid[i] || visited[i]) continue;

      let compLen = 0;
      qHead = 0;
      qTail = 0;
      visited[i] = 1;
      queue[qTail++] = i;

      let minC = cols;
      let maxC = 0;
      let minR = rows;
      let maxR = 0;

      while (qHead < qTail) {
        const curr = queue[qHead++];
        compCells[compLen++] = curr;
        const cr = (curr / cols) | 0;
        const cc = curr - cr * cols;
        if (cc < minC) minC = cc;
        if (cc > maxC) maxC = cc;
        if (cr < minR) minR = cr;
        if (cr > maxR) maxR = cr;

        if (cc > 0) {
          const n = curr - 1;
          if (solid[n] && !visited[n]) {
            visited[n] = 1;
            queue[qTail++] = n;
          }
        }
        if (cc + 1 < cols) {
          const n = curr + 1;
          if (solid[n] && !visited[n]) {
            visited[n] = 1;
            queue[qTail++] = n;
          }
        }
        if (cr > 0) {
          const n = curr - cols;
          if (solid[n] && !visited[n]) {
            visited[n] = 1;
            queue[qTail++] = n;
          }
        }
        if (cr + 1 < rows) {
          const n = curr + cols;
          if (solid[n] && !visited[n]) {
            visited[n] = 1;
            queue[qTail++] = n;
          }
        }
      }

      if (compLen > maxCellsPerChunk) continue;

      const chunkMinX = minC * COARSE_CELL;
      const chunkMinY = minR * COARSE_CELL;
      const chunkW = Math.min(w - chunkMinX, (maxC - minC + 1) * COARSE_CELL);
      const chunkH = Math.min(h - chunkMinY, (maxR - minR + 1) * COARSE_CELL);

      // Vaporize tiny crumbs (< 2 cells) cleanly so no stray floating pixel dust remains!
      if (compLen < 2) {
        for (let k = 0; k < compLen; k++) {
          const cell = compCells[k];
          const cr = (cell / cols) | 0;
          const cc = cell - cr * cols;
          solid[cell] = 0;
          bedrock[cell] = 0;
          const py0 = cr * COARSE_CELL;
          const px0 = cc * COARSE_CELL;
          for (let dy = 0; dy < COARSE_CELL && py0 + dy < h; dy++) {
            const rowOff = (py0 + dy) * w + px0;
            for (let dx = 0; dx < COARSE_CELL && px0 + dx < w; dx++) {
              const m = data[rowOff + dx];
              if (m !== TERRAIN_AIR && m !== TERRAIN_ROCK) {
                data[rowOff + dx] = TERRAIN_AIR;
              }
            }
          }
        }
        continue;
      }

      const pixels = new Uint8Array(chunkW * chunkH);
      const counts = this.matCounts;
      counts.fill(0);
      let pixelCount = 0;

      for (let k = 0; k < compLen; k++) {
        const cell = compCells[k];
        solid[cell] = 0;
        bedrock[cell] = 0;
        const cr = (cell / cols) | 0;
        const cc = cell - cr * cols;
        const py0 = cr * COARSE_CELL;
        const px0 = cc * COARSE_CELL;
        for (let dy = 0; dy < COARSE_CELL && py0 + dy < h; dy++) {
          const wy = py0 + dy;
          const ly = wy - chunkMinY;
          if (ly < 0 || ly >= chunkH) continue;
          const worldRow = wy * w;
          const localRow = ly * chunkW;
          for (let dx = 0; dx < COARSE_CELL && px0 + dx < w; dx++) {
            const wx = px0 + dx;
            const lx = wx - chunkMinX;
            if (lx < 0 || lx >= chunkW) continue;
            const m = data[worldRow + wx];
            if (m !== TERRAIN_AIR && m !== TERRAIN_ROCK) {
              pixels[localRow + lx] = m;
              data[worldRow + wx] = TERRAIN_AIR;
              pixelCount++;
              if (m < counts.length) counts[m]++;
            }
          }
        }
      }

      if (pixelCount < 32) continue;

      let dominantMaterial = TERRAIN_EARTH;
      let best = 0;
      for (let m = 1; m < counts.length; m++) {
        if (counts[m] > best) {
          best = counts[m];
          dominantMaterial = m;
        }
      }

      chunks.push({
        minX: chunkMinX,
        minY: chunkMinY,
        width: chunkW,
        height: chunkH,
        pixelCount,
        dominantMaterial,
        pixels,
      });
    }

    return chunks;
  }

  /**
   * Stamps a landed falling terrain chunk back into the collision mask at (destX, destY)
   * without ever overwriting indestructible TERRAIN_ROCK! Returns dirty rect.
   */
  stampChunkPixels(
    destX: number,
    destY: number,
    width: number,
    height: number,
    pixels: Uint8Array,
  ): DirtyRect {
    const ix = Math.round(destX);
    const iy = Math.round(destY);
    const w = this.width;
    const h = this.height;
    const data = this.data;

    for (let ly = 0; ly < height; ly++) {
      const wy = iy + ly;
      if (wy < 0 || wy >= h) continue;
      const worldRow = wy * w;
      const localRow = ly * width;
      for (let lx = 0; lx < width; lx++) {
        const m = pixels[localRow + lx];
        if (m === TERRAIN_AIR) continue;
        const wx = ix + lx;
        if (wx < 0 || wx >= w) continue;
        if (data[worldRow + wx] === TERRAIN_AIR) {
          data[worldRow + wx] = m;
        }
      }
    }

    this.markCoarseDirtyRect(
      Math.max(0, ix - 4),
      Math.max(0, iy - 4),
      Math.min(w - 1, ix + width + 4),
      Math.min(h - 1, iy + height + 4),
    );
    return {
      minX: Math.max(0, ix - 4),
      minY: Math.max(0, iy - 4),
      maxX: Math.min(w - 1, ix + width + 4),
      maxY: Math.min(h - 1, iy + height + 4),
    };
  }

  /**
   * Stamps a solid, destructible rock girder barrier (Viga Roca) into open air pixels.
   */
  stampGirder(
    cx: number,
    cy: number,
    halfLen: number = 46,
    halfThick: number = 8,
    angleRad: number = 0,
  ): DirtyRect {
    const cos = Math.cos(angleRad);
    const sin = Math.sin(angleRad);
    const bound = Math.ceil(Math.hypot(halfLen, halfThick)) + 2;
    const minX = Math.max(0, Math.floor(cx - bound));
    const maxX = Math.min(this.width - 1, Math.ceil(cx + bound));
    const minY = Math.max(0, Math.floor(cy - bound));
    const maxY = Math.min(this.height - 1, Math.ceil(cy + bound));
    const w = this.width;
    const data = this.data;

    for (let y = minY; y <= maxY; y++) {
      const dy = y - cy;
      const row = y * w;
      for (let x = minX; x <= maxX; x++) {
        const dx = x - cx;
        const lx = dx * cos + dy * sin;
        const ly = -dx * sin + dy * cos;
        if (Math.abs(lx) <= halfLen && Math.abs(ly) <= halfThick) {
          if (data[row + x] === TERRAIN_AIR) {
            data[row + x] = TERRAIN_HARD;
          }
        }
      }
    }
    this.addAnchorPoint(cx, cy, Math.max(10, Math.round(halfThick * 1.6)));
    this.markCoarseDirtyRect(minX, minY, maxX, maxY);
    return {
      minX: Math.max(0, minX - 2),
      minY: Math.max(0, minY - 2),
      maxX: Math.min(this.width - 1, maxX + 2),
      maxY: Math.min(this.height - 1, maxY + 2),
    };
  }

  hasGroundSupport(x: number, footY: number, halfFootWidth: number = 7): boolean {
    const iy = Math.floor(footY);
    for (let dx = -halfFootWidth; dx <= halfFootWidth; dx += 2) {
      if (this.isSolid(x + dx, iy)) {
        return true;
      }
    }
    return false;
  }

  hasBodyCollision(
    x: number,
    y: number,
    halfW: number = 9,
    halfH: number = 14,
  ): boolean {
    const top = Math.floor(y - halfH);
    const bottom = Math.floor(y + halfH - 2);
    const left = Math.floor(x - halfW);
    const right = Math.floor(x + halfW);

    for (let sy = top; sy <= bottom; sy += 3) {
      if (this.isSolid(left, sy) || this.isSolid(right, sy) || this.isSolid(x, sy)) {
        return true;
      }
    }
    return false;
  }

  private isHeadClear(
    testX: number,
    testY: number,
    dirSign: number,
    halfW: number,
    halfH: number,
  ): boolean {
    const topY = testY - halfH + 1;
    const upperY = testY - halfH + 7;
    const midY = testY - 2;
    const probeX = testX + dirSign * (halfW - 1);
    return (
      !this.isSolid(probeX, topY) &&
      !this.isSolid(probeX, upperY) &&
      !this.isSolid(probeX, midY) &&
      !this.isSolid(testX, topY) &&
      !this.isSolid(testX - dirSign * (halfW - 4), topY)
    );
  }

  tryWalkStep(
    x: number,
    y: number,
    dx: number,
    halfW: number = 10,
    halfH: number = 16,
    maxClimbPx: number = 8,
    maxDropPx: number = 8,
  ): { moved: boolean; x: number; y: number; grounded: boolean } {
    const targetX = x + dx;
    if (targetX < halfW || targetX > this.width - halfW) {
      return { moved: false, x, y, grounded: this.hasGroundSupport(x, y + halfH + 1) };
    }

    const dirSign = Math.sign(dx);
    const footOffset = halfH;

    if (this.hasGroundSupport(targetX, y + footOffset - 1, 6)) {
      for (let climb = 1; climb <= maxClimbPx; climb++) {
        const candY = y - climb;
        if (
          !this.hasGroundSupport(targetX, candY + footOffset - 1, 6) &&
          this.isHeadClear(targetX, candY, dirSign, halfW, halfH)
        ) {
          return { moved: true, x: targetX, y: candY, grounded: true };
        }
      }
      return { moved: false, x, y, grounded: true };
    }

    if (!this.isHeadClear(targetX, y, dirSign, halfW, halfH)) {
      return { moved: false, x, y, grounded: this.hasGroundSupport(x, y + footOffset + 1, 6) };
    }

    for (let drop = 0; drop <= maxDropPx; drop++) {
      if (this.hasGroundSupport(targetX, y + footOffset + drop, 6)) {
        return { moved: true, x: targetX, y: y + drop, grounded: true };
      }
    }

    return { moved: true, x: targetX, y, grounded: false };
  }

  getSurfaceNormal(x: number, y: number, sampleRadius: number = 4): { nx: number; ny: number } {
    let gx = 0;
    let gy = 0;
    const step = sampleRadius >= 4 ? 2 : 1;
    for (let dy = -sampleRadius; dy <= sampleRadius; dy += step) {
      for (let dx = -sampleRadius; dx <= sampleRadius; dx += step) {
        if (dx === 0 && dy === 0) continue;
        if (this.isSolid(x + dx, y + dy)) {
          gx -= dx;
          gy -= dy;
        }
      }
    }
    const len = Math.hypot(gx, gy);
    if (len < 0.001) {
      this.surfaceNormalOut.nx = 0;
      this.surfaceNormalOut.ny = -1;
    } else {
      this.surfaceNormalOut.nx = gx / len;
      this.surfaceNormalOut.ny = gy / len;
    }
    return this.surfaceNormalOut;
  }

  private findLocalSurfaceY(sx: number, footY: number): number {
    for (let dy = -12; dy <= 12; dy++) {
      if (this.isSolid(sx, footY + dy) && !this.isSolid(sx, footY + dy - 1)) {
        return footY + dy;
      }
    }
    return -999999;
  }

  getSlopeAngle(x: number, footY: number): number {
    const leftY = this.findLocalSurfaceY(x - 6, footY);
    if (leftY === -999999) return 0;
    const rightY = this.findLocalSurfaceY(x + 6, footY);
    if (rightY === -999999) return 0;
    return Math.max(-0.55, Math.min(0.55, Math.atan2(rightY - leftY, 12)));
  }

  raycast(
    x0: number,
    y0: number,
    dx: number,
    dy: number,
    maxDist: number,
    step: number = 2,
  ): { x: number; y: number; dist: number; material: number } | null {
    for (let d = step; d <= maxDist; d += step) {
      const px = x0 + dx * d;
      const py = y0 + dy * d;
      if (!this.inBounds(px, py)) return null;
      const mat = this.get(px, py);
      if (mat !== TERRAIN_AIR) {
        return { x: px, y: py, dist: d, material: mat };
      }
    }
    return null;
  }

  findSurfaceY(x: number, startY: number = 40, maxY: number = this.height - 1): number | null {
    const ix = Math.floor(x);
    if (ix < 0 || ix >= this.width) return null;
    let inAir = !this.isSolid(ix, startY);
    for (let y = Math.max(1, Math.floor(startY)); y <= Math.min(this.height - 1, maxY); y++) {
      const solid = this.data[y * this.width + ix] !== TERRAIN_AIR;
      if (inAir && solid) {
        return y;
      }
      if (!solid) {
        inAir = true;
      }
    }
    return null;
  }

  isAreaClear(cx: number, cy: number, halfW: number, halfH: number): boolean {
    if (
      cx - halfW < 8 ||
      cx + halfW > this.width - 8 ||
      cy - halfH < 8 ||
      cy + halfH > this.height - 8
    ) {
      return false;
    }
    const minY = Math.floor(cy - halfH);
    const maxY = Math.ceil(cy + halfH);
    const minX = Math.floor(cx - halfW);
    const maxX = Math.ceil(cx + halfW);
    for (let y = minY; y <= maxY; y++) {
      const row = y * this.width;
      for (let x = minX; x <= maxX; x++) {
        if (this.data[row + x] !== TERRAIN_AIR) return false;
      }
    }
    return true;
  }

  findOpenDropY(x: number, maxY: number): number | null {
    const ix = Math.floor(x);
    if (ix < 24 || ix >= this.width - 24) return null;
    let airStart: number | null = null;
    for (let y = 24; y < Math.min(this.height - 20, maxY); y++) {
      if (!this.isSolid(ix, y) && !this.isSolid(ix - 10, y) && !this.isSolid(ix + 10, y)) {
        if (airStart === null) airStart = y;
        if (y - airStart >= 36) {
          if (this.findSurfaceY(ix, y, maxY) !== null) {
            return airStart + 18;
          }
          return null;
        }
      } else {
        airStart = null;
      }
    }
    return null;
  }
}
