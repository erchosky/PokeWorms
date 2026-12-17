import { describe, expect, it } from 'vitest';
import { GameEngine } from '../../src/engine/GameEngine';
import { spawnDetachedChunksFromBlast } from '../../src/engine/game/terrainOps';
import { TERRAIN_AIR, TERRAIN_EARTH } from '../../src/engine/terrain/terrainMaskShared';
import type { MatchConfig } from '../../src/engine/types';

const config = {
  teams: [0, 1].map((t) => ({
    id: `team_${t + 1}`,
    name: `T${t + 1}`,
    color: t ? '#3B82F6' : '#EF4444',
    controller: 'ai_trainer' as const,
    members: [{ name: `w${t}`, skinId: 'pikaworm' as const }],
  })),
  biome: 'kanto_meadow',
  topography: 'islands',
  seed: 7,
  turnTime: 20,
  suddenDeathTurn: 8,
  crateFrequency: 0,
} as MatchConfig;

/** A loose 64 x 24 block of earth in a pocket of air near the top of the map. */
function looseBlock(engine: GameEngine) {
  const t = engine.terrain;
  const x = 1200;
  const y = 140;
  for (let row = y - 30; row < y + 30; row++) t.data.fill(TERRAIN_AIR, row * t.width + x - 90, row * t.width + x + 90);
  t.primeCoarseConnectivity();
  t.stampChunkPixels(x - 32, y - 12, 64, 24, new Uint8Array(64 * 24).fill(TERRAIN_EARTH));
  return { x, y };
}

describe('onTerrainSlabsCut', () => {
  it('hands each slab to the renderer before its hole is repainted and before the chunk spawns', () => {
    const log: string[] = [];
    const engine = new GameEngine(config, {
      onTerrainSlabsCut: (slabs) => log.push(...slabs.map((s) => `cut ${s.width}x${s.height} ${s.pixels.length}`)),
      onTerrainRegionDirty: () => log.push('dirty'),
      onTerrainChunkDetached: (c) => log.push(`chunk ${c.width}x${c.height}`),
    });
    const { x, y } = looseBlock(engine);
    log.length = 0;
    spawnDetachedChunksFromBlast(engine, x, y, 40);
    const chunk = log.find((l) => l.startsWith('chunk'));
    expect(chunk).toBeDefined();
    const size = chunk!.slice('chunk '.length);
    expect(log[0]).toMatch(new RegExp(`^cut ${size} \\d+$`));
    expect(log.indexOf('dirty')).toBeGreaterThan(0);
    expect(log.indexOf(chunk!)).toBeGreaterThan(log.indexOf('dirty'));
  });

  it('also fires when a client replays the server support check (online chunks come without pixels)', () => {
    const cuts: number[] = [];
    const engine = new GameEngine(config, { onTerrainSlabsCut: (slabs) => cuts.push(slabs.length) });
    const { x, y } = looseBlock(engine);
    engine.applyCarveOp({ kind: 'beam', x0: x - 80, y0: y - 28, x1: x + 80, y1: y - 28, radius: 2, sup: [x, y, 40] });
    expect(cuts).toEqual([1]);
  });

  it('stays quiet when nothing breaks loose', () => {
    const cuts: number[] = [];
    const engine = new GameEngine(config, { onTerrainSlabsCut: (slabs) => cuts.push(slabs.length) });
    spawnDetachedChunksFromBlast(engine, 1200, 1000, 30);
    expect(cuts).toEqual([]);
  });
});
