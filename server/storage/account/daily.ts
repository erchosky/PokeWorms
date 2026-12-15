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
  store
    .stmt(
      `INSERT INTO daily_scores (date_key, user_id, score, won, turns, mutator_id, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(date_key, user_id) DO UPDATE SET
         won = MAX(daily_scores.won, excluded.won),
         turns = CASE WHEN excluded.score > daily_scores.score THEN excluded.turns ELSE daily_scores.turns END,
         mutator_id = COALESCE(daily_scores.mutator_id, excluded.mutator_id),
         updated_at = CASE WHEN excluded.score > daily_scores.score THEN excluded.updated_at ELSE daily_scores.updated_at END,
         score = MAX(daily_scores.score, excluded.score)`,
    )
    .run(entry.dateKey, userId, score, entry.won ? 1 : 0, turns, mutator, nowMs);
  // Old days are never read again
  store.stmt('DELETE FROM daily_scores WHERE date_key < ?').run(utcDateKey(nowMs - DAILY_KEEP_DAYS * 86_400_000));
  const row = store.stmt('SELECT score FROM daily_scores WHERE date_key = ? AND user_id = ?').get(entry.dateKey, userId) as
    | { score: number }
    | undefined;
  return { ok: true, best: row?.score ?? score };
}

export function getDailyLeaderboard(
  store: AccountStore,
  dateKey: string,
  limit: number = 20,
  userId?: string,
): DailyLeaderboard {
  const rows = store
    .stmt(
      `SELECT d.user_id, d.score, d.won, d.turns, a.display_name, a.skin_id
         FROM daily_scores d JOIN accounts a ON a.id = d.user_id
        WHERE d.date_key = ?
        ORDER BY d.score DESC, d.turns ASC, d.updated_at ASC
        LIMIT ?`,
    )
    .all(dateKey, Math.max(1, Math.min(100, limit))) as Array<{
    user_id: string;
    score: number;
    won: number;
    turns: number;
    display_name: string;
    skin_id: string;
  }>;
  const entries: DailyLeaderboardEntry[] = rows.map((r, i) => ({
    rank: i + 1,
    displayName: r.display_name,
    skinId: r.skin_id,
    score: r.score,
    won: Boolean(r.won),
    turns: r.turns,
    ...(userId && r.user_id === userId ? { isMe: true } : {}),
  }));
  const total = (store.stmt('SELECT COUNT(*) AS n FROM daily_scores WHERE date_key = ?').get(dateKey) as { n: number }).n;
  let me: DailyLeaderboardEntry | null = entries.find((e) => e.isMe) ?? null;
  if (!me && userId) {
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
  return { dateKey, total, entries, me };
}
