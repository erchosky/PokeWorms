import { memo, useEffect, useRef } from 'react';
import { getSkinById, type PokemonSkinDef } from '../data/pokemonSkins';
import { getMenuHeroUrl } from '../renderer/AssetLoader';
import { finishSprite } from '../renderer/spriteFinish';
import {
  articulate,
  characterMotion,
  drawCharacterEyes,
  drawSignature,
  paintCharacter,
  RIG_CELLS,
  RIG_ROW,
} from '../renderer/characterRig';
import { MenuHeroGpu } from '../renderer/menuHeroGpu';
import { useGameStore } from '../store/useGameStore';

const VIRTUAL_EXTENT = 800;
const ULTRA_MIN_EXTENT = 1280;
const ULTRA_MAX_EXTENT = 2400;
const ULTRA_CPU_FALLBACK_ART = 512;

type HeroId = 'charizorm' | 'pikaworm';

interface CachedHero {
  id: HeroId;
  skin: PokemonSkinDef;
  image: HTMLImageElement;
  art: HTMLCanvasElement;
  ready: boolean;
  usedUltraArt: boolean;
  artPrepared: boolean;
  listeners: Set<() => void>;
}

// Persistent across MainMenu unmounts/remounts (entering Setup, Story or Online and coming back)
// so returning to the title screen never re-creates the WebGL2 context, re-uploads 4K textures,
// or re-runs the CPU outline/rim pass.
const heroCache = new Map<string, CachedHero>();
let sharedGpu: MenuHeroGpu | null = null;
let gpuFailed = false;
let lastKnownTimeSec = 0;

function getSharedGpu(): MenuHeroGpu | null {
  if (gpuFailed) return null;
  if (!sharedGpu) {
    sharedGpu = MenuHeroGpu.create();
    if (!sharedGpu) gpuFailed = true;
  }
  return sharedGpu;
}

function dropSharedGpu(): void {
  if (sharedGpu) {
    sharedGpu.dispose();
    sharedGpu = null;
  }
}

function prepareFallbackArt(hero: CachedHero): void {
  if (hero.artPrepared || !hero.ready) return;
  const ctx = hero.art.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, hero.art.width, hero.art.height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(hero.image, 0, 0, hero.art.width, hero.art.height);
  // Standard 384px sprites need the comic outline/rim pass; 4K remasters already have studio ink & lighting.
  if (!hero.usedUltraArt) finishSprite(ctx, true);
  hero.artPrepared = true;
}

function getCachedHero(id: HeroId, ultra: boolean): CachedHero {
  const key = `${id}:${ultra ? 'u' : 's'}`;
  const existing = heroCache.get(key);
  if (existing) return existing;

  const image = new Image();
  image.decoding = 'async';
  const art = document.createElement('canvas');
  art.width = art.height = ultra ? ULTRA_CPU_FALLBACK_ART : 384;
  const hero: CachedHero = {
    id,
    skin: getSkinById(id),
    image,
    art,
    ready: false,
    usedUltraArt: ultra,
    artPrepared: false,
    listeners: new Set(),
  };

  image.onload = () => {
    hero.ready = true;
    for (const cb of hero.listeners) cb();
  };
  image.onerror = () => {
    if (hero.usedUltraArt) {
      hero.usedUltraArt = false;
      art.width = art.height = 384;
      image.src = getMenuHeroUrl(id, false);
    }
  };
  image.src = getMenuHeroUrl(id, ultra);
  heroCache.set(key, hero);
  return hero;
}

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', dropSharedGpu);
}

// Keep the original high-resolution artwork for the two large portraits. The battle
// renderer uses the same joints on much smaller textures. In Ultra HD, load the 4K
// remasters, match physical display pixels, and deform on the GPU (with 2D fallback).
export const MenuCharacters = memo(function MenuCharacters({ paused }: { paused: boolean }) {
  const ultra = useGameStore((s) => s.particleQuality === 'ultra');
  const pause = useRef<((value: boolean) => void) | null>(null);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const g = canvas?.getContext('2d');
    if (!canvas || !g) return;
    delete canvas.dataset.ready;

    let alive = true;
    let gpu: MenuHeroGpu | null = null;
    const points = new Float32Array(RIG_ROW * RIG_ROW * 2);

    const computeExtent = () => {
      if (!ultra) return VIRTUAL_EXTENT;
      const cssSize = canvas.clientWidth || canvas.parentElement?.clientWidth || VIRTUAL_EXTENT;
      const dpr = Math.min(window.devicePixelRatio || 1, 3);
      return Math.max(ULTRA_MIN_EXTENT, Math.min(ULTRA_MAX_EXTENT, Math.round(cssSize * dpr)));
    };

    let extent = computeExtent();
    const applyExtent = (next: number) => {
      extent = next;
      if (canvas.width !== extent || canvas.height !== extent) {
        canvas.width = canvas.height = extent;
      }
      g.setTransform(extent / VIRTUAL_EXTENT, 0, 0, extent / VIRTUAL_EXTENT, 0, 0);
      g.imageSmoothingEnabled = true;
      g.imageSmoothingQuality = 'high';
    };
    applyExtent(extent);

    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    const heroes = (['charizorm', 'pikaworm'] as const).map((id) => getCachedHero(id, ultra));

    let target = 0;
    let pitch = 0;
    const look = (e: PointerEvent) => {
      target = Math.min(1, Math.max(-1, (e.clientY / window.innerHeight - 0.47) * 2.8));
    };

    let frame = 0;
    let initFrame = 0;
    let previous = -100;

    const ensureGpu = (): MenuHeroGpu | null => {
      if (!ultra) return null;
      if (!gpu) gpu = getSharedGpu();
      return gpu;
    };

    const paintAt = (time: number) => {
      lastKnownTimeSec = time;
      g.clearRect(0, 0, VIRTUAL_EXTENT, VIRTUAL_EXTENT);

      const canvasScale = extent / VIRTUAL_EXTENT;
      const activeGpu = ensureGpu();
      heroes.forEach((hero, i) => {
        const { skin, art, image } = hero;
        const motion = characterMotion(skin, {
          skinId: skin.id, x: 0, y: 0, time, motionFps: ultra && activeGpu ? 60 : 30, animState: 'idle',
          facing: 1, aimAngle: 0, slopeAngle: 0, hp: 100, maxHp: 100,
          airSpinAngle: 0, walkCycle: 0, isCharging: false,
        }, 0);
        motion.nod += pitch * 0.14;
        motion.headY += pitch * 4;
        const size = i ? 280 : 448;
        const x = i ? 440 : 40;
        const y = VIRTUAL_EXTENT - size - (i ? 0 : 8);

        let paintedOnGpu = false;
        if (activeGpu) {
          articulate(points, skin.id, motion);
          const pad = size / RIG_CELLS;
          const outSide = Math.ceil((size + pad * 2) * canvasScale);
          if (activeGpu.render(image, points, outSide)) {
            g.drawImage(activeGpu.canvas, x - pad, y - pad, size + pad * 2, size + pad * 2);
            drawCharacterEyes(g, skin, motion, x, y, size, skin.visuals.bodyColor);
            paintedOnGpu = true;
          } else {
            dropSharedGpu();
            gpu = null;
            gpuFailed = true;
          }
        }
        if (!paintedOnGpu) {
          prepareFallbackArt(hero);
          paintCharacter(g, art, skin, motion, x, y, size);
        }
        drawSignature(g, skin.id, motion, x, y, size);
      });
      if (!canvas.dataset.ready) canvas.dataset.ready = 'true';
    };

    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      const stepMs = ultra ? (gpu ? 16 : 32) : 32;
      if (now - previous < stepMs) return;
      previous = now;
      pitch += (target - pitch) * 0.14;
      paintAt(now / 1000);
    };

    // Keep the last painted frame behind a dialog. No layout reads per frame
    // and no ticker at all while offscreen, loading or using reduced motion.
    let blocked = pausedRef.current;
    let visible = typeof IntersectionObserver === 'undefined';
    function schedule() {
      cancelAnimationFrame(frame);
      if (!alive) return;
      if (!blocked && visible && !document.hidden && !reduce.matches && heroes.every((h) => h.ready)) {
        frame = requestAnimationFrame(draw);
      }
    }
    pause.current = (value) => {
      blocked = value;
      schedule();
    };

    const paintInitial = () => {
      if (!alive || !heroes.every((h) => h.ready) || reduce.matches) return;
      if (!ultra) {
        for (const h of heroes) prepareFallbackArt(h);
      }
      paintAt(lastKnownTimeSec || performance.now() / 1000);
      schedule();
    };

    const onHeroLoaded = () => {
      if (!alive) return;
      if (heroes.every((h) => h.ready) && !reduce.matches) {
        // When toggled behind Settings, defer heavy WebGL/4K draw to the next rAF so the button paints immediately
        if (pausedRef.current) {
          cancelAnimationFrame(initFrame);
          initFrame = requestAnimationFrame(paintInitial);
        } else {
          paintInitial();
        }
      }
    };

    for (const h of heroes) h.listeners.add(onHeroLoaded);

    if (heroes.every((h) => h.ready) && !reduce.matches) {
      if (pausedRef.current) {
        // Behind Settings modal (e.g. clicking ULTRA preset): let the button press paint first!
        initFrame = requestAnimationFrame(paintInitial);
      } else {
        // Returning to MainMenu: images & GPU are already warm, paint synchronously on mount!
        paintInitial();
      }
    }

    const observer = visible
      ? null
      : new IntersectionObserver(([entry]) => {
          visible = entry.isIntersecting;
          schedule();
        });
    observer?.observe(canvas);

    const onResize = () => {
      if (!ultra) return;
      const next = computeExtent();
      if (Math.abs(next - extent) >= 64) {
        applyExtent(next);
        previous = -100;
        if (heroes.every((h) => h.ready) && !reduce.matches) {
          paintAt(lastKnownTimeSec || performance.now() / 1000);
        }
      }
    };
    const resizeObserver =
      ultra && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(onResize) : null;
    resizeObserver?.observe(canvas);

    document.addEventListener('visibilitychange', schedule);
    reduce.addEventListener('change', schedule);
    window.addEventListener('pointermove', look, { passive: true });
    return () => {
      alive = false;
      cancelAnimationFrame(frame);
      cancelAnimationFrame(initFrame);
      pause.current = null;
      observer?.disconnect();
      resizeObserver?.disconnect();
      document.removeEventListener('visibilitychange', schedule);
      reduce.removeEventListener('change', schedule);
      window.removeEventListener('pointermove', look);
      for (const h of heroes) h.listeners.delete(onHeroLoaded);
    };
  }, [ultra]);

  useEffect(() => pause.current?.(paused), [paused, ultra]);
  return <canvas ref={ref} width={VIRTUAL_EXTENT} height={VIRTUAL_EXTENT} aria-hidden="true" />;
});
