/**
 * Headless server benchmark: the work a match room does per tick, without sockets.
 *
 *   npm run bench:server                              # 40 rooms, 5 teams x 5 worms, 60 s of match time
 *   npx tsx scripts/serverBench.ts --rooms 20 --seconds 120
 *   node --cpu-prof --expose-gc --import tsx scripts/serverBench.ts   # CPU profile of the same run
 *
 * Every room is a CPU-only match (the worst case the load test reaches once players go AFK). Rooms
 * are stepped round-robin like the real event loop, each tick runs the engine, the send cadence,
 * the delta (with events and terrain ops) and its msgpack encoding. Reports per-tick cost
 * percentiles, the slowest ticks with their phase, bytes sent and heap per room.
 */
import { Packr } from 'msgpackr';
// Same encoder settings as Colyseus broadcasts
const packr = new Packr({ useRecords: false });
const pack = (v: unknown) => packr.pack(v);
import { TOPOGRAPHIES } from '../src/data/biomes';
import { GameEngine } from '../src/engine/GameEngine';
import { FIXED_DT, type MatchConfig } from '../src/engine/types';
import { MatchNetSync } from '../server/rooms/match/netSync';
import { warmUpSimulation } from '../server/warmup';

function arg(name: string, fallback: number): number {
  const i = process.argv.indexOf(`--${name}`);
  const v = i >= 0 ? Number(process.argv[i + 1]) : NaN;
  return Number.isFinite(v) && v > 0 ? v : fallback;
}

const ROOMS = arg('rooms', 40);
const SECONDS = arg('seconds', 60);
const TEAMS = Math.min(5, arg('teams', 5));
const WORMS = Math.min(5, arg('worms', 5));
const SKINS = ['charizorm', 'pikaworm', 'blastworm', 'venuworm', 'onixworm', 'gengworm', 'snorworm'] as const;

function config(room: number): MatchConfig {
  const topo = TOPOGRAPHIES[room % TOPOGRAPHIES.length];
  return {
    teams: Array.from({ length: TEAMS }, (_, t) => ({
      id: `team_${t + 1}`,
      name: `Bench ${t + 1}`,
      color: ['#EF4444', '#3B82F6', '#22C55E', '#EAB308', '#A855F7'][t],
      controller: 'ai_lv3' as const,
      members: Array.from({ length: WORMS }, (_, i) => ({
        name: `w${t}${i}`,
        skinId: SKINS[(t * WORMS + i) % SKINS.length],
      })),
    })),
    biome: 'kanto_meadow',
    topography: topo.id,
    seed: 1000 + room * 7919,
    turnTime: 20,
    suddenDeathTurn: 8,
    crateFrequency: 2,
  };
}

const pct = (s: number[], p: number) => s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))] ?? 0;

const gc = (globalThis as { gc?: () => void }).gc;
const memory = () => {
  gc?.();
  const m = process.memoryUsage();
  return m.heapUsed + m.arrayBuffers;
};
const warmMs = warmUpSimulation();
const heap0 = memory();
const rooms = Array.from({ length: ROOMS }, (_, i) => {
  const net = new MatchNetSync();
  return { engine: new GameEngine(config(i), net.engineListeners()), net, tick: 0, done: false };
});
const heapPerRoomMb = (memory() - heap0) / ROOMS / 1048576;

const tickMs: number[] = [];
const slow: { ms: number; room: number; tick: number; phase: string; carves: number }[] = [];
let bytes = 0;
let frames = 0;
let finished = 0;
const t0 = performance.now();
for (let step = 0; step < SECONDS * 60; step++) {
  for (let r = 0; r < rooms.length; r++) {
    const room = rooms[r];
    if (room.done) continue;
    const a = performance.now();
    const carvesBefore = room.net.carveHistory.length;
    room.tick++;
    room.engine.fixedStep(FIXED_DT, true);
    const phase = room.engine.turnMachine.phase;
    if (phase === 'MATCH_OVER') {
      room.done = true;
      finished++;
    } else {
      const { send, keyframe } = room.net.cadence(room.tick, phase);
      if (send) {
        const delta = room.net.takeDelta(room.engine, room.tick, keyframe);
        if (delta) {
          bytes += pack(delta).length * TEAMS; // one copy per connected player
          frames++;
        }
      }
    }
    const ms = performance.now() - a;
    tickMs.push(ms);
    if (ms > 1) slow.push({ ms, room: r, tick: room.tick, phase, carves: room.net.carveHistory.length - carvesBefore });
  }
}
const wall = performance.now() - t0;
const sorted = [...tickMs].sort((a, b) => a - b);
const simSeconds = SECONDS;
console.log(`warm-up ${warmMs.toFixed(0)} ms · ${ROOMS} rooms · ${TEAMS}x${WORMS} worms · ${simSeconds}s of match time`);
console.log(`CPU ${(wall / (simSeconds * 1000) * 100).toFixed(1)}% of one core for real time · wall ${(wall / 1000).toFixed(2)} s`);
console.log(`tick avg ${(tickMs.reduce((a, b) => a + b, 0) / tickMs.length).toFixed(3)} ms · p50 ${pct(sorted, 50).toFixed(3)} · p99 ${pct(sorted, 99).toFixed(3)} · p99.9 ${pct(sorted, 99.9).toFixed(2)} · max ${sorted[sorted.length - 1].toFixed(2)} ms`);
console.log(`ticks > 1 ms: ${slow.length} · > 4 ms: ${slow.filter((s) => s.ms > 4).length}`);
console.log(`net ${frames} frames · ${(bytes / 1024 / simSeconds).toFixed(1)} KiB/s total · ${(bytes / Math.max(1, frames) / TEAMS).toFixed(0)} B/frame`);
console.log(`memory per room (heap + buffers${gc ? '' : ', run with --expose-gc for exact figures'}) ${heapPerRoomMb.toFixed(2)} MB · rooms finished ${finished}/${ROOMS}`);
slow.sort((a, b) => b.ms - a.ms);
console.log('slowest:', JSON.stringify(slow.slice(0, 8).map((s) => ({ ...s, ms: +s.ms.toFixed(2) }))));
