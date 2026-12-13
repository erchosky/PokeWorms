/**
 * Graphics presets shared by the match renderer, and the particle system.
 *
 * - ultra: opt-in light supersampling (1.25x on 1x screens), HD characters and dynamic lighting.
 *   When FPS drops it sheds the supersampling first and never renders below native resolution.
 * - high:   native resolution (Retina/4K) and terrain relief; backs off only if FPS really drops.
 * - medium: capped resolution (1.5x) and fewer particles: the sweet spot for most phones/laptops.
 * - low:    minimal effects; below 1x on 1x screens (old PCs), 1x on dense phone screens, where
 *           0.8x meant every game pixel was stretched 3.4x on a phone like a Xiaomi 12.
 */
export type GraphicsQuality = 'ultra' | 'high' | 'medium' | 'low';

interface QualityProfile {
  /** Upper bound for the canvas device-pixel-ratio. */
  maxDpr: number;
  /** Hard cap on backing-store pixels (4K for high). */
  maxPixels: number;
}

const PROFILES: Record<GraphicsQuality, QualityProfile> = {
  ultra: { maxDpr: 3, maxPixels: 3840 * 2160 },
  high: { maxDpr: 3, maxPixels: 3840 * 2160 },
  medium: { maxDpr: 1.5, maxPixels: 2560 * 1440 },
  low: { maxDpr: 1, maxPixels: 1366 * 768 },
};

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

/** First-run default from the device's hardware hints (users can always change it). */
export function detectDefaultQuality(): GraphicsQuality {
  if (typeof navigator === 'undefined') return 'high';
  const cores = navigator.hardwareConcurrency || 4;
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8;
  if (cores <= 2 || memory <= 2) return 'low';
  if (cores <= 4 || memory <= 4) return 'medium';
  return 'high';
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
