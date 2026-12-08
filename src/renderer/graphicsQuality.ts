/**
 * Graphics presets shared by the match renderer, the menu background and the particle system.
 *
 * - high:   native resolution (Retina/4K) and every effect; backs off only if FPS really drops.
 * - medium: capped resolution (1.5x) and fewer particles: the sweet spot for most phones/laptops.
 * - low:    renders below 1x and keeps effects minimal so old PCs and budget phones stay smooth.
 */
export type GraphicsQuality = 'high' | 'medium' | 'low';

export const GRAPHICS_QUALITIES: readonly GraphicsQuality[] = ['high', 'medium', 'low'];

interface QualityProfile {
  /** Upper bound for the canvas device-pixel-ratio. */
  maxDpr: number;
  /** Hard cap on backing-store pixels (4K for high). */
  maxPixels: number;
  /** DPR used by the animated main-menu background. */
  menuDpr: number;
  /** Frame rate of the main-menu background. */
  menuFps: number;
}

const PROFILES: Record<GraphicsQuality, QualityProfile> = {
  high: { maxDpr: 3, maxPixels: 3840 * 2160, menuDpr: 1.5, menuFps: 30 },
  medium: { maxDpr: 1.5, maxPixels: 2560 * 1440, menuDpr: 1.25, menuFps: 30 },
  low: { maxDpr: 0.8, maxPixels: 1366 * 768, menuDpr: 0.75, menuFps: 20 },
};

export function qualityProfile(q: GraphicsQuality): QualityProfile {
  return PROFILES[q] ?? PROFILES.high;
}

/** Device DPR clamped by the quality preset (low may go below 1 to save fill-rate). */
export function targetDprFor(q: GraphicsQuality, deviceDpr: number = 1): number {
  const p = qualityProfile(q);
  if (q === 'low') return Math.min(p.maxDpr, Math.max(0.5, deviceDpr * 0.8));
  return Math.min(p.maxDpr, Math.max(1, deviceDpr));
}

export function sanitizeGraphicsQuality(raw: unknown, fallback: GraphicsQuality): GraphicsQuality {
  return raw === 'high' || raw === 'medium' || raw === 'low' ? raw : fallback;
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
