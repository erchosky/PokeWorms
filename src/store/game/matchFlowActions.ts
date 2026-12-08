import { buildDailyChallengeConfig } from '../../data/missions';
import { getUnlockedOfflineSkins } from '../../data/progression';
import { createPracticeConfig, createTutorialConfig, pickTutorialCast } from '../../data/tutorial';
import { clearLocalMatch, loadLocalMatch } from '../../engine/MatchPersistence';
import { ControllerType, MatchConfig } from '../../engine/types';
import { musicSequencer } from '../../audio/MusicSequencer';
import { soundEngine } from '../../audio/SoundEngine';
import { GameStoreState, StoreSet, StoreGet } from './gameStoreTypes';
import { cloneMatchConfig, randomSeed, sanitizeMatchConfig, createQuickMatchConfig } from './matchConfigFactory';
import { persistLastCustomSetup } from './settingsPersistence';

/** Screen navigation and starting/leaving matches (quick, local, daily, tutorial, online, rematch). */
export function createMatchFlowActions(
  set: StoreSet,
  get: StoreGet,
): Pick<GameStoreState, 'setScreen' | 'startQuickMatch' | 'openLocalMultiplayerSetup' | 'resumeSavedLocalMatch' | 'clearPendingResumeSave' | 'startDailyChallenge' | 'startTutorial' | 'startPractice' | 'startConfiguredMatch' | 'startOnlineMatch' | 'rematch' | 'restartSameSeed' | 'returnToMenu'> {
  return {
    setScreen: (screen) =>
      set({
        screen,
        arsenalOpen: false,
        pauseOpen: false,
        photoMode: false,
      }),

    startQuickMatch: () => {
      soundEngine.unlock();
      musicSequencer.notifyUserGesture();
      clearLocalMatch();
      const state = get();
      const delta = state.adaptiveAi ? state.trainerProfile.adaptiveAiDelta : 0;
      const cfg = createQuickMatchConfig(delta);
      set((s) => ({
        setupConfig: cfg,
        activeMatchConfig: cfg,
        pendingResumeSave: null,
        matchRunId: s.matchRunId + 1,
        screen: 'playing',
        hud: null,
        lastSummary: null,
        lastProgressionReward: null,
        arsenalOpen: false,
        pauseOpen: false,
        typeChartOpen: false,
        settingsOpen: false,
        photoMode: false,
      }));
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
        arsenalOpen: false,
        pauseOpen: false,
        photoMode: false,
      });
    },

    resumeSavedLocalMatch: () => {
      const saved = loadLocalMatch();
      if (!saved) return false;
      soundEngine.unlock();
      musicSequencer.notifyUserGesture();
      set((s) => ({
        setupConfig: saved.config,
        activeMatchConfig: saved.config,
        pendingResumeSave: saved,
        matchRunId: s.matchRunId + 1,
        screen: 'playing',
        hud: null,
        lastSummary: null,
        lastProgressionReward: null,
        arsenalOpen: false,
        pauseOpen: false,
        typeChartOpen: false,
        settingsOpen: false,
        photoMode: false,
      }));
      return true;
    },

    clearPendingResumeSave: () => set({ pendingResumeSave: null }),

    startDailyChallenge: () => {
      soundEngine.unlock();
      musicSequencer.notifyUserGesture();
      clearLocalMatch();
      const { config } = buildDailyChallengeConfig();
      config.humanFirst = true;
      set((s) => ({
        activeMatchConfig: config,
        pendingResumeSave: null,
        matchRunId: s.matchRunId + 1,
        screen: 'playing',
        hud: null,
        lastSummary: null,
        lastProgressionReward: null,
        recentlyCompletedMissions: [],
        arsenalOpen: false,
        pauseOpen: false,
        typeChartOpen: false,
        settingsOpen: false,
        photoMode: false,
      }));
    },

    startTutorial: () => {
      soundEngine.unlock();
      musicSequencer.notifyUserGesture();
      const profile = get().trainerProfile;
      const cfg = createTutorialConfig(
        pickTutorialCast(getUnlockedOfflineSkins(profile), profile.creatureMastery ?? {}),
      );
      set((s) => ({
        activeMatchConfig: cfg,
        pendingResumeSave: null,
        matchRunId: s.matchRunId + 1,
        screen: 'playing',
        hud: null,
        lastSummary: null,
        lastProgressionReward: null,
        arsenalOpen: false,
        pauseOpen: false,
        typeChartOpen: false,
        settingsOpen: false,
        photoMode: false,
      }));
    },

    startPractice: () => {
      soundEngine.unlock();
      musicSequencer.notifyUserGesture();
      const profile = get().trainerProfile;
      const cast = pickTutorialCast(getUnlockedOfflineSkins(profile), profile.creatureMastery ?? {});
      const cfg = createPracticeConfig(cast.playerSkinId);
      set((s) => ({
        activeMatchConfig: cfg,
        pendingResumeSave: null,
        matchRunId: s.matchRunId + 1,
        screen: 'playing',
        hud: null,
        lastSummary: null,
        lastProgressionReward: null,
        arsenalOpen: false,
        pauseOpen: false,
        typeChartOpen: false,
        settingsOpen: false,
        photoMode: false,
      }));
    },

    startConfiguredMatch: () => {
      soundEngine.unlock();
      musicSequencer.notifyUserGesture();
      clearLocalMatch();
      const cfg = sanitizeMatchConfig(get().setupConfig);
      persistLastCustomSetup(cfg);
      set((s) => ({
        setupConfig: cfg,
        activeMatchConfig: cfg,
        pendingResumeSave: null,
        matchRunId: s.matchRunId + 1,
        screen: 'playing',
        hud: null,
        lastSummary: null,
        lastProgressionReward: null,
        arsenalOpen: false,
        pauseOpen: false,
        typeChartOpen: false,
        settingsOpen: false,
        photoMode: false,
      }));
    },

    startOnlineMatch: (cfg, initialHud) => {
      soundEngine.unlock();
      musicSequencer.notifyUserGesture();
      set((s) => ({
        activeMatchConfig: cfg,
        pendingResumeSave: null,
        matchRunId: s.matchRunId + 1,
        screen: 'playing',
        hud: initialHud,
        lastSummary: null,
        lastProgressionReward: null,
        arsenalOpen: false,
        pauseOpen: false,
        typeChartOpen: false,
        settingsOpen: false,
        photoMode: false,
      }));
    },

    rematch: () => {
      soundEngine.unlock();
      clearLocalMatch();
      const prev = get().activeMatchConfig ?? get().setupConfig;
      const nextCfg: MatchConfig = {
        ...cloneMatchConfig(prev),
        seed: randomSeed(),
      };
      set((s) => ({
        setupConfig: nextCfg,
        activeMatchConfig: nextCfg,
        pendingResumeSave: null,
        matchRunId: s.matchRunId + 1,
        screen: 'playing',
        hud: null,
        lastSummary: null,
        lastProgressionReward: null,
        arsenalOpen: false,
        pauseOpen: false,
        photoMode: false,
      }));
    },

    restartSameSeed: () => {
      soundEngine.unlock();
      const prev = get().activeMatchConfig ?? get().setupConfig;
      // Replaying the tutorial must never wipe the player's saved "Resume match"
      if (!prev.tutorial) clearLocalMatch();
      set((s) => ({
        activeMatchConfig: cloneMatchConfig(prev),
        pendingResumeSave: null,
        matchRunId: s.matchRunId + 1,
        screen: 'playing',
        hud: null,
        lastSummary: null,
        lastProgressionReward: null,
        arsenalOpen: false,
        pauseOpen: false,
        photoMode: false,
      }));
    },

    returnToMenu: () =>
      set({
        screen: 'menu',
        activeMatchConfig: null,
        pendingResumeSave: null,
        hud: null,
        arsenalOpen: false,
        pauseOpen: false,
        typeChartOpen: false,
        settingsOpen: false,
        photoMode: false,
      }),
  };
}
