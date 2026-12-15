import type { BiomeId } from '../data/biomes';

/**
 * Where living detail belongs in each biome and how scenery sits in its light.
 *
 * Shared by the Canvas 2D path and the WebGPU compositor so both agree on:
 * - which surfaces grow grass (none on lava rock, snow or cavern stone),
 * - the ambient tint that grades illustrated props into the biome's light,
 * - the ground dressing that hides the flat bottom edge of props and zones.
 */
export type GroundDressing = 'grass' | 'fern' | 'moss' | 'snow' | 'ash' | 'rubble';

export interface BiomeHabitat {
  /** Instanced grass blades (Ultra). density 0 = the biome grows none. */
  grass: {
    density: number;
    /** Blade height multiplier. */
    height: number;
    /** 0..1: fraction of the ground left bare between clumps (higher = sparser patches). */
    bareness: number;
  };
  /** Multiply-tint toward the biome's ambient light: rgb 0..255 and strength 0..1. */
  grade: { r: number; g: number; b: number; amount: number };
  /** Extra darkening of a prop's lower part where it meets the ground (0..1). */
  baseOcclusion: number;
  /** Contact shadow colour (rgb) cast on the ground around a prop or zone base. */
  shadow: { r: number; g: number; b: number; alpha: number };
  dressing: GroundDressing;
}

const HABITATS: Record<BiomeId, BiomeHabitat> = {
  kanto_meadow: {
    grass: { density: 1, height: 1, bareness: 0.22 },
    grade: { r: 255, g: 246, b: 222, amount: 0.1 },
    baseOcclusion: 0.34,
    shadow: { r: 22, g: 44, b: 16, alpha: 0.4 },
    dressing: 'grass',
  },
  viridian_ruins: {
    grass: { density: 0.85, height: 1.15, bareness: 0.3 },
    grade: { r: 206, g: 236, b: 204, amount: 0.14 },
    baseOcclusion: 0.4,
    shadow: { r: 10, g: 34, b: 18, alpha: 0.44 },
    dressing: 'fern',
  },
  lavender_tower: {
    // Graveyard: thin, withered patches rather than a lawn.
    grass: { density: 0.38, height: 0.7, bareness: 0.58 },
    grade: { r: 184, g: 166, b: 224, amount: 0.22 },
    baseOcclusion: 0.42,
    shadow: { r: 20, g: 10, b: 36, alpha: 0.46 },
    dressing: 'moss',
  },
  seafoam_islands: {
    grass: { density: 0, height: 0, bareness: 1 },
    grade: { r: 206, g: 228, b: 255, amount: 0.16 },
    baseOcclusion: 0.26,
    shadow: { r: 40, g: 70, b: 110, alpha: 0.34 },
    dressing: 'snow',
  },
  cinnabar_volcano: {
    grass: { density: 0, height: 0, bareness: 1 },
    grade: { r: 255, g: 164, b: 124, amount: 0.2 },
    baseOcclusion: 0.44,
    shadow: { r: 26, g: 8, b: 4, alpha: 0.5 },
    dressing: 'ash',
  },
  cerulean_caverns: {
    grass: { density: 0, height: 0, bareness: 1 },
    grade: { r: 140, g: 186, b: 255, amount: 0.26 },
    baseOcclusion: 0.46,
    shadow: { r: 4, g: 12, b: 30, alpha: 0.5 },
    dressing: 'rubble',
  },
};

export function biomeHabitat(biomeId: BiomeId): BiomeHabitat {
  return HABITATS[biomeId] ?? HABITATS.kanto_meadow;
}

/**
 * Smooth, seed-stable 0..1 noise along the ground so vegetation grows in clumps with bare gaps
 * instead of an even comb of blades.
 */
export function groundPatchNoise(x: number, seed: number): number {
  const s = (seed % 1000) * 0.013;
  const n = Math.sin(x * 0.0105 + s) * 0.55
    + Math.sin(x * 0.0271 + s * 2.3 + 1.7) * 0.3
    + Math.sin(x * 0.063 + s * 4.1 + 0.4) * 0.15;
  return 0.5 + n * 0.5;
}
