import { create } from 'zustand';
import { getUnlockedOfflineSkins, loadTrainerProfile } from '../data/progression';
import { GameStoreState } from './game/gameStoreTypes';
import { flushPendingSettings, loadLastCustomSetup, initialSettings } from './game/settingsPersistence';
import { createMatchFlowActions } from './game/matchFlowActions';
import { createProfileActions } from './game/profileActions';
import { createSetupActions } from './game/setupActions';
import { createMatchResultActions } from './game/matchResultActions';
import { createSettingsActions } from './game/settingsActions';
import { replaceLockedMembers } from './game/matchConfigFactory';
export { TEAM_PALETTE, randomSeed, buildRandomMembers, sanitizeMatchConfig, createDefaultSetup, createQuickMatchConfig } from './game/matchConfigFactory';
export type { TextScaleOption, ChargeModeOption, OverheadModeOption, LiveToastNotice, AppScreen } from './game/gameStoreTypes';

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', flushPendingSettings);
}

const initialProfile = loadTrainerProfile();

export const useGameStore = create<GameStoreState>((set, get) => ({
  screen: 'menu',
  // A saved setup may hold Poké-Worms that are locked for this profile (older versions, the old default)
  setupConfig: replaceLockedMembers(loadLastCustomSetup(), getUnlockedOfflineSkins(initialProfile)),
  activeMatchConfig: null,
  pendingResumeSave: null,
  matchRunId: 0,
  hud: null,
  lastSummary: null,
  lastProgressionReward: null,
  recentlyCompletedMissions: [],
  trainerProfile: initialProfile,

  arsenalOpen: false,
  typeChartOpen: false,
  achievementsOpen: false,
  pauseOpen: false,
  settingsOpen: false,
  photoMode: false,
  photoFilter: 'none',

  sfxVolume: initialSettings.sfxVolume,
  musicVolume: initialSettings.musicVolume,
  musicEnabled: initialSettings.musicEnabled,
  narratorEnabled: initialSettings.narratorEnabled,
  particleQuality: initialSettings.particleQuality,
  showFps: initialSettings.showFps,
  screenShake: initialSettings.screenShake,
  colorblindMode: initialSettings.colorblindMode,
  cinematicCamera: initialSettings.cinematicCamera,
  textScale: initialSettings.textScale,
  uiScale: initialSettings.uiScale,
  chargeMode: initialSettings.chargeMode,
  overheadMode: initialSettings.overheadMode,
  touchScale: initialSettings.touchScale,
  touchOpacity: initialSettings.touchOpacity,
  touchOffsetY: initialSettings.touchOffsetY,
  favoriteWeapons: initialSettings.favoriteWeapons,
  liveToast: null,
  adaptiveAi: initialSettings.adaptiveAi,
  language: initialSettings.language,
  keyBindings: initialSettings.keyBindings,

  ...createMatchFlowActions(set, get),

  ...createProfileActions(set, get),

  ...createSetupActions(set),

  setHud: (snapshot) => set({ hud: snapshot }),

  ...createMatchResultActions(set, get),

  setArsenalOpen: (arsenalOpen) => set({ arsenalOpen }),
  setTypeChartOpen: (typeChartOpen) => set({ typeChartOpen }),
  setAchievementsOpen: (achievementsOpen) => set({ achievementsOpen }),
  setPauseOpen: (pauseOpen) => set({ pauseOpen }),
  setSettingsOpen: (settingsOpen) => set({ settingsOpen }),
  setPhotoMode: (photoMode) => set({ photoMode, pauseOpen: false, arsenalOpen: false }),
  setPhotoFilter: (photoFilter) => set({ photoFilter }),

  ...createSettingsActions(set),
}));
