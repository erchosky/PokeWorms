/**
 * GameEngine system — Authoritative side of online sync: builds full and delta (quantised) network snapshots.
 *
 * Functions take the engine as their first argument and operate on its state; GameEngine keeps
 * the state and thin public delegators. See src/engine/GameEngine.ts.
 */
import { WeaponId } from '../../data/weapons';
import { encodeAmmo, PROJECTILE_LAUNCH_KEYS, q1, q3 } from './netCodec';
import type {
  CompactTeamDelta,
  CompactWormDelta,
  EngineDeltaSnapshot,
  EngineNetworkSnapshot,
  SerializedWorm,
} from '../../net/protocol';
import type { GameEngine } from '../GameEngine';
import type { ProjectileEntity, SpeechBubbleEntity } from '../types';

// ==================== NETWORK SYNC (AUTHORITATIVE SERVER <-> CLIENT) ====================
export function getNetworkSnapshot(
  engine: GameEngine,
  tick: number,
  updateBaseline: boolean = true,
): EngineNetworkSnapshot {
  const serializedWorms: SerializedWorm[] = engine.worms.map((w) => ({
    ...w,
    // Omit unquantized lastShot trajectory from wire snapshots (saves ~18 KB per snapshot!)
    lastShot: undefined,
    hitByWormCounts: undefined,
    x: q1(w.x),
    y: q1(w.y),
    prevX: q1(w.prevX),
    prevY: q1(w.prevY),
    vx: Math.round(w.vx),
    vy: Math.round(w.vy),
    aimAngle: q3(w.aimAngle),
    slopeAngle: q3(w.slopeAngle),
    walkCycle: q1(w.walkCycle),
    hurtTimer: q1(w.hurtTimer),
    chargeRatio: q3(w.chargeRatio),
    airSpinAngle: q3(w.airSpinAngle),
    status: { ...w.status },
    rope: {
      ...w.rope,
      anchorX: q1(w.rope.anchorX),
      anchorY: q1(w.rope.anchorY),
      tipX: q1(w.rope.tipX),
      tipY: q1(w.rope.tipY),
    },
    dig: {
      active: w.dig.active,
      remaining: q1(w.dig.remaining),
      dirX: q3(w.dig.dirX),
      dirY: q3(w.dig.dirY),
    },
  }));

  const snap: EngineNetworkSnapshot = {
    tick,
    terrainVersion: engine.terrainVersion,
    elapsedTime: q1(engine.elapsedTime),
    phase: engine.turnMachine.phase,
    phaseTimer: q1(engine.turnMachine.phaseTimer),
    turnTimer: q1(engine.turnMachine.turnTimer),
    turnCount: engine.turnMachine.turnCount,
    roundCount: engine.turnMachine.roundCount,
    suddenDeathActive: engine.turnMachine.suddenDeathActive,
    wind: engine.wind,
    waterLevel: Math.round(engine.waterLevel),
    activeTeamIndex: engine.activeTeamIndex,
    activeWormId: engine.activeWormId,
    targetCursorX: Math.round(engine.targetCursorX),
    targetCursorY: Math.round(engine.targetCursorY),
    usingKeyboardTarget: engine.usingKeyboardTarget,
    bannerText: engine.bannerText,
    bannerColor: engine.bannerColor,
    tickerText: engine.tickerText,
    tickerId: engine.tickerId,
    eventLog: [...engine.eventLog],
    killCamTimer: q1(engine.killCamTimer),
    activeDyingWormId: engine.activeDyingWormId,
    teams: engine.teams.map((t) => ({
      ...t,
      lastShot: undefined,
      ammo: encodeAmmo(t.ammo),
      wormIds: [...t.wormIds],
    })),
    worms: serializedWorms,
    // Also the local save format (matchState): keeps every simulation field.
    projectiles: engine.projectiles.map((p) => ({
      ...p,
      x: q1(p.x),
      y: q1(p.y),
      vx: Math.round(p.vx),
      vy: Math.round(p.vy),
      rotation: q3(p.rotation),
      fuse: q1(p.fuse),
    })),
    crates: engine.crates.map((c) => ({
      ...c,
      x: q1(c.x),
      y: q1(c.y),
      vy: Math.round(c.vy),
      bobPhase: q1(c.bobPhase),
    })),
    speechBubbles: engine.speechBubbles.map((b) => ({
      ...b,
      x: q1(b.x),
      y: q1(b.y),
      life: q1(b.life),
    })),
    surfaceZones: engine.surfaceZones.zones.map((z) => ({ ...z })),
    weather: engine.weather,
    nextWeather: engine.nextWeather,
    weatherTurnsLeft: engine.weatherTurnsLeft,
    combosTriggered: engine.combosTriggered,
    hyperBeam: engine.hyperBeam ? { ...engine.hyperBeam } : null,
    matchSummary: engine.matchSummary,
  };

  if (updateBaseline) {
    engine.lastDeltaBaseline = snap;
  }
  return snap;
}

/**
 * Produces a compact quantized delta snapshot vs the last broadcast state.
 * Returns null if nothing meaningful changed since the previous broadcast (zero wasted bandwidth!).
 *
 * `keyframe` also repeats every worm's position, life and facing plus the turn owner even if
 * unchanged. Deltas never resend a field that did not change, so a client that missed one frame
 * (view still mounting, a local prediction that drifted) would otherwise keep a wrong enemy
 * forever; a periodic keyframe heals it within a second for a few hundred bytes.
 */
export function getNetworkDeltaSnapshot(
  engine: GameEngine,
  tick: number,
  keyframe: boolean = false,
): EngineDeltaSnapshot | null {
  const prev = engine.lastDeltaBaseline;
  if (!prev) {
    getNetworkSnapshot(engine, tick);
    return null;
  }

  const delta: EngineDeltaSnapshot = {
    d: 1,
    tk: tick,
    et: q1(engine.elapsedTime),
  };
  let changed = false;

  if (engine.terrainVersion !== prev.terrainVersion) {
    delta.tv = engine.terrainVersion;
    prev.terrainVersion = engine.terrainVersion;
    changed = true;
  }
  if (engine.turnMachine.phase !== prev.phase) {
    delta.ph = engine.turnMachine.phase;
    prev.phase = engine.turnMachine.phase;
    changed = true;
  }
  // Quantize countdown timers to 0.5s steps (clients tick timers smoothly locally between deltas!)
  const pt = Math.round(engine.turnMachine.phaseTimer * 2) / 2;
  if (pt !== prev.phaseTimer) {
    delta.pt = pt;
    prev.phaseTimer = pt;
    changed = true;
  }
  const tt = Math.round(engine.turnMachine.turnTimer * 2) / 2;
  if (tt !== prev.turnTimer) {
    delta.tt = tt;
    prev.turnTimer = tt;
    changed = true;
  }
  if (engine.turnMachine.turnCount !== prev.turnCount) {
    delta.tc = engine.turnMachine.turnCount;
    prev.turnCount = engine.turnMachine.turnCount;
    changed = true;
  }
  if (engine.turnMachine.roundCount !== prev.roundCount) {
    delta.rc = engine.turnMachine.roundCount;
    prev.roundCount = engine.turnMachine.roundCount;
    changed = true;
  }
  if (engine.turnMachine.suddenDeathActive !== prev.suddenDeathActive) {
    delta.sd = engine.turnMachine.suddenDeathActive;
    prev.suddenDeathActive = engine.turnMachine.suddenDeathActive;
    changed = true;
  }
  if (engine.wind !== prev.wind) {
    delta.wi = engine.wind;
    prev.wind = engine.wind;
    changed = true;
  }
  const wl = Math.round(engine.waterLevel);
  if (wl !== prev.waterLevel) {
    delta.wl = wl;
    prev.waterLevel = wl;
    changed = true;
  }
  if (engine.activeTeamIndex !== prev.activeTeamIndex) {
    delta.ati = engine.activeTeamIndex;
    prev.activeTeamIndex = engine.activeTeamIndex;
    changed = true;
  }
  if (engine.activeWormId !== prev.activeWormId) {
    delta.awi = engine.activeWormId;
    prev.activeWormId = engine.activeWormId;
    changed = true;
  }
  const tcx = Math.round(engine.targetCursorX);
  const tcy = Math.round(engine.targetCursorY);
  if (tcx !== prev.targetCursorX || tcy !== prev.targetCursorY) {
    delta.tcx = tcx;
    delta.tcy = tcy;
    prev.targetCursorX = tcx;
    prev.targetCursorY = tcy;
    changed = true;
  }
  if (engine.usingKeyboardTarget !== prev.usingKeyboardTarget) {
    delta.ukt = engine.usingKeyboardTarget;
    prev.usingKeyboardTarget = engine.usingKeyboardTarget;
    changed = true;
  }
  if (engine.bannerText !== prev.bannerText || engine.bannerColor !== prev.bannerColor) {
    delta.bt = engine.bannerText;
    delta.bc = engine.bannerColor;
    prev.bannerText = engine.bannerText;
    prev.bannerColor = engine.bannerColor;
    changed = true;
  }
  if (engine.tickerId !== prev.tickerId) {
    delta.tx = engine.tickerText;
    delta.tid = engine.tickerId;
    // Send ALL new eventLog entries added since the previous delta (never drops 2 simultaneous KOs!)
    const addedCount = Math.min(
      engine.eventLog.length,
      Math.max(1, engine.tickerId - Math.max(prev.tickerId, engine.lastDeltaEventLogTickerId)),
    );
    delta.el = engine.eventLog.slice(0, addedCount);
    engine.lastDeltaEventLogTickerId = engine.tickerId;
    prev.tickerText = engine.tickerText;
    prev.tickerId = engine.tickerId;
    changed = true;
  }
  const kct = q1(engine.killCamTimer);
  if (kct !== prev.killCamTimer) {
    delta.kct = kct;
    prev.killCamTimer = kct;
    changed = true;
  }
  if (engine.activeDyingWormId !== prev.activeDyingWormId) {
    delta.adw = engine.activeDyingWormId;
    prev.activeDyingWormId = engine.activeDyingWormId;
    changed = true;
  }

  // Team deltas (only changed fields + ammo only when ammo actually changed!)
  const teamDeltas: CompactTeamDelta[] = [];
  for (let i = 0; i < engine.teams.length; i++) {
    const cur = engine.teams[i];
    const base = prev.teams[i];
    if (!base) continue;
    const td: CompactTeamDelta = { id: cur.id };
    let tChanged = false;
    if (cur.controller !== base.controller) {
      td.controller = cur.controller;
      base.controller = cur.controller;
      tChanged = true;
    }
    if (cur.selectedWeapon !== base.selectedWeapon) {
      td.selectedWeapon = cur.selectedWeapon;
      base.selectedWeapon = cur.selectedWeapon;
      tChanged = true;
    }
    if (cur.grenadeFuse !== base.grenadeFuse) {
      td.grenadeFuse = cur.grenadeFuse;
      base.grenadeFuse = cur.grenadeFuse;
      tChanged = true;
    }
    if (cur.airstrikeDirection !== base.airstrikeDirection) {
      td.airstrikeDirection = cur.airstrikeDirection;
      base.airstrikeDirection = cur.airstrikeDirection;
      tChanged = true;
    }
    if (cur.turnsTaken !== base.turnsTaken) {
      td.turnsTaken = cur.turnsTaken;
      base.turnsTaken = cur.turnsTaken;
      tChanged = true;
    }
    if (cur.nextWormIndex !== base.nextWormIndex) {
      td.nextWormIndex = cur.nextWormIndex;
      base.nextWormIndex = cur.nextWormIndex;
      tChanged = true;
    }
    const lc = Math.round(cur.legendaryCharge ?? 0);
    if (lc !== Math.round(base.legendaryCharge ?? 0)) {
      td.legendaryCharge = lc;
      base.legendaryCharge = lc;
      tChanged = true;
    }
    if (Boolean(cur.legendaryTriggered) !== Boolean(base.legendaryTriggered)) {
      td.legendaryTriggered = Boolean(cur.legendaryTriggered);
      base.legendaryTriggered = cur.legendaryTriggered;
      tChanged = true;
    }
    const ccr = cur.chessClockRemaining !== undefined ? Math.ceil(cur.chessClockRemaining) : undefined;
    if (ccr !== base.chessClockRemaining) {
      td.chessClockRemaining = ccr;
      base.chessClockRemaining = ccr;
      tChanged = true;
    }
    let ammoChanged = false;
    for (const k in cur.ammo) {
      const enc = cur.ammo[k as WeaponId] === Infinity ? -1 : cur.ammo[k as WeaponId];
      if (enc !== base.ammo[k as WeaponId]) {
        ammoChanged = true;
        break;
      }
    }
    if (ammoChanged) {
      const encAmmo = encodeAmmo(cur.ammo);
      td.ammo = encAmmo;
      base.ammo = encAmmo;
      tChanged = true;
    }
    if (tChanged) {
      teamDeltas.push(td);
      changed = true;
    }
  }
  if (teamDeltas.length > 0) delta.tm = teamDeltas;

  // Worm deltas (only send worms and fields that actually changed!)
  const wormDeltas: CompactWormDelta[] = [];
  for (let i = 0; i < engine.worms.length; i++) {
    const cur = engine.worms[i];
    const base = prev.worms[i];
    if (!base) continue;
    const wd: CompactWormDelta = { id: cur.id };
    let wChanged = false;

    const x = q1(cur.x);
    const y = q1(cur.y);
    const vx = Math.round(cur.vx);
    const vy = Math.round(cur.vy);
    const a = q3(cur.aimAngle);
    const sl = q3(cur.slopeAngle);
    const wc = q1(cur.walkCycle);
    const ht = q1(cur.hurtTimer);
    const cr = q3(cur.chargeRatio);
    const as = q3(cur.airSpinAngle);

    if (x !== base.x) { wd.x = x; base.x = x; wChanged = true; }
    if (y !== base.y) { wd.y = y; base.y = y; wChanged = true; }
    if (vx !== base.vx) { wd.vx = vx; base.vx = vx; wChanged = true; }
    if (vy !== base.vy) { wd.vy = vy; base.vy = vy; wChanged = true; }
    if (cur.facing !== base.facing) { wd.f = cur.facing; base.facing = cur.facing; wChanged = true; }
    if (a !== base.aimAngle) { wd.a = a; base.aimAngle = a; wChanged = true; }
    if (cur.hp !== base.hp) {
      wd.hp = cur.hp;
      if (cur.recentDamageTaken && cur.recentDamageTimer) {
        wd.dmg = [cur.recentDamageTaken, Math.max(0.001, q3(cur.recentDamageTimer))];
      }
      base.hp = cur.hp;
      wChanged = true;
    }
    if (keyframe || Boolean(cur.shieldActive) !== Boolean(base.shieldActive)) {
      wd.sh = Boolean(cur.shieldActive);
      base.shieldActive = cur.shieldActive;
      wChanged = true;
    }
    if (cur.maxHp !== base.maxHp) { wd.mhp = cur.maxHp; base.maxHp = cur.maxHp; wChanged = true; }
    const stm = Math.round(cur.stamina);
    if (stm !== Math.round(base.stamina)) { wd.stm = stm; base.stamina = stm; wChanged = true; }
    const ev = Math.round(cur.evolutionCharge);
    if (ev !== Math.round(base.evolutionCharge)) { wd.ev = ev; base.evolutionCharge = ev; wChanged = true; }
    if (cur.evolved !== base.evolved) { wd.evd = cur.evolved; base.evolved = cur.evolved; wChanged = true; }
    if (cur.heldItem !== base.heldItem) { wd.hi = cur.heldItem; base.heldItem = cur.heldItem; wChanged = true; }
    if (Boolean(cur.heldItemUsed) !== Boolean(base.heldItemUsed)) { wd.hiu = Boolean(cur.heldItemUsed); base.heldItemUsed = cur.heldItemUsed; wChanged = true; }
    const sg = signatureBits(cur);
    if (sg !== signatureBits(base)) {
      wd.sg = sg;
      base.signatureUsed = cur.signatureUsed;
      base.signatureArmed = cur.signatureArmed;
      base.signatureGuard = cur.signatureGuard;
      wChanged = true;
    }
    if (cur.grudgeTargetWormId !== base.grudgeTargetWormId) { wd.grg = cur.grudgeTargetWormId ?? ''; base.grudgeTargetWormId = cur.grudgeTargetWormId; wChanged = true; }
    if (Boolean(cur.aimedAt) !== Boolean(base.aimedAt)) { wd.aim = Boolean(cur.aimedAt); base.aimedAt = cur.aimedAt; wChanged = true; }
    if (cur.alive !== base.alive) { wd.al = cur.alive; base.alive = cur.alive; wChanged = true; }
    if (cur.drowned !== base.drowned) { wd.dr = cur.drowned; base.drowned = cur.drowned; wChanged = true; }
    if (cur.grounded !== base.grounded) { wd.gr = cur.grounded; base.grounded = cur.grounded; wChanged = true; }
    if (cur.tumbling !== base.tumbling) { wd.tu = cur.tumbling; base.tumbling = cur.tumbling; wChanged = true; }
    if (cur.skidding !== base.skidding) { wd.sk = cur.skidding; base.skidding = cur.skidding; wChanged = true; }
    if (sl !== base.slopeAngle) { wd.sl = sl; base.slopeAngle = sl; wChanged = true; }
    if (wc !== base.walkCycle) { wd.wc = wc; base.walkCycle = wc; wChanged = true; }
    if (cur.animState !== base.animState) { wd.an = cur.animState; base.animState = cur.animState; wChanged = true; }
    if (ht !== base.hurtTimer) { wd.ht = ht; base.hurtTimer = ht; wChanged = true; }
    if (cur.isCharging !== base.isCharging) { wd.ch = cur.isCharging; base.isCharging = cur.isCharging; wChanged = true; }
    if (cr !== base.chargeRatio) { wd.cr = cr; base.chargeRatio = cr; wChanged = true; }
    if (as !== base.airSpinAngle) { wd.as = as; base.airSpinAngle = as; wChanged = true; }
    if (cur.name !== base.name) { wd.nm = cur.name; base.name = cur.name; wChanged = true; }
    if (cur.ownerName !== base.ownerName) { wd.on = cur.ownerName ?? ''; base.ownerName = cur.ownerName; wChanged = true; }
    if (cur.ownerPlayerId !== base.ownerPlayerId) { wd.op = cur.ownerPlayerId ?? ''; base.ownerPlayerId = cur.ownerPlayerId; wChanged = true; }
    if (Boolean(cur.botControlled) !== Boolean(base.botControlled)) {
      wd.bc = Boolean(cur.botControlled);
      base.botControlled = cur.botControlled;
      wChanged = true;
    }
    if (Boolean(cur.disconnected) !== Boolean(base.disconnected)) {
      wd.dc = Boolean(cur.disconnected);
      base.disconnected = cur.disconnected;
      wChanged = true;
    }
    if (cur.dyingPhase !== base.dyingPhase) {
      wd.dp = cur.dyingPhase;
      base.dyingPhase = cur.dyingPhase;
      wChanged = true;
    }
    const dyt = cur.dyingTimer !== undefined ? q1(cur.dyingTimer) : undefined;
    if (dyt !== base.dyingTimer) {
      wd.dt = dyt;
      base.dyingTimer = dyt;
      wChanged = true;
    }
    if (
      cur.status.burnTurns !== base.status.burnTurns ||
      cur.status.poisonTurns !== base.status.poisonTurns ||
      cur.status.paralyzeTurns !== base.status.paralyzeTurns
    ) {
      wd.st = { ...cur.status };
      base.status = { ...cur.status };
      wChanged = true;
    }
    if (cur.rope.active || base.rope.active) {
      const rp = {
        ...cur.rope,
        anchorX: q1(cur.rope.anchorX),
        anchorY: q1(cur.rope.anchorY),
        tipX: q1(cur.rope.tipX),
        tipY: q1(cur.rope.tipY),
      };
      wd.rp = rp;
      base.rope = rp;
      wChanged = true;
    }
    if (cur.dig.active || base.dig.active) {
      const dg = {
        active: cur.dig.active,
        remaining: q1(cur.dig.remaining),
        dirX: q3(cur.dig.dirX),
        dirY: q3(cur.dig.dirY),
      };
      wd.dg = dg;
      base.dig = dg;
      wChanged = true;
    }
    if (!cur.alive && cur.tombstoneX !== undefined && cur.tombstoneY !== undefined) {
      const tx = q1(cur.tombstoneX);
      const ty = q1(cur.tombstoneY);
      const ta = q3(cur.tombstoneAngle ?? 0);
      if (tx !== base.tombstoneX || ty !== base.tombstoneY || ta !== base.tombstoneAngle) {
        wd.tx = tx;
        wd.ty = ty;
        wd.ta = ta;
        base.tombstoneX = tx;
        base.tombstoneY = ty;
        base.tombstoneAngle = ta;
        wChanged = true;
      }
    }

    if (keyframe) {
      wd.al = cur.alive;
      wd.hp = cur.hp;
      wd.dr = cur.drowned;
      if (cur.alive) {
        wd.x = x;
        wd.y = y;
        wd.f = cur.facing;
        wd.an = cur.animState;
      }
      wChanged = true;
    }

    if (wChanged) {
      wormDeltas.push(wd);
      changed = true;
    }
  }
  if (wormDeltas.length > 0) delta.w = wormDeltas;
  if (keyframe) {
    delta.ph = engine.turnMachine.phase;
    delta.ati = engine.activeTeamIndex;
    delta.awi = engine.activeWormId;
    delta.tc = engine.turnMachine.turnCount;
    changed = true;
  }

  // Projectiles (only send when count or quantized positions/fuse actually changed!)
  let projDirty = engine.projectiles.length !== prev.projectiles.length;
  if (!projDirty && engine.projectiles.length > 0) {
    for (let i = 0; i < engine.projectiles.length; i++) {
      const p = engine.projectiles[i];
      const b = prev.projectiles[i];
      if (
        !b ||
        p.id !== b.id ||
        q1(p.x) !== b.x ||
        q1(p.y) !== b.y ||
        q1(p.fuse) !== b.fuse ||
        p.stuck !== b.stuck
      ) {
        projDirty = true;
        break;
      }
    }
  }
  if (projDirty) {
    const sent = prev.projectiles;
    const full = engine.projectiles.map(quantizeProjectile);
    delta.pr = full.map((p, i) => {
      // Only what moves in flight; the launch data goes out once per projectile (and on
      // keyframes, so a client that missed that frame heals within a second).
      const before = sent[i]?.id === p.id ? sent[i] : sent.find((b) => b.id === p.id);
      return keyframe || !before || !sameLaunchData(before, p) ? p : compactProjectile(p);
    });
    prev.projectiles = full;
    changed = true;
  }

  // Crates (send only when falling/triggered or count changed)
  let cratesDirty = engine.crates.length !== prev.crates.length;
  if (!cratesDirty) {
    for (let i = 0; i < engine.crates.length; i++) {
      const c = engine.crates[i];
      const b = prev.crates[i];
      if (
        !b ||
        c.id !== b.id ||
        q1(c.x) !== b.x ||
        q1(c.y) !== b.y ||
        c.grounded !== b.grounded ||
        c.mineArmed !== b.mineArmed ||
        c.mineTriggered !== b.mineTriggered
      ) {
        cratesDirty = true;
        break;
      }
    }
  }
  if (cratesDirty) {
    delta.cr = engine.crates.map((c) => ({
      ...c,
      x: q1(c.x),
      y: q1(c.y),
      vy: Math.round(c.vy),
      bobPhase: q1(c.bobPhase),
    }));
    prev.crates = delta.cr;
    changed = true;
  }

  // Speech bubbles: only when one is added or removed. Clients count down their life and keep
  // them on their worm locally (advanceRemoteSpeechBubbles); resending every bubble's full text
  // because its life ticked down was half of all the bytes a match sent.
  let bubblesDirty = engine.speechBubbles.length !== prev.speechBubbles.length;
  if (!bubblesDirty) {
    for (let i = 0; i < engine.speechBubbles.length; i++) {
      if (engine.speechBubbles[i].id !== prev.speechBubbles[i].id) {
        bubblesDirty = true;
        break;
      }
    }
  }
  if (bubblesDirty) {
    delta.sb = engine.speechBubbles.map(quantizeBubble);
    prev.speechBubbles = delta.sb;
    changed = true;
  }

  // Weather & SurfaceZones delta sync
  if (engine.weather !== prev.weather) { delta.wth = engine.weather; prev.weather = engine.weather; changed = true; }
  if (engine.nextWeather !== prev.nextWeather) { delta.nwth = engine.nextWeather; prev.nextWeather = engine.nextWeather; changed = true; }
  if (engine.weatherTurnsLeft !== prev.weatherTurnsLeft) { delta.wtl = engine.weatherTurnsLeft; prev.weatherTurnsLeft = engine.weatherTurnsLeft; changed = true; }
  if (engine.combosTriggered !== prev.combosTriggered) { delta.cmb = engine.combosTriggered; prev.combosTriggered = engine.combosTriggered; changed = true; }
  const prevZones = prev.surfaceZones ?? [];
  let zonesDirty = engine.surfaceZones.zones.length !== prevZones.length;
  if (!zonesDirty) {
    for (let i = 0; i < engine.surfaceZones.zones.length; i++) {
      const z = engine.surfaceZones.zones[i];
      const pz = prevZones[i];
      if (z.id !== pz.id || z.kind !== pz.kind || z.radius !== pz.radius || z.turnsRemaining !== pz.turnsRemaining || z.grown !== pz.grown) {
        zonesDirty = true;
        break;
      }
    }
  }
  if (zonesDirty) {
    delta.sz = engine.surfaceZones.zones.map((z) => ({ ...z }));
    prev.surfaceZones = delta.sz;
    changed = true;
  }

  // HyperBeam
  if (engine.hyperBeam !== null || prev.hyperBeam !== null) {
    delta.hb = engine.hyperBeam ? { ...engine.hyperBeam } : null;
    prev.hyperBeam = delta.hb;
    changed = true;
  }

  // Active falling terrain chunks (authoritative server coordinates so clients never drift!)
  if (engine.fallingChunks.length > 0) {
    delta.fc = engine.fallingChunks.map((c) => ({
      id: c.id,
      x: Math.round(c.x),
      y: Math.round(c.y),
      a: q3(c.angle),
      w: c.width,
      h: c.height,
      m: c.dominantMaterial,
    }));
    engine.lastDeltaHadFallingChunks = true;
    changed = true;
  } else if (engine.lastDeltaHadFallingChunks) {
    delta.fc = [];
    engine.lastDeltaHadFallingChunks = false;
    changed = true;
  }

  // MatchSummary
  if (engine.matchSummary !== prev.matchSummary) {
    delta.ms = engine.matchSummary;
    prev.matchSummary = engine.matchSummary;
    changed = true;
  }

  if (!changed) return null;
  prev.tick = tick;
  return delta;
}

/** Simulation-only bookkeeping the client never reads: not worth a float64 each on the wire. */
const PROJECTILE_SIM_ONLY_KEYS = ['prevX', 'prevY', 'age', 'trailTimer'] as const;

/** Delta wire form of a projectile (the full snapshot keeps every field for local saves). */
function quantizeProjectile(p: ProjectileEntity): ProjectileEntity {
  const out: ProjectileEntity = {
    ...p,
    x: q1(p.x),
    y: q1(p.y),
    vx: Math.round(p.vx),
    vy: Math.round(p.vy),
    rotation: q3(p.rotation),
    fuse: q1(p.fuse),
  };
  for (const key of PROJECTILE_SIM_ONLY_KEYS) delete out[key];
  if (out.originX !== undefined) out.originX = q1(out.originX);
  if (out.originY !== undefined) out.originY = q1(out.originY);
  return out;
}

function sameLaunchData(a: ProjectileEntity, b: ProjectileEntity): boolean {
  for (const key of PROJECTILE_LAUNCH_KEYS) {
    if (key === 'statusEffect') {
      if (a.statusEffect?.type !== b.statusEffect?.type || a.statusEffect?.chance !== b.statusEffect?.chance) return false;
    } else if (a[key] !== b[key]) {
      return false;
    }
  }
  return true;
}

function compactProjectile(p: ProjectileEntity): ProjectileEntity {
  const out = { ...p } as Partial<ProjectileEntity>;
  for (const key of PROJECTILE_LAUNCH_KEYS) delete out[key];
  return out as ProjectileEntity;
}

/** Delta wire form of a bubble: interpolation origins are rebuilt by the client. */
function quantizeBubble(b: SpeechBubbleEntity): SpeechBubbleEntity {
  const out: SpeechBubbleEntity = { ...b, x: q1(b.x), y: q1(b.y), life: q1(b.life), maxLife: q1(b.maxLife) };
  delete out.prevX;
  delete out.prevY;
  return out;
}

/** Signature move state packed for the wire (1 used, 2 armed, 4 Baluarte guard). */
export function signatureBits(w: { signatureUsed?: boolean; signatureArmed?: boolean; signatureGuard?: boolean }): number {
  return (w.signatureUsed ? 1 : 0) | (w.signatureArmed ? 2 : 0) | (w.signatureGuard ? 4 : 0);
}
