import '../../src/data/story/storyLevels';
import { describe, expect, it } from 'vitest';
import { CHAPTER_1_LEVELS } from '../../src/data/story/chapter1';
import {
  availableBets,
  buildStoryMatchConfig,
  CHAPTER_BOSS_SKINS,
  getStoryChapter,
  STORY_ACTS,
  STORY_CHAPTERS,
  STORY_ENEMY_TEAM_ID,
  STORY_PLAYER_TEAM_ID,
  storyActForChapter,
} from '../../src/data/story/storyCampaign';
import { MAJOR_TWISTS, SEASON_2_TEASER } from '../../src/data/story/storyLines';
import {
  applyStoryResult,
  chapterNodeStates,
  emptyStoryProgress,
  getChapterRun,
  hasSeasonMedal,
  isActRevealed,
  resetChapterRun,
} from '../../src/data/story/storyProgress';
import type { StoryLevelResult, StoryRosterMember } from '../../src/data/story/storyTypes';
import { BlastHitResult } from '../../src/engine/CombatResolver';
import { GameEngine } from '../../src/engine/GameEngine';
import { applyHitToWorm, triggerExplosion } from '../../src/engine/game/combat';
import { groundSurfaceY } from '../../src/engine/story/StoryRuntime';
import { FIXED_DT, INITIAL_WATER_LEVEL, MatchConfig, WORM_HALF_H } from '../../src/engine/types';

const STARTERS: StoryRosterMember[] = [
  { skinId: 'charizorm', name: 'Charizorm', hpFrac: 1, wounded: false },
  { skinId: 'blastworm', name: 'Blastworm', hpFrac: 1, wounded: false },
  { skinId: 'venuworm', name: 'Venuworm', hpFrac: 1, wounded: false },
];

function engineFor(levelId: string, roster: StoryRosterMember[] = STARTERS, patch: Partial<MatchConfig> = {}) {
  const cfg = { ...buildStoryMatchConfig(levelId, roster, [], false), ...patch };
  return new GameEngine(cfg);
}

function blast(engine: GameEngine, x: number, y: number, radius = 44, damage = 40, teamId = STORY_PLAYER_TEAM_ID) {
  triggerExplosion(engine, {
    cx: x,
    cy: y,
    blastRadius: radius,
    baseDamage: damage,
    weaponKnockback: 1,
    attackType: 'fire',
    weaponId: 'flamethrower',
    attackerTeamId: teamId,
    destroysTerrain: false,
  });
}

function run(engine: GameEngine, seconds: number) {
  const steps = Math.round(seconds / FIXED_DT);
  for (let i = 0; i < steps; i++) engine.fixedStep(FIXED_DT);
}

function hit(wormId: string, damage: number, category: BlastHitResult['effectivenessCategory']): BlastHitResult {
  return {
    wormId,
    damage,
    knockbackVx: 0,
    knockbackVy: 0,
    effectivenessLabel: null,
    effectivenessCategory: category,
    typeMultiplier: category === 'super' ? 1.75 : 1,
    appliedStatus: null,
    passiveTriggered: null,
  };
}

describe('story levels build a playable, hand-made match', () => {
  it.each(CHAPTER_1_LEVELS.map((l) => l.id))('%s spawns every worm on solid ground above the water', (id) => {
    const engine = engineFor(id);
    expect(engine.story).not.toBeNull();
    for (const w of engine.worms) {
      const ground = groundSurfaceY(engine.terrain, w.x);
      expect(ground).toBeLessThan(INITIAL_WATER_LEVEL - 40);
      expect(Math.abs(w.y - (ground - WORM_HALF_H - 1))).toBeLessThan(3);
    }
    for (const p of engine.story!.props) {
      expect(engine.terrain.isSolid(p.x, p.y + 1)).toBe(true);
    }
    // The player always opens a story level
    expect(engine.getActiveTeam()?.id).toBe(STORY_PLAYER_TEAM_ID);
    expect(engine.story!.isCaged(engine.activeWormId)).toBe(false);
  });

  it('never uses the local match save nor the round-40 safety sudden death', () => {
    const engine = engineFor('1-4');
    expect(engine.turnMachine.roundsUntilSuddenDeath()).toBeNull();
  });
});

describe('1-1 · cages', () => {
  it('keeps prisoners out of the turn order and out of harm until their cage breaks', () => {
    const engine = engineFor('1-1', [STARTERS[0]]);
    const story = engine.story!;
    const team = engine.teams.find((t) => t.id === STORY_PLAYER_TEAM_ID)!;
    const [hero, blastId] = team.wormIds;
    const prisoner = engine.wormById.get(blastId)!;
    expect(story.isCaged(blastId)).toBe(true);
    expect(engine.activeWormId).toBe(hero);

    const roster = () => engine.getHudSnapshot().teams.find(t => t.id === team.id);
    const queue = () => engine.getHudSnapshot().turnQueue?.map(t => t.wormId);
    expect(roster()?.aliveCount).toBe(1);
    expect(queue()).not.toContain(blastId);

    // Hits on a caged worm are ignored
    applyHitToWorm(engine, hit(blastId, 50, 'neutral'), undefined, STORY_ENEMY_TEAM_ID);
    expect(prisoner.hp).toBe(prisoner.maxHp);

    // AI never sees the prisoner as a target
    expect(story.aiVisibleWorms(engine.worms).some((w) => w.id === blastId)).toBe(false);

    const cage = story.props.find((p) => p.id === 'cage_a')!;
    blast(engine, cage.x, cage.y - 20);
    expect(cage.alive).toBe(false);
    expect(story.isCaged(blastId)).toBe(false);
    expect(roster()?.aliveCount).toBe(2);
    expect(queue()).toContain(blastId);
    expect(story.getHud().objectives[0].progress).toBe('1/2');
  });

  it('wins only when both cages are open and the minions are down', () => {
    const engine = engineFor('1-1', [STARTERS[0]]);
    const story = engine.story!;
    for (const w of engine.worms) if (w.teamId === STORY_ENEMY_TEAM_ID) { w.hp = 0; w.alive = false; }
    expect(story.evaluate()).toBeNull();
    for (const cage of story.props) blast(engine, cage.x, cage.y - 20);
    expect(story.evaluate()).toBe('victory');
    const result = story.buildResult();
    expect(result.stars[0]).toBe(true);
    expect(result.stars[1]).toBe(true); // freed in round 1
    expect(result.playerWorms.filter((w) => w.joinsRoster && w.freed)).toHaveLength(2);
  });

  it('loses when the only free worm falls', () => {
    const engine = engineFor('1-1', [STARTERS[0]]);
    const hero = engine.getActiveWorm()!;
    hero.hp = 0;
    hero.alive = false;
    expect(engine.story!.evaluate()).toBe('defeat');
    expect(engine.story!.buildResult().defeatReason).toMatch(/caído/);
  });
});

describe('1-3B · effigy puzzle', () => {
  it('limits the arsenal, rewards a double break and fails when shots run out', () => {
    const engine = engineFor('1-3B');
    const story = engine.story!;
    const team = engine.getActiveTeam()!;
    expect(team.ammo.flamethrower).toBe(0);
    expect(team.ammo.seed_bomb).toBe(2);
    expect(story.getHud().alerts).toContain('Disparos: 5');

    const [a, b] = story.props;
    story.onWeaponFired(STORY_PLAYER_TEAM_ID);
    blast(engine, (a.x + b.x) / 2, a.y - 18);
    expect(a.alive && b.alive).toBe(false);

    // Out of ammo with effigies standing = defeat
    for (const k of Object.keys(team.ammo) as (keyof typeof team.ammo)[]) team.ammo[k] = 0;
    expect(story.evaluate()).toBe('defeat');
    const result = story.buildResult();
    expect(result.defeatReason).toMatch(/disparos/);
    expect(result.stars).toEqual([false, false, false]);
  });

  it('wins with two shots and both bonus stars', () => {
    const engine = engineFor('1-3B');
    const story = engine.story!;
    const [a, b, c, d] = story.props;
    story.onWeaponFired(STORY_PLAYER_TEAM_ID);
    blast(engine, (a.x + b.x) / 2, a.y - 18);
    story.onWeaponFired(STORY_PLAYER_TEAM_ID);
    blast(engine, c.x, c.y - 18);
    blast(engine, d.x, d.y - 18);
    expect(story.evaluate()).toBe('victory');
    expect(story.buildResult().stars).toEqual([true, true, true]);
  });
});

describe('1-3A · rising water', () => {
  it('floods the cages round after round and fails once both prisoners drown', () => {
    const engine = engineFor('1-3A');
    const story = engine.story!;
    const start = engine.waterLevel;
    // Twist fires on the first player turn intro
    run(engine, 3);
    expect(engine.waterLevel).toBeLessThan(start);
    expect(story.getHud().alerts).toContain('El agua sube cada ronda');

    // Push the sea over both cages
    for (let r = 0; r < 12; r++) {
      (story as unknown as { raiseWater(): void }).raiseWater();
    }
    run(engine, 8);
    const prisoners = story.buildResult().playerWorms.filter((w) => !w.fromRoster);
    expect(prisoners.every((w) => !w.alive)).toBe(true);
    expect(story.evaluate()).toBe('defeat');
    expect(story.buildResult().defeatReason).toMatch(/prisioneros/);
  });
});

describe('1-5 · guardian', () => {
  it('blocks non-super hits in phase 1, then relocates and sprouts in phase 2', () => {
    const engine = engineFor('1-5');
    const story = engine.story!;
    const boss = engine.worms.find((w) => story.isBoss(w.id))!;
    expect(boss.maxHp).toBeGreaterThan(250);
    expect(story.getHud().boss?.shield).toBe(true);

    applyHitToWorm(engine, hit(boss.id, 60, 'neutral'), undefined, STORY_PLAYER_TEAM_ID);
    expect(boss.hp).toBe(boss.maxHp);
    applyHitToWorm(engine, hit(boss.id, 60, 'super'), undefined, STORY_PLAYER_TEAM_ID);
    expect(boss.hp).toBe(boss.maxHp - 60);

    boss.hp = Math.floor(boss.maxHp * 0.6);
    story.update(FIXED_DT);
    expect(story.getHud().boss?.phase).toBe(2);
    expect(story.getHud().boss?.shield).toBe(false);
    // World changes wait for the next turn start
    story.onTurnIntro();
    expect(Math.abs(boss.x - 1150)).toBeLessThan(2);
    expect(story.props.filter((p) => p.kind === 'sprout' && !p.hidden)).toHaveLength(2);
  });

  it('applies thick-shell and relaxed modifiers to enemy health', () => {
    const base = engineFor('1-5');
    const thick = new GameEngine(buildStoryMatchConfig('1-5', STARTERS, ['thick_shell'], false));
    const relaxed = new GameEngine(buildStoryMatchConfig('1-5', STARTERS, [], true));
    const hp = (e: GameEngine) => e.worms.find((w) => e.story!.isBoss(w.id))!.maxHp;
    expect(hp(thick)).toBeGreaterThan(hp(base));
    expect(hp(relaxed)).toBeLessThan(hp(base));
  });
});

describe('bets', () => {
  it('offers "one less" only with a spare worm and drops the last roster member', () => {
    const lvl = CHAPTER_1_LEVELS[0];
    expect(availableBets(lvl, [STARTERS[0]]).map((b) => b.id)).not.toContain('one_less');
    const cfg = buildStoryMatchConfig('1-2', STARTERS, ['one_less'], false);
    expect(cfg.story?.rosterCount).toBe(2);
    expect(cfg.teams[0].members.map((m) => m.skinId)).toEqual(['charizorm', 'blastworm']);
  });

  it('wild wind is strong every turn', () => {
    const engine = new GameEngine(buildStoryMatchConfig('1-2', STARTERS, ['wild_wind'], false));
    for (let i = 0; i < 4; i++) {
      engine.story!.onTurnIntro();
      expect(Math.abs(engine.wind)).toBeGreaterThanOrEqual(70);
    }
  });
});

describe('chapter progress', () => {
  const chapter = getStoryChapter(1)!;

  function result(levelId: string, outcome: 'victory' | 'defeat', worms: StoryLevelResult['playerWorms']): StoryLevelResult {
    return { levelId, outcome, stars: [outcome === 'victory', true, false], rounds: 4, shots: 3, playerWorms: worms };
  }

  it('recruits freed prisoners, keeps HP between levels and wounds the fallen', () => {
    let p = emptyStoryProgress();
    expect(getChapterRun(p, 1).roster.map((m) => m.skinId)).toEqual(['charizorm']);
    p = applyStoryResult(p, result('1-1', 'victory', [
      { skinId: 'charizorm', name: 'Charizorm', hpFrac: 0.6, alive: true, fromRoster: true, joinsRoster: false, freed: false },
      { skinId: 'blastworm', name: 'Blastworm', hpFrac: 0, alive: false, fromRoster: false, joinsRoster: true, freed: true },
      { skinId: 'venuworm', name: 'Venuworm', hpFrac: 1, alive: true, fromRoster: false, joinsRoster: true, freed: true },
    ]), 0, true);
    const roster = getChapterRun(p, 1).roster;
    expect(roster.map((m) => m.skinId)).toEqual(['charizorm', 'venuworm']);
    expect(roster[0].hpFrac).toBeCloseTo(0.6);

    const states = chapterNodeStates(chapter.steps, getChapterRun(p, 1));
    expect(states['1-1']).toBe('done');
    expect(states['1-2']).toBe('available');
    expect(states['1-3A']).toBe('locked');
  });

  it('a fork closes the other branch, the spring heals and defeats build a streak', () => {
    let p = emptyStoryProgress();
    p.runs['1'] = { roster: STARTERS.map((m) => ({ ...m, hpFrac: 0.3 })), completed: ['1-1', '1-2'], finished: false };
    p = applyStoryResult(p, result('1-3B', 'defeat', []), 0, true);
    p = applyStoryResult(p, result('1-3B', 'defeat', []), 0, true);
    expect(p.defeatStreak['1-3B']).toBe(2);
    p = applyStoryResult(p, result('1-3B', 'victory', STARTERS.map((m) => ({
      skinId: m.skinId, name: m.name, hpFrac: 0.3, alive: true, fromRoster: true, joinsRoster: false, freed: false,
    }))), 2, true);
    expect(p.defeatStreak['1-3B']).toBe(0);
    expect(p.tokens).toBe(2);
    expect(getChapterRun(p, 1).roster.every((m) => m.hpFrac === 1)).toBe(true);
    const states = chapterNodeStates(chapter.steps, getChapterRun(p, 1));
    expect(states['1-3A']).toBe('skipped');
    expect(states['1-4']).toBe('available');
    expect(resetChapterRun(p, 1).runs['1']).toBeUndefined();
  });

  it('keeps Acts II–IV hidden in mystery until their previous finale is beaten, and grants Season 1 medal at Cap 20', () => {
    const p = emptyStoryProgress();
    expect(STORY_ACTS).toHaveLength(4);
    expect(storyActForChapter(1).id).toBe(1);
    expect(storyActForChapter(7).id).toBe(2);
    expect(storyActForChapter(11).id).toBe(3);
    expect(storyActForChapter(16).id).toBe(4);
    expect(isActRevealed(p, 1)).toBe(true);
    expect(isActRevealed(p, 2)).toBe(false);
    expect(isActRevealed(p, 3)).toBe(false);
    expect(isActRevealed(p, 4)).toBe(false);
    expect(hasSeasonMedal(p)).toBe(false);

    p.bestStars['6-5'] = [true, false, false];
    expect(isActRevealed(p, 2)).toBe(true);
    expect(isActRevealed(p, 3)).toBe(false);

    p.bestStars['10-5'] = [true, false, false];
    expect(isActRevealed(p, 3)).toBe(true);
    expect(isActRevealed(p, 4)).toBe(false);

    p.bestStars['15-5'] = [true, false, false];
    expect(isActRevealed(p, 4)).toBe(true);

    p.bestStars['20-5'] = [true, false, false];
    expect(hasSeasonMedal(p)).toBe(true);

    expect(Object.keys(CHAPTER_BOSS_SKINS)).toHaveLength(STORY_CHAPTERS.length);
    expect(MAJOR_TWISTS[4]).toBeDefined();
    expect(MAJOR_TWISTS[6]).toBeDefined();
    expect(MAJOR_TWISTS[10]).toBeDefined();
    expect(MAJOR_TWISTS[15]).toBeDefined();
    expect(SEASON_2_TEASER.features.length).toBeGreaterThanOrEqual(4);
  });
});

describe('full simulated levels (CPU on both sides)', () => {
  it.each(['1-1', '1-2', '1-3A', '1-4', '1-5'])('%s reaches an outcome without stalling', (id) => {
    const cfg = buildStoryMatchConfig(id, STARTERS, [], false);
    cfg.teams[0] = { ...cfg.teams[0], controller: 'ai_lv5' };
    cfg.turnTime = 20;
    const engine = new GameEngine(cfg);
    // Free the prisoners straight away so the CPU player has a full team
    for (const cage of [...engine.story!.props].filter((p) => p.kind === 'cage')) blast(engine, cage.x, cage.y - 20);
    const maxSteps = Math.round(1500 / FIXED_DT);
    for (let i = 0; i < maxSteps && !engine.matchSummary; i++) engine.fixedStep(FIXED_DT);
    expect(engine.matchSummary?.story?.outcome).toMatch(/victory|defeat/);
    expect(engine.findStateCorruption()).toBeNull();
  });
});
