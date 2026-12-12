import { BiomeId, TopographyId } from '../data/biomes';
import { PRNG } from './PRNG';
import { TERRAIN_EARTH, TERRAIN_ROCK, TerrainMask } from './TerrainMask';
import { INITIAL_WATER_LEVEL, WORLD_HEIGHT, WORLD_WIDTH } from './types';
import { ValueNoise } from './terrain/valueNoise';
import * as layoutGen from './terrain/layouts';
import * as shapeGen from './terrain/shapes';
import * as spawnGen from './terrain/spawnPoints';

export class TerrainGenerator {
  static generate(
    mask: TerrainMask,
    biome: BiomeId,
    topography: TopographyId,
    seed: number,
  ): void {
    const rng = new PRNG(seed);
    const noise = new ValueNoise(rng);
    mask.clear();

    const sx = mask.width / WORLD_WIDTH;
    const sy = mask.height / WORLD_HEIGHT;

    if (topography === 'islands') {
      layoutGen.generateIslands(mask, rng, noise, sx, sy);
    } else if (topography === 'cavern') {
      layoutGen.generateCavern(mask, rng, noise, sx, sy);
    } else if (topography === 'fortress') {
      layoutGen.generateFortress(mask, rng, noise, sx, sy);
    } else if (topography === 'twin_towers') {
      layoutGen.generateTwinTowers(mask, rng, noise, sx, sy);
    } else if (topography === 'sky_pass') {
      layoutGen.generateSkyPass(mask, rng, noise, sx, sy);
    } else {
      layoutGen.generateFloating(mask, rng, noise, sx, sy);
    }

    // Apply biome-specific destructible materials & landmarks (snow, ice, basalt, wood bridges, crypt stone)
    shapeGen.applyBiomeMaterialsAndLandmarks(mask, biome, topography, rng, noise, sx, sy);

    // Add biome-flavored indestructible rock veins across ALL topographies (including floating islands!)
    shapeGen.addRockCores(mask, biome, topography, rng, sx, sy);
  }

  /** World X of the tutorial's two fixed spawns (player on the left, training dummy on the right). */
  static readonly TUTORIAL_PLAYER_X = 820;
  static readonly TUTORIAL_DUMMY_X = 1300;

  /**
   * Small, hand-made island for the guided tutorial: gentle bumps, shores on both sides and an
   * indestructible rock pillar under the training dummy so it can never sink into the water.
   */
  static generateTutorial(mask: TerrainMask): void {
    mask.clear();
    const w = mask.width;
    const h = mask.height;
    const sx = w / WORLD_WIDTH;
    const sy = h / WORLD_HEIGHT;
    const waterY = INITIAL_WATER_LEVEL * sy;
    const bottomY = Math.min(h - 1, Math.floor(waterY + 90 * sy));
    const left = 560;
    const right = 1840;
    const shore = 140;
    const dummyX = TerrainGenerator.TUTORIAL_DUMMY_X;

    for (let px = 0; px < w; px++) {
      const wx = px / sx;
      if (wx < left || wx > right) continue;
      const edge = Math.min(wx - left, right - wx);
      const shoreDrop = edge < shore ? (1 - edge / shore) ** 2 * 380 : 0;
      const wySurface = 640 + Math.sin(wx * 0.011) * 10 + Math.sin(wx * 0.0043 + 1.3) * 16 + shoreDrop;
      const startY = Math.floor(wySurface * sy);
      for (let y = startY; y <= bottomY; y++) {
        const nearDummy = Math.abs(wx - dummyX) < 46 && y > startY + 26 * sy;
        mask.data[y * w + px] = nearDummy ? TERRAIN_ROCK : TERRAIN_EARTH;
      }
    }
  }

  /**
   * Finds well-spaced valid spawn points on solid ground above waterLevel,
   * separating teams spatially so rivals don't start right next to each other.
   */
  static findSpawnPoints(
    mask: TerrainMask,
    count: number,
    rng: PRNG,
    waterLevel: number = INITIAL_WATER_LEVEL,
    teamSizes?: number[],
  ): { x: number; y: number }[] {
    return spawnGen.findSpawnPoints(mask, count, rng, waterLevel, teamSizes);
  }
}
