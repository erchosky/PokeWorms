import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { matchMaker } from '@colyseus/core';
import cors from 'cors';
import express, { Application, NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import { PokemonSkinId } from '../src/data/pokemonSkins';
import {
  CURRENT_SEASON_ID,
  HubSummaryResponse,
  OnlineGameMode,
  PROTOCOL_VERSION,
  ServerHealthInfo,
} from '../src/net/protocol';
import {
  balanceTelemetryStore,
  VALID_TELEMETRY_SKINS,
  VALID_TELEMETRY_WEAPONS,
} from './balanceTelemetryStore';
import { matchmakerService } from './MatchmakerService';
import { presenceRegistry } from './presenceRegistry';
import { roomRegistry } from './roomRegistry';
import { connectionGuard } from './security/ConnectionGuard';
import { guestSessionManager } from './security/GuestSessionManager';
import { rateLimiter } from './security/RateLimiter';
import { securityLogger } from './security/SecurityLogger';
import { accountStore } from './storage/AccountStore';

const CODE_REGEX = /^[A-Z2-9]{5,6}$/;
const DEFAULT_DEV_ORIGINS = [
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:4173',
  'http://127.0.0.1:4173',
];

function getAllowedOrigins(): Set<string> {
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

function getClientIp(req: Request): string {
  return connectionGuard.resolveTrustedIp(
    req.headers['x-forwarded-for'],
    req.socket?.remoteAddress ?? req.ip,
  );
}

function isAuthorizedAdmin(req: Request, rateLimitKey?: string): boolean {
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

function verifyAdminRequest(req: Request, res: Response): boolean {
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

function extractBearerToken(req: Request): string | undefined {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return undefined;
  return header.slice('Bearer '.length).trim() || undefined;
}

function resolveAnyAuthenticatedPlayerId(req: Request): string | null {
  const token = extractBearerToken(req);
  if (!token) return null;
  if (token.startsWith('gst_')) {
    return guestSessionManager.verifyGuestToken(token);
  }
  const acc = accountStore.authenticateToken(token);
  return acc ? acc.id : null;
}

function sendCompressedJson(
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

// Short 5-second server-side cache for public leaderboard (works for BOTH anonymous & logged-in viewers!)
const publicLeaderboardCache = new Map<
  OnlineGameMode,
  { ts: number; ver: number; rows: ReturnType<typeof accountStore.getLeaderboardCacheRows> }
>();
function getCachedLeaderboard(
  mode: OnlineGameMode,
  limit: number = 50,
  viewerId?: string,
) {
  const now = Date.now();
  const ver = accountStore.leaderboardVersion;
  let cached = publicLeaderboardCache.get(mode);
  if (!cached || cached.ver !== ver || now - cached.ts >= 5000) {
    const rows = accountStore.getLeaderboardCacheRows(mode, 100);
    cached = { ts: now, ver, rows };
    publicLeaderboardCache.set(mode, cached);
  }
  const slice = cached.rows.slice(0, limit);
  if (!viewerId) return slice.map((r) => r.entry);
  return slice.map((r) =>
    r.userId === viewerId ? { ...r.entry, isMe: true } : r.entry,
  );
}

export function mountApiRoutes(app: Application): void {
  balanceTelemetryStore.attachPersistence(
    () => accountStore.readMeta('balance_telemetry_v1'),
    (json) => accountStore.writeMeta('balance_telemetry_v1', json),
  );

  // Ensure Colyseus's built-in CORS preflight headers ALSO allow X-Protocol-Version!
  matchMaker.controller.DEFAULT_CORS_HEADERS['Access-Control-Allow-Headers'] =
    'Origin, X-Requested-With, Content-Type, Accept, Authorization, X-Protocol-Version, X-Admin-Key';
  (matchMaker.controller.DEFAULT_CORS_HEADERS as Record<string, string>)['Access-Control-Expose-Headers'] =
    'X-Server-Protocol-Version, ETag';

  const allowedOrigins = getAllowedOrigins();

  if (process.env.TRUST_PROXY === 'true') {
    app.set('trust proxy', 1);
  }

  // Enforce HTTPS when explicitly configured in production behind Caddy/nginx/Cloudflare
  if (process.env.REQUIRE_HTTPS === 'true') {
    app.use((req, res, next) => {
      const trustProxy = process.env.TRUST_PROXY === 'true';
      const proto = trustProxy ? req.headers['x-forwarded-proto'] : undefined;
      if (req.secure || proto === 'https') {
        next();
        return;
      }
      res.status(403).json({ error: 'HTTPS es obligatorio en este servidor.' });
    });
  }

  // Security HTTP headers via helmet
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'none'"],
          frameAncestors: ["'none'"],
        },
      },
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );

  // Strict CORS restricted to configured frontend origins
  app.use(
    cors({
      origin: (origin, callback) => {
        // Non-browser clients (curl, vitest, healthchecks) have no Origin header
        if (!origin) {
          callback(null, true);
          return;
        }
        if (allowedOrigins.has(origin)) {
          callback(null, true);
          return;
        }
        callback(new Error('Origen CORS no permitido.'));
      },
      methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Protocol-Version', 'X-Admin-Key'],
      exposedHeaders: ['X-Server-Protocol-Version', 'ETag'],
    }),
  );

  // Cap JSON body size to 10 KB
  app.use(express.json({ limit: '10kb' }));

  // Global IP ban enforcement on ALL /api/* routes (including already-authenticated tokens — M2!)
  app.use('/api', (req, res, next) => {
    if (req.path === '/health' || req.path.startsWith('/admin')) {
      next();
      return;
    }
    const ip = getClientIp(req);
    const ipBan = accountStore.getActiveBan(null, ip);
    if (ipBan) {
      securityLogger.log('AUTH_BANNED_BLOCKED', 'high', { route: req.path }, { ip });
      res.status(403).json({ error: 'Acceso denegado: red suspendida.' });
      return;
    }
    next();
  });

  // Protocol version header & null-prototype bounded telemetry stores (immune to __proto__ pollution!)
  app.use('/api', (req, res, next) => {
    res.setHeader('X-Server-Protocol-Version', String(PROTOCOL_VERSION));
    const clientProto = req.headers['x-protocol-version'];
    if (typeof clientProto === 'string' && clientProto.trim()) {
      const parsed = Number(clientProto);
      if (Number.isFinite(parsed) && parsed !== PROTOCOL_VERSION) {
        res.status(426).json({
          error: `Versión de cliente desactualizada (v${parsed}, servidor v${PROTOCOL_VERSION}). Recarga la página.`,
          protocolVersion: PROTOCOL_VERSION,
        });
        return;
      }
    }
    next();
  });

  const recentClientErrors: Array<{
    ts: number;
    kind: string;
    context?: string;
    message: string;
    source?: string;
    stack?: string;
  }> = [];

  // ==================== HEALTH & ROOM DISCOVERY ====================

  app.get('/api/health', (req, res) => {
    const ip = getClientIp(req);
    const stats = roomRegistry.getStats();
    const queues = matchmakerService.getQueueCounts();
    const hasAdminHeader = typeof req.headers['x-admin-key'] === 'string' && req.headers['x-admin-key'].length > 0;
    const adminOk = hasAdminHeader ? isAuthorizedAdmin(req, `admin:fail:${ip}`) : false;
    const showTelemetry =
      process.env.NODE_ENV !== 'production' || Boolean(process.env.VITEST) || adminOk;
    const tel = showTelemetry ? roomRegistry.getTickTelemetry() : undefined;
    const mem = showTelemetry ? Math.round(process.memoryUsage().rss / (1024 * 1024)) : undefined;
    const payload: ServerHealthInfo = {
      ok: true,
      protocolVersion: PROTOCOL_VERSION,
      seasonId: CURRENT_SEASON_ID,
      activeRooms: stats.activeRooms,
      onlinePlayers: stats.onlinePlayers,
      queue1v1: queues.queue1v1,
      queue4v4: queues.queue4v4,
      uptimeSeconds: showTelemetry ? Math.round(process.uptime()) : undefined,
      memoryMb: mem,
      avgTickMs: tel?.avgTickMs,
      p95TickMs: tel?.p95TickMs,
      p99TickMs: tel?.p99TickMs,
      maxTickMs: tel?.maxTickMs,
      recentRoomErrors: adminOk || process.env.NODE_ENV !== 'production' ? roomRegistry.getRecentRoomErrors().slice(-30) : undefined,
      db: adminOk || process.env.NODE_ENV !== 'production' ? accountStore.getDbDiagnostics() : undefined,
    };
    sendCompressedJson(req, res, payload, false);
  });

  app.get('/api/hub-summary', (req, res) => {
    const ip = getClientIp(req);
    const rl = rateLimiter.consume(`hub:${ip}`, 90, 60_000);
    if (!rl.allowed) {
      res.status(429).json({ error: 'Demasiadas consultas al resumen del hub.' });
      return;
    }
    const mode: OnlineGameMode = req.query.mode === '4v4' ? '4v4' : '1v1';
    const token = extractBearerToken(req);
    const acc = accountStore.authenticateToken(token);
    const authedId = resolveAnyAuthenticatedPlayerId(req);
    if (acc) {
      presenceRegistry.heartbeat(acc.id);
    }

    const stats = roomRegistry.getStats();
    const queues = matchmakerService.getQueueCounts();
    const health: ServerHealthInfo = {
      ok: true,
      activeRooms: stats.activeRooms,
      onlinePlayers: stats.onlinePlayers,
      queue1v1: queues.queue1v1,
      queue4v4: queues.queue4v4,
    };

    const payload: HubSummaryResponse = {
      health,
      publicRooms: roomRegistry.listPublicRooms(),
      leaderboard: getCachedLeaderboard(mode, 50, acc?.id),
      leaderboardMode: mode,
      account: acc,
      recentMatches: acc ? accountStore.getRecentMatches(acc.id, 15) : [],
      friendsOverview: acc
        ? accountStore.getFriendsOverview(
            acc.id,
            (uid) => presenceRegistry.getStatus(uid),
            presenceRegistry.getInvites(acc.id),
          )
        : null,
      activeMatch: authedId ? presenceRegistry.getActiveMatch(authedId) : null,
    };
    sendCompressedJson(req, res, payload, !authedId, Boolean(authedId));
  });

  app.get('/api/rooms', (req, res) => {
    sendCompressedJson(req, res, { rooms: roomRegistry.listPublicRooms() }, true);
  });

  app.get('/api/rooms/by-code/:code', (req, res) => {
    const ip = getClientIp(req);
    const authedId = resolveAnyAuthenticatedPlayerId(req);
    const rlIp = rateLimiter.consume(`code-lookup:ip:${ip}`, 40, 60_000);
    const rlUser = authedId ? rateLimiter.consume(`code-lookup:u:${authedId}`, 25, 60_000) : null;
    if (!rlIp.allowed || (rlUser && !rlUser.allowed)) {
      const retry = !rlIp.allowed ? rlIp.retryAfterSec : rlUser!.retryAfterSec;
      securityLogger.log('AUTH_RATE_LIMITED', 'warn', { route: 'rooms_by_code' }, { ip });
      res.status(429).json({ error: `Demasiadas búsquedas de código. Espera ${retry}s.` });
      return;
    }
    const code = String(req.params.code || '').trim().toUpperCase();
    if (!CODE_REGEX.test(code)) {
      res.status(400).json({ error: 'Formato de código de sala inválido.' });
      return;
    }
    const roomId = roomRegistry.resolveMatchCode(code);
    if (!roomId) {
      res.status(404).json({ error: `No existe ninguna sala con código ${code}.` });
      return;
    }
    res.json({ roomId, code });
  });

  app.get('/api/parties/by-code/:code', (req, res) => {
    const ip = getClientIp(req);
    const authedId = resolveAnyAuthenticatedPlayerId(req);
    const rlIp = rateLimiter.consume(`code-lookup:ip:${ip}`, 40, 60_000);
    const rlUser = authedId ? rateLimiter.consume(`code-lookup:u:${authedId}`, 25, 60_000) : null;
    if (!rlIp.allowed || (rlUser && !rlUser.allowed)) {
      const retry = !rlIp.allowed ? rlIp.retryAfterSec : rlUser!.retryAfterSec;
      securityLogger.log('AUTH_RATE_LIMITED', 'warn', { route: 'parties_by_code' }, { ip });
      res.status(429).json({ error: `Demasiadas búsquedas de código. Espera ${retry}s.` });
      return;
    }
    const code = String(req.params.code || '').trim().toUpperCase();
    if (!CODE_REGEX.test(code)) {
      res.status(400).json({ error: 'Formato de código de grupo inválido.' });
      return;
    }
    const partyRoomId = roomRegistry.resolvePartyCode(code);
    if (!partyRoomId) {
      res.status(404).json({ error: `No existe ningún grupo con código ${code}.` });
      return;
    }
    res.json({ partyRoomId, code });
  });

  // ==================== SERVER-GENERATED GUEST SESSIONS ====================

  app.post('/api/guest/session', (req, res) => {
    const ip = getClientIp(req);
    const ban = accountStore.getActiveBan(null, ip);
    if (ban) {
      securityLogger.log('AUTH_BANNED_BLOCKED', 'high', { route: 'guest_session' }, { ip });
      res.status(403).json({ error: 'Acceso denegado.' });
      return;
    }
    const rl = rateLimiter.consume(`guest:ip:${ip}`, 30, 60 * 60_000);
    if (!rl.allowed) {
      res.status(429).json({
        error: `Demasiadas sesiones de invitado. Reintenta en ${rl.retryAfterSec}s.`,
      });
      return;
    }
    const payload = guestSessionManager.issueGuestSession();
    res.setHeader('Cache-Control', 'no-store');
    res.status(201).json(payload);
  });

  // ==================== PROTECTED ACTIVE-MATCH RECONNECTION ====================

  app.get('/api/players/:playerId/active-match', (req, res) => {
    const authedId = resolveAnyAuthenticatedPlayerId(req);
    if (!authedId) {
      res.status(401).json({ error: 'Token de sesión requerido.' });
      return;
    }
    const requestedId = String(req.params.playerId || '').trim();
    if (requestedId !== 'me' && requestedId !== authedId) {
      res.status(403).json({ error: 'Solo puedes consultar tu propia partida activa.' });
      return;
    }
    const activeMatch = presenceRegistry.getActiveMatch(authedId);
    res.json({ activeMatch });
  });

  // ==================== ACCOUNTS & AUTH ====================

  app.post('/api/auth/register', async (req, res) => {
    const ip = getClientIp(req);
    const ban = accountStore.getActiveBan(null, ip);
    if (ban) {
      securityLogger.log('AUTH_BANNED_BLOCKED', 'high', { route: 'register' }, { ip });
      res.status(403).json({ error: 'Acceso denegado.' });
      return;
    }

    const maxRegsPerHour = Number(process.env.REGISTER_LIMIT_PER_HOUR || 5);
    const rl = rateLimiter.consume(`reg:ip:${ip}`, maxRegsPerHour, 60 * 60_000);
    if (!rl.allowed) {
      securityLogger.log('AUTH_RATE_LIMITED', 'warn', { route: 'register' }, { ip });
      res.status(429).json({
        error: `Demasiados registros desde tu conexión. Reintenta en ${rl.retryAfterSec}s.`,
      });
      return;
    }

    try {
      const { username, password, displayName, skinId } = req.body as {
        username?: string;
        password?: string;
        displayName?: string;
        skinId?: PokemonSkinId;
      };
      const session = await accountStore.register(
        username ?? '',
        password ?? '',
        displayName,
        skinId,
      );
      presenceRegistry.heartbeat(session.account.id);
      res.setHeader('Cache-Control', 'no-store');
      res.status(201).json(session);
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error
            ? err.message
            : 'No se pudo completar el registro con esos datos.',
      });
    }
  });

  app.post('/api/auth/login', async (req, res) => {
    const ip = getClientIp(req);
    const { username, password } = (req.body ?? {}) as {
      username?: string;
      password?: string;
    };
    // Canonicalize username before rate-limit keying so "victim!" and "victim@" share the SAME bucket (G2)!
    const cleanUser = String(username || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_.-]/g, '')
      .slice(0, 32);

    // Rate limit per (IP, username) at 5/min (prevents G3 cross-IP account DoS AND M15 household lockout)
    // plus a generous per-IP global cap at 20/min (prevents G2 multi-username credential stuffing).
    // Both consumed SYNCHRONOUSLY before async scrypt to close H1 parallel race!
    const ipCapKey = `loginfail:ipcap:${ip}`;
    const pairKey = cleanUser ? `loginfail:pair:${ip}:${cleanUser}` : null;
    const ipCapRes = rateLimiter.consume(ipCapKey, 20, 60_000);
    if (!ipCapRes.allowed) {
      securityLogger.log('AUTH_RATE_LIMITED', 'warn', { route: 'login', scope: 'ip_cap' }, { ip });
      res.status(429).json({
        error: `Demasiados intentos fallidos. Espera ${ipCapRes.retryAfterSec}s antes de volver a intentar.`,
      });
      return;
    }
    if (pairKey) {
      const pairRes = rateLimiter.consume(pairKey, 5, 60_000);
      if (!pairRes.allowed) {
        rateLimiter.unconsumeOne(ipCapKey);
        securityLogger.log(
          'AUTH_RATE_LIMITED',
          'warn',
          { route: 'login', username: cleanUser },
          { ip },
        );
        res.status(429).json({
          error: `Demasiados intentos fallidos. Espera ${pairRes.retryAfterSec}s antes de volver a intentar.`,
        });
        return;
      }
    }

    try {
      const session = await accountStore.login(cleanUser, password ?? '', ip);
      // Refund the pre-consumed attempt slots on successful authentication
      rateLimiter.unconsumeOne(ipCapKey);
      if (pairKey) rateLimiter.resetKey(pairKey);
      presenceRegistry.heartbeat(session.account.id);
      res.setHeader('Cache-Control', 'no-store');
      res.json(session);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Usuario o contraseña incorrectos.';
      const status = msg.includes('suspendida') ? 403 : 401;
      res.status(status).json({ error: msg });
    }
  });

  app.post('/api/auth/logout', (req, res) => {
    const token = extractBearerToken(req);
    const acc = accountStore.authenticateToken(token);
    if (acc) {
      presenceRegistry.setStatus(acc.id, 'offline');
    }
    if (token) {
      accountStore.logout(token);
    }
    res.json({ ok: true });
  });

  app.post('/api/auth/refresh', (req, res) => {
    const ip = getClientIp(req);
    const rl = rateLimiter.consume(`auth-refresh:${ip}`, 12, 60_000);
    if (!rl.allowed) {
      res.status(429).json({ error: 'Demasiadas rotaciones de sesión.' });
      return;
    }
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({ error: 'Sesión requerida.' });
      return;
    }
    const rotated = accountStore.refreshSessionToken(token);
    if (!rotated) {
      res.status(401).json({ error: 'Sesión caducada o inválida.' });
      return;
    }
    res.json(rotated);
  });

  app.delete('/api/auth/account', async (req, res) => {
    const ip = getClientIp(req);
    const rl = rateLimiter.consume(`auth-del:${ip}`, 5, 15 * 60_000);
    if (!rl.allowed) {
      res.status(429).json({ error: 'Demasiados intentos de eliminación de cuenta.' });
      return;
    }
    const token = extractBearerToken(req);
    const acc = accountStore.authenticateToken(token);
    if (!acc) {
      res.status(401).json({ error: 'Debes iniciar sesión.' });
      return;
    }
    const { password } = (req.body ?? {}) as { password?: string };
    try {
      await accountStore.deleteAccount(acc.id, String(password ?? ''));
      presenceRegistry.setStatus(acc.id, 'offline');
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'No se pudo eliminar la cuenta.',
      });
    }
  });

  app.post('/api/auth/logout-all', (req, res) => {
    const acc = accountStore.authenticateToken(extractBearerToken(req));
    if (!acc) {
      res.status(401).json({ error: 'Debes iniciar sesión.' });
      return;
    }
    accountStore.logoutAllSessions(acc.id);
    presenceRegistry.setStatus(acc.id, 'offline');
    res.json({ ok: true });
  });

  app.post('/api/auth/change-password', async (req, res) => {
    const acc = accountStore.authenticateToken(extractBearerToken(req));
    if (!acc) {
      res.status(401).json({ error: 'Debes iniciar sesión.' });
      return;
    }
    const rl = rateLimiter.consume(`changepw:${acc.id}`, 5, 15 * 60_000);
    if (!rl.allowed) {
      res.status(429).json({
        error: `Demasiados cambios de contraseña. Espera ${rl.retryAfterSec}s.`,
      });
      return;
    }
    try {
      const { currentPassword, newPassword } = (req.body ?? {}) as {
        currentPassword?: string;
        newPassword?: string;
      };
      const session = await accountStore.changePassword(
        acc.id,
        currentPassword ?? '',
        newPassword ?? '',
      );
      res.json(session);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'No se pudo cambiar la contraseña.',
      });
    }
  });

  // Forgotten password: username + one-time recovery code -> new password (strictly rate-limited)
  app.post('/api/auth/recover', async (req, res) => {
    const ip = getClientIp(req);
    const { username, recoveryCode, newPassword } = (req.body ?? {}) as {
      username?: string;
      recoveryCode?: string;
      newPassword?: string;
    };
    const userKey = String(username ?? '').trim().toLowerCase().slice(0, 24);
    const rlIp = rateLimiter.consume(`recover:ip:${ip}`, 5, 15 * 60_000);
    const rlUser = rateLimiter.consume(`recover:user:${userKey}`, 5, 60 * 60_000);
    if (!rlIp.allowed || !rlUser.allowed) {
      securityLogger.log('AUTH_RATE_LIMITED', 'warn', { route: 'recover' }, { ip });
      res.status(429).json({ error: 'Demasiados intentos de recuperación. Espera un rato.' });
      return;
    }
    try {
      const session = await accountStore.recoverWithCode(
        String(username ?? ''),
        String(recoveryCode ?? ''),
        String(newPassword ?? ''),
        ip,
      );
      res.setHeader('Cache-Control', 'no-store');
      res.json(session);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'No se pudo recuperar la cuenta.',
      });
    }
  });

  // Logged-in players can (re)generate their recovery code after re-entering their password
  app.post('/api/auth/recovery-code', async (req, res) => {
    const acc = accountStore.authenticateToken(extractBearerToken(req));
    if (!acc) {
      res.status(401).json({ error: 'Debes iniciar sesión.' });
      return;
    }
    const rl = rateLimiter.consume(`recovery-code:${acc.id}`, 5, 15 * 60_000);
    if (!rl.allowed) {
      res.status(429).json({ error: `Demasiados intentos. Espera ${rl.retryAfterSec}s.` });
      return;
    }
    try {
      const { password } = (req.body ?? {}) as { password?: string };
      const recoveryCode = await accountStore.regenerateRecoveryCode(acc.id, String(password ?? ''));
      res.setHeader('Cache-Control', 'no-store');
      res.json({ recoveryCode });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'No se pudo generar el código.',
      });
    }
  });

  app.get('/api/auth/me', (req, res) => {
    const ip = getClientIp(req);
    if (!rateLimiter.consume(`me:${ip}`, 90, 60_000).allowed) {
      res.status(429).json({ error: 'Demasiadas consultas de sesión.' });
      return;
    }
    const acc = accountStore.authenticateToken(extractBearerToken(req));
    if (!acc) {
      res.status(401).json({ error: 'Sesión no iniciada o expirada.' });
      return;
    }
    presenceRegistry.heartbeat(acc.id);
    const activeMatch = presenceRegistry.getActiveMatch(acc.id);
    const recentMatches = accountStore.getRecentMatches(acc.id, 15);
    res.json({ account: acc, activeMatch, recentMatches });
  });

  app.patch('/api/auth/profile', (req, res) => {
    const acc = accountStore.authenticateToken(extractBearerToken(req));
    if (!acc) {
      res.status(401).json({ error: 'Debes iniciar sesión.' });
      return;
    }
    try {
      const { displayName, skinId } = (req.body ?? {}) as {
        displayName?: string;
        skinId?: PokemonSkinId;
      };
      const updated = accountStore.updateProfile(acc.id, { displayName, skinId });
      res.json({ account: updated });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Error actualizando perfil.',
      });
    }
  });

  // ==================== FRIENDS & DIRECT INVITES (RATE-LIMITED) ====================

  app.get('/api/friends', (req, res) => {
    const acc = accountStore.authenticateToken(extractBearerToken(req));
    if (!acc) {
      res.status(401).json({ error: 'Inicia sesión para ver tus amigos.' });
      return;
    }
    presenceRegistry.heartbeat(acc.id);
    const invites = presenceRegistry.getInvites(acc.id);
    const overview = accountStore.getFriendsOverview(
      acc.id,
      (uid) => presenceRegistry.getStatus(uid),
      invites,
    );
    res.json(overview);
  });

  app.post('/api/friends/request', (req, res) => {
    const ip = getClientIp(req);
    const acc = accountStore.authenticateToken(extractBearerToken(req));
    if (!acc) {
      res.status(401).json({ error: 'Inicia sesión para añadir amigos.' });
      return;
    }

    const userMin = rateLimiter.consume(`freq:u:min:${acc.id}`, 5, 60_000);
    const userHr = rateLimiter.consume(`freq:u:hr:${acc.id}`, 20, 60 * 60_000);
    const ipMin = rateLimiter.consume(`freq:ip:min:${ip}`, 10, 60_000);
    if (!userMin.allowed || !userHr.allowed || !ipMin.allowed) {
      securityLogger.log(
        'AUTH_RATE_LIMITED',
        'warn',
        { route: 'friends_request' },
        { ip, userId: acc.id },
      );
      res.status(429).json({
        error: 'Demasiadas solicitudes de amistad seguidas. Espera un momento.',
      });
      return;
    }

    try {
      const { target } = (req.body ?? {}) as { target?: string };
      const result = accountStore.sendFriendRequest(acc.id, target ?? '');
      res.json(result);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'No se pudo procesar la solicitud.',
      });
    }
  });

  app.post('/api/friends/respond', (req, res) => {
    const acc = accountStore.authenticateToken(extractBearerToken(req));
    if (!acc) {
      res.status(401).json({ error: 'Inicia sesión primero.' });
      return;
    }
    try {
      const { fromUserId, accept } = (req.body ?? {}) as {
        fromUserId?: string;
        accept?: boolean;
      };
      accountStore.respondFriendRequest(acc.id, fromUserId ?? '', Boolean(accept));
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Error procesando solicitud.',
      });
    }
  });

  app.delete('/api/friends/:friendId', (req, res) => {
    const acc = accountStore.authenticateToken(extractBearerToken(req));
    if (!acc) {
      res.status(401).json({ error: 'Inicia sesión primero.' });
      return;
    }
    accountStore.removeFriend(acc.id, String(req.params.friendId || ''));
    res.json({ ok: true });
  });

  app.post('/api/friends/invite', (req, res) => {
    const acc = accountStore.authenticateToken(extractBearerToken(req));
    if (!acc) {
      res.status(401).json({ error: 'Inicia sesión para invitar amigos.' });
      return;
    }

    const rl = rateLimiter.consume(`finvite:${acc.id}`, 6, 60_000);
    if (!rl.allowed) {
      res.status(429).json({
        error: `Demasiadas invitaciones seguidas. Espera ${rl.retryAfterSec}s.`,
      });
      return;
    }

    const { friendId, kind, code, mode } = (req.body ?? {}) as {
      friendId?: string;
      kind?: 'party' | 'room';
      code?: string;
      mode?: OnlineGameMode;
    };
    const cleanCode = typeof code === 'string' ? code.trim().toUpperCase() : '';
    if (!friendId || (kind !== 'party' && kind !== 'room') || !CODE_REGEX.test(cleanCode)) {
      res.status(400).json({ error: 'Datos o formato de código de invitación inválidos.' });
      return;
    }

    // Verify the invited party/room exists AND the inviter is actually inside it!
    const exists =
      kind === 'party'
        ? Boolean(roomRegistry.resolvePartyCode(cleanCode))
        : Boolean(roomRegistry.resolveMatchCode(cleanCode));
    if (!exists) {
      res.status(404).json({ error: 'La sala o grupo indicado ya no está activo.' });
      return;
    }
    if (!presenceRegistry.isPlayerInJoinable(acc.id, kind, cleanCode)) {
      res.status(403).json({
        error: 'Solo puedes invitar a una sala o grupo en el que estés actualmente.',
      });
      return;
    }

    if (!accountStore.areFriends(acc.id, friendId)) {
      res.status(403).json({
        error: 'Solo puedes invitar a entrenadores de tu lista de amigos.',
      });
      return;
    }

    const invite = presenceRegistry.sendInvite({
      targetUserId: friendId,
      fromUserId: acc.id,
      fromName: acc.displayName,
      fromSkinId: acc.skinId,
      kind,
      code: cleanCode,
      mode: mode === '1v1' ? '1v1' : '4v4',
    });
    res.json({ invite });
  });

  app.post('/api/friends/invites/:inviteId/dismiss', (req, res) => {
    const acc = accountStore.authenticateToken(extractBearerToken(req));
    if (!acc) {
      res.status(401).json({ error: 'Inicia sesión primero.' });
      return;
    }
    presenceRegistry.dismissInvite(acc.id, String(req.params.inviteId || ''));
    res.json({ ok: true });
  });

  // ==================== PLAYER REPORTS ====================

  app.post('/api/reports', (req, res) => {
    const authedId = resolveAnyAuthenticatedPlayerId(req);
    if (!authedId) {
      res.status(401).json({ error: 'Token de sesión requerido para reportar.' });
      return;
    }
    const rl = rateLimiter.consume(`report:${authedId}`, 5, 10 * 60_000);
    if (!rl.allowed) {
      res.status(429).json({ error: 'Demasiados reportes seguidos. Espera un momento.' });
      return;
    }
    const { targetName, targetPlayerId, reason, roomId } = (req.body ?? {}) as {
      targetName?: string;
      targetPlayerId?: string;
      reason?: string;
      roomId?: string;
    };
    if (!targetName || !reason) {
      res.status(400).json({ error: 'Indica jugador y motivo del reporte.' });
      return;
    }
    const ip = getClientIp(req);
    accountStore.recordPlayerReport({
      reporterId: authedId,
      targetPlayerId: typeof targetPlayerId === 'string' ? targetPlayerId.slice(0, 40) : undefined,
      targetName: String(targetName).slice(0, 32),
      reason: String(reason).slice(0, 160),
      roomId: typeof roomId === 'string' ? roomId.slice(0, 40) : undefined,
      ip,
    });
    securityLogger.log(
      'PLAYER_REPORT',
      'info',
      {
        kind: 'player_report',
        targetPlayerId: typeof targetPlayerId === 'string' ? targetPlayerId.slice(0, 40) : undefined,
        targetName: String(targetName).slice(0, 32),
        reason: String(reason).slice(0, 160),
        roomId: typeof roomId === 'string' ? roomId.slice(0, 40) : undefined,
      },
      { ip, userId: authedId },
    );
    res.json({ ok: true });
  });

  // ==================== RANKING / LEADERBOARD (NO userId / NO username!) ====================

  app.get('/api/leaderboard', (req, res) => {
    const ip = getClientIp(req);
    if (!rateLimiter.consume(`lb:${ip}`, 90, 60_000).allowed) {
      res.status(429).json({ error: 'Demasiadas consultas al ranking.' });
      return;
    }
    const mode: OnlineGameMode = req.query.mode === '4v4' ? '4v4' : '1v1';
    const limit = Math.max(1, Math.min(100, Number(req.query.limit) || 50));
    const viewer = accountStore.authenticateToken(extractBearerToken(req));
    const entries = getCachedLeaderboard(mode, limit, viewer?.id);
    sendCompressedJson(req, res, { mode, entries }, !viewer, Boolean(viewer));
  });

  // ==================== ADMIN MODERATION (PROTECTED BY ADMIN_API_KEY + RATE LIMIT) ====================

  app.get('/api/admin/bans', (req, res) => {
    if (!verifyAdminRequest(req, res)) return;
    res.json({ bans: accountStore.listActiveBans() });
  });

  app.get('/api/admin/reports', (req, res) => {
    if (!verifyAdminRequest(req, res)) return;
    const limit = Math.max(1, Math.min(200, Number(req.query.limit) || 100));
    res.json({ reports: accountStore.listPlayerReports(limit) });
  });

  app.post('/api/admin/bans', (req, res) => {
    if (!verifyAdminRequest(req, res)) return;
    const { targetType, targetValue, reason, durationMinutes } = (req.body ?? {}) as {
      targetType?: 'account' | 'ip';
      targetValue?: string;
      reason?: string;
      durationMinutes?: number;
    };
    if (
      (targetType !== 'account' && targetType !== 'ip') ||
      typeof targetValue !== 'string' ||
      !targetValue.trim()
    ) {
      res.status(400).json({ error: 'Indica targetType (account|ip) y targetValue.' });
      return;
    }
    const cleanReason =
      typeof reason === 'string' && reason.trim() ? reason.trim().slice(0, 160) : 'Moderación';
    const durationMs =
      typeof durationMinutes === 'number' && Number.isFinite(durationMinutes) && durationMinutes > 0
        ? Math.round(durationMinutes * 60_000)
        : undefined;
    if (targetType === 'account') {
      accountStore.banAccount(targetValue.trim(), cleanReason, durationMs);
    } else {
      accountStore.banIp(connectionGuard.normalizeIp(targetValue), cleanReason, durationMs);
    }
    securityLogger.log(
      'ADMIN_ACTION',
      'high',
      { action: 'ban', targetType, targetValue: targetValue.trim(), reason: cleanReason, durationMinutes },
      { ip: getClientIp(req) },
    );
    res.status(201).json({ ok: true });
  });

  app.delete('/api/admin/bans', (req, res) => {
    if (!verifyAdminRequest(req, res)) return;
    const { targetType, targetValue } = (req.body ?? {}) as {
      targetType?: 'account' | 'ip';
      targetValue?: string;
    };
    if (
      (targetType !== 'account' && targetType !== 'ip') ||
      typeof targetValue !== 'string' ||
      !targetValue.trim()
    ) {
      res.status(400).json({ error: 'Indica targetType y targetValue.' });
      return;
    }
    accountStore.unban(targetType, targetValue.trim());
    securityLogger.log(
      'ADMIN_ACTION',
      'info',
      { action: 'unban', targetType, targetValue: targetValue.trim() },
      { ip: getClientIp(req) },
    );
    res.json({ ok: true });
  });

  app.post('/api/telemetry/balance', (req, res) => {
    const ip = getClientIp(req);
    const token = extractBearerToken(req);
    const acc = accountStore.authenticateToken(token);
    if (!acc && !process.env.VITEST) {
      res.status(401).json({ error: 'Cuenta registrada requerida para enviar telemetría.' });
      return;
    }
    const rl = rateLimiter.consume(`tel-bal:${acc?.id ?? ip}`, 6, 60_000);
    if (!rl.allowed) {
      res.status(429).json({ error: 'Demasiados reportes de telemetría.' });
      return;
    }
    const body = (req.body ?? {}) as {
      weapons?: Record<string, { shots?: number; totalDamage?: number; kos?: number }>;
      skins?: Record<string, { picks?: number; wins?: number; kos?: number }>;
      activity?: {
        mode?: unknown;
        outcome?: unknown;
        turns?: unknown;
        damage?: unknown;
        kos?: unknown;
        biome?: unknown;
        team?: unknown[];
        opponent?: unknown;
      };
    };
    let acceptedMetrics = 0;
    if (body.weapons && typeof body.weapons === 'object' && !Array.isArray(body.weapons)) {
      for (const wid of Object.keys(body.weapons).slice(0, 24)) {
        if (!VALID_TELEMETRY_WEAPONS.has(wid)) continue;
        const s = body.weapons[wid];
        if (!s || typeof s !== 'object') continue;
        const shots = Math.max(0, Math.min(200, Math.round(Number(s.shots) || 0)));
        const dmg = Math.max(0, Math.min(10000, Math.round(Number(s.totalDamage) || 0)));
        const kos = Math.max(0, Math.min(30, Math.round(Number(s.kos) || 0)));
        if (shots === 0 && dmg === 0 && kos === 0) continue;
        const cur = (balanceTelemetryStore.weapons[wid] ??= { shots: 0, totalDamage: 0, kos: 0 });
        cur.shots += shots;
        cur.totalDamage += dmg;
        cur.kos += kos;
        acceptedMetrics++;
      }
    }
    if (body.skins && typeof body.skins === 'object' && !Array.isArray(body.skins)) {
      for (const sid of Object.keys(body.skins).slice(0, 16)) {
        if (!VALID_TELEMETRY_SKINS.has(sid)) continue;
        const s = body.skins[sid];
        if (!s || typeof s !== 'object') continue;
        const picks = Math.max(0, Math.min(10, Math.round(Number(s.picks) || 0)));
        const wins = Math.max(0, Math.min(10, Math.round(Number(s.wins) || 0)));
        const kos = Math.max(0, Math.min(30, Math.round(Number(s.kos) || 0)));
        if (picks === 0 && wins === 0 && kos === 0) continue;
        const cur = (balanceTelemetryStore.skins[sid] ??= { picks: 0, wins: 0, kos: 0 });
        cur.picks += picks;
        cur.wins += wins;
        cur.kos += kos;
        acceptedMetrics++;
      }
    }
    if (acceptedMetrics === 0) {
      res.status(400).json({ error: 'Sin métricas válidas de armas o personajes.' });
      return;
    }
    balanceTelemetryStore.matchesReported++;
    balanceTelemetryStore.markDirty();
    // Per-player activity (registered accounts only), so the server owner can follow what friends play
    if (acc && body.activity && typeof body.activity === 'object' && !Array.isArray(body.activity)) {
      const a = body.activity;
      const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : undefined);
      const num = (v: unknown, max: number) => Math.max(0, Math.min(max, Math.round(Number(v) || 0)));
      try {
        accountStore.recordActivity(acc.id, 'offline_match', {
          mode: str(a.mode, 24),
          outcome: a.outcome === 'win' || a.outcome === 'loss' || a.outcome === 'draw' ? a.outcome : undefined,
          turns: num(a.turns, 500),
          damage: num(a.damage, 20000),
          kos: num(a.kos, 50),
          biome: str(a.biome, 32),
          team: Array.isArray(a.team) ? a.team.filter((x): x is string => VALID_TELEMETRY_SKINS.has(String(x))).slice(0, 5) : [],
          opponent: str(a.opponent, 24),
        });
      } catch {
        // Activity log is best-effort
      }
    }
    res.status(202).json({ ok: true });
  });

  app.post('/api/telemetry/client-error', (req, res) => {
    const ip = getClientIp(req);
    const authedId = resolveAnyAuthenticatedPlayerId(req);
    const rl = rateLimiter.consume(`tel-err:${authedId ?? ip}`, authedId ? 10 : 5, 60_000);
    if (!rl.allowed) {
      res.status(429).json({ error: 'Rate limit de telemetría.' });
      return;
    }
    const body = (req.body ?? {}) as {
      kind?: string;
      context?: string;
      message?: string;
      source?: string;
      stack?: string;
    };
    const message = typeof body.message === 'string' ? body.message.trim().slice(0, 320) : '';
    if (!message) {
      res.status(400).json({ error: 'Mensaje requerido.' });
      return;
    }
    const context = typeof body.context === 'string' ? body.context.trim().slice(0, 60) : undefined;
    const source = typeof body.source === 'string' ? body.source.trim().slice(0, 120) : context;
    const stack = typeof body.stack === 'string' ? body.stack.slice(0, 400) : undefined;
    recentClientErrors.push({
      ts: Date.now(),
      kind: typeof body.kind === 'string' ? body.kind.slice(0, 40) : (context ?? 'error'),
      context,
      message,
      source,
      stack,
    });
    if (recentClientErrors.length > 200) recentClientErrors.shift();
    res.status(202).json({ ok: true });
  });

  app.get('/api/admin/telemetry', (req, res) => {
    if (!verifyAdminRequest(req, res)) return;
    res.json({
      balance: balanceTelemetryStore.getSnapshot(),
      clientErrors: recentClientErrors.slice(-50),
    });
  });

  app.get('/api/admin/players', (req, res) => {
    if (!verifyAdminRequest(req, res)) return;
    res.setHeader('Cache-Control', 'no-store');
    res.json({ players: accountStore.adminListAccounts(Number(req.query.limit) || 200) });
  });

  app.get('/api/admin/activity', (req, res) => {
    if (!verifyAdminRequest(req, res)) return;
    const username = typeof req.query.username === 'string' ? req.query.username : undefined;
    res.setHeader('Cache-Control', 'no-store');
    res.json({ activity: accountStore.adminListActivity(Number(req.query.limit) || 100, username) });
  });

  // Owner helps a friend who lost password AND recovery code: issue a fresh one-time code
  app.post('/api/admin/recovery-code', async (req, res) => {
    if (!verifyAdminRequest(req, res)) return;
    const { username } = (req.body ?? {}) as { username?: string };
    try {
      const result = await accountStore.adminIssueRecoveryCode(String(username ?? ''));
      securityLogger.log(
        'ADMIN_ACTION',
        'warn',
        { action: 'issue_recovery_code', username: result.username },
        { ip: getClientIp(req) },
      );
      res.setHeader('Cache-Control', 'no-store');
      res.json(result);
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : 'No se pudo generar el código.' });
    }
  });

  app.get('/api/admin/security-logs', (req, res) => {
    if (!verifyAdminRequest(req, res)) return;
    const limit = Math.max(1, Math.min(200, Number(req.query.limit) || 50));
    res.json({ logs: securityLogger.getRecent(limit) });
  });

  // Safe error handler: NEVER leak stack traces in HTTP 500 or CORS rejections!
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    if (err.message?.includes('CORS')) {
      res.status(403).json({ error: 'Origen CORS no permitido.' });
      return;
    }
    res.status(500).json({ error: 'Error interno del servidor.' });
  });
}
