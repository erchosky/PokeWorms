// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { attachOnlineMatchHandlers, type OnlineMatchSyncDeps } from '../../src/ui/match/onlineMatchSync';

type Handlers = { onMatchInit: (payload: unknown) => void };

function setup() {
  let handlers: Handlers | null = null;
  const onlineClient = {
    setMatchHandlers: (h: Handlers) => { handlers = h; },
    isMatchInitStale: () => false,
    requestStateSync: vi.fn(),
    setPlayoutModeProvider: vi.fn(),
  };
  const engine = {
    terrainVersion: 3,
    applyFullTerrainRle: vi.fn(),
    regenerateBaseTerrain: vi.fn(),
    applyCarveOp: vi.fn(),
    applyNetworkSnapshot: vi.fn(),
  };
  const renderer = { syncTerrain: vi.fn() };
  const onTerrainResync = vi.fn();
  attachOnlineMatchHandlers({
    engine, renderer, onlineClient, pingsRef: { current: [] }, onTerrainResync,
  } as unknown as OnlineMatchSyncDeps);
  return { init: (payload: unknown) => handlers!.onMatchInit(payload), engine, renderer, onTerrainResync };
}

describe('online terrain resync', () => {
  it('rebuilds the Ultra compositor terrain with the full map', () => {
    const t = setup();
    t.init({ terrainRle: [1, 2], terrainVersion: 9, carveHistory: [], snapshot: {} });
    expect(t.renderer.syncTerrain).toHaveBeenCalledTimes(1);
    expect(t.onTerrainResync).toHaveBeenCalledTimes(1);
  });

  it('rebuilds it after replaying a full carve history', () => {
    const t = setup();
    t.init({ terrainVersion: 5, carveHistory: [{}, {}], snapshot: {} });
    expect(t.engine.regenerateBaseTerrain).toHaveBeenCalled();
    expect(t.onTerrainResync).toHaveBeenCalledTimes(1);
  });

  it('leaves incremental catch-up to the per-crater updates', () => {
    const t = setup();
    t.init({ terrainVersion: 4, fromTerrainVersion: 3, carveHistory: [{}], snapshot: {} });
    expect(t.engine.applyCarveOp).toHaveBeenCalledWith({}, true);
    expect(t.renderer.syncTerrain).not.toHaveBeenCalled();
    expect(t.onTerrainResync).not.toHaveBeenCalled();
  });
});
