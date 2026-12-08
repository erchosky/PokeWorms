/**
 * GameEngine system — Weather changes, legendary bar, biome events (stalactites, tides…) and the aim-panic / chess-clock pressure.
 *
 * Functions take the engine as their first argument and operate on its state; GameEngine keeps
 * the state and thin public delegators. See src/engine/GameEngine.ts.
 */
import { getWeatherById, WeatherId } from '../../data/weather';
import { AIM_PANIC_QUIPS } from '../../data/wormDialogues';
import { INITIAL_WATER_LEVEL, TeamState, WORLD_WIDTH } from '../types';
import { WeaponExecutor } from '../WeaponExecutor';
import type { GameEngine } from '../GameEngine';

// ==================== TACTICAL SYSTEMS: WEATHER, EVOLUTION, BIOME EVENTS, LEGENDARY & CLOCK ====================
export function applyWeatherChange(
  engine: GameEngine,
  next: WeatherId,
  turns: number,
  customLog?: string,
): void {
  engine.weather = next;
  engine.weatherTurnsLeft = turns;
  const def = getWeatherById(next);
  engine.pushLog(customLog ?? `${def.emoji} ¡El clima cambia a ${def.name}! (${def.shortEffect})`);
  engine.emitEvent({
    type: 'weather_change',
    text: next,
    color: def.color,
  });
  engine.hudDirty = true;
}

// Mid-match evolution was removed: worms keep the (always false) `evolved` fields only for
// save/online snapshot compatibility.
export function chargeLegendaryBar(engine: GameEngine, team: TeamState, amount: number): void {
  if (team.legendaryTriggered || amount <= 0) return;
  team.legendaryCharge = Math.min(100, (team.legendaryCharge ?? 0) + amount);
  if (team.legendaryCharge >= 100) {
    team.legendaryTriggered = true;
    // Pick healthiest alive enemy worm as target for the Legendary Surge strike!
    const enemies = engine.worms
      .filter((w) => w.alive && w.hp > 0 && w.teamId !== team.id)
      .sort((a, b) => b.hp - a.hp);
    const target = enemies[0];
    if (!target) return;
    engine.pushLog(`🌟 ¡EVENTO LEGENDARIO de ${team.name}! ¡Rayquaworm desciende del cielo sobre ${target.name}!`);
    engine.bannerText = `🌟 ¡INVOCACIÓN LEGENDARIA: ${team.name.toUpperCase()}!`;
    engine.bannerColor = '#FACC15';
    engine.emitEvent({
      type: 'legendary_event',
      x: target.x,
      y: target.y,
      teamId: team.id,
      color: '#FACC15',
    });
    // Rain 3 emerald-gold dragon meteors on the target zone!
    for (let i = -1; i <= 1; i++) {
      engine.projectiles.push({
        id: engine.nextId('leg_meteor'),
        weaponId: 'draco_meteor',
        kind: 'cluster_child',
        ownerWormId: team.wormIds[0] ?? '',
        ownerTeamId: team.id,
        type: 'dragon',
        x: Math.max(80, Math.min(WORLD_WIDTH - 80, target.x + i * 52)),
        y: 30 + Math.abs(i) * 28,
        vx: i * 18,
        vy: 280,
        radius: 8,
        age: 0,
        fuse: 0,
        restitution: 0,
        affectedByWind: 0.1,
        gravityScale: 0.85,
        baseDamage: 20,
        blastRadius: 42,
        knockback: 1.15,
        destroysTerrain: true,
        stuck: false,
        pierceRemaining: 0,
        inTerrain: false,
        rotation: Math.PI * 0.5,
        trailTimer: 0,
        alive: true,
      });
    }
    engine.hudDirty = true;
  }
}

export function spawnCavernStalactite(engine: GameEngine, x: number): void {
  const safeX = Math.max(120, Math.min(WORLD_WIDTH - 120, x));
  // Verify solid cavern ceiling exists above dropY so stalactites never spawn from open sky!
  let hasRoof = false;
  for (let ry = 10; ry <= 140; ry += 10) {
    if (engine.terrain.isSolid(safeX, ry)) {
      hasRoof = true;
      break;
    }
  }
  if (!hasRoof) return;
  const dropY = engine.terrain.findOpenDropY(safeX, engine.waterLevel - 60);
  if (dropY === null || dropY < 60) return;
  engine.projectiles.push({
    id: engine.nextId('stalactite'),
    weaponId: 'draco_meteor',
    kind: 'standard',
    ownerWormId: '',
    ownerTeamId: '',
    type: 'rock',
    x: safeX,
    y: dropY,
    vx: 0,
    vy: 140,
    radius: 7,
    age: 0,
    fuse: 0,
    restitution: 0,
    affectedByWind: 0,
    gravityScale: 1.05,
    baseDamage: 22,
    blastRadius: 34,
    knockback: 1.0,
    destroysTerrain: true,
    stuck: false,
    pierceRemaining: 0,
    inTerrain: false,
    rotation: Math.PI * 0.5,
    trailTimer: 0,
    alive: true,
  });
  engine.pushLog('🪨 ¡Una estalactita se ha desprendido del techo!');
  engine.emitEvent({ type: 'biome_event', x: safeX, y: dropY, text: 'stalactite', color: '#A8A29E' });
}

export function triggerBiomeEvent(engine: GameEngine): void {
  const biomeId = engine.config.biome;
  if (biomeId === 'cinnabar_volcano') {
    // Erupción volcánica: 2 rocas ígneas spawn in open air (never inside Cavern roof!)
    engine.pushLog('🌋 ¡ERUPCIÓN EN VOLCÁN CANELA! ¡Cuidado con las rocas volcánicas!');
    engine.emitEvent({ type: 'biome_event', text: 'volcano', color: '#F97316' });
    for (let i = 0; i < 2; i++) {
      const tx = engine.rng.range(260, WORLD_WIDTH - 260);
      const openY =
        engine.config.topography === 'cavern'
          ? engine.terrain.findOpenDropY(tx, engine.waterLevel - 90)
          : 28;
      if (openY === null) continue;
      engine.projectiles.push({
        id: engine.nextId('volc_rock'),
        weaponId: 'flamethrower',
        kind: 'standard',
        ownerWormId: '',
        ownerTeamId: '',
        type: 'fire',
        x: tx,
        y: openY,
        vx: engine.rng.range(-55, 55),
        vy: 150,
        radius: 8,
        age: 0,
        fuse: 0,
        restitution: 0,
        affectedByWind: 0.15,
        gravityScale: 0.95,
        baseDamage: 22,
        blastRadius: 40,
        knockback: 1.1,
        destroysTerrain: true,
        stuck: false,
        pierceRemaining: 0,
        inTerrain: false,
        statusEffect: { type: 'burn', chance: 0.45 },
        rotation: Math.PI * 0.5,
        trailTimer: 0,
        alive: true,
      });
    }
  } else if (biomeId === 'seafoam_islands') {
    // Marea helada acotada (oscila hasta +28px en vez de acumularse infinitamente!)
    if (engine.seafoamTideOffset < 28) {
      engine.seafoamTideOffset += 14;
      engine.waterLevel = Math.max(120, engine.waterLevel - 14);
    } else {
      engine.seafoamTideOffset -= 14;
      engine.waterLevel = Math.min(INITIAL_WATER_LEVEL, engine.waterLevel + 14);
    }
    const tx = engine.rng.range(260, WORLD_WIDTH - 260);
    const sy = engine.terrain.findSurfaceY(tx, 40, engine.waterLevel - 20);
    if (sy !== null) {
      engine.surfaceZones.addZone({
        kind: 'ice',
        x: tx,
        y: sy,
        radius: 72,
        turnsRemaining: 4,
      });
    }
    engine.pushLog('🌊❄️ ¡Sube la marea helada en Islas Espuma y el terreno se congela!');
    engine.emitEvent({ type: 'biome_event', text: 'seafoam', color: '#67E8F9' });
  } else if (biomeId === 'kanto_meadow') {
    // Cosecha de Bayas o Voltorb salvaje neutral
    const tx = engine.rng.range(280, WORLD_WIDTH - 280);
    const dropY = engine.terrain.findOpenDropY(tx, engine.waterLevel - 40);
    if (dropY !== null) {
      if (engine.rng.chance(0.55)) {
        engine.crates.push({
          id: engine.nextId('crate'),
          kind: 'berry',
          x: tx,
          y: dropY,
          vy: 140,
          grounded: false,
          parachute: true,
          spawnedRound: engine.turnMachine.roundCount,
          alive: true,
          bobPhase: 0,
        });
        engine.pushLog('🍓 ¡Lluvia de Bayas silvestres en Pradera Kanto!');
      } else {
        engine.projectiles.push({
          id: engine.nextId('wild_voltorb'),
          weaponId: 'rolling_voltorb',
          kind: 'voltorb',
          ownerWormId: '',
          ownerTeamId: '',
          type: 'electric',
          x: tx,
          y: dropY + 12,
          vx: 0,
          vy: 0,
          radius: 9,
          age: 0,
          fuse: 3.0,
          restitution: 0.3,
          affectedByWind: 0,
          gravityScale: 1.0,
          baseDamage: 26,
          blastRadius: 46,
          knockback: 1.25,
          destroysTerrain: true,
          stuck: false,
          pierceRemaining: 0,
          inTerrain: false,
          voltorbFacing: engine.rng.chance(0.5) ? 1 : -1,
          voltorbHopTimer: 0.5,
          rotation: 0,
          trailTimer: 0,
          alive: true,
        });
        engine.pushLog('⚡ ¡Un Voltorb salvaje rueda por Pradera Kanto!');
      }
      engine.emitEvent({ type: 'biome_event', x: tx, y: dropY, text: 'meadow', color: '#4ADE80' });
    }
  } else if (biomeId === 'lavender_tower') {
    const tx = engine.rng.range(260, WORLD_WIDTH - 260);
    const sy = engine.terrain.findSurfaceY(tx, 40, engine.waterLevel - 20);
    if (sy !== null) {
      engine.surfaceZones.spawnCursedZone(tx, sy);
      engine.pushLog('👻 ¡Energía espectral maldice el suelo de Torre Lavanda (+20% Fantasma)!');
      engine.emitEvent({ type: 'biome_event', x: tx, y: sy, text: 'lavender', color: '#A855F7' });
    }
  }
}

export function updateAimPanicAndChessClock(engine: GameEngine, dt: number): void {
  const phase = engine.turnMachine.phase;
  const activeWorm = engine.getActiveWorm();
  const activeTeam = engine.getActiveTeam();

  // Chess clock deduction during PLAYER_CONTROL / CHARGING
  if (
    engine.config.chessClockEnabled &&
    activeTeam &&
    activeTeam.chessClockRemaining !== undefined &&
    (phase === 'PLAYER_CONTROL' || phase === 'CHARGING')
  ) {
    activeTeam.chessClockRemaining = Math.max(0, activeTeam.chessClockRemaining - dt);
    if (activeTeam.chessClockRemaining <= 0 && engine.turnMachine.turnTimer > 5) {
      engine.turnMachine.turnTimer = 5;
      engine.pushLog(`⏱️ ¡${activeTeam.name} agotó su reloj de ajedrez! Turnos relámpago de 5s.`);
    }
  }

  // Aim panic visual flag: worms scare when an enemy aims right at them!
  if ((phase !== 'PLAYER_CONTROL' && phase !== 'CHARGING') || !activeWorm || !activeWorm.alive) {
    for (let i = 0; i < engine.worms.length; i++) engine.worms[i].aimedAt = false;
    return;
  }

  const { dirX, dirY } = WeaponExecutor.getAimVector(activeWorm);
  for (let i = 0; i < engine.worms.length; i++) {
    const w = engine.worms[i];
    if (!w.alive || w.hp <= 0 || w.teamId === activeWorm.teamId) {
      w.aimedAt = false;
      continue;
    }
    const dx = w.x - activeWorm.x;
    const dy = w.y - activeWorm.y;
    const dist = Math.hypot(dx, dy);
    if (dist > 24 && dist < 520) {
      const dot = (dx * dirX + dy * dirY) / dist;
      const isTargeted = dot > 0.965;
      if (isTargeted && !w.aimedAt && engine.aimPanicCooldown <= 0 && !engine.config.demoMode) {
        engine.aimPanicCooldown = 5.5;
        if (engine.dialogueRng.chance(0.5)) {
          engine.spawnSpeechBubble(w, engine.dialogueRng.pick(AIM_PANIC_QUIPS), 1.6);
        }
      }
      w.aimedAt = isTargeted;
    } else {
      w.aimedAt = false;
    }
  }
}
