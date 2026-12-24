/**
 * GameEngine system — Worm controls and per-step worm simulation (movement, falling, drowning, deaths on land).
 *
 * Functions take the engine as their first argument and operate on its state; GameEngine keeps
 * the state and thin public delegators. See src/engine/GameEngine.ts.
 */
import { getBiomeById } from '../../data/biomes';
import { getWeaponById } from '../../data/weapons';
import { getWeatherById } from '../../data/weather';
import {
  formatTemplate,
  TEAMMATE_KO_QUIPS,
  TICKER_DROWN_TEMPLATES,
  TICKER_KO_TEMPLATES,
} from '../../data/wormDialogues';
import { CombatResolver } from '../CombatResolver';
import { applyWormWalkStep } from '../MovementPhysics';
import { Physics } from '../Physics';
import { CHARGE_PER_SECOND, InputState, TeamState, WORLD_WIDTH, WORM_HALF_H, WormEntity } from '../types';
import { WeaponExecutor } from '../WeaponExecutor';
import type { GameEngine } from '../GameEngine';
import * as combatSys from './combat';
import * as turnSys from './turnFlow';
import * as hudSys from './hud';

// ==================== CONTROLS ====================
export function processWormControls(
  engine: GameEngine,
  worm: WormEntity,
  team: TeamState,
  input: InputState,
  dt: number,
): void {
  const phase = engine.turnMachine.phase;

  if (phase === 'ACTION_ACTIVE' || phase === 'CHARGING' || worm.rope.active) engine.jumps.reset();

  if (phase === 'ACTION_ACTIVE') {
    if (input.fireJustPressed) {
      if (worm.dig.active) {
        worm.dig.active = false;
        return;
      }
      const voltorb = engine.projectiles.find(
        (p) => p.alive && p.kind === 'voltorb' && p.ownerWormId === worm.id,
      );
      if (voltorb) {
        combatSys.detonateProjectile(engine, voltorb);
        return;
      }
    }
    return;
  }

  if (worm.rope.active) {
    if (input.fireJustPressed && !worm.rope.shooting) {
      worm.rope.active = false;
      worm.vy = Math.min(worm.vy - 120, -210);
      worm.vx += worm.facing * 55;
      engine.emitEvent({ type: 'jump', x: worm.x, y: worm.y });
    }
    return;
  }

  if (phase === 'CHARGING') {
    if (input.cancelCharge) {
      worm.isCharging = false;
      worm.chargeRatio = 0;
      engine.turnMachine.cancelChargingToControl();
      return;
    }
    worm.isCharging = true;
    worm.chargeRatio = Math.min(1, worm.chargeRatio + dt * CHARGE_PER_SECOND);
    if (
      input.fireJustReleased ||
      !input.fireHeld ||
      worm.chargeRatio >= 1.0 ||
      engine.turnMachine.turnTimer <= 0
    ) {
      const clientPower =
        typeof input.firePower === 'number' && Number.isFinite(input.firePower)
          ? Math.max(0.15, Math.min(1, input.firePower))
          : null;
      const power = clientPower ?? Math.max(0.15, worm.chargeRatio);
      worm.isCharging = false;
      worm.chargeRatio = 0;
      engine.captureShotReplay(worm, { kind: 'charged', power });
      engine.weaponExecutor.fireChargedWeapon(engine.getWeaponHost(), worm, team, power);
    }
    return;
  }

  // Targeted weapons (Trueno / Teletransporte): allow walking/jumping with A/D/Enter/E/Backspace,
  // while W/S move the target (or mouse clicks anywhere), and ONLY Space confirms keyboard reticle!
  // Once the reticle is being steered with W/S, A/D steer it sideways too (keyboard & gamepad
  // players could otherwise never reach a target more than 90 px away).
  const activeWeapon = getWeaponById(team.selectedWeapon);
  const isTargetedHuman =
    phase === 'PLAYER_CONTROL' &&
    !engine.isActiveWormAI() &&
    activeWeapon.requiresTargetClick;

  if (isTargetedHuman) {
    const moveY = (input.down ? 1 : 0) - (input.up ? 1 : 0);
    const moveX = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    const steerX = engine.usingKeyboardTarget && moveX !== 0;
    if (moveY !== 0 || steerX) {
      engine.usingKeyboardTarget = true;
      engine.targetCursorY = Math.max(
        40,
        Math.min(engine.waterLevel - 24, engine.targetCursorY + moveY * 360 * dt),
      );
      if (steerX) {
        engine.targetCursorX = Math.max(20, Math.min(WORLD_WIDTH - 20, engine.targetCursorX + moveX * 420 * dt));
      }
      engine.camera.follow(engine.targetCursorX, engine.targetCursorY, true);
    }
    if (input.fireJustPressed) {
      if (engine.usingKeyboardTarget) {
        engine.handleMapClick(engine.targetCursorX, engine.targetCursorY, false);
      } else {
        // First press shows the reticle in front of the worm (touch has no hover cursor, so
        // otherwise it's invisible); arrows steer it and a second press drops the strike.
        engine.usingKeyboardTarget = true;
        engine.camera.follow(engine.targetCursorX, engine.targetCursorY, true);
        engine.emitFloatingText(
          worm.x,
          worm.y - 34,
          'Toca el mapa, o mueve la mira y pulsa otra vez',
          '#FACC15',
          1.1,
        );
      }
      return;
    }
    // Steering the reticle sideways: the worm stays put
    if (steerX) return;
  }

  const normalizeStats = Boolean(engine.config.normalizeStats);
  let moved = false;
  if (worm.grounded && Math.abs(worm.vx) < 25) {
    const moveDir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    if (moveDir !== 0) {
      const res = applyWormWalkStep({
        worm,
        moveDir: moveDir as -1 | 1,
        dt,
        terrain: engine.terrain,
        surfaceZones: engine.surfaceZones,
        normalizeStats,
        consumeStamina: true,
      });
      if (res.moved) {
        moved = true;
        if (!engine.isActiveWormAI()) {
          engine.stats.humanMovedThisMatch = true;
        }
        if (engine.elapsedTime - engine.lastFootstepAt >= 0.18) {
          engine.lastFootstepAt = engine.elapsedTime;
          const mat = engine.terrain.get(Math.round(worm.x), Math.round(worm.y + WORM_HALF_H + 2));
          engine.emitEvent({ type: 'footstep', x: worm.x, y: worm.y + WORM_HALF_H, material: mat });
        }
        engine.camera.follow(worm.x, worm.y, true);
      }
    }
  }
  engine.jumps.update(engine, worm, input, moved && !worm.grounded);

  if (isTargetedHuman) {
    worm.animState = !worm.grounded ? 'flying' : moved ? 'walk' : 'aim';
    return;
  }

  if (phase === 'RETREAT') {
    worm.animState = !worm.grounded ? 'flying' : moved ? 'walk' : 'idle';
    return;
  }

  const aimSpeed = 1.65;
  if (input.up) {
    worm.aimAngle = Math.min(Math.PI * 0.48, worm.aimAngle + aimSpeed * dt);
  }
  if (input.down) {
    worm.aimAngle = Math.max(-Math.PI * 0.48, worm.aimAngle - aimSpeed * dt);
  }
  // Sandstorm adds gentle aim tremor to non-Rock worms!
  const weatherDef = getWeatherById(engine.weather);
  if (weatherDef.aimJitter > 0 && worm.type !== 'rock') {
    const sway = Math.sin(engine.elapsedTime * 7.5) * weatherDef.aimJitter * dt * 2.4;
    worm.aimAngle = Math.max(-Math.PI * 0.48, Math.min(Math.PI * 0.48, worm.aimAngle + sway));
  }

  worm.animState = !worm.grounded ? 'flying' : moved ? 'walk' : 'aim';

  if (input.fireJustPressed) {
    if (!WeaponExecutor.hasAmmo(team, activeWeapon.id)) {
      turnSys.ensureValidSelectedWeapon(engine, team);
      hudSys.emitHudSnapshot(engine);
      return;
    }
    if (activeWeapon.chargeable) {
      worm.isCharging = true;
      worm.chargeRatio = 0.08;
      engine.turnMachine.beginCharging();
    } else {
      engine.captureShotReplay(worm, { kind: 'instant' });
      engine.weaponExecutor.fireInstantWeapon(engine.getWeaponHost(), worm, team);
    }
  }
}

export function updateWorms(engine: GameEngine, dt: number): void {
  const activeWorm = engine.getActiveWorm();

  for (const worm of engine.worms) {
    // Full physical tombstones (accelerated gravity, bounce, slope tilt, knockback & splash)!
    if (!worm.alive && !worm.drowned && worm.tombstoneX !== undefined && worm.tombstoneY !== undefined) {
      const tombOut = Physics.stepTombstone(worm, dt, engine.waterLevel, engine.terrain);
      if (tombOut.bounced) {
        engine.emitEvent({ type: 'bounce', x: worm.tombstoneX, y: worm.tombstoneY });
      }
      if (tombOut.drowned) {
        worm.drowned = true;
        const biome = getBiomeById(engine.config.biome);
        engine.emitEvent({
          type: 'splash',
          x: worm.tombstoneX,
          y: engine.waterLevel,
          isLava: biome.isLavaLike,
          intensity: 0.75,
        });
      }
      continue;
    }

    if (!worm.alive) continue;
    if (worm.hurtTimer > 0) worm.hurtTimer = Math.max(0, worm.hurtTimer - dt);
    advanceHealthFeedback(worm, dt);

    // Story: a caged prisoner hangs in its cage (StoryRuntime pins it there)
    if (engine.story?.isBenched(worm.id)) continue;
    const isActive = worm.id === activeWorm?.id;
    const ropeControls =
      isActive && worm.rope.active
        ? {
            left: engine.input.left,
            right: engine.input.right,
            up: engine.input.up,
            down: engine.input.down,
          }
        : undefined;

    if (worm.dig.active) continue;

    const outcome = Physics.stepWorm(
      worm,
      dt,
      engine.waterLevel,
      engine.terrain,
      ropeControls,
      true,
      {
        wind: engine.wind,
        weather: engine.weather,
        surfaceZones: engine.surfaceZones,
        wormGravityScale: engine.story?.wormGravity,
      },
    );

    if (outcome.balloonSaved) {
      engine.emitFloatingText(worm.x, worm.y - 34, '🎈 ¡Globo te salvó!', '#EC4899', 1.2);
      engine.pushLog(`🎈 ¡El Globo de ${worm.name} le salvó de ahogarse!`);
      engine.emitEvent({
        type: 'item_trigger',
        x: worm.x,
        y: worm.y,
        wormId: worm.id,
        text: 'air_balloon',
      });
    }

    if (outcome.ropeAttached) {
      engine.emitEvent({
        type: 'vine_attach',
        x: worm.rope.anchorX,
        y: worm.rope.anchorY,
      });
    }

    if (outcome.bounced) {
      engine.emitEvent({ type: 'worm_bounce', x: worm.x, y: worm.y + WORM_HALF_H });
    }
    if (outcome.skidding) {
      engine.emitEvent({ type: 'worm_skid', x: worm.x, y: worm.y + WORM_HALF_H });
    }

    if (outcome.landedImpactVy > 0 && !engine.config.tutorial) {
      const fallDmg = CombatResolver.computeFallDamage(
        worm,
        outcome.landedImpactVy,
      );
      if (fallDmg > 0) {
        worm.hp = Math.max(0, worm.hp - fallDmg);
        worm.compensatedReady = false;
        combatSys.dropStaleKoCredit(engine, worm);
        // Attribute fall damage to whoever knocked this worm within the credit window
        const recentAttacker =
          worm.lastDamagedByTeamId &&
          worm.lastDamagedAt !== undefined &&
          engine.elapsedTime - worm.lastDamagedAt <= combatSys.KO_CREDIT_WINDOW
            ? worm.lastDamagedByTeamId
            : undefined;
        if (recentAttacker) {
          const recentWorm = worm.lastDamagedByWormId
            ? engine.wormById.get(worm.lastDamagedByWormId)
            : undefined;
          engine.stats.recordDamage(
            recentAttacker,
            worm.lastDamagedByWormId,
            worm.teamId,
            fallDmg,
            false,
            recentWorm?.ownerPlayerId,
          );
        }
        engine.emitFloatingText(worm.x, worm.y - 26, `-${fallDmg} Caída`, '#F87171', 1.0);
        // Fix critical softlock: handle 0 HP fall deaths during BOTH PLAYER_CONTROL AND CHARGING (and RETREAT)!
        const phase = engine.turnMachine.phase;
        if (worm.hp <= 0) {
          worm.isCharging = false;
          worm.chargeRatio = 0;
          if (isActive && (phase === 'PLAYER_CONTROL' || phase === 'CHARGING' || phase === 'RETREAT')) {
            engine.turnMachine.notifyActiveWormLost();
          } else if (phase === 'PLAYER_CONTROL' || phase === 'CHARGING') {
            turnSys.startNextPendingKO(engine);
          }
        } else if (isActive && (phase === 'PLAYER_CONTROL' || phase === 'CHARGING')) {
          worm.isCharging = false;
          worm.chargeRatio = 0;
          engine.turnMachine.notifyActiveWormLost();
        }
      }
    }

    if (outcome.drowned) {
      drownWorm(engine, worm, false);
      continue;
    }

    if (!worm.grounded) {
      worm.animState = 'flying';
    } else if (!isActive && engine.turnMachine.phase !== 'MATCH_OVER') {
      worm.animState = worm.hurtTimer > 0 ? 'hurt' : 'idle';
    }
  }
}

export function drownWorm(engine: GameEngine, worm: WormEntity, fromSuddenDeath: boolean): void {
  if (!worm.alive) return;
  if (engine.isTutorialProtected(worm) && engine.respawnTutorialWorm(worm)) return;
  if (engine.story?.rescueBossFromWater(worm)) return;
  // Already at 0 HP: that KO was counted when the hit landed (else one victim made a DOUBLE K.O.)
  const wasStanding = worm.hp > 0;
  worm.alive = false;
  worm.drowned = true;
  worm.hp = 0;
  worm.animState = 'ko';
  worm.rope.active = false;
  worm.dig.active = false;

  const biome = getBiomeById(engine.config.biome);
  engine.stats.recordDrowning(worm.teamId);

  // Only credit KO if an enemy actually knocked this worm recently (not Sudden Death or self-drown!)
  if (
    !fromSuddenDeath &&
    worm.lastDamagedByTeamId &&
    worm.lastDamagedByTeamId !== worm.teamId &&
    worm.lastDamagedAt !== undefined &&
    engine.elapsedTime - worm.lastDamagedAt <= combatSys.KO_CREDIT_WINDOW
  ) {
    const killerWorm = worm.lastDamagedByWormId
      ? engine.wormById.get(worm.lastDamagedByWormId)
      : undefined;
    engine.stats.recordKO(
      worm.lastDamagedByTeamId,
      worm.teamId,
      killerWorm?.ownerPlayerId,
      killerWorm?.id,
      killerWorm && engine.lastFiredWormId === killerWorm.id ? engine.lastFiredWeaponId : undefined,
    );
    if (killerWorm) recordKoEvent(engine, killerWorm, worm);
    if (wasStanding && killerWorm && engine.lastFiredWormId === killerWorm.id) {
      engine.shotEnemyKos += 1;
      if (engine.shotEnemyKos === 2) engine.stats.recordFeat(killerWorm.teamId, 'multiKo');
    }
    if (!engine.config.demoMode) {
      // Ring-out by an enemy: same freeze + camera punch as a KO, on the splash
      combatSys.triggerCriticalImpact(engine, worm.x, engine.waterLevel - 10, worm.id, 'ring_out');
      const ringAward = engine.skillshots.recordRingOut();
      if (ringAward) {
        engine.emitFloatingText(worm.x, engine.waterLevel - 56, ringAward.labelEs, ringAward.color, 1.2);
        engine.pushLog(ringAward.labelEs);
        engine.emitEvent({ type: 'skillshot', x: worm.x, y: engine.waterLevel, text: ringAward.labelEs, color: ringAward.color, value: ringAward.xpBonus });
      }
      const multiKo = wasStanding ? engine.skillshots.recordEnemyKo() : null;
      if (multiKo) {
        engine.emitFloatingText(worm.x, engine.waterLevel - 82, multiKo.labelEs, multiKo.color, 1.25);
        engine.pushLog(multiKo.labelEs);
        engine.emitEvent({ type: 'skillshot', x: worm.x, y: engine.waterLevel, text: multiKo.labelEs, color: multiKo.color, value: multiKo.xpBonus });
      }
    }
  }

  const drownHeadline =
    biome.id === 'kanto_meadow'
      ? formatTemplate(engine.dialogueRng.pick(TICKER_DROWN_TEMPLATES), { name: worm.name })
      : `¡${worm.name} ${biome.fluidDrownVerb}!`;
  engine.pushLog(drownHeadline);
  engine.emitFloatingText(
    worm.x,
    engine.waterLevel - 28,
    `¡${worm.name} ${biome.fluidDestination}!`,
    biome.isLavaLike ? '#FB923C' : '#38BDF8',
    1.15,
  );
  engine.emitEvent({
    type: 'splash',
    x: worm.x,
    y: engine.waterLevel,
    isLava: biome.isLavaLike,
    intensity: 1.4,
  });

  if (!engine.firstBloodEmitted && !engine.config.demoMode) {
    engine.firstBloodEmitted = true;
    engine.emitEvent({ type: 'first_blood', x: worm.x, y: engine.waterLevel, wormId: worm.id });
  }
  const teamAliveLeft = engine.worms.filter((w) => w.teamId === worm.teamId && w.alive && w.hp > 0).length;
  if (!engine.config.demoMode) {
    if (teamAliveLeft === 0) {
      engine.emitEvent({ type: 'team_eliminated', x: worm.x, y: engine.waterLevel, teamId: worm.teamId });
    } else if (teamAliveLeft === 1) {
      engine.emitEvent({ type: 'last_worm', x: worm.x, y: engine.waterLevel, teamId: worm.teamId });
    }
  }

  if (worm.id === engine.activeWormId) {
    engine.turnMachine.notifyActiveWormLost();
  }
}

export function killWormOnLand(engine: GameEngine, worm: WormEntity, killerTeamId?: string): void {
  if (!worm.alive) return;
  worm.alive = false;
  worm.hp = 0;
  worm.dyingPhase = 'none';
  worm.animState = 'ko';
  worm.tombstoneX = worm.x;
  worm.tombstoneY = worm.y - 4;
  worm.tombstoneVx = engine.rng.range(-28, 28);
  worm.tombstoneVy = -115;
  worm.tombstoneAngle = 0;
  worm.tombstoneGrounded = false;

  const lastAttacker = worm.lastDamagedByWormId
    ? engine.wormById.get(worm.lastDamagedByWormId)
    : undefined;
  const killerWorm = lastAttacker && lastAttacker.teamId === killerTeamId ? lastAttacker : undefined;
  engine.stats.recordKO(
    killerTeamId,
    worm.teamId,
    killerWorm?.ownerPlayerId,
    killerWorm?.id,
    killerWorm && engine.lastFiredWormId === killerWorm.id ? engine.lastFiredWeaponId : undefined,
  );
  if (killerWorm && killerTeamId && killerTeamId !== worm.teamId) recordKoEvent(engine, killerWorm, worm);
  engine.pushLog(formatTemplate(engine.dialogueRng.pick(TICKER_KO_TEMPLATES), { name: worm.name }));
  engine.emitFloatingText(worm.x, worm.y - 34, '¡BOOM! ¡KO!', '#EF4444', 1.35);
  if (!engine.firstBloodEmitted && !engine.config.demoMode) {
    engine.firstBloodEmitted = true;
    engine.emitEvent({ type: 'first_blood', x: worm.x, y: worm.y, wormId: worm.id });
  }
  const teamAliveOnLand = engine.worms.filter((w) => w.teamId === worm.teamId && w.alive && w.hp > 0).length;
  if (!engine.config.demoMode) {
    if (teamAliveOnLand === 0) {
      engine.emitEvent({ type: 'team_eliminated', x: worm.x, y: worm.y, teamId: worm.teamId });
    } else if (teamAliveOnLand === 1) {
      engine.emitEvent({ type: 'last_worm', x: worm.x, y: worm.y, teamId: worm.teamId });
    }
  }

  // Spawn a Cursed Zone where the worm fell (boosts Ghost attacks!)
  engine.surfaceZones.spawnCursedZone(worm.x, worm.y);

  // Reactive teammate KO dialogue referencing the fallen ally by name!
  if (!engine.config.demoMode) {
    const teammate = engine.worms.find(
      (w) => w.alive && w.hp > 0 && w.teamId === worm.teamId && w.id !== worm.id,
    );
    if (teammate && engine.rng.chance(0.85)) {
      const line = formatTemplate(engine.dialogueRng.pick(TEAMMATE_KO_QUIPS), { ally: worm.name });
      engine.spawnSpeechBubble(teammate, line, 2.6);
    }
  }

  // Tombstone death detonation: mini-crater + blast damage & knockback
  const aliveBeforeTombstone = engine.worms.filter((w) => w.alive && w.hp > 0 && w.teamId !== worm.teamId).length;
  combatSys.triggerExplosion(engine, {
    cx: worm.x,
    cy: worm.y,
    blastRadius: 34,
    baseDamage: 22,
    weaponKnockback: 1.2,
    attackType: 'neutral_mine',
    weaponId: 'mine',
    attackerTeamId: worm.teamId,
    destroysTerrain: true,
  });
  const aliveAfterTombstone = engine.worms.filter((w) => w.alive && w.hp > 0 && w.teamId !== worm.teamId).length;
  if (aliveAfterTombstone < aliveBeforeTombstone) {
    engine.stats.tombstoneKills += aliveBeforeTombstone - aliveAfterTombstone;
    engine.stats.recordFeat(worm.teamId, 'tombstoneKos', aliveBeforeTombstone - aliveAfterTombstone);
  }
}

/** Nemesis bookkeeping: who knocked out whom (enemy KOs only). */
function recordKoEvent(engine: GameEngine, killer: WormEntity, victim: WormEntity): void {
  if (killer.teamId === victim.teamId) return;
  engine.stats.recordKoEvent({
    killerSkinId: killer.skinId,
    killerTeamId: killer.teamId,
    killerOwnerPlayerId: killer.ownerPlayerId,
    killerOwnerName: killer.ownerName,
    victimSkinId: victim.skinId,
    victimTeamId: victim.teamId,
    victimOwnerPlayerId: victim.ownerPlayerId,
  });
}

/** Advance only presentation timers, also safe on a remote client between packets. */
export function advanceHealthFeedback(worm: WormEntity, dt: number): void {
  // Smooth HP drain trail & cumulative recent damage popup timer
  if (worm.displayHp === undefined) {
    worm.displayHp = worm.hp;
  } else if (worm.displayHp > worm.hp) {
    worm.displayHp = Math.max(worm.hp, worm.displayHp - Math.max(24, (worm.displayHp - worm.hp) * 3.5) * dt);
  } else if (worm.displayHp < worm.hp) {
    worm.displayHp = Math.min(worm.hp, worm.displayHp + 60 * dt);
  }
  if (worm.recentDamageTimer && worm.recentDamageTimer > 0) {
    worm.recentDamageTimer = Math.max(0, worm.recentDamageTimer - dt);
    if (worm.recentDamageTimer <= 0) {
      worm.recentDamageTaken = 0;
    }
  }
}
