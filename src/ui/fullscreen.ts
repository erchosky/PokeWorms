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

/** iPhone/iPod Safari (and iOS in-app browsers): no element fullscreen, only "Add to Home Screen". */
export function isIosBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const iPadOs = navigator.platform === 'MacIntel' && (navigator.maxTouchPoints ?? 0) > 1;
  return /iPhone|iPod|iPad/.test(ua) || iPadOs;
}

function isCoarsePointer(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(pointer: coarse)').matches
    : false;
}

/**
 * Phones/tablets: go fullscreen (and landscape) when a match is launched from a button tap,
 * so Android's browser bars never eat the battlefield. Must run inside the tap handler.
 */
export function autoFullscreenOnTouch(): void {
  if (!isCoarsePointer() || !isFullscreenSupported() || getFullscreenElement()) return;
  void enterFullscreenLandscape();
}

// ---- PWA install prompt (Android Chrome/Edge): installed app always opens full screen ----
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let deferredInstall: BeforeInstallPromptEvent | null = null;
const installListeners = new Set<() => void>();

export function captureInstallPrompt(): void {
  if (typeof window === 'undefined') return;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstall = e as BeforeInstallPromptEvent;
    installListeners.forEach((cb) => cb());
  });
  window.addEventListener('appinstalled', () => {
    deferredInstall = null;
    installListeners.forEach((cb) => cb());
  });
}

export function canPromptInstall(): boolean {
  return deferredInstall !== null;
}

export function onInstallAvailabilityChange(cb: () => void): () => void {
  installListeners.add(cb);
  return () => installListeners.delete(cb);
}

export async function promptInstall(): Promise<boolean> {
  const ev = deferredInstall;
  if (!ev) return false;
  deferredInstall = null;
  installListeners.forEach((cb) => cb());
  try {
    await ev.prompt();
    return (await ev.userChoice).outcome === 'accepted';
  } catch {
    return false;
  }
}
