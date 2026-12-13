import type { BiomeId } from '../data/biomes';
import type { MatchSummary } from '../engine/types';
import { assetLoader } from './AssetLoader';
import { HdSprites } from './hdSprites';
import { WormRenderer } from './WormRenderer';

/** Each preview or export owns its timeline, canvas and portrait cache. */
export function drawPodium(
  canvas: HTMLCanvasElement,
  summary: MatchSummary,
  biome: BiomeId | undefined,
  ultra: boolean,
  still: boolean,
) {
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) return () => {};

  const portraits = ultra ? new HdSprites() : undefined;
  const w = 680;
  const h = 210;
  const dpr = ultra ? 2 : Math.min(1.5, window.devicePixelRatio || 1);
  canvas.width = w * dpr;
  canvas.height = h * dpr;

  const confetti = Array.from({ length: 42 }, () => ({
    x: Math.random() * w,
    y: Math.random() * h,
    vy: 35 + Math.random() * 55,
    vx: (Math.random() - 0.5) * 30,
    size: 4 + Math.random() * 5,
    color: ['#FACC15', '#EF4444', '#38BDF8', '#4ADE80', '#E879F9'][
      Math.floor(Math.random() * 5)
    ],
    phase: Math.random() * Math.PI * 2,
  }));

  const podium = ctx.createLinearGradient(0, 150, 0, 198);
  podium.addColorStop(0, '#fff3a0');
  podium.addColorStop(.24, '#facc15');
  podium.addColorStop(.28, '#a8471a');
  podium.addColorStop(.37, '#8a331b');
  podium.addColorStop(1, '#43152f');
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#0F172A');
  grad.addColorStop(1, '#1E1B4B');
  const cone = ctx.createRadialGradient(w * 0.5, 20, 10, w * 0.5, 130, 260);
  cone.addColorStop(0, 'rgba(250, 204, 21, 0.25)');
  cone.addColorStop(1, 'rgba(250, 204, 21, 0)');

  let rafId = 0;
  const start = performance.now();
  let last = start;

  const draw = (now: number) => {
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    const t = still ? 0 : (now - start) / 1000;

    if (!document.hidden) {
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
      if (biome) {
        const sky = assetLoader.getBiomeBackgroundLayer(biome, 'sky');
        if (sky) {
          ctx.globalAlpha = .68;
          ctx.drawImage(sky, 0, -60, w, w / 2);
          ctx.globalAlpha = 1;
        }
      }
      ctx.fillStyle = cone;
      ctx.fillRect(0, 0, w, h);

      for (let i = 0; i < confetti.length; i++) {
        const c = confetti[i];
        if (!still) c.y = (c.y + c.vy * dt) % h;
        if (!still) c.x = (c.x + c.vx * dt + w) % w;
        const flutter = Math.max(1.5, Math.abs(Math.cos(t * 5 + c.phase)) * c.size);
        ctx.fillStyle = c.color;
        ctx.fillRect(c.x - c.size * 0.5, c.y - flutter * 0.25, c.size, flutter * 0.5);
      }

      ctx.fillStyle = podium;
      ctx.strokeStyle = '#1a1a1a';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(w * 0.14, 150, w * 0.72, 48, 12);
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = '#ffd856';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(w * .14 + 4, 154, w * .72 - 8, 40, 8);
      ctx.stroke();
      ctx.fillStyle = '#ffe476';
      ctx.textAlign = 'center';
      ctx.font = 'bold 19px system-ui, sans-serif';
      ctx.fillText('★   ★   ★', w / 2, 187);
      ctx.fillRect(w * .18, 179, w * .21, 2);
      ctx.fillRect(w * .61, 179, w * .21, 2);

      portraits?.beginFrame();
      const survivors = summary.survivorSkins;
      if (survivors.length > 0) {
        const spacing = Math.min(110, (w * 0.6) / Math.max(1, survivors.length));
        const startX = w * 0.5 - ((survivors.length - 1) * spacing) / 2;
        survivors.forEach((s, idx) => {
          WormRenderer.drawWorm(ctx, {
            x: startX + idx * spacing,
            y: 119,
            facing: idx % 2 === 0 ? 1 : -1,
            aimAngle: 0.3,
            skinId: s.skinId,
            hdSprite: portraits?.get(s.skinId, false, true),
            animState: 'victory',
            walkCycle: 0,
            slopeAngle: 0,
            hp: 100,
            maxHp: 100,
            isCharging: false,
            airSpinAngle: 0,
            time: t + idx * 0.35,
            scale: Math.min(2.15, spacing / 45),
            teamColor: summary.winnerColor ?? '#FACC15',
            name: s.name,
            showOverhead: false,
          });
        });
      } else {
        ctx.font = '900 22px ui-rounded, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#F8FAFC';
        ctx.fillText('¡Nadie sobrevivió al apocalipsis!', w * 0.5, 118);
      }

      ctx.restore();
    }
    // Even a still needs a few draws for the staggered HD portrait decodes.
    if (document.hidden || (still ? now - start < 300 : t < 20)) {
      rafId = requestAnimationFrame(draw);
    }
  };

  draw(start);
  return () => {
    cancelAnimationFrame(rafId);
    portraits?.clear();
  };
}
