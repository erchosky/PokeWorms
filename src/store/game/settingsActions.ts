import { DEFAULT_KEY_BINDINGS, isForbiddenKeyCode, KeyAction } from '../../engine/InputManager';
import { musicSequencer } from '../../audio/MusicSequencer';
import { narratorEngine } from '../../audio/NarratorEngine';
import { soundEngine } from '../../audio/SoundEngine';
import { GameStoreState, StoreSet } from './gameStoreTypes';
import { applyUiScaleToDocument, defaultSettings, saveSettings, extractSettings } from './settingsPersistence';

/** Persisted settings: audio, graphics, accessibility, touch controls, language and key bindings. */
export function createSettingsActions(
  set: StoreSet,
): Pick<GameStoreState, 'setSfxVolume' | 'setMusicVolume' | 'setMusicEnabled' | 'setNarratorEnabled' | 'setParticleQuality' | 'setShowFps' | 'setScreenShake' | 'setColorblindMode' | 'setCinematicCamera' | 'setTextScale' | 'setUiScale' | 'setChargeMode' | 'setOverheadMode' | 'setTouchScale' | 'setTouchOpacity' | 'setTouchOffsetY' | 'toggleFavoriteWeapon' | 'resetSettingsToDefaults' | 'setAdaptiveAi' | 'setLanguage' | 'setKeyBinding' | 'resetKeyBindings'> {
  return {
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
    setCinematicCamera: (cinematicCamera) =>
      set((s) => {
        const next = { ...s, cinematicCamera };
        saveSettings(extractSettings(next));
        return { cinematicCamera };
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
        cinematicCamera: def.cinematicCamera,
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
  };
}
