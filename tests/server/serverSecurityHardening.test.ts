import type { AddressInfo } from 'node:net';
import type { Server as HttpServer } from 'node:http';
import express from 'express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getSchemeById } from '../../src/data/schemes';
import { bodyString, publicErrorMessage } from '../../server/api/apiHelpers';
import { mountApiRoutes } from '../../server/apiRoutes';
import { PartyRoom } from '../../server/rooms/PartyRoom';
import { PokeMatchRoom } from '../../server/rooms/PokeMatchRoom';
import { sanitizeMapSeed } from '../../server/rooms/match/roomShared';
import { rateLimiter } from '../../server/security/RateLimiter';
import {
  isReservedDisplayName,
  sanitizeChatMessage,
  sanitizeDisplayName,
} from '../../server/security/textSanitizer';
import { accountStore } from '../../server/storage/AccountStore';

const PASSWORD = 'Tr0ub4dor&3-xyz!';

describe('Room input hardening', () => {
  it('never resolves inherited object keys as match schemes', () => {
    for (const evil of ['toString', '__proto__', 'constructor', 'hasOwnProperty']) {
      expect(getSchemeById(evil as never).id).toBe('classic');
    }
    expect(getSchemeById('competitive').id).toBe('competitive');
  });

  it('keeps map seeds inside the 31-bit integer range', () => {
    expect(sanitizeMapSeed(123456)).toBe(123456);
    expect(sanitizeMapSeed(-42.9)).toBe(42);
    for (const raw of [1e308, Number.MAX_SAFE_INTEGER, 2 ** 40]) {
      const seed = sanitizeMapSeed(raw);
      expect(Number.isSafeInteger(seed)).toBe(true);
      expect(seed).toBeGreaterThan(0);
      expect(seed).toBeLessThan(2 ** 31);
    }
    expect(Number.isFinite(sanitizeMapSeed(Number.NaN))).toBe(true);
    expect(Number.isFinite(sanitizeMapSeed('9' as unknown))).toBe(true);
  });

  it('caps the total messages per second each client may send', () => {
    expect(new PokeMatchRoom().maxMessagesPerSecond).toBe(120);
    expect(new PartyRoom().maxMessagesPerSecond).toBe(40);
  });
});

describe('Text sanitizer hardening', () => {
  it('strips invisible fillers so names cannot be blank or hide reserved words', () => {
    expect(sanitizeDisplayName('ㅤㅤㅤ', 'Fallback')).toBe('Fallback');
    expect(sanitizeDisplayName('⠀⠀', 'Fallback')).toBe('Fallback');
    expect(sanitizeDisplayName('ᅟᅠﾠ', 'Fallback')).toBe('Fallback');
    expect(sanitizeChatMessage('hola\u{E0041}\u{E0042}\u{E0043}')).toBe('hola');
    expect(isReservedDisplayName(sanitizeDisplayName('S­is͏tema', 'x'))).toBe(true);
  });

  it('drops lone surrogates but keeps emoji, accents and non-Latin scripts', () => {
    expect(sanitizeChatMessage('x\uD83D')).toBe('x');
    expect(sanitizeChatMessage('¡Qué tiro! 😀 ❤️ ñ')).toBe('¡Qué tiro! 😀 ❤️ ñ');
    expect(sanitizeChatMessage('漢字 русский العربية')).toBe('漢字 русский العربية');
  });

  it('bounds the work done on oversized payloads', () => {
    const huge = 'a b '.repeat(2000);
    const t0 = performance.now();
    for (let i = 0; i < 200; i++) sanitizeChatMessage(huge);
    expect(performance.now() - t0).toBeLessThan(500);
    expect(Array.from(sanitizeChatMessage(huge)).length).toBeLessThanOrEqual(140);
  });
});

describe('API error and body hardening', () => {
  it('only exposes our own validation messages', () => {
    expect(publicErrorMessage(new Error('Contraseña incorrecta.'), 'x')).toBe('Contraseña incorrecta.');
    expect(publicErrorMessage(new TypeError('The "password" argument must be of type string'), 'Generic')).toBe('Generic');
    const sqliteErr = Object.assign(new Error('UNIQUE constraint failed: accounts.username'), { code: 'ERR_SQLITE_ERROR' });
    expect(publicErrorMessage(sqliteErr, 'Generic')).toBe('Generic');
    expect(publicErrorMessage('boom', 'Generic')).toBe('Generic');
  });

  it('reads body fields strictly as strings', () => {
    expect(bodyString('abc')).toBe('abc');
    expect(bodyString({ $gt: '' })).toBe('');
    expect(bodyString(['a'])).toBe('');
    expect(bodyString('x'.repeat(500), 10)).toHaveLength(10);
  });
});

describe('HTTP API hardening', () => {
  let server: HttpServer;
  let base = '';

  const post = (path: string, body: unknown, token?: string, method = 'POST') =>
    fetch(`${base}${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    });

  beforeAll(async () => {
    accountStore.resetForTesting();
    rateLimiter.clearAll();
    const app = express();
    mountApiRoutes(app);
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => resolve());
    });
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('answers malformed or oversized JSON with 4xx, not 500', async () => {
    const malformed = await post('/api/auth/login', '{"username": ');
    expect(malformed.status).toBe(400);
    const huge = await post('/api/auth/login', { username: 'x', password: 'y'.repeat(20_000) });
    expect(huge.status).toBe(413);
  });

  it('rejects non-string credentials without leaking Node internals', async () => {
    const res = await post('/api/auth/register', { username: 'sec_obj', password: { a: 1 } });
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: string };
    expect(body.error).not.toMatch(/argument|TypeError|ERR_/);
  });

  it('stores player reports without control or BiDi characters', async () => {
    const reg = await post('/api/auth/register', { username: 'sec_rep', password: PASSWORD });
    const { token } = (await reg.json()) as { token: string };
    const res = await post(
      '/api/reports',
      { targetName: 'Evil‮gnp.exe', reason: 'spam\u0000​here\u{E0041}', targetPlayerId: { x: 1 } },
      token,
    );
    expect(res.status).toBe(200);
    const [report] = accountStore.listPlayerReports(1);
    expect(report.targetName).toBe('Evilgnp.exe');
    expect(report.reason).toBe('spamhere');
    expect(report.targetPlayerId).toBeNull();
  });

  it('rate-limits profile updates per account', async () => {
    const reg = await post('/api/auth/register', { username: 'sec_prof', password: PASSWORD });
    const { token } = (await reg.json()) as { token: string };
    const statuses: number[] = [];
    for (let i = 0; i < 11; i++) {
      const res = await post('/api/auth/profile', { displayName: `Perfil ${i}` }, token, 'PATCH');
      statuses.push(res.status);
    }
    expect(statuses.slice(0, 10).every((s) => s === 200)).toBe(true);
    expect(statuses[10]).toBe(429);
  });

  it('ignores non-string friend ids in invites and responses', async () => {
    const reg = await post('/api/auth/register', { username: 'sec_fr', password: PASSWORD });
    const { token } = (await reg.json()) as { token: string };
    const invite = await post('/api/friends/invite', { friendId: { $ne: null }, kind: 'room', code: 'ABCDEF' }, token);
    expect(invite.status).toBe(400);
    const respond = await post('/api/friends/respond', { fromUserId: ['acc_x'], accept: 'yes' }, token);
    expect(respond.status).toBe(400);
    expect(((await respond.json()) as { error: string }).error).toBe('Solicitud no encontrada.');
  });
});
