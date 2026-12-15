import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GameEngine } from '../../src/engine/GameEngine';
import type { CanvasRenderer } from '../../src/renderer/CanvasRenderer';
import { drawOffscreenWormArrows } from '../../src/renderer/canvas/overlays';
import { assetLoader } from '../../src/renderer/AssetLoader';
import { ParticleSystem } from '../../src/renderer/ParticleSystem';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('particle drawing', () => {
  it.each([false, true])('draws a fallback splash while its own sprite loads (lava %s)', lava => {
    const particles = new ParticleSystem();
    const sprite = {} as HTMLImageElement;
    const target = lava ? 'splash_lava' : 'splash_water';
    let ready = false;
    const fx = vi.spyOn(assetLoader, 'getFx').mockImplementation(id => id === target && !ready ? null : sprite);
    const ctx = {
      save() {}, restore() {}, beginPath() {}, arc() {}, fill: vi.fn(), drawImage: vi.fn(),
    };
    particles.spawnSplash(350, 240, lava);
    const draw = () => particles.renderParticles(ctx as unknown as CanvasRenderingContext2D);
    draw();
    expect(ctx.fill).toHaveBeenCalledTimes(16);
    expect(ctx.drawImage).not.toHaveBeenCalled();
    ready = true;
    draw();
    expect(ctx.drawImage).toHaveBeenCalledTimes(16);
    expect(fx.mock.calls).toEqual([[target], [target]]);
  });

  it('only looks up visible sprites and keeps the painting order when panning back', () => {
    const particles = new ParticleSystem();
    const smoke = {} as HTMLImageElement;
    const fx = vi.spyOn(assetLoader, 'getFx').mockReturnValue(smoke);
    const order: string[] = [];
    const ctx = {
      save() {}, restore() {}, beginPath() {}, arc() {},
      fill() { order.push('dot'); }, drawImage() { order.push('smoke'); },
    } as unknown as CanvasRenderingContext2D;
    particles.spawnTrail(40, 100, '#fff', 3);
    particles.spawnTrail(300, 100, '#fff', 7);
    particles.spawnTrail(60, 100, '#fff', 3);
    particles.renderParticles(ctx, 0, 100);
    expect(fx).not.toHaveBeenCalled();
    expect(order).toEqual(['dot', 'dot']);
    order.length = 0;
    particles.renderParticles(ctx, 0, 300);
    expect(fx.mock.calls).toEqual([['smoke_puff']]);
    expect(order).toEqual(['dot', 'smoke', 'dot']);
  });

  it('lifts later hits over earlier rows without sorting the draw order', () => {
    const particles = new ParticleSystem();
    const rows: [string, number][] = [];
    const ctx = {
      canvas: { width: 740, height: 360 }, save() {}, restore() {},
      getTransform: () => ({ a: 1, d: 1, e: 0, f: 0 }),
      fillText(text: string, _x: number, y: number) { rows.push([text, y]); },
    } as unknown as CanvasRenderingContext2D;
    // The third hit clears the first row initially, then runs into it after moving up.
    particles.spawnFloatingText(240, 150, 'first', '#fff');
    particles.spawnFloatingText(240, 174, 'second', '#fff');
    particles.spawnFloatingText(240, 176, 'third', '#fff');
    particles.spawnFloatingText(500, 176, 'other', '#fff');
    particles.renderFloatingTexts(ctx);
    const centers = rows.filter((_, i) => i % 2);
    expect(centers.map(([label]) => label)).toEqual(['first', 'second', 'third', 'other']);
    expect(centers[0][1]).toBe(150);
    expect(centers[1][1]).toBe(174);
    expect(centers[2][1]).toBeLessThan(128);
    expect(centers[3][1]).toBe(176);
  });

  it('keeps a stack near the top edge on screen instead of cutting it off', () => {
    const particles = new ParticleSystem();
    const rows: [string, number][] = [];
    const ctx = {
      canvas: { width: 740, height: 360 }, save() {}, restore() {},
      getTransform: () => ({ a: 1, d: 1, e: 0, f: 0 }),
      fillText(text: string, _x: number, y: number) { rows.push([text, y]); },
    } as unknown as CanvasRenderingContext2D;
    particles.spawnFloatingText(240, 30, 'first', '#fff');
    particles.spawnFloatingText(240, 32, 'second', '#fff');
    particles.spawnFloatingText(240, 34, 'third', '#fff');
    // A target above the view keeps its label hidden.
    particles.spawnFloatingText(400, -40, 'above', '#fff');
    particles.renderFloatingTexts(ctx);
    const centers = rows.filter((_, i) => i % 2);
    expect(centers.map(([label]) => label)).toEqual(['first', 'second', 'third']);
    const ys = centers.map(([, y]) => y);
    for (const y of ys) expect(y).toBeGreaterThan(8);
    expect(new Set(ys).size).toBe(3);
  });

  it('ignores hidden labels when stacking damage at the camera edge', () => {
    const particles = new ParticleSystem();
    const rows: number[] = [];
    let left = 0;
    const ctx = {
      canvas: { width: 740, height: 360 }, save() {}, restore() {},
      getTransform: () => ({ a: 2, d: 2, e: -2 * left, f: 0 }),
      fillText(_text: string, _x: number, y: number) { rows.push(y); },
    } as unknown as CanvasRenderingContext2D;
    particles.spawnFloatingText(199, 110, '-7', '#fff');
    particles.spawnFloatingText(201, 110, '-21', '#fff');
    // Pan back and forth. A label that just left the frame cannot retain a stale row.
    for (const x of [180, 200, 180]) {
      left = x;
      rows.length = 0;
      particles.renderFloatingTexts(ctx);
      const centers = rows.filter((_, i) => i % 2);
      if (x === 200) expect(centers).toEqual([110]);
      else {
        expect(centers).toHaveLength(2);
        expect(centers[0]).toBe(110);
        expect(centers[1]).toBeLessThan(90);
      }
    }
  });
});

describe('floating text around name plates', () => {
  it.each([360, 720])('keeps damage and modifiers clear of adjacent health bars at height %i', height => {
    const particles = new ParticleSystem();
    const rows: [number, number][] = [];
    const ctx = {
      canvas: { width: 740, height }, save() {}, restore() {},
      getTransform: () => ({ a: 1, d: 1, e: 0, f: 0 }),
      fillText(_text: string, x: number, y: number) { rows.push([x, y]); },
    } as unknown as CanvasRenderingContext2D;
    particles.spawnFloatingText(430, 250, '-53', '#fff');
    particles.spawnFloatingText(430, 272, '×1.75 Tipo · +15% Perfecto', '#fff', .66);
    const reserve = particles.beginTextLayout()!;
    reserve(400, 165, 460, 280);
    reserve(345, 160, 395, 280);
    particles.renderFloatingTexts(ctx);
    const centers = rows.filter((_, i) => i % 2);
    expect(centers).toHaveLength(2);
    // Wide dialogue boxes can clip a damage number even with a distant centre.
    const [cx, cy] = centers[0];
    expect(particles.overlapsLabel(cx - 90, cy, 104, 22)).toBe(true);
    expect(particles.overlapsLabel(cx - 90, cy - 120, 104, 22)).toBe(false);
    for (const [x, y] of centers) {
      if (height === 360) expect(x).toBeLessThan(345);
      else expect(y).toBeLessThan(160);
    }
    particles.clear();
    expect(particles.beginTextLayout()).toBeUndefined();
  });
});

describe('landscape camera edges', () => {
  it('moves distance markers clear of HP plates and reuses freed rows after a pan', () => {
    const particles = new ParticleSystem();
    const reserve = particles.beginTextLayout(true)!;
    reserve(650, 100, 740, 152);
    const positions: number[][] = [];
    const ctx = {
      save() {}, restore() {}, rotate() {}, fill() {}, stroke() {}, beginPath() {}, arc() {},
      moveTo() {}, lineTo() {}, closePath() {}, fillText() {},
      translate(x: number, y: number) { positions.push([x, y]); },
    } as unknown as CanvasRenderingContext2D;
    const renderer = { particles, teamColorMap: new Map() } as CanvasRenderer;
    const engine = {
      camera: { x: 370, y: 180, zoom: 1, shakeOffsetX: 0, shakeOffsetY: 0 },
      worms: Array.from({ length: 5 }, (_, i) => ({ alive: true, hp: 100, x: 820 + i * 20, y: 130 })),
    } as unknown as GameEngine;
    const draw = () => drawOffscreenWormArrows(renderer, ctx, engine, 740, 360, engine.camera);
    draw();
    expect(new Set(positions.map(p => p.join(','))).size).toBe(5);
    for (const [x, y] of positions) expect(particles.overlapsLabel(x, y, 18)).toBe(false);
    particles.beginTextLayout(true);
    positions.length = 0;
    draw();
    expect(positions[0]).toEqual([710, 128]);
  });
});
