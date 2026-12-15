import { describe, expect, it } from 'vitest';
import { POKEMON_SKINS } from '../../src/data/pokemonSkins';
import type { TrainerProfile } from '../../src/data/progression';
import { applyStoryCareer, storyDefeatXp, STORY_DEFEAT_DAMAGE_XP_CAP, STORY_DEFEAT_XP } from '../../src/data/storyCareer';
import { STORY_PLAYER_TEAM_ID } from '../../src/data/story/storyCampaign';
import { GameEngine } from '../../src/engine/GameEngine';
import { RETREAT_IDLE_END } from '../../src/engine/game/engineConstants';
import { RETREAT_DURATION } from '../../src/engine/TurnMachine';
import { FIXED_DT, MatchConfig, MatchSummary } from '../../src/engine/types';
import { AIM_ASSIST_ARC_TICKS, practiceArc } from '../../src/renderer/canvas/practiceArc';
import { createQuickMatchConfig } from '../../src/store/game/matchConfigFactory';

const FRAME = 1 / 60;

function quickConfig(humanFirst: boolean): MatchConfig {
  const cfg = createQuickMatchConfig(0);
  cfg.seed = 424242;
  cfg.biome = 'kanto_meadow';
  cfg.topography = 'islands';
  if (!humanFirst) {
    // Spectator-style: both teams are CPU, so every turn belongs to the CPU
    cfg.teams = cfg.teams.map((t) => ({ ...t, controller: 'ai_lv3' as const }));
    cfg.humanFirst = undefined;
  }
  return cfg;
}

function frames(engine: GameEngine, count: number): void {
  for (let i = 0; i < count; i++) engine.tick(FRAME);
}

function reachPlayerControl(engine: GameEngine): void {
  for (let i = 0; i < 600 && engine.turnMachine.phase !== 'PLAYER_CONTROL'; i++) engine.tick(FRAME);
  expect(engine.turnMachine.phase).toBe('PLAYER_CONTROL');
}

describe('Quick turn flow (offline option)', () => {
  it('plays CPU turns at double speed only when the option is on', () => {
    const fast = new GameEngine(quickConfig(false));
    const normal = new GameEngine(quickConfig(false));
    fast.quickTurnFlow = true;
    frames(fast, 30);
    frames(normal, 30);
    expect(normal.elapsedTime).toBeCloseTo(0.5, 2);
    expect(fast.elapsedTime).toBeCloseTo(1.0, 2);
  });

  it('never speeds up the human player turn', () => {
    const engine = new GameEngine(quickConfig(true));
    engine.quickTurnFlow = true;
    expect(engine.isActiveWormAI()).toBe(false);
    frames(engine, 30);
    expect(engine.elapsedTime).toBeCloseTo(0.5, 2);
  });

  it('is ignored by a server-driven (remote) engine', () => {
    const engine = new GameEngine(quickConfig(false));
    engine.quickTurnFlow = true;
    engine.setRemoteControlled(true, null);
    const before = engine.turnMachine.turnCount;
    frames(engine, 30);
    expect(engine.turnMachine.turnCount).toBe(before);
  });

  it('ends the retreat when the player fires again', () => {
    const engine = new GameEngine(quickConfig(true));
    engine.quickTurnFlow = true;
    reachPlayerControl(engine);
    engine.turnMachine.transitionTo('RETREAT', RETREAT_DURATION);
    engine.setInput({ fireJustPressed: true });
    engine.tick(FIXED_DT);
    expect(engine.turnMachine.phase).not.toBe('RETREAT');
  });

  it('ends the retreat after standing still, and keeps the full retreat when the option is off', () => {
    const quick = new GameEngine(quickConfig(true));
    const classic = new GameEngine(quickConfig(true));
    quick.quickTurnFlow = true;
    for (const engine of [quick, classic]) {
      reachPlayerControl(engine);
      engine.turnMachine.transitionTo('RETREAT', RETREAT_DURATION);
    }
    const idleFrames = Math.ceil((RETREAT_IDLE_END + 0.1) / FRAME);
    frames(quick, idleFrames);
    frames(classic, idleFrames);
    expect(quick.turnMachine.phase).not.toBe('RETREAT');
    expect(classic.turnMachine.phase).toBe('RETREAT');
  });

  it('keeps the retreat while the worm is walking away', () => {
    const engine = new GameEngine(quickConfig(true));
    engine.quickTurnFlow = true;
    reachPlayerControl(engine);
    engine.turnMachine.transitionTo('RETREAT', RETREAT_DURATION);
    const worm = engine.getActiveWorm()!;
    const dir = worm.x < 1000 ? { right: true } : { left: true };
    engine.setInput(dir);
    frames(engine, Math.ceil((RETREAT_IDLE_END + 0.2) / FRAME));
    expect(engine.turnMachine.phase).toBe('RETREAT');
  });
});

describe('Aim assist arc', () => {
  it('is on for Quick match and only previews the start of the flight', () => {
    const cfg = quickConfig(true);
    expect(cfg.aimAssistArc).toBe(true);
    const engine = new GameEngine(cfg);
    reachPlayerControl(engine);
    const worm = engine.getActiveWorm()!;
    const team = engine.getActiveTeam()!;
    engine.selectWeapon('seed_bomb');
    worm.chargeRatio = 0.6;
    const before = JSON.stringify([engine.worms, engine.teams, engine.projectiles]);
    const short = practiceArc(engine, worm, team, AIM_ASSIST_ARC_TICKS);
    const full = practiceArc(engine, worm, team);
    expect(short.points.length).toBeGreaterThan(2);
    expect(short.points.length).toBeLessThan(full.points.length);
    expect(short.points.length).toBeLessThanOrEqual(Math.floor(AIM_ASSIST_ARC_TICKS / 3) + 2);
    expect(JSON.stringify([engine.worms, engine.teams, engine.projectiles])).toBe(before);
  });
});

describe('Story career', () => {
  const skinA = POKEMON_SKINS[0].id;
  const skinB = POKEMON_SKINS[1].id;
  const summary = {
    wormStats: [
      { wormId: 'p1', name: 'A', skinId: skinA, teamId: STORY_PLAYER_TEAM_ID, alive: true, hpLeft: 40, damageDealt: 120, kos: 1, shots: 3, bestShot: 70 },
      { wormId: 'e1', name: 'B', skinId: skinB, teamId: 'story_enemy', alive: false, hpLeft: 0, damageDealt: 300, kos: 2, shots: 4, bestShot: 90 },
    ],
  } as unknown as MatchSummary;

  it('adds mastery and career damage for the player worms only, win or lose', () => {
    const profile = { creatureMastery: {}, totalDamage: 500 } as unknown as TrainerProfile;
    for (const won of [true, false]) {
      const res = applyStoryCareer(profile, summary, won);
      expect(res.damage).toBe(120);
      expect(res.profile.totalDamage).toBe((profile.totalDamage ?? 0) + 120);
      expect(res.profile.creatureMastery?.[skinA]).toMatchObject({ matches: 1, kos: 1, damage: 120, wins: won ? 1 : 0, bestShot: 70 });
      expect(res.profile.creatureMastery?.[skinB]).toBeUndefined();
      // 1 match (20) + 1 KO (35) = 55 ≥ 50: Bronze, worth 20 XP
      expect(res.masteryUps).toEqual([{ skinId: skinA, tier: 'bronze' }]);
      expect(res.masteryXp).toBe(20);
    }
    expect(profile.creatureMastery?.[skinA]).toBeUndefined();
  });

  it('pays a capped consolation XP for a lost level', () => {
    expect(storyDefeatXp(0)).toBe(STORY_DEFEAT_XP);
    expect(storyDefeatXp(120)).toBe(STORY_DEFEAT_XP + 12);
    expect(storyDefeatXp(100000)).toBe(STORY_DEFEAT_XP + STORY_DEFEAT_DAMAGE_XP_CAP);
  });
});
