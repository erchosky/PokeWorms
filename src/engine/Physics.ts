import { getHeldItemById } from '../data/heldItems';
import { getSkinById } from '../data/pokemonSkins';
import { getWeatherById, WeatherId } from '../data/weather';
import { CombatResolver } from './CombatResolver';
import { SurfaceZoneManager } from './SurfaceZoneManager';
import { TerrainMask, TERRAIN_ICE, TERRAIN_ROCK } from './TerrainMask';
import {
  CrateEntity,
  GRAVITY,
  ProjectileEntity,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  WORM_HALF_H,
  WORM_HALF_W,
  WormEntity,
} from './types';

export const WIND_ACCEL_SCALE = 2.35; // wind [-100..100] -> [-235..+235] px/s^2
export const MAX_SUBSTEP_PX = 3.0;

export interface ProjectileStepOutcome {
  exploded: boolean;
  bounced: boolean;
  drowned: boolean;
  holyChoirStarted: boolean;
  hitWormId?: string;
}

export interface WormStepOutcome {
  landedImpactVy: number;
  bounced: boolean;
  skidding: boolean;
  drowned: boolean;
  ropeAttached: boolean;
  balloonSaved?: boolean;
}

export interface PhysicsEnv {
  wind?: number;
  weather?: WeatherId;
  surfaceZones?: SurfaceZoneManager;
  /** Story mode weightless rooms: scales the gravity worms feel (projectiles are unaffected). */
  wormGravityScale?: number;
}

export interface TombstoneStepOutcome {
  drowned: boolean;
  bounced: boolean;
}

export class Physics {
  /**
   * Shared ballistic acceleration step so AI solver and live projectiles use identical math.
   */
  static computeBallisticAccel(
    wind: number,
    affectedByWind: number,
    gravityScale: number,
  ): { ax: number; ay: number } {
    return {
      ax: wind * WIND_ACCEL_SCALE * affectedByWind,
      ay: GRAVITY * gravityScale,
    };
  }

  /**
   * Steps a projectile by dt with sub-stepping (never more than 2px per collision check).
   */
  static stepProjectile(
    proj: ProjectileEntity,
    dt: number,
    wind: number,
    waterLevel: number,
    terrain: TerrainMask,
    worms: readonly WormEntity[],
    env?: PhysicsEnv,
  ): ProjectileStepOutcome {
    const outcome: ProjectileStepOutcome = {
      exploded: false,
      bounced: false,
      drowned: false,
      holyChoirStarted: false,
    };

    if (!proj.alive) return outcome;
    proj.age += dt;
    proj.trailTimer += dt;

    // Special case: sticky grenade attached to worm or terrain
    if (proj.stuck) {
      if (proj.stuckWormId) {
        const host = worms.find((w) => w.id === proj.stuckWormId && w.alive);
        if (host) {
          proj.x = host.x + (proj.stuckOffsetX ?? 0);
          proj.y = host.y + (proj.stuckOffsetY ?? 0);
        } else {
          proj.stuck = false;
          proj.stuckWormId = undefined;
        }
      } else {
        // Detach sticky grenade if the terrain underneath was blown up!
        const hasTerrain =
          terrain.isSolid(proj.x, proj.y) ||
          terrain.isSolid(proj.x, proj.y + 4) ||
          terrain.isSolid(proj.x - 4, proj.y) ||
          terrain.isSolid(proj.x + 4, proj.y) ||
          terrain.isSolid(proj.x, proj.y - 4);
        if (!hasTerrain) {
          proj.stuck = false;
        }
      }
      if (proj.stuck) {
        if (proj.fuse > 0) {
          proj.fuse -= dt;
          if (proj.fuse <= 0) {
            outcome.exploded = true;
            return outcome;
          }
        }
        if (proj.y > waterLevel + 6) {
          outcome.drowned = true;
        }
        return outcome;
      }
    }

    // Special case: Super Pokeball waiting on choir countdown
    if (proj.kind === 'holy' && proj.holyStopped) {
      proj.holyCountdown = (proj.holyCountdown ?? 1.2) - dt;
      // Check if floor vanished underneath
      if (!terrain.isSolid(proj.x, proj.y + proj.radius + 3)) {
        proj.vy += GRAVITY * dt;
        proj.y += proj.vy * dt;
      } else {
        proj.vy = 0;
      }
      if (proj.y > waterLevel + 6) {
        outcome.drowned = true;
        return outcome;
      }
      if (proj.holyCountdown <= 0) {
        outcome.exploded = true;
      }
      return outcome;
    }

    // Special case: Rolling Voltorb walker
    if (proj.kind === 'voltorb') {
      return Physics.stepVoltorb(proj, dt, waterLevel, terrain, worms);
    }

    // Countdown fuse for timed grenades (and 5.5s backup fuse for Super Pokéball)
    if (proj.kind === 'holy') {
      if (proj.age >= 5.5) {
        proj.vx = 0;
        proj.vy = 0;
        proj.holyStopped = true;
        if (!proj.holyChoirPlayed) {
          proj.holyChoirPlayed = true;
          outcome.holyChoirStarted = true;
        }
        return outcome;
      }
    } else if (proj.fuse > 0) {
      proj.fuse -= dt;
      if (proj.fuse <= 0) {
        outcome.exploded = true;
        return outcome;
      }
    }

    const weatherDef = getWeatherById(env?.weather);
    const effectiveWind = wind * weatherDef.windAmplifier;
    const psychicZone = env?.surfaceZones?.isInPsychicField(proj.x, proj.y) ?? null;
    const { ax, ay } = Physics.computeBallisticAccel(
      effectiveWind,
      proj.affectedByWind,
      psychicZone ? proj.gravityScale * 0.42 : proj.gravityScale,
    );
    proj.vx += ax * dt;
    proj.vy += ay * dt;
    // Psychic Field gently curves projectiles passing through it!
    if (psychicZone) {
      const dx = proj.x - psychicZone.x;
      const dy = proj.y - psychicZone.y;
      const d = Math.hypot(dx, dy) || 1;
      proj.vx += (-dy / d) * 180 * dt;
      proj.vy += (dx / d) * 140 * dt - 85 * dt;
    }

    const totalDx = proj.vx * dt;
    const totalDy = proj.vy * dt;
    const dist = Math.hypot(totalDx, totalDy);
    const steps = Math.max(1, Math.ceil(dist / MAX_SUBSTEP_PX));
    const stepDx = totalDx / steps;
    const stepDy = totalDy / steps;
    const stepDist = dist / steps;

    for (let s = 0; s < steps; s++) {
      const nextX = proj.x + stepDx;
      const nextY = proj.y + stepDy;

      // Out of horizontal, extreme upper sky, or lower bounds / water
      // Allow high legitimate mortar/Hydro Pump arcs to reach apex and fall back cleanly!
      if (
        nextX < -160 ||
        nextX > WORLD_WIDTH + 160 ||
        nextY < -2800 ||
        nextY > WORLD_HEIGHT + 80
      ) {
        outcome.drowned = true;
        return outcome;
      }
      if (nextY >= waterLevel + 4) {
        proj.x = nextX;
        proj.y = waterLevel + 4;
        outcome.drowned = true;
        return outcome;
      }

      // Check collision with worms (skip owner for first 0.14s so projectile clears muzzle)
      for (const worm of worms) {
        if (!worm.alive) continue;
        if (worm.id === proj.ownerWormId && proj.age < 0.16) continue;
        const hitX = Math.abs(nextX - worm.x) <= WORM_HALF_W + proj.radius * 0.6;
        const hitY = Math.abs(nextY - worm.y) <= WORM_HALF_H + proj.radius * 0.6;
        if (hitX && hitY) {
          proj.x = nextX;
          proj.y = nextY;
          outcome.hitWormId = worm.id;
          if (proj.kind === 'sticky') {
            proj.stuck = true;
            proj.stuckWormId = worm.id;
            proj.stuckOffsetX = nextX - worm.x;
            proj.stuckOffsetY = nextY - worm.y;
            proj.vx = 0;
            proj.vy = 0;
            outcome.bounced = true;
            return outcome;
          }
          if (
            proj.kind === 'grenade' ||
            proj.kind === 'cluster_parent' ||
            proj.kind === 'holy'
          ) {
            if (proj.kind === 'holy') {
              // Deflect gently sideways & damp so Super Pokéball never bounces forever on top of a worm
              const pushDir = nextX >= worm.x ? 1 : -1;
              proj.vx = pushDir * Math.max(35, Math.abs(proj.vx) * 0.35);
              proj.vy = -Math.min(45, Math.abs(proj.vy) * 0.2);
            } else {
              proj.vx = -proj.vx * 0.35;
              proj.vy = -Math.abs(proj.vy) * 0.35 - 30;
            }
            outcome.bounced = true;
            return outcome;
          }
          // Direct impact explosion
          outcome.exploded = true;
          return outcome;
        }
      }

      // Check collision with terrain
      const mat = terrain.get(nextX, nextY);
      if (mat !== 0) {
        // Shadow Ball piercing logic
        if (proj.kind === 'piercing') {
          if (mat === TERRAIN_ROCK) {
            outcome.exploded = true;
            return outcome;
          }
          proj.x = nextX;
          proj.y = nextY;
          proj.inTerrain = true;
          proj.pierceRemaining -= stepDist;
          if (proj.pierceRemaining <= 0) {
            outcome.exploded = true;
            return outcome;
          }
          continue;
        }

        if (proj.kind === 'sticky') {
          proj.stuck = true;
          proj.vx = 0;
          proj.vy = 0;
          outcome.bounced = true;
          return outcome;
        }

        if (
          proj.kind === 'grenade' ||
          proj.kind === 'cluster_parent' ||
          proj.kind === 'holy'
        ) {
          const { nx, ny } = terrain.getSurfaceNormal(nextX, nextY, 5);
          const dot = proj.vx * nx + proj.vy * ny;
          if (dot < 0) {
            const rest = proj.restitution;
            proj.vx = proj.vx - (1 + rest) * dot * nx;
            proj.vy = proj.vy - (1 + rest) * dot * ny;
            // Tangential friction (stronger for Super Pokeball so it settles fast)
            const friction = proj.kind === 'holy' ? 0.62 : 0.86;
            proj.vx *= friction;
            if (Math.hypot(proj.vx, proj.vy) > 55) {
              outcome.bounced = true;
            }
          }
          // Push slightly out of terrain along normal
          proj.x += nx * 1.5;
          proj.y += ny * 1.5;

          // Check if Super Pokeball has come to rest
          if (
            proj.kind === 'holy' &&
            ny < -0.4 &&
            Math.hypot(proj.vx, proj.vy) < 62
          ) {
            proj.vx = 0;
            proj.vy = 0;
            proj.holyStopped = true;
            if (!proj.holyChoirPlayed) {
              proj.holyChoirPlayed = true;
              outcome.holyChoirStarted = true;
            }
            return outcome;
          }
          break;
        }

        // Standard, cluster_child, lightning_bolt -> explode immediately
        proj.x = nextX;
        proj.y = nextY;
        outcome.exploded = true;
        return outcome;
      } else {
        // Air pixel
        if (proj.kind === 'piercing' && proj.inTerrain) {
          // Exited thin terrain wall -> detonate right behind cover!
          proj.x = nextX;
          proj.y = nextY;
          outcome.exploded = true;
          return outcome;
        }
        proj.x = nextX;
        proj.y = nextY;
      }
    }

    // Update rotation
    if (
      proj.kind === 'grenade' ||
      proj.kind === 'cluster_parent' ||
      proj.kind === 'holy' ||
      proj.kind === 'sticky'
    ) {
      proj.rotation += (proj.vx * dt) * 0.05;
    } else if (Math.hypot(proj.vx, proj.vy) > 10) {
      proj.rotation = Math.atan2(proj.vy, proj.vx);
    }

    return outcome;
  }

  private static stepVoltorb(
    proj: ProjectileEntity,
    dt: number,
    waterLevel: number,
    terrain: TerrainMask,
    worms: readonly WormEntity[],
  ): ProjectileStepOutcome {
    const outcome: ProjectileStepOutcome = {
      exploded: false,
      bounced: false,
      drowned: false,
      holyChoirStarted: false,
    };

    proj.fuse -= dt;
    if (proj.fuse <= 0) {
      outcome.exploded = true;
      return outcome;
    }

    const dir = proj.voltorbFacing ?? 1;
    const rollSpeed = 165;
    proj.vx = dir * rollSpeed;
    proj.vy += GRAVITY * dt;
    proj.voltorbHopTimer = (proj.voltorbHopTimer ?? 0) + dt;

    // Horizontal advance with slope climbing
    const dx = proj.vx * dt;
    const stepX = proj.x + dx;
    const r = proj.radius;

    if (stepX < 18 || stepX > WORLD_WIDTH - 18) {
      proj.voltorbFacing = (dir * -1) as 1 | -1;
      outcome.bounced = true;
    } else if (terrain.isSolid(stepX + dir * (r * 0.7), proj.y)) {
      // Try climbing up to 10px
      let climbed = false;
      for (let c = 1; c <= 10; c++) {
        if (!terrain.isSolid(stepX + dir * (r * 0.7), proj.y - c)) {
          proj.x = stepX;
          proj.y -= c;
          climbed = true;
          break;
        }
      }
      if (!climbed) {
        // Wall hit -> reverse direction!
        proj.voltorbFacing = (dir * -1) as 1 | -1;
        outcome.bounced = true;
      }
    } else {
      proj.x = stepX;
    }

    // Vertical fall / ground check
    const nextY = proj.y + proj.vy * dt;
    const vSteps = Math.max(1, Math.ceil(Math.abs(nextY - proj.y) / 2));
    const vStep = (nextY - proj.y) / vSteps;
    let grounded = false;

    for (let i = 0; i < vSteps; i++) {
      const cy = proj.y + vStep;
      if (vStep >= 0 && terrain.isSolid(proj.x, cy + r)) {
        grounded = true;
        proj.vy = 0;
        break;
      } else if (vStep < 0 && terrain.isSolid(proj.x, cy - r)) {
        proj.vy = 40;
        break;
      }
      proj.y = cy;
    }

    if (grounded && proj.voltorbHopTimer >= 0.55) {
      proj.vy = -175;
      proj.voltorbHopTimer = 0;
      outcome.bounced = true;
    }

    proj.rotation += (dir * rollSpeed * dt) / Math.max(6, r);

    if (proj.y >= waterLevel + 4) {
      outcome.drowned = true;
      return outcome;
    }

    // Contact with any enemy worm (or owner after 0.6s) triggers immediate boom
    for (const worm of worms) {
      if (!worm.alive) continue;
      if (worm.id === proj.ownerWormId && proj.age < 0.7) continue;
      if (Math.hypot(proj.x - worm.x, proj.y - worm.y) < r + 14) {
        outcome.exploded = true;
        outcome.hitWormId = worm.id;
        return outcome;
      }
    }

    return outcome;
  }

  /**
   * Steps a worm's physical motion (gravity, air trajectory, landing, rope pendulum, drowning).
   */
  static stepWorm(
    worm: WormEntity,
    dt: number,
    waterLevel: number,
    terrain: TerrainMask,
    ropeControls?: { left: boolean; right: boolean; up: boolean; down: boolean },
    preservePrev: boolean = false,
    env?: PhysicsEnv,
  ): WormStepOutcome {
    const outcome: WormStepOutcome = {
      landedImpactVy: 0,
      bounced: false,
      skidding: false,
      drowned: false,
      ropeAttached: false,
    };
    if (!worm.alive) return outcome;

    const startX = worm.x;
    const startY = worm.y;
    if (!preservePrev) {
      worm.prevX = startX;
      worm.prevY = startY;
    }

    const skin = getSkinById(worm.skinId);

    // 1) Active Látigo Cepa rope shooting or swinging
    if (worm.rope.active) {
      if (worm.rope.shooting) {
        const shootSpeed = 1150;
        const step = shootSpeed * dt;
        const sub = Math.max(1, Math.ceil(step / 2));
        for (let i = 0; i < sub; i++) {
          worm.rope.tipX += (worm.rope.dirX * step) / sub;
          worm.rope.tipY += (worm.rope.dirY * step) / sub;
          const dist = Math.hypot(worm.rope.tipX - worm.x, worm.rope.tipY - worm.y);
          if (terrain.isSolid(worm.rope.tipX, worm.rope.tipY)) {
            worm.rope.shooting = false;
            worm.rope.anchorX = worm.rope.tipX;
            worm.rope.anchorY = worm.rope.tipY;
            worm.rope.length = Math.max(36, Math.min(340, dist));
            worm.grounded = false;
            outcome.ropeAttached = true;
            break;
          }
          if (dist >= 340) {
            worm.rope.active = false;
            worm.rope.shooting = false;
            break;
          }
        }
      } else {
        // Verify anchor point is still solid terrain; detach immediately if blown up
        if (!terrain.isSolid(worm.rope.anchorX, worm.rope.anchorY)) {
          worm.rope.active = false;
          return outcome;
        }
        // Real pendulum physics
        const controls = ropeControls ?? { left: false, right: false, up: false, down: false };
        if (controls.up) worm.rope.length = Math.max(36, worm.rope.length - 160 * dt);
        if (controls.down) worm.rope.length = Math.min(340, worm.rope.length + 160 * dt);

        worm.vy += GRAVITY * (worm.normalized ? 1.0 : skin.gravityMod) * (env?.wormGravityScale ?? 1) * dt;

        // Tangent swing impulse from A/D
        const rx = worm.x - worm.rope.anchorX;
        const ry = worm.y - worm.rope.anchorY;
        const dist = Math.hypot(rx, ry) || 1;
        const nx = rx / dist;
        const ny = ry / dist;
        // Tangent vector pointing right when hanging below anchor
        const tx = -ny;
        const ty = nx;

        const swingForce = 390;
        if (controls.left) {
          worm.vx -= tx * swingForce * dt;
          worm.vy -= ty * swingForce * dt;
          worm.facing = -1;
        }
        if (controls.right) {
          worm.vx += tx * swingForce * dt;
          worm.vy += ty * swingForce * dt;
          worm.facing = 1;
        }

        // Integrate tentative position
        let nextX = worm.x + worm.vx * dt;
        let nextY = worm.y + worm.vy * dt;

        // Enforce rope length constraint (taut string)
        const nrx = nextX - worm.rope.anchorX;
        const nry = nextY - worm.rope.anchorY;
        const nDist = Math.hypot(nrx, nry) || 1;
        if (nDist > worm.rope.length) {
          const cnx = nrx / nDist;
          const cny = nry / nDist;
          nextX = worm.rope.anchorX + cnx * worm.rope.length;
          nextY = worm.rope.anchorY + cny * worm.rope.length;
          // Remove outward radial velocity component
          const radialVel = worm.vx * cnx + worm.vy * cny;
          if (radialVel > 0) {
            worm.vx -= radialVel * cnx;
            worm.vy -= radialVel * cny;
          }
        }

        // Slight air damping
        worm.vx *= 0.996;
        worm.vy *= 0.996;

        // Prevent swinging into solid rock using full worm collision box
        if (!terrain.hasBodyCollision(nextX, nextY, WORM_HALF_W - 1, WORM_HALF_H - 1)) {
          worm.x = nextX;
          worm.y = nextY;
        } else {
          worm.vx *= -0.3;
          worm.vy *= -0.3;
        }

        if (worm.y >= waterLevel + 8) {
          worm.rope.active = false;
          outcome.drowned = true;
        }
        return outcome;
      }
    }

    // 2) Standard ground check when stationary (skip redundant slope calculation!)
    if (worm.grounded && !worm.skidding && Math.abs(worm.vx) < 1 && Math.abs(worm.vy) < 1) {
      if (!terrain.hasGroundSupport(worm.x, worm.y + WORM_HALF_H + 2, 7)) {
        worm.grounded = false;
      } else {
        if (worm.y >= waterLevel + 8) {
          outcome.drowned = true;
        }
        return outcome;
      }
    }

    // 3) Airborne, bouncing, or skidding integration with sub-steps
    const weatherDef = getWeatherById(env?.weather);
    const effectiveWeight = CombatResolver.getEffectiveWeight(worm);
    const heldItem = getHeldItemById(worm.heldItem);
    const inPsychic = Boolean(env?.surfaceZones?.isInPsychicField(worm.x, worm.y));
    const gravScale = skin.gravityMod * (inPsychic ? 0.48 : 1.0) * (env?.wormGravityScale ?? 1);
    worm.vy += GRAVITY * gravScale * dt;

    // Strong wind pushes airborne worms scaled inversely by weight!
    if (!worm.grounded && env?.wind) {
      const windResist = worm.heldItemUsed ? 1.0 : heldItem.windResistMod;
      const windPush =
        env.wind *
        weatherDef.windAmplifier *
        (weatherDef.id === 'gale' ? 1.25 : 0.35) *
        (1 / effectiveWeight) *
        windResist;
      worm.vx += windPush * dt;
    }
    const dx = worm.vx * dt;
    const dy = worm.vy * dt;
    const dist = Math.hypot(dx, dy);
    const steps = Math.max(1, Math.ceil(dist / 2.5));
    const sdx = dx / steps;
    const sdy = dy / steps;

    for (let i = 0; i < steps; i++) {
      // Horizontal move (check head, upper torso, mid, and lower torso against overhangs)
      const testX = worm.x + sdx;
      const leadX = testX + Math.sign(sdx) * (WORM_HALF_W - 2);
      if (testX < WORM_HALF_W || testX > WORLD_WIDTH - WORM_HALF_W) {
        worm.vx = -worm.vx * 0.45;
        if (Math.abs(worm.vx) > 70) outcome.bounced = true;
      } else if (
        sdx !== 0 &&
        (terrain.isSolid(leadX, worm.y - WORM_HALF_H + 2) ||
          terrain.isSolid(leadX, worm.y - 8) ||
          terrain.isSolid(leadX, worm.y) ||
          terrain.isSolid(leadX, worm.y + 6))
      ) {
        // Wall / overhang bounce — Worms-style wall smack!
        if (Math.abs(worm.vx) > 95) {
          outcome.bounced = true;
          worm.tumbling = true;
        }
        worm.vx = -worm.vx * 0.48;
      } else {
        worm.x = testX;
      }

      // Vertical move
      const testY = worm.y + sdy;
      if (sdy > 0) {
        // Falling down -> check feet
        if (terrain.hasGroundSupport(worm.x, testY + WORM_HALF_H, 6)) {
          const impactVy = worm.vy;
          const horizSpd = Math.abs(worm.vx);
          outcome.landedImpactVy = Math.max(outcome.landedImpactVy, impactVy);

          // Worms-style energetic multi-bounce & tumbling skim (only for blast launches or high falls, NEVER normal jumps!)
          if ((worm.tumbling && impactVy > 155) || (impactVy > 340 && horizSpd > 140)) {
            const { nx, ny } = terrain.getSurfaceNormal(worm.x, testY + WORM_HALF_H, 2);
            const dot = worm.vx * nx + worm.vy * ny;
            if (dot < 0) {
              const rest = impactVy > 280 ? 0.46 : 0.36;
              worm.vx = (worm.vx - (1 + rest) * dot * nx) * 0.78;
              worm.vy = (worm.vy - (1 + rest) * dot * ny) * 0.78;
            } else {
              worm.vy = -impactVy * 0.4;
              worm.vx *= 0.76;
            }
            outcome.bounced = true;
            worm.grounded = false;
            worm.tumbling = true;
            if (Math.abs(worm.vy) < 65) {
              worm.vy = 0;
              worm.grounded = true;
              worm.skidding = Math.abs(worm.vx) > 45;
            }
          } else {
            worm.vy = 0;
            if (worm.tumbling || horizSpd > 145) {
              // Enter Worms-style ground skid on high-speed blast landings
              worm.vx *= 0.78;
              worm.skidding = Math.abs(worm.vx) > 36;
              if (worm.skidding) outcome.skidding = true;
            } else {
              // Normal jump / medium fall landing: damp cleanly without micro-bounce or abrupt dead-stop
              worm.vx = impactVy > 110 && horizSpd > 35 ? worm.vx * 0.42 : 0;
              worm.skidding = false;
            }
            worm.grounded = true;
            if (!worm.skidding) {
              worm.tumbling = false;
              worm.airSpinAngle = 0;
            }
          }
          if (Math.abs(worm.x - startX) > 1.5 || Math.abs(worm.y - startY) > 1.5 || impactVy > 60) {
            worm.slopeAngle = terrain.getSlopeAngle(worm.x, worm.y + WORM_HALF_H);
          }
          break;
        } else {
          worm.y = testY;
          worm.grounded = false;
        }
      } else if (sdy < 0) {
        // Moving up -> check left, center, and right of head!
        const headY = testY - WORM_HALF_H + 2;
        if (
          terrain.isSolid(worm.x, headY) ||
          terrain.isSolid(worm.x - 6, headY) ||
          terrain.isSolid(worm.x + 6, headY)
        ) {
          worm.vy = Math.abs(worm.vy) * 0.28;
          if (Math.abs(worm.vy) > 55) outcome.bounced = true;
          break;
        } else {
          worm.y = testY;
          worm.grounded = false;
        }
      }

      // Drown check (with Air Balloon save!)
      if (worm.y >= waterLevel + 8) {
        if (worm.heldItem === 'air_balloon' && !worm.heldItemUsed) {
          worm.heldItemUsed = true;
          worm.y = waterLevel - 10;
          worm.vy = -345;
          worm.vx = worm.vx * 0.5 + (worm.x < WORLD_WIDTH * 0.5 ? 65 : -65);
          worm.grounded = false;
          worm.tumbling = true;
          outcome.balloonSaved = true;
          return outcome;
        }
        outcome.drowned = true;
        return outcome;
      }
    }

    // Ground skidding / slope slide & friction (Hail / Ice terrain makes light worms slide farther!)
    if (worm.grounded) {
      const onIceTerrain =
        terrain.get(worm.x, worm.y + WORM_HALF_H + 2) === TERRAIN_ICE ||
        terrain.get(worm.x - 4, worm.y + WORM_HALF_H + 2) === TERRAIN_ICE ||
        terrain.get(worm.x + 4, worm.y + WORM_HALF_H + 2) === TERRAIN_ICE;
      const onIce = onIceTerrain || Boolean(env?.surfaceZones?.isOnIce(worm.x, worm.y));
      const slipFactor = Math.max(weatherDef.slipperyFactor, onIce ? 0.85 : 0);
      const weightTraction = Math.min(1.4, Math.max(0.65, effectiveWeight));
      if (worm.skidding) {
        // Slide along slopes smoothly and shed sparks/dust!
        const slopePush = Math.sin(worm.slopeAngle) * (210 + slipFactor * 120);
        worm.vx += slopePush * dt;
        const frictionBase = slipFactor > 0 ? Math.min(0.84, 0.24 + (slipFactor * 0.56) / weightTraction) : 0.24;
        worm.vx *= Math.pow(frictionBase, dt);
        // Keep feet snapped to downward slope while skidding
        if (!terrain.hasGroundSupport(worm.x, worm.y + WORM_HALF_H + 1, 6)) {
          let snapped = false;
          for (let drop = 2; drop <= 6; drop++) {
            if (terrain.hasGroundSupport(worm.x, worm.y + WORM_HALF_H + drop, 6)) {
              worm.y += drop;
              snapped = true;
              break;
            }
          }
          if (!snapped) {
            worm.grounded = false;
            worm.tumbling = true;
          }
        }
        if (Math.abs(worm.x - startX) > 1.5 || Math.abs(worm.y - startY) > 1.5) {
          worm.slopeAngle = terrain.getSlopeAngle(worm.x, worm.y + WORM_HALF_H);
        }
        worm.airSpinAngle = worm.slopeAngle + Math.sign(worm.vx || 1) * 0.35;
        outcome.skidding = Math.abs(worm.vx) > 28;
        if (Math.abs(worm.vx) < 22) {
          worm.vx = 0;
          worm.skidding = false;
          worm.tumbling = false;
          worm.airSpinAngle = 0;
        }
      } else {
        const stopFriction = slipFactor > 0 ? Math.min(0.75, 0.05 + (slipFactor * 0.65) / weightTraction) : 0.05;
        worm.vx *= Math.pow(stopFriction, dt);
        if (Math.abs(worm.vx) < 8) worm.vx = 0;
      }
    } else {
      // Spin dramatically in air if tumbling or launched with significant speed
      const spd = Math.hypot(worm.vx, worm.vy);
      if (worm.tumbling || spd > 190) {
        const spinRate = Math.min(18, 7 + spd * 0.022);
        worm.airSpinAngle += Math.sign(worm.vx || worm.facing) * spinRate * dt;
      }
    }

    if (worm.y >= waterLevel + 8) {
      if (worm.heldItem === 'air_balloon' && !worm.heldItemUsed) {
        worm.heldItemUsed = true;
        worm.y = waterLevel - 10;
        worm.vy = -345;
        worm.grounded = false;
        worm.tumbling = true;
        outcome.balloonSaved = true;
      } else {
        outcome.drowned = true;
      }
    }

    return outcome;
  }

  /**
   * Steps a falling/grounded crate or mine.
   */
  static stepCrate(
    crate: CrateEntity,
    dt: number,
    wind: number,
    waterLevel: number,
    terrain: TerrainMask,
  ): { drowned: boolean; landed: boolean } {
    if (!crate.alive) return { drowned: false, landed: false };
    crate.prevX = crate.x;
    crate.prevY = crate.y;
    crate.bobPhase += dt * 3;

    if (crate.grounded) {
      if (!terrain.hasGroundSupport(crate.x, crate.y + 13, 8)) {
        crate.grounded = false;
        crate.parachute = false;
      } else {
        if (crate.y >= waterLevel + 6) {
          crate.alive = false;
          return { drowned: true, landed: false };
        }
        return { drowned: false, landed: false };
      }
    }

    if (crate.parachute) {
      crate.vy = 155;
      crate.x = Math.max(
        40,
        Math.min(WORLD_WIDTH - 40, crate.x + wind * 0.22 * dt),
      );
    } else {
      crate.vy = Math.min(480, crate.vy + GRAVITY * dt);
    }

    const nextY = crate.y + crate.vy * dt;
    const steps = Math.max(1, Math.ceil(Math.abs(nextY - crate.y) / 2));
    const stepY = (nextY - crate.y) / steps;

    for (let i = 0; i < steps; i++) {
      const cy = crate.y + stepY;
      if (terrain.hasGroundSupport(crate.x, cy + 12, 8)) {
        crate.grounded = true;
        crate.parachute = false;
        crate.vy = 0;
        if (crate.kind === 'mine') {
          crate.mineArmed = true;
        }
        return { drowned: false, landed: true };
      }
      crate.y = cy;
      if (crate.y >= waterLevel + 6) {
        crate.alive = false;
        return { drowned: true, landed: false };
      }
    }

    return { drowned: false, landed: false };
  }

  /**
   * Steps a physical tombstone (gravity, bounce, slope angle, knockback & drowning).
   */
  static stepTombstone(
    worm: WormEntity,
    dt: number,
    waterLevel: number,
    terrain: TerrainMask,
  ): TombstoneStepOutcome {
    const out: TombstoneStepOutcome = { drowned: false, bounced: false };
    if (worm.tombstoneX === undefined || worm.tombstoneY === undefined) return out;

    let tx = worm.tombstoneX;
    let ty = worm.tombstoneY;
    let vx = worm.tombstoneVx ?? 0;
    let vy = worm.tombstoneVy ?? 0;

    if (worm.tombstoneGrounded && Math.abs(vx) < 4 && Math.abs(vy) < 4) {
      if (!terrain.hasGroundSupport(tx, ty + 13, 8)) {
        worm.tombstoneGrounded = false;
      } else {
        if (ty >= waterLevel + 8) {
          out.drowned = true;
        }
        return out;
      }
    }

    vy = Math.min(540, vy + GRAVITY * 0.9 * dt);
    const dx = vx * dt;
    const dy = vy * dt;
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 2.5));
    const sdx = dx / steps;
    const sdy = dy / steps;

    for (let i = 0; i < steps; i++) {
      const nx = tx + sdx;
      if (nx < 16 || nx > WORLD_WIDTH - 16 || terrain.isSolid(nx + Math.sign(sdx) * 10, ty)) {
        vx = -vx * 0.35;
      } else {
        tx = nx;
      }

      const ny = ty + sdy;
      if (sdy >= 0 && terrain.hasGroundSupport(tx, ny + 12, 8)) {
        if (vy > 110) {
          vy = -vy * 0.3;
          vx *= 0.6;
          out.bounced = true;
        } else {
          vy = 0;
          vx *= 0.35;
          if (Math.abs(vx) < 12) vx = 0;
          worm.tombstoneGrounded = true;
        }
        worm.tombstoneAngle = terrain.getSlopeAngle(tx, ty + 12) * 0.85;
        break;
      } else if (sdy < 0 && terrain.isSolid(tx, ny - 10)) {
        vy = Math.abs(vy) * 0.2;
        break;
      } else {
        ty = ny;
        worm.tombstoneGrounded = false;
      }

      if (ty >= waterLevel + 8) {
        out.drowned = true;
        break;
      }
    }

    if (worm.tombstoneGrounded) {
      vx *= Math.pow(0.06, dt);
      if (Math.abs(vx) < 6) vx = 0;
    }

    worm.tombstoneX = tx;
    worm.tombstoneY = ty;
    worm.tombstoneVx = vx;
    worm.tombstoneVy = vy;
    return out;
  }
}
