import type { WormDrawOptions } from './WormRenderer';

/**
 * Per-worm memory for the purely visual procedural animation layer. Lives in the renderer only, so it
 * never touches deterministic engine state (replays / online lockstep stay identical).
 */
interface WormAnimMemory {
  lastT: number;
  grounded: boolean;
  lastVy: number;
  facing: 1 | -1;
  wasCharging: boolean;
  landT: number;
  landStrength: number;
  turnT: number;
  fireT: number;
  hurtT: number;
  lastHurt: number;
  idleSince: number;
  seed: number;
}

const animMemory = new Map<string, WormAnimMemory>();
const ANIM_MEMORY_MAX = 64;

function hashSeed(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 1000) / 1000;
}

function getAnimMemory(id: string, opts: WormDrawOptions): WormAnimMemory {
  let mem = animMemory.get(id);
  // A big time jump (new match, resume, replay seek) resets the memory instead of firing stale effects.
  if (!mem || opts.time < mem.lastT || opts.time - mem.lastT > 2) {
    if (!mem && animMemory.size >= ANIM_MEMORY_MAX) {
      const oldest = animMemory.keys().next().value;
      if (oldest !== undefined) animMemory.delete(oldest);
    }
    mem = {
      lastT: opts.time,
      grounded: opts.grounded ?? true,
      lastVy: 0,
      facing: opts.facing,
      wasCharging: opts.isCharging,
      landT: -99,
      landStrength: 0,
      turnT: -99,
      fireT: -99,
      hurtT: -99,
      lastHurt: opts.hurtTimer ?? 0,
      idleSince: opts.time,
      seed: hashSeed(id),
    };
    animMemory.set(id, mem);
  }
  return mem;
}

/** Damped spring curve: starts at 1, oscillates and settles to 0 over `dur` seconds. */
function dampedWobble(age: number, dur: number, freq: number): number {
  if (age < 0 || age > dur) return 0;
  const k = age / dur;
  return Math.cos(age * freq) * (1 - k) * (1 - k);
}

export interface ProceduralPose {
  scaleX: number;
  scaleY: number;
  bounceY: number;
  tilt: number;
  offsetX: number;
  zzz: number;
}

/**
 * Procedural "cut-out" animation layered on top of the base pose from a single static sprite:
 * anticipation/stretch while jumping, landing squash, turn-around squeeze, firing recoil, hurt
 * recoil wobble, aim lean, charge tremble and idle quirks (stretch hop, sleepy Zzz).
 */
export function computeProceduralPose(opts: WormDrawOptions): ProceduralPose {
  const pose: ProceduralPose = { scaleX: 1, scaleY: 1, bounceY: 0, tilt: 0, offsetX: 0, zzz: 0 };
  if (!opts.wormId) return pose;
  const t = opts.time;
  const mem = getAnimMemory(opts.wormId, opts);
  const grounded = opts.grounded ?? true;
  const vy = opts.vy ?? 0;
  const hurt = opts.hurtTimer ?? 0;
  const isFlying = opts.animState === 'flying';

  // --- Event detection (edges between frames) ---
  if (grounded && !mem.grounded) {
    mem.landT = t;
    mem.landStrength = Math.min(1, Math.max(0.25, Math.abs(mem.lastVy) / 420));
  }
  if (opts.facing !== mem.facing) mem.turnT = t;
  if (mem.wasCharging && !opts.isCharging && opts.isActive) mem.fireT = t;
  if (hurt > mem.lastHurt + 0.05) mem.hurtT = t;
  const moving = opts.animState === 'walk' || !grounded || opts.isCharging || hurt > 0;
  if (moving || opts.isActive) mem.idleSince = t;

  mem.grounded = grounded;
  mem.lastVy = grounded ? 0 : vy;
  mem.facing = opts.facing;
  mem.wasCharging = opts.isCharging;
  mem.lastHurt = hurt;
  mem.lastT = t;

  if (opts.dyingPhase === 'countdown' || opts.animState === 'victory') return pose;

  // --- Airborne stretch (regular jumps; tumbling keeps its own spin) ---
  if (!grounded && !isFlying) {
    const s = Math.max(-1, Math.min(1, -vy / 380));
    pose.scaleY *= 1 + Math.abs(s) * 0.14;
    pose.scaleX *= 1 - Math.abs(s) * 0.09;
    pose.tilt += s * 0.08;
  }

  // --- Landing squash ---
  const landW = dampedWobble(t - mem.landT, 0.34, 26) * mem.landStrength;
  pose.scaleY *= 1 - landW * 0.24;
  pose.scaleX *= 1 + landW * 0.2;

  // --- Turn-around squeeze (sprite "flips" through a thin pose) ---
  const turnAge = t - mem.turnT;
  if (turnAge >= 0 && turnAge < 0.14) {
    pose.scaleX *= 0.55 + (turnAge / 0.14) * 0.45;
  }

  // --- Firing recoil: kick back opposite to facing, squash then settle ---
  const fireW = dampedWobble(t - mem.fireT, 0.3, 22);
  pose.offsetX -= Math.max(0, fireW) * 5 * opts.facing;
  pose.scaleX *= 1 + fireW * 0.12;
  pose.scaleY *= 1 - fireW * 0.1;

  // --- Hurt recoil: lean back + jelly wobble ---
  const hurtW = dampedWobble(t - mem.hurtT, 0.5, 30);
  pose.tilt -= hurtW * 0.22 * opts.facing;
  pose.scaleX *= 1 - hurtW * 0.14;
  pose.scaleY *= 1 + hurtW * 0.12;

  // --- Aim lean + charge tremble (active worm only) ---
  if (opts.isActive && grounded && (opts.animState === 'aim' || opts.animState === 'idle' || opts.isCharging)) {
    pose.tilt += -opts.aimAngle * 0.12 * opts.facing;
  }
  if (opts.isCharging) {
    const c = Math.max(0, Math.min(1, opts.chargeRatio ?? 0));
    pose.offsetX += Math.sin(t * 70) * c * 1.4;
    pose.scaleY *= 1 - c * 0.05;
  }

  // --- Being aimed at: nervous shiver ---
  if (opts.aimedAt && !opts.isActive && grounded) {
    pose.offsetX += Math.sin(t * 46 + mem.seed * 10) * 0.7;
  }

  // --- Idle quirks for worms waiting their turn ---
  const idleFor = t - mem.idleSince;
  if (grounded && !opts.isActive && idleFor > 3) {
    const period = 5.5 + mem.seed * 3;
    const phase = (t + mem.seed * period) % period;
    if (phase < 0.45) {
      // Little stretch-hop: anticipation squash then a pop upwards.
      const k = phase / 0.45;
      const hop = Math.sin(k * Math.PI);
      pose.bounceY -= hop * 4;
      pose.scaleY *= k < 0.25 ? 1 - (0.25 - k) * 0.4 : 1 + hop * 0.06;
      pose.scaleX *= k < 0.25 ? 1 + (0.25 - k) * 0.3 : 1 - hop * 0.04;
    }
    if (idleFor > 14 && opts.hp > 0) pose.zzz = Math.min(1, (idleFor - 14) / 1.5);
  }

  return pose;
}
