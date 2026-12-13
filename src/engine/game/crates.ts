/**
 * GameEngine system — Supply crate drops, landing and pickup.
 *
 * Functions take the engine as their first argument and operate on its state; GameEngine keeps
 * the state and thin public delegators. See src/engine/GameEngine.ts.
 */
import { getBiomeById } from '../../data/biomes';
import { CRATE_REWARD_WEAPONS, getWeaponById } from '../../data/weapons';
import { CRATE_PICKUP_QUIPS } from '../../data/wormDialogues';
import { CrateManager } from '../CrateManager';
import { Physics } from '../Physics';
import { CrateEntity, CrateKind, TeamState, WORLD_WIDTH, WormEntity } from '../types';
import { MAX_ACTIVE_MINES, MAX_PICKUP_CRATES, STALE_CRATE_ROUNDS } from './engineConstants';
import type { GameEngine } from '../GameEngine';
import * as combatSys from './combat';
import * as envSys from './environment';
import * as hudSys from './hud';

// ==================== CRATES & MINES ====================
export function spawnRandomCrate(engine: GameEngine): void {
  // Expire stale uncollected crates older than STALE_CRATE_ROUNDS so map never locks up
  const curRound = engine.turnMachine.roundCount;
  for (const c of engine.crates) {
    if (c.alive && c.spawnedRound !== undefined && curRound - c.spawnedRound >= STALE_CRATE_ROUNDS) {
      c.alive = false;
    }
  }
  engine.crates = engine.crates.filter((c) => c.alive);

  const pickupCount = engine.crates.filter((c) => c.alive && c.kind !== 'mine').length;
  const mineCount = engine.crates.filter((c) => c.alive && c.kind === 'mine').length;

  let kind: CrateKind;
  if (pickupCount >= MAX_PICKUP_CRATES && mineCount >= MAX_ACTIVE_MINES) {
    const oldest = engine.crates.shift();
    if (oldest) oldest.alive = false;
    kind = CrateManager.pickDropKind(engine.rng, false);
  } else if (pickupCount >= MAX_PICKUP_CRATES) {
    kind = 'mine';
  } else if (mineCount >= MAX_ACTIVE_MINES) {
    kind = CrateManager.pickDropKind(engine.rng, false);
  } else {
    kind = CrateManager.pickDropKind(engine.rng, true);
  }

  // Find open drop column & height (works cleanly inside Cavern roofs too!)
  let chosenX: number | null = null;
  let chosenY = 48;
  for (let attempt = 0; attempt < 24; attempt++) {
    const tx = engine.rng.range(200, WORLD_WIDTH - 200);
    const dropY = engine.terrain.findOpenDropY(tx, engine.waterLevel - 40);
    if (dropY === null) continue;
    if (
      (kind === 'mine' || kind === 'trap') &&
      engine.worms.some((w) => w.alive && Math.abs(w.x - tx) < 55)
    ) {
      continue;
    }
    chosenX = tx;
    chosenY = dropY;
    break;
  }

  if (chosenX === null) {
    engine.pendingCrateSkip = true;
    return;
  }

  const rewardWeaponId =
    kind === 'ammo'
      ? engine.rng.pick(CRATE_REWARD_WEAPONS)
      : kind === 'rare_weapon'
        ? CrateManager.createDroppedCrate({
            id: 'tmp',
            rng: engine.rng,
            terrain: engine.terrain,
            waterLevel: engine.waterLevel,
            roundCount: curRound,
            kind: 'rare_weapon',
          })?.rewardWeaponId
        : undefined;

  const crate: CrateEntity = {
    id: engine.nextId('crate'),
    kind,
    x: chosenX,
    y: chosenY,
    vy: 155,
    grounded: false,
    parachute: true,
    rewardWeaponId,
    mineArmed: false,
    mineTriggered: false,
    mineFuse: 1.2,
    spawnedRound: curRound,
    alive: true,
    bobPhase: 0,
  };

  engine.crates.push(crate);
  engine.activeCrateDropId = crate.id;
  engine.camera.follow(crate.x, crate.y, true);

  const crateMeta: Record<CrateKind, { label: string; color: string }> = {
    medkit: { label: '¡Cae un Botiquín!', color: '#22C55E' },
    ammo: { label: '¡Cae una Caja de Arsenal!', color: '#F59E0B' },
    berry: { label: '¡Cae una Caja de Bayas!', color: '#EC4899' },
    mine: { label: '¡Cuidado: Mina Pokéball!', color: '#EF4444' },
    rare_weapon: { label: '🌟 ¡Cae una Caja de Arma Rara!', color: '#E879F9' },
    trap: { label: '¡Cae una Caja Misteriosa!', color: '#F59E0B' },
    weather: { label: '🌦️ ¡Cae una Caja de Clima!', color: '#38BDF8' },
    held_item: { label: '🎒 ¡Cae una Caja de Objeto!', color: '#14B8A6' },
  };
  engine.bannerText = crateMeta[kind].label;
  engine.bannerColor = crateMeta[kind].color;
  engine.emitEvent({ type: 'crate_drop', x: crate.x, y: crate.y });
}

export function updateCrates(engine: GameEngine, dt: number): void {
  const biome = getBiomeById(engine.config.biome);

  for (const crate of engine.crates) {
    if (!crate.alive) continue;

    const step = Physics.stepCrate(
      crate,
      dt,
      engine.wind,
      engine.waterLevel,
      engine.terrain,
    );

    if (step.drowned) {
      engine.emitEvent({
        type: 'splash',
        x: crate.x,
        y: engine.waterLevel,
        isLava: biome.isLavaLike,
      });
      if (crate.id === engine.activeCrateDropId) {
        engine.activeCrateDropId = null;
        engine.turnMachine.notifyCrateSettled();
      }
      continue;
    }

    if (step.landed) {
      engine.emitEvent({ type: 'crate_land', x: crate.x, y: crate.y, crateKind: crate.kind });
      markRiskyCrate(engine, crate);
    }
    if (step.landed && crate.id === engine.activeCrateDropId) {
      engine.activeCrateDropId = null;
      // If a mine landed right next to a worm, trigger immediately inside CRATE_DROP so it won't hijack next turn
      if (crate.kind === 'mine') {
        const nearWorm = engine.worms.some(
          (w) => w.alive && w.hp > 0 && Math.hypot(w.x - crate.x, w.y - crate.y) < 34,
        );
        if (nearWorm) {
          crate.mineTriggered = true;
          crate.mineFuse = 1.2;
          engine.emitEvent({ type: 'mine_beep', x: crate.x, y: crate.y });
          engine.emitFloatingText(crate.x, crate.y - 22, '¡BIP BIP!', '#EF4444', 1.0);
        }
      }
      engine.turnMachine.notifyCrateSettled();
    }

    if (crate.kind === 'mine') {
      if (crate.mineArmed && !crate.mineTriggered) {
        for (const worm of engine.worms) {
          if (!worm.alive || worm.hp <= 0) continue;
          if (Math.hypot(worm.x - crate.x, worm.y - crate.y) < 34) {
            crate.mineTriggered = true;
            crate.mineFuse = 1.2;
            engine.emitEvent({ type: 'mine_beep', x: crate.x, y: crate.y });
            engine.emitFloatingText(crate.x, crate.y - 22, '¡BIP BIP!', '#EF4444', 1.0);
            break;
          }
        }
      }
      if (crate.mineTriggered) {
        crate.mineFuse = (crate.mineFuse ?? 1.2) - dt;
        if (crate.mineFuse <= 0) {
          crate.alive = false;
          // Mines use neutral_mine type (no Fire resistance / no Flamethrower side-effects!)
          combatSys.triggerExplosion(engine, {
            cx: crate.x,
            cy: crate.y,
            blastRadius: 48,
            baseDamage: 36,
            weaponKnockback: 1.35,
            attackType: 'neutral_mine',
            weaponId: 'mine',
            destroysTerrain: true,
          });
        }
      }
      continue;
    }

    // Medkit & Ammo pickup ONLY for alive worms with HP > 0 (never resurrect 0 HP worms!)
    for (const worm of engine.worms) {
      if (!worm.alive || worm.hp <= 0) continue;
      if (engine.story?.isBenched(worm.id)) continue;
      if (engine.story && !engine.story.canPickCrate(crate, worm)) continue;
      if (Math.hypot(worm.x - crate.x, worm.y - crate.y) < 26) {
        crate.alive = false;
        const team = engine.teams.find((t) => t.id === worm.teamId);
        if (crate.kind === 'medkit') {
          const heal = Math.min(35, worm.maxHp - worm.hp);
          worm.hp = Math.min(worm.maxHp, worm.hp + 35);
          const hadStatus =
            worm.status.burnTurns > 0 ||
            worm.status.poisonTurns > 0 ||
            worm.status.paralyzeTurns > 0;
          worm.status.burnTurns = 0;
          worm.status.poisonTurns = 0;
          worm.status.paralyzeTurns = 0;
          if (hadStatus) {
            engine.emitEvent({ type: 'status_cure', x: worm.x, y: worm.y, wormId: worm.id });
          }
          const text =
            heal > 0
              ? `+${heal} HP${hadStatus ? ' y Curado' : ''}`
              : hadStatus
                ? '¡Estados curados!'
                : '¡Salud al máximo!';
          engine.emitFloatingText(worm.x, worm.y - 32, text, '#4ADE80', 1.1);
          engine.pushLog(`${worm.name} recogió un Botiquín (${text}).`);
          if (!engine.config.demoMode && engine.dialogueRng.chance(0.7)) {
            engine.spawnSpeechBubble(worm, engine.dialogueRng.pick(CRATE_PICKUP_QUIPS.medkit), 2.0, '#4ADE80');
          }
        } else if (crate.kind === 'berry') {
          const heal = Math.min(20, worm.maxHp - worm.hp);
          worm.hp = Math.min(worm.maxHp, worm.hp + 20);
          const berryHadStatus =
            worm.status.burnTurns > 0 ||
            worm.status.poisonTurns > 0 ||
            worm.status.paralyzeTurns > 0;
          worm.status.burnTurns = 0;
          worm.status.poisonTurns = 0;
          worm.status.paralyzeTurns = 0;
          if (berryHadStatus) {
            engine.emitEvent({ type: 'status_cure', x: worm.x, y: worm.y, wormId: worm.id });
          }
          engine.emitFloatingText(
            worm.x,
            worm.y - 32,
            `🍓 +${heal} HP · Estados curados`,
            '#EC4899',
            1.15,
          );
          engine.pushLog(`${worm.name} devoró una Caja de Bayas (+${heal} HP y estados curados)!`);
          if (!engine.config.demoMode && engine.dialogueRng.chance(0.7)) {
            engine.spawnSpeechBubble(worm, engine.dialogueRng.pick(CRATE_PICKUP_QUIPS.berry), 2.0, '#EC4899');
          }
        } else if (crate.kind === 'ammo' && team && crate.rewardWeaponId) {
          const wDef = getWeaponById(crate.rewardWeaponId);
          if (team.ammo[wDef.id] !== Infinity) {
            team.ammo[wDef.id] = (team.ammo[wDef.id] ?? 0) + 1;
          }
          engine.emitFloatingText(worm.x, worm.y - 32, `+1 ${wDef.name}`, '#FACC15', 1.1);
          engine.pushLog(`${worm.name} encontró +1 ${wDef.name}!`);
          if (!engine.config.demoMode && engine.dialogueRng.chance(0.7)) {
            engine.spawnSpeechBubble(worm, engine.dialogueRng.pick(CRATE_PICKUP_QUIPS.ammo), 2.0, '#FACC15');
          }
        } else if (team) {
          CrateManager.resolvePickup(crate, worm, team, engine.rng, {
            emitFloatingText: (x, y, txt, col, sc) => engine.emitFloatingText(x, y, txt, col, sc),
            pushLog: (msg) => engine.pushLog(msg),
            triggerTrapBlast: (bx, by) => {
              combatSys.triggerExplosion(engine, {
                cx: bx,
                cy: by,
                blastRadius: 42,
                baseDamage: 26,
                weaponKnockback: 1.25,
                attackType: 'neutral_mine',
                weaponId: 'mine',
                destroysTerrain: true,
              });
            },
            triggerWeatherShift: (nextWeather) => {
              envSys.applyWeatherChange(engine, nextWeather, 4);
            },
          });
        }
        if (crate.risky && team) applyRiskyCrateBonus(engine, crate, worm, team);
        engine.story?.onCratePicked(crate, worm);
        engine.emitEvent({ type: 'crate_pickup', x: crate.x, y: crate.y, crateKind: crate.kind });
        if (crate.id === engine.activeCrateDropId) {
          engine.activeCrateDropId = null;
          engine.turnMachine.notifyCrateSettled();
        }
        hudSys.emitHudSnapshot(engine);
        break;
      }
    }
  }

  engine.crates = engine.crates.filter((c) => c.alive);
}

// ==================== RISK VS REWARD CRATES ====================
/** Distance above the fluid surface / from the map border that counts as a dangerous landing spot. */
export const RISKY_CRATE_WATER_MARGIN = 70;
export const RISKY_CRATE_EDGE_MARGIN = 260;

export function isRiskyCrateSpot(engine: GameEngine, x: number, y: number): boolean {
  return (
    y >= engine.waterLevel - RISKY_CRATE_WATER_MARGIN ||
    x < RISKY_CRATE_EDGE_MARGIN ||
    x > WORLD_WIDTH - RISKY_CRATE_EDGE_MARGIN
  );
}

/**
 * Deterministic (no RNG draw, so replays and online lockstep stay in sync): a crate that lands in a
 * dangerous spot is flagged as risky. Mines and trap crates never are, so the flag never leaks
 * whether a mystery crate is a trap.
 */
export function markRiskyCrate(engine: GameEngine, crate: CrateEntity): void {
  if (crate.risky || crate.kind === 'mine' || crate.kind === 'trap') return;
  if (!isRiskyCrateSpot(engine, crate.x, crate.y)) return;
  crate.risky = true;
  engine.emitFloatingText(crate.x, crate.y - 30, '⚠️ CAJA ARRIESGADA · Botín extra', '#FBBF24', 1.05);
}

export function applyRiskyCrateBonus(
  engine: GameEngine,
  crate: CrateEntity,
  worm: WormEntity,
  team: TeamState,
): void {
  let bonusText = '';
  if (crate.kind === 'medkit' || crate.kind === 'berry') {
    const before = worm.hp;
    worm.hp = Math.min(worm.maxHp, worm.hp + 15);
    if (worm.hp > before) bonusText = `+${worm.hp - before} HP extra`;
  } else if ((crate.kind === 'ammo' || crate.kind === 'rare_weapon') && crate.rewardWeaponId) {
    const wId = crate.rewardWeaponId;
    if (team.ammo[wId] !== Infinity) {
      team.ammo[wId] = (team.ammo[wId] ?? 0) + 1;
      bonusText = `+1 ${getWeaponById(wId).name} extra`;
    }
  } else if (crate.kind === 'held_item' || crate.kind === 'weather') {
    worm.stamina = worm.maxStamina;
    bonusText = 'Estamina al máximo';
  }
  if (bonusText) {
    engine.emitFloatingText(worm.x, worm.y - 58, `💰 ${bonusText}`, '#FBBF24', 1.05);
    engine.pushLog(`💰 ${worm.name} se la jugó por una caja arriesgada: ${bonusText}.`);
  }
  if (engine.config.demoMode) return;
  const award = engine.skillshots.recordRiskyLoot();
  if (award) {
    engine.emitFloatingText(worm.x, worm.y - 84, award.labelEs, award.color, 1.15);
    engine.emitEvent({ type: 'skillshot', x: worm.x, y: worm.y, text: award.labelEs, color: award.color, value: award.xpBonus });
  }
}
