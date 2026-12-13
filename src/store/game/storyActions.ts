import { grantTrainerXp } from '../../data/progression';
import {
  betTokens,
  buildStoryMatchConfig,
  getStoryChapter,
  getStoryLevel,
  TOKEN_XP,
} from '../../data/story/storyCampaign';
import {
  applyStoryResult,
  chapterNodeStates,
  getChapterRun,
  isChapterUnlocked,
  loadStoryProgress,
  resetChapterRun,
  saveStoryProgress,
} from '../../data/story/storyProgress';
import type { StoryBetId, StoryLevelId } from '../../data/story/storyTypes';
import { musicSequencer } from '../../audio/MusicSequencer';
import { soundEngine } from '../../audio/SoundEngine';
import { GameStoreState, StoreGet, StoreSet } from './gameStoreTypes';

const CLOSED_OVERLAYS = {
  achievementsOpen: false,
  arsenalOpen: false,
  pauseOpen: false,
  typeChartOpen: false,
  settingsOpen: false,
  photoMode: false,
} as const;

/** Base experience for a won story level, plus a bonus per star and for the first clear. */
const LEVEL_XP = 60;
const STAR_XP = 30;
const FIRST_CLEAR_XP = 60;

/**
 * Story mode: opening the chapter map, launching a level from the current chapter run (or as a
 * replay of a finished node), and folding the engine's StoryLevelResult into the saved progress.
 */
export function createStoryActions(
  set: StoreSet,
  get: StoreGet,
): Pick<
  GameStoreState,
  | 'openStory'
  | 'setStoryChapter'
  | 'startStoryLevel'
  | 'finishStoryLevel'
  | 'retryStoryLevel'
  | 'closeStoryResult'
  | 'resetStoryChapter'
> {
  return {
    openStory: () =>
      set({ screen: 'story', storyProgress: loadStoryProgress(), storyResult: null, ...CLOSED_OVERLAYS }),

    setStoryChapter: (storyChapter) => set({ storyChapter }),

    startStoryLevel: (levelId: StoryLevelId, bets: StoryBetId[], relaxed: boolean) => {
      const level = getStoryLevel(levelId);
      const chapter = getStoryChapter(level.chapter);
      const progress = get().storyProgress;
      if (!chapter?.playable || !isChapterUnlocked(progress, level.chapter)) return;
      const run = getChapterRun(progress, level.chapter);
      const state = chapterNodeStates(chapter.steps, run)[levelId];
      // Skipped branches open for replays once the chapter is finished
      if (state === 'locked' || (state === 'skipped' && !run.finished)) return;
      const asRunStep = state === 'available' && !run.finished;
      // A replay of a finished node uses the chapter team at full health and changes nothing
      const roster = asRunStep ? run.roster : run.roster.map((m) => ({ ...m, hpFrac: 1, wounded: false }));
      const config = buildStoryMatchConfig(levelId, roster, bets, relaxed);
      soundEngine.unlock();
      musicSequencer.notifyUserGesture();
      set((s) => ({
        activeMatchConfig: config,
        storySession: { levelId, bets: [...bets], relaxed, asRunStep },
        storyResult: null,
        pendingResumeSave: null,
        matchRunId: s.matchRunId + 1,
        screen: 'playing',
        hud: null,
        lastSummary: null,
        lastProgressionReward: null,
        recentlyCompletedMissions: [],
        liveToast: null,
        ...CLOSED_OVERLAYS,
      }));
    },

    finishStoryLevel: (summary) => {
      const session = get().storySession;
      const result = summary.story;
      if (!session || !result) {
        set({ screen: 'story', activeMatchConfig: null, hud: null, ...CLOSED_OVERLAYS });
        return;
      }
      const level = getStoryLevel(result.levelId);
      const won = result.outcome === 'victory';
      const before = get().storyProgress;
      const tokensWon = won ? betTokens(session.bets) : 0;
      const firstClear = won && !before.bestStars[level.id]?.[0];
      const next = applyStoryResult(before, result, tokensWon, session.asRunStep);
      saveStoryProgress(next);

      let xpGained = 0;
      let leveledUp = false;
      let trainerProfile = get().trainerProfile;
      if (won) {
        const stars = result.stars.filter(Boolean).length;
        xpGained = LEVEL_XP + stars * STAR_XP + tokensWon * TOKEN_XP + (firstClear ? FIRST_CLEAR_XP : 0);
        const granted = grantTrainerXp(xpGained, trainerProfile);
        trainerProfile = granted.profile;
        leveledUp = granted.leveledUp;
      }
      soundEngine.playMatchOutcome(won ? 'victory' : 'defeat');
      if (leveledUp) window.setTimeout(() => soundEngine.playLevelUp(), 1600);

      const newRecruits = next.recruits.filter((id) => !before.recruits.includes(id));
      const chapterFinished = Boolean(next.runs[String(level.chapter)]?.finished && !before.runs[String(level.chapter)]?.finished);
      set({
        storyProgress: next,
        trainerProfile,
        storyResult: {
          result,
          tokensWon,
          xpGained,
          leveledUp,
          newRecruits,
          firstClear,
          chapterFinished,
          asRunStep: session.asRunStep,
          relaxed: session.relaxed,
        },
        screen: 'story',
        activeMatchConfig: null,
        hud: null,
        lastSummary: summary,
        ...CLOSED_OVERLAYS,
      });
    },

    retryStoryLevel: () => {
      const session = get().storySession;
      if (!session) return;
      get().startStoryLevel(session.levelId, session.bets, session.relaxed);
    },

    closeStoryResult: () => set({ storyResult: null }),

    resetStoryChapter: (chapterId) => {
      const next = resetChapterRun(get().storyProgress, chapterId);
      saveStoryProgress(next);
      set({ storyProgress: next, storyResult: null });
    },
  };
}
