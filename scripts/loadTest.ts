/**
 * Online load test: N players spread over many simultaneous matches against a REAL server process.
 *
 *   npm run loadtest                       # 100 players, 4 per room, 90 s
 *   npm run loadtest -- --players 200 --per-room 5 --worms 5 --seconds 120
 *   npm run loadtest -- --profile          # also writes a CPU profile of the server process
 *
 * The server runs in a child process (its own event loop, like production) on a throwaway data dir.
 * Every room is a custom match (one solo team per player + a CPU team placed by the host). Idle players are taken over
 * by the AI after two AFK turns, so the server ends up running AI for every worm: a worst case.
 *
 * Reports, server side: event-loop delay (shared by every room), tick cost, CPU, memory.
 * Client side: how late each 20 Hz state packet arrives vs. the server's own timeline, and how
 * often a gap is long enough to be seen as a stutter (> 100 ms between consecutive packets).
 */
import { spawn, ChildProcess } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { Client, Room } from '@colyseus/sdk';
import type { LobbySnapshot, ServerHealthInfo, WireStateSync } from '../src/net/protocol';

function arg(name: string, fallback: number): number {
  const i = process.argv.indexOf(`--${name}`);
  const v = i >= 0 ? Number(process.argv[i + 1]) : NaN;
  return Number.isFinite(v) && v > 0 ? v : fallback;
}

const PLAYERS = arg('players', 100);
const PER_ROOM = Math.min(10, arg('per-room', 4));
const SECONDS = arg('seconds', 90);
const WORMS = Math.min(5, arg('worms', 3));
const PORT = arg('port', 2799);
const BASE = `http://127.0.0.1:${PORT}`;
const TICK_MS = 1000 / 60;

const PROFILE = process.argv.includes('--profile');
const PROFILE_DIR = path.join(process.cwd(), 'artifacts', 'server-profiles');

const secret = crypto.randomBytes(32).toString('hex');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pokeworms-load-'));

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  return sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))];
}

const fmt = (n: number | undefined, d = 1) => (n === undefined ? '-' : n.toFixed(d));

async function startServer(): Promise<ChildProcess> {
  const profileArgs = PROFILE ? ['--cpu-prof', `--cpu-prof-dir=${PROFILE_DIR}`] : [];
  const child = spawn(process.execPath, [...profileArgs, '--import', 'tsx', 'server/index.ts'], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      PORT: String(PORT),
      BIND_HOST: '127.0.0.1',
      NODE_ENV: 'development',
      POKEWORMS_DATA_DIR: dataDir,
      GUEST_TOKEN_SECRET: secret,
      // Every simulated player shares 127.0.0.1: lift the per-IP abuse limits for this run only
      MAX_CONNS_PER_IP: '100000',
      MAX_ROOMS_PER_CREATOR: '100000',
      // --profile: SIGINT must end the process at once (the profile is written on exit)
      ...(PROFILE ? { SHUTDOWN_DRAIN_MAX_MS: '0' } : {}),
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let log = '';
  child.stdout?.on('data', (d) => (log += d));
  child.stderr?.on('data', (d) => (log += d));
  for (let i = 0; i < 100; i++) {
    await new Promise((r) => setTimeout(r, 200));
    try {
      const res = await fetch(`${BASE}/api/health`);
      if (res.ok) return child;
    } catch {
      // not up yet
    }
  }
  child.kill('SIGKILL');
  throw new Error(`El servidor no arrancó:\n${log.slice(-2000)}`);
}

async function health(resetWindow = false): Promise<ServerHealthInfo> {
  const res = await fetch(`${BASE}/api/health${resetWindow ? '?resetWindow=1' : ''}`);
  return (await res.json()) as ServerHealthInfo;
}

interface ClientStats {
  bestOffset: number | null;
  lateness: number[];
  lastArrival: number;
  lastTick: number;
  stutters: number;
  packets: number;
}

function waitFor<T>(room: Room, type: string, pred: (m: T) => boolean, ms = 15000): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`timeout ${type}`)), ms);
    room.onMessage(type, (m: T) => {
      if (pred(m)) {
        clearTimeout(t);
        resolve(m);
      }
    });
  });
}

async function main() {
  process.env.GUEST_TOKEN_SECRET = secret;
  process.env.POKEWORMS_DATA_DIR = dataDir;
  const { guestSessionManager } = await import('../server/security/GuestSessionManager');

  console.log(`▶ Arrancando servidor en :${PORT} (datos temporales en ${dataDir})`);
  const server = await startServer();
  const clientLoop = monitorEventLoopDelay({ resolution: 10 });
  clientLoop.enable();

  const roomsCount = Math.ceil(PLAYERS / PER_ROOM);
  const stats: ClientStats[] = [];
  const rooms: Room[] = [];
  let measuring = false;

  const track = (room: Room) => {
    const s: ClientStats = { bestOffset: null, lateness: [], lastArrival: 0, lastTick: 0, stutters: 0, packets: 0 };
    stats.push(s);
    room.onMessage('state_sync', (sync: WireStateSync) => {
      const now = performance.now();
      const tick = 'd' in sync && sync.d === 1 ? sync.tk : (sync as { tick: number }).tick;
      if (!measuring || typeof tick !== 'number') return;
      s.packets++;
      const sample = tick * TICK_MS - now;
      if (s.bestOffset === null || sample > s.bestOffset) s.bestOffset = sample;
      s.lateness.push(s.bestOffset - sample);
      // A stutter: consecutive 20 Hz (3 ticks) or 30 Hz combat (2 ticks) packets that arrive > 100 ms apart
      if (s.lastTick > 0 && tick > s.lastTick && tick - s.lastTick <= 3 && now - s.lastArrival > 100) s.stutters++;
      s.lastArrival = now;
      s.lastTick = tick;
    });
    // Drain everything else so the SDK never warns about unhandled types
    for (const t of ['lobby_state', 'chat_msg', 'match_init', 'pings_update', 'pong', 'session_identity', 'map_ping', 'room_error', 'ranking_update']) {
      room.onMessage(t, () => {});
    }
  };

  console.log(`▶ Creando ${roomsCount} partidas con ${PER_ROOM} jugadores y ${WORMS} gusanos por jugador (${PLAYERS} jugadores)…`);
  const t0 = performance.now();
  await Promise.all(
    Array.from({ length: roomsCount }, async (_, r) => {
      const n = Math.min(PER_ROOM, PLAYERS - r * PER_ROOM);
      const guests = Array.from({ length: n }, () => guestSessionManager.issueGuestSession());
      const sdk = () => new Client(`ws://127.0.0.1:${PORT}`);
      const host = await sdk().create('poke_match', {
        mode: 'custom',
        turnTime: 15,
        // One CPU team in the last slot (players take the first ones), like a host adding a CPU rival
        customBots: [0, 0, 0, 0, 0, 0, 0, 0, 0, 1],
        wormsPerPlayer: WORMS,
        guestToken: guests[0].guestToken,
        name: `R${r}P0`,
      });
      track(host);
      rooms.push(host);
      const members: Room[] = [host];
      for (let i = 1; i < n; i++) {
        const room = await sdk().joinById(host.roomId, { guestToken: guests[i].guestToken, name: `R${r}P${i}` });
        track(room);
        rooms.push(room);
        members.push(room);
      }
      const started = waitFor<LobbySnapshot>(host, 'lobby_state', (s) => s.phase === 'playing', 20000);
      host.send('start_match');
      await started;
    }),
  );
  console.log(`  listo en ${((performance.now() - t0) / 1000).toFixed(1)} s`);

  await health(true); // fresh percentile window + CPU baseline (exclude the room-creation burst)
  measuring = true;
  const samples: ServerHealthInfo[] = [];
  const started = Date.now();
  while (Date.now() - started < SECONDS * 1000) {
    await new Promise((r) => setTimeout(r, 5000));
    const h = await health();
    samples.push(h);
    const elapsed = Math.round((Date.now() - started) / 1000);
    console.log(
      `  t=${String(elapsed).padStart(3)}s  salas=${h.activeRooms} jugadores=${h.onlinePlayers}  ` +
        `loop p99=${fmt(h.loopDelayP99Ms)}ms max=${fmt(h.loopDelayMaxMs)}ms  ` +
        `tick p99=${fmt(h.p99TickMs, 2)}ms max=${fmt(h.maxTickMs, 1)}ms  cpu=${fmt(h.cpuPercent)}%  rss=${h.memoryMb}MB`,
    );
  }
  measuring = false;

  const all = stats.flatMap((s) => s.lateness).sort((a, b) => a - b);
  const packets = stats.reduce((n, s) => n + s.packets, 0);
  const stutters = stats.reduce((n, s) => n + s.stutters, 0);
  const cpu = samples.map((s) => s.cpuPercent ?? 0);
  const loopP99 = Math.max(...samples.map((s) => s.loopDelayP99Ms ?? 0));
  const loopMax = Math.max(...samples.map((s) => s.loopDelayMaxMs ?? 0));
  const tickMax = Math.max(...samples.map((s) => s.maxTickMs ?? 0));
  const tickP99 = Math.max(...samples.map((s) => s.p99TickMs ?? 0));
  const rss = Math.max(...samples.map((s) => s.memoryMb ?? 0));

  console.log('\n══════ RESULTADO ══════');
  console.log(`Jugadores ${PLAYERS} · partidas ${roomsCount} · ${WORMS} gusanos/jugador · ${SECONDS}s medidos`);
  console.log(`Servidor  CPU media ${fmt(cpu.reduce((a, b) => a + b, 0) / Math.max(1, cpu.length))}% (pico ${fmt(Math.max(...cpu))}%) de 1 núcleo · RAM ${rss} MB`);
  console.log(`          bucle de eventos p99 ${fmt(loopP99)} ms · máx ${fmt(loopMax)} ms`);
  console.log(`          tick de sala p99 ${fmt(tickP99, 2)} ms · máx ${fmt(tickMax, 1)} ms`);
  console.log(`Clientes  ${packets} paquetes · retraso vs servidor p50 ${fmt(percentile(all, 50))} ms · p99 ${fmt(percentile(all, 99))} ms · máx ${fmt(all[all.length - 1] ?? 0)} ms`);
  console.log(`          tirones (>100 ms entre paquetes seguidos): ${stutters} (${fmt((stutters / Math.max(1, packets)) * 100, 3)}%)`);
  console.log(`          bucle del proceso de pruebas p99 ${fmt(Math.max(0, clientLoop.percentile(99) / 1e6 - 10))} ms (si es alto, el cuello es el generador de carga)`);

  await Promise.allSettled(rooms.map((r) => r.leave(true)));
  if (PROFILE) {
    const exited = new Promise<void>((resolve) => server.once('exit', () => resolve()));
    server.kill('SIGINT');
    await Promise.race([exited, new Promise((r) => setTimeout(r, 15_000))]);
    console.log(`Perfil de CPU del servidor en ${PROFILE_DIR}`);
  }
  server.kill('SIGKILL');
  fs.rmSync(dataDir, { recursive: true, force: true });
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  fs.rmSync(dataDir, { recursive: true, force: true });
  process.exit(1);
});
