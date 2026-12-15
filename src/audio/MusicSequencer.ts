import type { BiomeId } from '../data/biomes';
import { getPublicAssetUrl } from '../renderer/AssetLoader';
import { soundEngine } from './SoundEngine';

export type MusicTrackId =
  | 'main_menu'
  | 'loading'
  | 'pokedex_theme'
  | 'victory_screen'
  | 'sudden_death'
  | 'battle_default'
  | 'battle_kanto_meadow'
  | 'battle_cinnabar_volcano'
  | 'battle_seafoam_islands'
  | 'battle_lavender_tower'
  | 'battle_viridian_ruins'
  | 'battle_cerulean_caverns';

const TRACK_PATHS: Record<MusicTrackId, string> = {
  main_menu: 'audio/music/main_menu.mp3',
  loading: 'audio/music/loading.mp3',
  pokedex_theme: 'audio/music/pokedex_theme.mp3',
  victory_screen: 'audio/music/victory_screen.mp3',
  sudden_death: 'audio/music/sudden_death.mp3',
  battle_default: 'audio/music/battle_default.mp3',
  battle_kanto_meadow: 'audio/music/battle_kanto_meadow.mp3',
  battle_cinnabar_volcano: 'audio/music/battle_cinnabar_volcano.mp3',
  battle_seafoam_islands: 'audio/music/battle_seafoam_islands.mp3',
  battle_lavender_tower: 'audio/music/battle_lavender_tower.mp3',
  battle_viridian_ruins: 'audio/music/battle_viridian_ruins.mp3',
  battle_cerulean_caverns: 'audio/music/battle_cerulean_caverns.mp3',
};

const BIOME_MUSIC_MAP: Record<BiomeId, MusicTrackId> = {
  kanto_meadow: 'battle_kanto_meadow',
  cinnabar_volcano: 'battle_cinnabar_volcano',
  seafoam_islands: 'battle_seafoam_islands',
  lavender_tower: 'battle_lavender_tower',
  viridian_ruins: 'battle_viridian_ruins',
  cerulean_caverns: 'battle_cerulean_caverns',
};

export function getBattleTrackForBiome(biome?: BiomeId | null): MusicTrackId {
  if (!biome) return 'battle_default';
  return BIOME_MUSIC_MAP[biome] ?? 'battle_default';
}

export const ALL_MUSIC_TRACK_PATHS: readonly string[] = Object.values(TRACK_PATHS);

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
/** Max soundtrack <audio> elements kept alive (current + recently used); older ones are fully released. */
const MAX_CACHED_TRACKS = 3;

/**
 * Dual-layer music player supporting all 12 soundtrack MP3s (menu, 6 biomes, sudden death,
 * Pokédex, victory, loading) with narrator ducking and final-5s urgency tempo boost.
 */
export class MusicSequencer {
  private timerId: number | null = null;
  private step: number = 0;
  private nextNoteTime: number = 0;
  private volume: number = 0.28;
  private duckFactor: number = 1.0;
  private enabled: boolean = true;
  private paused: boolean = false;
  private currentTrack: MusicTrackId = 'main_menu';
  private trackElements = new Map<MusicTrackId, HTMLAudioElement>();
  private gainNodes = new Map<MusicTrackId, GainNode>();
  private failedTrackCooldown = new Map<MusicTrackId, number>();
  private pendingAutoplayRetry: boolean = false;
  private urgentMode: boolean = false;

  setUrgency(urgent: boolean): void {
    if (this.urgentMode === urgent) return;
    this.urgentMode = urgent;
    this.applyPlaybackRate();
  }

  /**
   * Battle tension (the gym leader's last Pokémon): 0 calm, 1 high (final 1v1, a worm under 25 HP,
   * Sudden Death). High tension nudges the tempo up 6 % and adds a low war-drum layer under the
   * soundtrack. The drum is a free-running heartbeat pattern, so it never fights the track's beat.
   */
  setTension(level: 0 | 1): void {
    if (this.tension === level) return;
    this.tension = level;
    this.applyPlaybackRate();
    if (level > 0 && this.enabled && !this.paused) this.startTensionDrums();
    else this.stopTensionDrums();
  }

  getTension(): 0 | 1 {
    return this.tension;
  }

  private currentRate(): number {
    return this.urgentMode ? 1.13 : this.tension > 0 ? 1.06 : 1.0;
  }

  private applyPlaybackRate(): void {
    const rate = this.currentRate();
    for (const el of this.trackElements.values()) {
      try {
        el.playbackRate = rate;
      } catch {
        // ignore unsupported playbackRate
      }
    }
  }

  private tension: 0 | 1 = 0;
  private drumTimer: number | null = null;
  private drumNextTime = 0;
  private drumStep = 0;

  private startTensionDrums(): void {
    if (this.drumTimer !== null || typeof window === 'undefined') return;
    const ctx = soundEngine.getContext();
    if (!ctx) return;
    this.drumNextTime = ctx.currentTime + 0.08;
    this.drumStep = 0;
    this.drumTimer = window.setInterval(() => this.scheduleDrums(), 90);
  }

  private stopTensionDrums(): void {
    if (this.drumTimer !== null) {
      clearInterval(this.drumTimer);
      this.drumTimer = null;
    }
  }

  /** "Boom-boom … boom-boom" low toms, plus a tight snare tick on the off-beat while urgent. */
  private scheduleDrums(): void {
    const ctx = soundEngine.getContext();
    if (!ctx || !this.enabled || this.paused) return;
    const step = this.urgentMode ? 0.2 : 0.24;
    const level = this.volume * this.duckFactor;
    while (this.drumNextTime < ctx.currentTime + 0.2) {
      const pos = this.drumStep % 8;
      if (pos === 0 || pos === 1) this.playTom(ctx, this.drumNextTime, pos === 0 ? 62 : 55, level * (pos === 0 ? 0.55 : 0.4));
      if (this.urgentMode && (pos === 4 || pos === 6)) this.playTick(ctx, this.drumNextTime, level * 0.16);
      this.drumNextTime += step;
      this.drumStep++;
    }
  }

  private playTom(ctx: AudioContext, time: number, freq: number, gainVal: number): void {
    if (gainVal <= 0.001) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq * 1.9, time);
    osc.frequency.exponentialRampToValueAtTime(freq, time + 0.09);
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(gainVal, time + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.32);
    osc.connect(gain);
    gain.connect(soundEngine.getCompressor() ?? ctx.destination);
    osc.start(time);
    osc.stop(time + 0.34);
  }

  private playTick(ctx: AudioContext, time: number, gainVal: number): void {
    if (gainVal <= 0.001) return;
    const len = Math.floor(ctx.sampleRate * 0.05);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 1800;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(gainVal, time);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.05);
    src.connect(hp);
    hp.connect(gain);
    gain.connect(soundEngine.getCompressor() ?? ctx.destination);
    src.start(time);
  }

  /** Temporarily ducks BGM volume while the Spanish announcer speaks. */
  setDuckFactor(factor: number): void {
    this.duckFactor = Math.max(0.25, Math.min(1, factor));
    this.applyVolumeToElements();
  }

  setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
    this.applyVolumeToElements();
  }

  private applyVolumeToElements(): void {
    const eff = this.effectiveAudioVolume();
    for (const [track, el] of this.trackElements.entries()) {
      const gain = this.gainNodes.get(track);
      if (gain) {
        el.volume = 1.0;
        gain.gain.value = eff;
      } else {
        el.volume = eff;
      }
    }
  }

  private effectiveAudioVolume(): number {
    return Math.max(0, Math.min(1, this.volume * 0.65 * this.duckFactor));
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
      // Reset short celebratory tracks when entering Victory screen
      if (track === 'victory_screen') {
        const nextEl = this.trackElements.get(track);
        if (nextEl) {
          try {
            nextEl.currentTime = 0;
          } catch {
            // ignore
          }
        }
      }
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
    if (this.tension > 0) this.startTensionDrums();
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
        this.trackElements.delete(track);
        this.gainNodes.delete(track);
        this.failedTrackCooldown.set(track, Date.now() + 30_000);
        if (this.enabled && !this.paused && this.currentTrack === track) {
          this.startFallbackSynth();
        }
      };
      this.trackElements.set(track, el);
    }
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
          // Fallback to element.volume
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
    const failedUntil = this.failedTrackCooldown.get(track) ?? 0;
    if (Date.now() < failedUntil) {
      this.startFallbackSynth();
      return;
    }
    this.stopFallbackSynth();
    for (const [id, otherEl] of this.trackElements.entries()) {
      if (id !== track) otherEl.pause();
    }

    const el = this.getOrCreateTrackElement(track);
    // LRU: mark this track most-recent, then release the oldest idle tracks beyond the cap
    this.trackElements.delete(track);
    this.trackElements.set(track, el);
    this.releaseStaleTracks(track);
    const eff = this.effectiveAudioVolume();
    const gain = this.gainNodes.get(track);
    if (gain) {
      el.volume = 1.0;
      gain.gain.value = eff;
    } else {
      el.volume = eff;
    }
    try {
      el.playbackRate = this.currentRate();
    } catch {
      // ignore
    }

    // Old engines return undefined from play(); Promise.resolve covers both
    Promise.resolve(el.play()).catch(() => {
      this.pendingAutoplayRetry = true;
    });
  }

  /**
   * Each element holds decoded audio plus a MediaElementSource node that can never be detached,
   * so with 12 tracks they used to pile up forever. Drop the least-recently-used idle ones.
   */
  private releaseStaleTracks(keep: MusicTrackId): void {
    if (this.trackElements.size <= MAX_CACHED_TRACKS) return;
    for (const [id, el] of Array.from(this.trackElements.entries())) {
      if (this.trackElements.size <= MAX_CACHED_TRACKS) break;
      if (id === keep) continue;
      el.pause();
      el.onerror = null;
      el.removeAttribute('src');
      try {
        el.load();
      } catch {
        // ignore
      }
      this.gainNodes.get(id)?.disconnect();
      this.gainNodes.delete(id);
      this.trackElements.delete(id);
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
    this.stopTensionDrums();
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

    const stepDur = this.urgentMode ? STEP_DURATION_SEC * 0.78 : STEP_DURATION_SEC;
    while (this.nextNoteTime < ctx.currentTime + 0.16) {
      const mIdx = this.step % MELODY_HZ.length;
      const bIdx = this.step % BASS_HZ.length;
      const mFreq = MELODY_HZ[mIdx];
      const bFreq = BASS_HZ[bIdx];

      if (mFreq > 0) {
        this.playNote(ctx, mFreq, this.nextNoteTime, stepDur * 0.8, 'square', this.volume * this.duckFactor * (this.urgentMode ? 0.2 : 0.16));
      }
      if (bFreq > 0) {
        this.playNote(ctx, bFreq, this.nextNoteTime, stepDur * 0.9, 'triangle', this.volume * this.duckFactor * 0.24);
      }

      this.nextNoteTime += stepDur;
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
