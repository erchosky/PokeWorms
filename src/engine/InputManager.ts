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

/** Browser-reserved keys that cannot be assigned via rebinding (except Tab for its default toggleArsenal). */
const FORBIDDEN_REBIND_CODES = new Set([
  'Escape',
  'Tab',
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

/**
 * Validates and deduplicates a KeyBindings object (fills missing entries from defaults).
 */
export function sanitizeKeyBindings(raw: unknown): KeyBindings {
  const out: KeyBindings = { ...DEFAULT_KEY_BINDINGS };
  if (!raw || typeof raw !== 'object') return out;
  const obj = raw as Record<string, unknown>;
  const used = new Set<string>();
  for (const action of Object.keys(DEFAULT_KEY_BINDINGS) as KeyAction[]) {
    const val = obj[action];
    if (
      typeof val === 'string' &&
      val.length > 0 &&
      val.length <= 24 &&
      (!FORBIDDEN_REBIND_CODES.has(val) || (action === 'arsenal' && val === 'Tab')) &&
      !used.has(val)
    ) {
      out[action] = val;
      used.add(val);
    } else {
      used.add(out[action]);
    }
  }
  return out;
}

export function formatKeyCode(code: string): string {
  if (!code) return '—';
  if (code === 'Space') return 'Espacio';
  if (code === 'Enter') return 'Enter';
  if (code === 'Tab') return 'Tab';
  if (code === 'Backspace') return 'Retroceso';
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
  axes: readonly number[];
  buttons: readonly (GamepadButtonLike | undefined)[];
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
 * Secondary aliases (Arrows, KeyQ, Backspace) are only active if no other action has explicitly bound that code.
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
  if (action === 'jumpForward' && code === 'KeyQ') return true;
  if (action === 'jumpBack' && code === 'Backspace') return true;
  return false;
}

export interface GamepadInputFrame {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  fireHeld: boolean;
  fireJustPressed: boolean;
  fireJustReleased: boolean;
  jumpForward: boolean;
  jumpBack: boolean;
  toggleArsenal: boolean;
  repeatShot: boolean;
  centerCamera: boolean;
  pausePressed: boolean;
}

/**
 * Stateful Gamepad API poller (supports any connected pad, configurable deadzone, and Start=Pause).
 */
export class GamepadPoller {
  private prevFire = false;
  private prevJump = false;
  private prevBackflip = false;
  private prevArsenal = false;
  private prevRepeat = false;
  private prevCenter = false;
  private prevPause = false;
  private wasConnected = false;

  reset(): void {
    this.prevFire = false;
    this.prevJump = false;
    this.prevBackflip = false;
    this.prevArsenal = false;
    this.prevRepeat = false;
    this.prevCenter = false;
    this.prevPause = false;
  }

  poll(deadzone: number = 0.28): GamepadInputFrame | null {
    const nav =
      typeof navigator !== 'undefined'
        ? (navigator as unknown as { getGamepads?: () => ArrayLike<GamepadLike | null> })
        : null;
    if (!nav || typeof nav.getGamepads !== 'function') {
      return null;
    }
    const pads = nav.getGamepads();
    // Pick the first connected pad with active input, or fall back to the first connected pad
    let pad: GamepadLike | null = null;
    for (let i = 0; i < pads.length; i++) {
      const candidate = pads[i];
      if (!candidate || !candidate.connected) continue;
      if (!pad) pad = candidate;
      const active =
        Math.abs(candidate.axes[0] ?? 0) > deadzone ||
        Math.abs(candidate.axes[1] ?? 0) > deadzone ||
        candidate.buttons.some((b) => b?.pressed);
      if (active) {
        pad = candidate;
        break;
      }
    }

    if (!pad) {
      if (this.wasConnected) {
        this.wasConnected = false;
        const hadFire = this.prevFire;
        this.reset();
        // Emit one clean release frame when a controller disconnects mid-walk or mid-charge!
        return {
          left: false,
          right: false,
          up: false,
          down: false,
          fireHeld: false,
          fireJustPressed: false,
          fireJustReleased: hadFire,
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
    this.wasConnected = true;

    const axX = pad.axes[0] ?? 0;
    const axY = pad.axes[1] ?? 0;
    const dead = Math.max(0.08, Math.min(0.65, deadzone));
    const btn = (i: number) =>
      Boolean(pad!.buttons[i]?.pressed || (pad!.buttons[i]?.value ?? 0) > 0.5);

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

    const frame: GamepadInputFrame = {
      left,
      right,
      up,
      down,
      fireHeld,
      fireJustPressed: fireHeld && !this.prevFire,
      fireJustReleased: !fireHeld && this.prevFire,
      jumpForward: jumpNow && !this.prevJump,
      jumpBack: backNow && !this.prevBackflip,
      toggleArsenal: arsenalNow && !this.prevArsenal,
      repeatShot: repeatNow && !this.prevRepeat,
      centerCamera: centerNow && !this.prevCenter,
      pausePressed: pauseNow && !this.prevPause,
    };

    this.prevFire = fireHeld;
    this.prevJump = jumpNow;
    this.prevBackflip = backNow;
    this.prevArsenal = arsenalNow;
    this.prevRepeat = repeatNow;
    this.prevCenter = centerNow;
    this.prevPause = pauseNow;
    return frame;
  }
}
