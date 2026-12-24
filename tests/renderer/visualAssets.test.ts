import { existsSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BIOMES } from '../../src/data/biomes';
import { HELD_ITEMS } from '../../src/data/heldItems';
import { WEAPONS } from '../../src/data/weapons';
import {
  BIOME_PROP_IDS,
  getGloomwormPortraitUrl,
  getHeldItemIconUrl,
  getTombstoneIconUrl,
  getWeaponIconUrl,
  GLOOMWORM_MOODS,
  STORY_PROP_SPRITE_IDS,
  SURFACE_ZONE_SPRITE_IDS,
} from '../../src/renderer/AssetLoader';
import { ALL_NARRATOR_CUES } from '../../src/audio/narratorCues';
import { moodForNarratorCue } from '../../src/ui/GloomwormPortrait';
import { buildBiomeProps } from '../../src/renderer/canvas/biomeProps';
import { TerrainGenerator } from '../../src/engine/TerrainGenerator';
import { TERRAIN_WOOD, TerrainMask } from '../../src/engine/TerrainMask';
import { INITIAL_WATER_LEVEL, WORLD_HEIGHT, WORLD_WIDTH } from '../../src/engine/types';

const PUBLIC_DIR = resolve(process.cwd(), 'public');

function assertNonEmpty(relPath: string): void {
  const abs = resolve(PUBLIC_DIR, relPath);
  expect(existsSync(abs), `Missing visual asset: ${relPath}`).toBe(true);
  expect(statSync(abs).size, `Empty visual asset: ${relPath}`).toBeGreaterThan(0);
}

describe('Visual asset integrity & biome props', () => {
  it('ships an icon and held sprite for every weapon in WebP', () => {
    for (const w of WEAPONS) {
      const iconUrl = getWeaponIconUrl(w.id);
      expect(iconUrl).toBeTruthy();
      assertNonEmpty(iconUrl!.replace(/^\.\//, '').replace(/^\//, ''));
      assertNonEmpty(`sprites/weapons/held/${w.id}.webp`);
    }
  });

  it('ships a WebP icon for every equippable held item', () => {
    for (const item of HELD_ITEMS) {
      if (item.id === 'none') continue;
      const url = getHeldItemIconUrl(item.id);
      expect(url.endsWith('.webp'), `Expected WebP icon for ${item.id}, got ${url}`).toBe(true);
      assertNonEmpty(url.replace(/^\.\//, '').replace(/^\//, ''));
    }
  });

  it('ships a dedicated 5-slot terrain texture pack for every biome', () => {
    const prefixes: Record<string, string> = {
      kanto_meadow: 'kanto',
      cinnabar_volcano: 'volcano',
      seafoam_islands: 'seafoam',
      lavender_tower: 'lavender',
      viridian_ruins: 'viridian',
      cerulean_caverns: 'cerulean',
    };
    for (const biome of BIOMES) {
      const p = prefixes[biome.id];
      for (const slot of ['crust', 'soil', 'soft', 'hard', 'rock']) {
        assertNonEmpty(`sprites/terrain/${p}_${slot}.webp`);
      }
    }
  });

  it('ships all surface zones, fossils, story props, tombstones, Gloomworm portraits and biome props', () => {
    for (const z of SURFACE_ZONE_SPRITE_IDS) assertNonEmpty(`sprites/zones/${z}.webp`);
    for (const k of [0, 1, 2, 3]) assertNonEmpty(`sprites/terrain/fossil_${k}.webp`);
    for (const storyId of STORY_PROP_SPRITE_IDS) assertNonEmpty(`sprites/story/${storyId}.webp`);
    for (const style of ['pokeball', 'crystal', 'crown', 'skull'] as const) {
      assertNonEmpty(getTombstoneIconUrl(style).replace(/^\.\//, '').replace(/^\//, ''));
    }
    for (const mood of GLOOMWORM_MOODS) {
      assertNonEmpty(getGloomwormPortraitUrl(mood).replace(/^\.\//, '').replace(/^\//, ''));
    }
    // Every shipped Gloomworm portrait mood is mapped to at least one live narrator cue.
    const usedMoods = new Set(ALL_NARRATOR_CUES.map((cue) => moodForNarratorCue(cue)));
    for (const mood of GLOOMWORM_MOODS) {
      expect(usedMoods.has(mood), `Unused Gloomworm mood in narrator cue table: ${mood}`).toBe(true);
    }
    for (const biome of BIOMES) {
      const propIds = BIOME_PROP_IDS[biome.id] ?? [];
      expect(propIds.length, `Biome ${biome.id} has no props`).toBeGreaterThan(0);
      for (const propId of propIds) {
        assertNonEmpty(`sprites/props/${biome.id}/${propId}.webp`);
      }
    }
  });

  it('places biome props deterministically on intact ground with headroom and never on wood', () => {
    for (const biome of BIOMES) {
      for (const topo of ['islands', 'cavern', 'sky_pass'] as const) {
        const mask = new TerrainMask(WORLD_WIDTH, WORLD_HEIGHT);
        TerrainGenerator.generate(mask, biome.id, topo, 12345);
        const a = buildBiomeProps(mask, biome.id, 12345, INITIAL_WATER_LEVEL);
        const b = buildBiomeProps(mask, biome.id, 12345, INITIAL_WATER_LEVEL);
        expect(a).toEqual(b);
        if (topo === 'islands') {
          expect(a.length, `No props placed for ${biome.id}`).toBeGreaterThan(0);
        }
        for (const prop of a) {
          expect(mask.isSolid(prop.x, prop.anchorY)).toBe(true);
          expect(mask.get(prop.x, prop.y)).not.toBe(TERRAIN_WOOD);
          if (!prop.ceiling) {
            expect(mask.isSolid(prop.x - prop.halfFootprint, prop.anchorY)).toBe(true);
            expect(mask.isSolid(prop.x + prop.halfFootprint, prop.anchorY)).toBe(true);
            // Headroom check: prop must not pierce rock ceiling/overhang directly above
            expect(mask.isSolid(prop.x, Math.max(8, prop.y - prop.height))).toBe(false);
          }
        }
      }
    }
  }, 20_000); // 18 full maps: ~5 s when the machine is busy
});
