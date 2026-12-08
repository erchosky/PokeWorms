import { describe, expect, it } from 'vitest';
import {
  createTutorialConfig,
  pickTutorialCast,
  isTutorialStepComplete,
  TUTORIAL_GRENADE_RADIUS,
  TUTORIAL_MOVE_DISTANCE,
  TUTORIAL_STEPS,
  TutorialProgressContext,
  TutorialStepId,
} from '../src/data/tutorial';
import { getSkinById, PokemonSkinId } from '../src/data/pokemonSkins';
import { BlastHitResult } from '../src/engine/CombatResolver';
import { GameEngine } from '../src/engine/GameEngine';
import { applyHitToWorm } from '../src/engine/game/combat';
import { drownWorm } from '../src/engine/game/wormSystem';
import { TerrainGenerator } from '../src/engine/TerrainGenerator';
import { TERRAIN_ROCK } from '../src/engine/TerrainMask';
import { FIXED_DT, WormEntity } from '../src/engine/types';

const step = (id: TutorialStepId) => TUTORIAL_STEPS.find((s) => s.id === id)!;

function ctx(overrides: Partial<TutorialProgressContext> = {}): TutorialProgressContext {
  return {
    movedPx: 0,
    selectedWeapon: 'flamethrower',
    dummyId: 'dummy',
    dummyX: 1300,
    dummyY: 600,
    elapsedMs: 0,
    ...overrides,
  };
}

/** Engine internals exercised directly through their systems (src/engine/game/*). */
function engineInternals(engine: GameEngine) {
  return {
    applyHitToWorm: (hit: BlastHitResult, attacker: WormEntity | undefined, teamId: string | undefined) =>
      applyHitToWorm(engine, hit, attacker, teamId),
    drownWorm: (worm: WormEntity, fromSuddenDeath: boolean) => drownWorm(engine, worm, fromSuddenDeath),
  };
}

function hit(wormId: string, damage: number): BlastHitResult {
  return {
    wormId,
    damage,
    knockbackVx: 400,
    knockbackVy: -400,
    effectivenessLabel: null,
    effectivenessCategory: 'neutral',
    typeMultiplier: 1,
    appliedStatus: null,
    passiveTriggered: null,
  };
}

function setup() {
  const engine = new GameEngine(createTutorialConfig());
  const internals = engineInternals(engine);
  const player = engine.worms.find((w) => w.teamId === 'team_1')!;
  const dummy = engine.worms.find((w) => w.teamId === 'team_2')!;
  return { engine, internals, player, dummy };
}

describe('Tutorial steps', () => {
  it('is short: a handful of steps, each one cleared by an action or a short info beat', () => {
    // 10 at most: the two weapon lessons (quick swap + targeted weapon) are worth the extra beats
    expect(TUTORIAL_STEPS.length).toBeLessThanOrEqual(10);
    for (const s of TUTORIAL_STEPS) {
      expect(s.hintPc.length).toBeLessThan(70);
      expect(s.hintTouch.length).toBeLessThan(70);
      if (s.hintPad) expect(s.hintPad.length).toBeLessThan(70);
      if (s.autoAdvanceMs) expect(s.autoAdvanceMs).toBeLessThanOrEqual(7000);
    }
    expect(TUTORIAL_STEPS.at(-1)?.id).toBe('finisher');
  });

  it('clears each step only with its own action', () => {
    expect(isTutorialStepComplete(step('move'), ctx({ movedPx: TUTORIAL_MOVE_DISTANCE - 1 }))).toBe(false);
    expect(isTutorialStepComplete(step('move'), ctx({ movedPx: TUTORIAL_MOVE_DISTANCE }))).toBe(true);

    expect(isTutorialStepComplete(step('jump'), ctx({ event: { type: 'fire_weapon' } }))).toBe(false);
    expect(isTutorialStepComplete(step('jump'), ctx({ event: { type: 'jump' } }))).toBe(true);

    expect(isTutorialStepComplete(step('shoot'), ctx({ event: { type: 'damage', wormId: 'me' } }))).toBe(false);
    expect(isTutorialStepComplete(step('shoot'), ctx({ event: { type: 'damage', wormId: 'dummy' } }))).toBe(true);

    expect(isTutorialStepComplete(step('types'), ctx({ elapsedMs: 500 }))).toBe(false);
    expect(isTutorialStepComplete(step('types'), ctx({ elapsedMs: 5000 }))).toBe(true);

    expect(isTutorialStepComplete(step('arsenal'), ctx({ selectedWeapon: 'flamethrower' }))).toBe(false);
    expect(isTutorialStepComplete(step('arsenal'), ctx({ selectedWeapon: 'seed_bomb' }))).toBe(true);

    const far = { type: 'explosion' as const, x: 1300 + TUTORIAL_GRENADE_RADIUS + 50, y: 600 };
    const near = { type: 'explosion' as const, x: 1300 + 40, y: 600 };
    expect(isTutorialStepComplete(step('grenade'), ctx({ event: far }))).toBe(false);
    expect(isTutorialStepComplete(step('grenade'), ctx({ event: near }))).toBe(true);

    expect(isTutorialStepComplete(step('finisher'), ctx({ event: { type: 'damage', wormId: 'dummy' } }))).toBe(false);
    expect(isTutorialStepComplete(step('finisher'), ctx({ event: { type: 'victory' } }))).toBe(true);
  });

  it('casts the player\'s own Poké-Worms: favorite unlocked worm vs a Grass dummy', () => {
    const unlocked = new Set<PokemonSkinId>(['pikaworm', 'gengworm', 'venuworm']);
    const cast = pickTutorialCast(unlocked, { gengworm: { matches: 9 }, pikaworm: { matches: 2 } }, () => 0);
    expect(cast.playerSkinId).toBe('gengworm');
    expect(getSkinById(cast.dummySkinId).type).toBe('grass');
    for (let i = 0; i < 20; i++) {
      const r = pickTutorialCast(unlocked, {}, () => i / 20);
      expect(unlocked.has(r.playerSkinId)).toBe(true);
      expect(getSkinById(r.dummySkinId).type).toBe('grass');
      expect(r.dummySkinId).not.toBe(r.playerSkinId);
    }
    const cfg = createTutorialConfig(cast);
    expect(cfg.teams[0].members[0].skinId).toBe('gengworm');
  });

  it('teaches types with a fire attacker against a grass dummy', () => {
    const cfg = createTutorialConfig();
    expect(cfg.teams[0].members[0].skinId).toBe('charizorm');
    expect(cfg.teams[1].members[0].skinId).toBe('venuworm');
  });
});

describe('Tutorial engine mode', () => {
  it('builds a fixed calm map: player on the left, dummy on an indestructible pillar, no wind', () => {
    const { engine, player, dummy } = setup();
    expect(engine.getActiveTeam()?.controller).toBe('human');
    expect(engine.wind).toBe(0);
    expect(player.x).toBe(TerrainGenerator.TUTORIAL_PLAYER_X);
    expect(dummy.x).toBe(TerrainGenerator.TUTORIAL_DUMMY_X);
    expect(engine.terrain.get(dummy.x, dummy.y + 80)).toBe(TERRAIN_ROCK);
  });

  it('gives every turn back to the player (the dummy never plays)', () => {
    const { engine } = setup();
    for (let turn = 0; turn < 3; turn++) {
      for (let i = 0; i < 60 * 3 && engine.turnMachine.phase !== 'PLAYER_CONTROL'; i++) {
        engine.fixedStep(FIXED_DT);
      }
      expect(engine.turnMachine.phase).toBe('PLAYER_CONTROL');
      expect(engine.getActiveTeam()?.controller).toBe('human');
      const startTurn = engine.turnMachine.turnCount;
      engine.turnMachine.transitionTo('SETTLING', 6);
      for (let i = 0; i < 60 * 20 && engine.turnMachine.turnCount === startTurn; i++) {
        engine.fixedStep(FIXED_DT);
      }
      expect(engine.turnMachine.turnCount).toBe(startTurn + 1);
    }
  });

  it('shields the dummy (1 HP floor, no knockback) until the finisher drops the shield', () => {
    const { engine, internals, player, dummy } = setup();
    internals.applyHitToWorm(hit(dummy.id, 999), player, player.teamId);
    expect(dummy.hp).toBe(1);
    expect(dummy.alive).toBe(true);
    expect(dummy.vx).toBe(0);

    engine.tutorialEnemyShield = false;
    internals.applyHitToWorm(hit(dummy.id, 999), player, player.teamId);
    expect(dummy.hp).toBe(0);
  });

  it('never lets the player die: 1 HP floor and drowning respawns on land', () => {
    const { internals, player, dummy } = setup();
    internals.applyHitToWorm(hit(player.id, 999), dummy, dummy.teamId);
    expect(player.hp).toBe(1);

    player.x = 400;
    player.y = 1000;
    internals.drownWorm(player, false);
    expect(player.alive).toBe(true);
    expect(player.drowned).toBe(false);
    expect(player.x).toBe(TerrainGenerator.TUTORIAL_PLAYER_X);
    expect(player.y).toBeLessThan(700);
  });

  it('hands out step loadouts with infinite ammo', () => {
    const { engine } = setup();
    engine.setTutorialLoadout(['super_pokeball'], 'super_pokeball');
    const team = engine.getActiveTeam()!;
    expect(team.selectedWeapon).toBe('super_pokeball');
    expect(team.ammo.super_pokeball).toBe(Infinity);
    expect(team.ammo.flamethrower).toBe(0);
  });

  it('leaves regular matches untouched', () => {
    const cfg = { ...createTutorialConfig(), tutorial: false };
    const engine = new GameEngine(cfg);
    const internals = engineInternals(engine);
    const dummy = engine.worms.find((w) => w.teamId === 'team_2')!;
    const player = engine.worms.find((w) => w.teamId === 'team_1')!;
    engine.setTutorialLoadout(['super_pokeball'], 'super_pokeball');
    expect(engine.teams[0].ammo.flamethrower).not.toBe(0);
    internals.applyHitToWorm(hit(dummy.id, 999), player, player.teamId);
    expect(dummy.hp).toBe(0);
  });
});
