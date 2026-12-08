import { create } from 'zustand';
import { BIOMES, BiomeId, TOPOGRAPHIES, TopographyId } from '../data/biomes';
import { HELD_ITEMS, HeldItemId } from '../data/heldItems';
import {
  buildDailyChallengeConfig,
  claimMissionReward,
  MissionDef,
  recordMissionMatchResult,
} from '../data/missions';
import { getSkinById, POKEMON_SKINS, PokemonSkinId } from '../data/pokemonSkins';
import {
  applyMatchProgression,
  CosmeticPreferences,
  DEFAULT_COSMETICS,
  evaluateProfileAchievements,
  getUnlockedOfflineSkins,
  loadTrainerProfile,
  MatchProgressionReward,
  SavedTeamPreset,
  saveTrainerProfile,
  TrainerProfile,
  unlockLiveAchievement,
} from '../data/progression';
import { WeaponId } from '../data/weapons';
import { getSchemeById, MATCH_SCHEMES } from '../data/schemes';
import { createTutorialConfig, pickTutorialCast } from '../data/tutorial';
import {
  DEFAULT_KEY_BINDINGS,
  isForbiddenKeyCode,
  KeyAction,
  KeyBindings,
  sanitizeKeyBindings,
} from '../engine/InputManager';
import { clearLocalMatch, loadLocalMatch, SavedLocalMatch } from '../engine/MatchPersistence';
import { saveBalanceTelemetry } from '../engine/MatchStats';
import {
  ControllerType,
  HudSnapshot,
  MatchConfig,
  MatchSchemeId,
  MatchSummary,
  SuddenDeathVariant,
  TeamConfig,
} from '../engine/types';
import { AppLanguage } from '../i18n';
import { PhotoFilterId } from '../renderer/CanvasRenderer';
import {
  detectDefaultQuality,
  GraphicsQuality,
  sanitizeGraphicsQuality,
} from '../renderer/graphicsQuality';
import { loadWithMigration, saveVersioned } from './storageMigration';
import { musicSequencer } from '../audio/MusicSequencer';
import { narratorEngine } from '../audio/NarratorEngine';
import { soundEngine } from '../audio/SoundEngine';

const SETTINGS_STORAGE_KEY = 'pokeworms_settings_v2';
const LAST_SETUP_STORAGE_KEY = 'pokeworms_last_setup_v1';
const LEGACY_SETTINGS_KEYS = ['pokeworms_settings_v1'] as const;

export type TextScaleOption = 'normal' | 'large' | 'xlarge';
export type ChargeModeOption = 'hold' | 'toggle';
export type OverheadModeOption = 'always' | 'aiming';

export interface LiveToastNotice {
  id: number;
  title: string;
  subtitle?: string;
  color?: string;
}

interface PersistedSettings {
  sfxVolume: number;
  musicVolume: number;
  musicEnabled: boolean;
  narratorEnabled: boolean;
  particleQuality: GraphicsQuality;
  showFps: boolean;
  screenShake: number; // 0..1
  colorblindMode: boolean;
  textScale: TextScaleOption;
  uiScale: number; // 0.85..1.3
  chargeMode: ChargeModeOption;
  overheadMode: OverheadModeOption;
  touchScale: number; // 0.8..1.35
  touchOpacity: number; // 0.45..1.0
  touchOffsetY: number; // 0..48
  favoriteWeapons: WeaponId[];
  adaptiveAi: boolean;
  language: AppLanguage;
  keyBindings: KeyBindings;
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

const DEFAULT_FAVORITE_WEAPONS: WeaponId[] = [
  'flamethrower',
  'seed_bomb',
  'hydro_pump',
  'vine_whip',
  'protect',
  'heal_pulse',
];

function applyUiScaleToDocument(scale: number): void {
  if (typeof document === 'undefined') return;
  const clamped = Math.max(0.85, Math.min(1.3, scale));
  document.documentElement.style.fontSize = `${Math.round(clamped * 100)}%`;
}

function defaultSettings(): PersistedSettings {
  return {
    sfxVolume: 0.72,
    musicVolume: 0.28,
    musicEnabled: true,
    narratorEnabled: true,
    particleQuality: detectDefaultQuality(),
    showFps: false,
    screenShake: prefersReducedMotion() ? 0 : 1,
    colorblindMode: false,
    textScale: 'normal',
    uiScale: 1.0,
    chargeMode: 'hold',
    overheadMode: 'always',
    touchScale: 1.0,
    touchOpacity: 0.88,
    touchOffsetY: 0,
    favoriteWeapons: [...DEFAULT_FAVORITE_WEAPONS],
    adaptiveAi: true,
    language: 'es',
    keyBindings: { ...DEFAULT_KEY_BINDINGS },
  };
}

function loadSettings(): PersistedSettings {
  const defaults = defaultSettings();
  const merged = loadWithMigration<PersistedSettings>({
    key: SETTINGS_STORAGE_KEY,
    legacyKeys: LEGACY_SETTINGS_KEYS,
    currentVersion: 2,
    defaultValue: defaults,
    migrate: (raw, fromVersion) => {
      const parsed = (raw && typeof raw === 'object' ? raw : {}) as Partial<PersistedSettings>;
      return {
        ...defaults,
        sfxVolume:
          typeof parsed.sfxVolume === 'number'
            ? Math.max(0, Math.min(1, parsed.sfxVolume))
            : defaults.sfxVolume,
        musicVolume:
          typeof parsed.musicVolume === 'number'
            ? Math.max(0, Math.min(1, parsed.musicVolume))
            : defaults.musicVolume,
        // Upgrade v1 users who never explicitly turned music on so the new soundtrack plays at gentle volume
        musicEnabled:
          fromVersion < 2
            ? true
            : typeof parsed.musicEnabled === 'boolean'
              ? parsed.musicEnabled
              : defaults.musicEnabled,
        narratorEnabled:
          typeof parsed.narratorEnabled === 'boolean'
            ? parsed.narratorEnabled
            : defaults.narratorEnabled,
        particleQuality: sanitizeGraphicsQuality(parsed.particleQuality, defaults.particleQuality),
        showFps: typeof parsed.showFps === 'boolean' ? parsed.showFps : defaults.showFps,
        screenShake:
          typeof parsed.screenShake === 'number'
            ? Math.max(0, Math.min(1, parsed.screenShake))
            : defaults.screenShake,
        colorblindMode: Boolean(parsed.colorblindMode),
        textScale:
          parsed.textScale === 'large' || parsed.textScale === 'xlarge'
            ? parsed.textScale
            : 'normal',
        uiScale:
          typeof parsed.uiScale === 'number'
            ? Math.max(0.85, Math.min(1.3, parsed.uiScale))
            : defaults.uiScale,
        chargeMode: parsed.chargeMode === 'toggle' ? 'toggle' : 'hold',
        overheadMode: parsed.overheadMode === 'aiming' ? 'aiming' : 'always',
        touchScale:
          typeof parsed.touchScale === 'number'
            ? Math.max(0.8, Math.min(1.35, parsed.touchScale))
            : defaults.touchScale,
        touchOpacity:
          typeof parsed.touchOpacity === 'number'
            ? Math.max(0.45, Math.min(1, parsed.touchOpacity))
            : defaults.touchOpacity,
        touchOffsetY:
          typeof parsed.touchOffsetY === 'number'
            ? Math.max(0, Math.min(48, parsed.touchOffsetY))
            : defaults.touchOffsetY,
        favoriteWeapons:
          Array.isArray(parsed.favoriteWeapons) && parsed.favoriteWeapons.length > 0
            ? (parsed.favoriteWeapons.slice(0, 6) as WeaponId[])
            : [...DEFAULT_FAVORITE_WEAPONS],
        adaptiveAi: typeof parsed.adaptiveAi === 'boolean' ? parsed.adaptiveAi : true,
        language: parsed.language === 'en' ? 'en' : 'es',
        keyBindings: sanitizeKeyBindings(parsed.keyBindings),
      };
    },
  });

  soundEngine.setVolume(merged.sfxVolume);
  narratorEngine.setVolume(merged.sfxVolume);
  narratorEngine.setEnabled(merged.narratorEnabled);
  musicSequencer.setVolume(merged.musicVolume);
  musicSequencer.setEnabled(merged.musicEnabled);
  applyUiScaleToDocument(merged.uiScale);
  return merged;
}

let settingsSaveTimer: number | null = null;
let pendingSettingsPatch: PersistedSettings | null = null;
function flushPendingSettings(): void {
  if (!pendingSettingsPatch || typeof window === 'undefined' || !window.localStorage) return;
  const patch = pendingSettingsPatch;
  pendingSettingsPatch = null;
  if (settingsSaveTimer !== null) {
    window.clearTimeout(settingsSaveTimer);
    settingsSaveTimer = null;
  }
  saveVersioned(SETTINGS_STORAGE_KEY, 2, patch);
}

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', flushPendingSettings);
}

function saveSettings(patch: PersistedSettings): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  pendingSettingsPatch = patch;
  if (settingsSaveTimer !== null) window.clearTimeout(settingsSaveTimer);
  settingsSaveTimer = window.setTimeout(() => {
    flushPendingSettings();
  }, 180);
}

function extractSettings(s: GameStoreState): PersistedSettings {
  return {
    sfxVolume: s.sfxVolume,
    musicVolume: s.musicVolume,
    musicEnabled: s.musicEnabled,
    narratorEnabled: s.narratorEnabled,
    particleQuality: s.particleQuality,
    showFps: s.showFps,
    screenShake: s.screenShake,
    colorblindMode: s.colorblindMode,
    textScale: s.textScale,
    uiScale: s.uiScale,
    chargeMode: s.chargeMode,
    overheadMode: s.overheadMode,
    touchScale: s.touchScale,
    touchOpacity: s.touchOpacity,
    touchOffsetY: s.touchOffsetY,
    favoriteWeapons: s.favoriteWeapons,
    adaptiveAi: s.adaptiveAi,
    language: s.language,
    keyBindings: s.keyBindings,
  };
}

function loadLastCustomSetup(): MatchConfig {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(LAST_SETUP_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as MatchConfig;
        if (parsed && Array.isArray(parsed.teams) && parsed.teams.length >= 2) {
          return sanitizeMatchConfig({ ...parsed, seed: randomSeed() });
        }
      }
    }
  } catch {
    // Ignore corrupt local setup cache
  }
  return createDefaultSetup();
}

function persistLastCustomSetup(cfg: MatchConfig): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage && !cfg.tutorial && !cfg.demoMode) {
      window.localStorage.setItem(LAST_SETUP_STORAGE_KEY, JSON.stringify(cfg));
    }
  } catch {
    // Ignore quota errors
  }
}

function cloneMatchConfig(cfg: MatchConfig): MatchConfig {
  return {
    ...cfg,
    teams: cfg.teams.map((t) => ({
      ...t,
      members: t.members.map((m) => ({ ...m })),
    })),
  };
}

const initialSettings = loadSettings();

export type AppScreen = 'menu' | 'setup' | 'online' | 'playing' | 'victory';

export const TEAM_PALETTE = ['#EF4444', '#3B82F6', '#22C55E', '#FACC15'] as const;

export function randomSeed(): number {
  return Math.floor(100000 + Math.random() * 899999);
}

function fisherYatesShuffle<T>(items: readonly T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function buildRandomMembers(count: number, offset: number = 0): TeamConfig['members'] {
  const shuffled = fisherYatesShuffle(POKEMON_SKINS).slice(0, count);
  while (shuffled.length < count) {
    shuffled.push(POKEMON_SKINS[(shuffled.length + offset) % POKEMON_SKINS.length]);
  }
  return shuffled.map((s) => ({ name: s.name, skinId: s.id }));
}

const VALID_CONTROLLERS: ReadonlySet<string> = new Set([
  'human',
  'ai_novice',
  'ai_trainer',
  'ai_champion',
  'ai_lv1',
  'ai_lv2',
  'ai_lv3',
  'ai_lv4',
  'ai_lv5',
]);
const VALID_SD_VARIANTS: ReadonlySet<string> = new Set(['water_rise', 'terrain_crumble', 'storm_fury']);
const VALID_TIMES_OF_DAY: ReadonlySet<string> = new Set(['day', 'dawn', 'night']);

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(min, Math.min(max, Math.round(n))) : fallback;
}

export function sanitizeMatchConfig(raw: MatchConfig): MatchConfig {
  // Saved setups come from localStorage (older versions, manual edits): validate every id
  // so a removed biome/item/scheme can never crash match start.
  const defaults = createDefaultSetup();
  const base = raw && Array.isArray(raw.teams) && raw.teams.length >= 2 ? raw : defaults;
  const cfg = cloneMatchConfig(base);
  cfg.biome = BIOMES.some((b) => b.id === cfg.biome) ? cfg.biome : defaults.biome;
  cfg.topography = TOPOGRAPHIES.some((t) => t.id === cfg.topography) ? cfg.topography : defaults.topography;
  if (cfg.scheme !== undefined && !MATCH_SCHEMES.some((sc) => sc.id === cfg.scheme)) cfg.scheme = undefined;
  cfg.turnTime = clampInt(cfg.turnTime, 10, 120, defaults.turnTime);
  cfg.suddenDeathTurn = clampInt(cfg.suddenDeathTurn, 0, 60, defaults.suddenDeathTurn);
  cfg.crateFrequency = clampInt(cfg.crateFrequency, 0, 10, defaults.crateFrequency);
  if (cfg.suddenDeathVariant !== undefined && !VALID_SD_VARIANTS.has(cfg.suddenDeathVariant)) {
    cfg.suddenDeathVariant = undefined;
  }
  if (cfg.timeOfDay !== undefined && !VALID_TIMES_OF_DAY.has(cfg.timeOfDay)) cfg.timeOfDay = undefined;
  const usedColors = new Set<string>();
  cfg.teams = cfg.teams.slice(0, 4).map((t, idx) => {
    let color = t.color;
    if (usedColors.has(color)) {
      color =
        TEAM_PALETTE.find((c) => !usedColors.has(c)) ??
        TEAM_PALETTE[idx % TEAM_PALETTE.length];
    }
    usedColors.add(color);
    const name = (typeof t.name === 'string' ? t.name.trim() : '') || `Equipo ${idx + 1}`;
    const controller = VALID_CONTROLLERS.has(t.controller) ? t.controller : idx === 0 ? 'human' : 'ai_lv3';
    const rawMembers = Array.isArray(t.members) && t.members.length > 0 ? t.members : defaults.teams[0].members;
    const members = rawMembers.slice(0, 5).map((m) => {
      const skin = POKEMON_SKINS.find((s) => s.id === m?.skinId) ?? POKEMON_SKINS[0];
      const heldItem: HeldItemId = HELD_ITEMS.some((h) => h.id === m?.heldItem) ? m.heldItem! : 'none';
      return {
        skinId: skin.id,
        name: (typeof m?.name === 'string' ? m.name.trim() : '') || skin.name,
        heldItem,
      };
    });
    return { ...t, id: typeof t.id === 'string' && t.id ? t.id : `team_${idx + 1}`, name, color, controller, members };
  });
  cfg.seed = Math.max(0, Math.floor(Math.abs(Number(cfg.seed) || 0)));
  return cfg;
}

export function createDefaultSetup(): MatchConfig {
  return {
    teams: [
      {
        id: 'team_1',
        name: 'Equipo Kanto',
        color: TEAM_PALETTE[0],
        controller: 'human',
        members: [
          { name: 'Charizorm', skinId: 'charizorm', heldItem: 'focus_sash' },
          { name: 'Pikaworm', skinId: 'pikaworm', heldItem: 'air_balloon' },
          { name: 'Blastworm', skinId: 'blastworm', heldItem: 'heavy_boots' },
        ],
      },
      {
        id: 'team_2',
        name: 'Equipo Rocket',
        color: TEAM_PALETTE[1],
        controller: 'ai_lv3',
        members: [
          { name: 'Gengworm', skinId: 'gengworm', heldItem: 'focus_sash' },
          { name: 'Tyranworm', skinId: 'tyranworm', heldItem: 'heavy_boots' },
          { name: 'Venuworm', skinId: 'venuworm', heldItem: 'leftovers' },
        ],
      },
    ],
    biome: 'kanto_meadow',
    topography: 'islands',
    seed: randomSeed(),
    turnTime: 35,
    suddenDeathTurn: 12,
    crateFrequency: 2,
    scheme: 'classic',
    legendaryEventEnabled: true,
    weatherEnabled: true,
  };
}

function aiLevelToController(lv: number): ControllerType {
  const clamped = Math.max(1, Math.min(5, Math.round(lv)));
  return `ai_lv${clamped}` as ControllerType;
}

export function createQuickMatchConfig(adaptiveDelta: number = 0): MatchConfig {
  const biome = BIOMES[Math.floor(Math.random() * BIOMES.length)].id;
  const topography = TOPOGRAPHIES[Math.floor(Math.random() * TOPOGRAPHIES.length)].id;
  const pool = fisherYatesShuffle(POKEMON_SKINS);
  const aiController = aiLevelToController(3 + adaptiveDelta);
  return {
    teams: [
      {
        id: 'team_1',
        name: 'Tus Poké-Worms',
        color: TEAM_PALETTE[0],
        controller: 'human',
        members: pool.slice(0, 3).map((s) => ({ name: s.name, skinId: s.id })),
      },
      {
        id: 'team_2',
        name: 'Rivales CPU',
        color: TEAM_PALETTE[1],
        controller: aiController,
        members: pool.slice(3, 6).map((s) => ({ name: s.name, skinId: s.id })),
      },
    ],
    biome,
    topography,
    seed: randomSeed(),
    turnTime: 35,
    suddenDeathTurn: 12,
    crateFrequency: 2,
    scheme: 'classic',
    humanFirst: true,
  };
}

interface GameStoreState {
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

  // Modals & modes
  arsenalOpen: boolean;
  typeChartOpen: boolean;
  achievementsOpen: boolean;
  pauseOpen: boolean;
  settingsOpen: boolean;
  photoMode: boolean;
  photoFilter: PhotoFilterId;

  // Audio, visuals & accessibility settings
  sfxVolume: number;
  musicVolume: number;
  musicEnabled: boolean;
  narratorEnabled: boolean;
  particleQuality: GraphicsQuality;
  showFps: boolean;
  screenShake: number;
  colorblindMode: boolean;
  textScale: TextScaleOption;
  uiScale: number;
  chargeMode: ChargeModeOption;
  overheadMode: OverheadModeOption;
  touchScale: number;
  touchOpacity: number;
  touchOffsetY: number;
  favoriteWeapons: WeaponId[];
  liveToast: LiveToastNotice | null;
  adaptiveAi: boolean;
  language: AppLanguage;
  keyBindings: KeyBindings;

  // Actions
  setScreen: (screen: AppScreen) => void;
  startQuickMatch: () => void;
  /** Opens the match setup prepared for local hotseat play (every team controlled by a human). */
  openLocalMultiplayerSetup: () => void;
  resumeSavedLocalMatch: () => boolean;
  clearPendingResumeSave: () => void;
  startDailyChallenge: () => void;
  startTutorial: () => void;
  startConfiguredMatch: () => void;
  startOnlineMatch: (config: MatchConfig, initialHud: HudSnapshot) => void;
  rematch: () => void;
  restartSameSeed: () => void;
  returnToMenu: () => void;

  // Progression actions
  refreshTrainerProfile: () => void;
  claimMission: (missionId: string) => { claimed: boolean; xpAwarded: number; leveledUp: boolean };
  setUnlockAllOfflineOverride: (enabled: boolean) => void;
  setCosmetics: (patch: Partial<CosmeticPreferences>) => void;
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
  setLanguage: (lang: AppLanguage) => void;
  setKeyBinding: (action: KeyAction, code: string) => void;
  resetKeyBindings: () => void;
}

export const useGameStore = create<GameStoreState>((set, get) => ({
  screen: 'menu',
  setupConfig: loadLastCustomSetup(),
  activeMatchConfig: null,
  pendingResumeSave: null,
  matchRunId: 0,
  hud: null,
  lastSummary: null,
  lastProgressionReward: null,
  recentlyCompletedMissions: [],
  trainerProfile: loadTrainerProfile(),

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
    clearLocalMatch();
    const prev = get().activeMatchConfig ?? get().setupConfig;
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

  refreshTrainerProfile: () => set({ trainerProfile: loadTrainerProfile() }),

  claimMission: (missionId) => {
    const res = claimMissionReward(missionId);
    if (res.claimed && res.profile) {
      const counted = { ...res.profile, missionsClaimed: (res.profile.missionsClaimed ?? 0) + 1 };
      saveTrainerProfile(counted);
      const evald = evaluateProfileAchievements(counted);
      set({ trainerProfile: evald.profile });
      for (const def of evald.newlyUnlocked) {
        get().pushLiveToast(`🏆 ${def.title}`, `${def.description} (+${def.xpReward} XP)`, '#FACC15');
      }
    }
    return { claimed: res.claimed, xpAwarded: res.xpAwarded, leveledUp: res.leveledUp };
  },

  setUnlockAllOfflineOverride: (enabled) => {
    const next = { ...get().trainerProfile, unlockAllOfflineOverride: enabled };
    saveTrainerProfile(next);
    set({ trainerProfile: next });
  },

  setCosmetics: (patch) => {
    const cur = get().trainerProfile;
    const next: TrainerProfile = {
      ...cur,
      cosmetics: { ...DEFAULT_COSMETICS, ...(cur.cosmetics ?? {}), ...patch },
    };
    saveTrainerProfile(next);
    set({ trainerProfile: next });
  },

  saveTeamPreset: (name, teamIdx) => {
    const team = get().setupConfig.teams[teamIdx];
    if (!team) return;
    const trimmed = name.trim() || team.name;
    const cur = get().trainerProfile;
    const presets: SavedTeamPreset[] = [
      ...(cur.savedTeamPresets ?? []).filter((p) => p.name !== trimmed),
      {
        id: `preset_${Date.now()}`,
        name: trimmed,
        members: team.members.map((m) => ({
          name: m.name,
          skinId: m.skinId,
          heldItem: m.heldItem,
        })),
      },
    ].slice(-8);
    const next: TrainerProfile = { ...cur, savedTeamPresets: presets };
    saveTrainerProfile(next);
    set({ trainerProfile: next });
  },

  loadTeamPreset: (presetId, teamIdx) => {
    const preset = (get().trainerProfile.savedTeamPresets ?? []).find((p) => p.id === presetId);
    if (!preset) return;
    set((s) => {
      const teams = s.setupConfig.teams.map((t, idx) => {
        if (idx !== teamIdx) return t;
        const count = t.members.length;
        const members = Array.from({ length: count }, (_, i) => {
          const pm = preset.members[i % preset.members.length];
          return {
            name: pm.name,
            skinId: pm.skinId,
            heldItem: (pm.heldItem as HeldItemId) ?? 'none',
          };
        });
        return { ...t, name: preset.name, members };
      });
      return { setupConfig: { ...s.setupConfig, teams } };
    });
  },

  deleteTeamPreset: (presetId) => {
    const cur = get().trainerProfile;
    const presets = (cur.savedTeamPresets ?? []).filter((p) => p.id !== presetId);
    const next: TrainerProfile = { ...cur, savedTeamPresets: presets };
    saveTrainerProfile(next);
    set({ trainerProfile: next });
  },

  pushLiveToast: (title, subtitle, color = '#FACC15') => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    set({ liveToast: { id, title, subtitle, color } });
    if (typeof window !== 'undefined') {
      window.setTimeout(() => {
        if (get().liveToast?.id === id) {
          set({ liveToast: null });
        }
      }, 3600);
    }
  },

  dismissLiveToast: () => set({ liveToast: null }),

  triggerLiveAchievement: (achievementId) => {
    const res = unlockLiveAchievement(achievementId);
    if (!res) return;
    set({ trainerProfile: res.profile });
    soundEngine.playAchievement();
    get().pushLiveToast(
      `🏆 ${res.unlocked.title}`,
      `${res.unlocked.description} (+${res.unlocked.xpReward} XP)`,
      '#FACC15',
    );
  },

  setTeamCount: (count) =>
    set((s) => {
      const clamped = Math.max(2, Math.min(4, count));
      const teamSize = s.setupConfig.teams[0]?.members.length ?? 3;
      const teams = [...s.setupConfig.teams];
      const defaultNames = ['Equipo Kanto', 'Equipo Rocket', 'Equipo Johto', 'Equipo Liga'];
      while (teams.length < clamped) {
        const idx = teams.length;
        teams.push({
          id: `team_${idx + 1}`,
          name: defaultNames[idx] ?? `Equipo ${idx + 1}`,
          color: TEAM_PALETTE[idx % TEAM_PALETTE.length],
          controller: 'ai_trainer',
          members: buildRandomMembers(teamSize, idx * 2),
        });
      }
      return {
        setupConfig: {
          ...s.setupConfig,
          teams: teams.slice(0, clamped),
        },
      };
    }),

  setTeamSize: (size) =>
    set((s) => {
      const clamped = Math.max(2, Math.min(5, size));
      const teams = s.setupConfig.teams.map((t, tIdx) => {
        const members = [...t.members];
        while (members.length < clamped) {
          const skin = POKEMON_SKINS[(members.length + tIdx * 3) % POKEMON_SKINS.length];
          members.push({ name: skin.name, skinId: skin.id });
        }
        return { ...t, members: members.slice(0, clamped) };
      });
      return { setupConfig: { ...s.setupConfig, teams } };
    }),

  updateTeam: (teamIdx, patch) =>
    set((s) => {
      const current = s.setupConfig.teams[teamIdx];
      const teams = s.setupConfig.teams.map((t, i) => {
        if (i === teamIdx) return { ...t, ...patch };
        if (patch.color && t.color === patch.color && current) {
          return { ...t, color: current.color };
        }
        return t;
      });
      return { setupConfig: { ...s.setupConfig, teams } };
    }),

  setTeamMember: (teamIdx, memberIdx, patch) =>
    set((s) => {
      const teams = s.setupConfig.teams.map((t, i) => {
        if (i !== teamIdx) return t;
        const members = t.members.map((m, j) => {
          if (j !== memberIdx) return m;
          const nextSkinId = patch.skinId ?? m.skinId;
          const nextName =
            patch.name !== undefined
              ? patch.name
              : patch.skinId && m.name === POKEMON_SKINS.find((sk) => sk.id === m.skinId)?.name
                ? POKEMON_SKINS.find((sk) => sk.id === patch.skinId)?.name ?? m.name
                : m.name;
          return {
            name: nextName,
            skinId: nextSkinId,
            heldItem: patch.heldItem !== undefined ? patch.heldItem : m.heldItem,
          };
        });
        return { ...t, members };
      });
      return { setupConfig: { ...s.setupConfig, teams } };
    }),

  randomizeTeam: (teamIdx) =>
    set((s) => {
      const teams = s.setupConfig.teams.map((t, i) =>
        i === teamIdx
          ? { ...t, members: buildRandomMembers(t.members.length, teamIdx) }
          : t,
      );
      return { setupConfig: { ...s.setupConfig, teams } };
    }),

  setBiome: (biome) =>
    set((s) => ({ setupConfig: { ...s.setupConfig, biome } })),
  setTopography: (topography) =>
    set((s) => ({ setupConfig: { ...s.setupConfig, topography } })),
  setSeed: (seed) =>
    set((s) => ({ setupConfig: { ...s.setupConfig, seed } })),
  setTurnTime: (turnTime) =>
    set((s) => ({ setupConfig: { ...s.setupConfig, turnTime } })),
  setSuddenDeathTurn: (suddenDeathTurn) =>
    set((s) => ({ setupConfig: { ...s.setupConfig, suddenDeathTurn } })),
  setSuddenDeathVariant: (suddenDeathVariant) =>
    set((s) => ({ setupConfig: { ...s.setupConfig, suddenDeathVariant } })),
  setCrateFrequency: (crateFrequency) =>
    set((s) => ({ setupConfig: { ...s.setupConfig, crateFrequency } })),
  applyScheme: (schemeId) =>
    set((s) => {
      const def = getSchemeById(schemeId);
      return {
        setupConfig: {
          ...s.setupConfig,
          scheme: schemeId,
          turnTime: def.turnTime,
          suddenDeathTurn: def.suddenDeathTurn,
          crateFrequency: def.crateFrequency,
          disableRng: def.disableRng,
          normalizeStats: def.normalizeStats,
          weatherEnabled: def.disableRng ? false : s.setupConfig.weatherEnabled,
          legendaryEventEnabled: def.disableRng ? false : s.setupConfig.legendaryEventEnabled,
        },
      };
    }),

  setLegendaryEventEnabled: (legendaryEventEnabled) =>
    set((s) => ({ setupConfig: { ...s.setupConfig, legendaryEventEnabled } })),
  setWeatherEnabled: (weatherEnabled) =>
    set((s) => ({ setupConfig: { ...s.setupConfig, weatherEnabled } })),

  setHud: (snapshot) => set({ hud: snapshot }),

  finishMatch: (summary, localPlayerId) => {
    clearLocalMatch();
    const cfg = get().activeMatchConfig;
    // In online matches (localPlayerId provided), ONLY match teams containing localPlayerId.
    // Spectators & non-duelist tournament observers have NO team and MUST NOT earn Red Team XP/wins!
    const isOnlineSession = typeof localPlayerId === 'string' && localPlayerId.length > 0;
    const humanTeam = isOnlineSession
      ? cfg?.teams.find((t) => t.members.some((m) => m.ownerPlayerId === localPlayerId))
      : (cfg?.teams.find((t) => t.controller === 'human') ?? cfg?.teams[0]);

    saveBalanceTelemetry(summary);

    let enrichedSummary: MatchSummary = summary;
    let newlyCompleted: ReturnType<typeof recordMissionMatchResult>['newlyCompleted'] = [];
    let progressionReward: ReturnType<typeof applyMatchProgression> | null = null;

    if (humanTeam && !cfg?.tutorial && !cfg?.demoMode) {
      const won = !summary.isDraw && summary.winnerTeamId === humanTeam.id;
      const playerTypes = humanTeam.members.map((m) => getSkinById(m.skinId).type);
      const enemyDrownings = summary.teamStats
        .filter((ts) => ts.teamId !== humanTeam.id)
        .reduce((acc, ts) => acc + ts.drownings, 0);
      const humanDmg =
        summary.teamStats.find((ts) => ts.teamId === humanTeam.id)?.totalDamageDealt ?? 0;

      const missionOutcome = recordMissionMatchResult({
        won,
        playerTypes,
        combosTriggered: summary.combosTriggered ?? 0,
        enemiesDrowned: enemyDrownings,
        wormsEvolved: summary.wormsEvolved ?? 0,
        isDailyChallenge: summary.isDailyChallenge ?? cfg?.isDailyChallenge,
        dailyDateKey: summary.dailyDateKey ?? cfg?.dailyDateKey,
        turnsPlayed: summary.totalTurns,
        totalDamage: humanDmg,
        biome: cfg?.biome,
        topography: cfg?.topography,
        seed: cfg?.seed,
      });

      if (missionOutcome.dailyScore !== undefined) {
        enrichedSummary = { ...summary, dailyScore: missionOutcome.dailyScore };
      }
      newlyCompleted = missionOutcome.newlyCompleted;

      progressionReward = applyMatchProgression({
        summary: enrichedSummary,
        humanTeamId: humanTeam.id,
        humanInitialWormCount: humanTeam.members.length,
        config: cfg,
        isOnline: isOnlineSession,
      });

      // Play tailored outcome sting + Spanish narrator + progression chimes!
      const outcome = enrichedSummary.isDraw
        ? 'draw'
        : enrichedSummary.winnerTeamId === humanTeam.id
          ? 'victory'
          : 'defeat';
      soundEngine.playMatchOutcome(outcome);
      if (progressionReward.leveledUp) {
        window.setTimeout(() => soundEngine.playLevelUp(), 1600);
      } else if (progressionReward.newlyUnlockedSkins.length > 0) {
        window.setTimeout(() => soundEngine.playCreatureUnlock(), 1600);
      } else if (enrichedSummary.isDailyChallenge && outcome === 'victory') {
        window.setTimeout(() => soundEngine.playDailyDone(), 1600);
      }
    }

    set({
      lastSummary: enrichedSummary,
      lastProgressionReward: progressionReward,
      trainerProfile: progressionReward?.profile ?? loadTrainerProfile(),
      recentlyCompletedMissions: newlyCompleted,
      screen: 'victory',
      arsenalOpen: false,
      pauseOpen: false,
      photoMode: false,
    });
  },

  setArsenalOpen: (arsenalOpen) => set({ arsenalOpen }),
  setTypeChartOpen: (typeChartOpen) => set({ typeChartOpen }),
  setAchievementsOpen: (achievementsOpen) => set({ achievementsOpen }),
  setPauseOpen: (pauseOpen) => set({ pauseOpen }),
  setSettingsOpen: (settingsOpen) => set({ settingsOpen }),
  setPhotoMode: (photoMode) => set({ photoMode, pauseOpen: false, arsenalOpen: false }),
  setPhotoFilter: (photoFilter) => set({ photoFilter }),

  setSfxVolume: (v) => {
    soundEngine.setVolume(v);
    set((s) => {
      const next = { ...s, sfxVolume: v };
      saveSettings(extractSettings(next));
      return { sfxVolume: v };
    });
  },
  setMusicVolume: (v) => {
    musicSequencer.setVolume(v);
    set((s) => {
      const next = { ...s, musicVolume: v };
      saveSettings(extractSettings(next));
      return { musicVolume: v };
    });
  },
  setMusicEnabled: (enabled) => {
    musicSequencer.setEnabled(enabled);
    set((s) => {
      const next = { ...s, musicEnabled: enabled };
      saveSettings(extractSettings(next));
      return { musicEnabled: enabled };
    });
  },
  setNarratorEnabled: (enabled) => {
    narratorEngine.setEnabled(enabled);
    set((s) => {
      const next = { ...s, narratorEnabled: enabled };
      saveSettings(extractSettings(next));
      return { narratorEnabled: enabled };
    });
  },
  setParticleQuality: (particleQuality) =>
    set((s) => {
      const next = { ...s, particleQuality };
      saveSettings(extractSettings(next));
      return { particleQuality };
    }),
  setShowFps: (showFps) =>
    set((s) => {
      const next = { ...s, showFps };
      saveSettings(extractSettings(next));
      return { showFps };
    }),
  setScreenShake: (screenShake) =>
    set((s) => {
      const clamped = Math.max(0, Math.min(1, screenShake));
      const next = { ...s, screenShake: clamped };
      saveSettings(extractSettings(next));
      return { screenShake: clamped };
    }),
  setColorblindMode: (colorblindMode) =>
    set((s) => {
      const next = { ...s, colorblindMode };
      saveSettings(extractSettings(next));
      return { colorblindMode };
    }),
  setTextScale: (textScale) =>
    set((s) => {
      const next = { ...s, textScale };
      saveSettings(extractSettings(next));
      return { textScale };
    }),
  setUiScale: (uiScale) =>
    set((s) => {
      const clamped = Math.max(0.85, Math.min(1.3, uiScale));
      applyUiScaleToDocument(clamped);
      const next = { ...s, uiScale: clamped };
      saveSettings(extractSettings(next));
      return { uiScale: clamped };
    }),
  setChargeMode: (chargeMode) =>
    set((s) => {
      const next = { ...s, chargeMode };
      saveSettings(extractSettings(next));
      return { chargeMode };
    }),
  setOverheadMode: (overheadMode) =>
    set((s) => {
      const next = { ...s, overheadMode };
      saveSettings(extractSettings(next));
      return { overheadMode };
    }),
  setTouchScale: (touchScale) =>
    set((s) => {
      const clamped = Math.max(0.8, Math.min(1.35, touchScale));
      const next = { ...s, touchScale: clamped };
      saveSettings(extractSettings(next));
      return { touchScale: clamped };
    }),
  setTouchOpacity: (touchOpacity) =>
    set((s) => {
      const clamped = Math.max(0.45, Math.min(1, touchOpacity));
      const next = { ...s, touchOpacity: clamped };
      saveSettings(extractSettings(next));
      return { touchOpacity: clamped };
    }),
  setTouchOffsetY: (touchOffsetY) =>
    set((s) => {
      const clamped = Math.max(0, Math.min(48, touchOffsetY));
      const next = { ...s, touchOffsetY: clamped };
      saveSettings(extractSettings(next));
      return { touchOffsetY: clamped };
    }),
  toggleFavoriteWeapon: (weaponId) =>
    set((s) => {
      const exists = s.favoriteWeapons.includes(weaponId);
      const favoriteWeapons = exists
        ? s.favoriteWeapons.filter((w) => w !== weaponId)
        : [...s.favoriteWeapons, weaponId].slice(-6);
      const next = { ...s, favoriteWeapons };
      saveSettings(extractSettings(next));
      return { favoriteWeapons };
    }),
  resetSettingsToDefaults: () => {
    const def = defaultSettings();
    soundEngine.setVolume(def.sfxVolume);
    narratorEngine.setVolume(def.sfxVolume);
    narratorEngine.setEnabled(def.narratorEnabled);
    musicSequencer.setVolume(def.musicVolume);
    musicSequencer.setEnabled(def.musicEnabled);
    applyUiScaleToDocument(def.uiScale);
    saveSettings(def);
    set({
      sfxVolume: def.sfxVolume,
      musicVolume: def.musicVolume,
      musicEnabled: def.musicEnabled,
      narratorEnabled: def.narratorEnabled,
      particleQuality: def.particleQuality,
      showFps: def.showFps,
      screenShake: def.screenShake,
      colorblindMode: def.colorblindMode,
      textScale: def.textScale,
      uiScale: def.uiScale,
      chargeMode: def.chargeMode,
      overheadMode: def.overheadMode,
      touchScale: def.touchScale,
      touchOpacity: def.touchOpacity,
      touchOffsetY: def.touchOffsetY,
      favoriteWeapons: def.favoriteWeapons,
      adaptiveAi: def.adaptiveAi,
      language: def.language,
      keyBindings: def.keyBindings,
    });
  },
  setAdaptiveAi: (adaptiveAi) =>
    set((s) => {
      const next = { ...s, adaptiveAi };
      saveSettings(extractSettings(next));
      return { adaptiveAi };
    }),
  setLanguage: (language) =>
    set((s) => {
      const next = { ...s, language };
      saveSettings(extractSettings(next));
      return { language };
    }),
  setKeyBinding: (action, code) =>
    set((s) => {
      if (isForbiddenKeyCode(code) && !(action === 'arsenal' && code === 'Tab')) {
        return {};
      }
      const keyBindings = { ...s.keyBindings };
      const prevCode = keyBindings[action];
      // Prevent duplicate bindings: swap if another action already owns `code`
      for (const k of Object.keys(keyBindings) as KeyAction[]) {
        if (k !== action && keyBindings[k] === code) {
          keyBindings[k] = prevCode;
        }
      }
      keyBindings[action] = code;
      const next = { ...s, keyBindings };
      saveSettings(extractSettings(next));
      return { keyBindings };
    }),
  resetKeyBindings: () =>
    set((s) => {
      const keyBindings = { ...DEFAULT_KEY_BINDINGS };
      const next = { ...s, keyBindings };
      saveSettings(extractSettings(next));
      return { keyBindings };
    }),
}));
