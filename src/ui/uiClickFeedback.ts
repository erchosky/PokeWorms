import { soundEngine } from '../audio/SoundEngine';

/**
 * Instant click sound for every button in the game (menus, HUD, panels, modals), not only the
 * main menu: the sound is what makes a tap feel acknowledged at once, even while the screen it
 * opens is still rendering.
 *
 * - Mouse / pen: plays on pointerdown, before the click and before React does any work.
 * - Touch: plays on click (a pointerdown may be the start of a scroll, not a tap).
 * - Keyboard / gamepad (`el.click()`): plays on click.
 *
 * Skipped: disabled controls, hold-to-act `.game-btn` pads (they have gameplay sounds) and
 * controls marked `data-own-sound` because their handler plays a sound of its own.
 */
const CONTROL_SELECTOR =
  'button, [role="button"], [role="tab"], [role="menuitem"], [role="option"], a[href], summary';

function soundTarget(target: EventTarget | null): Element | null {
  if (!(target instanceof Element)) return null;
  const el = target.closest(CONTROL_SELECTOR);
  if (!el) return null;
  if (el.matches(':disabled, [aria-disabled="true"], .game-btn')) return null;
  if (el.closest('[data-own-sound]')) return null;
  return el;
}

export function installUiClickFeedback(): () => void {
  let lastEl: Element | null = null;
  let lastAt = 0;

  const onPointerDown = (e: PointerEvent) => {
    if (e.pointerType === 'touch' || e.button !== 0) return;
    const el = soundTarget(e.target);
    if (!el) return;
    soundEngine.playUiClick();
    lastEl = el;
    lastAt = performance.now();
  };

  const onClick = (e: MouseEvent) => {
    const el = soundTarget(e.target);
    if (!el) return;
    // Already sounded on this press's pointerdown
    if (el === lastEl && performance.now() - lastAt < 1500) {
      lastEl = null;
      return;
    }
    soundEngine.playUiClick();
  };

  window.addEventListener('pointerdown', onPointerDown, true);
  window.addEventListener('click', onClick, true);
  return () => {
    window.removeEventListener('pointerdown', onPointerDown, true);
    window.removeEventListener('click', onClick, true);
  };
}
