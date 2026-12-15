import { isPerfectPower, PERFECT_MAX, PERFECT_MIN, releasePower } from '../../engine/charge';
import type { GameEngine } from '../../engine/GameEngine';
import type { WormEntity } from '../../engine/types';

/** Screen-space readout anchored below the stamina bar. The gold gate is
 * visible even before charging reaches it, including on small touch screens. */
export function drawChargeGauge(
  ctx: CanvasRenderingContext2D, engine: GameEngine, worm: WormEntity, vw: number, vh: number, uiScale: number,
) {
  const cam = engine.camera;
  const power = releasePower(worm.chargeRatio, engine.remoteControlled);
  const perfect = isPerfectPower(power);
  const accent = perfect ? '#ffdd49' : power > PERFECT_MAX ? '#ff876c' : '#63ebff';
  const scale = Math.min(1.45, Math.max(1, uiScale));
  const wx = worm.prevX + (worm.x - worm.prevX) * engine.renderAlpha;
  const wy = worm.prevY + (worm.y - worm.prevY) * engine.renderAlpha;
  const sx = (wx - cam.x) * cam.zoom + vw * .5 + cam.shakeOffsetX;
  const sy = (wy - cam.y) * cam.zoom + vh * .5 + cam.shakeOffsetY;
  if (sx < 0 || sx > vw || sy < 0 || sy > vh) return;
  const margin = 66 * scale;
  const x = Math.max(margin, Math.min(vw - margin, sx));
  const y = sy + 26 * cam.zoom + 19 * scale;
  ctx.save();
  ctx.translate(Math.round(x), Math.round(y));
  ctx.scale(scale, scale);
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.roundRect(-59, -16, 118, 32, [8, 8, 12, 12]);
  ctx.fillStyle = '#06122bf5';
  ctx.fill();
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = '#020b21';
  ctx.stroke();
  ctx.strokeStyle = accent;
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.font = '1000 12px Nunito, system-ui, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#e0f2fe';
  ctx.textAlign = 'left';
  ctx.fillText(`${Math.round(worm.aimAngle * 180 / Math.PI)}°`, -49, -6);
  ctx.textAlign = 'right';
  ctx.fillStyle = accent;
  ctx.fillText(`${perfect ? '★ ' : ''}${Math.round(power * 100)}%`, 49, -6);
  ctx.fillStyle = '#304260';
  ctx.fillRect(-49, 3, 98, 6);
  ctx.fillStyle = accent;
  ctx.fillRect(-49, 3, 98 * power, 6);
  ctx.fillStyle = '#ffffff88';
  ctx.fillRect(-49, 3, 98 * power, 2);
  const gate = -49 + PERFECT_MIN * 98;
  const span = (PERFECT_MAX - PERFECT_MIN) * 98;
  ctx.fillStyle = perfect ? '#fff399' : '#ffbd2855';
  ctx.fillRect(gate, 1, span, 10);
  ctx.strokeStyle = '#ffdb35';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(gate, 1, span, 10);
  ctx.fillStyle = '#fff';
  ctx.fillRect(-50 + 98 * power, 1, 2, 10);
  ctx.restore();
}
