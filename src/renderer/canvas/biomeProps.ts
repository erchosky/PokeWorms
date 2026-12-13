import type { BiomeId } from '../../data/biomes';
import type { GameEngine } from '../../engine/GameEngine';
import { PRNG } from '../../engine/PRNG';
import { TERRAIN_WOOD, type TerrainMask } from '../../engine/TerrainMask';
import { TimeOfDay, WORLD_HEIGHT, WORLD_WIDTH } from '../../engine/types';
import { assetLoader } from '../AssetLoader';
import type { GraphicsQuality } from '../graphicsQuality';

interface PropSpec {
  id: string;
  height: number;
  weight: number;
  ceiling?: boolean;
}

export interface PlacedBiomeProp {
  id: string;
  x: number;
  y: number;
  anchorY: number;
  height: number;
  flipX: boolean;
  ceiling: boolean;
}

const PROP_SPECS: Partial<Record<BiomeId, readonly PropSpec[]>> = {
  kanto_meadow: [
    { id: 'tree', height: 84, weight: 2 },
    { id: 'bush', height: 28, weight: 3 },
    { id: 'flowers', height: 24, weight: 3 },
    { id: 'fence', height: 30, weight: 2 },
    { id: 'signpost', height: 44, weight: 1 },
  ],
  cinnabar_volcano: [
    { id: 'obsidian_rock', height: 36, weight: 3 },
    { id: 'lava_vent', height: 34, weight: 3 },
    { id: 'bones', height: 24, weight: 2 },
    { id: 'warning_sign', height: 44, weight: 1 },
  ],
  seafoam_islands: [
    { id: 'pine_snow', height: 78, weight: 3 },
    { id: 'ice_crystal', height: 36, weight: 3 },
    { id: 'snowman', height: 38, weight: 1 },
    { id: 'igloo', height: 42, weight: 1 },
    { id: 'frozen_rock', height: 30, weight: 3 },
  ],
  lavender_tower: [
    { id: 'tombstone_a', height: 34, weight: 3 },
    { id: 'tombstone_b', height: 46, weight: 2 },
    { id: 'candles', height: 26, weight: 3 },
    { id: 'twisted_tree', height: 82, weight: 2 },
    { id: 'lantern', height: 68, weight: 2 },
  ],
  viridian_ruins: [
    { id: 'column', height: 72, weight: 2 },
    { id: 'statue', height: 54, weight: 1 },
    { id: 'jungle_plant', height: 34, weight: 3 },
    { id: 'ruin_block', height: 34, weight: 2 },
    { id: 'mushrooms', height: 28, weight: 3 },
  ],
  cerulean_caverns: [
    { id: 'crystal_cluster', height: 36, weight: 3 },
    { id: 'stalagmite', height: 48, weight: 3 },
    { id: 'glow_mushroom', height: 28, weight: 3 },
    { id: 'minecart', height: 36, weight: 1 },
    { id: 'stalactite', height: 58, weight: 3, ceiling: true },
  ],
};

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
      if (y !== null && !nearAvoid && mask.get(x, y) !== TERRAIN_WOOD) {
        const yL = mask.findSurfaceY(x - 14, Math.max(20, y - 24), waterLevel - 16);
        const yR = mask.findSurfaceY(x + 14, Math.max(20, y - 24), waterLevel - 16);
        if (
          yL !== null &&
          yR !== null &&
          Math.abs(yL - y) <= 7 &&
          Math.abs(yR - y) <= 7 &&
          mask.isSolid(x, y + 8)
        ) {
          const spec = pickWeighted(rng, groundSpecs);
          const scale = 0.88 + rng.next() * 0.24;
          placed.push({
            id: spec.id,
            x,
            y,
            anchorY: y + 7,
            height: Math.round(spec.height * scale),
            flipX: rng.next() < 0.5,
            ceiling: false,
          });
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
          mask.isSolid(x - 10, y) &&
          mask.isSolid(x + 10, y) &&
          !mask.isSolid(x, y + 8) &&
          !mask.isSolid(x, y + 54)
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
    if (!engine.terrain.isSolid(p.x, p.anchorY)) continue;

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
