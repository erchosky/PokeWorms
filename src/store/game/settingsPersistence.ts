import { WeaponId, WEAPON_MAP } from '../../data/weapons';
import { DEFAULT_KEY_BINDINGS, sanitizeKeyBindings } from '../../engine/InputManager';
import { MatchConfig } from '../../engine/types';
import { detectDefaultQuality, sanitizeGraphicsQuality } from '../../renderer/graphicsQuality';
import { loadWithMigration, saveVersioned } from '../storageMigration';
import { musicSequencer } from '../../audio/MusicSequencer';
import { narratorEngine } from '../../audio/NarratorEngine';
import { soundEngine } from '../../audio/SoundEngine';
import { PersistedSettings, GameStoreState } from './gameStoreTypes';
import { randomSeed, sanitizeMatchConfig, createDefaultSetup } from './matchConfigFactory';
import { invalidateUiPixelScale } from '../../renderer/uiPixelScale';

export const SETTINGS_STORAGE_KEY = 'pokeworms_settings_v2';

export const LAST_SETUP_STORAGE_KEY = 'pokeworms_last_setup_v1';

export const LEGACY_SETTINGS_KEYS = ['pokeworms_settings_v1'] as const;

export const MAX_FAVORITES = 6;

const ranges = {
  sfxVolume: [0, 1],
  musicVolume: [0, 1],
  screenShake: [0, 1],
  uiScale: [0.85, 1.3],
  touchScale: [0.8, 1.35],
  touchOpacity: [0.45, 1],
  touchOffsetY: [0, 48],
} as const;

export type NumericSetting = keyof typeof ranges;

export function settingValue(key: NumericSetting, value: unknown, fallback: number): number {
  const [min, max] = ranges[key];
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(min, Math.min(max, value))
    : fallback;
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
  const clamped = settingValue('uiScale', scale, 1);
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
    quickTurnFlow: true,
    language: 'es',
    keyBindings: { ...DEFAULT_KEY_BINDINGS },
  };
}

function sanitizeFavorites(value: unknown, fallback: WeaponId[]): WeaponId[] {
  if (!Array.isArray(value)) return fallback;
  if (value.length === 0) return []; // The player can remove every favorite.

  const favorites = new Set<WeaponId>();
  for (const id of value) {
    if (typeof id === 'string' && Object.hasOwn(WEAPON_MAP, id)) {
      favorites.add(id as WeaponId);
      if (favorites.size === MAX_FAVORITES) break;
    }
  }
  return favorites.size ? [...favorites] : fallback;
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
        sfxVolume: settingValue('sfxVolume', parsed.sfxVolume, defaults.sfxVolume),
        musicVolume: settingValue('musicVolume', parsed.musicVolume, defaults.musicVolume),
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
        screenShake: settingValue('screenShake', parsed.screenShake, defaults.screenShake),
        colorblindMode: typeof parsed.colorblindMode === 'boolean' ? parsed.colorblindMode : defaults.colorblindMode,
        cinematicCamera:
          typeof parsed.cinematicCamera === 'boolean' ? parsed.cinematicCamera : defaults.cinematicCamera,
        textScale:
          parsed.textScale === 'large' || parsed.textScale === 'xlarge'
            ? parsed.textScale
            : 'normal',
        uiScale: settingValue('uiScale', parsed.uiScale, defaults.uiScale),
        chargeMode: parsed.chargeMode === 'toggle' ? 'toggle' : 'hold',
        overheadMode: parsed.overheadMode === 'aiming' ? 'aiming' : 'always',
        touchScale: settingValue('touchScale', parsed.touchScale, defaults.touchScale),
        touchOpacity: settingValue('touchOpacity', parsed.touchOpacity, defaults.touchOpacity),
        touchOffsetY: settingValue('touchOffsetY', parsed.touchOffsetY, defaults.touchOffsetY),
        favoriteWeapons: sanitizeFavorites(parsed.favoriteWeapons, defaults.favoriteWeapons),
        adaptiveAi: typeof parsed.adaptiveAi === 'boolean' ? parsed.adaptiveAi : true,
        quickTurnFlow: typeof parsed.quickTurnFlow === 'boolean' ? parsed.quickTurnFlow : defaults.quickTurnFlow,
        language: parsed.language === 'en' ? 'en' : 'es',
        keyBindings: sanitizeKeyBindings(parsed.keyBindings),
      };
    },
  });

  applySettings(merged);
  return merged;
}

/** Apply only the changed outputs. SoundEngine also updates the narrator volume. */
export function applySettings(patch: Partial<PersistedSettings>): void {
  if (patch.sfxVolume !== undefined) soundEngine.setVolume(patch.sfxVolume);
  if (patch.narratorEnabled !== undefined) narratorEngine.setEnabled(patch.narratorEnabled);
  if (patch.musicVolume !== undefined) musicSequencer.setVolume(patch.musicVolume);
  if (patch.musicEnabled !== undefined) musicSequencer.setEnabled(patch.musicEnabled);
  if (patch.uiScale !== undefined) applyUiScaleToDocument(patch.uiScale);
}

export let settingsSaveTimer: number | null = null;

export let pendingSettingsPatch: PersistedSettings | null = null;

export function flushPendingSettings(): void {
  if (!pendingSettingsPatch || typeof window === 'undefined') return;
  const patch = pendingSettingsPatch;
  pendingSettingsPatch = null;
  if (settingsSaveTimer !== null) {
    window.clearTimeout(settingsSaveTimer);
    settingsSaveTimer = null;
  }
  saveVersioned(SETTINGS_STORAGE_KEY, 2, patch);
}

export function saveSettings(patch: PersistedSettings): void {
  if (typeof window === 'undefined') return;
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
    quickTurnFlow: s.quickTurnFlow,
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
