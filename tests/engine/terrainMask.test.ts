import { describe, expect, it } from 'vitest';
import {
  decodeMaskRle,
  encodeMaskRle,
  TERRAIN_AIR,
  TERRAIN_EARTH,
  TERRAIN_HARD,
  TERRAIN_ICE,
  TERRAIN_ROCK,
  TERRAIN_SOFT,
  TERRAIN_WOOD,
  TerrainMask,
} from '../../src/engine/TerrainMask';
import { ValueNoise } from '../../src/engine/terrain/valueNoise';
import { PRNG } from '../../src/engine/PRNG';
import { TerrainGenerator } from '../../src/engine/TerrainGenerator';

describe('TerrainMask', () => {
  it('carves circular craters removing earth while preserving indestructible rock', () => {
    const mask = new TerrainMask(200, 200);
    // Fill bottom half with earth
    for (let y = 100; y < 200; y++) {
      for (let x = 0; x < 200; x++) {
        mask.set(x, y, TERRAIN_EARTH);
      }
    }
    // Place an indestructible rock vein right inside the blast zone
    for (let y = 115; y <= 125; y++) {
      for (let x = 95; x <= 105; x++) {
        mask.set(x, y, TERRAIN_ROCK);
      }
    }

    const res = mask.carveCircle(100, 120, 25);
    expect(res.pixelsRemoved).toBeGreaterThan(500);
    // Earth inside crater is now air
    expect(mask.get(100, 105)).toBe(TERRAIN_AIR);
    // Indestructible rock inside crater remained intact
    expect(mask.get(100, 120)).toBe(TERRAIN_ROCK);
    // Earth outside crater remained intact
    expect(mask.get(100, 160)).toBe(TERRAIN_EARTH);
  });

  it('climbs slopes up to 8px and blocks vertical walls taller than 8px', () => {
    const mask = new TerrainMask(200, 200);
    // Flat floor at y = 150
    for (let x = 0; x < 200; x++) {
      for (let y = 150; y < 200; y++) {
        mask.set(x, y, TERRAIN_EARTH);
      }
    }
    // Gentle step of 6px starting at x = 60 (surface at y = 144)
    for (let x = 60; x < 100; x++) {
      for (let y = 144; y < 150; y++) {
        mask.set(x, y, TERRAIN_EARTH);
      }
    }
    // Tall wall of 16px starting at x = 110 (surface at y = 134)
    for (let x = 110; x < 140; x++) {
      for (let y = 134; y < 150; y++) {
        mask.set(x, y, TERRAIN_EARTH);
      }
    }

    // Worm center at y = 134 (feet at 134 + 16 = 150) approaching gentle 6px step
    const climbRes = mask.tryWalkStep(54, 134, 4, 10, 16, 8, 8);
    expect(climbRes.moved).toBe(true);
    expect(climbRes.grounded).toBe(true);
    expect(climbRes.y).toBeLessThan(134);

    // Worm center at y = 134 approaching 16px tall wall (too steep)
    const wallRes = mask.tryWalkStep(103, 134, 4, 10, 16, 8, 8);
    expect(wallRes.moved).toBe(false);
    expect(wallRes.x).toBe(103);
  });

  it('snaps worm downward on gentle downhill slopes up to 8px', () => {
    const mask = new TerrainMask(200, 200);
    // Left plateau at y = 140, dropping to y = 145 at x >= 70
    for (let x = 0; x < 70; x++) {
      for (let y = 140; y < 200; y++) mask.set(x, y, TERRAIN_EARTH);
    }
    for (let x = 70; x < 200; x++) {
      for (let y = 145; y < 200; y++) mask.set(x, y, TERRAIN_EARTH);
    }

    // Worm center at y = 124 (feet at 140), stepping onto x = 76 where floor is 145
    const downRes = mask.tryWalkStep(68, 124, 10, 10, 16, 8, 8);
    expect(downRes.moved).toBe(true);
    expect(downRes.grounded).toBe(true);
    expect(downRes.y).toBe(129);
  });

  it('produces deterministic jagged craters and respects soft/hard/wood biome materials', () => {
    const a = new TerrainMask(220, 220);
    const b = new TerrainMask(220, 220);
    const soft = new TerrainMask(220, 220);
    const hard = new TerrainMask(220, 220);
    const wood = new TerrainMask(220, 220);

    a.data.fill(TERRAIN_EARTH);
    b.data.fill(TERRAIN_EARTH);
    soft.data.fill(TERRAIN_SOFT);
    hard.data.fill(TERRAIN_HARD);
    wood.data.fill(TERRAIN_WOOD);

    const resA = a.carveCircle(110, 110, 32);
    const resB = b.carveCircle(110, 110, 32);
    expect(resA.pixelsRemoved).toBe(resB.pixelsRemoved);
    expect(Buffer.compare(Buffer.from(a.data), Buffer.from(b.data))).toBe(0);

    const resSoft = soft.carveCircle(110, 110, 32);
    const resHard = hard.carveCircle(110, 110, 32);
    const resWoodFire = wood.carveCircle(110, 110, 32, true);
    expect(resSoft.pixelsRemoved).toBeGreaterThan(resA.pixelsRemoved);
    expect(resHard.pixelsRemoved).toBeLessThan(resA.pixelsRemoved);
    expect(resWoodFire.pixelsRemoved).toBeGreaterThan(resA.pixelsRemoved);
    expect(resSoft.dominantMaterial).toBe(TERRAIN_SOFT);
  });

  it('extracts detached floating terrain chunks while preserving grounded terrain', () => {
    const mask = new TerrainMask(300, 300);
    // Grounded floor at bottom
    for (let y = 240; y < 300; y++) {
      for (let x = 0; x < 300; x++) mask.set(x, y, TERRAIN_EARTH);
    }
    // Unsupported floating slab in the center (24x24 = 576 px)
    for (let y = 120; y < 144; y++) {
      for (let x = 138; x < 162; x++) mask.set(x, y, TERRAIN_EARTH);
    }

    const chunks = mask.extractDetachedChunks(150, 150, 36);
    expect(chunks.length).toBe(1);
    expect(chunks[0].pixelCount).toBe(576);
    // Floating slab pixels were removed from mask while bottom ground stayed intact
    expect(mask.get(150, 132)).toBe(TERRAIN_AIR);
    expect(mask.get(150, 270)).toBe(TERRAIN_EARTH);
  });

  it('reports crumbs erased in place so the visuals can repaint them', () => {
    const mask = new TerrainMask(300, 300);
    for (let y = 240; y < 300; y++) {
      for (let x = 0; x < 300; x++) mask.set(x, y, TERRAIN_EARTH);
    }
    // A 4x4 floating crumb: one coarse cell, too small to fall as a chunk
    for (let y = 100; y < 104; y++) {
      for (let x = 100; x < 104; x++) mask.set(x, y, TERRAIN_EARTH);
    }

    const chunks = mask.extractDetachedChunks(102, 102, 30);
    expect(chunks.length).toBe(0);
    expect(mask.get(101, 101)).toBe(TERRAIN_AIR);
    const crumbs = mask.lastVaporizedRect;
    expect(crumbs).not.toBeNull();
    expect(crumbs!.minX).toBeLessThanOrEqual(100);
    expect(crumbs!.maxX).toBeGreaterThanOrEqual(104);
    expect(crumbs!.minY).toBeLessThanOrEqual(100);
    expect(crumbs!.maxY).toBeGreaterThanOrEqual(104);

    // Nothing left to erase: the next call reports no crumbs
    mask.extractDetachedChunks(102, 102, 30);
    expect(mask.lastVaporizedRect).toBeNull();
  });

  it('generates biome materials, floating rock veins, and lightweight miniature masks', () => {
    const snowMask = new TerrainMask(240, 110);
    TerrainGenerator.generate(snowMask, 'seafoam_islands', 'islands', 424242);
    let hasSoft = false;
    let hasIce = false;
    for (let i = 0; i < snowMask.data.length; i++) {
      if (snowMask.data[i] === TERRAIN_SOFT) hasSoft = true;
      if (snowMask.data[i] === TERRAIN_ICE) hasIce = true;
    }
    expect(hasSoft).toBe(true);
    expect(hasIce).toBe(true);

    const floatMask = new TerrainMask(600, 275);
    TerrainGenerator.generate(floatMask, 'cinnabar_volcano', 'floating', 1337);
    let hasRock = false;
    for (let i = 0; i < floatMask.data.length; i++) {
      if (floatMask.data[i] === TERRAIN_ROCK) {
        hasRock = true;
        break;
      }
    }
    expect(hasRock).toBe(true);
  });

  it('encodes the same runs as a byte-by-byte scan, aligned or not', () => {
    const naive = (data: Uint8Array) => {
      const out: number[] = [];
      for (let i = 0; i < data.length;) {
        let j = i + 1;
        while (j < data.length && data[j] === data[i]) j++;
        out.push(data[i], j - i);
        i = j;
      }
      return out;
    };
    const data = new Uint8Array(4099);
    for (let i = 0; i < data.length; i++) data[i] = i < 1200 ? 0 : i < 1203 ? 2 : (i * 7919 >> 9) % 3;
    data.fill(1, 2000, 2600);
    for (const view of [data, data.subarray(1), data.subarray(3, 4098), new Uint8Array(0), new Uint8Array([5])]) {
      expect(encodeMaskRle(view)).toEqual(naive(view));
    }
  });

  it('round-trips lossless RLE, keeps hard-stone tunnels passable (>=36px), and anchors floating islands cleanly', () => {
    // 1. Lossless RLE round-trip
    const mask = new TerrainMask(160, 120);
    mask.data.fill(TERRAIN_EARTH);
    mask.carveCircle(80, 60, 22);
    const rle = encodeMaskRle(mask.data);
    const decoded = new Uint8Array(mask.data.length);
    decodeMaskRle(rle, decoded);
    expect(Buffer.compare(Buffer.from(mask.data), Buffer.from(decoded))).toBe(0);

    // 2. Hard-stone carveBeam preserves >= 36px tunnel diameter so 32px worms never get embedded
    const hardMask = new TerrainMask(200, 120);
    hardMask.data.fill(TERRAIN_HARD);
    hardMask.carveBeam(40, 60, 160, 60, 24);
    let airHeight = 0;
    for (let y = 20; y < 100; y++) {
      if (hardMask.get(100, y) === TERRAIN_AIR) airHeight++;
    }
    expect(airHeight).toBeGreaterThanOrEqual(36);

    // 3. Floating islands generated with anchors stay intact until blasted, then detached wings collapse!
    const floatMask = new TerrainMask(1200, 550);
    TerrainGenerator.generate(floatMask, 'kanto_meadow', 'floating', 777123);
    // Unblasted floating map should have virtually zero detached chunks at start
    const initialDetached = floatMask.extractDetachedChunks(600, 275, 400);
    expect(initialDetached.length).toBe(0);

    // Single floating island with center anchor: slicing off a wing detaches ONLY the severed wing
    const iso = new TerrainMask(300, 200);
    for (let y = 70; y < 110; y++) {
      for (let x = 40; x < 240; x++) iso.set(x, y, TERRAIN_EARTH);
    }
    iso.addAnchorPoint(80, 90, 14);
    // Cut vertical trench separating x >= 170 from the anchored left core
    for (let y = 60; y < 120; y++) {
      for (let x = 148; x < 172; x++) iso.set(x, y, TERRAIN_AIR);
    }
    const severed = iso.extractDetachedChunks(160, 90, 30);
    expect(severed.length).toBe(1);
    expect(iso.get(80, 90)).toBe(TERRAIN_EARTH); // anchored core survived
    expect(iso.get(205, 90)).toBe(TERRAIN_AIR); // severed wing detached!
  });
});

it('keeps scanline noise identical to individual samples across lattice boundaries', () => {
  const noise = new ValueNoise(new PRNG(321));
  const xs = [-0.1, 0, 0.125, 1, 23.617, 255.99, 256.1];
  const rows = noise.prepareRows(xs.length, i => xs[i]);
  for (const y of [-0.4, 0, 0.2, 0.9, 1, 255.6, 256, 1.5]) {
    const v = rows.beginRow(y);
    xs.forEach((x, i) => {
      const top = rows.upper[i];
      expect((top + (rows.lower[i] - top) * v) * 2 - 1).toBe(noise.noise2D(x, y));
    });
  }
});

describe('coarse connectivity priming', () => {
  const chunkKey = (chunks: ReturnType<TerrainMask['extractDetachedChunks']>) =>
    chunks.map((c) => `${c.minX},${c.minY},${c.width},${c.height},${c.pixelCount},${c.dominantMaterial},${encodeMaskRle(c.pixels).join('.')}`).join('|');

  it.each(['islands', 'cavern', 'floating'] as const)(
    'gives the same chunks, crumbs and mask as the lazy first scan (%s)',
    (topography) => {
      const lazy = new TerrainMask();
      const primed = new TerrainMask();
      TerrainGenerator.generate(lazy, 'kanto_meadow', topography, 4242);
      TerrainGenerator.generate(primed, 'kanto_meadow', topography, 4242);
      primed.primeCoarseConnectivity();
      const rng = new PRNG(99);
      for (let i = 0; i < 160; i++) {
        const cx = rng.int(60, lazy.width - 60);
        const cy = rng.int(120, lazy.height - 40);
        const r = rng.int(18, 70);
        if (i % 5 === 4) {
          const x1 = rng.int(60, lazy.width - 60);
          lazy.carveBeam(cx, cy, x1, cy + 30, 12);
          primed.carveBeam(cx, cy, x1, cy + 30, 12);
        } else {
          lazy.carveCircle(cx, cy, r, i % 3 === 0);
          primed.carveCircle(cx, cy, r, i % 3 === 0);
        }
        const a = lazy.extractDetachedChunks(cx, cy, r, 360, 8);
        const b = primed.extractDetachedChunks(cx, cy, r, 360, 8);
        expect(chunkKey(b)).toBe(chunkKey(a));
        expect(primed.lastVaporizedRect).toEqual(lazy.lastVaporizedRect);
        if (a.length && i % 2 === 0) {
          const c = a[0];
          lazy.stampChunkPixels(c.minX, c.minY + 40, c.width, c.height, c.pixels);
          primed.stampChunkPixels(c.minX, c.minY + 40, c.width, c.height, c.pixels);
        }
      }
      expect(encodeMaskRle(primed.data)).toEqual(encodeMaskRle(lazy.data));
    },
  );

  it('warming up on a copy leaves the match terrain untouched', async () => {
    const { warmUpTerrainCode } = await import('../../src/engine/terrain/warmUpTerrain');
    const mask = new TerrainMask();
    TerrainGenerator.generate(mask, 'cinnabar_volcano', 'cavern', 7);
    mask.primeCoarseConnectivity();
    const before = Uint8Array.from(mask.data);
    const coarse = Uint8Array.from(mask.coarseSolid);
    warmUpTerrainCode(mask);
    expect(mask.data).toEqual(before);
    expect(mask.coarseSolid).toEqual(coarse);
    expect(mask.coarseSolidInitialized).toBe(true);
  });
});
