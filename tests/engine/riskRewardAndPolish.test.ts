import { describe, expect, it } from 'vitest';
import { GameEngine } from '../../src/engine/GameEngine';
import { saveBalanceTelemetry, loadBalanceTelemetry } from '../../src/engine/MatchStats';
import { SkillshotTracker } from '../../src/engine/SkillshotTracker';
import { TurnMachine } from '../../src/engine/TurnMachine';
import { applyRiskyCrateBonus, isRiskyCrateSpot, markRiskyCrate } from '../../src/engine/game/crates';
import { getHudSnapshot } from '../../src/engine/game/hud';
import { CrateEntity, MatchConfig, MatchSummary, WORLD_WIDTH } from '../../src/engine/types';
import { getAmbientDarkness } from '../../src/renderer/canvas/lighting';
import { computeProceduralPose } from '../../src/renderer/wormAnimation';
import type { WormDrawOptions } from '../../src/renderer/WormRenderer';
import { getBalanceVerdict, MIN_BALANCE_SAMPLES } from '../../src/ui/BalanceStatsPanel';

function baseConfig(seed: number): MatchConfig {
  return {
    teams: [
      { id: 'a', name: 'A', color: '#f00', controller: 'human', members: [{ name: 'x', skinId: 'charizorm' }] },
      { id: 'b', name: 'B', color: '#00f', controller: 'ai_lv3', members: [{ name: 'z', skinId: 'blastworm' }] },
    ],
    biome: 'kanto_meadow',
    topography: 'islands',
    seed,
    turnTime: 30,
    suddenDeathTurn: 6,
    crateFrequency: 1,
  } as MatchConfig;
}

function crate(kind: CrateEntity['kind'], x: number, y: number): CrateEntity {
  return {
    id: `c_${kind}`,
    kind,
    x,
    y,
    vy: 0,
    grounded: true,
    parachute: false,
    rewardWeaponId: kind === 'ammo' || kind === 'rare_weapon' ? 'hyper_beam' : undefined,
    alive: true,
    bobPhase: 0,
  };
}

describe('Risk vs reward: risky crates', () => {
  it('flags crates near the water or the map border, never mines or traps', () => {
    const eng = new GameEngine(baseConfig(11));
    const safeX = WORLD_WIDTH / 2;
    const safeY = eng.waterLevel - 300;
    expect(isRiskyCrateSpot(eng, safeX, safeY)).toBe(false);
    expect(isRiskyCrateSpot(eng, safeX, eng.waterLevel - 20)).toBe(true);
    expect(isRiskyCrateSpot(eng, 100, safeY)).toBe(true);
    expect(isRiskyCrateSpot(eng, WORLD_WIDTH - 100, safeY)).toBe(true);

    const nearWater = crate('medkit', safeX, eng.waterLevel - 20);
    markRiskyCrate(eng, nearWater);
    expect(nearWater.risky).toBe(true);

    const trap = crate('trap', safeX, eng.waterLevel - 20);
    markRiskyCrate(eng, trap);
    expect(trap.risky).toBeUndefined();
    const mine = crate('mine', 100, safeY);
    markRiskyCrate(eng, mine);
    expect(mine.risky).toBeUndefined();

    const safe = crate('ammo', safeX, safeY);
    markRiskyCrate(eng, safe);
    expect(safe.risky).toBeUndefined();
  });

  it('marking consumes no RNG, so lockstep / replays stay deterministic', () => {
    const eng = new GameEngine(baseConfig(12));
    const probe = new GameEngine(baseConfig(12));
    markRiskyCrate(eng, crate('berry', 100, eng.waterLevel - 300));
    expect(eng.rng.next()).toBe(probe.rng.next());
  });

  it('risky ammo grants an extra charge and Risky Loot XP to the human', () => {
    const eng = new GameEngine(baseConfig(13));
    const worm = eng.worms.find((w) => w.teamId === 'a')!;
    const team = eng.teams.find((t) => t.id === 'a')!;
    const startAmmo = team.ammo.hyper_beam ?? 0;
    eng.skillshots.onTurnStart(true);
    const c = crate('ammo', 100, eng.waterLevel - 300);
    c.risky = true;
    applyRiskyCrateBonus(eng, c, worm, team);
    expect(team.ammo.hyper_beam).toBe(startAmmo + 1);
    expect(eng.skillshots.totalBonusXp).toBe(25);
  });
});

describe('Skillshot XP is only credited on human turns', () => {
  it('AI turns still announce awards but never add Trainer XP', () => {
    const t = new SkillshotTracker();
    t.onTurnStart(false);
    const aiAward = t.recordRingOut();
    expect(aiAward).not.toBeNull();
    expect(aiAward!.labelEs).not.toMatch(/XP/);
    expect(aiAward!.xpBonus).toBe(0);
    expect(t.recordClutchShot()).not.toBeNull();
    expect(t.totalBonusXp).toBe(0);
    expect(t.awards).toHaveLength(0);

    t.onTurnStart(true);
    t.recordRingOut();
    t.recordClutchShot();
    expect(t.totalBonusXp).toBe(70);
    // Once per turn
    expect(t.recordClutchShot()).toBeNull();
  });

  it('survives save/restore including the credit flag', () => {
    const t = new SkillshotTracker();
    t.onTurnStart(false);
    const restored = new SkillshotTracker();
    restored.restoreState(t.exportState());
    restored.recordRiskyLoot();
    expect(restored.totalBonusXp).toBe(0);
  });
});

describe('Tension: sudden death countdown', () => {
  it('reports rounds left and null when off or active', () => {
    const cb = {
        onPhaseEnter: () => {},
        onActionFailsafeTimeout: () => {},
        hasActiveProjectilesOrActions: () => false,
      } as unknown as ConstructorParameters<typeof TurnMachine>[1];
    const tm = new TurnMachine({ turnTime: 30, suddenDeathTurn: 5 }, cb);
    tm.setRoundCount(3);
    expect(tm.roundsUntilSuddenDeath()).toBe(2);
    tm.suddenDeathActive = true;
    expect(tm.roundsUntilSuddenDeath()).toBeNull();
    const off = new TurnMachine({ turnTime: 30, suddenDeathTurn: 0 }, cb);
    expect(off.roundsUntilSuddenDeath()).toBeNull();
  });

  it('is exposed in the HUD snapshot', () => {
    const eng = new GameEngine(baseConfig(14));
    expect(getHudSnapshot(eng).suddenDeathInRounds).toBeTypeOf('number');
  });
});

describe('Balance telemetry', () => {
  it('verdict needs enough samples and flags outliers', () => {
    expect(getBalanceVerdict(5, MIN_BALANCE_SAMPLES - 1)).toBe('few');
    expect(getBalanceVerdict(8, 10)).toBe('strong');
    expect(getBalanceVerdict(2, 10)).toBe('weak');
    expect(getBalanceVerdict(5, 10)).toBe('ok');
  });

  it('accumulates weapon win rate per team and held items', () => {
    const store = new Map<string, string>();
    const g = globalThis as { localStorage?: Storage };
    const prev = g.localStorage;
    g.localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
      clear: () => store.clear(),
      key: () => null,
      length: 0,
    } as Storage;
    try {
      const summary = {
        winnerTeamId: 'a',
        isDraw: false,
        teamWeaponUses: { a: { hyper_beam: 2 }, b: { hyper_beam: 1, thunder: 3 } },
        heldItemTelemetry: { focus_sash: { picks: 2, wins: 1, kos: 1 } },
      } as unknown as MatchSummary;
      saveBalanceTelemetry(summary);
      const data = loadBalanceTelemetry();
      expect(data.weapons.hyper_beam.teamMatches).toBe(2);
      expect(data.weapons.hyper_beam.teamWins).toBe(1);
      expect(data.weapons.thunder.teamWins ?? 0).toBe(0);
      expect(data.heldItems?.focus_sash).toEqual({ picks: 2, wins: 1, kos: 1 });
    } finally {
      g.localStorage = prev;
    }
  });
});

describe('Procedural worm animation & lighting', () => {
  function opts(over: Partial<WormDrawOptions>): WormDrawOptions {
    return {
      x: 0,
      y: 0,
      facing: 1,
      aimAngle: 0,
      skinId: 'charizorm',
      animState: 'idle',
      walkCycle: 0,
      slopeAngle: 0,
      hp: 100,
      maxHp: 100,
      isCharging: false,
      airSpinAngle: 0,
      time: 0,
      wormId: 'anim_test',
      grounded: true,
      vy: 0,
      ...over,
    };
  }

  it('squashes on landing after a fall and settles back', () => {
    computeProceduralPose(opts({ time: 10, grounded: false, vy: 500, wormId: 'land' }));
    const impact = computeProceduralPose(opts({ time: 10.02, grounded: true, wormId: 'land' }));
    expect(impact.scaleY).toBeLessThan(0.9);
    const settled = computeProceduralPose(opts({ time: 10.6, grounded: true, wormId: 'land' }));
    expect(Math.abs(settled.scaleY - 1)).toBeLessThan(0.02);
  });

  it('without an id it returns the neutral pose (previews stay static)', () => {
    const pose = computeProceduralPose(opts({ wormId: undefined }));
    expect(pose).toEqual({ scaleX: 1, scaleY: 1, bounceY: 0, tilt: 0, offsetX: 0, zzz: 0 });
  });

  it('caves and the haunted tower are darker than a sunny meadow', () => {
    expect(getAmbientDarkness('kanto_meadow', 'day', 'islands')).toBe(0);
    expect(getAmbientDarkness('cerulean_caverns', 'day', 'islands')).toBeGreaterThan(0.1);
    expect(getAmbientDarkness('lavender_tower', 'night', 'cavern')).toBeLessThanOrEqual(0.34);
  });
});
