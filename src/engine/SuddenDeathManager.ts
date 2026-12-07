import { WeatherId } from '../data/weather';
import { PRNG } from './PRNG';
import { TerrainMask } from './TerrainMask';
import { INITIAL_WATER_LEVEL, SuddenDeathVariant, WORLD_WIDTH } from './types';

export interface SuddenDeathStepResult {
  waterRisePx: number;
  crumbleBlasts: { x: number; y: number; radius: number }[];
  forcedWeather?: WeatherId;
  windBoost?: number;
  bannerText: string;
}

const SD_VARIANTS: readonly SuddenDeathVariant[] = [
  'water_rise',
  'terrain_crumble',
  'storm_fury',
];

/**
 * Sudden Death variant controller extracted from GameEngine:
 * - `water_rise`: classic rapid flooding (+42 px per round)
 * - `terrain_crumble`: seismic tremors blast chunks off edges & pillars (+32 px water)
 * - `storm_fury`: violent gale/hail + extreme wind swings + rising water (+32 px water)
 */
export class SuddenDeathManager {
  static pickVariant(seed: number, explicit?: SuddenDeathVariant): SuddenDeathVariant {
    if (explicit) return explicit;
    return SD_VARIANTS[Math.abs(seed) % SD_VARIANTS.length];
  }

  static getVariantLabel(variant: SuddenDeathVariant, lang: 'es' | 'en' = 'es'): string {
    if (lang === 'en') {
      if (variant === 'terrain_crumble') return 'Quake Collapse';
      if (variant === 'storm_fury') return 'Storm Fury';
      return 'Rising Flood';
    }
    if (variant === 'terrain_crumble') return 'Terremoto y Derrumbe';
    if (variant === 'storm_fury') return 'Tormenta Extrema';
    return 'Marea Creciente';
  }

  static stepRound(
    variant: SuddenDeathVariant,
    rng: PRNG,
    terrain: TerrainMask,
    waterLevel: number,
  ): SuddenDeathStepResult {
    if (variant === 'terrain_crumble') {
      const blasts: { x: number; y: number; radius: number }[] = [];
      for (let i = 0; i < 3; i++) {
        const bx = Math.round(rng.range(200, WORLD_WIDTH - 200));
        const openY = terrain.findOpenDropY(bx, waterLevel - 40);
        const surfY = openY !== null ? terrain.findSurfaceY(bx, openY, waterLevel - 15) : null;
        if (surfY !== null) {
          blasts.push({ x: bx, y: surfY + 8, radius: Math.round(rng.range(42, 62)) });
        }
      }
      return {
        // 32 px/round (was 18): tremors alone made matches drag on ~20% longer
        waterRisePx: 32,
        crumbleBlasts: blasts,
        bannerText: '🌋 ¡MUERTE SÚBITA: El terreno se desmorona!',
      };
    }

    if (variant === 'storm_fury') {
      const stormWeather: WeatherId = rng.chance(0.5) ? 'gale' : 'hail';
      return {
        waterRisePx: 32,
        crumbleBlasts: [],
        forcedWeather: stormWeather,
        windBoost: rng.chance(0.5) ? 95 : -95,
        bannerText: '⛈️ ¡MUERTE SÚBITA: Tormenta furiosa y viento extremo!',
      };
    }

    // Default: classic rising flood
    return {
      waterRisePx: waterLevel > INITIAL_WATER_LEVEL - 450 ? 42 : 24,
      crumbleBlasts: [],
      bannerText: '🌊 ¡MUERTE SÚBITA: El nivel del agua sube rápidamente!',
    };
  }
}
