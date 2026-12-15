import { Application } from 'express';
import { rateLimiter } from '../security/RateLimiter';
import { accountStore } from '../storage/AccountStore';
import { isAcceptedDailyKey, utcDateKey } from '../storage/account/daily';
import { extractBearerToken, getClientIp, sendCachedCompressedJson, sendCompressedJson } from './apiHelpers';

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Daily Challenge leaderboard. GET is public (top 20 of a day, plus your own rank when signed
 * in); POST stores the best score of the signed-in account for today (or yesterday, UTC).
 */
export function mountDailyRoutes(app: Application): void {
  app.get('/api/daily/leaderboard', (req, res) => {
    const ip = getClientIp(req);
    if (!rateLimiter.consume(`daily:get:${ip}`, 60, 60_000).allowed) {
      res.status(429).json({ error: 'Demasiadas consultas del ranking diario.' });
      return;
    }
    const raw = typeof req.query.date === 'string' ? req.query.date : utcDateKey();
    const dateKey = DATE_KEY.test(raw) ? raw : utcDateKey();
    const acc = accountStore.authenticateToken(extractBearerToken(req));
    if (!acc) {
      const etagHint = `daily-${dateKey}-${accountStore.dailyLeaderboardVersion}`;
      sendCachedCompressedJson(req, res, `daily:${dateKey}`, etagHint, () =>
        accountStore.getDailyLeaderboard(dateKey, 20),
      );
      return;
    }
    sendCompressedJson(req, res, accountStore.getDailyLeaderboard(dateKey, 20, acc.id), false, true);
  });

  app.post('/api/daily/score', (req, res) => {
    const acc = accountStore.authenticateToken(extractBearerToken(req));
    if (!acc) {
      res.status(401).json({ error: 'Debes iniciar sesión.' });
      return;
    }
    if (!rateLimiter.consume(`daily:post:${acc.id}`, 12, 60_000).allowed) {
      res.status(429).json({ error: 'Demasiados envíos seguidos.' });
      return;
    }
    const body = (req.body ?? {}) as { dateKey?: unknown; score?: unknown; won?: unknown; turns?: unknown; mutatorId?: unknown };
    const dateKey = typeof body.dateKey === 'string' && DATE_KEY.test(body.dateKey) ? body.dateKey : '';
    if (!dateKey || !isAcceptedDailyKey(dateKey) || typeof body.score !== 'number') {
      res.status(400).json({ error: 'Puntuación diaria no válida.' });
      return;
    }
    const result = accountStore.submitDailyScore(acc.id, {
      dateKey,
      score: body.score,
      won: body.won === true,
      turns: typeof body.turns === 'number' ? body.turns : 1,
      mutatorId: typeof body.mutatorId === 'string' ? body.mutatorId : undefined,
    });
    if (!result.ok) {
      res.status(400).json({ error: 'Puntuación fuera de rango.' });
      return;
    }
    res.json({ best: result.best, leaderboard: accountStore.getDailyLeaderboard(dateKey, 20, acc.id) });
  });
}
