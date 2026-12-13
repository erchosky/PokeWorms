import type { BiomeId } from '../../data/biomes';
import { TERRAIN_ROCK, TERRAIN_WOOD, type TerrainMask } from '../../engine/TerrainMask';

const motifs = new Map<BiomeId, HTMLCanvasElement>();
const secondary = new Map<BiomeId, HTMLCanvasElement>();
function makeMotif(id: BiomeId, alternate = false): HTMLCanvasElement {
  const tile = document.createElement('canvas');
  tile.width = 64;
  tile.height = 48;
  const g = tile.getContext('2d')!;
  g.scale(2, 2);
  g.translate(16, 21);
  const fill = (color: string, d: string, ink?: string) => {
    const path = new Path2D(d);
    if (ink) {
      g.lineJoin = 'round';
      g.lineWidth = 2;
      g.strokeStyle = ink;
      g.stroke(path);
    }
    g.fillStyle = color;
    g.fill(path);
  };
  if (id === 'kanto_meadow' || id === 'viridian_ruins') {
    fill(id === 'kanto_meadow' ? '#58ae35' : '#1aaa6a',
      'M-8 2 Q-9 -4 -14 -7 Q-8 -7 -5 -4 L-6 -13 Q-1 -9 0 -3 Q3 -13 10 -14 Q5 -8 6 -4 L14 -7 L9 2Z', '#16392b');
    fill('#c4ec44', 'M-7 1 L-11 -6 L-4 -1 L-5 -10 L0 0 L6 -9 L3 1Z');
    if (alternate) {
      // Asymmetric fern blades grow in between the flower clusters.
      fill('#329759', 'M-6 2 Q-15 -4 -13 -14 Q-3 -12 0 -3 Q3 -12 14 -11 Q9 -4 5 1Z', '#0b4536');
      fill('#9cde58', 'M-2 0 Q-10 -6 -11 -12 L-3 -6Z M2 0 Q5 -8 12 -10Z');
    } else if (id === 'kanto_meadow') {
      fill('#fff2c7', 'M-3 -10 Q-10 -14 -4 -15 Q-2 -21 1 -16 Q8 -17 4 -11 Q6 -6 0 -8 Q-5 -5 -3 -10Z', '#624928');
      fill('#ff9c24', 'M-2 -12 a2.5 2.5 0 1 0 5 0 a2.5 2.5 0 1 0 -5 0');
    }
  } else if (id === 'lavender_tower' && alternate) {
    fill('#7952bd', 'M-13 1 Q-12 -6 -5 -6 L-8 -15 L-3 -17 L2 -9 Q9 -10 14 -3 L11 2Z', '#201638');
    fill('#65e9db', 'M-7 -14 L-3 -16 L1 -9 L-4 -5Z M5 -8 L9 -7 L6 -5Z');
  } else if (id === 'lavender_tower') {
    fill('#b4b1f5', 'M-6 2 L-4 -10 H2 L4 2Z', '#281845');
    fill('#9c48cd', 'M-14 -7 Q-5 -26 9 -15 L13 -9 Q7 -5 -14 -7Z', '#271c47');
    fill('#ffe2ff', 'M-7 -11 L-5 -15 L-1 -14 L-2 -11Z M4 -13 L7 -12 L8 -10 L5 -10Z');
  } else {
    const colors = id === 'cinnabar_volcano' ? ['#471e35', '#ea4722', '#ffbc55']
      : id === 'seafoam_islands' ? ['#418cbb', '#a8e7ff', '#ffffff'] : ['#513d9d', '#36cafa', '#adfff8'];
    if (alternate) {
      fill(colors[0], 'M-14 1 L-12 -7 L-3 -12 L2 -7 L7 -8 L14 -3 L13 1Z', '#182240');
      fill(colors[1], 'M-13 0 L-11 -6 L-3 -10 L0 -5 L-3 -1Z M3 -1 L5 -6 L10 -5 L12 0Z');
      fill(colors[2], 'M-11 -6 L-3 -10 L-1 -7 L-7 -5Z M6 -6 L10 -5 L5 -4Z');
    } else {
      fill(colors[0], 'M-10 2 L-12 -9 L-5 -6 L-3 -15 L2 -19 L5 -14 L5 -6 L12 -11 L10 -1 L7 2Z', '#182240');
      fill(colors[1], 'M-9 0 L-11 -8 L-6 -5 L-4 0Z M-4 -3 L-2 -14 L2 -18 L0 0Z M4 0 L7 -6 L11 -9 L8 0Z');
      fill(colors[2], 'M-2 -14 L2 -18 L4 -13 L1 -10Z M-11 -8 L-6 -5 L-8 -3Z M7 -6 L11 -9 L9 -5Z');
    }
  }
  (alternate ? secondary : motifs).set(id, tile);
  return tile;
}

// Draw behind the collision silhouette. Anchor to intact soil only, never on a bridge or blast rim.
export function stampSurface(
  ctx: CanvasRenderingContext2D, mask: TerrainMask, id: BiomeId, scorch: Uint8Array,
  left = 0, top = 0, right = mask.width - 1, bottom = mask.height - 1,
): void {
  const tile = motifs.get(id) ?? makeMotif(id);
  const accent = secondary.get(id) ?? makeMotif(id, true);
  ctx.save();
  ctx.globalCompositeOperation = 'destination-over';
  for (let k = Math.max(0, Math.floor((left - 40) / 48)); k * 48 < right + 16; k++) {
    const x = k * 48 + (k * 73 % 29);
    const y = mask.findSurfaceY(x, 40);
    if (y === null || y < top - 4 || y > bottom + 21) continue;
    const mat = mask.get(x, y);
    if (mat === TERRAIN_WOOD ||
        ((id === 'kanto_meadow' || id === 'viridian_ruins') && mat === TERRAIN_ROCK) ||
        scorch[y * mask.width + x] || !mask.isSolid(x - 5, y + 5) || !mask.isSolid(x + 5, y + 5)) continue;
    const w = 14 + (k * 13 % 18);
    ctx.drawImage((k * 17 % 11) < 5 ? accent : tile, x - w / 2, y + 2 - w * 0.75, w, w * 0.75);
  }
  ctx.restore();
}
