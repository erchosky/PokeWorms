import { BiomeId, TopographyId } from '../data/biomes';
import { PRNG } from './PRNG';
import {
  TERRAIN_AIR,
  TERRAIN_EARTH,
  TERRAIN_HARD,
  TERRAIN_ICE,
  TERRAIN_ROCK,
  TERRAIN_SOFT,
  TERRAIN_WOOD,
  TerrainMask,
} from './TerrainMask';
import {
  INITIAL_WATER_LEVEL,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  WORM_HALF_H,
  WORM_HALF_W,
} from './types';

/**
 * Fast deterministic 1D/2D Value Noise + fractal Brownian Motion (fBm)
 * producing varied, organic cliff silhouettes, caves, and floating islands
 * instead of repetitive sine waves.
 */
class ValueNoise {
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

export class TerrainGenerator {
  static generate(
    mask: TerrainMask,
    biome: BiomeId,
    topography: TopographyId,
    seed: number,
  ): void {
    const rng = new PRNG(seed);
    const noise = new ValueNoise(rng);
    mask.clear();

    const sx = mask.width / WORLD_WIDTH;
    const sy = mask.height / WORLD_HEIGHT;

    if (topography === 'islands') {
      TerrainGenerator.generateIslands(mask, rng, noise, sx, sy);
    } else if (topography === 'cavern') {
      TerrainGenerator.generateCavern(mask, rng, noise, sx, sy);
    } else if (topography === 'fortress') {
      TerrainGenerator.generateFortress(mask, rng, noise, sx, sy);
    } else if (topography === 'twin_towers') {
      TerrainGenerator.generateTwinTowers(mask, rng, noise, sx, sy);
    } else {
      TerrainGenerator.generateFloating(mask, rng, noise, sx, sy);
    }

    // Apply biome-specific destructible materials & landmarks (snow, ice, basalt, wood bridges, crypt stone)
    TerrainGenerator.applyBiomeMaterialsAndLandmarks(mask, biome, topography, rng, noise, sx, sy);

    // Add biome-flavored indestructible rock veins across ALL topographies (including floating islands!)
    TerrainGenerator.addRockCores(mask, biome, topography, rng, sx, sy);
  }

  /** World X of the tutorial's two fixed spawns (player on the left, training dummy on the right). */
  static readonly TUTORIAL_PLAYER_X = 820;
  static readonly TUTORIAL_DUMMY_X = 1300;

  /**
   * Small, hand-made island for the guided tutorial: gentle bumps, shores on both sides and an
   * indestructible rock pillar under the training dummy so it can never sink into the water.
   */
  static generateTutorial(mask: TerrainMask): void {
    mask.clear();
    const w = mask.width;
    const h = mask.height;
    const sx = w / WORLD_WIDTH;
    const sy = h / WORLD_HEIGHT;
    const waterY = INITIAL_WATER_LEVEL * sy;
    const bottomY = Math.min(h - 1, Math.floor(waterY + 90 * sy));
    const left = 560;
    const right = 1840;
    const shore = 140;
    const dummyX = TerrainGenerator.TUTORIAL_DUMMY_X;

    for (let px = 0; px < w; px++) {
      const wx = px / sx;
      if (wx < left || wx > right) continue;
      const edge = Math.min(wx - left, right - wx);
      const shoreDrop = edge < shore ? (1 - edge / shore) ** 2 * 380 : 0;
      const wySurface = 640 + Math.sin(wx * 0.011) * 10 + Math.sin(wx * 0.0043 + 1.3) * 16 + shoreDrop;
      const startY = Math.floor(wySurface * sy);
      for (let y = startY; y <= bottomY; y++) {
        const nearDummy = Math.abs(wx - dummyX) < 46 && y > startY + 26 * sy;
        mask.data[y * w + px] = nearDummy ? TERRAIN_ROCK : TERRAIN_EARTH;
      }
    }
  }

  private static generateIslands(
    mask: TerrainMask,
    rng: PRNG,
    noise: ValueNoise,
    sx: number,
    sy: number,
  ): void {
    const w = mask.width;
    const h = mask.height;
    const waterY = INITIAL_WATER_LEVEL * sy;
    const noiseOff = rng.range(0, 100);
    const ridgeStyle = rng.chance(0.5);

    const numChannels = rng.int(1, 2);
    const channelCenters: number[] = [];
    for (let i = 0; i < numChannels; i++) {
      channelCenters.push(
        WORLD_WIDTH * ((i + 1) / (numChannels + 1)) + rng.range(-180, 180),
      );
    }

    const surfaceYs = new Int16Array(w);
    for (let px = 0; px < w; px++) {
      const wx = px / sx;
      const edgeNorm = Math.min(wx / 220, (WORLD_WIDTH - 1 - wx) / 220, 1);
      const edgeCurve = Math.sin(edgeNorm * Math.PI * 0.5);

      const nMain = noise.fbm1D(wx * 0.0022 + noiseOff, 4);
      const nRidge = ridgeStyle
        ? (1 - Math.abs(noise.noise1D(wx * 0.0042 + noiseOff * 1.7)) * 2) * 58
        : noise.fbm1D(wx * 0.0055 + noiseOff * 2.1, 3) * 72;

      let wySurface = 520 + nMain * 215 + nRidge - (edgeCurve - 0.5) * 185;

      // Carve channels/bays between islands
      for (const cc of channelCenters) {
        const dist = Math.abs(wx - cc);
        if (dist < 135) {
          const dip = Math.cos((dist / 135) * Math.PI * 0.5);
          wySurface += dip * dip * 320;
        }
      }

      if (wx < 120 || wx > WORLD_WIDTH - 120) {
        const margin = wx < 120 ? (120 - wx) / 120 : (wx - (WORLD_WIDTH - 120)) / 120;
        wySurface += margin * margin * 500;
      }

      const startY = Math.max(Math.floor(195 * sy), Math.floor(wySurface * sy));
      const bottomY = Math.min(h - 1, Math.floor(waterY + 90 * sy));
      surfaceYs[px] = startY;
      for (let y = startY; y <= bottomY; y++) {
        mask.data[y * w + px] = TERRAIN_EARTH;
      }
    }

    // Add natural stone/earth arches anchored firmly into the surface below
    const archCount = rng.int(2, 3);
    for (let i = 0; i < archCount; i++) {
      const bx = rng.range(380, WORLD_WIDTH - 380);
      const col = Math.max(0, Math.min(w - 1, Math.round(bx * sx)));
      const groundWY = surfaceYs[col] / sy;
      const by = Math.min(groundWY - 25, rng.range(330, 520));
      const rx = rng.range(105, 165);
      const ry = rng.range(26, 40);
      // Anchor left and right legs down into the terrain so the arch never spawns floating
      for (const side of [-1, 1]) {
        const legX = bx + side * rx * 0.72;
        const legCol = Math.max(0, Math.min(w - 1, Math.round(legX * sx)));
        const legBottomY = Math.min(waterY + 40 * sy, Math.max((by + ry) * sy, surfaceYs[legCol] + 24 * sy));
        const legCenterY = (by * sy + legBottomY) * 0.5;
        const legRy = Math.max(16 * sy, (legBottomY - by * sy) * 0.55);
        TerrainGenerator.fillNoisyEllipse(mask, legX * sx, legCenterY, 26 * sx, legRy, TERRAIN_EARTH, noise);
      }
      TerrainGenerator.fillNoisyEllipse(mask, bx * sx, by * sy, rx * sx, ry * sy, TERRAIN_EARTH, noise);
      TerrainGenerator.fillEllipse(
        mask,
        bx * sx,
        (by + ry * 0.95) * sy,
        rx * 0.56 * sx,
        ry * 0.9 * sy,
        TERRAIN_AIR,
      );
    }

    // Span a wooden bridge across one bay/channel, anchored into both banks
    if (channelCenters.length > 0) {
      const cc = channelCenters[0];
      const bridgeY = rng.range(500, 610);
      const halfSpan = rng.range(115, 160);
      TerrainGenerator.buildAnchoredWoodBridge(
        mask,
        (cc - halfSpan) * sx,
        (cc + halfSpan) * sx,
        bridgeY * sy,
        bridgeY * sy,
        Math.max(2, Math.round(14 * sy)),
        Math.round(90 * sx),
      );
    }

    // Add 1-2 terraced cliff pillars / mushroom plateaus rooted into ground below
    const pillarCount = rng.int(1, 2);
    for (let i = 0; i < pillarCount; i++) {
      const px = rng.range(460, WORLD_WIDTH - 460);
      const col = Math.max(0, Math.min(w - 1, Math.round(px * sx)));
      const groundWY = surfaceYs[col] / sy;
      const py = Math.min(groundWY - 45, rng.range(305, 430));
      const stemBottomY = Math.min(waterY + 30 * sy, Math.max((py + 85) * sy, surfaceYs[col] + 28 * sy));
      const stemCenterY = (py * sy + stemBottomY) * 0.5;
      const stemRy = Math.max(40 * sy, (stemBottomY - py * sy) * 0.55);
      TerrainGenerator.fillNoisyEllipse(mask, px * sx, py * sy, rng.range(85, 130) * sx, rng.range(24, 34) * sy, TERRAIN_EARTH, noise);
      TerrainGenerator.fillNoisyEllipse(mask, px * sx, stemCenterY, rng.range(32, 48) * sx, stemRy, TERRAIN_EARTH, noise);
    }

    // Carve 2-3 CONNECTED open caves with walkable entrances to the surface and inter-cave tunnels!
    const caveCount = rng.int(2, 3);
    const caves: { cx: number; cy: number }[] = [];
    for (let i = 0; i < caveCount; i++) {
      const laneFrac = (i + 0.5) / caveCount;
      const cx = Math.max(360, Math.min(WORLD_WIDTH - 360, 280 + laneFrac * (WORLD_WIDTH - 560) + rng.range(-90, 90)));
      const cy = rng.range(640, 800);
      const rx = rng.range(80, 125);
      const ry = rng.range(40, 58);
      TerrainGenerator.fillNoisyEllipse(mask, cx * sx, cy * sy, rx * sx, ry * sy, TERRAIN_AIR, noise);
      caves.push({ cx, cy });

      // Carve a slanted walkable entrance tunnel from the cave out to the surface!
      const dir = i % 2 === 0 ? -1 : 1;
      const exitX = Math.max(220, Math.min(WORLD_WIDTH - 220, cx + dir * rng.range(120, 190)));
      const exitCol = Math.max(0, Math.min(w - 1, Math.round(exitX * sx)));
      const exitY = Math.max(240, surfaceYs[exitCol] / sy - 20);
      TerrainGenerator.carveTunnel(mask, cx * sx, cy * sy, exitX * sx, exitY * sy, Math.max(2, 26 * sx));
    }

    // Link adjacent caves with a connecting underground passage when reasonably close
    for (let i = 0; i + 1 < caves.length; i++) {
      const a = caves[i];
      const b = caves[i + 1];
      if (Math.abs(b.cx - a.cx) < 780) {
        TerrainGenerator.carveTunnel(mask, a.cx * sx, a.cy * sy, b.cx * sx, b.cy * sy, Math.max(2, 24 * sx));
      }
    }
  }

  private static generateCavern(
    mask: TerrainMask,
    rng: PRNG,
    noise: ValueNoise,
    sx: number,
    sy: number,
  ): void {
    const w = mask.width;
    const h = mask.height;
    const waterY = INITIAL_WATER_LEVEL * sy;
    const floorOff = rng.range(0, 100);
    const ceilOff = rng.range(100, 200);

    const floorYs = new Int16Array(w);
    const ceilYs = new Int16Array(w);
    for (let px = 0; px < w; px++) {
      const wx = px / sx;
      const isSideWall = wx < 95 || wx > WORLD_WIDTH - 95;
      const isOuterBedrockWall = wx < 14 || wx > WORLD_WIDTH - 14;
      const ceilWY =
        175 +
        noise.fbm1D(wx * 0.003 + ceilOff, 4) * 95 +
        Math.max(0, noise.noise1D(wx * 0.015 + ceilOff)) * 38;
      let floorWY =
        690 + noise.fbm1D(wx * 0.0028 + floorOff, 4) * 145;

      const centerDist = Math.abs(wx - WORLD_WIDTH * 0.5);
      if (centerDist < 175) {
        const dip = Math.cos((centerDist / 175) * Math.PI * 0.5);
        floorWY += dip * dip * 225;
      }

      const ceilY = Math.max(Math.floor(72 * sy), Math.floor(ceilWY * sy));
      const floorY = Math.floor(floorWY * sy);
      const bedrockTop = Math.max(4, Math.floor(24 * sy));
      ceilYs[px] = ceilY;
      floorYs[px] = floorY;

      for (let y = 0; y < h; y++) {
        if (y < bedrockTop) {
          mask.data[y * w + px] = TERRAIN_ROCK;
        } else if (isSideWall && y < waterY + 60 * sy) {
          mask.data[y * w + px] = isOuterBedrockWall ? TERRAIN_ROCK : TERRAIN_EARTH;
        } else if (y <= ceilY) {
          mask.data[y * w + px] = TERRAIN_EARTH;
        } else if (y >= floorY && y <= waterY + 90 * sy) {
          mask.data[y * w + px] = TERRAIN_EARTH;
        }
      }
    }

    // Organic mid-cavern platforms supported by destructible stalagmite/stalactite columns
    const platCount = 5;
    for (let i = 0; i < platCount; i++) {
      const px = 290 + (i / (platCount - 1)) * (WORLD_WIDTH - 580) + rng.range(-55, 55);
      const py = rng.range(435, 555);
      const rx = rng.range(105, 155);
      const ry = rng.range(28, 42);
      const col = Math.max(0, Math.min(w - 1, Math.round(px * sx)));
      // Connect platform via a destructible rock/earth column to ceiling (odd) or floor (even)
      if (i % 2 === 1) {
        const topY = Math.max(0, ceilYs[col] - 12 * sy);
        const midY = (topY + py * sy) * 0.5;
        const colRy = Math.max(20 * sy, (py * sy - topY) * 0.56);
        TerrainGenerator.fillNoisyEllipse(mask, px * sx, midY, 22 * sx, colRy, TERRAIN_EARTH, noise);
      } else {
        const botY = Math.min(waterY + 20 * sy, floorYs[col] + 16 * sy);
        const midY = (py * sy + botY) * 0.5;
        const colRy = Math.max(20 * sy, (botY - py * sy) * 0.56);
        TerrainGenerator.fillNoisyEllipse(mask, px * sx, midY, 24 * sx, colRy, TERRAIN_EARTH, noise);
      }
      TerrainGenerator.fillNoisyEllipse(
        mask,
        px * sx,
        py * sy,
        rx * sx,
        ry * sy,
        TERRAIN_EARTH,
        noise,
      );
    }

    // Wooden cavern bridge spanning the center chasm, anchored solidly into both banks
    TerrainGenerator.buildAnchoredWoodBridge(
      mask,
      (WORLD_WIDTH * 0.5 - 165) * sx,
      (WORLD_WIDTH * 0.5 + 165) * sx,
      680 * sy,
      680 * sy,
      Math.max(2, Math.round(13 * sy)),
      Math.round(95 * sx),
    );
  }

  private static generateFloating(
    mask: TerrainMask,
    rng: PRNG,
    noise: ValueNoise,
    sx: number,
    sy: number,
  ): void {
    const w = mask.width;
    const h = mask.height;
    const waterY = INITIAL_WATER_LEVEL * sy;

    const islandCount = 8;
    const centers: { x: number; y: number; rx: number }[] = [];

    for (let i = 0; i < islandCount; i++) {
      const laneX =
        240 + (i / (islandCount - 1)) * (WORLD_WIDTH - 480) + rng.range(-55, 55);
      const laneY = i % 2 === 0 ? rng.range(355, 505) : rng.range(585, 745);
      const rx = rng.range(128, 200);
      const ry = rng.range(48, 78);
      centers.push({ x: laneX, y: laneY, rx });

      const cx = laneX * sx;
      const cy = laneY * sy;
      const srx = rx * sx;
      const sry = ry * sy;
      const minX = Math.max(0, Math.floor(cx - srx * 1.15));
      const maxX = Math.min(w - 1, Math.ceil(cx + srx * 1.15));
      const minY = Math.max(Math.floor(110 * sy), Math.floor(cy - sry * 1.15));
      const maxY = Math.min(Math.floor(waterY - 30 * sy), Math.ceil(cy + sry * 1.55));
      const off = rng.range(0, 100);

      for (let y = minY; y <= maxY && y < h; y++) {
        for (let x = minX; x <= maxX; x++) {
          const nx = (x - cx) / Math.max(1, srx);
          const rawNy = (y - cy) / Math.max(1, sry);
          const nVal = noise.fbm2D((x / sx) * 0.014 + off, (y / sy) * 0.014 + off, 2);
          if (rawNy < 0) {
            const ny = rawNy * 1.18;
            if (nx * nx + ny * ny <= 1.0 + nVal * 0.24) {
              mask.data[y * w + x] = TERRAIN_EARTH;
            }
          } else {
            const taper = Math.max(0, 1 - Math.abs(nx));
            const crag = noise.fbm1D((x / sx) * 0.025 + off, 3) * 0.36;
            const bottomDepth = taper * 1.38 + crag;
            if (rawNy <= bottomDepth && Math.abs(nx) <= 1.04) {
              mask.data[y * w + x] = TERRAIN_EARTH;
            }
          }
        }
      }
      // Register the island's core as a floating anchor so intact islands stay aloft
      // while severed overhangs, cracked halves, and blasted wings collapse cleanly!
      mask.addAnchorPoint(cx, cy, Math.max(10, Math.round(Math.min(srx, sry) * 0.36)));
    }

    // Central high sanctuary island
    TerrainGenerator.fillNoisyEllipse(
      mask,
      WORLD_WIDTH * 0.5 * sx,
      305 * sy,
      155 * sx,
      42 * sy,
      TERRAIN_EARTH,
      noise,
    );
    mask.addAnchorPoint(
      WORLD_WIDTH * 0.5 * sx,
      305 * sy,
      Math.max(10, Math.round(18 * sx)),
    );

    // Connect two pairs of neighboring floating islands with sloped wooden sky-bridges anchored inside both islands
    for (let i = 0; i + 2 < centers.length; i += 3) {
      const a = centers[i];
      const b = centers[i + 2];
      // Embed bridge endpoints into each island's body so it never floats or detaches on generation
      const x0 = (a.x + a.rx * 0.35) * sx;
      const x1 = (b.x - b.rx * 0.35) * sx;
      const y0 = (a.y - 8) * sy;
      const y1 = (b.y - 8) * sy;
      TerrainGenerator.buildAnchoredWoodBridge(
        mask,
        x0,
        x1,
        y0,
        y1,
        Math.max(2, Math.round(12 * sy)),
        Math.round(40 * sx),
      );
    }
  }

  private static generateFortress(
    mask: TerrainMask,
    rng: PRNG,
    noise: ValueNoise,
    sx: number,
    sy: number,
  ): void {
    const w = mask.width;
    const h = mask.height;
    const waterY = INITIAL_WATER_LEVEL * sy;
    const bottomY = Math.min(h - 1, Math.floor(waterY + 90 * sy));
    const off = rng.range(0, 100);

    // Two opposing fortified bastions separated by a central moat
    for (let px = 0; px < w; px++) {
      const wx = px / sx;
      const distCenter = Math.abs(wx - WORLD_WIDTH * 0.5);
      if (wx < 110 || wx > WORLD_WIDTH - 110) continue;
      if (distCenter < 200) continue; // Central moat

      let surfaceWY = 560 + noise.fbm1D(wx * 0.005 + off, 3) * 42;
      // Outer castle battlements & inner rampart wall
      if (distCenter >= 200 && distCenter <= 310) {
        surfaceWY = 405 + Math.sin(wx * 0.05) * 18;
      } else if (distCenter >= 560 && distCenter <= 740) {
        surfaceWY = 450 + noise.fbm1D(wx * 0.01 + off, 2) * 24;
      }
      const startY = Math.max(Math.floor(210 * sy), Math.floor(surfaceWY * sy));
      for (let y = startY; y <= bottomY; y++) {
        const isWall = distCenter >= 200 && distCenter <= 285 && y < startY + 95 * sy;
        mask.data[y * w + px] = isWall ? TERRAIN_HARD : TERRAIN_EARTH;
      }
    }

    // Two destructible wood assault bridges across the central moat
    for (const bridgeWY of [455, 620]) {
      TerrainGenerator.buildAnchoredWoodBridge(
        mask,
        (WORLD_WIDTH * 0.5 - 220) * sx,
        (WORLD_WIDTH * 0.5 + 220) * sx,
        bridgeWY * sy,
        bridgeWY * sy,
        Math.max(2, Math.round(14 * sy)),
        Math.round(90 * sx),
      );
    }

    // Carve interior bunker rooms inside both fortresses
    for (const side of [-1, 1]) {
      const bx = WORLD_WIDTH * 0.5 + side * 440;
      TerrainGenerator.fillNoisyEllipse(mask, bx * sx, 680 * sy, 105 * sx, 46 * sy, TERRAIN_AIR, noise);
      TerrainGenerator.carveTunnel(mask, bx * sx, 680 * sy, (bx + side * 145) * sx, 520 * sy, Math.max(2, 24 * sx));
    }
  }

  private static generateTwinTowers(
    mask: TerrainMask,
    rng: PRNG,
    noise: ValueNoise,
    sx: number,
    sy: number,
  ): void {
    const w = mask.width;
    const h = mask.height;
    const waterY = INITIAL_WATER_LEVEL * sy;
    const bottomY = Math.min(h - 1, Math.floor(waterY + 90 * sy));
    const off = rng.range(0, 100);

    const towers = [
      { cx: 520, halfW: 190, topY: 310 },
      { cx: 1200, halfW: 210, topY: 420 },
      { cx: 1880, halfW: 190, topY: 310 },
    ];

    for (let px = 0; px < w; px++) {
      const wx = px / sx;
      let surfaceWY = 9999;
      for (const tw of towers) {
        const d = Math.abs(wx - tw.cx);
        if (d < tw.halfW) {
          const edgeDrop = d > tw.halfW - 45 ? ((d - (tw.halfW - 45)) / 45) ** 2 * 240 : 0;
          const y = tw.topY + noise.fbm1D(wx * 0.008 + off, 3) * 32 + edgeDrop;
          if (y < surfaceWY) surfaceWY = y;
        }
      }
      if (surfaceWY > 960) continue;
      const startY = Math.max(Math.floor(200 * sy), Math.floor(surfaceWY * sy));
      for (let y = startY; y <= bottomY; y++) {
        mask.data[y * w + px] = TERRAIN_EARTH;
      }
    }

    // High and mid sky-bridges connecting the three spires
    for (const pair of [
      [520 + 165, 1200 - 175, 430],
      [1200 + 175, 1880 - 165, 430],
      [520 + 165, 1200 - 175, 650],
      [1200 + 175, 1880 - 165, 650],
    ]) {
      TerrainGenerator.buildAnchoredWoodBridge(
        mask,
        pair[0] * sx,
        pair[1] * sx,
        pair[2] * sy,
        pair[2] * sy,
        Math.max(2, Math.round(13 * sy)),
        Math.round(80 * sx),
      );
    }
  }

  /**
   * Paints biome-characteristic destructible materials & tactical landmarks onto existing terrain:
   * - Kanto Meadow: fertile soil + stone outcrops + wooden bridges
   * - Cinnabar Volcano: basalt stone columns (HARD) + volcanic ash pockets (SOFT)
   * - Mt. Silver Snow: deep soft snowpack (SOFT) + slippery glacier ice ledges (ICE) + granite (HARD)
   * - Lavender Town: soft graveyard loam (SOFT) + ancient stone crypt slabs (HARD)
   * - Cerulean Cave: dense crystalline cavern stone (HARD)
   */
  private static applyBiomeMaterialsAndLandmarks(
    mask: TerrainMask,
    biome: BiomeId,
    _topography: TopographyId,
    rng: PRNG,
    noise: ValueNoise,
    sx: number,
    sy: number,
  ): void {
    const w = mask.width;
    const h = mask.height;
    const data = mask.data;
    const off = rng.range(0, 200);

    // Track top depth per column for surface snow / ice / ash layers
    const depth = new Int16Array(w);
    const snowThickness = Math.max(3, Math.round(24 * sy));
    const iceThickness = Math.max(2, Math.round(15 * sy));

    for (let y = 0; y < h; y++) {
      const rowOff = y * w;
      const wy = y / sy;
      for (let x = 0; x < w; x++) {
        const idx = rowOff + x;
        const m = data[idx];
        if (m === TERRAIN_AIR) {
          depth[x] = 0;
          continue;
        }
        const d = ++depth[x];
        if (m !== TERRAIN_EARTH) continue;

        const wx = x / sx;
        const n = noise.noise2D(wx * 0.0085 + off, wy * 0.0085 + off);

        if (biome === 'seafoam_islands') {
          if (d <= iceThickness && n > 0.05) {
            data[idx] = TERRAIN_ICE;
          } else if (d <= snowThickness) {
            data[idx] = TERRAIN_SOFT;
          } else if (n < -0.44) {
            data[idx] = TERRAIN_HARD;
          }
        } else if (biome === 'cinnabar_volcano') {
          if (d <= snowThickness && n > 0.28) {
            data[idx] = TERRAIN_SOFT; // volcanic ash pocket
          } else if (n < -0.35) {
            data[idx] = TERRAIN_HARD; // cooled basalt (~15-20% instead of 35%+)
          }
        } else if (biome === 'lavender_tower') {
          if (d <= snowThickness && n > 0.22) {
            data[idx] = TERRAIN_SOFT; // loose crypt earth
          } else if (n < -0.38) {
            data[idx] = TERRAIN_HARD; // ancient stone crypt slabs
          }
        } else if (biome === 'viridian_ruins') {
          if (d <= snowThickness && n > 0.25) {
            data[idx] = TERRAIN_SOFT; // mossy jungle loam
          } else if (n < -0.32) {
            data[idx] = TERRAIN_HARD; // weathered temple stone
          }
        } else if (biome === 'cerulean_caverns') {
          if (d <= iceThickness && n > 0.22) {
            data[idx] = TERRAIN_ICE; // slick crystal veins
          } else if (n < -0.3) {
            data[idx] = TERRAIN_HARD; // dense cavern bedrock
          }
        } else {
          // kanto_meadow: mostly lush destructible earth, sandy banks, and rare stone boulders (~4-6%)
          if (d <= snowThickness && n > 0.42) {
            data[idx] = TERRAIN_SOFT;
          } else if (d > snowThickness && n < -0.58) {
            data[idx] = TERRAIN_HARD;
          }
        }
      }
    }
  }

  private static addRockCores(
    mask: TerrainMask,
    biome: BiomeId,
    topography: TopographyId,
    rng: PRNG,
    sx: number,
    sy: number,
  ): void {
    const count = biome === 'cinnabar_volcano' ? 6 : 4;
    const minBurialTop = Math.max(3, Math.round((topography === 'floating' ? 12 : 24) * sy));
    const minBurialBot = Math.max(3, Math.round(12 * sy));

    let placed = 0;
    for (let attempt = 0; attempt < count * 6 && placed < count; attempt++) {
      const cx = rng.range(260, WORLD_WIDTH - 260) * sx;
      const cy =
        (topography === 'floating'
          ? rng.range(340, 740)
          : rng.range(580, INITIAL_WATER_LEVEL - 40)) * sy;
      const rx = rng.range(24, 42) * sx;
      const ry = rng.range(13, 22) * sy;
      if (
        !mask.isSolid(cx, cy) ||
        !mask.isSolid(cx, cy - minBurialTop) ||
        !mask.isSolid(cx, cy + minBurialBot) ||
        !mask.isSolid(cx - rx, cy) ||
        !mask.isSolid(cx + rx, cy)
      ) {
        continue;
      }
      placed++;
      const minX = Math.max(0, Math.floor(cx - rx));
      const maxX = Math.min(mask.width - 1, Math.ceil(cx + rx));
      const minY = Math.max(Math.ceil(28 * sy), Math.floor(cy - ry));
      const maxY = Math.min(mask.height - 1, Math.ceil(cy + ry));
      for (let y = minY; y <= maxY; y++) {
        for (let x = minX; x <= maxX; x++) {
          const nx = (x - cx) / Math.max(1, rx);
          const ny = (y - cy) / Math.max(1, ry);
          if (nx * nx + ny * ny <= 1) {
            const idx = y * mask.width + x;
            const cur = mask.data[idx];
            if (
              cur !== TERRAIN_AIR &&
              cur !== TERRAIN_WOOD &&
              mask.isSolid(x, y - minBurialTop) &&
              mask.isSolid(x, y + minBurialBot)
            ) {
              mask.data[idx] = TERRAIN_ROCK;
            }
          }
        }
      }
    }
  }

  private static buildAnchoredWoodBridge(
    mask: TerrainMask,
    x0: number,
    x1: number,
    y0: number,
    y1: number,
    thickness: number,
    maxExtendPx: number,
  ): void {
    let leftX = Math.max(16, Math.floor(Math.min(x0, x1)));
    let rightX = Math.min(mask.width - 16, Math.ceil(Math.max(x0, x1)));
    const leftY = x0 <= x1 ? y0 : y1;
    const rightY = x0 <= x1 ? y1 : y0;

    // Extend each end slightly outward if needed until it embeds into solid terrain
    let leftAnchored = mask.isSolid(leftX, leftY);
    for (let step = 0; !leftAnchored && step < maxExtendPx && leftX > 16; step += 3) {
      leftX -= 3;
      if (mask.isSolid(leftX, leftY) || mask.isSolid(leftX, leftY + thickness)) {
        leftAnchored = true;
      }
    }
    let rightAnchored = mask.isSolid(rightX, rightY);
    for (let step = 0; !rightAnchored && step < maxExtendPx && rightX < mask.width - 16; step += 3) {
      rightX += 3;
      if (mask.isSolid(rightX, rightY) || mask.isSolid(rightX, rightY + thickness)) {
        rightAnchored = true;
      }
    }
    // If either side still couldn't find a solid bank, skip placing a floating orphan bridge
    if (!leftAnchored || !rightAnchored) return;

    // Embed 8px deep into both banks so bridge pixels share coarse connectivity with the banks
    leftX = Math.max(16, leftX - 8);
    rightX = Math.min(mask.width - 16, rightX + 8);
    const span = Math.max(1, rightX - leftX);
    for (let x = leftX; x <= rightX; x++) {
      const t = (x - leftX) / span;
      const baseY = leftY + (rightY - leftY) * t;
      const sag = Math.sin(t * Math.PI) * thickness * 0.75;
      const topY = Math.round(baseY + sag - thickness * 0.5);
      for (let dy = 0; dy < thickness; dy++) {
        const y = topY + dy;
        if (y >= 0 && y < mask.height) {
          const idx = y * mask.width + x;
          if (mask.data[idx] === TERRAIN_AIR) {
            mask.data[idx] = TERRAIN_WOOD;
          }
        }
      }
    }
  }

  private static carveTunnel(
    mask: TerrainMask,
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    radius: number,
  ): void {
    const dist = Math.hypot(x1 - x0, y1 - y0);
    const steps = Math.max(4, Math.ceil(dist / Math.max(2, radius * 0.45)));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const cx = x0 + (x1 - x0) * t;
      const cy = y0 + (y1 - y0) * t + Math.sin(t * Math.PI) * radius * 0.35;
      TerrainGenerator.fillEllipse(mask, cx, cy, radius, radius * 0.88, TERRAIN_AIR);
    }
  }

  private static fillNoisyEllipse(
    mask: TerrainMask,
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    value: number,
    noise: ValueNoise,
  ): void {
    const padX = rx * 1.18;
    const padY = ry * 1.18;
    const minX = Math.max(0, Math.floor(cx - padX));
    const maxX = Math.min(mask.width - 1, Math.ceil(cx + padX));
    const minY = Math.max(0, Math.floor(cy - padY));
    const maxY = Math.min(mask.height - 1, Math.ceil(cy + padY));
    const invRx = 1 / Math.max(1, rx);
    const invRy = 1 / Math.max(1, ry);
    for (let y = minY; y <= maxY; y++) {
      const ny = (y - cy) * invRy;
      const ny2 = ny * ny;
      const row = y * mask.width;
      for (let x = minX; x <= maxX; x++) {
        const nx = (x - cx) * invRx;
        const n = noise.noise2D(x * 0.035, y * 0.035) * 0.18;
        if (nx * nx + ny2 <= 1 + n) {
          mask.data[row + x] = value;
        }
      }
    }
  }

  private static fillEllipse(
    mask: TerrainMask,
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    value: number,
  ): void {
    const minX = Math.max(0, Math.floor(cx - rx));
    const maxX = Math.min(mask.width - 1, Math.ceil(cx + rx));
    const minY = Math.max(0, Math.floor(cy - ry));
    const maxY = Math.min(mask.height - 1, Math.ceil(cy + ry));
    const invRx = 1 / Math.max(1, rx);
    const invRy = 1 / Math.max(1, ry);
    for (let y = minY; y <= maxY; y++) {
      const ny = (y - cy) * invRy;
      const ny2 = ny * ny;
      const row = y * mask.width;
      for (let x = minX; x <= maxX; x++) {
        const nx = (x - cx) * invRx;
        if (nx * nx + ny2 <= 1) {
          mask.data[row + x] = value;
        }
      }
    }
  }

  private static fillEllipsePreserving(
    mask: TerrainMask,
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    value: number,
  ): void {
    const minX = Math.max(0, Math.floor(cx - rx));
    const maxX = Math.min(mask.width - 1, Math.ceil(cx + rx));
    const minY = Math.max(0, Math.floor(cy - ry));
    const maxY = Math.min(mask.height - 1, Math.ceil(cy + ry));
    const invRx = 1 / Math.max(1, rx);
    const invRy = 1 / Math.max(1, ry);
    for (let y = minY; y <= maxY; y++) {
      const ny = (y - cy) * invRy;
      const ny2 = ny * ny;
      const row = y * mask.width;
      for (let x = minX; x <= maxX; x++) {
        const nx = (x - cx) * invRx;
        if (nx * nx + ny2 <= 1) {
          const cur = mask.data[row + x];
          if (cur !== TERRAIN_ROCK && cur !== TERRAIN_WOOD) {
            mask.data[row + x] = value;
          }
        }
      }
    }
  }

  /**
   * Finds well-spaced valid spawn points on solid ground above waterLevel,
   * separating teams spatially so rivals don't start right next to each other.
   */
  static findSpawnPoints(
    mask: TerrainMask,
    count: number,
    rng: PRNG,
    waterLevel: number = INITIAL_WATER_LEVEL,
    teamSizes?: number[],
  ): { x: number; y: number }[] {
    const candidates: { x: number; y: number }[] = [];
    const marginX = 160;
    const stepX = 32;

    const minSafeWaterGap = 80;
    for (let x = marginX; x < mask.width - marginX; x += stepX) {
      let airStreak = 0;
      for (let y = 70; y < waterLevel - minSafeWaterGap; y++) {
        const mat = mask.get(x, y);
        if (mat === TERRAIN_AIR) {
          airStreak++;
        } else {
          // Never spawn worms on slippery ice ledges or fragile wooden bridges
          if (airStreak >= 56 && mat !== TERRAIN_ICE && mat !== TERRAIN_WOOD) {
            const wormY = y - WORM_HALF_H - 1;
            if (
              mask.hasGroundSupport(x, y + 1, 6) &&
              mask.isAreaClear(x, wormY - 2, WORM_HALF_W - 2, WORM_HALF_H - 3)
            ) {
              candidates.push({ x, y: wormY });
            }
          }
          airStreak = 0;
        }
      }
    }

    for (let i = candidates.length - 1; i > 0; i--) {
      const j = rng.int(0, i);
      const tmp = candidates[i];
      candidates[i] = candidates[j];
      candidates[j] = tmp;
    }

    const chosen: { x: number; y: number }[] = [];
    let minSpacing = 190;

    while (chosen.length < count && minSpacing >= 55) {
      for (const c of candidates) {
        if (chosen.length >= count) break;
        const tooClose = chosen.some(
          (p) => Math.hypot(p.x - c.x, p.y - c.y) < minSpacing,
        );
        if (!tooClose) {
          chosen.push(c);
        }
      }
      minSpacing -= 25;
    }

    const missing = count - chosen.length;
    if (missing > 0) {
      const usableW = mask.width - 360;
      for (let fallbackIdx = 0; fallbackIdx < missing; fallbackIdx++) {
        const frac = missing > 1 ? fallbackIdx / (missing - 1) : 0.5;
        let fx = Math.round(180 + frac * usableW);
        const fy = 320 + (fallbackIdx % 3) * 95;
        for (let shift = 0; shift < 8; shift++) {
          const tooClose = chosen.some((p) => Math.hypot(p.x - fx, p.y - fy) < 64);
          if (!tooClose) break;
          fx = Math.max(
            180,
            Math.min(
              mask.width - 180,
              fx + (shift % 2 === 0 ? 1 : -1) * 52 * (Math.floor(shift / 2) + 1),
            ),
          );
        }
        // Safe fallback carving: preserve indestructible rock and wooden bridges
        TerrainGenerator.fillEllipsePreserving(mask, fx, fy - 4, 24, 26, TERRAIN_AIR);
        TerrainGenerator.fillEllipsePreserving(mask, fx, fy + WORM_HALF_H + 14, 48, 16, TERRAIN_EARTH);
        chosen.push({ x: fx, y: fy });
      }
    }

    // Classic Worms mixed placement: interleave all teams across the ENTIRE map
    // (never all-left vs all-right like Tekken!), while using snake-draft by elevation
    // so both player and AI get a fair, balanced average height & safety!
    if (teamSizes && teamSizes.length > 1) {
      const byElevation = [...chosen].sort((a, b) => a.y - b.y);
      const teamIndices = teamSizes.map((_, i) => i);
      for (let i = teamIndices.length - 1; i > 0; i--) {
        const j = rng.int(0, i);
        [teamIndices[i], teamIndices[j]] = [teamIndices[j], teamIndices[i]];
      }
      const buckets: { x: number; y: number }[][] = teamSizes.map(() => []);
      const remaining = [...teamSizes];
      let roundDir = 1;
      let cursor = 0;

      while (cursor < byElevation.length) {
        const order = roundDir === 1 ? teamIndices : [...teamIndices].reverse();
        let assignedAny = false;
        for (const tIdx of order) {
          if (remaining[tIdx] > 0 && cursor < byElevation.length) {
            buckets[tIdx].push(byElevation[cursor++]);
            remaining[tIdx]--;
            assignedAny = true;
          }
        }
        if (!assignedAny) break;
        roundDir *= -1;
      }

      // Shuffle within each team so spawn order doesn't correlate with altitude
      for (const b of buckets) {
        for (let i = b.length - 1; i > 0; i--) {
          const j = rng.int(0, i);
          [b[i], b[j]] = [b[j], b[i]];
        }
      }
      return buckets.flat();
    }

    return chosen;
  }
}
