import type { BiomeId } from '../../data/biomes';
import type { TimeOfDay } from '../../engine/types';
import type { GameEngine } from '../../engine/GameEngine';
import { TERRAIN_WOOD } from '../../engine/TerrainMask';

const palettes = {
  kanto_meadow: ['#ffed97', '#427b28', '#cdf346'],
  viridian_ruins: ['#8bffcc', '#166541', '#83ee5f'],
  cerulean_caverns: ['#4de9ff', '#475cc6', '#66fffa'],
  seafoam_islands: ['#a8feff', '#388dd1', '#ffffff'],
  lavender_tower: ['#dd91ff', '#663695', '#fd97ff'],
  cinnabar_volcano: ['#ff7134', '#b73428', '#ffbc45'],
};

// All coordinates here are decorative. Nothing is written back to the physics mask.
export class UltraScene {
  private shadow?: CanvasRenderingContext2D;
  private silhouette?: CanvasRenderingContext2D;
  private softener?: CanvasRenderingContext2D;
  private version = -1;
  private minerals?: { water: number; paths: Path2D[] };
  private anchors: { x: number; y: number; size: number }[] = [];

  static bakeSky(ctx: CanvasRenderingContext2D, id: BiomeId, time: TimeOfDay, width: number, height: number) {
    const hue = time === 'night' ? '#9ebaff' : palettes[id][0];
    const hot = id === 'cinnabar_volcano';
    ctx.save();
    ctx.scale(width, height);
    const edge = ctx.createRadialGradient(.5, .47, .24, .5, .47, .73);
    edge.addColorStop(0, '#0f134000');
    edge.addColorStop(1, '#080d4390');
    ctx.fillStyle = edge;
    ctx.fillRect(0, 0, 1, 1);
    ctx.globalCompositeOperation = 'lighter';
    // Feathered shafts pass between the distant scenery and the playable plane.
    const origin = hot ? .77 : .32;
    ctx.translate(origin, hot ? 1.15 : -.15);
    ctx.scale(1, hot ? -1 : 1);
    for (let i = 0; i < 7; i++) {
      const slant = (i - 3) * .17 + .026 * Math.sin(i * 5.2);
      ctx.save();
      ctx.transform(1, 0, slant, 1, slant * .18, 0);
      const w = i % 2 ? .025 : .103;
      const ray = ctx.createLinearGradient(-w, 0, w, 0);
      ray.addColorStop(0, hue + '00');
      ray.addColorStop(.58, hue + (i % 2 ? '0c' : '19'));
      ray.addColorStop(1, hue + '00');
      ctx.fillStyle = ray;
      ctx.fillRect(-w, 0, w * 2, 1.2);
      ctx.restore();
    }
    ctx.restore();
  }

  shore(ctx: CanvasRenderingContext2D, engine: GameEngine, terrain: HTMLCanvasElement,
    version: number, x: number, y: number, w: number, h: number) {
    const mask = engine.terrain;
    const quarter = () => {
      const c = document.createElement('canvas');
      c.width = Math.ceil(mask.width / 4);
      c.height = Math.ceil(mask.height / 4);
      return c.getContext('2d') ?? undefined;
    };
    this.shadow ??= quarter();
    this.silhouette ??= quarter();
    const g = this.shadow;
    const s = this.silhouette;
    if (!g || !s) return;
    if (version !== this.version) {
      this.version = version;
      this.minerals = undefined;
      s.globalCompositeOperation = 'copy';
      s.drawImage(terrain, 0, 0, s.canvas.width, s.canvas.height);
      s.globalCompositeOperation = 'source-in';
      s.fillStyle = '#090f36';
      s.fillRect(0, 0, s.canvas.width, s.canvas.height);
      // Pass through an eighth of the size and back: enlarged 4-8x on screen, the quarter-size
      // silhouette showed its pixels as blocks along every slope.
      const soft = this.softener ??= document.createElement('canvas').getContext('2d') ?? undefined;
      if (soft) {
        const w = soft.canvas.width = Math.ceil(s.canvas.width / 2);
        const h = soft.canvas.height = Math.ceil(s.canvas.height / 2);
        soft.imageSmoothingQuality = s.imageSmoothingQuality = 'medium';
        soft.drawImage(s.canvas, 0, 0, w, h);
        s.globalCompositeOperation = 'copy';
        s.drawImage(soft.canvas, 0, 0, s.canvas.width, s.canvas.height);
      }
      // Both drop shadows share one colour, so stacking them here once replaces two
      // full-screen blends per frame. Offsets stay on whole quarter-resolution pixels
      // (8,16 and 4,8 world px): Chrome snaps fractional unscaled draws.
      g.clearRect(0, 0, g.canvas.width, g.canvas.height);
      g.globalAlpha = .26;
      g.drawImage(s.canvas, 2, 4);
      g.globalAlpha = .42;
      g.drawImage(s.canvas, 1, 2);
      g.globalAlpha = 1;
      this.anchors.length = 0;
      for (let i = 16; i < mask.width; i += 23 + (i % 13)) {
        const surface = mask.findSurfaceY(i);
        if (surface === null || mask.get(i, surface) === TERRAIN_WOOD ||
          !mask.isSolid(i - 4, surface + 4) || !mask.isSolid(i + 4, surface + 4)) continue;
        this.anchors.push({ x: i, y: surface, size: 7 + (i * 13 % 15) });
      }
    }
    ctx.save();
    // This is a soft quarter-resolution alpha mask. Bicubic enlargement costs
    // far more than bilinear with no extra detail.
    ctx.imageSmoothingQuality = 'medium';
    ctx.drawImage(g.canvas, x / 4, y / 4, w / 4, h / 4, x, y, w, h);
    const id = engine.config.biome;
    const lush = id === 'viridian_ruins' || id === 'kanto_meadow';
    const [, dark, light] = palettes[id];
    if (!lush && typeof Path2D !== 'undefined') {
      // Static world-space geometry. Canvas clips it as the camera moves.
      // An explosion invalidates it via visualVersion, flooding via waterLevel.
      if (this.minerals?.water !== engine.waterLevel) {
        const paths = [new Path2D(), new Path2D()];
        for (const a of this.anchors) {
          if (a.y > engine.waterLevel) continue;
          traceCluster(paths[0], a, false, false, 0);
          traceCluster(paths[1], a, true, false, 0);
        }
        this.minerals = { water: engine.waterLevel, paths };
      }
      ctx.fillStyle = dark;
      ctx.fill(this.minerals.paths[0]);
      ctx.fillStyle = light;
      ctx.fill(this.minerals.paths[1]);
    } else {
      const bottom = Math.min(engine.waterLevel, y + h + 25);
      for (let pass = 0; pass < 2; pass++) {
        ctx.fillStyle = pass ? light : dark;
        ctx.beginPath();
        for (const a of this.anchors) {
          if (a.x < x - 30 || a.x > x + w + 30 || a.y < y || a.y > bottom) continue;
          const sway = lush ? Math.sin(engine.elapsedTime * 2 + a.x * .024) * 3 + engine.wind * .045 : 0;
          traceCluster(ctx, a, pass === 1, lush, sway);
        }
        ctx.fill();
      }
    }
    ctx.restore();
  }

  dispose() {
    if (this.shadow) {
      this.shadow.canvas.width = 0;
      this.shadow.canvas.height = 0;
      this.shadow = undefined;
    }
    if (this.silhouette) {
      this.silhouette.canvas.width = 0;
      this.silhouette.canvas.height = 0;
      this.silhouette = undefined;
    }
    if (this.softener) {
      this.softener.canvas.width = this.softener.canvas.height = 0;
      this.softener = undefined;
    }
    this.anchors.length = 0;
    this.minerals = undefined;
    this.version = -1;
  }
}

function traceCluster(
  path: CanvasPath, a: { x: number; y: number; size: number },
  lit: boolean, lush: boolean, sway: number,
) {
  for (let j = -1; j <= 1; j++) {
    const base = a.x + j * 4;
    const tip = base + j * 6 + sway;
    const top = a.y - a.size * (j ? .45 + (a.x + j * 5) % 9 * .035 : 1);
    path.moveTo(base - (lit ? 2 : 4), a.y + 2);
    if (lush) {
      path.quadraticCurveTo(base - 4, top + 2, tip, top);
      path.quadraticCurveTo(base + (lit ? -1 : 4), top + 5, base + (lit ? 0 : 4), a.y + 2);
    } else {
      path.lineTo(tip - 3, top + 4);
      path.lineTo(tip, top);
      path.lineTo(tip + (lit ? 0 : 4), top + 3);
      path.lineTo(base + (lit ? 0 : 5), a.y + 2);
    }
    path.closePath();
  }
}
