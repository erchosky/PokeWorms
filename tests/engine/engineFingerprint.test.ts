import { afterEach, describe, expect, it, vi } from 'vitest';
import { GameEngine } from '../../src/engine/GameEngine';
import { PRNG } from '../../src/engine/PRNG';
import { EngineEvent, FIXED_DT, MatchConfig } from '../../src/engine/types';
import { WEAPONS } from '../../src/data/weapons';

/**
 * Behaviour fingerprint for the whole simulation.
 *
 * Plays long, seeded matches (scripted human input + AI of every level, every biome/topography,
 * several schemes, sudden death, crates) and folds the full observable state into a hash:
 * worms, teams, projectiles, crates, terrain bytes, weather, HUD snapshots, engine events,
 * network full/delta snapshots and a remote mirror fed by them, plus a save/restore round trip.
 *
 * Any refactor of GameEngine (or the systems it delegates to) must keep these hashes identical.
 * Intentional changes to observable output, including dialogue, need a reviewed snapshot update.
 */

function fnv(hash: number, text: string): number {
  let h = hash >>> 0;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

function hashBytes(hash: number, bytes: Uint8Array): number {
  let h = hash >>> 0;
  for (let i = 0; i < bytes.length; i++) {
    h ^= bytes[i];
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

function safeJson(value: unknown): string {
  const seen = new WeakSet<object>();
  return JSON.stringify(value, (_key, v) => {
    if (typeof v === 'number' && !Number.isFinite(v)) return String(v);
    if (v instanceof Map) return Array.from(v.entries());
    if (v instanceof Set) return Array.from(v.values());
    if (ArrayBuffer.isView(v)) return `bytes:${(v as Uint8Array).length}`;
    if (v && typeof v === 'object') {
      if (seen.has(v)) return '[cycle]';
      seen.add(v);
    }
    return v;
  });
}

function engineStateHash(eng: GameEngine): number {
  let h = 0x811c9dc5;
  h = fnv(
    h,
    safeJson({
      worms: eng.worms,
      teams: eng.teams,
      projectiles: eng.projectiles,
      crates: eng.crates,
      bubbles: eng.speechBubbles.map((b) => [b.id, b.text]),
      fallingChunks: eng.fallingChunks.length,
      hyperBeam: eng.hyperBeam,
      lightnings: eng.pendingLightnings,
      wind: eng.wind,
      water: eng.waterLevel,
      weather: [eng.weather, eng.nextWeather, eng.weatherTurnsLeft],
      phase: eng.turnMachine.phase,
      turn: [eng.turnMachine.turnCount, eng.turnMachine.roundCount, eng.turnMachine.turnTimer, eng.turnMachine.phaseTimer, eng.turnMachine.suddenDeathActive],
      active: [eng.activeTeamIndex, eng.activeWormId],
      terrainVersion: eng.terrainVersion,
      ticker: [eng.tickerId, eng.tickerText],
      banner: [eng.bannerText, eng.bannerColor],
      eventLog: eng.eventLog,
      combatLog: eng.combatLog,
      combos: eng.combosTriggered,
      evolved: eng.wormsEvolved,
      summary: eng.matchSummary,
      zones: eng.surfaceZones,
      girder: eng.girderAngle,
      sd: eng.suddenDeathVariant,
      tod: eng.timeOfDay,
    }),
  );
  h = hashBytes(h, eng.terrain.data);
  return h;
}

function hudHash(eng: GameEngine): number {
  return fnv(0x811c9dc5, safeJson(eng.getHudSnapshot()));
}

interface Scenario {
  name: string;
  config: MatchConfig;
  steps: number;
}

function team(
  id: string,
  controller: MatchConfig['teams'][number]['controller'],
  members: [string, string][],
  color: string,
): MatchConfig['teams'][number] {
  return {
    id,
    name: id,
    color,
    controller,
    members: members.map(([skinId, heldItem]) => ({ name: skinId, skinId, heldItem })),
  } as MatchConfig['teams'][number];
}

const SCENARIOS: Scenario[] = [
  {
    name: 'kanto islands classic human vs lv5',
    steps: 7000,
    config: {
      seed: 424242,
      biome: 'kanto_meadow',
      topography: 'islands',
      turnTime: 20,
      suddenDeathTurn: 10,
      crateFrequency: 1,
      scheme: 'classic',
      teams: [
        team('t_human', 'human', [['charizorm', 'life_orb'], ['pikaworm', 'choice_scarf']], '#EF4444'),
        team('t_ai5', 'ai_lv5', [['blastworm', 'assault_vest'], ['snorworm', 'rocky_helmet']], '#3B82F6'),
      ],
    },
  },
  {
    name: 'volcano cavern chaos 4 teams',
    steps: 7000,
    config: {
      seed: 777001,
      biome: 'cinnabar_volcano',
      topography: 'cavern',
      turnTime: 15,
      suddenDeathTurn: 6,
      crateFrequency: 1,
      scheme: 'chaos_1hp',
      teams: [
        team('a', 'ai_lv1', [['venuworm', 'leftovers']], '#EF4444'),
        team('b', 'ai_lv2', [['gengworm', 'focus_sash']], '#3B82F6'),
        team('c', 'ai_lv3', [['snorworm', 'heavy_boots']], '#22C55E'),
        team('d', 'ai_lv4', [['pikaworm', 'air_balloon']], '#EAB308'),
      ],
    },
  },
  {
    name: 'seafoam floating super rain sudden death',
    steps: 7000,
    config: {
      seed: 31337,
      biome: 'seafoam_islands',
      topography: 'floating',
      turnTime: 12,
      suddenDeathTurn: 3,
      crateFrequency: 2,
      scheme: 'super_rain',
      teams: [
        team('x', 'ai_champion', [['charizorm', 'none'], ['blastworm', 'none']], '#EF4444'),
        team('y', 'ai_trainer', [['venuworm', 'none'], ['gengworm', 'none']], '#3B82F6'),
      ],
    },
  },
  {
    name: 'lavender fortress roper',
    steps: 6000,
    config: {
      seed: 99,
      biome: 'lavender_tower',
      topography: 'fortress',
      turnTime: 25,
      suddenDeathTurn: 8,
      crateFrequency: 1,
      scheme: 'roper',
      teams: [
        team('p', 'human', [['gengworm', 'focus_sash'], ['snorworm', 'leftovers']], '#EF4444'),
        team('q', 'ai_lv4', [['pikaworm', 'life_orb'], ['charizorm', 'assault_vest']], '#3B82F6'),
      ],
    },
  },
  {
    name: 'viridian twin towers competitive',
    steps: 6000,
    config: {
      seed: 5150,
      biome: 'viridian_ruins',
      topography: 'twin_towers',
      turnTime: 20,
      suddenDeathTurn: 9,
      crateFrequency: 1,
      scheme: 'competitive',
      teams: [
        team('r', 'ai_lv5', [['venuworm', 'none'], ['blastworm', 'none']], '#EF4444'),
        team('s', 'ai_novice', [['gengworm', 'none'], ['pikaworm', 'none']], '#3B82F6'),
      ],
    },
  },
  {
    name: 'cerulean cavern biome events',
    steps: 6000,
    config: {
      seed: 8080,
      biome: 'cerulean_caverns',
      topography: 'cavern',
      turnTime: 15,
      suddenDeathTurn: 7,
      crateFrequency: 1,
      scheme: 'classic',
      teams: [
        team('u', 'human', [['blastworm', 'heavy_boots'], ['venuworm', 'air_balloon']], '#EF4444'),
        team('v', 'ai_lv3', [['snorworm', 'life_orb'], ['charizorm', 'focus_sash']], '#3B82F6'),
      ],
    },
  },
];

const WEAPON_IDS = WEAPONS.map((w) => w.id);

/** Deterministic pseudo-human: walks, jumps, swaps weapons, aims at the enemy and fires. */
function driveHuman(eng: GameEngine, rng: PRNG, step: number): void {
  const team = eng.getActiveTeam();
  if (!team || team.controller !== 'human' || eng.turnMachine.phase !== 'PLAYER_CONTROL') {
    eng.setInput({
      left: false,
      right: false,
      up: false,
      down: false,
      fireHeld: false,
      fireJustPressed: false,
      fireJustReleased: false,
      jumpForward: false,
      jumpBack: false,
    });
    return;
  }
  const t = step % 240;
  if (t === 0) {
    const id = WEAPON_IDS[Math.floor(rng.next() * WEAPON_IDS.length)];
    eng.selectWeapon(id);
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

function runScenario(sc: Scenario): Record<string, string> {
  // Wall-clock reads (HUD throttling, remote jitter buffer) follow a simulated clock so the
  // fingerprint is reproducible across runs and machines.
  let fakeNowMs = 1_000;
  vi.spyOn(performance, 'now').mockImplementation(() => fakeNowMs);
  vi.spyOn(Date, 'now').mockImplementation(() => 1_700_000_000_000 + fakeNowMs);
  const events: EngineEvent[] = [];
  const carves: number[] = [];
  const eng = new GameEngine(sc.config, {
    onEvent: (e) => events.push(e),
    onTerrainCarved: (cx, cy, r) => carves.push(Math.round(cx), Math.round(cy), Math.round(r)),
  });
  const mirror = new GameEngine(sc.config);
  mirror.setRemoteControlled(true, null);
  const rng = new PRNG(sc.config.seed ^ 0x55aa55aa);
  const restoredRng = new PRNG(sc.config.seed ^ 0x13572468);

  let stateH = 0x811c9dc5;
  let hudH = 0x811c9dc5;
  let netH = 0x811c9dc5;
  let mirrorH = 0x811c9dc5;
  let netTick = 1;

  const first = eng.getNetworkSnapshot(netTick++);
  netH = fnv(netH, safeJson(first));
  mirror.applyNetworkSnapshot(JSON.parse(JSON.stringify(first)));
  eng.getNetworkDeltaSnapshot(netTick++);

  let restoredAt = -1;
  let restored: GameEngine | null = null;

  for (let step = 0; step < sc.steps; step++) {
    fakeNowMs += 1000 / 60;
    driveHuman(eng, rng, step);
    eng.tick(FIXED_DT);
    if (restored) {
      driveHuman(restored, restoredRng, step);
      restored.tick(FIXED_DT);
    }

    if (step % 3 === 0) {
      const delta = eng.getNetworkDeltaSnapshot(netTick++);
      if (delta) {
        const wire = JSON.parse(JSON.stringify(delta));
        netH = fnv(netH, safeJson(wire));
        mirror.applyNetworkDelta(wire);
      }
      mirror.tick(FIXED_DT * 3);
    }
    if (step % 600 === 299) {
      const full = eng.getNetworkSnapshot(netTick++);
      const wire = JSON.parse(JSON.stringify(full));
      netH = fnv(netH, safeJson(wire));
      mirror.applyWireSync(wire);
    }
    if (step % 50 === 0) {
      stateH = fnv(stateH, String(engineStateHash(eng)));
      mirrorH = fnv(mirrorH, String(engineStateHash(mirror)));
    }
    if (step % 200 === 0) hudH = fnv(hudH, String(hudHash(eng)));
    if (step === Math.floor(sc.steps / 2)) {
      const save = eng.exportLocalSaveState();
      const json = JSON.parse(JSON.stringify({ ...save, savedAt: 0 }));
      stateH = fnv(stateH, safeJson(json));
      restored = new GameEngine(sc.config);
      restored.restoreLocalSaveState(json);
      restoredAt = step;
      stateH = fnv(stateH, String(engineStateHash(restored)));
    }
  }

  return {
    state: stateH.toString(16),
    hud: hudH.toString(16),
    events: fnv(0x811c9dc5, safeJson(events)).toString(16),
    eventCount: String(events.length),
    carves: fnv(0x811c9dc5, carves.join(',')).toString(16),
    net: netH.toString(16),
    mirror: mirrorH.toString(16),
    restored: restored ? engineStateHash(restored).toString(16) + '@' + restoredAt : 'none',
    corruption: String(eng.findStateCorruption()),
    final: `${eng.turnMachine.phase}|turn=${eng.turnMachine.turnCount}|alive=${eng.worms.filter((w) => w.alive).length}`,
  };
}

describe('GameEngine behaviour fingerprint (refactor guard)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  for (const sc of SCENARIOS) {
    it(`is unchanged: ${sc.name}`, () => {
      const result = runScenario(sc);
      expect(result).toMatchSnapshot();
    }, 120_000);
  }

  it('is reproducible run-to-run (sanity check for the fingerprint itself)', () => {
    const sc = { ...SCENARIOS[0], steps: 2500 };
    expect(runScenario(sc)).toEqual(runScenario(sc));
  }, 120_000);
});
