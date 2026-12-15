import { WeaponId } from '../data/weapons';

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

/** Input log kept with the local match save (capped, so a long match stops recording). */
export class ReplayRecorder {
  private frames: ReplayInputFrame[] = [];
  private tickCount: number = 0;

  start(): void {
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
}
