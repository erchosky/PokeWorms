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
