import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Server } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { Client, Room } from '@colyseus/sdk';
import { GuestSessionResponse, LobbySnapshot, MatchInitPayload } from '../../src/net/protocol';
import { mountApiRoutes } from '../../server/apiRoutes';
import { PokeMatchRoom } from '../../server/rooms/PokeMatchRoom';
import { roomRegistry } from '../../server/roomRegistry';
import { serverMetrics } from '../../server/serverMetrics';
import { connectionGuard } from '../../server/security/ConnectionGuard';
import { rateLimiter } from '../../server/security/RateLimiter';
import { accountStore } from '../../server/storage/AccountStore';

/** Custom rooms end to end over real WebSockets (lobby rules live in server/rooms/match/customRoom.ts). */
const TEST_PORT = 2681;

async function issueGuest(): Promise<GuestSessionResponse> {
  const res = await fetch(`http://localhost:${TEST_PORT}/api/guest/session`, { method: 'POST' });
  expect(res.status).toBe(201);
  return (await res.json()) as GuestSessionResponse;
}

function waitFor<T>(room: Room, type: string, predicate?: (msg: T) => boolean, timeoutMs = 8000): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timeout waiting for "${type}"`)), timeoutMs);
    room.onMessage(type, (msg: T) => {
      if (!predicate || predicate(msg)) {
        clearTimeout(timer);
        resolve(msg);
      }
    });
  });
}

describe('Custom room over the network', () => {
  let gameServer: Server;

  beforeAll(async () => {
    accountStore.resetForTesting();
    rateLimiter.clearAll();
    connectionGuard.resetForTesting();
    gameServer = new Server({
      gracefullyShutdown: false,
      transport: new WebSocketTransport({ maxPayload: 4096 }),
      express: (app) => mountApiRoutes(app),
    });
    gameServer.define('poke_match', PokeMatchRoom);
    await gameServer.listen(TEST_PORT);
  });

  afterAll(async () => {
    accountStore.resetForTesting();
    rateLimiter.clearAll();
    connectionGuard.resetForTesting();
    await gameServer.gracefullyShutdown(false);
  });

  it('three friends join by code, each on their own team, then two team up', async () => {
    const guests = await Promise.all([issueGuest(), issueGuest(), issueGuest()]);
    const sdks = guests.map(() => new Client(`ws://localhost:${TEST_PORT}`));
    const host = await sdks[0].create('poke_match', {
      mode: 'custom',
      privacy: 'public', // ignored: custom rooms are always private
      guestToken: guests[0].guestToken,
      name: 'Ana',
      skinId: 'charizorm',
    });
    const first = waitFor<LobbySnapshot>(host, 'lobby_state');
    host.send('request_state');
    const lobby = await first;
    expect(lobby.settings.mode).toBe('custom');
    expect(lobby.settings.privacy).toBe('private');
    expect(lobby.settings.fillWithBots).toBe(false);
    expect(lobby.settings.wormsPerPlayer).toBe(3);

    const roomId = roomRegistry.resolveMatchCode(lobby.roomCode)!;
    const allThree = waitFor<LobbySnapshot>(host, 'lobby_state', (s) => s.players.length === 3);
    const others: Room[] = [];
    others.push(await sdks[1].joinById(roomId, { guestToken: guests[1].guestToken, name: 'Bea', skinId: 'pikaworm' }));
    others.push(await sdks[2].joinById(roomId, { guestToken: guests[2].guestToken, name: 'Cris', skinId: 'gengworm' }));
    const three = await allThree;
    // Free-for-all by default: everyone lands on a different team
    expect(new Set(three.players.map((p) => p.teamIndex)).size).toBe(3);

    // Bea joins Ana's team, then goes solo again
    const anaTeam = three.players.find((p) => p.name === 'Ana')!.teamIndex;
    const teamed = waitFor<LobbySnapshot>(host, 'lobby_state', (s) =>
      s.players.filter((p) => p.teamIndex === anaTeam).length === 2,
    );
    others[0].send('switch_team', { teamIndex: anaTeam });
    await teamed;
    const solo = waitFor<LobbySnapshot>(host, 'lobby_state', (s) => new Set(s.players.map((p) => p.teamIndex)).size === 3);
    others[0].send('switch_team', { teamIndex: 'solo' });
    await solo;

    // Host starts: 3 teams x 3 worms, all human-owned
    const inits = [host, ...others].map((r) => waitFor<MatchInitPayload>(r, 'match_init'));
    host.send('start_match');
    const [init] = await Promise.all(inits);
    expect(init.config.teams).toHaveLength(3);
    for (const team of init.config.teams) {
      expect(team.members).toHaveLength(3);
      expect(team.members.every((m) => m.ownerPlayerId && !m.botControlled)).toBe(true);
    }

    await Promise.all([host, ...others].map((r) => r.leave(true)));
  }, 20000);

  it('refuses new rooms while the process is overloaded instead of slowing live matches', async () => {
    rateLimiter.clearAll();
    const g = await issueGuest();
    const spy = vi.spyOn(serverMetrics, 'isOverloaded').mockReturnValue(true);
    try {
      await expect(
        new Client(`ws://localhost:${TEST_PORT}`).create('poke_match', { mode: 'custom', guestToken: g.guestToken }),
      ).rejects.toThrow(/a tope/);
    } finally {
      spy.mockRestore();
    }
  });

  it('caps teams at 5 players and fits a 10-player free-for-all', async () => {
    rateLimiter.clearAll();
    const guests = await Promise.all(Array.from({ length: 10 }, () => issueGuest()));
    const rooms: Room[] = [];
    const host = await new Client(`ws://localhost:${TEST_PORT}`).create('poke_match', {
      mode: 'custom',
      guestToken: guests[0].guestToken,
      name: 'P0',
    });
    rooms.push(host);
    const first = waitFor<LobbySnapshot>(host, 'lobby_state');
    host.send('request_state');
    const roomId = roomRegistry.resolveMatchCode((await first).roomCode)!;
    const all = waitFor<LobbySnapshot>(host, 'lobby_state', (s) => s.players.length === 10);
    for (let i = 1; i < 10; i++) {
      rooms.push(
        await new Client(`ws://localhost:${TEST_PORT}`).joinById(roomId, { guestToken: guests[i].guestToken, name: `P${i}` }),
      );
    }
    const ten = await all;
    expect(new Set(ten.players.map((pl) => pl.teamIndex)).size).toBe(10);

    // Four players join P0's team (5 total); the next one is refused
    const p0Team = ten.players.find((pl) => pl.name === 'P0')!.teamIndex;
    const fullTeam = waitFor<LobbySnapshot>(host, 'lobby_state', (s) =>
      s.players.filter((pl) => pl.teamIndex === p0Team).length === 5,
    );
    for (let i = 1; i <= 4; i++) rooms[i].send('switch_team', { teamIndex: p0Team });
    await fullTeam;
    const refused = waitFor<{ message: string }>(rooms[5], 'room_error');
    rooms[5].send('switch_team', { teamIndex: p0Team });
    expect((await refused).message).toMatch(/completo/);

    // An 11th player cannot get in
    rateLimiter.clearAll();
    const extra = await issueGuest();
    await expect(
      new Client(`ws://localhost:${TEST_PORT}`).joinById(roomId, { guestToken: extra.guestToken, name: 'P10' }),
    ).rejects.toThrow();

    await Promise.all(rooms.map((r) => r.leave(true)));
  }, 30000);

  it('bots give full freedom: none, fill, CPU teams, and humans push bots out of full teams', async () => {
    rateLimiter.clearAll();
    const [g1, g2] = await Promise.all([issueGuest(), issueGuest()]);
    const a = await new Client(`ws://localhost:${TEST_PORT}`).create('poke_match', {
      mode: 'custom',
      guestToken: g1.guestToken,
      name: 'Ana',
    });
    const first = waitFor<LobbySnapshot>(a, 'lobby_state');
    a.send('request_state');
    const lobby = await first;
    expect(lobby.settings.customBots?.every((n) => n === 0)).toBe(true); // "jugar así" by default
    const roomId = roomRegistry.resolveMatchCode(lobby.roomCode)!;
    const both = waitFor<LobbySnapshot>(a, 'lobby_state', (s) => s.players.length === 2);
    const b = await new Client(`ws://localhost:${TEST_PORT}`).joinById(roomId, { guestToken: g2.guestToken, name: 'Bea' });
    const two = await both;
    const anaTeam = two.players.find((p) => p.name === 'Ana')!.teamIndex;
    const beaTeam = two.players.find((p) => p.name === 'Bea')!.teamIndex;
    const together = waitFor<LobbySnapshot>(a, 'lobby_state', (s) => new Set(s.players.map((p) => p.teamIndex)).size === 1);
    b.send('switch_team', { teamIndex: anaTeam });
    await together;

    const refused = waitFor<{ message: string }>(a, 'room_error');
    a.send('start_match');
    expect((await refused).message).toMatch(/2 equipos/);

    // Only the host may place bots
    b.send('update_settings', { customBots: [5, 5, 5] });
    await new Promise((r) => setTimeout(r, 300));
    const afterGuest = waitFor<LobbySnapshot>(a, 'lobby_state', () => true);
    a.send('request_state');
    expect((await afterGuest).settings.customBots?.every((n) => n === 0)).toBe(true);

    // Host fills Bea's old slot with a full CPU team of 5 bots
    const cpu = Array(10).fill(0);
    cpu[beaTeam] = 5;
    const cpuOn = waitFor<LobbySnapshot>(a, 'lobby_state', (s) => (s.settings.customBots?.[beaTeam] ?? 0) === 5);
    a.send('update_settings', { customBots: cpu, wormsPerPlayer: 1 });
    await cpuOn;

    // Bea goes back there: one bot makes room for her
    const pushed = waitFor<LobbySnapshot>(a, 'lobby_state', (s) => (s.settings.customBots?.[beaTeam] ?? 0) === 4);
    b.send('switch_team', { teamIndex: beaTeam });
    await pushed;

    const init = waitFor<MatchInitPayload>(a, 'match_init');
    a.send('start_match');
    const cfg = (await init).config;
    expect(cfg.teams).toHaveLength(2);
    const mixed = cfg.teams.find((t) => t.members.some((m) => m.ownerName === 'Bea'))!;
    expect(mixed.members.filter((m) => m.botControlled)).toHaveLength(4);
    expect(mixed.controller).toBe('human');
    // Balanced: Ana's solo team gets as many worms as the 5-member mixed team
    const solo = cfg.teams.find((t) => t !== mixed)!;
    expect(solo.members).toHaveLength(5);

    await Promise.all([a.leave(true), b.leave(true)]);
  }, 20000);
});
