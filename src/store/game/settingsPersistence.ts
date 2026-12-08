import { WeaponId } from '../../data/weapons';
import { DEFAULT_KEY_BINDINGS, KeyBindings, sanitizeKeyBindings } from '../../engine/InputManager';
import { MatchConfig } from '../../engine/types';
import { AppLanguage } from '../../i18n';
import { detectDefaultQuality, GraphicsQuality, sanitizeGraphicsQuality } from '../../renderer/graphicsQuality';
import { loadWithMigration, saveVersioned } from '../storageMigration';
import { musicSequencer } from '../../audio/MusicSequencer';
import { narratorEngine } from '../../audio/NarratorEngine';
import { soundEngine } from '../../audio/SoundEngine';
import { TextScaleOption, ChargeModeOption, OverheadModeOption, GameStoreState } from './gameStoreTypes';
import { randomSeed, sanitizeMatchConfig, createDefaultSetup } from './matchConfigFactory';
import { invalidateUiPixelScale } from '../../renderer/uiPixelScale';

export const SETTINGS_STORAGE_KEY = 'pokeworms_settings_v2';

export const LAST_SETUP_STORAGE_KEY = 'pokeworms_last_setup_v1';

export const LEGACY_SETTINGS_KEYS = ['pokeworms_settings_v1'] as const;

export interface PersistedSettings {
  sfxVolume: number;
  musicVolume: number;
  musicEnabled: boolean;
  narratorEnabled: boolean;
  particleQuality: GraphicsQuality;
  showFps: boolean;
  screenShake: number; // 0..1
  colorblindMode: boolean;
  cinematicCamera: boolean;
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

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export const DEFAULT_FAVORITE_WEAPONS: WeaponId[] = [
  'flamethrower',
  'seed_bomb',
  'hydro_pump',
  'vine_whip',
  'protect',
  'heal_pulse',
];

export function applyUiScaleToDocument(scale: number): void {
  if (typeof document === 'undefined') return;
  const clamped = Math.max(0.85, Math.min(1.3, scale));
  // Multiplies the fluid root size from index.css (never overrides it: an inline font-size here
  // used to pin the UI at 16px, so 1440p / 4K monitors got a tiny menu).
  const root = document.documentElement.style;
  root.removeProperty('font-size');
  root.setProperty('--ui-scale', String(Math.round(clamped * 100) / 100));
  invalidateUiPixelScale();
}

export function defaultSettings(): PersistedSettings {
  return {
    sfxVolume: 0.72,
    musicVolume: 0.28,
    musicEnabled: true,
    narratorEnabled: true,
    particleQuality: detectDefaultQuality(),
    showFps: false,
    screenShake: prefersReducedMotion() ? 0 : 1,
    colorblindMode: false,
    cinematicCamera: !prefersReducedMotion(),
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

export function loadSettings(): PersistedSettings {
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
        cinematicCamera:
          typeof parsed.cinematicCamera === 'boolean' ? parsed.cinematicCamera : defaults.cinematicCamera,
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

export let settingsSaveTimer: number | null = null;

export let pendingSettingsPatch: PersistedSettings | null = null;

export function flushPendingSettings(): void {
  if (!pendingSettingsPatch || typeof window === 'undefined' || !window.localStorage) return;
  const patch = pendingSettingsPatch;
  pendingSettingsPatch = null;
  if (settingsSaveTimer !== null) {
    window.clearTimeout(settingsSaveTimer);
    settingsSaveTimer = null;
  }
  saveVersioned(SETTINGS_STORAGE_KEY, 2, patch);
}

export function saveSettings(patch: PersistedSettings): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  pendingSettingsPatch = patch;
  if (settingsSaveTimer !== null) window.clearTimeout(settingsSaveTimer);
  settingsSaveTimer = window.setTimeout(() => {
    flushPendingSettings();
  }, 180);
}

export function extractSettings(s: GameStoreState): PersistedSettings {
  return {
    sfxVolume: s.sfxVolume,
    musicVolume: s.musicVolume,
    musicEnabled: s.musicEnabled,
    narratorEnabled: s.narratorEnabled,
    particleQuality: s.particleQuality,
    showFps: s.showFps,
    screenShake: s.screenShake,
    colorblindMode: s.colorblindMode,
    cinematicCamera: s.cinematicCamera,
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

export function loadLastCustomSetup(): MatchConfig {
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

export function persistLastCustomSetup(cfg: MatchConfig): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage && !cfg.tutorial && !cfg.demoMode) {
      window.localStorage.setItem(LAST_SETUP_STORAGE_KEY, JSON.stringify(cfg));
    }
  } catch {
    // Ignore quota errors
  }
}

export const initialSettings = loadSettings();
