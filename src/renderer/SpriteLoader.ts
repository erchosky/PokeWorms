import { PokemonSkinId } from '../data/pokemonSkins';

type LoadListener = () => void;

const BAKED_SPRITE_SIZE = 96;

/**
 * On-demand lazy sprite loader:
 * - Only downloads & bakes sprites that are actually requested (instead of 40 PNGs / 80 canvases at boot!).
 * - Builds white hit-flash canvases lazily on first damage hit.
 */
class SpriteLoaderImpl {
  private sprites = new Map<PokemonSkinId, HTMLCanvasElement | HTMLImageElement>();
  private flashCanvases = new Map<PokemonSkinId, HTMLCanvasElement>();
  private loading = new Set<PokemonSkinId>();
  private failed = new Set<PokemonSkinId>();
  private retries = new Map<PokemonSkinId, number>();
  private listeners = new Set<LoadListener>();

  private getSpriteUrl(skinId: PokemonSkinId): string {
    const base = import.meta.env.BASE_URL || './';
    const normalized = base.endsWith('/') ? base : `${base}/`;
    return `${normalized}sprites/worms/${skinId}.png`;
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
      this.loading.has(skinId) ||
      this.failed.has(skinId)
    ) {
      return;
    }
    this.loading.add(skinId);
    this.loadSingle(skinId);
  }

  private loadSingle(skinId: PokemonSkinId): void {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      this.loading.delete(skinId);
      this.failed.delete(skinId);
      const baked = this.bakeDownscaled(img);
      this.sprites.set(skinId, baked ?? img);
      this.notifyListeners();
    };
    img.onerror = () => {
      const count = (this.retries.get(skinId) ?? 0) + 1;
      this.retries.set(skinId, count);
      if (count <= 2 && typeof window !== 'undefined') {
        window.setTimeout(() => this.loadSingle(skinId), 800 * count);
      } else {
        this.loading.delete(skinId);
        this.failed.add(skinId);
        this.notifyListeners();
      }
    };
    img.src = this.getSpriteUrl(skinId);
  }

  private bakeDownscaled(img: HTMLImageElement): HTMLCanvasElement | null {
    if (typeof document === 'undefined') return null;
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

  hasFailed(skinId: PokemonSkinId): boolean {
    return this.failed.has(skinId);
  }

  subscribe(listener: LoadListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notifyListeners(): void {
    for (const cb of this.listeners) cb();
  }
}

export const spriteLoader = new SpriteLoaderImpl();
