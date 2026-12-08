/**
 * How much bigger the HTML interface is than the 16px baseline (index.css fluid root size times the
 * player's "Interface scale"). Canvas-drawn UI (speech bubbles, name plates, damage numbers) uses it
 * so it grows on big monitors exactly like the menus and HUD do.
 *
 * Cached: reading computed styles every frame is not free. It is refreshed on window resize and
 * whenever the interface scale setting changes.
 */
let cached = 0;
let listening = false;

export function getUiPixelScale(): number {
  if (cached > 0) return cached;
  if (typeof window === 'undefined' || typeof document === 'undefined') return 1;
  if (!listening) {
    listening = true;
    window.addEventListener('resize', invalidateUiPixelScale);
  }
  const rootPx = parseFloat(getComputedStyle(document.documentElement).fontSize);
  cached = Number.isFinite(rootPx) && rootPx > 0 ? rootPx / 16 : 1;
  return cached;
}

export function invalidateUiPixelScale(): void {
  cached = 0;
}
