import type { BiomeId } from '../../data/biomes';
import type { GameEngine } from '../../engine/GameEngine';
import { PRNG } from '../../engine/PRNG';
import { TERRAIN_ROCK, TERRAIN_WOOD, type TerrainMask } from '../../engine/TerrainMask';
import { TimeOfDay, WORLD_HEIGHT, WORLD_WIDTH } from '../../engine/types';
import { assetLoader } from '../AssetLoader';
import type { GraphicsQuality } from '../graphicsQuality';
import { drawContactShadow, drawGroundDressing, gradedSprite } from './sceneryGrounding';

interface PropSpec {
  id: string;
  height: number;
  weight: number;
  /** Approximate half-width of the prop's ground base so wide props never overhang cliffs. */
  halfFootprint: number;
  /** Organic vegetation never sprouts out of indestructible rock slabs. */
  organic?: boolean;
  /**
   * Solid ground the prop needs beneath its base (px). Plants need real soil, so no trees on thin
   * slabs, bridges or overhangs. Default: 26 for organic props, 12 otherwise.
   */
  soilDepth?: number;
  /**
   * Walkable ground that must continue past each side of the footprint (px), so tall props never
   * teeter on a pinnacle or a cliff lip. Default 4.
   */
  perch?: number;
  ceiling?: boolean;
  /** Wind/blast sway flexibility (0 = rigid stone, 1 = tall flexible foliage). */
  sway?: number;
  /** Emissive light signature for lanterns, crystals, glow mushrooms, and lava vents. */
  emissiveColor?: string;
  emissiveRadius?: number;
  emissiveHeightRatio?: number;
}

export interface PlacedBiomeProp {
  id: string;
  x: number;
  y: number;
  anchorY: number;
  halfFootprint: number;
  height: number;
  flipX: boolean;
  ceiling: boolean;
  sway: number;
  phase: number;
  emissiveColor?: string;
  emissiveRadius?: number;
  emissiveHeightRatio?: number;
  /** Live presentation state (wind impulse wobble & animated destruction fall). */
  wobble: number;
  wobbleVel: number;
  falling: boolean;
  fallX: number;
  fallY: number;
  fallVx: number;
  fallVy: number;
  fallAngle: number;
  fallAngularVel: number;
  fallAlpha: number;
  destroyed: boolean;
}

export interface PropLightEmitter {
  x: number;
  y: number;
  radius: number;
  color: string;
  intensity: number;
}

const PROP_SPECS: Partial<Record<BiomeId, readonly PropSpec[]>> = {
  kanto_meadow: [
    { id: 'tree', height: 84, weight: 2, halfFootprint: 14, organic: true, sway: 0.72, soilDepth: 40, perch: 18 },
    { id: 'bush', height: 28, weight: 3, halfFootprint: 18, organic: true, sway: 0.55, perch: 8 },
    { id: 'flowers', height: 24, weight: 3, halfFootprint: 14, organic: true, sway: 0.95 },
    { id: 'fence', height: 30, weight: 2, halfFootprint: 22, sway: 0.08 },
    { id: 'signpost', height: 44, weight: 1, halfFootprint: 10, sway: 0.14 },
  ],
  cinnabar_volcano: [
    { id: 'obsidian_rock', height: 36, weight: 3, halfFootprint: 18, sway: 0.04 },
    { id: 'lava_vent', height: 34, weight: 3, halfFootprint: 18, sway: 0.05, emissiveColor: '#FF6B1A', emissiveRadius: 125, emissiveHeightRatio: 0.58 },
    { id: 'bones', height: 24, weight: 2, halfFootprint: 18, sway: 0.06 },
    { id: 'warning_sign', height: 44, weight: 1, halfFootprint: 10, sway: 0.16 },
  ],
  seafoam_islands: [
    { id: 'pine_snow', height: 78, weight: 3, halfFootprint: 16, organic: true, sway: 0.65, soilDepth: 40, perch: 18 },
    { id: 'ice_crystal', height: 36, weight: 3, halfFootprint: 14, sway: 0.04, emissiveColor: '#7DD3FC', emissiveRadius: 105, emissiveHeightRatio: 0.55 },
    { id: 'snowman', height: 38, weight: 1, halfFootprint: 14, sway: 0.12 },
    { id: 'igloo', height: 42, weight: 1, halfFootprint: 26, sway: 0.02, perch: 12, emissiveColor: '#FDE68A', emissiveRadius: 90, emissiveHeightRatio: 0.35 },
    { id: 'frozen_rock', height: 30, weight: 3, halfFootprint: 18, sway: 0.02 },
  ],
  lavender_tower: [
    { id: 'tombstone_a', height: 34, weight: 3, halfFootprint: 14, sway: 0.04 },
    { id: 'tombstone_b', height: 46, weight: 2, halfFootprint: 12, sway: 0.05 },
    { id: 'candles', height: 26, weight: 3, halfFootprint: 12, sway: 0.08, emissiveColor: '#FBBF24', emissiveRadius: 110, emissiveHeightRatio: 0.72 },
    { id: 'twisted_tree', height: 82, weight: 2, halfFootprint: 16, organic: true, sway: 0.58, soilDepth: 40, perch: 16 },
    { id: 'lantern', height: 68, weight: 2, halfFootprint: 10, sway: 0.24, perch: 8, emissiveColor: '#C084FC', emissiveRadius: 155, emissiveHeightRatio: 0.78 },
  ],
  viridian_ruins: [
    { id: 'column', height: 72, weight: 2, halfFootprint: 14, sway: 0.02, soilDepth: 20, perch: 10 },
    { id: 'statue', height: 54, weight: 1, halfFootprint: 16, sway: 0.02, soilDepth: 20, perch: 10, emissiveColor: '#4ADE80', emissiveRadius: 95, emissiveHeightRatio: 0.65 },
    { id: 'jungle_plant', height: 34, weight: 3, halfFootprint: 18, organic: true, sway: 0.88, perch: 6 },
    { id: 'ruin_block', height: 34, weight: 2, halfFootprint: 18, sway: 0.02 },
    { id: 'mushrooms', height: 28, weight: 3, halfFootprint: 14, organic: true, sway: 0.35, emissiveColor: '#34D399', emissiveRadius: 88, emissiveHeightRatio: 0.58 },
  ],
  cerulean_caverns: [
    { id: 'crystal_cluster', height: 36, weight: 3, halfFootprint: 16, sway: 0.03, emissiveColor: '#22D3EE', emissiveRadius: 145, emissiveHeightRatio: 0.52 },
    { id: 'stalagmite', height: 48, weight: 3, halfFootprint: 18, sway: 0.02, perch: 8 },
    { id: 'glow_mushroom', height: 28, weight: 3, halfFootprint: 12, organic: true, sway: 0.32, emissiveColor: '#38BDF8', emissiveRadius: 125, emissiveHeightRatio: 0.6 },
    { id: 'minecart', height: 36, weight: 1, halfFootprint: 16, sway: 0.08 },
    { id: 'stalactite', height: 58, weight: 3, halfFootprint: 12, ceiling: true, sway: 0.02 },
  ],
};

function hasHeadroom(mask: TerrainMask, x: number, y: number, height: number): boolean {
  const topY = Math.max(8, Math.floor(y - height));
  for (let cy = Math.floor(y - 8); cy >= topY; cy -= 8) {
    if (mask.isSolid(x, cy) || mask.isSolid(x - 10, cy) || mask.isSolid(x + 10, cy)) {
      return false;
    }
  }
  return true;
}

function hasFlatFootprint(
  mask: TerrainMask,
  x: number,
  y: number,
  halfW: number,
  waterLevel: number,
): boolean {
  const yL = mask.findSurfaceY(x - halfW, Math.max(20, y - 24), waterLevel - 16);
  const yR = mask.findSurfaceY(x + halfW, Math.max(20, y - 24), waterLevel - 16);
  if (yL === null || yR === null) return false;
  if (Math.abs(yL - y) > 7 || Math.abs(yR - y) > 7) return false;
  if (mask.get(x - halfW, yL) === TERRAIN_WOOD || mask.get(x + halfW, yR) === TERRAIN_WOOD) return false;
  return mask.isSolid(x, y + 8) && mask.isSolid(x - halfW, y + 8) && mask.isSolid(x + halfW, y + 8);
}

/**
 * Habitat check beyond a flat footprint: plants keep off the waterline and need real soil under
 * them, and nothing perches on a pinnacle or the very lip of a cliff.
 */
function hasHabitat(mask: TerrainMask, x: number, y: number, spec: PropSpec, waterLevel: number): boolean {
  if (spec.organic && y > waterLevel - 48) return false;
  const depth = spec.soilDepth ?? (spec.organic ? 26 : 12);
  const half = Math.round(spec.halfFootprint * 0.6);
  for (let d = 10; d <= depth; d += 6) {
    if (!mask.isSolid(x, y + d) || !mask.isSolid(x - half, y + d) || !mask.isSolid(x + half, y + d)) {
      return false;
    }
  }
  const perch = spec.perch ?? 4;
  for (let side = -1; side <= 1; side += 2) {
    const sx = x + side * (spec.halfFootprint + perch);
    if (mask.findSurfaceY(sx, y - 14, y + 12) === null) return false;
  }
  return true;
}

function pickWeighted(rng: PRNG, items: readonly PropSpec[]): PropSpec {
  let total = 0;
  for (let i = 0; i < items.length; i++) total += items[i].weight;
  let roll = rng.next() * total;
  for (let i = 0; i < items.length; i++) {
    roll -= items[i].weight;
    if (roll <= 0) return items[i];
  }
  return items[items.length - 1];
}

function makeProp(spec: PropSpec, x: number, y: number, anchorY: number, height: number, flipX: boolean, phase: number): PlacedBiomeProp {
  return {
    id: spec.id,
    x,
    y,
    anchorY,
    halfFootprint: spec.halfFootprint,
    height,
    flipX,
    ceiling: Boolean(spec.ceiling),
    sway: spec.sway ?? (spec.organic ? 0.5 : 0.04),
    phase,
    emissiveColor: spec.emissiveColor,
    emissiveRadius: spec.emissiveRadius,
    emissiveHeightRatio: spec.emissiveHeightRatio,
    wobble: 0,
    wobbleVel: 0,
    falling: false,
    fallX: x,
    fallY: y,
    fallVx: 0,
    fallVy: 0,
    fallAngle: 0,
    fallAngularVel: 0,
    fallAlpha: 1,
    destroyed: false,
  };
}

/**
 * Purely presentational, seed-deterministic terrain props. Placed once per match on intact flat
 * terrain spots (and cavern ceilings for stalactites), with live wind sway, blast shockwave
 * wobble, emissive lights, and animated collapse when their base is carved away.
 */
export function buildBiomeProps(
  mask: TerrainMask,
  biomeId: BiomeId,
  seed: number,
  waterLevel: number,
  avoidXs: readonly number[] = [],
): PlacedBiomeProp[] {
  const specs = PROP_SPECS[biomeId];
  if (!specs || specs.length === 0) return [];

  const groundSpecs = specs.filter((s) => !s.ceiling);
  const ceilingSpecs = specs.filter((s) => s.ceiling);
  const rng = new PRNG((seed ^ 0x7b31c2) >>> 0);
  const placed: PlacedBiomeProp[] = [];

  if (groundSpecs.length > 0) {
    let x = 135 + Math.floor(rng.next() * 75);
    while (x < WORLD_WIDTH - 135 && placed.length < 15) {
      const y = mask.findSurfaceY(x, 45, waterLevel - 28);
      const nearAvoid = avoidXs.some((ax) => Math.abs(ax - x) < 54);
      if (y !== null && !nearAvoid) {
        const surfMat = mask.get(x, y);
        if (surfMat !== TERRAIN_WOOD && mask.isSolid(x, y + 8)) {
          const scale = 0.88 + rng.next() * 0.24;
          const candidates = groundSpecs.filter((s) => {
            if (s.organic && surfMat === TERRAIN_ROCK) return false;
            const drawH = Math.round(s.height * scale);
            return hasFlatFootprint(mask, x, y, s.halfFootprint, waterLevel)
              && hasHabitat(mask, x, y, s, waterLevel)
              && hasHeadroom(mask, x, y, drawH + 4);
          });
          if (candidates.length > 0) {
            const spec = pickWeighted(rng, candidates);
            placed.push(makeProp(
              spec,
              x,
              y,
              y + 7,
              Math.round(spec.height * scale),
              rng.next() < 0.5,
              ((x * 0.037 + y * 0.019) % 6.283),
            ));
          }
        }
      }
      x += 120 + Math.floor(rng.next() * 95);
    }
  }

  if (ceilingSpecs.length > 0) {
    let x = 170 + Math.floor(rng.next() * 90);
    let ceilingCount = 0;
    while (x < WORLD_WIDTH - 170 && ceilingCount < 6) {
      let foundY: number | null = null;
      for (let y = 40; y < Math.min(waterLevel - 140, WORLD_HEIGHT - 220); y += 6) {
        if (
          mask.isSolid(x, y) &&
          mask.get(x, y) !== TERRAIN_WOOD &&
          mask.isSolid(x - 10, y) &&
          mask.get(x - 10, y) !== TERRAIN_WOOD &&
          mask.isSolid(x + 10, y) &&
          mask.get(x + 10, y) !== TERRAIN_WOOD &&
          !mask.isSolid(x, y + 8) &&
          !mask.isSolid(x, y + 32) &&
          !mask.isSolid(x, y + 64)
        ) {
          foundY = y;
          break;
        }
      }
      if (foundY !== null) {
        const spec = pickWeighted(rng, ceilingSpecs);
        const scale = 0.86 + rng.next() * 0.28;
        placed.push(makeProp(
          spec,
          x,
          foundY,
          Math.max(0, foundY - 4),
          Math.round(spec.height * scale),
          rng.next() < 0.5,
          ((x * 0.053 + foundY * 0.023) % 6.283),
        ));
        ceilingCount++;
      }
      x += 240 + Math.floor(rng.next() * 140);
    }
  }

  return placed;
}

/** Apply blast shockwave impulse to nearby props so foliage whips and loose props tumble! */
export function disturbBiomeProps(
  props: readonly PlacedBiomeProp[],
  blastX: number,
  blastY: number,
  radius: number,
): void {
  const reach = Math.max(140, radius * 3.8);
  for (let i = 0; i < props.length; i++) {
    const p = props[i];
    if (p.destroyed) continue;
    const dx = p.x - blastX;
    const dy = (p.y - p.height * 0.4) - blastY;
    const dist = Math.hypot(dx, dy);
    if (dist > reach) continue;
    const falloff = 1 - dist / reach;
    const dir = dx >= 0 ? 1 : -1;
    p.wobbleVel += dir * falloff * (2.6 + p.sway * 4.5);
    if (p.falling) {
      p.fallVx += dir * falloff * 140;
      p.fallVy -= falloff * 120;
      p.fallAngularVel += dir * falloff * 4.5;
    }
  }
}

/** Check terrain support, advance spring wobble & falling collapse animations (purely visual). */
export function updateBiomeProps(
  props: readonly PlacedBiomeProp[],
  terrain: TerrainMask,
  waterLevel: number,
  dt: number,
): void {
  if (dt <= 0) return;
  const clampedDt = Math.min(0.05, dt);
  for (let i = 0; i < props.length; i++) {
    const p = props[i];
    if (p.destroyed) continue;
    if (!p.falling) {
      const edge = Math.round(p.halfFootprint * 0.65);
      const supported =
        terrain.isSolid(p.x, p.anchorY) &&
        (p.ceiling ||
          (terrain.isSolid(p.x - edge, p.anchorY) &&
            terrain.isSolid(p.x + edge, p.anchorY)));
      if (!supported) {
        p.falling = true;
        p.fallX = p.x;
        p.fallY = p.ceiling ? p.y - 4 : p.y + 5;
        const kickDir = p.wobbleVel !== 0 ? Math.sign(p.wobbleVel) : (p.flipX ? -1 : 1);
        p.fallVx = kickDir * (35 + Math.abs(p.wobbleVel) * 18);
        p.fallVy = p.ceiling ? 20 : -55;
        p.fallAngle = p.wobble;
        p.fallAngularVel = kickDir * (2.4 + p.sway * 1.6);
        p.fallAlpha = 1;
      } else {
        // Damped spring oscillator for shockwave wobble
        const springK = 34;
        const damping = 5.4;
        const acc = -springK * p.wobble - damping * p.wobbleVel;
        p.wobbleVel += acc * clampedDt;
        p.wobble += p.wobbleVel * clampedDt;
        if (Math.abs(p.wobble) < 0.0005 && Math.abs(p.wobbleVel) < 0.001) {
          p.wobble = 0;
          p.wobbleVel = 0;
        }
      }
    } else {
      p.fallVy += 520 * clampedDt;
      p.fallX += p.fallVx * clampedDt;
      p.fallY += p.fallVy * clampedDt;
      p.fallAngle += p.fallAngularVel * clampedDt;
      p.fallAlpha -= clampedDt * 1.15;
      if (p.fallAlpha <= 0 || p.fallY > waterLevel + 90) {
        p.destroyed = true;
      }
    }
  }
}

/** Compute instantaneous prop tilt angle from wind, ambient breeze, and shockwave wobble. */
export function propSwayAngle(p: PlacedBiomeProp, wind: number, time: number): number {
  if (p.falling) return p.fallAngle;
  const gust = Math.sin(time * (1.8 + p.sway * 0.9) + p.phase) * 0.065
    + Math.sin(time * 3.7 + p.phase * 1.9) * 0.025;
  const windLean = (wind / 100) * 0.16;
  return (gust + windLean) * p.sway + p.wobble;
}

/** Collect emissive light emitters from standing biome props (lanterns, crystals, mushrooms, vents). */
export function collectPropLights(
  props: readonly PlacedBiomeProp[],
  time: number,
  out: PropLightEmitter[],
): void {
  out.length = 0;
  for (let i = 0; i < props.length; i++) {
    const p = props[i];
    if (p.destroyed || p.falling || !p.emissiveColor || !p.emissiveRadius) continue;
    const flicker = 0.84 + Math.sin(time * 5.2 + p.phase * 3) * 0.1 + Math.sin(time * 13.7 + p.phase) * 0.06;
    const hRatio = p.emissiveHeightRatio ?? 0.6;
    out.push({
      x: p.x,
      y: p.ceiling ? p.y + p.height * hRatio : p.y - p.height * hRatio,
      radius: p.emissiveRadius * (0.94 + flicker * 0.08),
      color: p.emissiveColor,
      intensity: flicker,
    });
  }
}

export function drawBiomeProps(
  ctx: CanvasRenderingContext2D,
  engine: GameEngine,
  props: readonly PlacedBiomeProp[],
  viewMinX: number,
  viewMaxX: number,
  quality: GraphicsQuality,
  timeOfDay: TimeOfDay,
  dt: number = 0,
): void {
  if (props.length === 0) return;
  if (dt > 0) updateBiomeProps(props, engine.terrain, engine.waterLevel, dt);
  const biomeId = engine.config.biome;
  const step = quality === 'low' ? 2 : 1;
  const t = engine.elapsedTime;
  // Props are solid objects: night comes from the scene's ambient grade, never from see-through
  // sprites (a translucent prop read as a photo laid over the map).

  ctx.save();
  for (let i = 0; i < props.length; i += step) {
    const p = props[i];
    if (p.destroyed) continue;
    const px = p.falling ? p.fallX : p.x;
    if (px + p.height < viewMinX || px - p.height > viewMaxX) continue;
    if (!p.falling && dt === 0) {
      // Static frame (paused / tests): verify base is still intact
      const edge = Math.round(p.halfFootprint * 0.65);
      if (
        !engine.terrain.isSolid(p.x, p.anchorY) ||
        (!p.ceiling &&
          (!engine.terrain.isSolid(p.x - edge, p.anchorY) ||
            !engine.terrain.isSolid(p.x + edge, p.anchorY)))
      ) {
        continue;
      }
    }

    const img = assetLoader.getBiomeProp(biomeId, p.id);
    if (!img || img.naturalWidth <= 0) continue;

    const aspect = img.naturalWidth / Math.max(1, img.naturalHeight);
    const drawH = p.height;
    const drawW = drawH * aspect;
    const py = p.falling ? p.fallY : (p.ceiling ? p.y - 4 : p.y + 5);
    const tilt = propSwayAngle(p, engine.wind, t);

    ctx.save();
    ctx.globalAlpha = p.falling ? Math.max(0, p.fallAlpha) : 1;
    ctx.translate(px, py);
    if (tilt !== 0) ctx.rotate(tilt);
    if (p.flipX) ctx.scale(-1, 1);
    const sprite = gradedSprite(img, `prop:${p.id}`, biomeId, p.ceiling);
    if (p.ceiling) {
      ctx.drawImage(sprite, -drawW * 0.5, 0, drawW, drawH);
    } else {
      ctx.drawImage(sprite, -drawW * 0.5, -drawH, drawW, drawH);
    }
    // Emissive halo on lanterns, glow mushrooms, crystals & lava vents
    if (!p.falling && p.emissiveColor && p.emissiveRadius && quality !== 'low') {
      const flicker = 0.72 + Math.sin(t * 5.2 + p.phase * 3) * 0.18;
      const ly = p.ceiling ? drawH * (p.emissiveHeightRatio ?? 0.5) : -drawH * (p.emissiveHeightRatio ?? 0.6);
      const rad = p.emissiveRadius * 0.42;
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = (timeOfDay === 'night' ? 0.45 : 0.25) * flicker;
      const grad = ctx.createRadialGradient(0, ly, 1, 0, ly, rad);
      grad.addColorStop(0, p.emissiveColor);
      grad.addColorStop(1, p.emissiveColor + '00');
      ctx.fillStyle = grad;
      ctx.fillRect(-rad, ly - rad, rad * 2, rad * 2);
    }
    ctx.restore();
  }
  ctx.restore();
}

/**
 * Seats standing props into the ground once the terrain has been drawn over their buried base:
 * a contact shadow on the soil and biome ground dressing (grass, moss, snow, ash, pebbles) that
 * grows over the seam. Ceiling props get a soft occlusion where they hang from the rock.
 */
export function drawBiomePropGrounding(
  ctx: CanvasRenderingContext2D,
  engine: GameEngine,
  props: readonly PlacedBiomeProp[],
  viewMinX: number,
  viewMaxX: number,
  quality: GraphicsQuality,
): void {
  if (props.length === 0) return;
  const biomeId = engine.config.biome;
  const step = quality === 'low' ? 2 : 1;
  const t = engine.elapsedTime;
  for (let i = 0; i < props.length; i += step) {
    const p = props[i];
    if (p.destroyed || p.falling) continue;
    if (p.x + p.height < viewMinX || p.x - p.height > viewMaxX) continue;
    if (p.ceiling) {
      drawContactShadow(ctx, biomeId, p.x, p.y + 2, p.halfFootprint * 1.5, 4, 0.7);
      continue;
    }
    const reach = p.halfFootprint * 1.3 + 4;
    drawContactShadow(ctx, biomeId, p.x, p.y + 2, reach, 3 + p.height * 0.045);
    if (quality !== 'low') {
      const sway = propSwayAngle(p, engine.wind, t);
      drawGroundDressing(ctx, biomeId, engine.terrain, p.x, p.y, p.halfFootprint, Math.round(p.phase * 1000), sway);
    }
  }
}
