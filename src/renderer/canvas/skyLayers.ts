import { BiomeDef } from '../../data/biomes';
import { TimeOfDay } from '../../engine/types';
import type { CanvasRenderer } from '../CanvasRenderer';

export function ensureCachedSkyAndHills(
  canvasRenderer: CanvasRenderer,
  vw: number,
  vh: number,
  biome: BiomeDef,
  dpr: number = 1,
  timeOfDay: TimeOfDay = 'day',
): void {
  // Bucket sky dimensions to 64px increments so dragging window edges doesn't rebake every resize pixel!
  const rw = Math.max(128, Math.ceil(vw / 64) * 64);
  const rh = Math.max(128, Math.ceil(vh / 64) * 64);
  const effDpr = Math.max(1, Math.min(2, dpr));

  if (
    !canvasRenderer.bgCanvas ||
    canvasRenderer.bgBiomeId !== biome.id ||
    canvasRenderer.bgTimeOfDay !== timeOfDay ||
    canvasRenderer.bgWidth !== rw ||
    canvasRenderer.bgHeight !== rh ||
    Math.abs(canvasRenderer.bgDpr - effDpr) > 0.25
  ) {
    if (!canvasRenderer.bgCanvas) canvasRenderer.bgCanvas = document.createElement('canvas');
    canvasRenderer.bgCanvas.width = Math.round(rw * effDpr);
    canvasRenderer.bgCanvas.height = Math.round(rh * effDpr);
    canvasRenderer.bgBiomeId = biome.id;
    canvasRenderer.bgTimeOfDay = timeOfDay;
    canvasRenderer.bgWidth = rw;
    canvasRenderer.bgHeight = rh;
    canvasRenderer.bgDpr = effDpr;
    const bctx = canvasRenderer.bgCanvas.getContext('2d');
    if (bctx) {
      bctx.setTransform(effDpr, 0, 0, effDpr, 0, 0);
      const skyGrad = bctx.createLinearGradient(0, 0, 0, rh);
      if (timeOfDay === 'night') {
        skyGrad.addColorStop(0, '#070B1E');
        skyGrad.addColorStop(1, '#1E1B4B');
      } else if (timeOfDay === 'dawn') {
        skyGrad.addColorStop(0, '#312E81');
        skyGrad.addColorStop(0.55, '#DB2777');
        skyGrad.addColorStop(1, '#FB923C');
      } else {
        skyGrad.addColorStop(0, biome.skyTop);
        skyGrad.addColorStop(1, biome.skyBottom);
      }
      bctx.fillStyle = skyGrad;
      bctx.fillRect(0, 0, rw, rh);

      if (timeOfDay === 'night') {
        bctx.fillStyle = 'rgba(248, 250, 252, 0.78)';
        for (let s = 0; s < 55; s++) {
          const sx = ((s * 193 + 37) % rw);
          const sy = ((s * 89 + 19) % Math.round(rh * 0.62));
          const sr = (s % 3 === 0) ? 1.8 : 1.1;
          bctx.fillRect(sx, sy, sr, sr);
        }
      }

      if (biome.celestialType === 'sun') {
        const sx = rw * 0.82;
        const sy = rh * 0.18;
        const glow = bctx.createRadialGradient(sx, sy, 12, sx, sy, 90);
        glow.addColorStop(0, '#FEF08A');
        glow.addColorStop(0.45, 'rgba(253, 224, 71, 0.5)');
        glow.addColorStop(1, 'rgba(253, 224, 71, 0)');
        bctx.fillStyle = glow;
        bctx.beginPath();
        bctx.arc(sx, sy, 90, 0, Math.PI * 2);
        bctx.fill();
        bctx.fillStyle = '#FEF9C3';
        bctx.beginPath();
        bctx.arc(sx, sy, 34, 0, Math.PI * 2);
        bctx.fill();
      } else if (biome.celestialType === 'moon') {
        const mx = rw * 0.78;
        const my = rh * 0.2;
        bctx.fillStyle = 'rgba(224, 231, 255, 0.15)';
        bctx.beginPath();
        bctx.arc(mx, my, 68, 0, Math.PI * 2);
        bctx.fill();
        bctx.fillStyle = '#F1F5F9';
        bctx.beginPath();
        bctx.arc(mx, my, 36, 0, Math.PI * 2);
        bctx.fill();
        bctx.fillStyle = '#CBD5E1';
        bctx.beginPath();
        bctx.arc(mx - 10, my - 8, 8, 0, Math.PI * 2);
        bctx.arc(mx + 12, my + 7, 6, 0, Math.PI * 2);
        bctx.arc(mx - 4, my + 12, 4, 0, Math.PI * 2);
        bctx.fill();
      } else if (biome.celestialType === 'smoke_glow') {
        const glow = bctx.createRadialGradient(rw * 0.5, rh * 0.75, 30, rw * 0.5, rh * 0.75, rw * 0.6);
        glow.addColorStop(0, 'rgba(251, 146, 60, 0.35)');
        glow.addColorStop(1, 'rgba(251, 146, 60, 0)');
        bctx.fillStyle = glow;
        bctx.fillRect(0, 0, rw, rh);
      }
    }
  }

  // Compact hill band (~44% of screen height, bucketed to 64px so small resizes never rebake 2048px strips!)
  const targetBandH = Math.max(192, Math.ceil((rh * 0.48) / 64) * 64);
  if (!canvasRenderer.farHillCanvas || canvasRenderer.hillBiomeId !== biome.id || canvasRenderer.hillBandH !== targetBandH) {
    canvasRenderer.hillBiomeId = biome.id;
    canvasRenderer.hillBandH = targetBandH;
    const stripW = 2048;

    const bakeHill = (baseY: number, amp: number, cycles: number, color: string, alpha: number) => {
      const c = document.createElement('canvas');
      c.width = stripW;
      c.height = targetBandH;
      const hctx = c.getContext('2d');
      if (!hctx) return c;
      hctx.globalAlpha = alpha;
      hctx.fillStyle = color;
      hctx.beginPath();
      hctx.moveTo(0, targetBandH);
      for (let x = 0; x <= stripW; x += 24) {
        const theta = (x / stripW) * Math.PI * 2 * cycles;
        const y = baseY + Math.sin(theta) * amp + Math.cos(theta * 2) * (amp * 0.35);
        hctx.lineTo(x, y);
      }
      hctx.lineTo(stripW, targetBandH);
      hctx.closePath();
      hctx.fill();
      return c;
    };

    canvasRenderer.farHillCanvas = bakeHill(targetBandH * 0.32, 58, 2, biome.farHillsColor, 0.55);
    canvasRenderer.midHillCanvas = bakeHill(targetBandH * 0.56, 44, 3, biome.midHillsColor, 0.72);
  }
}

export function drawTiledStrip(
  ctx: CanvasRenderingContext2D,
  strip: HTMLCanvasElement | null,
  vw: number,
  topY: number,
  scrollX: number,
): void {
  if (!strip) return;
  const sw = strip.width;
  const offset = ((scrollX % sw) + sw) % sw;
  let drawX = -offset;
  while (drawX < vw) {
    ctx.drawImage(strip, drawX, topY);
    drawX += sw;
  }
}

export function drawAurora(ctx: CanvasRenderingContext2D, vw: number, vh: number, t: number): void {
  // Lightweight 2-ribbon aurora (narrower stroke + 96px step vs 3x 36px thick strokes!)
  ctx.lineWidth = 18;
  for (let band = 0; band < 2; band++) {
    ctx.strokeStyle =
      band === 0 ? 'rgba(45, 212, 191, 0.24)' : 'rgba(129, 140, 248, 0.2)';
    ctx.beginPath();
    for (let x = 0; x <= vw + 96; x += 96) {
      const y =
        vh * (0.14 + band * 0.08) +
        Math.sin(x * 0.0075 + t * 0.65 + band * 2.1) * 24;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
}
