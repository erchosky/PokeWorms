import '../../src/data/story/storyLevels';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildDailyMissions, loadMissionProgress, recordStoryMissionProgress } from '../../src/data/missions';
import {
  evaluateProfileAchievements,
  getCaptureTickets,
  getUnlockedOfflineSkins,
  loadTrainerProfile,
  saveTrainerProfile,
  xpRequiredForLevel,
} from '../../src/data/progression';
import { chapterLevelIds, getStoryChapter, loadStoryLevels, storyLevelsLoaded } from '../../src/data/story/storyCampaign';
import {
  collectStarMilestones,
  emptyStoryProgress,
  StoryProgress,
  storyContinuePoint,
  storyOverview,
} from '../../src/data/story/storyProgress';
import type { StoryLevelResult } from '../../src/data/story/storyTypes';
import type { MatchSummary } from '../../src/engine/types';
import { useGameStore } from '../../src/store/useGameStore';

function installMemoryStorage(): void {
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, String(v)),
    removeItem: (k: string) => void store.delete(k),
    clear: () => store.clear(),
  });
  vi.stubGlobal('window', { setTimeout: () => 0 });
}

/** Every star of the given levels. */
function withStars(ids: readonly string[]): StoryProgress {
  const p = emptyStoryProgress();
  for (const id of ids) p.bestStars[id] = [true, true, true];
  return p;
}

function victory(levelId: string, stars: [boolean, boolean, boolean]): StoryLevelResult {
  return {
    levelId,
    outcome: 'victory',
    stars,
    rounds: 2,
    playerWorms: [{ skinId: 'charizorm', name: 'Charizorm', alive: true, hpFrac: 1, fromRoster: true }],
  } as unknown as StoryLevelResult;
}

describe('Story levels load in their own chunk', () => {
  it('registers every chapter once loaded', async () => {
    await loadStoryLevels();
    expect(storyLevelsLoaded()).toBe(true);
    for (let c = 1; c <= 20; c++) {
      const chapter = getStoryChapter(c);
      expect(chapter).toBeDefined();
      expect(chapterLevelIds(chapter!)).toHaveLength(6);
    }
  });
});

describe('Campaign overview, continue point and star milestones', () => {
  it('starts on 1-1 without pushing a "continue" on a fresh profile', () => {
    expect(storyContinuePoint(emptyStoryProgress())).toEqual({ chapterId: 1, levelId: '1-1', started: false });
    const o = storyOverview(emptyStoryProgress());
    expect(o).toMatchObject({ stars: 0, chaptersBeaten: 0, chaptersMastered: 0, percent: 0 });
    expect(o.maxStars).toBe(20 * 6 * 3);
    expect(o.percentLabel).toBe('0');
    expect(storyOverview(withStars(['1-1'])).percentLabel).toBe('<1');
  });

  it('continues the chapter in progress, then the next open chapter', () => {
    const p = emptyStoryProgress();
    p.runs['1'] = { roster: [], completed: ['1-1', '1-2'], finished: false };
    expect(storyContinuePoint(p)).toEqual({ chapterId: 1, levelId: '1-3A', started: true });

    const done = withStars(chapterLevelIds(getStoryChapter(1)!));
    done.runs['1'] = { roster: [], completed: ['1-1', '1-2', '1-3A', '1-4', '1-5'], finished: true };
    expect(storyContinuePoint(done)).toEqual({ chapterId: 2, levelId: '2-1', started: true });
    const o = storyOverview(done);
    expect(o.chaptersBeaten).toBe(1);
    expect(o.chaptersMastered).toBe(1);
    expect(o.stars).toBe(18);
    expect(o.percent).toBe(Math.floor(((18 / 360 + 1 / 20) / 2) * 100));
  });

  it('pays each star milestone once', () => {
    const p = withStars(chapterLevelIds(getStoryChapter(1)!));
    const first = collectStarMilestones(p);
    expect(first.reached.map((m) => m.stars)).toEqual([15]);
    expect(collectStarMilestones(first.progress).reached).toEqual([]);
  });
});

describe('Story counts for missions and achievements', () => {
  beforeEach(() => installMemoryStorage());

  it('a won level advances the daily and weekly story missions; a defeat does not', () => {
    expect(recordStoryMissionProgress({ won: false, stars: 3 })).toEqual([]);
    const done = recordStoryMissionProgress({ won: true, stars: 2 });
    expect(done.map((m) => m.kind)).toEqual(['story_level']);
    const progress = loadMissionProgress();
    const weekly = buildDailyMissions().find((m) => m.kind === 'story_stars')!;
    expect(progress[weekly.id]?.current).toBe(2);
  });

  it('chapters, stars and mastered chapters unlock the story achievements', () => {
    const p = { ...loadTrainerProfile(), storyChapters: 3, storyStars: 30, storyMastered: 1 };
    const ids = evaluateProfileAchievements(p).newlyUnlocked.map((a) => a.id);
    expect(ids).toEqual(expect.arrayContaining(['story_ch1', 'story_ch3', 'story_stars_30', 'story_mastered_1']));
    expect(ids).not.toContain('story_ch6');
  });

  it('a story level-up pays a Capture Ticket (the player picks the Poké-Worm)', () => {
    // One XP short of level 2, which pays the first Capture Ticket
    const profile = { ...loadTrainerProfile(), xp: xpRequiredForLevel(2) - 1, level: 1 };
    saveTrainerProfile(profile);
    const before = getUnlockedOfflineSkins(profile);
    useGameStore.setState({
      trainerProfile: profile,
      storyProgress: emptyStoryProgress(),
      storySession: { levelId: '1-1', bets: [], relaxed: false, asRunStep: true },
    });
    useGameStore.getState().finishStoryLevel({ story: victory('1-1', [true, false, false]) } as unknown as MatchSummary);
    const view = useGameStore.getState().storyResult!;
    expect(view.leveledUp).toBe(true);
    expect(view.newLevel).toBeGreaterThanOrEqual(2);
    // Level Poké-Worms are no longer handed out: a ticket arrives instead
    expect(view.newlyUnlockedSkins.every((id) => !before.has(id))).toBe(true);
    expect(getCaptureTickets(loadTrainerProfile()).available).toBeGreaterThanOrEqual(1);
    expect(view.completedMissions.map((m) => m.kind)).toContain('story_level');
    // The profile mirrors the story totals for the achievements
    expect(loadTrainerProfile().storyStars).toBe(1);
  });
});
