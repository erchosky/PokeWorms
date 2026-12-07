import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { Server } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { mountApiRoutes } from './apiRoutes';
import { PartyRoom } from './rooms/PartyRoom';
import { PokeMatchRoom } from './rooms/PokeMatchRoom';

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
  transport: new WebSocketTransport({
    maxPayload: 8192, // Strict 8 KB WebSocket client message limit
    perMessageDeflate: false, // Disabled: saves per-connection zlib memory; quantized deltas are < 512 B anyway
  }),
  express: (app) => {
    mountApiRoutes(app);

    // Serve built SPA frontend when `dist/index.html` is present (Docker / single-node production)
    const distDir = path.resolve(process.cwd(), 'dist');
    const indexHtml = path.join(distDir, 'index.html');
    if (fs.existsSync(indexHtml)) {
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
        res.sendFile(indexHtml);
      });
    }
  },
});

gameServer.define('poke_match', PokeMatchRoom);
gameServer.define('party_lobby', PartyRoom);

async function main() {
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
