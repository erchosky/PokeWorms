import { WORLD_HEIGHT, WORLD_WIDTH } from './types';
import {
  TERRAIN_AIR,
  TERRAIN_ROCK,
  CRATER_LUT_STEPS,
  COARSE_CELL,
  DirtyRect,
  CraterResult,
  BeamCarveResult,
  DetachedChunkDescriptor,
} from './terrain/terrainMaskShared';
import * as carving from './terrain/maskCarving';
import * as chunkSys from './terrain/detachedChunks';
export type { DirtyRect, CraterResult, BeamCarveResult, DetachedChunkDescriptor } from './terrain/terrainMaskShared';
export { TERRAIN_AIR, TERRAIN_EARTH, TERRAIN_ROCK, TERRAIN_SOFT, TERRAIN_HARD, TERRAIN_ICE, TERRAIN_WOOD, CRATER_LUT_STEPS, craterEdgeFactor, buildCraterLut, getMaterialBlastScale, encodeMaskRle, decodeMaskRle } from './terrain/terrainMaskShared';

/**
 * Pixel-level destructible terrain mask backed by a single Uint8Array.
 * 0 = air, 1 = earth, 2 = indestructible rock, 3 = soft (snow/sand/ash),
 * 4 = hard stone, 5 = slippery ice, 6 = wooden bridge.
 */
export class TerrainMask {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8Array;
  readonly craterLut = new Float32Array(CRATER_LUT_STEPS);
  readonly matCounts = new Int32Array(8);
  private readonly surfaceNormalOut = { nx: 0, ny: -1 };

  // Preallocated full-map coarse connectivity buffers (zero per-explosion heap allocations!)
  readonly coarseCols: number;
  readonly coarseRows: number;
  readonly anchorCells: Uint8Array;
  readonly coarseSolid: Uint8Array;
  readonly coarseVisited: Uint8Array;
  readonly coarseQueue: Int32Array;
  readonly coarseComp: Int32Array;
  hasCustomAnchors: boolean = false;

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

  markCoarseDirtyRect(minX: number, minY: number, maxX: number, maxY: number): void {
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
    return carving.carveCircle(this, rawCx, rawCy, rawRadius, isFire);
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
    return carving.carveBeam(this, rawX0, rawY0, rawX1, rawY1, rawRadius, isFire);
  }

  /**
   * Full-map coarse connectivity check (8x8 cells, zero per-call heap allocations):
   * - Tracks exact dirty cell bounds across ALL mutations (crater, beam, dig, girder, weld, RLE)
   *   so incremental cell refresh is 100% mathematically identical to a full-map rescan!
   * - Never falsely anchors overhangs on a small ROI perimeter (large overhangs & bridges collapse!).
   */
  coarseSolidInitialized: boolean = false;
  coarseBedrock: Uint8Array | null = null;
  /** Bounds of the crumbs the last extractDetachedChunks call erased without returning a chunk. */
  lastVaporizedRect: DirtyRect | null = null;
  dirtyMinC: number = 0;
  dirtyMaxC: number = -1;
  dirtyMinR: number = 0;
  dirtyMaxR: number = -1;

  /** Precomputes the coarse connectivity cache. See primeCoarseCells in terrain/detachedChunks.ts. */
  primeCoarseConnectivity(): void {
    chunkSys.primeCoarseCells(this);
  }

  extractDetachedChunks(
    cx: number,
    cy: number,
    blastRadius: number,
    maxCellsPerChunk: number = 320,
    maxChunks: number = 8,
  ): DetachedChunkDescriptor[] {
    return chunkSys.extractDetachedChunks(this, cx, cy, blastRadius, maxCellsPerChunk, maxChunks);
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
    return carving.stampChunkPixels(this, destX, destY, width, height, pixels);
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
    return carving.stampGirder(this, cx, cy, halfLen, halfThick, angleRad);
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
