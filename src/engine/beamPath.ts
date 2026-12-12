import { TERRAIN_ROCK, TerrainMask } from './TerrainMask';

// Shared by the aiming preview and the actual beam. Soft ground is penetrable.
export function beamReach(terrain: TerrainMask, x: number, y: number, ux: number, uy: number, max: number) {
  for (let d = 16; d <= max; d += 6) {
    const px = x + ux * d;
    const py = y + uy * d;
    if (!terrain.inBounds(px, py) || terrain.get(px, py) === TERRAIN_ROCK) return d;
  }
  return max;
}
