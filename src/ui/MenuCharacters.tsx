import { useGameStore } from '../store/useGameStore';
import { useEffect, useRef } from 'react';
import { getSkinById } from '../data/pokemonSkins';
import { finishSprite } from '../renderer/spriteFinish';
import { characterMotion, drawSignature, paintCharacter } from '../renderer/characterRig';

// Keep the original high-resolution artwork for the two large portraits. The battle
// renderer uses the same joints on much smaller textures.
export function MenuCharacters({ paused }: { paused: boolean }) {
  const ultra = useGameStore(s => s.particleQuality === 'ultra');
  const controller = useRef<{
    setPaused: (value: boolean) => void;
    setUltra: (value: boolean) => void;
  } | null>(null);
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const g = canvas?.getContext('2d');
    if (!canvas || !g) return;
    delete canvas.dataset.ready;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    let isUltra = useGameStore.getState().particleQuality === 'ultra';
    const applySurface = () => {
      const extent = isUltra ? 1120 : 800;
      if (canvas.width !== extent || canvas.height !== extent) {
        canvas.width = canvas.height = extent;
      }
      g.setTransform(extent / 800, 0, 0, extent / 800, 0, 0);
      g.imageSmoothingEnabled = true;
      g.imageSmoothingQuality = 'high';
    };
    applySurface();

    // Load & finish the two high-resolution hero portraits once per mount so
    // toggling quality presets inside Settings never reloads or blanks the canvas.
    const heroes = (['charizorm', 'pikaworm'] as const).map((id) => {
      const image = new Image();
      const art = document.createElement('canvas');
      art.width = art.height = 384;
      const ctx = art.getContext('2d');
      const hero = { skin: getSkinById(id), art, image, ready: false };
      image.onload = () => {
        if (!ctx) return;
        ctx.drawImage(image, 0, 0, 384, 384);
        finishSprite(ctx, true);
        hero.ready = true;
        if (heroes.every(h => h.ready) && !reduce.matches) {
          paintAt(lastTimeSec || performance.now() / 1000);
        }
        schedule();
      };
      image.src = `${import.meta.env.BASE_URL}sprites/worms/${id}.webp`;
      return hero;
    });

    let target = 0, pitch = 0;
    const look = (e: PointerEvent) => {
      target = Math.min(1, Math.max(-1, (e.clientY / window.innerHeight - .47) * 2.8));
    };

    let frame = 0, previous = -100, lastTimeSec = 0;
    const paintAt = (time: number) => {
      lastTimeSec = time;
      g.clearRect(0, 0, 800, 800);
      heroes.forEach(({ skin, art }, i) => {
        const motion = characterMotion(skin, {
          skinId: skin.id, x: 0, y: 0, time, motionFps: isUltra ? 60 : 30, animState: 'idle',
          facing: 1, aimAngle: 0, slopeAngle: 0, hp: 100, maxHp: 100,
          airSpinAngle: 0, walkCycle: 0, isCharging: false,
        }, 0);
        motion.nod += pitch * .14;
        motion.headY += pitch * 4;
        const size = i ? 280 : 448;
        const x = i ? 440 : 40;
        const y = 800 - size - (i ? 0 : 8);
        paintCharacter(g, art, skin, motion, x, y, size);
        drawSignature(g, skin.id, motion, x, y, size);
      });
      if (!canvas.dataset.ready) canvas.dataset.ready = 'true';
    };

    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      if (now - previous < (isUltra ? 16 : 32)) return;
      previous = now;
      pitch += (target - pitch) * .14;
      paintAt(now / 1000);
    };

    // Keep the last painted frame behind a dialog. No layout reads per frame
    // and no ticker at all while offscreen, loading or using reduced motion.
    let blocked = true;
    let visible = typeof IntersectionObserver === 'undefined';
    function schedule() {
      cancelAnimationFrame(frame);
      if (!blocked && visible && !document.hidden && !reduce.matches && heroes.every(h => h.ready)) {
        frame = requestAnimationFrame(draw);
      }
    }
    controller.current = {
      setPaused: (value) => {
        blocked = value;
        schedule();
      },
      setUltra: (value) => {
        if (isUltra === value) return;
        isUltra = value;
        applySurface();
        if (heroes.every(h => h.ready) && !reduce.matches) {
          paintAt(lastTimeSec || performance.now() / 1000);
        }
        schedule();
      },
    };
    const observer = visible ? null : new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      schedule();
    });
    observer?.observe(canvas);
    document.addEventListener('visibilitychange', schedule);
    reduce.addEventListener('change', schedule);
    window.addEventListener('pointermove', look, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      controller.current = null;
      observer?.disconnect();
      document.removeEventListener('visibilitychange', schedule);
      reduce.removeEventListener('change', schedule);
      window.removeEventListener('pointermove', look);
      heroes.forEach(({ image, art }) => {
        image.onload = null;
        art.width = 0;
        art.height = 0;
      });
    };
  }, []);

  useEffect(() => controller.current?.setUltra(ultra), [ultra]);
  useEffect(() => controller.current?.setPaused(paused), [paused]);
  return <canvas ref={ref} width={800} height={800} aria-hidden="true" />;
}
