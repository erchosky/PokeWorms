import { BiomeId, TopographyId } from '../../data/biomes';
import { PRNG } from '../PRNG';
import {
  TERRAIN_AIR,
  TERRAIN_EARTH,
  TERRAIN_HARD,
  TERRAIN_ICE,
  TERRAIN_ROCK,
  TERRAIN_SOFT,
  TERRAIN_WOOD,
  TerrainMask,
} from '../TerrainMask';
import { INITIAL_WATER_LEVEL, WORLD_WIDTH } from '../types';
import { ValueNoise } from './valueNoise';

/**
 * Paints biome-characteristic destructible materials & tactical landmarks onto existing terrain:
 * - Kanto Meadow: fertile soil + stone outcrops + wooden bridges
 * - Cinnabar Volcano: basalt stone columns (HARD) + volcanic ash pockets (SOFT)
 * - Mt. Silver Snow: deep soft snowpack (SOFT) + slippery glacier ice ledges (ICE) + granite (HARD)
 * - Lavender Town: soft graveyard loam (SOFT) + ancient stone crypt slabs (HARD)
 * - Cerulean Cave: dense crystalline cavern stone (HARD)
 */
export function applyBiomeMaterialsAndLandmarks(
  mask: TerrainMask,
  biome: BiomeId,
  _topography: TopographyId,
  rng: PRNG,
  noise: ValueNoise,
  sx: number,
  sy: number,
): void {
  const w = mask.width;
  const h = mask.height;
  const data = mask.data;
  const off = rng.range(0, 200);
  const rows = noise.prepareRows(w, x => (x / sx) * 0.0085 + off);

  // Track top depth per column for surface snow / ice / ash layers
  const depth = new Int16Array(w);
  const snowThickness = Math.max(3, Math.round(24 * sy));
  const iceThickness = Math.max(2, Math.round(15 * sy));

  for (let y = 0; y < h; y++) {
    const rowOff = y * w;
    const v = rows.beginRow((y / sy) * 0.0085 + off);
    for (let x = 0; x < w; x++) {
      const idx = rowOff + x;
      const m = data[idx];
      if (m === TERRAIN_AIR) {
        depth[x] = 0;
        continue;
      }
      const d = ++depth[x];
      if (m !== TERRAIN_EARTH) continue;

      const top = rows.upper[x];
      const n = (top + (rows.lower[x] - top) * v) * 2 - 1;

      if (biome === 'seafoam_islands') {
        if (d <= iceThickness && n > 0.05) {
          data[idx] = TERRAIN_ICE;
        } else if (d <= snowThickness) {
          data[idx] = TERRAIN_SOFT;
        } else if (n < -0.44) {
          data[idx] = TERRAIN_HARD;
        }
      } else if (biome === 'cinnabar_volcano') {
        if (d <= snowThickness && n > 0.28) {
          data[idx] = TERRAIN_SOFT; // volcanic ash pocket
        } else if (n < -0.35) {
          data[idx] = TERRAIN_HARD; // cooled basalt (~15-20% instead of 35%+)
        }
      } else if (biome === 'lavender_tower') {
        if (d <= snowThickness && n > 0.22) {
          data[idx] = TERRAIN_SOFT; // loose crypt earth
        } else if (n < -0.38) {
          data[idx] = TERRAIN_HARD; // ancient stone crypt slabs
        }
      } else if (biome === 'viridian_ruins') {
        if (d <= snowThickness && n > 0.25) {
          data[idx] = TERRAIN_SOFT; // mossy jungle loam
        } else if (n < -0.32) {
          data[idx] = TERRAIN_HARD; // weathered temple stone
        }
      } else if (biome === 'cerulean_caverns') {
        if (d <= iceThickness && n > 0.22) {
          data[idx] = TERRAIN_ICE; // slick crystal veins
        } else if (n < -0.3) {
          data[idx] = TERRAIN_HARD; // dense cavern bedrock
        }
      } else {
        // kanto_meadow: mostly lush destructible earth, sandy banks, and rare stone boulders (~4-6%)
        if (d <= snowThickness && n > 0.42) {
          data[idx] = TERRAIN_SOFT;
        } else if (d > snowThickness && n < -0.58) {
          data[idx] = TERRAIN_HARD;
        }
      }
    }
  }
}

export function addRockCores(
  mask: TerrainMask,
  biome: BiomeId,
  topography: TopographyId,
  rng: PRNG,
  sx: number,
  sy: number,
): void {
  const count = biome === 'cinnabar_volcano' ? 6 : 4;
  const minBurialTop = Math.max(3, Math.round((topography === 'floating' ? 12 : 24) * sy));
  const minBurialBot = Math.max(3, Math.round(12 * sy));

  let placed = 0;
  for (let attempt = 0; attempt < count * 6 && placed < count; attempt++) {
    const cx = rng.range(260, WORLD_WIDTH - 260) * sx;
    const cy =
      (topography === 'floating'
        ? rng.range(340, 740)
        : rng.range(580, INITIAL_WATER_LEVEL - 40)) * sy;
    const rx = rng.range(24, 42) * sx;
    const ry = rng.range(13, 22) * sy;
    if (
      !mask.isSolid(cx, cy) ||
      !mask.isSolid(cx, cy - minBurialTop) ||
      !mask.isSolid(cx, cy + minBurialBot) ||
      !mask.isSolid(cx - rx, cy) ||
      !mask.isSolid(cx + rx, cy)
    ) {
      continue;
    }
    placed++;
    const minX = Math.max(0, Math.floor(cx - rx));
    const maxX = Math.min(mask.width - 1, Math.ceil(cx + rx));
    const minY = Math.max(Math.ceil(28 * sy), Math.floor(cy - ry));
    const maxY = Math.min(mask.height - 1, Math.ceil(cy + ry));
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const nx = (x - cx) / Math.max(1, rx);
        const ny = (y - cy) / Math.max(1, ry);
        if (nx * nx + ny * ny <= 1) {
          const idx = y * mask.width + x;
          const cur = mask.data[idx];
          if (
            cur !== TERRAIN_AIR &&
            cur !== TERRAIN_WOOD &&
            mask.isSolid(x, y - minBurialTop) &&
            mask.isSolid(x, y + minBurialBot)
          ) {
            mask.data[idx] = TERRAIN_ROCK;
          }
        }
      }
    }
  }
}

export function buildAnchoredWoodBridge(
  mask: TerrainMask,
  x0: number,
  x1: number,
  y0: number,
  y1: number,
  thickness: number,
  maxExtendPx: number,
): void {
  let leftX = Math.max(16, Math.floor(Math.min(x0, x1)));
  let rightX = Math.min(mask.width - 16, Math.ceil(Math.max(x0, x1)));
  const leftY = x0 <= x1 ? y0 : y1;
  const rightY = x0 <= x1 ? y1 : y0;

  // Extend each end slightly outward if needed until it embeds into solid terrain
  let leftAnchored = mask.isSolid(leftX, leftY);
  for (let step = 0; !leftAnchored && step < maxExtendPx && leftX > 16; step += 3) {
    leftX -= 3;
    if (mask.isSolid(leftX, leftY) || mask.isSolid(leftX, leftY + thickness)) {
      leftAnchored = true;
    }
  }
  let rightAnchored = mask.isSolid(rightX, rightY);
  for (let step = 0; !rightAnchored && step < maxExtendPx && rightX < mask.width - 16; step += 3) {
    rightX += 3;
    if (mask.isSolid(rightX, rightY) || mask.isSolid(rightX, rightY + thickness)) {
      rightAnchored = true;
    }
  }
  // If either side still couldn't find a solid bank, skip placing a floating orphan bridge
  if (!leftAnchored || !rightAnchored) return;

  // Embed 8px deep into both banks so bridge pixels share coarse connectivity with the banks
  leftX = Math.max(16, leftX - 8);
  rightX = Math.min(mask.width - 16, rightX + 8);
  const span = Math.max(1, rightX - leftX);
  for (let x = leftX; x <= rightX; x++) {
    const t = (x - leftX) / span;
    const baseY = leftY + (rightY - leftY) * t;
    const sag = Math.sin(t * Math.PI) * thickness * 0.75;
    const topY = Math.round(baseY + sag - thickness * 0.5);
    for (let dy = 0; dy < thickness; dy++) {
      const y = topY + dy;
      if (y >= 0 && y < mask.height) {
        const idx = y * mask.width + x;
        if (mask.data[idx] === TERRAIN_AIR) {
          mask.data[idx] = TERRAIN_WOOD;
        }
      }
    }
  }
}

export function carveTunnel(
  mask: TerrainMask,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  radius: number,
): void {
  const dist = Math.hypot(x1 - x0, y1 - y0);
  const steps = Math.max(4, Math.ceil(dist / Math.max(2, radius * 0.45)));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const cx = x0 + (x1 - x0) * t;
    const cy = y0 + (y1 - y0) * t + Math.sin(t * Math.PI) * radius * 0.35;
    fillEllipse(mask, cx, cy, radius, radius * 0.88, TERRAIN_AIR);
  }
}

export function fillNoisyEllipse(
  mask: TerrainMask,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  value: number,
  noise: ValueNoise,
): void {
  const padX = rx * 1.18;
  const padY = ry * 1.18;
  const minX = Math.max(0, Math.floor(cx - padX));
  const maxX = Math.min(mask.width - 1, Math.ceil(cx + padX));
  const minY = Math.max(0, Math.floor(cy - padY));
  const maxY = Math.min(mask.height - 1, Math.ceil(cy + padY));
  const invRx = 1 / Math.max(1, rx);
  const invRy = 1 / Math.max(1, ry);
  for (let y = minY; y <= maxY; y++) {
    const ny = (y - cy) * invRy;
    const ny2 = ny * ny;
    const row = y * mask.width;
    for (let x = minX; x <= maxX; x++) {
      const nx = (x - cx) * invRx;
      const n = noise.noise2D(x * 0.035, y * 0.035) * 0.18;
      if (nx * nx + ny2 <= 1 + n) {
        mask.data[row + x] = value;
      }
    }
  }
}

export function fillEllipse(
  mask: TerrainMask,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  value: number,
): void {
  const minX = Math.max(0, Math.floor(cx - rx));
  const maxX = Math.min(mask.width - 1, Math.ceil(cx + rx));
  const minY = Math.max(0, Math.floor(cy - ry));
  const maxY = Math.min(mask.height - 1, Math.ceil(cy + ry));
  const invRx = 1 / Math.max(1, rx);
  const invRy = 1 / Math.max(1, ry);
  for (let y = minY; y <= maxY; y++) {
    const ny = (y - cy) * invRy;
    const ny2 = ny * ny;
    const row = y * mask.width;
    for (let x = minX; x <= maxX; x++) {
      const nx = (x - cx) * invRx;
      if (nx * nx + ny2 <= 1) {
        mask.data[row + x] = value;
      }
    }
  }
}

export function fillEllipsePreserving(
  mask: TerrainMask,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  value: number,
): void {
  const minX = Math.max(0, Math.floor(cx - rx));
  const maxX = Math.min(mask.width - 1, Math.ceil(cx + rx));
  const minY = Math.max(0, Math.floor(cy - ry));
  const maxY = Math.min(mask.height - 1, Math.ceil(cy + ry));
  const invRx = 1 / Math.max(1, rx);
  const invRy = 1 / Math.max(1, ry);
  for (let y = minY; y <= maxY; y++) {
    const ny = (y - cy) * invRy;
    const ny2 = ny * ny;
    const row = y * mask.width;
    for (let x = minX; x <= maxX; x++) {
      const nx = (x - cx) * invRx;
      if (nx * nx + ny2 <= 1) {
        const cur = mask.data[row + x];
        if (cur !== TERRAIN_ROCK && cur !== TERRAIN_WOOD) {
          mask.data[row + x] = value;
        }
      }
    }
  }
}
