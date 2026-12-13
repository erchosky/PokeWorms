import { expect, it } from 'vitest';
import { finishSprite } from '../../src/renderer/spriteFinish';

it('adds edge lighting while retaining the silhouette and leaving distant pixels clear', () => {
  const w = 32;
  const data = new Uint8ClampedArray(w * w * 4);
  const at = (x: number, y: number) => (y * w + x) * 4;
  for (let y = 8; y < 24; y++) {
    for (let x = 8; x < 24; x++) data.set([140, 110, 70, 255], at(x, y));
  }
  const ctx = {
    canvas: { width: w, height: w },
    getImageData: () => ({ data }),
    putImageData: () => {},
  } as unknown as CanvasRenderingContext2D;
  finishSprite(ctx, true);
  expect(data[at(16, 8)]).toBeGreaterThan(data[at(16, 16)]);
  expect(data[at(16, 16)]).toBeGreaterThan(data[at(16, 23)]);
  expect(data[at(16, 23) + 3]).toBe(255);
  expect(data[at(16, 6) + 3]).toBeGreaterThan(0);
  expect(data[at(16, 1) + 3]).toBe(0);
});

it('keeps the original sprite when the browser disallows canvas readback', () => {
  const ctx = {
    canvas: { width: 128, height: 128 },
    getImageData: () => { throw new Error('tainted canvas'); },
  } as unknown as CanvasRenderingContext2D;
  expect(() => finishSprite(ctx, false)).not.toThrow();
});

it('seals diagonal gaps with ink and keeps a translucent cool rim outside it', () => {
  const size = 128;
  const data = new Uint8ClampedArray(size * size * 4);
  const at = (x: number, y: number) => 4 * (size * y + x);
  data.set([80, 90, 100, 255], at(40, 40));
  const ctx = {
    canvas: { width: size, height: size },
    getImageData: () => ({ data }),
    putImageData: () => {},
  } as unknown as CanvasRenderingContext2D;
  finishSprite(ctx, true);
  expect(data[at(39, 39) + 3]).toBe(255);
  expect(data[at(39, 39)]).toBeLessThan(30);
  const rim = at(40, 38);
  expect(data[rim + 3]).toBeGreaterThan(0);
  expect(data[rim + 3]).toBeLessThan(150);
  expect(data[rim + 2]).toBeGreaterThan(data[rim]);
  expect(data[at(40, 37) + 3]).toBe(0);
});
