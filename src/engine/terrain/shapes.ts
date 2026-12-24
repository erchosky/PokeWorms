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
 * What each biome paints over plain earth: a top layer where the noise is above `topMin`, and hard
 * stone where it is below `hardMax`.
 */
const BIOME_LAYERS: Record<BiomeId, { topMaterial: number; topMin: number; hardMax: number }> = {
  // Slippery ice ledges over a full layer of snow, granite below
  seafoam_islands: { topMaterial: TERRAIN_ICE, topMin: 0.05, hardMax: -0.44 },
  // Volcanic ash pockets, cooled basalt (~15-20%)
  cinnabar_volcano: { topMaterial: TERRAIN_SOFT, topMin: 0.28, hardMax: -0.35 },
  // Loose crypt earth, ancient stone slabs
  lavender_tower: { topMaterial: TERRAIN_SOFT, topMin: 0.22, hardMax: -0.38 },
  // Mossy jungle loam, weathered temple stone
  viridian_ruins: { topMaterial: TERRAIN_SOFT, topMin: 0.25, hardMax: -0.32 },
  // Slick crystal veins, dense cavern bedrock
  cerulean_caverns: { topMaterial: TERRAIN_ICE, topMin: 0.22, hardMax: -0.3 },
  // Mostly lush destructible earth, sandy banks and rare boulders (~4-6%)
  kanto_meadow: { topMaterial: TERRAIN_SOFT, topMin: 0.42, hardMax: -0.58 },
};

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

  // Resolved once per map: comparing the biome's name for every pixel cost more than the paint
  const { topMaterial, topMin, hardMax } = BIOME_LAYERS[biome] ?? BIOME_LAYERS.kanto_meadow;
  const snow = biome === 'seafoam_islands';
  const topDepth = topMaterial === TERRAIN_ICE ? iceThickness : snowThickness;
  const layerDepth = snow ? snowThickness : topDepth;
  // Kanto's boulders stay below the grass
  const hardFrom = biome === 'kanto_meadow' ? snowThickness : 0;

  // The open sky above the highest ground (often a third of the map) has nothing to paint
  let first = 0;
  while (first < data.length && data[first] === TERRAIN_AIR) first++;
  for (let y = Math.floor(first / w); y < h; y++) {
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

      if (d <= layerDepth) {
        if (d <= topDepth && n > topMin) {
          data[idx] = topMaterial;
          continue;
        }
        if (snow) {
          data[idx] = TERRAIN_SOFT;
          continue;
        }
      }
      if (n < hardMax && d > hardFrom) data[idx] = TERRAIN_HARD;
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

const NOISY_OUTSIDE = 1.181;
const NOISY_INSIDE = 0.819;

/**
 * Fills every column from tops[x] down to `bottom` (inclusive), row by row. Writing the 2.6 MB mask
 * column by column missed the cache on every pixel.
 */
export function fillBelow(mask: TerrainMask, tops: ArrayLike<number>, bottom: number, value: number): void {
  const { width, data } = mask;
  let first = mask.height;
  for (let x = 0; x < width; x++) if (tops[x] < first) first = tops[x];
  for (let y = Math.max(0, first); y <= bottom; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) if (y >= tops[x]) data[row + x] = value;
  }
}

/** Column top for fillBelow() that leaves the column empty. */
export const NO_GROUND = 0x7fff;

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
  const data = mask.data;
  for (let y = minY; y <= maxY; y++) {
    const ny = (y - cy) * invRy;
    const ny2 = ny * ny;
    const row = y * mask.width;
    for (let x = minX; x <= maxX; x++) {
      const nx = (x - cx) * invRx;
      const d = nx * nx + ny2;
      // Noise moves the rim by 0.18 at most: only the ring around it needs a sample
      if (d > NOISY_OUTSIDE) continue;
      if (d < NOISY_INSIDE || d <= 1 + noise.noise2D(x * 0.035, y * 0.035) * 0.18) {
        data[row + x] = value;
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
