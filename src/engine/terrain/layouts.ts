import { PRNG } from '../PRNG';
import { TERRAIN_AIR, TERRAIN_EARTH, TERRAIN_HARD, TERRAIN_ROCK, TerrainMask } from '../TerrainMask';
import { INITIAL_WATER_LEVEL, WORLD_WIDTH } from '../types';
import { ValueNoise } from './valueNoise';
import * as shapeGen from './shapes';

export function generateIslands(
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

    surfaceYs[px] = Math.max(Math.floor(195 * sy), Math.floor(wySurface * sy));
  }
  shapeGen.fillBelow(mask, surfaceYs, Math.min(h - 1, Math.floor(waterY + 90 * sy)), TERRAIN_EARTH);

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
      shapeGen.fillNoisyEllipse(mask, legX * sx, legCenterY, 26 * sx, legRy, TERRAIN_EARTH, noise);
    }
    shapeGen.fillNoisyEllipse(mask, bx * sx, by * sy, rx * sx, ry * sy, TERRAIN_EARTH, noise);
    shapeGen.fillEllipse(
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
    shapeGen.buildAnchoredWoodBridge(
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
    shapeGen.fillNoisyEllipse(mask, px * sx, py * sy, rng.range(85, 130) * sx, rng.range(24, 34) * sy, TERRAIN_EARTH, noise);
    shapeGen.fillNoisyEllipse(mask, px * sx, stemCenterY, rng.range(32, 48) * sx, stemRy, TERRAIN_EARTH, noise);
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
    shapeGen.fillNoisyEllipse(mask, cx * sx, cy * sy, rx * sx, ry * sy, TERRAIN_AIR, noise);
    caves.push({ cx, cy });

    // Carve a slanted walkable entrance tunnel from the cave out to the surface!
    const dir = i % 2 === 0 ? -1 : 1;
    const exitX = Math.max(220, Math.min(WORLD_WIDTH - 220, cx + dir * rng.range(120, 190)));
    const exitCol = Math.max(0, Math.min(w - 1, Math.round(exitX * sx)));
    const exitY = Math.max(240, surfaceYs[exitCol] / sy - 20);
    shapeGen.carveTunnel(mask, cx * sx, cy * sy, exitX * sx, exitY * sy, Math.max(2, 26 * sx));
  }

  // Link adjacent caves with a connecting underground passage when reasonably close
  for (let i = 0; i + 1 < caves.length; i++) {
    const a = caves[i];
    const b = caves[i + 1];
    if (Math.abs(b.cx - a.cx) < 780) {
      shapeGen.carveTunnel(mask, a.cx * sx, a.cy * sy, b.cx * sx, b.cy * sy, Math.max(2, 24 * sx));
    }
  }
}

export function generateCavern(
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

    ceilYs[px] = Math.max(Math.floor(72 * sy), Math.floor(ceilWY * sy));
    floorYs[px] = Math.floor(floorWY * sy);
  }

  // Row by row, which is how the mask lies in memory
  const bedrockTop = Math.max(4, Math.floor(24 * sy));
  const deepestCeil = ceilYs.reduce((a, b) => Math.max(a, b), 0);
  const highestFloor = floorYs.reduce((a, b) => Math.min(a, b), h);
  const wallBottom = waterY + 60 * sy;
  const groundBottom = waterY + 90 * sy;
  for (let y = 0; y < h; y++) {
    const row = y * w;
    if (y < bedrockTop) {
      mask.data.fill(TERRAIN_ROCK, row, row + w);
      continue;
    }
    if (y <= deepestCeil || (y >= highestFloor && y <= groundBottom)) {
      const floorRow = y <= groundBottom;
      for (let px = 0; px < w; px++) {
        if (y <= ceilYs[px] || (floorRow && y >= floorYs[px])) mask.data[row + px] = TERRAIN_EARTH;
      }
    }
    if (y < wallBottom) {
      for (let px = 0; px < w; px++) {
        const wx = px / sx;
        // Straight to the far wall: between them there is only open cave
        if (wx >= 95 && wx <= WORLD_WIDTH - 95) {
          px = Math.max(px, Math.floor((WORLD_WIDTH - 95) * sx) - 1);
          continue;
        }
        mask.data[row + px] = wx < 14 || wx > WORLD_WIDTH - 14 ? TERRAIN_ROCK : TERRAIN_EARTH;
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
      shapeGen.fillNoisyEllipse(mask, px * sx, midY, 22 * sx, colRy, TERRAIN_EARTH, noise);
    } else {
      const botY = Math.min(waterY + 20 * sy, floorYs[col] + 16 * sy);
      const midY = (py * sy + botY) * 0.5;
      const colRy = Math.max(20 * sy, (botY - py * sy) * 0.56);
      shapeGen.fillNoisyEllipse(mask, px * sx, midY, 24 * sx, colRy, TERRAIN_EARTH, noise);
    }
    shapeGen.fillNoisyEllipse(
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
  shapeGen.buildAnchoredWoodBridge(
    mask,
    (WORLD_WIDTH * 0.5 - 165) * sx,
    (WORLD_WIDTH * 0.5 + 165) * sx,
    680 * sy,
    680 * sy,
    Math.max(2, Math.round(13 * sy)),
    Math.round(95 * sx),
  );
}

export function generateFloating(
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

    // How deep the underside hangs only depends on the column
    const bottomDepth = new Float64Array(Math.max(0, maxX - minX + 1));
    for (let x = minX; x <= maxX; x++) {
      const nx = (x - cx) / Math.max(1, srx);
      bottomDepth[x - minX] = Math.abs(nx) <= 1.04
        ? Math.max(0, 1 - Math.abs(nx)) * 1.38 + noise.fbm1D((x / sx) * 0.025 + off, 3) * 0.36
        : -1;
    }
    for (let y = minY; y <= maxY && y < h; y++) {
      const rawNy = (y - cy) / Math.max(1, sry);
      const row = y * w;
      if (rawNy >= 0) {
        for (let x = minX; x <= maxX; x++) if (rawNy <= bottomDepth[x - minX]) mask.data[row + x] = TERRAIN_EARTH;
        continue;
      }
      const ny = rawNy * 1.18;
      for (let x = minX; x <= maxX; x++) {
        const nx = (x - cx) / Math.max(1, srx);
        const d = nx * nx + ny * ny;
        // The noise moves the rim by 0.24 at most: inside and outside that ring it changes nothing
        if (d > 1.241) continue;
        if (d < 0.759 || d <= 1.0 + noise.fbm2D((x / sx) * 0.014 + off, (y / sy) * 0.014 + off, 2) * 0.24) {
          mask.data[row + x] = TERRAIN_EARTH;
        }
      }
    }
    // Register the island's core as a floating anchor so intact islands stay aloft
    // while severed overhangs, cracked halves, and blasted wings collapse cleanly!
    mask.addAnchorPoint(cx, cy, Math.max(10, Math.round(Math.min(srx, sry) * 0.36)));
  }

  // Central high sanctuary island
  shapeGen.fillNoisyEllipse(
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
    shapeGen.buildAnchoredWoodBridge(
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

export function generateFortress(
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
  const tops = new Int16Array(w).fill(shapeGen.NO_GROUND);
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
    tops[px] = Math.max(Math.floor(210 * sy), Math.floor(surfaceWY * sy));
  }
  shapeGen.fillBelow(mask, tops, bottomY, TERRAIN_EARTH);
  // The rampart next to the moat is built in stone
  for (let px = 0; px < w; px++) {
    if (tops[px] === shapeGen.NO_GROUND || Math.abs(px / sx - WORLD_WIDTH * 0.5) > 285) continue;
    for (let y = tops[px]; y <= bottomY && y < tops[px] + 95 * sy; y++) mask.data[y * w + px] = TERRAIN_HARD;
  }

  // Two destructible wood assault bridges across the central moat
  for (const bridgeWY of [455, 620]) {
    shapeGen.buildAnchoredWoodBridge(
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
    shapeGen.fillNoisyEllipse(mask, bx * sx, 680 * sy, 105 * sx, 46 * sy, TERRAIN_AIR, noise);
    shapeGen.carveTunnel(mask, bx * sx, 680 * sy, (bx + side * 145) * sx, 520 * sy, Math.max(2, 24 * sx));
  }
}

export function generateTwinTowers(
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

  const tops = new Int16Array(w).fill(shapeGen.NO_GROUND);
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
    tops[px] = Math.max(Math.floor(200 * sy), Math.floor(surfaceWY * sy));
  }
  shapeGen.fillBelow(mask, tops, bottomY, TERRAIN_EARTH);

  // High and mid sky-bridges connecting the three spires
  for (const pair of [
    [520 + 165, 1200 - 175, 430],
    [1200 + 175, 1880 - 165, 430],
    [520 + 165, 1200 - 175, 650],
    [1200 + 175, 1880 - 165, 650],
  ]) {
    shapeGen.buildAnchoredWoodBridge(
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

// Mirrored slopes lead to a sheltered crossing. The anchored roof doubles as high ground.
export function generateSkyPass(
  mask: TerrainMask, rng: PRNG, noise: ValueNoise, sx: number, sy: number,
): void {
  const center = WORLD_WIDTH / 2;
  const halfGap = rng.int(285, 365);
  const crest = rng.int(315, 390);
  const offset = rng.range(0, 100);
  const bottom = Math.min(mask.height, Math.round((INITIAL_WATER_LEVEL + 90) * sy));
  const tops = new Int16Array(mask.width).fill(shapeGen.NO_GROUND);
  for (let x = 0; x < mask.width; x++) {
    const d = Math.abs((x + 0.5) / sx - center);
    const variation = noise.fbm1D(offset + d * 0.004, 3) * 32;
    if (d >= halfGap && d < center - 60) {
      const descent = Math.min(1, (d - halfGap) / 490);
      const shore = Math.max(0, (d - 985) / 155);
      const y = 714 - descent * 310 + variation + 565 * shore ** 2;
      tops[x] = Math.round(y * sy);
    }
    const u = d / (halfGap + 48);
    if (u < 1) {
      const top = crest + 66 * u ** 2 + variation;
      const base = top + 152 * Math.sqrt(1 - u ** 2);
      for (let row = Math.round(top * sy); row < Math.round(base * sy); row++) {
        mask.data[row * mask.width + x] = TERRAIN_EARTH;
      }
    }
  }
  shapeGen.fillBelow(mask, tops, bottom - 1, TERRAIN_EARTH);
  mask.addAnchorPoint(center * sx, (crest + 75) * sy, Math.max(2, Math.round(34 * sy)));
  const reach = (halfGap + 45) * sx;
  const deck = 717 * sy;
  shapeGen.buildAnchoredWoodBridge(mask, center * sx - reach, center * sx + reach,
    deck, deck, Math.max(2, Math.round(15 * sy)), Math.round(80 * sx));
}
