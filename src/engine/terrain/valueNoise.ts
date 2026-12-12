import { PRNG } from '../PRNG';

/**
 * Fast deterministic 1D/2D Value Noise + fractal Brownian Motion (fBm)
 * producing varied, organic cliff silhouettes, caves, and floating islands
 * instead of repetitive sine waves.
 */
export class ValueNoise {
  private readonly perm = new Uint8Array(512);

  constructor(rng: PRNG) {
    const base = new Uint8Array(256);
    for (let i = 0; i < 256; i++) base[i] = i;
    for (let i = 255; i > 0; i--) {
      const j = rng.int(0, i);
      const tmp = base[i];
      base[i] = base[j];
      base[j] = tmp;
    }
    for (let i = 0; i < 512; i++) this.perm[i] = base[i & 255];
  }

  private static fade(t: number): number {
    return t * t * t * (t * (t * 6 - 15) + 10);
  }

  noise1D(x: number): number {
    const xi = Math.floor(x);
    const xf = x - xi;
    const u = ValueNoise.fade(xf);
    const a = this.perm[xi & 255] / 255;
    const b = this.perm[(xi + 1) & 255] / 255;
    return (a + (b - a) * u) * 2 - 1;
  }

  noise2D(x: number, y: number): number {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const xf = x - xi;
    const yf = y - yi;
    const u = ValueNoise.fade(xf);
    const v = ValueNoise.fade(yf);

    const p = this.perm;
    const x0 = xi & 255;
    const x1 = (xi + 1) & 255;
    const y0 = yi & 255;
    const y1 = (yi + 1) & 255;

    const aa = p[p[x0] + y0] / 255;
    const ba = p[p[x1] + y0] / 255;
    const ab = p[p[x0] + y1] / 255;
    const bb = p[p[x1] + y1] / 255;

    const xLerp1 = aa + (ba - aa) * u;
    const xLerp2 = ab + (bb - ab) * u;
    return (xLerp1 + (xLerp2 - xLerp1) * v) * 2 - 1;
  }

  /** Cache both horizontal interpolations until the scan reaches another lattice row.
   * Keep Float64 precision and the same operation order as noise2D for seeded maps. */
  prepareRows(width: number, xAt: (column: number) => number) {
    const upper = new Float64Array(width);
    const lower = new Float64Array(width);
    let row = NaN;
    const p = this.perm;
    return {
      upper, lower,
      beginRow(y: number): number {
        const yi = Math.floor(y);
        if (yi !== row) {
          row = yi;
          const y0 = yi & 255;
          const y1 = (yi + 1) & 255;
          for (let col = 0; col < width; col++) {
            const x = xAt(col);
            const xi = Math.floor(x);
            const u = ValueNoise.fade(x - xi);
            const a = p[xi & 255];
            const b = p[(xi + 1) & 255];
            const top = p[a + y0] / 255;
            const bottom = p[a + y1] / 255;
            upper[col] = top + (p[b + y0] / 255 - top) * u;
            lower[col] = bottom + (p[b + y1] / 255 - bottom) * u;
          }
        }
        return ValueNoise.fade(y - yi);
      },
    };
  }

  fbm1D(x: number, octaves: number = 4): number {
    let sum = 0;
    let amp = 0.5;
    let freq = 1;
    let norm = 0;
    for (let i = 0; i < octaves; i++) {
      sum += this.noise1D(x * freq) * amp;
      norm += amp;
      amp *= 0.5;
      freq *= 2.04;
    }
    return sum / norm;
  }

  fbm2D(x: number, y: number, octaves: number = 3): number {
    let sum = 0;
    let amp = 0.5;
    let freq = 1;
    let norm = 0;
    for (let i = 0; i < octaves; i++) {
      sum += this.noise2D(x * freq, y * freq) * amp;
      norm += amp;
      amp *= 0.5;
      freq *= 2.03;
    }
    return sum / norm;
  }
}
