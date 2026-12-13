import type { PokemonSkinId } from '../data/pokemonSkins';
import { recolorShiny, shinyHueShift, spriteLoader } from './SpriteLoader';
import { finishSprite } from './spriteFinish';

// Match-local. Reuse the browser's WebP cache and stagger the readbacks across frames.
export class HdSprites {
  private originals = new Map<PokemonSkinId, HTMLImageElement>();
  private ready = new Map<string, HTMLCanvasElement>();
  private baked = false;

  beginFrame() { this.baked = false; }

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
    }
    if (this.baked || !original.complete || !original.naturalWidth) return;
    this.baked = true;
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

  clear() {
    this.originals.clear();
    this.ready.clear();
  }
}
