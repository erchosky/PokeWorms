import { WORLD_WIDTH } from '../../engine/types';

/** World pixels around every falling-chunk sprite, room for its ink outline. */
export const CHUNK_SPRITE_PAD = 2;
/** Outline width in world pixels, close to the terrain's own ink. */
const OUTLINE = 1.4;
const INK = '#141416';
const RING: readonly (readonly [number, number])[] = [
  [1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7],
];

export interface SlabShape {
  minX: number;
  minY: number;
  width: number;
  height: number;
  /** One material byte per world pixel of the bounding box, 0 for air. */
  pixels: Uint8Array;
}

let mask: HTMLCanvasElement | null = null;
let ink: HTMLCanvasElement | null = null;

/** The slab's silhouette at 1x: white where solid, and the same in ink. */
function silhouettes(slab: SlabShape) {
  mask ??= document.createElement('canvas');
  ink ??= document.createElement('canvas');
  const { width, height, pixels } = slab;
  for (const c of [mask, ink]) {
    c.width = width;
    c.height = height;
  }
  const m = mask.getContext('2d');
  const i = ink.getContext('2d');
  if (!m || !i) return null;
  const img = m.createImageData(width, height);
  const out = img.data;
  for (let p = 0; p < pixels.length; p++) {
    if (pixels[p] === 0) continue;
    const o = p << 2;
    out[o] = out[o + 1] = out[o + 2] = out[o + 3] = 255;
  }
  m.putImageData(img, 0, 0);
  i.drawImage(mask, 0, 0);
  i.globalCompositeOperation = 'source-in';
  i.fillStyle = INK;
  i.fillRect(0, 0, width, height);
  i.globalCompositeOperation = 'source-over';
  return { mask, ink };
}

/**
 * Lifts a slab out of `picture`, the terrain exactly as it was last drawn (relief, 2x detail,
 * crust, scorch), into `sprite`. Painting the slab again from its materials gave a blurry 1x
 * block with a different crust and stair-stepped edges next to the 2x ground it came from.
 * Must run before the hole is repainted. The cut edges get an ink outline like crater walls.
 * The sprite covers the slab's box plus CHUNK_SPRITE_PAD world pixels on each side.
 */
export function liftSlabSprite(picture: HTMLCanvasElement, slab: SlabShape, sprite: HTMLCanvasElement): boolean {
  const { minX, minY, width, height } = slab;
  if (width <= 0 || height <= 0 || slab.pixels.length !== width * height || !picture.width) return false;
  const k = picture.width / WORLD_WIDTH;
  const shapes = silhouettes(slab);
  if (!shapes) return false;
  const pad = CHUNK_SPRITE_PAD * k;
  const w = width * k;
  const h = height * k;
  sprite.width = Math.ceil(w + pad * 2);
  sprite.height = Math.ceil(h + pad * 2);
  const g = sprite.getContext('2d');
  if (!g) return false;
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'medium';
  g.drawImage(picture, minX * k, minY * k, w, h, pad, pad, w, h);
  // The 1x silhouette, enlarged with smoothing, softens the pixel steps of the cut.
  g.globalCompositeOperation = 'destination-in';
  g.drawImage(shapes.mask, pad, pad, w, h);
  g.globalCompositeOperation = 'destination-over';
  const r = OUTLINE * k;
  for (const [dx, dy] of RING) g.drawImage(shapes.ink, pad + dx * r, pad + dy * r, w, h);
  g.globalCompositeOperation = 'source-over';
  return true;
}

/** Draws a chunk sprite centred on the current origin, the chunk's world box plus its pad. */
export function drawChunkSprite(ctx: CanvasRenderingContext2D, sprite: HTMLCanvasElement, width: number, height: number) {
  const pad = CHUNK_SPRITE_PAD;
  ctx.drawImage(sprite, -width * 0.5 - pad, -height * 0.5 - pad, width + pad * 2, height + pad * 2);
}
