import { beforeEach, expect, it, vi } from 'vitest';
import { DEFAULT_KEY_BINDINGS, GamepadPoller, sanitizeKeyBindings } from '../../src/engine/InputManager';
import { hapticSignature, stopHaptics } from '../../src/ui/haptics';
import { isGamepadConnected } from '../../src/ui/inputMode';
import { useGameStore } from '../../src/store/useGameStore';

const state = useGameStore.getState;
beforeEach(() => { useGameStore.setState(useGameStore.getInitialState(), true); });

it('reserves the same shortcuts during play and after a reload', () => {
  for (const code of ['Digit6', 'Digit7', 'Digit8', 'Digit9', 'KeyQ', 'KeyM', 'KeyF', 'Tab', '', ' '.repeat(3)]) {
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

it('cancels the charge even when another controller is still plugged in', () => {
  const pad = { connected: true, buttons: [{ pressed: true }], axes: [] };
  const spare = { connected: true, buttons: [], axes: [] };
  vi.stubGlobal('navigator', { getGamepads: () => [pad, spare] });
  try {
    const poller = new GamepadPoller();
    expect(poller.poll()?.fireJustPressed).toBe(true);
    pad.connected = false;
    expect(poller.poll()).toMatchObject({ disconnected: true, fireJustReleased: false });
    expect(poller.poll()?.disconnected).toBeFalsy();
  } finally {
    vi.unstubAllGlobals();
  }
});

it('primes signature and overview when a new controller reconnects', () => {
  const pad = { connected: true, buttons: Array.from({ length: 10 }, (_, i) => ({ pressed: i === 6 || i === 8 })), axes: [] };
  vi.stubGlobal('navigator', { getGamepads: () => [pad] });
  try {
    const poller = new GamepadPoller();
    expect(poller.poll()).toMatchObject({ signature: true, tacticalView: true });
    poller.reset(false);
    expect(poller.poll()).toMatchObject({ signature: false, tacticalView: false });
    pad.connected = false;
    poller.poll();
    pad.connected = true;
    expect(poller.poll()).toMatchObject({ signature: true, tacticalView: true });
  } finally {
    vi.unstubAllGlobals();
  }
});

it('continues combat, tutorial hints and feedback if the browser blocks gamepads', () => {
  const pad = { connected: true, buttons: [{ pressed: true }], axes: [] };
  const getGamepads = vi.fn(() => [pad]);
  vi.stubGlobal('navigator', { getGamepads });
  try {
    const poller = new GamepadPoller();
    expect(poller.poll()?.fireHeld).toBe(true);
    getGamepads.mockImplementation(() => { throw new DOMException('Denied', 'SecurityError'); });
    expect(poller.poll()).toMatchObject({ disconnected: true, fireJustReleased: false });
    expect(isGamepadConnected()).toBe(false);
    expect(() => hapticSignature()).not.toThrow();
    expect(() => stopHaptics()).not.toThrow();
  } finally {
    vi.unstubAllGlobals();
  }
});

it('reads gamepads once per rumble and tolerates rejected actuator promises', async () => {
  const vibrationActuator = {
    playEffect: vi.fn().mockRejectedValue(new Error('Unsupported effect')),
    reset: vi.fn().mockRejectedValue(new Error('Disconnected')),
  };
  const getGamepads = vi.fn(() => [{ connected: true, vibrationActuator }]);
  vi.stubGlobal('navigator', { getGamepads });
  try {
    hapticSignature();
    expect(getGamepads).toHaveBeenCalledOnce();
    expect(vibrationActuator.playEffect).toHaveBeenCalledOnce();
    stopHaptics();
    expect(vibrationActuator.reset).toHaveBeenCalledOnce();
    await Promise.resolve();
  } finally {
    vi.unstubAllGlobals();
  }
});
