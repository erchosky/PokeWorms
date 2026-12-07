/**
 * Cross-browser / cross-device platform shims. Imported once, before the app renders.
 * Keeps the game working the same on iOS Safari, Android Chrome, Samsung Internet,
 * Firefox, Edge, desktop Safari and older-but-still-common browser versions.
 */

type RoundRectRadii = number | DOMPointInit | (number | DOMPointInit)[];

function installRoundRectPolyfill(): void {
  // CanvasRenderingContext2D.roundRect: Safari < 16, Firefox < 112, Chrome < 99
  const proto =
    typeof CanvasRenderingContext2D !== 'undefined' ? CanvasRenderingContext2D.prototype : null;
  const install = (p: { roundRect?: unknown } | null) => {
    if (!p || typeof p.roundRect === 'function') return;
    p.roundRect = function roundRect(
      this: CanvasPath,
      x: number,
      y: number,
      w: number,
      h: number,
      radii: RoundRectRadii = 0,
    ) {
      const first = Array.isArray(radii) ? radii[0] : radii;
      let r = typeof first === 'number' ? first : (first?.x ?? 0);
      r = Math.max(0, Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2));
      this.moveTo(x + r, y);
      this.lineTo(x + w - r, y);
      this.arcTo(x + w, y, x + w, y + r, r);
      this.lineTo(x + w, y + h - r);
      this.arcTo(x + w, y + h, x + w - r, y + h, r);
      this.lineTo(x + r, y + h);
      this.arcTo(x, y + h, x, y + h - r, r);
      this.lineTo(x, y + r);
      this.arcTo(x, y, x + r, y, r);
      this.closePath();
    };
  };
  install(proto as unknown as { roundRect?: unknown });
  if (typeof Path2D !== 'undefined') install(Path2D.prototype as unknown as { roundRect?: unknown });
  if (typeof OffscreenCanvasRenderingContext2D !== 'undefined') {
    install(OffscreenCanvasRenderingContext2D.prototype as unknown as { roundRect?: unknown });
  }
}

function installMobileGuards(): void {
  if (typeof document === 'undefined') return;

  // Only while a match is on screen: menus keep native pinch-zoom for accessibility.
  const inMatch = () => document.querySelector('[data-game-canvas]') !== null;

  // iOS Safari ignores user-scalable=no: block page pinch-zoom (the canvas has its own pinch zoom)
  const preventGesture = (e: Event) => {
    if (inMatch()) e.preventDefault();
  };
  document.addEventListener('gesturestart', preventGesture, { passive: false });
  document.addEventListener('gesturechange', preventGesture, { passive: false });

  // Block multi-finger page zoom on HUD buttons too (touch-action handles single-finger double tap)
  document.addEventListener(
    'touchmove',
    (e) => {
      if (e.touches.length > 1 && !(e.target instanceof HTMLCanvasElement) && inMatch()) {
        e.preventDefault();
      }
    },
    { passive: false },
  );

  // Ctrl/Cmd + wheel would zoom the whole page on desktop trackpads while playing
  document.addEventListener(
    'wheel',
    (e) => {
      if (e.ctrlKey && e.target instanceof HTMLCanvasElement) e.preventDefault();
    },
    { passive: false },
  );

  // After the on-screen keyboard closes (chat, names, codes) iOS can leave the page scrolled:
  // snap the fixed game layout back into place.
  const resetScroll = () => {
    const active = document.activeElement;
    const typing =
      active instanceof HTMLInputElement ||
      active instanceof HTMLTextAreaElement ||
      (active instanceof HTMLElement && active.isContentEditable);
    if (!typing && (window.scrollX !== 0 || window.scrollY !== 0)) {
      window.scrollTo(0, 0);
    }
  };
  document.addEventListener('focusout', () => window.setTimeout(resetScroll, 80));
  window.visualViewport?.addEventListener('resize', () => window.setTimeout(resetScroll, 80));
  window.addEventListener('orientationchange', () => window.setTimeout(resetScroll, 250));
}

export function installPlatformShims(): void {
  try {
    installRoundRectPolyfill();
  } catch {
    // never block startup
  }
  try {
    installMobileGuards();
  } catch {
    // never block startup
  }
}
