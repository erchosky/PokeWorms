import { getPublicAssetUrl } from '../renderer/AssetLoader';
import { musicSequencer } from './MusicSequencer';
import type { NarratorCueId } from './narratorCues';

export { ALL_NARRATOR_CUES } from './narratorCues';
export type { NarratorCueId } from './narratorCues';

/** Priority determines whether a dramatic cue interrupts a lower-priority line. */
const CUE_PRIORITY: Partial<Record<NarratorCueId, number>> = {
  victory: 100,
  defeat: 100,
  draw: 100,
  triple_ko: 95,
  double_ko: 92,
  sudden_death: 90,
  legendary: 88,
  evolution: 85,
  first_blood: 84,
  team_eliminated: 82,
  battle_start: 80,
  rank_up: 78,
  rank_down: 76,
  level_up: 75,
  achievement: 74,
  new_creature: 74,
  daily_done: 74,
  match_found: 74,
  all_ready: 70,
  drown: 68,
  lava: 68,
  comeback: 66,
  ko_streak: 66,
  friendly_fire: 65,
  super_effective: 62,
  critical: 60,
  combo: 60,
  last_worm: 58,
  time_up: 56,
  capture: 55,
  crate: 48,
  not_effective: 45,
  miss: 42,
  near_miss: 42,
  low_health: 40,
  countdown: 38,
  your_turn: 35,
  enemy_turn: 25,
};

/** Per-cue cooldown in milliseconds to keep commentary fresh and never spammy. */
const CUE_COOLDOWN_MS: Partial<Record<NarratorCueId, number>> = {
  your_turn: 9000,
  enemy_turn: 18000,
  super_effective: 4500,
  not_effective: 6500,
  critical: 5000,
  combo: 4500,
  crate: 8000,
  low_health: 15000,
  miss: 9000,
  near_miss: 9000,
  drown: 3500,
  lava: 3500,
  weather_clear: 6000,
  weather_rain: 6000,
  weather_sun: 6000,
  weather_hail: 6000,
  weather_sand: 6000,
  weather_fog: 6000,
  weather_gale: 6000,
};

/** One narrator intervention, shown on screen as a line from Gloomworm, the Game Master. */
export interface NarratorLineEvent {
  cue: NarratorCueId;
  priority: number;
  at: number;
  /** Scripted line (story mode) shown instead of a random line for the cue. */
  text?: string;
}
type NarratorLineListener = (event: NarratorLineEvent) => void;

/**
 * Pitch/tempo of the recorded voice: lowered so the lines sound like Gloomworm, the sinister
 * Game Master, rather than a stadium announcer (Web Audio only, no new recordings needed).
 */
export const GAMEMASTER_VOICE_RATE = 0.86;

/**
 * Narrator player (`public/audio/voice/es/narr_*.mp3`), voiced as Gloomworm the Game Master:
 * - Priority-based interruption (e.g., Triple KO overrides "Tu turno").
 * - Per-cue anti-spam cooldowns so commentary feels exciting, never annoying.
 * - Automatically ducks background music gently while speaking.
 */
export class NarratorEngine {
  private enabled: boolean = true;
  /** Temporarily silenced by the game itself (e.g. the tutorial), independent of the user setting. */
  private suppressed: boolean = false;
  private volume: number = 0.82;
  private ctx: AudioContext | null = null;
  private output: GainNode | null = null;
  private buffers = new Map<NarratorCueId, AudioBuffer>();
  private loading = new Map<NarratorCueId, Promise<AudioBuffer | null>>();
  private activeSource: AudioBufferSourceNode | null = null;
  private activePriority: number = 0;
  private playbackGeneration = 0;
  private lastPlayedAt = new Map<NarratorCueId, number>();
  private lastAnyPlayedAt: number = 0;
  private lineListeners = new Set<NarratorLineListener>();
  private voiceChainInput: AudioNode | null = null;

  private turnSource: (() => number) | null = null;

  /**
   * The live match's turn counter (set by the match view). Line picks are seeded with it so every
   * online player reads the same line; the HUD snapshot lags differently on each client.
   */
  setTurnSource(source: (() => number) | null): void {
    this.turnSource = source;
  }

  currentTurn(): number | null {
    return this.turnSource ? this.turnSource() : null;
  }

  /** Subscribe to narrator interventions (the HUD shows Gloomworm's line for each one). */
  onLine(listener: NarratorLineListener): () => void {
    this.lineListeners.add(listener);
    return () => {
      this.lineListeners.delete(listener);
    };
  }

  /**
   * Darker voice for the Game Master: a gentle low-pass takes the stadium brightness off and a
   * low shelf adds weight. Built once per AudioContext; every browser with Web Audio supports it.
   */
  private getVoiceChain(): AudioNode | null {
    if (this.voiceChainInput) return this.voiceChainInput;
    if (!this.ctx || !this.output) return null;
    try {
      const lowpass = this.ctx.createBiquadFilter();
      lowpass.type = 'lowpass';
      lowpass.frequency.value = 3600;
      lowpass.Q.value = 0.7;
      const weight = this.ctx.createBiquadFilter();
      weight.type = 'lowshelf';
      weight.frequency.value = 220;
      weight.gain.value = 4;
      lowpass.connect(weight);
      weight.connect(this.output);
      this.voiceChainInput = lowpass;
      return lowpass;
    } catch {
      return this.output;
    }
  }

  /**
   * Routes the narrator through Web Audio (called by SoundEngine once its context exists):
   * the volume slider then works on iPhone too, and each line is downloaded & decoded only once.
   */
  attachContext(ctx: AudioContext, destination: AudioNode): void {
    if (this.ctx === ctx) return;
    this.ctx = ctx;
    this.voiceChainInput = null;
    this.output = ctx.createGain();
    this.output.gain.value = this.effectiveVolume();
    this.output.connect(destination);
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) this.stop();
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.output && this.ctx) {
      this.output.gain.setTargetAtTime(this.effectiveVolume(), this.ctx.currentTime, 0.03);
    }
  }

  private effectiveVolume(): number {
    return Math.max(0, Math.min(1, this.volume * 0.92));
  }

  stop(): void {
    this.playbackGeneration++;
    if (this.activeSource) {
      try {
        this.activeSource.stop();
      } catch {
        // Already stopped
      }
      this.activeSource = null;
    }
    this.activePriority = 0;
    musicSequencer.setDuckFactor(1.0);
  }

  private loadCue(cue: NarratorCueId): Promise<AudioBuffer | null> {
    const cached = this.buffers.get(cue);
    if (cached) return Promise.resolve(cached);
    const pending = this.loading.get(cue);
    if (pending) return pending;
    const ctx = this.ctx;
    if (!ctx || typeof fetch === 'undefined') return Promise.resolve(null);
    const promise = fetch(getPublicAssetUrl(`audio/voice/es/narr_${cue}.mp3`))
      .then((res) => (res.ok ? res.arrayBuffer() : Promise.reject(new Error(`HTTP ${res.status}`))))
      .then((buf) => ctx.decodeAudioData(buf.slice(0)))
      .then((decoded) => {
        this.buffers.set(cue, decoded);
        this.loading.delete(cue);
        return decoded;
      })
      .catch(() => {
        // Forget the failure so the next request for this line retries the download
        this.loading.delete(cue);
        return null;
      });
    this.loading.set(cue, promise);
    return promise;
  }

  /** The tutorial has its own guide card: Gloomworm stays quiet (voice and subtitle) while it runs. */
  setSuppressed(suppressed: boolean): void {
    this.suppressed = suppressed;
    if (suppressed) this.stop();
  }

  play(cue: NarratorCueId, opts?: { force?: boolean }): boolean {
    if (!this.enabled || this.suppressed) return false;
    if (typeof window === 'undefined') return false;
    if (typeof document !== 'undefined' && document.hidden) return false;

    const now = performance.now();
    const prio = CUE_PRIORITY[cue] ?? 50;
    const cooldown = CUE_COOLDOWN_MS[cue] ?? 2200;

    if (!opts?.force) {
      const prevCue = this.lastPlayedAt.get(cue) ?? 0;
      if (now - prevCue < cooldown) return false;
      // Avoid rapid back-to-back chatter unless the new cue has much higher priority
      if (now - this.lastAnyPlayedAt < 1150 && prio < 80) return false;
    }
    if (this.activeSource && prio <= this.activePriority && !opts?.force) {
      return false;
    }

    this.lastPlayedAt.set(cue, now);
    this.lastAnyPlayedAt = now;
    const generation = this.playbackGeneration;
    // Gloomworm's subtitle shows even when the voice is muted or audio is not unlocked yet
    for (const listener of this.lineListeners) listener({ cue, priority: prio, at: now });
    if (this.volume <= 0.01 || !this.ctx || !this.output) return true;
    void this.loadCue(cue).then((buffer) => {
      // A line that arrives too late (slow network) would comment on something already over: skip it
      if (!buffer || !this.ctx || !this.output || generation !== this.playbackGeneration) return;
      if (performance.now() - now > 1500) return;
      if (this.activeSource) {
        if (prio <= this.activePriority && !opts?.force) return;
        this.stop();
      }
      const src = this.ctx.createBufferSource();
      src.buffer = buffer;
      src.playbackRate.value = GAMEMASTER_VOICE_RATE;
      src.connect(this.getVoiceChain() ?? this.output);
      this.activeSource = src;
      this.activePriority = prio;
      musicSequencer.setDuckFactor(0.55);
      src.onended = () => {
        if (this.activeSource === src) {
          this.activeSource = null;
          this.activePriority = 0;
          musicSequencer.setDuckFactor(1.0);
        }
        src.disconnect();
      };
      src.start();
    });
    return true;
  }

  /** Story mode: Gloomworm says a scripted line (subtitle only, no recording exists for it). */
  showLine(text: string): void {
    if (!this.enabled || this.suppressed) return;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this.lastAnyPlayedAt = now;
    for (const listener of this.lineListeners) listener({ cue: 'battle_start', priority: 95, at: now, text });
  }

  playWeather(weatherId: string): void {
    const map: Record<string, NarratorCueId> = {
      clear: 'weather_clear',
      rain: 'weather_rain',
      sun: 'weather_sun',
      hail: 'weather_hail',
      sandstorm: 'weather_sand',
      fog: 'weather_fog',
      gale: 'weather_gale',
    };
    const cue = map[weatherId];
    if (cue) this.play(cue);
  }
}

export const narratorEngine = new NarratorEngine();
