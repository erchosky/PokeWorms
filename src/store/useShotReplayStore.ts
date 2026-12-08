import { create } from 'zustand';
import { ShotReplayRecord } from '../engine/ShotReplay';

interface ShotReplayStoreState {
  /** Replay of the last finished offline match's best shot (memory only). */
  lastShotReplay: ShotReplayRecord | null;
  setLastShotReplay: (replay: ShotReplayRecord | null) => void;
}

export const useShotReplayStore = create<ShotReplayStoreState>((set) => ({
  lastShotReplay: null,
  setLastShotReplay: (lastShotReplay) => set({ lastShotReplay }),
}));

// Older builds stored a never-used input log here after every match: free that space once.
try {
  globalThis.localStorage?.removeItem('pokeworms_last_replay_v1');
} catch {
  // Storage unavailable (private mode): nothing to clean
}
