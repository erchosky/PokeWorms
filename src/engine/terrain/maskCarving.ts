import {
  TERRAIN_AIR,
  TERRAIN_EARTH,
  TERRAIN_ROCK,
  TERRAIN_SOFT,
  TERRAIN_HARD,
  TERRAIN_ICE,
  TERRAIN_WOOD,
  CRATER_LUT_STEPS,
  INV_TWO_PI_LUT,
  DirtyRect,
  CraterResult,
  BeamCarveResult,
  buildCraterLut,
  getMaterialBlastScale,
} from './terrainMaskShared';
import type { TerrainMask } from '../TerrainMask';

/**
 * Carves a deterministic jagged crater using EXACT integer coordinates & radius
 * so server and clients carve identical pixels and TerrainVisuals repaints the exact dirty rect!
 */
export function carveCircle(
  maskGrid: TerrainMask,
  rawCx: number,
  rawCy: number,
  rawRadius: number,
  isFire: boolean = false,
): CraterResult {
  const cx = Math.round(rawCx);
  const cy = Math.round(rawCy);
  const radius = Math.max(1, Math.round(rawRadius));
  const lut = buildCraterLut(cx, cy, radius, maskGrid.craterLut);
  const maxScale = isFire ? 1.4 : 1.26;
  const maxR = Math.max(1, Math.ceil(radius * maxScale * 1.16));
  const minX = Math.max(0, cx - maxR);
  const maxX = Math.min(maskGrid.width - 1, cx + maxR);
  const minY = Math.max(0, cy - maxR);
  const maxY = Math.min(maskGrid.height - 1, cy + maxR);

  let pixelsRemoved = 0;
  const w = maskGrid.width;
  const data = maskGrid.data;
  const counts = maskGrid.matCounts;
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
    maskGrid.markCoarseDirtyRect(minX, minY, maxX, maxY);
  }

  return { cx, cy, radius, pixelsRemoved, dominantMaterial, minX, minY, maxX, maxY };
}

/**
 * Carves a thick tunnel segment (Dig & Hyper Beam) with tight per-row slab bounds,
 * exact integer endpoints, material responsiveness, and guaranteed worm clearance (>= 18px) in hard stone.
 */
export function carveBeam(
  maskGrid: TerrainMask,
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
  const maxX = Math.min(maskGrid.width - 1, Math.max(x0, x1) + maxR);
  const minY = Math.max(0, Math.min(y0, y1) - maxR);
  const maxY = Math.min(maskGrid.height - 1, Math.max(y0, y1) + maxR);

  const vx = x1 - x0;
  const vy = y1 - y0;
  const lenSq = vx * vx + vy * vy;
  const absVy = Math.abs(vy);
  let pixelsRemoved = 0;
  const w = maskGrid.width;
  const data = maskGrid.data;
  const counts = maskGrid.matCounts;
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
    maskGrid.markCoarseDirtyRect(minX, minY, maxX, maxY);
  }

  return { pixelsRemoved, dominantMaterial, minX, minY, maxX, maxY };
}

/**
 * Stamps a landed falling terrain chunk back into the collision mask at (destX, destY)
 * without ever overwriting indestructible TERRAIN_ROCK! Returns dirty rect.
 */
export function stampChunkPixels(
  maskGrid: TerrainMask,
  destX: number,
  destY: number,
  width: number,
  height: number,
  pixels: Uint8Array,
): DirtyRect {
  const ix = Math.round(destX);
  const iy = Math.round(destY);
  const w = maskGrid.width;
  const h = maskGrid.height;
  const data = maskGrid.data;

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

  maskGrid.markCoarseDirtyRect(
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
export function stampGirder(
  maskGrid: TerrainMask,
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
  const maxX = Math.min(maskGrid.width - 1, Math.ceil(cx + bound));
  const minY = Math.max(0, Math.floor(cy - bound));
  const maxY = Math.min(maskGrid.height - 1, Math.ceil(cy + bound));
  const w = maskGrid.width;
  const data = maskGrid.data;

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
  maskGrid.addAnchorPoint(cx, cy, Math.max(10, Math.round(halfThick * 1.6)));
  maskGrid.markCoarseDirtyRect(minX, minY, maxX, maxY);
  return {
    minX: Math.max(0, minX - 2),
    minY: Math.max(0, minY - 2),
    maxX: Math.min(maskGrid.width - 1, maxX + 2),
    maxY: Math.min(maskGrid.height - 1, maxY + 2),
  };
}
