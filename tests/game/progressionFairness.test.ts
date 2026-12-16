import { beforeEach, describe, expect, it, vi } from 'vitest';
import { applyMatchProgression, loadTrainerProfile, saveTrainerProfile } from '../../src/data/progression';
import { ControllerType, MatchConfig, MatchSummary } from '../../src/engine/types';
import { useGameStore } from '../../src/store/useGameStore';

function installMemoryStorage(): void {
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, String(v)),
    removeItem: (k: string) => void store.delete(k),
    clear: () => store.clear(),
  });
  // finishMatch schedules the level-up / unlock chimes with window.setTimeout
  vi.stubGlobal('window', { setTimeout: () => 0 });
}

function config(controllers: [ControllerType, ControllerType]): MatchConfig {
  return {
    seed: 1,
    biome: 'kanto_meadow',
    topography: 'islands',
    turnTime: 30,
    suddenDeathTurn: 12,
    crateFrequency: 2,
    scheme: 'classic',
    teams: [
      { id: 'team_1', name: 'Rojo', color: '#EF4444', controller: controllers[0], members: [{ name: 'A', skinId: 'charizorm' }] },
      { id: 'team_2', name: 'Azul', color: '#3B82F6', controller: controllers[1], members: [{ name: 'B', skinId: 'blastworm' }] },
    ],
  };
}

function summary(winnerTeamId: string): MatchSummary {
  return {
    winnerTeamId,
    winnerTeamName: winnerTeamId,
    winnerColor: '#EF4444',
    isDraw: false,
    totalTurns: 5,
    survivorSkins: [],
    awards: [],
    teamStats: [
      { teamId: 'team_1', teamName: 'Rojo', color: '#EF4444', aliveWorms: 1, totalDamageDealt: 150, superEffectiveHits: 4, kos: 2, drownings: 0, terrainDestroyed: 0 },
      { teamId: 'team_2', teamName: 'Azul', color: '#3B82F6', aliveWorms: 0, totalDamageDealt: 20, superEffectiveHits: 0, kos: 0, drownings: 1, terrainDestroyed: 0 },
    ],
  } as unknown as MatchSummary;
}

describe('Progression only credits matches the player really played', () => {
  beforeEach(() => installMemoryStorage());

  it('spectator mode (CPU vs CPU) earns nothing, not even «Derrota al Campeón»', () => {
    const before = loadTrainerProfile();
    useGameStore.setState({ activeMatchConfig: config(['ai_lv5', 'ai_lv5']) });
    useGameStore.getState().finishMatch(summary('team_1'));
    expect(useGameStore.getState().lastProgressionReward).toBeNull();
    const after = loadTrainerProfile();
    expect(after.matchesPlayed).toBe(before.matchesPlayed);
    expect(after.xp).toBe(before.xp);
    expect(after.unlockedAchievements).not.toContain('beat_champion');
  });

  it('a solo win against the CPU still counts as usual', () => {
    useGameStore.setState({ activeMatchConfig: config(['human', 'ai_lv5']) });
    useGameStore.getState().finishMatch(summary('team_1'));
    const reward = useGameStore.getState().lastProgressionReward;
    expect(reward?.newlyUnlockedAchievements.map((a) => a.id)).toContain('beat_champion');
    expect(loadTrainerProfile().matchesWon).toBe(1);
  });

  it('same-device multiplayer is a friendly: played, «Sofá y Risas», but nobody\'s win or stats', () => {
    const res = applyMatchProgression({
      summary: summary('team_1'),
      humanTeamId: 'team_1',
      humanInitialWormCount: 1,
      config: config(['human', 'human']),
    });
    expect(res.profile.matchesPlayed).toBe(1);
    expect(res.profile.matchesWon).toBe(0);
    expect(res.profile.totalKos).toBe(0);
    expect(res.profile.totalSuperEffective).toBe(0);
    expect(res.profile.creatureMastery ?? {}).toEqual({});
    const ids = res.newlyUnlockedAchievements.map((a) => a.id);
    expect(ids).toContain('hotseat');
    expect(ids).not.toContain('first_victory');
    expect(ids).not.toContain('super_effective_3');
  });

  it('online, turns the CPU played for you (AFK) earn no feats', () => {
    const online = (cpuCoveredPlayerIds?: string[]) => applyMatchProgression({
      summary: { ...summary('team_1'), humanMovedThisMatch: false, ...(cpuCoveredPlayerIds ? { cpuCoveredPlayerIds } : {}) },
      humanTeamId: 'team_1',
      humanInitialWormCount: 1,
      config: config(['human', 'human']),
      isOnline: true,
      localPlayerId: 'p_me',
    }).newlyUnlockedAchievements.map((a) => a.id);
    const covered = online(['p_me']);
    expect(covered).toContain('online_match');
    expect(covered).not.toContain('win_no_move');
    expect(covered).not.toContain('flawless_team');
    installMemoryStorage();
    // Someone else's cover does not take your feats away
    expect(online(['p_other'])).toContain('win_no_move');
  });

  it('only solo matches against the CPU move the adaptive difficulty', () => {
    const lose = (controllers: [ControllerType, ControllerType], isOnline = false) =>
      applyMatchProgression({
        summary: summary('team_2'),
        humanTeamId: 'team_1',
        humanInitialWormCount: 1,
        config: config(controllers),
        isOnline,
      });
    saveTrainerProfile({ ...loadTrainerProfile(), adaptiveAiDelta: 0, offlineStreak: 0 });
    lose(['human', 'human']);
    lose(['human', 'human']);
    lose(['human', 'human'], true);
    lose(['human', 'human'], true);
    expect(loadTrainerProfile().adaptiveAiDelta).toBe(0);
    expect(loadTrainerProfile().offlineStreak).toBe(0);
    // Two losses in a row against the CPU make it easier
    lose(['human', 'ai_lv3']);
    lose(['human', 'ai_lv3']);
    expect(loadTrainerProfile().adaptiveAiDelta).toBe(-1);
  });
});

describe('Progreso tras el combate', () => {
  beforeEach(() => installMemoryStorage());

  it('mantiene la dificultad y la racha ante un empate', () => {
    saveTrainerProfile({ ...loadTrainerProfile(), offlineStreak: -1 });
    const result = applyMatchProgression({
      summary: { ...summary(''), isDraw: true, winnerTeamId: null },
      humanTeamId: 'team_1', humanInitialWormCount: 1, config: config(['human', 'ai_lv3']),
    });
    expect(result.profile.offlineStreak).toBe(-1);
    expect(result.profile.adaptiveAiDelta).toBe(0);
  });

  it('separa la maestría en duelos espejo y paga cada rango una sola vez', () => {
    const match = summary('team_1');
    const me = { wormId: 'a', teamId: 'team_1', skinId: 'charizorm' as const, name: 'A',
      damageDealt: 35, shots: 1, bestShot: 35, kos: 1, alive: true, hpLeft: 30 };
    match.wormStats = [me, { ...me, wormId: 'b', teamId: 'team_2', kos: 4, damageDealt: 200 }];
    match.skinTelemetry = { charizorm: { damage: 235, kos: 5, bestShot: 100, survived: true, won: true } };
    const play = () => applyMatchProgression({ summary: match, humanTeamId: 'team_1', humanInitialWormCount: 1 });
    const first = play();
    expect(first.profile.creatureMastery?.charizorm).toMatchObject({ matches: 1, kos: 1, damage: 35 });
    expect(first.xpBreakdown.find(row => row.label.startsWith('Maestría de'))?.xp).toBe(20);
    expect(first.xpBreakdown.reduce((sum, row) => sum + row.xp, 0)).toBe(first.profile.xp);
    const second = play();
    expect(second.masteryUps).toEqual([]);
    expect(second.profile.xp - first.profile.xp).toBe(second.xpEarned);
  });
});
