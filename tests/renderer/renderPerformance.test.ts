import { afterEach, describe, expect, it, vi } from 'vitest';
import { adaptiveDprFloor, targetDprFor, usesCharacterLight, usesRelief, qualityProfile, wantsTerrainDetail } from '../../src/renderer/graphicsQuality';
import type { GameEngine } from '../../src/engine/GameEngine';
import { UltraScene } from '../../src/renderer/canvas/ultraScene';
import { WaterWaves } from '../../src/renderer/canvas/waterWaves';
import { Reflection } from '../../src/renderer/canvas/reflection';
import { drawWeatherOverlay } from '../../src/renderer/canvas/overlays';
import { ReliefRegions, TILE } from '../../src/renderer/gl/reliefRegions';

describe('terrain lighting updates', () => {
  it('covers four tile corners with one local patch and a full sampling margin', () => {
    const regions = new ReliefRegions(2400, 1100);
    regions.invalidate(490, 490, 44, 44);
    expect(regions.patches).toEqual([{ x: 458, y: 458, right: 566, bottom: 566 }]);
    regions.invalidate(496, 496, 54, 40);
    expect(regions.patches).toEqual([{ x: 458, y: 458, right: 582, bottom: 568 }]);
  });

  it('clips to world bounds and splits large holes without skipping a row', () => {
    const regions = new ReliefRegions(2400, 1100);
    regions.invalidate(0, 0, 0, 55);
    regions.invalidate(2300, 490, 105, 650);
    expect(regions.patches).toEqual([
      { x: 2268, y: 458, right: 2400, bottom: 970 },
      { x: 2268, y: 970, right: 2400, bottom: 1100 },
    ]);
  });

  it('bounds the number of draws, including a full repaint followed by new edits', () => {
    const regions = new ReliefRegions(2400, 1100);
    for (let i = 0; i < 32; i++) regions.invalidate(i * 70, 42, 3, 3);
    expect(regions.patches).toHaveLength(15);
    regions.invalidate(390, 600, 40, 50);
    expect(regions.patches).toHaveLength(15);
    let area = 0;
    for (const { x, y, right, bottom } of regions.patches) {
      expect(Math.max(right - x, bottom - y)).toBeLessThanOrEqual(TILE);
      area += (right - x) * (bottom - y);
    }
    expect(area).toBe(2400 * 1100);
    regions.clear();
    regions.invalidate(400, 420, 10, 10);
    expect(regions.patches).toHaveLength(1);
  });
});

describe('water reflection cache', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('keeps animating waves and refreshes immediately on edits, movement, rising water or seek', () => {
    const strip = { canvas: { width: 768, height: 80 }, clearRect: vi.fn(), drawImage: vi.fn() };
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => strip }) });
    const terrain = {} as HTMLCanvasElement;
    const transform = { a: 1, d: 1, e: 0, f: 0 };
    const screen = {
      getTransform: () => transform, drawImage: vi.fn(), save: vi.fn(), restore: vi.fn(),
      scale: vi.fn(), translate: vi.fn(),
    } as unknown as CanvasRenderingContext2D;
    const water = new Reflection();
    const draw = (t: number, version = 1, level = 980) => {
      water.capture(screen, level, 0, 1280, terrain, version, t);
      water.draw(screen, level, t);
    };
    draw(1);
    const calls = vi.mocked(screen.drawImage).mock.calls.length;
    expect(calls).toBeGreaterThan(0);
    water.draw(screen, 980, 1, 0);
    expect(screen.drawImage).toHaveBeenCalledTimes(calls);
    water.draw(screen, 980, 1, 3);
    expect(screen.drawImage).toHaveBeenCalledTimes(calls + 2);
    vi.mocked(screen.drawImage).mockClear();
    draw(1.02);
    expect(screen.drawImage).toHaveBeenCalledTimes(calls);
    expect(strip.drawImage).toHaveBeenCalledTimes(1);
    draw(1.12);
    draw(1.13, 2);
    draw(1.14, 2, 970);
    transform.f = 15;
    draw(1.15, 2, 970);
    draw(0, 2, 970);
    water.reset();
    draw(0, 2, 970);
    expect(strip.drawImage).toHaveBeenCalledTimes(7);
  });

  it('resizes the capture on quality changes and samples every Ultra frame', () => {
    const drawImage = vi.fn();
    vi.stubGlobal('document', { createElement: () => {
      const canvas = { width: 0, height: 0, getContext: () => ({ canvas, clearRect: vi.fn(), drawImage }) };
      return canvas;
    } });
    const terrain = {} as HTMLCanvasElement;
    const screen = { getTransform: () => ({ a: 1, d: 1, e: 0, f: 0 }) } as unknown as CanvasRenderingContext2D;
    const water = new Reflection();
    for (const q of [false, true, true, false, false]) water.capture(screen, 980, 0, 1000, terrain, 1, 0, q);
    expect(drawImage.mock.calls.map(args => args.slice(-2))).toEqual([
      [768, 80], [1536, 320], [1536, 320], [768, 80],
    ]);
    water.dispose();
  });
});

describe('Ultra quality', () => {
  it('supersamples without increasing the 4K budget or dropping High relief', () => {
    expect(targetDprFor('ultra', 1)).toBe(1.25);
    expect(targetDprFor('ultra', 2)).toBe(2);
    expect(targetDprFor('high', 1)).toBe(1);
    expect(qualityProfile('ultra').maxPixels).toBe(3840 * 2160);
    // FPS back-off: Ultra sheds supersampling but never goes below native pixels
    expect(adaptiveDprFloor('ultra', targetDprFor('ultra', 1), 1)).toBe(1);
    expect(adaptiveDprFloor('ultra', targetDprFor('ultra', 2), 2)).toBe(1.5);
    expect(adaptiveDprFloor('high', targetDprFor('high', 1), 1)).toBe(0.75);
    expect(adaptiveDprFloor('low', targetDprFor('low', 1), 1)).toBe(0.75);
    expect(usesRelief('high') && usesRelief('ultra')).toBe(true);
    expect(usesRelief('medium') || usesRelief('low')).toBe(false);
    // Medium lights characters on the GPU too; Low keeps unlit CPU sprites
    expect(usesCharacterLight('medium') && usesCharacterLight('high') && usesCharacterLight('ultra')).toBe(true);
    expect(usesCharacterLight('low')).toBe(false);
  });

  it('moves splash fronts outwards, caps displacement and retires old splashes', () => {
    const waves = new WaterWaves();
    const calm = new WaterWaves();
    expect(waves.crestMargin).toBe(11);
    waves.add(0, 1);
    expect(waves.crestMargin).toBe(28);
    expect(waves.height(0, 0)).toBe(-11);
    waves.advance(.5);
    expect(waves.height(0, .5)).toBe(calm.height(0, .5));
    expect(waves.height(77, .5)).toBeLessThan(calm.height(77, .5));
    for (let i = 0; i < 10; i++) waves.add(300, 10);
    expect(waves.height(300, .5)).toBe(-18);
    expect(waves.height(77, .5)).toBe(calm.height(77, .5));
    waves.advance(2);
    expect(waves.crestMargin).toBe(11);
    expect(waves.height(608, 2.5)).toBe(calm.height(608, 2.5));
  });
});

describe('Low preset resolution', () => {
  it('stays below 1x on old 1x screens but keeps phones at 1x CSS resolution', () => {
    expect(targetDprFor('low', 1)).toBe(0.8);
    expect(targetDprFor('low', 2.75)).toBe(1);
    expect(targetDprFor('low', 3)).toBe(1);
    // The FPS back-off can still go a step lower on a weak phone
    expect(adaptiveDprFloor('low', targetDprFor('low', 3), 3)).toBe(0.75);
    // Medium and High are unchanged
    expect(targetDprFor('medium', 3)).toBe(1.5);
    expect(targetDprFor('high', 3)).toBe(3);
  });
});

describe('ULTRA mineral geometry', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('reuses paths across camera moves and rebuilds on terrain edits and rising water', () => {
    const trace = vi.fn();
    vi.stubGlobal('Path2D', class {
      moveTo = trace;
      lineTo() {}
      closePath() {}
    });
    vi.stubGlobal('document', { createElement: () => {
      const canvas = { width: 0, height: 0, getContext: () => ({
        canvas, drawImage() {}, clearRect() {}, fillRect() {},
      }) };
      return canvas;
    } });
    const scene = new UltraScene();
    const engine = {
      terrain: { width: 32, height: 160, findSurfaceY: () => 55, get: () => 0, isSolid: () => true },
      config: { biome: 'cerulean_caverns' }, waterLevel: 110,
    } as unknown as GameEngine;
    const ctx = { save() {}, restore() {}, drawImage() {}, fill: vi.fn() };
    const paint = (x: number, version: number) => scene.shore(
      ctx as unknown as CanvasRenderingContext2D, engine, {} as HTMLCanvasElement, version, x, 0, 25, 150,
    );
    paint(0, 1);
    paint(7, 1);
    expect(trace).toHaveBeenCalledTimes(6);
    expect(ctx.fill.mock.calls[0][0]).toBe(ctx.fill.mock.calls[2][0]);
    paint(7, 2);
    expect(trace).toHaveBeenCalledTimes(12);
    engine.waterLevel = 42;
    paint(0, 2);
    expect(ctx.fill.mock.calls[6][0]).not.toBe(ctx.fill.mock.calls[4][0]);
    expect(trace).toHaveBeenCalledTimes(12);
    scene.dispose();
  });
});

describe('double-resolution terrain', () => {
  it('bakes at 2x only where the screen enlarges the map, without flapping', () => {
    expect(wantsTerrainDetail(1.35, false, 8)).toBe(true); // 2K monitor
    expect(wantsTerrainDetail(2.1, false, undefined)).toBe(true); // Safari hides its memory
    expect(wantsTerrainDetail(1, false, 8)).toBe(false); // 720p: one to one
    expect(wantsTerrainDetail(1, true, 8)).toBe(true); // the FPS back-off keeps the baked map
    expect(wantsTerrainDetail(.9, true, 8)).toBe(false);
    expect(wantsTerrainDetail(2.1, true, 4)).toBe(false); // 42 MB canvas
  });

  it('splits the map in smaller tiles at 2x and reports a complete repaint', () => {
    const regions = new ReliefRegions(2400, 1100, TILE / 2);
    expect(regions.complete).toBe(false);
    regions.invalidate(500, 500, 300, 40);
    for (const { x, right, y, bottom } of regions.patches) expect(Math.max(right - x, bottom - y)).toBeLessThanOrEqual(TILE / 2);
    regions.invalidate();
    expect(regions.complete).toBe(true);
    expect(regions.patches).toHaveLength(50);
    regions.clear();
    expect(regions.complete).toBe(false);
  });

  it('draws fog, dust and sun glow without bicubic smoothing and restores the context', () => {
    const image = { width: 64, height: 64 };
    vi.stubGlobal('document', { createElement: () => ({ ...image, getContext: () => ({
      createRadialGradient: () => ({ addColorStop() {} }), createLinearGradient: () => ({ addColorStop() {} }),
      fillRect() {}, translate() {}, scale() {}, save() {}, restore() {},
    }) }) });
    for (const weather of ['fog', 'sandstorm', 'sun'] as const) {
      const used: string[] = [];
      const ctx = { imageSmoothingQuality: 'high', save: vi.fn(), restore: vi.fn(), beginPath() {}, rect() {}, fill() {},
        drawImage() { used.push(this.imageSmoothingQuality); } };
      drawWeatherOverlay(ctx as unknown as CanvasRenderingContext2D, weather, 10, 1280, 720, 1);
      expect(used.length).toBeGreaterThan(0);
      expect(new Set(used)).toEqual(new Set(['low']));
      expect(ctx.restore).toHaveBeenCalledTimes(1);
    }
    vi.unstubAllGlobals();
  });
});
