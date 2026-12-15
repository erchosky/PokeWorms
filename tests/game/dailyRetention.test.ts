import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AccountStore } from '../../server/storage/AccountStore';
import { CLOUD_KEYS, mergeCloudSaves, onLocalSaveDirty, readLocalSave } from '../../src/data/cloudSave';
import {
  buildDailyChallengeConfig,
  buildDailyMissions,
  claimMissionReward,
  DAILY_MUTATORS,
  getActiveDailyStreak,
  getDailyMutator,
  loadMissionProgress,
  previousDateKey,
  recordMissionMatchResult,
  recordStoryMissionProgress,
} from '../../src/data/missions';
import { getNemesis, NEMESIS_MIN_KOS, recordNemesisMatch } from '../../src/data/nemesis';
import { getCaptureTickets, grantRankedRewards, isCosmeticUnlocked, loadTrainerProfile } from '../../src/data/progression';
import { assignRoleItems, createQuickMatchConfig } from '../../src/store/game/matchConfigFactory';
import { POKEMON_SKINS } from '../../src/data/pokemonSkins';
import type { KoLogEntry } from '../../src/engine/types';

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

const dailyBase = { won: false, playerTypes: [], combosTriggered: 0, enemiesDrowned: 0, isDailyChallenge: true } as const;

describe('daily challenge: mutator, missions, streak', () => {
  beforeEach(() => {
    installMemoryStorage();
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-15T10:00:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('every day has a deterministic mutator and they rotate', () => {
    const a = buildDailyChallengeConfig(new Date('2026-12-15T05:00:00Z'));
    const b = buildDailyChallengeConfig(new Date('2026-12-15T22:00:00Z'));
    expect(a.mutator.id).toBe(b.mutator.id);
    expect(a.config).toEqual(b.config);
    const seen = new Set<string>();
    for (let d = 0; d < 60; d++) seen.add(getDailyMutator(new Date(Date.UTC(2026, 0, 1 + d))).id);
    expect(seen.size).toBeGreaterThanOrEqual(Math.min(6, DAILY_MUTATORS.length));
    // Applying every mutator keeps a valid 3v3
    for (const m of DAILY_MUTATORS) {
      const { config } = buildDailyChallengeConfig(new Date('2026-12-15T10:00:00Z'));
      m.apply(config, { int: (lo: number) => lo, pick: <T,>(arr: readonly T[]) => arr[0] } as never);
      expect(config.teams[0].members).toHaveLength(3);
    }
  });

  it('missions: a fixed «win the Daily», a varied pool, and weekly ones that pay a ticket', () => {
    const today = buildDailyMissions();
    expect(today).toHaveLength(6);
    expect(today[0].kind).toBe('win_daily');
    expect(today.filter((m) => m.cadence === 'weekly').every((m) => (m.ticketReward ?? 0) === 1)).toBe(true);
    // Across a month the daily pool really varies
    const kinds = new Set<string>();
    for (let d = 1; d <= 30; d++) for (const m of buildDailyMissions(new Date(Date.UTC(2026, 10, d)))) kinds.add(m.kind);
    expect(kinds.size).toBeGreaterThanOrEqual(10);

    recordMissionMatchResult({ ...dailyBase, won: true, dailyDateKey: '2026-12-15', turnsPlayed: 9, totalDamage: 120 });
    expect(loadMissionProgress()[today[0].id]?.completed).toBe(true);
    const before = getCaptureTickets(loadTrainerProfile()).available;
    const claim = claimMissionReward(today[0].id);
    expect(claim.claimed).toBe(true);
    expect(getCaptureTickets(loadTrainerProfile()).available).toBe(before);
  });

  it('weekly damage counts story damage too, and claiming it pays a ticket', () => {
    const weekly = buildDailyMissions().find((m) => m.kind === 'deal_damage');
    recordStoryMissionProgress({ won: false, stars: 0, damage: 400 });
    if (weekly) {
      expect(loadMissionProgress()[weekly.id]?.current).toBe(400);
      recordStoryMissionProgress({ won: true, stars: 1, damage: 700 });
      expect(claimMissionReward(weekly.id).ticketsAwarded).toBe(1);
      expect(getCaptureTickets(loadTrainerProfile()).available).toBe(1);
    }
  });

  it('the streak grows on consecutive days, ignores same-day replays and breaks after a gap', () => {
    const first = recordMissionMatchResult({ ...dailyBase, dailyDateKey: '2026-12-13' });
    expect(first.dailyStreak).toBe(1);
    expect(recordMissionMatchResult({ ...dailyBase, dailyDateKey: '2026-12-14' }).dailyStreak).toBe(2);
    expect(recordMissionMatchResult({ ...dailyBase, dailyDateKey: '2026-12-14' }).dailyStreak).toBeUndefined();
    expect(getActiveDailyStreak('2026-12-15').current).toBe(2);
    expect(getActiveDailyStreak('2026-12-17').current).toBe(0);
    expect(recordMissionMatchResult({ ...dailyBase, dailyDateKey: '2026-12-17' }).dailyStreak).toBe(1);
    expect(previousDateKey('2027-01-01')).toBe('2026-12-31');
  });

  it('missions, daily records, streak and nemesis travel with the account and announce their writes', () => {
    let dirty = 0;
    const off = onLocalSaveDirty(() => dirty++);
    recordMissionMatchResult({ ...dailyBase, won: true, dailyDateKey: '2026-12-15', turnsPlayed: 5, totalDamage: 80 });
    off();
    expect(dirty).toBeGreaterThan(0);
    const save = readLocalSave();
    expect(save.keys[CLOUD_KEYS.missions]).toBeTruthy();
    expect(save.keys[CLOUD_KEYS.daily]).toBeTruthy();
    expect(save.keys[CLOUD_KEYS.dailyStreak]).toBeTruthy();

    // Merge: the newer streak wins, the best is kept; mission flags are OR-ed
    const merged = mergeCloudSaves(
      { v: 1, keys: { [CLOUD_KEYS.dailyStreak]: { current: 1, best: 9, lastDateKey: '2026-12-10', totalPlayed: 20 }, [CLOUD_KEYS.missions]: { m: { missionId: 'm', current: 1, completed: false } } } },
      { v: 1, keys: { [CLOUD_KEYS.dailyStreak]: { current: 4, best: 4, lastDateKey: '2026-12-14', totalPlayed: 6 }, [CLOUD_KEYS.missions]: { m: { missionId: 'm', current: 3, completed: true, claimed: true } } } },
    );
    expect(merged.keys[CLOUD_KEYS.dailyStreak]).toMatchObject({ current: 4, best: 9, lastDateKey: '2026-12-14', totalPlayed: 20 });
    expect(merged.keys[CLOUD_KEYS.missions]).toMatchObject({ m: { current: 3, completed: true, claimed: true } });
  });
});

describe('quick match: items and starting team', () => {
  it('random teams carry role items, newcomers get the friendly kit', () => {
    const cfg = createQuickMatchConfig(0, new Set(POKEMON_SKINS.map((s) => s.id)));
    for (const t of cfg.teams) for (const m of t.members) expect(m.heldItem && m.heldItem !== 'none').toBeTruthy();
    expect(assignRoleItems(POKEMON_SKINS.slice(0, 3), true)).toEqual(['focus_sash', 'air_balloon', 'heavy_boots']);
  });

  it('«Mi Equipo Titular» plays the saved team with its own items', () => {
    const starter = {
      name: 'Mis Titulares',
      members: [
        { name: 'Chari', skinId: 'charizorm' as const, heldItem: 'life_orb' },
        { name: 'Pika', skinId: 'pikaworm' as const },
      ],
    };
    const cfg = createQuickMatchConfig(0, new Set(POKEMON_SKINS.map((s) => s.id)), { starter });
    expect(cfg.teams[0].name).toBe('Mis Titulares');
    expect(cfg.teams[0].members.map((m) => m.skinId)).toEqual(['charizorm', 'pikaworm']);
    expect(cfg.teams[0].members[0].heldItem).toBe('life_orb');
    expect(cfg.teams[0].members[1].heldItem).not.toBe('none');
    expect(cfg.teams[1].members).toHaveLength(2);
  });
});

describe('nemesis and ranked rewards', () => {
  beforeEach(() => installMemoryStorage());
  afterEach(() => vi.unstubAllGlobals());

  const ko = (killer: string, killerTeam: string, victim: string, victimTeam: string): KoLogEntry =>
    ({ killerSkinId: killer, killerTeamId: killerTeam, victimSkinId: victim, victimTeamId: victimTeam }) as KoLogEntry;

  it('the rival that KOs you most becomes your Nemesis and revenge is counted', () => {
    const mine = (team: string) => team === 'me';
    for (let i = 0; i < NEMESIS_MIN_KOS; i++) recordNemesisMatch([ko('gengworm', 'cpu', 'pikaworm', 'me')], mine);
    expect(getNemesis()?.id).toBe('gengworm');
    const res = recordNemesisMatch([ko('pikaworm', 'me', 'gengworm', 'cpu'), ko('pikaworm', 'me', 'onixworm', 'cpu')], mine);
    expect(res.revengeKos).toBe(1);
  });

  it('a league unlocks its Ranked-only trail and the ones below, never by level', () => {
    const p = { ...loadTrainerProfile(), level: 50 };
    expect(isCosmeticUnlocked(p, 'shotTrailStyle', 'aurora')).toBe(false);
    const gold = grantRankedRewards(p, 'gold');
    expect(isCosmeticUnlocked(gold, 'shotTrailStyle', 'aurora')).toBe(true);
    expect(isCosmeticUnlocked(gold, 'shotTrailStyle', 'comet')).toBe(true);
    expect(isCosmeticUnlocked(gold, 'shotTrailStyle', 'galaxy')).toBe(false);
    expect(grantRankedRewards(gold, 'silver')).toBe(gold);
  });
});

describe('daily leaderboard (server)', () => {
  it('keeps the best score per account and day, ranks and bounds it', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pkw-daily-'));
    const store = new AccountStore(path.join(tmpDir, 'test.sqlite'));
    try {
      const today = new Date().toISOString().slice(0, 10);
      const a = (await store.register('diaria_a', 'Pikachu!2026', 'Ana', 'pikaworm')).account;
      const b = (await store.register('diaria_b', 'Pikachu!2026', 'Beto', 'charizorm')).account;
      expect(store.submitDailyScore(a.id, { dateKey: today, score: 900, won: false, turns: 12 }).ok).toBe(true);
      expect(store.submitDailyScore(a.id, { dateKey: today, score: 700, won: true, turns: 8 }).best).toBe(900);
      store.submitDailyScore(b.id, { dateKey: today, score: 1500, won: true, turns: 9 });
      // Out of range or a far date is refused
      expect(store.submitDailyScore(b.id, { dateKey: today, score: 999_999, won: true, turns: 1 }).ok).toBe(false);
      expect(store.submitDailyScore(b.id, { dateKey: '2020-01-01', score: 900, won: true, turns: 1 }).ok).toBe(false);

      const board = store.getDailyLeaderboard(today, 20, a.id);
      expect(board.total).toBe(2);
      expect(board.entries.map((e) => e.displayName)).toEqual(['Beto', 'Ana']);
      expect(board.entries[1]).toMatchObject({ isMe: true, score: 900, won: true });
      expect(board.me?.rank).toBe(2);
    } finally {
      store.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
