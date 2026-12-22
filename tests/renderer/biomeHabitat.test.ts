import { describe, expect, it } from 'vitest';
import { BIOMES } from '../../src/data/biomes';
import { biomeHabitat, groundPatchNoise } from '../../src/renderer/biomeHabitat';
import { buildBiomeProps } from '../../src/renderer/canvas/biomeProps';
import { TerrainGenerator } from '../../src/engine/TerrainGenerator';
import { TerrainMask } from '../../src/engine/TerrainMask';
import { INITIAL_WATER_LEVEL, WORLD_HEIGHT, WORLD_WIDTH } from '../../src/engine/types';

const ORGANIC_PROPS = new Set(['tree', 'bush', 'flowers', 'pine_snow', 'twisted_tree', 'jungle_plant', 'mushrooms', 'glow_mushroom']);

describe('biome habitat', () => {
  it('grows grass only in biomes with living ground', () => {
    expect(biomeHabitat('kanto_meadow').grass.density).toBeGreaterThan(0.8);
    expect(biomeHabitat('viridian_ruins').grass.density).toBeGreaterThan(0.5);
    // Graveyard grass is thin and patchy, not a lawn
    expect(biomeHabitat('lavender_tower').grass.density).toBeLessThan(0.5);
    expect(biomeHabitat('lavender_tower').grass.bareness).toBeGreaterThan(0.4);
    for (const barren of ['cinnabar_volcano', 'seafoam_islands', 'cerulean_caverns'] as const) {
      expect(biomeHabitat(barren).grass.density, barren).toBe(0);
    }
  });

  it('gives every biome a grade, contact shadow and ground dressing', () => {
    for (const biome of BIOMES) {
      const h = biomeHabitat(biome.id);
      expect(h.grade.amount).toBeGreaterThan(0);
      expect(h.shadow.alpha).toBeGreaterThan(0);
      expect(h.dressing).toBeTruthy();
    }
    expect(biomeHabitat('seafoam_islands').dressing).toBe('snow');
    expect(biomeHabitat('cinnabar_volcano').dressing).toBe('ash');
  });

  it('spreads vegetation in clumps with bare ground between them', () => {
    let bare = 0;
    let grown = 0;
    for (let x = 0; x < WORLD_WIDTH; x += 8) {
      const n = groundPatchNoise(x, 4242);
      expect(n).toBeGreaterThanOrEqual(0);
      expect(n).toBeLessThanOrEqual(1);
      if (n < biomeHabitat('kanto_meadow').grass.bareness) bare++;
      else grown++;
    }
    expect(bare).toBeGreaterThan(0);
    expect(grown).toBeGreaterThan(bare);
  });

  it('roots plants in deep soil above the waterline and never perches props on a cliff lip', () => {
    for (const biome of BIOMES) {
      for (const topo of ['islands', 'floating', 'sky_pass'] as const) {
        for (const seed of [12345, 777]) {
          const mask = new TerrainMask(WORLD_WIDTH, WORLD_HEIGHT);
          TerrainGenerator.generate(mask, biome.id, topo, seed);
          const props = buildBiomeProps(mask, biome.id, seed, INITIAL_WATER_LEVEL);
          for (const p of props) {
            if (p.ceiling) continue;
            if (ORGANIC_PROPS.has(p.id)) {
              expect(p.y, `${biome.id}/${p.id} at the waterline`).toBeLessThanOrEqual(INITIAL_WATER_LEVEL - 48);
              expect(mask.isSolid(p.x, p.y + 22), `${biome.id}/${p.id} on a thin slab`).toBe(true);
            }
            for (const side of [-1, 1]) {
              const sx = p.x + side * (p.halfFootprint + 4);
              expect(mask.findSurfaceY(sx, p.y - 14, p.y + 12), `${biome.id}/${p.id} on a cliff lip`).not.toBeNull();
            }
          }
        }
      }
    }
  }, 20000);
});
