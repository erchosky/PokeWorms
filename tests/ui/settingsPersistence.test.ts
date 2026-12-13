import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  defaultSettings, flushPendingSettings, loadSettings, saveSettings, SETTINGS_STORAGE_KEY,
} from '../../src/store/game/settingsPersistence';

beforeEach(() => {
  const values = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  });
  vi.stubGlobal('window', globalThis);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it('preserves an intentionally empty favorites list across a save and reload', () => {
  vi.useFakeTimers();
  saveSettings({ ...defaultSettings(), favoriteWeapons: [] });
  vi.advanceTimersByTime(180);
  expect(loadSettings().favoriteWeapons).toEqual([]);
});

it('keeps the first six distinct valid favorites in order when migrating old settings', () => {
  localStorage.setItem('pokeworms_settings_v1', JSON.stringify({
    favoriteWeapons: ['removed', 'protect', 'protect', null, 'constructor', 'heal_pulse',
      'seed_bomb', 'hydro_pump', 'vine_whip', 'flamethrower', 'teleport'],
    colorblindMode: 'false',
    language: 'en',
  }));
  expect(loadSettings()).toMatchObject({
    favoriteWeapons: ['protect', 'heal_pulse', 'seed_bomb', 'hydro_pump', 'vine_whip', 'flamethrower'],
    colorblindMode: false,
    language: 'en',
  });
  expect(JSON.parse(localStorage.getItem(SETTINGS_STORAGE_KEY)!).data.favoriteWeapons)
    .toEqual(loadSettings().favoriteWeapons);
});

it('falls back to defaults for a nonempty list without usable entries', () => {
  localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify({
    schemaVersion: 2, data: { favoriteWeapons: ['__proto__', 4, ['protect']] },
  }));
  expect(loadSettings().favoriteWeapons).toEqual(defaultSettings().favoriteWeapons);
});

it('can load and change settings when browser policy blocks storage access', () => {
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() {
    throw new DOMException('Storage blocked', 'SecurityError');
  } });
  expect(loadSettings()).toEqual(defaultSettings());
  saveSettings(defaultSettings());
  flushPendingSettings();
});

it('keeps Ultra opt-in and restores the saved preset', () => {
  vi.useFakeTimers();
  expect(defaultSettings().particleQuality).not.toBe('ultra');
  saveSettings({ ...defaultSettings(), particleQuality: 'ultra' });
  vi.advanceTimersByTime(180);
  expect(loadSettings().particleQuality).toBe('ultra');
});
