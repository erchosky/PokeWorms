import { Application } from 'express';
import { OnlineGameMode, OnlineRoomMode } from '../../src/net/protocol';
import { presenceRegistry } from '../presenceRegistry';
import { roomRegistry } from '../roomRegistry';
import { rateLimiter } from '../security/RateLimiter';
import { securityLogger } from '../security/SecurityLogger';
import { stripDangerousUnicode } from '../security/textSanitizer';
import { accountStore } from '../storage/AccountStore';
import {
  CODE_REGEX,
  bodyString,
  getClientIp,
  extractBearerToken,
  resolveAnyAuthenticatedPlayerId,
  sendCompressedJson,
  sendCachedCompressedJson,
  getCachedLeaderboard,
  publicErrorMessage,
} from './apiHelpers';

/** Friends, direct invites, player reports and the public leaderboard. */
export function mountSocialRoutes(app: Application): void {
  // ==================== FRIENDS & DIRECT INVITES (RATE-LIMITED) ====================

  app.get('/api/friends', (req, res) => {
    const acc = accountStore.authenticateToken(extractBearerToken(req));
    if (!acc) {
      res.status(401).json({ error: 'Inicia sesión para ver tus amigos.' });
      return;
    }
    // The client polls every ~10 s; this only stops scripted hammering of 3 SQLite queries
    if (!rateLimiter.consume(`friends:${acc.id}`, 40, 60_000).allowed) {
      res.status(429).json({ error: 'Demasiadas consultas de amigos.' });
      return;
    }
    presenceRegistry.heartbeat(acc.id);
    const invites = presenceRegistry.getInvites(acc.id);
    const overview = accountStore.getFriendsOverview(
      acc.id,
      (uid) => presenceRegistry.getStatus(uid),
      invites,
    );
    sendCompressedJson(req, res, overview, false, true);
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
      const result = accountStore.sendFriendRequest(acc.id, bodyString(target, 32));
      res.json(result);
    } catch (err) {
      res.status(400).json({
        error: publicErrorMessage(err, 'No se pudo procesar la solicitud.'),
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
        fromUserId?: unknown;
        accept?: unknown;
      };
      accountStore.respondFriendRequest(acc.id, bodyString(fromUserId, 40), accept === true);
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({
        error: publicErrorMessage(err, 'Error procesando solicitud.'),
      });
    }
  });

  app.delete('/api/friends/:friendId', (req, res) => {
    const acc = accountStore.authenticateToken(extractBearerToken(req));
    if (!acc) {
      res.status(401).json({ error: 'Inicia sesión primero.' });
      return;
    }
    accountStore.removeFriend(acc.id, String(req.params.friendId || '').slice(0, 40));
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
      mode?: OnlineRoomMode;
    };
    const cleanCode = typeof code === 'string' ? code.trim().toUpperCase() : '';
    if (
      typeof friendId !== 'string' ||
      !friendId ||
      friendId.length > 40 ||
      (kind !== 'party' && kind !== 'room') ||
      !CODE_REGEX.test(cleanCode)
    ) {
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
      // Parties are always 1v1/4v4; rooms may also be custom
      mode: kind === 'room' && mode === 'custom' ? 'custom' : mode === '1v1' ? '1v1' : '4v4',
    });
    res.json({ invite });
  });

  app.post('/api/friends/invites/:inviteId/dismiss', (req, res) => {
    const acc = accountStore.authenticateToken(extractBearerToken(req));
    if (!acc) {
      res.status(401).json({ error: 'Inicia sesión primero.' });
      return;
    }
    presenceRegistry.dismissInvite(acc.id, String(req.params.inviteId || '').slice(0, 64));
    res.json({ ok: true });
  });

  // ==================== PLAYER REPORTS ====================

  app.post('/api/reports', (req, res) => {
    const authedId = resolveAnyAuthenticatedPlayerId(req);
    if (!authedId) {
      res.status(401).json({ error: 'Token de sesión requerido para reportar.' });
      return;
    }
    // Guest identities are cheap to mint, so also cap per network
    const ip = getClientIp(req);
    const rl = rateLimiter.consume(`report:${authedId}`, 5, 10 * 60_000);
    const rlIp = rateLimiter.consume(`report:ip:${ip}`, 15, 10 * 60_000);
    if (!rl.allowed || !rlIp.allowed) {
      res.status(429).json({ error: 'Demasiados reportes seguidos. Espera un momento.' });
      return;
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    // Strip control/BiDi/invisible characters: reports are shown verbatim in the admin panel and log
    const clean = (v: unknown, max: number) => stripDangerousUnicode(bodyString(v, max * 2)).trim().slice(0, max);
    const targetName = clean(body.targetName, 32);
    const reason = clean(body.reason, 160);
    const targetPlayerId = clean(body.targetPlayerId, 40) || undefined;
    const roomId = clean(body.roomId, 40) || undefined;
    if (!targetName || !reason) {
      res.status(400).json({ error: 'Indica jugador y motivo del reporte.' });
      return;
    }
    accountStore.recordPlayerReport({
      reporterId: authedId,
      targetPlayerId,
      targetName,
      reason,
      roomId,
      ip,
    });
    securityLogger.log(
      'PLAYER_REPORT',
      'info',
      { kind: 'player_report', targetPlayerId, targetName, reason, roomId },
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
    if (!viewer) {
      const etagHint = `lb-${mode}-${limit}-${accountStore.leaderboardVersion}`;
      sendCachedCompressedJson(req, res, `lb:${mode}:${limit}`, etagHint, () => ({
        mode,
        entries: getCachedLeaderboard(mode, limit),
      }));
      return;
    }
    const entries = getCachedLeaderboard(mode, limit, viewer.id);
    sendCompressedJson(req, res, { mode, entries }, false, true);
  });
}
