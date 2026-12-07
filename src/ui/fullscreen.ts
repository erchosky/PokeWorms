/**
 * Cross-browser Fullscreen helpers (Chrome/Edge/Firefox/Android, iPadOS Safari 16.4+,
 * older WebKit with prefixes). iPhone Safari has no element fullscreen: there the
 * button stays hidden and "Add to Home Screen" (PWA manifest) gives a full-screen app.
 */

type WebkitDocument = Document & {
  webkitFullscreenEnabled?: boolean;
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
};

type WebkitElement = HTMLElement & {
  webkitRequestFullscreen?: () => Promise<void> | void;
};

type LockableOrientation = ScreenOrientation & {
  lock?: (orientation: string) => Promise<void>;
};

export function isFullscreenSupported(): boolean {
  if (typeof document === 'undefined') return false;
  const d = document as WebkitDocument;
  if (isStandaloneDisplay()) return false;
  return Boolean(d.fullscreenEnabled || d.webkitFullscreenEnabled);
}

export function isStandaloneDisplay(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = navigator as Navigator & { standalone?: boolean };
  return (
    nav.standalone === true ||
    (typeof window.matchMedia === 'function' &&
      (window.matchMedia('(display-mode: fullscreen)').matches ||
        window.matchMedia('(display-mode: standalone)').matches))
  );
}

export function getFullscreenElement(): Element | null {
  const d = document as WebkitDocument;
  return d.fullscreenElement ?? d.webkitFullscreenElement ?? null;
}

export async function toggleFullscreen(): Promise<void> {
  const d = document as WebkitDocument;
  if (getFullscreenElement()) {
    try {
      if (d.exitFullscreen) await d.exitFullscreen();
      else await d.webkitExitFullscreen?.();
    } catch {
      // ignore
    }
    return;
  }
  await enterFullscreenLandscape();
}

/** Enter fullscreen (if not already) and try to lock landscape on phones/tablets (Android). */
export async function enterFullscreenLandscape(): Promise<void> {
  try {
    if (getFullscreenElement()) {
      await lockLandscape();
      return;
    }
    const el = document.documentElement as WebkitElement;
    if (el.requestFullscreen) await el.requestFullscreen({ navigationUI: 'hide' });
    else await el.webkitRequestFullscreen?.();
    await lockLandscape();
  } catch {
    // User gesture missing or blocked by the browser: silently ignore
  }
}

async function lockLandscape(): Promise<void> {
  // Phones/tablets: lock to landscape while in fullscreen when the browser allows it (Android Chrome)
  const coarse =
    typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  const orientation = screen.orientation as LockableOrientation | undefined;
  if (coarse && orientation?.lock) {
    await orientation.lock('landscape').catch(() => {});
  }
}

export function onFullscreenChange(cb: () => void): () => void {
  document.addEventListener('fullscreenchange', cb);
  document.addEventListener('webkitfullscreenchange', cb);
  return () => {
    document.removeEventListener('fullscreenchange', cb);
    document.removeEventListener('webkitfullscreenchange', cb);
  };
}
