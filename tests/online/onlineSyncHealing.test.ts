import { describe, expect, it } from 'vitest';
import { GameEngine } from '../../src/engine/GameEngine';
import { FIXED_DT, MatchConfig } from '../../src/engine/types';
import { deliverStateSync } from '../../src/net/client/matchConnection';
import { SnapshotPlayoutBuffer, type PlayoutScheduler } from '../../src/net/client/snapshotPlayout';
import type { OnlineClientManager } from '../../src/net/onlineClient';
import type { EngineDeltaSnapshot } from '../../src/net/protocol';

function createTwoTeamConfig(): MatchConfig {
  return {
    teams: [
      {
        id: 'team_red',
        name: 'Equipo Rojo',
        color: '#EF4444',
        controller: 'human',
        members: [
          { name: 'Charizorm', skinId: 'charizorm', ownerPlayerId: 'p_red_1', ownerName: 'Red1' },
          { name: 'Pikaworm', skinId: 'pikaworm', ownerPlayerId: 'p_red_2', ownerName: 'Red2' },
        ],
      },
      {
        id: 'team_blue',
        name: 'Equipo Azul',
        color: '#3B82F6',
        controller: 'human',
        members: [
          { name: 'Blastworm', skinId: 'blastworm', ownerPlayerId: 'p_blue_1', ownerName: 'Blue1' },
          { name: 'Gengworm', skinId: 'gengworm', ownerPlayerId: 'p_blue_2', ownerName: 'Blue2' },
        ],
      },
    ],
    biome: 'kanto_meadow',
    topography: 'islands',
    seed: 133742,
    turnTime: 25,
    suddenDeathTurn: 10,
    crateFrequency: 2,
  };
}

function advanceToPlayerControl(engine: GameEngine, maxSteps = 240): void {
  for (let i = 0; i < maxSteps; i++) {
    engine.fixedStep(FIXED_DT);
    if (engine.turnMachine.phase === 'PLAYER_CONTROL') return;
  }
}

describe('Online sync self-healing', () => {
  it('a periodic worm keyframe heals a client that missed deltas', () => {
    const cfg = createTwoTeamConfig();
    const server = new GameEngine(cfg);
    const client = new GameEngine(cfg);
    client.setRemoteControlled(true, 'p_red_1');

    // match_init at tick 0; the client then misses every delta of the turn intro
    client.applyWireSync(server.getNetworkSnapshot(0));
    let tick = 0;
    advanceToPlayerControl(server);
    server.getNetworkDeltaSnapshot(++tick);
    expect(client.turnMachine.phase).not.toBe(server.turnMachine.phase);

    // An enemy whose mirror drifted (e.g. a missed knockback frame) on this client only
    const enemy = server.worms.find((w) => w.teamId === 'team_blue' && w.alive)!;
    const mirror = client.worms.find((w) => w.id === enemy.id)!;
    mirror.x += 400;
    mirror.prevX = mirror.x;
    mirror.alive = false;

    // A plain delta never repeats unchanged fields: nothing heals
    const plain = server.getNetworkDeltaSnapshot(++tick);
    if (plain) client.applyWireSync(plain);
    expect(mirror.alive).toBe(false);

    const key = server.getNetworkDeltaSnapshot(tick + 1, true) as EngineDeltaSnapshot;
    expect(key).not.toBeNull();
    expect(key.w?.length).toBe(server.worms.length);
    expect(JSON.stringify(key).length).toBeLessThan(1500);
    client.applyWireSync(key);
    for (const w of server.worms) {
      const c = client.worms.find((cw) => cw.id === w.id)!;
      expect(c.alive).toBe(w.alive);
      expect(c.hp).toBe(w.hp);
      expect(Math.abs(c.x - w.x)).toBeLessThan(0.2);
      expect(Math.abs(c.y - w.y)).toBeLessThan(0.2);
    }
    expect(client.activeWormId).toBe(server.activeWormId);
    expect(client.turnMachine.phase).toBe(server.turnMachine.phase);
  });

  it('flags the stored match_init as stale once state frames arrive after it', () => {
    const manager = {
      matchHandlers: {},
      handlersMounted: false,
      pendingTerrainOps: [],
      stateSyncsSinceInit: 0,
    } as unknown as OnlineClientManager;
    const delta: EngineDeltaSnapshot = { d: 1, tk: 3, et: 0 };
    // View not mounted yet: frames are dropped but still counted
    deliverStateSync(manager, delta);
    deliverStateSync(manager, { ...delta, tk: 6 });
    expect(manager.stateSyncsSinceInit).toBe(2);

    const got: unknown[] = [];
    manager.matchHandlers = { onStateSync: (s) => got.push(s) };
    deliverStateSync(manager, { ...delta, tk: 9 });
    expect(got).toHaveLength(1);
    expect(manager.stateSyncsSinceInit).toBe(3);
  });

  it('absorbs a 20 -> 70 ms latency spike while watching without a freeze', () => {
    let now = 1000;
    const frames = new Map<number, (t: number) => void>();
    let seq = 1;
    const scheduler: PlayoutScheduler = {
      now: () => now,
      requestFrame: (cb) => {
        frames.set(seq, cb);
        return seq++;
      },
      cancelFrame: (id) => {
        frames.delete(id);
      },
      isHidden: () => false,
    };
    const runUntil = (target: number) => {
      while (now < target) {
        now = Math.min(target, now + 4);
        const pending = Array.from(frames.values());
        frames.clear();
        for (const cb of pending) cb(now);
      }
    };
    const deliveredAt: number[] = [];
    const buf = new SnapshotPlayoutBuffer<number>(() => deliveredAt.push(now), scheduler);
    const base = now;
    const tickMs = 1000 / 60;
    // Clean link (0-4 ms jitter), then one packet 50 ms late and the next bunched right behind it
    for (let i = 1; i <= 120; i++) {
      const tick = i * 3;
      const lateness = i === 100 ? 50 : i === 101 ? 3 : (i * 7) % 5;
      const arrival = base + tick * tickMs + lateness;
      runUntil(Math.max(now, arrival));
      buf.push(tick, tick);
    }
    runUntil(now + 400);
    expect(deliveredAt).toHaveLength(120);
    const around = deliveredAt.slice(90, 115);
    const gaps = around.slice(1).map((t, i) => t - around[i]);
    for (const g of gaps) {
      expect(g).toBeGreaterThan(30);
      expect(g).toBeLessThan(70);
    }
  });
});
