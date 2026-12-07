import { MatchConfig } from './types';

export interface SavedLocalMatch {
  version: number;
  savedAt: number;
  config: MatchConfig;
  turnCount: number;
  roundCount: number;
  activeTeamIndex: number;
  wind: number;
  waterLevel: number;
  /** Compact engine snapshot produced by engine.exportStateSnapshot() */
  snapshot: unknown;
}

const SAVED_MATCH_KEY = 'pokeworms_saved_local_match_v1';

export function saveLocalMatch(record: SavedLocalMatch): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const json = JSON.stringify(record);
    // Avoid bloating localStorage if snapshot is unusually large (> 1.5 MB)
    if (json.length > 1_500_000) return;
    localStorage.setItem(SAVED_MATCH_KEY, json);
  } catch {
    // Ignore storage quota errors
  }
}

export function loadLocalMatch(): SavedLocalMatch | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(SAVED_MATCH_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedLocalMatch;
    if (!parsed || parsed.version !== 1 || !parsed.config || !parsed.snapshot) {
      return null;
    }
    // Discard stale saves older than 7 days
    if (Date.now() - (parsed.savedAt ?? 0) > 7 * 86_400_000) {
      clearLocalMatch();
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function clearLocalMatch(): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.removeItem(SAVED_MATCH_KEY);
  } catch {
    // Ignore storage errors
  }
}
