export type KeyAction =
  | 'moveLeft'
  | 'moveRight'
  | 'aimUp'
  | 'aimDown'
  | 'fire'
  | 'jumpForward'
  | 'jumpBack'
  | 'arsenal'
  | 'repeatShot'
  | 'centerCamera'
  | 'photoMode';

export type KeyBindings = Record<KeyAction, string>;

export const DEFAULT_KEY_BINDINGS: KeyBindings = {
  moveLeft: 'KeyA',
  moveRight: 'KeyD',
  aimUp: 'KeyW',
  aimDown: 'KeyS',
  fire: 'Space',
  jumpForward: 'Enter',
  jumpBack: 'KeyE',
  arsenal: 'Tab',
  repeatShot: 'KeyR',
  centerCamera: 'KeyC',
  photoMode: 'KeyP',
};

export const KEY_ACTION_LABELS: Record<KeyAction, string> = {
  moveLeft: 'Mover izquierda',
  moveRight: 'Mover derecha',
  aimUp: 'Apuntar arriba',
  aimDown: 'Apuntar abajo',
  fire: 'Cargar / Disparar',
  jumpForward: 'Salto adelante',
  jumpBack: 'Salto mortal atrás',
  arsenal: 'Abrir / cerrar Arsenal',
  repeatShot: 'Repetir último ángulo',
  centerCamera: 'Centrar cámara',
  photoMode: 'Modo Foto',
};

/** Browser-reserved and fixed game keys that cannot be assigned via rebinding (except Tab for its default arsenal). */
const FORBIDDEN_REBIND_CODES = new Set([
  'Escape',
  'Tab',
  'Backspace',
  'KeyQ',
  // Fixed: F = signature move, M = tactical view
  'KeyF',
  'KeyM',
  'Digit1',
  'Digit2',
  'Digit3',
  'Digit4',
  'Digit5',
  'Digit6',
  'Digit7',
  'Digit8',
  'Digit9',
  'BracketLeft',
  'BracketRight',
  'Comma',
  'Period',
  'F1',
  'F2',
  'F3',
  'F4',
  'F5',
  'F6',
  'F7',
  'F8',
  'F9',
  'F10',
  'F11',
  'F12',
  'MetaLeft',
  'MetaRight',
  'ContextMenu',
  'PrintScreen',
]);

export function isForbiddenKeyCode(code: string): boolean {
  return FORBIDDEN_REBIND_CODES.has(code);
}

const actions = Object.keys(DEFAULT_KEY_BINDINGS) as KeyAction[];

export function canBindKey(action: KeyAction, code: unknown): code is string {
  return typeof code === 'string' && /^[A-Za-z0-9]{1,24}$/.test(code) &&
    (!isForbiddenKeyCode(code) || (action === 'arsenal' && code === 'Tab'));
}

/** Keep valid custom choices first, then restore free defaults and repair conflicts. */
export function sanitizeKeyBindings(raw: unknown): KeyBindings {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_KEY_BINDINGS };
  const out: Partial<KeyBindings> = {};
  const used = new Set<string>();
  function assign(action: KeyAction, code: unknown) {
    if (out[action] || !canBindKey(action, code) || used.has(code)) return;
    out[action] = code;
    used.add(code);
  }

  for (const action of actions) assign(action, (raw as Partial<KeyBindings>)[action]);
  for (const action of actions) assign(action, DEFAULT_KEY_BINDINGS[action]);
  // Tab cannot move to another action when the arsenal claims its shortcut.
  const candidates = [...Object.values(DEFAULT_KEY_BINDINGS), 'KeyB'];
  for (const action of actions) {
    if (out[action]) continue;
    assign(action, candidates.find(code => !used.has(code) && canBindKey(action, code)));
  }
  return out as KeyBindings;
}

export function rebindKey(bindings: KeyBindings, action: KeyAction, code: string): KeyBindings {
  if (!canBindKey(action, code) || bindings[action] === code) return bindings;
  const next = { ...bindings, [action]: code };
  const previousOwner = actions.find(key => bindings[key] === code);
  if (previousOwner) next[previousOwner] = bindings[action];
  return sanitizeKeyBindings(next);
}

export function formatKeyCode(code: string): string {
  if (!code) return '—';
  if (code === 'Space') return 'Espacio';
  if (code === 'Enter') return 'Enter';
  if (code === 'Tab') return 'Tab';
  if (code === 'Backspace') return 'Retroceso';
  if (code === 'BracketLeft') return '[';
  if (code === 'BracketRight') return ']';
  if (code === 'Comma') return ',';
  if (code === 'Period') return '.';
  if (code === 'Minus') return '-';
  if (code === 'Equal') return '=';
  if (code === 'Slash') return '/';
  if (code === 'Backslash') return '\\';
  if (code === 'Semicolon') return ';';
  if (code === 'Quote') return "'";
  if (code === 'ShiftLeft' || code === 'ShiftRight') return 'Shift';
  if (code === 'ControlLeft' || code === 'ControlRight') return 'Ctrl';
  if (code === 'AltLeft' || code === 'AltRight') return 'Alt';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code === 'ArrowLeft') return '←';
  if (code === 'ArrowRight') return '→';
  if (code === 'ArrowUp') return '↑';
  if (code === 'ArrowDown') return '↓';
  return code;
}

interface EditableTargetLike {
  tagName?: unknown;
  isContentEditable?: unknown;
}

interface GamepadButtonLike {
  pressed?: boolean;
  value?: number;
}

interface GamepadLike {
  connected: boolean;
  mapping?: string;
  axes: readonly number[];
  buttons: readonly (GamepadButtonLike | undefined)[];
}

type Gamepads = readonly (GamepadLike | null)[];
const NO_GAMEPADS: Gamepads = [];

/** Embedded browsers may expose the API but deny access to controllers. */
export function readGamepads(): Gamepads {
  if (typeof navigator === 'undefined') return NO_GAMEPADS;
  try {
    const nav = navigator as unknown as { getGamepads?: () => Gamepads };
    return nav.getGamepads?.() ?? NO_GAMEPADS;
  } catch {
    return NO_GAMEPADS;
  }
}

/**
 * Returns true if keyboard focus is inside an editable form field (INPUT, TEXTAREA, SELECT, or contentEditable).
 */
export function isEditableEventTarget(target: unknown): boolean {
  if (!target || typeof (target as EditableTargetLike).tagName !== 'string') return false;
  const el = target as EditableTargetLike;
  const tag = (el.tagName as string).toUpperCase();
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (el.isContentEditable === true) return true;
  return false;
}

/**
 * Checks whether a physical key code triggers an action.
 * Secondary aliases (Arrows, Backspace) are only active if no other action has explicitly bound that code.
 */
export function matchesActionKey(
  code: string,
  action: KeyAction,
  bindings: KeyBindings,
): boolean {
  if (bindings[action] === code) return true;
  // Never fire a fallback alias if the user explicitly bound this key to another action!
  for (const k of Object.keys(bindings) as KeyAction[]) {
    if (bindings[k] === code) return false;
  }
  if (action === 'moveLeft' && code === 'ArrowLeft') return true;
  if (action === 'moveRight' && code === 'ArrowRight') return true;
  if (action === 'aimUp' && code === 'ArrowUp') return true;
  if (action === 'aimDown' && code === 'ArrowDown') return true;
  if (action === 'jumpBack' && code === 'Backspace') return true;
  return false;
}

export interface GamepadInputFrame {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  navLeft: boolean;
  navRight: boolean;
  navUp: boolean;
  navDown: boolean;
  confirmPressed: boolean;
  cancelPressed: boolean;
  disconnected?: boolean;
  fireHeld: boolean;
  fireJustPressed: boolean;
  fireJustReleased: boolean;
  jumpForward: boolean;
  jumpBack: boolean;
  toggleArsenal: boolean;
  repeatShot: boolean;
  centerCamera: boolean;
  pausePressed: boolean;
  /** LT (button 6): signature move. */
  signature?: boolean;
  /** Back/Select (button 8): tactical view. */
  tacticalView?: boolean;
}

/**
 * Stateful Gamepad API poller:
 * - Prioritizes pads with active button presses over stick drift on another controller.
 * - Prefers `mapping === 'standard'` controllers.
 * - Preserves modal-toggle button state across `reset()` so Start/Y never double-fire on the next frame!
 */
export class GamepadPoller {
  private prevFire = false;
  private prevJump = false;
  private prevBackflip = false;
  private prevArsenal = false;
  private prevRepeat = false;
  private prevCenter = false;
  private prevPause = false;
  private prevSignature = false;
  private prevTactical = false;
  private prevLeft = false;
  private prevRight = false;
  private prevUp = false;
  private prevDown = false;
  private wasConnected = false;
  private activePadIndex: number = -1;

  reset(clearToggleButtons: boolean = false): void {
    this.prevFire = false;
    this.prevJump = false;
    this.prevBackflip = false;
    this.prevRepeat = false;
    this.prevCenter = false;
    this.prevLeft = false;
    this.prevRight = false;
    this.prevUp = false;
    this.prevDown = false;
    if (clearToggleButtons) {
      this.prevArsenal = false;
      this.prevPause = false;
      this.prevSignature = false;
      this.prevTactical = false;
    }
  }

  poll(deadzone: number = 0.28): GamepadInputFrame | null {
    const pads = readGamepads();
    if (!pads.length && !this.wasConnected) return null;
    const dead = Math.max(0.08, Math.min(0.65, deadzone));
    const stickActivateThreshold = Math.min(0.85, Math.max(0.55, dead + 0.25));

    const isPadBtnActive = (p: GamepadLike): boolean =>
      p.buttons.some((b) => Boolean(b?.pressed || (b?.value ?? 0) > 0.5));
    const isPadStickDeliberate = (p: GamepadLike): boolean =>
      Math.abs(p.axes[0] ?? 0) > stickActivateThreshold ||
      Math.abs(p.axes[1] ?? 0) > stickActivateThreshold;

    const previousPad = pads[this.activePadIndex];
    // A second controller must not steal an active charge and synthesize a release.
    let chosenIdx = this.prevFire && previousPad?.connected ? this.activePadIndex : -1;
    // 1) A button press wins over stick drift, preferring standard mapping.
    if (chosenIdx === -1) {
      for (let i = 0; i < pads.length; i++) {
        const candidate = pads[i];
        if (!candidate?.connected || !isPadBtnActive(candidate)) continue;
        if (chosenIdx === -1 || (candidate.mapping === 'standard' && pads[chosenIdx]?.mapping !== 'standard')) {
          chosenIdx = i;
        }
      }
    }

    // 2) Otherwise keep previously active connected pad if it still exists
    if (chosenIdx === -1 && previousPad?.connected) chosenIdx = this.activePadIndex;

    // 3) Otherwise pick a pad with deliberate stick push (> 0.55), preferring standard mapping
    if (chosenIdx === -1) {
      for (let i = 0; i < pads.length; i++) {
        const candidate = pads[i];
        if (!candidate || !candidate.connected) continue;
        if (isPadStickDeliberate(candidate)) {
          if (chosenIdx === -1 || (candidate.mapping === 'standard' && pads[chosenIdx]?.mapping !== 'standard')) {
            chosenIdx = i;
          }
        }
      }
    }

    // 4) Fallback: first connected pad (preferring mapping === 'standard')
    if (chosenIdx === -1) {
      for (let i = 0; i < pads.length; i++) {
        const candidate = pads[i];
        if (!candidate || !candidate.connected) continue;
        if (chosenIdx === -1 || (candidate.mapping === 'standard' && pads[chosenIdx]?.mapping !== 'standard')) {
          chosenIdx = i;
        }
      }
    }

    const pad = chosenIdx >= 0 ? pads[chosenIdx] ?? null : null;
    if (!pad) {
      this.activePadIndex = -1;
      if (this.wasConnected) {
        this.wasConnected = false;
        this.reset(true);
        // Losing a controller must never count as a deliberate release.
        return {
          left: false,
          right: false,
          up: false,
          down: false,
          navLeft: false,
          navRight: false,
          navUp: false,
          navDown: false,
          confirmPressed: false,
          cancelPressed: false,
          fireHeld: false,
          fireJustPressed: false,
          fireJustReleased: false,
          disconnected: true,
          jumpForward: false,
          jumpBack: false,
          toggleArsenal: false,
          repeatShot: false,
          centerCamera: false,
          pausePressed: false,
        };
      }
      return null;
    }
    // Losing the active pad is a disconnect even if an idle spare is plugged in.
    const disconnected = this.wasConnected && !previousPad?.connected;
    if (disconnected) this.reset(true);
    this.activePadIndex = chosenIdx;
    this.wasConnected = true;

    const axX = pad.axes[0] ?? 0;
    const axY = pad.axes[1] ?? 0;
    const btn = (i: number) =>
      Boolean(pad.buttons[i]?.pressed || (pad.buttons[i]?.value ?? 0) > 0.5);

    const left = axX < -dead || btn(14);
    const right = axX > dead || btn(15);
    const up = axY < -dead || btn(12);
    const down = axY > dead || btn(13);
    const fireHeld = btn(0) || btn(7);
    const jumpNow = btn(1);
    const backNow = btn(2);
    const arsenalNow = btn(3);
    const repeatNow = btn(5);
    const centerNow = btn(4);
    const pauseNow = btn(9);
    const signatureNow = btn(6);
    const tacticalNow = btn(8);

    const frame: GamepadInputFrame = {
      disconnected,
      left,
      right,
      up,
      down,
      navLeft: left && !this.prevLeft,
      navRight: right && !this.prevRight,
      navUp: up && !this.prevUp,
      navDown: down && !this.prevDown,
      confirmPressed: fireHeld && !this.prevFire,
      cancelPressed: jumpNow && !this.prevJump,
      fireHeld,
      fireJustPressed: fireHeld && !this.prevFire,
      fireJustReleased: !fireHeld && this.prevFire,
      jumpForward: jumpNow && !this.prevJump,
      jumpBack: backNow && !this.prevBackflip,
      toggleArsenal: arsenalNow && !this.prevArsenal,
      repeatShot: repeatNow && !this.prevRepeat,
      centerCamera: centerNow && !this.prevCenter,
      pausePressed: pauseNow && !this.prevPause,
      signature: signatureNow && !this.prevSignature,
      tacticalView: tacticalNow && !this.prevTactical,
    };
    this.prevSignature = signatureNow;
    this.prevTactical = tacticalNow;

    this.prevFire = fireHeld;
    this.prevJump = jumpNow;
    this.prevBackflip = backNow;
    this.prevArsenal = arsenalNow;
    this.prevRepeat = repeatNow;
    this.prevCenter = centerNow;
    this.prevPause = pauseNow;
    this.prevLeft = left;
    this.prevRight = right;
    this.prevUp = up;
    this.prevDown = down;
    return frame;
  }
}
