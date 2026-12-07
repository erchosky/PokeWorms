import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Server } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { Client } from '@colyseus/sdk';
import { GameEngine } from '../src/engine/GameEngine';
import { CombatResolver } from '../src/engine/CombatResolver';
import { isLocalDevHost } from '../src/net/onlineStorage';
import { GuestSessionResponse, LobbySnapshot, MatchInitPayload, PROTOCOL_VERSION } from '../src/net/protocol';
import { mountApiRoutes } from '../server/apiRoutes';
import { PokeMatchRoom } from '../server/rooms/PokeMatchRoom';
import { PartyRoom } from '../server/rooms/PartyRoom';
import { TournamentManager } from '../server/rooms/TournamentManager';
import { connectionGuard } from '../server/security/ConnectionGuard';
import { rateLimiter } from '../server/security/RateLimiter';
import { maskProfanity, safeSlice, validatePasswordStrength } from '../server/security/textSanitizer';
import { accountStore } from '../server/storage/AccountStore';

const AUDIT_PORT = 2697;

async function issueGuest(): Promise<GuestSessionResponse> {
  const res = await fetch(`http://localhost:${AUDIT_PORT}/api/guest/session`, { method: 'POST' });
  expect(res.status).toBe(201);
  return (await res.json()) as GuestSessionResponse;
}

function waitForMsg<T>(
  room: { onMessage: (type: string, cb: (msg: T) => void) => void },
  type: string,
  predicate?: (msg: T) => boolean,
  timeoutMs: number = 6000,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timeout waiting for ${type}`)), timeoutMs);
    room.onMessage(type, (msg: T) => {
      if (!predicate || predicate(msg)) {
        clearTimeout(timer);
        resolve(msg);
      }
    });
  });
}

describe('Audit Regression Suite (Security, Spectators, Tournaments, Save/Resume, Girder, Stats)', () => {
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
    gameServer.define('party_lobby', PartyRoom);
    await gameServer.listen(AUDIT_PORT);
  });

  afterAll(async () => {
    await gameServer.gracefullyShutdown(false);
  });

  it('blocks __proto__ prototype pollution on /api/telemetry/balance and rejects fake/empty keys', async () => {
    const g = await issueGuest();
    const res = await fetch(`http://localhost:${AUDIT_PORT}/api/telemetry/balance`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${g.guestToken}`,
      },
      body: '{"weapons":{"__proto__":{"shots":99,"totalDamage":999},"invented_gun":{"shots":5}}}',
    });
    expect(res.status).toBe(400);
    // Object.prototype must remain 100% unpolluted!
    expect(({} as Record<string, unknown>).shots).toBeUndefined();
    expect(({} as Record<string, unknown>).totalDamage).toBeUndefined();
  });

  it('validates strict RFC-1918 IPv4 in isLocalDevHost, rejects abc123de, masks spaced profanity, and slices emojis safely', () => {
    expect(isLocalDevHost('localhost')).toBe(true);
    expect(isLocalDevHost('127.0.0.1')).toBe(true);
    expect(isLocalDevHost('192.168.1.42')).toBe(true);
    expect(isLocalDevHost('10.0.0.12')).toBe(true);
    expect(isLocalDevHost('10.evil.com')).toBe(false);
    expect(isLocalDevHost('192.168.attacker.com')).toBe(false);
    expect(isLocalDevHost('172.16.evil.org')).toBe(false);

    expect(validatePasswordStrength('abc123de')).not.toBeNull();
    expect(validatePasswordStrength('P0keWorms!2026')).toBeNull();

    expect(maskProfanity('eres un p u t a')).not.toContain('p u t a');
    const emojiStr = '🔥🔥🔥🔥🔥abc';
    const sliced = safeSlice(emojiStr, 3);
    expect(sliced).toBe('🔥🔥🔥');
    expect(sliced.length).toBe(6); // 3 full surrogate pairs, zero broken code units
  });

  it('lets a spectator join a 1v1 room without stealing the second player slot AND lets a spectator watch a full 2/2 match', async () => {
    const g1 = await issueGuest();
    const g2 = await issueGuest();
    const gSpec = await issueGuest();
    const sdk1 = new Client(`ws://localhost:${AUDIT_PORT}`);
    const sdk2 = new Client(`ws://localhost:${AUDIT_PORT}`);
    const sdkSpec = new Client(`ws://localhost:${AUDIT_PORT}`);

    const r1 = await sdk1.create('poke_match', {
      mode: '1v1',
      privacy: 'public',
      fillWithBots: false,
      guestToken: g1.guestToken,
      name: 'P1',
      protocolVersion: PROTOCOL_VERSION,
    });
    r1.onMessage('chat_msg', () => {});
    r1.onMessage('session_identity', () => {});
    r1.onMessage('state_sync', () => {});
    r1.onMessage('engine_events', () => {});

    // Spectator joins lobby FIRST — must NOT block Player 2 from joining 1v1!
    const rSpec = await sdkSpec.joinById(r1.roomId, {
      guestToken: gSpec.guestToken,
      name: 'Spec1',
      protocolVersion: PROTOCOL_VERSION,
      spectate: true,
    });
    rSpec.onMessage('chat_msg', () => {});
    rSpec.onMessage('state_sync', () => {});
    rSpec.onMessage('engine_events', () => {});

    // Player 2 joins the 1v1 room cleanly despite spectator already inside!
    const r2 = await sdk2.joinById(r1.roomId, {
      guestToken: g2.guestToken,
      name: 'P2',
      protocolVersion: PROTOCOL_VERSION,
    });
    r2.onMessage('chat_msg', () => {});
    r2.onMessage('session_identity', () => {});
    r2.onMessage('state_sync', () => {});
    r2.onMessage('engine_events', () => {});

    const lobbySnap = await waitForMsg<LobbySnapshot>(
      r1,
      'lobby_state',
      (s) => s.players.length === 2 && (s.spectatorsCount ?? 0) === 1,
    );
    expect(lobbySnap.players.length).toBe(2);
    expect(lobbySnap.spectatorsCount).toBe(1);

    // Start the full 2/2 match and confirm spectator receives live match_init
    const specInitP = waitForMsg<MatchInitPayload>(rSpec, 'match_init');
    r1.send('start_match');
    const specInit = await specInitP;
    expect(specInit.snapshot.worms.length).toBe(6); // 3v3 in 1v1

    await rSpec.leave();
    await r2.leave();
    await r1.leave();
  });

  it('completes 5-player and 6-player tournaments cleanly to a champion with ELO-seeded BYEs', () => {
    for (const count of [5, 6, 7]) {
      const tm = new TournamentManager();
      const players = Array.from({ length: count }, (_, i) => ({
        playerId: `p${i + 1}`,
        name: `Player${i + 1}`,
        elo: 1500 - i * 80,
      }));
      const start = tm.start(players);
      expect(start.ok).toBe(true);
      if (!start.ok) continue;
      expect(start.byeCount).toBe(8 - count);

      let safety = 0;
      while (tm.isActive() && safety < 12) {
        safety++;
        const cur = tm.getCurrentMatch();
        expect(cur).not.toBeNull();
        expect(cur!.playerAId).toBeTruthy();
        expect(cur!.playerBId).toBeTruthy();
        tm.recordWinner(cur!.playerAId!);
      }
      const finalSnap = tm.getSnapshot()!;
      expect(finalSnap.active).toBe(false);
      expect(finalSnap.championId).toBe('p1'); // #1 ELO seed wins every match cleanly
    }
  });

  it('preserves exact terrain craters and PRNG state across exportLocalSaveState / restoreLocalSaveState', () => {
    const cfg = {
      seed: 777123,
      biome: 'kanto_meadow' as const,
      topography: 'islands' as const,
      turnTime: 30,
      suddenDeathTurn: 12,
      crateFrequency: 0.4,
      scheme: 'classic' as const,
      teams: [
        { id: 't1', name: 'R', color: '#EF4444', controller: 'human' as const, members: [{ name: 'A', skinId: 'charizorm' as const }] },
        { id: 't2', name: 'B', color: '#3B82F6', controller: 'human' as const, members: [{ name: 'B', skinId: 'blastworm' as const }] },
      ],
    };
    const eng1 = new GameEngine(cfg);
    // Carve a big crater directly into solid terrain and advance RNG
    const w0 = eng1.worms[0];
    eng1.terrain.carveCircle(w0.x, w0.y + 24, 52);
    eng1.rng.next();
    eng1.rng.next();
    const saved = eng1.exportLocalSaveState();
    const expectedNextRng = eng1.rng.next();
    expect(saved.terrainRle && saved.terrainRle.length).toBeGreaterThan(10);

    // Restore into a brand-new GameEngine instance
    const eng2 = new GameEngine(cfg);
    eng2.restoreLocalSaveState(saved);
    expect(eng2.terrain.isSolid(w0.x, w0.y + 24)).toBe(false);
    expect(eng2.rng.next()).toBe(expectedNextRng);
  });

  it('prevents Rock Girder from trapping worms across its full 92px span and normalizes all Ranked stats', () => {
    const cfg = {
      seed: 55501,
      biome: 'kanto_meadow' as const,
      topography: 'islands' as const,
      turnTime: 30,
      suddenDeathTurn: 12,
      crateFrequency: 0.4,
      scheme: 'competitive' as const,
      normalizeStats: true,
      teams: [
        { id: 't1', name: 'R', color: '#EF4444', controller: 'human' as const, members: [{ name: 'Pika', skinId: 'pikaworm' as const }] },
        { id: 't2', name: 'B', color: '#3B82F6', controller: 'human' as const, members: [{ name: 'Snor', skinId: 'snorworm' as const }] },
      ],
    };
    const eng = new GameEngine(cfg);
    eng.turnMachine.phase = 'PLAYER_CONTROL';
    const w = eng.getActiveWorm()!;
    eng.selectWeapon('rock_girder', false);

    // Click 42px horizontally from worm center — inside 92px girder half-length (46px)! MUST be rejected!
    const ok = eng.handleMapClick(w.x + 42, w.y, false, 0);
    expect(ok).toBe(false);

    // Normalized stats equal weight, knockback, and status immunity across Pikaworm & Snorworm
    expect(CombatResolver.getEffectiveWeight(eng.worms[0])).toBe(CombatResolver.getEffectiveWeight(eng.worms[1]));
    expect(CombatResolver.getEffectiveKnockbackMod(eng.worms[0])).toBe(CombatResolver.getEffectiveKnockbackMod(eng.worms[1]));
    expect(CombatResolver.canApplyStatus(eng.worms[0], 'paralyze')).toBe(true);
  });

  it('supports GDPR account deletion via DELETE /api/auth/account and automatic season soft-reset', async () => {
    const regRes = await fetch(`http://localhost:${AUDIT_PORT}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'gdpr_user_1',
        password: 'StrongPassword!99',
        displayName: 'GDPRTester',
      }),
    });
    expect(regRes.status).toBe(201);
    const { token } = (await regRes.json()) as { token: string };

    const delRes = await fetch(`http://localhost:${AUDIT_PORT}/api/auth/account`, {
      method: 'DELETE',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ password: 'StrongPassword!99' }),
    });
    expect(delRes.status).toBe(200);

    // Token is immediately invalid after deletion
    const meRes = await fetch(`http://localhost:${AUDIT_PORT}/api/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(meRes.status).toBe(401);

    // Season transition helper executes cleanly
    const transitioned = accountStore.ensureCurrentSeason('S2-2026');
    expect(transitioned).toBe(true);
    expect(accountStore.ensureCurrentSeason('S2-2026')).toBe(false);
  });
});
