import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Server } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { Client } from '@colyseus/sdk';
import { GameEngine } from '../../src/engine/GameEngine';
import { InputState, WORLD_HEIGHT, WORLD_WIDTH } from '../../src/engine/types';
import { mountApiRoutes } from '../../server/apiRoutes';
import { PartyRoom } from '../../server/rooms/PartyRoom';
import { PokeMatchRoom } from '../../server/rooms/PokeMatchRoom';
import { connectionGuard } from '../../server/security/ConnectionGuard';
import { rateLimiter } from '../../server/security/RateLimiter';
import { RoomMessageGuard, sanitizeInputPatch, validateWorldCoords } from '../../server/security/roomSecurity';
import { securityLogger } from '../../server/security/SecurityLogger';
import {
  isReservedDisplayName,
  sanitizeChatMessage,
  sanitizeDisplayName,
  validatePasswordStrength,
} from '../../server/security/textSanitizer';
import { AccountStore, accountStore } from '../../server/storage/AccountStore';

const SEC_PORT = 2689;

describe('Security Hardening Suite (Critical, Important, API/Net, Ops)', () => {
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
    await gameServer.listen(SEC_PORT);
  });

  beforeEach(() => {
    accountStore.resetForTesting();
    rateLimiter.clearAll();
    connectionGuard.resetForTesting();
    securityLogger.clearForTesting();
  });

  afterAll(async () => {
    accountStore.resetForTesting();
    rateLimiter.clearAll();
    connectionGuard.resetForTesting();
    await gameServer.gracefullyShutdown(false);
  });

  it('rejects non-boolean inputs in GameEngine.setInput and sanitizeInputPatch', () => {
    const engine = new GameEngine({
      teams: [
        {
          id: 'team_1',
          name: 'Red',
          color: '#EF4444',
          controller: 'human',
          members: [{ name: 'A', skinId: 'charizorm' }],
        },
        {
          id: 'team_2',
          name: 'Blue',
          color: '#3B82F6',
          controller: 'human',
          members: [{ name: 'B', skinId: 'blastworm' }],
        },
      ],
      biome: 'kanto_meadow',
      topography: 'islands',
      seed: 424242,
      turnTime: 35,
      suddenDeathTurn: 12,
      crateFrequency: 2,
    });

    // Malicious truthy string "x" must NOT be accepted as boolean!
    const badPatch = { left: 'x', fireJustPressed: 1, right: true } as unknown as Partial<InputState>;
    const sanitized = sanitizeInputPatch(badPatch);
    expect(sanitized).toEqual({ right: true });

    engine.setInput(badPatch);
    expect((engine as unknown as { input: InputState }).input.left).toBe(false);
    expect((engine as unknown as { input: InputState }).input.fireJustPressed).toBe(false);
    expect((engine as unknown as { input: InputState }).input.right).toBe(true);
  });

  it('rejects NaN / Infinity and clamps out-of-bounds world coordinates', () => {
    expect(validateWorldCoords(Number.NaN, 100)).toBeNull();
    expect(validateWorldCoords(100, Number.POSITIVE_INFINITY)).toBeNull();
    expect(validateWorldCoords('50', 100)).toBeNull();
    expect(validateWorldCoords(-999, 99999)).toEqual({ wx: 0, wy: WORLD_HEIGHT });
    expect(validateWorldCoords(WORLD_WIDTH + 50, -20)).toEqual({ wx: WORLD_WIDTH, wy: 0 });
  });

  it('sanitizes RTL/BiDi overrides, control chars, spam floods, and profanity', () => {
    const rtlName = 'Ash\u202E\u0007\u200Bevil';
    expect(sanitizeDisplayName(rtlName, 'Fallback')).toBe('Ashevil');

    const floodAndSwear = 'holaaaaaaaaa puta \u202Etest';
    const clean = sanitizeChatMessage(floodAndSwear);
    expect(clean).not.toContain('\u202E');
    expect(clean).not.toMatch(/puta/i);
    expect(clean).toContain('holaaa');
  });

  it('enforces strong 8+ char passwords, rate limits login, and supports change-password & logout-all', async () => {
    expect(validatePasswordStrength('1234')).not.toBeNull();
    expect(validatePasswordStrength('password')).not.toBeNull();
    expect(validatePasswordStrength('12345678')).not.toBeNull();
    expect(validatePasswordStrength('ash_kanto', 'ash_kanto')).not.toBeNull();
    expect(validatePasswordStrength('Rayquaza!2026', 'ash_kanto')).toBeNull();

    const base = `http://localhost:${SEC_PORT}`;
    const reg = await fetch(`${base}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'red_champ',
        password: 'Charizard!99',
        displayName: 'Red',
      }),
    });
    expect(reg.status).toBe(201);
    const { token: token1, account } = (await reg.json()) as {
      token: string;
      account: { id: string };
    };

    // Duplicate registration returns generic error (no username enumeration)
    const dup = await fetch(`${base}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'red_champ',
        password: 'AnotherStrong!99',
      }),
    });
    expect(dup.status).toBe(400);
    const dupBody = (await dup.json()) as { error: string };
    expect(dupBody.error).not.toContain('ya está registrado');

    // Enforce max 5 sessions per account
    for (let i = 0; i < 6; i++) {
      await accountStore.login('red_champ', 'Charizard!99');
    }
    expect(accountStore.countActiveSessions(account.id)).toBeLessThanOrEqual(5);

    // Create a second session, then change password -> old sessions MUST be invalidated!
    const login2 = await accountStore.login('red_champ', 'Charizard!99');
    const changeRes = await fetch(`${base}/api/auth/change-password`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${login2.token}`,
      },
      body: JSON.stringify({
        currentPassword: 'Charizard!99',
        newPassword: 'MewtwoUltra!2026',
      }),
    });
    expect(changeRes.status).toBe(200);
    const { token: freshToken } = (await changeRes.json()) as { token: string };

    expect(accountStore.authenticateToken(token1)).toBeNull();
    expect(accountStore.authenticateToken(login2.token)).toBeNull();
    expect(accountStore.authenticateToken(freshToken)?.id).toBe(account.id);

    // Logout-all revokes even the fresh session
    const logoutAllRes = await fetch(`${base}/api/auth/logout-all`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${freshToken}` },
    });
    expect(logoutAllRes.status).toBe(200);
    expect(accountStore.authenticateToken(freshToken)).toBeNull();

    // Brute-force login rate limit: 5 failed attempts -> 6th returns 429!
    for (let i = 0; i < 5; i++) {
      const failRes = await fetch(`${base}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'red_champ', password: 'WrongPassword!1' }),
      });
      expect(failRes.status).toBe(401);
    }
    const blockedRes = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'red_champ', password: 'WrongPassword!1' }),
    });
    expect(blockedRes.status).toBe(429);
  });

  it('blocks forged acc_* IDs, generates server guest_* IDs, and enforces account/IP bans in rooms', async () => {
    const sdk = new Client(`ws://localhost:${SEC_PORT}`);

    // Forged acc_ playerId without authToken MUST be rejected!
    await expect(
      sdk.create('poke_match', {
        mode: '1v1',
        playerId: 'acc_forged123456',
        name: 'Hacker',
      }),
    ).rejects.toThrow();

    // Unauthenticated guest gets a server-generated `guest_*` ID (ignoring client playerId!)
    const guestRoom = await sdk.create('poke_match', {
      mode: '1v1',
      playerId: 'my_custom_spoofed_id',
      name: 'Guesty',
    });
    const identity = await new Promise<{ playerId: string; guestToken?: string }>((resolve) => {
      guestRoom.onMessage('session_identity', (m) => resolve(m));
      guestRoom.send('request_state');
    });
    expect(identity.playerId).toMatch(/^guest_[a-f0-9]{16}$/);
    expect(identity.guestToken).toMatch(/^gst_guest_/);
    await guestRoom.leave(true);

    // Banned account cannot login or join rooms!
    const acc = await accountStore.register('banned_guy', 'StrongPass!88', 'BannedGuy');
    accountStore.banAccount(acc.account.id, 'Trampas detectadas');
    await expect(accountStore.login('banned_guy', 'StrongPass!88')).rejects.toThrow(/suspendida/);
    await expect(
      sdk.create('poke_match', { mode: '1v1', authToken: acc.token }),
    ).rejects.toThrow();
  });

  it('enforces ELO anti-boosting (short-match filter, 3/day pair cap, abandon penalty) and SQLite backups', async () => {
    const p1 = await accountStore.register('elo_player_a', 'StrongPass!11', 'PlayerA');
    const p2 = await accountStore.register('elo_player_b', 'StrongPass!22', 'PlayerB');

    const participants = [
      { playerId: p1.account.id, displayName: 'PlayerA', teamIndex: 0 as const, damageDealt: 150, kos: 2 },
      { playerId: p2.account.id, displayName: 'PlayerB', teamIndex: 1 as const, damageDealt: 90, kos: 1 },
    ];

    // Ultra-short match is ignored for ELO
    expect(
      accountStore.recordRankedMatch('1v1', participants, 0, false, {
        totalTurns: 1,
        durationSec: 5,
      }),
    ).toEqual([]);

    // Up to 3 ranked matches/day between the same pair award ELO; 4th is blocked!
    for (let i = 0; i < 3; i++) {
      const d = accountStore.recordRankedMatch('1v1', participants, 0, false, {
        totalTurns: 5,
        durationSec: 60,
      });
      expect(d).toHaveLength(2);
    }
    const fourth = accountStore.recordRankedMatch('1v1', participants, 0, false, {
      totalTurns: 5,
      durationSec: 60,
    });
    expect(fourth).toEqual([]);

    // Abandon penalty deducts ELO immediately
    const beforeElo = accountStore.getPlayerElo(p2.account.id, '1v1');
    const penalty = accountStore.applyAbandonPenalty(p2.account.id, '1v1');
    expect(penalty?.eloDelta).toBeLessThan(0);
    expect(accountStore.getPlayerElo(p2.account.id, '1v1')).toBeLessThan(beforeElo);

    // Real file-backed SQLite DB + VACUUM INTO backup test
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pokeworms-sqlite-'));
    try {
      const dbFile = path.join(tmpDir, 'test.sqlite');
      const fileStore = new AccountStore(dbFile);
      await fileStore.register('backup_user', 'BackupPass!99', 'BackupUser');
      const backupPath = fileStore.createBackup();
      expect(backupPath).not.toBeNull();
      expect(fs.existsSync(backupPath!)).toBe(true);
      fileStore.close();
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('prevents H1 parallel login race, H3 XFF spoofing, Cyrillic reserved names, and same-IP spam kick bans', async () => {
    const base = `http://localhost:${SEC_PORT}`;
    await accountStore.register('race_victim', 'CorrectPass!99', 'RaceVictim');

    // H1: fire 12 concurrent invalid login attempts -> synchronous rate-limit blocks >5 with 429
    const statuses = await Promise.all(
      Array.from({ length: 12 }, () =>
        fetch(`${base}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username: 'race_victim', password: 'WrongPassword!1' }),
        }).then((r) => r.status),
      ),
    );
    const num401 = statuses.filter((s) => s === 401).length;
    const num429 = statuses.filter((s) => s === 429).length;
    expect(num401).toBeLessThanOrEqual(5);
    expect(num429).toBeGreaterThanOrEqual(7);

    // H3: X-Forwarded-For is ignored when TRUST_PROXY !== 'true'
    const prevTrust = process.env.TRUST_PROXY;
    delete process.env.TRUST_PROXY;
    expect(connectionGuard.resolveTrustedIp('1.2.3.4, 5.6.7.8', '10.0.0.5')).toBe('10.0.0.5');
    process.env.TRUST_PROXY = 'true';
    expect(connectionGuard.resolveTrustedIp('1.2.3.4, 203.0.113.9', '127.0.0.1')).toBe('203.0.113.9');
    if (prevTrust === undefined) delete process.env.TRUST_PROXY;
    else process.env.TRUST_PROXY = prevTrust;

    // Reserved names with Cyrillic homoglyphs & leetspeak are blocked for accounts AND guests
    expect(isReservedDisplayName('Sistema')).toBe(true);
    expect(isReservedDisplayName('Sistem\u0430')).toBe(true); // Cyrillic 'а'
    expect(isReservedDisplayName('[CPU] Pikachu')).toBe(true);
    expect(isReservedDisplayName('Adm1n')).toBe(true);
    expect(isReservedDisplayName('AshKetchum')).toBe(false);
    await expect(
      accountStore.register('sneaky_sys', 'StrongPass!99', 'Sistem\u0430'),
    ).rejects.toThrow(/reservado/);

    // Same-IP spam kick: kicking playerA kicks ONLY playerA, leaves playerB unblocked, and fires leave() ONCE!
    const guard = new RoomMessageGuard();
    let leaveCalls = 0;
    const fakeClientA = {
      sessionId: 'sess_a',
      send: () => {},
      leave: () => {
        leaveCalls++;
      },
    } as unknown as import('@colyseus/core').Client;
    for (let i = 0; i < 60; i++) {
      guard.checkMessage(fakeClientA, 'chat', { ip: '192.168.1.50', userId: 'player_a' });
    }
    expect(leaveCalls).toBe(1);
    expect(guard.isKicked('player_a')).toBe(true);
    expect(guard.isKicked('player_b')).toBe(false);
    guard.dispose();
  });

  it('enforces second-round pentest & stability fixes (live ban kick, G2/G4/G7, M1/M4/M6, null payload immunity, async worker backup)', async () => {
    const base = `http://localhost:${SEC_PORT}`;
    const sdk = new Client(`ws://localhost:${SEC_PORT}`);

    // G4: keyboard walks and repeated patterns are rejected
    for (const weak of ['qwertyuiop', '12341234', 'iloveyou1', 'aaaa1111']) {
      await expect(
        accountStore.register('weak_test_u', weak, 'Trainer'),
      ).rejects.toThrow();
    }

    // G7: compound impersonation names are rejected
    expect(isReservedDisplayName('Moderador Juan')).toBe(true);
    expect(isReservedDisplayName('PokeWorms Team')).toBe(true);
    expect(isReservedDisplayName('Soporte tecnico')).toBe(true);
    expect(isReservedDisplayName('Entrenador Rojo')).toBe(false);

    // M6: omitted displayName defaults to Entrenador_XXXX instead of leaking login username
    const anonReg = await accountStore.register('secret_login_99', 'ValidPass!88', '');
    expect(anonReg.account.displayName).not.toBe('secret_login_99');
    expect(anonReg.account.displayName).toMatch(/^Entrenador_/);

    // G1: banning an account immediately kicks its active WebSocket room!
    const liveVictim = await accountStore.register('live_ban_victim', 'ValidPass!77', 'LiveVictim');
    const liveRoom = await sdk.create('poke_match', {
      mode: '1v1',
      authToken: liveVictim.token,
    });
    const kickedPromise = new Promise<number>((resolve) => {
      liveRoom.onLeave((code) => resolve(code));
    });
    // Also verify null payload crash immunity in PokeMatchRoom before banning!
    liveRoom.send('update_profile', null);
    liveRoom.send('map_ping', { emoteId: { evil: 'x'.repeat(2000) } });
    await new Promise((r) => setTimeout(r, 60));

    accountStore.banAccount(liveVictim.account.id, 'Ban en vivo');
    const leaveCode = await Promise.race([
      kickedPromise,
      new Promise<number>((resolve) => setTimeout(() => resolve(-1), 2000)),
    ]);
    expect(leaveCode).toBeGreaterThanOrEqual(4000);

    // M1: banned account with WRONG password returns 401 (no ban oracle before password check!)
    const wrongPwBanned = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'live_ban_victim', password: 'DefinitelyWrong!1' }),
    });
    expect(wrongPwBanned.status).toBe(401);

    // G2: punctuation variants (victim!) share the same rate-limit bucket as victim
    await accountStore.register('punct_victim', 'ValidPass!66', 'PunctVictim');
    for (let i = 0; i < 5; i++) {
      const r = await fetch(`${base}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: `punct_victim${'!'.repeat(i)}`, password: 'Wrong!111' }),
      });
      expect(r.status).toBe(401);
    }
    const sixthPunct = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'punct_victim!!!!!', password: 'Wrong!111' }),
    });
    expect(sixthPunct.status).toBe(429);

    // M4: admin endpoint throttles repeated invalid API keys with 429
    const prevAdminKey = process.env.ADMIN_API_KEY;
    process.env.ADMIN_API_KEY = 'super-secret-admin-key-test-12345';
    try {
      let saw429 = false;
      for (let i = 0; i < 10; i++) {
        const res = await fetch(`${base}/api/admin/bans`, {
          headers: { 'x-admin-key': `wrong-key-${i}` },
        });
        if (res.status === 429) {
          saw429 = true;
          break;
        }
      }
      expect(saw429).toBe(true);
    } finally {
      if (prevAdminKey === undefined) delete process.env.ADMIN_API_KEY;
      else process.env.ADMIN_API_KEY = prevAdminKey;
    }

    // PartyRoom null payload crash immunity
    const party = await sdk.create('party_lobby', { mode: '4v4', name: 'SafeLeader' });
    party.send('update_profile', null);
    party.send('set_mode', null);
    party.send('chat', null);
    await new Promise((r) => setTimeout(r, 80));
    await party.leave(true);

    // Async worker-thread SQLite backup succeeds non-blockingly
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pokeworms-async-backup-'));
    try {
      const dbFile = path.join(tmpDir, 'async.sqlite');
      const fileStore = new AccountStore(dbFile);
      await fileStore.register('async_backup_user', 'BackupPass!99', 'AsyncUser');
      const asyncBackupPath = await fileStore.createBackupAsync();
      expect(asyncBackupPath).not.toBeNull();
      expect(fs.existsSync(asyncBackupPath!)).toBe(true);
      fileStore.close();
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
