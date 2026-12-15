import { getBiomeById, type BiomeId } from '../../data/biomes';
import { biomeHabitat } from '../biomeHabitat';

/**
 * Seats illustrated scenery (biome props, bushes, puddles) into the painted world instead of
 * pasting them over it: a biome-graded copy of the sprite with ambient occlusion at its base,
 * a soft contact shadow on the ground, and a little ground dressing (grass, snow, ash, pebbles)
 * that grows over the flat bottom edge of the sprite.
 */

export interface GroundProbe {
  findSurfaceY(x: number, startY?: number, maxY?: number): number | null;
}

interface GradedEntry {
  src: CanvasImageSource;
  out: HTMLCanvasElement;
}

const gradedCache = new Map<string, GradedEntry>();

function rgba(c: { r: number; g: number; b: number }, a: number): string {
  return `rgba(${c.r}, ${c.g}, ${c.b}, ${a.toFixed(3)})`;
}

/**
 * Sprite graded into the biome's light: a multiply tint toward the ambient colour plus darker
 * ground contact (at the base, or at the root for ceiling props), optionally feathering away the
 * bottom edge. Cached per biome and sprite;
 * falls back to the original image where no canvas is available (tests, workers).
 */
export function gradedSprite(
  img: HTMLImageElement,
  key: string,
  biomeId: BiomeId,
  ceiling = false,
  featherBase = 0,
): CanvasImageSource {
  const cacheKey = `${biomeId}:${key}:${ceiling ? 'c' : 'g'}:${featherBase}`;
  const hit = gradedCache.get(cacheKey);
  if (hit && hit.src === img) return hit.out;
  if (typeof document === 'undefined' || img.naturalWidth <= 0) return img;

  const w = img.naturalWidth;
  const h = img.naturalHeight;
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const g = out.getContext('2d');
  if (!g) return img;

  const hab = biomeHabitat(biomeId);
  g.drawImage(img, 0, 0);

  // 1) Ambient grade: multiply toward the biome light (warm meadow sun, red volcano, blue cave...)
  g.globalCompositeOperation = 'multiply';
  g.globalAlpha = hab.grade.amount;
  g.fillStyle = `rgb(${hab.grade.r}, ${hab.grade.g}, ${hab.grade.b})`;
  g.fillRect(0, 0, w, h);
  g.globalAlpha = 1;

  // 2) Ground contact: the part touching the ground sits in the soil's shade
  g.globalCompositeOperation = 'source-atop';
  const grad = ceiling
    ? g.createLinearGradient(0, 0, 0, h * 0.4)
    : g.createLinearGradient(0, h, 0, h * 0.5);
  grad.addColorStop(0, rgba(hab.shadow, hab.baseOcclusion));
  grad.addColorStop(1, rgba(hab.shadow, 0));
  g.fillStyle = grad;
  g.fillRect(0, 0, w, h);

  // Keep the sprite's own silhouette (multiply also painted the transparent margin)
  g.globalCompositeOperation = 'destination-in';
  g.drawImage(img, 0, 0);

  // Sprites drawn over the terrain (bushes) dissolve their flat bottom cut instead of ending
  // in a straight edge where the ground falls away beneath them.
  if (featherBase > 0) {
    g.globalCompositeOperation = 'destination-out';
    const fade = g.createLinearGradient(0, h, 0, h * (1 - featherBase));
    fade.addColorStop(0, 'rgba(0, 0, 0, 1)');
    fade.addColorStop(1, 'rgba(0, 0, 0, 0)');
    g.fillStyle = fade;
    g.fillRect(0, h * (1 - featherBase), w, h * featherBase);
  }
  g.globalCompositeOperation = 'source-over';

  gradedCache.set(cacheKey, { src: img, out });
  return out;
}

/** Soft elliptical contact shadow on the ground under a prop or zone. */
export function drawContactShadow(
  ctx: CanvasRenderingContext2D,
  biomeId: BiomeId,
  x: number,
  y: number,
  rx: number,
  ry: number,
  strength = 1,
): void {
  const hab = biomeHabitat(biomeId);
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1, Math.max(0.05, ry / Math.max(1, rx)));
  const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
  grad.addColorStop(0, rgba(hab.shadow, hab.shadow.alpha * strength));
  grad.addColorStop(0.55, rgba(hab.shadow, hab.shadow.alpha * strength * 0.55));
  grad.addColorStop(1, rgba(hab.shadow, 0));
  ctx.fillStyle = grad;
  ctx.fillRect(-rx, -rx, rx * 2, rx * 2);
  ctx.restore();
}

function hash01(n: number): number {
  const s = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
  return s - Math.floor(s);
}

/**
 * Ground dressing over the base of a sprite so its flat bottom edge disappears into the terrain:
 * grass or fern blades, moss, a snow drift, ash or loose pebbles, following the real ground.
 */
export function drawGroundDressing(
  ctx: CanvasRenderingContext2D,
  biomeId: BiomeId,
  ground: GroundProbe | undefined,
  x: number,
  y: number,
  halfWidth: number,
  seed: number,
  sway: number,
): void {
  const hab = biomeHabitat(biomeId);
  const biome = getBiomeById(biomeId);
  const groundAt = (gx: number): number => {
    const found = ground?.findSurfaceY(gx, y - 12, y + 12) ?? null;
    return found === null ? y : found;
  };

  ctx.save();
  ctx.lineCap = 'round';
  switch (hab.dressing) {
    case 'grass':
    case 'fern':
    case 'moss': {
      const fern = hab.dressing === 'fern';
      const moss = hab.dressing === 'moss';
      const count = Math.max(5, Math.round(halfWidth / (moss ? 2.6 : 3.2)));
      for (let i = 0; i < count; i++) {
        const u = (i + hash01(seed + i) * 0.8) / count;
        const bx = x - halfWidth * 1.1 + u * halfWidth * 2.2;
        const by = groundAt(bx) + 2;
        const len = (moss ? 3.5 : fern ? 8 : 6) * (0.65 + hash01(seed * 3 + i) * 0.7);
        const lean = (hash01(seed * 7 + i) - 0.5) * (fern ? 7 : 4) + sway * len * 3;
        ctx.strokeStyle = i % 3 === 0 ? biome.crustTop : biome.crustEdge;
        ctx.lineWidth = moss ? 2.4 : fern ? 1.8 : 1.5;
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.quadraticCurveTo(bx + lean * 0.3, by - len * 0.6, bx + lean, by - len);
        ctx.stroke();
      }
      break;
    }
    case 'snow': {
      // A low drift banked against the base, lit on top
      const left = x - halfWidth * 1.15;
      const steps = 6;
      ctx.beginPath();
      ctx.moveTo(left, groundAt(left) + 3);
      for (let i = 0; i <= steps; i++) {
        const sx = left + (i / steps) * halfWidth * 2.3;
        const bump = Math.sin((i / steps) * Math.PI) * (3 + hash01(seed + i) * 2.5);
        ctx.lineTo(sx, groundAt(sx) + 1 - bump);
      }
      const right = left + halfWidth * 2.3;
      ctx.lineTo(right, groundAt(right) + 4);
      ctx.lineTo(left, groundAt(left) + 4);
      ctx.closePath();
      ctx.fillStyle = biome.crustTop;
      ctx.fill();
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.55)';
      ctx.lineWidth = 1;
      ctx.stroke();
      break;
    }
    case 'ash':
    case 'rubble': {
      const count = Math.max(4, Math.round(halfWidth / 4));
      for (let i = 0; i < count; i++) {
        const u = (i + hash01(seed + i * 5) * 0.9) / count;
        const px = x - halfWidth * 1.05 + u * halfWidth * 2.1;
        const py = groundAt(px) + 1;
        const r = 1.4 + hash01(seed * 11 + i) * 2.2;
        ctx.fillStyle = i % 2 === 0 ? biome.soilDark : biome.soilBase;
        ctx.beginPath();
        ctx.ellipse(px, py - r * 0.5, r * 1.25, r, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = hab.dressing === 'ash' ? 'rgba(251, 146, 60, 0.35)' : 'rgba(186, 230, 253, 0.3)';
        ctx.beginPath();
        ctx.arc(px - r * 0.35, py - r * 0.9, r * 0.35, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
  }
  ctx.restore();
}

/** Ground slope (radians) under a span, for seating sprites on hills instead of level cuts. */
export function groundTilt(
  ground: GroundProbe | undefined,
  x: number,
  y: number,
  halfSpan: number,
  maxTilt = 0.32,
): number {
  if (!ground) return 0;
  const yl = ground.findSurfaceY(x - halfSpan, y - 24, y + 24);
  const yr = ground.findSurfaceY(x + halfSpan, y - 24, y + 24);
  if (yl === null || yr === null) return 0;
  const a = Math.atan2(yr - yl, halfSpan * 2);
  return Math.max(-maxTilt, Math.min(maxTilt, a));
}
