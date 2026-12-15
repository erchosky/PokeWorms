import { TOPOGRAPHIES, type TopographyId } from '../src/data/biomes';
import { GameEngine } from '../src/engine/GameEngine';
import { TerrainGenerator } from '../src/engine/TerrainGenerator';
import { TerrainMask } from '../src/engine/TerrainMask';
import { warmUpTerrainCode } from '../src/engine/terrain/warmUpTerrain';
import { FIXED_DT, MatchConfig } from '../src/engine/types';
import { MatchNetSync } from './rooms/match/netSync';

/** Simulated seconds of the warm-up match (stops earlier once it has seen enough explosions). */
const WARMUP_MAX_TICKS = 60 * 90;
const WARMUP_TARGET_CARVES = 12;

/**
 * Plays a short CPU-only match before the server accepts players, so V8 has already compiled the
 * simulation, terrain-breaking and snapshot code. Measured without it, the first explosions of the
 * process cost 8-10 ms per tick (cold code) instead of ~1 ms, and every room shares that stall.
 * The terrain-breaking code is then compiled once per topography: after an islands-only warm-up,
 * the first blast of a cavern room still cost ~2.5 ms of tick (~0.4 ms once warmed).
 * Pure: nothing is sent or stored. Returns how long it took (ms).
 */
const warmedTopographies = new Set<TopographyId>();

/**
 * Ensures V8 has compiled the terrain-breaking code for `topography` at most ONCE per process.
 * Running `warmUpTerrainCode` on every match launch stalled the shared 60 Hz event loop by ~10 ms
 * and allocated a throwaway 2.6 MB TerrainMask every single time.
 */
export function ensureTopographyWarmed(topography: TopographyId, mask: TerrainMask): void {
  if (warmedTopographies.has(topography)) return;
  warmUpTerrainCode(mask);
  warmedTopographies.add(topography);
}

export function warmUpSimulation(): number {
  const t0 = performance.now();
  const config: MatchConfig = {
    teams: [0, 1].map((t) => ({
      id: `team_${t + 1}`,
      name: `Warm ${t + 1}`,
      color: t ? '#3B82F6' : '#EF4444',
      controller: 'ai_trainer' as const,
      members: (['charizorm', 'pikaworm', 'blastworm'] as const).map((skinId, i) => ({
        name: `w${t}${i}`,
        skinId,
      })),
    })),
    biome: 'kanto_meadow',
    topography: 'islands',
    seed: 424242,
    turnTime: 20,
    suddenDeathTurn: 6,
    crateFrequency: 2,
  };
  const net = new MatchNetSync();
  const engine = new GameEngine(config, net.engineListeners());
  for (let tick = 1; tick <= WARMUP_MAX_TICKS; tick++) {
    engine.fixedStep(FIXED_DT, true);
    if (engine.turnMachine.phase === 'MATCH_OVER') break;
    const { send, keyframe } = net.cadence(tick, engine.turnMachine.phase);
    if (send) net.takeDelta(engine, tick, keyframe);
    if (net.carveHistory.length >= WARMUP_TARGET_CARVES) break;
  }
  net.buildInitPayload(engine, 0, false);
  const mask = new TerrainMask();
  for (const topo of TOPOGRAPHIES) {
    TerrainGenerator.generate(mask, 'kanto_meadow', topo.id, 424242);
    warmUpTerrainCode(mask);
    warmedTopographies.add(topo.id);
  }
  return performance.now() - t0;
}
