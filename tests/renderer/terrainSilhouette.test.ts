import { describe, expect, it } from 'vitest';
import { TERRAIN_AIR, TERRAIN_EARTH } from '../../src/engine/TerrainMask';
import { antialiasSilhouette } from '../../src/renderer/TerrainVisuals';

/** Paints solid pixels opaque, runs the pass and returns the alpha channel. */
function alphaAfter(rows: string[]) {
  const h = rows.length, w = rows[0].length;
  const data = new Uint8Array(w * h);
  const px = new Uint8ClampedArray(w * h * 4);
  rows.forEach((row, y) => [...row].forEach((c, x) => {
    data[y * w + x] = c === '#' ? TERRAIN_EARTH : TERRAIN_AIR;
    if (c === '#') px[(y * w + x) * 4 + 3] = 255;
  }));
  const before = data.slice();
  antialiasSilhouette(data, px, w, h, 0, 0, w - 1, h - 1);
  expect(data).toEqual(before);
  return (x: number, y: number) => px[(y * w + x) * 4 + 3];
}

describe('terrain silhouette antialiasing', () => {
  it('leaves straight edges exactly as painted', () => {
    const a = alphaAfter(['......', '......', '######', '######', '######']);
    for (let x = 1; x < 5; x++) {
      expect(a(x, 1)).toBe(0);
      expect(a(x, 2)).toBe(255);
    }
  });

  it('fills the inner corner of a step and rounds the outer one, without touching the mask', () => {
    const a = alphaAfter([
      '........',
      '........',
      '....####',
      '########',
      '########',
    ]);
    // Inner corner (air left of the step riser, above the lower floor) takes part of the ink
    expect(a(3, 2)).toBeGreaterThan(60);
    expect(a(3, 2)).toBeLessThan(200);
    // Outer corner of the step loses part of its ink, but stays mostly solid
    expect(a(4, 2)).toBeLessThan(255);
    expect(a(4, 2)).toBeGreaterThanOrEqual(127);
    // Far from the step the edges are unchanged
    expect(a(1, 2)).toBe(0);
    expect(a(6, 1)).toBe(0);
  });

  it('only rewrites the requested region', () => {
    const rows = ['........', '........', '....####', '########', '########'];
    const h = rows.length, w = rows[0].length;
    const data = new Uint8Array(w * h);
    rows.forEach((row, y) => [...row].forEach((c, x) => { data[y * w + x] = c === '#' ? TERRAIN_EARTH : TERRAIN_AIR; }));
    const px = new Uint8ClampedArray(w * h * 4);
    antialiasSilhouette(data, px, w, h, 5, 0, 7, 4);
    expect(px[(2 * w + 3) * 4 + 3]).toBe(0);
  });
});
