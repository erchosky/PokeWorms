/**
 * GameEngine system — HUD snapshot building, turn queue and throttled HUD emission.
 *
 * Functions take the engine as their first argument and operate on its state; GameEngine keeps
 * the state and thin public delegators. See src/engine/GameEngine.ts.
 */
import { getSkinById } from '../../data/pokemonSkins';
import { createInitialAmmo, WeaponId } from '../../data/weapons';
import { CombatResolver } from '../CombatResolver';
import { HudSnapshot, TeamState, TurnPhase, WormEntity } from '../types';
import type { GameEngine } from '../GameEngine';

export function getStableActiveTeamAmmo(
  engine: GameEngine,
  activeTeam: TeamState | undefined,
): Record<WeaponId, number> {
  if (!activeTeam) {
    if (!engine.cachedAmmoRef) engine.cachedAmmoRef = createInitialAmmo();
    return engine.cachedAmmoRef;
  }
  // Fast numeric hash of ammo counts (avoids allocating a 30-weapon concatenated string every emit!)
  let h = 2166136261;
  const ammo = activeTeam.ammo;
  for (const k in ammo) {
    const v = ammo[k as WeaponId];
    const n = v === Infinity ? 999 : (v | 0);
    h = Math.imul(h ^ (n + 17), 16777619);
  }
  const key = `${activeTeam.id}:${h >>> 0}`;
  if (key !== engine.cachedAmmoKey || !engine.cachedAmmoRef) {
    engine.cachedAmmoKey = key;
    engine.cachedAmmoRef = { ...ammo };
  }
  return engine.cachedAmmoRef;
}

export function computeTurnQueue(engine: GameEngine): {
    queue: NonNullable<HudSnapshot['turnQueue']>;
    turnsUntilMyTurn: number | null;
  } {
  // Memoize turn queue across HUD emits until turn/active worm/alive HP flags change!
  let qKey = `${engine.activeTeamIndex}|${engine.activeWormId}|${engine.localPlayerId ?? ''}|`;
  for (let i = 0; i < engine.teams.length; i++) qKey += `${engine.teams[i].nextWormIndex},`;
  for (let i = 0; i < engine.worms.length; i++) {
    const w = engine.worms[i];
    qKey += w.alive && w.hp > 0 ? (w.botControlled ? 'b' : 'h') : '0';
  }
  if (qKey === engine.cachedTurnQueueKey && engine.cachedTurnQueueResult.queue.length > 0) {
    return engine.cachedTurnQueueResult;
  }
  engine.cachedTurnQueueKey = qKey;

  const queue: NonNullable<HudSnapshot['turnQueue']> = [];
  if (engine.teams.length === 0) {
    engine.cachedTurnQueueResult = { queue, turnsUntilMyTurn: null };
    return engine.cachedTurnQueueResult;
  }

  const activeWorm = engine.getActiveWorm();
  const activeTeam = engine.getActiveTeam();
  if (activeWorm && activeTeam && activeWorm.alive && activeWorm.hp > 0) {
    queue.push({
      wormId: activeWorm.id,
      name: activeWorm.name,
      ownerPlayerId: activeWorm.ownerPlayerId,
      ownerName: activeWorm.ownerName,
      skinId: activeWorm.skinId,
      teamId: activeTeam.id,
      teamColor: activeTeam.color,
      botControlled: activeWorm.botControlled || activeTeam.controller !== 'human',
      isCurrent: true,
    });
  }

  // Tutorial: only the player ever plays, so there is no queue to show
  if (engine.config.tutorial) {
    engine.cachedTurnQueueResult = { queue, turnsUntilMyTurn: null };
    return engine.cachedTurnQueueResult;
  }

  // Predict next 5 upcoming turns across surviving teams
  const cursors = engine.teams.map((t) => t.nextWormIndex);
  let teamIdx = engine.activeTeamIndex;
  let safety = 0;
  while (queue.length < 6 && safety < 24) {
    safety++;
    teamIdx = (teamIdx + 1) % engine.teams.length;
    const t = engine.teams[teamIdx];
    const count = t.wormIds.length;
    let picked: WormEntity | undefined;
    for (let i = 0; i < count; i++) {
      const idx = (cursors[teamIdx] + i) % count;
      const w = engine.wormById.get(t.wormIds[idx]);
      if (w && w.alive && w.hp > 0) {
        picked = w;
        cursors[teamIdx] = (idx + 1) % count;
        break;
      }
    }
    if (picked) {
      queue.push({
        wormId: picked.id,
        name: picked.name,
        ownerPlayerId: picked.ownerPlayerId,
        ownerName: picked.ownerName,
        skinId: picked.skinId,
        teamId: t.id,
        teamColor: t.color,
        botControlled: picked.botControlled || t.controller !== 'human',
        isCurrent: false,
      });
    }
  }

  let turnsUntilMyTurn: number | null = null;
  if (engine.localPlayerId) {
    for (let i = 0; i < queue.length; i++) {
      if (queue[i].ownerPlayerId === engine.localPlayerId && !queue[i].botControlled) {
        turnsUntilMyTurn = i;
        break;
      }
    }
  }
  engine.cachedTurnQueueResult = { queue, turnsUntilMyTurn };
  return engine.cachedTurnQueueResult;
}

export function getHudSnapshot(engine: GameEngine): HudSnapshot {
  const activeTeam = engine.getActiveTeam() ?? engine.teams[0];
  const activeWorm = engine.getActiveWorm() ?? engine.worms[0];
  const activeSkin = activeWorm
    ? getSkinById(activeWorm.skinId)
    : getSkinById('charizorm');

  // Cache nearest enemy lookup (recomputed only when active worm or enemy positions move > 16px)
  const neKey = activeWorm
    ? `${activeWorm.id}:${Math.round(activeWorm.x / 16)}:${Math.round(activeWorm.y / 16)}:${engine.turnMachine.turnCount}`
    : '';
  if (neKey !== engine.cachedNearestEnemyKey) {
    engine.cachedNearestEnemyKey = neKey;
    let nearestEnemy: WormEntity | null = null;
    let nearestDistSq = Infinity;
    if (activeWorm) {
      for (let i = 0; i < engine.worms.length; i++) {
        const w = engine.worms[i];
        if (!w.alive || w.hp <= 0 || w.teamId === activeWorm.teamId) continue;
        const dx = w.x - activeWorm.x;
        const dy = w.y - activeWorm.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < nearestDistSq) {
          nearestDistSq = d2;
          nearestEnemy = w;
        }
      }
    }
    engine.cachedNearestEnemy = {
      type: nearestEnemy?.type ?? null,
      name: nearestEnemy?.name ?? null,
    };
  }
  const nearestEnemy = engine.cachedNearestEnemy;

  // Cache teamsSummary when HP, alive counts, legendary charge, and chess clock haven't changed
  let teamsKey = '';
  for (let ti = 0; ti < engine.teams.length; ti++) {
    const t = engine.teams[ti];
    let totalHp = 0;
    let maxTotalHp = 0;
    let aliveCount = 0;
    for (let i = 0; i < t.wormIds.length; i++) {
      const w = engine.wormById.get(t.wormIds[i]);
      if (!w) continue;
      maxTotalHp += w.maxHp;
      if (w.alive && w.hp > 0) {
        totalHp += w.hp;
        aliveCount++;
      }
    }
    const leg = Math.round(t.legendaryCharge ?? 0);
    const clk = t.chessClockRemaining !== undefined ? Math.ceil(t.chessClockRemaining) : -1;
    teamsKey += `${t.id}:${totalHp}/${maxTotalHp}:${aliveCount}:${leg}:${clk}|`;
  }
  if (teamsKey !== engine.cachedTeamsSummaryKey) {
    engine.cachedTeamsSummaryKey = teamsKey;
    engine.cachedTeamsSummary = engine.teams.map((t) => {
      let totalHp = 0;
      let maxTotalHp = 0;
      let aliveCount = 0;
      for (let i = 0; i < t.wormIds.length; i++) {
        const w = engine.wormById.get(t.wormIds[i]);
        if (!w) continue;
        maxTotalHp += w.maxHp;
        if (w.alive && w.hp > 0) {
          totalHp += w.hp;
          aliveCount++;
        }
      }
      return {
        id: t.id,
        name: t.name,
        color: t.color,
        controller: t.controller,
        totalHp,
        maxTotalHp,
        aliveCount,
        legendaryCharge: Math.round(t.legendaryCharge ?? 0),
        chessClockRemaining:
          t.chessClockRemaining !== undefined ? Math.ceil(t.chessClockRemaining) : undefined,
      };
    });
  }
  const teamsSummary = engine.cachedTeamsSummary;

  const { queue: turnQueue, turnsUntilMyTurn } = computeTurnQueue(engine);
  const grudgeWorm = activeWorm?.grudgeTargetWormId
    ? engine.wormById.get(activeWorm.grudgeTargetWormId)
    : undefined;

  return {
    phase: engine.turnMachine.phase as TurnPhase,
    turnCount: engine.turnMachine.turnCount,
    roundCount: engine.turnMachine.roundCount,
    activeTeamTurnNumber: Math.max(1, activeTeam?.turnsTaken ?? 1),
    turnTimer: Math.max(0, engine.turnMachine.turnTimer),
    wind: engine.wind,
    waterLevel: engine.waterLevel,
    suddenDeathActive: engine.turnMachine.suddenDeathActive,
    suddenDeathInRounds: engine.turnMachine.roundsUntilSuddenDeath(),
    suddenDeathVariant: engine.suddenDeathVariant,
    timeOfDay: engine.timeOfDay,
    combatLog: engine.combatLog.slice(0, 30),
    activeTeamId: activeTeam?.id ?? '',
    activeWormId: activeWorm?.id ?? '',
    activeWormName: activeWorm?.evolved ? activeSkin.evolvedName : (activeWorm?.name ?? ''),
    activeWormOwnerPlayerId: activeWorm?.ownerPlayerId,
    activeWormOwnerName: activeWorm?.ownerName,
    activeWormBotControlled: activeWorm?.botControlled,
    activeWormSkinId: activeSkin.id,
    activeWormType: activeSkin.type,
    activeWormRole: activeSkin.role,
    activeWormWeight: activeWorm ? Number(CombatResolver.getEffectiveWeight(activeWorm).toFixed(2)) : activeSkin.weight,
    activeWormHp: activeWorm?.hp ?? 0,
    activeWormMaxHp: activeWorm?.maxHp ?? 100,
    activeWormStamina: Math.round(activeWorm?.stamina ?? activeSkin.maxStamina),
    activeWormMaxStamina: activeWorm?.maxStamina ?? activeSkin.maxStamina,
    activeWormEvolutionCharge: Math.round(activeWorm?.evolutionCharge ?? 0),
    activeWormEvolved: Boolean(activeWorm?.evolved),
    activeWormHeldItem: activeWorm?.heldItem ?? 'none',
    activeWormHeldItemUsed: Boolean(activeWorm?.heldItemUsed),
    activeWormGrudgeTargetName: grudgeWorm && grudgeWorm.alive ? grudgeWorm.name : null,
    activeWormPassiveName: activeSkin.passiveName,
    activeWormPassiveDesc: activeSkin.passiveDescription,
    activeTeamController: activeTeam?.controller ?? 'human',
    selectedWeapon: activeTeam?.selectedWeapon ?? 'flamethrower',
    grenadeFuse: activeTeam?.grenadeFuse ?? 3,
    airstrikeDirection: activeTeam?.airstrikeDirection ?? 1,
    activeTeamAmmo: getStableActiveTeamAmmo(engine, activeTeam),
    weather: engine.weather,
    nextWeather: engine.nextWeather,
    weatherTurnsLeft: engine.weatherTurnsLeft,
    combosTriggered: engine.combosTriggered,
    teams: teamsSummary,
    nearestEnemyType: nearestEnemy.type,
    nearestEnemyName: nearestEnemy.name,
    bannerText: engine.bannerText,
    bannerColor: engine.bannerColor,
    tickerText: engine.tickerText,
    tickerId: engine.tickerId,
    killCamActive: engine.killCamTimer > 0,
    eventLog: engine.eventLog.slice(),
    matchSummary: engine.matchSummary,
    turnQueue,
    turnsUntilMyTurn,
  };
}

export function emitHudSnapshot(engine: GameEngine, force: boolean = false): void {
  if (!engine.listeners.onHudUpdate) return;
  // Throttle online HUD checks to max 10Hz unless forced — WITH trailing flush so final HP/timer NEVER stays stale!
  const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
  if (!force && engine.remoteControlled && nowMs - engine.lastOnlineHudEmitAt < 95) {
    engine.pendingOnlineHudFlush = true;
    return;
  }

  // Never fire React HUD re-renders while browser tab is hidden (saves battery & CPU!)
  const isHidden = Boolean(
    (globalThis as { document?: { hidden?: boolean } }).document?.hidden,
  );
  if (isHidden && !force) {
    engine.pendingOnlineHudFlush = true;
    return;
  }

  const activeTeam = engine.getActiveTeam();
  const activeWorm = engine.getActiveWorm();
  const timerSec = Math.ceil(Math.max(0, engine.turnMachine.turnTimer));

  // Allocation-free inline FNV-1a HUD fingerprint (zero closures allocated per call!)
  let h = 2166136261;
  const phase = engine.turnMachine.phase;
  for (let i = 0; i < phase.length; i++) h = Math.imul(h ^ phase.charCodeAt(i), 16777619);
  h = Math.imul(h ^ engine.turnMachine.turnCount, 16777619);
  h = Math.imul(h ^ engine.turnMachine.roundCount, 16777619);
  h = Math.imul(h ^ timerSec, 16777619);
  h = Math.imul(h ^ engine.wind, 16777619);
  h = Math.imul(h ^ engine.weatherTurnsLeft, 16777619);
  h = Math.imul(h ^ engine.combosTriggered, 16777619);
  h = Math.imul(h ^ (Math.ceil(activeWorm?.hp ?? 0) | 0), 16777619);
  // Coarse stamina step (15) in React HUD so walking doesn't trigger 8,500 React re-renders
  // (the smooth 60fps stamina bar is drawn directly on Canvas above the active worm!)
  h = Math.imul(h ^ (Math.floor((activeWorm?.stamina ?? 0) / 15) | 0), 16777619);
  h = Math.imul(h ^ (Math.floor((activeWorm?.evolutionCharge ?? 0) / 5) | 0), 16777619);
  h = Math.imul(
    h ^
      ((activeWorm?.evolved ? 1 : 0) |
        (activeWorm?.heldItemUsed ? 2 : 0) |
        (activeWorm?.botControlled ? 4 : 0) |
        (engine.killCamTimer > 0 ? 8 : 0) |
        (engine.turnMachine.suddenDeathActive ? 16 : 0) |
        (engine.matchSummary ? 32 : 0)),
    16777619,
  );
  const wid = activeWorm?.id ?? '';
  for (let i = 0; i < wid.length; i++) h = Math.imul(h ^ wid.charCodeAt(i), 16777619);
  const selW = activeTeam?.selectedWeapon ?? '';
  for (let i = 0; i < selW.length; i++) h = Math.imul(h ^ selW.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (activeTeam?.grenadeFuse ?? 3), 16777619);
  h = Math.imul(h ^ (activeTeam?.airstrikeDirection ?? 1), 16777619);
  h = Math.imul(h ^ (Math.floor((activeTeam?.legendaryCharge ?? 0) / 5) | 0), 16777619);
  h = Math.imul(h ^ (Math.ceil(activeTeam?.chessClockRemaining ?? -1) | 0), 16777619);
  h = Math.imul(h ^ engine.tickerId, 16777619);
  const bTxt = engine.bannerText ?? '';
  for (let i = 0; i < bTxt.length; i++) h = Math.imul(h ^ bTxt.charCodeAt(i), 16777619);
  const wth = engine.weather;
  for (let i = 0; i < wth.length; i++) h = Math.imul(h ^ wth.charCodeAt(i), 16777619);
  for (let i = 0; i < engine.worms.length; i++) {
    const w = engine.worms[i];
    h = Math.imul(h ^ (w.alive && w.hp > 0 ? Math.ceil(w.hp) : 0), 16777619);
  }

  const sig = String(h >>> 0);
  if (!force && sig === engine.lastHudSig) {
    engine.pendingOnlineHudFlush = false;
    return;
  }
  engine.lastHudSig = sig;
  engine.lastOnlineHudEmitAt = nowMs;
  engine.pendingOnlineHudFlush = false;
  engine.listeners.onHudUpdate(getHudSnapshot(engine));
}
