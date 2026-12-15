import { Application } from 'express';
import {
  CURRENT_SEASON_ID,
  HubSummaryResponse,
  OnlineGameMode,
  PROTOCOL_VERSION,
  ServerHealthInfo,
} from '../../src/net/protocol';
import { matchmakerService } from '../MatchmakerService';
import { presenceRegistry } from '../presenceRegistry';
import { roomRegistry } from '../roomRegistry';
import { guestSessionManager } from '../security/GuestSessionManager';
import { rateLimiter } from '../security/RateLimiter';
import { securityLogger } from '../security/SecurityLogger';
import { accountStore } from '../storage/AccountStore';
import {
  CODE_REGEX,
  getClientIp,
  isAuthorizedAdmin,
  extractBearerToken,
  resolveAnyAuthenticatedPlayerId,
  sendCompressedJson,
  sendCachedCompressedJson,
  getCachedLeaderboard,
} from './apiHelpers';
import { serverMetrics } from '../serverMetrics';

/** Health, hub summary, room/party discovery and guest sessions. */
export function mountPublicRoutes(app: Application): void {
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
    // Dev-only: load tests open a fresh window once every room is created
    if (process.env.NODE_ENV !== 'production' && req.query.resetWindow === '1') serverMetrics.resetWindow();
    const loop = showTelemetry ? serverMetrics.getTelemetry() : undefined;
    const mem = showTelemetry ? Math.round(process.memoryUsage().rss / (1024 * 1024)) : undefined;
    const payload: ServerHealthInfo = {
      ok: true,
      protocolVersion: PROTOCOL_VERSION,
      seasonId: CURRENT_SEASON_ID,
      progressEpoch: accountStore.getProgressEpoch() || undefined,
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
      loopDelayP50Ms: loop?.loopDelayP50Ms,
      loopDelayP99Ms: loop?.loopDelayP99Ms,
      loopDelayMaxMs: loop?.loopDelayMaxMs,
      cpuPercent: loop?.cpuPercent,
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
    // One token check per request (this used to authenticate account tokens twice)
    const isGuestToken = Boolean(token?.startsWith('gst_'));
    const acc = token && !isGuestToken ? accountStore.authenticateToken(token) : null;
    const authedId = acc ? acc.id : isGuestToken ? resolveAnyAuthenticatedPlayerId(req) : null;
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

    if (!authedId) {
      const etagHint = `hub-${mode}-${stats.activeRooms}-${stats.onlinePlayers}-${queues.queue1v1}-${queues.queue4v4}-${roomRegistry.publicRoomsVersion}-${accountStore.leaderboardVersion}`;
      sendCachedCompressedJson(req, res, `hub:${mode}`, etagHint, (): HubSummaryResponse => ({
        health,
        publicRooms: roomRegistry.listPublicRooms(),
        leaderboard: getCachedLeaderboard(mode, 50),
        leaderboardMode: mode,
        account: null,
        recentMatches: [],
        friendsOverview: null,
        activeMatch: null,
      }));
      return;
    }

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
      activeMatch: presenceRegistry.getActiveMatch(authedId),
    };
    sendCompressedJson(req, res, payload, false, true);
  });

  app.get('/api/rooms', (req, res) => {
    if (!rateLimiter.consume(`rooms:${getClientIp(req)}`, 60, 60_000).allowed) {
      res.status(429).json({ error: 'Demasiadas consultas de salas.' });
      return;
    }
    const etagHint = `rooms-${roomRegistry.publicRoomsVersion}`;
    sendCachedCompressedJson(req, res, 'rooms', etagHint, () => ({
      rooms: roomRegistry.listPublicRooms(),
    }));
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
}
