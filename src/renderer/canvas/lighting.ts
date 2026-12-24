import type { BiomeId } from '../../data/biomes';
import type { GameEngine } from '../../engine/GameEngine';
import type { TimeOfDay } from '../../engine/types';
import type { CanvasRenderer } from '../CanvasRenderer';

/**
 * Lightweight 2D "dynamic lighting": a gentle ambient darkness for gloomy settings, then additive
 * radial lights punched on top of it (explosion flashes, glowing projectiles, burning zones).
 * Lights are drawn AFTER the darkness so they actually brighten the scene instead of being dimmed.
 */

const DARK_BIOMES: Partial<Record<BiomeId, number>> = {
  cerulean_caverns: 0.2,
  lavender_tower: 0.16,
};

export function getAmbientDarkness(biome: BiomeId, timeOfDay: TimeOfDay, topography: string): number {
  let d = DARK_BIOMES[biome] ?? 0;
  if (topography === 'cavern') d += 0.06;
  if (timeOfDay === 'night') d += 0.14;
  return Math.min(0.34, d);
}

const PROJECTILE_GLOW: Record<string, { color: string; r: number }> = {
  flamethrower: { color: '#FB923C', r: 46 },
  thunder: { color: '#FEF08A', r: 70 },
  shadow_ball: { color: '#A855F7', r: 52 },
  draco_meteor: { color: '#818CF8', r: 64 },
  hyper_beam: { color: '#F0ABFC', r: 80 },
  super_pokeball: { color: '#FDE047', r: 58 },
};

const ZONE_GLOW: Record<string, string> = {
  fire: '#F97316',
  psychic: '#E879F9',
  cursed: '#7C3AED',
};

function radialLight(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  color: string,
  alpha: number,
): void {
  if (alpha <= 0.01 || r <= 1) return;
  const grad = ctx.createRadialGradient(x, y, Math.min(4, r * 0.1), x, y, r);
  grad.addColorStop(0, color);
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.globalAlpha = Math.min(1, alpha);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

export interface LightingView {
  vw: number;
  vh: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

/** Screen-space darkness pass (call outside the camera transform). Returns the darkness used. */
export function drawAmbientDarkness(
  ctx: CanvasRenderingContext2D,
  engine: GameEngine,
  vw: number,
  vh: number,
): number {
  const darkness = getAmbientDarkness(engine.config.biome, engine.timeOfDay, engine.config.topography);
  if (darkness > 0) {
    ctx.fillStyle = `rgba(8, 10, 32, ${darkness.toFixed(3)})`;
    ctx.fillRect(0, 0, vw, vh);
  }
  if (engine.timeOfDay === 'dawn') {
    ctx.fillStyle = 'rgba(251, 146, 60, 0.08)';
    ctx.fillRect(0, 0, vw, vh);
  }
  drawStoryAtmosphere(ctx, engine, vw, vh);
  return darkness;
}

/** Haze of the story acts II to IV. Ultra draws it on its overlay canvas. */
export function drawStoryAtmosphere(ctx: CanvasRenderingContext2D, engine: GameEngine, vw: number, vh: number): void {
  const chapter = engine.story?.level.chapter;
  if (chapter && chapter >= 7) drawStoryActAtmosphere(ctx, chapter, engine.elapsedTime, vw, vh);
}

/**
 * Distinct screen-space atmosphere per Story Act (II–IV) so reused biomes feel visibly different
 * across the 20-chapter campaign, working identically with or without WebGL.
 */
function drawStoryActAtmosphere(
  ctx: CanvasRenderingContext2D,
  chapter: number,
  t: number,
  vw: number,
  vh: number,
): void {
  ctx.save();
  if (chapter <= 10) {
    // Act II · El Coleccionista: withered amber-olive haze & dark violet edge vignette
    const grad = ctx.createRadialGradient(vw * 0.5, vh * 0.45, Math.min(vw, vh) * 0.28, vw * 0.5, vh * 0.5, Math.max(vw, vh) * 0.72);
    grad.addColorStop(0, 'rgba(180, 140, 30, 0.06)');
    grad.addColorStop(1, 'rgba(42, 16, 54, 0.22)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, vw, vh);
  } else if (chapter <= 15) {
    // Act III · La Arquitecta: blueprint cyan-indigo atmosphere & subtle schematic horizon shimmer
    const grad = ctx.createLinearGradient(0, 0, 0, vh);
    grad.addColorStop(0, 'rgba(14, 116, 144, 0.14)');
    grad.addColorStop(0.55, 'rgba(30, 27, 75, 0.04)');
    grad.addColorStop(1, 'rgba(15, 23, 42, 0.16)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, vw, vh);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.06)';
    ctx.lineWidth = 1;
    const step = 48;
    const shift = (t * 8) % step;
    ctx.beginPath();
    for (let y = shift; y < vh * 0.35; y += step) {
      ctx.moveTo(0, y);
      ctx.lineTo(vw, y);
    }
    ctx.stroke();
  } else {
    // Act IV · El Gran Plató: live prime-time sweeping studio spotlights & magenta/gold rim
    const sweepA = vw * (0.28 + Math.sin(t * 0.55) * 0.18);
    const sweepB = vw * (0.72 + Math.cos(t * 0.47) * 0.18);
    ctx.globalCompositeOperation = 'lighter';
    for (const [originX, targetX, color] of [
      [vw * 0.12, sweepA, 'rgba(244, 114, 182, 0.085)'],
      [vw * 0.88, sweepB, 'rgba(250, 204, 21, 0.075)'],
    ] as const) {
      const beam = ctx.createLinearGradient(originX, 0, targetX, vh * 0.78);
      beam.addColorStop(0, color);
      beam.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.moveTo(originX - 18, 0);
      ctx.lineTo(originX + 18, 0);
      ctx.lineTo(targetX + vw * 0.14, vh * 0.82);
      ctx.lineTo(targetX - vw * 0.14, vh * 0.82);
      ctx.closePath();
      ctx.fill();
    }
  }
  ctx.restore();
}

/** Additive lights in world space (call inside the camera transform). Also ages the flash list. */
export function drawWorldLights(
  renderer: CanvasRenderer,
  ctx: CanvasRenderingContext2D,
  engine: GameEngine,
  dt: number,
  darkness: number,
  view: LightingView,
): void {
  const ultra = renderer.particles.graphicsQuality === 'ultra';
  const boost = 0.34 + darkness * 1.6; // 0.34 in daylight, up to ~0.9 in a night cave
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  const flashes = renderer.lightFlashes;
  for (let i = flashes.length - 1; i >= 0; i--) {
    const lf = flashes[i];
    lf.life -= dt;
    if (lf.life <= 0) {
      flashes.splice(i, 1);
      continue;
    }
    if (lf.x + lf.r < view.minX || lf.x - lf.r > view.maxX || lf.y + lf.r < view.minY || lf.y - lf.r > view.maxY) {
      continue;
    }
    const ratio = lf.life / lf.maxLife;
    if (ultra) {
      ctx.save();
      ctx.translate(lf.x, lf.y);
      ctx.scale(1, .075);
      radialLight(ctx, 0, 0, lf.r * (1.7 - ratio * .5), lf.color, .55 * ratio ** 3);
      ctx.restore();
    }
    // Fast attack, eased decay: reads as a real burst of light rather than a fading disc.
    radialLight(ctx, lf.x, lf.y, lf.r * (0.85 + (1 - ratio) * 0.25), lf.color, ratio * ratio * boost * 1.2);
  }

  if (ultra) {
    const active = engine.getActiveWorm();
    if (active?.isCharging) {
      const power = active.chargeRatio;
      radialLight(ctx, active.x, active.y, 48 + 55 * power, '#ffd357', .08 + .2 * power);
    }
    darkness = Math.max(.14, darkness);
  }
  if (darkness > 0.05) {
    const alpha = engine.renderAlpha;
    for (let i = 0; i < engine.projectiles.length; i++) {
      const p = engine.projectiles[i];
      if (!p.alive) continue;
      const glow = PROJECTILE_GLOW[p.weaponId] ?? { color: '#E2E8F0', r: 30 };
      const x = p.prevX !== undefined ? p.prevX + (p.x - p.prevX) * alpha : p.x;
      const y = p.prevY !== undefined ? p.prevY + (p.y - p.prevY) * alpha : p.y;
      if (x < view.minX || x > view.maxX || y < view.minY || y > view.maxY) continue;
      radialLight(ctx, x, y, glow.r, glow.color, darkness * 1.5);
    }

    const t = engine.elapsedTime;
    const zones = engine.surfaceZones.zones;
    for (let i = 0; i < zones.length; i++) {
      const z = zones[i];
      const color = ZONE_GLOW[z.kind];
      if (!color) continue;
      if (z.x + z.radius * 2 < view.minX || z.x - z.radius * 2 > view.maxX) continue;
      const flicker = 0.85 + Math.sin(t * 13 + z.x * 0.1) * 0.08 + Math.sin(t * 29 + z.y) * 0.05;
      radialLight(ctx, z.x, z.y - 6, z.radius * 2.1 * flicker, color, darkness * 1.25);
    }
  }

  ctx.restore();
}

// Project onto the nearest solid surface, never onto water or across an open ledge.
export function drawLandingShadow(ctx: CanvasRenderingContext2D, engine: GameEngine, x: number, y: number) {
  const feet = y + 10;
  const floor = engine.terrain.findSurfaceY(x, feet, Math.min(engine.waterLevel - 2, feet + 144));
  if (floor === null) return;
  const fade = Math.min(1, 1 - (floor - feet) / 144);
  const reach = 9 + 9 * fade;
  const left = engine.terrain.findSurfaceY(x - reach, floor - 10, floor + 10);
  const right = engine.terrain.findSurfaceY(x + reach, floor - 10, floor + 10);
  const lo = left === null ? 0 : -reach;
  const hi = right === null ? 0 : reach;
  if (hi <= lo) return;
  ctx.save();
  ctx.globalAlpha = .54 * fade;
  ctx.fillStyle = '#090e26';
  ctx.beginPath();
  ctx.ellipse(x + (lo + hi) / 2, ((left ?? floor) + (right ?? floor)) / 2 + 1,
    (hi - lo) / 2, 2 + fade * 2, Math.atan2((right ?? floor) - (left ?? floor), hi - lo), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}
