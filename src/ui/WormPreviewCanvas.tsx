import { useGameStore } from '../store/useGameStore';
import { useEffect, useRef } from 'react';
import { getSkinById, PokemonSkinId } from '../data/pokemonSkins';
import { HdSprites } from '../renderer/hdSprites';
import { spriteLoader } from '../renderer/SpriteLoader';
import { drawContactShadow, WormRenderer } from '../renderer/WormRenderer';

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
 * Uses a SINGLE shared IntersectionObserver + 30Hz shared rAF ticker (or static mode for leaderboards).
 */
export function WormPreviewCanvas({
  skinId,
  size = 64,
  celebrating = false,
  animate = true,
  className = '',
  shiny = false,
}: WormPreviewCanvasProps) {
  const ultra = useGameStore(s => s.particleQuality === 'ultra');
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    spriteLoader.preloadAll([skinId]);
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Previews are sized in rem: render sharper when the UI is scaled up on big monitors
    const rootPx = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    const dpr = Math.min(2.5, Math.max(ultra ? 2 : 1, window.devicePixelRatio || 1) * Math.max(1, rootPx / 16));
    canvas.width = Math.round(size * dpr);
    canvas.height = Math.round(size * dpr);

    const skin = getSkinById(skinId);
    // Keep tiny team and leaderboard icons on the shared 128 px sprite.
    const portrait = ultra && canvas.width > 144 ? new HdSprites() : null;

    const renderAt = (t: number) => {
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.imageSmoothingQuality = 'high';
      ctx.clearRect(0, 0, size, size);

      drawContactShadow(ctx, size * 0.5, size * 0.85, size * 0.4, size * 0.085);

      WormRenderer.drawWorm(ctx, {
        x: size * 0.5,
        y: size * 0.57,
        facing: 1,
        aimAngle: animate ? Math.sin(t * 1.6) * 0.25 : 0.15,
        skinId,
        hdSprite: portrait?.get(skinId, shiny, canvas.width > 240),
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

      ctx.restore();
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
      portrait?.clear();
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
}
