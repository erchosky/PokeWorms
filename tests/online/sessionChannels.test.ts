import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Room } from '@colyseus/sdk';
import { OnlineClientManager } from '../../src/net/onlineClient';
import { bindPartyRoom } from '../../src/net/client/partyConnection';
import { bindSessionChannels, stopPingLoop } from '../../src/net/client/matchConnection';

/** Minimal stand-in for a Colyseus room: records handlers and sent messages. */
function fakeRoom() {
  const handlers = new Map<string, (msg: unknown) => void>();
  const sent: { type: string; msg: unknown }[] = [];
  const room = {
    roomId: 'room-1',
    reconnection: { enabled: true },
    onMessage: (type: string, cb: (msg: unknown) => void) => handlers.set(type, cb),
    onLeave: () => undefined,
    onError: () => undefined,
    send: (type: string, msg: unknown) => sent.push({ type, msg }),
  };
  const emit = (type: string, msg: unknown) => handlers.get(type)?.(msg);
  return { room: room as unknown as Room, sent, emit };
}

describe('shared room session channels', () => {
  beforeEach(() => {
    vi.stubGlobal('window', globalThis);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('measures party latency with the same monotonic clock the probe was sent with', () => {
    const manager = new OnlineClientManager();
    const { room, sent, emit } = fakeRoom();
    bindPartyRoom(manager, room);
    const probe = sent.find((s) => s.type === 'ping')?.msg as { t: number };
    expect(probe).toBeDefined();

    emit('pong', { t: probe.t - 40, probe: 7 });

    // Before the fix the party subtracted performance.now() from Date.now() and always showed 999 ms
    expect(manager.myPingMs).toBeGreaterThanOrEqual(40);
    expect(manager.myPingMs).toBeLessThan(200);
    expect(sent).toContainEqual({ type: 'ping_ack', msg: { probe: 7 } });
    stopPingLoop(manager);
  });

  it('reports the median of the last three probes', () => {
    const manager = new OnlineClientManager();
    const { room, emit } = fakeRoom();
    bindSessionChannels(manager, room);
    const now = performance.now();
    emit('pong', { t: now - 30 });
    emit('pong', { t: now - 500 });
    emit('pong', { t: now - 50 });
    expect(manager.myPingMs).toBeGreaterThanOrEqual(50);
    expect(manager.myPingMs).toBeLessThan(500);
  });
});
