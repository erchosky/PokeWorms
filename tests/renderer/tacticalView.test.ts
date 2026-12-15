import { describe, expect, it } from 'vitest';
import { Camera } from '../../src/engine/Camera';
import { FIXED_DT, WORLD_HEIGHT, WORLD_WIDTH } from '../../src/engine/types';
import { placeMapLabels } from '../../src/renderer/canvas/tacticalLayout';

describe('tactical map', () => {
  it('restores manual zoom in the new viewport after rotating the display in overview', () => {
    const cam = new Camera();
    cam.adjustZoom(.2);
    const original = cam.targetZoom;
    cam.toggleOverview();
    cam.setViewport(740, 360);
    cam.toggleOverview();
    expect(cam.targetZoom).toBeCloseTo(original * cam.viewScale);
  });

  it('keeps the whole world centred despite a moving target and exits at the minimap selection', () => {
    const cam = new Camera();
    cam.setViewport(1280, 720);
    cam.toggleOverview();
    for (let i = 0; i < 200; i++) {
      cam.follow(2100, 300, true);
      cam.update(FIXED_DT);
    }
    expect(cam.x).toBeCloseTo(WORLD_WIDTH / 2);
    expect(cam.y).toBeCloseTo(WORLD_HEIGHT / 2);
    cam.jumpToWorldPoint(1580, 700);
    for (let i = 0; i < 200; i++) cam.update(FIXED_DT);
    expect(cam.overview).toBe(false);
    expect(cam.x).toBeCloseTo(1580);
    expect(cam.y).toBeCloseTo(700);
  });

  it.each([
    [740, 360, 89, 34, [259, 399, 419, 440]],
    [1280, 720, 106, 40, [443, 691, 727, 764]],
    [667, 375, 89, 34, [5, 12, 19, 26, 626, 651]],
    [740, 360, 89, 34, Array<number>(12).fill(380)],
  ] as const)('separates grouped labels at %d × %d without moving their pins', (vw, vh, width, height, xs) => {
    const pins = xs.map(x => ({ x, y: vh * .56, left: 0, top: 0 }));
    placeMapLabels(pins, width, height, vw, 90, vh - 65);
    expect(pins.map(p => p.x)).toEqual(xs);
    for (const a of pins) {
      expect(a.left).toBeGreaterThanOrEqual(0);
      expect(a.top).toBeGreaterThanOrEqual(90);
      expect(a.left + width).toBeLessThanOrEqual(vw);
      expect(a.top + height).toBeLessThanOrEqual(vh - 65);
      for (const b of pins) {
        if (a !== b) expect(Math.abs(a.left - b.left) >= width || Math.abs(a.top - b.top) >= height).toBe(true);
      }
    }
  });
});
