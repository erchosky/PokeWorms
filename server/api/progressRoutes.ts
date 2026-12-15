import express, { Application } from 'express';
import { rateLimiter } from '../security/RateLimiter';
import { accountStore } from '../storage/AccountStore';
import { MAX_PROGRESS_BYTES } from '../storage/account/progress';
import { extractBearerToken, getClientIp, sendRawJsonCompressed } from './apiHelpers';

/** The save is larger than the 10 KB every other route accepts: mount before the global parser. */
export function mountProgressBodyParser(app: Application): void {
  app.use('/api/progress', express.json({ limit: `${Math.ceil(MAX_PROGRESS_BYTES / 1000) + 10}kb` }));
}

/**
 * Cloud save of the signed-in trainer: GET returns the stored save and its revision, PUT writes a
 * new one on top of `baseRevision` (409 with the current save when another device got there first).
 * Also serves the season badges of the account.
 */
export function mountProgressRoutes(app: Application): void {
  app.get('/api/progress', (req, res) => {
    const ip = getClientIp(req);
    if (!rateLimiter.consume(`progress:get:${ip}`, 30, 60_000).allowed) {
      res.status(429).json({ error: 'Demasiadas consultas de progreso.' });
      return;
    }
    const acc = accountStore.authenticateToken(extractBearerToken(req));
    if (!acc) {
      res.status(401).json({ error: 'Debes iniciar sesión.' });
      return;
    }
    const stored = accountStore.getProgressRaw(acc.id);
    const seasons = accountStore.getSeasonResults(acc.id);
    const revision = stored?.revision ?? 0;
    const etagHint = `prog-${acc.id}-${revision}-${seasons.length}`;
    if (req.headers['if-none-match'] === `"${etagHint}"`) {
      res.setHeader('ETag', `"${etagHint}"`);
      res.setHeader('Cache-Control', 'private, no-cache');
      res.status(304).end();
      return;
    }
    // Assemble JSON envelope directly around stored JSON text to skip 200 KB parse -> stringify
    const dataLiteral = stored ? stored.dataJson : 'null';
    const rawBody = `{"data":${dataLiteral},"revision":${revision},"updatedAt":${stored?.updatedAt ?? 0},"seasons":${JSON.stringify(seasons)}}`;
    sendRawJsonCompressed(req, res, rawBody, etagHint, 'private, no-cache');
  });

  app.put('/api/progress', (req, res) => {
    const acc = accountStore.authenticateToken(extractBearerToken(req));
    if (!acc) {
      res.status(401).json({ error: 'Debes iniciar sesión.' });
      return;
    }
    const rl = rateLimiter.consume(`progress:put:${acc.id}`, 20, 60_000);
    if (!rl.allowed) {
      res.status(429).json({ error: `Demasiados guardados seguidos. Espera ${rl.retryAfterSec}s.` });
      return;
    }
    const body = (req.body ?? {}) as { data?: unknown; baseRevision?: unknown };
    const baseRevision =
      typeof body.baseRevision === 'number' && Number.isInteger(body.baseRevision) && body.baseRevision >= 0
        ? body.baseRevision
        : -1;
    if (baseRevision < 0) {
      res.status(400).json({ error: 'Falta la revisión de partida del guardado.' });
      return;
    }
    const result = accountStore.saveProgress(acc.id, body.data, baseRevision);
    if (result.ok) {
      res.json({ revision: result.revision, updatedAt: result.updatedAt });
      return;
    }
    if (result.reason === 'conflict') {
      res.status(409).json({
        error: 'Otro dispositivo guardó antes.',
        data: result.current.data,
        revision: result.current.revision,
        updatedAt: result.current.updatedAt,
      });
      return;
    }
    res.status(result.reason === 'too_large' ? 413 : 400).json({
      error: result.reason === 'too_large' ? 'El guardado es demasiado grande.' : 'Guardado no válido.',
    });
  });
}
