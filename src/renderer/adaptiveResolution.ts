/**
 * Frame-rate driven resolution, measured in half-second windows.
 *
 * A lower resolution is only kept when it buys frames. Every step down is a trial: if the next
 * seconds are not clearly smoother, the previous resolution comes back and no new trial starts
 * for a while. That covers what fill-rate cannot fix (a busy CPU, a 30 Hz battery-saver cap) and
 * lets the threshold catch the 40-48 FPS stutter that the old fixed rule ignored. A steady
 * 30 FPS no longer pins a GPU-bound phone or tablet at full resolution either: the trial tells
 * a refresh cap (no gain) from a slow GPU (60 FPS again).
 *
 * The budget is a backing-store pixel count, not a DPR: fill cost follows pixels, so a smaller
 * window gets its full resolution back at once.
 */
export interface FrameWindow {
  /** Frames per second over the window. */
  fps: number;
  /** Backing-store pixels drawn during the window. */
  pixels: number;
  /** Already at the preset's lowest allowed resolution. */
  atFloor: boolean;
  now: number;
}

/** Below this the game visibly stutters on a 60 Hz screen. */
export const STRUGGLING_FPS = 48;
/** Close enough to a 60 Hz refresh to call the frame rate smooth. */
export const SMOOTH_FPS = 57;
/** x0.75 per axis: 56 % of the pixels. */
const STEP = 0.5625;
const STREAK = 4;
const TRIAL_MS = 3000;
/** The first window after a resolution change pays for the resize itself. */
const TRIAL_GRACE = 1;
const MIN_GAIN = 1.12;
const RETRY_AFTER_NO_GAIN_MS = 90_000;

interface Trial {
  budgetBefore: number;
  fpsBefore: number;
  until: number;
  skip: number;
  frames: number[];
}

export class AdaptiveResolution {
  budget = Number.POSITIVE_INFINITY;
  private lowStreak = 0;
  private highStreak = 0;
  private lowFps: number[] = [];
  private kept = 0;
  private upscaleAt = 0;
  private settleUntil = 0;
  private trial: Trial | null = null;
  private noGainUntil = 0;
  private failedTrials = 0;

  /** A new preset or a new match: full resolution, settle first. */
  reset(now: number, settleMs = 2500) {
    this.budget = Number.POSITIVE_INFINITY;
    this.kept = this.upscaleAt = this.noGainUntil = this.failedTrials = 0;
    this.trial = null;
    this.settle(now, settleMs);
  }

  /** Resizes, intros and loading spikes say nothing about the device. Returns true if the budget changed. */
  settle(now: number, ms: number): boolean {
    this.settleUntil = Math.max(this.settleUntil, now + ms);
    this.lowStreak = this.highStreak = 0;
    this.lowFps.length = 0;
    if (!this.trial) return false;
    // A trial interrupted by a resize proves nothing: keep the picture it started from.
    this.budget = this.trial.budgetBefore;
    this.trial = null;
    return true;
  }

  /** Feed one window. Returns true when the pixel budget changed. */
  update({ fps, pixels, atFloor, now }: FrameWindow): boolean {
    if (now < this.settleUntil) {
      this.lowStreak = this.highStreak = 0;
      this.lowFps.length = 0;
      return false;
    }
    const trial = this.trial;
    if (trial) {
      if (trial.skip > 0) trial.skip--;
      else trial.frames.push(fps);
      if (now < trial.until || !trial.frames.length) return false;
      const after = trial.frames.reduce((a, b) => a + b, 0) / trial.frames.length;
      this.trial = null;
      if (after >= trial.fpsBefore * MIN_GAIN || after >= SMOOTH_FPS) {
        this.kept++;
        this.failedTrials = 0;
        this.upscaleAt = now + Math.min(180_000, 30_000 * 2 ** Math.min(3, this.kept - 1));
        return false;
      }
      this.budget = trial.budgetBefore;
      this.failedTrials++;
      this.noGainUntil = now + Math.min(600_000, RETRY_AFTER_NO_GAIN_MS * 2 ** (this.failedTrials - 1));
      return true;
    }
    if (fps < STRUGGLING_FPS && !atFloor && now >= this.noGainUntil) {
      this.highStreak = 0;
      this.lowFps.push(fps);
      if (++this.lowStreak < STREAK) return false;
      const fpsBefore = this.lowFps.reduce((a, b) => a + b, 0) / this.lowFps.length;
      this.lowStreak = 0;
      this.lowFps.length = 0;
      this.trial = { budgetBefore: this.budget, fpsBefore, until: now + TRIAL_MS, skip: TRIAL_GRACE, frames: [] };
      this.budget = Math.round(pixels * STEP);
      return true;
    }
    this.lowStreak = 0;
    this.lowFps.length = 0;
    if (fps >= SMOOTH_FPS && Number.isFinite(this.budget) && this.kept < 3 && now >= this.upscaleAt) {
      if (++this.highStreak >= 12) {
        this.highStreak = 0;
        this.budget = Number.POSITIVE_INFINITY;
        return true;
      }
      return false;
    }
    this.highStreak = 0;
    return false;
  }
}
