import { describe, expect, it } from 'vitest';
import { getTypeEffectiveness } from '../../src/data/typeChart';
import { createPracticeConfig, PRACTICE_COUNTERS, PRACTICE_DUMMY_TYPES } from '../../src/data/tutorial';
import { getWeaponById, WEAPONS } from '../../src/data/weapons';
import { GameEngine } from '../../src/engine/GameEngine';
import { FIXED_DT } from '../../src/engine/types';
import { practiceArc } from '../../src/renderer/canvas/practiceArc';
import { useTutorialStore } from '../../src/store/useTutorialStore';

function training() {
  const engine = new GameEngine(createPracticeConfig('charizorm'));
  engine.setTutorialLoadout(WEAPONS.map(w => w.id), 'flamethrower');
  for (let i = 0; i < 120; i++) engine.tick(FIXED_DT);
  return engine;
}

describe('Free practice', () => {
  it('lets the player aim without a deadline but still resolves a fired shot', () => {
    const engine = training();
    const turns = engine.turnMachine;
    expect(turns.phase).toBe('PLAYER_CONTROL');
    turns.update(1200);
    expect(turns.turnTimer).toBe(engine.config.turnTime);
    engine.setInput({ fireJustPressed: true, fireHeld: true });
    for (let i = 0; i < 33; i++) engine.tick(FIXED_DT);
    expect(turns.phase).toBe('CHARGING');
    expect(engine.selectWeapon('thunder')).toBe(false);
    const arc = practiceArc(engine, engine.getActiveWorm()!, engine.getActiveTeam()!);
    expect(arc.impact).toBe(true);
    engine.setInput({ fireHeld: false, fireJustReleased: true });
    engine.tick(FIXED_DT);
    expect(turns.phase).toBe('ACTION_ACTIVE');
    expect(engine.projectiles[0].vx).toBeCloseTo(arc.shot.vx);
    for (let i = 0; i < 900 && turns.turnCount === 1; i++) engine.tick(FIXED_DT);
    expect(turns.turnCount).toBe(2);
  });

  it('previews every charged weapon without modifying the live scene', () => {
    const engine = training();
    const worm = engine.getActiveWorm()!;
    const team = engine.getActiveTeam()!;
    worm.chargeRatio = 0.75;
    for (const weapon of WEAPONS.filter(w => w.chargeable)) {
      expect(engine.selectWeapon(weapon.id)).toBe(true);
      const before = JSON.stringify([engine.worms, engine.teams, engine.projectiles]);
      const arc = practiceArc(engine, worm, team);
      expect(arc.shot.perfectShot).toBe(true);
      expect(arc.points.length).toBeGreaterThan(1);
      expect(arc.points.every(p => Number.isFinite(p.x) && Number.isFinite(p.y))).toBe(true);
      expect(JSON.stringify([engine.worms, engine.teams, engine.projectiles])).toBe(before);
    }
  });

  it('offers an effective, usable weapon for each target', () => {
    const engine = training();
    for (const type of PRACTICE_DUMMY_TYPES) {
      const weapon = getWeaponById(PRACTICE_COUNTERS[type]);
      expect(engine.selectWeapon(weapon.id)).toBe(true);
      expect(weapon.baseDamage).toBeGreaterThan(0);
      expect(getTypeEffectiveness(weapon.type, type).category).toBe('super');
    }
  });

  it('upgrades prior hits to stars once per dummy, and clears both on retry', () => {
    const { resetTargets, hitTarget } = useTutorialStore.getState();
    resetTargets();
    hitTarget('grass', false);
    hitTarget('ghost', true);
    expect(useTutorialStore.getState().practiceStars).toEqual([]);
    for (const type of PRACTICE_DUMMY_TYPES) {
      hitTarget(type, true);
      hitTarget(type, true);
      hitTarget(type, false);
    }
    expect(useTutorialStore.getState().practiceHits).toEqual(PRACTICE_DUMMY_TYPES);
    expect(useTutorialStore.getState().practiceStars).toEqual(PRACTICE_DUMMY_TYPES);
    resetTargets();
    expect(useTutorialStore.getState().practiceStars).toEqual([]);
  });

  it('counts unique targets and supports another attempt', () => {
    const { resetTargets, hitTarget } = useTutorialStore.getState();
    resetTargets();
    for (const type of ['fire', 'fire', 'grass', 'water'] as const) hitTarget(type);
    expect(useTutorialStore.getState().practiceHits).toEqual(['fire', 'grass', 'water']);
    resetTargets();
    expect(useTutorialStore.getState().practiceHits).toEqual([]);
  });
});
