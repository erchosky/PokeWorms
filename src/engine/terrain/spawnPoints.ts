import { PRNG } from '../PRNG';
import { TERRAIN_AIR, TERRAIN_EARTH, TERRAIN_ICE, TERRAIN_WOOD, TerrainMask } from '../TerrainMask';
import { INITIAL_WATER_LEVEL, WORM_HALF_H, WORM_HALF_W } from '../types';
import * as shapeGen from './shapes';

/**
 * Finds well-spaced valid spawn points on solid ground above waterLevel,
 * separating teams spatially so rivals don't start right next to each other.
 */
export function findSpawnPoints(
  mask: TerrainMask,
  count: number,
  rng: PRNG,
  waterLevel: number = INITIAL_WATER_LEVEL,
  teamSizes?: number[],
): { x: number; y: number }[] {
  const candidates: { x: number; y: number }[] = [];
  const marginX = 160;
  const stepX = 32;

  const minSafeWaterGap = 80;
  for (let x = marginX; x < mask.width - marginX; x += stepX) {
    let airStreak = 0;
    for (let y = 70; y < waterLevel - minSafeWaterGap; y++) {
      const mat = mask.get(x, y);
      if (mat === TERRAIN_AIR) {
        airStreak++;
      } else {
        // Never spawn worms on slippery ice ledges or fragile wooden bridges
        if (airStreak >= 56 && mat !== TERRAIN_ICE && mat !== TERRAIN_WOOD) {
          const wormY = y - WORM_HALF_H - 1;
          if (
            mask.hasGroundSupport(x, y + 1, 6) &&
            mask.isAreaClear(x, wormY - 2, WORM_HALF_W - 2, WORM_HALF_H - 3)
          ) {
            candidates.push({ x, y: wormY });
          }
        }
        airStreak = 0;
      }
    }
  }

  for (let i = candidates.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    const tmp = candidates[i];
    candidates[i] = candidates[j];
    candidates[j] = tmp;
  }

  const chosen: { x: number; y: number }[] = [];
  let minSpacing = 190;

  while (chosen.length < count && minSpacing >= 55) {
    for (const c of candidates) {
      if (chosen.length >= count) break;
      const tooClose = chosen.some(
        (p) => Math.hypot(p.x - c.x, p.y - c.y) < minSpacing,
      );
      if (!tooClose) {
        chosen.push(c);
      }
    }
    minSpacing -= 25;
  }

  const missing = count - chosen.length;
  if (missing > 0) {
    const usableW = mask.width - 360;
    for (let fallbackIdx = 0; fallbackIdx < missing; fallbackIdx++) {
      const frac = missing > 1 ? fallbackIdx / (missing - 1) : 0.5;
      let fx = Math.round(180 + frac * usableW);
      const fy = 320 + (fallbackIdx % 3) * 95;
      for (let shift = 0; shift < 8; shift++) {
        const tooClose = chosen.some((p) => Math.hypot(p.x - fx, p.y - fy) < 64);
        if (!tooClose) break;
        fx = Math.max(
          180,
          Math.min(
            mask.width - 180,
            fx + (shift % 2 === 0 ? 1 : -1) * 52 * (Math.floor(shift / 2) + 1),
          ),
        );
      }
      // Safe fallback carving: preserve indestructible rock and wooden bridges
      shapeGen.fillEllipsePreserving(mask, fx, fy - 4, 24, 26, TERRAIN_AIR);
      shapeGen.fillEllipsePreserving(mask, fx, fy + WORM_HALF_H + 14, 48, 16, TERRAIN_EARTH);
      chosen.push({ x: fx, y: fy });
    }
  }

  // Classic Worms mixed placement: interleave all teams across the ENTIRE map
  // (never all-left vs all-right like Tekken!), while using snake-draft by elevation
  // so both player and AI get a fair, balanced average height & safety!
  if (teamSizes && teamSizes.length > 1) {
    const byElevation = [...chosen].sort((a, b) => a.y - b.y);
    const teamIndices = teamSizes.map((_, i) => i);
    for (let i = teamIndices.length - 1; i > 0; i--) {
      const j = rng.int(0, i);
      [teamIndices[i], teamIndices[j]] = [teamIndices[j], teamIndices[i]];
    }
    const buckets: { x: number; y: number }[][] = teamSizes.map(() => []);
    const remaining = [...teamSizes];
    let roundDir = 1;
    let cursor = 0;

    while (cursor < byElevation.length) {
      const order = roundDir === 1 ? teamIndices : [...teamIndices].reverse();
      let assignedAny = false;
      for (const tIdx of order) {
        if (remaining[tIdx] > 0 && cursor < byElevation.length) {
          buckets[tIdx].push(byElevation[cursor++]);
          remaining[tIdx]--;
          assignedAny = true;
        }
      }
      if (!assignedAny) break;
      roundDir *= -1;
    }

    // Shuffle within each team so spawn order doesn't correlate with altitude
    for (const b of buckets) {
      for (let i = b.length - 1; i > 0; i--) {
        const j = rng.int(0, i);
        [b[i], b[j]] = [b[j], b[i]];
      }
    }
    return buckets.flat();
  }

  return chosen;
}
