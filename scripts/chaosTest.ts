/**
 * Online chaos test against a REAL server process: players that do everything at random, valid
 * and invalid. Gameplay commands with garbage payloads, chat floods, unknown message types,
 * surrender votes, abrupt drops (some come back with their reconnection token, some never do),
 * rematch votes and returns to the lobby. Pass criteria: the server process stays up, its health
 * endpoint answers, no room records an error and no uncaught exception reaches its log.
 *
 *   npx tsx scripts/chaosTest.ts --rooms 12 --per-room 3 --seconds 90
 */
import { spawn, ChildProcess } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Client, Room } from '@colyseus/sdk';
import type { ServerHealthInfo } from '../src/net/protocol';
import { WEAPONS } from '../src/data/weapons';

function arg(name: string, fallback: number): number {
  const i = process.argv.indexOf(`--${name}`);
  const v = i >= 0 ? Number(process.argv[i + 1]) : NaN;
  return Number.isFinite(v) && v > 0 ? v : fallback;
}

const ROOMS = arg('rooms', 12);
const PER_ROOM = Math.min(10, arg('per-room', 3));
const SECONDS = arg('seconds', 90);
const PORT = arg('port', 2798);
const BASE = `http://127.0.0.1:${PORT}`;
const secret = crypto.randomBytes(32).toString('hex');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pokeworms-chaos-'));
let serverLog = '';

const rnd = () => Math.random();
const pick = <T,>(a: readonly T[]): T => a[Math.floor(rnd() * a.length)];
const GARBAGE: unknown[] = [null, 'x', -1, 1e308, -1e308, '💥'.repeat(200), [], [1, 2, 3], { a: { b: { c: 1 } } }, true, '', 'NaN'];
const garbage = () => pick(GARBAGE);
const WEAPON_IDS = WEAPONS.map((w) => w.id);

async function startServer(): Promise<ChildProcess> {
  const child = spawn(process.execPath, ['--import', 'tsx', 'server/index.ts'], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      PORT: String(PORT),
      BIND_HOST: '127.0.0.1',
      NODE_ENV: 'development',
      POKEWORMS_DATA_DIR: dataDir,
      GUEST_TOKEN_SECRET: secret,
      MAX_CONNS_PER_IP: '100000',
      MAX_ROOMS_PER_CREATOR: '100000',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout?.on('data', (d) => (serverLog += d));
  child.stderr?.on('data', (d) => (serverLog += d));
  for (let i = 0; i < 100; i++) {
    await new Promise((r) => setTimeout(r, 200));
    try {
      if ((await fetch(`${BASE}/api/health`)).ok) return child;
    } catch {
      // not up yet
    }
  }
  child.kill('SIGKILL');
  throw new Error(`El servidor no arrancó:\n${serverLog.slice(-2000)}`);
}

async function health(): Promise<ServerHealthInfo & { recentRoomErrors?: unknown[] }> {
  return (await (await fetch(`${BASE}/api/health`)).json()) as ServerHealthInfo & { recentRoomErrors?: unknown[] };
}

interface Player {
  room: Room | null;
  roomId: string;
  name: string;
  sdk: Client;
  token: string | null;
  gone: boolean;
  actions: number;
}

const counters: Record<string, number> = {};
const count = (k: string) => (counters[k] = (counters[k] ?? 0) + 1);

function drain(room: Room) {
  // Like the game client (bindMatchRoom): no SDK auto-retry, it rejoins by room id itself
  if (room.reconnection) room.reconnection.enabled = false;
  room.onLeave((code) => count(`left_${code}`));
  for (const t of ['lobby_state', 'chat_msg', 'match_init', 'pings_update', 'pong', 'session_identity', 'map_ping',
    'room_error', 'ranking_update', 'state_sync', 'match_over', 'kicked', 'server_draining', 'chat_history']) {
    room.onMessage(t, () => {});
  }
  room.onMessage('*', () => {});
}

async function act(p: Player): Promise<void> {
  const room = p.room;
  if (!room || p.gone) return;
  p.actions++;
  const r = rnd();
  try {
    if (r < 0.28) {
      count('input');
      const patch: Record<string, unknown> = {};
      for (const k of ['left', 'right', 'up', 'down', 'fireHeld', 'fireJustPressed', 'fireJustReleased', 'jumpForward', 'jumpBack', 'firePower', 'cancelCharge']) {
        if (rnd() < 0.3) patch[k] = rnd() < 0.8 ? rnd() < 0.5 : garbage();
      }
      room.send('input', rnd() < 0.9 ? { patch } : garbage());
    } else if (r < 0.38) {
      count('aim');
      room.send('aim', rnd() < 0.8 ? { wx: rnd() * 2400, wy: rnd() * 1100 } : { wx: garbage(), wy: garbage() });
    } else if (r < 0.46) {
      count('select_weapon');
      room.send('select_weapon', { weaponId: rnd() < 0.85 ? pick(WEAPON_IDS) : garbage() });
    } else if (r < 0.5) {
      count('misc_command');
      room.send(pick(['set_fuse', 'toggle_airstrike_dir', 'use_signature', 'request_state', 'reclaim_control']), rnd() < 0.5 ? { seconds: rnd() * 10 } : garbage());
    } else if (r < 0.56) {
      count('map_click');
      room.send('map_click', { wx: rnd() * 2600 - 100, wy: rnd() * 1300 - 100, angle: rnd() < 0.5 ? rnd() * 6 : garbage() });
    } else if (r < 0.64) {
      count('chat');
      const text = rnd() < 0.2 ? 'a'.repeat(5000) : rnd() < 0.3 ? '<script>alert(1)</script> 🐛🔥' : `hola ${Math.floor(rnd() * 1000)}`;
      room.send('chat', rnd() < 0.9 ? { text, channel: pick(['room', 'team', 'all', garbage()]) } : garbage());
    } else if (r < 0.68) {
      count('map_ping');
      room.send('map_ping', { wx: rnd() * 2400, wy: rnd() * 1100, label: rnd() < 0.5 ? 'aquí' : garbage(), emoteId: garbage() });
    } else if (r < 0.71) {
      count('unknown_type');
      room.send(pick(['hack', '__proto__', 'constructor', 'admin_kick', 'x'.repeat(300)]), garbage());
    } else if (r < 0.74) {
      count('surrender_vote');
      room.send('surrender_vote');
    } else if (r < 0.79) {
      count('lobby_flow');
      room.send(pick(['rematch_vote', 'return_to_lobby', 'start_match', 'toggle_ready', 'stay_as_team']));
    } else if (r < 0.83) {
      // Abrupt drop: the server keeps the seat for the grace window; most players come back
      count('drop');
      p.room = null;
      await room.leave(false).catch(() => undefined);
      if (rnd() < 0.75) {
        await new Promise((res) => setTimeout(res, 500 + rnd() * 7000));
        try {
          // The game's silent reconnect: join the same room again with the same guest session
          const back = await p.sdk.joinById(p.roomId, { guestToken: p.token, name: p.name });
          drain(back);
          p.room = back;
          count('reconnect_ok');
        } catch (err) {
          count('reconnect_refused');
          count(`refused: ${(err instanceof Error ? err.message : String(err)).slice(0, 70)}`);
          p.gone = true;
        }
      } else {
        p.gone = true;
      }
    } else {
      count('idle');
    }
  } catch {
    count('send_threw');
  }
}

async function main() {
  process.env.GUEST_TOKEN_SECRET = secret;
  process.env.POKEWORMS_DATA_DIR = dataDir;
  const { guestSessionManager } = await import('../server/security/GuestSessionManager');
  console.log(`▶ Servidor en :${PORT}`);
  const server = await startServer();
  let crashed = false;
  server.on('exit', (code) => {
    crashed = true;
    console.log(`✗ el servidor terminó (código ${code})`);
  });

  const players: Player[] = [];
  await Promise.all(
    Array.from({ length: ROOMS }, async (_, r) => {
      const guests = Array.from({ length: PER_ROOM }, () => guestSessionManager.issueGuestSession());
      const sdk0 = new Client(`ws://127.0.0.1:${PORT}`);
      const host = await sdk0.create('poke_match', {
        mode: 'custom',
        turnTime: 15,
        customBots: [0, 0, 0, 0, 0, 0, 0, 0, 0, 1],
        wormsPerPlayer: 2,
        guestToken: guests[0].guestToken,
        name: `C${r}P0`,
      });
      drain(host);
      players.push({ room: host, roomId: host.roomId, name: `C${r}P0`, sdk: sdk0, token: guests[0].guestToken, gone: false, actions: 0 });
      for (let i = 1; i < PER_ROOM; i++) {
        const sdk = new Client(`ws://127.0.0.1:${PORT}`);
        const room = await sdk.joinById(host.roomId, { guestToken: guests[i].guestToken, name: `C${r}P${i}` });
        drain(room);
        players.push({ room, roomId: host.roomId, name: `C${r}P${i}`, sdk, token: guests[i].guestToken, gone: false, actions: 0 });
      }
      host.send('start_match');
    }),
  );
  console.log(`▶ ${ROOMS} salas, ${players.length} jugadores caóticos durante ${SECONDS}s`);

  const end = Date.now() + SECONDS * 1000;
  const loops = players.map(async (p) => {
    while (Date.now() < end && !crashed) {
      await new Promise((res) => setTimeout(res, 150 + rnd() * 1200));
      await act(p);
    }
  });
  const monitor = (async () => {
    while (Date.now() < end && !crashed) {
      await new Promise((res) => setTimeout(res, 10_000));
      try {
        const h = await health();
        console.log(`  salas=${h.activeRooms} jugadores=${h.onlinePlayers} tick p99=${h.p99TickMs}ms loop p99=${h.loopDelayP99Ms}ms errores=${h.recentRoomErrors?.length ?? '?'} rss=${h.memoryMb}MB`);
      } catch {
        console.log('  ✗ /api/health no responde');
      }
    }
  })();
  await Promise.all([...loops, monitor]);

  let h: (ServerHealthInfo & { recentRoomErrors?: unknown[] }) | null = null;
  try {
    h = await health();
  } catch {
    // reported below
  }
  // Expected noise from this test's own abuse: refused joins (onAuth throws with the message shown
  // to the player) and frames the protocol cannot decode (300-char message types). Anything else
  // that looks like an exception is a failure.
  const lines = serverLog.split('\n');
  const refusals = lines.filter((l) => /^Error: /.test(l) && !/MessagePack/.test(l)).length;
  const badFrames = lines.filter((l) => /MessagePack/.test(l) && /^Error/.test(l)).length;
  const uncaught = lines.filter((l) => /uncaught|unhandled|TypeError|RangeError|ReferenceError|SyntaxError/i.test(l));
  console.log('\n══════ RESULTADO ══════');
  console.log('acciones:', JSON.stringify(counters));
  console.log(`servidor vivo: ${!crashed && Boolean(h)} · errores de sala: ${h?.recentRoomErrors?.length ?? '?'} · excepciones: ${uncaught.length} (esperado: ${refusals} uniones rechazadas, ${badFrames} frames ilegibles)`);
  if (h?.recentRoomErrors?.length) console.log(JSON.stringify(h.recentRoomErrors.slice(0, 5), null, 1).slice(0, 3000));
  if (uncaught.length) {
    const logPath = path.join(os.tmpdir(), `pokeworms-chaos-${Date.now()}.log`);
    fs.writeFileSync(logPath, serverLog);
    console.log(`log completo: ${logPath}`);
    console.log(uncaught.slice(0, 20).join('\n'));
  }
  const ok = !crashed && Boolean(h) && !h?.recentRoomErrors?.length && uncaught.length === 0;
  console.log(ok ? '✓ SIN FALLOS' : '✗ HAY FALLOS');

  await Promise.allSettled(players.map((p) => p.room?.leave(true)));
  server.kill('SIGKILL');
  fs.rmSync(dataDir, { recursive: true, force: true });
  process.exit(ok ? 0 : 1);
}

main().catch((err) => {
  console.error(err);
  fs.rmSync(dataDir, { recursive: true, force: true });
  process.exit(1);
});
