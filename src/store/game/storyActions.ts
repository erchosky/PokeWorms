import { recordStoryMissionProgress } from '../../data/missions';
import { applyStoryCareer, storyDefeatXp } from '../../data/storyCareer';
import { PokemonSkinId } from '../../data/pokemonSkins';
import {
  evaluateProfileAchievements,
  getUnlockedOfflineSkins,
  grantTrainerXp,
  levelRewardsBetween,
  saveTrainerProfile,
  TrainerProfile,
} from '../../data/progression';
import {
  betTokens,
  buildStoryMatchConfig,
  getStoryChapter,
  getStoryLevel,
  loadStoryLevels,
  storyLevelsLoaded,
  TOKEN_XP,
} from '../../data/story/storyCampaign';
import {
  applyStoryResult,
  chapterNodeStates,
  collectStarMilestones,
  getChapterRun,
  isChapterUnlocked,
  loadStoryProgress,
  resetChapterRun,
  saveStoryProgress,
  StoryProgress,
  storyOverview,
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
  | 'clearStoryBriefing'
  | 'setStoryChapter'
  | 'startStoryLevel'
  | 'finishStoryLevel'
  | 'retryStoryLevel'
  | 'closeStoryResult'
  | 'resetStoryChapter'
> {
  const enterStory = (focus?: { chapterId: number; levelId?: StoryLevelId | null }) => {
    const storyProgress = loadStoryProgress();
    // Older saves (from before the story achievements) get them as soon as the map opens
    const evald = evaluateProfileAchievements(withStoryTotals(get().trainerProfile, storyProgress));
    if (evald.newlyUnlocked.length > 0) {
      // Live toasts only render inside a match: use the app-wide toasts on the map
      void import('../useOnlineStore').then(({ useOnlineStore }) => {
        for (const def of evald.newlyUnlocked) {
          useOnlineStore.getState().pushToast('success', `🏆 ${def.title}: ${def.description} (+${def.xpReward} XP)`);
        }
      });
    }
    set({
      screen: 'story',
      storyProgress,
      storyResult: null,
      trainerProfile: evald.profile,
      storyBriefing: focus?.levelId ?? null,
      ...(focus ? { storyChapter: focus.chapterId } : {}),
      ...CLOSED_OVERLAYS,
    });
  };

  return {
    openStory: (focus) => {
      if (storyLevelsLoaded()) {
        enterStory(focus);
        return;
      }
      void loadStoryLevels().then(
        () => enterStory(focus),
        () => {
          void import('../useOnlineStore').then(({ useOnlineStore }) =>
            useOnlineStore.getState().pushToast('error', 'No se pudo cargar el modo historia. Revisa la conexión y vuelve a intentarlo.'),
          );
        },
      );
    },

    clearStoryBriefing: () => set({ storyBriefing: null }),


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
        storyBriefing: null,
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
      const applied = applyStoryResult(before, result, tokensWon, session.asRunStep);
      const milestones = won ? collectStarMilestones(applied) : { progress: applied, reached: [] };
      const next = milestones.progress;
      saveStoryProgress(next);

      const prevLevel = get().trainerProfile.level;
      const skinsBefore = getUnlockedOfflineSkins(get().trainerProfile);
      const unlocked = new Set<PokemonSkinId>();
      // Win or lose, the level counts for creature mastery and the career damage total
      const career = applyStoryCareer(get().trainerProfile, summary, won);
      const stars = won ? result.stars.filter(Boolean).length : 0;
      const xpGained =
        (won
          ? LEVEL_XP +
            stars * STAR_XP +
            tokensWon * TOKEN_XP +
            (firstClear ? FIRST_CLEAR_XP : 0) +
            milestones.reached.reduce((sum, m) => sum + m.xp, 0)
          : storyDefeatXp(career.damage)) + career.masteryXp;
      const granted = grantTrainerXp(xpGained, career.profile);
      granted.newlyUnlockedSkins.forEach((id) => unlocked.add(id));
      // Story totals feed the story achievements; their XP can unlock more Poké-Worms too
      const evald = evaluateProfileAchievements(withStoryTotals(granted.profile, next));
      evald.newlyUnlockedSkins.forEach((id) => unlocked.add(id));
      const trainerProfile = evald.profile;
      const newAchievements = evald.newlyUnlocked;
      const completedMissions = recordStoryMissionProgress({ won, stars, damage: career.damage });
      const leveledUp = trainerProfile.level > prevLevel;
      const newlyUnlockedSkins = [...unlocked];
      soundEngine.playMatchOutcome(won ? 'victory' : 'defeat');
      if (leveledUp) window.setTimeout(() => soundEngine.playLevelUp(), 1600);
      else if (newlyUnlockedSkins.length > 0) window.setTimeout(() => soundEngine.playCreatureUnlock(), 1600);

      const newRecruits = next.recruits.filter((id) => !before.recruits.includes(id));
      const chapterFinished = Boolean(next.runs[String(level.chapter)]?.finished && !before.runs[String(level.chapter)]?.finished);
      set({
        storyProgress: next,
        trainerProfile,
        storyResult: {
          result,
          tokensWon,
          xpGained,
          masteryUps: career.masteryUps,
          leveledUp,
          newRecruits,
          firstClear,
          chapterFinished,
          asRunStep: session.asRunStep,
          relaxed: session.relaxed,
          newLevel: trainerProfile.level,
          newlyUnlockedSkins,
          newAchievements,
          levelRewards: levelRewardsBetween(prevLevel, trainerProfile.level),
          completedMissions,
          starMilestones: milestones.reached.map((m) => ({ ...m })),
        },
        screen: 'story',
        activeMatchConfig: null,
        hud: null,
        lastSummary: summary,
        ...CLOSED_OVERLAYS,
      });
      // Store subscribers (the story guardian sync) may unlock more Poké-Worms as the progress
      // lands: the result panel announces those too, so nothing is unlocked in silence
      const late = [...getUnlockedOfflineSkins(get().trainerProfile)].filter(
        (id) => !skinsBefore.has(id) && !newlyUnlockedSkins.includes(id),
      );
      if (late.length > 0) {
        set((s) =>
          s.storyResult ? { storyResult: { ...s.storyResult, newlyUnlockedSkins: [...s.storyResult.newlyUnlockedSkins, ...late] } } : {},
        );
      }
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

/** The trainer profile with the story totals copied in (saved), so achievements can read them. */
function withStoryTotals(profile: TrainerProfile, progress: StoryProgress): TrainerProfile {
  const o = storyOverview(progress);
  if (
    profile.storyStars === o.stars &&
    profile.storyChapters === o.chaptersBeaten &&
    profile.storyMastered === o.chaptersMastered
  ) {
    return profile;
  }
  const next = { ...profile, storyStars: o.stars, storyChapters: o.chaptersBeaten, storyMastered: o.chaptersMastered };
  saveTrainerProfile(next);
  return next;
}
