import { describe, expect, it } from 'vitest';
import { resolveSpeechBubbleOverlaps } from '../../src/renderer/CanvasRenderer';

const overlaps = (a: { x: number; y: number; w: number; h: number }, b: typeof a) =>
  Math.abs(a.x - b.x) < (a.w + b.w) / 2 && Math.abs(a.y - b.y) < (a.h + b.h) / 2;

describe('resolveSpeechBubbleOverlaps', () => {
  it('separa bocadillos que se tapan', () => {
    const rects = [
      { x: 400, y: 300, w: 200, h: 50 },
      { x: 450, y: 290, w: 200, h: 50 },
      { x: 420, y: 310, w: 200, h: 50 },
    ];
    resolveSpeechBubbleOverlaps(rects, 720);
    for (let i = 0; i < rects.length; i++)
      for (let j = i + 1; j < rects.length; j++) expect(overlaps(rects[i], rects[j])).toBe(false);
    expect(rects[0].y).toBe(300);
  });

  it('no mueve bocadillos que no se tocan', () => {
    const rects = [
      { x: 100, y: 300, w: 150, h: 50 },
      { x: 600, y: 300, w: 150, h: 50 },
    ];
    resolveSpeechBubbleOverlaps(rects, 720);
    expect(rects[1].y).toBe(300);
  });

  it('si no cabe arriba, lo pone debajo', () => {
    const rects = [
      { x: 400, y: 90, w: 200, h: 60 },
      { x: 410, y: 95, w: 200, h: 60 },
    ];
    resolveSpeechBubbleOverlaps(rects, 720);
    expect(rects[1].y).toBeGreaterThan(rects[0].y);
    expect(overlaps(rects[0], rects[1])).toBe(false);
  });
});
