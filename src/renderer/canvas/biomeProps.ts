import type { BiomeId } from '../../data/biomes';
import type { GameEngine } from '../../engine/GameEngine';
import { PRNG } from '../../engine/PRNG';
import { TERRAIN_ROCK, TERRAIN_WOOD, type TerrainMask } from '../../engine/TerrainMask';
import { TimeOfDay, WORLD_HEIGHT, WORLD_WIDTH } from '../../engine/types';
import { assetLoader } from '../AssetLoader';
import type { GraphicsQuality } from '../graphicsQuality';

interface PropSpec {
  id: string;
  height: number;
  weight: number;
  /** Approximate half-width of the prop's ground base so wide props never overhang cliffs. */
  halfFootprint: number;
  /** Organic vegetation never sprouts out of indestructible rock slabs. */
  organic?: boolean;
  ceiling?: boolean;
}

export interface PlacedBiomeProp {
  id: string;
  x: number;
  y: number;
  anchorY: number;
  halfFootprint: number;
  height: number;
  flipX: boolean;
  ceiling: boolean;
}

const PROP_SPECS: Partial<Record<BiomeId, readonly PropSpec[]>> = {
  kanto_meadow: [
    { id: 'tree', height: 84, weight: 2, halfFootprint: 14, organic: true },
    { id: 'bush', height: 28, weight: 3, halfFootprint: 18, organic: true },
    { id: 'flowers', height: 24, weight: 3, halfFootprint: 14, organic: true },
    { id: 'fence', height: 30, weight: 2, halfFootprint: 22 },
    { id: 'signpost', height: 44, weight: 1, halfFootprint: 10 },
  ],
  cinnabar_volcano: [
    { id: 'obsidian_rock', height: 36, weight: 3, halfFootprint: 18 },
    { id: 'lava_vent', height: 34, weight: 3, halfFootprint: 18 },
    { id: 'bones', height: 24, weight: 2, halfFootprint: 18 },
    { id: 'warning_sign', height: 44, weight: 1, halfFootprint: 10 },
  ],
  seafoam_islands: [
    { id: 'pine_snow', height: 78, weight: 3, halfFootprint: 16, organic: true },
    { id: 'ice_crystal', height: 36, weight: 3, halfFootprint: 14 },
    { id: 'snowman', height: 38, weight: 1, halfFootprint: 14 },
    { id: 'igloo', height: 42, weight: 1, halfFootprint: 26 },
    { id: 'frozen_rock', height: 30, weight: 3, halfFootprint: 18 },
  ],
  lavender_tower: [
    { id: 'tombstone_a', height: 34, weight: 3, halfFootprint: 14 },
    { id: 'tombstone_b', height: 46, weight: 2, halfFootprint: 12 },
    { id: 'candles', height: 26, weight: 3, halfFootprint: 12 },
    { id: 'twisted_tree', height: 82, weight: 2, halfFootprint: 16, organic: true },
    { id: 'lantern', height: 68, weight: 2, halfFootprint: 10 },
  ],
  viridian_ruins: [
    { id: 'column', height: 72, weight: 2, halfFootprint: 14 },
    { id: 'statue', height: 54, weight: 1, halfFootprint: 16 },
    { id: 'jungle_plant', height: 34, weight: 3, halfFootprint: 18, organic: true },
    { id: 'ruin_block', height: 34, weight: 2, halfFootprint: 18 },
    { id: 'mushrooms', height: 28, weight: 3, halfFootprint: 14, organic: true },
  ],
  cerulean_caverns: [
    { id: 'crystal_cluster', height: 36, weight: 3, halfFootprint: 16 },
    { id: 'stalagmite', height: 48, weight: 3, halfFootprint: 18 },
    { id: 'glow_mushroom', height: 28, weight: 3, halfFootprint: 12, organic: true },
    { id: 'minecart', height: 36, weight: 1, halfFootprint: 16 },
    { id: 'stalactite', height: 58, weight: 3, halfFootprint: 12, ceiling: true },
  ],
};

function hasHeadroom(mask: TerrainMask, x: number, y: number, height: number): boolean {
  const topY = Math.max(8, Math.floor(y - height));
  for (let cy = Math.floor(y - 8); cy >= topY; cy -= 8) {
    if (mask.isSolid(x, cy) || mask.isSolid(x - 10, cy) || mask.isSolid(x + 10, cy)) {
      return false;
    }
  }
  return true;
}

function hasFlatFootprint(
  mask: TerrainMask,
  x: number,
  y: number,
  halfW: number,
  waterLevel: number,
): boolean {
  const yL = mask.findSurfaceY(x - halfW, Math.max(20, y - 24), waterLevel - 16);
  const yR = mask.findSurfaceY(x + halfW, Math.max(20, y - 24), waterLevel - 16);
  if (yL === null || yR === null) return false;
  if (Math.abs(yL - y) > 7 || Math.abs(yR - y) > 7) return false;
  if (mask.get(x - halfW, yL) === TERRAIN_WOOD || mask.get(x + halfW, yR) === TERRAIN_WOOD) return false;
  return mask.isSolid(x, y + 8) && mask.isSolid(x - halfW, y + 8) && mask.isSolid(x + halfW, y + 8);
}

function pickWeighted(rng: PRNG, items: readonly PropSpec[]): PropSpec {
  let total = 0;
  for (let i = 0; i < items.length; i++) total += items[i].weight;
  let roll = rng.next() * total;
  for (let i = 0; i < items.length; i++) {
    roll -= items[i].weight;
    if (roll <= 0) return items[i];
  }
  return items[items.length - 1];
}

/**
 * Purely presentational, seed-deterministic terrain props. Placed once per match on intact flat
 * terrain spots (and cavern ceilings for stalactites), drawn behind the terrain silhouette so bases
 * tuck naturally behind the crust while worms, crates and projectiles always read crisply in front.
 */
export function buildBiomeProps(
  mask: TerrainMask,
  biomeId: BiomeId,
  seed: number,
  waterLevel: number,
  avoidXs: readonly number[] = [],
): PlacedBiomeProp[] {
  const specs = PROP_SPECS[biomeId];
  if (!specs || specs.length === 0) return [];

  const groundSpecs = specs.filter((s) => !s.ceiling);
  const ceilingSpecs = specs.filter((s) => s.ceiling);
  const rng = new PRNG((seed ^ 0x7b31c2) >>> 0);
  const placed: PlacedBiomeProp[] = [];

  if (groundSpecs.length > 0) {
    let x = 135 + Math.floor(rng.next() * 75);
    while (x < WORLD_WIDTH - 135 && placed.length < 15) {
      const y = mask.findSurfaceY(x, 45, waterLevel - 28);
      const nearAvoid = avoidXs.some((ax) => Math.abs(ax - x) < 54);
      if (y !== null && !nearAvoid) {
        const surfMat = mask.get(x, y);
        if (surfMat !== TERRAIN_WOOD && mask.isSolid(x, y + 8)) {
          const scale = 0.88 + rng.next() * 0.24;
          const candidates = groundSpecs.filter((s) => {
            if (s.organic && surfMat === TERRAIN_ROCK) return false;
            const drawH = Math.round(s.height * scale);
            return hasFlatFootprint(mask, x, y, s.halfFootprint, waterLevel) && hasHeadroom(mask, x, y, drawH + 4);
          });
          if (candidates.length > 0) {
            const spec = pickWeighted(rng, candidates);
            placed.push({
              id: spec.id,
              x,
              y,
              anchorY: y + 7,
              halfFootprint: spec.halfFootprint,
              height: Math.round(spec.height * scale),
              flipX: rng.next() < 0.5,
              ceiling: false,
            });
          }
        }
      }
      x += 120 + Math.floor(rng.next() * 95);
    }
  }

  if (ceilingSpecs.length > 0) {
    let x = 170 + Math.floor(rng.next() * 90);
    let ceilingCount = 0;
    while (x < WORLD_WIDTH - 170 && ceilingCount < 6) {
      // Scan downward for a solid overhang with open air beneath it
      let foundY: number | null = null;
      for (let y = 40; y < Math.min(waterLevel - 140, WORLD_HEIGHT - 220); y += 6) {
        if (
          mask.isSolid(x, y) &&
          mask.get(x, y) !== TERRAIN_WOOD &&
          mask.isSolid(x - 10, y) &&
          mask.get(x - 10, y) !== TERRAIN_WOOD &&
          mask.isSolid(x + 10, y) &&
          mask.get(x + 10, y) !== TERRAIN_WOOD &&
          !mask.isSolid(x, y + 8) &&
          !mask.isSolid(x, y + 32) &&
          !mask.isSolid(x, y + 64)
        ) {
          foundY = y;
          break;
        }
      }
      if (foundY !== null) {
        const spec = pickWeighted(rng, ceilingSpecs);
        const scale = 0.86 + rng.next() * 0.28;
        placed.push({
          id: spec.id,
          x,
          y: foundY,
          anchorY: Math.max(0, foundY - 4),
          halfFootprint: spec.halfFootprint,
          height: Math.round(spec.height * scale),
          flipX: rng.next() < 0.5,
          ceiling: true,
        });
        ceilingCount++;
      }
      x += 240 + Math.floor(rng.next() * 140);
    }
  }

  return placed;
}

export function drawBiomeProps(
  ctx: CanvasRenderingContext2D,
  engine: GameEngine,
  props: readonly PlacedBiomeProp[],
  viewMinX: number,
  viewMaxX: number,
  quality: GraphicsQuality,
  timeOfDay: TimeOfDay,
): void {
  if (props.length === 0) return;
  const biomeId = engine.config.biome;
  const step = quality === 'low' ? 2 : 1;

  ctx.save();
  ctx.globalAlpha = timeOfDay === 'night' ? 0.84 : 0.94;
  for (let i = 0; i < props.length; i += step) {
    const p = props[i];
    if (p.x + p.height < viewMinX || p.x - p.height > viewMaxX) continue;
    // Automatically vanish if an explosion carved away the supporting ground or ceiling
    const edge = Math.round(p.halfFootprint * 0.65);
    if (
      !engine.terrain.isSolid(p.x, p.anchorY) ||
      (!p.ceiling &&
        (!engine.terrain.isSolid(p.x - edge, p.anchorY) ||
          !engine.terrain.isSolid(p.x + edge, p.anchorY)))
    ) {
      continue;
    }

    const img = assetLoader.getBiomeProp(biomeId, p.id);
    if (!img || img.naturalWidth <= 0) continue;

    const aspect = img.naturalWidth / Math.max(1, img.naturalHeight);
    const drawH = p.height;
    const drawW = drawH * aspect;

    ctx.save();
    // Embed base 5px into terrain so it tucks cleanly behind the top crust (or top edge for stalactites)
    ctx.translate(p.x, p.ceiling ? p.y - 4 : p.y + 5);
    if (p.flipX) ctx.scale(-1, 1);
    if (p.ceiling) {
      ctx.drawImage(img, -drawW * 0.5, 0, drawW, drawH);
    } else {
      ctx.drawImage(img, -drawW * 0.5, -drawH, drawW, drawH);
    }
    ctx.restore();
  }
  ctx.restore();
}
