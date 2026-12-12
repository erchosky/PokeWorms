import { assetLoader } from '../AssetLoader';
import { finishedObject } from '../spriteFinish';

const finishes = {
  rare_weapon: ['#efb0ff', '#a13fee', '#431470', '#ffd057'],
  weather: ['#adfaff', '#178ddb', '#193d93', '#ffe871'],
  held_item: ['#a1ffe5', '#14ad9d', '#095362', '#afffee'],
};
type Treasure = keyof typeof finishes;
const cache = new Map<Treasure, HTMLCanvasElement>();

function bakeChest(kind: Treasure): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 144;
  const g = canvas.getContext('2d')!;
  g.scale(4, 4);
  g.translate(18, 19);
  const [light, mid, dark, accent] = finishes[kind];
  const ink = '#12162f';
  const bevel = (x: number, y: number, w: number, h: number, radius: number, a: string, b: string) => {
    const grad = g.createLinearGradient(x, y, x, y + h);
    grad.addColorStop(0, a);
    grad.addColorStop(1, b);
    g.fillStyle = grad;
    g.strokeStyle = ink;
    g.lineWidth = 1.4;
    g.beginPath();
    g.roundRect(x, y, w, h, radius);
    g.fill();
    g.stroke();
  };
  bevel(-14, -8, 28, 20, 3, mid, dark);
  bevel(-15, -13, 30, 12, 4, light, mid);
  g.fillStyle = '#ffffffab';
  g.fillRect(-11, -11.8, 22, 1.3);
  for (const x of [-12, 8]) {
    bevel(x, -13, 4, 25, 1.6, '#fffacb', '#a56a38');
    g.fillStyle = ink;
    g.fillRect(x, -2, 4, 2);
    g.fillRect(x + 1.2, 7, 1.6, 1.6);
  }
  g.beginPath();
  g.arc(0, 0, 8, 0, Math.PI * 2);
  g.fillStyle = dark;
  g.fill();
  g.strokeStyle = ink;
  g.lineWidth = 3;
  g.stroke();
  g.strokeStyle = accent;
  g.lineWidth = 1.5;
  g.stroke();
  g.fillStyle = accent;
  if (kind === 'held_item') {
    bevel(-4.6, -3.4, 9.2, 9, 2.4, light, mid);
    g.fillStyle = '#faffec';
    g.fillRect(-3, 1, 6, 1);
    g.strokeStyle = accent;
    g.beginPath();
    g.arc(0, -3.3, 2, Math.PI, 2 * Math.PI);
    g.stroke();
  } else {
    const path = kind === 'weather' ? 'M1 -6 L-5 1 H-1 L-2 6 L5 -1 H1 L3 -6Z'
      : 'M0 -6 L2 -2 L6 -2 L3 1 L4 5 L0 3 L-4 5 L-3 1 L-6 -2 L-2 -2Z';
    g.fill(new Path2D(path));
  }
  cache.set(kind, canvas);
  return canvas;
}

export function drawTreasure(ctx: CanvasRenderingContext2D, kind: Treasure, time: number): void {
  const art = assetLoader.getCrate(kind);
  if (art) {
    // Illustrated crate, same footprint as the other crates (base on the ground line at y = 12)
    ctx.drawImage(finishedObject(art), -15, -18, 30, 30);
  } else {
    const chest = cache.get(kind) ?? bakeChest(kind);
    ctx.drawImage(chest, -18, -19, 36, 36);
  }
  const glint = Math.max(0, Math.cos(time * 3)) ** 6;
  if (glint < 0.02) return;
  ctx.save();
  ctx.translate(10, -12);
  ctx.scale(glint, glint);
  ctx.fillStyle = '#fffde4';
  ctx.beginPath();
  ctx.moveTo(-6, 0);
  ctx.quadraticCurveTo(0, 0, 0, -7);
  ctx.quadraticCurveTo(0, 0, 6, 0);
  ctx.quadraticCurveTo(0, 0, 0, 7);
  ctx.quadraticCurveTo(0, 0, -6, 0);
  ctx.fill();
  ctx.restore();
}
