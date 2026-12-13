import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildDailyMissions,
  getTodayDailyRecord,
  getTodayDateKey,
  getWeekKey,
  loadMissionProgress,
  recordMissionMatchResult,
  saveMissionProgress,
} from '../../src/data/missions';
import {
  applyMatchProgression,
  computeLevelFromXp,
  loadTrainerProfile,
  saveTrainerProfile,
} from '../../src/data/progression';
import { MatchSummary } from '../../src/engine/types';

function installMemoryStorage(): Map<string, string> {
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, String(v)),
    removeItem: (k: string) => void store.delete(k),
    clear: () => store.clear(),
  });
  return store;
}

describe('daily missions storage', () => {
  beforeEach(() => {
    installMemoryStorage();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('uses a UTC ISO week key', () => {
    // Sunday 23:30 UTC is still ISO week 52 of 2026 regardless of the host timezone
    expect(getWeekKey(new Date('2026-12-27T23:30:00Z'))).toBe('2026-W52');
    expect(getWeekKey(new Date('2026-12-28T00:10:00Z'))).toBe('2026-W53');
    expect(getWeekKey(new Date('2021-01-03T12:00:00Z'))).toBe('2020-W53');
  });

  it('survives corrupt storage and prunes expired mission entries', () => {
    localStorage.setItem('pokeworms_missions_v1', 'null');
    expect(loadMissionProgress()).toEqual({});
    expect(() =>
      recordMissionMatchResult({
        won: false,
        playerTypes: [],
        combosTriggered: 1,
        enemiesDrowned: 0,
        wormsEvolved: 0,
      }),
    ).not.toThrow();

    const activeId = buildDailyMissions()[1].id;
    saveMissionProgress({
      daily_combos_2020_01_01: { missionId: 'daily_combos_2020_01_01', current: 3, completed: true },
      [activeId]: { missionId: activeId, current: 2, completed: false },
    });
    expect(Object.keys(loadMissionProgress())).toEqual([activeId]);
  });

  it('never lets a losing daily run lower the best-turn record', () => {
    const dailyDateKey = getTodayDateKey();
    const base = {
      playerTypes: [],
      combosTriggered: 0,
      enemiesDrowned: 0,
      wormsEvolved: 0,
      isDailyChallenge: true,
      dailyDateKey,
    } as const;
    recordMissionMatchResult({ ...base, won: true, turnsPlayed: 20, totalDamage: 100 });
    expect(getTodayDailyRecord()?.bestTurns).toBe(20);
    // A loss with a huge damage score beats the best score but must not touch bestTurns
    recordMissionMatchResult({ ...base, won: false, turnsPlayed: 3, totalDamage: 5000 });
    const rec = getTodayDailyRecord();
    expect(rec?.bestTurns).toBe(20);
    expect(rec?.completed).toBe(true);
  });
});

describe('match progression', () => {
  beforeEach(() => {
    installMemoryStorage();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('returns the saved profile including the collector_20 bonus XP', () => {
    // Override unlocks all skins, so collector_20 fires in the post-XP second pass.
    saveTrainerProfile({ ...loadTrainerProfile(), unlockAllOfflineOverride: true });
    const summary = {
      winnerTeamId: 'team_1',
      winnerTeamName: 'Rojo',
      winnerColor: '#EF4444',
      isDraw: false,
      totalTurns: 8,
      survivorSkins: [],
      awards: [],
      teamStats: [
        {
          teamId: 'team_1',
          teamName: 'Rojo',
          color: '#EF4444',
          aliveWorms: 1,
          totalDamageDealt: 0,
          superEffectiveHits: 0,
          kos: 0,
          drownings: 0,
          terrainDestroyed: 0,
        },
      ],
    } as unknown as MatchSummary;

    const res = applyMatchProgression({ summary, humanTeamId: 'team_1', humanInitialWormCount: 3 });
    const saved = loadTrainerProfile();
    expect(res.newlyUnlockedAchievements.map((a) => a.id)).toContain('collector_20');
    expect(saved.unlockedAchievements).toContain('collector_20');
    // Returned profile/xp must match what was persisted (bonus XP included)
    expect(res.profile.xp).toBe(saved.xp);
    expect(res.xpEarned).toBe(saved.xp);
    expect(res.newLevel).toBe(computeLevelFromXp(saved.xp).level);
  });
});
