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
