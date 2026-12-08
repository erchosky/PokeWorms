import type { SavedLocalMatch } from './MatchPersistence';

/** What the shooter did, replayed on top of the captured state. */
export type ShotReplayAction =
  | { kind: 'charged'; power: number }
  | { kind: 'instant' }
  | { kind: 'thunder'; x: number; y: number };

/**
 * "Best shot of the match" replay: the full engine state captured right before the trigger was
 * pulled, plus the shot itself. Re-simulating it shows the real flight over the real terrain.
 * Kept in memory only (a capture is ~100 KB, never written to localStorage).
 */
export interface ShotReplayRecord {
  save: SavedLocalMatch;
  wormId: string;
  turn: number;
  action: ShotReplayAction;
}
