import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Server } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { Client } from '@colyseus/sdk';
import { GameEngine } from '../../src/engine/GameEngine';
import {
  ActiveMatchInfo,
  AuthSessionResponse,
  FriendsOverviewResponse,
  GuestSessionResponse,
  LeaderboardEntry,
  LobbySnapshot,
  MatchFoundPayload,
  MatchInitPayload,
  PartySnapshot,
  WireStateSync,
} from '../../src/net/protocol';
import { mountApiRoutes } from '../../server/apiRoutes';
import { PartyRoom } from '../../server/rooms/PartyRoom';
import { PokeMatchRoom } from '../../server/rooms/PokeMatchRoom';
import { DISCONNECT_GRACE_MS } from '../../server/rooms/match/afkTracker';
import { roomRegistry } from '../../server/roomRegistry';
import { connectionGuard } from '../../server/security/ConnectionGuard';
import { rateLimiter } from '../../server/security/RateLimiter';
import { accountStore } from '../../server/storage/AccountStore';

const TEST_PORT = 2678;

async function issueTestGuest(port: number = TEST_PORT): Promise<GuestSessionResponse> {
  const res = await fetch(`http://localhost:${port}/api/guest/session`, { method: 'POST' });
  expect(res.status).toBe(201);
  return (await res.json()) as GuestSessionResponse;
}

function waitForMessage<T>(
  room: { onMessage: (type: string, cb: (msg: T) => void) => void },
  type: string,
  predicate?: (msg: T) => boolean,
  timeoutMs: number = 8000,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Timeout waiting for message "${type}"`));
    }, timeoutMs);
    room.onMessage(type, (msg: T) => {
      if (!predicate || predicate(msg)) {
        clearTimeout(timer);
        resolve(msg);
      }
    });
  });
}

describe('Colyseus Online Multiplayer (1v1, 4v4, Party Matchmaking)', () => {
  let gameServer: Server;

  beforeAll(async () => {
    accountStore.resetForTesting();
    rateLimiter.clearAll();
    connectionGuard.resetForTesting();
    gameServer = new Server({
      gracefullyShutdown: false,
      transport: new WebSocketTransport({ maxPayload: 4096 }),
      express: (app) => {
        mountApiRoutes(app);
      },
    });
    gameServer.define('poke_match', PokeMatchRoom);
    gameServer.define('party_lobby', PartyRoom);
    await gameServer.listen(TEST_PORT);
  });

  afterAll(async () => {
    accountStore.resetForTesting();
    rateLimiter.clearAll();
    connectionGuard.resetForTesting();
    await gameServer.gracefullyShutdown(false);
  });

  it('preserves Infinity ammo, ownership, and authoritative snapshots in GameEngine', () => {
    const serverEngine = new GameEngine({
      teams: [
        {
          id: 'team_1',
          name: 'Equipo Rojo',
          color: '#EF4444',
          controller: 'human',
          members: [
            { name: 'Ana', skinId: 'charizorm', ownerPlayerId: 'p_ana', ownerName: 'Ana' },
            { name: 'Luis', skinId: 'pikaworm', ownerPlayerId: 'p_luis', ownerName: 'Luis' },
          ],
        },
        {
          id: 'team_2',
          name: 'Equipo Azul',
          color: '#3B82F6',
          controller: 'human',
          members: [
            { name: 'Bot1', skinId: 'blastworm', botControlled: true },
            { name: 'Eva', skinId: 'gengworm', ownerPlayerId: 'p_eva', ownerName: 'Eva' },
          ],
        },
      ],
      biome: 'kanto_meadow',
      topography: 'islands',
      seed: 123456,
      turnTime: 35,
      suddenDeathTurn: 12,
      crateFrequency: 2,
    });

    const activeWorm = serverEngine.getActiveWorm()!;
    if (activeWorm.ownerPlayerId) {
      expect(serverEngine.canPlayerControl(activeWorm.ownerPlayerId)).toBe(true);
      expect(serverEngine.canPlayerControl('someone_else')).toBe(false);
    }

    const snap = serverEngine.getNetworkSnapshot(1);
    const clientEngine = new GameEngine(serverEngine.config);
    clientEngine.setRemoteControlled(true);
    clientEngine.applyNetworkSnapshot(snap);

    expect(clientEngine.teams[0].ammo.flamethrower).toBe(Infinity);
    expect(clientEngine.worms.length).toBe(4);
    expect(clientEngine.worms[0].ownerPlayerId).toBe('p_ana');
    expect(clientEngine.worms[2].botControlled).toBe(true);
  });

  it('runs a private 1v1 room by code and enforces turn ownership on the server', async () => {
    const g1 = await issueTestGuest();
    const g2 = await issueTestGuest();
    const sdk1 = new Client(`ws://localhost:${TEST_PORT}`);
    const sdk2 = new Client(`ws://localhost:${TEST_PORT}`);

    const room1 = await sdk1.create('poke_match', {
      mode: '1v1',
      privacy: 'private',
      fillWithBots: false,
      guestToken: g1.guestToken,
      name: 'Ash',
      skinId: 'charizorm',
    });

    const lobby1Promise = waitForMessage<LobbySnapshot>(room1, 'lobby_state');
    room1.send('request_state');
    const lobby1 = await lobby1Promise;
    expect(lobby1.roomCode).toHaveLength(6);
    expect(roomRegistry.resolveMatchCode(lobby1.roomCode)).toBe(room1.roomId);

    const lobbyBothPromise = waitForMessage<LobbySnapshot>(
      room1,
      'lobby_state',
      (s) => s.players.length === 2,
    );
    const roomIdByCode = roomRegistry.resolveMatchCode(lobby1.roomCode)!;
    const room2 = await sdk2.joinById(roomIdByCode, {
      guestToken: g2.guestToken,
      name: 'Gary',
      skinId: 'blastworm',
    });
    const lobbyBoth = await lobbyBothPromise;
    expect(lobbyBoth.players.map((p) => p.teamIndex).sort()).toEqual([0, 1]);

    const initP1 = waitForMessage<MatchInitPayload>(room1, 'match_init', undefined, 8000);
    const initP2 = waitForMessage<MatchInitPayload>(room2, 'match_init', undefined, 8000);
    room1.send('start_match');

    const [m1, m2] = await Promise.all([initP1, initP2]);
    expect(m1.config.seed).toBe(m2.config.seed);
    expect(m1.config.teams).toHaveLength(2);
    expect(m1.config.teams[0].members).toHaveLength(3);
    expect(m1.config.teams[1].members).toHaveLength(3);

    await Promise.all([room1.leave(true), room2.leave(true)]);
  }, 15000);

  it('matches a 4-friend party on the same team against 4 random solo players in 4v4', async () => {
    rateLimiter.clearAll();
    const friendGuests = await Promise.all(Array.from({ length: 4 }, () => issueTestGuest()));
    const randomGuests = await Promise.all(Array.from({ length: 4 }, () => issueTestGuest()));
    const friendClients = Array.from({ length: 4 }, () => new Client(`ws://localhost:${TEST_PORT}`));
    const randomClients = Array.from({ length: 4 }, () => new Client(`ws://localhost:${TEST_PORT}`));

    // 1) Friend 1 creates a 4v4 Party (skipReadyCheck for fast deterministic test)
    const leaderRoom = await friendClients[0].create('party_lobby', {
      mode: '4v4',
      queueType: 'casual',
      skipReadyCheck: true,
      guestToken: friendGuests[0].guestToken,
      name: 'Colega1',
      skinId: 'charizorm',
    });
    const partySnap1Promise = waitForMessage<PartySnapshot>(leaderRoom, 'party_state');
    leaderRoom.send('request_state');
    const partySnap1 = await partySnap1Promise;
    const partyId = roomRegistry.resolvePartyCode(partySnap1.partyCode)!;
    expect(partyId).toBe(leaderRoom.roomId);

    // 2) Friends 2, 3, 4 join the same Party by code
    const all4Promise = waitForMessage<PartySnapshot>(
      leaderRoom,
      'party_state',
      (s) => s.members.length === 4,
    );
    const friendRooms = [leaderRoom];
    for (let i = 1; i < 4; i++) {
      const r = await friendClients[i].joinById(partyId, {
        guestToken: friendGuests[i].guestToken,
        name: `Colega${i + 1}`,
        skinId: 'pikaworm',
      });
      friendRooms.push(r);
    }

    await all4Promise;

    const friendMatchPromises = friendRooms.map((r) =>
      waitForMessage<MatchFoundPayload>(r, 'match_found', undefined, 8000),
    );

    leaderRoom.send('start_queue');

    // 3) 4 separate random solo players enter 4v4 quick match queue
    const randomRooms = [];
    const randomMatchPromises: Promise<MatchFoundPayload>[] = [];
    for (let i = 0; i < 4; i++) {
      const r = await randomClients[i].create('party_lobby', {
        mode: '4v4',
        queueType: 'casual',
        skipReadyCheck: true,
        autoQueue: true,
        guestToken: randomGuests[i].guestToken,
        name: `Random${i + 1}`,
        skinId: 'gengworm',
      });
      randomRooms.push(r);
      randomMatchPromises.push(
        waitForMessage<MatchFoundPayload>(r, 'match_found', undefined, 8000),
      );
      r.send('request_state');
    }

    const [friendMatches, randomMatches] = await Promise.all([
      Promise.all(friendMatchPromises),
      Promise.all(randomMatchPromises),
    ]);

    const roomId = friendMatches[0].roomId;
    for (const m of [...friendMatches, ...randomMatches]) {
      expect(m.roomId).toBe(roomId);
      expect(m.mode).toBe('4v4');
    }

    expect(new Set(friendMatches.map((m) => m.teamIndex))).toEqual(new Set([0]));
    expect(new Set(randomMatches.map((m) => m.teamIndex))).toEqual(new Set([1]));

    // Leave party rooms first so connection count stays lean before joining match room
    await Promise.all([
      ...friendRooms.map((r) => r.leave(true)),
      ...randomRooms.map((r) => r.leave(true)),
    ]);

    const joinedMatchRooms = await Promise.all([
      ...friendClients.map((c, i) =>
        c.joinById(roomId, {
          guestToken: friendGuests[i].guestToken,
          name: `Colega${i + 1}`,
          skinId: 'charizorm',
          teamIndex: friendMatches[i].teamIndex,
          partyCode: friendMatches[i].partyCode,
        }),
      ),
      ...randomClients.map((c, i) =>
        c.joinById(roomId, {
          guestToken: randomGuests[i].guestToken,
          name: `Random${i + 1}`,
          skinId: 'gengworm',
          teamIndex: randomMatches[i].teamIndex,
        }),
      ),
    ]);

    const matchInit = await waitForMessage<MatchInitPayload>(
      joinedMatchRooms[0],
      'match_init',
      undefined,
      8000,
    );

    const team0Owners = matchInit.config.teams[0].members.map((m) => m.ownerPlayerId).sort();
    const team1Owners = matchInit.config.teams[1].members.map((m) => m.ownerPlayerId).sort();
    expect(team0Owners).toEqual(friendGuests.map((g) => g.playerId).sort());
    expect(team1Owners).toEqual(randomGuests.map((g) => g.playerId).sort());

    await Promise.all(joinedMatchRooms.map((r) => r.leave(true)));
  }, 20000);

  it('hands disconnected player worms to AI and restores control upon reconnection', async () => {
    const g1 = await issueTestGuest();
    const g2 = await issueTestGuest();
    const sdk1 = new Client(`ws://localhost:${TEST_PORT}`);
    const sdk2 = new Client(`ws://localhost:${TEST_PORT}`);

    const room1 = await sdk1.create('poke_match', {
      mode: '1v1',
      privacy: 'private',
      fillWithBots: false,
      guestToken: g1.guestToken,
      name: 'RedPlayer',
      skinId: 'charizorm',
    });
    const lobby1Promise = waitForMessage<LobbySnapshot>(room1, 'lobby_state');
    room1.send('request_state');
    await lobby1Promise;

    const lobbyBothPromise = waitForMessage<LobbySnapshot>(
      room1,
      'lobby_state',
      (s) => s.players.length === 2,
    );
    const room2 = await sdk2.joinById(room1.roomId, {
      guestToken: g2.guestToken,
      name: 'BluePlayer',
      skinId: 'blastworm',
    });
    await lobbyBothPromise;

    const init1P = waitForMessage<MatchInitPayload>(room1, 'match_init', undefined, 8000);
    const init2P = waitForMessage<MatchInitPayload>(room2, 'match_init', undefined, 8000);
    room1.send('start_match');
    const [init1] = await Promise.all([init1P, init2P]);

    const mirror1 = new GameEngine(init1.config);
    mirror1.setRemoteControlled(true);
    mirror1.applyNetworkSnapshot(init1.snapshot);

    const p2WormIds = new Set(
      mirror1.worms
        .filter((w) => w.ownerPlayerId === g2.playerId)
        .map((w) => w.id),
    );
    expect(p2WormIds.size).toBe(3);

    const aiCoverSyncPromise = waitForMessage<WireStateSync>(
      room1,
      'state_sync',
      (sync) => {
        mirror1.applyWireSync(sync);
        return mirror1.worms
          .filter((w) => p2WormIds.has(w.id))
          .every((w) => w.botControlled === true);
      },
      8000,
    );
    // Reconnection grace: an unconsented drop first only flags the worms as disconnected (a Wi-Fi
    // blip must not hand the shot to the CPU); the AI covers once the grace period expires.
    const graceSyncPromise = waitForMessage<WireStateSync>(
      room1,
      'state_sync',
      (sync) => {
        mirror1.applyWireSync(sync);
        const mine = mirror1.worms.filter((w) => p2WormIds.has(w.id));
        return mine.every((w) => w.disconnected === true && w.botControlled === false);
      },
      4000,
    );
    const droppedAt = Date.now();
    await room2.leave(false);
    await graceSyncPromise;

    await aiCoverSyncPromise;
    expect(Date.now() - droppedAt).toBeGreaterThanOrEqual(DISCONNECT_GRACE_MS - 250);
    expect(
      mirror1.worms
        .filter((w) => p2WormIds.has(w.id))
        .every((w) => w.botControlled === true),
    ).toBe(true);

    // Unauthenticated call MUST be rejected (401), cross-player call MUST be rejected (403)!
    const unauthRes = await fetch(
      `http://localhost:${TEST_PORT}/api/players/${g2.playerId}/active-match`,
    );
    expect(unauthRes.status).toBe(401);

    const crossRes = await fetch(
      `http://localhost:${TEST_PORT}/api/players/${g2.playerId}/active-match`,
      { headers: { Authorization: `Bearer ${g1.guestToken}` } },
    );
    expect(crossRes.status).toBe(403);

    // Owner with signed guestToken gets their active match with AI covering!
    const activeRes = await fetch(
      `http://localhost:${TEST_PORT}/api/players/${g2.playerId}/active-match`,
      { headers: { Authorization: `Bearer ${g2.guestToken}` } },
    );
    expect(activeRes.status).toBe(200);
    const activeData = (await activeRes.json()) as { activeMatch: ActiveMatchInfo | null };
    expect(activeData.activeMatch).not.toBeNull();
    expect(activeData.activeMatch?.roomId).toBe(room1.roomId);
    expect(activeData.activeMatch?.aiCovering).toBe(true);

    const humanRestoredPromise = waitForMessage<WireStateSync>(
      room1,
      'state_sync',
      (sync) => {
        mirror1.applyWireSync(sync);
        return mirror1.worms
          .filter((w) => p2WormIds.has(w.id))
          .every((w) => w.botControlled === false);
      },
      8000,
    );
    const sdk2Rejoin = new Client(`ws://localhost:${TEST_PORT}`);
    const room2Rejoined = await sdk2Rejoin.joinById(room1.roomId, {
      guestToken: g2.guestToken,
      name: 'BluePlayer',
      skinId: 'blastworm',
    });
    const rejoinInitP = waitForMessage<MatchInitPayload>(room2Rejoined, 'match_init', undefined, 8000);
    room2Rejoined.send('request_state');

    const [rejoinInit] = await Promise.all([rejoinInitP, humanRestoredPromise]);
    expect(rejoinInit.config.seed).toBe(init1.config.seed);
    expect(
      mirror1.worms
        .filter((w) => p2WormIds.has(w.id))
        .every((w) => w.botControlled === false),
    ).toBe(true);

    await Promise.all([room1.leave(true), room2Rejoined.leave(true)]);
  }, 15000);

  it('supports accounts, friend requests, direct invites, and ELO ranking leaderboard', async () => {
    rateLimiter.clearAll();
    const base = `http://localhost:${TEST_PORT}`;

    const reg1Res = await fetch(`${base}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'ash_kanto',
        password: 'PikaStrong#99',
        displayName: 'Ash',
        skinId: 'pikaworm',
      }),
    });
    expect(reg1Res.status).toBe(201);
    const s1 = (await reg1Res.json()) as AuthSessionResponse;

    const reg2Res = await fetch(`${base}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'misty_water',
        password: 'StarmieStrong#99',
        displayName: 'Misty',
        skinId: 'blastworm',
      }),
    });
    expect(reg2Res.status).toBe(201);
    const s2 = (await reg2Res.json()) as AuthSessionResponse;

    // Ash adds Misty via Misty's friendCode
    const reqRes = await fetch(`${base}/api/friends/request`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${s1.token}`,
      },
      body: JSON.stringify({ target: s2.account.friendCode }),
    });
    expect(reqRes.ok).toBe(true);

    // Misty accepts Ash's request
    const acceptRes = await fetch(`${base}/api/friends/respond`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${s2.token}`,
      },
      body: JSON.stringify({ fromUserId: s1.account.id, accept: true }),
    });
    expect(acceptRes.ok).toBe(true);

    // Ash creates an active 4v4 party so the invite code is valid on the server
    const ashSdk = new Client(`ws://localhost:${TEST_PORT}`);
    const ashParty = await ashSdk.create('party_lobby', {
      mode: '4v4',
      authToken: s1.token,
    });
    const partySnapP = waitForMessage<PartySnapshot>(ashParty, 'party_state');
    ashParty.send('request_state');
    const partySnap = await partySnapP;

    const invRes = await fetch(`${base}/api/friends/invite`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${s1.token}`,
      },
      body: JSON.stringify({
        friendId: s2.account.id,
        kind: 'party',
        code: partySnap.partyCode,
        mode: '4v4',
      }),
    });
    expect(invRes.ok).toBe(true);

    const mistyFriendsRes = await fetch(`${base}/api/friends`, {
      headers: { Authorization: `Bearer ${s2.token}` },
    });
    const mistyFriends = (await mistyFriendsRes.json()) as FriendsOverviewResponse;
    expect(mistyFriends.friends).toHaveLength(1);
    expect(mistyFriends.friends[0].displayName).toBe('Ash');
    expect(mistyFriends.friends[0].username).toBe(''); // M5 privacy: login username is never leaked
    expect(mistyFriends.friends[0].presence).toBe('in_party');
    expect(mistyFriends.invites).toHaveLength(1);
    expect(mistyFriends.invites[0].code).toBe(partySnap.partyCode);

    // Record a valid ranked 1v1 win for Ash over Misty and verify ELO leaderboard hides userId/username!
    const deltas = accountStore.recordRankedMatch(
      '1v1',
      [
        { playerId: s1.account.id, displayName: 'Ash', teamIndex: 0, damageDealt: 240, kos: 3 },
        { playerId: s2.account.id, displayName: 'Misty', teamIndex: 1, damageDealt: 130, kos: 1 },
      ],
      0,
      false,
      { totalTurns: 6, durationSec: 90 },
    );
    expect(deltas.find((d) => d.playerId === s1.account.id)?.eloDelta).toBeGreaterThan(0);
    expect(deltas.find((d) => d.playerId === s2.account.id)?.eloDelta).toBeLessThan(0);

    const lbRes = await fetch(`${base}/api/leaderboard?mode=1v1`, {
      headers: { Authorization: `Bearer ${s1.token}` },
    });
    const lbData = (await lbRes.json()) as { entries: LeaderboardEntry[] };
    expect(lbData.entries[0].displayName).toBe('Ash');
    expect(lbData.entries[0].isMe).toBe(true);
    expect(lbData.entries[0].wins).toBe(1);
    expect(lbData.entries[1].displayName).toBe('Misty');
    expect(lbData.entries[1].losses).toBe(1);
    // Security: NEVER expose userId or login username in public leaderboard!
    expect('userId' in lbData.entries[0]).toBe(false);
    expect('username' in lbData.entries[0]).toBe(false);

    await ashParty.leave(true);
  });

  it('measures real RTT ping via ping_ack, preserves reconnect on locked rooms, and blocks guests from ranked queue', async () => {
    const g1 = await issueTestGuest();
    const g2 = await issueTestGuest();
    const g3 = await issueTestGuest();
    const sdk1 = new Client(`ws://localhost:${TEST_PORT}`);
    const sdk2 = new Client(`ws://localhost:${TEST_PORT}`);
    const sdk3 = new Client(`ws://localhost:${TEST_PORT}`);

    // 1. Guests cannot queue for Ranked in PartyRoom
    const guestParty = await sdk1.create('party_lobby', {
      guestToken: g1.guestToken,
      name: 'GuestRank',
    });
    const rankedErrP = waitForMessage<{ message: string }>(guestParty, 'room_error');
    guestParty.send('start_queue', { mode: '1v1', queueType: 'ranked' });
    const rankedErr = await rankedErrP;
    expect(rankedErr.message).toMatch(/iniciar sesión con cuenta/i);
    await guestParty.leave(true);

    // 2. Real ping RTT via ping -> pong { t, probe } -> ping_ack { probe }
    const room1 = await sdk1.create('poke_match', {
      mode: '1v1',
      privacy: 'private',
      fillWithBots: false,
      guestToken: g1.guestToken,
      name: 'HostPing',
    });
    const room2 = await sdk2.joinById(room1.roomId, {
      guestToken: g2.guestToken,
      name: 'GuestPing',
    });

    const pongP = waitForMessage<{ t: number; probe?: number }>(room1, 'pong');
    room1.send('ping', { t: Date.now() });
    const pong = await pongP;
    expect(typeof pong.probe).toBe('number');
    // Wait 12ms before replying ping_ack so server measures a real >0ms RTT!
    await new Promise((r) => setTimeout(r, 12));
    room1.send('ping_ack', { probe: pong.probe });
    await new Promise((r) => setTimeout(r, 25));
    const pingLobbyP = waitForMessage<LobbySnapshot>(
      room1,
      'lobby_state',
      (s) => (s.players.find((p) => p.playerId === g1.playerId)?.pingMs ?? 0) >= 8,
    );
    room1.send('request_state', { includeChat: false });
    const pingLobby = await pingLobbyP;
    expect(pingLobby.players.find((p) => p.playerId === g1.playerId)?.pingMs).toBeGreaterThanOrEqual(8);

    // 3. Locking room blocks newcomers (g3) while still allowing existing players (g2) to reconnect mid-match!
    const lockedLobbyP = waitForMessage<LobbySnapshot>(
      room1,
      'lobby_state',
      (s) => s.roomLocked === true,
    );
    room1.send('set_locked', { locked: true });
    await lockedLobbyP;

    await expect(
      sdk3.joinById(room1.roomId, { guestToken: g3.guestToken, name: 'Intruder' }),
    ).rejects.toThrow();

    // Start the locked match, drop g2, and verify g2 can still reconnect cleanly!
    const initP1 = waitForMessage<MatchInitPayload>(room1, 'match_init', undefined, 8000);
    const initP2 = waitForMessage<MatchInitPayload>(room2, 'match_init', undefined, 8000);
    room1.send('start_match');
    await Promise.all([initP1, initP2]);

    await room2.leave(false);
    const reconnected2 = await sdk2.joinById(room1.roomId, {
      guestToken: g2.guestToken,
      name: 'GuestPing',
    });
    expect(reconnected2.roomId).toBe(room1.roomId);

    await Promise.all([room1.leave(true), reconnected2.leave(true)]);
  }, 15000);
});
