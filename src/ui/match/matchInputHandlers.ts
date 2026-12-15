import { getWeaponById, quickSlotOrder } from '../../data/weapons';
import { GameEngine } from '../../engine/GameEngine';
import { type GamepadInputFrame, isEditableEventTarget, matchesActionKey } from '../../engine/InputManager';
import { canSwitchWeapon } from '../../engine/TurnMachine';
import { InputState } from '../../engine/types';
import { getLoadedOnlineClient } from '../../net/onlineRuntime';
import type { CanvasRenderer } from '../../renderer/CanvasRenderer';
import { musicSequencer } from '../../audio/MusicSequencer';
import { soundEngine } from '../../audio/SoundEngine';
import { useGameStore } from '../../store/useGameStore';

// Keyboard, gamepad and touch emit physical press/release edges. Convert once,
// before local prediction and network transmission, so every device agrees.
export function matchInputPatch(
  engine: GameEngine,
  patch: Partial<InputState>,
  toggle: boolean,
  online: boolean,
): Partial<InputState> | null {
  if (toggle && (patch.fireJustPressed || patch.fireJustReleased)) {
    const weapon = engine.getActiveTeam()?.selectedWeapon;
    if (weapon && getWeaponById(weapon).chargeable) {
      if (patch.fireJustReleased) {
        const { fireHeld: _held, fireJustReleased: _release, ...others } = patch;
        return Object.keys(others).length ? others : null;
      }
      if (engine.turnMachine.phase === 'CHARGING' || engine.input.fireHeld) {
        patch = { ...patch, fireHeld: false, fireJustPressed: false, fireJustReleased: true };
      }
    }
  }
  if (online && patch.fireJustReleased && patch.firePower === undefined) {
    const worm = engine.getActiveWorm();
    if (worm?.isCharging && Number.isFinite(worm.chargeRatio)) {
      return { ...patch, firePower: Math.max(0.05, Math.min(1, worm.chargeRatio)) };
    }
  }
  return patch;
}

/**
 * Send edges, not a full controller snapshot on every animation frame. A held
 * stick is reapplied after a turn reset. Neutral axes leave keyboard input alone.
 */
export function gamepadInputPatch(
  frame: GamepadInputFrame,
  previous: GamepadInputFrame | null,
  input: InputState,
): Partial<InputState> | null {
  if (frame.disconnected && previous?.fireHeld && input.fireHeld) return { cancelCharge: true };
  let patch: Partial<InputState> | null = null;
  for (const key of DIRECTIONS) {
    if (frame[key] !== input[key] && (frame[key] || previous?.[key])) {
      (patch ??= {})[key] = frame[key];
    }
  }
  if (frame.fireJustPressed || (frame.fireJustReleased && previous?.fireHeld && input.fireHeld)) {
    patch ??= {};
    patch.fireHeld = frame.fireHeld;
    if (frame.fireJustPressed) patch.fireJustPressed = true;
    else patch.fireJustReleased = true;
  }
  if (frame.jumpForward) (patch ??= {}).jumpForward = true;
  if (frame.jumpBack) (patch ??= {}).jumpBack = true;
  return patch;
}

const DIRECTIONS = ['left', 'right', 'up', 'down'] as const;
const TARGET_CLICK_DRAG_THRESHOLD = 8;
const TAP_DRAG_THRESHOLD = 12;

/** Everything the match input handlers need from MatchView's match-session effect. */
export interface MatchInputDeps {
  engine: GameEngine;
  renderer: Pick<CanvasRenderer, 'hoverWorldX' | 'hoverWorldY'>;
  canvas: HTMLCanvasElement;
  isOnline: boolean;
  onlineClient: ReturnType<typeof getLoadedOnlineClient>;
  canControlNow: () => boolean;
  presenting?: () => boolean;
  sendOrSetInput: (patch: Partial<InputState>) => void;
  /** Latest canvas client rect (kept fresh by MatchView's resize handling). */
  getCanvasRect: () => DOMRect;
}

/**
 * Keyboard, mouse, wheel and touch controls for a running match (camera pan/zoom, aiming,
 * firing, targeting, shortcuts). Registers the listeners and returns a function removing them.
 */
export function attachMatchInputHandlers(deps: MatchInputDeps): () => void {
  const { engine, renderer, canvas, isOnline, onlineClient, canControlNow, sendOrSetInput, getCanvasRect } =
    deps;

  const { presenting = () => false } = deps;
  const cameraBlocked = (store = useGameStore.getState()) =>
    presenting() || store.pauseOpen || store.arsenalOpen || store.typeChartOpen;
  const blocked = (store = useGameStore.getState()) => cameraBlocked(store) || store.photoMode;
  const canEquip = () => canControlNow() && canSwitchWeapon(engine.turnMachine.phase);
  let audioUnlockedOnce = false;
  const ensureAudioUnlocked = () => {
    if (!audioUnlockedOnce) {
      audioUnlockedOnce = true;
      soundEngine.unlock();
      musicSequencer.notifyUserGesture();
    }
  };

  /** Signature move of the active worm (online: the server validates and applies it). */
  const triggerSignature = () => {
    if (!canControlNow() || engine.turnMachine.phase !== 'PLAYER_CONTROL') return;
    if (isOnline && onlineClient) onlineClient.sendUseSignature();
    else engine.useSignature(false);
  };
  /** Tactical view: the whole map with big icons (camera only, works on any turn). */
  const toggleTactical = () => {
    const on = engine.camera.toggleOverview();
    if (!on) engine.centerCameraOnActiveWorm();
  };
  const onSignatureRequest = () => { if (!blocked()) triggerSignature(); };
  const onTacticalRequest = () => { if (!blocked()) toggleTactical(); };

  // Match each release to the key we accepted. A key held through a modal must
  // never release a new shot, and two aliases can hold the same direction.
  type HeldKey = 'left' | 'right' | 'up' | 'down' | 'fire';
  const heldKeys = new Map<string, HeldKey>();
  const press = (e: KeyboardEvent, key: HeldKey) => {
    e.preventDefault();
    if (e.repeat || heldKeys.has(e.code)) return;
    heldKeys.set(e.code, key);
    sendOrSetInput(key === 'fire' ? { fireJustPressed: true, fireHeld: true } : { [key]: true });
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (presenting() || e.defaultPrevented || e.metaKey) return;
    if ((e.ctrlKey || e.altKey) && (e.code === 'KeyF' || e.code === 'KeyM')) return;
    if (isEditableEventTarget(e.target)) {
      if (e.key === 'Escape') {
        (e.target as HTMLElement).blur();
      }
      return;
    }

    ensureAudioUnlocked();
    const store = useGameStore.getState();
    const bindings = store.keyBindings;
    const modalOpen = store.pauseOpen || store.arsenalOpen || store.typeChartOpen;

    if (e.key === 'Escape') {
      // Let the topmost native dialog dismiss itself. Otherwise consume the key
      // before Chrome can dismiss the pause dialog opened by this same event.
      if (e.defaultPrevented || document.querySelector('dialog[open]')) return;
      e.preventDefault();
      if (e.repeat) return;
      if (store.photoMode) {
        store.setPhotoMode(false);
      } else if (store.arsenalOpen) {
        store.setArsenalOpen(false);
      } else if (store.typeChartOpen) {
        store.setTypeChartOpen(false);
      } else {
        store.setPauseOpen(!store.pauseOpen);
      }
      return;
    }

    if (matchesActionKey(e.code, 'photoMode', bindings) && !isOnline && !modalOpen) {
      e.preventDefault();
      if (!e.repeat) store.setPhotoMode(!store.photoMode);
      return;
    }

    if (store.photoMode) return;

    if (matchesActionKey(e.code, 'arsenal', bindings)) {
      if (store.pauseOpen || store.typeChartOpen) return;
      e.preventDefault();
      if (e.repeat) return;
      if (store.arsenalOpen) store.setArsenalOpen(false);
      else if (canEquip()) store.setArsenalOpen(true);
      return;
    }

    if (modalOpen) return;

    const code = e.code;
    const activeTeamNow = engine.getActiveTeam();
    if (activeTeamNow?.selectedWeapon === 'rock_girder') {
      if (code === 'BracketLeft' || code === 'Comma') {
        e.preventDefault();
        engine.rotateGirder(-Math.PI / 12);
        return;
      }
      if (code === 'BracketRight' || code === 'Period') {
        e.preventDefault();
        engine.rotateGirder(Math.PI / 12);
        return;
      }
    }

    if (matchesActionKey(code, 'moveLeft', bindings)) {
      press(e, 'left');
    } else if (matchesActionKey(code, 'moveRight', bindings)) {
      press(e, 'right');
    } else if (matchesActionKey(code, 'aimUp', bindings)) {
      press(e, 'up');
    } else if (matchesActionKey(code, 'aimDown', bindings)) {
      press(e, 'down');
    } else if (matchesActionKey(code, 'fire', bindings)) {
      press(e, 'fire');
    } else if (matchesActionKey(code, 'jumpForward', bindings)) {
      e.preventDefault();
      if (!e.repeat) sendOrSetInput({ jumpForward: true });
    } else if (matchesActionKey(code, 'jumpBack', bindings)) {
      e.preventDefault();
      if (!e.repeat) sendOrSetInput({ jumpBack: true });
    } else if (matchesActionKey(code, 'centerCamera', bindings)) {
      engine.centerCameraOnActiveWorm();
    } else if (matchesActionKey(code, 'repeatShot', bindings) && !isOnline) {
      if (!e.repeat) engine.repeatLastShot();
    } else if (code === 'KeyF' && !e.repeat) {
      e.preventDefault();
      triggerSignature();
    } else if (code === 'KeyM' && !e.repeat) {
      e.preventDefault();
      toggleTactical();
    } else if (code === 'KeyQ' && canEquip() && !e.repeat) {
      e.preventDefault();
      window.dispatchEvent(new CustomEvent('pokeworms:toggle-favorites'));
    } else if (/^Digit[1-9]$/.test(code)) {
      if (canEquip()) {
        const num = Number(code.slice(5));
        const selDef = activeTeamNow ? getWeaponById(activeTeamNow.selectedWeapon) : null;
        if (selDef?.configurableFuse && num <= 5) {
          if (isOnline && onlineClient) onlineClient.sendSetFuse(num);
          else engine.setGrenadeFuse(num, false);
        } else {
          // Keys 1-9 quick-select weapons (favorites first, then standard arsenal)
          const pickedId = quickSlotOrder(store.favoriteWeapons)[num - 1];
          if (pickedId) {
            if (isOnline && onlineClient) onlineClient.sendSelectWeapon(pickedId);
            else engine.selectWeapon(pickedId, false);
          }
        }
      }
    }
  };

  const onKeyUp = (e: KeyboardEvent) => {
    const key = heldKeys.get(e.code);
    if (!key) return;
    heldKeys.delete(e.code);
    if (blocked()) return;
    for (const other of heldKeys.values()) if (other === key) return;
    sendOrSetInput(key === 'fire' ? { fireHeld: false, fireJustReleased: true } : { [key]: false });
  };

  let isDragging = false;
  let lastMouseX = 0;
  let lastMouseY = 0;
  // Thunder / Teleport: the target is set on release of a click (like a tap), so a drag still pans
  let pendingTargetClick = false;
  let mouseDownX = 0;
  let mouseDownY = 0;

  // Touch devices fire "compatibility" mouse events after a tap: ignore them so a tap
  // never triggers the target click twice (teleport / thunder) or starts a ghost drag.
  let lastTouchAt = -Infinity;
  const isSyntheticMouse = () => performance.now() - lastTouchAt < 800;

  const onMouseDown = (e: MouseEvent) => {
    if (isSyntheticMouse()) return;
    ensureAudioUnlocked();

    if (cameraBlocked()) return;

    const worldPt = engine.camera.screenToWorld(
      e.clientX - getCanvasRect().left,
      e.clientY - getCanvasRect().top,
    );

    // Middle click or Alt+Click drops a tactical teammate ping in Online matches!
    if (isOnline && onlineClient && (e.button === 1 || (e.button === 0 && e.altKey))) {
      e.preventDefault();
      onlineClient.sendMapPing(worldPt.x, worldPt.y);
      return;
    }

    if (e.button !== 0) return;

    pendingTargetClick = isTargetClickTurn();
    mouseDownX = e.clientX;
    mouseDownY = e.clientY;
    isDragging = true;
    lastMouseX = e.clientX;
    lastMouseY = e.clientY;
  };

  function isTargetClickTurn(): boolean {
    const { pauseOpen, arsenalOpen, typeChartOpen, photoMode } = useGameStore.getState();
    if (pauseOpen || arsenalOpen || typeChartOpen || photoMode) return false;
    const activeTeam = engine.getActiveTeam();
    return Boolean(
      activeTeam &&
        canControlNow() &&
        engine.turnMachine.phase === 'PLAYER_CONTROL' &&
        getWeaponById(activeTeam.selectedWeapon).requiresTargetClick,
    );
  }

  const onMouseMove = (e: MouseEvent) => {
    if (isSyntheticMouse() || e.target !== canvas && !isDragging) return;
    const worldPt = engine.camera.screenToWorld(
      e.clientX - getCanvasRect().left,
      e.clientY - getCanvasRect().top,
    );
    renderer.hoverWorldX = worldPt.x;
    renderer.hoverWorldY = worldPt.y;
    if (engine.usingKeyboardTarget && !isDragging) {
      engine.usingKeyboardTarget = false;
    }

    if (pendingTargetClick) {
      if (Math.hypot(e.clientX - mouseDownX, e.clientY - mouseDownY) <= TARGET_CLICK_DRAG_THRESHOLD) return;
      pendingTargetClick = false;
    }
    if (isDragging) {
      const dx = e.clientX - lastMouseX;
      const dy = e.clientY - lastMouseY;
      engine.camera.panByScreenDelta(dx, dy);
      lastMouseX = e.clientX;
      lastMouseY = e.clientY;
    } else if (e.shiftKey && !blocked() && canControlNow()) {
      engine.aimTowardWorldPoint(worldPt.x, worldPt.y);
      if (isOnline && onlineClient) onlineClient.sendAim(worldPt.x, worldPt.y);
    }
  };

  const onMouseUp = (e: MouseEvent) => {
    isDragging = false;
    if (!pendingTargetClick) return;
    pendingTargetClick = false;
    if (
      e.button !== 0 ||
      e.target !== canvas ||
      isSyntheticMouse() ||
      Math.hypot(e.clientX - mouseDownX, e.clientY - mouseDownY) > TARGET_CLICK_DRAG_THRESHOLD ||
      !isTargetClickTurn()
    ) return;
    const worldPt = engine.camera.screenToWorld(
      e.clientX - getCanvasRect().left,
      e.clientY - getCanvasRect().top,
    );
    engine.usingKeyboardTarget = false;
    if (isOnline && onlineClient) onlineClient.sendMapClick(worldPt.x, worldPt.y, engine.girderAngle);
    else engine.handleMapClick(worldPt.x, worldPt.y, false);
  };

  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    if (!cameraBlocked() && e.deltaY !== 0) engine.camera.adjustZoom(e.deltaY < 0 ? 0.1 : -0.1);
  };

  const onContextMenu = (e: MouseEvent) => {
    e.preventDefault();
    const store = useGameStore.getState();
    if (blocked(store)) return;
    if (canEquip()) {
      store.setArsenalOpen(!store.arsenalOpen);
    }
  };

  // Touch camera pan (1 finger), tap targeting (Thunder/Teleport), & pinch-zoom (2 fingers)
  let touchPanning = false;
  let pendingTargetTap = false;
  let lastTouchX = 0;
  let lastTouchY = 0;
  let lastPinchDist = 0;

  const onTouchStart = (e: TouchEvent) => {
    lastTouchAt = performance.now();
    ensureAudioUnlocked();
    if (cameraBlocked()) return;
    // A thumb on a HUD control must not count as a second finger on the map.
    touchPanning = e.targetTouches.length === 1;
    pendingTargetTap = touchPanning && isTargetClickTurn();
    if (touchPanning) {
      lastTouchX = e.targetTouches[0].clientX;
      lastTouchY = e.targetTouches[0].clientY;
    } else if (e.targetTouches.length === 2) {
      lastPinchDist = Math.hypot(
        e.targetTouches[0].clientX - e.targetTouches[1].clientX,
        e.targetTouches[0].clientY - e.targetTouches[1].clientY,
      );
    }
  };

  const onTouchMove = (e: TouchEvent) => {
    if (cameraBlocked()) return;
    if (e.targetTouches.length === 1 && touchPanning) {
      const tx = e.targetTouches[0].clientX;
      const ty = e.targetTouches[0].clientY;
      const dx = tx - lastTouchX;
      const dy = ty - lastTouchY;
      e.preventDefault();
      if (pendingTargetTap && Math.hypot(dx, dy) < TAP_DRAG_THRESHOLD) return;
      pendingTargetTap = false;
      engine.camera.panByScreenDelta(dx, dy);
      lastTouchX = tx;
      lastTouchY = ty;
    } else if (e.targetTouches.length === 2) {
      const dist = Math.hypot(
        e.targetTouches[0].clientX - e.targetTouches[1].clientX,
        e.targetTouches[0].clientY - e.targetTouches[1].clientY,
      );
      if (lastPinchDist > 0) {
        const delta = (dist - lastPinchDist) * 0.004;
        engine.camera.adjustZoom(delta);
      }
      lastPinchDist = dist;
      e.preventDefault();
    }
  };

  const onTouchCancel = () => {
    lastTouchAt = performance.now();
    pendingTargetTap = touchPanning = false;
    lastPinchDist = 0;
  };

  const onTouchEnd = (e: TouchEvent) => {
    lastTouchAt = performance.now();
    if (pendingTargetTap && e.targetTouches.length === 0 && e.changedTouches.length === 1) {
      const t = e.changedTouches[0];
      if (Math.hypot(t.clientX - lastTouchX, t.clientY - lastTouchY) < TAP_DRAG_THRESHOLD && isTargetClickTurn()) {
        const worldPt = engine.camera.screenToWorld(
          t.clientX - getCanvasRect().left,
          t.clientY - getCanvasRect().top,
        );
        engine.usingKeyboardTarget = false;
        if (isOnline && onlineClient) onlineClient.sendMapClick(worldPt.x, worldPt.y, engine.girderAngle);
        else engine.handleMapClick(worldPt.x, worldPt.y, false);
      }
    }
    pendingTargetTap = false;
    if (e.targetTouches.length === 0) {
      touchPanning = false;
      lastPinchDist = 0;
    } else if (e.targetTouches.length === 1) {
      // Pinch ended with one finger still down: keep panning from it without jumping
      touchPanning = true;
      lastTouchX = e.targetTouches[0].clientX;
      lastTouchY = e.targetTouches[0].clientY;
      lastPinchDist = 0;
    }
  };

  const onDblClick = () => {
    if (!cameraBlocked()) engine.centerCameraOnActiveWorm();
  };

  // The online clock and the local arsenal keep running. Stop held actions at
  // the transition itself, before the next simulation tick or a delayed keyup.
  const cancelGesture = () => {
    heldKeys.clear();
    isDragging = pendingTargetClick = pendingTargetTap = touchPanning = false;
    lastPinchDist = 0;
    renderer.hoverWorldX = renderer.hoverWorldY = null;
  };
  const onVisibilityChange = () => { if (document.hidden) cancelGesture(); };
  // Opening the online chat can redirect keyup to an input element.
  const onFocusIn = (e: FocusEvent) => {
    if (isEditableEventTarget(e.target) && !blocked() && canControlNow()) {
      cancelGesture();
      sendOrSetInput({ cancelCharge: true });
    }
  };
  const unsubscribe = useGameStore.subscribe((next, prev) => {
    if (blocked(next) === blocked(prev)) return;
    cancelGesture();
    if (blocked(next) && canControlNow()) sendOrSetInput({ cancelCharge: true });
  });

  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('focusin', onFocusIn);
  window.addEventListener('blur', cancelGesture);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('pokeworms:use-signature', onSignatureRequest);
  window.addEventListener('pokeworms:toggle-tactical', onTacticalRequest);
  canvas.addEventListener('mousedown', onMouseDown);
  canvas.addEventListener('dblclick', onDblClick);
  window.addEventListener('mousemove', onMouseMove);
  window.addEventListener('mouseup', onMouseUp);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  canvas.addEventListener('contextmenu', onContextMenu);
  canvas.addEventListener('touchstart', onTouchStart, { passive: true });
  canvas.addEventListener('touchmove', onTouchMove, { passive: false });
  canvas.addEventListener('touchend', onTouchEnd, { passive: true });
  canvas.addEventListener('touchcancel', onTouchCancel, { passive: true });

  return () => {
    unsubscribe();
    document.removeEventListener('visibilitychange', onVisibilityChange);
    window.removeEventListener('focusin', onFocusIn);
    window.removeEventListener('blur', cancelGesture);
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('pokeworms:use-signature', onSignatureRequest);
    window.removeEventListener('pokeworms:toggle-tactical', onTacticalRequest);
    canvas.removeEventListener('mousedown', onMouseDown);
    canvas.removeEventListener('dblclick', onDblClick);
    window.removeEventListener('mousemove', onMouseMove);
    window.removeEventListener('mouseup', onMouseUp);
    canvas.removeEventListener('wheel', onWheel);
    canvas.removeEventListener('contextmenu', onContextMenu);
    canvas.removeEventListener('touchstart', onTouchStart);
    canvas.removeEventListener('touchmove', onTouchMove);
    canvas.removeEventListener('touchend', onTouchEnd);
    canvas.removeEventListener('touchcancel', onTouchCancel);
  };
}
