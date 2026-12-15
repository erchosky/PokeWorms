import { DEFAULT_KEY_BINDINGS, rebindKey } from '../../engine/InputManager';
import { GameStoreState, PersistedSettings, StoreSet } from './gameStoreTypes';
import {
  applySettings, defaultSettings, extractSettings, MAX_FAVORITES, NumericSetting,
  saveSettings, settingValue,
} from './settingsPersistence';

/** Persisted settings: audio, graphics, accessibility, touch controls, language and key bindings. */
export function createSettingsActions(
  set: StoreSet,
): Pick<GameStoreState, 'setSfxVolume' | 'setMusicVolume' | 'setMusicEnabled' | 'setNarratorEnabled' | 'setParticleQuality' | 'setShowFps' | 'setScreenShake' | 'setColorblindMode' | 'setCinematicCamera' | 'setTextScale' | 'setUiScale' | 'setChargeMode' | 'setOverheadMode' | 'setTouchScale' | 'setTouchOpacity' | 'setTouchOffsetY' | 'toggleFavoriteWeapon' | 'resetSettingsToDefaults' | 'setAdaptiveAi' | 'setQuickTurnFlow' | 'setLanguage' | 'setKeyBinding' | 'resetKeyBindings'> {
  type Patch = Partial<PersistedSettings>;
  function update(change: Patch | ((state: PersistedSettings) => Patch)) {
    set(state => {
      const patch = typeof change === 'function' ? change(state) : change;
      const keys = Object.keys(patch) as (keyof PersistedSettings)[];
      if (keys.every(key => patch[key] === state[key])) return state;
      applySettings(patch);
      saveSettings({ ...extractSettings(state), ...patch });
      return patch;
    });
  }

  function numeric(key: NumericSetting, value: number) {
    update(state => ({ [key]: settingValue(key, value, state[key]) }));
  }

  return {
    setSfxVolume: (sfxVolume) => numeric('sfxVolume', sfxVolume),
    setMusicVolume: (musicVolume) => numeric('musicVolume', musicVolume),
    setMusicEnabled: (musicEnabled) => update({ musicEnabled }),
    setNarratorEnabled: (narratorEnabled) => update({ narratorEnabled }),
    setParticleQuality: (particleQuality) => update({ particleQuality }),
    setShowFps: (showFps) => update({ showFps }),
    setScreenShake: (screenShake) => numeric('screenShake', screenShake),
    setCinematicCamera: (cinematicCamera) => update({ cinematicCamera }),
    setColorblindMode: (colorblindMode) => update({ colorblindMode }),
    setTextScale: (textScale) => update({ textScale }),
    setUiScale: (uiScale) => numeric('uiScale', uiScale),
    setChargeMode: (chargeMode) => update({ chargeMode }),
    setOverheadMode: (overheadMode) => update({ overheadMode }),
    setTouchScale: (touchScale) => numeric('touchScale', touchScale),
    setTouchOpacity: (touchOpacity) => numeric('touchOpacity', touchOpacity),
    setTouchOffsetY: (touchOffsetY) => numeric('touchOffsetY', touchOffsetY),
    setAdaptiveAi: (adaptiveAi) => update({ adaptiveAi }),
    setQuickTurnFlow: (quickTurnFlow) => update({ quickTurnFlow }),
    setLanguage: (language) => update({ language }),
    toggleFavoriteWeapon: (id) => update(({ favoriteWeapons }) => ({
      favoriteWeapons: favoriteWeapons.includes(id)
        ? favoriteWeapons.filter(w => w !== id)
        : [...favoriteWeapons, id].slice(-MAX_FAVORITES),
    })),
    setKeyBinding: (action, code) => update(({ keyBindings }) => ({
      keyBindings: rebindKey(keyBindings, action, code),
    })),
    resetKeyBindings: () => update({ keyBindings: { ...DEFAULT_KEY_BINDINGS } }),
    resetSettingsToDefaults: () => update(defaultSettings()),
  };
}
