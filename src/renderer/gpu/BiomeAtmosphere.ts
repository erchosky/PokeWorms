import { Color, Vector2, Vector3 } from 'three/webgpu';
import type { BiomeId } from '../../data/biomes';
import type { TimeOfDay } from '../../engine/types';

export interface BiomeGpuConfig {
  id: BiomeId;
  skyTop: Color;
  skyHorizon: Color;
  skyBottom: Color;
  sunColor: Color;
  bounceColor: Color;
  fogColor: Color;
  fogDensity: number;
  farHillColor: Color;
  midHillColor: Color;
  backwallColor: Color;
  waterShallow: Color;
  waterDeep: Color;
  waterFoam: Color;
  /** 0 = water, 1 = lava, 2 = spectral mist, 3 = acid swamp, 4 = glacial ice water */
  fluidMode: number;
  /** Biome-specific atmospheric signature flags */
  auroraStrength: number;
  heatHazeStrength: number;
  mistStrength: number;
  godRayColor: Color;
  godRayStrength: number;
  godRayOrigin: Vector2;
  vegBaseColor: Color;
  vegTipColor: Color;
  vegLush: boolean;
  foregroundColor: Color;
  ambientMin: number;
}

const BIOME_BASE: Record<BiomeId, {
  skyTop: number; skyHorizon: number; skyBottom: number;
  bounce: number; fog: number; fogDensity: number;
  farHill: number; midHill: number; backwall: number;
  waterShallow: number; waterDeep: number; waterFoam: number;
  fluidMode: number;
  aurora: number; heatHaze: number; mist: number;
  godRay: number; godRayStrength: number; godRayOrigin: [number, number];
  vegBase: number; vegTip: number; vegLush: boolean;
  fgColor: number; ambientMin: number;
}> = {
  kanto_meadow: {
    skyTop: 0x3b82f6, skyHorizon: 0xbae6fd, skyBottom: 0xe0f2fe,
    bounce: 0x366e2d, fog: 0x93c5fd, fogDensity: 0.14,
    farHill: 0x2f6d5d, midHill: 0x1e5631, backwall: 0x3b2c20,
    waterShallow: 0x38bdf8, waterDeep: 0x0369a1, waterFoam: 0xf0f9ff,
    fluidMode: 0,
    aurora: 0, heatHaze: 0, mist: 0.12,
    godRay: 0xffe699, godRayStrength: 0.36, godRayOrigin: [0.34, 0.22],
    vegBase: 0x2f6e22, vegTip: 0xbef264, vegLush: true,
    fgColor: 0x102818, ambientMin: 0.28,
  },
  cinnabar_volcano: {
    skyTop: 0x1e0b16, skyHorizon: 0x7c2d12, skyBottom: 0xea580c,
    bounce: 0x8a4a35, fog: 0x9a3412, fogDensity: 0.24,
    farHill: 0x3b1518, midHill: 0x270e12, backwall: 0x1c1214,
    waterShallow: 0xff8c24, waterDeep: 0x991b1b, waterFoam: 0xfef08a,
    fluidMode: 1,
    aurora: 0, heatHaze: 0.85, mist: 0.3,
    godRay: 0xff7b36, godRayStrength: 0.28, godRayOrigin: [0.76, 0.82],
    vegBase: 0x7c2d12, vegTip: 0xfb923c, vegLush: false,
    fgColor: 0x18090c, ambientMin: 0.22,
  },
  seafoam_islands: {
    skyTop: 0x0c4a6e, skyHorizon: 0x7dd3fc, skyBottom: 0xe0f2fe,
    bounce: 0x38bdf8, fog: 0xbae6fd, fogDensity: 0.18,
    farHill: 0x33658a, midHill: 0x1e4d6b, backwall: 0x1b364d,
    waterShallow: 0x67e8f9, waterDeep: 0x0c4a6e, waterFoam: 0xf8fafc,
    fluidMode: 4,
    aurora: 0.92, heatHaze: 0, mist: 0.18,
    godRay: 0x99f6e4, godRayStrength: 0.32, godRayOrigin: [0.35, 0.18],
    vegBase: 0x2563eb, vegTip: 0xe0f2fe, vegLush: false,
    fgColor: 0x0b2238, ambientMin: 0.26,
  },
  lavender_tower: {
    skyTop: 0x0f0a24, skyHorizon: 0x3b1f5e, skyBottom: 0x581c87,
    bounce: 0x7e22ce, fog: 0x6b21a8, fogDensity: 0.32,
    farHill: 0x261542, midHill: 0x1b0f30, backwall: 0x1a1326,
    waterShallow: 0xa855f7, waterDeep: 0x2e1065, waterFoam: 0xe9d5ff,
    fluidMode: 2,
    aurora: 0.15, heatHaze: 0, mist: 0.78,
    godRay: 0xc084fc, godRayStrength: 0.32, godRayOrigin: [0.34, 0.24],
    vegBase: 0x4c1d95, vegTip: 0xd8b4fe, vegLush: true,
    fgColor: 0x0d081c, ambientMin: 0.16,
  },
  viridian_ruins: {
    skyTop: 0x064e3b, skyHorizon: 0x34d399, skyBottom: 0xa7f3d0,
    bounce: 0x15803d, fog: 0x10b981, fogDensity: 0.22,
    farHill: 0x14532d, midHill: 0x0a3820, backwall: 0x1e2c22,
    waterShallow: 0x4ade80, waterDeep: 0x14532d, waterFoam: 0xd9f99d,
    fluidMode: 3,
    aurora: 0, heatHaze: 0, mist: 0.34,
    godRay: 0xa7f3d0, godRayStrength: 0.44, godRayOrigin: [0.32, 0.14],
    vegBase: 0x14532d, vegTip: 0x86efac, vegLush: true,
    fgColor: 0x072114, ambientMin: 0.22,
  },
  cerulean_caverns: {
    skyTop: 0x030b1c, skyHorizon: 0x0f294a, skyBottom: 0x164e63,
    bounce: 0x06b6d4, fog: 0x0891b2, fogDensity: 0.28,
    farHill: 0x0f2544, midHill: 0x091830, backwall: 0x0c182c,
    waterShallow: 0x22d3ee, waterDeep: 0x083344, waterFoam: 0xa5f3fc,
    fluidMode: 0,
    aurora: 0, heatHaze: 0, mist: 0.42,
    godRay: 0x38bdf8, godRayStrength: 0.30, godRayOrigin: [0.46, 0.12],
    vegBase: 0x1d4ed8, vegTip: 0x67e8f9, vegLush: false,
    fgColor: 0x040d1d, ambientMin: 0.15,
  },
};

export function getBiomeGpuConfig(biomeId: BiomeId, timeOfDay: TimeOfDay): BiomeGpuConfig {
  const b = BIOME_BASE[biomeId] ?? BIOME_BASE.kanto_meadow;
  const isNight = timeOfDay === 'night';
  const isDawn = timeOfDay === 'dawn';

  const sunColor = isNight
    ? new Color(0x6eb5ff)
    : isDawn
      ? new Color(0xff8e47)
      : biomeId === 'cinnabar_volcano'
        // Warm but not orange: a saturated orange sun turned the blue-grey basalt bricks and the
        // Poké-Worms into flat brown (Ultra looked worse than High). Lava and sky keep the heat.
        ? new Color(0xffd2a6)
        : biomeId === 'lavender_tower'
          ? new Color(0xd8a8ff)
          : biomeId === 'cerulean_caverns'
            ? new Color(0x7be8ff)
            : new Color(0xfff1c9);

  const skyTop = new Color(b.skyTop);
  const skyHorizon = new Color(b.skyHorizon);
  const skyBottom = new Color(b.skyBottom);

  if (isNight && biomeId !== 'cerulean_caverns' && biomeId !== 'cinnabar_volcano') {
    skyTop.lerp(new Color(0x050819), 0.72);
    skyHorizon.lerp(new Color(0x1e1b4b), 0.65);
    skyBottom.lerp(new Color(0x1e293b), 0.55);
  } else if (isDawn && biomeId !== 'cerulean_caverns') {
    skyTop.lerp(new Color(0x312e81), 0.48);
    skyHorizon.lerp(new Color(0xf43f5e), 0.36);
    skyBottom.lerp(new Color(0xfb923c), 0.52);
  }

  return {
    id: biomeId,
    skyTop,
    skyHorizon,
    skyBottom,
    sunColor,
    bounceColor: new Color(b.bounce),
    fogColor: new Color(b.fog),
    fogDensity: b.fogDensity,
    farHillColor: new Color(b.farHill),
    midHillColor: new Color(b.midHill),
    backwallColor: new Color(b.backwall),
    waterShallow: new Color(b.waterShallow),
    waterDeep: new Color(b.waterDeep),
    waterFoam: new Color(b.waterFoam),
    fluidMode: b.fluidMode,
    auroraStrength: biomeId === 'seafoam_islands' ? (isNight ? 1.15 : 0.85) : b.aurora,
    heatHazeStrength: b.heatHaze,
    mistStrength: isNight ? b.mist * 1.25 : b.mist,
    godRayColor: isNight ? new Color(0x8ec5ff) : isDawn ? new Color(0xffa45b) : new Color(b.godRay),
    godRayStrength: isNight ? b.godRayStrength * 0.72 : b.godRayStrength,
    godRayOrigin: new Vector2(b.godRayOrigin[0], isDawn ? Math.min(0.45, b.godRayOrigin[1] + 0.12) : b.godRayOrigin[1]),
    vegBaseColor: new Color(b.vegBase),
    vegTipColor: new Color(b.vegTip),
    vegLush: b.vegLush,
    foregroundColor: new Color(b.fgColor),
    ambientMin: isNight ? b.ambientMin * 0.72 : b.ambientMin,
  };
}

export function getSunDirection3D(timeOfDay: TimeOfDay, biomeId: BiomeId): Vector3 {
  if (biomeId === 'cinnabar_volcano') return new Vector3(0.42, -0.58, 0.7).normalize();
  if (timeOfDay === 'dawn') return new Vector3(-0.82, 0.36, 0.45).normalize();
  if (timeOfDay === 'night') return new Vector3(-0.48, 0.74, 0.47).normalize();
  return new Vector3(-0.56, 0.68, 0.48).normalize();
}
