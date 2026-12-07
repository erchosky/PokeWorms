import { useEffect } from 'react';
import { soundEngine } from '../audio/SoundEngine';

/**
 * Enables Gamepad D-pad / Left-Stick + A (confirm) + B (back) navigation
 * across buttons inside the active menu or modal container.
 */
export function useMenuGamepadNav(
  enabled: boolean,
  onBack?: () => void,
): void {
  useEffect(() => {
    if (!enabled || typeof window === 'undefined' || !navigator.getGamepads) return;

    let rafId = 0;
    let lastMoveAt = 0;
    let prevA = false;
    let prevB = false;

    const getFocusableButtons = (): HTMLButtonElement[] => {
      const all = Array.from(
        document.querySelectorAll<HTMLButtonElement>(
          'button:not([disabled]):not([aria-hidden="true"])',
        ),
      );
      return all.filter((el) => el.offsetParent !== null);
    };

    const tick = (now: number) => {
      const pads = navigator.getGamepads();
      const pad = pads.find((p) => p && p.connected);
      if (pad) {
        const axX = pad.axes[0] ?? 0;
        const axY = pad.axes[1] ?? 0;
        const dUp = pad.buttons[12]?.pressed || axY < -0.6;
        const dDown = pad.buttons[13]?.pressed || axY > 0.6;
        const dLeft = pad.buttons[14]?.pressed || axX < -0.6;
        const dRight = pad.buttons[15]?.pressed || axX > 0.6;

        if ((dUp || dDown || dLeft || dRight) && now - lastMoveAt > 175) {
          const buttons = getFocusableButtons();
          if (buttons.length > 0) {
            const active = document.activeElement as HTMLButtonElement | null;
            const curIdx = active ? buttons.indexOf(active) : -1;
            const delta = dDown || dRight ? 1 : -1;
            const nextIdx =
              curIdx < 0
                ? 0
                : (curIdx + delta + buttons.length) % buttons.length;
            buttons[nextIdx].focus();
            buttons[nextIdx].scrollIntoView({ block: 'nearest', behavior: 'smooth' });
            soundEngine.playUiHover();
            lastMoveAt = now;
          }
        }

        const btnA = Boolean(pad.buttons[0]?.pressed);
        const btnB = Boolean(pad.buttons[1]?.pressed);
        if (btnA && !prevA) {
          const active = document.activeElement as HTMLElement | null;
          if (active && typeof active.click === 'function') {
            soundEngine.playUiClick();
            active.click();
          }
        }
        if (btnB && !prevB && onBack) {
          soundEngine.playUiClick();
          onBack();
        }
        prevA = btnA;
        prevB = btnB;
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [enabled, onBack]);
}
