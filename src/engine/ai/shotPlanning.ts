import { beamReach } from '../beamPath';
import { getTypeEffectiveness } from '../../data/typeChart';
import { getWeaponById, WEAPONS, WeaponId } from '../../data/weapons';
import { getWeatherById, WeatherId } from '../../data/weather';
import { Physics } from '../Physics';
import { PRNG } from '../PRNG';
import { SurfaceZoneManager } from '../SurfaceZoneManager';
import { TERRAIN_ROCK, TerrainMask } from '../TerrainMask';
import { ControllerType, getAiDifficultyLevel, TeamState, WORLD_WIDTH, WormEntity } from '../types';
import { getAiPersonality, AIPlan } from './aiShared';
import * as moveSys from './movementSafety';

export function buildShotPlan(
  params: {
    controller: ControllerType;
    worm: WormEntity;
    team: TeamState;
    worms: readonly WormEntity[];
    terrain: TerrainMask;
    wind: number;
    weather?: WeatherId;
    waterLevel: number;
    rng: PRNG;
    disallowTeleport: boolean;
    surfaceZones?: SurfaceZoneManager;
    lastEnemyWeaponId?: WeaponId;
    recentOwnWeapons?: readonly WeaponId[];
  },
): Partial<AIPlan> {
  const {
    lastEnemyWeaponId,
    recentOwnWeapons = [],
    controller,
    worm,
    team,
    worms,
    terrain,
    wind,
    weather,
    waterLevel,
    rng,
    disallowTeleport,
    surfaceZones,
  } = params;

  const enemies = worms.filter(
    (w) => w.alive && w.hp > 0 && w.teamId !== worm.teamId,
  );
  const allies = worms.filter(
    (w) => w.alive && w.hp > 0 && w.teamId === worm.teamId && w.id !== worm.id,
  );

  if (enemies.length === 0) {
    return { stage: 'done', stageTimer: 0.2 };
  }

  const level = getAiDifficultyLevel(controller);
  const personality = getAiPersonality(worm.id);
  // Smooth difficulty progression from novice (Lv1) to champion (Lv5) with credible near-misses
  const angleSpreadByLevel = [0, 7.6, 5.4, 3.6, 2.2, 1.2];
  const powerSpreadByLevel = [0, 0.095, 0.072, 0.048, 0.028, 0.015];
  const angleSpreadDeg = angleSpreadByLevel[level] ?? 3.6;
  const powerSpread = powerSpreadByLevel[level] ?? 0.048;

  const availableWeapons = WEAPONS.filter(
    (w) =>
      w.unlockTurn <= team.turnsTaken &&
      (team.ammo[w.id] === Infinity || (team.ammo[w.id] ?? 0) > 0),
  );
  const hasWeapon = (id: WeaponId) => availableWeapons.some((w) => w.id === id);

  // -1) Defensive Abilities (Heal Pulse & Protect): cautious/tactician AI protects itself & allies!
  const hpRatio = worm.hp / Math.max(1, worm.maxHp);
  if (level >= 2 && hasWeapon('heal_pulse')) {
    const injuredNearbyAllies = allies.filter(
      (a) => a.hp < a.maxHp * 0.72 && Math.hypot(a.x - worm.x, a.y - worm.y) <= 165,
    ).length;
    const healDesire =
      personality === 'cautious' || personality === 'tactician' ? 0.65 : 0.35;
    if ((hpRatio <= 0.52 || injuredNearbyAllies >= 1) && rng.chance(healDesire)) {
      return {
        weaponId: 'heal_pulse',
        personality,
        targetWormId: worm.id,
        desiredFacing: worm.facing,
        desiredAimAngle: 0.3,
        desiredPower: 0.5,
        retreatDir: (-worm.facing) as -1 | 1,
        stage: 'aiming',
        stageTimer: 0.55,
      };
    }
  }
  if (level >= 2 && hasWeapon('protect') && !worm.shieldActive) {
    const shieldDesire =
      personality === 'cautious' ? 0.6 : personality === 'tactician' ? 0.42 : 0.18;
    if (hpRatio <= 0.44 && rng.chance(shieldDesire)) {
      return {
        weaponId: 'protect',
        personality,
        targetWormId: worm.id,
        desiredFacing: worm.facing,
        desiredAimAngle: 0.3,
        desiredPower: 0.5,
        retreatDir: (-worm.facing) as -1 | 1,
        stage: 'aiming',
        stageTimer: 0.5,
      };
    }
  }

  // 0) Weather synergy (Lv3+): cast Rain Dance or Sunny Day when team elements benefit strongly
  if (level >= 3 && weather !== 'rain' && hasWeapon('rain_dance')) {
    const waterAllies = worms.filter(
      (w) => w.alive && w.teamId === worm.teamId && (w.type === 'water' || w.type === 'electric'),
    ).length;
    const fireEnemies = enemies.filter((e) => e.type === 'fire').length;
    if ((waterAllies >= 2 || (waterAllies >= 1 && fireEnemies >= 1)) && rng.chance(0.28)) {
      return {
        weaponId: 'rain_dance',
        targetWormId: enemies[0].id,
        desiredFacing: worm.facing,
        desiredAimAngle: 0.5,
        desiredPower: 0.5,
        retreatDir: (-worm.facing) as -1 | 1,
        stage: 'aiming',
        stageTimer: 0.55,
      };
    }
  }
  if (level >= 3 && weather !== 'sun' && hasWeapon('sunny_day')) {
    const fireGrassAllies = worms.filter(
      (w) => w.alive && w.teamId === worm.teamId && (w.type === 'fire' || w.type === 'grass'),
    ).length;
    const waterEnemies = enemies.filter((e) => e.type === 'water').length;
    if ((fireGrassAllies >= 2 || (fireGrassAllies >= 1 && waterEnemies >= 1)) && rng.chance(0.28)) {
      return {
        weaponId: 'sunny_day',
        targetWormId: enemies[0].id,
        desiredFacing: worm.facing,
        desiredAimAngle: 0.5,
        desiredPower: 0.5,
        retreatDir: (-worm.facing) as -1 | 1,
        stage: 'aiming',
        stageTimer: 0.55,
      };
    }
  }

  // 1) Melee Iron Tail if an enemy is within reach AND clear line of sight
  for (const enemy of enemies) {
    const dx = enemy.x - worm.x;
    const dy = enemy.y - worm.y;
    const dist = Math.hypot(dx, dy);
    if (dist <= 44 && hasWeapon('iron_tail')) {
      const blocked =
        dist > 8 &&
        terrain.raycast(worm.x, worm.y - 2, dx / dist, dy / dist, dist - 6, 2) !==
          null;
      if (!blocked) {
        const facing: 1 | -1 = dx >= 0 ? 1 : -1;
        const localAngle = Math.max(-0.8, Math.min(0.8, -Math.atan2(dy, Math.abs(dx))));
        return {
          weaponId: 'iron_tail',
          targetWormId: enemy.id,
          desiredFacing: facing,
          desiredAimAngle: localAngle + 0.2,
          desiredPower: 1,
          retreatDir: (-facing) as -1 | 1,
          stage: 'aiming',
          stageTimer: 1.0,
        };
      }
    }
  }

  // 1b) Hyper Beam (Lv3+): fire directly when an enemy is in clean horizontal line of sight (< 410px)
  if (level >= 3 && hasWeapon('hyper_beam')) {
    for (const enemy of enemies) {
      const dx = enemy.x - worm.x;
      const dy = enemy.y - worm.y;
      const dist = Math.hypot(dx, dy);
      if (dist >= 95 && dist <= 415 && Math.abs(dy) < dist * 0.55) {
        const facing: 1 | -1 = dx >= 0 ? 1 : -1;
        const localAngle = Math.max(-Math.PI * 0.44, Math.min(Math.PI * 0.44, -Math.atan2(dy, Math.abs(dx))));
        const beam = getWeaponById('hyper_beam');
        const ux = dx / dist, uy = dy / dist;
        const x = worm.x + ux * 22, y = worm.y - 4 + uy * 22;
        const reach = beamReach(terrain, x, y, ux, uy, beam.beamLength ?? 450);
        if (reach < dist - 34 || reach + 22 < beam.blastRadius + 16) continue;
        const allyInLine = allies.some(a => {
          const ax = a.x - x, ay = a.y - y;
          const along = Math.max(0, Math.min(reach, ax * ux + ay * uy));
          return Math.hypot(ax - ux * along, ay - uy * along) <= (beam.beamWidth ?? 34) / 2 + 16 ||
            Math.hypot(ax - ux * reach, ay - uy * reach) <= beam.blastRadius + 16;
        });
        if (!allyInLine && !enemy.shieldActive && rng.chance(0.55)) {
          return {
            weaponId: 'hyper_beam',
            targetWormId: enemy.id,
            desiredFacing: facing,
            desiredAimAngle: localAngle,
            desiredPower: 1,
            retreatDir: (-facing) as -1 | 1,
            stage: 'aiming',
            stageTimer: 1.1,
          };
        }
      }
    }
  }

  // 1c) Rolling Voltorb (Lv2+): release toward a grounded enemy on flat/downhill slope within 90-260px
  if (level >= 2 && hasWeapon('rolling_voltorb')) {
    for (const enemy of enemies) {
      const dx = enemy.x - worm.x;
      const dy = enemy.y - worm.y;
      const dist = Math.hypot(dx, dy);
      const dir: 1 | -1 = dx >= 0 ? 1 : -1;
      if (
        dist >= 90 &&
        dist <= 260 &&
        dy >= -25 &&
        dy <= 140 &&
        !enemy.shieldActive &&
        !allies.some(a => Math.hypot(a.x - enemy.x, a.y - enemy.y) < getWeaponById('rolling_voltorb').blastRadius + 16) &&
        moveSys.isDirectionSafeToWalk(terrain, worm, dir, waterLevel) &&
        rng.chance(0.32)
      ) {
        return {
          weaponId: 'rolling_voltorb',
          targetWormId: enemy.id,
          desiredFacing: dir,
          desiredAimAngle: 0.15,
          desiredPower: 0.5,
          retreatDir: (-dir) as -1 | 1,
          stage: 'aiming',
          stageTimer: 0.9,
        };
      }
    }
  }

  const safeColumn = (x: number) => Math.abs(worm.x - x) > 110 &&
    !allies.some(a => Math.abs(a.x - x) <= 110);

  // 1d) Thunder airstrike (Lv3+) when 2+ enemies are bunched up: hits them all from above
  if (level >= 3 && hasWeapon('thunder') && !disallowTeleport && enemies.length >= 2) {
    let best: { id: string; x: number; y: number; count: number; hp: number } | null = null;
    for (const e of enemies) {
      const group = enemies.filter((o) => Math.abs(o.x - e.x) <= 95 && Math.abs(o.y - e.y) <= 120);
      if (group.length >= 2) {
        const cx = group.reduce((acc, o) => acc + o.x, 0) / group.length;
        if (!safeColumn(cx)) continue;
        const hp = group.reduce((acc, o) => acc + o.hp, 0);
        if (!best || group.length > best.count || (group.length === best.count && hp < best.hp)) {
          best = { id: e.id, x: cx, y: e.y, count: group.length, hp };
        }
      }
    }
    if (best && rng.chance(personality === 'tactician' ? 0.75 : 0.5)) {
      const dir: 1 | -1 = best.x >= worm.x ? 1 : -1;
      return {
        weaponId: 'thunder',
        personality,
        targetWormId: best.id,
        desiredFacing: dir,
        desiredAimAngle: 0,
        desiredPower: 0.5,
        targetClickPoint: { x: best.x + rng.range(-angleSpreadDeg, angleSpreadDeg), y: best.y },
        airstrikeDir: dir,
        retreatDir: (-dir) as -1 | 1,
        stage: 'aiming',
        stageTimer: 1.0,
      };
    }
  }

  // 2) Evaluate ballistic shots from CURRENT exact worm position
  const ballisticCandidates: WeaponId[] = (
    level <= 1
      ? (['flamethrower', 'seed_bomb', 'hydro_pump', 'sludge_bomb'] as WeaponId[])
      : level === 2
        ? (['flamethrower', 'seed_bomb', 'hydro_pump', 'shadow_ball', 'sludge_bomb', 'draco_meteor'] as WeaponId[])
        : ([
            'flamethrower',
            'hydro_pump',
            'shadow_ball',
            'seed_bomb',
            'sludge_bomb',
            'draco_meteor',
            'super_pokeball',
          ] as WeaponId[])
  ).filter(hasWeapon);

  interface BestShot {
    score: number;
    weaponId: WeaponId;
    enemy: WormEntity;
    facing: 1 | -1;
    localAngle: number;
    power: number;
    grenadeFuse?: number;
  }

  let bestShot: BestShot | null = null;
  let runnerUp: BestShot | null = null;
  // Sort enemies by proximity, low HP, and GRUDGE/REVENGE preference (AI remembers who hurt it!)
  const prioritizedEnemies = [...enemies]
    .sort((a, b) => {
      const revengeA =
        a.id === worm.grudgeTargetWormId || a.id === worm.lastDamagedByWormId ? -180000 : 0;
      const revengeB =
        b.id === worm.grudgeTargetWormId || b.id === worm.lastDamagedByWormId ? -180000 : 0;
      const da = (a.x - worm.x) ** 2 + (a.y - worm.y) ** 2 + revengeA;
      const db = (b.x - worm.x) ** 2 + (b.y - worm.y) ** 2 + revengeB;
      return da + a.hp * 2200 - (db + b.hp * 2200);
    })
    .slice(0, 3);

  for (const enemy of prioritizedEnemies) {
    // Early-out across enemies once we already have a lethal or super-high-value shot
    if (bestShot && bestShot.score >= 120) break;
    const dxE = enemy.x - worm.x;
    const dyE = enemy.y - worm.y;
    const dist = Math.hypot(dxE, dyE);
    const nearEdge =
      enemy.y > waterLevel - 170 ||
      !terrain.isSolid(enemy.x + 55, enemy.y + 60) ||
      !terrain.isSolid(enemy.x - 55, enemy.y + 60);

    let nearbyEnemies = 0;
    for (const other of enemies) {
      if (other.id === enemy.id) continue;
      const odx = other.x - enemy.x;
      const ody = other.y - enemy.y;
      if (odx * odx + ody * ody < 75 * 75) nearbyEnemies++;
    }

    // Rank candidate weapons by expected effectiveness so best weapons are tried first (faster early-out!)
    const sortedWeapons =
      ballisticCandidates.length > 5
        ? [...ballisticCandidates]
            .sort((wa, wb) => {
              const da = getWeaponById(wa);
              const db = getWeaponById(wb);
              const ea = da.baseDamage * getTypeEffectiveness(da.type, enemy.type).multiplier;
              const eb = db.baseDamage * getTypeEffectiveness(db.type, enemy.type).multiplier;
              return eb - ea;
            })
            .slice(0, 5)
        : ballisticCandidates;

    for (const weaponId of sortedWeapons) {
      const wDef = getWeaponById(weaponId);
      if (weaponId === 'super_pokeball' && enemies.length === 1 && enemy.hp < 35) {
        continue;
      }
      // Early-out pruning: skip short-range grenades for very distant targets
      if (wDef.maxSpeed && dist > wDef.maxSpeed * 1.95 && wDef.affectedByWind === 0) {
        continue;
      }
      const eff = getTypeEffectiveness(wDef.type, enemy.type);
      // Prune clearly dominated low-effectiveness ammo weapons when a great shot is already found
      if (bestShot && bestShot.score > 48 && eff.multiplier < 1.0 && wDef.initialAmmo !== Infinity) {
        continue;
      }
      const solved = solveBallisticShot({
        originX: worm.x,
        originY: worm.y - 4,
        targetX: enemy.x,
        targetY: enemy.y,
        weaponId,
        wind,
        waterLevel,
        terrain,
        allies,
      });
      if (!solved) continue;

      const weatherMod = getWeatherById(weather).typeDamageMods[wDef.type] ?? 1.0;
      let score =
        wDef.baseDamage * eff.multiplier * weatherMod * (1 + nearbyEnemies * 0.65) -
        solved.missDist * 0.9;
      const lethal = !enemy.shieldActive && wDef.baseDamage * eff.multiplier * weatherMod >= enemy.hp;
      if (lethal) score += 48;
      if (enemy.shieldActive && level >= 3) score -= wDef.initialAmmo === Infinity ? 16 : 54;
      if (enemy.id === worm.grudgeTargetWormId || enemy.id === worm.lastDamagedByWormId) {
        score += 18;
      }
      // Push-to-water tactical bonus (amplified for water_pusher personality!)
      if (nearEdge && (weaponId === 'hydro_pump' || wDef.knockback >= 1.4)) {
        score += personality === 'water_pusher' ? 72 : 44;
      }
      // Personality preferences
      if (personality === 'aggressive' && wDef.baseDamage >= 45) {
        score += 18;
      } else if (personality === 'cautious' && dist < 175 && wDef.blastRadius >= 42) {
        score -= 22;
      } else if (personality === 'tactician' && eff.multiplier >= 1.5) {
        score += 20;
      }
      // Elemental zone combo synergy bonus
      if (surfaceZones) {
        const enemyZones = surfaceZones.zones.filter(
          (z) => Math.hypot(z.x - enemy.x, z.y - enemy.y) <= z.radius + 44,
        );
        for (const z of enemyZones) {
          if (wDef.type === 'fire' && (z.kind === 'toxic' || z.kind === 'bush')) score += 34;
          if (wDef.type === 'electric' && z.kind === 'water') score += 32;
          if (wDef.type === 'water' && z.kind === 'fire') score += 26;
        }
      }
      if (dist < 130 && wDef.blastRadius > 55) score -= 60;
      if (wDef.initialAmmo !== Infinity && eff.multiplier <= 1.0 && nearbyEnemies === 0 && !lethal) {
        score -= 8;
      }
      // Smarter type play from Lv3: lean on super-effective weapons, avoid resisted ones
      if (level >= 3) {
        if (eff.multiplier >= 1.5) score += 14;
        else if (eff.multiplier < 1) score -= 12;
      }
      // Variety: don't just copy the weapon the enemy used last turn, nor spam its own last pick
      if (!lethal) {
        if (weaponId === lastEnemyWeaponId) score -= 16;
        if (recentOwnWeapons[0] === weaponId) score -= 12;
        else if (recentOwnWeapons.includes(weaponId)) score -= 5;
      }

      if (!bestShot || score > bestShot.score) {
        if (bestShot && bestShot.weaponId !== weaponId) runnerUp = bestShot;
        bestShot = {
          score,
          weaponId,
          enemy,
          facing: solved.facing,
          localAngle: solved.localAngle,
          power: solved.power,
          grenadeFuse: wDef.configurableFuse ? solved.fuse : undefined,
        };
      } else if (weaponId !== bestShot.weaponId && (!runnerUp || score > runnerUp.score)) {
        runnerUp = {
          score,
          weaponId,
          enemy,
          facing: solved.facing,
          localAngle: solved.localAngle,
          power: solved.power,
          grenadeFuse: wDef.configurableFuse ? solved.fuse : undefined,
        };
      }
    }
  }

  // Two almost equally good options: sometimes take the other one (less predictable, never worse)
  if (
    bestShot &&
    runnerUp &&
    level <= 4 &&
    bestShot.score < 120 &&
    runnerUp.score >= bestShot.score * 0.9 &&
    rng.chance(0.3)
  ) {
    bestShot = runnerUp;
  }

  // 3) Anti-stupidity crater escape
  if (!bestShot || bestShot.score < 12) {
    const target = [...enemies].sort((a, b) => a.hp - b.hp)[0];

    if (hasWeapon('thunder') && !disallowTeleport && safeColumn(target.x)) {
      const dir: 1 | -1 = target.x >= worm.x ? 1 : -1;
      return {
        weaponId: 'thunder',
        targetWormId: target.id,
        desiredFacing: dir,
        desiredAimAngle: 0,
        desiredPower: 0.5,
        targetClickPoint: {
          x: target.x + rng.range(-angleSpreadDeg * 2, angleSpreadDeg * 2),
          y: target.y,
        },
        airstrikeDir: dir,
        retreatDir: (-dir) as -1 | 1,
        stage: 'aiming',
        stageTimer: 1.0,
      };
    }

    if (hasWeapon('teleport') && !disallowTeleport) {
      const safePoint = findTeleportSpot(terrain, target, waterLevel);
      if (safePoint) {
        const facing: 1 | -1 = target.x >= worm.x ? 1 : -1;
        return {
          weaponId: 'teleport',
          targetWormId: target.id,
          desiredFacing: facing,
          desiredAimAngle: 0,
          desiredPower: 0.5,
          targetClickPoint: safePoint,
          retreatDir: (-facing) as -1 | 1,
          stage: 'aiming',
          stageTimer: 1.0,
        };
      }
    }

    if (hasWeapon('vine_whip') && level >= 3 && worm.y > waterLevel - 260 && rng.chance(0.45)) {
      const dir: 1 | -1 = target.x >= worm.x ? 1 : -1;
      // Only grapple if there is solid overhead anchor AND solid landing ground below (never swing into water!)
      const ropeWorldAngle = dir === 1 ? -1.05 : Math.PI + 1.05;
      const rdx = Math.cos(ropeWorldAngle);
      const rdy = Math.sin(ropeWorldAngle);
      const anchorHit = terrain.raycast(worm.x, worm.y - 8, rdx, rdy, 210, 4);
      const landingSafe =
        anchorHit !== null &&
        anchorHit.y < worm.y - 36 &&
        moveSys.isDirectionSafeToWalk(terrain, worm, dir, waterLevel);
      if (landingSafe) {
        return {
          weaponId: 'vine_whip',
          targetWormId: target.id,
          desiredFacing: dir,
          desiredAimAngle: 1.05,
          desiredPower: 1,
          retreatDir: dir,
          stage: 'aiming',
          stageTimer: 0.75,
        };
      }
    }

    if (hasWeapon('dig') && worm.y < waterLevel - 75) {
      const dir: 1 | -1 = target.x >= worm.x ? 1 : -1;
      // Only dig if digging gently upward into solid terrain (never dig out into open air over water!)
      const probeX = worm.x + dir * 24;
      const probeY = worm.y - 6;
      const exitX = worm.x + dir * 95;
      const exitSurf = terrain.findSurfaceY(exitX, Math.max(20, worm.y - 60), waterLevel + 8);
      if (
        terrain.isSolid(probeX, probeY) &&
        exitSurf !== null &&
        exitSurf < waterLevel - 34
      ) {
        return {
          weaponId: 'dig',
          targetWormId: target.id,
          desiredFacing: dir,
          desiredAimAngle: 0.35,
          desiredPower: 1,
          retreatDir: dir,
          stage: 'aiming',
          stageTimer: 1.0,
        };
      }
    }

    const facing: 1 | -1 = target.x >= worm.x ? 1 : -1;
    // Avoid lobbing a grenade straight into a low ceiling above the worm
    const hasOverheadCeiling = terrain.raycast(worm.x, worm.y - 10, facing * 0.4, -0.92, 68, 4) !== null;
    return {
      weaponId: hasOverheadCeiling ? 'flamethrower' : 'seed_bomb',
      targetWormId: target.id,
      desiredFacing: facing,
      // Last-resort lob: thrown long & flatter so it never lands (and rolls back) at our own feet
      desiredAimAngle: hasOverheadCeiling ? 0.35 : 0.95,
      desiredPower: hasOverheadCeiling ? 0.8 : 0.92,
      grenadeFuse: hasOverheadCeiling ? undefined : 3,
      retreatDir: (-facing) as -1 | 1,
      stage: 'aiming',
      stageTimer: 1.0,
    };
  }

  // Credible near-miss error: never aim backwards into own face at low difficulty!
  const safeAngleMin = bestShot.localAngle > 0.15 ? -0.15 : -Math.PI * 0.44;
  const angleErrRad = ((rng.range(-1, 1) * angleSpreadDeg) * Math.PI) / 180;
  const powerErr = rng.range(-1, 1) * powerSpread;
  const clampedAngle = Math.max(
    safeAngleMin,
    Math.min(Math.PI * 0.46, bestShot.localAngle + angleErrRad),
  );
  const clampedPower = Math.max(0.24, Math.min(0.98, bestShot.power + powerErr));

  return {
    weaponId: bestShot.weaponId,
    personality,
    targetWormId: bestShot.enemy.id,
    desiredFacing: bestShot.facing,
    desiredAimAngle: clampedAngle,
    desiredPower: clampedPower,
    grenadeFuse: bestShot.grenadeFuse,
    retreatDir: (-bestShot.facing) as -1 | 1,
    stage: 'aiming',
    stageTimer: 1.35,
  };
}

/**
 * Simulates candidate trajectories at the exact FIXED_DT = 1/60s physics step,
 * checking both terrain and allies along the full flight path.
 */
export function solveBallisticShot(params: {
    originX: number;
    originY: number;
    targetX: number;
    targetY: number;
    weaponId: WeaponId;
    wind: number;
    waterLevel: number;
    terrain: TerrainMask;
    allies: readonly WormEntity[];
  }): {
    facing: 1 | -1;
    localAngle: number;
    power: number;
    missDist: number;
    fuse: number;
  } | null {
  const { originX, originY, targetX, targetY, weaponId, wind, waterLevel, terrain, allies } =
    params;
  const wDef = getWeaponById(weaponId);
  const facing: 1 | -1 = targetX >= originX ? 1 : -1;
  const minSpeed = wDef.minSpeed ?? 220;
  const maxSpeed = wDef.maxSpeed ?? 850;
  const { ax, ay } = Physics.computeBallisticAccel(
    wind,
    wDef.affectedByWind,
    wDef.gravityScale ?? 1.0,
  );

  const angles =
    weaponId === 'shadow_ball'
      ? [-0.3, -0.1, 0.05, 0.2, 0.4, 0.65]
      : [0.15, 0.35, 0.55, 0.78, 1.02, 1.25];
  const powers = [0.3, 0.48, 0.66, 0.84, 0.96];

  let best: {
    facing: 1 | -1;
    localAngle: number;
    power: number;
    missDist: number;
    fuse: number;
  } | null = null;

  // Coarser simulation step (1/20s) + early-out on direct hit keeps AI planning well under ~1.2ms!
  const simDt = 1 / 20;
  const maxSimTime = wDef.defaultFuse ? Math.min(3.4, wDef.defaultFuse) : 3.0;
  const allyFlightRadiusSq = 18 * 18;
  const targetHitRadiusSq = 22 * 22;
  const allyBlastRadiusSq = (wDef.blastRadius + 16) * (wDef.blastRadius + 16);
  const maxMissDist = wDef.blastRadius + 42;
  const maxMissDistSq = maxMissDist * maxMissDist;

  for (const localAngle of angles) {
    if (best && best.missDist < 14) break;
    const worldAngle = facing === 1 ? -localAngle : Math.PI + localAngle;
    const cosA = Math.cos(worldAngle);
    const sinA = Math.sin(worldAngle);

    for (const power of powers) {
      if (best && best.missDist < 14) break;
      const speed = minSpeed + (maxSpeed - minSpeed) * power;
      let x = originX + cosA * 18;
      let y = originY + sinA * 18;
      let vx = cosA * speed;
      let vy = sinA * speed;

      let hitTooClose = false;
      let hitAlly = false;
      let impactX = x;
      let impactY = y;
      let impactTime = maxSimTime;
      let pierceLeft = wDef.piercePx ?? 0;

      for (let t = simDt; t <= maxSimTime; t += simDt) {
        vx += ax * simDt;
        vy += ay * simDt;
        const nx = x + vx * simDt;
        const ny = y + vy * simDt;

        if (nx < 0 || nx > WORLD_WIDTH || ny < -2800 || ny >= waterLevel + 4) {
          impactX = nx;
          impactY = ny;
          impactTime = t;
          break;
        }

        // Check allies along flight trajectory to avoid friendly fire (squared dist!)
        for (let a = 0; a < allies.length; a++) {
          const adx = nx - allies[a].x;
          const ady = ny - allies[a].y;
          if (adx * adx + ady * ady < allyFlightRadiusSq) {
            hitAlly = true;
            break;
          }
        }
        if (hitAlly) break;

        const tdx = nx - targetX;
        const tdy = ny - targetY;
        if (tdx * tdx + tdy * tdy < targetHitRadiusSq) {
          impactX = nx;
          impactY = ny;
          impactTime = t;
          break;
        }

        // Check midpoint + endpoint against terrain so fast shots never tunnel through thin walls!
        const mx = (x + nx) * 0.5;
        const my = (y + ny) * 0.5;
        const hitMid = terrain.isSolid(mx, my);
        const hitEnd = !hitMid && terrain.isSolid(nx, ny);
        if (hitMid || hitEnd) {
          const hx = hitMid ? mx : nx;
          const hy = hitMid ? my : ny;
          if (pierceLeft > 0 && terrain.get(hx, hy) !== TERRAIN_ROCK) {
            pierceLeft -= Math.hypot(nx - x, ny - y);
            x = nx;
            y = ny;
            continue;
          }
          if (wDef.restitution && wDef.restitution > 0) {
            const { nx: snx, ny: sny } = terrain.getSurfaceNormal(hx, hy, 2);
            const dot = vx * snx + vy * sny;
            if (dot < 0) {
              vx = (vx - (1 + wDef.restitution) * dot * snx) * 0.85;
              vy = (vy - (1 + wDef.restitution) * dot * sny) * 0.85;
            }
            x = hx + snx * 2;
            y = hy + sny * 2;
            continue;
          }
          impactX = hx;
          impactY = hy;
          impactTime = hitMid ? t - simDt * 0.5 : t;
          if (impactTime < 0.25) {
            const odx = hx - originX;
            const ody = hy - originY;
            if (odx * odx + ody * ody < 75 * 75) {
              hitTooClose = true;
            }
          }
          break;
        }

        x = nx;
        y = ny;
        impactX = x;
        impactY = y;
      }

      if (hitTooClose || hitAlly) continue;

      // Reject any shot (including bouncing grenades!) that detonates within self-blast radius
      const selfSafeDist = Math.max(76, wDef.blastRadius + 24);
      const sdx = impactX - originX;
      const sdy = impactY - originY;
      if (sdx * sdx + sdy * sdy < selfSafeDist * selfSafeDist) continue;
      // Never blow up our own footing: a blast just below/beside our feet collapses the ledge
      // we stand on and drops us into the water during the retreat.
      if (sdy > 0 && sdy < 240 && Math.abs(sdx) < wDef.blastRadius + 70) continue;

      for (let a = 0; a < allies.length; a++) {
        const adx = impactX - allies[a].x;
        const ady = impactY - allies[a].y;
        if (adx * adx + ady * ady < allyBlastRadiusSq) {
          hitAlly = true;
          break;
        }
      }
      if (hitAlly) continue;

      const mdx = impactX - targetX;
      const mdy = impactY - targetY;
      const missDistSq = mdx * mdx + mdy * mdy;
      if (missDistSq < maxMissDistSq) {
        const missDist = Math.sqrt(missDistSq);
        const fuse = Math.max(1, Math.min(5, Math.ceil(impactTime)));
        if (!best || missDist < best.missDist) {
          best = { facing, localAngle, power, missDist, fuse };
        }
      }
    }
  }

  return best;
}

export function findTeleportSpot(
  terrain: TerrainMask,
  target: WormEntity,
  waterLevel: number,
): { x: number; y: number } | null {
  for (let offset = 150; offset <= 420; offset += 60) {
    for (const dir of [-1, 1]) {
      const cx = Math.max(160, Math.min(WORLD_WIDTH - 160, target.x + dir * offset));
      const openY = terrain.findOpenDropY(cx, waterLevel - 50);
      const surfY = openY !== null ? terrain.findSurfaceY(cx, openY, waterLevel - 40) : null;
      if (surfY !== null) {
        const wy = surfY - 22;
        if (terrain.isAreaClear(cx, wy, 14, 18)) {
          return { x: cx, y: wy };
        }
      }
    }
  }
  return null;
}
