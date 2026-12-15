/**
 * GameEngine system — Signature moves (one charge per Poké-Worm per match).
 *
 * State lives on the worm (`signatureUsed`, `signatureArmed`, `signatureGuard`) so it is saved,
 * replayed and synced like any other worm field. See src/data/signatureMoves.ts for the design.
 */
import { getSignatureForSkin, SIGNATURE_TUNING, SignatureKind } from '../../data/signatureMoves';
import { getTypeEffectiveness } from '../../data/typeChart';
import type { GameEngine } from '../GameEngine';
import type { WormEntity } from '../types';
import * as hudSys from './hud';

/** Can the active worm fire its signature right now? */
export function canUseSignature(engine: GameEngine, worm: WormEntity | undefined = engine.getActiveWorm()): boolean {
  if (!worm || !worm.alive || worm.hp <= 0 || worm.signatureUsed) return false;
  if (engine.config.tutorial || engine.config.demoMode) return false;
  return engine.turnMachine.phase === 'PLAYER_CONTROL';
}

export function signatureKindOf(worm: WormEntity): SignatureKind {
  return getSignatureForSkin(worm.skinId).kind;
}

/** True while `worm` has an armed signature of this kind (this turn). */
export function isArmed(worm: WormEntity | undefined, kind: SignatureKind): boolean {
  return Boolean(worm && worm.signatureArmed && signatureKindOf(worm) === kind);
}

export function activateSignature(engine: GameEngine): boolean {
  const worm = engine.getActiveWorm();
  if (!worm || !canUseSignature(engine, worm)) return false;
  const sig = getSignatureForSkin(worm.skinId);
  worm.signatureUsed = true;

  if (sig.kind === 'bulwark') {
    worm.signatureGuard = true;
  } else if (sig.kind === 'vital_pulse') {
    let healed = 0;
    for (const ally of engine.worms) {
      if (!ally.alive || ally.hp <= 0 || ally.teamId !== worm.teamId) continue;
      if (Math.hypot(ally.x - worm.x, ally.y - worm.y) > SIGNATURE_TUNING.vitalPulseRadius) continue;
      const before = ally.hp;
      ally.hp = Math.min(ally.maxHp, ally.hp + SIGNATURE_TUNING.vitalPulseHeal);
      ally.displayHp = Math.max(ally.displayHp ?? ally.hp, ally.hp);
      const hadStatus = ally.status.burnTurns > 0 || ally.status.poisonTurns > 0 || ally.status.paralyzeTurns > 0;
      ally.status.burnTurns = 0;
      ally.status.poisonTurns = 0;
      ally.status.paralyzeTurns = 0;
      const gained = Math.round(ally.hp - before);
      if (gained > 0 || hadStatus) {
        healed++;
        engine.emitFloatingText(ally.x, ally.y - 34, gained > 0 ? `💚 +${gained} HP` : '💚 ¡Purificado!', '#4ADE80', 1.1);
      }
    }
    engine.emitEvent({ type: 'heal_pulse', x: worm.x, y: worm.y, radius: SIGNATURE_TUNING.vitalPulseRadius });
    engine.pushLog(`${worm.name} usó ${sig.name}: ${healed} aliado${healed === 1 ? '' : 's'} curado${healed === 1 ? '' : 's'}.`);
  } else {
    worm.signatureArmed = true;
  }

  engine.emitFloatingText(worm.x, worm.y - 62, `${sig.emoji} ¡${sig.name.toUpperCase()}!`, sig.color, 1.25);
  if (sig.kind !== 'vital_pulse') engine.pushLog(`${worm.name} activó su movimiento firma: ${sig.name}.`);
  engine.emitEvent({ type: 'signature', x: worm.x, y: worm.y, wormId: worm.id, skinId: worm.skinId, text: sig.kind, color: sig.color });
  hudSys.emitHudSnapshot(engine);
  return true;
}

/** Turn start: armed moves only last the turn they were used in; the new active worm's guard ends. */
export function onTurnIntro(engine: GameEngine): void {
  for (const w of engine.worms) {
    if (w.signatureArmed) w.signatureArmed = false;
  }
  const active = engine.getActiveWorm();
  if (active?.signatureGuard) active.signatureGuard = false;
  engine.aiSignatureChecked = false;
}

/** Retreat start: Golpe y Fuga stretches it and refills the energy. */
export function onRetreatEnter(engine: GameEngine, worm: WormEntity | undefined): void {
  if (!worm || !isArmed(worm, 'hit_and_run')) return;
  engine.turnMachine.phaseTimer = Math.max(engine.turnMachine.phaseTimer, SIGNATURE_TUNING.hitAndRunRetreat);
  engine.turnMachine.turnTimer = engine.turnMachine.phaseTimer;
  worm.stamina = worm.maxStamina;
  engine.emitFloatingText(worm.x, worm.y - 46, `💨 ¡${SIGNATURE_TUNING.hitAndRunRetreat} s de fuga!`, '#FACC15', 1.05);
}

/**
 * CPU use, once per turn. Simple readable rules, gated by CPU level so the easy CPU never springs
 * its signature on a beginner and the hard one keeps it for the right moment.
 */
export function aiMaybeUseSignature(engine: GameEngine, controller: string): void {
  if (engine.aiSignatureChecked) return;
  engine.aiSignatureChecked = true;
  const worm = engine.getActiveWorm();
  if (!worm || !canUseSignature(engine, worm)) return;
  const level =
    controller === 'ai_novice' || controller === 'ai_lv1' ? 1
      : controller === 'ai_lv2' || controller === 'ai_trainer' ? 2
        : controller === 'ai_lv3' ? 3
          : 4;
  if (level <= 1) return;

  const enemies = engine.worms.filter((w) => w.alive && w.hp > 0 && w.teamId !== worm.teamId);
  const allies = engine.worms.filter((w) => w.alive && w.hp > 0 && w.teamId === worm.teamId);
  const nearest = enemies
    .map((e) => ({ e, d: Math.hypot(e.x - worm.x, e.y - worm.y) }))
    .sort((a, b) => a.d - b.d)[0];
  const lastStand = allies.length === 1;
  const hpRatio = worm.hp / Math.max(1, worm.maxHp);

  let want = false;
  switch (signatureKindOf(worm)) {
    case 'bulwark':
      want = hpRatio <= 0.55 || worm.y >= engine.waterLevel - 140 || (nearest !== undefined && nearest.d < 260);
      break;
    case 'vital_pulse': {
      let missing = 0;
      for (const a of allies) {
        if (Math.hypot(a.x - worm.x, a.y - worm.y) > SIGNATURE_TUNING.vitalPulseRadius) continue;
        missing += Math.min(SIGNATURE_TUNING.vitalPulseHeal, a.maxHp - a.hp);
        if (a.status.poisonTurns > 0 || a.status.burnTurns > 0) missing += 10;
      }
      want = missing >= 35;
      break;
    }
    case 'hawk_eye':
      want = Math.abs(engine.wind) >= 45 && nearest !== undefined && nearest.d >= 480;
      break;
    case 'fury':
      want = nearest !== undefined && nearest.d <= 260 && nearest.e.y >= engine.waterLevel - 220;
      break;
    case 'adapt':
      want = nearest !== undefined && getTypeEffectiveness(worm.type, nearest.e.type).multiplier >= 1.5;
      break;
    case 'hit_and_run':
      want = nearest !== undefined && nearest.d <= 380 && hpRatio <= 0.8;
      break;
  }
  // The weaker CPU only sometimes notices; everyone spends it on their last worm standing
  if (!want && !lastStand) return;
  if (level === 2 && !lastStand && !engine.aiRng.chance(0.45)) return;
  activateSignature(engine);
}
