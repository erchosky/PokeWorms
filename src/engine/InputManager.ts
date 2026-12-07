export type KeyAction =
  | 'moveLeft'
  | 'moveRight'
  | 'aimUp'
  | 'aimDown'
  | 'fire'
  | 'jumpForward'
  | 'jumpBack'
  | 'arsenal'
  | 'centerCamera'
  | 'repeatShot'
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
  arsenal: 'KeyB',
  centerCamera: 'KeyC',
  repeatShot: 'KeyR',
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
  arsenal: 'Abrir Arsenal',
  centerCamera: 'Centrar cámara',
  repeatShot: 'Repetir último tiro',
  photoMode: 'Modo Foto',
};

export function formatKeyCode(code: string): string {
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code === 'Space') return 'Espacio';
  if (code === 'Enter') return 'Enter';
  if (code === 'Backspace') return 'Retroceso';
  if (code === 'ArrowLeft') return '←';
  if (code === 'ArrowRight') return '→';
  if (code === 'ArrowUp') return '↑';
  if (code === 'ArrowDown') return '↓';
  if (code === 'Tab') return 'Tab';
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

export function matchesActionKey(
  code: string,
  action: KeyAction,
  bindings: KeyBindings,
): boolean {
  if (bindings[action] === code) return true;
  // Built-in intuitive secondary aliases that never conflict with browser navigation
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
}

/**
 * Stateful Gamepad API poller (standard controller layout):
 * - Left stick / D-pad: Walk & Aim
 * - A (0) or RT (7): Charge & Fire
 * - B (1): Jump Forward
 * - X (2): Backflip Jump
 * - Y (3): Toggle Arsenal
 * - RB (5): Repeat Last Shot
 * - LB (4): Center Camera
 */
export class GamepadPoller {
  private prevFire = false;
  private prevJump = false;
  private prevBackflip = false;
  private prevArsenal = false;
  private prevRepeat = false;
  private prevCenter = false;

  poll(): GamepadInputFrame | null {
    const nav = typeof navigator !== 'undefined'
      ? (navigator as unknown as { getGamepads?: () => ArrayLike<GamepadLike | null> })
      : null;
    if (!nav || typeof nav.getGamepads !== 'function') {
      return null;
    }
    const pads = nav.getGamepads();
    let pad: GamepadLike | null = null;
    for (let i = 0; i < pads.length; i++) {
      if (pads[i] && pads[i]!.connected) {
        pad = pads[i];
        break;
      }
    }
    if (!pad) return null;

    const axX = pad.axes[0] ?? 0;
    const axY = pad.axes[1] ?? 0;
    const dead = 0.28;
    const btn = (i: number) => Boolean(pad!.buttons[i]?.pressed || (pad!.buttons[i]?.value ?? 0) > 0.5);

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
    };

    this.prevFire = fireHeld;
    this.prevJump = jumpNow;
    this.prevBackflip = backNow;
    this.prevArsenal = arsenalNow;
    this.prevRepeat = repeatNow;
    this.prevCenter = centerNow;

    return frame;
  }
}
