import { useSyncExternalStore } from 'react';

/**
 * PokéWorms is a landscape (PC-style) game. Phones held in portrait get a
 * "rotate your device" screen. Tablets, foldables when unfolded, laptops and
 * desktops are never blocked: only touch screens whose short side is phone-sized.
 */
export const PHONE_PORTRAIT_QUERY =
  '(orientation: portrait) and (max-width: 600px) and (pointer: coarse)';

let mql: MediaQueryList | null = null;

function getMql(): MediaQueryList | null {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return null;
  if (!mql) mql = window.matchMedia(PHONE_PORTRAIT_QUERY);
  return mql;
}

/** Cheap enough to call every frame (MediaQueryList is cached). */
export function isPhonePortrait(): boolean {
  return getMql()?.matches ?? false;
}

function subscribe(cb: () => void): () => void {
  const m = getMql();
  if (!m) return () => {};
  if (m.addEventListener) m.addEventListener('change', cb);
  else m.addListener(cb);
  // Some Android browsers only fire resize/orientationchange reliably
  window.addEventListener('orientationchange', cb);
  window.addEventListener('resize', cb);
  return () => {
    if (m.removeEventListener) m.removeEventListener('change', cb);
    else m.removeListener(cb);
    window.removeEventListener('orientationchange', cb);
    window.removeEventListener('resize', cb);
  };
}

export function usePhonePortrait(): boolean {
  return useSyncExternalStore(subscribe, isPhonePortrait, () => false);
}
