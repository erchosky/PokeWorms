import { RANK_TIERS, getRankTierForElo } from '../../../src/net/protocol';
import type { AccountStore } from '../AccountStore';

/**
 * Per-account cloud save (trainer profile + story progress, as the client serialises them) and
 * the rank each account finished every ranked season with.
 *
 * The save is opaque to the server: the client validates and merges it on load. The server only
 * bounds its size, keeps a revision counter and refuses writes based on a stale revision, so two
 * devices never silently overwrite each other (the loser re-reads, merges and writes again).
 */

/** Hard cap for one save (JSON text). A full campaign plus a long career is ~30 KB. */
export const MAX_PROGRESS_BYTES = 200_000;

export interface StoredProgress {
  data: unknown;
  revision: number;
  updatedAt: number;
}

export interface StoredProgressRaw {
  dataJson: string;
  revision: number;
  updatedAt: number;
}

export function getProgressRaw(store: AccountStore, userId: string): StoredProgressRaw | null {
  const row = store
    .stmt('SELECT data, revision, updated_at FROM account_progress WHERE user_id = ?')
    .get(userId) as { data: string; revision: number; updated_at: number } | undefined;
  if (!row) return null;
  return { dataJson: row.data, revision: row.revision, updatedAt: row.updated_at };
}

export function getProgress(store: AccountStore, userId: string): StoredProgress | null {
  const row = getProgressRaw(store, userId);
  if (!row) return null;
  try {
    return { data: JSON.parse(row.dataJson), revision: row.revision, updatedAt: row.updatedAt };
  } catch {
    return null;
  }
}

export type SaveProgressResult =
  | { ok: true; revision: number; updatedAt: number }
  | { ok: false; reason: 'conflict'; current: StoredProgress }
  | { ok: false; reason: 'too_large' | 'invalid' };

/**
 * Writes the save if `baseRevision` is the one stored (0 = "I have never synced"). On a mismatch
 * the current save is returned so the client can merge and retry.
 */
export function saveProgress(
  store: AccountStore,
  userId: string,
  data: unknown,
  baseRevision: number,
  now: number = Date.now(),
): SaveProgressResult {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return { ok: false, reason: 'invalid' };
  const json = JSON.stringify(data);
  if (json.length > MAX_PROGRESS_BYTES) return { ok: false, reason: 'too_large' };
  return store.transaction(() => {
    // Happy path reads ONLY the integer revision (avoids reading & JSON.parsing up to 200 KB!)
    const revRow = store
      .stmt('SELECT revision FROM account_progress WHERE user_id = ?')
      .get(userId) as { revision: number } | undefined;
    const currentRevision = revRow?.revision ?? 0;
    if (baseRevision !== currentRevision) {
      const current = getProgress(store, userId);
      return current
        ? { ok: false as const, reason: 'conflict' as const, current }
        : { ok: false as const, reason: 'conflict' as const, current: { data: {}, revision: 0, updatedAt: 0 } };
    }
    const revision = currentRevision + 1;
    store
      .stmt(
        `INSERT INTO account_progress (user_id, data, revision, updated_at) VALUES (?, ?, ?, ?)
         ON CONFLICT(user_id) DO UPDATE SET data = excluded.data, revision = excluded.revision, updated_at = excluded.updated_at`,
      )
      .run(userId, json, revision, now);
    return { ok: true as const, revision, updatedAt: now };
  });
}

export interface SeasonResult {
  seasonId: string;
  mode: '1v1' | '4v4';
  elo: number;
  tierId: string;
}

/**
 * Stores the final rank of every account that played ranked in the season that is ending. Only
 * tiers above the starting one are kept: a badge means you climbed, not that you showed up.
 */
export function recordSeasonResults(store: AccountStore, seasonId: string, now: number = Date.now()): number {
  const rows = store
    .stmt(
      `SELECT id, elo_1v1, wins_1v1 + losses_1v1 + draws_1v1 AS games_1v1,
              elo_4v4, wins_4v4 + losses_4v4 + draws_4v4 AS games_4v4
       FROM accounts`,
    )
    .all() as Array<{ id: string; elo_1v1: number; games_1v1: number; elo_4v4: number; games_4v4: number }>;
  const ins = store.stmt(
    `INSERT OR REPLACE INTO season_results (user_id, season_id, mode, elo, tier_id, recorded_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  );
  const base = RANK_TIERS[0].id;
  let n = 0;
  for (const r of rows) {
    for (const [mode, elo, games] of [
      ['1v1', r.elo_1v1, r.games_1v1],
      ['4v4', r.elo_4v4, r.games_4v4],
    ] as const) {
      if (games <= 0) continue;
      const tier = getRankTierForElo(elo);
      if (tier.id === base) continue;
      ins.run(r.id, seasonId, mode, elo, tier.id, now);
      n++;
    }
  }
  return n;
}

export function getSeasonResults(store: AccountStore, userId: string): SeasonResult[] {
  const rows = store
    .stmt(
      'SELECT season_id, mode, elo, tier_id FROM season_results WHERE user_id = ? ORDER BY recorded_at DESC, mode ASC LIMIT 40',
    )
    .all(userId) as Array<{ season_id: string; mode: string; elo: number; tier_id: string }>;
  return rows.map((r) => ({
    seasonId: r.season_id,
    mode: r.mode === '4v4' ? '4v4' : '1v1',
    elo: r.elo,
    tierId: r.tier_id,
  }));
}
