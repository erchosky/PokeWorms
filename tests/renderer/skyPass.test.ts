import { expect, it } from 'vitest';
import { BIOMES } from '../../src/data/biomes';
import { PRNG } from '../../src/engine/PRNG';
import { TerrainGenerator } from '../../src/engine/TerrainGenerator';
import { TERRAIN_WOOD, TerrainMask } from '../../src/engine/TerrainMask';

it.each(BIOMES)('keeps both routes and safe starting positions in $id', ({ id }) => {
  const mask = new TerrainMask();
  TerrainGenerator.generate(mask, id, 'sky_pass', 321);
  expect(mask.isSolid(1200, 425)).toBe(true);
  expect(mask.get(1200, 722)).toBe(TERRAIN_WOOD);
  for (let x = 800; x <= 1600; x += 10) expect(mask.isSolid(x, 615)).toBe(false);
  const points = TerrainGenerator.findSpawnPoints(mask, 6, new PRNG(321), 980, [3, 3]);
  expect(points).toHaveLength(6);
  for (const { x, y } of points) {
    expect(mask.isSolid(x, y)).toBe(false);
    expect(y).toBeLessThan(900);
  }
});
