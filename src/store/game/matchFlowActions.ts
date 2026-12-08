import { buildDailyChallengeConfig } from '../../data/missions';
import { getUnlockedOfflineSkins } from '../../data/progression';
import { createPracticeConfig, createTutorialConfig, pickTutorialCast } from '../../data/tutorial';
import { clearLocalMatch, loadLocalMatch } from '../../engine/MatchPersistence';
import { ControllerType, MatchConfig } from '../../engine/types';
import { musicSequencer } from '../../audio/MusicSequencer';
import { soundEngine } from '../../audio/SoundEngine';
import { GameStoreState, StoreSet, StoreGet } from './gameStoreTypes';
import { cloneMatchConfig, randomSeed, sanitizeMatchConfig, createQuickMatchConfig, getSetupIssues } from './matchConfigFactory';
import { persistLastCustomSetup } from './settingsPersistence';

/** Every match overlay closed: a new match (or the menu) always starts with a clean screen. */
const CLOSED_OVERLAYS = {
  arsenalOpen: false,
  pauseOpen: false,
  typeChartOpen: false,
  settingsOpen: false,
  photoMode: false,
} as const;

/** State for entering a new match run with `config` (bumps matchRunId so MatchView remounts). */
function enterMatch(
  s: GameStoreState,
  config: MatchConfig,
  extra: Partial<GameStoreState> = {},
): Partial<GameStoreState> {
  return {
    activeMatchConfig: config,
    pendingResumeSave: null,
    matchRunId: s.matchRunId + 1,
    screen: 'playing',
    hud: null,
    lastSummary: null,
    lastProgressionReward: null,
    ...CLOSED_OVERLAYS,
    ...extra,
  };
}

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
      const cfg = createQuickMatchConfig(delta, getUnlockedOfflineSkins(state.trainerProfile));
      set((s) => enterMatch(s, cfg, { setupConfig: cfg }));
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
      set((s) => enterMatch(s, saved.config, { setupConfig: saved.config, pendingResumeSave: saved }));
      return true;
    },

    clearPendingResumeSave: () => set({ pendingResumeSave: null }),

    startDailyChallenge: () => {
      soundEngine.unlock();
      musicSequencer.notifyUserGesture();
      clearLocalMatch();
      const { config } = buildDailyChallengeConfig();
      config.humanFirst = true;
      set((s) => enterMatch(s, config, { recentlyCompletedMissions: [] }));
    },

    startTutorial: () => {
      soundEngine.unlock();
      musicSequencer.notifyUserGesture();
      const profile = get().trainerProfile;
      const cfg = createTutorialConfig(
        pickTutorialCast(getUnlockedOfflineSkins(profile), profile.creatureMastery ?? {}),
      );
      set((s) => enterMatch(s, cfg));
    },

    startPractice: () => {
      soundEngine.unlock();
      musicSequencer.notifyUserGesture();
      const profile = get().trainerProfile;
      const cast = pickTutorialCast(getUnlockedOfflineSkins(profile), profile.creatureMastery ?? {});
      const cfg = createPracticeConfig(cast.playerSkinId);
      set((s) => enterMatch(s, cfg));
    },

    startConfiguredMatch: () => {
      soundEngine.unlock();
      musicSequencer.notifyUserGesture();
      clearLocalMatch();
      const cfg = sanitizeMatchConfig(get().setupConfig);
      // The setup screen disables its start button with the reason; this is the backstop
      if (getSetupIssues(cfg, getUnlockedOfflineSkins(get().trainerProfile)).length > 0) return;
      persistLastCustomSetup(cfg);
      set((s) => enterMatch(s, cfg, { setupConfig: cfg }));
    },

    startOnlineMatch: (cfg, initialHud) => {
      soundEngine.unlock();
      musicSequencer.notifyUserGesture();
      set((s) => enterMatch(s, cfg, { hud: initialHud }));
    },

    rematch: () => {
      soundEngine.unlock();
      clearLocalMatch();
      const prev = get().activeMatchConfig ?? get().setupConfig;
      const nextCfg: MatchConfig = {
        ...cloneMatchConfig(prev),
        seed: randomSeed(),
      };
      set((s) => enterMatch(s, nextCfg, { setupConfig: nextCfg }));
    },

    restartSameSeed: () => {
      soundEngine.unlock();
      const prev = get().activeMatchConfig ?? get().setupConfig;
      // Replaying the tutorial must never wipe the player's saved "Resume match"
      if (!prev.tutorial) clearLocalMatch();
      set((s) => enterMatch(s, cloneMatchConfig(prev)));
    },

    returnToMenu: () =>
      set({
        screen: 'menu',
        activeMatchConfig: null,
        pendingResumeSave: null,
        hud: null,
        ...CLOSED_OVERLAYS,
      }),
  };
}
