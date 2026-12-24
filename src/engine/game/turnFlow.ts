/**
 * GameEngine system — Turn lifecycle: phase transitions, pending KO sequencing, team/worm rotation and weapon validity.
 *
 * Functions take the engine as their first argument and operate on its state; GameEngine keeps
 * the state and thin public delegators. See src/engine/GameEngine.ts.
 */
import { getHeldItemById } from '../../data/heldItems';
import { getSkinById } from '../../data/pokemonSkins';
import { getSchemeById } from '../../data/schemes';
import { getWeaponById, WEAPONS } from '../../data/weapons';
import { BIOME_WEATHER_POOL, getWeatherById } from '../../data/weather';
import {
  FIRE_REACTION_QUIPS,
  LAST_WORDS_QUIPS,
  LOW_HP_TURN_QUIPS,
  MISS_RETORT_REPLIES,
  MISSED_SHOT_QUIPS,
  pickBanterConversation,
  pickRivalryQuip,
  SPECIES_TURN_QUIPS,
  STATUS_AILMENT_QUIPS,
  SUDDEN_DEATH_QUIPS,
  VICTORY_TAUNT_QUIPS,
} from '../../data/wormDialogues';
import { CombatResolver } from '../CombatResolver';
import { SuddenDeathManager } from '../SuddenDeathManager';
import { TeamState, TurnPhase, WORM_HALF_H, WormEntity } from '../types';
import { WeaponExecutor } from '../WeaponExecutor';
import { TURN_START_DIALOGUE_DELAY } from './engineConstants';
import type { GameEngine } from '../GameEngine';
import * as envSys from './environment';
import * as crateSys from './crates';
import * as combatSys from './combat';
import * as wormSys from './wormSystem';
import * as hudSys from './hud';
import * as sigSys from './signatures';

// ==================== TURN PHASE LIFECYCLE ====================
export function handlePhaseEnter(engine: GameEngine, phase: TurnPhase, prevPhase: TurnPhase): void {
  const activeTeam = engine.getActiveTeam();
  const activeWorm = engine.getActiveWorm();

  if (phase === 'VICTORY_CHECK') {
    flushPendingZeroHpKOs(engine);
  } else if (phase === 'TURN_INTRO') {
    // Critical: always clear any held input on turn transition so the next worm never walks stuck!
    engine.resetInputs(true);
    flushPendingZeroHpKOs(engine);
    if (prevPhase === 'VICTORY_CHECK') {
      rotateToNextAliveTeamAndWorm(engine);
    }
    engine.ai.reset();
    engine.lastShotWeaponNoRetreat = false;
    engine.usingKeyboardTarget = false;
    engine.turnActionFired = false;
    engine.turnDamageDealt = 0;

    // Increment team turn counter & compute fair round count
    engine.skillshots.onTurnStart(engine.getActiveTeam()?.controller === 'human');
    engine.stats.recordTurnHpSnapshot(engine.turnMachine.turnCount, engine.teams, engine.worms);
    const team = engine.getActiveTeam();
    if (team) {
      team.turnsTaken += 1;
      const aliveTeams = engine.teams.filter((t) =>
        engine.worms.some((w) => w.teamId === t.id && w.alive && w.hp > 0),
      );
      if (aliveTeams.length > 0) {
        const minTurns = Math.min(...aliveTeams.map((t) => t.turnsTaken));
        engine.turnMachine.setRoundCount(Math.max(1, minTurns));
      }
    }

    const disableRng = Boolean(engine.config.disableRng || getSchemeById(engine.config.scheme).disableRng);
    engine.wind = engine.config.tutorial ? 0 : Math.round(engine.rng.range(-100, 100));

    // Advance weather forecast & surface zones (fire spread, bush sprout, hail freeze)
    if (!disableRng && engine.config.weatherEnabled !== false && engine.turnMachine.turnCount > 1) {
      engine.weatherTurnsLeft -= 1;
      if (engine.weatherTurnsLeft <= 0) {
        const pool = BIOME_WEATHER_POOL[engine.config.biome] ?? ['clear'];
        const next = engine.nextWeather;
        engine.nextWeather = engine.rng.pick(pool);
        envSys.applyWeatherChange(engine, next, 3);
      }
    }
    const zoneAdv = engine.surfaceZones.advanceTurn({
      weather: engine.weather,
      terrain: engine.terrain,
      waterLevel: engine.waterLevel,
    });
    if (zoneAdv.propagatedFireX !== undefined && zoneAdv.propagatedFireY !== undefined && !engine.config.demoMode) {
      const nearbyGrass = engine.worms.find(
        (w) =>
          w.alive &&
          w.type === 'grass' &&
          Math.hypot(w.x - zoneAdv.propagatedFireX!, w.y - zoneAdv.propagatedFireY!) < 150,
      );
      if (nearbyGrass) {
        engine.spawnSpeechBubble(nearbyGrass, engine.dialogueRng.pick(FIRE_REACTION_QUIPS), 2.0);
      }
    }

    // Chess clock increment at start of team's turn
    if (team && engine.config.chessClockEnabled && team.chessClockRemaining !== undefined) {
      if (team.turnsTaken > 1) {
        team.chessClockRemaining += engine.config.chessClockIncrement ?? 8;
      }
    }

    // Periodic Biome Events (every 3 rounds starting at round 3; disabled in No-RNG competitive mode)
    const curRound = engine.turnMachine.roundCount;
    if (!disableRng && !engine.config.tutorial && !engine.config.story && curRound >= 3 && curRound - engine.lastBiomeEventRound >= 3) {
      engine.lastBiomeEventRound = curRound;
      envSys.triggerBiomeEvent(engine);
    }

    const worm = engine.getActiveWorm();
    // Guard against 0-HP worm starting a turn (properly finalize KO/tombstone & switch to living teammate!)
    if (!worm || !worm.alive || worm.hp <= 0) {
      flushPendingZeroHpKOs(engine);
      selectNextWormForActiveTeam(engine);
    }
    const verifiedWorm = engine.getActiveWorm();
    if (team && verifiedWorm && verifiedWorm.alive && verifiedWorm.hp > 0) {
      const worm = verifiedWorm;
      const activeSkin = getSkinById(worm.skinId);
      // Refill movement stamina every turn (normalized in Ranked so species don't differ)
      worm.stamina = worm.maxStamina || (worm.normalized ? 100 : activeSkin.maxStamina);
      // Restore this worm's remembered last weapon if still unlocked and has ammo!
      if (worm.lastWeaponId) {
        const prevDef = getWeaponById(worm.lastWeaponId);
        const schemeDef = getSchemeById(engine.config.scheme);
        const unlocked =
          schemeDef.unlockAllTurn1 || prevDef.unlockTurn <= Math.max(1, team.turnsTaken);
        if (unlocked && WeaponExecutor.hasAmmo(team, worm.lastWeaponId)) {
          team.selectedWeapon = worm.lastWeaponId;
        }
      }
      ensureValidSelectedWeapon(engine, team);
      const ownerSuffix =
        worm.ownerName && worm.ownerName !== worm.name
          ? ` · ${worm.ownerName}`
          : worm.botControlled
            ? ' · CPU'
            : '';
      engine.bannerText = `Turno de ${worm.name}${ownerSuffix} (${team.name})`;
      engine.bannerColor = team.color;
      engine.camera.follow(worm.x, worm.y, true);
      engine.targetCursorX = worm.x + worm.facing * 90;
      engine.targetCursorY = Math.max(120, worm.y - 40);
      engine.emitEvent({
        type: 'turn_start',
        x: worm.x,
        y: worm.y,
        wormId: worm.id,
        teamId: team.id,
        skinId: worm.skinId,
        isEnemyTurn: team.controller !== 'human' || Boolean(worm.botControlled),
      });

      // Turn-start dialogue: status rage, low-HP desperation, 2-worm banter, type rivalries, or species quips!
      engine.stats.onNewTurn();
      if (!engine.config.demoMode && engine.dialogueRng.chance(0.86)) {
        const ailment: 'burn' | 'poison' | 'paralyze' | null =
          worm.status.burnTurns > 0
            ? 'burn'
            : worm.status.poisonTurns > 0
              ? 'poison'
              : worm.status.paralyzeTurns > 0
                ? 'paralyze'
                : null;

        if (ailment && engine.dialogueRng.chance(0.58)) {
          const ailmentColor =
            ailment === 'burn' ? '#FB923C' : ailment === 'poison' ? '#C084FC' : '#FACC15';
          engine.scheduleSpeechReply(
            worm.id,
            engine.dialogueRng.pick(STATUS_AILMENT_QUIPS[ailment]),
            TURN_START_DIALOGUE_DELAY,
            2.4,
            ailmentColor,
          );
        } else if (worm.hp > 0 && worm.hp <= 30 && engine.dialogueRng.chance(0.45)) {
          engine.scheduleSpeechReply(
            worm.id,
            engine.dialogueRng.pick(LOW_HP_TURN_QUIPS),
            TURN_START_DIALOGUE_DELAY,
            2.4,
            '#F87171',
          );
        } else {
          const nearestEnemy = engine.worms
            .filter((w) => w.alive && w.hp > 0 && w.teamId !== worm.teamId)
            .sort((a, b) => Math.hypot(a.x - worm.x, a.y - worm.y) - Math.hypot(b.x - worm.x, b.y - worm.y))[0];
          const nearestAlly = engine.worms
            .filter((w) => w.alive && w.hp > 0 && w.teamId === worm.teamId && w.id !== worm.id)
            .sort((a, b) => Math.hypot(a.x - worm.x, a.y - worm.y) - Math.hypot(b.x - worm.x, b.y - worm.y))[0];

          const useConversation = (nearestEnemy || nearestAlly) && engine.dialogueRng.chance(0.46);
          if (useConversation) {
            const talkToAlly = Boolean(nearestAlly && (!nearestEnemy || engine.dialogueRng.chance(0.24)));
            const partner = talkToAlly ? nearestAlly : nearestEnemy;
            const exchange = pickBanterConversation(
              worm.skinId,
              worm.type,
              partner.skinId,
              partner.type,
              talkToAlly,
              () => engine.dialogueRng.next(),
            );
            // Start talking once the turn-intro banner has cleared so bubbles never overlap it
            engine.scheduleSpeechReply(worm.id, exchange.lineA, TURN_START_DIALOGUE_DELAY, 2.5);
            engine.scheduleSpeechReply(partner.id, exchange.lineB, TURN_START_DIALOGUE_DELAY + 1.45, 2.5);
          } else {
            const rivalLine =
              nearestEnemy && engine.dialogueRng.chance(0.36)
                ? pickRivalryQuip(worm.type, nearestEnemy.type, () => engine.dialogueRng.next())
                : null;
            if (rivalLine) {
              engine.scheduleSpeechReply(worm.id, rivalLine, TURN_START_DIALOGUE_DELAY, 2.4);
            } else {
              const quips = SPECIES_TURN_QUIPS[worm.skinId] ?? SPECIES_TURN_QUIPS.charizorm;
              const prevLine = engine.lastQuipBySkin.get(worm.skinId);
              let picked = engine.dialogueRng.pick(quips);
              if (picked === prevLine && quips.length > 1) {
                picked = quips[(quips.indexOf(picked) + 1) % quips.length];
              }
              engine.lastQuipBySkin.set(worm.skinId, picked);
              engine.scheduleSpeechReply(worm.id, picked, TURN_START_DIALOGUE_DELAY, 2.4);
            }
          }
        }
      }

      // Generalized Species Sustain Passives (Venuworm, Celeworm, Gardeworm, Sylveworm, Togeworm, Torterworm, Jigglyworm)
      if (!worm.normalized && activeSkin.turnHealAmount && activeSkin.turnHealAmount > 0 && worm.hp < worm.maxHp) {
        const groundOk =
          !activeSkin.turnHealNeedsIntactGround ||
          (worm.grounded &&
            engine.terrain.hasGroundSupport(worm.x, worm.y + WORM_HALF_H + 2, 6));
        if (groundOk) {
          const heal = Math.min(activeSkin.turnHealAmount, worm.maxHp - worm.hp);
          worm.hp += heal;
          engine.emitFloatingText(
            worm.x,
            worm.y - 32,
            `+${heal} HP ${activeSkin.passiveName}`,
            '#4ADE80',
            1.0,
          );
          engine.pushLog(`${worm.name} recuperó +${heal} HP con ${activeSkin.passiveName}.`);
        }
      }

      // Held Item — Restos (Leftovers): +5 HP every turn
      const item = getHeldItemById(worm.heldItem);
      if (item.turnHeal > 0 && !worm.heldItemUsed && worm.hp < worm.maxHp) {
        const heal = Math.min(item.turnHeal, worm.maxHp - worm.hp);
        worm.hp += heal;
        engine.emitFloatingText(worm.x, worm.y - 46, `+${heal} HP Restos`, '#4ADE80', 0.9);
      }

      // Sunny Day heals Grass worms +3 HP
      if (engine.weather === 'sun' && worm.type === 'grass' && worm.hp < worm.maxHp) {
        const heal = Math.min(3, worm.maxHp - worm.hp);
        worm.hp += heal;
        engine.emitFloatingText(worm.x, worm.y - 58, `+${heal} HP Sol`, '#FACC15', 0.85);
      }

    }
    // Signature moves: armed ones last one turn; the new active worm's Baluarte ends
    sigSys.onTurnIntro(engine);
    // Story: new rounds, Gloomworm's twists and the locked/wild wind (after the turn banner)
    engine.story?.onTurnIntro();
  } else if (phase === 'PLAYER_CONTROL') {
    engine.bannerText = null;
    engine.story?.onPlayerControl();
    const curW = engine.getActiveWorm();
    if (!curW || !curW.alive || curW.hp <= 0) {
      // Select a living teammate BEFORE finalizing the 0-HP KO so its tombstone detonation
      // never triggers onActiveWormDamaged() and cancels the team's turn!
      selectNextWormForActiveTeam(engine);
      if (engine.activeWormId === curW?.id) {
        engine.activeWormId = '';
        engine.activeWormCache = undefined;
      }
      flushPendingZeroHpKOs(engine);
      let replacement = engine.getActiveWorm();
      if (!replacement || !replacement.alive || replacement.hp <= 0) {
        selectNextWormForActiveTeam(engine);
        replacement = engine.getActiveWorm();
      }
      const team = engine.getActiveTeam();
      if (team && replacement && replacement.alive && replacement.hp > 0) {
        replacement.stamina =
          replacement.maxStamina ||
          (replacement.normalized ? 100 : getSkinById(replacement.skinId).maxStamina);
        ensureValidSelectedWeapon(engine, team);
        engine.camera.follow(replacement.x, replacement.y, true);
        engine.targetCursorX = replacement.x + replacement.facing * 90;
        engine.targetCursorY = Math.max(120, replacement.y - 40);
      } else {
        engine.turnMachine.transitionTo('SETTLING', 0.2);
        return;
      }
    }
  } else if (phase === 'RETREAT') {
    engine.bannerText = '¡RETIRADA!';
    engine.bannerColor = '#F59E0B';
    sigSys.onRetreatEnter(engine, activeWorm);
    if (activeWorm && activeWorm.alive && activeWorm.hp > 0) {
      engine.camera.follow(activeWorm.x, activeWorm.y, true);
    }
    maybeTriggerMissTaunt(engine, activeWorm);
  } else if (phase === 'SETTLING') {
    engine.resetInputs(true);
    engine.bannerText = null;
    if (activeWorm) {
      activeWorm.isCharging = false;
      activeWorm.chargeRatio = 0;
      activeWorm.rope.active = false;
      activeWorm.dig.active = false;
    }
    maybeTriggerMissTaunt(engine, activeWorm);
  } else if (phase === 'DAMAGE_RESOLUTION') {
    // Clear paralysis only if it wasn't just applied this very turn
    if (
      activeWorm &&
      activeWorm.status.paralyzeTurns > 0 &&
      activeWorm.status.paralyzeAppliedTurn !== engine.turnMachine.turnCount
    ) {
      activeWorm.status.paralyzeTurns = Math.max(
        0,
        activeWorm.status.paralyzeTurns - 1,
      );
    }

    // Tick Burn / Poison ONLY on the team that just finished its turn (fair with 3-4 teams!)
    const ticks = CombatResolver.resolveStatusTicks(engine.worms, activeTeam?.id);
    for (const tick of ticks) {
      const w = engine.worms.find((x) => x.id === tick.wormId);
      if (!w) continue;
      if (tick.ownerTeamId) {
        engine.stats.recordDamage(tick.ownerTeamId, undefined, w.teamId, tick.damage, false);
        // The burn's owner may not be the last worm that hit it: never credit that other worm
        if (w.lastDamagedByTeamId !== tick.ownerTeamId) w.lastDamagedByWormId = undefined;
        w.lastDamagedByTeamId = tick.ownerTeamId;
        w.lastDamagedAt = engine.elapsedTime;
      }
      const label =
        tick.status === 'burn'
          ? `-${tick.damage} Quemadura`
          : `-${tick.damage} Veneno`;
      const color = tick.status === 'burn' ? '#FB923C' : '#C084FC';
      engine.emitFloatingText(w.x, w.y - 26, label, color, 1.0);
      engine.emitEvent({
        type: 'status_tick',
        statusKind: tick.status,
        x: w.x,
        y: w.y,
        wormId: w.id,
      });
    }

    // Sandstorm chip damage (-4 HP to non-Rock worms of the team that just acted)
    const wDef = getWeatherById(engine.weather);
    if (wDef.chipDamagePerTurn > 0 && activeTeam) {
      for (const w of engine.worms) {
        if (!w.alive || w.hp <= 0 || w.teamId !== activeTeam.id) continue;
        if (wDef.chipImmuneType && w.type === wDef.chipImmuneType) continue;
        w.hp = Math.max(0, w.hp - wDef.chipDamagePerTurn);
        w.compensatedReady = false;
        combatSys.dropStaleKoCredit(engine, w);
        engine.emitFloatingText(
          w.x,
          w.y - 32,
          `-${wDef.chipDamagePerTurn} Arena`,
          '#D97706',
          0.9,
        );
      }
    }

    // Surface zone hazards on worms of the acting team (Fire / Steam / Toxic puddles)
    if (activeTeam) {
      for (const w of engine.worms) {
        if (!w.alive || w.hp <= 0 || w.teamId !== activeTeam.id) continue;
        const zones = engine.surfaceZones.getZonesAt(w.x, w.y, 8);
        for (const z of zones) {
          if (z.kind === 'fire' && CombatResolver.canApplyStatus(w, 'burn')) {
            w.hp = Math.max(0, w.hp - 6);
            combatSys.creditZoneDamage(engine, w, z.ownerTeamId, 6);
            CombatResolver.applyStatus(w, 'burn', z.ownerTeamId, engine.turnMachine.turnCount);
            engine.emitFloatingText(w.x, w.y - 28, '-6 Fuego', '#F97316', 0.95);
          } else if (z.kind === 'steam') {
            w.hp = Math.max(0, w.hp - 5);
            combatSys.creditZoneDamage(engine, w, z.ownerTeamId, 5);
            engine.emitFloatingText(w.x, w.y - 28, '-5 Vapor', '#E2E8F0', 0.9);
          } else if (z.kind === 'toxic' && w.status.poisonTurns <= 0) {
            if (CombatResolver.applyStatus(w, 'poison', z.ownerTeamId, engine.turnMachine.turnCount)) {
              engine.emitFloatingText(w.x, w.y - 28, '¡Tóxico!', '#C084FC', 0.9);
            }
          }
        }
      }
    }

    // Story: the end of a round blows up marked spots, collapses floors, the forge…
    engine.story?.onTurnEnd();

    // Kick off sequential dramatic 1-by-1 KOs for any 0 HP worms!
    engine.enforceTutorialHpFloor();
    startNextPendingKO(engine);
  } else if (phase === 'CRATE_DROP') {
    engine.lastCrateDropRound = engine.turnMachine.roundCount;
    crateSys.spawnRandomCrate(engine);
  } else if (phase === 'SUDDEN_DEATH_UPDATE') {
    const sdLabel = SuddenDeathManager.getVariantLabel(engine.suddenDeathVariant, 'es');
    if (!engine.suddenDeathAnnounced) {
      engine.suddenDeathAnnounced = true;
      engine.bannerText =
        engine.config.suddenDeathTurn > 0
          ? `¡MUERTE SÚBITA! ${sdLabel.toUpperCase()}`
          : `¡LÍMITE DE RONDAS! ${sdLabel.toUpperCase()}`;
      engine.bannerColor = '#EF4444';
      engine.pushLog(`¡MUERTE SÚBITA (${sdLabel})! Los supervivientes pierden energía cada ronda.`);
      engine.emitEvent({ type: 'sudden_death', text: engine.suddenDeathVariant });
      if (!engine.config.demoMode) {
        const alive = engine.worms.filter((w) => w.alive && w.hp > 0);
        if (alive.length > 0) {
          const speaker = engine.dialogueRng.pick(alive);
          engine.spawnSpeechBubble(speaker, engine.dialogueRng.pick(SUDDEN_DEATH_QUIPS), 2.5, '#EF4444');
        }
      }
    }
    // Advance variant effects & HP attrition ONCE per full round (fair for 2, 3, and 4 teams!)
    const curRound = engine.turnMachine.roundCount;
    if (curRound > engine.lastSuddenDeathRound) {
      engine.lastSuddenDeathRound = curRound;
      const sdStep = SuddenDeathManager.stepRound(
        engine.suddenDeathVariant,
        engine.rng,
        engine.terrain,
        engine.waterLevel,
      );
      engine.waterLevel = Math.max(60, engine.waterLevel - sdStep.waterRisePx);
      engine.bannerText = sdStep.bannerText;
      engine.bannerColor = '#EF4444';
      if (sdStep.forcedWeather) {
        envSys.applyWeatherChange(engine, sdStep.forcedWeather, 3, sdStep.bannerText);
      }
      if (sdStep.windBoost !== undefined) {
        engine.wind = Math.max(-100, Math.min(100, Math.round(sdStep.windBoost)));
      }
      if (sdStep.crumbleBlasts.length > 0) {
        const hpBefore = new Map(engine.worms.map((w) => [w.id, w.hp]));
        for (const b of sdStep.crumbleBlasts) {
          combatSys.triggerExplosion(engine, {
            cx: b.x,
            cy: b.y,
            blastRadius: b.radius,
            baseDamage: 16,
            weaponKnockback: 0.9,
            attackType: 'neutral_mine',
            weaponId: 'mine',
            destroysTerrain: true,
          });
        }
        // Environmental tremors: a worm they hurt must not credit its KO to whoever shot it earlier
        for (const w of engine.worms) {
          if ((hpBefore.get(w.id) ?? w.hp) > w.hp) {
            w.lastDamagedByTeamId = undefined;
            w.lastDamagedByWormId = undefined;
            w.dyingKillerTeamId = undefined;
          }
        }
      }
      engine.camera.triggerShake(7, 0.45);
      for (const w of engine.worms) {
        if (!w.alive) continue;
        if (w.hp > 1) {
          const loss = Math.min(10, w.hp - 1);
          w.hp -= loss;
          w.compensatedReady = false;
        }
        if (w.y >= engine.waterLevel + 4) {
          wormSys.drownWorm(engine, w, true);
        }
      }
    }
  } else if (phase === 'MATCH_OVER') {
    engine.resetInputs(true);
    engine.stats.recordTurnHpSnapshot(engine.turnMachine.turnCount, engine.teams, engine.worms);
    engine.matchSummary = {
      ...engine.stats.buildSummary(
        engine.teams,
        engine.worms,
        engine.turnMachine.turnCount,
      ),
      combosTriggered: engine.combosTriggered,
      skillshotBonusXp: engine.skillshots.totalBonusXp,
      isDailyChallenge: engine.config.isDailyChallenge,
      dailyDateKey: engine.config.dailyDateKey,
      story: engine.story?.buildResult(),
    };
    const winners: WormEntity[] = [];
    for (const w of engine.worms) {
      if (w.alive && w.hp > 0) {
        w.animState = 'victory';
        winners.push(w);
      }
    }
    if (!engine.config.demoMode && winners.length > 0 && !engine.matchSummary.isDraw) {
      const champ = engine.dialogueRng.pick(winners);
      engine.spawnSpeechBubble(
        champ,
        engine.dialogueRng.pick(VICTORY_TAUNT_QUIPS),
        4.0,
        engine.matchSummary.winnerColor ?? '#FACC15',
      );
    }
    const storyResult = engine.matchSummary.story;
    if (storyResult) {
      const won = storyResult.outcome === 'victory';
      engine.bannerText = won ? '¡NIVEL SUPERADO!' : 'DERROTA';
      engine.bannerColor = won ? '#FACC15' : '#F43F5E';
      if (won) engine.emitEvent({ type: 'victory' });
    } else {
      engine.bannerText = engine.matchSummary.isDraw
        ? '¡EMPATE EXPLOSIVO!'
        : `¡VICTORIA DE ${engine.matchSummary.winnerTeamName?.toUpperCase()}!`;
      engine.bannerColor = engine.matchSummary.winnerColor ?? '#FACC15';
      engine.emitEvent({ type: 'victory' });
    }
  }

  hudSys.emitHudSnapshot(engine, true);
}

export function maybeTriggerMissTaunt(
  engine: GameEngine,
  activeWorm: WormEntity | undefined,
): void {
  if (!engine.turnActionFired || engine.turnDamageDealt > 0 || engine.config.demoMode) return;
  engine.turnActionFired = false;
  if (!activeWorm) return;
  // Nearest surviving rival mocks the missed shot!
  let nearest: WormEntity | null = null;
  let bestD2 = Infinity;
  for (const w of engine.worms) {
    if (!w.alive || w.hp <= 0 || w.teamId === activeWorm.teamId) continue;
    const d2 = (w.x - activeWorm.x) ** 2 + (w.y - activeWorm.y) ** 2;
    if (d2 < bestD2) {
      bestD2 = d2;
      nearest = w;
    }
  }
  if (nearest) {
    engine.spawnSpeechBubble(nearest, engine.dialogueRng.pick(MISSED_SHOT_QUIPS), 2.1);
    engine.emitEvent({ type: 'miss_shot', x: activeWorm.x, y: activeWorm.y, wormId: activeWorm.id });
    if (activeWorm.alive && activeWorm.hp > 0 && engine.dialogueRng.chance(0.55)) {
      engine.scheduleSpeechReply(activeWorm.id, engine.dialogueRng.pick(MISS_RETORT_REPLIES), 1.35, 2.1);
    }
  }
}

export function hasPendingKOs(engine: GameEngine): boolean {
  engine.enforceTutorialHpFloor();
  if (engine.activeDyingWormId !== null) return true;
  return engine.worms.some((w) => w.alive && w.hp <= 0);
}

export function startNextPendingKO(engine: GameEngine): void {
  engine.enforceTutorialHpFloor();
  if (engine.activeDyingWormId !== null) return;
  const next = engine.worms.find((w) => w.alive && w.hp <= 0 && w.dyingPhase !== 'countdown');
  if (!next) return;

  next.dyingPhase = 'countdown';
  next.dyingTimer = engine.config.demoMode ? 0.35 : 0.9;
  next.dyingKillerTeamId =
    next.lastDamagedByTeamId && next.lastDamagedByTeamId !== next.teamId
      ? next.lastDamagedByTeamId
      : undefined;
  next.vx = 0;
  next.vy = 0;
  next.isCharging = false;
  next.rope.active = false;
  next.dig.active = false;
  engine.activeDyingWormId = next.id;

  engine.camera.follow(next.x, next.y, true);
  if (!engine.config.demoMode) {
    engine.spawnSpeechBubble(next, engine.dialogueRng.pick(LAST_WORDS_QUIPS), 1.4, '#EF4444');
  }
  engine.emitEvent({
    type: 'ko_countdown',
    x: next.x,
    y: next.y,
    wormId: next.id,
    skinId: next.skinId,
  });
}

export function updateDyingSequence(engine: GameEngine, dt: number): void {
  if (engine.activeDyingWormId === null) {
    if (engine.turnMachine.phase === 'DAMAGE_RESOLUTION') {
      startNextPendingKO(engine);
    }
    return;
  }

  const dying = engine.worms.find((w) => w.id === engine.activeDyingWormId);
  if (!dying || !dying.alive) {
    engine.activeDyingWormId = null;
    if (engine.turnMachine.phase === 'DAMAGE_RESOLUTION') {
      startNextPendingKO(engine);
    }
    return;
  }

  dying.dyingTimer = (dying.dyingTimer ?? 0) - dt;
  engine.camera.follow(dying.x, dying.y, false);

  if (dying.dyingTimer <= 0) {
    const killer = dying.dyingKillerTeamId;
    engine.activeDyingWormId = null;
    wormSys.killWormOnLand(engine, dying, killer);
    if (engine.turnMachine.phase === 'DAMAGE_RESOLUTION') {
      startNextPendingKO(engine);
    }
  }
}

export function forceClearStalledActions(engine: GameEngine): void {
  for (const p of engine.projectiles) p.alive = false;
  engine.projectiles = [];
  engine.pendingLightnings = [];
  engine.hyperBeam = null;
  for (const w of engine.worms) {
    w.dig.active = false;
    w.rope.active = false;
  }
}

export function flushPendingZeroHpKOs(engine: GameEngine): void {
  engine.enforceTutorialHpFloor();
  if (engine.activeDyingWormId !== null) {
    const dying = engine.worms.find((w) => w.id === engine.activeDyingWormId);
    engine.activeDyingWormId = null;
    if (dying && dying.alive && dying.hp <= 0) {
      const killer =
        dying.dyingKillerTeamId ??
        (dying.lastDamagedByTeamId && dying.lastDamagedByTeamId !== dying.teamId
          ? dying.lastDamagedByTeamId
          : undefined);
      wormSys.killWormOnLand(engine, dying, killer);
    }
  }
  // A tombstone blast can finish a worm already checked: repeat until nobody is left at 0 HP
  let w = engine.worms.find((x) => x.alive && x.hp <= 0);
  while (w) {
    const killer =
      w.dyingKillerTeamId ??
      (w.lastDamagedByTeamId && w.lastDamagedByTeamId !== w.teamId
        ? w.lastDamagedByTeamId
        : undefined);
    wormSys.killWormOnLand(engine, w, killer);
    w = engine.worms.find((x) => x.alive && x.hp <= 0);
  }
}

export function processPendingZeroHpKOs(engine: GameEngine): void {
  startNextPendingKO(engine);
}

export function rotateToNextAliveTeamAndWorm(engine: GameEngine): void {
  if (engine.teams.length === 0) return;
  if (engine.config.tutorial) {
    // Tutorial: the training dummy never plays, every turn goes back to the player
    engine.activeTeamIndex = engine.getTutorialHumanTeamIndex();
    if (engine.config.practice) engine.healPracticeDummies();
    selectNextWormForActiveTeam(engine);
    return;
  }
  for (let i = 1; i <= engine.teams.length; i++) {
    const idx = (engine.activeTeamIndex + i) % engine.teams.length;
    const team = engine.teams[idx];
    const aliveIds = team.wormIds.filter((id) =>
      engine.worms.some((w) => w.id === id && w.alive && w.hp > 0 && !engine.story?.isBenched(id)),
    );
    if (aliveIds.length > 0) {
      engine.activeTeamIndex = idx;
      selectNextWormForActiveTeam(engine);
      return;
    }
  }
}

export function selectNextWormForActiveTeam(engine: GameEngine): void {
  const team = engine.getActiveTeam();
  if (!team) return;
  const count = team.wormIds.length;
  for (let i = 0; i < count; i++) {
    const idx = (team.nextWormIndex + i) % count;
    const wormId = team.wormIds[idx];
    const w = engine.worms.find((x) => x.id === wormId && x.alive && x.hp > 0 && !engine.story?.isBenched(x.id));
    if (w) {
      engine.activeWormId = w.id;
      engine.activeWormCache = w;
      team.nextWormIndex = (idx + 1) % count;
      return;
    }
  }
}

export function ensureValidSelectedWeapon(engine: GameEngine, team: TeamState): void {
  const cur = getWeaponById(team.selectedWeapon);
  const scheme = getSchemeById(engine.config.scheme);
  if (
    (scheme.unlockAllTurn1 || cur.unlockTurn <= Math.max(1, team.turnsTaken)) &&
    WeaponExecutor.hasAmmo(team, cur.id)
  ) {
    return;
  }
  team.selectedWeapon = 'flamethrower';
  // Story levels can hand out a fixed arsenal without the bazooka: fall back to any usable weapon
  if (!WeaponExecutor.hasAmmo(team, 'flamethrower')) {
    const usable = WEAPONS.find(
      (w) => (scheme.unlockAllTurn1 || w.unlockTurn <= Math.max(1, team.turnsTaken)) && WeaponExecutor.hasAmmo(team, w.id),
    );
    if (usable) team.selectedWeapon = usable.id;
  }
}
