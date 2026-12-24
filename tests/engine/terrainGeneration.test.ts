import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { BIOMES, TOPOGRAPHIES } from '../../src/data/biomes';
import { TerrainGenerator } from '../../src/engine/TerrainGenerator';
import { TerrainMask } from '../../src/engine/TerrainMask';

// A map is only sent as its seed: server, clients, replays and saves must all build the same bytes.
// Changing this hash breaks matches between versions, so it only moves with a deliberate map change.
it('builds the same maps for the same seeds', () => {
  const hash = createHash('sha1');
  const mask = new TerrainMask();
  for (const biome of BIOMES) {
    for (const topo of TOPOGRAPHIES) {
      TerrainGenerator.generate(mask, biome.id, topo.id, 20261224);
      hash.update(mask.data);
    }
  }
  expect(hash.digest('hex')).toMatchInlineSnapshot(`"59621a33b9bb564b6193e658177bb27573e1482a"`);
}, 20_000);
