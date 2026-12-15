import type { AccountStore } from '../AccountStore';

/**
 * Daily Challenge leaderboard: one row per account and UTC day, keeping the best score.
 * The score is computed on the client (the Daily is an offline match), so it is bounded here and
 * only today's and yesterday's challenge accept scores (yesterday covers a match that finished
 * just after midnight UTC).
 */

export const DAILY_SCORE_MIN = 50;
export const DAILY_SCORE_MAX = 20_000;
const DAILY_KEEP_DAYS = 35;

export interface DailyLeaderboardEntry {
  rank: number;
  displayName: string;
  skinId: string;
  score: number;
  won: boolean;
  turns: number;
  isMe?: boolean;
}

export interface DailyLeaderboard {
  dateKey: string;
  total: number;
  entries: DailyLeaderboardEntry[];
  me: DailyLeaderboardEntry | null;
}

export function utcDateKey(nowMs: number = Date.now()): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

export function isAcceptedDailyKey(dateKey: string, nowMs: number = Date.now()): boolean {
  return dateKey === utcDateKey(nowMs) || dateKey === utcDateKey(nowMs - 86_400_000);
}

export function pruneOldDailyScores(store: AccountStore, nowMs: number = Date.now()): number {
  const res = store
    .stmt('DELETE FROM daily_scores WHERE date_key < ?')
    .run(utcDateKey(nowMs - DAILY_KEEP_DAYS * 86_400_000));
  return Number(res.changes ?? 0);
}

export function submitDailyScore(
  store: AccountStore,
  userId: string,
  entry: { dateKey: string; score: number; won: boolean; turns: number; mutatorId?: string },
  nowMs: number = Date.now(),
): { ok: boolean; best: number } {
  const score = Math.round(entry.score);
  if (!isAcceptedDailyKey(entry.dateKey, nowMs) || !Number.isFinite(score) || score < DAILY_SCORE_MIN || score > DAILY_SCORE_MAX) {
    return { ok: false, best: 0 };
  }
  const turns = Math.max(1, Math.min(200, Math.round(entry.turns) || 1));
  const mutator = typeof entry.mutatorId === 'string' ? entry.mutatorId.slice(0, 32) : null;
  // Single atomic upsert with RETURNING score (avoids extra SELECT + per-write table prune)
  const row = store
    .stmt(
      `INSERT INTO daily_scores (date_key, user_id, score, won, turns, mutator_id, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(date_key, user_id) DO UPDATE SET
         won = MAX(daily_scores.won, excluded.won),
         turns = CASE WHEN excluded.score > daily_scores.score THEN excluded.turns ELSE daily_scores.turns END,
         mutator_id = COALESCE(daily_scores.mutator_id, excluded.mutator_id),
         updated_at = CASE WHEN excluded.score > daily_scores.score THEN excluded.updated_at ELSE daily_scores.updated_at END,
         score = MAX(daily_scores.score, excluded.score)
       RETURNING score`,
    )
    .get(entry.dateKey, userId, score, entry.won ? 1 : 0, turns, mutator, nowMs) as
    | { score: number }
    | undefined;
  store.dailyLeaderboardVersion++;
  return { ok: true, best: row?.score ?? score };
}

interface DailyDayCache {
  version: number;
  total: number;
  rows: Array<{ userId: string; entry: DailyLeaderboardEntry }>;
}

const dailyCacheByStore = new WeakMap<AccountStore, Map<string, DailyDayCache>>();

function getDailyDayCache(store: AccountStore, dateKey: string): DailyDayCache {
  let byDay = dailyCacheByStore.get(store);
  if (!byDay) {
    byDay = new Map();
    dailyCacheByStore.set(store, byDay);
  }
  const cached = byDay.get(dateKey);
  if (cached && cached.version === store.dailyLeaderboardVersion) {
    return cached;
  }
  const rows = store
    .stmt(
      `SELECT d.user_id, d.score, d.won, d.turns, a.display_name, a.skin_id
         FROM daily_scores d JOIN accounts a ON a.id = d.user_id
        WHERE d.date_key = ?
        ORDER BY d.score DESC, d.turns ASC, d.updated_at ASC
        LIMIT 100`,
    )
    .all(dateKey) as Array<{
    user_id: string;
    score: number;
    won: number;
    turns: number;
    display_name: string;
    skin_id: string;
  }>;
  const total = (store.stmt('SELECT COUNT(*) AS n FROM daily_scores WHERE date_key = ?').get(dateKey) as { n: number }).n;
  const next: DailyDayCache = {
    version: store.dailyLeaderboardVersion,
    total,
    rows: rows.map((r, i) => ({
      userId: r.user_id,
      entry: {
        rank: i + 1,
        displayName: r.display_name,
        skinId: r.skin_id,
        score: r.score,
        won: Boolean(r.won),
        turns: r.turns,
      },
    })),
  };
  if (byDay.size >= 16) {
    const oldest = byDay.keys().next().value;
    if (oldest !== undefined) byDay.delete(oldest);
  }
  byDay.set(dateKey, next);
  return next;
}

export function getDailyLeaderboard(
  store: AccountStore,
  dateKey: string,
  limit: number = 20,
  userId?: string,
): DailyLeaderboard {
  const lim = Math.max(1, Math.min(100, limit));
  const day = getDailyDayCache(store, dateKey);
  const topSlice = day.rows.slice(0, lim);
  let me: DailyLeaderboardEntry | null = null;
  const entries: DailyLeaderboardEntry[] = topSlice.map((r) => {
    if (userId && r.userId === userId) {
      me = { ...r.entry, isMe: true };
      return me;
    }
    return r.entry;
  });
  if (!me && userId && day.total > lim) {
    // Check if player is within top 100 cached rows first (zero SQLite!)
    const inTop100 = day.rows.find((r) => r.userId === userId);
    if (inTop100) {
      me = { ...inTop100.entry, isMe: true };
    } else {
      const mine = store
        .stmt(
          `SELECT d.score, d.won, d.turns, d.updated_at, a.display_name, a.skin_id
             FROM daily_scores d JOIN accounts a ON a.id = d.user_id
            WHERE d.date_key = ? AND d.user_id = ?`,
        )
        .get(dateKey, userId) as
        | { score: number; won: number; turns: number; updated_at: number; display_name: string; skin_id: string }
        | undefined;
      if (mine) {
        const better = store
          .stmt(
            `SELECT COUNT(*) AS n FROM daily_scores
              WHERE date_key = ? AND (score > ? OR (score = ? AND (turns < ? OR (turns = ? AND updated_at < ?))))`,
          )
          .get(dateKey, mine.score, mine.score, mine.turns, mine.turns, mine.updated_at) as { n: number };
        me = {
          rank: better.n + 1,
          displayName: mine.display_name,
          skinId: mine.skin_id,
          score: mine.score,
          won: Boolean(mine.won),
          turns: mine.turns,
          isMe: true,
        };
      }
    }
  }
  return { dateKey, total: day.total, entries, me };
}
