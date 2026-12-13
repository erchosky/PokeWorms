import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GameEngine } from '../../src/engine/GameEngine';
import { TERRAIN_EARTH, TerrainMask } from '../../src/engine/TerrainMask';
import { assetLoader } from '../../src/renderer/AssetLoader';
import { drawTargetOverlay } from '../../src/renderer/canvas/overlays';
import { ParticleSystem } from '../../src/renderer/ParticleSystem';
import { TerrainVisuals } from '../../src/renderer/TerrainVisuals';

vi.mock('../../src/renderer/canvas/surfaceDetails', () => ({ stampSurface: vi.fn() }));

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('match rendering', () => {
  it('keeps the same earth folds after a local repaint and clears the old skyline on restart', () => {
    const mask = new TerrainMask(93, 117);
    const pixels = new Uint8ClampedArray(mask.data.length * 4);
    const ctx = {
      createImageData: (width: number, height: number) => ({ data: pixels, width, height }),
      putImageData() {}, setTransform() {}, drawImage() {}, save() {}, restore() {}, beginPath() {}, rect() {}, clip() {},
    };
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => ctx }) });
    const data = Uint8ClampedArray.from({ length: 16 * 16 * 4 }, (_, n) => n % 256);
    vi.spyOn(assetLoader, 'getBiomeTextures').mockReturnValue({
      soil: { width: 16, height: 16, data }, rock: null, hard: null, soft: null, crust: null,
    });
    vi.spyOn(assetLoader, 'getFossil').mockReturnValue({ naturalWidth: 40 } as HTMLImageElement);
    const view = new TerrainVisuals(mask.width, mask.height);
    const paint = () => view.rebuildFromMask(mask, 'kanto_meadow', 42);
    // The first occupied row starts inside a 32-bit word.
    mask.data.fill(TERRAIN_EARTH, mask.width * 11);
    paint();
    expect(pixels[mask.width * 11 * 4 + 3]).toBe(255);
    const before = pixels.slice();
    pixels.fill(0, (mask.width * 84 + 32) * 4, (mask.width * 84 + 50) * 4);
    view.syncRegionFromMask(mask, { minX: 32, minY: 84, maxX: 50, maxY: 84 });
    expect(pixels).toEqual(before);
    mask.clear();
    mask.data[mask.data.length - 1] = TERRAIN_EARTH;
    paint();
    expect(pixels.at(-1)).toBe(255);
    expect(pixels.slice(0, -4).some((value, i) => i % 4 === 3 && value > 0)).toBe(false);
    mask.clear();
    paint();
    expect(pixels.some(Boolean)).toBe(false);
  });

  it.each([375, 768])('separates simultaneous damage, affinity, passive and status at height %i', height => {
    const particles = new ParticleSystem();
    const fillText = vi.fn();
    const ctx = {
      canvas: { width: 812, height }, save() {}, restore() {}, fillText,
      getTransform: () => ({ a: 1, d: 1, e: 0, f: 0 }),
    } as unknown as CanvasRenderingContext2D;
    ['-51', '¡SÚPER EFICAZ!', 'Espesura', '¡QUEMADO!'].forEach((text, i) => {
      particles.spawnFloatingText(790, height / 2 - [24, 44, 60, 54][i], text, '#fff');
    });
    particles.renderFloatingTexts(ctx);
    const rows = fillText.mock.calls.filter((_, i) => i % 2);
    expect(rows).toHaveLength(4);
    for (const [, x, y] of rows) {
      expect(x).toBeLessThan(790);
      expect(y).toBeGreaterThan(0);
    }
    for (let i = 1; i < rows.length; i++) expect(rows[i - 1][2] - rows[i][2]).toBeGreaterThan(19);
  });

  it('rechecks a stationary teleport cursor at the water limit and the full worm clearance', () => {
    const terrain = new TerrainMask(160, 160);
    const engine = { terrain, worms: [], waterLevel: 122 } as unknown as GameEngine;
    const ctx = {
      save() {}, restore() {}, translate() {}, beginPath() {}, arc() {}, fill() {}, stroke() {},
    } as unknown as CanvasRenderingContext2D;
    vi.spyOn(assetLoader, 'getUiSprite').mockReturnValue(null);
    const preview = () => {
      drawTargetOverlay(ctx, 'teleport', 80, 100, engine, 1);
      return ctx.strokeStyle;
    };
    expect(preview()).toBe('#4ADE80');
    terrain.data[115 * terrain.width + 91] = TERRAIN_EARTH;
    expect(preview()).toBe('#EF4444');
    terrain.clear();
    expect(preview()).toBe('#4ADE80');
  });
});
