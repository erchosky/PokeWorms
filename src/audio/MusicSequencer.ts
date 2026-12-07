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
 * - Caches one HTMLAudioElement per track (`preload="metadata"`) so switching Menu <-> Battle
 *   never re-downloads tracks or resets playback needlessly.
 * - Routes active tracks through Web Audio GainNode when available so iOS/iPhone volume sliders work!
 * - Transient load errors fall back temporarily without permanently disabling real tracks.
 */
export class MusicSequencer {
  private timerId: number | null = null;
  private step: number = 0;
  private nextNoteTime: number = 0;
  private volume: number = 0.28;
  private enabled: boolean = true;
  private paused: boolean = false;
  private currentTrack: MusicTrackId = 'main_menu';
  private trackElements = new Map<MusicTrackId, HTMLAudioElement>();
  private gainNodes = new Map<MusicTrackId, GainNode>();
  private failedTrackCooldown = new Map<MusicTrackId, number>();
  private pendingAutoplayRetry: boolean = false;

  setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
    const eff = this.effectiveAudioVolume();
    for (const [track, el] of this.trackElements.entries()) {
      const gain = this.gainNodes.get(track);
      if (gain) {
        // Avoid quadratic double-attenuation: apply volume exclusively on GainNode when routed!
        el.volume = 1.0;
        gain.gain.value = eff;
      } else {
        el.volume = eff;
      }
    }
  }

  private effectiveAudioVolume(): number {
    return Math.max(0, Math.min(1, this.volume * 0.65));
  }

  getTrack(): MusicTrackId {
    return this.currentTrack;
  }

  setTrack(track: MusicTrackId): void {
    const prevTrack = this.currentTrack;
    this.currentTrack = track;
    if (prevTrack !== track) {
      const prevEl = this.trackElements.get(prevTrack);
      if (prevEl) prevEl.pause();
    }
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
    if (typeof Audio !== 'undefined') {
      this.startAudioTrack(this.currentTrack);
      return;
    }
    this.startFallbackSynth();
  }

  private getOrCreateTrackElement(track: MusicTrackId): HTMLAudioElement {
    let el = this.trackElements.get(track);
    if (!el) {
      el = new Audio();
      el.loop = true;
      el.preload = 'metadata';
      const resolvedUrl = getPublicAssetUrl(TRACK_PATHS[track]);
      // Only request CORS for same-origin URLs so cross-origin CDNs without CORS headers never stay silent
      try {
        const targetOrigin = new URL(resolvedUrl, window.location.href).origin;
        if (targetOrigin === window.location.origin) {
          el.crossOrigin = 'anonymous';
        }
      } catch {
        // Relative URL fallback
      }
      el.src = resolvedUrl;
      el.onerror = () => {
        // Evict broken element so we never keep retrying a dead <audio> node, and fall back to synth cleanly!
        this.trackElements.delete(track);
        this.gainNodes.delete(track);
        this.failedTrackCooldown.set(track, Date.now() + 30_000);
        if (this.enabled && !this.paused && this.currentTrack === track) {
          this.startFallbackSynth();
        }
      };
      this.trackElements.set(track, el);
    }
    // Attach Web Audio GainNode once AudioContext is unlocked so iOS volume slider works reliably
    if (!this.gainNodes.has(track) && el.crossOrigin === 'anonymous') {
      const ctx = soundEngine.getContext();
      if (ctx && typeof ctx.createMediaElementSource === 'function') {
        try {
          const src = ctx.createMediaElementSource(el);
          const gain = ctx.createGain();
          gain.gain.value = this.effectiveAudioVolume();
          el.volume = 1.0;
          src.connect(gain);
          gain.connect(soundEngine.getCompressor() ?? ctx.destination);
          this.gainNodes.set(track, gain);
        } catch {
          // Fallback to element.volume if MediaElementSource already attached or unsupported
        }
      }
    }
    return el;
  }

  private startAudioTrack(track: MusicTrackId): void {
    if (typeof window === 'undefined' || typeof Audio === 'undefined') {
      this.startFallbackSynth();
      return;
    }
    // If this track recently failed to load, keep synth fallback playing instead of going silent!
    const failedUntil = this.failedTrackCooldown.get(track) ?? 0;
    if (Date.now() < failedUntil) {
      this.startFallbackSynth();
      return;
    }
    this.stopFallbackSynth();
    // Pause any other cached track
    for (const [id, otherEl] of this.trackElements.entries()) {
      if (id !== track) otherEl.pause();
    }

    const el = this.getOrCreateTrackElement(track);
    const eff = this.effectiveAudioVolume();
    const gain = this.gainNodes.get(track);
    if (gain) {
      el.volume = 1.0;
      gain.gain.value = eff;
    } else {
      el.volume = eff;
    }

    const playPromise = el.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        this.pendingAutoplayRetry = true;
      });
    }
  }

  notifyUserGesture(): void {
    if (!this.enabled || this.paused) return;
    const failedUntil = this.failedTrackCooldown.get(this.currentTrack) ?? 0;
    if (Date.now() < failedUntil) {
      if (this.timerId === null) this.startFallbackSynth();
      return;
    }
    const activeEl = this.trackElements.get(this.currentTrack);
    if (this.pendingAutoplayRetry || !activeEl || activeEl.paused) {
      this.pendingAutoplayRetry = false;
      this.start();
    }
  }

  stop(): void {
    this.pendingAutoplayRetry = false;
    for (const el of this.trackElements.values()) {
      el.pause();
    }
    this.stopFallbackSynth();
  }

  private startFallbackSynth(): void {
    if (!this.enabled || this.paused || this.timerId !== null) return;
    const ctx = soundEngine.getContext();
    if (!ctx) return;
    this.nextNoteTime = ctx.currentTime + 0.05;
    this.timerId = window.setInterval(() => this.scheduleFallback(), 80);
  }

  private stopFallbackSynth(): void {
    if (this.timerId !== null) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
  }

  private scheduleFallback(): void {
    const ctx = soundEngine.getContext();
    if (!ctx || !this.enabled || this.paused) return;

    while (this.nextNoteTime < ctx.currentTime + 0.16) {
      const mIdx = this.step % MELODY_HZ.length;
      const bIdx = this.step % BASS_HZ.length;
      const mFreq = MELODY_HZ[mIdx];
      const bFreq = BASS_HZ[bIdx];

      if (mFreq > 0) {
        this.playNote(ctx, mFreq, this.nextNoteTime, STEP_DURATION_SEC * 0.8, 'square', this.volume * 0.16);
      }
      if (bFreq > 0) {
        this.playNote(ctx, bFreq, this.nextNoteTime, STEP_DURATION_SEC * 0.9, 'triangle', this.volume * 0.24);
      }

      this.nextNoteTime += STEP_DURATION_SEC;
      this.step = (this.step + 1) % 32;
    }
  }

  private playNote(
    ctx: AudioContext,
    freq: number,
    time: number,
    duration: number,
    type: OscillatorType,
    gainVal: number,
  ): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, time);
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(Math.max(0.0001, gainVal), time + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);
    osc.connect(gain);
    gain.connect(soundEngine.getCompressor() ?? ctx.destination);
    osc.start(time);
    osc.stop(time + duration + 0.01);
  }
}

export const musicSequencer = new MusicSequencer();
