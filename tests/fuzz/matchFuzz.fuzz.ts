/**
 * Night QA fuzz: plays many random CPU-vs-CPU matches headless and reports invariant violations.
 * Run: npx tsx tests/fuzz/matchFuzz.fuzz.ts [count] [startSeed]
 */
import { BIOMES, TOPOGRAPHIES } from '../../src/data/biomes';
import { HELD_ITEMS } from '../../src/data/heldItems';
import { POKEMON_SKINS } from '../../src/data/pokemonSkins';
import { GameEngine } from '../../src/engine/GameEngine';
import { PRNG } from '../../src/engine/PRNG';
import { WEAPONS } from '../../src/data/weapons';
import { FIXED_DT, type MatchConfig, type MatchSchemeId } from '../../src/engine/types';

const WEAPON_IDS = WEAPONS.map((w) => w.id);
const NO_INPUT = {
  left: false, right: false, up: false, down: false, fireHeld: false,
  fireJustPressed: false, fireJustReleased: false, jumpForward: false, jumpBack: false,
};

/**
 * Pseudo-human (like engineFingerprint's): walks, jumps, picks ANY weapon (girders, teleport,
 * rope, airstrikes...), aims at an enemy, fires; during the action it sometimes presses fire
 * again (detonate / stop digging) and steers.
 */
export function driveHuman(eng: GameEngine, rng: PRNG, step: number): void {
  const team = eng.getActiveTeam();
  const phase = eng.turnMachine.phase;
  if (!team || team.controller !== 'human') return;
  if (phase === 'ACTION_ACTIVE' || phase === 'RETREAT') {
    const r = rng.next();
    eng.setInput({ ...NO_INPUT, left: r < 0.1, right: r > 0.9, up: r > 0.45 && r < 0.5, fireJustPressed: r > 0.5 && r < 0.515 });
    return;
  }
  if (phase !== 'PLAYER_CONTROL') {
    eng.setInput(NO_INPUT);
    return;
  }
  const t = step % 240;
  if (t === 0) {
    eng.selectWeapon(WEAPON_IDS[Math.floor(rng.next() * WEAPON_IDS.length)]);
    eng.setGrenadeFuse(1 + Math.floor(rng.next() * 5));
    if (rng.next() < 0.5) eng.toggleAirstrikeDirection();
    eng.rotateGirder(rng.next() - 0.5);
  }
  const enemy = eng.worms.find((w) => w.alive && w.teamId !== team.id);
  if (t === 5 && enemy) eng.aimTowardWorldPoint(enemy.x, enemy.y - 20);
  eng.setInput({
    left: t > 10 && t < 40 && step % 2 === 0,
    right: t > 40 && t < 70,
    up: t > 70 && t < 80,
    down: t > 80 && t < 84,
    jumpForward: t === 50,
    jumpBack: t === 90,
    fireJustPressed: t === 120,
    fireHeld: t >= 120 && t < 120 + 10 + (step % 40),
    fireJustReleased: t === 120 + 10 + (step % 40),
  });
  if (t === 125 && enemy) eng.handleMapClick(enemy.x, enemy.y - 30);
}

/** FUZZ_HUMAN=1: team 0 is played by driveHuman instead of the CPU (same map and teams). */
const WITH_HUMAN = process.env.FUZZ_HUMAN === '1';
/** FUZZ_BIG=1: crowded custom rooms (2-10 teams, up to 30 worms). */
const BIG = process.env.FUZZ_BIG === '1';
/** FUZZ_RESUME=1: mid-match local save → JSON → fresh engine restore ("Reanudar partida"), then play on. */
const RESUME = process.env.FUZZ_RESUME === '1';

const count = Number(process.argv[2] ?? 40);
const startSeed = Number(process.argv[3] ?? 1000);
const AIS = ['ai_novice', 'ai_trainer', 'ai_champion', 'ai_lv1', 'ai_lv2', 'ai_lv3', 'ai_lv4', 'ai_lv5'] as const;
const SCHEMES: MatchSchemeId[] = ['classic', 'roper', 'chaos_1hp', 'super_rain', 'competitive'];
const COLORS = ['#EF4444', '#3B82F6', '#22C55E', '#EAB308', '#A855F7', '#EC4899', '#14B8A6', '#F97316', '#64748B', '#84CC16'];
const MAX_STEPS = 60 * 60 * 40; // 40 simulated minutes

function pick<T>(rng: PRNG, arr: readonly T[]): T {
  return arr[Math.floor(rng.next() * arr.length)];
}

export function makeConfig(seed: number, withHuman: boolean = WITH_HUMAN): MatchConfig {
  const rng = new PRNG(seed * 7919 + 13);
  let nTeams = rng.next() < 0.7 ? 2 : rng.next() < 0.5 ? 3 : 4;
  let nMembers = 1 + Math.floor(rng.next() * 3);
  if (BIG) {
    // Online custom rooms: up to 10 teams and 30 worms in total (customRules.ts)
    nTeams = 2 + Math.floor(rng.next() * 9);
    nMembers = Math.max(1, Math.min(5, Math.floor(30 / nTeams), 1 + Math.floor(rng.next() * 5)));
  }
  const skins = POKEMON_SKINS.map((s) => s.id);
  const items = HELD_ITEMS.map((h) => h.id);
  const cfg = {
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
  if (withHuman) cfg.teams[0].controller = 'human';
  return cfg;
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
  const humanRng = new PRNG(seed ^ 0x55aa55aa);
  let phase = eng.turnMachine.phase;
  let phaseSince = 0;
  let lastTurn = eng.turnMachine.turnCount;
  let turnSince = 0;
  const note = (s: string) => {
    if (issues.length < 12 && !issues.includes(s)) issues.push(s);
  };
  let step = 0;
  const resumeAfter = RESUME ? 600 + (seed % 23) * 400 : -1;
  let resumed = false;
  for (; step < MAX_STEPS; step++) {
    if (RESUME && !resumed && step >= resumeAfter && eng.turnMachine.phase === 'PLAYER_CONTROL') {
      resumed = true;
      try {
        const saved = JSON.parse(JSON.stringify(eng.exportLocalSaveState()));
        const next = new GameEngine(cfg, {});
        next.restoreLocalSaveState(saved);
        for (const w of eng.worms) {
          const r = next.worms.find((x) => x.id === w.id);
          if (!r) note(`resume: missing worm ${w.id}`);
          else if (r.alive !== w.alive || Math.abs(r.hp - w.hp) > 0 || Math.hypot(r.x - w.x, r.y - w.y) > 2) note(`resume: worm ${w.id} differs (hp ${r.hp}/${w.hp}, alive ${r.alive}/${w.alive})`);
        }
        let diff = 0;
        for (let i = 0; i < eng.terrain.data.length; i++) if ((eng.terrain.data[i] !== 0) !== (next.terrain.data[i] !== 0)) diff++;
        if (diff) note(`resume: terrain differs by ${diff} px`);
        if (next.turnMachine.turnCount !== eng.turnMachine.turnCount) note(`resume: turn ${next.turnMachine.turnCount}≠${eng.turnMachine.turnCount}`);
        if (next.activeWormId !== eng.activeWormId) note(`resume: active ${next.activeWormId}≠${eng.activeWormId}`);
        eng = next;
      } catch (e) {
        note(`resume threw: ${(e as Error).stack?.split('\n').slice(0, 3).join(' | ')}`);
      }
    }
    try {
      if (WITH_HUMAN) driveHuman(eng, humanRng, step);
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
  const hr = new PRNG(seed ^ 0x55aa55aa);
  for (let i = 0; i < Number(process.env.FUZZ_STEPS ?? 9000); i++) {
    if (WITH_HUMAN) driveHuman(eng, hr, i);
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
