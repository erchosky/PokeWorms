import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Server } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { Client } from '@colyseus/sdk';
import {
  CURRENT_SEASON_ID,
  GuestSessionResponse,
  LobbySnapshot,
  MatchInitPayload,
  PROTOCOL_VERSION,
  ServerHealthInfo,
} from '../../src/net/protocol';
import { isTrustedAuthOrigin } from '../../src/net/onlineStorage';
import { mountApiRoutes } from '../../server/apiRoutes';
import { PokeMatchRoom } from '../../server/rooms/PokeMatchRoom';
import { PartyRoom } from '../../server/rooms/PartyRoom';
import { connectionGuard } from '../../server/security/ConnectionGuard';
import { rateLimiter } from '../../server/security/RateLimiter';
import { reconcileLagCompensatedPower } from '../../server/security/roomSecurity';
import {
  accountStore,
  applyInactivityDecay,
  applySeasonSoftReset,
  getDynamicEloKFactor,
} from '../../server/storage/AccountStore';

const FAIR_PORT = 2694;

async function issueGuest(): Promise<GuestSessionResponse> {
  const res = await fetch(`http://localhost:${FAIR_PORT}/api/guest/session`, { method: 'POST' });
  expect(res.status).toBe(201);
  return (await res.json()) as GuestSessionResponse;
}

function waitForMessage<T>(
  room: { onMessage: (type: string, cb: (msg: T) => void) => void },
  type: string,
  predicate?: (msg: T) => boolean,
  timeoutMs: number = 6000,
): Promise<T> {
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

describe('Online Fairness, Protocol Versioning, Spectator Mode, Seasons & Telemetry', () => {
  let gameServer: Server;

  beforeAll(async () => {
    process.env.ADMIN_API_KEY = 'test-admin-secret-key-2026';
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
    await gameServer.listen(FAIR_PORT);
  });

  afterAll(async () => {
    await gameServer.gracefullyShutdown(false);
  });

  it('reconciles lag-compensated shot power fairly while blocking instant-max-power spoofing', () => {
    // Player released at 0.68 locally, server saw 0.60 due to ~90ms RTT jitter -> honors exact 0.68!
    expect(reconcileLagCompensatedPower(0.68, 0.60)).toBeCloseTo(0.68, 4);
    // Cheater sends 1.0 after 10ms of charging (server saw 0.10) -> tightly clamped to 0.20 (+10% max)!
    expect(reconcileLagCompensatedPower(1.0, 0.10)).toBeCloseTo(0.20, 4);
    // NaN / invalid clientPower rejected cleanly
    expect(reconcileLagCompensatedPower(Number.NaN, 0.5)).toBeUndefined();
  });

  it('enforces trusted auth origins, dynamic ELO K-factor, season soft-reset & inactivity decay', () => {
    expect(isTrustedAuthOrigin('http://localhost:2567')).toBe(true);
    expect(isTrustedAuthOrigin('https://evil-phishing.example.com')).toBe(false);

    expect(getDynamicEloKFactor(1000, 3)).toBe(48); // provisional
    expect(getDynamicEloKFactor(1300, 15)).toBe(32); // standard
    expect(getDynamicEloKFactor(1850, 40)).toBe(24); // master

    expect(applySeasonSoftReset(1600)).toBe(1300);
    expect(applySeasonSoftReset(800)).toBe(900);

    expect(applyInactivityDecay(1700, 20)).toBe(1700); // under 21 days -> no decay
    expect(applyInactivityDecay(1700, 35)).toBe(1680); // 2 weeks over 21 days -> -20 ELO
    expect(applyInactivityDecay(1400, 60)).toBe(1400); // below 1500 -> protected
  });

  it('rejects incompatible protocolVersion and supports live Spectator Mode without taking a team slot', async () => {
    const gHost = await issueGuest();
    const gSpec = await issueGuest();
    const sdkHost = new Client(`ws://localhost:${FAIR_PORT}`);
    const sdkSpec = new Client(`ws://localhost:${FAIR_PORT}`);

    const hostRoom = await sdkHost.create('poke_match', {
      mode: '1v1',
      privacy: 'public',
      fillWithBots: true,
      guestToken: gHost.guestToken,
      name: 'HostSpecTest',
      protocolVersion: PROTOCOL_VERSION,
    });
    hostRoom.onMessage('chat_msg', () => {});
    hostRoom.onMessage('session_identity', () => {});
    hostRoom.onMessage('state_sync', () => {});
    hostRoom.onMessage('engine_events', () => {});

    // 1. Mismatched protocolVersion MUST be rejected!
    await expect(
      sdkSpec.joinById(hostRoom.roomId, {
        guestToken: gSpec.guestToken,
        name: 'OldClient',
        protocolVersion: PROTOCOL_VERSION + 99,
      }),
    ).rejects.toThrow(/Versión incompatible/i);

    // 2. Start match with bots so room enters 'playing' phase
    const hostInitP = waitForMessage<MatchInitPayload>(hostRoom, 'match_init');
    hostRoom.send('start_match');
    await hostInitP;

    // 3. Join as Spectator mid-match -> admitted, gets match_init & spectatorsCount=1, does NOT appear in players!
    const specRoom = await sdkSpec.joinById(hostRoom.roomId, {
      guestToken: gSpec.guestToken,
      name: 'Watcher',
      protocolVersion: PROTOCOL_VERSION,
      spectate: true,
    });
    specRoom.onMessage('chat_msg', () => {});
    specRoom.onMessage('state_sync', () => {});
    specRoom.onMessage('engine_events', () => {});

    const specLobbyP = waitForMessage<LobbySnapshot>(
      specRoom,
      'lobby_state',
      (s) => (s.spectatorsCount ?? 0) === 1,
    );
    const specInitP = waitForMessage<MatchInitPayload>(specRoom, 'match_init');

    const [specLobby, specInit] = await Promise.all([specLobbyP, specInitP]);
    expect(specLobby.spectatorsCount).toBe(1);
    expect(specLobby.players.length).toBe(1); // Only the host is a player; spectator is NOT in players!
    expect(specInit.snapshot.worms.length).toBeGreaterThanOrEqual(2);

    await specRoom.leave();
    await hostRoom.leave();
  });

  it('exposes protocolVersion & seasonId on /api/health and records balance + client-error telemetry', async () => {
    const base = `http://localhost:${FAIR_PORT}`;

    const healthRes = await fetch(`${base}/api/health`);
    expect(healthRes.status).toBe(200);
    const health = (await healthRes.json()) as ServerHealthInfo;
    expect(health.ok).toBe(true);
    expect(health.protocolVersion).toBe(PROTOCOL_VERSION);
    expect(health.seasonId).toBe(CURRENT_SEASON_ID);

    const balRes = await fetch(`${base}/api/telemetry/balance`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        weapons: { flamethrower: { shots: 4, totalDamage: 120, kos: 1 } },
        skins: { charizorm: { picks: 1, wins: 1, kos: 2 } },
      }),
    });
    expect(balRes.status).toBe(202);

    const errRes = await fetch(`${base}/api/telemetry/client-error`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'error', message: 'Test WebGL context lost', source: 'CanvasRenderer' }),
    });
    expect(errRes.status).toBe(202);

    const adminTel = await fetch(`${base}/api/admin/telemetry`, {
      headers: { 'X-Admin-Key': 'test-admin-secret-key-2026' },
    });
    expect(adminTel.status).toBe(200);
    const telJson = (await adminTel.json()) as {
      balance: { matchesReported: number; weapons: Record<string, { shots: number }> };
      clientErrors: Array<{ message: string }>;
    };
    expect(telJson.balance.matchesReported).toBeGreaterThanOrEqual(1);
    expect(telJson.balance.weapons.flamethrower.shots).toBeGreaterThanOrEqual(4);
    expect(telJson.clientErrors.some((e) => e.message.includes('WebGL'))).toBe(true);
  });
});
