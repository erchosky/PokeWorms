import { StoreApi } from 'zustand';
import { BiomeId, TopographyId } from '../../data/biomes';
import { HeldItemId } from '../../data/heldItems';
import { MissionDef } from '../../data/missions';
import { PokemonSkinId } from '../../data/pokemonSkins';
import { AchievementDef, CosmeticPreferences, MasteryTier, MatchProgressionReward, TrainerProfile } from '../../data/progression';
import { WeaponId } from '../../data/weapons';
import type { StoryProgress } from '../../data/story/storyProgress';
import type { StoryBetId, StoryLevelId, StoryLevelResult } from '../../data/story/storyTypes';
import { KeyAction, KeyBindings } from '../../engine/InputManager';
import { SavedLocalMatch } from '../../engine/MatchPersistence';
import {
  ControllerType,
  HudSnapshot,
  MatchConfig,
  MatchSchemeId,
  MatchSummary,
  SuddenDeathVariant,
} from '../../engine/types';
import { AppLanguage } from '../../i18n';
import { PhotoFilterId } from '../../renderer/CanvasRenderer';
import { GraphicsQuality } from '../../renderer/graphicsQuality';

export type TextScaleOption = 'normal' | 'large' | 'xlarge';

export type ChargeModeOption = 'hold' | 'toggle';

export type OverheadModeOption = 'always' | 'aiming';

export interface LiveToastNotice {
  id: number;
  title: string;
  subtitle?: string;
  color?: string;
}

export type AppScreen = 'menu' | 'setup' | 'online' | 'playing' | 'victory' | 'story';

/** The story level being played (kept to retry it with the same rules). */
export interface StorySession {
  levelId: StoryLevelId;
  bets: StoryBetId[];
  relaxed: boolean;
  /** True when the level advances the chapter run; false for a replay of a finished node. */
  asRunStep: boolean;
}

/** What the story result panel shows after a level. */
export interface StoryResultView {
  result: StoryLevelResult;
  tokensWon: number;
  /** Trainer XP for the level: the full reward on a win, a small consolation on a loss. */
  xpGained: number;
  /** Creatures whose mastery climbed a rank with this level (wins and losses both count). */
  masteryUps: { skinId: PokemonSkinId; tier: MasteryTier }[];
  leveledUp: boolean;
  newRecruits: PokemonSkinId[];
  firstClear: boolean;
  chapterFinished: boolean;
  asRunStep: boolean;
  relaxed: boolean;
  /** Trainer level after the level (and its achievements) paid out. */
  newLevel: number;
  /** Poké-Worms unlocked by the XP or the achievements this level earned. */
  newlyUnlockedSkins: PokemonSkinId[];
  newAchievements: AchievementDef[];
  /** Titles, cosmetics and charms from every Trainer Level crossed. */
  levelRewards: string[];
  completedMissions: MissionDef[];
  /** Campaign star milestones crossed with this level. */
  starMilestones: { stars: number; xp: number; label: string }[];
}

export interface PersistedSettings {
  // Audio, visuals & accessibility settings
  sfxVolume: number;
  musicVolume: number;
  musicEnabled: boolean;
  narratorEnabled: boolean;
  particleQuality: GraphicsQuality;
  showFps: boolean;
  screenShake: number;
  colorblindMode: boolean;
  /** Close-up on each turn start and slightly closer while aiming (off = fixed zoom). */
  cinematicCamera: boolean;
  textScale: TextScaleOption;
  uiScale: number;
  chargeMode: ChargeModeOption;
  overheadMode: OverheadModeOption;
  touchScale: number;
  touchOpacity: number;
  touchOffsetY: number;
  favoriteWeapons: WeaponId[];
  adaptiveAi: boolean;
  /** Offline: CPU turns at ×2 and a retreat ends by firing again or standing still. */
  quickTurnFlow: boolean;
  language: AppLanguage;
  keyBindings: KeyBindings;
}

export interface GameStoreState extends PersistedSettings {
  screen: AppScreen;
  setupConfig: MatchConfig;
  activeMatchConfig: MatchConfig | null;
  pendingResumeSave: SavedLocalMatch | null;
  matchRunId: number;
  hud: HudSnapshot | null;
  lastSummary: MatchSummary | null;
  lastProgressionReward: MatchProgressionReward | null;
  recentlyCompletedMissions: MissionDef[];
  trainerProfile: TrainerProfile;
  /** Bumped when synced saves (missions, daily, nemesis) change under the UI (cloud merge, claims). */
  localSaveRevision: number;

  // Story mode
  storyProgress: StoryProgress;
  storyChapter: number;
  storySession: StorySession | null;
  storyResult: StoryResultView | null;
  /** Level whose rules card the story map opens on arrival (the menu's "Continue" shortcut). */
  storyBriefing: StoryLevelId | null;

  // Modals & modes
  arsenalOpen: boolean;
  typeChartOpen: boolean;
  achievementsOpen: boolean;
  pauseOpen: boolean;
  settingsOpen: boolean;
  photoMode: boolean;
  photoFilter: PhotoFilterId;

  liveToast: LiveToastNotice | null;

  // Actions
  setScreen: (screen: AppScreen) => void;
  startQuickMatch: () => void;
  /** Opens the match setup prepared for local hotseat play (every team controlled by a human). */
  openLocalMultiplayerSetup: () => void;
  resumeSavedLocalMatch: () => boolean;
  clearPendingResumeSave: () => void;
  startDailyChallenge: () => void;
  startTutorial: () => void;
  startPractice: () => void;
  startConfiguredMatch: () => void;
  startOnlineMatch: (config: MatchConfig, initialHud: HudSnapshot) => void;
  rematch: () => void;
  restartSameSeed: () => void;
  returnToMenu: () => void;

  // Story mode actions
  /** Loads the story levels, then opens the map (on a chapter, and a level's rules card, if given). */
  openStory: (focus?: { chapterId: number; levelId?: StoryLevelId | null }) => void;
  clearStoryBriefing: () => void;
  setStoryChapter: (chapterId: number) => void;
  startStoryLevel: (levelId: StoryLevelId, bets: StoryBetId[], relaxed: boolean) => void;
  finishStoryLevel: (summary: MatchSummary) => void;
  retryStoryLevel: () => void;
  closeStoryResult: () => void;
  resetStoryChapter: (chapterId: number) => void;

  // Progression actions
  refreshTrainerProfile: () => void;
  claimMission: (missionId: string) => { claimed: boolean; xpAwarded: number; ticketsAwarded: number; leveledUp: boolean };
  /** Spends Capture Tickets on a Poké-Worm of the catalogue (or an achievement one, early). */
  redeemCaptureTicket: (skinId: PokemonSkinId) => boolean;
  /** Unlocks the Ranked-exclusive trails of a league (and the ones below). */
  grantRankedRewards: (tierId: string) => void;
  /** «Mi Equipo Titular» for Quick Match (null = random team). */
  setStarterPreset: (presetId: string | null) => void;
  /** One-off welcome gift for finishing the tutorial (1 Capture Ticket). */
  grantTutorialGift: () => void;
  bumpLocalSaveRevision: () => void;
  setUnlockAllOfflineOverride: (enabled: boolean) => void;
  setCosmetics: (patch: Partial<CosmeticPreferences>) => void;
  /** Turn an earned shiny palette on/off for one Poké-Worm. */
  setShinyEnabled: (skinId: string, enabled: boolean) => void;
  saveTeamPreset: (name: string, teamIdx: number) => void;
  loadTeamPreset: (presetId: string, teamIdx: number) => void;
  deleteTeamPreset: (presetId: string) => void;
  pushLiveToast: (title: string, subtitle?: string, color?: string) => void;
  dismissLiveToast: () => void;
  triggerLiveAchievement: (achievementId: string) => void;

  // Setup mutations
  setTeamCount: (count: number) => void;
  setTeamSize: (size: number) => void;
  updateTeam: (
    teamIdx: number,
    patch: Partial<{ name: string; color: string; controller: ControllerType }>,
  ) => void;
  setTeamMember: (
    teamIdx: number,
    memberIdx: number,
    patch: Partial<{ name: string; skinId: PokemonSkinId; heldItem: HeldItemId }>,
  ) => void;
  randomizeTeam: (teamIdx: number) => void;
  setBiome: (biome: BiomeId) => void;
  setTopography: (topography: TopographyId) => void;
  setSeed: (seed: number) => void;
  setTurnTime: (seconds: number) => void;
  setSuddenDeathTurn: (turn: number) => void;
  setSuddenDeathVariant: (variant: SuddenDeathVariant | undefined) => void;
  setCrateFrequency: (freq: number) => void;
  applyScheme: (scheme: MatchSchemeId) => void;
  setLegendaryEventEnabled: (enabled: boolean) => void;
  setWeatherEnabled: (enabled: boolean) => void;

  // Live HUD & modals
  setHud: (snapshot: HudSnapshot) => void;
  finishMatch: (summary: MatchSummary, localPlayerId?: string | null) => void;
  setArsenalOpen: (open: boolean) => void;
  setTypeChartOpen: (open: boolean) => void;
  setAchievementsOpen: (open: boolean) => void;
  setPauseOpen: (open: boolean) => void;
  setSettingsOpen: (open: boolean) => void;
  setPhotoMode: (enabled: boolean) => void;
  setPhotoFilter: (filter: PhotoFilterId) => void;

  // Audio, visuals & accessibility settings setters
  setSfxVolume: (v: number) => void;
  setMusicVolume: (v: number) => void;
  setMusicEnabled: (enabled: boolean) => void;
  setNarratorEnabled: (enabled: boolean) => void;
  setParticleQuality: (q: GraphicsQuality) => void;
  setShowFps: (show: boolean) => void;
  setScreenShake: (scale: number) => void;
  setColorblindMode: (enabled: boolean) => void;
  setCinematicCamera: (enabled: boolean) => void;
  setTextScale: (scale: TextScaleOption) => void;
  setUiScale: (scale: number) => void;
  setChargeMode: (mode: ChargeModeOption) => void;
  setOverheadMode: (mode: OverheadModeOption) => void;
  setTouchScale: (scale: number) => void;
  setTouchOpacity: (opacity: number) => void;
  setTouchOffsetY: (offset: number) => void;
  toggleFavoriteWeapon: (weaponId: WeaponId) => void;
  resetSettingsToDefaults: () => void;
  setAdaptiveAi: (enabled: boolean) => void;
  setQuickTurnFlow: (enabled: boolean) => void;
  setLanguage: (lang: AppLanguage) => void;
  setKeyBinding: (action: KeyAction, code: string) => void;
  resetKeyBindings: () => void;
}

export type StoreSet = StoreApi<GameStoreState>['setState'];

export type StoreGet = StoreApi<GameStoreState>['getState'];
