import type { GameEngine } from '../../engine/GameEngine';
import type { StoryMark, StoryProp } from '../../engine/story/StoryRuntime';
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

/**
 * Soft round glows are baked once into small sprites and stamped with drawImage. Building a
 * radial gradient per prop per frame (plus one per light in dark rooms) was the bulk of this
 * layer's work; the stamp keeps the same look and costs one blit.
 */
const GLOW_SIZE = 128;
const glowSprites = new Map<string, HTMLCanvasElement | null>();

function glowSprite(key: string, inner: number, stops: readonly (readonly [number, string])[]): HTMLCanvasElement | null {
  const cached = glowSprites.get(key);
  if (cached !== undefined) return cached;
  let sprite: HTMLCanvasElement | null = null;
  if (typeof document !== 'undefined') {
    sprite = document.createElement('canvas');
    sprite.width = GLOW_SIZE;
    sprite.height = GLOW_SIZE;
    const g = sprite.getContext('2d');
    if (g) {
      const h = GLOW_SIZE / 2;
      const grad = g.createRadialGradient(h, h, h * inner, h, h, h);
      for (const [at, color] of stops) grad.addColorStop(at, color);
      g.fillStyle = grad;
      g.fillRect(0, 0, GLOW_SIZE, GLOW_SIZE);
    } else {
      sprite = null;
    }
  }
  glowSprites.set(key, sprite);
  return sprite;
}

/** Stamps a baked glow centred on (x, y) with radii rx/ry, faded by `alpha`. */
function drawGlow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rx: number,
  ry: number,
  key: string,
  inner: number,
  stops: readonly (readonly [number, string])[],
  alpha = 1,
): void {
  const sprite = glowSprite(key, inner, stops);
  if (!sprite || alpha <= 0) return;
  const prev = ctx.globalAlpha;
  ctx.globalAlpha = prev * Math.min(1, alpha);
  ctx.drawImage(sprite, x - rx, y - ry, rx * 2, ry * 2);
  ctx.globalAlpha = prev;
}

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
  const img = assetLoader.getStoryProp('effigy');
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(sway);
  if (img && img.naturalWidth > 0) {
    const drawH = 60;
    const drawW = (drawH * img.naturalWidth) / Math.max(1, img.naturalHeight);
    ctx.drawImage(finishedObject(img), -drawW * 0.5, -drawH + 2, drawW, drawH);
    if (p.hitFlash > 0) {
      ctx.globalAlpha = Math.min(0.65, p.hitFlash * 3);
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.roundRect(-drawW * 0.45, -drawH, drawW * 0.9, drawH, 8);
      ctx.fill();
    }
    ctx.restore();
    marker(ctx, p.x, p.y - drawH - 6, t, '#FACC15', 'EFIGIE');
    return;
  }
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
  drawGlow(ctx, 0, -14, 30, 30, 'sprout', 2 / 30, [[0, 'rgba(134, 239, 172, 1)'], [1, 'rgba(134, 239, 172, 0)']], 0.35 + pulse * 0.3);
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
  drawGlow(ctx, 0, 0, r * 1.25, r * 1.25, 'green-ring', 0.4 / 1.25, [
    [0, 'rgba(34, 197, 94, 0)'],
    [0.75, 'rgba(34, 197, 94, 0.18)'],
    [1, 'rgba(34, 197, 94, 0)'],
  ]);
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

function drawFlag(ctx: CanvasRenderingContext2D, p: StoryProp, t: number): void {
  const wave = Math.sin(t * 5 + p.x * 0.02);
  const img = assetLoader.getStoryProp(p.lit ? 'flag_lit' : 'flag');
  ctx.save();
  ctx.translate(p.x, p.y);
  if (img && img.naturalWidth > 0) {
    const drawH = 72;
    const drawW = (drawH * img.naturalWidth) / Math.max(1, img.naturalHeight);
    if (p.lit) {
      drawGlow(ctx, drawW * 0.35, -drawH * 0.72, 42, 42, 'yellow', 0.05, [[0, 'rgba(250, 204, 21, 1)'], [1, 'rgba(250, 204, 21, 0)']], 0.45);
    }
    ctx.rotate(wave * 0.02);
    // Pole sits near the left edge of the trimmed flag art; anchor pole base at x = 0.
    ctx.drawImage(finishedObject(img), -drawW * 0.16, -drawH + 2, drawW, drawH);
    ctx.restore();
    if (!p.lit) marker(ctx, p.x, p.y - drawH - 12, t, LIME, p.label ? p.label.toUpperCase() : 'META');
    return;
  }
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, -64);
  ctx.stroke();
  ctx.strokeStyle = '#E7E5E4';
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.fillStyle = p.lit ? '#FACC15' : LIME;
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(1, -62);
  ctx.quadraticCurveTo(18, -60 + wave * 4, 36, -56 + wave * 2);
  ctx.quadraticCurveTo(18, -48 + wave * 3, 1, -42);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  if (p.lit) {
    drawGlow(ctx, 18, -52, 40, 40, 'yellow', 0.05, [[0, 'rgba(250, 204, 21, 1)'], [1, 'rgba(250, 204, 21, 0)']], 0.45);
  }
  ctx.restore();
  if (!p.lit) marker(ctx, p.x, p.y - 82, t, LIME, p.label ? p.label.toUpperCase() : 'META');
}

function drawCandle(ctx: CanvasRenderingContext2D, p: StoryProp, t: number): void {
  const img = assetLoader.getStoryProp(p.lit ? 'candle_lit' : 'candle');
  ctx.save();
  ctx.translate(p.x, p.y);
  if (p.lit) {
    const r = 70 + Math.sin(t * 9) * 4;
    drawGlow(ctx, 0, -34, r, r, 'candle', 0.03, [[0, 'rgba(253, 186, 116, 1)'], [1, 'rgba(253, 186, 116, 0)']], 0.55);
  }
  if (img && img.naturalWidth > 0) {
    // Lit candle includes the tall flame above the wick, so scale slightly taller to match the wax body.
    const drawH = p.lit ? 56 : 44;
    const drawW = (drawH * img.naturalWidth) / Math.max(1, img.naturalHeight);
    ctx.drawImage(finishedObject(img), -drawW * 0.5, -drawH + 2, drawW, drawH);
    ctx.restore();
    if (!p.lit) marker(ctx, p.x, p.y - 54, t, '#FB923C', 'VELA');
    return;
  }
  // Holder
  ctx.fillStyle = '#57534E';
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.roundRect(-11, -6, 22, 6, 2);
  ctx.fill();
  ctx.stroke();
  // Wax
  ctx.fillStyle = '#F5F5F4';
  ctx.beginPath();
  ctx.roundRect(-6, -30, 12, 25, 3);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(0, -30);
  ctx.lineTo(0, -35);
  ctx.stroke();
  if (p.lit) {
    const flick = Math.sin(t * 13) * 1.5;
    ctx.fillStyle = '#FB923C';
    ctx.beginPath();
    ctx.moveTo(0, -48 + flick);
    ctx.quadraticCurveTo(6, -38, 0, -33);
    ctx.quadraticCurveTo(-6, -38, 0, -48 + flick);
    ctx.fill();
    ctx.fillStyle = '#FEF08A';
    ctx.beginPath();
    ctx.ellipse(0, -37, 2, 3.5, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  if (!p.lit) marker(ctx, p.x, p.y - 52, t, '#FB923C', 'VELA');
}

function drawBell(ctx: CanvasRenderingContext2D, p: StoryProp, t: number, isNext: boolean): void {
  const swing = p.lit ? Math.sin(t * 6) * 0.25 : Math.sin(t * 1.5 + p.x) * 0.04;
  const img = assetLoader.getStoryProp('bell');
  ctx.save();
  ctx.translate(p.x, p.y);
  if (img && img.naturalWidth > 0) {
    const drawH = 60;
    const drawW = (drawH * img.naturalWidth) / Math.max(1, img.naturalHeight);
    if (p.lit) {
      drawGlow(ctx, 0, -drawH * 0.5, 42, 42, 'yellow', 0.05, [[0, 'rgba(250, 204, 21, 1)'], [1, 'rgba(250, 204, 21, 0)']], 0.42);
      ctx.rotate(Math.sin(t * 8) * 0.035);
    }
    ctx.drawImage(finishedObject(img), -drawW * 0.5, -drawH + 2, drawW, drawH);
    ctx.restore();
    ctx.save();
    ctx.font = '900 13px Nunito, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 4;
    ctx.strokeStyle = OUTLINE;
    ctx.fillStyle = p.lit ? '#FACC15' : '#FDE68A';
    ctx.strokeText(String(p.order ?? '?'), p.x, p.y - drawH - 4);
    ctx.fillText(String(p.order ?? '?'), p.x, p.y - drawH - 4);
    ctx.restore();
    if (isNext) marker(ctx, p.x, p.y - drawH - 22, t, '#FACC15', `TOCA LA ${p.order}`);
    return;
  }
  // Frame
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(-16, 0);
  ctx.lineTo(-16, -50);
  ctx.lineTo(16, -50);
  ctx.lineTo(16, 0);
  ctx.stroke();
  ctx.strokeStyle = '#78716C';
  ctx.lineWidth = 2.6;
  ctx.stroke();
  ctx.translate(0, -48);
  ctx.rotate(swing);
  ctx.fillStyle = p.lit ? '#FACC15' : '#B45309';
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(-11, 26);
  ctx.quadraticCurveTo(-11, 4, 0, 3);
  ctx.quadraticCurveTo(11, 4, 11, 26);
  ctx.lineTo(13, 29);
  ctx.lineTo(-13, 29);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#1C1917';
  ctx.beginPath();
  ctx.arc(0, 30, 2.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  // Number badge: the melody order
  ctx.save();
  ctx.font = '900 13px Nunito, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.lineWidth = 4;
  ctx.strokeStyle = OUTLINE;
  ctx.fillStyle = p.lit ? '#FACC15' : '#FDE68A';
  ctx.strokeText(String(p.order ?? '?'), p.x, p.y - 56);
  ctx.fillText(String(p.order ?? '?'), p.x, p.y - 56);
  ctx.restore();
  if (isNext) marker(ctx, p.x, p.y - 74, t, '#FACC15', `TOCA LA ${p.order}`);
}

function drawLever(ctx: CanvasRenderingContext2D, p: StoryProp, t: number): void {
  const img = assetLoader.getStoryProp('lever');
  ctx.save();
  ctx.translate(p.x, p.y);
  if (img && img.naturalWidth > 0) {
    const drawH = 54;
    const drawW = (drawH * img.naturalWidth) / Math.max(1, img.naturalHeight);
    if (p.lit) {
      drawGlow(ctx, drawW * 0.22, -drawH * 0.78, 28, 28, 'sprout', 0.08, [[0, 'rgba(74, 222, 128, 1)'], [1, 'rgba(74, 222, 128, 0)']], 0.55);
      // Mirror horizontally when pulled so the handle visibly throws from left to right.
      ctx.scale(-1, 1);
    }
    ctx.drawImage(finishedObject(img), -drawW * 0.5, -drawH + 2, drawW, drawH);
    ctx.restore();
    if (!p.lit) marker(ctx, p.x, p.y - drawH - 6, t, '#FDE68A', 'PALANCA');
    return;
  }
  ctx.fillStyle = '#78716C';
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.roundRect(-14, -12, 28, 12, 3);
  ctx.fill();
  ctx.stroke();
  ctx.save();
  ctx.translate(0, -10);
  ctx.rotate(p.lit ? 0.75 : -0.75);
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, -28);
  ctx.stroke();
  ctx.strokeStyle = '#A8A29E';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = p.lit ? '#4ADE80' : '#EF4444';
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, -30, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
  ctx.restore();
  if (!p.lit) marker(ctx, p.x, p.y - 56, t, '#FDE68A', 'PALANCA');
}

function drawBellows(ctx: CanvasRenderingContext2D, p: StoryProp, t: number): void {
  const pump = Math.sin(t * 4 + p.x) * 3;
  const dmg = 1 - p.hp / Math.max(1, p.maxHp);
  ctx.save();
  ctx.translate(p.x, p.y);
  drawGlow(ctx, 22, -18, 34, 34, 'orange', 2 / 34, [[0, 'rgba(251, 146, 60, 1)'], [1, 'rgba(251, 146, 60, 0)']], 0.6);
  ctx.fillStyle = '#7C2D12';
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(-24, -6);
  ctx.lineTo(-24, -34 - pump);
  ctx.lineTo(14, -22);
  ctx.lineTo(14, -14);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = '#FDBA74';
  ctx.lineWidth = 1.5;
  for (let i = 1; i <= 3; i++) {
    const x = -24 + i * 9;
    ctx.beginPath();
    ctx.moveTo(x, -8);
    ctx.lineTo(x, -32 - pump * (1 - i / 4) + i * 3);
    ctx.stroke();
  }
  ctx.fillStyle = '#44403C';
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(14, -21, 16, 6, 2);
  ctx.fill();
  ctx.stroke();
  if (dmg > 0.01) {
    ctx.strokeStyle = '#FDE68A';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-18, -12);
    ctx.lineTo(-10, -22);
    ctx.lineTo(-4, -16);
    ctx.stroke();
  }
  if (p.hitFlash > 0) {
    ctx.globalAlpha = Math.min(0.7, p.hitFlash * 3);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(-26, -38, 58, 38);
  }
  ctx.restore();
  marker(ctx, p.x, p.y - 58, t, '#FB923C', 'FUELLE');
}

function drawMark(ctx: CanvasRenderingContext2D, m: StoryMark, t: number): void {
  const pulse = 0.5 + Math.sin(t * 6) * 0.5;
  ctx.save();
  ctx.translate(m.x, m.y);
  // Reach of the blast: dashed ring on the ground
  ctx.setLineDash([8, 7]);
  ctx.lineDashOffset = -t * 30;
  ctx.lineWidth = 2.5;
  if (m.style === 'lava') {
    ctx.strokeStyle = `rgba(251, 146, 60, ${(0.55 + pulse * 0.4).toFixed(3)})`;
    ctx.beginPath();
    ctx.ellipse(0, -4, m.r, m.r * 0.35, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    drawGlow(ctx, 0, -6, m.r * 0.8, m.r * 0.8, 'eruption', 0.04, [[0, 'rgba(253, 224, 71, 1)'], [1, 'rgba(239, 68, 68, 0)']], 0.55 + pulse * 0.35);
    ctx.strokeStyle = '#FDE047';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-m.r * 0.6, -2);
    ctx.lineTo(-m.r * 0.25, -6);
    ctx.lineTo(-m.r * 0.05, 0);
    ctx.lineTo(m.r * 0.3, -7);
    ctx.lineTo(m.r * 0.6, -2);
    ctx.stroke();
  } else if (m.style === 'rock') {
    ctx.strokeStyle = 'rgba(214, 211, 209, 0.75)';
    ctx.beginPath();
    ctx.ellipse(0, -4, m.r, m.r * 0.35, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = `rgba(10, 10, 10, ${(0.3 + pulse * 0.2).toFixed(3)})`;
    ctx.beginPath();
    ctx.ellipse(0, -4, m.r * 0.8, m.r * 0.26, 0, 0, Math.PI * 2);
    ctx.fill();
    const bob = Math.sin(t * 3) * 5;
    ctx.fillStyle = '#78716C';
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-12, -128 + bob);
    ctx.lineTo(4, -140 + bob);
    ctx.lineTo(15, -124 + bob);
    ctx.lineTo(6, -110 + bob);
    ctx.lineTo(-10, -114 + bob);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (m.style === 'burrow') {
    ctx.setLineDash([]);
    for (let i = 0; i < 3; i++) {
      const k = ((t * 0.9 + i / 3) % 1);
      ctx.strokeStyle = `rgba(180, 83, 9, ${(1 - k).toFixed(3)})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(0, -4, m.r * k, m.r * k * 0.35, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else if (m.style === 'turret') {
    ctx.setLineDash([]);
    const spin = t * 1.5;
    ctx.strokeStyle = `rgba(244, 63, 94, ${(0.6 + pulse * 0.4).toFixed(3)})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, -20, 22, 0, Math.PI * 2);
    ctx.stroke();
    for (let i = 0; i < 4; i++) {
      const a = spin + (i * Math.PI) / 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 14, -20 + Math.sin(a) * 14);
      ctx.lineTo(Math.cos(a) * 30, -20 + Math.sin(a) * 30);
      ctx.stroke();
    }
  } else {
    // Boss's next island: rising bubbles
    ctx.setLineDash([]);
    for (let i = 0; i < 6; i++) {
      const k = (t * 0.6 + i / 6) % 1;
      const bx = Math.sin(i * 2.3 + t) * 16;
      ctx.strokeStyle = `rgba(125, 211, 252, ${(1 - k).toFixed(3)})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(bx, -10 - k * 70, 3 + k * 4, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  ctx.restore();
  const label = m.style === 'lava' ? '¡GRIETA!' : m.style === 'rock' ? '¡ROCAS!' : m.style === 'burrow' ? '¡TEMBLOR!' : m.style === 'turret' ? '¡TORRETA!' : 'PRÓXIMO SALTO';
  const color = m.style === 'lava' ? '#FB923C' : m.style === 'rock' ? '#D6D3D1' : m.style === 'burrow' ? '#D97706' : m.style === 'turret' ? '#FB7185' : '#7DD3FC';
  marker(ctx, m.x, m.y - (m.style === 'rock' ? 150 : 44), t, color, label);
}

/** Magma armour: a cracked orange shell that shrinks as the armour wears off. */
function drawMagmaArmour(ctx: CanvasRenderingContext2D, x: number, y: number, t: number): void {
  ctx.save();
  ctx.translate(x, y - 6);
  const r = 36 + Math.sin(t * 3) * 1.5;
  drawGlow(ctx, 0, 0, r * 1.2, r * 1.2, 'orange-ring', 0.5 / 1.2, [
    [0, 'rgba(249, 115, 22, 0)'],
    [0.8, 'rgba(249, 115, 22, 0.28)'],
    [1, 'rgba(249, 115, 22, 0)'],
  ]);
  ctx.strokeStyle = '#EA580C';
  ctx.lineWidth = 3;
  ctx.setLineDash([12, 6]);
  ctx.lineDashOffset = t * 12;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

/** Ghostly aura of the real boss in a dark room (the shadows have none). */
function drawTrueGlow(ctx: CanvasRenderingContext2D, x: number, y: number, t: number): void {
  const r = 46 + Math.sin(t * 4) * 4;
  drawGlow(ctx, x, y - 8, r, r, 'true-boss', 4 / 46, [[0, 'rgba(192, 132, 252, 1)'], [1, 'rgba(192, 132, 252, 0)']], 0.55);
}

const PORTAL_COLORS = ['#22D3EE', '#E879F9', '#FACC15', '#4ADE80'];

function drawPortal(ctx: CanvasRenderingContext2D, p: StoryProp, t: number, color: string): void {
  ctx.save();
  ctx.translate(p.x, p.y - 26);
  drawGlow(ctx, 0, 0, 30, 34, `portal-${color}`, 4 / 34, [[0, `${color}ff`], [1, `${color}00`]], 0.8);
  ctx.lineWidth = 4;
  ctx.strokeStyle = OUTLINE;
  ctx.beginPath();
  ctx.ellipse(0, 0, 18, 26, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.5;
  ctx.stroke();
  for (let i = 0; i < 3; i++) {
    const a = t * 3 + (i * Math.PI * 2) / 3;
    ctx.strokeStyle = `${color}aa`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, 0, 12 - i * 3, 18 - i * 4, 0, a, a + Math.PI * 1.2);
    ctx.stroke();
  }
  ctx.restore();
}

function drawBomb(ctx: CanvasRenderingContext2D, p: StoryProp, t: number): void {
  const urgent = p.lit || (p.timer ?? 99) <= 1;
  const pulse = urgent ? 1 + Math.sin(t * 14) * 0.08 : 1;
  ctx.save();
  ctx.translate(p.x, p.y - 14);
  ctx.scale(pulse, pulse);
  // Reach of the blast
  ctx.setLineDash([6, 6]);
  ctx.lineDashOffset = -t * 20;
  ctx.strokeStyle = urgent ? 'rgba(244, 63, 94, 0.8)' : 'rgba(253, 230, 138, 0.45)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(0, 12, 85, 28, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = '#1C1917';
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(0, 0, 14, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.beginPath();
  ctx.arc(-5, -5, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#A8A29E';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(6, -11);
  ctx.quadraticCurveTo(12, -22, 18, -20);
  ctx.stroke();
  const spark = 3 + Math.sin(t * 20) * 1.5;
  ctx.fillStyle = '#FDE047';
  ctx.beginPath();
  ctx.arc(18, -20, spark, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  // Rounds left
  const label = p.lit ? '¡YA!' : p.timer !== undefined ? String(Math.max(0, p.timer)) : '';
  if (label) {
    ctx.save();
    ctx.font = '900 14px Nunito, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 4;
    ctx.strokeStyle = OUTLINE;
    ctx.fillStyle = urgent ? '#FB7185' : '#FDE68A';
    ctx.strokeText(label, p.x, p.y - 40);
    ctx.fillText(label, p.x, p.y - 40);
    ctx.restore();
  }
}

function drawZone(ctx: CanvasRenderingContext2D, p: StoryProp, t: number, held: number, need: number): void {
  const color = p.lit ? '#4ADE80' : '#FACC15';
  ctx.save();
  ctx.translate(p.x, p.y - 4);
  const glow = ctx.createRadialGradient(0, 0, 10, 0, 0, p.radius);
  glow.addColorStop(0, `${color}00`);
  glow.addColorStop(0.85, `${color}33`);
  glow.addColorStop(1, `${color}00`);
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.ellipse(0, 0, p.radius, p.radius * 0.32, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.setLineDash([12, 8]);
  ctx.lineDashOffset = -t * 25;
  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(0, 0, p.radius, p.radius * 0.32, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
  marker(ctx, p.x, p.y - 80, t, color, `ZONA ${held}/${need}`);
}

function drawTurret(ctx: CanvasRenderingContext2D, p: StoryProp, t: number, target: StoryMark | undefined): void {
  const aim = target ? Math.atan2(target.y - 20 - (p.y - 30), target.x - p.x) : -Math.PI / 2 + Math.sin(t) * 0.4;
  const dmg = 1 - p.hp / Math.max(1, p.maxHp);
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.fillStyle = '#57534E';
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(-20, 0);
  ctx.lineTo(-14, -24);
  ctx.lineTo(14, -24);
  ctx.lineTo(20, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.save();
  ctx.translate(0, -30);
  ctx.rotate(aim);
  ctx.fillStyle = '#44403C';
  ctx.beginPath();
  ctx.roundRect(0, -5, 30, 10, 3);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
  ctx.fillStyle = '#7F1D1D';
  ctx.beginPath();
  ctx.arc(0, -30, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = target ? '#F43F5E' : '#FCA5A5';
  ctx.beginPath();
  ctx.arc(0, -30, 4 + (target ? Math.sin(t * 10) : 0), 0, Math.PI * 2);
  ctx.fill();
  if (dmg > 0.01) {
    ctx.strokeStyle = '#FDE68A';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-10, -6);
    ctx.lineTo(-3, -16);
    ctx.lineTo(4, -10);
    ctx.stroke();
  }
  if (p.hitFlash > 0) {
    ctx.globalAlpha = Math.min(0.7, p.hitFlash * 3);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(-22, -42, 44, 42);
  }
  ctx.restore();
  marker(ctx, p.x, p.y - 62, t, '#FB7185', 'TORRETA');
}

function drawSpring(ctx: CanvasRenderingContext2D, p: StoryProp, t: number): void {
  ctx.save();
  ctx.translate(p.x, p.y - 2);
  const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, p.radius);
  glow.addColorStop(0, 'rgba(94, 234, 212, 0.55)');
  glow.addColorStop(1, 'rgba(94, 234, 212, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.ellipse(0, 0, p.radius, p.radius * 0.3, 0, 0, Math.PI * 2);
  ctx.fill();
  for (let i = 0; i < 4; i++) {
    const k = (t * 0.7 + i / 4) % 1;
    ctx.strokeStyle = `rgba(204, 251, 241, ${(0.7 * (1 - k)).toFixed(3)})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(Math.sin(i * 2.1) * 30, -8 - k * 50, 2 + k * 3, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
  marker(ctx, p.x, p.y - 64, t, '#5EEAD4', 'MANANTIAL');
}

/** Hazard stripes where the board will crumble at the end of the round. */
function drawErosion(ctx: CanvasRenderingContext2D, x: number, t: number, top: number, bottom: number): void {
  ctx.save();
  const pulse = 0.35 + Math.sin(t * 5) * 0.15;
  const g = ctx.createLinearGradient(x - 40, 0, x + 40, 0);
  g.addColorStop(0, 'rgba(244, 63, 94, 0)');
  g.addColorStop(0.5, `rgba(244, 63, 94, ${pulse.toFixed(3)})`);
  g.addColorStop(1, 'rgba(244, 63, 94, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(x - 40, top, 80, bottom - top);
  ctx.strokeStyle = 'rgba(254, 205, 211, 0.8)';
  ctx.lineWidth = 2;
  ctx.setLineDash([14, 10]);
  ctx.lineDashOffset = -t * 40;
  ctx.beginPath();
  ctx.moveTo(x, top);
  ctx.lineTo(x, bottom);
  ctx.stroke();
  ctx.restore();
}

/** Toxic gas: a purple haze from its line down to the bottom of the view. */
function drawGas(ctx: CanvasRenderingContext2D, level: number, t: number, viewMinX: number, viewMaxX: number, bottom: number): void {
  if (level >= bottom) return;
  ctx.save();
  const g = ctx.createLinearGradient(0, level - 30, 0, level + 140);
  g.addColorStop(0, 'rgba(192, 132, 252, 0)');
  g.addColorStop(0.25, 'rgba(168, 85, 247, 0.38)');
  g.addColorStop(1, 'rgba(88, 28, 135, 0.55)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(viewMinX, bottom);
  for (let x = viewMinX; x <= viewMaxX + 40; x += 40) {
    ctx.lineTo(x, level + Math.sin(x * 0.012 + t * 1.6) * 7);
  }
  ctx.lineTo(viewMaxX + 40, bottom);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(233, 213, 255, 0.55)';
  ctx.lineWidth = 2;
  ctx.setLineDash([10, 14]);
  ctx.lineDashOffset = -t * 30;
  ctx.beginPath();
  for (let x = viewMinX; x <= viewMaxX + 40; x += 40) {
    const y = level + Math.sin(x * 0.012 + t * 1.6) * 7;
    if (x === viewMinX) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.restore();
}

/** Golden halo over the worm you escort. */
function drawVipHalo(ctx: CanvasRenderingContext2D, x: number, y: number, t: number): void {
  ctx.save();
  ctx.translate(x, y - 58 + Math.sin(t * 3) * 2);
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.ellipse(0, 0, 13, 4.5, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = '#FACC15';
  ctx.lineWidth = 2.6;
  ctx.stroke();
  ctx.font = '900 10px Nunito, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.lineWidth = 3;
  ctx.strokeStyle = OUTLINE;
  ctx.fillStyle = '#FDE68A';
  ctx.strokeText('PROTEGIDO', 0, -9);
  ctx.fillText('PROTEGIDO', 0, -9);
  ctx.restore();
}

/** Reused every frame for the portal pair colours (no per-frame Map). */
const portalColorScratch = new Map<string, string>();

/**
 * A buried fossil shows through the rock as a brief twinkle every few seconds: enough to notice
 * that something is there, not a target painted on the map.
 */
function drawFossilGlint(ctx: CanvasRenderingContext2D, x: number, y: number, t: number): void {
  const phase = (t % 2.6) / 2.6;
  if (phase > 0.28) return;
  const k = Math.sin((phase / 0.28) * Math.PI);
  const r = 5 + 7 * k;
  ctx.save();
  ctx.globalAlpha = 0.85 * k;
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = '#FDE68A';
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.quadraticCurveTo(x, y, x, y + r);
  ctx.quadraticCurveTo(x, y, x - r, y);
  ctx.quadraticCurveTo(x, y, x, y - r);
  ctx.fill();
  ctx.globalAlpha = 0.35 * k;
  ctx.beginPath();
  ctx.arc(x, y, r * 1.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export function drawStoryLayer(
  ctx: CanvasRenderingContext2D,
  engine: GameEngine,
  t: number,
  alpha: number,
  viewMinX: number,
  viewMaxX: number,
  viewMaxY = Infinity,
): void {
  const story = engine.story;
  if (!story) return;
  const fossil = story.fossil;
  if (fossil && !fossil.found && fossil.x > viewMinX - 40 && fossil.x < viewMaxX + 40) drawFossilGlint(ctx, fossil.x, fossil.y, t);
  if (Number.isFinite(story.gasLevel)) drawGas(ctx, story.gasLevel, t, viewMinX, viewMaxX, Math.min(viewMaxY, 1100));
  for (const w of engine.worms) {
    if (!w.alive || !story.isVip(w.id)) continue;
    drawVipHalo(ctx, w.prevX + (w.x - w.prevX) * alpha, w.prevY + (w.y - w.prevY) * alpha, t);
  }
  const edges = story.erosionNext();
  if (edges) {
    const top = 100;
    const bottom = Math.min(viewMaxY, 1080);
    if (edges.left > viewMinX - 60) drawErosion(ctx, edges.left, t, top, bottom);
    if (edges.right < viewMaxX + 60) drawErosion(ctx, edges.right, t, top, bottom);
  }
  const zoneGoal = story.level.objectives.find((o) => o.kind === 'hold_zone');
  const zoneNeed = zoneGoal && zoneGoal.kind === 'hold_zone' ? zoneGoal.rounds : 0;
  const portalColor = portalColorScratch;
  portalColor.clear();
  let portalPairs = 0;
  for (const p of story.props) {
    if (p.kind !== 'portal' || portalColor.has(p.id)) continue;
    const color = PORTAL_COLORS[portalPairs++ % PORTAL_COLORS.length];
    portalColor.set(p.id, color);
    if (p.pair) portalColor.set(p.pair, color);
  }
  let bossX: number | null = null;
  let bossY: number | null = null;
  for (const w of engine.worms) {
    if (!w.alive || !story.isBoss(w.id)) continue;
    bossX = w.prevX + (w.x - w.prevX) * alpha;
    bossY = w.prevY + (w.y - w.prevY) * alpha - (1.38 - 1) * WORM_HALF_H;
    if (story.bossShieldActive()) drawLeafArmour(ctx, bossX, bossY, t);
    if (story.bossArmorActive()) drawMagmaArmour(ctx, bossX, bossY, t);
    if (story.darkness > 0) drawTrueGlow(ctx, bossX, bossY, t);
  }
  for (const m of story.marks) {
    if (m.x < viewMinX - 120 || m.x > viewMaxX + 120) continue;
    drawMark(ctx, m, t);
  }
  let nextBell = Infinity;
  for (const p of story.props) if (p.kind === 'bell' && !p.lit && (p.order ?? Infinity) < nextBell) nextBell = p.order ?? Infinity;
  for (const p of story.props) {
    if (!p.alive || p.hidden) continue;
    if (p.x < viewMinX - 80 || p.x > viewMaxX + 80) continue;
    switch (p.kind) {
      case 'cage':
        drawCage(ctx, p, t);
        break;
      case 'effigy':
        drawEffigy(ctx, p, t);
        break;
      case 'sprout':
        drawSprout(ctx, p, t, bossX, bossY);
        break;
      case 'flag':
        drawFlag(ctx, p, t);
        break;
      case 'candle':
        drawCandle(ctx, p, t);
        break;
      case 'bell':
        drawBell(ctx, p, t, p.order === nextBell);
        break;
      case 'lever':
        drawLever(ctx, p, t);
        break;
      case 'bellows':
        drawBellows(ctx, p, t);
        break;
      case 'portal':
        drawPortal(ctx, p, t, portalColor.get(p.id) ?? PORTAL_COLORS[0]);
        break;
      case 'bomb':
        drawBomb(ctx, p, t);
        break;
      case 'zone':
        drawZone(ctx, p, t, story.zoneRounds, zoneNeed);
        break;
      case 'turret':
        drawTurret(ctx, p, t, story.marks.find((m) => m.owner === p.id));
        break;
      case 'spring':
        drawSpring(ctx, p, t);
        break;
    }
  }
}

let darkCanvas: HTMLCanvasElement | null = null;
const DARK_SCALE = 0.25;
const LIGHT_STOPS = [
  [0, 'rgba(0, 0, 0, 1)'],
  [1, 'rgba(0, 0, 0, 0)'],
] as const;

/**
 * Dark rooms: a low-resolution darkness layer over the view with soft holes around every light
 * (your worms, lit candles, shots, foes that just attacked). Drawn in world space before the
 * particles, so explosions and floating numbers stay readable.
 */
export function drawStoryDarkness(
  ctx: CanvasRenderingContext2D,
  engine: GameEngine,
  viewMinX: number,
  viewMinY: number,
  viewMaxX: number,
  viewMaxY: number,
): void {
  const story = engine.story;
  if (!story || story.darkness <= 0 || typeof document === 'undefined') return;
  const vw = Math.max(1, viewMaxX - viewMinX);
  const vh = Math.max(1, viewMaxY - viewMinY);
  const w = Math.max(8, Math.ceil(vw * DARK_SCALE));
  const h = Math.max(8, Math.ceil(vh * DARK_SCALE));
  darkCanvas ??= document.createElement('canvas');
  if (darkCanvas.width !== w || darkCanvas.height !== h) {
    darkCanvas.width = w;
    darkCanvas.height = h;
  }
  const dc = darkCanvas.getContext('2d');
  if (!dc) return;
  dc.globalCompositeOperation = 'source-over';
  dc.clearRect(0, 0, w, h);
  dc.fillStyle = 'rgba(6, 3, 14, 0.94)';
  dc.fillRect(0, 0, w, h);
  dc.globalCompositeOperation = 'destination-out';
  for (const l of story.lightSources()) {
    const x = (l.x - viewMinX) * DARK_SCALE;
    const y = (l.y - viewMinY) * DARK_SCALE;
    const r = l.r * DARK_SCALE;
    if (x < -r || y < -r || x > w + r || y > h + r) continue;
    drawGlow(dc, x, y, r, r, 'light', 0.35, LIGHT_STOPS);
  }
  dc.globalCompositeOperation = 'source-over';
  const smoothing = ctx.imageSmoothingEnabled;
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(darkCanvas, viewMinX, viewMinY, vw, vh);
  ctx.imageSmoothingEnabled = smoothing;
}
