import { TerrainFinish } from './terrainFinish';
import type { TerrainDetailSource } from './gl/terrainDetail';
import { stampSurface } from './canvas/surfaceDetails';
import { CHUNK_SPRITE_PAD } from './canvas/chunkSprites';
import { BiomeId, getBiomeById, TopographyId } from '../data/biomes';
import { PRNG } from '../engine/PRNG';
import { TerrainGenerator } from '../engine/TerrainGenerator';
import {
  DirtyRect,
  TERRAIN_AIR,
  TERRAIN_EARTH,
  TERRAIN_HARD,
  TERRAIN_ICE,
  TERRAIN_ROCK,
  TERRAIN_SOFT,
  TERRAIN_WOOD,
  TerrainMask,
} from '../engine/TerrainMask';
import { FallingTerrainChunk, INITIAL_WATER_LEVEL, WORLD_HEIGHT } from '../engine/types';
import { assetLoader, BiomeTexturePack } from './AssetLoader';

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const num = parseInt(clean, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

// A bounded profile lets partial redraws recover the same lighting as a full rebuild.
const SHADE_DEPTH = 64;
const surfaceLight = Float32Array.from({ length: SHADE_DEPTH + 1 }, (_, d) =>
  0.76 + 0.3 * (1 - d / SHADE_DEPTH) ** 2 + (d <= 6 ? 0.21 : 0));
// The sky is often more than half the mask. Skip it four pixels at a time
// on full repaints. Start at the first occupied *row*, even on odd widths.
function firstSolidRow(mask: TerrainMask): number {
  const { data, width } = mask;
  const words = new Uint32Array(data.buffer, data.byteOffset, data.length >>> 2);
  let i = 0;
  while (i < words.length && !words[i]) i++;
  let pixel = i * 4;
  while (pixel < data.length && data[pixel] === TERRAIN_AIR) pixel++;
  return Math.floor(pixel / width);
}

/**
 * Soften the stair steps of the binary silhouette. The world is drawn 1.4x enlarged on a 2K
 * monitor and up to 2.8x on Retina, so each one-pixel step of the ink outline read as a
 * jagged stair. Air pixels in the inner corner of a step take part of the outline ink, and
 * the outer corners of the solid lose part of theirs. Straight edges stay untouched (one
 * opposite side and two opposite diagonals score exactly 1/3). Visual only: collision,
 * aiming and craters keep the exact mask.
 */
export function antialiasSilhouette(
  data: Uint8Array, px: Uint8ClampedArray, w: number, h: number,
  x0: number, y0: number, x1: number, y1: number,
): void {
  const top = Math.max(1, y0), bottom = Math.min(h - 2, y1);
  const left = Math.max(1, x0), right = Math.min(w - 2, x1);
  for (let y = top; y <= bottom; y++) {
    const row = y * w;
    for (let x = left; x <= right; x++) {
      const i = row + x;
      const solid = data[i] !== TERRAIN_AIR;
      const l = data[i - 1] !== TERRAIN_AIR, r = data[i + 1] !== TERRAIN_AIR;
      const u = data[i - w] !== TERRAIN_AIR, d = data[i + w] !== TERRAIN_AIR;
      if (l === solid && r === solid && u === solid && d === solid) continue;
      const sides = +(l !== solid) + +(r !== solid) + +(u !== solid) + +(d !== solid);
      const corners = +((data[i - w - 1] !== TERRAIN_AIR) !== solid) + +((data[i - w + 1] !== TERRAIN_AIR) !== solid)
        + +((data[i + w - 1] !== TERRAIN_AIR) !== solid) + +((data[i + w + 1] !== TERRAIN_AIR) !== solid);
      const share = Math.min(solid ? .5 : .6, ((sides + corners * .5) / 6 - 1 / 3) * 2.4);
      if (share <= 0) continue;
      const p = i << 2;
      if (solid) {
        px[p + 3] = 255 - Math.round(255 * share);
      } else {
        px[p] = 20;
        px[p + 1] = 20;
        px[p + 2] = 22;
        px[p + 3] = Math.round(255 * share);
      }
    }
  }
}

const LUT_SIZE = 256;
const SIN_LUT = new Float32Array(LUT_SIZE);
for (let i = 0; i < LUT_SIZE; i++) {
  SIN_LUT[i] = Math.sin((i / LUT_SIZE) * Math.PI * 2);
}

interface BiomePalette {
  soilR: number;
  soilG: number;
  soilB: number;
  darkR: number;
  darkG: number;
  darkB: number;
  speckR: number;
  speckG: number;
  speckB: number;
  speckMixR: number;
  speckMixG: number;
  speckMixB: number;
  crustR: number;
  crustG: number;
  crustB: number;
  edgeR: number;
  edgeG: number;
  edgeB: number;
  rockR: number;
  rockG: number;
  rockB: number;
  rockHiR: number;
  rockHiG: number;
  rockHiB: number;
  rockDarkR: number;
  rockDarkG: number;
  rockDarkB: number;
  softR: number;
  softG: number;
  softB: number;
  hardR: number;
  hardG: number;
  hardB: number;
  scorchR: number;
  scorchG: number;
  scorchB: number;
  isVolcano: boolean;
}

function buildPalette(biomeId: BiomeId): BiomePalette {
  const biome = getBiomeById(biomeId);
  const [soilR, soilG, soilB] = hexToRgb(biome.soilBase);
  const [darkR, darkG, darkB] = hexToRgb(biome.soilDark);
  const [speckR, speckG, speckB] = hexToRgb(biome.soilSpeck);
  const [crustR, crustG, crustB] = hexToRgb(biome.crustTop);
  const [edgeR, edgeG, edgeB] = hexToRgb(biome.crustEdge);
  const [rockR, rockG, rockB] = hexToRgb(biome.indestructibleColor);
  const [rockHiR, rockHiG, rockHiB] = hexToRgb(biome.indestructibleHighlight);
  const [scorchR, scorchG, scorchB] = hexToRgb(biome.scorchColor);
  const isVolcano = biomeId === 'cinnabar_volcano';
  const isSnow = biomeId === 'seafoam_islands';

  return {
    soilR,
    soilG,
    soilB,
    darkR,
    darkG,
    darkB,
    speckR,
    speckG,
    speckB,
    speckMixR: (soilR * 0.65 + speckR * 0.35) | 0,
    speckMixG: (soilG * 0.65 + speckG * 0.35) | 0,
    speckMixB: (soilB * 0.65 + speckB * 0.35) | 0,
    crustR,
    crustG,
    crustB,
    edgeR,
    edgeG,
    edgeB,
    rockR,
    rockG,
    rockB,
    rockHiR,
    rockHiG,
    rockHiB,
    rockDarkR: Math.max(0, rockR - 14),
    rockDarkG: Math.max(0, rockG - 14),
    rockDarkB: Math.max(0, rockB - 14),
    softR: isSnow ? 241 : isVolcano ? 132 : Math.min(255, (soilR * 0.7 + 90) | 0),
    softG: isSnow ? 245 : isVolcano ? 124 : Math.min(255, (soilG * 0.7 + 84) | 0),
    softB: isSnow ? 249 : isVolcano ? 122 : Math.min(255, (soilB * 0.7 + 68) | 0),
    hardR: Math.max(36, ((darkR + rockR) * 0.48) | 0),
    hardG: Math.max(38, ((darkG + rockG) * 0.48) | 0),
    hardB: Math.max(44, ((darkB + rockB) * 0.52) | 0),
    scorchR,
    scorchG,
    scorchB,
    isVolcano,
  };
}

/**
 * Single-canvas pixel-accurate destructible terrain renderer:
 * - ONE 10.5 MB GPU canvas (no duplicate 10.5 MB rockCanvas!)
 * - ONE reusable scratch ImageData buffer (no 21 MB GC pauses on rebuild!)
 * - Dirty-rect repaint directly from TerrainMask.data so visuals ALWAYS match collision
 *   to the exact pixel across earth, rock, soft snow/ash, hard stone, ice, and wood!
 * - Zero getImageData GPU->CPU readbacks (falling chunk sprites render directly from chunk.pixels!).
 */
export class TerrainVisuals {
  readonly canvas: HTMLCanvasElement;
  readonly ctx: CanvasRenderingContext2D;
  private fullImgData: ImageData | null = null;
  private deepSoil: Uint32Array | null = null;
  private soilSource: BiomeTexturePack['soil'] = null;
  private readonly depthFromTop: Int16Array;
  // Depth of every solid pixel, for the double-resolution bake (its crust follows the slope).
  private readonly depthMap: Uint8Array;
  // The same folds before rounding to whole pixels.
  private readonly dipCurve: Float32Array;
  private readonly driftCurve: Float32Array;
  private detail: TerrainDetailSource | null = null;
  private readonly crustDepth: Uint8Array;
  private readonly xWaveLut: Int8Array;
  // World-space offsets, shared by full, partial and detached-chunk painting.
  private readonly strataDip: Int8Array;
  private readonly strataDrift: Int8Array;
  private readonly scorchMap: Uint8Array; // 0..255 blast scorch intensity per pixel
  private palette: BiomePalette;
  private biomeId: BiomeId = 'kanto_meadow';
  private texturePack: BiomeTexturePack = {
    soil: null,
    rock: null,
    soft: null,
    hard: null,
    crust: null,
  };
  private renderedTextureMask: number = 0;
  private lastSeed: number = 0;
  private chunkCanvasPool: HTMLCanvasElement[] = [];
  private firstPartialTextureAt: number = 0;
  readonly finish = new TerrainFinish();
  visualVersion: number = 0;

  private computeTextureMask(pack: BiomeTexturePack): number {
    return (
      (pack.soil ? 1 : 0) |
      (pack.rock ? 2 : 0) |
      (pack.soft ? 4 : 0) |
      (pack.hard ? 8 : 0) |
      (pack.crust ? 16 : 0)
    );
  }

  /**
   * Coalesces the 5 biome textures into ONE single terrain rebuild instead of 5 x 20ms rebuilds!
   * Triggers immediately once all 5 textures are ready (mask === 31), or after a 450ms grace
   * window if any texture fails to load.
   */
  needsTextureRefresh(): boolean {
    if (this.renderedTextureMask === 31) return false;
    const pack = assetLoader.getBiomeTextures(this.biomeId);
    this.texturePack = pack;
    const mask = this.computeTextureMask(pack);
    if (mask === this.renderedTextureMask) return false;
    if (mask === 31) {
      this.firstPartialTextureAt = 0;
      return true;
    }
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (this.firstPartialTextureAt === 0) {
      this.firstPartialTextureAt = now;
      return false;
    }
    if (now - this.firstPartialTextureAt >= 450) {
      this.firstPartialTextureAt = 0;
      return true;
    }
    return false;
  }

  dispose(): void {
    this.finish.release();
    this.canvas.width = 0;
    this.canvas.height = 0;
    this.fullImgData = null;
    this.deepSoil = this.soilSource = null;
    for (const c of this.chunkCanvasPool) {
      c.width = 0;
      c.height = 0;
    }
    this.chunkCanvasPool.length = 0;
    this.fossilTiles.length = 0;
  }

  constructor(width: number, height: number) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = width;
    this.canvas.height = height;
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('Could not acquire 2D context for TerrainVisuals');
    this.ctx = ctx;

    this.depthFromTop = new Int16Array(width);
    this.depthMap = new Uint8Array(width * height);
    this.crustDepth = new Uint8Array(width);
    this.xWaveLut = new Int8Array(width);
    this.strataDip = new Int8Array(width);
    this.dipCurve = new Float32Array(width);
    this.driftCurve = new Float32Array(height);
    this.strataDrift = new Int8Array(height);
    this.scorchMap = new Uint8Array(width * height);
    this.palette = buildPalette('kanto_meadow');
  }

  private shadeMaterialPixel(
    px: Uint8ClampedArray,
    pIdx: number,
    x: number,
    y: number,
    mat: number,
    d: number,
    isBorder: boolean,
    scorch: number,
  ): void {
    const p = this.palette;

    if (isBorder) {
      px[pIdx] = 20;
      px[pIdx + 1] = 20;
      px[pIdx + 2] = 22;
      px[pIdx + 3] = 255;
      return;
    }

    let r: number;
    let g: number;
    let b: number;
    const pack = this.texturePack;

    if (mat === TERRAIN_ROCK) {
      const rockTile = pack.rock;
      if (rockTile) {
        const tx = x & (rockTile.width - 1);
        const ty = y & (rockTile.height - 1);
        const tIdx = (ty * rockTile.width + tx) << 2;
        const td = rockTile.data;
        r = td[tIdx];
        g = td[tIdx + 1];
        b = td[tIdx + 2];
      } else if (((x * 7 + y * 13) & 31) < 3) {
        r = p.rockHiR;
        g = p.rockHiG;
        b = p.rockHiB;
      } else if (((x + y) >> 3) & 1) {
        r = p.rockR;
        g = p.rockG;
        b = p.rockB;
      } else {
        r = p.rockDarkR;
        g = p.rockDarkG;
        b = p.rockDarkB;
      }
      // Rock is indestructible: no blast scorch
      px[pIdx] = r;
      px[pIdx + 1] = g;
      px[pIdx + 2] = b;
      px[pIdx + 3] = 255;
      return;
    } else if (mat === TERRAIN_WOOD) {
      // Plank rows are counted down from the surface: on a sloped bridge the seams run along it.
      // Rows of the world made horizontal seams cross the deck in a staircase. Kept in step with
      // the 2x wood in gl/terrainDetail.ts.
      const plankRow = (d >> 3) & 1;
      const edge = x % 20;
      const nail = (edge === 4 || edge === 5 || edge === 15 || edge === 16) && (d === 6 || d === 7);
      const grain = Math.sin(x * 0.14 + Math.sin(y * 0.32) * 1.8) * 11 + Math.sin(x * 0.04 + plankRow * 2.1) * 6;
      const seam = (d & 7) === 0;
      const wood = edge < 2 || seam ? 64 : edge === 2 || d === 4 ? 196 : 162 + grain - Math.min(54, d * 2.5);
      r = Math.max(0, Math.min(255, nail ? 228 : wood));
      g = Math.max(0, Math.min(255, nail ? 213 : wood * 0.6));
      b = Math.max(0, Math.min(255, nail ? 170 : wood * 0.3));
    } else if (mat === TERRAIN_ICE) {
      const facetA = Math.sin(x * 0.075 + y * 0.11) * Math.cos(x * 0.05 - y * 0.085);
      const sheen = ((x + y * 2) & 31) < 5;
      const glint = ((x * 11 - y * 7) & 63) < 2 || facetA > 0.76;
      const subsurface = Math.min(1, d / 38);
      r = glint ? 242 : sheen ? 196 : Math.round(138 - subsurface * 34 + facetA * 20);
      g = glint ? 252 : sheen ? 238 : Math.round(218 - subsurface * 24 + facetA * 18);
      b = glint ? 255 : sheen ? 255 : Math.round(252 - subsurface * 8 + facetA * 8);
    } else if (mat === TERRAIN_SOFT) {
      const softTile = pack.soft;
      if (softTile) {
        const tx = x & (softTile.width - 1);
        const ty = y & (softTile.height - 1);
        const tIdx = (ty * softTile.width + tx) << 2;
        const td = softTile.data;
        r = td[tIdx];
        g = td[tIdx + 1];
        b = td[tIdx + 2];
      } else {
        const hash = ((x * 2654435761 + y * 1597334677) >>> 0) & 31;
        const shade = hash < 5 ? -16 : hash > 27 ? 12 : 0;
        r = Math.max(0, Math.min(255, p.softR + shade));
        g = Math.max(0, Math.min(255, p.softG + shade));
        b = Math.max(0, Math.min(255, p.softB + shade));
      }
    } else if (mat === TERRAIN_HARD) {
      const hardTile = pack.hard;
      if (hardTile) {
        const tx = x & (hardTile.width - 1);
        const ty = y & (hardTile.height - 1);
        const tIdx = (ty * hardTile.width + tx) << 2;
        const td = hardTile.data;
        r = td[tIdx];
        g = td[tIdx + 1];
        b = td[tIdx + 2];
      } else {
        const brickSeam = ((y + ((x >> 4) & 1) * 5) & 15) === 0 || (x & 31) === 0;
        const facet = (((x >> 3) + (y >> 3)) & 1) === 0 ? 12 : -8;
        const delta = brickSeam ? -24 : facet;
        r = Math.max(18, Math.min(255, p.hardR + delta));
        g = Math.max(18, Math.min(255, p.hardG + delta));
        b = Math.max(22, Math.min(255, p.hardB + delta));
      }
    } else {
      // TERRAIN_EARTH with illustrated soil texture + organic hanging biome crust!
      const soilTile = pack.soil;
      const crustTile = pack.crust;

      if (soilTile) {
        const tx = (x + this.strataDrift[y]) & (soilTile.width - 1);
        const ty = (y + this.strataDip[x]) & (soilTile.height - 1);
        const tIdx = (ty * soilTile.width + tx) << 2;
        const td = soilTile.data;
        r = td[tIdx];
        g = td[tIdx + 1];
        b = td[tIdx + 2];
      } else {
        const yWaveBase = (y * 2) & 255;
        const band = SIN_LUT[(yWaveBase + this.xWaveLut[x < this.xWaveLut.length ? x : 0]) & 255];
        const hash = ((x * 374761393 + y * 668265263) ^ (x * y)) >>> 0;
        const isSpeck = (hash & 63) < 3;
        const isCrack =
          p.isVolcano &&
          Math.abs(
            SIN_LUT[((x * 2 + y * 3) >> 1) & 255] +
              SIN_LUT[((x * 4 - y * 2) >> 1) & 255],
          ) < 0.05;

        if (isCrack) {
          r = p.speckR;
          g = p.speckG;
          b = p.speckB;
        } else if (isSpeck) {
          r = p.speckMixR;
          g = p.speckMixG;
          b = p.speckMixB;
        } else if (band > 0.35) {
          r = p.darkR;
          g = p.darkG;
          b = p.darkB;
        } else {
          r = p.soilR;
          g = p.soilG;
          b = p.soilB;
        }
      }

      // Composite living biome crust (grass tufts, snow icicles, volcanic embers, ghostly moss) over undamaged tops!
      if (scorch === 0) {
        if (crustTile && d >= 1 && d <= crustTile.height) {
          const cx = x & (crustTile.width - 1);
          const cy = d - 1;
          const cIdx = (cy * crustTile.width + cx) << 2;
          const cd = crustTile.data;
          const ca = cd[cIdx + 3];
          if (ca >= 250) {
            r = cd[cIdx];
            g = cd[cIdx + 1];
            b = cd[cIdx + 2];
          } else if (ca > 12) {
            const invA = 255 - ca;
            r = (cd[cIdx] * ca + r * invA) >> 8;
            g = (cd[cIdx + 1] * ca + g * invA) >> 8;
            b = (cd[cIdx + 2] * ca + b * invA) >> 8;
          } else if (d <= 10) {
            // Fill any tiny transparent gap at the very top rim of the crust strip with biome crust color
            r = p.crustR;
            g = p.crustG;
            b = p.crustB;
          }
        } else if (!crustTile) {
          const maxCrust = this.crustDepth[x < this.crustDepth.length ? x : 0];
          if (d <= maxCrust) {
            const isLowerLip = d >= maxCrust - 2;
            const bladeShade = ((x * 3 + d) & 7) === 0 ? 14 : 0;
            r = Math.min(255, (isLowerLip ? p.edgeR : p.crustR) + bladeShade);
            g = Math.min(255, (isLowerLip ? p.edgeG : p.crustG) + bladeShade);
            b = Math.min(255, (isLowerLip ? p.edgeB : p.crustB) + bladeShade);
          }
        }
      }
    }

    if (mat !== TERRAIN_WOOD) {
      const light = surfaceLight[Math.min(SHADE_DEPTH, d)];
      r *= light;
      g *= light;
      b = b * light + (1 - light) * 55;
    }

    // Material-aware blast scorching (ice cracks pale-blue, wood chars dark charcoal, earth uses biome scorch)
    if (scorch > 0) {
      const alpha = scorch / 255;
      const inv = 1 - alpha;
      if (mat === TERRAIN_ICE) {
        r = (r * inv + 224 * alpha) | 0;
        g = (g * inv + 242 * alpha) | 0;
        b = (b * inv + 254 * alpha) | 0;
      } else if (mat === TERRAIN_WOOD) {
        r = (r * inv + 34 * alpha) | 0;
        g = (g * inv + 22 * alpha) | 0;
        b = (b * inv + 16 * alpha) | 0;
      } else {
        r = (r * inv + p.scorchR * alpha) | 0;
        g = (g * inv + p.scorchG * alpha) | 0;
        b = (b * inv + p.scorchB * alpha) | 0;
      }
    }

    px[pIdx] = r;
    px[pIdx + 1] = g;
    px[pIdx + 2] = b;
    px[pIdx + 3] = 255;
  }

  // Most earth pixels lie below the light falloff. Store their final RGBA as a single word.
  private prepareDetail(mask: TerrainMask): void {
    const images = assetLoader.getBiomeTextureImages(this.biomeId);
    const { crustR, crustG, crustB } = this.palette;
    const last = this.detail;
    // Same map and pictures: keep the object, so the GPU textures are not uploaded again.
    if (images && last && last.mask === mask && last.seed === this.lastSeed && last.images.soil === images.soil) return;
    this.detail = images && {
      seed: this.lastSeed,
      mask, images, depth: this.depthMap, drift: this.driftCurve, dip: this.dipCurve, crust: [crustR, crustG, crustB],
    };
  }

  /** Native pictures and depths for the 2x bake. A new object per full repaint, null until loaded. */
  get detailSource(): TerrainDetailSource | null { return this.detail; }

  private prepareDeepSoil(): void {
    const tile = this.texturePack.soil;
    if (tile === this.soilSource) return;
    this.soilSource = tile;
    this.deepSoil = null;
    if (!tile) return;
    const shaded = new Uint8ClampedArray(tile.data.length);
    const light = surfaceLight[SHADE_DEPTH];
    for (let i = 0; i < shaded.length; i += 4) {
      shaded[i] = tile.data[i] * light;
      shaded[i + 1] = tile.data[i + 1] * light;
      shaded[i + 2] = tile.data[i + 2] * light + (1 - light) * 55;
      shaded[i + 3] = 255;
    }
    this.deepSoil = new Uint32Array(shaded.buffer);
  }

  rebuildFromMask(mask: TerrainMask, biomeId: BiomeId, seed: number, preserveScorch: boolean = false): void {
    this.biomeId = biomeId;
    this.lastSeed = seed;
    this.palette = buildPalette(biomeId);
    this.texturePack = assetLoader.getBiomeTextures(biomeId);
    this.renderedTextureMask = this.computeTextureMask(this.texturePack);
    this.prepareDeepSoil();

    const w = mask.width;
    const h = mask.height;
    const data = mask.data;
    if (!preserveScorch) {
      this.scorchMap.fill(0);
    }

    // Reuse a SINGLE scratch ImageData across rebuilds (eliminates 21 MB GC pauses!)
    if (!this.fullImgData || this.fullImgData.width !== w || this.fullImgData.height !== h) {
      this.fullImgData = this.ctx.createImageData(w, h);
    }
    const imgData = this.fullImgData;
    const px = imgData.data;

    const rng = new PRNG(seed ^ 0x51a7);
    const depth = this.depthFromTop;
    const depthMap = this.depthMap;
    const crust = this.crustDepth;
    const xWave = this.xWaveLut;

    const first = firstSolidRow(mask);
    // Clear stale pixels after a restart on a lower island.
    px.fill(0, 0, first * w * 4);
    depth.fill(first ? 0 : 999);

    // Low-frequency folds keep the painted root and stone clusters from
    // repeating on a 256 px grid. Keep the surface strip on the collision edge.
    const phase = (seed & 255) * Math.PI / 128;
    for (let y = 0; y < h; y++) {
      this.driftCurve[y] = 33 * Math.sin(y * .008 + phase) + 7 * Math.sin(y * .021);
      this.strataDrift[y] = Math.round(this.driftCurve[y]);
    }
    for (let x = 0; x < w; x++) {
      this.dipCurve[x] = 28 * Math.sin(x * .009 - phase) + 8 * Math.sin(x * .023 + phase);
      this.strataDip[x] = Math.round(this.dipCurve[x]);
      const tuft = Math.sin(x * 0.085) * 4 + Math.sin(x * 0.24) * 3.5 + rng.next() * 3;
      crust[x] = Math.max(8, Math.min(22, (12 + tuft) | 0));
      xWave[x] = Math.round(Math.sin(x * 0.02) * 14);
    }

    const scorchMap = this.scorchMap;
    const soil = this.deepSoil;
    const stride = this.soilSource?.width ?? 1;
    const yMask = (this.soilSource?.height ?? 1) - 1;
    const words = new Uint32Array(px.buffer, px.byteOffset, px.byteLength / 4);
    for (let y = first; y < h; y++) {
      const rowOff = y * w;
      const drift = this.strataDrift[y];
      const yBelow3 = y + 3 < h ? (y + 3) * w : -1;
      for (let x = 0; x < w; x++) {
        const idx = rowOff + x;
        const mat = data[idx];
        const pIdx = idx << 2;
        if (mat === TERRAIN_AIR) {
          depth[x] = 0;
          px[pIdx + 3] = 0;
          continue;
        }
        const d = ++depth[x];
        depthMap[idx] = d < 255 ? d : 255;
        const isBorder =
          d <= 3 ||
          (yBelow3 >= 0 && data[yBelow3 + x] === TERRAIN_AIR) ||
          (x >= 3 && data[idx - 3] === TERRAIN_AIR) ||
          (x + 3 < w && data[idx + 3] === TERRAIN_AIR);
        if (soil && mat === TERRAIN_EARTH && d >= SHADE_DEPTH && !isBorder && !scorchMap[idx]) {
          const ty = (y + this.strataDip[x]) & yMask;
          words[idx] = soil[ty * stride + ((x + drift) & (stride - 1))];
          continue;
        }
        this.shadeMaterialPixel(px, pIdx, x, y, mat, d, isBorder, preserveScorch ? scorchMap[idx] : 0);
      }
    }

    antialiasSilhouette(data, px, w, h, 0, first - 1, w - 1, h - 1);
    this.ctx.putImageData(imgData, 0, 0);
    this.stampBuriedFossils(mask, seed);
    stampSurface(this.ctx, mask, biomeId, this.scorchMap);
    this.prepareDetail(mask);
    this.finish.invalidate();
    this.visualVersion++;
  }

  /**
   * Re-paints terrain seamlessly when HD biome textures finish loading asynchronously,
   * preserving any craters and blast scorch marks already carved into the battlefield.
   */
  repaintWithTextures(mask: TerrainMask): void {
    this.rebuildFromMask(mask, this.biomeId, this.lastSeed, true);
  }

  /**
   * Pixel-perfect dirty-rect sync directly from TerrainMask.data!
   * Guarantees 100% visual-to-collision fidelity for ALL materials (soft, hard, ice, wood, rock, earth),
   * craters, Hyper Beam, Dig, chunk detachment, and chunk re-welding — with ZERO GPU->CPU readbacks!
   */
  syncRegionFromMask(
    mask: TerrainMask,
    rect: DirtyRect,
    applyBlastScorch: boolean = false,
  ): void {
    const w = mask.width;
    const h = mask.height;
    const data = mask.data;
    const pad = 16;
    const sx = Math.max(0, Math.floor(rect.minX) - pad);
    const sy = Math.max(0, Math.floor(rect.minY) - 22);
    const ex = Math.min(w - 1, Math.ceil(rect.maxX) + pad);
    const ey = Math.min(h - 1, Math.ceil(rect.maxY) + SHADE_DEPTH);
    const sw = ex - sx + 1;
    const sh = ey - sy + 1;
    if (sw <= 0 || sh <= 0) return;

    if (!this.fullImgData || this.fullImgData.width !== w || this.fullImgData.height !== h) {
      this.fullImgData = this.ctx.createImageData(w, h);
    }
    const px = this.fullImgData.data;
    const scorchMap = this.scorchMap;
    const soil = this.deepSoil;
    const stride = this.soilSource?.width ?? 1;
    const yMask = (this.soilSource?.height ?? 1) - 1;
    const words = new Uint32Array(px.buffer, px.byteOffset, px.byteLength / 4);

    // Seed each column once instead of walking up to 34 pixels for every soil pixel.
    const depth = this.depthFromTop;
    const depthMap = this.depthMap;
    for (let x = sx; x <= ex; x++) {
      let d = 0;
      while (d < SHADE_DEPTH && d < sy && data[(sy - 1 - d) * w + x] !== TERRAIN_AIR) d++;
      depth[x] = d === sy ? 999 : d;
    }
    for (let y = sy; y <= ey; y++) {
      const rowOff = y * w;
      const drift = this.strataDrift[y];
      const yAbove6 = y >= 6 ? (y - 6) * w : -1;
      const yBelow3 = y + 3 < h ? (y + 3) * w : -1;
      const yBelow6 = y + 6 < h ? (y + 6) * w : -1;

      for (let x = sx; x <= ex; x++) {
        const idx = rowOff + x;
        const mat = data[idx];
        const pIdx = idx << 2;
        if (mat === TERRAIN_AIR) {
          px[pIdx + 3] = 0;
          scorchMap[idx] = 0;
          depth[x] = 0;
          continue;
        }
        const d = ++depth[x];
        depthMap[idx] = d < 255 ? d : 255;
        const border = d <= 3 ||
          (yBelow3 >= 0 && data[yBelow3 + x] === TERRAIN_AIR) ||
          (x >= 3 && data[idx - 3] === TERRAIN_AIR) ||
          (x + 3 < w && data[idx + 3] === TERRAIN_AIR);

        if (applyBlastScorch && mat !== TERRAIN_ROCK &&
            y >= rect.minY - 6 && y <= rect.maxY + 6 && x >= rect.minX - 6 && x <= rect.maxX + 6) {
          const nearAir6 =
            border ||
            (yAbove6 >= 0 && data[yAbove6 + x] === TERRAIN_AIR) ||
            (yBelow6 >= 0 && data[yBelow6 + x] === TERRAIN_AIR) ||
            (x >= 6 && data[idx - 6] === TERRAIN_AIR) ||
            (x + 6 < w && data[idx + 6] === TERRAIN_AIR);
          if (nearAir6) {
            scorchMap[idx] = Math.max(scorchMap[idx], border ? 220 : 125);
          }
        }

        if (soil && mat === TERRAIN_EARTH && d >= SHADE_DEPTH && !border && !scorchMap[idx]) {
          const ty = (y + this.strataDip[x]) & yMask;
          words[idx] = soil[ty * stride + ((x + drift) & (stride - 1))];
          continue;
        }
        this.shadeMaterialPixel(px, pIdx, x, y, mat, d, border, scorchMap[idx]);
      }
    }

    antialiasSilhouette(data, px, w, h, sx, sy, ex, ey);
    // Put ONLY the small dirty rectangle onto the terrain canvas!
    this.ctx.putImageData(this.fullImgData, 0, 0, sx, sy, sw, sh);
    this.ctx.save();
    this.ctx.beginPath();
    this.ctx.rect(sx, sy, sw, sh);
    this.ctx.clip();
    this.stampBuriedFossils(mask, this.lastSeed, sx, sy, ex, ey);
    stampSurface(this.ctx, mask, this.biomeId, scorchMap, sx, sy, ex, ey);
    this.ctx.restore();
    this.finish.invalidate(sx, sy, sw, sh);
    this.visualVersion++;
  }

  /** A pooled canvas for a chunk sprite; hand it back with releaseChunkSprite. */
  takeChunkCanvas(): HTMLCanvasElement {
    return this.chunkCanvasPool.pop() ?? document.createElement('canvas');
  }

  /**
   * Fallback chunk sprite shaded from chunk.pixels at 1x, for slabs whose picture could not be
   * lifted from the terrain (see liftSlabSprite). Same layout: box plus CHUNK_SPRITE_PAD.
   */
  buildChunkSprite(chunk: FallingTerrainChunk): HTMLCanvasElement | null {
    if (typeof document === 'undefined') return null;
    const { width, height, pixels, originX, originY } = chunk;
    if (width <= 0 || height <= 0 || pixels.length !== width * height) return null;

    const sprite = this.takeChunkCanvas();
    sprite.width = width + CHUNK_SPRITE_PAD * 2;
    sprite.height = height + CHUNK_SPRITE_PAD * 2;
    const sCtx = sprite.getContext('2d');
    if (!sCtx) return null;

    const img = sCtx.createImageData(width, height);
    const out = img.data;

    for (let ly = 0; ly < height; ly++) {
      const rowOff = ly * width;
      const wy = originY + ly;
      for (let lx = 0; lx < width; lx++) {
        const mat = pixels[rowOff + lx];
        if (mat === TERRAIN_AIR) continue;
        const isBorder =
          ly < 2 ||
          ly >= height - 2 ||
          lx < 2 ||
          lx >= width - 2 ||
          pixels[(ly - 2) * width + lx] === TERRAIN_AIR ||
          pixels[(ly + 2) * width + lx] === TERRAIN_AIR ||
          pixels[rowOff + lx - 2] === TERRAIN_AIR ||
          pixels[rowOff + lx + 2] === TERRAIN_AIR;
        const pIdx = (rowOff + lx) << 2;
        this.shadeMaterialPixel(out, pIdx, originX + lx, wy, mat, ly + 1, isBorder, 0);
      }
    }

    sCtx.putImageData(img, CHUNK_SPRITE_PAD, CHUNK_SPRITE_PAD);
    return sprite;
  }

  releaseChunkSprite(sprite: HTMLCanvasElement): void {
    if (this.chunkCanvasPool.length < 12) {
      this.chunkCanvasPool.push(sprite);
    }
  }

  private readonly fossilTiles: HTMLCanvasElement[] = [];

  private fossilSprite(kind: number): HTMLCanvasElement {
    const cached = this.fossilTiles[kind];
    if (cached) return cached;
    const tile = document.createElement('canvas');
    tile.width = tile.height = 40;
    const ctx = tile.getContext('2d')!;
    ctx.translate(20, 20);
    if (kind === 0) {
      ctx.strokeStyle = '#E2D5B5';
      ctx.lineWidth = 3;
      ctx.beginPath();
      for (let a = 0; a < Math.PI * 3.5; a += 0.45) {
        const r = 2 + a * 1.3;
        const sx = Math.cos(a) * r;
        const sy = Math.sin(a) * r;
        if (a === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      }
      ctx.stroke();
    } else if (kind === 1) {
      ctx.fillStyle = '#E5E7EB';
      ctx.fillRect(-11, -3, 22, 6);
      ctx.beginPath();
      ctx.arc(-12, -3, 3.8, 0, Math.PI * 2);
      ctx.arc(-12, 3, 3.8, 0, Math.PI * 2);
      ctx.arc(12, -3, 3.8, 0, Math.PI * 2);
      ctx.arc(12, 3, 3.8, 0, Math.PI * 2);
      ctx.fill();
    } else if (kind === 2) {
      ctx.fillStyle = '#991B1B';
      ctx.beginPath();
      ctx.arc(0, 0, 10, Math.PI, 0);
      ctx.fill();
      ctx.fillStyle = '#CBD5E1';
      ctx.beginPath();
      ctx.arc(0, 0, 10, 0, Math.PI);
      ctx.fill();
      ctx.strokeStyle = '#1E293B';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-10, 0);
      ctx.lineTo(10, 0);
      ctx.stroke();
      ctx.fillStyle = '#F8FAFC';
      ctx.beginPath();
      ctx.arc(0, 0, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.fillStyle = '#F59E0B';
      ctx.strokeStyle = '#78350F';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(0, -11);
      ctx.lineTo(8, -2);
      ctx.lineTo(5, 10);
      ctx.lineTo(-6, 9);
      ctx.lineTo(-9, -1);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    this.fossilTiles[kind] = tile;
    return tile;
  }

  private stampBuriedFossils(mask: TerrainMask, seed: number,
    left = 0, top = 0, right = mask.width - 1, bottom = mask.height - 1): void {
    const rng = new PRNG(seed ^ 0x99f05);
    const ctx = this.ctx;
    ctx.save();
    ctx.globalCompositeOperation = 'source-atop';
    ctx.globalAlpha = 0.55;

    for (let attempt = 0; attempt < 28; attempt++) {
      const fx = Math.floor(rng.range(180, mask.width - 180));
      const fy = Math.floor(rng.range(260, mask.height - 130));
      const rot = rng.range(-0.6, 0.6);
      // Preserve the seed sequence, skip tests and canvas work beyond the rotated 40px tile.
      if (fx + 29 < left || fy + 29 < top || fx - 29 > right || fy - 29 > bottom) continue;
      if (
        mask.get(fx, fy) !== 1 ||
        !mask.isSolid(fx, fy - 24) ||
        !mask.isSolid(fx, fy + 16) ||
        !mask.isSolid(fx - 16, fy) ||
        !mask.isSolid(fx + 16, fy)
      ) {
        continue;
      }
      const kind = (attempt & 3) as 0 | 1 | 2 | 3;
      const cos = Math.cos(rot);
      const sin = Math.sin(rot);
      ctx.setTransform(cos, sin, -sin, cos, fx, fy);

      const fossilImg = assetLoader.getFossil(kind);
      if (fossilImg && fossilImg.naturalWidth > 0) {
        ctx.drawImage(fossilImg, -20, -20, 40, 40);
      } else {
        ctx.drawImage(this.fossilSprite(kind), -20, -20);
      }
    }

    ctx.restore();
  }
}

const MAX_THUMB_CACHE = 48;
const mapThumbCache = new Map<string, HTMLCanvasElement>();
let thumbScratchCanvas: HTMLCanvasElement | null = null;
let thumbScratchCtx: CanvasRenderingContext2D | null = null;
let thumbScratchImg: ImageData | null = null;

function getCachedMapThumb(key: string): HTMLCanvasElement | undefined {
  const hit = mapThumbCache.get(key);
  if (!hit) return undefined;
  mapThumbCache.delete(key);
  mapThumbCache.set(key, hit);
  return hit;
}

function putCachedMapThumb(key: string, snap: HTMLCanvasElement): void {
  mapThumbCache.delete(key);
  mapThumbCache.set(key, snap);
  if (mapThumbCache.size > MAX_THUMB_CACHE) {
    const oldestKey = mapThumbCache.keys().next().value;
    if (oldestKey !== undefined) {
      const oldest = mapThumbCache.get(oldestKey);
      if (oldest) oldest.width = 0;
      mapThumbCache.delete(oldestKey);
    }
  }
}

/**
 * Renders a fast, seed-accurate miniature preview of any map directly onto a small Canvas
 * using a scaled-down TerrainMask(w, h) (~26 KB instead of 2.6 MB!) with all biome materials.
 * Avoids GPU-to-CPU getImageData readbacks and caches rendered thumbnails in an LRU map.
 */
export function renderMapThumbnail(
  canvas: HTMLCanvasElement,
  biomeId: BiomeId,
  topography: TopographyId,
  seed: number,
): void {
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) return;

  const w = canvas.width;
  const h = canvas.height;
  if (w <= 0 || h <= 0) return;

  const panorama = assetLoader.getBiomeBackgroundLayer(biomeId, 'sky');
  const pack = assetLoader.getBiomeTextures(biomeId);
  const texMask =
    (panorama ? 1 : 0) |
    (pack.soil ? 2 : 0) |
    (pack.rock ? 4 : 0) |
    (pack.soft ? 8 : 0) |
    (pack.hard ? 16 : 0);
  const cacheKey = `${biomeId}|${topography}|${seed}|${w}x${h}|${texMask}`;
  const cached = getCachedMapThumb(cacheKey);
  if (cached) {
    ctx.drawImage(cached, 0, 0);
    return;
  }

  const biome = getBiomeById(biomeId);
  const p = buildPalette(biomeId);

  const skyGrad = ctx.createLinearGradient(0, 0, 0, h);
  skyGrad.addColorStop(0, biome.skyTop);
  skyGrad.addColorStop(1, biome.skyBottom);
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, w, h);

  if (panorama) ctx.drawImage(panorama, 0, 0, w, h);

  const mask = new TerrainMask(w, h);
  TerrainGenerator.generate(mask, biomeId, topography, seed ^ 0xa5a5a5a5);

  if (typeof document !== 'undefined') {
    if (!thumbScratchCanvas) {
      thumbScratchCanvas = document.createElement('canvas');
      thumbScratchCtx = thumbScratchCanvas.getContext('2d');
    }
    if (thumbScratchCanvas && thumbScratchCtx) {
      if (thumbScratchCanvas.width !== w || thumbScratchCanvas.height !== h) {
        thumbScratchCanvas.width = w;
        thumbScratchCanvas.height = h;
        thumbScratchImg = thumbScratchCtx.createImageData(w, h);
      } else if (!thumbScratchImg) {
        thumbScratchImg = thumbScratchCtx.createImageData(w, h);
      }
      const out = thumbScratchImg.data;
      out.fill(0);

      for (let py = 0; py < h; py++) {
        const rowOff = py * w;
        const rowAbove = Math.max(0, py - 2) * w;
        for (let px = 0; px < w; px++) {
          const mat = mask.data[rowOff + px];
          if (mat === TERRAIN_AIR) continue;
          const idx = (rowOff + px) << 2;
          const sx = (px * 4) & 255;
          const sy = (py * 4) & 255;
          if (mat === TERRAIN_ROCK) {
            const t = pack.rock;
            if (t) {
              const ti = ((sy & (t.height - 1)) * t.width + (sx & (t.width - 1))) << 2;
              out[idx] = t.data[ti];
              out[idx + 1] = t.data[ti + 1];
              out[idx + 2] = t.data[ti + 2];
            } else {
              out[idx] = p.rockR;
              out[idx + 1] = p.rockG;
              out[idx + 2] = p.rockB;
            }
          } else if (mat === TERRAIN_HARD) {
            const t = pack.hard;
            if (t) {
              const ti = ((sy & (t.height - 1)) * t.width + (sx & (t.width - 1))) << 2;
              out[idx] = t.data[ti];
              out[idx + 1] = t.data[ti + 1];
              out[idx + 2] = t.data[ti + 2];
            } else {
              out[idx] = p.hardR;
              out[idx + 1] = p.hardG;
              out[idx + 2] = p.hardB;
            }
          } else if (mat === TERRAIN_WOOD) {
            out[idx] = 160;
            out[idx + 1] = 100;
            out[idx + 2] = 48;
          } else if (mat === TERRAIN_ICE) {
            out[idx] = 147;
            out[idx + 1] = 225;
            out[idx + 2] = 252;
          } else if (mat === TERRAIN_SOFT) {
            const t = pack.soft;
            if (t) {
              const ti = ((sy & (t.height - 1)) * t.width + (sx & (t.width - 1))) << 2;
              out[idx] = t.data[ti];
              out[idx + 1] = t.data[ti + 1];
              out[idx + 2] = t.data[ti + 2];
            } else {
              out[idx] = p.softR;
              out[idx + 1] = p.softG;
              out[idx + 2] = p.softB;
            }
          } else if (mask.data[rowAbove + px] === TERRAIN_AIR) {
            out[idx] = p.crustR;
            out[idx + 1] = p.crustG;
            out[idx + 2] = p.crustB;
          } else {
            const t = pack.soil;
            if (t) {
              const ti = ((sy & (t.height - 1)) * t.width + (sx & (t.width - 1))) << 2;
              out[idx] = t.data[ti];
              out[idx + 1] = t.data[ti + 1];
              out[idx + 2] = t.data[ti + 2];
            } else {
              out[idx] = p.soilR;
              out[idx + 1] = p.soilG;
              out[idx + 2] = p.soilB;
            }
          }
          out[idx + 3] = 255;
        }
      }
      thumbScratchCtx.putImageData(thumbScratchImg, 0, 0);
      ctx.drawImage(thumbScratchCanvas, 0, 0);
    }
  }

  const waterY = Math.round((INITIAL_WATER_LEVEL / WORLD_HEIGHT) * h);
  ctx.fillStyle = biome.fluidColor;
  ctx.fillRect(0, waterY, w, h - waterY);
  ctx.fillStyle = biome.fluidSurface;
  ctx.fillRect(0, waterY, w, 2);

  if (typeof document !== 'undefined') {
    const snap = document.createElement('canvas');
    snap.width = w;
    snap.height = h;
    const snapCtx = snap.getContext('2d', { alpha: false });
    if (snapCtx) {
      snapCtx.drawImage(canvas, 0, 0);
      putCachedMapThumb(cacheKey, snap);
    }
  }
}
