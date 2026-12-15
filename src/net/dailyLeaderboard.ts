import { useOnlineStore } from '../store/useOnlineStore';
import { getOnlineClient } from './onlineRuntime';

/** Mirrors server/storage/account/daily.ts. */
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

type Listener = (board: DailyLeaderboard) => void;
const listeners = new Set<Listener>();
let cached: DailyLeaderboard | null = null;

export function getCachedDailyLeaderboard(dateKey: string): DailyLeaderboard | null {
  return cached && cached.dateKey === dateKey ? cached : null;
}

export function onDailyLeaderboard(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function publish(board: DailyLeaderboard) {
  cached = board;
  listeners.forEach((l) => l(board));
}

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const client = await getOnlineClient();
  const { apiJson } = await import('./client/httpApi');
  return apiJson<T>(client, path, init);
}

/** Today's top 20 (and your rank when signed in). Never throws: null when offline. */
export async function fetchDailyLeaderboard(dateKey: string): Promise<DailyLeaderboard | null> {
  try {
    const board = await api<DailyLeaderboard>(`/api/daily/leaderboard?date=${encodeURIComponent(dateKey)}`);
    if (board && Array.isArray(board.entries)) {
      publish(board);
      return board;
    }
  } catch {
    // offline / server down: the local best still shows
  }
  return null;
}

/** Posts a finished Daily (signed-in accounts only; guests keep their local record). */
export async function submitDailyScore(entry: {
  dateKey: string;
  score: number;
  won: boolean;
  turns: number;
  mutatorId?: string;
}): Promise<void> {
  if (!useOnlineStore.getState().account) return;
  try {
    const res = await api<{ best: number; leaderboard: DailyLeaderboard }>('/api/daily/score', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(entry),
    });
    if (res.leaderboard) publish(res.leaderboard);
  } catch {
    // The local record already has it; the next finished Daily will try again
  }
}
