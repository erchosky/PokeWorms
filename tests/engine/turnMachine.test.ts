import { describe, expect, it } from 'vitest';
import { GameEngine } from '../../src/engine/GameEngine';
import { TERRAIN_ROCK } from '../../src/engine/TerrainMask';
import {
  ACTION_ACTIVE_FAILSAFE_TIMEOUT,
  DAMAGE_RESOLUTION_DURATION,
  RETREAT_DURATION,
  SETTLING_FAILSAFE_TIMEOUT,
  TURN_INTRO_DURATION,
  TurnMachine,
} from '../../src/engine/TurnMachine';
import { FIXED_DT, TurnPhase, WORLD_WIDTH } from '../../src/engine/types';

describe('TurnMachine & GameEngine Integration', () => {
  it('completes a full deterministic turn cycle and enforces both ACTION_ACTIVE and SETTLING anti-softlock timeouts', () => {
    const visited: TurnPhase[] = [];
    let actionsActive = false;
    let wormsSettled = true;
    let matchOver = false;
    let actionTimeoutCalled = false;

    const tm = new TurnMachine(
      { turnTime: 20, suddenDeathTurn: 2 },
      {
        onPhaseEnter: (phase) => visited.push(phase),
        onActionFailsafeTimeout: () => {
          actionTimeoutCalled = true;
          actionsActive = false;
        },
        hasActiveProjectilesOrActions: () => actionsActive,
        areAllWormsSettled: () => wormsSettled,
        shouldDropCrate: (_t, r) => r % 2 === 0,
        isMatchOver: () => matchOver,
        isActiveWormAliveForRetreat: () => true,
        getActiveWeaponHasNoRetreat: () => false,
      },
    );

    tm.startMatch();
    expect(tm.phase).toBe('TURN_INTRO');

    tm.update(TURN_INTRO_DURATION + 0.05);
    expect(tm.phase).toBe('PLAYER_CONTROL');

    // Test ACTION_ACTIVE 15s failsafe prevents infinite projectile hang
    tm.beginCharging();
    actionsActive = true;
    tm.beginAction();
    expect(tm.phase).toBe('ACTION_ACTIVE');
    tm.update(ACTION_ACTIVE_FAILSAFE_TIMEOUT + 0.05);
    expect(actionTimeoutCalled).toBe(true);
    expect(tm.phase).toBe('SETTLING');

    // Settled -> DAMAGE_RESOLUTION -> VICTORY_CHECK -> TURN_INTRO
    tm.update(0.05);
    expect(tm.phase).toBe('DAMAGE_RESOLUTION');
    tm.update(DAMAGE_RESOLUTION_DURATION + 0.05);
    expect(tm.phase).toBe('VICTORY_CHECK');
    tm.update(0.05);
    expect(tm.phase).toBe('TURN_INTRO');

    // Round 2 triggers CRATE_DROP + SUDDEN_DEATH_UPDATE + SETTLING 6s failsafe
    tm.setRoundCount(2);
    tm.update(TURN_INTRO_DURATION + 0.05);
    expect(tm.phase).toBe('PLAYER_CONTROL');
    tm.beginAction();
    actionsActive = false;
    tm.update(0.05);
    expect(tm.phase).toBe('RETREAT');
    wormsSettled = false;
    tm.update(RETREAT_DURATION + 0.05);
    expect(tm.phase).toBe('SETTLING');
    tm.update(SETTLING_FAILSAFE_TIMEOUT + 0.05);
    expect(tm.phase).toBe('DAMAGE_RESOLUTION');

    tm.update(DAMAGE_RESOLUTION_DURATION + 0.05);
    expect(tm.phase).toBe('CRATE_DROP');
    tm.notifyCrateSettled();
    expect(tm.phase).toBe('SUDDEN_DEATH_UPDATE');
    expect(tm.suddenDeathActive).toBe(true);

    matchOver = true;
    tm.update(1.2);
    expect(tm.phase).toBe('VICTORY_CHECK');
    tm.update(0.05);
    expect(tm.phase).toBe('MATCH_OVER');
    expect(visited).toContain('CRATE_DROP');
    expect(visited).toContain('SUDDEN_DEATH_UPDATE');
  });

  it('prevents human control over CPU turns, enforces Vine Whip ammo, and stops Dig at indestructible rock', () => {
    const engine = new GameEngine({
      teams: [
        {
          id: 't1',
          name: 'Humano',
          color: '#EF4444',
          controller: 'human',
          members: [{ name: 'Charizorm', skinId: 'charizorm' }],
        },
        {
          id: 't2',
          name: 'CPU',
          color: '#3B82F6',
          controller: 'ai_trainer',
          members: [{ name: 'Blastworm', skinId: 'blastworm' }],
        },
      ],
      biome: 'kanto_meadow',
      topography: 'islands',
      seed: 424242,
      turnTime: 35,
      suddenDeathTurn: 12,
      crateFrequency: 2,
    });

    // Advance past TURN_INTRO
    for (let i = 0; i < 70; i++) engine.fixedStep(FIXED_DT);

    // Force active team to CPU and confirm human cannot change weapon or fuse
    const cpuIdx = engine.teams.findIndex((t) => t.controller !== 'human');
    engine.activeTeamIndex = cpuIdx;
    expect(engine.selectWeapon('seed_bomb', false)).toBe(false);
    const prevFuse = engine.teams[cpuIdx].grenadeFuse;
    engine.setGrenadeFuse(5, false);
    expect(engine.teams[cpuIdx].grenadeFuse).toBe(prevFuse);

    // Switch back to Human team and test Vine Whip ammo limit (cannot fire at 0 ammo)
    const humanIdx = engine.teams.findIndex((t) => t.controller === 'human');
    engine.activeTeamIndex = humanIdx;
    engine.activeWormId = engine.teams[humanIdx].wormIds[0];
    engine.teams[humanIdx].ammo.vine_whip = 1;
    expect(engine.selectWeapon('vine_whip', false)).toBe(true);
    engine.setInput({ fireJustPressed: true });
    engine.fixedStep(FIXED_DT);
    expect(engine.teams[humanIdx].ammo.vine_whip).toBe(0);
    // Automatically reverted away from empty vine_whip and cannot re-select
    expect(engine.selectWeapon('vine_whip', false)).toBe(false);

    // Test Dig stops cleanly when hitting TERRAIN_ROCK
    const worm = engine.getActiveWorm()!;
    worm.rope.active = false;
    worm.facing = 1;
    worm.aimAngle = 0;
    for (let dx = 4; dx <= 28; dx++) {
      for (let dy = -16; dy <= 16; dy++) {
        engine.terrain.set(worm.x + dx, worm.y + dy, TERRAIN_ROCK);
      }
    }
    expect(engine.selectWeapon('dig', false)).toBe(true);
    engine.setInput({ fireJustPressed: true });
    engine.fixedStep(FIXED_DT);
    expect(worm.dig.active).toBe(false);
  });

  it('spawns 20 worms strictly inside WORLD_WIDTH bounds even in Cavern and finishes AI match cleanly', () => {
    const engine = new GameEngine({
      teams: [0, 1, 2, 3].map((i) => ({
        id: `t${i}`,
        name: `Team ${i}`,
        color: ['#EF4444', '#3B82F6', '#22C55E', '#FACC15'][i],
        controller: 'ai_champion',
        members: [0, 1, 2, 3, 4].map((m) => ({
          name: `W${i}_${m}`,
          skinId: 'pikaworm',
        })),
      })),
      biome: 'cinnabar_volcano',
      topography: 'cavern',
      seed: 987654,
      turnTime: 15,
      suddenDeathTurn: 2,
      crateFrequency: 1,
    });

    expect(engine.worms).toHaveLength(20);
    for (const w of engine.worms) {
      expect(w.x).toBeGreaterThanOrEqual(40);
      expect(w.x).toBeLessThanOrEqual(WORLD_WIDTH - 40);
    }

    // Small 1v1 AI match finishes cleanly via Sudden Death to MATCH_OVER
    const duel = new GameEngine({
      teams: [
        {
          id: 'r',
          name: 'Rojo',
          color: '#EF4444',
          controller: 'ai_champion',
          members: [{ name: 'Charizorm', skinId: 'charizorm' }],
        },
        {
          id: 'b',
          name: 'Azul',
          color: '#3B82F6',
          controller: 'ai_champion',
          members: [{ name: 'Venuworm', skinId: 'venuworm' }],
        },
      ],
      biome: 'kanto_meadow',
      topography: 'islands',
      seed: 123456,
      turnTime: 15,
      suddenDeathTurn: 2,
      crateFrequency: 2,
    });

    for (let i = 0; i < 60 * 600 && duel.turnMachine.phase !== 'MATCH_OVER'; i++) {
      duel.fixedStep(FIXED_DT);
    }

    expect(duel.turnMachine.phase).toBe('MATCH_OVER');
    expect(duel.matchSummary).not.toBeNull();
    expect(duel.matchSummary?.awards.length).toBe(4);
  });

  it('never softlocks if active worm dies from fall damage while CHARGING, and triggers sequential chain KO self-detonation', () => {
    const engine = new GameEngine({
      teams: [
        {
          id: 't1',
          name: 'A',
          color: '#EF4444',
          controller: 'human',
          members: [
            { name: 'Charizorm', skinId: 'charizorm' },
            { name: 'Pikaworm', skinId: 'pikaworm' },
          ],
        },
        {
          id: 't2',
          name: 'B',
          color: '#3B82F6',
          controller: 'human',
          members: [
            { name: 'Blastworm', skinId: 'blastworm' },
            { name: 'Venuworm', skinId: 'venuworm' },
          ],
        },
      ],
      biome: 'kanto_meadow',
      topography: 'islands',
      seed: 112233,
      turnTime: 25,
      suddenDeathTurn: 12,
      crateFrequency: 0,
      scheme: 'chaos_1hp',
    });

    // Advance past TURN_INTRO to PLAYER_CONTROL
    for (let i = 0; i < 70; i++) engine.fixedStep(FIXED_DT);
    expect(engine.turnMachine.phase).toBe('PLAYER_CONTROL');

    const active = engine.getActiveWorm()!;
    expect(active.hp).toBe(1); // 1 HP Chaos scheme applied!

    // Place a neighboring worm right next to active so chain self-detonation hits it!
    const neighbor = engine.worms.find((w) => w.id !== active.id)!;
    neighbor.x = active.x + 18;
    neighbor.y = active.y;
    neighbor.hp = 10;

    // Start charging (hold fire!) and simulate a lethal high-velocity fall landing!
    engine.setInput({ fireHeld: true });
    engine.turnMachine.beginCharging();
    active.isCharging = true;
    active.grounded = false;
    active.vy = 620;
    active.y -= 4;

    // Simulate 5 seconds: must NOT hang in CHARGING, must self-detonate, damage neighbor & leave tombstone!
    for (let i = 0; i < 60 * 5; i++) {
      engine.fixedStep(FIXED_DT);
    }

    expect(engine.turnMachine.phase).not.toBe('CHARGING');
    expect(active.alive).toBe(false);
    expect(active.tombstoneX).toBeDefined();
    expect(neighbor.hp).toBeLessThan(10); // Chain KO blast hit the neighbor!
  });
});
