import type { StoryTerrainDef } from '../../data/story/storyTypes';
import { TERRAIN_EARTH, TERRAIN_ICE, TERRAIN_ROCK, TerrainMask } from '../TerrainMask';
import { INITIAL_WATER_LEVEL, WORLD_HEIGHT, WORLD_WIDTH } from '../types';

/** Cosine interpolation keeps hand-placed control points smooth without overshooting them. */
function cosineLerp(a: number, b: number, t: number): number {
  const f = (1 - Math.cos(t * Math.PI)) * 0.5;
  return a + (b - a) * f;
}

/** Surface height of a polyline at world x (only valid between its first and last point). */
export function polylineSurfaceY(points: readonly (readonly [number, number])[], wx: number): number {
  for (let i = 0; i < points.length - 1; i++) {
    const [x0, y0] = points[i];
    const [x1, y1] = points[i + 1];
    if (wx >= x0 && wx <= x1) return cosineLerp(y0, y1, (wx - x0) / Math.max(1, x1 - x0));
  }
  return points[points.length - 1][1];
}

/**
 * Builds a story level's hand-made terrain: smoothed islands down to the sea bed, floating
 * slabs, indestructible rock anchors and carved hollows. Deterministic (no RNG): the same level
 * always produces the same mask, which keeps retries and tests reproducible.
 */
export function generateStoryTerrain(mask: TerrainMask, def: StoryTerrainDef): void {
  mask.clear();
  const w = mask.width;
  const h = mask.height;
  const sx = w / WORLD_WIDTH;
  const sy = h / WORLD_HEIGHT;
  const bottomY = Math.min(h - 1, Math.floor((INITIAL_WATER_LEVEL + 90) * sy));

  for (const island of def.islands) {
    const pts = [...island.points].sort((a, b) => a[0] - b[0]);
    if (pts.length < 2) continue;
    const shore = island.shore ?? 110;
    const first = pts[0];
    const last = pts[pts.length - 1];
    const fromX = Math.max(0, first[0] - shore);
    const toX = Math.min(WORLD_WIDTH - 1, last[0] + shore);
    for (let px = Math.floor(fromX * sx); px <= Math.ceil(toX * sx) && px < w; px++) {
      const wx = px / sx;
      let surface: number;
      if (wx < first[0]) {
        const d = (first[0] - wx) / shore;
        surface = first[1] + d * d * 420;
      } else if (wx > last[0]) {
        const d = (wx - last[0]) / shore;
        surface = last[1] + d * d * 420;
      } else {
        surface = polylineSurfaceY(pts, wx);
      }
      // Gentle organic ripple so long flats never look ruled
      surface += Math.sin(wx * 0.021) * 2.2 + Math.sin(wx * 0.0067 + 1.7) * 3.4;
      const startY = Math.max(0, Math.floor(surface * sy));
      for (let y = startY; y <= bottomY; y++) mask.data[y * w + px] = TERRAIN_EARTH;
    }
  }

  for (const p of def.platforms ?? []) {
    const material = p.rock ? TERRAIN_ROCK : p.ice ? TERRAIN_ICE : TERRAIN_EARTH;
    const r = Math.min(p.h * 0.5, 14);
    const x0 = Math.floor((p.x - p.w / 2) * sx);
    const x1 = Math.ceil((p.x + p.w / 2) * sx);
    const y0 = Math.floor((p.y - p.h / 2) * sy);
    const y1 = Math.ceil((p.y + p.h / 2) * sy);
    for (let y = Math.max(0, y0); y <= Math.min(h - 1, y1); y++) {
      for (let x = Math.max(0, x0); x <= Math.min(w - 1, x1); x++) {
        // Rounded ends and a slightly tapered underside read as a natural ledge
        const dxEdge = Math.min(x - x0, x1 - x) / sx;
        const dyTop = (y - y0) / sy;
        if (dxEdge < r && dyTop > dxEdge * 1.2 + 2) continue;
        mask.data[y * w + x] = material;
      }
    }
  }

  for (const c of def.hollows ?? []) carveDisc(mask, c.x * sx, c.y * sy, c.r * sx, 0);
  for (const c of def.rocks ?? []) carveDisc(mask, c.x * sx, c.y * sy, c.r * sx, TERRAIN_ROCK);
}

function carveDisc(mask: TerrainMask, cx: number, cy: number, r: number, value: number): void {
  const w = mask.width;
  const h = mask.height;
  const r2 = r * r;
  for (let y = Math.max(0, Math.floor(cy - r)); y <= Math.min(h - 1, Math.ceil(cy + r)); y++) {
    for (let x = Math.max(0, Math.floor(cx - r)); x <= Math.min(w - 1, Math.ceil(cx + r)); x++) {
      const dx = x - cx;
      const dy = y - cy;
      if (dx * dx + dy * dy <= r2) mask.data[y * w + x] = value;
    }
  }
}
