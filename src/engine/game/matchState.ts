/**
 * GameEngine system — Match setup (spawns, teams, terrain generation), weapon host wiring and local save/restore.
 *
 * Functions take the engine as their first argument and operate on its state; GameEngine keeps
 * the state and thin public delegators. See src/engine/GameEngine.ts.
 */
import { getHeldItemById } from '../../data/heldItems';
import { getSkinById } from '../../data/pokemonSkins';
import { getSchemeById } from '../../data/schemes';
import { createInitialAmmo, getWeaponById, WEAPONS, WeaponId } from '../../data/weapons';
import { BIOME_WEATHER_POOL, getWeatherById } from '../../data/weather';
import { findStoryLevel } from '../../data/story/storyCampaign';
import { storyEngine } from './storyHooks';
import { SuddenDeathManager } from '../SuddenDeathManager';
import { SAVE_APP_VERSION, SAVE_SCHEMA_VERSION, SavedLocalMatch, SavedWormExtras } from '../MatchPersistence';
import { PRNG } from '../PRNG';
import { TerrainGenerator } from '../TerrainGenerator';
import { decodeMaskRle, encodeMaskRle } from '../TerrainMask';
import {
  INITIAL_WATER_LEVEL,
  LastShotRecord,
  TeamState,
  TimeOfDay,
  WORLD_WIDTH,
  WORM_HALF_H,
  WormEntity,
} from '../types';
import { WeaponHostContext } from '../WeaponExecutor';
import type { GameEngine } from '../GameEngine';
import * as turnSys from './turnFlow';
import * as hudSys from './hud';
import * as terrainSys from './terrainOps';
import * as combatSys from './combat';
import * as envSys from './environment';
import * as netOut from './networkSnapshot';
import * as netIn from './networkApply';

export function initMatch(engine: GameEngine): void {
  // Separate RNG streams for terrain vs spawns vs match combat for strict determinism
  const isTutorial = Boolean(engine.config.tutorial);
  const storyLevel = engine.config.story ? findStoryLevel(engine.config.story.levelId) : undefined;
  engine.story = null;
  if (storyLevel) {
    storyEngine().generateTerrain(engine.terrain, storyLevel.terrain);
  } else if (isTutorial) {
    TerrainGenerator.generateTutorial(engine.terrain);
  } else {
    TerrainGenerator.generate(
      engine.terrain,
      engine.config.biome,
      engine.config.topography,
      engine.config.seed ^ 0xa5a5a5a5,
    );
  }

  const spawnRng = new PRNG(engine.config.seed ^ 0x3c3c3c3c);
  const teamSizes = engine.config.teams.map((t) => t.members.length);
  const totalWorms = teamSizes.reduce((s, n) => s + n, 0);
  const spawnPoints = storyLevel && engine.config.story
    ? storyEngine().Runtime.spawnPoints(storyLevel, engine.config.story, teamSizes, engine.terrain)
    : isTutorial
    ? engine.getTutorialSpawnPoints(teamSizes)
    : TerrainGenerator.findSpawnPoints(
        engine.terrain,
        totalWorms,
        spawnRng,
        engine.waterLevel,
        teamSizes,
      );
  engine.tutorialSpawns.clear();

  const scheme = getSchemeById(engine.config.scheme);

  engine.teams = [];
  engine.worms = [];
  engine.projectiles = [];
  engine.crates = [];
  engine.speechBubbles = [];
  engine.pendingSpeechReplies = [];
  engine.surfaceZones.clear();
  engine.hyperBeam = null;
  engine.pendingLightnings = [];
  engine.eventLog = [];
  engine.combatLog = [];
  engine.combatLogSeq = 1;
  engine.lastFootstepAt = 0;
  engine.jumps.reset();
  engine.firstBloodEmitted = false;
  engine.suddenDeathVariant = SuddenDeathManager.pickVariant(
    engine.config.seed,
    engine.config.suddenDeathVariant,
  );
  const todPool: readonly TimeOfDay[] = ['day', 'dawn', 'night'];
  engine.timeOfDay =
    engine.config.timeOfDay ??
    (engine.config.biome === 'lavender_tower'
      ? // Haunted tower stays spooky (night or dawn), but no longer identical every match
        (['night', 'night', 'dawn'] as const)[Math.abs(engine.config.seed >> 3) % 3]
      : todPool[Math.abs(engine.config.seed >> 3) % todPool.length]);
  engine.matchSummary = null;
  engine.waterLevel = INITIAL_WATER_LEVEL;
  engine.combosTriggered = 0;
  engine.hitstopTimer = 0;
  engine.lastBiomeEventRound = 0;
  engine.aimPanicCooldown = 0;
  const weatherPool = BIOME_WEATHER_POOL[engine.config.biome] ?? ['clear'];
  if (engine.config.weatherEnabled === false) {
    engine.weather = 'clear';
    engine.nextWeather = 'clear';
    engine.weatherTurnsLeft = 99;
  } else {
    engine.weather = engine.rng.pick(weatherPool);
    engine.nextWeather = engine.rng.pick(weatherPool);
    engine.weatherTurnsLeft = 3;
  }
  engine.suddenDeathAnnounced = false;
  engine.lastSuddenDeathRound = 0;
  engine.lastCrateDropRound = 0;
  engine.pendingCrateSkip = false;
  engine.killCamTimer = 0;
  engine.killCamSubstepSkip = 0;
  engine.activeDyingWormId = null;
  engine.activeWormCache = undefined;
  engine.wormById.clear();
  engine.terrainVersion = 0;
  engine.lastHudSig = -1;
  engine.cachedAmmoRef = null;
  engine.cachedAmmoKey = '';
  engine.lastDeltaBaseline = null;

  let spawnIdx = 0;
  const normalizeStats = Boolean(engine.config.normalizeStats || scheme.normalizeStats);
  for (const tCfg of engine.config.teams) {
    const teamWormIds: string[] = [];
    for (const member of tCfg.members) {
      const skin = getSkinById(member.skinId);
      const item = getHeldItemById(member.heldItem);
      const pt = spawnPoints[spawnIdx++];
      const wormId = engine.nextId('worm');
      const baseHp = normalizeStats ? 100 : skin.baseHp;
      const itemHpBonus = scheme.startingHpOverride !== undefined ? 0 : (item.maxHpBonus ?? 0);
      const startHp = Math.max(1, (scheme.startingHpOverride ?? baseHp) + itemHpBonus);
      const baseStam = normalizeStats ? 100 : skin.maxStamina;
      const maxStam = Math.round(baseStam * (item.staminaMod ?? 1.0));
      const worm: WormEntity = {
        id: wormId,
        teamId: tCfg.id,
        name: member.name || skin.name,
        ownerPlayerId: member.ownerPlayerId,
        ownerName: member.ownerName,
        botControlled: member.botControlled,
        skinId: skin.id,
        type: skin.type,
        x: pt.x,
        y: pt.y,
        prevX: pt.x,
        prevY: pt.y,
        vx: 0,
        vy: 0,
        facing: pt.x < WORLD_WIDTH * 0.5 ? 1 : -1,
        aimAngle: 0.35,
        hp: startHp,
        maxHp: startHp,
        displayHp: startHp,
        recentDamageTaken: 0,
        recentDamageTimer: 0,
        shieldActive: false,
        alive: true,
        drowned: false,
        grounded: true,
        tumbling: false,
        skidding: false,
        slopeAngle: engine.terrain.getSlopeAngle(pt.x, pt.y + WORM_HALF_H),
        walkCycle: 0,
        animState: 'idle',
        hurtTimer: 0,
        status: { burnTurns: 0, poisonTurns: 0, paralyzeTurns: 0 },
        pendingDamage: 0,
        compensatedReady: !normalizeStats && Boolean(skin.firstHitDamageMod && skin.firstHitDamageMod < 1),
        normalized: normalizeStats || undefined,
        heldItem: member.heldItem ?? 'none',
        heldItemUsed: false,
        stamina: maxStam,
        maxStamina: maxStam,
        evolutionCharge: 0,
        evolved: false,
        hitByWormCounts: {},
        aimedAt: false,
        dyingPhase: 'none',
        dyingTimer: 0,
        isCharging: false,
        chargeRatio: 0,
        airSpinAngle: 0,
        rope: {
          active: false,
          anchorX: 0,
          anchorY: 0,
          length: 0,
          shooting: false,
          tipX: 0,
          tipY: 0,
          dirX: 0,
          dirY: 0,
        },
        dig: {
          active: false,
          remaining: 0,
          dirX: 1,
          dirY: 0,
          hitWormIds: new Set<string>(),
        },
      };
      engine.worms.push(worm);
      engine.wormById.set(wormId, worm);
      teamWormIds.push(wormId);
      if (isTutorial) engine.tutorialSpawns.set(wormId, { x: pt.x, y: pt.y });
    }

    const ammo = createInitialAmmo();
    if (scheme.ammoOverrides) {
      for (const [k, v] of Object.entries(scheme.ammoOverrides)) {
        if (v !== undefined) ammo[k as WeaponId] = v;
      }
    }

    const teamObj: TeamState = {
      id: tCfg.id,
      name: tCfg.name,
      color: tCfg.color,
      controller: tCfg.controller,
      ammo,
      selectedWeapon: scheme.id === 'roper' ? 'vine_whip' : 'flamethrower',
      grenadeFuse: 3,
      airstrikeDirection: 1,
      turnsTaken: 0,
      nextWormIndex: 0,
      wormIds: teamWormIds,
      legendaryCharge: 0,
      legendaryTriggered: false,
      chessClockRemaining: engine.config.chessClockEnabled
        ? Math.max(30, engine.config.chessClockSeconds ?? 180)
        : undefined,
    };
    engine.teams.push(teamObj);
    engine.teamById.set(teamObj.id, teamObj);
  }

  if (storyLevel && engine.config.story) {
    engine.story = new (storyEngine().Runtime)(engine, storyLevel, engine.config.story);
    engine.story.setup();
  }
  // The terrain is final from here on, so the first blast of the match skips the full-map scan.
  engine.terrain.primeCoarseConnectivity();

  engine.stats.initTeams(engine.teams);
  engine.replayRecorder.start();
  // Randomize starting team deterministically, EXCEPT Quick Match (humanFirst) or Tutorial where player acts immediately!
  engine.activeTeamIndex =
    engine.teams.length > 0 ? spawnRng.int(0, engine.teams.length - 1) : 0;
  if (engine.config.humanFirst) {
    const humanIdx = engine.teams.findIndex((t) => t.controller === 'human');
    if (humanIdx >= 0) engine.activeTeamIndex = humanIdx;
  }
  if (isTutorial) {
    engine.activeTeamIndex = engine.getTutorialHumanTeamIndex();
    engine.wind = 0;
  }
  turnSys.selectNextWormForActiveTeam(engine);

  const firstWorm = engine.getActiveWorm();
  if (firstWorm) {
    engine.camera.snapTo(firstWorm.x, firstWorm.y);
    engine.targetCursorX = firstWorm.x;
    engine.targetCursorY = Math.max(120, firstWorm.y - 60);
  }

  engine.pushLog('¡Empieza el combate en PokéWorms!');
  engine.turnMachine.startMatch();
  hudSys.emitHudSnapshot(engine);
}

export function createWeaponHost(engine: GameEngine): WeaponHostContext {
  const host: WeaponHostContext = {
    terrain: engine.terrain,
    worms: engine.worms,
    projectiles: engine.projectiles,
    pendingLightnings: engine.pendingLightnings,
    waterLevel: engine.waterLevel,
    rng: engine.rng,
    nextId: (p) => engine.nextId(p),
    getHyperBeam: () => engine.hyperBeam,
    setHyperBeam: (b) => {
      engine.hyperBeam = b;
    },
    setLastShotNoRetreat: (v) => {
      engine.lastShotWeaponNoRetreat = v;
    },
    beginAction: () => {
      engine.turnActionFired = true;
      engine.turnMachine.beginAction();
    },
    emitEvent: (ev) => engine.emitEvent(ev),
    emitFloatingText: (x, y, txt, col, sc) =>
      engine.emitFloatingText(x, y, txt, col, sc),
    onTerrainCarved: (cx, cy, r, isFire) => {
      engine.terrainVersion++;
      engine.surfaceZones.pruneUnsupportedZones(engine.terrain, engine.waterLevel);
      engine.listeners.onTerrainCarved?.(cx, cy, r, isFire);
    },
    onTerrainBeamCarved: (x0, y0, x1, y1, r, isFire, path) => {
      engine.terrainVersion++;
      engine.surfaceZones.pruneUnsupportedZones(engine.terrain, engine.waterLevel);
      const pad = Math.ceil(r * 1.35) + 4;
      // Dig ops cover every per-tick carve in `path`: repaint all of it, not only x0..x1
      let minX = Math.min(x0, x1), minY = Math.min(y0, y1), maxX = Math.max(x0, x1), maxY = Math.max(y0, y1);
      if (path) {
        for (let i = 0; i + 1 < path.length; i += 2) {
          minX = Math.min(minX, path[i]); maxX = Math.max(maxX, path[i]);
          minY = Math.min(minY, path[i + 1]); maxY = Math.max(maxY, path[i + 1]);
        }
      }
      engine.listeners.onTerrainRegionDirty?.(
        { minX: minX - pad, minY: minY - pad, maxX: maxX + pad, maxY: maxY + pad },
        true,
      );
      engine.listeners.onTerrainBeamCarved?.(x0, y0, x1, y1, r, isFire, path);
    },
    onTerrainSupportCheck: (cx, cy, r) => {
      if (!engine.remoteControlled) {
        terrainSys.spawnDetachedChunksFromBlast(engine, cx, cy, r);
        engine.listeners.onTerrainSupportChecked?.(cx, cy, r);
      }
    },
    onTerrainGirderStamped: (cx, cy, angleRad) => {
      const gx = Math.round(cx);
      const gy = Math.round(cy);
      const rect = engine.terrain.stampGirder(gx, gy, 46, 8, angleRad);
      engine.terrainVersion++;
      engine.listeners.onTerrainRegionDirty?.(rect, false);
      // Online: every terrain version bump must reach clients as an op, or their mask (and the
      // reconnect carve-history slice, which maps one op per version) drifts out of sync.
      engine.listeners.onTerrainGirderStamped?.({ kind: 'girder', cx: gx, cy: gy, a: angleRad });
    },
    onWeaponFired: (weaponId, worm, team, power) => {
      engine.lastFiredWeaponId = weaponId;
      engine.lastFiredPower = power;
      engine.lastFiredWormId = worm.id;
      engine.shotEnemyKos = 0;
      engine.stats.recordWeaponUse(weaponId, team.id, worm.id);
      engine.replayRecorder.record({
        type: 'fire',
        wormId: worm.id,
        weaponId,
        aimAngle: worm.aimAngle,
        facing: worm.facing,
        power,
        x: worm.x,
        y: worm.y,
      });
      // Held item Life Orb: +25% damage in CombatResolver, 8 HP recoil on attack (cannot self-KO below 1 HP).
      // Shields, heals, teleports and weather moves deal no damage, so they cost nothing.
      const atkItem = getHeldItemById(worm.heldItem);
      if (getWeaponById(weaponId).baseDamage > 0 && !worm.heldItemUsed && atkItem.recoilDamage && atkItem.recoilDamage > 0 && worm.hp > 1) {
        const recoil = Math.min(worm.hp - 1, atkItem.recoilDamage);
        if (recoil > 0) {
          worm.hp -= recoil;
          engine.emitFloatingText(worm.x, worm.y - 42, `-${recoil} Vidasfera`, '#F43F5E', 0.92);
        }
      }
      engine.story?.onWeaponFired(team.id, worm.id);
    },
    onToolUsed: (weaponId, team) => engine.stats.recordWeaponUse(weaponId, team.id),
    onMeleeStrike: (x, y, radius, damage) => engine.story?.onBlast(x, y, radius, damage, 'fighting'),
    recordTerrainDestroyed: (tid, px) =>
      engine.stats.recordTerrainDestroyed(tid, px),
    // The weapon type only feeds story armour checks; damage-number colours stay as before
    applyHitToWorm: (h, atk, tid, type) => combatSys.applyHitToWorm(engine, h, atk, tid, undefined, undefined, type),
    triggerExplosion: (p) => combatSys.triggerExplosion(engine, p),
    triggerShake: (i, d) => engine.camera.triggerShake(i, d),
    followCamera: (x, y, f) => engine.camera.follow(x, y, f),
    pushLog: (m) => engine.pushLog(m),
    emitHudSnapshot: () => hudSys.emitHudSnapshot(engine, true),
    getWind: () => engine.wind,
    getWeather: () => engine.weather,
    surfaceZones: engine.surfaceZones,
    onWeatherCast: (targetWeather, caster) => {
      envSys.applyWeatherChange(engine, targetWeather, 4, `${caster.name} invocó ${getWeatherById(targetWeather).name}!`);
    },
    recordLastShot: (worm, team, weaponId, points, impactX, impactY, aimAngle, facing, power) => {
      const rec = { weaponId, points, impactX, impactY, aimAngle, facing, power };
      worm.lastShot = rec;
      team.lastShot = rec;
    },
  };
  Object.defineProperties(host, {
    worms: { get: () => engine.worms, enumerable: true },
    projectiles: { get: () => engine.projectiles, enumerable: true },
    pendingLightnings: { get: () => engine.pendingLightnings, enumerable: true },
    waterLevel: { get: () => engine.waterLevel, enumerable: true },
  });
  return host;
}

export function exportLocalSaveState(engine: GameEngine): SavedLocalMatch {
  const wormLastShots: Record<string, LastShotRecord> = {};
  for (const w of engine.worms) {
    if (w.lastShot) {
      wormLastShots[w.id] = {
        weaponId: w.lastShot.weaponId,
        points: w.lastShot.points.map((pt) => ({ x: pt.x, y: pt.y })),
        impactX: w.lastShot.impactX,
        impactY: w.lastShot.impactY,
        facing: w.lastShot.facing,
        aimAngle: w.lastShot.aimAngle,
        power: w.lastShot.power,
      };
    }
  }
  return {
    version: SAVE_SCHEMA_VERSION,
    appVersion: SAVE_APP_VERSION,
    savedAt: Date.now(),
    config: engine.config,
    turnCount: engine.turnMachine.turnCount,
    roundCount: engine.turnMachine.roundCount,
    activeTeamIndex: engine.activeTeamIndex,
    wind: engine.wind,
    waterLevel: engine.waterLevel,
    suddenDeathActive: engine.turnMachine.suddenDeathActive,
    suddenDeathVariant: engine.suddenDeathVariant,
    timeOfDay: engine.timeOfDay,
    combatLog: engine.combatLog.map((e) => ({ ...e })),
    combatLogSeq: engine.combatLogSeq,
    suddenDeathAnnounced: engine.suddenDeathAnnounced,
    lastSuddenDeathRound: engine.lastSuddenDeathRound,
    lastCrateRound: engine.lastCrateDropRound,
    lastBiomeEventRound: engine.lastBiomeEventRound,
    entityIdCounter: engine.entityIdCounter,
    surfaceZoneNextId: engine.surfaceZones.getNextId(),
    rngState: engine.rng.getState(),
    aiRngState: engine.aiRng.getState(),
    dialogueRngState: engine.dialogueRng.getState(),
    lastFire: engine.lastFiredWormId ? {
      weaponId: engine.lastFiredWeaponId, wormId: engine.lastFiredWormId, power: engine.lastFiredPower,
    } : undefined,
    stats: engine.stats.exportState(),
    aiState: engine.ai.exportState(),
    wormLastShots,
    replayState: engine.replayRecorder.exportState(),
    wormExtras: exportWormExtras(engine),
    skillshots: engine.skillshots.exportState(),
    firstBloodEmitted: engine.firstBloodEmitted,
    pendingSpeechReplies: engine.pendingSpeechReplies.map((r) => ({ ...r })),
    lastQuipBySkin: Object.fromEntries(engine.lastQuipBySkin),
    elapsedTime: engine.elapsedTime,
    terrainRle: encodeMaskRle(engine.terrain.data),
    snapshot: netOut.getNetworkSnapshot(engine, 0),
  };
}

export function restoreLocalSaveState(engine: GameEngine, saved: SavedLocalMatch): void {
  if (saved.terrainRle && saved.terrainRle.length > 0) {
    decodeMaskRle(saved.terrainRle, engine.terrain.data);
    engine.terrain.primeCoarseConnectivity();
    engine.terrainVersion += 1;
  }
  if (typeof saved.rngState === 'number' && Number.isFinite(saved.rngState)) {
    engine.rng.setState(saved.rngState);
  }
  if (typeof saved.lastCrateRound === 'number') {
    engine.lastCrateDropRound = saved.lastCrateRound;
  }
  if (typeof saved.lastBiomeEventRound === 'number') {
    engine.lastBiomeEventRound = saved.lastBiomeEventRound;
  }
  if (typeof saved.lastSuddenDeathRound === 'number') {
    engine.lastSuddenDeathRound = saved.lastSuddenDeathRound;
  }
  if (typeof saved.suddenDeathAnnounced === 'boolean') {
    engine.suddenDeathAnnounced = saved.suddenDeathAnnounced;
  }
  if (typeof saved.entityIdCounter === 'number' && saved.entityIdCounter >= 1) {
    engine.entityIdCounter = Math.floor(saved.entityIdCounter);
  }
  if (typeof saved.surfaceZoneNextId === 'number' && saved.surfaceZoneNextId >= 1) {
    engine.surfaceZones.setNextId(saved.surfaceZoneNextId);
  }
  if (typeof saved.aiRngState === 'number') engine.aiRng.setState(saved.aiRngState);
  if (typeof saved.dialogueRngState === 'number') engine.dialogueRng.setState(saved.dialogueRngState);
  const last = saved.lastFire;
  if (last && typeof last.wormId === 'string' && Number.isFinite(last.power) &&
      WEAPONS.some(w => w.id === last.weaponId)) {
    engine.lastFiredWormId = last.wormId;
    engine.lastFiredWeaponId = last.weaponId;
    engine.lastFiredPower = last.power;
  }
  engine.stats.restoreState(saved.stats);
  engine.ai.restoreState(saved.aiState);
  engine.replayRecorder.restoreState(saved.replayState);
  netIn.applyNetworkSnapshot(engine, saved.snapshot);
  // Snap prevX/prevY to exact restored positions so frame 1 has zero interpolation jump,
  // and restore per-worm lastShot so "Repetir tiro" works immediately after resume!
  for (const w of engine.worms) {
    w.prevX = w.x;
    w.prevY = w.y;
    const savedShot = saved.wormLastShots?.[w.id];
    if (savedShot) {
      w.lastShot = {
        ...savedShot,
        points: savedShot.points.map((pt) => ({ x: pt.x, y: pt.y })),
      };
    }
  }
  if (typeof saved.suddenDeathActive === 'boolean') {
    engine.turnMachine.suddenDeathActive = saved.suddenDeathActive;
  }
  if (saved.suddenDeathVariant) engine.suddenDeathVariant = saved.suddenDeathVariant;
  if (saved.timeOfDay) engine.timeOfDay = saved.timeOfDay;
  if (Array.isArray(saved.combatLog)) engine.combatLog = saved.combatLog.map((e) => ({ ...e }));
  if (typeof saved.combatLogSeq === 'number') engine.combatLogSeq = saved.combatLogSeq;
  engine.skillshots.restoreState(saved.skillshots);
  if (typeof saved.firstBloodEmitted === 'boolean') engine.firstBloodEmitted = saved.firstBloodEmitted;
  if (Array.isArray(saved.pendingSpeechReplies)) {
    engine.pendingSpeechReplies = saved.pendingSpeechReplies.map((r) => ({ ...r }));
  }
  if (saved.lastQuipBySkin) engine.lastQuipBySkin = new Map(Object.entries(saved.lastQuipBySkin));
  if (typeof saved.elapsedTime === 'number' && Number.isFinite(saved.elapsedTime)) {
    // lastDamagedAt timestamps are relative to elapsedTime (kill-credit windows must keep working)
    engine.elapsedTime = saved.elapsedTime;
  }
  restoreWormExtras(engine, saved.wormExtras);
  hudSys.emitHudSnapshot(engine, true);
}

export function exportWormExtras(engine: GameEngine): Record<string, SavedWormExtras> {
  const out: Record<string, SavedWormExtras> = {};
  for (const w of engine.worms) {
    out[w.id] = {
      lastDamagedByTeamId: w.lastDamagedByTeamId,
      lastDamagedByWormId: w.lastDamagedByWormId,
      lastDamagedAt: w.lastDamagedAt,
      dyingKillerTeamId: w.dyingKillerTeamId,
      displayHp: w.displayHp,
      lastWeaponId: w.lastWeaponId,
      tombstoneX: w.tombstoneX,
      tombstoneY: w.tombstoneY,
      tombstoneVx: w.tombstoneVx,
      tombstoneVy: w.tombstoneVy,
      tombstoneAngle: w.tombstoneAngle,
      tombstoneGrounded: w.tombstoneGrounded,
    };
  }
  return out;
}

export function restoreWormExtras(
  engine: GameEngine,
  extras: Record<string, SavedWormExtras> | undefined,
): void {
  for (const w of engine.worms) {
    const ex = extras?.[w.id];
    if (!ex) {
      // Older saves: at least stop HP bars from animating down from full health on load
      w.displayHp = w.hp;
      continue;
    }
    w.lastDamagedByTeamId = ex.lastDamagedByTeamId;
    w.lastDamagedByWormId = ex.lastDamagedByWormId;
    w.lastDamagedAt = ex.lastDamagedAt;
    w.dyingKillerTeamId = ex.dyingKillerTeamId;
    w.displayHp = typeof ex.displayHp === 'number' ? ex.displayHp : w.hp;
    w.lastWeaponId = ex.lastWeaponId;
    if (typeof ex.tombstoneX === 'number') w.tombstoneX = ex.tombstoneX;
    if (typeof ex.tombstoneY === 'number') w.tombstoneY = ex.tombstoneY;
    w.tombstoneVx = ex.tombstoneVx;
    w.tombstoneVy = ex.tombstoneVy;
    w.tombstoneAngle = ex.tombstoneAngle;
    w.tombstoneGrounded = ex.tombstoneGrounded;
  }
}
