import type { WaterWaves } from './waterWaves';
import type { Reflection } from './reflection';
import { finishedObject } from '../spriteFinish';
import { drawTreasure } from './treasure';
import type { BiomeDef, BiomeId } from '../../data/biomes';
import { GameEngine } from '../../engine/GameEngine';
import { SURFACE_ZONE_META } from '../../engine/SurfaceZoneManager';
import { CrateEntity, LastShotRecord, SurfaceZoneEntity, WORLD_HEIGHT, WORLD_WIDTH } from '../../engine/types';
import { assetLoader, BIOME_FLUID_STRIP, type SurfaceZoneSpriteId } from '../AssetLoader';
import { OUTLINE } from './rendererShared';
import { drawContactShadow, drawGroundDressing, gradedSprite, groundTilt } from './sceneryGrounding';

/** Ground lookup for zones that hug the terrain (fire). */
export interface ZoneGround {
  findSurfaceY(x: number, startY?: number, maxY?: number): number | null;
}

const FIRE_SLICES = 16;
const fireGround = new Float32Array(FIRE_SLICES + 1);

function zoneSeed(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0;
  return ((h >>> 0) % 997) / 997;
}

/**
 * Burning ground: the flame strip is cut into slices that stand on the real terrain profile,
 * each one breathing on its own, with tapered ends, a scorch mark, a warm floor glow, a dimmer
 * flame row behind for depth and a few embers. It reads as fire *on* the ground, not a decal.
 */
function drawGroundFire(
  ctx: CanvasRenderingContext2D,
  spr: HTMLImageElement,
  z: SurfaceZoneEntity,
  t: number,
  ground: ZoneGround | undefined,
): void {
  const cursed = z.kind === 'cursed';
  const seed = zoneSeed(z.id) * 40;
  const aspect = spr.naturalWidth / Math.max(1, spr.naturalHeight);
  const w = z.radius * 2.3;
  const left = z.x - w * 0.5;
  const sliceW = w / FIRE_SLICES;
  const baseH = (w / aspect) * 1.08;
  const srcW = spr.naturalWidth / FIRE_SLICES;
  const srcH = spr.naturalHeight;

  // Terrain profile under the flames (falls back to the zone line over gaps or without terrain)
  for (let i = 0; i <= FIRE_SLICES; i++) {
    const gx = left + i * sliceW;
    // Start above the zone so steep slopes find their top face, not a ledge further down
    const found = ground?.findSurfaceY(gx, z.y - 44, z.y + 34) ?? null;
    fireGround[i] = found === null ? (i > 0 ? fireGround[i - 1] : z.y + 4) : found;
  }
  const groundAt = (i: number) => (fireGround[i] + fireGround[i + 1]) * 0.5;

  ctx.save();

  // 1) Scorch: soot soaking into the floor under the flames. Soft overlapping blobs that follow
  // the ground and fade at the ends, never a hard-edged ribbon laid on top of the terrain.
  const soot = cursed ? '24, 6, 40' : '26, 10, 4';
  for (let i = 0; i <= FIRE_SLICES; i += 2) {
    const u = i / FIRE_SLICES;
    const fade = Math.pow(Math.sin(Math.PI * Math.min(1, Math.max(0, u * 0.9 + 0.05))), 0.6);
    const bx = left + i * sliceW;
    const by = fireGround[i] + 3;
    const rx = sliceW * 2.6;
    ctx.save();
    ctx.translate(bx, by);
    ctx.scale(1, 0.42);
    const blob = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
    blob.addColorStop(0, `rgba(${soot}, ${(0.34 * fade).toFixed(3)})`);
    blob.addColorStop(1, `rgba(${soot}, 0)`);
    ctx.fillStyle = blob;
    ctx.fillRect(-rx, -rx, rx * 2, rx * 2);
    ctx.restore();
  }

  // 2) Warm light pooling on the floor and lighting the flame base
  ctx.globalCompositeOperation = 'lighter';
  const breathe = 0.85 + Math.sin(t * 9 + seed) * 0.09 + Math.sin(t * 23.1 + seed * 2) * 0.06;
  const cy = groundAt(FIRE_SLICES >> 1);
  ctx.save();
  ctx.translate(z.x, cy - 4);
  ctx.scale(1, 0.42);
  const pool = ctx.createRadialGradient(0, 0, 0, 0, 0, w * 0.62);
  pool.addColorStop(0, cursed ? `rgba(168, 85, 247, ${0.42 * breathe})` : `rgba(255, 150, 40, ${0.45 * breathe})`);
  pool.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = pool;
  ctx.fillRect(-w * 0.62, -w * 0.62, w * 1.24, w * 1.24);
  ctx.restore();
  ctx.globalCompositeOperation = 'source-over';

  // 3) Back row: mirrored, shorter and darker, out of phase (depth instead of one flat strip)
  // 4) Front row: each slice stands on its own ground point and flickers on its own
  for (let layer = 0; layer < 2; layer++) {
    const back = layer === 0;
    ctx.globalAlpha = back ? 0.5 : cursed ? 0.9 : 0.97;
    for (let i = 0; i < FIRE_SLICES; i++) {
      const u = (i + 0.5) / FIRE_SLICES;
      const xc = left + u * w;
      const taper = Math.pow(Math.sin(Math.PI * u), back ? 0.8 : 0.55);
      const flick = 1
        + Math.sin(t * (back ? 7.3 : 10.7) + xc * 0.11 + seed) * 0.12
        + Math.sin(t * (back ? 12.9 : 17.3) - xc * 0.07 + seed * 1.7) * 0.07;
      const h = baseH * (back ? 0.78 : 1) * (0.42 + 0.58 * taper) * flick;
      const sway = Math.sin(t * 6.1 + xc * 0.09 + seed) * (back ? 1.6 : 1.1);
      const srcIndex = back ? FIRE_SLICES - 1 - i : i;
      // Shear the slice along the ground between its two edges: the flame base stays one
      // continuous line on slopes instead of a staircase of rectangles.
      const slope = (fireGround[i + 1] - fireGround[i]) / sliceW;
      ctx.save();
      ctx.translate(left + i * sliceW + sway, fireGround[i] + (back ? 1 : 4));
      ctx.transform(1, slope, 0, 1, 0, 0);
      if (back) {
        // Mirror the slice in place so the back row is a different flame pattern
        ctx.translate(sliceW, 0);
        ctx.scale(-1, 1);
      }
      ctx.drawImage(spr, srcIndex * srcW, 0, srcW, srcH, -0.35, -h, sliceW + 0.7, h);
      ctx.restore();
    }
  }

  // 5) Embers drifting up from the flames
  ctx.globalCompositeOperation = 'lighter';
  for (let k = 0; k < 5; k++) {
    const life = (t * (0.55 + k * 0.07) + k * 0.23 + seed) % 1;
    const ex = left + w * ((k * 0.193 + seed * 0.37) % 1) + Math.sin(t * 3 + k * 2.3) * 5;
    const ey = groundAt(Math.min(FIRE_SLICES - 1, Math.floor(((ex - left) / w) * FIRE_SLICES))) - baseH * (0.45 + life * 1.15);
    ctx.globalAlpha = Math.sin(life * Math.PI) * 0.9;
    ctx.fillStyle = cursed ? '#e9b8ff' : k % 2 ? '#ffd166' : '#ff8a3d';
    ctx.beginPath();
    ctx.arc(ex, ey, 1.1 + (1 - life) * 1.1, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export function drawSurfaceZone(
  ctx: CanvasRenderingContext2D,
  z: SurfaceZoneEntity,
  t: number,
  ground?: ZoneGround,
  biomeId: BiomeId = 'kanto_meadow',
): void {
  const meta = SURFACE_ZONE_META[z.kind];
  const zx = z.x;
  const zy = z.y;
  const pulse = 1 + Math.sin(t * 4.5 + zx * 0.05) * 0.06;

  const spriteId: SurfaceZoneSpriteId =
    z.kind === 'bush' ? (z.grown ? 'bush_grown' : 'bush_small') : z.kind;
  const spr = assetLoader.getSurfaceZone(spriteId);
  if (spr && spr.naturalWidth > 0) {
    const aspect = spr.naturalWidth / Math.max(1, spr.naturalHeight);
    ctx.save();
    if (z.kind === 'smoke' || z.kind === 'steam') {
      const bob = Math.sin(t * 2.2 + zx * 0.04) * 4;
      const w = z.radius * 2.05 * pulse;
      const h = w / aspect;
      ctx.globalAlpha = z.kind === 'smoke' ? 0.82 : 0.78;
      ctx.drawImage(spr, zx - w * 0.5, zy - h * 0.72 + bob, w, h);
    } else if (z.kind === 'psychic') {
      const sz = z.radius * 2.08 * pulse;
      ctx.translate(zx, zy);
      ctx.rotate(t * 0.65);
      ctx.globalAlpha = 0.86;
      ctx.drawImage(spr, -sz * 0.5, -sz * 0.5, sz, sz);
    } else if (z.kind === 'bush') {
      // A real shrub rooted in the ground: graded to the biome light, leaning with the slope,
      // casting a contact shadow and with grass/snow/ash grown over its cut base.
      const w = z.radius * (z.grown ? 1.85 : 1.35);
      const h = w / aspect;
      const sway = Math.sin(t * 2.6 + zx * 0.03) * 0.035;
      const baseY = ground?.findSurfaceY(zx, zy - 20, zy + 20) ?? zy;
      const tilt = groundTilt(ground, zx, baseY, w * 0.3, 0.28);
      drawContactShadow(ctx, biomeId, zx, baseY + 2, w * 0.58, 3.5 + h * 0.05);
      ctx.save();
      ctx.translate(zx, baseY + 3);
      ctx.rotate(tilt * 0.8 + sway);
      // Sunk a little deeper with a feathered base: the cut dissolves into the dressing below
      ctx.drawImage(gradedSprite(spr, `zone:${spriteId}`, biomeId, false, 0.16), -w * 0.5, -h + 6, w, h);
      ctx.restore();
      drawGroundDressing(ctx, biomeId, ground, zx, baseY, w * 0.42, Math.round(zoneSeed(z.id) * 997), sway);
    } else if (z.kind === 'fire' || z.kind === 'cursed') {
      drawGroundFire(ctx, spr, z, t, ground);
    } else {
      // Ground puddles / patches: water, ice, toxic, mud. They lie on the ground (following its
      // slope) and keep their size: only the surface shimmers instead of the whole decal breathing.
      const w = z.radius * 2.15;
      const h = w / aspect;
      const baseY = ground?.findSurfaceY(zx, zy - 20, zy + 20) ?? zy;
      const tilt = groundTilt(ground, zx, baseY, w * 0.3, 0.3);
      ctx.translate(zx, baseY);
      ctx.rotate(tilt);
      ctx.globalAlpha = z.kind === 'water' ? 0.88 : 0.95;
      ctx.drawImage(spr, -w * 0.5, 6 - h * 0.75, w, h);
      if (z.kind === 'water' || z.kind === 'ice' || z.kind === 'toxic') {
        const shimmer = 0.5 + Math.sin(t * 2.4 + zx * 0.07) * 0.5;
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.12 + shimmer * 0.12;
        ctx.fillStyle = z.kind === 'toxic' ? '#d8b4fe' : '#e0f2fe';
        ctx.beginPath();
        ctx.ellipse((shimmer - 0.5) * w * 0.3, 6 - h * 0.45, w * 0.18, Math.max(1, h * 0.06), 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
    return;
  }

  if (z.kind === 'smoke' || z.kind === 'steam') {
    ctx.fillStyle = meta.color;
    ctx.beginPath();
    for (let i = -1; i <= 1; i++) {
      const ox = zx + i * z.radius * 0.38;
      const oy = zy + Math.sin(t * 2 + i * 1.7) * 6 - 10;
      const r = z.radius * 0.56 * pulse;
      ctx.moveTo(ox + r, oy);
      ctx.arc(ox, oy, r, 0, Math.PI * 2);
    }
    ctx.fill();
  } else if (z.kind === 'psychic') {
    ctx.fillStyle = meta.color;
    ctx.beginPath();
    ctx.arc(zx, zy, z.radius * pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = meta.stroke;
    ctx.lineWidth = 2;
    const ringR = z.radius * (0.85 + Math.sin(t * 3) * 0.1);
    const baseA = t * 1.4;
    ctx.beginPath();
    for (let k = 0; k < 6; k++) {
      const a0 = baseA + (k * Math.PI) / 3;
      ctx.moveTo(zx + Math.cos(a0) * ringR, zy + Math.sin(a0) * ringR);
      ctx.arc(zx, zy, ringR, a0, a0 + Math.PI / 5);
    }
    ctx.stroke();
  } else if (z.kind === 'bush') {
    const h = z.grown ? z.radius * 0.65 : z.radius * 0.35;
    ctx.fillStyle = z.grown ? 'rgba(22, 163, 74, 0.62)' : 'rgba(134, 239, 172, 0.45)';
    ctx.strokeStyle = '#15803D';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(zx - z.radius * 0.3, zy - h * 0.3, h * 0.55, 0, Math.PI * 2);
    ctx.arc(zx, zy - h * 0.45, h * 0.7, 0, Math.PI * 2);
    ctx.arc(zx + z.radius * 0.3, zy - h * 0.3, h * 0.55, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.fillStyle = meta.color;
    ctx.strokeStyle = meta.stroke;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.ellipse(zx, zy + 2, z.radius * pulse, Math.max(12, z.radius * 0.32), 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    if (z.kind === 'fire') {
      for (let i = -2; i <= 2; i++) {
        const fx = zx + i * (z.radius * 0.32);
        const fh = 12 + Math.abs(Math.sin(t * 11 + i * 2.1)) * 12;
        ctx.fillStyle = i % 2 === 0 ? '#F97316' : '#FACC15';
        ctx.beginPath();
        ctx.moveTo(fx - 5, zy + 2);
        ctx.lineTo(fx, zy - fh);
        ctx.lineTo(fx + 5, zy + 2);
        ctx.closePath();
        ctx.fill();
      }
    }
  }
}

/** Harness cords connecting crate corners to Pokéball parachute canopy tabs. */
export function drawChuteCords(ctx: CanvasRenderingContext2D): void {
  ctx.strokeStyle = 'rgba(241, 245, 249, 0.9)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  for (const [x, topX, topY] of [[-10, -21, -28], [-4, -8, -26], [4, 8, -26], [10, 21, -28]]) {
    ctx.moveTo(x, -8);
    ctx.lineTo(topX, topY);
  }
  ctx.stroke();
}

/** Signals over a crate: the golden halo of a risky one and the pulse of a mine about to blow. */
export function drawCrateMarkers(ctx: CanvasRenderingContext2D, crate: CrateEntity, t: number, x: number, y: number): void {
  if (!crate.risky && !crate.mineTriggered) return;
  ctx.save();
  ctx.translate(x, y);
  // Risky crate: pulsing golden halo + warning badge so the reward is readable from afar.
  if (crate.risky) {
    const pulse = 0.55 + Math.sin(t * 5) * 0.25;
    const halo = ctx.createRadialGradient(0, -2, 4, 0, -2, 30);
    halo.addColorStop(0, `rgba(251, 191, 36, ${pulse.toFixed(3)})`);
    halo.addColorStop(1, 'rgba(251, 191, 36, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, -2, 30, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = '900 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#141416';
    ctx.fillStyle = '#FBBF24';
    const badgeY = -26 + Math.sin(t * 3) * 2;
    ctx.strokeText('💰', 0, badgeY);
    ctx.fillText('💰', 0, badgeY);
  }
  if (crate.kind === 'mine' && crate.mineTriggered) {
    const lit = Math.sin(t * 24) > -0.15;
    ctx.strokeStyle = lit ? 'rgba(239, 68, 68, 0.75)' : 'rgba(253, 224, 71, 0.65)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 2, 14 + Math.sin(t * 28) * 3, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

export function drawCrate(
  ctx: CanvasRenderingContext2D,
  crate: CrateEntity,
  t: number,
  drawX?: number,
  drawY?: number,
): void {
  drawCrateMarkers(ctx, crate, t, drawX ?? crate.x, drawY ?? crate.y);
  ctx.save();
  ctx.translate(drawX ?? crate.x, drawY ?? crate.y);

  if (crate.parachute) {
    const sway = Math.sin(crate.bobPhase) * 0.14;
    ctx.save();
    ctx.rotate(sway);
    const chuteImg = assetLoader.getCrate('parachute');
    if (chuteImg) {
      drawChuteCords(ctx);
      ctx.drawImage(finishedObject(chuteImg), -27, -64, 54, 46);
    } else {
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-10, -8);
      ctx.lineTo(-18, -32);
      ctx.moveTo(10, -8);
      ctx.lineTo(18, -32);
      ctx.moveTo(0, -8);
      ctx.lineTo(0, -34);
      ctx.stroke();

      ctx.fillStyle = '#F8FAFC';
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, -30, 20, Math.PI, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  } else {
    // Subtle grounded contact shadow so crates & mines anchor naturally on textured terrain
    ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
    ctx.beginPath();
    ctx.ellipse(0, 11, 13, 3.2, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  if (crate.kind === 'mine') {
    const blinkSpeed = crate.mineTriggered ? 24 : 3.6;
    const lit = crate.mineTriggered
      ? Math.sin(t * blinkSpeed) > -0.15
      : crate.mineArmed && Math.sin(t * blinkSpeed) > 0.72;
    const mineImg = assetLoader.getCrate(lit ? 'mine_triggered' : 'mine_idle');

    if (mineImg) {
      // Pixel-locked bottom-anchored mine sprite (zero shift between idle & triggered!)
      const sz = 28;
      ctx.drawImage(finishedObject(mineImg), -sz * 0.5, 11.5 - sz, sz, sz);
    } else {
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 2.2;
      ctx.fillStyle = '#475569';
      ctx.beginPath();
      ctx.arc(0, 2, 10, Math.PI, 0);
      ctx.lineTo(10, 10);
      ctx.lineTo(-10, 10);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = crate.mineTriggered
        ? lit
          ? '#EF4444'
          : '#FEF08A'
        : crate.mineArmed && lit
          ? '#EF4444'
          : '#7F1D1D';
      ctx.beginPath();
      ctx.arc(0, -2, 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  } else if (crate.kind === 'medkit') {
    const spr = assetLoader.getCrate('medkit');
    if (spr) {
      const sz = 29;
      ctx.drawImage(finishedObject(spr), -sz * 0.5, 12.5 - sz, sz, sz);
    } else {
      ctx.fillStyle = '#F8FAFC';
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.roundRect(-12, -11, 24, 22, 4);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#EF4444';
      ctx.fillRect(-3, -7, 6, 14);
      ctx.fillRect(-7, -3, 14, 6);
    }
  } else if (crate.kind === 'berry') {
    const spr = assetLoader.getCrate('berry');
    if (spr) {
      const pulse = 1 + Math.sin(t * 4.5 + crate.x * 0.1) * 0.04;
      const sz = 27 * pulse;
      ctx.drawImage(finishedObject(spr), -sz * 0.5, 12 - sz, sz, sz);
    } else {
      ctx.fillStyle = '#EC4899';
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.roundRect(-12, -11, 24, 22, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#4ADE80';
      ctx.beginPath();
      ctx.ellipse(0, -8, 6, 3, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FDF2F8';
      ctx.beginPath();
      ctx.arc(-4, 1, 2.2, 0, Math.PI * 2);
      ctx.arc(4, 1, 2.2, 0, Math.PI * 2);
      ctx.arc(0, 5, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (crate.kind === 'rare_weapon' || crate.kind === 'weather' || crate.kind === 'held_item') {
    drawTreasure(ctx, crate.kind, t + crate.x * 0.01);
  } else if (crate.kind === 'trap') {
    const spr = assetLoader.getCrate('ammo');
    if (spr) {
      const sz = 28;
      ctx.drawImage(finishedObject(spr), -sz * 0.5, 12 - sz, sz, sz);
    } else {
      ctx.fillStyle = '#B45309';
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.roundRect(-12, -11, 24, 22, 4);
      ctx.fill();
      ctx.stroke();
    }
    if (Math.sin(t * 5) > 0.65) {
      ctx.fillStyle = 'rgba(239, 68, 68, 0.85)';
      ctx.beginPath();
      ctx.arc(0, -1, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    const spr = assetLoader.getCrate('ammo');
    if (spr) {
      const sz = 28;
      ctx.drawImage(finishedObject(spr), -sz * 0.5, 12 - sz, sz, sz);
    } else {
      ctx.fillStyle = '#D97706';
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.roundRect(-12, -11, 24, 22, 4);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#92400E';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-10, -9);
      ctx.lineTo(10, 9);
      ctx.moveTo(10, -9);
      ctx.lineTo(-10, 9);
      ctx.stroke();
      ctx.fillStyle = '#FACC15';
      ctx.beginPath();
      ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();
}

/** The glow extends above the tallest crest and can enter the view first. */
export function drawLavaHeat(ctx: CanvasRenderingContext2D, waterLevel: number, startX: number, endX: number) {
  ctx.save();
  const heat = ctx.createLinearGradient(0, waterLevel - 90, 0, waterLevel);
  heat.addColorStop(0, '#ff430000');
  heat.addColorStop(1, '#ff640078');
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = heat;
  ctx.fillRect(startX, waterLevel - 90, endX - startX, 94);
  ctx.restore();
}

export function drawFluid(
  ctx: CanvasRenderingContext2D,
  biome: BiomeDef,
  waterLevel: number,
  t: number,
  viewMinX: number,
  viewMaxX: number,
  reflection?: Reflection,
  waves?: WaterWaves,
  visibleDepth = Infinity,
): void {
  const step = waves ? 7 : 28;
  const startX = Math.max(-200, Math.floor(viewMinX / 28) * 28 - 28);
  const endX = Math.min(WORLD_WIDTH + 200, Math.ceil(viewMaxX / 28) * 28 + 28);

  ctx.save();
  ctx.beginPath();
  const bottom = Math.max(WORLD_HEIGHT + 240, waterLevel + 1200);
  ctx.moveTo(startX, bottom);
  const crest = new Path2D();
  for (let x = startX; x <= endX; x += step) {
    const y = waterLevel + Math.sin(x * .018 + t * 3.2) * 5 +
      Math.cos(x * .042 - t * 2.1) * 2.5 + (waves?.height(x, t) ?? 0);
    ctx.lineTo(x, y);
    crest.lineTo(x, y);
  }
  ctx.lineTo(endX, bottom);
  ctx.closePath();

  ctx.fillStyle = biome.fluidColor;
  ctx.fill();

  ctx.clip();
  // Moving, translucent bands: bilinear with mipmaps looks the same as bicubic here.
  ctx.imageSmoothingQuality = 'medium';
  // Per-biome seamless strip (lava, ice water, mist, acid swamp, abyss); Kanto keeps the animated water pair.
  const stripId = BIOME_FLUID_STRIP[biome.id];
  const strip = stripId ? assetLoader.getFluidStrip(stripId) : null;
  if (strip && strip.naturalWidth > 0) {
    ctx.save();
    const tileW = 512;
    const tileH = Math.round((tileW * strip.naturalHeight) / strip.naturalWidth);
    // The strip's surface sits at 16% of its height: line it up with the wave crest like the water pair.
    const surfaceY = waterLevel + 1.5 - tileH * 0.16;
    const lava = biome.isLavaLike;
    const scrollSpeed = lava ? 9 : stripId === 'mist' ? 14 : 24;
    const bobY = Math.sin(t * (lava ? 1.4 : 2.6)) * 3;
    const scrollX = (t * scrollSpeed) % tileW;
    const firstTileX = Math.floor((startX + scrollX) / tileW) * tileW - scrollX;
    // Keep a single sharp silhouette. A second moving copy doubles ice floes and foam.
    ctx.globalAlpha = lava ? 0.96 : 0.91;
    for (let tx = firstTileX; tx < endX; tx += tileW) {
      ctx.drawImage(strip, tx, surfaceY + bobY, tileW + 1, tileH);
    }
    ctx.restore();
  }
  const fluidKind: 'water' | null = stripId || biome.isLavaLike ? null : 'water';
  if (fluidKind) {
    const f0 = assetLoader.getFluidFrame(fluidKind, 0);
    const f1 = assetLoader.getFluidFrame(fluidKind, 1);
    if (f0) {
      ctx.save();
      const tileW = 256;
      const tileH = 74;
      const scrollSpeed = 34;
      const scrollX = (t * scrollSpeed) % tileW;
      const bobY = Math.sin(t * 2.6) * 3;
      const blend = (Math.sin(t * 3.8) + 1) * 0.5;
      const firstTileX = Math.floor((startX + scrollX - 7) / tileW) * tileW - scrollX;
      for (let tx = firstTileX; tx < endX; tx += tileW) {
        ctx.globalAlpha = 0.82;
        ctx.drawImage(f0, tx, waterLevel - 10 + bobY, tileW + 1, tileH);
        if (f1 && blend > 0.05) {
          ctx.globalAlpha = blend * 0.72;
          ctx.drawImage(f1, tx + 6, waterLevel - 10 - bobY * 0.7, tileW + 1, tileH);
        }
      }
      ctx.restore();
    }
  }

  // Sink the tile edge and the submerged terrain into an opaque depth gradient.
  const deep = biome.id === 'cinnabar_volcano' ? '#590c26'
    : biome.id === 'viridian_ruins' ? '#053b32'
    : biome.id === 'lavender_tower' ? '#2b125e' : '#071d50';
  // Fade to opaque before the shortest strip ends, even at the top of its bob.
  const depth = ctx.createLinearGradient(0, waterLevel - 6, 0, waterLevel + 100);
  depth.addColorStop(0, biome.fluidHighlight);
  depth.addColorStop(.12, biome.fluidSurface + (strip ? '38' : '72'));
  depth.addColorStop(.36, deep + (strip ? '66' : '94'));
  depth.addColorStop(biome.isLavaLike ? .58 : .65, deep);
  depth.addColorStop(1, '#060e29');
  ctx.fillStyle = depth;
  ctx.fillRect(startX, waterLevel - 28, endX - startX, bottom - waterLevel + 28);
  reflection?.draw(ctx, waterLevel, t, visibleDepth);
  ctx.restore();
  ctx.save();

  // Glowing wave crest line (visible slice only!)
  ctx.strokeStyle = biome.fluidSurface;
  ctx.lineWidth = 4;
  ctx.stroke(crest);
  ctx.strokeStyle = biome.fluidHighlight;
  ctx.lineWidth = 1.75;
  ctx.stroke(crest);
  if (waves) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = .7;
    ctx.lineWidth = 2.4;
    ctx.setLineDash([12, 12, 3, 60, 30, 45]);
    ctx.lineDashOffset = -t * 29 - startX;
    ctx.stroke(crest);
    ctx.restore();
  }
  // The culling interval advances in 28 px steps. Anchor the glints to
  // world coordinates so they no longer jump sideways on camera pans.
  if (stripId !== 'mist') {
    ctx.beginPath();
    for (let x = Math.floor(startX / 42) * 42; x < endX; x += 42) {
      const phase = x * .43 + t * 1.6;
      const px = x + Math.sin(phase) * 12;
      const py = waterLevel + 17 + Math.cos(x * .18 - t * 2) * 6;
      const length = 13 + Math.cos(phase) * 9;
      ctx.moveTo(px, py);
      ctx.lineTo(px + length, py - 1);
      if (reflection && length > 14) {
        ctx.moveTo(px + 4, py + 4);
        ctx.lineTo(px + length * .59, py + 3);
      }
    }
    ctx.globalAlpha = strip ? .32 : .68;
    ctx.stroke();
  }

  // Thin, refracted highlights over the submerged reflection. One fill
  // for the whole band regardless of resolution, no second texture pass.
  if (reflection) {
    ctx.fillStyle = biome.fluidSurface;
    ctx.globalAlpha = .23;
    ctx.beginPath();
    for (let x = Math.floor(startX / 86) * 86; x < endX; x += 86) {
      const wave = Math.sin(x * .23 - t * 1.4);
      const px = x + 17 * wave;
      const py = waterLevel + 39 + Math.cos(x * .054 + t * 1.6) * 12;
      ctx.moveTo(px, py);
      ctx.lineTo(px + 18, py - 2);
      ctx.lineTo(px + 51 + wave * 12, py);
      ctx.lineTo(px + 24, py + 1);
    }
    ctx.fill();
  }

  ctx.fillStyle = biome.fluidHighlight;
  ctx.globalAlpha = 0.55;
  ctx.beginPath();
  for (let i = 0; i < 18; i++) {
    const bx = (i * 157 + t * (biome.isLavaLike ? 12 : 28)) % WORLD_WIDTH;
    if (bx < startX || bx > endX) continue;
    const by = waterLevel + 14 + ((i * 43) % 55) + Math.sin(t * 4 + i) * 4;
    const br = biome.isLavaLike ? 3 + Math.sin(t * 6 + i) * 2 : 2.5;
    ctx.moveTo(bx + br, by);
    ctx.arc(bx, by, br, 0, Math.PI * 2);
  }
  ctx.fill();

  ctx.restore();
}

export function drawTerrainWeatherImpacts(
  ctx: CanvasRenderingContext2D,
  engine: GameEngine,
  viewMinX: number,
  viewMaxX: number,
  t: number,
): void {
  const isRain = engine.weather === 'rain';
  ctx.save();
  ctx.strokeStyle = isRain ? 'rgba(186, 230, 253, 0.65)' : 'rgba(240, 249, 255, 0.85)';
  ctx.fillStyle = 'rgba(240, 249, 255, 0.8)';
  ctx.lineWidth = 1.3;
  const span = Math.max(200, viewMaxX - viewMinX);
  for (let i = 0; i < 14; i++) {
    const phase = (t * 2.4 + i * 0.41) % 1;
    const wx = Math.max(20, Math.min(WORLD_WIDTH - 20, viewMinX + ((i * 173 + Math.floor(t * 2) * 53) % span)));
    const surfY = engine.terrain.findSurfaceY(wx, 40, engine.waterLevel - 8);
    if (surfY === null) continue;
    if (isRain) {
      const rx = 2 + phase * 7;
      ctx.globalAlpha = 1 - phase;
      ctx.beginPath();
      ctx.ellipse(wx, surfY, rx, rx * 0.36, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.globalAlpha = 0.65 + Math.sin(t * 6 + i) * 0.25;
      ctx.fillRect(wx - 2, surfY - 2, 4, 2.5);
    }
  }
  ctx.restore();
}

export function drawGhostShot(ctx: CanvasRenderingContext2D, shot: LastShotRecord): void {
  // Draw dotted guide path without setLineDash (avoids slow canvas dash tessellation)
  ctx.fillStyle = 'rgba(226, 232, 240, 0.42)';
  ctx.beginPath();
  for (let i = 0; i < shot.points.length; i += 2) {
    const p = shot.points[i];
    ctx.moveTo(p.x + 2.2, p.y);
    ctx.arc(p.x, p.y, 2.2, 0, Math.PI * 2);
  }
  ctx.fill();
  ctx.strokeStyle = 'rgba(250, 204, 21, 0.58)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(shot.impactX, shot.impactY, 7.5, 0, Math.PI * 2);
  ctx.stroke();
  if (typeof shot.power === 'number') {
    const pct = Math.round(shot.power * 100);
    ctx.font = '800 10px ui-rounded, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(250, 204, 21, 0.85)';
    ctx.fillText(`Anterior ${pct}%`, shot.impactX, shot.impactY - 12);
  }
}
