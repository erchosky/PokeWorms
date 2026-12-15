// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPracticeConfig } from '../../src/data/tutorial';
import { GameEngine } from '../../src/engine/GameEngine';
import { GamepadPoller, type GamepadInputFrame } from '../../src/engine/InputManager';
import { FIXED_DT } from '../../src/engine/types';
import { useGameStore } from '../../src/store/useGameStore';
import { attachMatchInputHandlers, gamepadInputPatch } from '../../src/ui/match/matchInputHandlers';
import { TouchControls } from '../../src/ui/match/TouchControls';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('match controls', () => {
  let engine: GameEngine;
  let canvas: HTMLCanvasElement;
  let dispose: () => void;
  const key = (type: 'keydown' | 'keyup', code: string, extra?: KeyboardEventInit) =>
    window.dispatchEvent(new KeyboardEvent(type, { code, cancelable: true, ...extra }));
  const touch = (type: string, map: number[], other: number[] = [], ended: number[] = []) => {
    const points = (xs: number[]) => xs.map(clientX => ({ clientX, clientY: 100 }));
    canvas.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), {
      targetTouches: points(map), touches: points([...other, ...map]), changedTouches: points(ended),
    }));
  };

  beforeEach(() => {
    useGameStore.setState(useGameStore.getInitialState(), true);
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
    canvas = document.createElement('canvas');
    engine = new GameEngine(createPracticeConfig());
    for (let i = 0; i < 180 && engine.turnMachine.phase !== 'PLAYER_CONTROL'; i++) engine.tick(FIXED_DT);
    dispose = attachMatchInputHandlers({
      engine, renderer: { hoverWorldX: null, hoverWorldY: null }, canvas,
      isOnline: false, onlineClient: null, canControlNow: () => true,
      sendOrSetInput: patch => engine.setInput(patch), getCanvasRect: () => canvas.getBoundingClientRect(),
    });
  });
  afterEach(() => {
    dispose();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  function simulatePad() {
    const pad = { connected: true, axes: [0, 0], buttons: [{ pressed: false }] };
    vi.stubGlobal('navigator', { getGamepads: () => [pad] });
    let last: GamepadInputFrame | null = null;
    const poller = new GamepadPoller();
    const update = () => {
      const current = poller.poll()!;
      const patch = gamepadInputPatch(current, last, engine.input);
      if (patch) engine.setInput(patch);
      last = current;
      return patch;
    };
    return { pad, update };
  }

  it('sends one direction patch per change, preserving keyboard aim and restoring lost input', () => {
    const { pad, update } = simulatePad();
    engine.setInput({ up: true });
    pad.axes[0] = 1;
    const patches = Array.from({ length: 120 }, () => update()).filter(Boolean);
    expect(patches).toEqual([{ right: true }]);
    expect(engine.input.up).toBe(true);
    engine.resetInputs();
    expect(update()).toEqual({ right: true });
    pad.axes[0] = 0;
    expect(update()).toEqual({ right: false });
    expect(update()).toBeNull();
  });

  it.each([true, false])('distinguishes pad disconnect (%s) from an intentional release after holding', disconnect => {
    const { pad, update } = simulatePad();
    pad.buttons[0].pressed = true;
    update();
    for (let i = 0; i < 20; i++) {
      engine.tick(FIXED_DT);
      expect(update()).toBeNull();
    }
    expect(engine.turnMachine.phase).toBe('CHARGING');
    if (disconnect) pad.connected = false;
    else pad.buttons[0].pressed = false;
    update();
    engine.tick(FIXED_DT);
    expect(engine.turnMachine.phase).toBe(disconnect ? 'PLAYER_CONTROL' : 'ACTION_ACTIVE');
    expect(engine.projectiles).toHaveLength(disconnect ? 0 : 1);
  });

  it('keeps walking until both the remapped key and the arrow alias have been released', () => {
    useGameStore.getState().setKeyBinding('moveLeft', 'KeyJ');
    key('keydown', 'KeyJ');
    key('keydown', 'ArrowLeft');
    key('keyup', 'KeyJ');
    expect(engine.input.left).toBe(true);
    key('keyup', 'ArrowLeft');
    expect(engine.input.left).toBe(false);
  });

  it('does not release a new charge with a stale key from before pause', () => {
    key('keydown', 'Space');
    engine.tick(FIXED_DT);
    useGameStore.getState().setPauseOpen(true);
    useGameStore.getState().setPauseOpen(false);
    engine.setInput({ fireHeld: true, fireJustPressed: true });
    engine.tick(FIXED_DT);
    key('keyup', 'Space');
    engine.tick(FIXED_DT);
    expect(engine.turnMachine.phase).toBe('CHARGING');
    expect(engine.projectiles).toHaveLength(0);
  });

  it('ignores browser shortcuts and modal requests without disabling the tactical key and signature', () => {
    const zoom = engine.camera.targetZoom;
    const signature = vi.spyOn(engine, 'useSignature').mockReturnValue(true);
    key('keydown', 'KeyF', { metaKey: true });
    key('keydown', 'KeyM', { ctrlKey: true });
    expect(signature).not.toHaveBeenCalled();
    expect(engine.camera.overview).toBe(false);
    useGameStore.getState().setPauseOpen(true);
    window.dispatchEvent(new CustomEvent('pokeworms:use-signature'));
    window.dispatchEvent(new CustomEvent('pokeworms:toggle-tactical'));
    canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: 100 }));
    expect(engine.camera.targetZoom).toBe(zoom);
    expect(signature).not.toHaveBeenCalled();
    expect(engine.camera.overview).toBe(false);
    useGameStore.getState().setPauseOpen(false);
    key('keydown', 'KeyM');
    key('keydown', 'KeyF');
    expect(signature).toHaveBeenCalledOnce();
    expect(engine.camera.overview).toBe(true);
    canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: -10 }));
    expect(engine.camera.overview).toBe(false);
  });

  it('allows one thumb on the controls while the other pans and keeps pinch on the map', () => {
    const pan = vi.spyOn(engine.camera, 'panByScreenDelta');
    const zoom = vi.spyOn(engine.camera, 'adjustZoom');
    touch('touchstart', [200], [50]);
    touch('touchmove', [240], [50]);
    expect(pan).toHaveBeenCalledWith(40, 0);
    expect(zoom).not.toHaveBeenCalled();
    touch('touchstart', [240, 460], [50]);
    touch('touchmove', [240, 510], [50]);
    expect(zoom).toHaveBeenCalledWith(0.2);
  });

  it('only confirms a tap started in targeting mode, without panning for finger jitter', () => {
    const fire = vi.spyOn(engine, 'handleMapClick').mockReturnValue(true);
    const pan = vi.spyOn(engine.camera, 'panByScreenDelta');
    touch('touchstart', [200]);
    engine.setTutorialLoadout(['thunder'], 'thunder');
    touch('touchend', [], [], [200]);
    touch('touchstart', [210]);
    touch('touchend', [], [], [300]);
    expect(fire).not.toHaveBeenCalled();
    touch('touchstart', [220]);
    touch('touchmove', [222]);
    touch('touchend', [], [], [222]);
    expect(fire).toHaveBeenCalledOnce();
    expect(pan).not.toHaveBeenCalled();
  });
});

it('emits one release per direction and clears fire ownership after blur', () => {
  const panel = document.createElement('div');
  const root = createRoot(panel);
  const input = vi.fn();
  const pointer = (button: Element, type: string, pointerId: number) =>
    button.dispatchEvent(Object.assign(new MouseEvent(type, { bubbles: true }), { pointerId }));
  try {
    act(() => root.render(<TouchControls girder={false} charging={false} chargeable retreat={false} onTouchInput={input} />));
    const left = panel.querySelector('[aria-label="Mover izquierda"]')!;
    const fire = panel.querySelector('[aria-label^="Fuego"]')!;
    pointer(left, 'pointerdown', 1);
    pointer(left, 'pointerup', 1);
    pointer(left, 'lostpointercapture', 1);
    expect(input.mock.calls).toEqual([[{ left: true }], [{ left: false }]]);
    pointer(fire, 'pointerdown', 2);
    window.dispatchEvent(new Event('blur'));
    input.mockClear();
    pointer(fire, 'pointerdown', 3);
    pointer(fire, 'pointerup', 2);
    pointer(fire, 'pointercancel', 3);
    expect(input.mock.calls).toEqual([[{ fireHeld: true, fireJustPressed: true }], [{ cancelCharge: true }]]);
  } finally {
    act(() => root.unmount());
  }
});
