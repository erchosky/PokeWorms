import { TerrainMask } from '../TerrainMask';

const WARM_ROUNDS = 3;

/**
 * Runs the terrain-breaking code (crater, beam, connectivity flood and chunk extraction) on a
 * throwaway copy of the match's own terrain, so V8 has compiled it for this map's shape before
 * the first real blast. Measured on an M5: the first blast of a session went from ~0.9 ms carve +
 * ~2.4 ms extraction to ~0.2 + ~0.3 ms. A synthetic map did not help: the hot loops depend on the
 * real islands and caverns. Costs ~10 ms, so call it while the match is loading, never per tick.
 * The source mask is only read. Returns how long it took (ms).
 */
export function warmUpTerrainCode(source: TerrainMask): number {
  const t0 = performance.now();
  const copy = new TerrainMask(source.width, source.height);
  const cx = source.width >> 1;
  const cy = Math.round(source.height * 0.55);
  for (let round = 0; round < WARM_ROUNDS; round++) {
    copy.data.set(source.data);
    copy.anchorCells.set(source.anchorCells);
    copy.hasCustomAnchors = source.hasCustomAnchors;
    copy.primeCoarseConnectivity();
    copy.carveCircle(cx, cy, 40, round === 1);
    copy.extractDetachedChunks(cx, cy, 40, 360, 8);
    copy.carveBeam(cx - 300, cy - 40, cx + 300, cy + 40, 14, round === 2);
    copy.extractDetachedChunks(cx, cy, 40, 360, 8);
  }
  return performance.now() - t0;
}
