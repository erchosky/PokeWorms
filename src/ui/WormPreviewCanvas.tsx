import { memo, useEffect, useRef } from 'react';
import { getSkinById, PokemonSkinId } from '../data/pokemonSkins';
import { HdSprites } from '../renderer/hdSprites';
import { spriteLoader } from '../renderer/SpriteLoader';
import { getUiPixelScale } from '../renderer/uiPixelScale';
import { drawContactShadow, WormRenderer } from '../renderer/WormRenderer';
import { useGameStore } from '../store/useGameStore';

type TickCallback = (timeSec: number) => void;

// Shared 30 Hz rAF ticker that sleeps automatically when no visible canvases are subscribed
const subscribers = new Set<TickCallback>();
let sharedRafId: number | null = null;
let lastTickMs = 0;
const startEpoch = typeof performance !== 'undefined' ? performance.now() : 0;

function startSharedTicker() {
  if (sharedRafId !== null || typeof window === 'undefined') return;
  const tick = (now: number) => {
    if (subscribers.size === 0) {
      sharedRafId = null;
      return;
    }
    if (!document.hidden && now - lastTickMs >= 33) {
      lastTickMs = now;
      const t = (now - startEpoch) / 1000;
      for (const cb of subscribers) cb(t);
    }
    sharedRafId = window.requestAnimationFrame(tick);
  };
  sharedRafId = window.requestAnimationFrame(tick);
}

function subscribeTicker(cb: TickCallback): () => void {
  subscribers.add(cb);
  startSharedTicker();
  return () => {
    subscribers.delete(cb);
    if (subscribers.size === 0 && sharedRafId !== null && typeof window !== 'undefined') {
      window.cancelAnimationFrame(sharedRafId);
      sharedRafId = null;
    }
  };
}

// Single shared IntersectionObserver across ALL WormPreviewCanvas instances (zero per-row observer overhead!)
const visibilityCallbacks = new WeakMap<Element, (visible: boolean) => void>();
let sharedObserver: IntersectionObserver | null = null;

function observeVisibility(el: Element, cb: (visible: boolean) => void): () => void {
  if (typeof IntersectionObserver === 'undefined') {
    cb(true);
    return () => {};
  }
  if (!sharedObserver) {
    sharedObserver = new IntersectionObserver(
      (entries) => {
        for (let i = 0; i < entries.length; i++) {
          const entry = entries[i];
          visibilityCallbacks.get(entry.target)?.(entry.isIntersecting);
        }
      },
      { rootMargin: '120px' },
    );
  }
  visibilityCallbacks.set(el, cb);
  sharedObserver.observe(el);
  return () => {
    visibilityCallbacks.delete(el);
    sharedObserver?.unobserve(el);
  };
}

// Shared HD sprite cache & bounded static thumbnail bitmap cache across all menu previews.
// Static thumbnails (`animate={false}`) paint once after their sprite loads and blit in < 0.05 ms
// on every subsequent menu open, tab switch or role filter change.
let sharedHdSprites: HdSprites | null = null;
function getSharedHdSprites(): HdSprites {
  if (!sharedHdSprites) {
    sharedHdSprites = new HdSprites();
    sharedHdSprites.beginFrame(6);
  }
  return sharedHdSprites;
}

const MAX_STATIC_CACHE = 180;
const staticThumbCache = new Map<string, HTMLCanvasElement>();
let spriteInvalidationWired = false;

function ensureSpriteInvalidation() {
  if (spriteInvalidationWired) return;
  spriteInvalidationWired = true;
  spriteLoader.subscribe((loadedSkinId) => {
    if (!loadedSkinId) {
      staticThumbCache.clear();
      return;
    }
    const prefix = `${loadedSkinId}|`;
    for (const key of staticThumbCache.keys()) {
      if (key.startsWith(prefix)) staticThumbCache.delete(key);
    }
  });
}

function getCachedStaticThumb(key: string): HTMLCanvasElement | undefined {
  const hit = staticThumbCache.get(key);
  if (!hit) return undefined;
  // Refresh LRU recency
  staticThumbCache.delete(key);
  staticThumbCache.set(key, hit);
  return hit;
}

function putCachedStaticThumb(key: string, bitmap: HTMLCanvasElement): void {
  staticThumbCache.delete(key);
  staticThumbCache.set(key, bitmap);
  if (staticThumbCache.size > MAX_STATIC_CACHE) {
    const oldestKey = staticThumbCache.keys().next().value;
    if (oldestKey !== undefined) {
      const oldest = staticThumbCache.get(oldestKey);
      if (oldest) oldest.width = 0;
      staticThumbCache.delete(oldestKey);
    }
  }
}

interface WormPreviewCanvasProps {
  skinId: PokemonSkinId;
  size?: number;
  celebrating?: boolean;
  animate?: boolean;
  className?: string;
  /** Show the shiny (variocolor) palette. */
  shiny?: boolean;
}

/**
 * Animated character portraits and static thumbnails.
 * Uses a SINGLE shared IntersectionObserver + 30Hz shared rAF ticker + LRU static thumbnail cache.
 */
export const WormPreviewCanvas = memo(function WormPreviewCanvas({
  skinId,
  size = 64,
  celebrating = false,
  animate = true,
  className = '',
  shiny = false,
}: WormPreviewCanvasProps) {
  const ultra = useGameStore((s) => s.particleQuality === 'ultra');
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    ensureSpriteInvalidation();
    spriteLoader.preloadAll([skinId]);
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Previews are sized in rem: use the cached UI scale instead of forcing getComputedStyle per canvas
    const uiScale = getUiPixelScale();
    const dpr = Math.min(2.5, Math.max(ultra ? 2 : 1, window.devicePixelRatio || 1) * Math.max(1, uiScale));
    const pixelSide = Math.round(size * dpr);
    if (canvas.width !== pixelSide || canvas.height !== pixelSide) {
      canvas.width = pixelSide;
      canvas.height = pixelSide;
    }

    const skin = getSkinById(skinId);
    // Keep tiny team and leaderboard icons on the shared 128 px sprite.
    const useHd = ultra && pixelSide > 144;
    const staticKey = !animate
      ? `${skinId}|${size}|${pixelSide}|${celebrating ? 1 : 0}|${shiny ? 1 : 0}|${useHd ? 1 : 0}`
      : null;

    const paintToContext = (targetCtx: CanvasRenderingContext2D, t: number) => {
      targetCtx.save();
      targetCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      targetCtx.imageSmoothingQuality = 'high';
      targetCtx.clearRect(0, 0, size, size);

      drawContactShadow(targetCtx, size * 0.5, size * 0.85, size * 0.4, size * 0.085);

      const hdSprites = useHd ? getSharedHdSprites() : null;
      if (hdSprites) hdSprites.beginFrame(6);

      WormRenderer.drawWorm(targetCtx, {
        x: size * 0.5,
        y: size * 0.57,
        facing: 1,
        aimAngle: animate ? Math.sin(t * 1.6) * 0.25 : 0.15,
        skinId,
        hdSprite: hdSprites?.get(skinId, shiny, pixelSide > 240),
        animState: celebrating ? 'victory' : 'idle',
        walkCycle: 0,
        slopeAngle: 0,
        hp: skin.baseHp,
        maxHp: skin.baseHp,
        isCharging: false,
        airSpinAngle: 0,
        time: animate ? t : 0,
        scale: size / 56,
        showOverhead: false,
        shiny,
      });

      targetCtx.restore();
    };

    const renderAt = (t: number) => {
      if (staticKey) {
        const cached = getCachedStaticThumb(staticKey);
        if (cached) {
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.clearRect(0, 0, pixelSide, pixelSide);
          ctx.drawImage(cached, 0, 0);
          return;
        }
        paintToContext(ctx, 0);
        // Only cache once the real sprite is decoded (don't freeze the procedural placeholder)
        if (spriteLoader.getSprite(skinId)) {
          const snap = document.createElement('canvas');
          snap.width = pixelSide;
          snap.height = pixelSide;
          const snapCtx = snap.getContext('2d');
          if (snapCtx) {
            snapCtx.drawImage(canvas, 0, 0);
            putCachedStaticThumb(staticKey, snap);
          }
        }
        return;
      }
      paintToContext(ctx, t);
    };

    let unsubTick: (() => void) | null = null;
    const reduce = animate ? window.matchMedia?.('(prefers-reduced-motion: reduce)') : undefined;
    let inView = false;
    const setVisible = (visible: boolean) => {
      inView = visible;
      if (!animate || reduce?.matches) {
        unsubTick?.();
        unsubTick = null;
        if (visible) renderAt(0);
        return;
      }
      if (visible && !unsubTick) {
        renderAt((performance.now() - startEpoch) / 1000);
        unsubTick = subscribeTicker(renderAt);
      } else if (!visible && unsubTick) {
        unsubTick();
        unsubTick = null;
      }
    };

    const updateMotion = () => setVisible(inView);
    reduce?.addEventListener('change', updateMotion);
    const unobserve = observeVisibility(canvas, setVisible);

    const unsubSprite = spriteLoader.subscribe((loadedSkinId) => {
      if (loadedSkinId && loadedSkinId !== skinId) return;
      if (inView) renderAt(unsubTick ? (performance.now() - startEpoch) / 1000 : 0);
    });

    return () => {
      reduce?.removeEventListener('change', updateMotion);
      unobserve();
      unsubTick?.();
      unsubSprite();
    };
  }, [skinId, size, celebrating, animate, shiny, ultra]);

  return (
    <canvas
      ref={canvasRef}
      style={{
        width: `${size / 16}rem`,
        height: `${size / 16}rem`,
      }}
      className={className}
      aria-hidden="true"
    />
  );
});
