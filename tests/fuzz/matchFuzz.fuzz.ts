/**
 * Night QA fuzz: plays many random CPU-vs-CPU matches headless and reports invariant violations.
 * Run: npx tsx tests/fuzz/matchFuzz.fuzz.ts [count] [startSeed]
 */
import { BIOMES, TOPOGRAPHIES } from '../../src/data/biomes';
import { HELD_ITEMS } from '../../src/data/heldItems';
import { POKEMON_SKINS } from '../../src/data/pokemonSkins';
import { GameEngine } from '../../src/engine/GameEngine';
import { PRNG } from '../../src/engine/PRNG';
import { FIXED_DT, type MatchConfig, type MatchSchemeId } from '../../src/engine/types';

const count = Number(process.argv[2] ?? 40);
const startSeed = Number(process.argv[3] ?? 1000);
const AIS = ['ai_novice', 'ai_trainer', 'ai_champion', 'ai_lv1', 'ai_lv2', 'ai_lv3', 'ai_lv4', 'ai_lv5'] as const;
const SCHEMES: MatchSchemeId[] = ['classic', 'roper', 'chaos_1hp', 'super_rain', 'competitive'];
const COLORS = ['#EF4444', '#3B82F6', '#22C55E', '#EAB308'];
const MAX_STEPS = 60 * 60 * 40; // 40 simulated minutes

function pick<T>(rng: PRNG, arr: readonly T[]): T {
  return arr[Math.floor(rng.next() * arr.length)];
}

export function makeConfig(seed: number): MatchConfig {
  const rng = new PRNG(seed * 7919 + 13);
  const nTeams = rng.next() < 0.7 ? 2 : rng.next() < 0.5 ? 3 : 4;
  const nMembers = 1 + Math.floor(rng.next() * 3);
  const skins = POKEMON_SKINS.map((s) => s.id);
  const items = HELD_ITEMS.map((h) => h.id);
  return {
    seed,
    biome: pick(rng, BIOMES).id,
    topography: pick(rng, TOPOGRAPHIES).id,
    turnTime: pick(rng, [15, 20, 35, 50]),
    suddenDeathTurn: pick(rng, [0, 6, 8, 12, 18]),
    crateFrequency: pick(rng, [0, 1, 2, 3]),
    scheme: pick(rng, SCHEMES),
    weatherEnabled: rng.next() < 0.6,
    legendaryEventEnabled: rng.next() < 0.5,
    chessClockEnabled: rng.next() < 0.2,
    chessClockSeconds: 120,
    chessClockIncrement: 5,
    disableRng: rng.next() < 0.2,
    normalizeStats: rng.next() < 0.3,
    teams: Array.from({ length: nTeams }, (_, t) => ({
      id: `t${t}`,
      name: `Team ${t}`,
      color: COLORS[t],
      controller: pick(rng, AIS),
      members: Array.from({ length: nMembers }, () => {
        const skinId = pick(rng, skins);
        return { name: skinId, skinId, heldItem: pick(rng, items) };
      }),
    })),
  } as MatchConfig;
}

interface Result {
  seed: number;
  ok: boolean;
  steps: number;
  issues: string[];
  desc: string;
}

function runMatch(seed: number): Result {
  const cfg = makeConfig(seed);
  const desc = `${cfg.biome}/${cfg.topography}/${cfg.scheme} ${cfg.teams.map((t) => `${t.controller}[${t.members.map((m) => m.skinId).join(',')}]`).join(' vs ')}`;
  const issues: string[] = [];
  let eng: GameEngine;
  try {
    eng = new GameEngine(cfg, {});
  } catch (e) {
    return { seed, ok: false, steps: 0, issues: [`ctor: ${(e as Error).stack?.split('\n').slice(0, 4).join(' | ')}`], desc };
  }
  let phase = eng.turnMachine.phase;
  let phaseSince = 0;
  let lastTurn = eng.turnMachine.turnCount;
  let turnSince = 0;
  const note = (s: string) => {
    if (issues.length < 12 && !issues.includes(s)) issues.push(s);
  };
  let step = 0;
  for (; step < MAX_STEPS; step++) {
    try {
      eng.tick(FIXED_DT);
    } catch (e) {
      note(`tick@${step} phase=${eng.turnMachine.phase}: ${(e as Error).stack?.split('\n').slice(0, 5).join(' | ')}`);
      break;
    }
    const tm = eng.turnMachine;
    if (tm.phase === 'MATCH_OVER') break;
    if (tm.phase !== phase) {
      phase = tm.phase;
      phaseSince = step;
    } else if (step - phaseSince > 60 * 90) {
      note(`stuck in phase ${phase} for 90s (turn ${tm.turnCount})`);
      phaseSince = step;
    }
    if (tm.turnCount !== lastTurn) {
      lastTurn = tm.turnCount;
      turnSince = step;
    } else if (step - turnSince > 60 * 150) {
      note(`turn ${tm.turnCount} lasted >150s (phase ${tm.phase})`);
      turnSince = step;
    }
    if (step % 30 === 0) {
      for (const w of eng.worms) {
        if (!Number.isFinite(w.x) || !Number.isFinite(w.y) || !Number.isFinite(w.vx) || !Number.isFinite(w.vy)) note(`worm ${w.id} non-finite pos/vel`);
        if (!Number.isFinite(w.hp)) note(`worm ${w.id} non-finite hp ${w.hp}`);
        if (w.alive && w.hp <= 0 && w.dyingPhase !== 'countdown' && (tm.phase === 'PLAYER_CONTROL' || tm.phase === 'TURN_INTRO' || tm.phase === 'CHARGING')) note(`worm ${w.id} alive with hp ${w.hp} in ${tm.phase} (active=${eng.activeWormId} dying=${w.dyingPhase} pending=${w.pendingDamage} status=${JSON.stringify(w.status)} y=${Math.round(w.y)} water=${Math.round(eng.waterLevel)} turn=${tm.turnCount} step=${step})`);
        if (w.hp > (w.maxHp ?? 999) + 1) note(`worm ${w.id} hp ${w.hp} > max ${w.maxHp}`);
      }
      for (const p of eng.projectiles) {
        if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) note(`projectile ${p.weaponId} non-finite`);
      }
      if (eng.projectiles.length > 400) note(`projectile explosion: ${eng.projectiles.length}`);
    }
  }
  const tm = eng.turnMachine;
  if (tm.phase !== 'MATCH_OVER' && !issues.some((i) => i.startsWith('tick@'))) note(`did not finish after ${Math.round(step / 3600)} min (turn ${tm.turnCount}, phase ${tm.phase}, alive ${eng.worms.filter((w) => w.alive).length})`);
  if (tm.phase === 'MATCH_OVER') {
    const aliveTeams = new Set(eng.worms.filter((w) => w.alive).map((w) => w.teamId));
    if (aliveTeams.size > 1) note(`MATCH_OVER with ${aliveTeams.size} teams alive`);
    if (!eng.matchSummary) note('MATCH_OVER without summary');
  }
  return { seed, ok: issues.length === 0, steps: step, issues, desc };
}

const isMain = process.argv[1]?.endsWith('matchFuzz.fuzz.ts');
if (isMain) main();
function main(): void {
if (process.env.FUZZ_TRACE) {
  const seed = Number(process.env.FUZZ_TRACE);
  const wid = process.env.FUZZ_WORM ?? 'worm_0';
  const eng = new GameEngine(makeConfig(seed), { onEvent: (e) => { if (JSON.stringify(e).includes(wid)) console.log('ev', eng.turnMachine.phase, JSON.stringify(e).slice(0, 200)); } });
  let last = '';
  for (let i = 0; i < Number(process.env.FUZZ_STEPS ?? 9000); i++) {
    eng.tick(FIXED_DT);
    const w = eng.worms.find((x) => x.id === wid)!;
    const line = `turn ${eng.turnMachine.turnCount} ${eng.turnMachine.phase} active=${eng.activeWormId} hp=${w.hp} alive=${w.alive} y=${Math.round(w.y / 20) * 20}`;
    if (line !== last) { console.log(i, line); last = line; }
  }
  process.exit(0);
}
const t0 = Date.now();
let bad = 0;
const stepsAll: number[] = [];
for (let i = 0; i < count; i++) {
  const r = runMatch(startSeed + i);
  stepsAll.push(r.steps);
  if (!r.ok) {
    bad++;
    console.log(`✗ seed ${r.seed} (${Math.round(r.steps / 60)}s) ${r.desc}\n   - ${r.issues.join('\n   - ')}`);
  }
}
stepsAll.sort((a, b) => a - b);
console.log(
  `\n${count - bad}/${count} clean · median match ${Math.round(stepsAll[stepsAll.length >> 1] / 60)}s sim · max ${Math.round(stepsAll[stepsAll.length - 1] / 60)}s · ${((Date.now() - t0) / 1000).toFixed(1)}s wall`,
);
}
