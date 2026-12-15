import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { Request, Response } from 'express';
import { OnlineGameMode } from '../../src/net/protocol';
import { connectionGuard } from '../security/ConnectionGuard';
import { guestSessionManager } from '../security/GuestSessionManager';
import { rateLimiter } from '../security/RateLimiter';
import { securityLogger } from '../security/SecurityLogger';
import { accountStore } from '../storage/AccountStore';

export const CODE_REGEX = /^[A-Z2-9]{5,6}$/;

export const DEFAULT_DEV_ORIGINS = [
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:4173',
  'http://127.0.0.1:4173',
];

export function getAllowedOrigins(): Set<string> {
  const env = process.env.ALLOWED_ORIGINS?.trim();
  if (!env) {
    return new Set(DEFAULT_DEV_ORIGINS);
  }
  return new Set(
    env
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  );
}

const reqIpCache = new WeakMap<Request, string>();

export function getClientIp(req: Request): string {
  const cached = reqIpCache.get(req);
  if (cached !== undefined) return cached;
  const ip = connectionGuard.resolveTrustedIp(
    req.headers['x-forwarded-for'],
    req.socket?.remoteAddress ?? req.ip,
  );
  reqIpCache.set(req, ip);
  return ip;
}

export function isAuthorizedAdmin(req: Request, rateLimitKey?: string): boolean {
  const configured = process.env.ADMIN_API_KEY?.trim();
  if (!configured || configured.length < 16) return false;
  const provided = req.headers['x-admin-key'];
  if (typeof provided !== 'string' || !provided) return false;
  if (rateLimitKey) {
    const rl = rateLimiter.consume(rateLimitKey, 5, 15 * 60_000);
    if (!rl.allowed) return false;
  }
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(configured, 'utf8');
  const ok = a.length === b.length && crypto.timingSafeEqual(a, b);
  if (ok && rateLimitKey) {
    rateLimiter.unconsumeOne(rateLimitKey);
  }
  return ok;
}

export function verifyAdminRequest(req: Request, res: Response): boolean {
  const ip = getClientIp(req);
  const rl = rateLimiter.consume(`admin:fail:${ip}`, 5, 15 * 60_000);
  if (!rl.allowed) {
    securityLogger.log('ADMIN_AUTH_FAILED', 'high', { reason: 'rate_limited', path: req.path }, { ip });
    res.status(429).json({ error: `Demasiados intentos fallidos. Espera ${rl.retryAfterSec}s.` });
    return false;
  }
  if (!isAuthorizedAdmin(req)) {
    securityLogger.log('ADMIN_AUTH_FAILED', 'high', { reason: 'invalid_key', path: req.path }, { ip });
    res.status(403).json({ error: 'No autorizado.' });
    return false;
  }
  rateLimiter.unconsumeOne(`admin:fail:${ip}`);
  return true;
}

/** Reads a JSON body field as a string: anything else (objects, arrays, numbers) becomes ''. */
export function bodyString(value: unknown, maxLength: number = 256): string {
  return typeof value === 'string' ? value.slice(0, maxLength) : '';
}

/**
 * Error text safe to show a client. Our own validation errors are plain `Error`s with Spanish
 * user-facing messages; Node/SQLite internals (TypeError, RangeError, errors carrying a `code`
 * like SQLITE_CONSTRAINT or ERR_INVALID_ARG_TYPE) are replaced by the generic fallback so they
 * never leak implementation details.
 */
export function publicErrorMessage(err: unknown, fallback: string): string {
  if (!(err instanceof Error) || err.constructor !== Error) return fallback;
  if ('code' in err && (err as { code?: unknown }).code !== undefined) return fallback;
  return err.message ? err.message.slice(0, 200) : fallback;
}

export function extractBearerToken(req: Request): string | undefined {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return undefined;
  return header.slice('Bearer '.length).trim() || undefined;
}

export function resolveAnyAuthenticatedPlayerId(req: Request): string | null {
  const token = extractBearerToken(req);
  if (!token) return null;
  if (token.startsWith('gst_')) {
    return guestSessionManager.verifyGuestToken(token);
  }
  const acc = accountStore.authenticateToken(token);
  return acc ? acc.id : null;
}

export function sendCompressedJson(
  req: Request,
  res: Response,
  payload: unknown,
  useEtag: boolean = false,
  noStore: boolean = false,
  etagHint?: string,
): void {
  if (noStore) {
    res.setHeader('Cache-Control', 'no-store');
  } else if (useEtag && etagHint) {
    const etag = `"${etagHint}"`;
    res.setHeader('ETag', etag);
    res.setHeader('Cache-Control', 'no-cache');
    if (req.headers['if-none-match'] === etag) {
      res.status(304).end();
      return;
    }
  }
  const body = JSON.stringify(payload);
  if (!noStore && useEtag && !etagHint) {
    const etag = `"${crypto.createHash('sha1').update(body).digest('base64url').slice(0, 16)}"`;
    res.setHeader('ETag', etag);
    res.setHeader('Cache-Control', 'no-cache');
    if (req.headers['if-none-match'] === etag) {
      res.status(304).end();
      return;
    }
  }
  const accept = String(req.headers['accept-encoding'] || '');
  // Skip duplicate gzip in Node when behind Caddy/nginx proxy
  if (process.env.TRUST_PROXY !== 'true' && body.length >= 1024 && accept.includes('gzip')) {
    zlib.gzip(body, { level: 1 }, (err, compressed) => {
      if (err) {
        res.type('application/json').send(body);
        return;
      }
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Vary', 'Accept-Encoding');
      res.type('application/json').send(compressed);
    });
    return;
  }
  res.type('application/json').send(body);
}

interface SerializedResponseEntry {
  etag: string;
  body: string;
  gzip?: Buffer;
}

const MAX_RESPONSE_CACHE = 64;
const responseCache = new Map<string, SerializedResponseEntry>();

function getOrBuildCachedResponse(
  cacheKey: string,
  etagHint: string,
  buildPayload: () => unknown,
): SerializedResponseEntry {
  const existing = responseCache.get(cacheKey);
  if (existing && existing.etag === `"${etagHint}"`) {
    return existing;
  }
  const body = JSON.stringify(buildPayload());
  const entry: SerializedResponseEntry = {
    etag: `"${etagHint}"`,
    body,
    gzip:
      process.env.TRUST_PROXY !== 'true' && body.length >= 1024
        ? zlib.gzipSync(body, { level: 1 })
        : undefined,
  };
  responseCache.delete(cacheKey);
  responseCache.set(cacheKey, entry);
  if (responseCache.size > MAX_RESPONSE_CACHE) {
    const oldest = responseCache.keys().next().value;
    if (oldest !== undefined) responseCache.delete(oldest);
  }
  return entry;
}

/**
 * Serves a versioned public JSON payload with ETag short-circuit BEFORE serialization and
 * pre-serialized/pre-gzipped buffers on cache hits (zero JSON.stringify / sha1 / zlib on hot polls).
 */
export function sendCachedCompressedJson(
  req: Request,
  res: Response,
  cacheKey: string,
  etagHint: string,
  buildPayload: () => unknown,
): void {
  const etag = `"${etagHint}"`;
  res.setHeader('ETag', etag);
  res.setHeader('Cache-Control', 'no-cache');
  if (req.headers['if-none-match'] === etag) {
    res.status(304).end();
    return;
  }
  const entry = getOrBuildCachedResponse(cacheKey, etagHint, buildPayload);
  const accept = String(req.headers['accept-encoding'] || '');
  if (entry.gzip && accept.includes('gzip')) {
    res.setHeader('Content-Encoding', 'gzip');
    res.setHeader('Vary', 'Accept-Encoding');
    res.type('application/json').send(entry.gzip);
    return;
  }
  res.type('application/json').send(entry.body);
}

/**
 * Sends an already-serialized JSON string (e.g., cloud save envelope) with optional ETag short-circuit
 * and gzip compression, avoiding redundant JSON.parse -> JSON.stringify round trips on 200 KB saves.
 */
export function sendRawJsonCompressed(
  req: Request,
  res: Response,
  body: string,
  etagHint?: string,
  cacheControl: string = 'private, no-cache',
): void {
  res.setHeader('Cache-Control', cacheControl);
  if (etagHint) {
    const etag = `"${etagHint}"`;
    res.setHeader('ETag', etag);
    if (req.headers['if-none-match'] === etag) {
      res.status(304).end();
      return;
    }
  }
  const accept = String(req.headers['accept-encoding'] || '');
  if (process.env.TRUST_PROXY !== 'true' && body.length >= 1024 && accept.includes('gzip')) {
    zlib.gzip(body, { level: 1 }, (err, compressed) => {
      if (err) {
        res.type('application/json').send(body);
        return;
      }
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Vary', 'Accept-Encoding');
      res.type('application/json').send(compressed);
    });
    return;
  }
  res.type('application/json').send(body);
}

// Version-invalidated server-side cache for public leaderboard (works for BOTH anonymous & logged-in viewers!)
export const publicLeaderboardCache = new Map<
  OnlineGameMode,
  {
    ts: number;
    ver: number;
    rows: ReturnType<typeof accountStore.getLeaderboardCacheRows>;
    anonByLimit: Map<number, ReturnType<typeof accountStore.getLeaderboard>>;
  }
>();

export function getCachedLeaderboard(
  mode: OnlineGameMode,
  limit: number = 50,
  viewerId?: string,
) {
  const now = Date.now();
  const ver = accountStore.leaderboardVersion;
  let cached = publicLeaderboardCache.get(mode);
  if (!cached || cached.ver !== ver || now - cached.ts >= 60_000) {
    const rows = accountStore.getLeaderboardCacheRows(mode, 100);
    cached = { ts: now, ver, rows, anonByLimit: new Map() };
    publicLeaderboardCache.set(mode, cached);
  }
  if (!viewerId) {
    let anon = cached.anonByLimit.get(limit);
    if (!anon) {
      anon = cached.rows.slice(0, limit).map((r) => r.entry);
      cached.anonByLimit.set(limit, anon);
    }
    return anon;
  }
  const slice = cached.rows.slice(0, limit);
  return slice.map((r) =>
    r.userId === viewerId ? { ...r.entry, isMe: true } : r.entry,
  );
}

/** Recent client-side error reports kept in memory for the admin telemetry endpoint. */
export interface ClientErrorLog {
    ts: number;
    kind: string;
    context?: string;
    message: string;
    source?: string;
    stack?: string;
}
