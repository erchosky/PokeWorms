import { buildDailyChallengeConfig } from '../../data/missions';
import { getUnlockedOfflineSkins } from '../../data/progression';
import { createPracticeConfig, createTutorialConfig, pickTutorialCast } from '../../data/tutorial';
import { clearLocalMatch, loadLocalMatch, usesLocalSave } from '../../engine/MatchPersistence';
import { ControllerType, MatchConfig } from '../../engine/types';
import { musicSequencer } from '../../audio/MusicSequencer';
import { soundEngine } from '../../audio/SoundEngine';
import { GameStoreState, StoreSet, StoreGet } from './gameStoreTypes';
import { cloneMatchConfig, randomSeed, sanitizeMatchConfig, createQuickMatchConfig, getSetupIssues } from './matchConfigFactory';
import { persistLastCustomSetup } from './settingsPersistence';

/** Every match overlay closed: a new match (or the menu) always starts with a clean screen. */
const CLOSED_OVERLAYS = {
  achievementsOpen: false,
  arsenalOpen: false,
  pauseOpen: false,
  typeChartOpen: false,
  settingsOpen: false,
  photoMode: false,
} as const;

/** Screen navigation and starting/leaving matches (quick, local, daily, tutorial, online, rematch). */
export function createMatchFlowActions(
  set: StoreSet,
  get: StoreGet,
): Pick<GameStoreState, 'setScreen' | 'startQuickMatch' | 'openLocalMultiplayerSetup' | 'resumeSavedLocalMatch' | 'clearPendingResumeSave' | 'startDailyChallenge' | 'startTutorial' | 'startPractice' | 'startConfiguredMatch' | 'startOnlineMatch' | 'rematch' | 'restartSameSeed' | 'returnToMenu'> {
  type LaunchMode =
    | { kind: 'new' | 'custom' }
    | { kind: 'resume'; save: NonNullable<GameStoreState['pendingResumeSave']> }
    | { kind: 'online'; hud: NonNullable<GameStoreState['hud']> };

  function launch(config: MatchConfig, mode: LaunchMode = { kind: 'new' }) {
    soundEngine.unlock();
    musicSequencer.notifyUserGesture();
    if (mode.kind !== 'resume' && usesLocalSave(config, mode.kind === 'online')) clearLocalMatch();
    if (mode.kind === 'custom') persistLastCustomSetup(config);
    set((s) => ({
      activeMatchConfig: config,
      setupConfig: mode.kind === 'custom' ? config : s.setupConfig,
      pendingResumeSave: mode.kind === 'resume' ? mode.save : null,
      matchRunId: s.matchRunId + 1,
      screen: 'playing',
      hud: mode.kind === 'online' ? mode.hud : null,
      lastSummary: null,
      lastProgressionReward: null,
      recentlyCompletedMissions: [],
      liveToast: null,
      ...CLOSED_OVERLAYS,
    }));
  }

  function tutorialCast() {
    const profile = get().trainerProfile;
    return pickTutorialCast(getUnlockedOfflineSkins(profile), profile.creatureMastery ?? {});
  }

  return {
    setScreen: (screen) => set({ screen, ...CLOSED_OVERLAYS }),

    startQuickMatch: () => {
      const { adaptiveAi, trainerProfile } = get();
      const delta = adaptiveAi ? trainerProfile.adaptiveAiDelta : 0;
      const starter = trainerProfile.starterPresetId
        ? (trainerProfile.savedTeamPresets ?? []).find((p) => p.id === trainerProfile.starterPresetId)
        : undefined;
      launch(
        createQuickMatchConfig(delta, getUnlockedOfflineSkins(trainerProfile), {
          starter,
          // First two quick matches: the beginner item kit and the soft in-match hints
          newcomer: trainerProfile.matchesPlayed < 2,
        }),
      );
    },

    openLocalMultiplayerSetup: () => {
      const base = sanitizeMatchConfig(get().setupConfig);
      const teams = base.teams.map((t, idx) => ({
        ...t,
        controller: 'human' as ControllerType,
        name: `Jugador ${idx + 1}`,
      }));
      set({
        setupConfig: { ...base, teams, seed: randomSeed(), humanFirst: undefined },
        screen: 'setup',
        ...CLOSED_OVERLAYS,
      });
    },

    resumeSavedLocalMatch: () => {
      const saved = loadLocalMatch();
      if (!saved) return false;
      launch(saved.config, { kind: 'resume', save: saved });
      return true;
    },

    clearPendingResumeSave: () => set({ pendingResumeSave: null }),

    startDailyChallenge: () => {
      const { config, mutator } = buildDailyChallengeConfig();
      launch({ ...config, humanFirst: true, dailyMutatorId: mutator.id });
    },

    startTutorial: () => launch(createTutorialConfig(tutorialCast())),
    startPractice: () => launch(createPracticeConfig(tutorialCast().playerSkinId)),

    startConfiguredMatch: () => {
      const { setupConfig, trainerProfile } = get();
      const cfg = sanitizeMatchConfig(setupConfig);
      if (getSetupIssues(cfg, getUnlockedOfflineSkins(trainerProfile)).length > 0) return;
      launch(cfg, { kind: 'custom' });
    },

    startOnlineMatch: (config, hud) => launch(config, { kind: 'online', hud }),

    rematch: () => {
      const next = cloneMatchConfig(get().activeMatchConfig ?? get().setupConfig);
      if (!next.isDailyChallenge) next.seed = randomSeed();
      launch(next);
    },

    restartSameSeed: () => launch(cloneMatchConfig(get().activeMatchConfig ?? get().setupConfig)),

    returnToMenu: () =>
      set({
        // Leaving a story level goes back to the chapter map, not the main menu
        screen: get().activeMatchConfig?.story ? 'story' : 'menu',
        activeMatchConfig: null,
        pendingResumeSave: null,
        hud: null,
        ...CLOSED_OVERLAYS,
      }),
  };
}
