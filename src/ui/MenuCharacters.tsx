import { useGameStore } from '../store/useGameStore';
import { useEffect, useRef } from 'react';
import { getSkinById } from '../data/pokemonSkins';
import { finishSprite } from '../renderer/spriteFinish';
import { characterMotion, drawSignature, paintCharacter } from '../renderer/characterRig';

// Keep the original high-resolution artwork for the two large portraits. The battle
// renderer uses the same joints on much smaller textures.
export function MenuCharacters({ paused }: { paused: boolean }) {
  const ultra = useGameStore(s => s.particleQuality === 'ultra');
  const pause = useRef<((value: boolean) => void) | null>(null);
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const g = canvas?.getContext('2d');
    if (!canvas || !g) return;
    delete canvas.dataset.ready;
    const extent = ultra ? 1120 : 800;
    canvas.width = canvas.height = extent;
    g.scale(extent / 800, extent / 800);
    g.imageSmoothingQuality = 'high';
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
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
        schedule();
      };
      image.src = `${import.meta.env.BASE_URL}sprites/worms/${id}.webp`;
      return hero;
    });
    let target = 0, pitch = 0;
    const look = (e: PointerEvent) => {
      target = Math.min(1, Math.max(-1, (e.clientY / window.innerHeight - .47) * 2.8));
    };
    let frame = 0, previous = -100;
    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      if (now - previous < (ultra ? 16 : 32)) return;
      previous = now;
      pitch += (target - pitch) * .14;
      const time = now / 1000;
      g.clearRect(0, 0, 800, 800);
      heroes.forEach(({ skin, art }, i) => {
        const motion = characterMotion(skin, {
          skinId: skin.id, x: 0, y: 0, time, motionFps: ultra ? 60 : 30, animState: 'idle',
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
    pause.current = (value) => { blocked = value; schedule(); };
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
      pause.current = null;
      observer?.disconnect();
      document.removeEventListener('visibilitychange', schedule);
      reduce.removeEventListener('change', schedule);
      window.removeEventListener('pointermove', look);
      heroes.forEach(({ image }) => { image.onload = null; });
    };
  }, [ultra]);
  useEffect(() => pause.current?.(paused), [paused, ultra]);
  return <canvas ref={ref} width={800} height={800} aria-hidden="true" />;
}
