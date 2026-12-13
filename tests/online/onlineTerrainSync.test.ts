import { describe, expect, it } from 'vitest';
import { GameEngine } from '../../src/engine/GameEngine';
import { MatchConfig } from '../../src/engine/types';
import { TerrainCarveOp } from '../../src/net/protocol';

const CONFIG: MatchConfig = {
  seed: 55501,
  biome: 'kanto_meadow',
  topography: 'islands',
  turnTime: 30,
  suddenDeathTurn: 12,
  crateFrequency: 0,
  scheme: 'classic',
  teams: [
    { id: 't1', name: 'R', color: '#EF4444', controller: 'human', members: [{ name: 'Pika', skinId: 'pikaworm' }] },
    { id: 't2', name: 'B', color: '#3B82F6', controller: 'human', members: [{ name: 'Snor', skinId: 'snorworm' }] },
  ],
};

describe('Online terrain sync', () => {
  it('sends Rock Girder stamps as terrain ops so client masks and versions stay identical', () => {
    const ops: TerrainCarveOp[] = [];
    const server = new GameEngine(CONFIG, {
      onTerrainCarved: (cx, cy, radius, isFire) =>
        ops.push({ kind: 'circle', cx: Math.round(cx), cy: Math.round(cy), radius: Math.round(radius), ...(isFire ? { isFire: true } : {}) }),
      onTerrainChunkWelded: (op) => ops.push(op),
      onTerrainGirderStamped: (op) => ops.push(op),
    });
    const client = new GameEngine(CONFIG);
    client.setRemoteControlled(true);
    expect(Array.from(client.terrain.data)).toEqual(Array.from(server.terrain.data));

    server.turnMachine.phase = 'PLAYER_CONTROL';
    const w = server.getActiveWorm()!;
    server.selectWeapon('rock_girder', false);
    // Well clear of every worm, up in the air, slightly tilted
    expect(server.handleMapClick(w.x, Math.max(60, w.y - 160), false, 0.3)).toBe(true);

    expect(ops).toHaveLength(1);
    expect(ops[0].kind).toBe('girder');
    expect(server.terrainVersion).toBe(1);

    for (const op of ops) client.applyCarveOp(op, false);
    expect(client.terrainVersion).toBe(server.terrainVersion);
    expect(Buffer.from(client.terrain.data).equals(Buffer.from(server.terrain.data))).toBe(true);
  });
});
