import { ReplayInputFrame } from './ReplayRecorder';
import { CombatLogEntry, LastShotRecord, MatchConfig, SuddenDeathVariant, TimeOfDay } from './types';
import { EngineNetworkSnapshot } from '../net/protocol';
import { SerializedMatchStats } from './MatchStats';
import { SerializedAIState } from './AIController';

export const SAVE_SCHEMA_VERSION = 2;
export const SAVE_APP_VERSION = '2.1';

export interface SavedLocalMatch {
  version: number;
  appVersion: string;
  savedAt: number;
  config: MatchConfig;
  turnCount: number;
  roundCount: number;
  activeTeamIndex: number;
  wind: number;
  waterLevel: number;
  suddenDeathActive?: boolean;
  suddenDeathVariant?: SuddenDeathVariant;
  timeOfDay?: TimeOfDay;
  combatLog?: CombatLogEntry[];
  suddenDeathAnnounced?: boolean;
  lastSuddenDeathRound?: number;
  lastCrateRound?: number;
  lastBiomeEventRound?: number;
  entityIdCounter?: number;
  surfaceZoneNextId?: number;
  rngState?: number;
  stats?: SerializedMatchStats;
  aiState?: SerializedAIState;
  wormLastShots?: Record<string, LastShotRecord>;
  replayState?: { tickCount: number; frames: ReplayInputFrame[] };
  /** Lossless RLE-encoded terrain bitmask so craters and girders survive reload 100% identically */
  terrainRle: number[];
  snapshot: EngineNetworkSnapshot;
}

const SAVED_MATCH_KEY = 'pokeworms_saved_local_match_v1';

export function saveLocalMatch(record: SavedLocalMatch): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    const json = JSON.stringify(record);
    // Avoid bloating localStorage if snapshot is unusually large (> 1.5 MB)
    if (json.length > 1_500_000) return false;
    localStorage.setItem(SAVED_MATCH_KEY, json);
    return true;
  } catch {
    return false;
  }
}

export function loadLocalMatch(): SavedLocalMatch | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(SAVED_MATCH_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedLocalMatch;
    if (
      !parsed ||
      parsed.version !== SAVE_SCHEMA_VERSION ||
      parsed.appVersion !== SAVE_APP_VERSION ||
      !Array.isArray(parsed.terrainRle) ||
      parsed.terrainRle.length === 0 ||
      !parsed.config ||
      !parsed.snapshot
    ) {
      clearLocalMatch();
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
