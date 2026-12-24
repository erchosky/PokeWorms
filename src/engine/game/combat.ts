/**
 * GameEngine system — Projectile flight, detonations, explosions and per-worm hit resolution (damage, knockback, status, KOs).
 *
 * Functions take the engine as their first argument and operate on its state; GameEngine keeps
 * the state and thin public delegators. See src/engine/GameEngine.ts.
 */
import { getBiomeById } from '../../data/biomes';
import { getSchemeById } from '../../data/schemes';
import { TYPE_META } from '../../data/typeChart';
import { getWeaponById, WeaponId } from '../../data/weapons';
import {
  COMBO_QUIPS,
  FLYING_PANIC_QUIPS,
  formatTemplate,
  FRIENDLY_FIRE_QUIPS,
  GRUDGE_TRIGGER_QUIPS,
  HURT_QUIPS,
  TICKER_FRIENDLY_TEMPLATES,
  TICKER_SUPER_EFFECTIVE_TEMPLATES,
} from '../../data/wormDialogues';
import { BlastHitResult, CombatResolver, formatDamageFactor } from '../CombatResolver';
import { SIGNATURE_TUNING } from '../../data/signatureMoves';
import * as sigSys from './signatures';
import { Physics } from '../Physics';
import { ProjectileEntity, WormEntity } from '../types';
import type { GameEngine } from '../GameEngine';
import * as terrainSys from './terrainOps';
import * as envSys from './environment';
import * as turnSys from './turnFlow';

// ==================== KO CREDIT ====================
/** An enemy keeps the credit for a fall, a drowning or a hazard this long after its hit. */
export const KO_CREDIT_WINDOW = 8.0;

/** Remembers who hurt this worm last (its own team included: nobody else earns that KO). */
export function creditDamage(engine: GameEngine, victim: WormEntity, teamId: string, wormId: string | undefined): void {
  victim.lastDamagedByTeamId = teamId;
  victim.lastDamagedByWormId = wormId;
  victim.lastDamagedAt = engine.elapsedTime;
}

/** A hazard finished this worm: an enemy hit from several turns ago must not earn the KO. */
export function dropStaleKoCredit(engine: GameEngine, victim: WormEntity): void {
  if (victim.hp > 0) return;
  if (victim.lastDamagedAt !== undefined && engine.elapsedTime - victim.lastDamagedAt <= KO_CREDIT_WINDOW) return;
  victim.lastDamagedByTeamId = undefined;
  victim.lastDamagedByWormId = undefined;
}

/** Damage from a fire / steam patch counts for the team that left it there, like burn ticks do. */
export function creditZoneDamage(engine: GameEngine, victim: WormEntity, ownerTeamId: string | undefined, amount: number): void {
  if (ownerTeamId && ownerTeamId !== victim.teamId) {
    engine.stats.recordDamage(ownerTeamId, undefined, victim.teamId, amount, false);
    creditDamage(engine, victim, ownerTeamId, undefined);
  } else {
    dropStaleKoCredit(engine, victim);
  }
}

/** Combat log name of damage that no worm's weapon caused. */
function hazardName(attackType: ProjectileEntity['type'] | 'neutral_mine' | undefined): string {
  if (attackType === 'rock') return 'Estalactita';
  if (attackType === 'fire') return 'Roca volcánica';
  if (attackType === 'electric') return 'Voltorb salvaje';
  return 'Explosión';
}

// ==================== ENTITY UPDATES ====================
export function updateProjectiles(engine: GameEngine, dt: number): void {
  const biome = getBiomeById(engine.config.biome);

  for (const proj of engine.projectiles) {
    if (!proj.alive) continue;
    proj.prevX = proj.x;
    proj.prevY = proj.y;
    const outcome = Physics.stepProjectile(
      proj,
      dt,
      engine.wind,
      engine.waterLevel,
      engine.terrain,
      engine.worms,
      {
        wind: engine.wind,
        weather: engine.weather,
        surfaceZones: engine.surfaceZones,
      },
    );

    if (outcome.holyChoirStarted) {
      engine.emitEvent({ type: 'holy_choir', x: proj.x, y: proj.y });
      engine.emitFloatingText(proj.x, proj.y - 26, '♪ ¡ALELUYA! ♪', '#FDE047', 1.25);
    }

    if (outcome.bounced) {
      proj.bounces = (proj.bounces ?? 0) + 1;
      engine.emitEvent({ type: 'bounce', x: proj.x, y: proj.y, weaponId: proj.weaponId });
    }

    if (outcome.drowned) {
      proj.alive = false;
      if (proj.y >= engine.waterLevel) {
        engine.emitEvent({
          type: 'splash',
          x: proj.x,
          y: engine.waterLevel,
          isLava: biome.isLavaLike,
        });
      }
      continue;
    }

    if (outcome.exploded) {
      detonateProjectile(engine, proj);
    }
  }

  engine.projectiles = engine.projectiles.filter((p) => p.alive);
}

export function detonateProjectile(engine: GameEngine, proj: ProjectileEntity): void {
  if (!proj.alive) return;
  proj.alive = false;

  const attacker = engine.worms.find((w) => w.id === proj.ownerWormId);
  const dmgBefore = engine.turnDamageDealt;
  triggerExplosion(engine, {
    cx: proj.x,
    cy: proj.y,
    blastRadius: proj.blastRadius,
    baseDamage: proj.baseDamage,
    weaponKnockback: proj.knockback,
    attackType: proj.type,
    weaponId: proj.weaponId,
    attacker,
    attackerTeamId: proj.ownerTeamId,
    destroysTerrain: proj.destroysTerrain,
    statusEffect: proj.statusEffect,
    extraFactors: proj.perfectShot ? ['+15% Perfecto'] : undefined,
  });
  // Award Skillshot XP & callouts if this projectile damaged an enemy!
  if (engine.turnDamageDealt > dmgBefore && !engine.config.demoMode) {
    if (proj.perfectShot) {
      const perf = engine.skillshots.recordPerfectShot();
      if (perf) {
        engine.emitEvent({ type: 'skillshot', x: proj.x, y: proj.y, text: perf.labelEs, color: perf.color, value: perf.xpBonus });
      }
    }
    const dist =
      proj.originX !== undefined && proj.originY !== undefined
        ? Math.hypot(proj.x - proj.originX, proj.y - proj.originY)
        : 0;
    const awards = engine.skillshots.recordImpactShot(dist, proj.bounces ?? 0);
    // Risk vs reward: landing a hit while on the brink (low HP or teetering over the water).
    if (
      attacker &&
      attacker.alive &&
      attacker.hp > 0 &&
      (attacker.hp <= 25 || attacker.y >= engine.waterLevel - 45)
    ) {
      const clutch = engine.skillshots.recordClutchShot();
      if (clutch) awards.push(clutch);
    }
    for (let ai = 0; ai < awards.length; ai++) {
      const aw = awards[ai];
      engine.emitFloatingText(proj.x, proj.y - 54 - ai * 24, aw.labelEs, aw.color, 1.18);
      engine.pushLog(aw.labelEs);
      engine.emitEvent({ type: 'skillshot', x: proj.x, y: proj.y, text: aw.labelEs, color: aw.color, value: aw.xpBonus });
    }
  }

  if (proj.kind === 'cluster_parent') {
    const def = getWeaponById('draco_meteor');
    const count = def.clusterCount ?? 5;
    for (let i = 0; i < count; i++) {
      const spread = -0.85 + (i / (count - 1)) * 1.7;
      const speed = 260 + engine.rng.range(-25, 45);
      const child: ProjectileEntity = {
        id: engine.nextId('meteor'),
        weaponId: 'draco_meteor',
        kind: 'cluster_child',
        ownerWormId: proj.ownerWormId,
        ownerTeamId: proj.ownerTeamId,
        type: 'dragon',
        x: proj.x,
        y: proj.y - 6,
        vx: Math.sin(spread) * speed,
        vy: -Math.cos(spread) * speed - 90,
        radius: 5,
        age: 0,
        fuse: 0,
        restitution: 0,
        affectedByWind: 0.25,
        gravityScale: 1.0,
        baseDamage: def.clusterDamage ?? 16,
        blastRadius: def.clusterRadius ?? 26,
        knockback: 0.85,
        destroysTerrain: true,
        stuck: false,
        pierceRemaining: 0,
        inTerrain: false,
        rotation: 0,
        trailTimer: 0,
        alive: true,
      };
      engine.projectiles.push(child);
    }
  }
}

export function triggerExplosion(
  engine: GameEngine,
  params: {
    cx: number;
    cy: number;
    blastRadius: number;
    baseDamage: number;
    weaponKnockback: number;
    attackType: ProjectileEntity['type'] | 'neutral_mine';
    weaponId: WeaponId | 'mine';
    attacker?: WormEntity;
    attackerTeamId?: string;
    destroysTerrain: boolean;
    statusEffect?: ProjectileEntity['statusEffect'];
    excludeWormIds?: Set<string>;
    /** Multipliers applied before the blast (e.g. the perfect-shot bonus), for the breakdown line. */
    extraFactors?: string[];
  },
): void {
  const {
    cx,
    cy,
    blastRadius,
    baseDamage,
    weaponKnockback,
    attackType,
    weaponId,
    attacker,
    attackerTeamId,
    destroysTerrain,
    statusEffect,
    excludeWormIds,
    extraFactors,
  } = params;

  let dominantMaterial: number | undefined;
  if (destroysTerrain && blastRadius > 0) {
    const rx = Math.round(cx);
    const ry = Math.round(cy);
    const rr = Math.max(1, Math.round(blastRadius));
    const isFire = attackType === 'fire';
    const crater = engine.terrain.carveCircle(rx, ry, rr, isFire);
    dominantMaterial = crater.dominantMaterial;
    engine.terrainVersion++;
    engine.surfaceZones.pruneUnsupportedZones(engine.terrain, engine.waterLevel);
    engine.listeners.onTerrainRegionDirty?.(crater, true);
    engine.listeners.onTerrainCarved?.(rx, ry, rr, isFire);
    engine.stats.recordTerrainDestroyed(attackerTeamId, crater.pixelsRemoved);
    if (rr >= 20 && crater.pixelsRemoved >= 24) {
      terrainSys.spawnDetachedChunksFromBlast(engine, rx, ry, rr);
    }
  }

  const candidates = excludeWormIds
    ? engine.worms.filter((w) => !excludeWormIds.has(w.id))
    : engine.worms;

  const schemeDef = getSchemeById(engine.config.scheme);
  const disableRng = Boolean(engine.config.disableRng || schemeDef.disableRng);
  const hits = CombatResolver.resolveExplosion({
    cx,
    cy,
    blastRadius,
    baseDamage,
    weaponKnockback,
    attackType,
    weaponId,
    attacker,
    worms: candidates,
    statusEffect,
    rng: engine.rng,
    isExplosion: true,
    weather: engine.weather,
    surfaceZones: engine.surfaceZones,
    disableRng,
  });

  for (const hit of hits) {
    const withExtra = extraFactors ? { ...hit, factors: [...(hit.factors ?? []), ...extraFactors] } : hit;
    applyHitToWorm(engine, withExtra, attacker, attackerTeamId, attackType, weaponId === 'mine' ? undefined : weaponId);
  }
  engine.story?.onBlast(cx, cy, blastRadius, baseDamage, attackType);

  // Hydro Pump water flow pushes nearby worms slightly downhill!
  if (weaponId === 'hydro_pump') {
    for (const w of candidates) {
      if (!w.alive || w.hp <= 0) continue;
      if (Math.hypot(w.x - cx, w.y - cy) <= blastRadius + 55) {
        const slopeDir = Math.sin(w.slopeAngle) >= 0 ? 1 : -1;
        w.vx += slopeDir * 115;
        w.skidding = true;
      }
    }
  }

  // Attack footprints & Elemental Combos!
  if (attackType !== 'neutral_mine' && weaponId !== 'mine') {
    const zoneRadius = weaponId === 'sludge_bomb' ? Math.round(blastRadius * 1.35) : blastRadius;
    const combos = engine.surfaceZones.handleAttackImpact({
      cx,
      cy,
      radius: zoneRadius,
      attackType,
      weaponId,
      ownerTeamId: attackerTeamId,
      weather: engine.weather,
      biome: engine.config.biome,
      worms: engine.worms,
    });
    for (const combo of combos) {
      engine.combosTriggered += 1;
      if (attackerTeamId) engine.stats.recordFeat(attackerTeamId, 'combos');
      engine.emitFloatingText(combo.x, combo.y - 44, combo.name, combo.color, 1.35);
      engine.pushLog(`${combo.name}: ${combo.description}`);
      engine.emitEvent({
        type: 'combo',
        x: combo.x,
        y: combo.y,
        text: combo.name,
        color: combo.color,
        teamId: attackerTeamId,
        value: engine.combosTriggered,
      });
      if (attacker && !engine.config.demoMode && engine.dialogueRng.chance(0.75)) {
        const quip = engine.dialogueRng.pick(COMBO_QUIPS);
        // The shooter may have been knocked out by its own shot: the fallen don't chat
        if (attacker.alive && attacker.hp > 0) engine.spawnSpeechBubble(attacker, quip, 1.9);
      }
      // Charge attacker team's Legendary Surge bar on elemental combos (disabled in No-RNG mode)
      if (attackerTeamId && !disableRng && engine.config.legendaryEventEnabled !== false) {
        const aTeam = engine.teams.find((t) => t.id === attackerTeamId);
        if (aTeam) envSys.chargeLegendaryBar(engine, aTeam, 22);
      }
      // Execute combo effects (bonus blast, chain shock, or heal)
      if (combo.bonusBlast) {
        const bb = combo.bonusBlast;
        triggerExplosion(engine, {
          cx: bb.x,
          cy: bb.y,
          blastRadius: bb.radius,
          baseDamage: bb.damage,
          weaponKnockback: bb.knockback,
          attackType: 'neutral_mine',
          weaponId: 'mine',
          attacker,
          attackerTeamId,
          destroysTerrain: true,
        });
      }
      if (combo.shockWormIds && combo.shockWormIds.length > 0) {
        for (const swId of combo.shockWormIds) {
          const sw = engine.wormById.get(swId);
          if (!sw || !sw.alive || sw.hp <= 0 || engine.story?.isBenched(sw.id)) continue;
          sw.hp = Math.max(0, sw.hp - 14);
          sw.compensatedReady = false;
          CombatResolver.applyStatus(sw, 'paralyze', attackerTeamId, engine.turnMachine.turnCount);
          engine.emitFloatingText(sw.x, sw.y - 36, '-14 ⚡Electro', '#FACC15', 1.15);
          if (attackerTeamId) {
            engine.stats.recordDamage(attackerTeamId, attacker?.id, sw.teamId, 14, true, attacker?.ownerPlayerId);
            creditDamage(engine, sw, attackerTeamId, attacker?.id);
            if (sw.teamId !== attackerTeamId) engine.turnDamageDealt += 14;
          }
        }
      }
      if (combo.healWormIds && combo.healWormIds.length > 0) {
        for (const h of combo.healWormIds) {
          const hw = engine.wormById.get(h.wormId);
          if (!hw || !hw.alive || hw.hp <= 0) continue;
          const gained = Math.min(h.amount, hw.maxHp - hw.hp);
          if (gained > 0) {
            hw.hp += gained;
            engine.emitFloatingText(hw.x, hw.y - 36, `+${gained} HP 🌱`, '#4ADE80', 1.05);
          }
        }
      }
    }
  }

  // Cavern topography: heavy blasts shake loose a falling stalactite!
  if (
    engine.config.topography === 'cavern' &&
    destroysTerrain &&
    blastRadius >= 54 &&
    weaponId !== 'mine' &&
    engine.rng.chance(0.45)
  ) {
    envSys.spawnCavernStalactite(engine, cx + engine.rng.range(-120, 120));
  }

  // Physical tombstones get blasted and bounced by nearby explosions!
  for (const w of engine.worms) {
    if (!w.alive && !w.drowned && w.tombstoneX !== undefined && w.tombstoneY !== undefined) {
      const tdx = w.tombstoneX - cx;
      const tdy = w.tombstoneY - cy;
      const tdist = Math.hypot(tdx, tdy);
      if (tdist < blastRadius + 32) {
        const factor = Math.max(0.25, 1 - tdist / (blastRadius + 32));
        const nx = tdist > 1 ? tdx / tdist : 0;
        const ny = tdist > 1 ? Math.min(-0.45, tdy / tdist) : -1;
        w.tombstoneVx = (w.tombstoneVx ?? 0) + nx * 240 * factor;
        w.tombstoneVy = (w.tombstoneVy ?? 0) + ny * 260 * factor;
        w.tombstoneGrounded = false;
      }
    }
  }

  for (const crate of engine.crates) {
    if (crate.alive && crate.kind === 'mine') {
      if (Math.hypot(crate.x - cx, crate.y - cy) < blastRadius + 24) {
        crate.mineTriggered = true;
        crate.mineFuse = Math.min(crate.mineFuse ?? 0.35, 0.35);
      }
    }
  }

  const intensity = Math.min(22, Math.max(5, blastRadius * 0.22));
  engine.camera.triggerShake(intensity, blastRadius >= 80 ? 0.6 : 0.35);
  engine.camera.follow(cx, cy);
  engine.emitEvent({
    type: 'explosion',
    x: cx,
    y: cy,
    radius: blastRadius,
    weaponId: weaponId === 'mine' ? undefined : weaponId,
    attackType: attackType === 'neutral_mine' ? undefined : attackType,
    intensity,
    material: dominantMaterial,
  });

  // If an explosion (e.g. a mine) kills a worm outside ACTION_ACTIVE, finalize its KO cleanly
  if (
    engine.turnMachine.phase !== 'ACTION_ACTIVE' &&
    engine.turnMachine.phase !== 'SETTLING' &&
    engine.turnMachine.phase !== 'DAMAGE_RESOLUTION'
  ) {
    turnSys.processPendingZeroHpKOs(engine);
    const active = engine.getActiveWorm();
    if (!active || !active.alive || active.hp <= 0) {
      engine.turnMachine.notifyActiveWormLost();
    }
  }
}

export function applyHitToWorm(
  engine: GameEngine,
  hit: BlastHitResult,
  attacker: WormEntity | undefined,
  attackerTeamId: string | undefined,
  attackType?: ProjectileEntity['type'] | 'neutral_mine',
  weaponId?: WeaponId,
  /** Story mode only: type of a melee / dig / beam hit, for armour that only some types chip. */
  storyAttackType?: ProjectileEntity['type'],
): void {
  const target = engine.worms.find((w) => w.id === hit.wormId);
  if (!target || !target.alive || target.hp <= 0) return;
  if (engine.story) {
    // A caged prisoner is out of reach; the phase-1 guardian shrugs off non-super hits
    if (engine.story.isBenched(target.id)) return;
    hit = engine.story.filterHit(target, hit, attackType ?? storyAttackType);
    engine.story.onHit(target, attackerTeamId, hit.damage, hit.effectivenessCategory);
  }

  // Protect defensive shield absorbs the incoming hit cleanly!
  if (target.shieldActive && hit.damage > 0) {
    target.shieldActive = false;
    target.hurtTimer = 0.2;
    engine.emitFloatingText(target.x, target.y - 34, '🛡️ ¡BLOQUEADO!', '#38BDF8', 1.2);
    engine.pushLog(`🛡️ ¡La Protección de ${target.name} bloqueó el golpe!`);
    engine.emitEvent({ type: 'shield_block', x: target.x, y: target.y, wormId: target.id });
    return;
  }

  // Baluarte (tank signature): -30% damage and no knockback until its next turn
  if (target.signatureGuard && hit.damage > 0) {
    hit = {
      ...hit,
      damage: Math.max(1, Math.round(hit.damage * SIGNATURE_TUNING.bulwarkDamageTaken)),
      knockbackVx: 0,
      knockbackVy: 0,
      factors: [...(hit.factors ?? []), formatDamageFactor(SIGNATURE_TUNING.bulwarkDamageTaken, 'Baluarte')],
    };
  }
  // Furia (brawler signature): this turn's attack launches ×1.8
  if (attacker && attacker.id !== target.id && sigSys.isArmed(attacker, 'fury')) {
    hit = {
      ...hit,
      knockbackVx: hit.knockbackVx * SIGNATURE_TUNING.furyKnockback,
      knockbackVy: hit.knockbackVy * SIGNATURE_TUNING.furyKnockback,
    };
  }

  const prevHp = target.hp;
  let focusSashSaved = false;
  if (
    prevHp > 1 &&
    prevHp - hit.damage <= 0 &&
    target.heldItem === 'focus_sash' &&
    !target.heldItemUsed
  ) {
    target.hp = 1;
    target.heldItemUsed = true;
    focusSashSaved = true;
    engine.stats.focusSashSaves++;
    engine.stats.recordFeat(target.teamId, 'focusSash');
  } else {
    target.hp = Math.max(engine.isTutorialProtected(target) ? 1 : 0, target.hp - hit.damage);
  }
  target.compensatedReady = false;
  // Tutorial: the shielded training dummy takes the hit but never gets launched off the map
  const pinned = engine.isTutorialProtected(target) && target.teamId !== engine.getTutorialHumanTeamId();
  if (target.id === engine.activeWormId) engine.jumps.reset();
  target.vx += pinned ? 0 : hit.knockbackVx;
  target.vy += pinned ? 0 : hit.knockbackVy;
  target.grounded = false;
  target.tumbling = Math.hypot(target.vx, target.vy) > 155;
  target.skidding = false;
  target.hurtTimer = 0.5;
  target.animState = 'flying';
  if (hit.damage > 0) {
    target.recentDamageTaken = (target.recentDamageTaken ?? 0) + hit.damage;
    target.recentDamageTimer = 1.9;
  }
  engine.turnDamageDealt += hit.damage;

  // Rocky Helmet reflection damage back to close attacker
  if (
    hit.reflectedDamage &&
    hit.reflectedDamage > 0 &&
    attacker &&
    attacker.alive &&
    attacker.hp > 0 &&
    attacker.id !== target.id
  ) {
    attacker.hp = Math.max(engine.isTutorialProtected(attacker) ? 1 : 0, attacker.hp - hit.reflectedDamage);
    engine.emitFloatingText(attacker.x, attacker.y - 44, `-${hit.reflectedDamage} Casco`, '#F59E0B', 0.95);
    if (attacker.teamId !== target.teamId) {
      engine.stats.recordDamage(target.teamId, target.id, attacker.teamId, hit.reflectedDamage, false, target.ownerPlayerId);
    }
    creditDamage(engine, attacker, target.teamId, target.id);
  }

  // Hitstop micro-freeze (65-75ms on heavy/super-effective/lethal hits for tactile impact!)
  if (!engine.config.demoMode) {
    const stopDur =
      target.hp <= 0 || hit.effectivenessCategory === 'super' || hit.damage >= 34
        ? 0.072
        : hit.damage >= 18
          ? 0.032
          : 0;
    if (stopDur > engine.hitstopTimer) engine.hitstopTimer = stopDur;
    // Critical impacts (a rival left at 0 HP, a Focus Sash popping): longer freeze + camera punch
    const lethalOnRival = prevHp > 0 && target.hp <= 0 && attackerTeamId !== undefined && attackerTeamId !== target.teamId;
    if (lethalOnRival || focusSashSaved) {
      triggerCriticalImpact(engine, target.x, target.y, target.id, focusSashSaved ? 'focus_sash' : 'ko');
    }
  }

  if (focusSashSaved) {
    engine.emitFloatingText(target.x, target.y - 54, '🎗️ ¡Banda Focus (1 HP)!', '#F43F5E', 1.2);
    engine.pushLog(`¡${target.name} aguantó con 1 HP gracias a su Banda Focus!`);
    engine.emitEvent({ type: 'item_trigger', x: target.x, y: target.y, wormId: target.id, text: 'focus_sash' });
  }

  if (attackerTeamId && attackerTeamId !== target.teamId) {
    creditDamage(engine, target, attackerTeamId, attacker?.id);

    // Grudge / Rencor: hitting the same enemy twice unlocks vendetta bonus!
    if (attacker && attacker.id !== target.id) {
      if (!target.hitByWormCounts) target.hitByWormCounts = {};
      const count = (target.hitByWormCounts[attacker.id] ?? 0) + 1;
      target.hitByWormCounts[attacker.id] = count;
      if (count >= 2 && target.grudgeTargetWormId !== attacker.id && target.hp > 0) {
        target.grudgeTargetWormId = attacker.id;
        engine.emitFloatingText(target.x, target.y - 68, '💢 ¡RENCOR!', '#EF4444', 1.15);
        engine.pushLog(`💢 ¡${target.name} le guarda Rencor a ${attacker.name} (+18% daño)!`);
        engine.emitEvent({ type: 'grudge', x: target.x, y: target.y, wormId: target.id });
        if (!engine.config.demoMode) {
          engine.spawnSpeechBubble(target, engine.dialogueRng.pick(GRUDGE_TRIGGER_QUIPS), 2.1);
        }
      }
    }

    // Team Legendary Bar charge!
    const isNoRng = Boolean(engine.config.disableRng || getSchemeById(engine.config.scheme).disableRng);
    if (!isNoRng && engine.config.legendaryEventEnabled !== false) {
      const aTeam = engine.teams.find((t) => t.id === attackerTeamId);
      if (aTeam) {
        envSys.chargeLegendaryBar(engine, aTeam, Math.round(hit.damage * 0.48) + (target.hp <= 0 ? 18 : 0));
      }
    }
  }

  // Friendly fire or a mine / falling rock: an enemy that hit it turns ago doesn't earn this KO
  if (attackerTeamId && attackerTeamId === target.teamId) {
    if (hit.damage > 0) creditDamage(engine, target, attackerTeamId, attacker?.id);
  } else if (!attackerTeamId) {
    dropStaleKoCredit(engine, target);
  }

  // Speech bubbles + humorous ticker on impacts!
  if (!engine.config.demoMode) {
    const isFriendlyFire = Boolean(
      attacker && attackerTeamId === target.teamId && attacker.id !== target.id,
    );
    const launchSpd = Math.hypot(target.vx, target.vy);
    if (isFriendlyFire) {
      engine.spawnSpeechBubble(target, engine.dialogueRng.pick(FRIENDLY_FIRE_QUIPS), 2.1);
      engine.emitEvent({ type: 'friendly_fire', x: target.x, y: target.y, wormId: target.id });
      engine.pushLog(
        formatTemplate(engine.dialogueRng.pick(TICKER_FRIENDLY_TEMPLATES), {
          attacker: attacker!.name,
          victim: target.name,
        }),
      );
    } else if (launchSpd > 330 && target.hp > 0) {
      engine.spawnSpeechBubble(target, engine.dialogueRng.pick(FLYING_PANIC_QUIPS), 1.9);
    } else if (target.hp > 0 && hit.damage >= 14) {
      engine.spawnSpeechBubble(target, engine.dialogueRng.pick(HURT_QUIPS), 1.9);
    }
    if (hit.effectivenessCategory === 'super') {
      engine.pushLog(
        formatTemplate(engine.dialogueRng.pick(TICKER_SUPER_EFFECTIVE_TEMPLATES), {
          attacker: attacker?.name ?? 'Ataque',
          victim: target.name,
          dmg: hit.damage,
        }),
      );
    }
  }

  // Dramatic Kill-Cam Slow-Mo: 1.1s on final match-winning KO, 0.45s on super-effective KO!
  const isLethalHit = prevHp > 0 && target.hp <= 0;
  const remainingEnemies = isLethalHit
    ? engine.worms.filter((w) => w.alive && w.hp > 0 && w.teamId !== attackerTeamId).length
    : -1;
  if (!engine.config.demoMode && isLethalHit) {
    if (remainingEnemies === 0 || hit.effectivenessCategory === 'super') {
      if (engine.killCamTimer <= 0) {
        engine.killCamPrevZoom = engine.camera.targetZoom;
      }
      engine.killCamTimer = remainingEnemies === 0 ? 1.1 : 0.45;
      engine.camera.targetZoom = Math.min(
        engine.camera.maxZoom,
        engine.killCamPrevZoom + (remainingEnemies === 0 ? 0.24 : 0.16) * engine.camera.viewScale,
      );
      engine.camera.follow(target.x, target.y, true);
      engine.emitEvent({ type: 'kill_cam', x: target.x, y: target.y, wormId: target.id });
    }
  }

  // Melee, dig and beam hits arrive without a weapon id: they belong to the shot in progress.
  // Mines, tombstones and falling rocks belong to nobody's weapon.
  const isHazard = !attacker && (attackType === 'neutral_mine' || !attackerTeamId);
  const effectiveWeapon = weaponId ?? engine.lastFiredWeaponId;
  if (isLethalHit && attacker && attackerTeamId && attackerTeamId !== target.teamId) {
    engine.shotEnemyKos += 1;
    if (engine.shotEnemyKos === 2) engine.stats.recordFeat(attackerTeamId, 'multiKo');
  }
  if (hit.damage > 0) {
    const aTeam = attackerTeamId ? engine.teamById.get(attackerTeamId) : undefined;
    const vTeam = engine.teamById.get(target.teamId);
    const wDef = getWeaponById(effectiveWeapon);
    engine.combatLog.unshift({
      id: engine.combatLogSeq++,
      turn: engine.turnMachine.turnCount,
      round: engine.turnMachine.roundCount,
      attackerName: attacker?.name ?? 'Entorno',
      attackerColor: aTeam?.color ?? '#94A3B8',
      victimName: target.name,
      victimColor: vTeam?.color ?? '#94A3B8',
      weaponName: isHazard ? hazardName(attackType) : wDef?.name ?? 'Impacto',
      damage: hit.damage,
      effectiveness: hit.effectivenessCategory,
      ko: isLethalHit,
    });
    if (engine.combatLog.length > 40) engine.combatLog.pop();
  }
  if (isLethalHit && attackerTeamId && attackerTeamId !== target.teamId && !engine.config.demoMode) {
    const multiKo = engine.skillshots.recordEnemyKo();
    if (multiKo) {
      engine.emitFloatingText(target.x, target.y - 64, multiKo.labelEs, multiKo.color, 1.28);
      engine.pushLog(multiKo.labelEs);
      engine.emitEvent({ type: 'skillshot', x: target.x, y: target.y, text: multiKo.labelEs, color: multiKo.color, value: multiKo.xpBonus });
    }
  }
  engine.stats.recordDamage(
    attackerTeamId,
    attacker?.id,
    target.teamId,
    hit.damage,
    hit.effectivenessCategory === 'super',
    attacker?.ownerPlayerId,
    isHazard ? undefined : effectiveWeapon,
  );
  if (attacker && attackerTeamId !== target.teamId && hit.damage > 0) {
    const aTeam = engine.teamById.get(attacker.teamId);
    const bestBefore = engine.stats.bestShot;
    engine.stats.recordShotHighlight(
      {
        wormName: attacker.name,
        skinId: attacker.skinId,
        teamColor: aTeam?.color ?? '#FACC15',
        weaponId: effectiveWeapon,
        damage: hit.damage,
        kills: isLethalHit ? engine.shotEnemyKos : 0,
        turn: engine.turnMachine.turnCount,
        x: attacker.x,
        y: attacker.y,
        aimAngle: attacker.aimAngle,
        facing: attacker.facing,
        power: engine.lastFiredPower,
      },
      isLethalHit && remainingEnemies === 0,
    );
    if (engine.stats.bestShot !== bestBefore) engine.promoteShotReplay(attacker.id);
  }

  const typeColor =
    attackType && attackType !== 'neutral_mine'
      ? TYPE_META[attackType]?.color
      : undefined;
  const dmgColor =
    hit.effectivenessCategory === 'super'
      ? '#FACC15'
      : hit.effectivenessCategory === 'weak' || hit.effectivenessCategory === 'immune'
        ? '#94A3B8'
        : typeColor ?? '#FFFFFF';
  engine.emitFloatingText(
    target.x,
    target.y - 24,
    `-${hit.damage}`,
    dmgColor,
    hit.effectivenessCategory === 'super' ? 1.4 : 1.12,
  );
  // Damage breakdown: when several systems stacked on a real hit, say which (teaches the deep game)
  const breakdown = damageBreakdownText(hit);
  if (breakdown) engine.emitFloatingText(target.x, target.y + 8, breakdown, '#E2E8F0', 0.66);

  if (hit.grudgeTriggered) {
    engine.emitFloatingText(target.x, target.y - 76, '💢 ¡VENGANZA!', '#EF4444', 1.0);
  }
  if (hit.tombstoneCover) {
    engine.emitFloatingText(target.x, target.y - 72, '🪦 Cobertura', '#CBD5E1', 0.85);
  } else if (hit.bushCover) {
    engine.emitFloatingText(target.x, target.y - 72, '🌿 Cobertura', '#4ADE80', 0.85);
  }

  if (hit.effectivenessLabel) {
    engine.emitFloatingText(
      target.x,
      target.y - 44,
      hit.effectivenessLabel,
      hit.effectivenessCategory === 'super' ? '#FDE047' : '#CBD5E1',
      hit.effectivenessCategory === 'super' ? 1.18 : 0.92,
    );
  } else if (hit.effectivenessCategory === 'super') {
    engine.emitFloatingText(target.x, target.y - 44, `⚡ ¡SÚPER EFICAZ! ×${hit.typeMultiplier}`, '#4ADE80', 1.22);
  } else if (hit.effectivenessCategory === 'weak') {
    engine.emitFloatingText(target.x, target.y - 44, `↓ Poco eficaz ×${hit.typeMultiplier}`, '#94A3B8', 0.92);
  } else if (hit.effectivenessCategory === 'immune') {
    engine.emitFloatingText(target.x, target.y - 44, `Resiste ×${hit.typeMultiplier}`, '#E2E8F0', 1.1);
  }

  if (hit.passiveTriggered) {
    engine.emitFloatingText(target.x, target.y - 60, hit.passiveTriggered, '#38BDF8', 0.85);
  }

  if (hit.appliedStatus) {
    CombatResolver.applyStatus(
      target,
      hit.appliedStatus,
      attackerTeamId,
      engine.turnMachine.turnCount,
    );
    const stLabel =
      hit.appliedStatus === 'burn'
        ? '¡QUEMADO!'
        : hit.appliedStatus === 'poison'
          ? '¡ENVENENADO!'
          : '¡PARALIZADO!';
    const stColor =
      hit.appliedStatus === 'burn'
        ? '#FB923C'
        : hit.appliedStatus === 'poison'
          ? '#C084FC'
          : '#FACC15';
    engine.emitFloatingText(target.x, target.y - 54, stLabel, stColor, 0.95);
    engine.emitEvent({
      type: 'status_apply',
      statusKind: hit.appliedStatus,
      x: target.x,
      y: target.y,
      wormId: target.id,
    });
  }

  engine.emitEvent({
    type: 'damage',
    x: target.x,
    y: target.y,
    value: hit.damage,
    wormId: target.id,
    skinId: target.skinId,
    effectiveness: hit.effectivenessCategory,
    text: breakdown ?? undefined,
    teamId: attackerTeamId,
  });
}

/**
 * One short line listing the multipliers of a hit ("×1.75 Tipo · +25% Vidasfera · +15% Perfecto"),
 * only when the hit is worth reading (≥12 HP) and more than one system stacked. Max 3 entries.
 */
export function damageBreakdownText(hit: BlastHitResult): string | null {
  const factors = hit.factors ?? [];
  if (hit.damage < 12 || factors.length < 2) return null;
  return factors.slice(0, 3).join(' · ');
}

/**
 * Critical impact: a 60–90 ms freeze plus a short camera punch-in on the spot. Presentation only
 * (hitstop never advances the fixed-step simulation), so replays and online results are unchanged.
 */
export function triggerCriticalImpact(
  engine: GameEngine,
  x: number,
  y: number,
  wormId: string | undefined,
  reason: 'ko' | 'focus_sash' | 'ring_out',
): void {
  if (engine.config.demoMode) return;
  const dur = reason === 'focus_sash' ? 0.07 : 0.088;
  if (dur > engine.hitstopTimer) engine.hitstopTimer = dur;
  engine.camera.punchZoom(reason === 'focus_sash' ? 0.05 : 0.08, x, y);
  engine.emitEvent({ type: 'critical_impact', x, y, wormId, text: reason });
}
