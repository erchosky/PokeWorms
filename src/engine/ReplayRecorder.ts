import { WeaponId } from '../data/weapons';
import { BestShotRecord, MatchConfig } from './types';

export interface ReplayInputFrame {
  tick: number;
  type: 'fire' | 'click' | 'weapon' | 'move';
  wormId: string;
  weaponId?: WeaponId;
  aimAngle?: number;
  facing?: 1 | -1;
  power?: number;
  x?: number;
  y?: number;
}

export interface MatchReplayData {
  version: 1;
  createdAt: number;
  seed: number;
  config: MatchConfig;
  frames: ReplayInputFrame[];
  bestShot: BestShotRecord | null;
  finalKillShot: BestShotRecord | null;
}

const LAST_REPLAY_KEY = 'pokeworms_last_replay_v1';

export class ReplayRecorder {
  private seed: number = 0;
  private config: MatchConfig | null = null;
  private frames: ReplayInputFrame[] = [];
  private tickCount: number = 0;

  start(config: MatchConfig): void {
    this.seed = config.seed;
    this.config = config;
    this.frames = [];
    this.tickCount = 0;
  }

  stepTick(): void {
    this.tickCount++;
  }

  record(frame: Omit<ReplayInputFrame, 'tick'>): void {
    if (this.frames.length >= 2500) return;
    this.frames.push({ ...frame, tick: this.tickCount });
  }

  exportState(): { tickCount: number; frames: ReplayInputFrame[] } {
    return {
      tickCount: this.tickCount,
      frames: this.frames.map((f) => ({ ...f })),
    };
  }

  restoreState(saved: { tickCount: number; frames: ReplayInputFrame[] } | undefined): void {
    if (!saved) return;
    this.tickCount = Math.max(0, Math.floor(Number(saved.tickCount) || 0));
    this.frames = Array.isArray(saved.frames)
      ? saved.frames.slice(0, 2500).map((f) => ({ ...f }))
      : [];
  }

  exportReplay(
    bestShot: BestShotRecord | null,
    finalKillShot: BestShotRecord | null,
  ): MatchReplayData | null {
    if (!this.config) return null;
    return {
      version: 1,
      createdAt: Date.now(),
      seed: this.seed,
      config: this.config,
      frames: this.frames.slice(),
      bestShot,
      finalKillShot,
    };
  }

  persistLastReplay(
    bestShot: BestShotRecord | null,
    finalKillShot: BestShotRecord | null,
  ): void {
    const data = this.exportReplay(bestShot, finalKillShot);
    if (!data) return;
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(LAST_REPLAY_KEY, JSON.stringify(data));
      }
    } catch {
      // Ignore quota errors
    }
  }
}

export function loadLastReplay(): MatchReplayData | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(LAST_REPLAY_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as MatchReplayData;
    return parsed && parsed.version === 1 ? parsed : null;
  } catch {
    return null;
  }
}
