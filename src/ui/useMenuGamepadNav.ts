import { useEffect, useEffectEvent } from 'react';
import { soundEngine } from '../audio/SoundEngine';

/** Ignore pad input for this long after a menu opens (the button that opened it may still be held). */
const ARM_DELAY_MS = 350;
const MOVE_REPEAT_MS = 175;
const STICK_THRESHOLD = 0.6;

const FOCUSABLE_SELECTOR = [
  'button:not([disabled])',
  'a[href]',
  'select:not([disabled])',
  'input[type="range"]:not([disabled])',
  'input[type="checkbox"]:not([disabled])',
  '[role="button"]:not([aria-disabled="true"])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

interface PadLike {
  connected: boolean;
  axes: readonly number[];
  buttons: readonly ({ pressed?: boolean } | undefined)[];
}

/** Picks the pad the player is actually using (ignores an idle pad with a drifting stick). */
function pickActivePad(pads: ArrayLike<PadLike | null>): PadLike | null {
  let first: PadLike | null = null;
  for (let i = 0; i < pads.length; i++) {
    const p = pads[i];
    if (!p || !p.connected) continue;
    if (!first) first = p;
    if (p.buttons.some((b) => b?.pressed)) return p;
  }
  // No button pressed anywhere: prefer a pad whose stick is pushed decisively (not mild drift)
  for (let i = 0; i < pads.length; i++) {
    const p = pads[i];
    if (!p || !p.connected) continue;
    if (Math.abs(p.axes[0] ?? 0) > 0.85 || Math.abs(p.axes[1] ?? 0) > 0.85) return p;
  }
  return first;
}

function isVisible(el: HTMLElement): boolean {
  if (el.offsetParent === null && getComputedStyle(el).position !== 'fixed') return false;
  if (el.closest('[aria-hidden="true"], [inert]') || getComputedStyle(el).visibility === 'hidden') return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
}

/**
 * The navigation scope is the top-most open dialog (last `<dialog open>` / `role="dialog"` /
 * `aria-modal` / `data-gamepad-scope` in DOM order), so the D-pad can never reach HUD buttons behind a modal.
 */
function getScope(): ParentNode {
  const scopes = Array.from(
    document.querySelectorAll<HTMLElement>(
      'dialog[open], [role="dialog"], [aria-modal="true"], [data-gamepad-scope]',
    ),
  ).filter(isVisible);
  return scopes.length > 0 ? scopes[scopes.length - 1] : document;
}

function getFocusables(scope: ParentNode): HTMLElement[] {
  return Array.from(scope.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(isVisible);
}

/** Spatial navigation: nearest element whose center lies in the pressed direction. */
export function findNext(current: HTMLElement | null, items: HTMLElement[], dx: number, dy: number): HTMLElement | null {
  if (items.length === 0) return null;
  if (!current || !items.includes(current)) return items[0];
  const cr = current.getBoundingClientRect();
  const cx = cr.left + cr.width / 2;
  const cy = cr.top + cr.height / 2;
  let best: HTMLElement | null = null;
  let bestScore = Infinity;
  for (const el of items) {
    if (el === current) continue;
    const r = el.getBoundingClientRect();
    const ex = r.left + r.width / 2 - cx;
    const ey = r.top + r.height / 2 - cy;
    const along = ex * dx + ey * dy;
    if (along <= 2) continue;
    const across = Math.abs(ex * dy - ey * dx);
    const score = along + across * 2.2;
    if (score < bestScore) {
      bestScore = score;
      best = el;
    }
  }
  if (best) return best;
  // Nothing further that way: wrap around in reading order
  const idx = items.indexOf(current);
  const delta = dx + dy > 0 ? 1 : -1;
  return items[(idx + delta + items.length) % items.length];
}

/** Left/Right on a slider or <select> changes its value instead of moving focus. */
function adjustValue(el: HTMLElement, dir: -1 | 1): boolean {
  if (el instanceof HTMLInputElement && el.type === 'range') {
    if (dir > 0) el.stepUp();
    else el.stepDown();
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }
  if (el instanceof HTMLSelectElement) {
    const next = Math.max(0, Math.min(el.options.length - 1, el.selectedIndex + dir));
    if (next !== el.selectedIndex) {
      el.selectedIndex = next;
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }
    return true;
  }
  return false;
}

/**
 * Gamepad navigation for menus and modals: D-pad / left stick moves focus spatially inside the
 * front-most dialog, Left/Right adjust sliders and selects, A confirms and B closes the dialog
 * (or calls `onBack` when no dialog is open).
 * Buttons held while the menu opens are ignored until released.
 */
export function useMenuGamepadNav(enabled: boolean, onBack?: () => void): void {
  const goBack = useEffectEvent(() => onBack?.());
  const canGoBack = Boolean(onBack);
  useEffect(() => {
    if (!enabled || typeof window === 'undefined' || typeof navigator === 'undefined' || !navigator.getGamepads) {
      return;
    }

    let rafId = 0;
    let lastMoveAt = 0;
    const openedAt = performance.now();
    // Start "pressed" so a button already held when the menu opens must be released first
    let prevA = true;
    let prevB = true;

    const tick = (now: number) => {
      rafId = 0;
      let pad: PadLike | null;
      try {
        pad = pickActivePad(navigator.getGamepads());
      } catch {
        // Embedded browsers can deny the gamepad permission.
        return;
      }
      if (pad) {
        const btn = (i: number) => Boolean(pad.buttons[i]?.pressed);
        const axX = pad.axes[0] ?? 0;
        const axY = pad.axes[1] ?? 0;
        const up = btn(12) || axY < -STICK_THRESHOLD;
        const down = btn(13) || axY > STICK_THRESHOLD;
        const left = btn(14) || axX < -STICK_THRESHOLD;
        const right = btn(15) || axX > STICK_THRESHOLD;
        const btnA = btn(0);
        const btnB = btn(1);
        const armed = now - openedAt >= ARM_DELAY_MS;

        if (armed && (up || down || left || right) && now - lastMoveAt > MOVE_REPEAT_MS) {
          lastMoveAt = now;
          const active = document.activeElement as HTMLElement | null;
          const horizontal = (left || right) && !(up || down);
          const scope = getScope();
          if (!(horizontal && active && scope.contains(active) && adjustValue(active, right ? 1 : -1))) {
            const items = getFocusables(scope);
            const dx = left ? -1 : right ? 1 : 0;
            const dy = up ? -1 : down ? 1 : 0;
            const next = findNext(active && items.includes(active) ? active : null, items, dx, dy);
            if (next) {
              next.focus();
              next.scrollIntoView({ block: 'nearest', behavior: 'auto' });
              soundEngine.playUiHover();
            }
          }
        }

        if (armed && btnA && !prevA) {
          const active = document.activeElement as HTMLElement | null;
          const scope = getScope();
          if (active && active !== document.body && (scope === document || (scope as HTMLElement).contains(active))) {
            active.click(); // sounded by the global click listener (uiClickFeedback)
          }
        }
        if (armed && btnB && !prevB) {
          const scope = getScope();
          if (scope instanceof HTMLDialogElement) {
            // B closes the front-most native dialog (fires its onClose), like Escape would
            soundEngine.playUiClick();
            scope.close();
          } else if (canGoBack) {
            soundEngine.playUiClick();
            goBack();
          }
        }
        prevA = btnA;
        prevB = btnB;
        rafId = window.requestAnimationFrame(tick);
      } else {
        prevA = prevB = true;
      }
    };

    // The browser emits gamepadconnected on first interaction. A single initial
    // poll covers pads which were already connected before this menu opened.
    const wake = () => {
      if (!rafId) rafId = window.requestAnimationFrame(tick);
    };
    window.addEventListener('gamepadconnected', wake);
    wake();
    return () => {
      window.removeEventListener('gamepadconnected', wake);
      window.cancelAnimationFrame(rafId);
    };
  }, [enabled, canGoBack]);
}
