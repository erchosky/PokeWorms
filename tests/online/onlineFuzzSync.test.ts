import { afterEach, describe, expect, it, vi } from 'vitest';
import { deliverStateSync } from '../../src/net/client/matchConnection';
import { runOnlineSyncCheck } from '../fuzz/onlineFuzz.fuzz';

/**
 * Whole matches streamed through the real server cadence (MatchNetSync) into client mirrors,
 * one of them joining mid-match and reconnecting. Seeds chosen from the night fuzz runs:
 * 5 (several ops per frame), 9 / 207 (join with ops still queued), 222 (dig tunnels).
 */
describe('online mirrors stay identical to the server', () => {
  let now = 1000;
  afterEach(() => vi.restoreAllMocks());

  it.each([5, 9, 207, 222])('seed %i: worms, turn, crates and terrain bytes match', (seed) => {
    vi.spyOn(performance, 'now').mockImplementation(() => (now += 1000 / 60));
    expect(runOnlineSyncCheck(seed)).toEqual([]);
  });

  it('tags each bundled terrain op with the version it produces', () => {
    const versions: (number | undefined)[] = [];
    const manager = {
      handlersMounted: true,
      stateSyncsSinceInit: 0,
      pendingTerrainOps: [],
      matchHandlers: { onTerrainOp: (_op: unknown, v?: number) => versions.push(v), onStateSync: () => {} },
    };
    const op = { kind: 'circle', cx: 1, cy: 1, radius: 20 };
    deliverStateSync(manager as never, { d: 1, tk: 1, tv: 12, et: 0, cv: [op, op, op] } as never);
    expect(versions).toEqual([10, 11, 12]);
  });
});
