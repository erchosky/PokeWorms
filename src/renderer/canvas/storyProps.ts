import type { GameEngine } from '../../engine/GameEngine';
import type { StoryProp } from '../../engine/story/StoryRuntime';
import { WORM_HALF_H } from '../../engine/types';
import { assetLoader } from '../AssetLoader';
import { finishedObject } from '../spriteFinish';

/**
 * Story mode props, drawn in Canvas 2D after the worms (a cage's bars cover its prisoner) so the
 * same art works with and without WebGL. Each objective prop carries a bouncing marker that
 * stays readable at the default camera distance.
 */

const OUTLINE = '#141416';
const LIME = '#A3E635';

function marker(ctx: CanvasRenderingContext2D, x: number, y: number, t: number, color: string, label: string): void {
  const bob = Math.sin(t * 4.2) * 4;
  ctx.save();
  ctx.translate(x, y + bob);
  ctx.beginPath();
  ctx.moveTo(-9, -12);
  ctx.lineTo(9, -12);
  ctx.lineTo(0, 0);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 2.5;
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.fill();
  ctx.font = '900 11px Nunito, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.lineWidth = 3.5;
  ctx.strokeText(label, 0, -17);
  ctx.fillStyle = '#F7FEE7';
  ctx.fillText(label, 0, -17);
  ctx.restore();
}

function drawCage(ctx: CanvasRenderingContext2D, p: StoryProp, t: number): void {
  const w = 50;
  const h = 56;
  const dmg = 1 - p.hp / Math.max(1, p.maxHp);
  const cageImg = assetLoader.getStoryProp(dmg > 0.01 ? 'cage_damaged' : 'cage');
  ctx.save();
  ctx.translate(p.x, p.y);
  if (cageImg && cageImg.naturalWidth > 0) {
    const drawH = 62;
    const drawW = (drawH * cageImg.naturalWidth) / Math.max(1, cageImg.naturalHeight);
    // Subtle translucent interior tint so the captive worm reads clearly behind the illustrated bars
    ctx.fillStyle = 'rgba(132, 204, 22, 0.10)';
    ctx.beginPath();
    ctx.roundRect(-drawW * 0.42, -drawH * 0.88, drawW * 0.84, drawH * 0.82, 14);
    ctx.fill();
    ctx.drawImage(finishedObject(cageImg), -drawW * 0.5, -drawH + 2, drawW, drawH);
    if (p.hitFlash > 0) {
      ctx.globalAlpha = Math.min(0.65, p.hitFlash * 3);
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.roundRect(-drawW * 0.48, -drawH, drawW * 0.96, drawH, 10);
      ctx.fill();
    }
    ctx.restore();
    marker(ctx, p.x, p.y - drawH - 46, t, LIME, '¡LIBÉRALO!');
    return;
  }
  // Base plank
  ctx.fillStyle = '#7C4A1E';
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.roundRect(-w / 2 - 4, -7, w + 8, 9, 3);
  ctx.fill();
  ctx.stroke();
  // Back glass tint so the prisoner reads as "inside"
  ctx.fillStyle = 'rgba(132, 204, 22, 0.13)';
  ctx.beginPath();
  ctx.moveTo(-w / 2, -7);
  ctx.lineTo(-w / 2, -h + 16);
  ctx.quadraticCurveTo(0, -h - 12, w / 2, -h + 16);
  ctx.lineTo(w / 2, -7);
  ctx.closePath();
  ctx.fill();
  // Bars (bent where it has been hit)
  const bars = 6;
  for (let i = 0; i < bars; i++) {
    const bx = -w / 2 + (i * w) / (bars - 1);
    const bend = dmg > 0.01 && (i === 2 || i === 3) ? (i === 2 ? -1 : 1) * dmg * 7 : 0;
    const topY = -h + 16 - Math.sin((i / (bars - 1)) * Math.PI) * 22;
    ctx.beginPath();
    ctx.moveTo(bx, -7);
    ctx.quadraticCurveTo(bx + bend, (-7 + topY) / 2, bx, topY);
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.strokeStyle = '#A8A29E';
    ctx.lineWidth = 2.4;
    ctx.stroke();
  }
  // Dome and ring
  ctx.beginPath();
  ctx.moveTo(-w / 2, -h + 16);
  ctx.quadraticCurveTo(0, -h - 12, w / 2, -h + 16);
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 6;
  ctx.stroke();
  ctx.strokeStyle = '#D6D3D1';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, -h - 4, 5, 0, Math.PI * 2);
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 2.5;
  ctx.stroke();
  // Gloomworm padlock
  ctx.fillStyle = LIME;
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(-7, -30, 14, 12, 3);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, -30, 4.5, Math.PI, 0);
  ctx.stroke();
  ctx.fillStyle = '#BE123C';
  ctx.fillRect(-1.5, -26, 3, 5);
  if (p.hitFlash > 0) {
    ctx.globalAlpha = Math.min(0.7, p.hitFlash * 3);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(-w / 2 - 4, -h - 10, w + 8, h + 10);
  }
  ctx.restore();
  // Above the prisoner's name tag so both stay readable
  marker(ctx, p.x, p.y - h - 52, t, LIME, '¡LIBÉRALO!');
}

function drawEffigy(ctx: CanvasRenderingContext2D, p: StoryProp, t: number): void {
  const sway = Math.sin(t * 1.6 + p.x * 0.01) * 0.05;
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(sway);
  // Post
  ctx.fillStyle = '#92400E';
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.roundRect(-4, -26, 8, 26, 2);
  ctx.fill();
  ctx.stroke();
  // Straw head shaped like Gloomworm
  ctx.fillStyle = '#65A30D';
  ctx.beginPath();
  ctx.ellipse(0, -36, 15, 13, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // Red bandana
  ctx.fillStyle = '#E11D48';
  ctx.beginPath();
  ctx.moveTo(-15, -40);
  ctx.quadraticCurveTo(0, -48, 15, -40);
  ctx.lineTo(14, -35);
  ctx.quadraticCurveTo(0, -42, -14, -35);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(14, -38);
  ctx.lineTo(22, -33 + Math.sin(t * 6) * 2);
  ctx.lineTo(19, -40);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Angry eyes and grin
  ctx.fillStyle = '#FEF08A';
  for (const ex of [-5.5, 5.5]) {
    ctx.beginPath();
    ctx.ellipse(ex, -33, 3, 2.2, ex < 0 ? 0.35 : -0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(-6, -27);
  ctx.quadraticCurveTo(0, -23, 6, -27);
  ctx.lineWidth = 2;
  ctx.stroke();
  // Straw tufts
  ctx.strokeStyle = '#FDE68A';
  ctx.lineWidth = 1.6;
  for (let i = -2; i <= 2; i++) {
    ctx.beginPath();
    ctx.moveTo(i * 4, -24);
    ctx.lineTo(i * 5.5, -18);
    ctx.stroke();
  }
  ctx.restore();
  marker(ctx, p.x, p.y - 58, t, '#FACC15', 'EFIGIE');
}

function drawSprout(ctx: CanvasRenderingContext2D, p: StoryProp, t: number, bossX: number | null, bossY: number | null): void {
  // Healing vine to the guardian: explains at a glance why the sprout matters
  if (bossX !== null && bossY !== null) {
    ctx.save();
    ctx.setLineDash([10, 9]);
    ctx.lineDashOffset = -t * 40;
    ctx.strokeStyle = 'rgba(74, 222, 128, 0.55)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - 18);
    const midX = (p.x + bossX) / 2;
    const midY = Math.min(p.y, bossY) - 90;
    ctx.quadraticCurveTo(midX, midY, bossX, bossY);
    ctx.stroke();
    ctx.restore();
  }
  const pulse = 0.5 + Math.sin(t * 5 + p.x) * 0.5;
  ctx.save();
  ctx.translate(p.x, p.y);
  const glow = ctx.createRadialGradient(0, -14, 2, 0, -14, 30);
  glow.addColorStop(0, `rgba(134, 239, 172, ${(0.35 + pulse * 0.3).toFixed(3)})`);
  glow.addColorStop(1, 'rgba(134, 239, 172, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, -14, 30, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 2.2;
  // Stem
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(-4, -12, 0, -24);
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.strokeStyle = '#16A34A';
  ctx.lineWidth = 3;
  ctx.stroke();
  // Leaves
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(0, -16 - (side > 0 ? 6 : 0));
    ctx.rotate(side * (0.7 + Math.sin(t * 3 + side) * 0.08));
    ctx.fillStyle = '#4ADE80';
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(side * 9, 0, 10, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  // Bud
  ctx.fillStyle = '#F472B6';
  ctx.beginPath();
  ctx.arc(0, -27, 5.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 2;
  ctx.stroke();
  if (p.hitFlash > 0) {
    ctx.globalAlpha = Math.min(0.7, p.hitFlash * 3);
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(0, -16, 18, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  marker(ctx, p.x, p.y - 50, t, '#4ADE80', 'BROTE');
}

/** Phase-1 leaf armour around the guardian: a rotating ring of leaves. */
function drawLeafArmour(ctx: CanvasRenderingContext2D, x: number, y: number, t: number): void {
  const r = 34;
  ctx.save();
  ctx.translate(x, y - 6);
  const glow = ctx.createRadialGradient(0, 0, r * 0.4, 0, 0, r * 1.25);
  glow.addColorStop(0, 'rgba(34, 197, 94, 0)');
  glow.addColorStop(0.75, 'rgba(34, 197, 94, 0.18)');
  glow.addColorStop(1, 'rgba(34, 197, 94, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.25, 0, Math.PI * 2);
  ctx.fill();
  const leaves = 9;
  for (let i = 0; i < leaves; i++) {
    const a = (i / leaves) * Math.PI * 2 + t * 0.9;
    ctx.save();
    ctx.translate(Math.cos(a) * r, Math.sin(a) * r * 0.92);
    ctx.rotate(a + Math.PI / 2);
    ctx.fillStyle = i % 2 === 0 ? '#22C55E' : '#4ADE80';
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.ellipse(0, 0, 8, 4.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

export function drawStoryLayer(
  ctx: CanvasRenderingContext2D,
  engine: GameEngine,
  t: number,
  alpha: number,
  viewMinX: number,
  viewMaxX: number,
): void {
  const story = engine.story;
  if (!story) return;
  let bossX: number | null = null;
  let bossY: number | null = null;
  for (const w of engine.worms) {
    if (!w.alive || !story.isBoss(w.id)) continue;
    bossX = w.prevX + (w.x - w.prevX) * alpha;
    bossY = w.prevY + (w.y - w.prevY) * alpha;
    if (story.bossShieldActive()) drawLeafArmour(ctx, bossX, bossY - (1.38 - 1) * WORM_HALF_H, t);
  }
  for (const p of story.props) {
    if (!p.alive || p.hidden) continue;
    if (p.x < viewMinX - 80 || p.x > viewMaxX + 80) continue;
    if (p.kind === 'cage') drawCage(ctx, p, t);
    else if (p.kind === 'effigy') drawEffigy(ctx, p, t);
    else drawSprout(ctx, p, t, bossX, bossY);
  }
}
