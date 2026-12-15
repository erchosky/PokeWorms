import { Color, Vector4 } from 'three/webgpu';
import { uniform, uniformArray } from 'three/tsl';
import type { GameEngine } from '../../engine/GameEngine';
import type { CharacterFlash } from '../characterLight';
import { collectPropLights, type PlacedBiomeProp, type PropLightEmitter } from '../canvas/biomeProps';
import { WeaponRenderer } from '../WeaponRenderer';

export const MAX_GPU_LIGHTS = 8;

interface CandidateLight {
  x: number;
  y: number;
  radius: number;
  intensity: number;
  r: number;
  g: number;
  b: number;
  priority: number;
}

const PROJECTILE_LIGHT_COLORS: Record<string, { hex: number; r: number; intensity: number }> = {
  flamethrower: { hex: 0xff8c2b, r: 120, intensity: 1.45 },
  hydro_pump: { hex: 0x38bdf8, r: 95, intensity: 0.9 },
  thunder: { hex: 0xfef08a, r: 175, intensity: 2.1 },
  shadow_ball: { hex: 0xa855f7, r: 135, intensity: 1.55 },
  draco_meteor: { hex: 0xff7b36, r: 165, intensity: 1.95 },
  hyper_beam: { hex: 0xfde047, r: 210, intensity: 2.4 },
  super_pokeball: { hex: 0xfacc15, r: 145, intensity: 1.7 },
  sludge_bomb: { hex: 0xc084fc, r: 85, intensity: 0.85 },
  seed_bomb: { hex: 0x4ade80, r: 80, intensity: 0.75 },
};

const ZONE_LIGHT_COLORS: Record<string, { hex: number; intensity: number }> = {
  fire: { hex: 0xff7a1a, intensity: 1.35 },
  psychic: { hex: 0xe879f9, intensity: 1.15 },
  cursed: { hex: 0x9333ea, intensity: 1.2 },
};

const scratchColor = new Color();

/**
 * Shared GPU Dynamic Light Pool (up to 8 simultaneous lights in world coordinates).
 * Illuminates BOTH the 2.5D SDF terrain AND characters/props with terrain shadow occlusion.
 */
export class GpuLightManager {
  /** (worldX, worldY, radius, intensity) per light slot */
  readonly lightPosData: Vector4[] = Array.from({ length: MAX_GPU_LIGHTS }, () => new Vector4(0, 0, 1, 0));
  /** (r, g, b, unused) HDR linear light color per slot */
  readonly lightColData: Vector4[] = Array.from({ length: MAX_GPU_LIGHTS }, () => new Vector4(0, 0, 0, 0));

  readonly uLightPos = uniformArray(this.lightPosData, 'vec4');
  readonly uLightCol = uniformArray(this.lightColData, 'vec4');
  readonly uLightCount = uniform(0);
  readonly uLightningFlash = uniform(0);

  private readonly candidates: CandidateLight[] = [];
  private readonly propEmitters: PropLightEmitter[] = [];
  private lightningTimer = 0;

  triggerLightning(strength = 1.0): void {
    this.lightningTimer = Math.max(this.lightningTimer, strength);
  }

  update(
    engine: GameEngine,
    flashes: readonly CharacterFlash[],
    props: readonly PlacedBiomeProp[],
    maxLights: number,
    viewMinX: number,
    viewMaxX: number,
    viewMinY: number,
    viewMaxY: number,
    dt: number,
  ): number {
    const t = engine.elapsedTime;
    const alpha = engine.renderAlpha;
    const limit = Math.max(0, Math.min(MAX_GPU_LIGHTS, maxLights));

    // Periodic subtle storm lightning during rain / gale
    if (dt > 0) {
      this.lightningTimer = Math.max(0, this.lightningTimer - dt * 3.8);
      if ((engine.weather === 'rain' || engine.weather === 'gale') && this.lightningTimer <= 0) {
        const cycle = Math.sin(t * 0.41) * Math.sin(t * 1.17 + 0.8);
        if (cycle > 0.988) {
          this.lightningTimer = 0.85;
        }
      }
    }
    this.uLightningFlash.value = this.lightningTimer * this.lightningTimer;

    this.candidates.length = 0;
    const margin = 220;

    // 1. Explosion & ability flashes (highest priority)
    for (let i = 0; i < flashes.length; i++) {
      const f = flashes[i];
      if (f.life <= 0 || f.maxLife <= 0) continue;
      if (f.x + f.r < viewMinX - margin || f.x - f.r > viewMaxX + margin) continue;
      const ratio = f.life / f.maxLife;
      scratchColor.set(f.color);
      this.candidates.push({
        x: f.x,
        y: f.y,
        radius: f.r * (0.9 + (1 - ratio) * 0.35),
        intensity: ratio * ratio * 2.4,
        r: scratchColor.r,
        g: scratchColor.g,
        b: scratchColor.b,
        priority: 100 + ratio * 50,
      });
    }

    // 2. Active Hyper Beam core light
    if (engine.hyperBeam?.active) {
      const hb = engine.hyperBeam;
      const mx = (hb.originX + hb.endX) * 0.5;
      const my = (hb.originY + hb.endY) * 0.5;
      this.candidates.push({
        x: mx,
        y: my,
        radius: 340,
        intensity: 2.6,
        r: 1.0,
        g: 0.92,
        b: 0.45,
        priority: 140,
      });
    }

    // 3. Charging active worm weapon muzzle anticipation glow
    const activeWorm = engine.getActiveWorm();
    const activeTeam = engine.getActiveTeam();
    if (activeWorm?.alive && activeWorm.isCharging && activeTeam) {
      const drawX = activeWorm.prevX + (activeWorm.x - activeWorm.prevX) * alpha;
      const drawY = activeWorm.prevY + (activeWorm.y - activeWorm.prevY) * alpha;
      const muzzle = WeaponRenderer.getWeaponMuzzleWorldPos(activeWorm, activeTeam.selectedWeapon, drawX, drawY);
      const power = activeWorm.chargeRatio;
      scratchColor.set(muzzle.color);
      this.candidates.push({
        x: muzzle.x,
        y: muzzle.y,
        radius: 75 + power * 115,
        intensity: 0.45 + power * 1.45,
        r: scratchColor.r,
        g: scratchColor.g,
        b: scratchColor.b,
        priority: 85 + power * 20,
      });
    }

    // 4. Flying glowing projectiles
    for (let i = 0; i < engine.projectiles.length; i++) {
      const p = engine.projectiles[i];
      if (!p.alive) continue;
      const px = p.prevX !== undefined ? p.prevX + (p.x - p.prevX) * alpha : p.x;
      const py = p.prevY !== undefined ? p.prevY + (p.y - p.prevY) * alpha : p.y;
      if (px < viewMinX - margin || px > viewMaxX + margin || py < viewMinY - margin || py > viewMaxY + margin) continue;
      const spec = PROJECTILE_LIGHT_COLORS[p.weaponId] ?? { hex: 0xffe4b5, r: 85, intensity: 0.8 };
      scratchColor.setHex(spec.hex);
      this.candidates.push({
        x: px,
        y: py,
        radius: spec.r,
        intensity: spec.intensity,
        r: scratchColor.r,
        g: scratchColor.g,
        b: scratchColor.b,
        priority: 75,
      });
    }

    // 5. Burning / psychic / cursed surface zones
    const zones = engine.surfaceZones.zones;
    for (let i = 0; i < zones.length; i++) {
      const z = zones[i];
      const spec = ZONE_LIGHT_COLORS[z.kind];
      if (!spec) continue;
      if (z.x + z.radius * 2 < viewMinX - margin || z.x - z.radius * 2 > viewMaxX + margin) continue;
      const flicker = 0.85 + Math.sin(t * 11 + z.x * 0.13) * 0.12 + Math.sin(t * 23 + z.y) * 0.06;
      scratchColor.setHex(spec.hex);
      this.candidates.push({
        x: z.x,
        y: z.y - 10,
        radius: z.radius * 2.5,
        intensity: spec.intensity * flicker,
        r: scratchColor.r,
        g: scratchColor.g,
        b: scratchColor.b,
        priority: 55,
      });
    }

    // 6. Emissive biome props (Lavender lanterns & candles, Cerulean crystals/mushrooms, Cinnabar lava vents)
    collectPropLights(props, t, this.propEmitters);
    for (let i = 0; i < this.propEmitters.length; i++) {
      const e = this.propEmitters[i];
      if (e.x + e.radius < viewMinX - margin || e.x - e.radius > viewMaxX + margin) continue;
      scratchColor.set(e.color);
      const nightBoost = engine.timeOfDay === 'night' ? 1.35 : 0.95;
      this.candidates.push({
        x: e.x,
        y: e.y,
        radius: e.radius,
        intensity: e.intensity * nightBoost * 0.92,
        r: scratchColor.r,
        g: scratchColor.g,
        b: scratchColor.b,
        priority: 30,
      });
    }

    if (this.candidates.length > limit) {
      this.candidates.sort((a, b) => b.priority - a.priority);
    }
    const count = Math.min(limit, this.candidates.length);
    for (let i = 0; i < MAX_GPU_LIGHTS; i++) {
      if (i < count) {
        const c = this.candidates[i];
        this.lightPosData[i].set(c.x, c.y, Math.max(1, c.radius), c.intensity);
        this.lightColData[i].set(c.r, c.g, c.b, 1);
      } else {
        this.lightPosData[i].set(0, 0, 1, 0);
        this.lightColData[i].set(0, 0, 0, 0);
      }
    }
    this.uLightCount.value = count;
    return count;
  }
}
