import express, { Application } from 'express';
import { rateLimiter } from '../security/RateLimiter';
import { accountStore } from '../storage/AccountStore';
import { MAX_PROGRESS_BYTES } from '../storage/account/progress';
import { extractBearerToken, getClientIp } from './apiHelpers';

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
    const stored = accountStore.getProgress(acc.id);
    res.json({
      data: stored?.data ?? null,
      revision: stored?.revision ?? 0,
      updatedAt: stored?.updatedAt ?? 0,
      seasons: accountStore.getSeasonResults(acc.id),
    });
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
