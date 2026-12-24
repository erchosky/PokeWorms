/**
 * GameEngine system — Client side of online sync: applies full/delta snapshots, jitter buffer, interpolation and local input prediction.
 *
 * Functions take the engine as their first argument and operate on its state; GameEngine keeps
 * the state and thin public delegators. See src/engine/GameEngine.ts.
 */
import { createInitialAmmo, getWeaponById } from '../../data/weapons';
import { applyWormWalkStep } from '../MovementPhysics';
import {
  CHARGE_PER_SECOND,
  CrateEntity,
  FallingTerrainChunk,
  ProjectileEntity,
  SpeechBubbleEntity,
  TeamState,
  WormEntity,
} from '../types';
import { decodeAmmoInPlace, PROJECTILE_LAUNCH_KEYS } from './netCodec';
import type { EngineDeltaSnapshot, EngineNetworkSnapshot, WireStateSync } from '../../net/protocol';
import type { GameEngine } from '../GameEngine';
import * as hudSys from './hud';

export function updateRemoteJitterBuffer(engine: GameEngine, serverElapsedTime: number): void {
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  if (engine.lastSnapshotReceivedAt > 0) {
    const arrivalDt = (now - engine.lastSnapshotReceivedAt) / 1000;
    // Sample consecutive packets only: 30 Hz during shots (33 ms), 20 Hz otherwise (50 ms).
    // Idle gaps (> 95 ms, nothing changed) are ignored so the estimate never inflates.
    if (arrivalDt >= 0.02 && arrivalDt <= 0.095) {
      // Faster when the cadence speeds up, so 30 Hz frames are not interpolated over 50 ms
      const weight = arrivalDt < engine.remoteSnapshotInterval ? 0.3 : 0.15;
      engine.remoteSnapshotInterval = Math.max(
        0.03,
        Math.min(0.085, engine.remoteSnapshotInterval * (1 - weight) + arrivalDt * weight),
      );
    }
  }
  engine.lastSnapshotReceivedAt = now;
  engine.remoteInterpolateElapsed = 0;

  // Smoothly correct elapsedTime only on large drift so water waves & breathing never stutter!
  const drift = serverElapsedTime - engine.elapsedTime;
  if (Math.abs(drift) > 0.35 || engine.elapsedTime === 0) {
    engine.elapsedTime = serverElapsedTime;
  } else {
    engine.elapsedTime += drift * 0.12;
  }
}

export function applyWireSync(engine: GameEngine, sync: WireStateSync): void {
  if ('d' in sync && sync.d === 1) {
    applyNetworkDelta(engine, sync);
  } else {
    applyNetworkSnapshot(engine, sync as EngineNetworkSnapshot);
  }
}

export function applyNetworkSnapshot(engine: GameEngine, snap: EngineNetworkSnapshot): void {
  const alpha = engine.renderAlpha;
  updateRemoteJitterBuffer(engine, snap.elapsedTime);

  engine.turnMachine.phase = snap.phase;
  engine.turnMachine.phaseTimer = snap.phaseTimer;
  engine.turnMachine.turnTimer = snap.turnTimer;
  engine.turnMachine.turnCount = snap.turnCount;
  engine.turnMachine.roundCount = snap.roundCount;
  engine.turnMachine.suddenDeathActive = snap.suddenDeathActive;
  engine.wind = snap.wind;
  engine.waterLevel = snap.waterLevel;
  engine.activeTeamIndex = snap.activeTeamIndex;
  engine.activeWormId = snap.activeWormId;
  engine.activeWormCache = undefined;
  engine.targetCursorX = snap.targetCursorX;
  engine.targetCursorY = snap.targetCursorY;
  engine.usingKeyboardTarget = snap.usingKeyboardTarget;
  engine.bannerText = snap.bannerText;
  engine.bannerColor = snap.bannerColor;
  engine.tickerText = snap.tickerText;
  engine.tickerId = snap.tickerId;
  engine.eventLog.length = 0;
  for (let i = 0; i < snap.eventLog.length; i++) engine.eventLog.push(snap.eventLog[i]);
  engine.killCamTimer = snap.killCamTimer;
  engine.activeDyingWormId = snap.activeDyingWormId;
  engine.matchSummary = snap.matchSummary;

  // Mutate teams in-place when structure matches (zero GC churn!)
  if (engine.teams.length === snap.teams.length) {
    for (let i = 0; i < snap.teams.length; i++) {
      const src = snap.teams[i];
      const dst = engine.teams[i];
      dst.id = src.id;
      dst.name = src.name;
      dst.color = src.color;
      dst.controller = src.controller;
      dst.selectedWeapon = src.selectedWeapon;
      dst.grenadeFuse = src.grenadeFuse;
      dst.airstrikeDirection = src.airstrikeDirection;
      dst.turnsTaken = src.turnsTaken;
      dst.nextWormIndex = src.nextWormIndex;
      dst.legendaryCharge = src.legendaryCharge;
      dst.legendaryTriggered = src.legendaryTriggered;
      dst.chessClockRemaining = src.chessClockRemaining;
      decodeAmmoInPlace(dst.ammo, src.ammo);
      dst.wormIds = src.wormIds;
      engine.teamById.set(dst.id, dst);
    }
  } else {
    engine.teamById.clear();
    engine.teams = snap.teams.map((t) => {
      const decoded = createInitialAmmo();
      decodeAmmoInPlace(decoded, t.ammo);
      const created: TeamState = { ...t, ammo: decoded, wormIds: [...t.wormIds] };
      engine.teamById.set(created.id, created);
      return created;
    });
  }

  // Mutate worms in-place using the EXACT same reconciliation rules as deltas (no jumps on match_init!)
  const clampedSnapAlpha = Math.min(1, alpha);
  if (engine.worms.length === snap.worms.length && engine.wormById.size === snap.worms.length) {
    for (let i = 0; i < snap.worms.length; i++) {
      const sw = snap.worms[i];
      const dst = engine.wormById.get(sw.id);
      if (!dst) continue;
      const curDrawX = dst.prevX + (dst.x - dst.prevX) * clampedSnapAlpha;
      const curDrawY = dst.prevY + (dst.y - dst.prevY) * clampedSnapAlpha;
      const isLocalActive =
        engine.localPlayerId !== null &&
        dst.id === engine.activeWormId &&
        dst.ownerPlayerId === engine.localPlayerId &&
        !sw.botControlled &&
        (engine.turnMachine.phase === 'PLAYER_CONTROL' || engine.turnMachine.phase === 'RETREAT') &&
        sw.grounded;

      const prevLastShot = dst.lastShot;
      dst.vx = sw.vx;
      dst.vy = sw.vy;
      if (!(isLocalActive && (engine.input.left || engine.input.right))) dst.facing = sw.facing;
      if (isLocalActive && (engine.input.up || engine.input.down)) {
        dst.aimAngle = dst.aimAngle + (sw.aimAngle - dst.aimAngle) * 0.25;
      } else {
        dst.aimAngle = sw.aimAngle;
      }
      dst.hp = sw.hp;
      dst.shieldActive = sw.shieldActive;
      dst.displayHp = sw.displayHp ?? sw.hp;
      dst.recentDamageTaken = sw.recentDamageTaken;
      dst.recentDamageTimer = sw.recentDamageTimer;
      dst.maxHp = sw.maxHp;
      dst.alive = sw.alive;
      dst.drowned = sw.drowned;
      dst.grounded = sw.grounded;
      dst.tumbling = sw.tumbling;
      dst.skidding = sw.skidding;
      dst.slopeAngle = sw.slopeAngle;
      dst.walkCycle = sw.walkCycle;
      dst.animState = sw.animState;
      dst.hurtTimer = sw.hurtTimer;
      // A server cancellation can arrive while the local button is still held.
      // Predict between snapshots, but always honour the server's charge state.
      dst.isCharging = sw.isCharging;
      dst.chargeRatio = sw.chargeRatio;
      dst.airSpinAngle = sw.airSpinAngle;
      dst.name = sw.name;
      dst.ownerName = sw.ownerName;
      dst.ownerPlayerId = sw.ownerPlayerId;
      dst.botControlled = sw.botControlled;
      dst.disconnected = sw.disconnected;
      dst.dyingPhase = sw.dyingPhase;
      dst.dyingTimer = sw.dyingTimer;
      dst.stamina = sw.stamina;
      dst.maxStamina = sw.maxStamina;
      dst.evolutionCharge = sw.evolutionCharge;
      dst.evolved = sw.evolved;
      dst.heldItem = sw.heldItem;
      dst.heldItemUsed = sw.heldItemUsed;
      dst.signatureUsed = sw.signatureUsed;
      dst.signatureArmed = sw.signatureArmed;
      dst.signatureGuard = sw.signatureGuard;
      dst.grudgeTargetWormId = sw.grudgeTargetWormId;
      dst.aimedAt = sw.aimedAt;
      dst.tombstoneX = sw.tombstoneX;
      dst.tombstoneY = sw.tombstoneY;
      dst.tombstoneAngle = sw.tombstoneAngle;
      dst.status = sw.status;
      dst.rope = sw.rope;
      dst.lastShot = prevLastShot;
      dst.dig.active = sw.dig.active;
      dst.dig.remaining = sw.dig.remaining;
      dst.dig.dirX = sw.dig.dirX;
      dst.dig.dirY = sw.dig.dirY;

      reconcileWormPosition(engine, dst, sw.x, sw.y, isLocalActive, curDrawX, curDrawY);
    }
  } else {
    engine.wormById.clear();
    engine.worms = snap.worms.map((sw) => {
      const w: WormEntity = {
        ...sw,
        prevX: sw.x,
        prevY: sw.y,
        status: { ...sw.status },
        rope: { ...sw.rope },
        dig: {
          active: sw.dig.active,
          remaining: sw.dig.remaining,
          dirX: sw.dig.dirX,
          dirY: sw.dig.dirY,
          hitWormIds: new Set<string>(),
        },
      };
      engine.wormById.set(w.id, w);
      return w;
    });
  }

  applyProjectilesInPlace(engine, snap.projectiles, clampedSnapAlpha);
  applyCratesInPlace(engine, snap.crates, clampedSnapAlpha);
  applySpeechBubblesInPlace(engine, snap.speechBubbles, clampedSnapAlpha);
  if (snap.surfaceZones !== undefined) engine.surfaceZones.zones = snap.surfaceZones.map((z) => ({ ...z }));
  if (snap.weather !== undefined) engine.weather = snap.weather;
  if (snap.nextWeather !== undefined) engine.nextWeather = snap.nextWeather;
  if (snap.weatherTurnsLeft !== undefined) engine.weatherTurnsLeft = snap.weatherTurnsLeft;
  if (snap.combosTriggered !== undefined) engine.combosTriggered = snap.combosTriggered;
  engine.hyperBeam = snap.hyperBeam;

  hudSys.emitHudSnapshot(engine, false);
}

export function applyNetworkDelta(engine: GameEngine, delta: EngineDeltaSnapshot): void {
  const alpha = engine.renderAlpha;
  updateRemoteJitterBuffer(engine, delta.et);

  if (delta.ph !== undefined) engine.turnMachine.phase = delta.ph;
  if (delta.pt !== undefined) engine.turnMachine.phaseTimer = delta.pt;
  if (delta.tt !== undefined) engine.turnMachine.turnTimer = delta.tt;
  if (delta.tc !== undefined) engine.turnMachine.turnCount = delta.tc;
  if (delta.rc !== undefined) engine.turnMachine.roundCount = delta.rc;
  if (delta.sd !== undefined) engine.turnMachine.suddenDeathActive = delta.sd;
  if (delta.wi !== undefined) engine.wind = delta.wi;
  if (delta.wl !== undefined) engine.waterLevel = delta.wl;
  if (delta.ati !== undefined) engine.activeTeamIndex = delta.ati;
  if (delta.awi !== undefined) {
    engine.activeWormId = delta.awi;
    engine.activeWormCache = undefined;
  }
  if (delta.tcx !== undefined) engine.targetCursorX = delta.tcx;
  if (delta.tcy !== undefined) engine.targetCursorY = delta.tcy;
  if (delta.ukt !== undefined) engine.usingKeyboardTarget = delta.ukt;
  if (delta.bt !== undefined) engine.bannerText = delta.bt;
  if (delta.bc !== undefined) engine.bannerColor = delta.bc;
  if (delta.tid !== undefined) {
    engine.tickerId = delta.tid;
    if (delta.tx !== undefined) engine.tickerText = delta.tx;
    if (delta.el !== undefined && delta.el.length > 0) {
      // Prepend all newly received log entries in chronological order (newest first in eventLog)
      for (let i = delta.el.length - 1; i >= 0; i--) {
        const line = delta.el[i];
        if (engine.eventLog[0] !== line) {
          engine.eventLog.unshift(line);
          if (engine.eventLog.length > 8) engine.eventLog.pop();
        }
      }
    }
  }
  if (delta.kct !== undefined) engine.killCamTimer = delta.kct;
  if (delta.adw !== undefined) engine.activeDyingWormId = delta.adw;
  if (delta.ms !== undefined) engine.matchSummary = delta.ms;

  if (delta.tm) {
    for (let i = 0; i < delta.tm.length; i++) {
      const td = delta.tm[i];
      const team = engine.teamById.get(td.id);
      if (!team) continue;
      if (td.controller !== undefined) team.controller = td.controller;
      if (td.selectedWeapon !== undefined) team.selectedWeapon = td.selectedWeapon;
      if (td.grenadeFuse !== undefined) team.grenadeFuse = td.grenadeFuse;
      if (td.airstrikeDirection !== undefined) team.airstrikeDirection = td.airstrikeDirection;
      if (td.turnsTaken !== undefined) team.turnsTaken = td.turnsTaken;
      if (td.nextWormIndex !== undefined) team.nextWormIndex = td.nextWormIndex;
      if (td.ammo !== undefined) decodeAmmoInPlace(team.ammo, td.ammo);
      if (td.legendaryCharge !== undefined) team.legendaryCharge = td.legendaryCharge;
      if (td.legendaryTriggered !== undefined) team.legendaryTriggered = td.legendaryTriggered;
      if (td.chessClockRemaining !== undefined) team.chessClockRemaining = td.chessClockRemaining;
    }
  }

  // Snapshot currently rendered coordinates for ALL worms before applying delta
  const clampedAlpha = Math.min(1, alpha);
  for (let i = 0; i < engine.worms.length; i++) {
    const w = engine.worms[i];
    w.prevX = w.prevX + (w.x - w.prevX) * clampedAlpha;
    w.prevY = w.prevY + (w.y - w.prevY) * clampedAlpha;
  }

  if (delta.w) {
    for (let i = 0; i < delta.w.length; i++) {
      const wd = delta.w[i];
      const dst = engine.wormById.get(wd.id);
      if (!dst) continue;
      const curDrawX = dst.prevX;
      const curDrawY = dst.prevY;
      const isLocalActive =
        engine.localPlayerId !== null &&
        dst.id === engine.activeWormId &&
        dst.ownerPlayerId === engine.localPlayerId &&
        !dst.botControlled &&
        (engine.turnMachine.phase === 'PLAYER_CONTROL' || engine.turnMachine.phase === 'RETREAT') &&
        dst.grounded;

      if (wd.x !== undefined || wd.y !== undefined) {
        const nextX = wd.x ?? dst.x;
        const nextY = wd.y ?? dst.y;
        reconcileWormPosition(engine, dst, nextX, nextY, isLocalActive, curDrawX, curDrawY);
      }
      if (wd.vx !== undefined) dst.vx = wd.vx;
      if (wd.vy !== undefined) dst.vy = wd.vy;
      if (wd.f !== undefined && !(isLocalActive && (engine.input.left || engine.input.right))) {
        dst.facing = wd.f;
      }
      if (wd.a !== undefined && !(isLocalActive && (engine.input.up || engine.input.down))) {
        dst.aimAngle = wd.a;
      }
      if (wd.hp !== undefined) dst.hp = wd.hp;
      if (wd.sh !== undefined) dst.shieldActive = wd.sh;
      if (wd.dmg) {
        [dst.recentDamageTaken, dst.recentDamageTimer] = wd.dmg;
      }
      if (wd.mhp !== undefined) dst.maxHp = wd.mhp;
      if (wd.stm !== undefined) dst.stamina = wd.stm;
      if (wd.ev !== undefined) dst.evolutionCharge = wd.ev;
      if (wd.evd !== undefined) dst.evolved = wd.evd;
      if (wd.hi !== undefined) dst.heldItem = wd.hi;
      if (wd.hiu !== undefined) dst.heldItemUsed = wd.hiu;
      if (wd.sg !== undefined) {
        dst.signatureUsed = (wd.sg & 1) !== 0;
        dst.signatureArmed = (wd.sg & 2) !== 0;
        dst.signatureGuard = (wd.sg & 4) !== 0;
      }
      if (wd.grg !== undefined) dst.grudgeTargetWormId = wd.grg || undefined;
      if (wd.aim !== undefined) dst.aimedAt = wd.aim;
      if (wd.al !== undefined) dst.alive = wd.al;
      if (wd.dr !== undefined) dst.drowned = wd.dr;
      if (wd.gr !== undefined) dst.grounded = wd.gr;
      if (wd.tu !== undefined) dst.tumbling = wd.tu;
      if (wd.sk !== undefined) dst.skidding = wd.sk;
      if (wd.sl !== undefined) dst.slopeAngle = wd.sl;
      if (wd.wc !== undefined) dst.walkCycle = wd.wc;
      if (wd.an !== undefined) dst.animState = wd.an;
      if (wd.ht !== undefined) dst.hurtTimer = wd.ht;
      if (wd.ch !== undefined) dst.isCharging = wd.ch;
      if (wd.cr !== undefined) dst.chargeRatio = wd.cr;
      if (wd.as !== undefined) dst.airSpinAngle = wd.as;
      if (wd.nm !== undefined) dst.name = wd.nm;
      if (wd.on !== undefined) dst.ownerName = wd.on || undefined;
      if (wd.op !== undefined) dst.ownerPlayerId = wd.op || undefined;
      if (wd.bc !== undefined) dst.botControlled = wd.bc;
      if (wd.dc !== undefined) dst.disconnected = wd.dc;
      if (wd.dp !== undefined) dst.dyingPhase = wd.dp;
      if (wd.dt !== undefined) dst.dyingTimer = wd.dt;
      if (wd.st !== undefined) dst.status = wd.st;
      if (wd.rp !== undefined) dst.rope = wd.rp;
      if (wd.dg !== undefined) {
        dst.dig.active = wd.dg.active;
        dst.dig.remaining = wd.dg.remaining;
        dst.dig.dirX = wd.dg.dirX;
        dst.dig.dirY = wd.dg.dirY;
      }
      if (wd.tx !== undefined) dst.tombstoneX = wd.tx;
      if (wd.ty !== undefined) dst.tombstoneY = wd.ty;
      if (wd.ta !== undefined) dst.tombstoneAngle = wd.ta;
    }
  }

  if (delta.pr !== undefined) {
    applyProjectilesInPlace(engine, delta.pr, clampedAlpha);
  } else {
    advanceOrigins(engine.projectiles, clampedAlpha);
  }
  if (delta.cr !== undefined) {
    applyCratesInPlace(engine, delta.cr, clampedAlpha);
  } else {
    advanceOrigins(engine.crates, clampedAlpha);
  }
  if (delta.sb !== undefined) {
    applySpeechBubblesInPlace(engine, delta.sb, clampedAlpha);
  } else {
    advanceOrigins(engine.speechBubbles, clampedAlpha);
  }
  if (delta.sz !== undefined) engine.surfaceZones.zones = delta.sz.map((z) => ({ ...z }));
  if (delta.wth !== undefined) engine.weather = delta.wth;
  if (delta.nwth !== undefined) engine.nextWeather = delta.nwth;
  if (delta.wtl !== undefined) engine.weatherTurnsLeft = delta.wtl;
  if (delta.cmb !== undefined) engine.combosTriggered = delta.cmb;
  if (delta.hb !== undefined) engine.hyperBeam = delta.hb;
  if (delta.fc !== undefined) {
    // Sync authoritative falling chunks from server (clients render them without diverging!)
    const existingById = new Map<string, FallingTerrainChunk>();
    for (let i = 0; i < engine.fallingChunks.length; i++) {
      existingById.set(engine.fallingChunks[i].id, engine.fallingChunks[i]);
    }
    const nextChunks: FallingTerrainChunk[] = [];
    for (let i = 0; i < delta.fc.length; i++) {
      const fc = delta.fc[i];
      const prev = existingById.get(fc.id);
      if (prev) {
        prev.prevX = prev.x;
        prev.prevY = prev.y;
        prev.x = fc.x;
        prev.y = fc.y;
        prev.angle = fc.a;
        nextChunks.push(prev);
      } else {
        const synthetic: FallingTerrainChunk = {
          id: fc.id,
          originX: Math.round(fc.x - fc.w * 0.5),
          originY: Math.round(fc.y - fc.h * 0.5),
          x: fc.x,
          y: fc.y,
          prevX: fc.x,
          prevY: fc.y,
          vx: 0,
          vy: 0,
          angle: fc.a,
          vAngle: 0,
          width: fc.w,
          height: fc.h,
          pixelCount: Math.max(40, Math.round(fc.w * fc.h * 0.65)),
          dominantMaterial: fc.m,
          pixels: new Uint8Array(0),
          age: 0,
          alive: true,
        };
        nextChunks.push(synthetic);
      }
    }
    for (const old of existingById.values()) {
      if (!nextChunks.includes(old)) {
        engine.listeners.onTerrainChunkLanded?.(old, false);
      }
    }
    engine.fallingChunks = nextChunks;
  }

  hudSys.emitHudSnapshot(engine, false);
}

/**
 * Unified position reconciliation shared by BOTH full snapshots and 20Hz deltas:
 * faster convergence (28% X / 45% Y) while walking so local worm never drifts 42px from server!
 */
export function reconcileWormPosition(
  engine: GameEngine,
  dst: WormEntity,
  nextX: number,
  nextY: number,
  isLocalActive: boolean,
  curDrawX: number,
  curDrawY: number,
): void {
  const jumpDist = Math.hypot(nextX - curDrawX, nextY - curDrawY);
  if (isLocalActive && (engine.input.left || engine.input.right)) {
    if (jumpDist < 24) {
      dst.x = curDrawX + (nextX - curDrawX) * 0.28;
      dst.y = curDrawY + (nextY - curDrawY) * 0.45;
      dst.prevX = dst.x;
      dst.prevY = dst.y;
    } else if (jumpDist < 85) {
      dst.x = curDrawX + (nextX - curDrawX) * 0.5;
      dst.y = curDrawY + (nextY - curDrawY) * 0.65;
      dst.prevX = dst.x;
      dst.prevY = dst.y;
    } else {
      dst.x = nextX;
      dst.y = nextY;
      dst.prevX = nextX;
      dst.prevY = nextY;
    }
  } else {
    dst.x = nextX;
    dst.y = nextY;
    dst.prevX = jumpDist < 160 ? curDrawX : nextX;
    dst.prevY = jumpDist < 160 ? curDrawY : nextY;
  }
}

type MovingEntity = Pick<ProjectileEntity, 'id' | 'x' | 'y' | 'prevX' | 'prevY'>;

// A timer-only packet resets the shared interpolation clock too. Keep objects
// omitted from the delta at their current draw position instead of replaying motion.
function advanceOrigins(entities: MovingEntity[], alpha: number): void {
  for (const e of entities) {
    if (e.prevX !== undefined && e.prevX !== e.x) e.prevX += (e.x - e.prevX) * alpha;
    if (e.prevY !== undefined && e.prevY !== e.y) e.prevY += (e.y - e.prevY) * alpha;
  }
}

// Most packets keep entity order. Only index by ID when a spawn or removal shifts it.
function interpolateEntities(
  previous: MovingEntity[],
  incoming: MovingEntity[],
  alpha: number,
  limit: number,
): void {
  let byId: Map<string, MovingEntity> | undefined;
  for (let i = 0; i < incoming.length; i++) {
    const next = incoming[i];
    let prev: MovingEntity | undefined = previous[i];
    if (prev?.id !== next.id) {
      if (!byId && previous.length) {
        byId = new Map();
        for (const entity of previous) byId.set(entity.id, entity);
      }
      prev = byId?.get(next.id);
    }
    if (prev) {
      const x = prev.prevX === undefined ? prev.x : prev.prevX + (prev.x - prev.prevX) * alpha;
      const y = prev.prevY === undefined ? prev.y : prev.prevY + (prev.y - prev.prevY) * alpha;
      const dx = next.x - x;
      const dy = next.y - y;
      if (dx * dx + dy * dy < limit * limit) {
        next.prevX = x;
        next.prevY = y;
        continue;
      }
    }
    next.prevX = next.x;
    next.prevY = next.y;
  }
}

/**
 * Deltas carry a projectile's launch data (weapon, owner, blast...) only on its first frame and
 * on keyframes: copy it over from the projectile already known by id. One that is still unknown
 * (a frame missed while the view mounted) waits for the next keyframe instead of drawing blank.
 */
export function mergeProjectileLaunchData(previous: ProjectileEntity[], incoming: ProjectileEntity[]): ProjectileEntity[] {
  let complete = true;
  for (let i = 0; i < incoming.length; i++) {
    if (incoming[i].weaponId === undefined) {
      complete = false;
      break;
    }
  }
  if (complete) return incoming;
  const byId = new Map<string, ProjectileEntity>();
  for (const p of previous) byId.set(p.id, p);
  const out: ProjectileEntity[] = [];
  for (const next of incoming) {
    if (next.weaponId !== undefined) {
      out.push(next);
      continue;
    }
    const known = byId.get(next.id);
    if (!known) continue;
    const merged = next as unknown as Record<string, unknown>;
    for (const key of PROJECTILE_LAUNCH_KEYS) {
      if (merged[key] === undefined && known[key] !== undefined) merged[key] = known[key];
    }
    out.push(next);
  }
  return out;
}

export function applyProjectilesInPlace(
  engine: GameEngine,
  wire: ProjectileEntity[],
  alpha: number,
): void {
  const incoming = mergeProjectileLaunchData(engine.projectiles, wire);
  interpolateEntities(engine.projectiles, incoming, alpha, 220);
  // Restore Ghost Shot (Tiro Fantasma) in online mode locally without sending 18 KB trajectories on the wire!
  if (engine.remoteControlled && incoming.length > 0) {
    const lead = incoming[0];
    const ownerWorm = engine.wormById.get(lead.ownerWormId);
    const ownerTeam = engine.teamById.get(lead.ownerTeamId);
    if (ownerWorm && ownerTeam) {
      if (engine.remoteGhostProjId !== lead.id) {
        engine.remoteGhostProjId = lead.id;
        engine.remoteGhostSampleTick = 0;
        const rec = {
          weaponId: lead.weaponId,
          points: [{ x: lead.x, y: lead.y }],
          impactX: lead.x,
          impactY: lead.y,
        };
        ownerWorm.lastShot = rec;
        ownerTeam.lastShot = rec;
      } else if (ownerWorm.lastShot) {
        engine.remoteGhostSampleTick++;
        ownerWorm.lastShot.impactX = lead.x;
        ownerWorm.lastShot.impactY = lead.y;
        if (ownerWorm.lastShot.points.length < 48 && engine.remoteGhostSampleTick % 2 === 0) {
          ownerWorm.lastShot.points.push({ x: lead.x, y: lead.y });
        }
      }
    }
  } else if (incoming.length === 0) {
    engine.remoteGhostProjId = null;
  }

  engine.projectiles = incoming;
}

export function applyCratesInPlace(
  engine: GameEngine,
  incoming: CrateEntity[],
  alpha: number,
): void {
  interpolateEntities(engine.crates, incoming, alpha, 180);
  engine.crates = incoming;
}

/**
 * Bubbles only arrive when one is added or removed: between packets the client counts their
 * life down and keeps them on their worm, exactly as the server's own step does.
 */
export function advanceRemoteSpeechBubbles(engine: GameEngine, dt: number): void {
  const bubbles = engine.speechBubbles;
  let write = 0;
  for (let i = 0; i < bubbles.length; i++) {
    const b = bubbles[i];
    b.life -= dt;
    if (b.life <= 0) continue;
    const host = engine.wormById.get(b.wormId);
    if (host && host.alive) {
      b.x = host.x;
      b.y = host.y;
      b.prevX = host.prevX ?? host.x;
      b.prevY = host.prevY ?? host.y;
    }
    bubbles[write++] = b;
  }
  bubbles.length = write;
}

export function applySpeechBubblesInPlace(
  engine: GameEngine,
  incoming: SpeechBubbleEntity[],
  alpha: number,
): void {
  interpolateEntities(engine.speechBubbles, incoming, alpha, 180);
  engine.speechBubbles = incoming;
}

/**
 * Instant client-side prediction for local player's own worm in online matches:
 * walking, facing, aiming, and power charging respond with 0ms latency while server stays authoritative.
 */
export function predictLocalControls(engine: GameEngine, dt: number): void {
  if (!engine.localPlayerId || !engine.canPlayerControl(engine.localPlayerId)) return;
  const phase = engine.turnMachine.phase;
  if (phase !== 'PLAYER_CONTROL' && phase !== 'CHARGING' && phase !== 'RETREAT') return;
  const worm = engine.getActiveWorm();
  const team = engine.getActiveTeam();
  if (!worm || !team || !worm.alive || worm.hp <= 0 || worm.rope.active || worm.dig.active) return;

  const weapon = getWeaponById(team.selectedWeapon);
  if (phase === 'CHARGING' || worm.isCharging) {
    if (engine.input.fireHeld) {
      worm.isCharging = true;
      worm.chargeRatio = Math.min(1, worm.chargeRatio + dt * CHARGE_PER_SECOND);
    }
    return;
  }

  if (worm.grounded && Math.abs(worm.vx) < 25) {
    const moveDir = (engine.input.right ? 1 : 0) - (engine.input.left ? 1 : 0);
    if (moveDir !== 0) {
      const res = applyWormWalkStep({
        worm,
        moveDir: moveDir as -1 | 1,
        dt,
        terrain: engine.terrain,
        surfaceZones: engine.surfaceZones,
        normalizeStats: Boolean(engine.config.normalizeStats),
        consumeStamina: false,
        syncPrev: true,
      });
      if (res.moved) {
        worm.animState = 'walk';
      }
    }
  }

  if (phase === 'PLAYER_CONTROL' && !weapon.requiresTargetClick) {
    const aimSpeed = 1.65;
    if (engine.input.up) {
      worm.aimAngle = Math.min(Math.PI * 0.48, worm.aimAngle + aimSpeed * dt);
    }
    if (engine.input.down) {
      worm.aimAngle = Math.max(-Math.PI * 0.48, worm.aimAngle - aimSpeed * dt);
    }
  }
}
