import { describe, expect, it } from 'vitest';
import { GameEngine } from '../../src/engine/GameEngine';
import { DEFAULT_KEY_BINDINGS, matchesActionKey } from '../../src/engine/InputManager';
import { startShotReplay } from '../../src/engine/ShotReplayRunner';
import { EngineEvent, FIXED_DT, MatchConfig } from '../../src/engine/types';
import { quickSlotKey, quickSlotOrder, WEAPONS } from '../../src/data/weapons';
import {
  createPracticeConfig,
  isTutorialStepComplete,
  resolveTutorialKey,
  TUTORIAL_STEPS,
  TutorialProgressContext,
} from '../../src/data/tutorial';
import { POKEMON_SKINS } from '../../src/data/pokemonSkins';

function cpuMatchConfig(seed: number): MatchConfig {
  return {
    seed,
    biome: 'kanto_meadow',
    topography: 'islands',
    turnTime: 30,
    suddenDeathTurn: 12,
    crateFrequency: 0,
    scheme: 'classic',
    teams: [
      {
        id: 'team_1',
        name: 'Rojo',
        color: '#EF4444',
        controller: 'ai_trainer',
        members: [{ name: 'Charizorm', skinId: 'charizorm' }, { name: 'Pikaworm', skinId: 'pikaworm' }],
      },
      {
        id: 'team_2',
        name: 'Azul',
        color: '#3B82F6',
        controller: 'ai_trainer',
        members: [{ name: 'Blastworm', skinId: 'blastworm' }, { name: 'Venuworm', skinId: 'venuworm' }],
      },
    ],
  };
}

describe('Best-shot replay', () => {
  it('captures the best shot and re-simulates it with real damage', () => {
    const engine = new GameEngine(cpuMatchConfig(4242));
    engine.shotReplayCapture = true;
    for (let i = 0; i < 60 * 240 && !engine.bestShotReplay; i++) engine.tick(FIXED_DT);
    const record = engine.bestShotReplay;
    expect(record).not.toBeNull();
    expect(engine.stats.bestShot).not.toBeNull();
    expect(record!.turn).toBe(engine.stats.bestShot!.turn);

    const events: EngineEvent[] = [];
    const session = startShotReplay(record!, { onEvent: (ev) => events.push(ev) });
    let steps = 0;
    while (session.step(FIXED_DT) && steps < 60 * 20) steps++;
    expect(session.elapsed).toBeGreaterThan(0.2);
    expect(events.some((ev) => ev.type === 'damage')).toBe(true);
    // No CPU takes over while the replay plays out
    expect(session.engine.teams.every((t) => t.controller === 'human')).toBe(true);
  });

  it('keeps subpixel aim and waits for falling victims and triggered mines', () => {
    const engine = new GameEngine(cpuMatchConfig(4242));
    engine.shotReplayCapture = true;
    const worm = engine.worms[0];
    worm.aimAngle = 0.123456;
    worm.x += 0.012345;
    engine.captureShotReplay(worm, { kind: 'charged', power: 0.7 });
    const saved = engine.pendingShotReplay!.save.snapshot.worms[0];
    expect(saved.aimAngle).toBe(worm.aimAngle);
    expect(saved.x).toBe(worm.x);
    for (const w of engine.worms) {
      w.grounded = true;
      w.vx = w.vy = 0;
    }
    expect(engine.isShotSettling()).toBe(false);
    worm.grounded = false;
    expect(engine.isShotSettling()).toBe(true);
    worm.grounded = true;
    engine.crates.push({ kind: 'mine', alive: true, mineTriggered: true } as typeof engine.crates[number]);
    expect(engine.isShotSettling()).toBe(true);
  });

  it('isolates replay mutations and produces the same result on restart', () => {
    const engine = new GameEngine(cpuMatchConfig(4242));
    engine.shotReplayCapture = true;
    for (let i = 0; i < 60 * 240 && !engine.bestShotReplay; i++) engine.tick(FIXED_DT);
    const record = engine.bestShotReplay!;
    const original = structuredClone(record);
    const play = () => {
      const session = startShotReplay(record);
      const worm = session.engine.worms[0];
      expect(worm.status).not.toBe(record.save.snapshot.worms[0].status);
      expect(worm.rope).not.toBe(record.save.snapshot.worms[0].rope);
      while (session.step(FIXED_DT)) { /* run to completion */ }
      const end = session.elapsed;
      expect(session.step(FIXED_DT)).toBe(false);
      expect(session.elapsed).toBe(end);
      return session.engine.worms.map(({ hp, x, y, alive }) => ({ hp, x, y, alive }));
    };
    expect(play()).toEqual(play());
    expect(record).toEqual(original);
  });

  it('does not capture anything unless asked (online server / tutorial)', () => {
    const engine = new GameEngine(cpuMatchConfig(77));
    for (let i = 0; i < 60 * 60; i++) engine.tick(FIXED_DT);
    expect(engine.pendingShotReplay).toBeNull();
    expect(engine.bestShotReplay).toBeNull();
  });
});

describe('Weapon controls', () => {
  it('Q is free for the favorites wheel (it no longer jumps)', () => {
    expect(matchesActionKey('KeyQ', 'jumpForward', DEFAULT_KEY_BINDINGS)).toBe(false);
    expect(matchesActionKey('Enter', 'jumpForward', DEFAULT_KEY_BINDINGS)).toBe(true);
  });

  it('quick-select keys follow favorites first, then the arsenal', () => {
    expect(quickSlotOrder([])[0]).toBe(WEAPONS[0].id);
    expect(quickSlotKey('thunder', ['thunder'])).toBe(1);
    expect(quickSlotKey(WEAPONS[0].id, ['thunder'])).toBe(2);
    expect(quickSlotKey(WEAPONS[WEAPONS.length - 1].id, [])).toBeNull();
  });
});

describe('Tutorial weapon lessons', () => {
  const ctx = (over: Partial<TutorialProgressContext>): TutorialProgressContext => ({
    movedPx: 0,
    selectedWeapon: null,
    dummyId: 'dummy',
    dummyX: 1300,
    dummyY: 600,
    elapsedMs: 0,
    ...over,
  });
  const step = (id: string) => TUTORIAL_STEPS.find((s) => s.id === id)!;

  it('teaches quick swapping, the arsenal and targeted weapons', () => {
    expect(isTutorialStepComplete(step('quickswap'), ctx({ selectedWeapon: 'hydro_pump' }))).toBe(false);
    expect(isTutorialStepComplete(step('quickswap'), ctx({ selectedWeapon: 'flamethrower' }))).toBe(true);
    expect(isTutorialStepComplete(step('thunder'), ctx({ event: { type: 'lightning_strike', x: 1320, y: 560 } }))).toBe(true);
    expect(isTutorialStepComplete(step('thunder'), ctx({ event: { type: 'lightning_strike', x: 300, y: 560 } }))).toBe(false);
  });

  it('shows the player\'s own keys, never hard-coded ones', () => {
    const bindings = { ...DEFAULT_KEY_BINDINGS, jumpForward: 'KeyJ' };
    expect(resolveTutorialKey({ action: 'jumpForward' }, bindings, [])).toBe('J');
    expect(resolveTutorialKey({ action: 'fire' }, bindings, [])).toBe('Espacio');
    expect(resolveTutorialKey({ weaponSlot: 'flamethrower' }, bindings, ['thunder'])).toBe(
      String(quickSlotKey('flamethrower', ['thunder'])),
    );
  });

  it('practice mode: three dummies of different types and every weapon', () => {
    const cfg = createPracticeConfig('charizorm');
    expect(cfg.practice).toBe(true);
    expect(cfg.tutorial).toBe(true);
    const types = cfg.teams[1].members.map((m) => POKEMON_SKINS.find((s) => s.id === m.skinId)!.type);
    expect(new Set(types)).toEqual(new Set(['grass', 'fire', 'water']));

    const engine = new GameEngine(cfg);
    engine.setTutorialLoadout(WEAPONS.map((w) => w.id), 'flamethrower');
    const human = engine.teams[0];
    expect(WEAPONS.every((w) => human.ammo[w.id] === Infinity)).toBe(true);
    const dummy = engine.worms.find((w) => w.teamId !== human.id)!;
    dummy.hp = 1;
    engine.healPracticeDummies();
    expect(dummy.hp).toBe(dummy.maxHp);
  });
});
