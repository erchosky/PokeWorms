import { soundEngine } from './SoundEngine';

const MELODY_HZ = [
  523.25, 0, 659.25, 587.33, 523.25, 0, 392.0, 440.0,
  493.88, 0, 587.33, 659.25, 523.25, 0, 0, 0,
  659.25, 0, 783.99, 659.25, 587.33, 523.25, 440.0, 0,
  493.88, 587.33, 659.25, 587.33, 523.25, 0, 392.0, 0,
];

const BASS_HZ = [
  130.81, 0, 196.0, 0, 146.83, 0, 196.0, 0,
  164.81, 0, 196.0, 0, 130.81, 0, 196.0, 0,
];

const STEP_DURATION_SEC = 0.19;

/**
 * Lightweight arcade chiptune sequencer using Web Audio lookahead scheduling,
 * routed through SoundEngine's master compressor, and cleanly paused during Pause.
 */
export class MusicSequencer {
  private timerId: number | null = null;
  private step: number = 0;
  private nextNoteTime: number = 0;
  private volume: number = 0.28;
  private enabled: boolean = false;
  private paused: boolean = false;

  setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (enabled && !this.paused) {
      this.start();
    } else {
      this.stop();
    }
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    if (paused) {
      this.stop();
    } else if (this.enabled) {
      this.start();
    }
  }

  start(): void {
    if (!this.enabled || this.paused || this.timerId !== null || typeof window === 'undefined') {
      return;
    }
    const ctx = soundEngine.unlock();
    if (!ctx) return;
    this.nextNoteTime = ctx.currentTime + 0.05;
    // Use setInterval lookahead (50ms tick, 240ms horizon) so notes never drop on slow frames
    this.scheduleAhead();
    this.timerId = window.setInterval(() => {
      this.scheduleAhead();
    }, 50);
  }

  stop(): void {
    if (this.timerId !== null && typeof window !== 'undefined') {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
  }

  private scheduleAhead(): void {
    if (!this.enabled || this.paused || this.volume <= 0.01) return;
    const ctx = soundEngine.getContext();
    const out = soundEngine.getCompressorNode() ?? ctx?.destination;
    if (!ctx || !out || ctx.state !== 'running') return;

    if (this.nextNoteTime < ctx.currentTime - 0.5) {
      this.nextNoteTime = ctx.currentTime + 0.04;
    }

    while (this.nextNoteTime < ctx.currentTime + 0.24) {
      this.scheduleNote(ctx, out, this.nextNoteTime);
      this.nextNoteTime += STEP_DURATION_SEC;
    }
  }

  private scheduleNote(ctx: AudioContext, out: AudioNode, atTime: number): void {
    const mNote = MELODY_HZ[this.step % MELODY_HZ.length];
    const bNote = BASS_HZ[this.step % BASS_HZ.length];
    this.step++;

    if (mNote > 0) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(mNote, atTime);
      gain.gain.setValueAtTime(this.volume * 0.14, atTime);
      gain.gain.exponentialRampToValueAtTime(0.001, atTime + 0.16);
      osc.connect(gain);
      gain.connect(out);
      osc.start(atTime);
      osc.stop(atTime + 0.17);
    }

    if (bNote > 0) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(bNote, atTime);
      gain.gain.setValueAtTime(this.volume * 0.18, atTime);
      gain.gain.exponentialRampToValueAtTime(0.001, atTime + 0.17);
      osc.connect(gain);
      gain.connect(out);
      osc.start(atTime);
      osc.stop(atTime + 0.18);
    }
  }
}

export const musicSequencer = new MusicSequencer();
