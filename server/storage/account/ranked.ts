import crypto from 'node:crypto';
import {
  CURRENT_SEASON_ID,
  getRankTierForElo,
  LeaderboardEntry,
  MatchHistoryRecord,
  MatchRankingDelta,
  OnlineGameMode,
  OnlineTeamSide,
} from '../../../src/net/protocol';
import { securityLogger } from '../../security/SecurityLogger';
import {
  AccountRow,
  RankedParticipantInput,
  RankedMatchOptions,
  MAX_DAILY_PAIR_RANKED,
  INITIAL_ELO,
  ABANDON_ELO_PENALTY,
  getDynamicEloKFactor,
  applySeasonSoftReset,
  applyInactivityDecaySince,
  sanitizeSkin,
  expectedScore,
  utcDayKey,
} from './accountShared';
import type { AccountStore } from '../AccountStore';
import { recordSeasonResults } from './progress';

/**
 * Checks stored season id and executes soft-reset automatically when transitioning to a new season.
 */
export function ensureCurrentSeason(
  store: AccountStore,
  targetSeasonId: string = CURRENT_SEASON_ID,
): boolean {
  const row = store.stmt("SELECT value FROM server_meta WHERE key = 'current_season_id'").get() as
    | { value: string }
    | undefined;
  if (!row) {
    store.stmt(
      "INSERT OR REPLACE INTO server_meta (key, value) VALUES ('current_season_id', ?)",
    ).run(targetSeasonId);
    return false;
  }
  if (row.value === targetSeasonId) return false;
  const accounts = store.stmt('SELECT id, elo_1v1, elo_4v4 FROM accounts').all() as Array<{
    id: string;
    elo_1v1: number;
    elo_4v4: number;
  }>;
  store.transaction(() => {
    // The ending season's ranks become permanent badges before the soft reset pulls them down
    recordSeasonResults(store, row.value);
    const upd = store.stmt('UPDATE accounts SET elo_1v1 = ?, elo_4v4 = ? WHERE id = ?');
    for (const a of accounts) {
      upd.run(applySeasonSoftReset(a.elo_1v1), applySeasonSoftReset(a.elo_4v4), a.id);
    }
    store.stmt(
      "INSERT OR REPLACE INTO server_meta (key, value) VALUES ('current_season_id', ?)",
    ).run(targetSeasonId);
  });
  store.leaderboardVersion++;
  store.sessionCache.clear();
  store.friendsStaticCache.clear();
  return true;
}

const DAY_MS = 24 * 60 * 60_000;

/**
 * Applies gentle inactivity decay to high-ELO accounts (>1500) inactive >21 days (runs at most once per 24h).
 */
export function applyInactivityDecaySweep(store: AccountStore, nowMs: number = Date.now()): number {
  const row = store.stmt("SELECT value FROM server_meta WHERE key = 'last_decay_sweep_at'").get() as
    | { value: string }
    | undefined;
  const lastSweep = row ? Number(row.value) : 0;
  const hasPreviousSweep = Number.isFinite(lastSweep) && lastSweep > 0;
  if (hasPreviousSweep && nowMs - lastSweep < DAY_MS) return 0;

  const cutoff = nowMs - 21 * DAY_MS;
  const candidates = store.stmt(
    'SELECT id, elo_1v1, elo_4v4, last_seen_at FROM accounts WHERE last_seen_at < ? AND (elo_1v1 > 1500 OR elo_4v4 > 1500)',
  ).all(cutoff) as Array<{ id: string; elo_1v1: number; elo_4v4: number; last_seen_at: number }>;

  const updatedCount = store.transaction(() => {
    let updated = 0;
    const upd = store.stmt('UPDATE accounts SET elo_1v1 = ?, elo_4v4 = ? WHERE id = ?');
    for (const c of candidates) {
      const inactiveDays = Math.floor((nowMs - c.last_seen_at) / DAY_MS);
      // Days of inactivity the previous sweep already charged for (0 if the player was active since)
      const chargedDays = hasPreviousSweep ? Math.floor((lastSweep - c.last_seen_at) / DAY_MS) : 0;
      const next1 = applyInactivityDecaySince(c.elo_1v1, inactiveDays, chargedDays);
      const next4 = applyInactivityDecaySince(c.elo_4v4, inactiveDays, chargedDays);
      if (next1 !== c.elo_1v1 || next4 !== c.elo_4v4) {
        upd.run(next1, next4, c.id);
        updated++;
      }
    }
    store.stmt(
      "INSERT OR REPLACE INTO server_meta (key, value) VALUES ('last_decay_sweep_at', ?)",
    ).run(String(nowMs));
    return updated;
  });
  if (updatedCount > 0) {
    store.leaderboardVersion++;
    store.sessionCache.clear();
    store.friendsStaticCache.clear();
  }
  return updatedCount;
}

export function getPlayerElo(store: AccountStore, playerId: string, mode: OnlineGameMode): number {
  // Guests never exist in the accounts table: skip SQLite completely
  if (!playerId || !playerId.startsWith('acc_')) return INITIAL_ELO;
  const row = store
    .stmt(mode === '1v1' ? 'SELECT elo_1v1 AS elo FROM accounts WHERE id = ?' : 'SELECT elo_4v4 AS elo FROM accounts WHERE id = ?')
    .get(playerId) as { elo: number } | undefined;
  return row ? row.elo : INITIAL_ELO;
}

// ==================== ELO RANKING (ANTI-BOOST, SHORT-MATCH FILTER, ABANDON PENALTY) ====================
export function getDailyPairCount(store: AccountStore, day: string, a: string, b: string): number {
  const [u1, u2] = a < b ? [a, b] : [b, a];
  const row = store.stmt(
    'SELECT match_count FROM pair_daily_matches WHERE day_utc = ? AND user_a = ? AND user_b = ?',
  ).get(day, u1, u2) as { match_count: number } | undefined;
  return row?.match_count ?? 0;
}

export function incrementDailyPairCount(
  store: AccountStore,
  day: string,
  a: string,
  b: string,
): number {
  const [u1, u2] = a < b ? [a, b] : [b, a];
  // Single atomic upsert (no read-then-write round trip)
  const row = store.stmt(
    `INSERT INTO pair_daily_matches (day_utc, user_a, user_b, match_count)
       VALUES (?, ?, ?, 1)
       ON CONFLICT(day_utc, user_a, user_b) DO UPDATE SET match_count = match_count + 1
       RETURNING match_count`,
  ).get(day, u1, u2) as { match_count: number } | undefined;
  return row?.match_count ?? 1;
}

/** Daily pair counters are only read for the current UTC day: drop older ones so the table stays tiny. */
export function pruneDailyPairCounts(store: AccountStore, nowMs: number = Date.now()): number {
  const res = store.stmt('DELETE FROM pair_daily_matches WHERE day_utc < ?').run(utcDayKey(nowMs - 24 * 60 * 60_000));
  return Number(res.changes ?? 0);
}

export function applyAbandonPenalty(
  store: AccountStore,
  playerId: string,
  mode: OnlineGameMode,
): MatchRankingDelta | null {
  const acc = store.getAccountRowById(playerId);
  if (!acc) return null;

  const is1v1 = mode === '1v1';
  const eloBefore = is1v1 ? acc.elo_1v1 : acc.elo_4v4;
  const eloAfter = Math.max(100, eloBefore - ABANDON_ELO_PENALTY);
  const eloDelta = eloAfter - eloBefore;
  const now = Date.now();

  store.transaction(() => {
    if (is1v1) {
      store.stmt(
        'UPDATE accounts SET elo_1v1 = ?, losses_1v1 = losses_1v1 + 1, matches_played = matches_played + 1, last_seen_at = ? WHERE id = ?',
      ).run(eloAfter, now, acc.id);
    } else {
      store.stmt(
        'UPDATE accounts SET elo_4v4 = ?, losses_4v4 = losses_4v4 + 1, matches_played = matches_played + 1, last_seen_at = ? WHERE id = ?',
      ).run(eloAfter, now, acc.id);
    }

    store.stmt(
      `INSERT INTO match_history (id, user_id, mode, outcome, elo_before, elo_after, elo_delta, damage_dealt, kos, played_at)
         VALUES (?, ?, ?, 'loss', ?, ?, ?, 0, 0, ?)`,
    ).run(
      `abn_${now.toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
      acc.id,
      mode,
      eloBefore,
      eloAfter,
      eloDelta,
      now,
    );
  });

  store.leaderboardVersion++;
  store.invalidateUserSessions(acc.id);
  store.recentMatchesCache.delete(acc.id);
  store.friendsStaticCache.clear();
  securityLogger.log(
    'ABANDON_PENALTY',
    'warn',
    { mode, eloBefore, eloAfter, eloDelta },
    { userId: acc.id },
  );

  return {
    playerId: acc.id,
    displayName: acc.display_name,
    mode,
    outcome: 'loss',
    eloBefore,
    eloAfter,
    eloDelta,
    tier: getRankTierForElo(eloAfter),
  };
}

export function recordRankedMatch(
  store: AccountStore,
  mode: OnlineGameMode,
  participants: RankedParticipantInput[],
  winnerTeamIndex: OnlineTeamSide | null,
  isDraw: boolean,
  opts?: RankedMatchOptions,
): MatchRankingDelta[] {
  const minTurns = opts?.minTurns ?? 3;
  const minDurationSec = opts?.minDurationSec ?? 30;
  const totalTurns = opts?.totalTurns ?? minTurns;
  const durationSec = opts?.durationSec ?? minDurationSec;

  const lossesOnly = opts?.lossesOnly === true;
  const noLossTeamIndex = opts?.noLossTeamIndex;

  // Ignore ELO for ultra-short matches (prevents instant-forfeit win trading)
  if (!lossesOnly && (totalTurns < minTurns || durationSec < minDurationSec)) {
    return [];
  }

  const day = utcDayKey();
  const is1v1 = mode === '1v1';
  const accCache = new Map<string, AccountRow>();
  const accountIds = participants.filter((p) => p.playerId.startsWith('acc_')).map((p) => p.playerId);
  if (accountIds.length > 0) {
    const uniqueIds = [...new Set(accountIds)];
    const placeholders = uniqueIds.map(() => '?').join(',');
    const rows = store
      .stmt(`SELECT * FROM accounts WHERE id IN (${placeholders})`)
      .all(...uniqueIds) as unknown as AccountRow[];
    for (const row of rows) accCache.set(row.id, row);
  }

  // Check daily opponent pair limits (max 3 ranked matches/day per pair)
  const team0Auth = participants.filter(
    (p) => p.teamIndex === 0 && accCache.has(p.playerId),
  );
  const team1Auth = participants.filter(
    (p) => p.teamIndex === 1 && accCache.has(p.playerId),
  );

  // SECURITY FIX (anti-guest ELO farming): Ranked ELO requires authenticated accounts on BOTH teams!
  // Beating disposable guest accounts NEVER awards Ranked ELO.
  if (team0Auth.length === 0 || team1Auth.length === 0) {
    return [];
  }

  // Per-pair daily limit: in 4v4 only exclude the players in the repeated pair (don't punish all 8!)
  // (Losses-only results can't be farmed, so the pair cap never shields a quitter.)
  const cappedPlayerIds = new Set<string>();
  for (const a of lossesOnly ? [] : team0Auth) {
    for (const b of team1Auth) {
      if (getDailyPairCount(store, day, a.playerId, b.playerId) >= MAX_DAILY_PAIR_RANKED) {
        cappedPlayerIds.add(a.playerId);
        cappedPlayerIds.add(b.playerId);
        securityLogger.log(
          'ELO_ANOMALY',
          'warn',
          {
            reason: 'daily_pair_limit_exceeded',
            day,
            pair: [a.playerId, b.playerId],
            mode,
          },
          { userId: a.playerId },
        );
      }
    }
  }

  if (is1v1 && cappedPlayerIds.size > 0) {
    return [];
  }

  const avgTeamElo = (teamIdx: OnlineTeamSide): number => {
    const members = participants.filter((p) => p.teamIndex === teamIdx);
    if (members.length === 0) return INITIAL_ELO;
    const sum = members.reduce((acc, m) => {
      const stored = accCache.get(m.playerId);
      const elo = stored ? (is1v1 ? stored.elo_1v1 : stored.elo_4v4) : INITIAL_ELO;
      return acc + elo;
    }, 0);
    return sum / members.length;
  };

  const team0Avg = avgTeamElo(0);
  const team1Avg = avgTeamElo(1);
  const deltas: MatchRankingDelta[] = [];
  const now = Date.now();

  // Wrap all pair increments, ELO updates, and match_history inserts in an atomic SQLite transaction!
  store.transaction(() => {
    if (!lossesOnly) {
      for (const a of team0Auth) {
        for (const b of team1Auth) {
          if (!cappedPlayerIds.has(a.playerId) || !cappedPlayerIds.has(b.playerId)) {
            incrementDailyPairCount(store, day, a.playerId, b.playerId);
          }
        }
      }
    }

    for (const p of participants) {
      // Abandoned players were already penalized immediately upon leaving / AFK takeover
      if (p.abandoned || p.excluded || cappedPlayerIds.has(p.playerId)) continue;

      const acc = accCache.get(p.playerId);
      if (!acc) continue;

      const eloBefore = is1v1 ? acc.elo_1v1 : acc.elo_4v4;
      const myTeamAvg = p.teamIndex === 0 ? team0Avg : team1Avg;
      const oppTeamAvg = p.teamIndex === 0 ? team1Avg : team0Avg;

      const outcome: 'win' | 'loss' | 'draw' = isDraw
        ? 'draw'
        : winnerTeamIndex === p.teamIndex
          ? 'win'
          : 'loss';
      if (lossesOnly && outcome !== 'loss') continue;
      if (outcome === 'loss' && noLossTeamIndex === p.teamIndex) continue;

      const actual = outcome === 'win' ? 1 : outcome === 'draw' ? 0.5 : 0;
      const expected = expectedScore(myTeamAvg, oppTeamAvg);
      const modeMatches = is1v1
        ? acc.wins_1v1 + acc.losses_1v1 + acc.draws_1v1
        : acc.wins_4v4 + acc.losses_4v4 + acc.draws_4v4;
      const kFactor = getDynamicEloKFactor(eloBefore, modeMatches);
      const rawDelta = Math.round(kFactor * (actual - expected));
      const eloDelta =
        outcome === 'win'
          ? Math.max(4, rawDelta)
          : outcome === 'loss'
            ? Math.min(-4, rawDelta)
            : rawDelta;

      const eloAfter = Math.max(100, eloBefore + eloDelta);
      const finalDelta = eloAfter - eloBefore;
      const dmg = Math.max(0, Math.round(p.damageDealt));
      const kos = Math.max(0, Math.round(p.kos));

      const wInc = outcome === 'win' ? 1 : 0;
      const lInc = outcome === 'loss' ? 1 : 0;
      const dInc = outcome === 'draw' ? 1 : 0;

      if (is1v1) {
        store.stmt(
          `UPDATE accounts
             SET elo_1v1 = ?, wins_1v1 = wins_1v1 + ?, losses_1v1 = losses_1v1 + ?, draws_1v1 = draws_1v1 + ?,
                 total_damage = total_damage + ?, total_kos = total_kos + ?, matches_played = matches_played + 1, last_seen_at = ?
             WHERE id = ?`,
        ).run(eloAfter, wInc, lInc, dInc, dmg, kos, now, acc.id);
      } else {
        store.stmt(
          `UPDATE accounts
             SET elo_4v4 = ?, wins_4v4 = wins_4v4 + ?, losses_4v4 = losses_4v4 + ?, draws_4v4 = draws_4v4 + ?,
                 total_damage = total_damage + ?, total_kos = total_kos + ?, matches_played = matches_played + 1, last_seen_at = ?
             WHERE id = ?`,
        ).run(eloAfter, wInc, lInc, dInc, dmg, kos, now, acc.id);
      }

      store.stmt(
        `INSERT INTO match_history (id, user_id, mode, outcome, elo_before, elo_after, elo_delta, damage_dealt, kos, played_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        `m_${now.toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
        acc.id,
        mode,
        outcome,
        eloBefore,
        eloAfter,
        finalDelta,
        dmg,
        kos,
        now,
      );

      if (finalDelta > 0) {
        const recentGainRow = store.stmt(
          'SELECT COALESCE(SUM(elo_delta), 0) as gain FROM match_history WHERE user_id = ? AND played_at > ?',
        ).get(acc.id, now - 3600_000) as { gain: number } | undefined;
        if ((recentGainRow?.gain ?? 0) >= 150) {
          securityLogger.log(
            'ELO_ANOMALY',
            'high',
            { reason: 'rapid_elo_spike', hourlyGain: recentGainRow?.gain, mode },
            { userId: acc.id },
          );
        }
      }

      deltas.push({
        playerId: acc.id,
        displayName: acc.display_name,
        mode,
        outcome,
        eloBefore,
        eloAfter,
        eloDelta: finalDelta,
        tier: getRankTierForElo(eloAfter),
      });
    }
  });
  store.leaderboardVersion++;
  if (deltas.length > 0) {
    for (const d of deltas) {
      store.invalidateUserSessions(d.playerId);
      store.recentMatchesCache.delete(d.playerId);
    }
    store.friendsStaticCache.clear();
  }

  return deltas;
}

/**
 * Raw leaderboard rows for server-side caching (internal `id` is NEVER sent over the wire;
 * callers project to LeaderboardEntry and compute `isMe` in memory for any logged-in viewer!).
 */
export function getLeaderboardCacheRows(
  store: AccountStore,
  mode: OnlineGameMode,
  limit: number = 100,
): { userId: string; entry: LeaderboardEntry }[] {
  const is1v1 = mode === '1v1';
  const rows = store.stmt(
    is1v1
      ? `SELECT id, display_name, skin_id, elo_1v1 as elo, wins_1v1 as wins, losses_1v1 as losses, draws_1v1 as draws, total_kos
           FROM accounts
           ORDER BY elo_1v1 DESC, wins_1v1 DESC, total_kos DESC, display_name ASC
           LIMIT ?`
      : `SELECT id, display_name, skin_id, elo_4v4 as elo, wins_4v4 as wins, losses_4v4 as losses, draws_4v4 as draws, total_kos
           FROM accounts
           ORDER BY elo_4v4 DESC, wins_4v4 DESC, total_kos DESC, display_name ASC
           LIMIT ?`,
  ).all(limit) as {
    id: string;
    display_name: string;
    skin_id: string;
    elo: number;
    wins: number;
    losses: number;
    draws: number;
    total_kos: number;
  }[];

  return rows.map((row, idx) => {
    const total = row.wins + row.losses + row.draws;
    return {
      userId: row.id,
      entry: {
        rank: idx + 1,
        displayName: row.display_name,
        skinId: sanitizeSkin(row.skin_id),
        elo: row.elo,
        tier: getRankTierForElo(row.elo),
        wins: row.wins,
        losses: row.losses,
        draws: row.draws,
        winRate: total > 0 ? Math.round((row.wins / total) * 100) : 0,
        totalKos: row.total_kos,
      },
    };
  });
}

/**
 * Public leaderboard — deliberately omits `userId` and login `username`!
 */
export function getLeaderboard(
  store: AccountStore,
  mode: OnlineGameMode,
  limit: number = 50,
  viewerUserId?: string | null,
): LeaderboardEntry[] {
  const rows = getLeaderboardCacheRows(store, mode, limit);
  if (!viewerUserId) return rows.map((r) => r.entry);
  return rows.map((r) =>
    r.userId === viewerUserId ? { ...r.entry, isMe: true } : r.entry,
  );
}

export function getRecentMatches(
  store: AccountStore,
  userId: string,
  limit: number = 15,
): MatchHistoryRecord[] {
  const cached = store.recentMatchesCache.get(userId);
  if (cached) {
    return limit >= cached.length ? cached : cached.slice(0, limit);
  }
  const fetchLim = Math.max(15, limit);
  const rows = store.stmt(
    `SELECT id, mode, outcome, elo_before, elo_after, elo_delta, damage_dealt, kos, played_at
       FROM match_history
       WHERE user_id = ?
       ORDER BY played_at DESC
       LIMIT ?`,
  ).all(userId, fetchLim) as {
    id: string;
    mode: string;
    outcome: string;
    elo_before: number;
    elo_after: number;
    elo_delta: number;
    damage_dealt: number;
    kos: number;
    played_at: number;
  }[];

  const mapped: MatchHistoryRecord[] = rows.map((r) => ({
    id: r.id,
    mode: r.mode === '4v4' ? '4v4' : '1v1',
    outcome:
      r.outcome === 'win'
        ? 'win'
        : r.outcome === 'draw'
          ? 'draw'
          : 'loss',
    eloBefore: r.elo_before,
    eloAfter: r.elo_after,
    eloDelta: r.elo_delta,
    damageDealt: r.damage_dealt,
    kos: r.kos,
    playedAt: r.played_at,
  }));
  if (fetchLim === 15) {
    store.setCachedRecentMatches(userId, mapped);
  }
  return limit >= mapped.length ? mapped : mapped.slice(0, limit);
}
