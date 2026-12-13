import type { PokemonSkinId } from '../data/pokemonSkins';
import { shareSpritePixels } from './characterRig';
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

  /**
   * The HD sprite for a body seen up close (384 px) or near (192 px). `usable` says whether a
   * baked sprite can be drawn right now (its GPU maps may still be baking); until then the other
   * HD size, or undefined (the regular sprite), stands in so the character never pops back.
   */
  get(id: PokemonSkinId, shiny: boolean, closeUp: boolean,
    usable: (sprite: HTMLCanvasElement) => boolean = () => true) {
    const want = closeUp ? 384 : 192;
    const pick = (size: number) => {
      const sprite = this.ready.get(id + (shiny ? '*' : '') + size);
      return sprite && usable(sprite) ? sprite : undefined;
    };
    if (!this.ready.has(id + (shiny ? '*' : '') + want)) this.bake(id, shiny, want);
    return pick(want) ?? pick(closeUp ? 192 : 384);
  }

  private bake(id: PokemonSkinId, shiny: boolean, size: number) {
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
    const pixels = g.getImageData(0, 0, size, size);
    if (shiny) {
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
    // The rig and the GPU maps reuse these pixels instead of reading the copy back.
    shareSpritePixels(sprite, pixels.data);
    this.ready.set(id + (shiny ? '*' : '') + size, sprite);
  }

  /** Baked sprites, so their GPU maps can be dropped with them. */
  sprites() { return [...this.ready.values()]; }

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
