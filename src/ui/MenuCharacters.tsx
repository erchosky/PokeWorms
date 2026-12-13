import { useGameStore } from '../store/useGameStore';
import { useEffect, useRef } from 'react';
import { getSkinById } from '../data/pokemonSkins';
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

const VIRTUAL_EXTENT = 800;
const ULTRA_MIN_EXTENT = 1280;
const ULTRA_MAX_EXTENT = 2400;
const ULTRA_CPU_FALLBACK_ART = 512;

// Keep the original high-resolution artwork for the two large portraits. The battle
// renderer uses the same joints on much smaller textures. In Ultra HD, load the 4K
// remasters, match physical display pixels, and deform on the GPU (with 2D fallback).
export function MenuCharacters({ paused }: { paused: boolean }) {
  const ultra = useGameStore((s) => s.particleQuality === 'ultra');
  const pause = useRef<((value: boolean) => void) | null>(null);
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const g = canvas?.getContext('2d');
    if (!canvas || !g) return;
    delete canvas.dataset.ready;

    let gpu: MenuHeroGpu | null = ultra ? MenuHeroGpu.create() : null;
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
      canvas.width = canvas.height = extent;
      g.setTransform(extent / VIRTUAL_EXTENT, 0, 0, extent / VIRTUAL_EXTENT, 0, 0);
      g.imageSmoothingEnabled = true;
      g.imageSmoothingQuality = 'high';
    };
    applyExtent(extent);

    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    const heroes = (['charizorm', 'pikaworm'] as const).map((id) => {
      const image = new Image();
      image.decoding = 'async';
      const art = document.createElement('canvas');
      art.width = art.height = ultra ? ULTRA_CPU_FALLBACK_ART : 384;
      const ctx = art.getContext('2d');
      const skin = getSkinById(id);
      const hero = {
        skin,
        art,
        image,
        ready: false,
        usedUltraArt: ultra,
        artPrepared: false,
      };

      const prepareFallbackArt = () => {
        if (hero.artPrepared || !ctx) return;
        ctx.clearRect(0, 0, art.width, art.height);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(image, 0, 0, art.width, art.height);
        // Standard 384px sprites need the comic outline/rim pass; 4K remasters already have studio ink & lighting.
        if (!hero.usedUltraArt) finishSprite(ctx, true);
        hero.artPrepared = true;
      };

      image.onload = () => {
        if (!gpu) prepareFallbackArt();
        hero.ready = true;
        // Paint one crisp frame immediately (even while Settings is open) so cycling Ultra never leaves the canvas blank.
        if (heroes.every(({ hero: h }) => h.ready) && !reduce.matches) {
          paintAt(lastTimeSec || performance.now() / 1000);
        }
        schedule();
      };
      image.onerror = () => {
        if (hero.usedUltraArt) {
          hero.usedUltraArt = false;
          art.width = art.height = 384;
          image.src = getMenuHeroUrl(id, false);
        }
      };
      image.src = getMenuHeroUrl(id, ultra);
      return { hero, prepareFallbackArt };
    });

    let target = 0;
    let pitch = 0;
    const look = (e: PointerEvent) => {
      target = Math.min(1, Math.max(-1, (e.clientY / window.innerHeight - 0.47) * 2.8));
    };

    let frame = 0;
    let previous = -100;
    let lastTimeSec = 0;
    const paintAt = (time: number) => {
      lastTimeSec = time;
      g.clearRect(0, 0, VIRTUAL_EXTENT, VIRTUAL_EXTENT);

      const canvasScale = extent / VIRTUAL_EXTENT;
      heroes.forEach(({ hero, prepareFallbackArt }, i) => {
        const { skin, art, image } = hero;
        const motion = characterMotion(skin, {
          skinId: skin.id, x: 0, y: 0, time, motionFps: ultra && gpu ? 60 : 30, animState: 'idle',
          facing: 1, aimAngle: 0, slopeAngle: 0, hp: 100, maxHp: 100,
          airSpinAngle: 0, walkCycle: 0, isCharging: false,
        }, 0);
        motion.nod += pitch * 0.14;
        motion.headY += pitch * 4;
        const size = i ? 280 : 448;
        const x = i ? 440 : 40;
        const y = VIRTUAL_EXTENT - size - (i ? 0 : 8);

        let paintedOnGpu = false;
        if (gpu) {
          articulate(points, skin.id, motion);
          const pad = size / RIG_CELLS;
          const outSide = Math.ceil((size + pad * 2) * canvasScale);
          if (gpu.render(image, points, outSide)) {
            g.drawImage(gpu.canvas, x - pad, y - pad, size + pad * 2, size + pad * 2);
            drawCharacterEyes(g, skin, motion, x, y, size, skin.visuals.bodyColor);
            paintedOnGpu = true;
          } else {
            gpu.dispose();
            gpu = null;
          }
        }
        if (!paintedOnGpu) {
          prepareFallbackArt();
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
    let blocked = true;
    let visible = typeof IntersectionObserver === 'undefined';
    function schedule() {
      cancelAnimationFrame(frame);
      if (!blocked && visible && !document.hidden && !reduce.matches && heroes.every(({ hero }) => hero.ready)) {
        frame = requestAnimationFrame(draw);
      }
    }
    pause.current = (value) => {
      blocked = value;
      schedule();
    };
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
        if (heroes.every(({ hero }) => hero.ready) && !reduce.matches) {
          paintAt(lastTimeSec || performance.now() / 1000);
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
      cancelAnimationFrame(frame);
      pause.current = null;
      observer?.disconnect();
      resizeObserver?.disconnect();
      document.removeEventListener('visibilitychange', schedule);
      reduce.removeEventListener('change', schedule);
      window.removeEventListener('pointermove', look);
      heroes.forEach(({ hero }) => {
        hero.image.onload = null;
        hero.image.onerror = null;
        hero.art.width = 0;
        hero.art.height = 0;
      });
      gpu?.dispose();
    };
  }, [ultra]);

  useEffect(() => pause.current?.(paused), [paused, ultra]);
  return <canvas ref={ref} width={VIRTUAL_EXTENT} height={VIRTUAL_EXTENT} aria-hidden="true" />;
}
