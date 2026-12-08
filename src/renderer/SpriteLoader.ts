import { PokemonSkinId } from '../data/pokemonSkins';

type LoadListener = (skinId?: PokemonSkinId) => void;

const BAKED_SPRITE_SIZE = 128;
const MAX_CONCURRENT_LOADS = 8;
const FAILED_RETRY_COOLDOWN_MS = 5_000;

/**
 * On-demand lazy sprite loader:
 * - Downloads & bakes sprites with bounded concurrency (max 8 in-flight) so opening the
 *   40-Pokémon picker never saturates HTTP/1.1 connections or drops sprites.
 * - Keeps strong references to in-flight Image objects and uses cooldown-based retries
 *   (never permanently blacklists a sprite after a transient dev-server/network blip).
 * - Builds white hit-flash canvases lazily on first damage hit.
 */
class SpriteLoaderImpl {
  private sprites = new Map<PokemonSkinId, HTMLCanvasElement | HTMLImageElement>();
  private flashCanvases = new Map<PokemonSkinId, HTMLCanvasElement>();
  private shinyCanvases = new Map<PokemonSkinId, HTMLCanvasElement | null>();
  private pendingImages = new Map<PokemonSkinId, HTMLImageElement>();
  private queue: PokemonSkinId[] = [];
  private queuedSet = new Set<PokemonSkinId>();
  private failedUntil = new Map<PokemonSkinId, number>();
  private retries = new Map<PokemonSkinId, number>();
  private listeners = new Set<LoadListener>();

  constructor() {
    if (typeof window !== 'undefined') {
      window.addEventListener('online', () => {
        if (this.failedUntil.size === 0) return;
        const toRetry = [...this.failedUntil.keys()];
        this.failedUntil.clear();
        this.retries.clear();
        for (const id of toRetry) this.ensureLoaded(id);
      });
    }
  }

  private getSpriteUrl(skinId: PokemonSkinId, retryAttempt: number = 0): string {
    const base = import.meta.env.BASE_URL || './';
    const normalized = base.endsWith('/') ? base : `${base}/`;
    // WebP only (PNG twins removed); retries bypass caches with a query suffix
    const suffix = retryAttempt > 0 ? `?r=${retryAttempt}` : '';
    return `${normalized}sprites/worms/${skinId}.webp${suffix}`;
  }

  /**
   * Preloads ONLY the requested skin IDs (or defaults to the 4 starter demo worms at boot).
   */
  preloadAll(skinIds?: readonly PokemonSkinId[]): void {
    if (typeof Image === 'undefined') return;
    const targets: readonly PokemonSkinId[] = skinIds ?? [
      'charizorm',
      'pikaworm',
      'blastworm',
      'gengworm',
    ];
    for (const id of targets) {
      this.ensureLoaded(id);
    }
  }

  private ensureLoaded(skinId: PokemonSkinId): void {
    if (
      typeof Image === 'undefined' ||
      this.sprites.has(skinId) ||
      this.pendingImages.has(skinId) ||
      this.queuedSet.has(skinId)
    ) {
      return;
    }
    const cooldownUntil = this.failedUntil.get(skinId);
    if (cooldownUntil !== undefined && Date.now() < cooldownUntil) {
      return;
    }
    if (cooldownUntil !== undefined) {
      this.failedUntil.delete(skinId);
      this.retries.delete(skinId);
    }
    this.queuedSet.add(skinId);
    this.queue.push(skinId);
    this.drainQueue();
  }

  private drainQueue(): void {
    while (this.pendingImages.size < MAX_CONCURRENT_LOADS && this.queue.length > 0) {
      const next = this.queue.shift()!;
      this.queuedSet.delete(next);
      if (this.sprites.has(next) || this.pendingImages.has(next)) continue;
      this.loadSingle(next, 0);
    }
  }

  private loadSingle(skinId: PokemonSkinId, retryAttempt: number): void {
    const img = new Image();
    this.pendingImages.set(skinId, img);

    const finalizeLoaded = () => {
      if (this.pendingImages.get(skinId) === img) {
        this.pendingImages.delete(skinId);
      }
      this.failedUntil.delete(skinId);
      this.retries.delete(skinId);
      const baked = this.bakeDownscaled(img);
      this.sprites.set(skinId, baked ?? img);
      this.notifyListeners(skinId);
      this.drainQueue();
    };

    img.onload = () => {
      if (typeof img.decode === 'function') {
        img.decode().then(finalizeLoaded, finalizeLoaded);
      } else {
        finalizeLoaded();
      }
    };
    img.onerror = () => {
      if (this.pendingImages.get(skinId) === img) {
        this.pendingImages.delete(skinId);
      }
      const count = (this.retries.get(skinId) ?? 0) + 1;
      this.retries.set(skinId, count);
      if (count <= 2 && typeof window !== 'undefined') {
        window.setTimeout(() => {
          if (!this.sprites.has(skinId) && !this.pendingImages.has(skinId)) {
            this.loadSingle(skinId, count);
          }
        }, 600 * count);
      } else {
        this.failedUntil.set(skinId, Date.now() + FAILED_RETRY_COOLDOWN_MS);
        this.notifyListeners(skinId);
      }
      this.drainQueue();
    };
    img.src = this.getSpriteUrl(skinId, retryAttempt);
  }

  private bakeDownscaled(img: HTMLImageElement): HTMLCanvasElement | null {
    if (typeof document === 'undefined' || img.naturalWidth === 0 || img.naturalHeight === 0) {
      return null;
    }
    const c = document.createElement('canvas');
    c.width = BAKED_SPRITE_SIZE;
    c.height = BAKED_SPRITE_SIZE;
    const ctx = c.getContext('2d');
    if (!ctx) return null;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, BAKED_SPRITE_SIZE, BAKED_SPRITE_SIZE);
    return c;
  }

  private buildWhiteFlash(
    skinId: PokemonSkinId,
    source: HTMLCanvasElement | HTMLImageElement,
  ): HTMLCanvasElement | null {
    if (typeof document === 'undefined') return null;
    const c = document.createElement('canvas');
    c.width = BAKED_SPRITE_SIZE;
    c.height = BAKED_SPRITE_SIZE;
    const ctx = c.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(source, 0, 0, BAKED_SPRITE_SIZE, BAKED_SPRITE_SIZE);
    ctx.globalCompositeOperation = 'source-in';
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, BAKED_SPRITE_SIZE, BAKED_SPRITE_SIZE);
    this.flashCanvases.set(skinId, c);
    return c;
  }

  getSprite(skinId: PokemonSkinId): HTMLCanvasElement | HTMLImageElement | null {
    const spr = this.sprites.get(skinId);
    if (!spr) {
      this.ensureLoaded(skinId);
      return null;
    }
    if (spr instanceof HTMLImageElement) {
      return spr.complete && spr.naturalWidth > 0 ? spr : null;
    }
    return spr;
  }

  getWhiteFlash(skinId: PokemonSkinId): HTMLCanvasElement | null {
    const existing = this.flashCanvases.get(skinId);
    if (existing) return existing;
    const src = this.getSprite(skinId);
    if (!src) return null;
    return this.buildWhiteFlash(skinId, src);
  }

  /**
   * Shiny (variocolor) twin of a sprite: hue-rotated pixel by pixel once and cached, so it works in
   * every browser (no ctx.filter, which older Safari lacks). Outlines, whites and greys keep their
   * colour. Returns null until the base sprite has loaded (callers fall back to the normal sprite).
   */
  getShiny(skinId: PokemonSkinId): HTMLCanvasElement | null {
    if (this.shinyCanvases.has(skinId)) return this.shinyCanvases.get(skinId) ?? null;
    const src = this.getSprite(skinId);
    if (!src || typeof document === 'undefined') return null;
    const c = document.createElement('canvas');
    c.width = BAKED_SPRITE_SIZE;
    c.height = BAKED_SPRITE_SIZE;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(src, 0, 0, BAKED_SPRITE_SIZE, BAKED_SPRITE_SIZE);
    try {
      const img = ctx.getImageData(0, 0, BAKED_SPRITE_SIZE, BAKED_SPRITE_SIZE);
      recolorShiny(img.data, shinyHueShift(skinId));
      ctx.putImageData(img, 0, 0);
    } catch {
      // Tainted canvas or no pixel access: keep the normal look rather than breaking the draw
      this.shinyCanvases.set(skinId, null);
      return null;
    }
    this.shinyCanvases.set(skinId, c);
    return c;
  }

  hasFailed(skinId: PokemonSkinId): boolean {
    const until = this.failedUntil.get(skinId);
    return until !== undefined && Date.now() < until;
  }

  getLoadProgress(): { loaded: number; total: number; ratio: number } {
    const loaded = this.sprites.size;
    const pending = this.pendingImages.size + this.queue.length;
    const total = Math.max(1, loaded + pending);
    return { loaded, total, ratio: Math.min(1, loaded / total) };
  }

  subscribe(listener: LoadListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notifyListeners(skinId?: PokemonSkinId): void {
    for (const cb of this.listeners) cb(skinId);
  }
}

/** Stable per-creature hue rotation (degrees) so each shiny always looks the same. */
export function shinyHueShift(skinId: string): number {
  let h = 0;
  for (let i = 0; i < skinId.length; i++) h = (h * 31 + skinId.charCodeAt(i)) >>> 0;
  return 110 + (h % 140); // 110°..249°: far enough from the original to read as "another colour"
}

/** In-place hue rotation of RGBA pixels, skipping transparent, near-black and unsaturated ones. */
export function recolorShiny(data: Uint8ClampedArray, hueShiftDeg: number): void {
  const shift = hueShiftDeg / 360;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 8) continue;
    const r = data[i] / 255;
    const g = data[i + 1] / 255;
    const b = data[i + 2] / 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const l = (max + min) / 2;
    const d = max - min;
    if (d < 0.08 || max < 0.16) continue; // outline ink, whites and greys stay as they are
    const sat = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    let hue: number;
    if (max === r) hue = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) hue = (b - r) / d + 2;
    else hue = (r - g) / d + 4;
    hue = (hue / 6 + shift) % 1;
    const s2 = Math.min(1, sat * 1.08);
    const q = l < 0.5 ? l * (1 + s2) : l + s2 - l * s2;
    const p = 2 * l - q;
    data[i] = Math.round(hueToRgb(p, q, hue + 1 / 3) * 255);
    data[i + 1] = Math.round(hueToRgb(p, q, hue) * 255);
    data[i + 2] = Math.round(hueToRgb(p, q, hue - 1 / 3) * 255);
  }
}

function hueToRgb(p: number, q: number, t: number): number {
  let x = t;
  if (x < 0) x += 1;
  if (x > 1) x -= 1;
  if (x < 1 / 6) return p + (q - p) * 6 * x;
  if (x < 1 / 2) return q;
  if (x < 2 / 3) return p + (q - p) * (2 / 3 - x) * 6;
  return p;
}

export const spriteLoader = new SpriteLoaderImpl();
