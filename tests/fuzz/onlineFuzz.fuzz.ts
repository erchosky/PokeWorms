/**
 * Night QA fuzz for online sync: an authoritative server engine streams through the real
 * MatchNetSync cadence (deltas, keyframes, bundled terrain ops) to client mirrors, including one
 * that (re)joins mid-match through buildInitPayload. Reports divergences a player would see.
 * Run: npx tsx tests/fuzz/onlineFuzz.fuzz.ts [count] [startSeed]
 */
import { MatchNetSync } from '../../server/rooms/match/netSync';
import { deliverStateSync } from '../../src/net/client/matchConnection';
import { GameEngine } from '../../src/engine/GameEngine';
import { FIXED_DT, type MatchConfig } from '../../src/engine/types';
import { PRNG } from '../../src/engine/PRNG';
import { driveHuman, makeConfig } from './matchFuzz.fuzz';

let nowMs = 1000;
const isMain = process.argv[1]?.endsWith('onlineFuzz.fuzz.ts');
if (isMain) {
  performance.now = () => nowMs;
  Date.now = () => 1_700_000_000_000 + nowMs;
}

const count = Number(process.argv[2] ?? 20);
const startSeed = Number(process.argv[3] ?? 1);
const MAX_STEPS = 60 * 60 * 25;

type Wire = Record<string, unknown> & { d?: number; tv?: number; cv?: unknown[] };

function terrainHash(e: GameEngine): number {
  let h = 0x811c9dc5;
  const d = e.terrain.data;
  for (let i = 0; i < d.length; i += 3) {
    h ^= d[i];
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

class Client {
  engine: GameEngine;
  constructor(cfg: MatchConfig) {
    this.engine = new GameEngine(cfg);
    this.engine.setRemoteControlled(true, null);
  }
  init(payload: ReturnType<MatchNetSync['buildInitPayload']>): void {
    const p = JSON.parse(JSON.stringify(payload));
    const engine = this.engine;
    const targetTv = p.terrainVersion ?? p.carveHistory.length;
    if (p.terrainRle && p.terrainRle.length > 0) {
      engine.applyFullTerrainRle(p.terrainRle, targetTv);
    } else if (targetTv !== engine.terrainVersion) {
      const inc = p.fromTerrainVersion !== undefined && p.fromTerrainVersion === engine.terrainVersion && p.carveHistory.length <= 120;
      if (!inc) engine.regenerateBaseTerrain();
      for (const op of p.carveHistory) engine.applyCarveOp(op, inc);
      engine.terrainVersion = targetTv;
    }
    engine.applyNetworkSnapshot(p.snapshot);
  }
  /** Same path as the browser: deliverStateSync → onTerrainOp / onStateSync (onlineMatchSync.ts). */
  private manager = {
    handlersMounted: true,
    stateSyncsSinceInit: 0,
    pendingTerrainOps: [] as unknown[],
    matchHandlers: {
      onTerrainOp: (op: unknown, version?: number) => {
        if (typeof version === 'number' && version <= this.engine.terrainVersion) return;
        this.engine.applyCarveOp(op as never, true);
        this.engine.terrainVersion = typeof version === 'number' ? Math.max(this.engine.terrainVersion, version) : this.engine.terrainVersion;
      },
      onStateSync: (sync: unknown) => this.engine.applyWireSync(sync as never),
    },
  };
  deliver(sync: Wire): void {
    deliverStateSync(this.manager as never, JSON.parse(JSON.stringify(sync)));
  }
}

export function runOnlineSyncCheck(seed: number): string[] {
  const cfg = makeConfig(seed);
  const issues: string[] = [];
  const note = (s: string) => {
    if (issues.length < 10 && !issues.includes(s)) issues.push(s);
  };
  const humanRng = new PRNG(seed ^ 0x55aa55aa);
  const net = new MatchNetSync();
  const server = new GameEngine(cfg, net.engineListeners());
  let tick = 0;
  const a = new Client(cfg);
  a.init(net.buildInitPayload(server, tick, false, true));
  let b: Client | null = null;
  const joinAt = 600 + (seed % 7) * 900;
  const leaveAt = joinAt + 1800;
  let bGone = false;

  for (let step = 0; step < MAX_STEPS; step++) {
    nowMs += 1000 / 60;
    tick++;
    try {
      driveHuman(server, humanRng, step);
      server.fixedStep(FIXED_DT, true);
    } catch (e) {
      note(`server tick: ${(e as Error).message}`);
      break;
    }
    const phase = server.turnMachine.phase;
    const over = phase === 'MATCH_OVER';
    const { send, keyframe } = net.cadence(tick, phase);
    if (send || over) {
      const delta = net.takeDelta(server, tick, keyframe || over);
      if (delta) {
        try {
          a.deliver(delta as unknown as Wire);
          if (b && !bGone) b.deliver(delta as unknown as Wire);
        } catch (e) {
          note(`client apply: ${(e as Error).stack?.split('\n').slice(0, 3).join(' | ')}`);
        }
      }
    }
    if (step === joinAt && !over) {
      b = new Client(cfg);
      b.init(net.buildInitPayload(server, tick, false));
    }
    // b drops for ~3 s and resumes from its known terrain version (reconnect path)
    if (b && step === leaveAt) bGone = true;
    if (b && bGone && step === leaveAt + 180) {
      bGone = false;
      b.init(net.buildInitPayload(server, tick, false, false, b.engine.terrainVersion));
    }
    try {
      a.engine.tick(FIXED_DT);
      if (b && !bGone) b.engine.tick(FIXED_DT);
    } catch (e) {
      note(`client tick: ${(e as Error).stack?.split('\n').slice(0, 3).join(' | ')}`);
      break;
    }

    // Compare right after a keyframe has had a few frames of playout to land
    const check = keyframe && (step + 1) % 60 === 0;
    if (check || over) {
      for (const c of [a, ...(b && !bGone ? [b] : [])]) {
        const tag = c === a ? 'A' : 'B';
        for (const sw of server.worms) {
          const cw = c.engine.worms.find((w) => w.id === sw.id);
          if (!cw) {
            note(`${tag} missing worm ${sw.id}`);
            continue;
          }
          if (cw.alive !== sw.alive && phase !== 'DAMAGE_RESOLUTION') note(`${tag} ${sw.id} alive ${cw.alive}≠${sw.alive} (${phase})`);
          if (Math.abs(cw.hp - sw.hp) > 0 && phase !== 'DAMAGE_RESOLUTION') note(`${tag} ${sw.id} hp ${cw.hp}≠${sw.hp} (${phase})`);
          const dist = Math.hypot(cw.x - sw.x, cw.y - sw.y);
          if (sw.alive && dist > 60) note(`${tag} ${sw.id} far off by ${Math.round(dist)}px (${phase}) turn ${server.turnMachine.turnCount}`);
        }
        if (c.engine.terrainVersion !== server.terrainVersion) note(`${tag} terrainVersion ${c.engine.terrainVersion}≠${server.terrainVersion}`);
        else if (phase === 'PLAYER_CONTROL' && terrainHash(c.engine) !== terrainHash(server)) note(`${tag} terrain bytes differ at tv ${server.terrainVersion}`);
        if (c.engine.activeWormId !== server.activeWormId) note(`${tag} active ${c.engine.activeWormId}≠${server.activeWormId} (${phase})`);
        const sc = server.crates.length;
        const cc = c.engine.crates.length;
        if (sc !== cc) note(`${tag} crates ${cc}≠${sc}`);
      }
    }
    if (over) {
      if (a.engine.turnMachine.phase !== 'MATCH_OVER' && a.engine.turnMachine.phase !== 'VICTORY_CHECK') note(`A ended in ${a.engine.turnMachine.phase}`);
      break;
    }
  }
  return issues;
}

if (isMain) {
let bad = 0;
const t0 = Date.now();
for (let i = 0; i < count; i++) {
  const seed = startSeed + i;
  const issues = runOnlineSyncCheck(seed);
  if (issues.length) {
    bad++;
    const c = makeConfig(seed);
    console.log(`✗ seed ${seed} ${c.biome}/${c.topography}/${c.scheme}\n   - ${issues.join('\n   - ')}`);
  }
}
console.log(`\n${count - bad}/${count} in sync · ${((Date.now() - t0) / 1000).toFixed(1)}s`);
}
