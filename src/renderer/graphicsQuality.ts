/**
 * Graphics presets shared by the match renderer, and the particle system.
 *
 * Each tier picks one rendering path:
 * - ultra:  Three.js WebGPU compositor (src/renderer/gpu) when the browser exposes WebGPU; otherwise,
 *           or if it fails, the Canvas 2D + WebGL2 path below with Ultra's settings.
 * - high:   Canvas 2D + WebGL2 relief (double-resolution terrain on enlarging screens).
 * - medium: Canvas 2D + the WebGL2 character pass only. Never downloads Three.js (phone default).
 * - low:    Canvas 2D without WebGL.
 *
 * - ultra: opt-in light supersampling (1.25x on 1x screens), HD characters and dynamic lighting.
 *   When FPS drops it sheds the supersampling first and never renders below native resolution.
 * - high:   native resolution (Retina/4K) and terrain relief; backs off only if FPS really drops.
 * - medium: capped resolution (1.5x) and fewer particles: the sweet spot for most phones/laptops.
 * - low:    minimal effects; below 1x on 1x screens (old PCs), 1x on dense phone screens, where
 *           0.8x meant every game pixel was stretched 3.4x on a phone like a Xiaomi 12.
 */
export type GraphicsQuality = 'ultra' | 'high' | 'medium' | 'low';

export interface QualityProfile {
  /** Upper bound for the canvas device-pixel-ratio. */
  maxDpr: number;
  /** Hard cap on backing-store pixels (4K for high). */
  maxPixels: number;
  /**
   * Whether the Three.js WebGPU 2.5D compositor draws the world (Ultra only). The fields below
   * tune that compositor; high/medium keep calibrated values so they can be promoted later.
   */
  gpuCompositor: boolean;
  /** Resolution multiplier for HDR bloom & occluded god-rays post passes (0 = off). */
  postScale: number;
  /** Selective HDR bloom (threshold > 1.05 on HalfFloatType framebuffer). */
  bloomEnabled: boolean;
  /** Terrain-occluded volumetric god-rays in TSL post pass. */
  godRaysEnabled: boolean;
  /** Optical impact shockwave, heat haze, DoF, and impact frames. */
  opticalImpactEnabled: boolean;
  /** 2D raymarch steps for terrain shadow/occlusion lighting (0 = off). */
  shadowSamples: number;
  /** Maximum dynamic point lights evaluated on terrain and characters. */
  maxDynamicLights: number;
  /** GPU instanced particle pool budget. */
  maxGpuParticles: number;
  /** Density multiplier for double-layer instanced GPU vegetation (0..1). */
  vegetationDensity: number;
  /** Water shader fidelity: 2 = full refraction + caustics + reflection, 1 = fast reflection + foam, 0 = 2D. */
  waterQuality: 0 | 1 | 2;
  /** Out-of-focus foreground parallax framing elements (parallax > 1.0). */
  foregroundParallax: boolean;
}

const PROFILES: Record<GraphicsQuality, QualityProfile> = {
  ultra: {
    maxDpr: 3,
    maxPixels: 3840 * 2160,
    gpuCompositor: true,
    postScale: 0.5,
    bloomEnabled: true,
    godRaysEnabled: true,
    opticalImpactEnabled: true,
    shadowSamples: 6,
    maxDynamicLights: 8,
    maxGpuParticles: 4000,
    vegetationDensity: 1.0,
    waterQuality: 2,
    foregroundParallax: true,
  },
  high: {
    maxDpr: 3,
    maxPixels: 3840 * 2160,
    gpuCompositor: false,
    postScale: 0.38,
    bloomEnabled: true,
    godRaysEnabled: true,
    opticalImpactEnabled: true,
    shadowSamples: 4,
    maxDynamicLights: 6,
    maxGpuParticles: 2600,
    vegetationDensity: 0.7,
    waterQuality: 2,
    foregroundParallax: true,
  },
  medium: {
    maxDpr: 1.5,
    maxPixels: 2560 * 1440,
    gpuCompositor: false,
    postScale: 0.38,
    bloomEnabled: true,
    godRaysEnabled: false,
    opticalImpactEnabled: false,
    shadowSamples: 2,
    maxDynamicLights: 4,
    maxGpuParticles: 1400,
    vegetationDensity: 0.4,
    waterQuality: 1,
    foregroundParallax: false,
  },
  low: {
    maxDpr: 1,
    maxPixels: 1366 * 768,
    gpuCompositor: false,
    postScale: 0,
    bloomEnabled: false,
    godRaysEnabled: false,
    opticalImpactEnabled: false,
    shadowSamples: 0,
    maxDynamicLights: 0,
    maxGpuParticles: 0,
    vegetationDensity: 0,
    waterQuality: 0,
    foregroundParallax: false,
  },
};

export function usesGpuCompositor(q: GraphicsQuality): boolean {
  return qualityProfile(q).gpuCompositor;
}

/** WebGPU entry point present (the adapter is only known after init). Checked before downloading Three.js. */
export function browserHasWebGpu(): boolean {
  return typeof navigator !== 'undefined' && Boolean((navigator as Navigator & { gpu?: unknown }).gpu);
}

export function qualityProfile(q: GraphicsQuality): QualityProfile {
  return PROFILES[q] ?? PROFILES.high;
}

/**
 * Ultra's supersampling on 1x screens. 1.5x cost 2.25x the pixels of native for a soft edge that
 * is barely visible on a 2K monitor; 1.25x keeps most of it for ~1.56x.
 */
const ULTRA_SUPERSAMPLE = 1.25;

/**
 * Lowest resolution the FPS back-off may reach. Ultra never drops below the screen's native pixels
 * (that read as pixelated characters "on the best preset"); the others may go down to 0.75x.
 */
export function adaptiveDprFloor(q: GraphicsQuality, target: number, deviceDpr: number = 1): number {
  if (q === 'ultra') return Math.min(target, Math.max(1, deviceDpr * 0.75));
  return Math.min(target, 0.75);
}

/** Device DPR clamped by the quality preset (low goes below 1 on 1x screens to save fill-rate). */
export function targetDprFor(q: GraphicsQuality, deviceDpr: number = 1): number {
  const p = qualityProfile(q);
  if (q === 'ultra') return Math.min(p.maxDpr, Math.max(ULTRA_SUPERSAMPLE, deviceDpr));
  if (q === 'low') return Math.min(p.maxDpr, Math.max(0.5, deviceDpr * 0.8));
  return Math.min(p.maxDpr, Math.max(1, deviceDpr));
}

export function sanitizeGraphicsQuality(raw: unknown, fallback: GraphicsQuality): GraphicsQuality {
  return raw === 'ultra' || raw === 'high' || raw === 'medium' || raw === 'low' ? raw : fallback;
}

type DeviceHints = Pick<Navigator, 'userAgent' | 'hardwareConcurrency' | 'maxTouchPoints'> & {
  deviceMemory?: number;
};

/**
 * iOS/iPadOS major version, or null elsewhere. iPadOS reports itself as a Mac: it is told apart by
 * its touch points and read from Safari's version, which follows the OS.
 */
export function appleMobileVersion(hints: DeviceHints): number | null {
  const ua = hints.userAgent ?? '';
  const ios = /(?:iPhone|iPad|iPod).*? OS (\d+)_/.exec(ua);
  if (ios) return Number(ios[1]);
  if (/Macintosh/.test(ua) && (hints.maxTouchPoints ?? 0) > 1) {
    const safari = /Version\/(\d+)/.exec(ua);
    return safari ? Number(safari[1]) : 0;
  }
  return null;
}

/**
 * First-run default from the device's hardware hints (users can always change it).
 *
 * Safari exposes no `deviceMemory` and may report fewer cores than an iPhone has, which put
 * capable iPhones and iPads on Medium. On Apple devices the OS version is the better hint:
 * iOS 17 and later only run on A12 chips or newer, which hold High at 60 FPS.
 */
export function detectDefaultQuality(hints?: DeviceHints): GraphicsQuality {
  const nav = hints ?? (typeof navigator === 'undefined' ? undefined : navigator as DeviceHints);
  if (!nav) return 'high';
  const apple = appleMobileVersion(nav);
  if (apple !== null) return apple >= 17 ? 'high' : 'medium';
  const cores = nav.hardwareConcurrency || 4;
  const memory = nav.deviceMemory ?? 8;
  if (cores <= 2 || memory <= 2) return 'low';
  if (cores <= 4 || memory <= 4) return 'medium';
  return 'high';
}

/**
 * Whether the relief should bake the map at two pixels per world pixel. `enlarged` is how many
 * device pixels one world pixel covers at the normal zoom: 1.4 on a 2K monitor, about 2 on Retina
 * and phones. Between the two limits the current choice stays, so the FPS back-off never repaints
 * the map back and forth. The 4800 x 2200 canvas takes 42 MB: devices with 4 GB or less skip it.
 */
export function wantsTerrainDetail(enlarged: number, current: boolean,
  deviceMemory = typeof navigator === 'undefined' ? undefined
    : (navigator as Navigator & { deviceMemory?: number }).deviceMemory): boolean {
  if (deviceMemory !== undefined && deviceMemory <= 4) return false;
  return enlarged >= 1.15 || (current && enlarged >= .95);
}

export function usesRelief(q: GraphicsQuality): boolean {
  return q === 'ultra' || q === 'high';
}

/**
 * Characters are lit and deformed in one GPU pass from Medium up. On a phone at Medium the CPU
 * deformation took about 60 % of the frame; the pass needs only a 512 px WebGL buffer, not the
 * relief's full-map backing store. Low keeps the CPU rig and unlit sprites.
 */
export function usesCharacterLight(q: GraphicsQuality): boolean {
  return q !== 'low';
}
