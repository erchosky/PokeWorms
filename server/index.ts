import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { Server } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { mountApiRoutes } from './apiRoutes';
import { precompressedStatic } from './precompressedStatic';
import { PartyRoom } from './rooms/PartyRoom';
import { PokeMatchRoom } from './rooms/PokeMatchRoom';
import { roomRegistry } from './roomRegistry';
import { serverMetrics } from './serverMetrics';
import { warmUpSimulation } from './warmup';

const PORT = Number(process.env.PORT || 2567);
// When running behind a reverse proxy (TRUST_PROXY=true), bind loopback only by default
// so port 2567 cannot be reached directly to forge X-Forwarded-For headers!
const BIND_HOST =
  process.env.BIND_HOST?.trim() ||
  (process.env.TRUST_PROXY === 'true' ? '127.0.0.1' : '0.0.0.0');

// Log unexpected promise rejections; room-level errors are isolated via Room.onUncaughtException.
process.on('unhandledRejection', (reason) => {
  console.error('[Server] Unhandled promise rejection:', reason);
});

const gameServer = new Server({
  // We drain matches ourselves on SIGTERM/SIGINT (see below) instead of disconnecting everyone at once
  gracefullyShutdown: false,
  transport: new WebSocketTransport({
    maxPayload: 8192, // Strict 8 KB WebSocket client message limit
    perMessageDeflate: false, // Disabled: saves per-connection zlib memory; quantized deltas are < 512 B anyway
  }),
  express: (app) => {
    // Serve built SPA frontend when `dist/index.html` is present (Docker / single-node production)
    const distDir = path.resolve(process.cwd(), 'dist');
    const indexHtml = path.join(distDir, 'index.html');
    const servesFrontend = fs.existsSync(indexHtml);
    mountApiRoutes(app, servesFrontend);
    if (servesFrontend) {
      const indexHtmlBuf = fs.readFileSync(indexHtml);
      app.use('/assets', precompressedStatic(path.join(distDir, 'assets'), 'public, max-age=31536000, immutable'));
      app.use(
        '/assets',
        express.static(path.join(distDir, 'assets'), {
          maxAge: '365d',
          immutable: true,
          fallthrough: false,
        }),
      );
      app.use(
        express.static(distDir, {
          maxAge: '1h',
          index: false,
          setHeaders: (res, filePath) => {
            if (filePath.endsWith('index.html') || filePath.endsWith('sw.js')) {
              res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
            }
          },
        }),
      );
      // Never return index.html for /api, /matchmake, or missing static files (prevents SW cache poisoning!)
      app.get(/^\/(?!api(?:\/|$)|matchmake(?:\/|$)).*/, (req, res) => {
        if (/\.[a-z0-9]{1,8}$/i.test(req.path)) {
          res.status(404).type('text/plain').send('Not Found');
          return;
        }
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        res.type('text/html; charset=utf-8').send(indexHtmlBuf);
      });
    }
  },
});

gameServer.define('poke_match', PokeMatchRoom);
gameServer.define('party_lobby', PartyRoom);

/** Longest we wait for running matches before restarting anyway (keep below PM2/Docker/systemd stop timeouts). */
const DRAIN_MAX_MS = Math.max(0, Number(process.env.SHUTDOWN_DRAIN_MAX_MS ?? 20 * 60_000));
let shuttingDown = false;

async function finalShutdown(reason: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[Server] Cerrando (${reason})…`);
  try {
    await gameServer.gracefullyShutdown(false);
  } catch (err) {
    console.error('[Server] Error en el apagado:', err);
  }
  process.exit(0);
}

/**
 * Deploys and PM2/Docker/systemd restarts send SIGTERM/SIGINT: instead of killing every live
 * match, stop accepting new ones, warn players, and exit once the running matches have ended.
 * A second signal forces an immediate shutdown.
 */
function beginGracefulDrain(signal: string): void {
  if (roomRegistry.isDraining()) {
    void finalShutdown(`segunda señal ${signal}`);
    return;
  }
  roomRegistry.beginDraining();
  const startedAt = Date.now();
  console.log(
    `[Server] ${signal}: esperando a ${roomRegistry.countMatchesInProgress()} partida(s) en curso antes de reiniciar (máx. ${Math.round(DRAIN_MAX_MS / 60000)} min).`,
  );
  const timer = setInterval(() => {
    const running = roomRegistry.countMatchesInProgress();
    if (running === 0 || Date.now() - startedAt >= DRAIN_MAX_MS) {
      clearInterval(timer);
      void finalShutdown(running === 0 ? 'sin partidas en curso' : 'tiempo máximo de espera agotado');
    }
  }, 2000);
}

process.on('SIGTERM', () => beginGracefulDrain('SIGTERM'));
process.on('SIGINT', () => beginGracefulDrain('SIGINT'));

async function main() {
  serverMetrics.start();
  // Compile the simulation hot paths before the first real match (see warmup.ts)
  if (process.env.SKIP_WARMUP !== 'true') {
    try {
      console.log(`[Server] Motor precalentado en ${Math.round(warmUpSimulation())} ms`);
    } catch (err) {
      console.error('[Server] El precalentamiento falló (se continúa sin él):', err);
    }
  }
  await gameServer.listen(PORT, BIND_HOST);
  console.log(`\n🔥 PokéWorms Colyseus Server escuchando en http://${BIND_HOST}:${PORT}`);
  console.log(`   WebSocket:   ws://${BIND_HOST}:${PORT} (maxPayload: 8 KB)`);
  console.log(`   API Salud:   http://${BIND_HOST}:${PORT}/api/health`);
  console.log(`   Ranking:     http://${BIND_HOST}:${PORT}/api/leaderboard?mode=1v1\n`);
}

main().catch((err) => {
  console.error('Error arrancando PokéWorms Colyseus Server:', err);
  process.exit(1);
});
