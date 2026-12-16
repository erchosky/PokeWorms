import { musicSequencer } from '../../audio/MusicSequencer';
import { narratorEngine } from '../../audio/NarratorEngine';
import { BLUNDER_CHANCE, BlunderKind, pickBlunderLine } from '../../data/gloomwormBlunders';
import { sharedLineRng } from '../../data/gamemasterLines';
import { getNemesis, nemesisTargetsInMatch, nemesisTaunt } from '../../data/nemesis';
import { getSignatureForSkin } from '../../data/signatureMoves';
import { getWeaponById, WeaponId } from '../../data/weapons';
import type { GameEngine } from '../../engine/GameEngine';
import type { EngineEvent, WormEntity } from '../../engine/types';
import { hapticCharge, hapticCritical, hapticExplosion, hapticHeartbeat, hapticSignature, stopHaptics } from '../haptics';

/**
 * Client-side match feedback that reads engine events and state but never changes the
 * simulation: adaptive music tension, haptics, Gloomworm's blunder commentary, the Nemesis
 * mark/taunt and (online) the camera punch of critical impacts.
 */
export interface MatchFeedback {
  onEvent: (ev: EngineEvent) => void;
  onFrame: (nowMs: number) => void;
  /** Enemy worm ids that are the player's Nemesis (for the renderer's 💢 mark). */
  nemesisWormIds: ReadonlySet<string>;
  dispose: () => void;
}

interface TurnContext {
  wormId: string;
  teamId: string;
  teamTurn: number;
  weapons: WeaponId[];
  enemyDamage: number;
  signatureArmed: boolean;
  aliveAllies: Set<string>;
}

const BLUNDER_COOLDOWN_MS = 25_000;

export function createMatchFeedback(engine: GameEngine, opts: { localPlayerId: string | null }): MatchFeedback {
  const cfg = engine.config;
  const commentary = !cfg.story && !cfg.tutorial && !cfg.demoMode;
  const isMine = (w: WormEntity | undefined): boolean => {
    if (!w) return false;
    if (opts.localPlayerId) return w.ownerPlayerId === opts.localPlayerId;
    return engine.teamById.get(w.teamId)?.controller === 'human';
  };

  // ---- Nemesis: mark it and let Gloomworm needle you a few seconds in ----
  const humanTeamId = opts.localPlayerId
    ? engine.worms.find((w) => w.ownerPlayerId === opts.localPlayerId)?.teamId
    : engine.teams.find((t) => t.controller === 'human')?.id;
  const nemesis = commentary ? getNemesis() : null;
  const targets = nemesisTargetsInMatch(cfg, humanTeamId, nemesis);
  const nemesisWormIds = new Set(
    engine.worms
      .filter((w) => w.teamId !== humanTeamId && (targets.skinIds.has(w.skinId) || (w.ownerPlayerId && targets.ownerIds.has(w.ownerPlayerId))))
      .map((w) => w.id),
  );
  let tauntTimer: number | null = null;
  if (nemesis && nemesisWormIds.size > 0 && typeof window !== 'undefined') {
    tauntTimer = window.setTimeout(() => narratorEngine.showLine(nemesisTaunt(nemesis)), 4200);
  }

  let turn: TurnContext | null = null;
  let lastBlunderAt = -Infinity;
  let lastChargeTick = 0;
  let lastTensionCheck = 0;

  const say = (kind: BlunderKind, name: string) => {
    if (!commentary) return;
    const now = Date.now();
    if (now - lastBlunderAt < BLUNDER_COOLDOWN_MS) return;
    // Seeded by shared match state so every online player gets the same comment (or none)
    const rng = sharedLineRng(cfg.seed, engine.turnMachine.turnCount, kind, name);
    if (rng() > BLUNDER_CHANCE[kind]) return;
    lastBlunderAt = now;
    narratorEngine.showLine(pickBlunderLine(kind, name, rng));
  };

  /** What went wrong in the turn that just ended (one line at most, the most epic first). */
  const judgeTurn = (t: TurnContext) => {
    const actor = engine.wormById.get(t.wormId);
    if (!actor) return;
    const actingIsCpu = engine.teamById.get(t.teamId)?.controller !== 'human' || Boolean(actor.botControlled);
    const selfKo =
      (!actor.alive || actor.hp <= 0) && (!actor.lastDamagedByTeamId || actor.lastDamagedByTeamId === actor.teamId);
    if (selfKo) {
      if (actingIsCpu) say('cpu_self_ko', actor.name);
      else say(t.teamTurn <= 1 ? 'self_ko_turn1' : 'self_ko', actor.name);
      return;
    }
    const friendlyKo = [...t.aliveAllies].some((id) => {
      const w = engine.wormById.get(id);
      return w && (!w.alive || w.hp <= 0) && w.lastDamagedByTeamId === t.teamId && id !== t.wormId;
    });
    if (friendlyKo) {
      say('friendly_ko', actor.name);
      return;
    }
    if (t.enemyDamage > 0) return;
    if (t.weapons.includes('hyper_beam')) say('hyper_beam_miss', actor.name);
    else if (t.weapons.some((id) => getWeaponById(id).category === 'super')) say('super_miss', actor.name);
    else if (t.signatureArmed && t.weapons.length > 0) say('signature_wasted', actor.name);
  };

  const onEvent = (ev: EngineEvent) => {
    switch (ev.type) {
      case 'explosion':
        hapticExplosion(ev.intensity ?? 8);
        break;
      case 'critical_impact':
        hapticCritical();
        // Online the server owns the simulation: the punch is local presentation only
        if (engine.isRemoteControlled() && ev.x !== undefined && ev.y !== undefined) {
          engine.camera.punchZoom(ev.text === 'focus_sash' ? 0.05 : 0.08, ev.x, ev.y);
        }
        break;
      case 'countdown_tick':
        if ((ev.value ?? 9) <= 5 && isMine(engine.getActiveWorm()) && !engine.isActiveWormAI()) hapticHeartbeat();
        break;
      case 'signature': {
        const w = ev.wormId ? engine.wormById.get(ev.wormId) : undefined;
        if (isMine(w)) hapticSignature();
        if (turn && w && w.id === turn.wormId && !getSignatureForSkin(w.skinId).instant) turn.signatureArmed = true;
        break;
      }
      case 'fire_weapon':
        if (turn && ev.weaponId) turn.weapons.push(ev.weaponId);
        break;
      case 'damage':
        if (turn && ev.teamId === turn.teamId && ev.wormId) {
          const victim = engine.wormById.get(ev.wormId);
          if (victim && victim.teamId !== turn.teamId) turn.enemyDamage += ev.value ?? 0;
        }
        break;
      case 'turn_start': {
        if (turn) judgeTurn(turn);
        const w = ev.wormId ? engine.wormById.get(ev.wormId) : undefined;
        const team = w ? engine.teamById.get(w.teamId) : undefined;
        turn = w && team
          ? {
              wormId: w.id,
              teamId: w.teamId,
              teamTurn: Math.max(1, team.turnsTaken),
              weapons: [],
              enemyDamage: 0,
              signatureArmed: false,
              aliveAllies: new Set(engine.worms.filter((a) => a.teamId === w.teamId && a.alive && a.hp > 0).map((a) => a.id)),
            }
          : null;
        break;
      }
      case 'victory':
        if (turn) judgeTurn(turn);
        turn = null;
        break;
      default:
        // Every other event is presentation the renderer/sound engine already handle
        break;
    }
  };

  const onFrame = (nowMs: number) => {
    // Tension: final 1v1, a worm under 25 HP, or Sudden Death → faster tempo + war drums
    if (nowMs - lastTensionCheck > 400) {
      lastTensionCheck = nowMs;
      let teamsAlive = 0;
      let allSingle = true;
      let lowHp = false;
      for (const t of engine.teams) {
        let alive = 0;
        for (const id of t.wormIds) {
          const w = engine.wormById.get(id);
          if (!w || !w.alive || w.hp <= 0) continue;
          alive++;
          if (w.hp < 25) lowHp = true;
        }
        if (alive > 0) {
          teamsAlive++;
          if (alive > 1) allSingle = false;
        }
      }
      const finalDuel = teamsAlive === 2 && allSingle;
      const tense = !cfg.demoMode && !cfg.tutorial && teamsAlive >= 2 && (finalDuel || lowHp || engine.turnMachine.suddenDeathActive);
      musicSequencer.setTension(tense ? 1 : 0);
    }
    // Charging your shot: a tick that grows with the power
    const active = engine.getActiveWorm();
    if (engine.turnMachine.phase === 'CHARGING' && active && active.isCharging && isMine(active) && !engine.isActiveWormAI()) {
      if (nowMs - lastChargeTick > 125) {
        lastChargeTick = nowMs;
        hapticCharge(active.chargeRatio);
      }
    }
  };

  return {
    onEvent,
    onFrame,
    nemesisWormIds,
    dispose: () => {
      if (tauntTimer !== null) window.clearTimeout(tauntTimer);
      musicSequencer.setTension(0);
      stopHaptics();
    },
  };
}
