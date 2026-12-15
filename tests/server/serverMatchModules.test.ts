import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Client } from '@colyseus/core';
import { GameEngine } from '../../src/engine/GameEngine';
import { FIXED_DT, MatchConfig, TurnPhase } from '../../src/engine/types';
import { AfkTracker } from '../../server/rooms/match/afkTracker';
import { KEYFRAME_EVERY_TICKS, MatchNetSync } from '../../server/rooms/match/netSync';
import { tickScheduler, type TickTarget } from '../../server/rooms/match/tickScheduler';
import { TournamentManager } from '../../server/rooms/TournamentManager';
import { RoomMessageGuard } from '../../server/security/roomSecurity';

function cpuConfig(seed = 4242): MatchConfig {
  return {
    teams: [0, 1].map((t) => ({
      id: `team_${t + 1}`,
      name: `T${t + 1}`,
      color: t ? '#3B82F6' : '#EF4444',
      controller: 'ai_trainer' as const,
      members: (['charizorm', 'pikaworm'] as const).map((skinId, i) => ({ name: `w${t}${i}`, skinId })),
    })),
    biome: 'kanto_meadow',
    topography: 'islands',
    seed,
    turnTime: 20,
    suddenDeathTurn: 8,
    crateFrequency: 2,
  };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('AfkTracker', () => {
  const owner = { playerId: 'p1', botControlled: false };
  const connected = () => true;

  it('warns after one idle turn and hands control to the AI after two', () => {
    const afk = new AfkTracker();
    afk.onPhaseChange('TURN_INTRO', 'PLAYER_CONTROL', 1, owner, connected);
    expect(afk.onPhaseChange('PLAYER_CONTROL', 'SETTLING', 1, null, connected)).toEqual({ playerId: 'p1', action: 'warn' });
    afk.onPhaseChange('TURN_INTRO', 'PLAYER_CONTROL', 3, owner, connected);
    expect(afk.onPhaseChange('PLAYER_CONTROL', 'SETTLING', 3, null, connected)).toEqual({ playerId: 'p1', action: 'takeover' });
    expect(afk.takenOver.has('p1')).toBe(true);
    afk.reclaim('p1');
    expect(afk.takenOver.has('p1')).toBe(false);
  });

  it('acting resets the streak, and disconnected players are never struck', () => {
    const afk = new AfkTracker();
    afk.onPhaseChange('TURN_INTRO', 'PLAYER_CONTROL', 1, owner, connected);
    afk.onPhaseChange('PLAYER_CONTROL', 'SETTLING', 1, null, connected);
    afk.onPhaseChange('TURN_INTRO', 'PLAYER_CONTROL', 3, owner, connected);
    afk.noteInput('someone_else');
    afk.noteInput('p1');
    expect(afk.onPhaseChange('PLAYER_CONTROL', 'SETTLING', 3, null, connected)).toBeNull();
    afk.onPhaseChange('TURN_INTRO', 'PLAYER_CONTROL', 5, owner, connected);
    expect(afk.onPhaseChange('PLAYER_CONTROL', 'SETTLING', 5, null, () => false)).toBeNull();
  });

  it('runs the reconnection grace timer and lets a returning player cancel it', () => {
    vi.useFakeTimers();
    const afk = new AfkTracker();
    const expired: string[] = [];
    afk.startDisconnectGrace('a', () => expired.push('a'), 6000);
    afk.startDisconnectGrace('b', () => expired.push('b'), 6000);
    vi.advanceTimersByTime(3000);
    afk.cancelDisconnectGrace('a');
    expect(afk.isInDisconnectGrace('b')).toBe(true);
    vi.advanceTimersByTime(3001);
    expect(expired).toEqual(['b']);
    afk.startDisconnectGrace('c', () => expired.push('c'), 6000);
    afk.reset();
    vi.advanceTimersByTime(10_000);
    expect(expired).toEqual(['b']);
  });
});

describe('MatchNetSync', () => {
  it('streams at 30 Hz while shots fly, 20 Hz otherwise, with a keyframe every second', () => {
    const net = new MatchNetSync();
    const sends = (phase: TurnPhase) =>
      Array.from({ length: 12 }, (_, i) => i + 1).filter((t) => net.cadence(t, phase).send).length;
    expect(sends('ACTION_ACTIVE')).toBe(6);
    expect(sends('PLAYER_CONTROL')).toBe(4);
    expect(net.cadence(KEYFRAME_EVERY_TICKS, 'PLAYER_CONTROL')).toEqual({ send: true, keyframe: true });
    expect(net.cadence(KEYFRAME_EVERY_TICKS * 2, 'SETTLING').keyframe).toBe(true);
    expect(net.cadence(KEYFRAME_EVERY_TICKS + 2, 'SETTLING').keyframe).toBe(false);
  });

  it('bundles queued terrain ops and events into the next frame and keeps the history', () => {
    const net = new MatchNetSync();
    const engine = new GameEngine(cpuConfig(), net.engineListeners());
    engine.getNetworkSnapshot(0);
    net.takeDelta(engine, 1); // flush what the engine queued while setting up the match
    net.queueEvent({ type: 'footstep', x: 1, y: 1 } as never, 1000);
    net.queueEvent({ type: 'footstep', x: 1, y: 1 } as never, 1100); // throttled (< 340 ms)
    net.pushCarve({ kind: 'circle', cx: 300, cy: 300, radius: 20 });
    const frame = net.takeDelta(engine, 3)!;
    expect(frame.cv).toHaveLength(1);
    expect(frame.ev).toHaveLength(1);
    expect(net.hasPending).toBe(false);
    expect(net.carveHistory).toHaveLength(1);
    expect(net.takeDelta(engine, 6)).toBeNull();
  });

  it('a mid-match joiner gets only the terrain ops it is missing', () => {
    const net = new MatchNetSync();
    const engine = new GameEngine(cpuConfig(77), net.engineListeners());
    for (let i = 0; i < 60 * 60 && net.carveHistory.length < 3; i++) engine.fixedStep(FIXED_DT, true);
    expect(net.carveHistory.length).toBeGreaterThan(0);
    const full = net.buildInitPayload(engine, 1, false);
    expect(full.fromTerrainVersion).toBe(0);
    expect(full.carveHistory.length).toBe(net.carveHistory.length);
    const partial = net.buildInitPayload(engine, 1, false, false, engine.terrainVersion);
    expect(partial.carveHistory).toHaveLength(0);
    expect(partial.fromTerrainVersion).toBe(engine.terrainVersion);
  });
});

describe('tickScheduler', () => {
  it('drives every room from one timer, isolates a failing room and stops when idle', () => {
    vi.useFakeTimers();
    const frames: number[] = [];
    const errors: string[] = [];
    const ok: TickTarget = { onSchedulerFrame: (d) => frames.push(d), onSchedulerError: () => {} };
    const broken: TickTarget = {
      onSchedulerFrame: () => {
        throw new Error('boom');
      },
      onSchedulerError: (e) => errors.push(e.message),
    };
    tickScheduler.add(broken);
    tickScheduler.add(ok);
    tickScheduler.add(ok);
    expect(vi.getTimerCount()).toBe(1);
    vi.advanceTimersByTime(50);
    expect(frames.length).toBeGreaterThanOrEqual(2);
    expect(errors.length).toBe(frames.length);
    tickScheduler.remove(broken);
    tickScheduler.remove(ok);
    expect(tickScheduler.size).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('RoomMessageGuard lenient kinds', () => {
  it('drops mashed emotes without counting spam strikes', () => {
    const guard = new RoomMessageGuard();
    const left: number[] = [];
    const client = { sessionId: 's1', send: () => {}, leave: (code: number) => left.push(code) } as unknown as Client;
    let accepted = 0;
    for (let i = 0; i < 60; i++) if (guard.checkMessage(client, 'emote', { userId: 'u1' })) accepted++;
    expect(accepted).toBe(1);
    expect(left).toEqual([]);
    for (let i = 0; i < 60; i++) guard.checkMessage(client, 'map_click', { userId: 'u1' });
    expect(left).toEqual([4008]);
    guard.dispose();
  });
});

describe('TournamentManager.resolveDuelWinner', () => {
  function duel(): TournamentManager {
    const t = new TournamentManager();
    // Four seeds: the first round is a real duel (no byes)
    t.start([
      { playerId: 'a', name: 'Ana', elo: 1400 },
      { playerId: 'b', name: 'Bea', elo: 1300 },
      { playerId: 'c', name: 'Cris', elo: 1200 },
      { playerId: 'd', name: 'Dani', elo: 1100 },
    ]);
    return t;
  }

  it('breaks draws by connection, then damage', () => {
    const t = duel();
    const stats = (dA: number, dB: number) => [
      { teamId: 'team_1', totalDamageDealt: dA },
      { teamId: 'team_2', totalDamageDealt: dB },
    ] as never;
    const cur = t.getCurrentMatch()!;
    const other = cur.playerBId!;
    expect(t.resolveDuelWinner({ isDraw: true, winnerTeamId: null, teamStats: stats(10, 90) }, (id) => id === other).winnerId).toBe(other);
    const byDamage = t.resolveDuelWinner({ isDraw: true, winnerTeamId: null, teamStats: stats(10, 90) }, () => true);
    expect(byDamage.winnerId).toBe(cur.playerBId);
    expect(byDamage.tieReason).toContain('mayor daño');
  });

  it('never advances a player who left while the CPU won for them', () => {
    const t = duel();
    const cur = t.getCurrentMatch()!;
    const res = t.resolveDuelWinner(
      { isDraw: false, winnerTeamId: 'team_1', teamStats: [] as never },
      (id) => id !== cur.playerAId,
    );
    expect(res.winnerId).toBe(cur.playerBId);
  });
});
