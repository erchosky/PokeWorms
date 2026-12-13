import { beforeEach, expect, it, vi } from 'vitest';
import { DEFAULT_KEY_BINDINGS, GamepadPoller, sanitizeKeyBindings } from '../../src/engine/InputManager';
import { useGameStore } from '../../src/store/useGameStore';

const state = useGameStore.getState;
beforeEach(() => { useGameStore.setState(useGameStore.getInitialState(), true); });

it('reserves the same shortcuts during play and after a reload', () => {
  for (const code of ['Digit6', 'Digit7', 'Digit8', 'Digit9', 'KeyQ', 'Tab', '', ' '.repeat(3)]) {
    state().setKeyBinding('moveLeft', code);
    expect(state().keyBindings).toEqual(DEFAULT_KEY_BINDINGS);
    expect(sanitizeKeyBindings({ moveLeft: code })).toEqual(DEFAULT_KEY_BINDINGS);
  }
});

it('keeps Tab exclusive to the arsenal when swapping occupied keys', () => {
  state().setKeyBinding('arsenal', 'KeyA');
  const bindings = state().keyBindings;
  expect(bindings.arsenal).toBe('KeyA');
  expect(Object.values(bindings)).not.toContain('Tab');
  expect(new Set(Object.values(bindings)).size).toBe(Object.keys(bindings).length);
  expect(sanitizeKeyBindings(bindings)).toEqual(bindings);
  expect(sanitizeKeyBindings({ arsenal: 'KeyA' })).toEqual(bindings);
});

it('applies the same numeric bounds immediately as after reloading settings', () => {
  state().setSfxVolume(4);
  state().setMusicVolume(-1);
  state().setUiScale(5);
  state().setTouchScale(NaN);
  expect(state()).toMatchObject({ sfxVolume: 1, musicVolume: 0, uiScale: 1.3, touchScale: 1 });
});

it('cancels a held charge on disconnect instead of firing it', () => {
  const pad = { connected: true, buttons: [{ pressed: true }], axes: [] };
  vi.stubGlobal('navigator', { getGamepads: () => [pad] });
  try {
    const poller = new GamepadPoller();
    expect(poller.poll()?.fireJustPressed).toBe(true);
    pad.connected = false;
    expect(poller.poll()).toMatchObject({ disconnected: true, fireJustReleased: false, fireHeld: false });
    expect(poller.poll()).toBeNull();
  } finally {
    vi.unstubAllGlobals();
  }
});
