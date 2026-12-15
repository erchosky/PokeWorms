import { matchMaker } from '@colyseus/core';
import cors from 'cors';
import express, { Application, NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import { PROTOCOL_VERSION } from '../src/net/protocol';
import { balanceTelemetryStore } from './balanceTelemetryStore';
import { securityLogger } from './security/SecurityLogger';
import { accountStore } from './storage/AccountStore';
import { getAllowedOrigins, getClientIp, ClientErrorLog } from './api/apiHelpers';
import { mountPublicRoutes } from './api/publicRoutes';
import { mountAuthRoutes } from './api/authRoutes';
import { mountSocialRoutes } from './api/socialRoutes';
import { mountAdminModerationRoutes, mountAdminInsightRoutes } from './api/adminRoutes';
import { mountTelemetryRoutes } from './api/telemetryRoutes';
import { mountProgressBodyParser, mountProgressRoutes } from './api/progressRoutes';
import { mountDailyRoutes } from './api/dailyRoutes';
export type { ClientErrorLog } from './api/apiHelpers';

export function mountApiRoutes(app: Application, servesFrontend = false): void {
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

  // The SPA declares its resource policy in index.html, including build-time endpoints.
  // Keep the restrictive API policy on JSON responses without blocking the SPA's own resources.
  app.use(
    helmet({
      contentSecurityPolicy: false,
      xFrameOptions: { action: 'deny' },
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );
  const apiPolicy = helmet.contentSecurityPolicy({
    directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] },
  });
  if (servesFrontend) {
    app.use(['/api', '/matchmake'], apiPolicy);
    app.use((_req, res, next) => {
      if (!res.hasHeader('Content-Security-Policy')) {
        res.setHeader('Content-Security-Policy', "frame-ancestors 'none'");
      }
      next();
    });
  } else {
    app.use(apiPolicy);
  }

  // Strict CORS restricted to configured frontend origins
  app.use(
    cors((req: Request, configure) => configure(null, {
      origin: (origin, callback) => {
        // Non-browser clients (curl, vitest, healthchecks) have no Origin header
        if (!origin) {
          callback(null, true);
          return;
        }
        if (allowedOrigins.has(origin) || origin === `${req.protocol}://${req.get('host')}`) {
          callback(null, true);
          return;
        }
        callback(new Error('Origen CORS no permitido.'));
      },
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Protocol-Version', 'X-Admin-Key'],
      exposedHeaders: ['X-Server-Protocol-Version', 'ETag'],
    })),
  );

  // Cap JSON body size to 10 KB (the cloud save gets its own, larger limit first)
  mountProgressBodyParser(app);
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

  const recentClientErrors: ClientErrorLog[] = [];

  mountPublicRoutes(app);
  mountAuthRoutes(app);
  mountSocialRoutes(app);
  mountAdminModerationRoutes(app);
  mountTelemetryRoutes(app, recentClientErrors);
  mountProgressRoutes(app);
  mountDailyRoutes(app);
  mountAdminInsightRoutes(app, recentClientErrors);

  // Safe error handler: NEVER leak stack traces in HTTP 500 or CORS rejections!
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  app.use((err: Error & { status?: number; type?: string }, _req: Request, res: Response, _next: NextFunction) => {
    if (err.message?.includes('CORS')) {
      res.status(403).json({ error: 'Origen CORS no permitido.' });
      return;
    }
    // Body-parser rejections (malformed JSON, >10 KB, bad charset) are client errors, not 500s
    if (err.type === 'entity.too.large') {
      res.status(413).json({ error: 'Petición demasiado grande.' });
      return;
    }
    if (typeof err.status === 'number' && err.status >= 400 && err.status < 500) {
      res.status(err.status).json({ error: 'Petición inválida.' });
      return;
    }
    res.status(500).json({ error: 'Error interno del servidor.' });
  });
}
