import { useState, useEffect } from 'react';

/**
 * Which input the player is using, with the same rule the HUD uses to show the touch controls:
 * coarse pointer, narrow window, or touch with no mouse/trackpad at all.
 */
export const TOUCH_UI_QUERIES = [
  '(pointer: coarse)',
  '(max-width: 1023px)',
  '(any-pointer: coarse) and (not (any-pointer: fine))',
] as const;

export function isTouchUi(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return TOUCH_UI_QUERIES.some((q) => window.matchMedia(q).matches);
}

export function isGamepadConnected(): boolean {
  if (typeof navigator === 'undefined' || !navigator.getGamepads) return false;
  return navigator.getGamepads().some((p) => Boolean(p && p.connected));
}

/** Same rule the HUD uses to show the on-screen touch controls. */
export function useTouchHints(): boolean {
  const [touch, setTouch] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const queries = TOUCH_UI_QUERIES.map((q) => window.matchMedia(q));
    const update = () => setTouch(queries.some((q) => q.matches));
    update();
    for (const q of queries) {
      if (q.addEventListener) q.addEventListener('change', update);
      else q.addListener(update);
    }
    return () => {
      for (const q of queries) {
        if (q.removeEventListener) q.removeEventListener('change', update);
        else q.removeListener(update);
      }
    };
  }, []);
  return touch;
}
