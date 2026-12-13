import { beforeAll, describe, expect, it } from 'vitest';
import {
  buildStoryMatchConfig,
  loadStoryLevels,
  setStoryContextProvider,
} from '../../src/data/story/storyCampaign';
import { STORY_FOSSILS } from '../../src/data/story/storyFossils';
import { emptyStoryProgress, type StoryProgress } from '../../src/data/story/storyProgress';
import { storyConsequences, storyMemoryLine } from '../../src/data/story/storyMemory';
import type { StoryRosterMember } from '../../src/data/story/storyTypes';
import { loadTrainerProfile } from '../../src/data/progression';
import { GameEngine } from '../../src/engine/GameEngine';
import { triggerExplosion } from '../../src/engine/game/combat';
import { FIXED_DT } from '../../src/engine/types';

const STARTERS: StoryRosterMember[] = [
  { skinId: 'charizorm', name: 'Charizorm', hpFrac: 1, wounded: false },
  { skinId: 'blastworm', name: 'Blastworm', hpFrac: 1, wounded: false },
  { skinId: 'venuworm', name: 'Venuworm', hpFrac: 1, wounded: false },
];

function progressWith(patch: Partial<StoryProgress>): StoryProgress {
  return { ...emptyStoryProgress(), ...patch };
}

beforeAll(async () => {
  await loadStoryLevels();
});

describe('fossils', () => {
  it.each(STORY_FOSSILS.map((f) => [f.levelId, f] as const))('%s buries its fossil under solid rock', (levelId, f) => {
    const engine = new GameEngine(buildStoryMatchConfig(levelId, STARTERS, [], false));
    const fossil = engine.story?.fossil;
    expect(fossil?.id).toBe(f.id);
    expect(engine.terrain.isSolid(fossil!.x, fossil!.y)).toBe(true);
    expect(fossil!.y).toBeLessThan(engine.waterLevel);
  });

  it('Gloomworm warns that something of his is buried when the level starts', () => {
    const engine = new GameEngine(buildStoryMatchConfig('1-2', STARTERS, [], false));
    for (let i = 0; i < 600 && engine.turnMachine.phase !== 'PLAYER_CONTROL'; i++) engine.fixedStep(FIXED_DT);
    expect(engine.eventLog.some((l) => l.includes('enterré algo mío'))).toBe(true);
  });

  it('blasting the rock digs it out and the level result keeps it', () => {
    const engine = new GameEngine(buildStoryMatchConfig('1-2', STARTERS, [], false));
    const fossil = engine.story!.fossil!;
    engine.fixedStep(FIXED_DT);
    expect(fossil.found).toBe(false);
    triggerExplosion(engine, {
      cx: fossil.x,
      cy: fossil.y,
      blastRadius: 40,
      baseDamage: 0,
      weaponKnockback: 0,
      attackType: 'normal',
      weaponId: 'seed_bomb',
      attackerTeamId: 'story_player',
      destroysTerrain: true,
    });
    for (let i = 0; i < 5; i++) engine.fixedStep(FIXED_DT);
    expect(fossil.found).toBe(true);
    expect(engine.story!.buildResult().fossilsFound).toEqual(['f01']);
  });
});

describe("Gloomworm's memory and the forks that come back", () => {
  const profile = loadTrainerProfile();

  it('remembers repeated defeats before anything else', () => {
    const p = progressWith({ defeatStreak: { '2-2': 4 } });
    expect(storyMemoryLine('2-2', STARTERS, { progress: p, profile, fossilsFound: [] })).toContain('4 veces');
  });

  it('notices a player who always takes the hard path', () => {
    const runs = Object.fromEntries(
      [1, 2, 3].map((c) => [String(c), { roster: STARTERS, completed: [`${c}-1`, `${c}-2`, `${c}-3A`], finished: true }]),
    );
    const line = storyMemoryLine('4-1', STARTERS, { progress: progressWith({ runs, tokens: 3 }), profile, fossilsFound: [] });
    expect(line).toContain('camino difícil');
  });

  it("the previous chapter's fork changes the next chapter's first level", () => {
    const hard = progressWith({ runs: { '1': { roster: STARTERS, completed: ['1-3A'], finished: true } } });
    const easy = progressWith({ runs: { '1': { roster: STARTERS, completed: ['1-3B'], finished: true } } });
    expect(storyConsequences('2-1', hard)).toMatchObject([{ from: '1-3A', enemyHpMul: 0.88 }]);
    expect(storyConsequences('2-1', easy)).toMatchObject([{ from: '1-3B', medkit: true, enemyHpMul: 1.1 }]);
    expect(storyConsequences('2-2', hard)).toEqual([]);
  });

  it('an arc of hard forks weakens its final boss', () => {
    const runs = Object.fromEntries(
      [1, 2, 3, 4, 5].map((c) => [String(c), { roster: STARTERS, completed: [`${c}-3${c === 5 ? 'B' : 'A'}`], finished: true }]),
    );
    expect(storyConsequences('6-5', progressWith({ runs }))).toMatchObject([{ enemyHpMul: 0.85 }]);
  });

  it('consequences reach the match: weaker foes and the opening lines', () => {
    const plain = new GameEngine(buildStoryMatchConfig('2-1', STARTERS, [], false));
    const enemyHp = (e: GameEngine) => e.worms.filter((w) => w.teamId !== 'story_player').map((w) => w.maxHp);
    setStoryContextProvider(() => ({
      memoryLine: 'Te recuerdo.',
      consequences: [{ from: '1-3A', text: 'Respeto.', enemyHpMul: 0.5 }],
    }));
    try {
      const cfg = buildStoryMatchConfig('2-1', STARTERS, [], false);
      expect(cfg.story?.memoryLine).toBe('Te recuerdo.');
      const engine = new GameEngine(cfg);
      expect(enemyHp(engine).reduce((a, b) => a + b, 0)).toBeLessThan(enemyHp(plain).reduce((a, b) => a + b, 0) * 0.6);
    } finally {
      setStoryContextProvider(null);
    }
  });
});
