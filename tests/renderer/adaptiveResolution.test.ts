import { describe, expect, it } from 'vitest';
import { AdaptiveResolution } from '../../src/renderer/adaptiveResolution';

const FULL = 2220 * 1080;

/** Feeds half-second windows; `fpsAt` gives the frame rate for the current budget. */
function run(a: AdaptiveResolution, seconds: number, fpsAt: (pixels: number) => number, start = 0, atFloor = () => false) {
  let now = start;
  for (let i = 0; i < seconds * 2; i++) {
    now += 500;
    const pixels = Math.min(FULL, a.budget);
    a.update({ fps: fpsAt(pixels), pixels, atFloor: atFloor(), now });
  }
  return now;
}

describe('adaptive resolution', () => {
  it('keeps a lower resolution when the GPU was the bottleneck (steady 30 FPS included)', () => {
    const a = new AdaptiveResolution();
    // GPU-bound: frame rate scales with the pixel count, quantised to 30 at full size
    const end = run(a, 10, (px) => (px > FULL * 0.7 ? 30 : 60));
    expect(a.budget).toBeLessThan(FULL);
    // Still kept a while later
    run(a, 10, (px) => (px > FULL * 0.7 ? 30 : 60), end);
    expect(a.budget).toBeLessThan(FULL);
  });

  it('restores full resolution after a trial that buys nothing (30 Hz cap or busy CPU)', () => {
    const a = new AdaptiveResolution();
    const end = run(a, 8, () => 30);
    expect(a.budget).toBe(Number.POSITIVE_INFINITY);
    // ... and does not try again for a while
    let changes = 0;
    let now = end;
    for (let i = 0; i < 120; i++) {
      now += 500;
      if (a.update({ fps: 30, pixels: FULL, atFloor: false, now })) changes++;
    }
    expect(changes).toBe(0);
  });

  it('catches 40-48 FPS stutter that the old 40 FPS rule ignored', () => {
    const a = new AdaptiveResolution();
    run(a, 8, (px) => (px > FULL * 0.7 ? 45 : 60));
    expect(a.budget).toBeLessThan(FULL);
  });

  it('never goes below the floor and ignores settling periods', () => {
    const a = new AdaptiveResolution();
    run(a, 10, () => 20, 0, () => true);
    expect(a.budget).toBe(Number.POSITIVE_INFINITY);
    const b = new AdaptiveResolution();
    b.settle(0, 60_000);
    run(b, 10, () => 20);
    expect(b.budget).toBe(Number.POSITIVE_INFINITY);
  });

  it('gives the resolution back once the device keeps up again', () => {
    const a = new AdaptiveResolution();
    const now = run(a, 8, (px) => (px > FULL * 0.7 ? 30 : 60));
    expect(a.budget).toBeLessThan(FULL);
    // The scene got lighter: 60 FPS at any size. After the back-off, full resolution returns.
    run(a, 45, () => 60, now);
    expect(a.budget).toBe(Number.POSITIVE_INFINITY);
  });

  it('a resize during a trial returns to the starting picture', () => {
    const a = new AdaptiveResolution();
    run(a, 2.5, () => 30);
    expect(a.budget).toBeLessThan(FULL);
    expect(a.settle(3000, 1500)).toBe(true);
    expect(a.budget).toBe(Number.POSITIVE_INFINITY);
  });
});
