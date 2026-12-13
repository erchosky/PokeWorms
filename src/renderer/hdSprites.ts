import type { PokemonSkinId } from '../data/pokemonSkins';
import { recolorShiny, shinyHueShift, spriteLoader } from './SpriteLoader';
import { finishSprite } from './spriteFinish';

// Match-local. Reuse the browser's WebP cache and stagger the readbacks across frames.
export class HdSprites {
  private originals = new Map<PokemonSkinId, HTMLImageElement>();
  private ready = new Map<string, HTMLCanvasElement>();
  private loading = new Set<PokemonSkinId>();
  private bakeBudget = 1;
  private bakedCount = 0;

  constructor(private readonly onImageReady?: () => void) {}

  beginFrame(limit = 1) {
    this.bakeBudget = Math.max(1, limit);
    this.bakedCount = 0;
  }

  get(id: PokemonSkinId, shiny: boolean, closeUp: boolean) {
    const size = closeUp ? 384 : 192;
    const key = id + (shiny ? '*' : '') + size;
    const cached = this.ready.get(key);
    if (cached) return cached;
    let original = this.originals.get(id);
    if (!original) {
      original = spriteLoader.getOriginal(id);
      if (!original) return;
      this.originals.set(id, original);
      if (!original.complete && this.onImageReady && !this.loading.has(id)) {
        this.loading.add(id);
        original.addEventListener(
          'load',
          () => {
            this.loading.delete(id);
            this.onImageReady?.();
          },
          { once: true },
        );
      }
    }
    if (this.bakedCount >= this.bakeBudget || !original.complete || !original.naturalWidth) return;
    this.bakedCount++;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const g = canvas.getContext('2d', { willReadFrequently: true });
    if (!g) return;
    g.imageSmoothingQuality = 'high';
    g.drawImage(original, 0, 0, size, size);
    finishSprite(g, true);
    if (shiny) {
      const pixels = g.getImageData(0, 0, size, size);
      recolorShiny(pixels.data, shinyHueShift(id));
      g.putImageData(pixels, 0, 0);
    }
    // The bake reads pixels back, which keeps that canvas in CPU memory. The match draws the
    // sprite every frame, so hand it a plain (GPU-backed) copy instead of re-uploading each time.
    const sprite = document.createElement('canvas');
    sprite.width = sprite.height = size;
    const out = sprite.getContext('2d');
    if (!out) return;
    out.drawImage(canvas, 0, 0);
    canvas.width = 0;
    this.ready.set(key, sprite);
    return sprite;
  }

  clear(onDispose?: (canvas: HTMLCanvasElement) => void) {
    for (const sprite of this.ready.values()) {
      onDispose?.(sprite);
      sprite.width = 0;
      sprite.height = 0;
    }
    this.originals.clear();
    this.ready.clear();
    this.loading.clear();
  }
}
