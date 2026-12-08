import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Server } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { Client, Room } from '@colyseus/sdk';
import { GameEngine } from '../src/engine/GameEngine';
import { GuestSessionResponse, LobbySnapshot, MatchInitPayload } from '../src/net/protocol';
import {
  CUSTOM_MAX_TOTAL_WORMS,
  customWormsPerTeam,
  evenOutWithBots,
  firstEmptyTeamSlot,
  humanCountsBySlot,
  sanitizeCustomBots,
  onlineTeamId,
  teamIndexFromId,
} from '../src/net/onlineTeams';
import { mountApiRoutes } from '../server/apiRoutes';
import { PokeMatchRoom } from '../server/rooms/PokeMatchRoom';
import { buildCustomTeams, buildTwoSidedTeams, TeamBuildPlayer } from '../server/rooms/match/teamBuilder';
import { roomRegistry } from '../server/roomRegistry';
import { serverMetrics } from '../server/serverMetrics';
import { connectionGuard } from '../server/security/ConnectionGuard';
import { rateLimiter } from '../server/security/RateLimiter';
import { accountStore } from '../server/storage/AccountStore';

const TEST_PORT = 2681;

const player = (id: string, teamIndex: number, skinId: TeamBuildPlayer['skinId'] = 'pikaworm'): TeamBuildPlayer => ({
  playerId: id,
  name: id.toUpperCase(),
  skinId,
  teamIndex,
});

describe('Custom room team rules (pure)', () => {
  it('maps lobby team slots to engine team ids both ways', () => {
    expect(onlineTeamId(0)).toBe('team_1');
    expect(onlineTeamId(7)).toBe('team_8');
    expect(teamIndexFromId('team_3')).toBe(2);
    expect(teamIndexFromId('bogus')).toBeNull();
    expect(firstEmptyTeamSlot('custom', [0, 1, 3])).toBe(2);
    expect(firstEmptyTeamSlot('4v4', [0, 1])).toBeNull();
  });

  it('balances worms so a solo player matches the biggest team, within the global cap', () => {
    expect(customWormsPerTeam([1, 1, 1], 3, true)).toEqual([3, 3, 3]);
    expect(customWormsPerTeam([2, 3], 3, true)).toEqual([9, 9]);
    expect(customWormsPerTeam([2, 3], 3, false)).toEqual([6, 9]);
    const lopsided = customWormsPerTeam([7, 1], 3, true);
    expect(lopsided[0]).toBe(lopsided[1]);
    expect(lopsided[0] * 2).toBeLessThanOrEqual(CUSTOM_MAX_TOTAL_WORMS);
    expect(lopsided[0]).toBeGreaterThanOrEqual(7); // never below one worm per player
  });

  it('up to 5 worms per player, scaled down evenly past the 30-worm cap', () => {
    expect(customWormsPerTeam([1, 1, 1], 5, true)).toEqual([5, 5, 5]);
    expect(customWormsPerTeam([5, 5], 5, true)).toEqual([15, 15]);
    expect(customWormsPerTeam(Array(10).fill(1), 5, false)).toEqual(Array(10).fill(3));
    expect(customWormsPerTeam([1, 1], 9, false)).toEqual([5, 5]); // out-of-range request clamps to 5
  });

  it('three solo players get three teams of three worms they own', () => {
    const { teams, hadBots } = buildCustomTeams(
      [player('a', 0, 'charizorm'), player('b', 1, 'pikaworm'), player('c', 2, 'gengworm')],
      { wormsPerPlayer: 3, balanceTeams: true, customBots: [] },
    );
    expect(hadBots).toBe(false);
    expect(teams.map((t) => t.id)).toEqual(['team_1', 'team_2', 'team_3']);
    for (const t of teams) {
      expect(t.members).toHaveLength(3);
      expect(new Set(t.members.map((m) => m.ownerPlayerId)).size).toBe(1);
      expect(t.controller).toBe('human');
    }
    expect(teams[0].members[0].skinId).toBe('charizorm');
    expect(teams[0].members[0].name).toBe('A');
    // Extra worms never repeat a Poké-Worm already in the match
    const skins = teams.flatMap((t) => t.members.map((m) => m.skinId));
    expect(new Set(skins).size).toBe(skins.length);
  });

  it('2 vs 3 with a chooser: teammates alternate worms and balancing evens the sides', () => {
    const players = [
      player('a', 0),
      player('b', 0),
      player('c', 4),
      player('d', 4),
      player('e', 4),
    ];
    const { teams } = buildCustomTeams(players, { wormsPerPlayer: 3, balanceTeams: true, customBots: [] });
    expect(teams.map((t) => t.id)).toEqual(['team_1', 'team_5']);
    expect(teams[0].members).toHaveLength(9);
    expect(teams[1].members).toHaveLength(9);
    expect(teams[0].members.slice(0, 4).map((m) => m.ownerPlayerId)).toEqual(['a', 'b', 'a', 'b']);
    expect(teams[1].members.slice(0, 3).map((m) => m.ownerPlayerId)).toEqual(['c', 'd', 'e']);
  });

  it('host-placed bots: CPU teams and bots mixed into human teams', () => {
    // Ana alone + a 2-bot CPU team in slot 3 + one bot helping Bea's team
    const { teams, hadBots } = buildCustomTeams([player('ana', 0), player('bea', 1)], {
      wormsPerPlayer: 2,
      balanceTeams: false,
      customBots: [0, 1, 0, 2],
    });
    expect(hadBots).toBe(true);
    expect(teams.map((t) => t.id)).toEqual(['team_1', 'team_2', 'team_4']);
    expect(teams[0].members).toHaveLength(2);
    // Bea + her bot alternate: Bea, CPU, Bea, CPU
    expect(teams[1].members.map((m) => (m.botControlled ? 'cpu' : m.ownerPlayerId))).toEqual(['bea', 'cpu', 'bea', 'cpu']);
    expect(teams[1].controller).toBe('human');
    expect(teams[2].controller).toBe('ai_trainer');
    expect(teams[2].name).toContain('(CPU)');
    expect(teams[2].members).toHaveLength(4);
    expect(teams[2].members.every((m) => m.botControlled)).toBe(true);
  });

  it('"fill with bots" evens every team out, and adds a CPU rival for a lone team', () => {
    const humans = humanCountsBySlot([0, 0, 0, 1, 2]);
    const filled = evenOutWithBots(humans);
    expect(filled.slice(0, 3)).toEqual([0, 2, 2]);
    const lone = evenOutWithBots(humanCountsBySlot([0, 0]));
    expect(lone[0]).toBe(0);
    expect(lone[1]).toBe(2);
    // Never more than 5 per team, bots included
    expect(sanitizeCustomBots([9, 9], humanCountsBySlot([0, 0, 0]))).toEqual([2, 5, 0, 0, 0, 0, 0, 0, 0, 0]);
  });

  it('keeps the classic 1v1 / 4v4 shapes', () => {
    const duel = buildTwoSidedTeams('1v1', [[player('a', 0)], [player('b', 1)]], false);
    expect(duel.teams.map((t) => t.members.length)).toEqual([3, 3]);
    expect(duel.teams[0].name).toBe('Equipo A');
    const squad = buildTwoSidedTeams('4v4', [[player('a', 0), player('b', 0)], [player('c', 1)]], true);
    expect(squad.teams.map((t) => t.members.length)).toEqual([4, 4]);
    expect(squad.hadBots).toBe(true);
    expect(squad.teams[0].members.slice(0, 2).map((m) => m.ownerPlayerId)).toEqual(['a', 'b']);
  });

  it('a surrender in a 3-team match only knocks that team out', () => {
    const { teams } = buildCustomTeams([player('a', 0), player('b', 1), player('c', 2)], {
      wormsPerPlayer: 1,
      balanceTeams: true,
      customBots: [],
    });
    const engine = new GameEngine({
      teams,
      biome: 'kanto_meadow',
      topography: 'islands',
      seed: 4242,
      turnTime: 35,
      suddenDeathTurn: 12,
      crateFrequency: 2,
    });
    const active = engine.getActiveTeam()!.id;
    const bystander = teams.map((t) => t.id).find((id) => id !== active)!;
    const phaseBefore = engine.turnMachine.phase;
    engine.eliminateTeam(bystander);
    expect(engine.worms.filter((w) => w.teamId === bystander).every((w) => !w.alive)).toBe(true);
    expect(engine.turnMachine.phase).toBe(phaseBefore);
    expect(engine.getActiveTeam()!.id).toBe(active);
  });
});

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
