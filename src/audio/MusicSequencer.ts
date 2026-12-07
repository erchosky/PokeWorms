import { getPublicAssetUrl } from '../renderer/AssetLoader';
import { soundEngine } from './SoundEngine';

export type MusicTrackId = 'main_menu' | 'battle_default' | 'sudden_death' | 'loading';

const TRACK_PATHS: Record<MusicTrackId, string> = {
  main_menu: 'audio/music/main_menu.mp3',
  battle_default: 'audio/music/battle_default.mp3',
  sudden_death: 'audio/music/sudden_death.mp3',
  loading: 'audio/music/loading.mp3',
};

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
 * Dual-layer music player:
 * - Plays real mastered MP3 soundtrack tracks (`main_menu`, `battle_default`, `sudden_death`, `loading`)
 *   with smooth looping and instant track switching.
 * - Falls back gracefully to a lightweight Web Audio chiptune loop if HTMLAudio playback fails.
 */
export class MusicSequencer {
  private timerId: number | null = null;
  private step: number = 0;
  private nextNoteTime: number = 0;
  private volume: number = 0.28;
  private enabled: boolean = true;
  private paused: boolean = false;
  private currentTrack: MusicTrackId = 'main_menu';
  private audioEl: HTMLAudioElement | null = null;
  private audioTrackLoaded: MusicTrackId | null = null;
  private usingFallbackSynth: boolean = false;
  private pendingAutoplayRetry: boolean = false;

  setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.audioEl) {
      this.audioEl.volume = this.effectiveAudioVolume();
    }
  }

  private effectiveAudioVolume(): number {
    // Keep background soundtrack comfortable below SFX
    return Math.max(0, Math.min(1, this.volume * 0.65));
  }

  getTrack(): MusicTrackId {
    return this.currentTrack;
  }

  setTrack(track: MusicTrackId): void {
    if (this.currentTrack === track && this.audioTrackLoaded === track) {
      if (this.enabled && !this.paused) {
        this.start();
      }
      return;
    }
    this.currentTrack = track;
    if (this.enabled && !this.paused) {
      this.startAudioTrack(track);
    }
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
    if (!this.enabled || this.paused || typeof window === 'undefined') {
      return;
    }
    if (typeof Audio !== 'undefined' && !this.usingFallbackSynth) {
      this.startAudioTrack(this.currentTrack);
      return;
    }
    this.startFallbackSynth();
  }

  private startAudioTrack(track: MusicTrackId): void {
    if (typeof window === 'undefined' || typeof Audio === 'undefined') {
      this.startFallbackSynth();
      return;
    }
    this.stopFallbackSynth();
    const url = getPublicAssetUrl(TRACK_PATHS[track]);

    if (!this.audioEl) {
      const el = new Audio();
      el.loop = true;
      el.preload = 'auto';
      el.onerror = () => {
        this.usingFallbackSynth = true;
        if (this.enabled && !this.paused) {
          this.startFallbackSynth();
        }
      };
      this.audioEl = el;
    }

    if (this.audioTrackLoaded !== track) {
      this.audioEl.pause();
      this.audioEl.src = url;
      this.audioTrackLoaded = track;
      try {
        this.audioEl.currentTime = 0;
      } catch {
        // Ignore seek errors before metadata loads
      }
    }

    this.audioEl.volume = this.effectiveAudioVolume();
    const playPromise = this.audioEl.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        // Autoplay blocked before first gesture: retry automatically on next unlock/pointerdown
        this.pendingAutoplayRetry = true;
      });
    }
  }

  /** Called on first user gesture so default-on music starts immediately after browser autoplay gate. */
  notifyUserGesture(): void {
    if (!this.enabled || this.paused) return;
    if (this.pendingAutoplayRetry || (this.audioEl && this.audioEl.paused && !this.usingFallbackSynth)) {
      this.pendingAutoplayRetry = false;
      this.start();
    }
  }

  stop(): void {
    this.pendingAutoplayRetry = false;
    if (this.audioEl) {
      this.audioEl.pause();
    }
    this.stopFallbackSynth();
  }

  private startFallbackSynth(): void {
    if (!this.enabled || this.paused || this.timerId !== null || typeof window === 'undefined') {
      return;
    }
    const ctx = soundEngine.unlock();
    if (!ctx) return;
    this.nextNoteTime = ctx.currentTime + 0.05;
    this.scheduleAhead();
    this.timerId = window.setInterval(() => {
      this.scheduleAhead();
    }, 50);
  }

  private stopFallbackSynth(): void {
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
