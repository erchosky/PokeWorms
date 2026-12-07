import { PokemonSkinId } from '../data/pokemonSkins';
import { WeaponId } from '../data/weapons';
import { EngineEvent } from '../engine/types';
import { getPublicAssetUrl } from '../renderer/AssetLoader';
import { narratorEngine } from './NarratorEngine';
import { SFX_MANIFEST } from './sfxManifest';

type SampleKey =
  | 'fire'
  | 'explosion_big'
  | 'explosion_small'
  | 'jump'
  | 'hit'
  | 'splash'
  | 'voice'
  | 'pickup';

const SAMPLE_FILES: Record<SampleKey, string> = {
  fire: 'audio/sfx/core/fire.mp3',
  explosion_big: 'audio/sfx/core/explosion_big.mp3',
  explosion_small: 'audio/sfx/core/explosion_small.mp3',
  jump: 'audio/sfx/core/jump.mp3',
  hit: 'audio/sfx/core/hit.mp3',
  splash: 'audio/sfx/core/splash.mp3',
  voice: 'audio/sfx/core/voice.mp3',
  pickup: 'audio/sfx/core/pickup.mp3',
};

const CORE_PRELOAD_WAVS: readonly string[] = [
  'explosion_small',
  'explosion_small_b',
  'explosion_medium',
  'explosion_medium_b',
  'explosion_large',
  'explosion_large_b',
  'explosion_debris',
  'weapon_bazooka',
  'weapon_grenade_throw',
  'weapon_select',
  'character_jump',
  'character_step_dirt',
  'character_step_dirt_b',
  'character_step_rock',
  'character_step_snow',
  'character_step_metal',
  'grenade_bounce',
  'grenade_bounce_b',
  'impact_water',
  'impact_lava',
  'impact_character',
  'impact_character_b',
  'impact_critical',
  'shield_activate',
  'shield_break',
  'healing',
  'crate_open',
  'crate_land',
  'ui_click',
  'ui_hover',
  'turn_player',
  'turn_enemy',
  'final_seconds',
  'health_low',
  'match_start',
];

/** Decoded-PCM memory budget for the SFX cache (mono float32 ≈ 172 KB per second of audio). */
const SFX_CACHE_BUDGET_BYTES = 40 * 1024 * 1024;
/** A sound requested before it finished loading still plays if it arrives within this window. */
const PLAY_WHEN_READY_WINDOW_MS = 450;
/** Retry delays after a failed download/decode (network blips on mobile must not mute a sound forever). */
const SFX_RETRY_DELAYS_MS = [1500, 5000, 15000] as const;
const SFX_LOAD_CONCURRENCY = 4;
/** Out-of-match sounds (menus, progression, online lobby): loaded on demand, never pinned during a match. */
const MENU_ONLY_SFX_PREFIXES = [
  'online_',
  'rarity_',
  'pokedex_',
  'rank_',
  'level_up',
  'achievement_',
  'creature_unlock',
  'daily_reward',
  'coin',
  'challenge_complete',
  'victory_fanfare',
  'defeat_sting',
  'mvp_sting',
  'match_draw',
] as const;

/** Every in-match gameplay sound (excludes ambients, per-species cries and menu-only stingers). */
export const MATCH_GAMEPLAY_SFX: readonly string[] = SFX_MANIFEST.filter(
  (n) =>
    !n.startsWith('ambient_') &&
    !n.startsWith('cry_') &&
    !MENU_ONLY_SFX_PREFIXES.some((p) => n.startsWith(p)),
);

/**
 * Generated SFX are padded to whole seconds: drop the silent tail after decoding so the
 * in-memory cache holds only audible audio (keeps a short 25 ms tail to avoid clicks).
 */
function trimTrailingSilence(ctx: BaseAudioContext, buf: AudioBuffer, threshold: number = 0.0009): AudioBuffer {
  const chans = buf.numberOfChannels;
  let last = 0;
  for (let c = 0; c < chans; c++) {
    const data = buf.getChannelData(c);
    for (let i = data.length - 1; i > last; i--) {
      if (Math.abs(data[i]) > threshold) {
        last = i;
        break;
      }
    }
  }
  const keep = Math.min(buf.length, last + Math.ceil(buf.sampleRate * 0.025) + 1);
  if (keep >= buf.length * 0.92 || keep < 64) return buf;
  const out = ctx.createBuffer(chans, keep, buf.sampleRate);
  for (let c = 0; c < chans; c++) {
    out.copyToChannel(buf.getChannelData(c).subarray(0, keep), c);
  }
  return out;
}

/**
 * Hybrid Web Audio sound engine with positional stereo panning:
 * - Loads compressed mono `.mp3` SFX from `public/audio/sfx/` (preloaded per match, memory-budgeted LRU, retried on failure).
 * - Routes spatial game events through `StereoPannerNode` based on camera X and viewport width.
 * - Supports terrain-aware footsteps, elemental abilities, UI/online audio, low-HP heartbeat, and biome ambients.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private sampleBuffers = new Map<SampleKey, AudioBuffer>();
  private wavBuffers = new Map<string, AudioBuffer>();
  private wavBytes: number = 0;
  private wavLoading = new Set<string>();
  private wavFailCount = new Map<string, number>();
  private wavRetryAt = new Map<string, number>();
  private wavOnReady = new Map<string, { requestedAt: number; play: () => void }>();
  private wavQueue: string[] = [];
  private wavActiveLoads: number = 0;
  private pinnedWavs = new Set<string>();
  private samplesRequested: boolean = false;
  private sfxVolume: number = 0.72;
  private unlocked: boolean = false;
  private voiceEndTimes: number[] = [];
  private readonly maxVoices: number = 14;
  private lastPlayedAt = new Map<string, number>();
  private listenerCameraX: number = 1200;
  private listenerViewportW: number = 1280;
  private ambientSource: AudioBufferSourceNode | null = null;
  private ambientGain: GainNode | null = null;
  private ambientName: string | null = null;
  private ambientWanted: string | null = null;

  private pruneExpiredVoices(nowMs: number): void {
    let write = 0;
    for (let i = 0; i < this.voiceEndTimes.length; i++) {
      if (this.voiceEndTimes[i] > nowMs) {
        this.voiceEndTimes[write++] = this.voiceEndTimes[i];
      }
    }
    this.voiceEndTimes.length = write;
  }

  private canSpawnVoice(tag: string, minGapMs: number = 35): boolean {
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this.pruneExpiredVoices(nowMs);
    if (this.voiceEndTimes.length >= this.maxVoices) return false;
    const prev = this.lastPlayedAt.get(tag) ?? 0;
    if (nowMs - prev < minGapMs) return false;
    this.lastPlayedAt.set(tag, nowMs);
    return true;
  }

  private trackVoice(durationSec: number): void {
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this.voiceEndTimes.push(nowMs + Math.max(60, Math.ceil(durationSec * 1000)));
  }

  unlock(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (this.unlocked && this.ctx && this.ctx.state === 'running') {
      return this.ctx;
    }
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -14;
      this.compressor.knee.value = 18;
      this.compressor.ratio.value = 8;
      this.compressor.attack.value = 0.004;
      this.compressor.release.value = 0.18;

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.sfxVolume;

      this.masterGain.connect(this.compressor);
      this.compressor.connect(this.ctx.destination);
      narratorEngine.attachContext(this.ctx, this.compressor);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    this.unlocked = true;
    this.preloadSamples(this.ctx);
    return this.ctx;
  }

  private preloadSamples(ctx: AudioContext): void {
    if (this.samplesRequested || typeof fetch === 'undefined') return;
    this.samplesRequested = true;
    for (const [key, relPath] of Object.entries(SAMPLE_FILES) as [SampleKey, string][]) {
      const url = getPublicAssetUrl(relPath);
      fetch(url)
        .then((res) => (res.ok ? res.arrayBuffer() : null))
        .then((buf) => (buf ? ctx.decodeAudioData(buf.slice(0)) : null))
        .then((decoded) => {
          if (decoded) {
            this.sampleBuffers.set(key, decoded);
          }
        })
        .catch(() => {
          // Graceful fallback to procedural synth if sample fails to load
        });
    }
    for (const wavName of CORE_PRELOAD_WAVS) {
      this.ensureWavLoaded(wavName);
    }
    // A match may have requested its sound set before the first user gesture created the context
    for (const wavName of this.pinnedWavs) {
      this.ensureWavLoaded(wavName);
    }
    if (typeof window !== 'undefined') {
      // Coming back online: retry anything that failed during the outage immediately
      window.addEventListener('online', () => this.resetFailedSounds());
    }
  }

  /** Updates camera center X and viewport width for stereo positional audio panning. */
  setListenerContext(cameraX: number, viewportW: number): void {
    this.listenerCameraX = cameraX;
    this.listenerViewportW = Math.max(320, viewportW);
  }

  private computePan(worldX?: number): number {
    if (worldX === undefined || !Number.isFinite(worldX)) return 0;
    const norm = (worldX - this.listenerCameraX) / (this.listenerViewportW * 0.65);
    return Math.max(-0.88, Math.min(0.88, norm));
  }

  private connectOutput(node: AudioNode, worldX?: number): void {
    if (!this.ctx || !this.masterGain) return;
    const pan = this.computePan(worldX);
    if (Math.abs(pan) > 0.04 && typeof this.ctx.createStereoPanner === 'function') {
      const panner = this.ctx.createStereoPanner();
      panner.pan.value = pan;
      node.connect(panner);
      panner.connect(this.masterGain);
    } else {
      node.connect(this.masterGain);
    }
  }

  private static bufferBytes(buf: AudioBuffer): number {
    return buf.length * buf.numberOfChannels * 4;
  }

  private nowMs(): number {
    return typeof performance !== 'undefined' ? performance.now() : Date.now();
  }

  private storeWavBuffer(name: string, decoded: AudioBuffer): void {
    const prev = this.wavBuffers.get(name);
    if (prev) this.wavBytes -= SoundEngine.bufferBytes(prev);
    this.wavBuffers.delete(name);
    this.wavBuffers.set(name, decoded);
    this.wavBytes += SoundEngine.bufferBytes(decoded);
    // Evict least-recently-used sounds (never the ones pinned for the current match) until under budget
    if (this.wavBytes > SFX_CACHE_BUDGET_BYTES) {
      for (const key of Array.from(this.wavBuffers.keys())) {
        if (this.wavBytes <= SFX_CACHE_BUDGET_BYTES) break;
        if (key === name || this.pinnedWavs.has(key)) continue;
        const buf = this.wavBuffers.get(key);
        if (buf) this.wavBytes -= SoundEngine.bufferBytes(buf);
        this.wavBuffers.delete(key);
      }
    }
  }

  private pumpWavQueue(): void {
    while (this.wavActiveLoads < SFX_LOAD_CONCURRENCY && this.wavQueue.length > 0) {
      const name = this.wavQueue.shift()!;
      if (this.wavBuffers.has(name)) continue;
      this.startWavFetch(name);
    }
  }

  private startWavFetch(name: string): void {
    const ctx = this.ctx;
    if (!ctx) {
      this.wavLoading.delete(name);
      return;
    }
    this.wavActiveLoads++;
    const url = getPublicAssetUrl(`audio/sfx/${name}.mp3`);
    const finish = () => {
      this.wavActiveLoads = Math.max(0, this.wavActiveLoads - 1);
      this.wavLoading.delete(name);
      this.pumpWavQueue();
    };
    fetch(url)
      .then((res) => (res.ok ? res.arrayBuffer() : Promise.reject(new Error(`HTTP ${res.status}`))))
      .then((buf) => ctx.decodeAudioData(buf.slice(0)))
      .then((decodedRaw) => {
        this.wavFailCount.delete(name);
        this.wavRetryAt.delete(name);
        // Ambients loop seamlessly over their full length; one-shots drop their padded silent tail
        const decoded = name.startsWith('ambient_') ? decodedRaw : trimTrailingSilence(ctx, decodedRaw);
        this.storeWavBuffer(name, decoded);
        const pending = this.wavOnReady.get(name);
        this.wavOnReady.delete(name);
        finish();
        if (pending && this.nowMs() - pending.requestedAt <= PLAY_WHEN_READY_WINDOW_MS) {
          pending.play();
        }
      })
      .catch(() => {
        const fails = (this.wavFailCount.get(name) ?? 0) + 1;
        this.wavFailCount.set(name, fails);
        const delay = SFX_RETRY_DELAYS_MS[Math.min(fails - 1, SFX_RETRY_DELAYS_MS.length - 1)];
        this.wavRetryAt.set(name, this.nowMs() + delay);
        this.wavOnReady.delete(name);
        finish();
      });
  }

  /** Clears failure back-off so sounds that failed during a network blip are retried right away. */
  resetFailedSounds(): void {
    this.wavFailCount.clear();
    this.wavRetryAt.clear();
  }

  private ensureWavLoaded(name: string, onReady?: () => void, priority: boolean = false): void {
    if (!this.ctx || typeof fetch === 'undefined') return;
    if (this.wavBuffers.has(name)) {
      onReady?.();
      return;
    }
    if (onReady) {
      this.wavOnReady.set(name, { requestedAt: this.nowMs(), play: onReady });
    }
    if (this.wavLoading.has(name)) {
      if (priority) {
        // Bump an already-queued sound to the front so a sound the game needs NOW isn't stuck behind preloads
        const idx = this.wavQueue.indexOf(name);
        if (idx > 0) {
          this.wavQueue.splice(idx, 1);
          this.wavQueue.unshift(name);
        }
      }
      return;
    }
    const retryAt = this.wavRetryAt.get(name);
    if (retryAt !== undefined && this.nowMs() < retryAt) return;
    this.wavLoading.add(name);
    if (priority) this.wavQueue.unshift(name);
    else this.wavQueue.push(name);
    this.pumpWavQueue();
  }

  /**
   * Preloads (and pins against eviction) every sound a match can need: core SFX, weapons, items,
   * the participating Poké-Worms' cries and the biome ambient, so first uses are never silent.
   */
  preloadMatchSounds(names: readonly string[]): void {
    this.pinnedWavs = new Set([...CORE_PRELOAD_WAVS, ...names]);
    // Each new match gets a fresh chance for sounds that failed earlier in the session
    this.resetFailedSounds();
    if (!this.ctx) return;
    for (const name of this.pinnedWavs) this.ensureWavLoaded(name);
  }

  playWav(
    name: string,
    opts?: {
      gain?: number;
      jitter?: number;
      baseRate?: number;
      worldX?: number;
      minGapMs?: number;
      playWhenReady?: boolean;
      /** Caller plays its own synth fallback when this returns false: never play the sample late. */
      noDefer?: boolean;
    },
  ): boolean {
    if (this.sfxVolume <= 0.01) return false;
    const ctx = this.unlock();
    if (!ctx || !this.masterGain) return false;
    const buffer = this.wavBuffers.get(name);
    if (!buffer) {
      // Not decoded yet: fetch with priority and (unless the caller has its own fallback)
      // play it the moment it arrives if that is still within the timely window.
      this.ensureWavLoaded(
        name,
        opts?.noDefer ? undefined : () => this.playWav(name, { ...opts, playWhenReady: false, noDefer: true }),
        true,
      );
      return Boolean(opts?.playWhenReady) && !opts?.noDefer;
    }
    // LRU promotion
    this.wavBuffers.delete(name);
    this.wavBuffers.set(name, buffer);

    if (!this.canSpawnVoice(`wav:${name}`, opts?.minGapMs ?? 40)) return true;

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const rate = this.pitchJitter(opts?.baseRate ?? 1.0, opts?.jitter ?? 0.06);
    src.playbackRate.value = Math.max(0.5, Math.min(2.0, rate));
    const g = ctx.createGain();
    g.gain.value = opts?.gain ?? 0.65;
    src.connect(g);
    this.connectOutput(g, opts?.worldX);
    src.start(ctx.currentTime);
    this.trackVoice(buffer.duration / src.playbackRate.value);
    return true;
  }

  /** Picks a random variation from a family (e.g. `_b`, `_c`), warming unloaded siblings lazily. */
  playVariantWav(
    variants: readonly string[],
    opts?: {
      gain?: number;
      jitter?: number;
      baseRate?: number;
      worldX?: number;
      minGapMs?: number;
      noDefer?: boolean;
    },
  ): boolean {
    if (variants.length === 0) return false;
    const loaded = variants.filter((v) => this.wavBuffers.has(v));
    if (loaded.length > 0) {
      // Warm the siblings that are still missing so later plays get full variety
      for (const v of variants) if (!this.wavBuffers.has(v)) this.ensureWavLoaded(v);
      const picked = loaded[Math.floor(Math.random() * loaded.length)];
      return this.playWav(picked, opts);
    }
    // Nothing decoded yet: request the primary variant (played late only if the caller has no fallback)
    for (const v of variants.slice(1)) this.ensureWavLoaded(v);
    return this.playWav(variants[0], opts);
  }

  private tryPlayWav(name: string, opts: Parameters<SoundEngine['playWav']>[1]): boolean {
    return this.playWav(name, { ...opts, noDefer: true });
  }

  private tryPlayVariantWav(
    variants: readonly string[],
    opts: Parameters<SoundEngine['playVariantWav']>[1],
  ): boolean {
    return this.playVariantWav(variants, { ...opts, noDefer: true });
  }

  /** Plays the unique Poké-Worm cry (`cry_<skinId>.mp3`) for any of the 42 creatures! */
  playCry(skinId: PokemonSkinId | string, worldX?: number, gain: number = 0.52): boolean {
    return this.playWav(`cry_${skinId}`, {
      gain,
      jitter: 0.05,
      worldX,
      minGapMs: 220,
      playWhenReady: true,
    });
  }

  /** Preloads & pins every gameplay sound plus the cries of all Poké-Worms in the current match. */
  preloadCries(skinIds: readonly string[]): void {
    this.preloadMatchSounds([...MATCH_GAMEPLAY_SFX, ...skinIds.map((id) => `cry_${id}`)]);
  }

  private playSample(
    key: SampleKey,
    gainVal: number = 0.75,
    rateJitter: number = 0.08,
    baseRate: number = 1.0,
    worldX?: number,
  ): boolean {
    if (!this.ctx || !this.masterGain) return false;
    const buffer = this.sampleBuffers.get(key);
    if (!buffer) return false;
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = Math.max(0.5, Math.min(2.0, this.pitchJitter(baseRate, rateJitter)));
    const g = this.ctx.createGain();
    g.gain.value = gainVal;
    src.connect(g);
    this.connectOutput(g, worldX);
    src.start(this.ctx.currentTime);
    this.trackVoice(buffer.duration / src.playbackRate.value);
    return true;
  }

  playUi(
    kind:
      | 'click'
      | 'hover'
      | 'open'
      | 'close'
      | 'confirm'
      | 'back'
      | 'error'
      | 'locked'
      | 'tab'
      | 'toggle_on'
      | 'toggle_off'
      | 'pause'
      | 'resume'
      | 'photo_shutter'
      | 'pick_worm'
      | 'team_select'
      | 'page_flip'
      | 'popup'
      | 'slider'
      | 'surrender'
      | 'countdown'
      | 'countdown_go',
  ): void {
    if (kind === 'click') {
      this.playVariantWav(['ui_click', 'ui_click_b'], { gain: 0.42, jitter: 0.03, minGapMs: 35 });
      return;
    }
    this.playWav(`ui_${kind}`, {
      gain: kind === 'hover' ? 0.22 : 0.44,
      jitter: 0.03,
      minGapMs: 35,
      playWhenReady: kind !== 'hover',
    });
  }

  playWeaponSelect(): void {
    this.playWav('weapon_select', { gain: 0.48, jitter: 0.04, minGapMs: 50, playWhenReady: true });
  }

  playWeaponEmpty(): void {
    this.playWav('weapon_empty', { gain: 0.5, jitter: 0.04, minGapMs: 120, playWhenReady: true });
  }

  playMatchStart(): void {
    this.playWav('match_start', { gain: 0.65, jitter: 0.01, minGapMs: 500, playWhenReady: true });
    narratorEngine.play('battle_start', { force: true });
  }

  playMatchOutcome(outcome: 'victory' | 'defeat' | 'draw'): void {
    if (outcome === 'victory') {
      if (!this.tryPlayWav('victory_fanfare', { gain: 0.72, jitter: 0.01, minGapMs: 500, playWhenReady: true })) {
        this.playVictoryFanfare();
      }
      narratorEngine.play('victory', { force: true });
    } else if (outcome === 'defeat') {
      this.playWav('defeat_sting', { gain: 0.7, jitter: 0.01, minGapMs: 500, playWhenReady: true });
      narratorEngine.play('defeat', { force: true });
    } else {
      this.playWav('match_draw', { gain: 0.7, jitter: 0.01, minGapMs: 500, playWhenReady: true });
      narratorEngine.play('draw', { force: true });
    }
  }

  playOnline(
    kind:
      | 'match_found'
      | 'player_join'
      | 'player_leave'
      | 'ready'
      | 'all_ready'
      | 'message'
      | 'invitation'
      | 'disconnect'
      | 'reconnect'
      | 'kick',
  ): void {
    this.playWav(`online_${kind}`, { gain: 0.55, jitter: 0.02, minGapMs: 80, playWhenReady: true });
    if (kind === 'match_found') narratorEngine.play('match_found');
    else if (kind === 'all_ready') narratorEngine.play('all_ready');
  }

  playUiHover(): void {
    this.playWav('ui_hover', { gain: 0.22, jitter: 0.03, minGapMs: 55 });
  }

  playUiClick(): void {
    this.playVariantWav(['ui_click', 'ui_click_b'], { gain: 0.42, jitter: 0.02, minGapMs: 45 });
  }

  playAchievement(): void {
    this.playWav('achievement_unlock', { gain: 0.7, jitter: 0.01, minGapMs: 250, playWhenReady: true });
    narratorEngine.play('achievement');
  }

  playLevelUp(): void {
    this.playWav('level_up', { gain: 0.7, jitter: 0.01, minGapMs: 250, playWhenReady: true });
    narratorEngine.play('level_up');
  }

  playCreatureUnlock(): void {
    this.playWav('creature_unlock', { gain: 0.68, jitter: 0.01, minGapMs: 250, playWhenReady: true });
    narratorEngine.play('new_creature');
  }

  playDailyDone(): void {
    this.playWav('daily_reward', { gain: 0.68, jitter: 0.01, minGapMs: 250, playWhenReady: true });
    narratorEngine.play('daily_done');
  }

  playRankChange(up: boolean): void {
    this.playWav(up ? 'rank_up' : 'rank_down', { gain: 0.72, jitter: 0.01, minGapMs: 300, playWhenReady: true });
    narratorEngine.play(up ? 'rank_up' : 'rank_down');
  }

  playLowHealthHeartbeat(): void {
    this.playWav('health_low', { gain: 0.45, jitter: 0.02, minGapMs: 1100 });
  }

  playFootstep(terrainMaterial: number, worldX?: number): void {
    // 1=earth, 2=rock, 3=soft(snow/sand), 4=hard, 5=ice, 6=wood
    const variants =
      terrainMaterial === 3 || terrainMaterial === 5
        ? ['character_step_snow', 'character_step_snow_b', 'character_step_snow_c']
        : terrainMaterial === 2 || terrainMaterial === 4
          ? ['character_step_rock', 'character_step_rock_b', 'character_step_rock_c']
          : terrainMaterial === 6
            ? ['character_step_metal', 'character_step_metal_b', 'character_step_metal_c']
            : ['character_step_dirt', 'character_step_dirt_b', 'character_step_dirt_c'];
    this.playVariantWav(variants, { gain: 0.28, jitter: 0.09, worldX, minGapMs: 165 });
  }

  setBiomeAmbient(biomeId: string | null, weather?: string, timeOfDay?: string): void {
    if (typeof window === 'undefined') return;
    if (!biomeId) {
      this.stopAmbient();
      return;
    }
    const target =
      weather === 'rain'
        ? 'ambient_rain'
        : weather === 'hail'
          ? 'ambient_hail'
          : weather === 'fog'
            ? 'ambient_fog'
            : weather === 'gale' || weather === 'sandstorm'
              ? 'ambient_wind'
              : timeOfDay === 'night' && biomeId === 'kanto_meadow'
                ? 'ambient_night'
                : weather === 'sun' && biomeId === 'kanto_meadow'
                  ? 'ambient_sun'
                  : biomeId === 'cinnabar_volcano'
                    ? 'ambient_volcano'
                    : biomeId === 'seafoam_islands'
                      ? 'ambient_snow'
                      : biomeId === 'lavender_tower'
                        ? 'ambient_lavender_tower'
                        : biomeId === 'cerulean_caverns'
                          ? 'ambient_cerulean_cave'
                          : biomeId === 'viridian_ruins'
                            ? 'ambient_ruins'
                            : 'ambient_forest';
    this.ambientWanted = target;
    if (this.ambientName === target && this.ambientSource) {
      this.applyAmbientGain();
      return;
    }
    this.stopAmbientNodes();
    const ctx = this.unlock();
    if (!ctx || !this.masterGain) return;
    const startIfStillWanted = () => {
      if (this.ambientWanted !== target || this.ambientName === target) return;
      const buffer = this.wavBuffers.get(target);
      if (!buffer || !this.ctx || !this.masterGain) return;
      this.stopAmbientNodes();
      // Web Audio loop routed through masterGain: the SFX slider (and mute) works on iPhone too,
      // and the decoded buffer is reused instead of creating a new <audio> per match.
      const src = this.ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      const gain = this.ctx.createGain();
      gain.gain.value = 0;
      src.connect(gain);
      gain.connect(this.masterGain);
      src.start();
      gain.gain.setTargetAtTime(0.14, this.ctx.currentTime, 0.6);
      this.ambientSource = src;
      this.ambientGain = gain;
      this.ambientName = target;
    };
    if (this.wavBuffers.has(target)) {
      startIfStillWanted();
    } else {
      this.pinnedWavs.add(target);
      this.ensureWavLoaded(target, undefined, true);
      this.awaitAmbient(target, startIfStillWanted);
    }
  }

  /** Polls briefly for a just-requested ambient buffer (ambients may start late without harm). */
  private awaitAmbient(target: string, start: () => void, tries: number = 0): void {
    if (typeof window === 'undefined') return;
    window.setTimeout(() => {
      if (this.ambientWanted !== target) return;
      if (this.wavBuffers.has(target)) start();
      else if (tries < 60) this.awaitAmbient(target, start, tries + 1);
    }, 250);
  }

  private applyAmbientGain(): void {
    if (this.ambientGain && this.ctx) {
      this.ambientGain.gain.setTargetAtTime(0.14, this.ctx.currentTime, 0.2);
    }
  }

  private stopAmbientNodes(): void {
    if (this.ambientSource) {
      try {
        this.ambientSource.stop();
      } catch {
        // Already stopped
      }
      this.ambientSource.disconnect();
    }
    this.ambientGain?.disconnect();
    this.ambientSource = null;
    this.ambientGain = null;
    this.ambientName = null;
  }

  stopAmbient(): void {
    this.ambientWanted = null;
    this.stopAmbientNodes();
  }

  stopBiomeAmbient(): void {
    this.stopAmbient();
  }

  suspend(): void {
    // Ambient runs inside the AudioContext, so suspending the context pauses it too
    if (this.ctx && this.ctx.state === 'running') {
      void this.ctx.suspend();
    }
  }

  resume(): void {
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (!this.noiseBuffer) {
      this.noiseBuffer = this.createWhiteNoiseBuffer(ctx);
    }
    return this.noiseBuffer;
  }

  getContext(): AudioContext | null {
    return this.ctx;
  }

  getCompressor(): DynamicsCompressorNode | null {
    return this.compressor;
  }

  getCompressorNode(): DynamicsCompressorNode | null {
    return this.compressor;
  }

  setVolume(vol: number): void {
    this.sfxVolume = Math.max(0, Math.min(1, vol));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(
        this.sfxVolume,
        this.ctx.currentTime,
        0.02,
      );
    }
    // Ambient is routed through masterGain, so it follows the SFX slider automatically
    narratorEngine.setVolume(this.sfxVolume);
  }

  private createWhiteNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  private pitchJitter(base: number, pct: number = 0.08): number {
    return base * (1 + (Math.random() * 2 - 1) * pct);
  }

  handleEngineEvent(event: EngineEvent): void {
    if (this.sfxVolume <= 0.01) return;
    const wx = event.x;
    switch (event.type) {
      case 'explosion': {
        const r = event.radius ?? 45;
        const sizeVariants =
          r >= 68
            ? ['explosion_large', 'explosion_large_b']
            : r >= 42
              ? ['explosion_medium', 'explosion_medium_b']
              : ['explosion_small', 'explosion_small_b'];
        const elemWav =
          event.weaponId === 'draco_meteor'
            ? 'weapon_draco_impact'
            : event.weaponId === 'seed_bomb'
              ? 'weapon_seed_impact'
              : event.weaponId === 'super_pokeball'
                ? 'pokeball_open'
                : event.attackType === 'fire'
                  ? 'explosion_fire'
                  : event.attackType === 'water'
                    ? 'explosion_water'
                    : event.attackType === 'grass'
                      ? 'explosion_grass'
                      : event.attackType === 'electric'
                        ? 'explosion_electric'
                        : event.attackType === 'ghost'
                          ? 'explosion_shadow'
                          : event.attackType === 'rock'
                            ? 'explosion_rock'
                            : null;
        const playedBase = this.tryPlayVariantWav(sizeVariants, {
          gain: r >= 68 ? 0.85 : 0.72,
          jitter: 0.08,
          worldX: wx,
        });
        if (!playedBase) {
          this.playExplosion(r);
        }
        if (elemWav) {
          this.playWav(elemWav, { gain: 0.62, jitter: 0.06, worldX: wx, minGapMs: 60 });
        }
        if (r >= 48) {
          this.playWav('explosion_debris', { gain: 0.42, jitter: 0.1, worldX: wx, minGapMs: 90 });
        }
        if (r >= 72) {
          this.playWav('explosion_bass', { gain: 0.55, jitter: 0.04, worldX: wx, minGapMs: 120 });
        }
        break;
      }
      case 'fire_weapon': {
        const wid = event.weaponId ?? 'flamethrower';
        const wavMap: Partial<Record<WeaponId, string>> = {
          flamethrower: 'ability_fire',
          hydro_pump: 'ability_water',
          seed_bomb: 'weapon_seed_fire',
          sludge_bomb: 'ability_poison',
          shadow_ball: 'ability_ghost',
          draco_meteor: 'weapon_draco_fire',
          thunder: 'weapon_airstrike',
          rolling_voltorb: 'weapon_voltorb_roll',
          iron_tail: 'weapon_irontail_swing',
          dig: 'weapon_dig_burrow',
          vine_whip: 'weapon_rope',
          teleport: 'weapon_teleport',
          rain_dance: 'weapon_rain_dance',
          sunny_day: 'weapon_sunny_day',
          rock_girder: 'weapon_girder_place',
          hyper_beam: 'weapon_hyperbeam_fire',
          super_pokeball: 'pokeball_throw',
          protect: 'shield_activate',
          heal_pulse: 'healing',
        };
        const wav = wavMap[wid] ?? 'weapon_bazooka';
        if (!this.tryPlayWav(wav, { gain: 0.72, jitter: 0.07, worldX: wx })) {
          this.playWeaponFire(wid);
        }
        break;
      }
      case 'damage': {
        const dmg = event.value ?? 15;
        if (event.effectiveness === 'super') {
          this.playWav('impact_critical', { gain: 0.74, jitter: 0.05, worldX: wx, minGapMs: 80 });
          narratorEngine.play('super_effective');
        } else if (event.effectiveness === 'weak' || event.effectiveness === 'immune') {
          this.playWav('impact_ricochet', { gain: 0.52, jitter: 0.08, worldX: wx, minGapMs: 100 });
          narratorEngine.play('not_effective');
        }
        if (dmg >= 38) {
          this.playWav('voice_hurt_heavy', { gain: 0.6, jitter: 0.08, worldX: wx, minGapMs: 140 });
        } else if (dmg >= 18) {
          this.playVariantWav(['voice_hurt_medium', 'voice_hurt_medium_b'], {
            gain: 0.5,
            jitter: 0.08,
            worldX: wx,
            minGapMs: 140,
          });
        } else if (dmg > 0) {
          this.playVariantWav(['voice_hurt_light', 'voice_hurt_light_b'], {
            gain: 0.42,
            jitter: 0.1,
            worldX: wx,
            minGapMs: 140,
          });
        }
        break;
      }
      case 'bounce':
        if (
          !this.tryPlayVariantWav(['grenade_bounce', 'grenade_bounce_b'], {
            gain: 0.48,
            jitter: 0.12,
            worldX: wx,
          })
        ) {
          this.playBounce();
        }
        break;
      case 'jump':
        if (!this.tryPlayWav('character_jump', { gain: 0.52, jitter: 0.1, worldX: wx })) {
          this.playJump();
        }
        break;
      case 'splash': {
        const isLava = Boolean(event.isLava);
        const splashWav = isLava ? 'impact_lava' : 'impact_water';
        if (!this.tryPlayWav(splashWav, { gain: 0.78, jitter: 0.08, worldX: wx })) {
          this.playSplash(isLava, (event.intensity ?? 1) > 1.1);
        }
        if ((event.intensity ?? 1) > 1.05) {
          this.playWav(isLava ? 'voice_lava' : 'voice_water', {
            gain: 0.54,
            jitter: 0.1,
            worldX: wx,
            minGapMs: 250,
          });
          narratorEngine.play(isLava ? 'lava' : 'drown');
        }
        break;
      }
      case 'holy_choir':
        this.playWav('pokeball_shake', { gain: 0.65, jitter: 0.02, worldX: wx });
        this.playHolyChoir();
        break;
      case 'countdown_tick':
        if (!this.tryPlayWav('final_seconds', { gain: 0.55, jitter: 0.02, minGapMs: 200 })) {
          this.playCountdownBeep(event.value ?? 3);
        }
        if (event.value === 5) narratorEngine.play('countdown');
        break;
      case 'crate_drop':
        this.playWav('crate_spawn', { gain: 0.52, jitter: 0.04, worldX: wx, minGapMs: 200 });
        this.playWav('crate_parachute', { gain: 0.4, jitter: 0.05, worldX: wx, minGapMs: 200 });
        narratorEngine.play('crate');
        break;
      case 'crate_land':
        this.playWav('crate_land', { gain: 0.46, jitter: 0.08, worldX: wx, minGapMs: 120 });
        break;
      case 'crate_pickup': {
        const kind = event.crateKind;
        const crateWav =
          kind === 'medkit' || kind === 'berry'
            ? 'health_pickup'
            : kind === 'ammo'
              ? 'ammo_pickup'
              : kind === 'rare_weapon'
                ? 'rarity_epic'
                : kind === 'held_item'
                  ? 'powerup_pickup'
                  : 'crate_open';
        if (!this.tryPlayWav(crateWav, { gain: 0.65, jitter: 0.05, worldX: wx })) {
          this.playPickup();
        }
        break;
      }
      case 'victory':
        if (!this.tryPlayWav('victory_fanfare', { gain: 0.72, jitter: 0.01, minGapMs: 500 })) {
          this.playVictoryFanfare();
        }
        break;
      case 'teleport':
        if (!this.tryPlayWav('weapon_teleport', { gain: 0.68, jitter: 0.05, worldX: wx })) {
          this.playTeleport();
        }
        break;
      case 'melee_hit':
        if (
          !this.tryPlayWav('weapon_irontail_hit', { gain: 0.78, jitter: 0.06, worldX: wx }) &&
          !this.tryPlayVariantWav(['impact_character', 'impact_character_b'], {
            gain: 0.78,
            jitter: 0.08,
            worldX: wx,
          })
        ) {
          this.playMeleeWhack();
        }
        break;
      case 'dig_tick':
        if (
          !this.tryPlayVariantWav(['impact_dirt', 'impact_dirt_b'], {
            gain: 0.35,
            jitter: 0.14,
            worldX: wx,
            minGapMs: 90,
          })
        ) {
          this.playDigTick();
        }
        break;
      case 'lightning_strike':
        if (!this.tryPlayWav('weapon_thunder_strike', { gain: 0.78, jitter: 0.07, worldX: wx })) {
          this.playLightningZap();
        }
        break;
      case 'hyper_beam_charge':
        if (!this.tryPlayWav('weapon_charge', { gain: 0.65, jitter: 0.03, worldX: wx })) {
          this.playChargeUp(0.8);
        }
        break;
      case 'hyper_beam_fire':
        if (!this.tryPlayWav('weapon_hyperbeam_fire', { gain: 0.85, jitter: 0.03, worldX: wx })) {
          this.playHyperBeamFire();
        }
        this.playWav('explosion_energy', { gain: 0.62, jitter: 0.04, worldX: wx, minGapMs: 120 });
        break;
      case 'vine_attach':
        if (!this.tryPlayWav('weapon_rope', { gain: 0.55, jitter: 0.08, worldX: wx })) {
          this.playVineSnap();
        }
        break;
      case 'mine_beep':
        if (!this.tryPlayWav('mine_triggered', { gain: 0.62, jitter: 0.03, worldX: wx })) {
          this.playMineBeep();
        }
        break;
      case 'sudden_death':
        if (!this.tryPlayWav('sudden_death_alert', { gain: 0.78, jitter: 0.01 })) {
          this.playSuddenDeathAlarm();
        }
        narratorEngine.play('sudden_death', { force: true });
        break;
      case 'speech_bubble':
        this.playWormVoice(event.text?.length ?? 8);
        break;
      case 'worm_bounce':
        if (!this.tryPlayWav('character_bounce', { gain: 0.45, jitter: 0.12, worldX: wx })) {
          this.playWormThud();
        }
        break;
      case 'worm_skid':
        this.playWav('character_slide', { gain: 0.34, jitter: 0.1, worldX: wx, minGapMs: 180 });
        break;
      case 'ko_countdown':
        if (event.skinId) {
          this.playCry(event.skinId, wx, 0.58);
        }
        if (!this.tryPlayWav('voice_ko', { gain: 0.62, jitter: 0.08, worldX: wx })) {
          this.playKoFuse();
        }
        break;
      case 'kill_cam':
        if (!this.tryPlayWav('killcam_whoosh', { gain: 0.76, jitter: 0.02, worldX: wx })) {
          this.playKillCamWhoosh();
        }
        this.playWav('final_impact', { gain: 0.65, jitter: 0.02, worldX: wx, minGapMs: 200 });
        break;
      case 'evolution':
        if (!this.tryPlayWav('evolution_complete', { gain: 0.74, jitter: 0.02, worldX: wx })) {
          this.playEvolutionChime();
        }
        if (event.skinId) {
          this.playCry(event.skinId, wx, 0.58);
        }
        narratorEngine.play('evolution');
        break;
      case 'combo': {
        const cnt = event.value ?? 2;
        const comboWav = cnt >= 4 ? 'combo_x4' : cnt === 3 ? 'combo_x3' : 'combo_x2';
        if (!this.tryPlayWav(comboWav, { gain: 0.74, jitter: 0.03, worldX: wx })) {
          this.playComboSpark();
        }
        narratorEngine.play('combo');
        break;
      }
      case 'weather_change': {
        const wId = event.text ?? 'clear';
        const wWav = wId === 'clear' ? 'weather_clear' : `weather_${wId}_start`;
        this.playWav(wWav, { gain: 0.58, jitter: 0.03, minGapMs: 400 });
        narratorEngine.playWeather(wId);
        break;
      }
      case 'biome_event':
        if (!this.tryPlayWav('biome_event', { gain: 0.62, jitter: 0.05, worldX: wx })) {
          this.playTeleport();
        }
        break;
      case 'grudge':
        if (!this.tryPlayWav('voice_angry', { gain: 0.6, jitter: 0.08, worldX: wx })) {
          this.playPickup();
        }
        break;
      case 'item_trigger': {
        const itemId = event.text ?? '';
        const itemWav = itemId ? `item_${itemId}` : 'item_pickup';
        if (
          !this.tryPlayWav(itemWav, { gain: 0.68, jitter: 0.04, worldX: wx }) &&
          !this.tryPlayWav('item_pickup', { gain: 0.62, jitter: 0.05, worldX: wx })
        ) {
          this.playPickup();
        }
        break;
      }
      case 'legendary_event':
        if (!this.tryPlayWav('legendary_appear', { gain: 0.78, jitter: 0.02, worldX: wx })) {
          this.playHolyChoir();
        }
        narratorEngine.play('legendary');
        break;
      case 'girder_place':
        this.playWav('weapon_girder_place', { gain: 0.65, jitter: 0.06, worldX: wx });
        break;
      case 'turn_start':
        this.playWav(event.isEnemyTurn ? 'turn_enemy' : 'turn_player', {
          gain: 0.42,
          jitter: 0.03,
          minGapMs: 250,
        });
        if (event.skinId) {
          this.playCry(event.skinId, wx, 0.44);
        }
        narratorEngine.play(event.isEnemyTurn ? 'enemy_turn' : 'your_turn');
        break;
      case 'turn_timeout':
        this.playWav('turn_timeout', { gain: 0.65, jitter: 0.02, minGapMs: 300 });
        narratorEngine.play('time_up');
        break;
      case 'footstep':
        this.playFootstep(event.material ?? event.value ?? 1, wx);
        break;
      case 'shield_activate':
        this.playWav('shield_activate', { gain: 0.7, jitter: 0.04, worldX: wx });
        break;
      case 'shield_block':
        this.playWav('shield_break', { gain: 0.75, jitter: 0.05, worldX: wx });
        this.playWav('impact_shield', { gain: 0.65, jitter: 0.06, worldX: wx });
        break;
      case 'heal_pulse':
        this.playWav('healing', { gain: 0.72, jitter: 0.04, worldX: wx });
        break;
      case 'perfect_shot':
        this.playWav('critical_hit', { gain: 0.75, jitter: 0.03, worldX: wx });
        this.playWav('weapon_max_power', { gain: 0.5, jitter: 0.03, worldX: wx });
        narratorEngine.play('critical');
        break;
      case 'skillshot': {
        const txt = event.text ?? '';
        if (txt.includes('TRIPLE')) {
          this.playWav('triple_ko', { gain: 0.78, jitter: 0.01, worldX: wx });
          narratorEngine.play('triple_ko');
        } else if (txt.includes('DOBLE') || txt.includes('DOUBLE')) {
          this.playWav('double_ko', { gain: 0.76, jitter: 0.01, worldX: wx });
          narratorEngine.play('double_ko');
        } else {
          this.playWav('comeback', { gain: 0.7, jitter: 0.02, worldX: wx });
          narratorEngine.play('comeback');
        }
        break;
      }
      case 'terrain_collapse':
        this.playWav('terrain_collapse', { gain: 0.68, jitter: 0.08, worldX: wx, minGapMs: 250 });
        break;
      case 'status_apply': {
        const st = event.statusKind ?? 'burn';
        this.playWav(`status_${st}_apply`, { gain: 0.58, jitter: 0.05, worldX: wx, minGapMs: 120 });
        break;
      }
      case 'status_tick': {
        const st = event.statusKind ?? 'burn';
        this.playWav(`status_${st}_tick`, { gain: 0.48, jitter: 0.06, worldX: wx, minGapMs: 120 });
        break;
      }
      case 'status_cure':
        this.playWav('status_cure', { gain: 0.55, jitter: 0.04, worldX: wx, minGapMs: 150 });
        break;
      case 'first_blood':
        this.playWav('first_ko', { gain: 0.75, jitter: 0.02, worldX: wx });
        narratorEngine.play('first_blood');
        break;
      case 'team_eliminated':
        this.playWav('team_eliminated', { gain: 0.76, jitter: 0.02, worldX: wx });
        narratorEngine.play('team_eliminated');
        break;
      case 'last_worm':
        this.playWav('last_worm_alert', { gain: 0.7, jitter: 0.02, worldX: wx });
        narratorEngine.play('last_worm');
        break;
      case 'friendly_fire':
        this.playWav('voice_taunt', { gain: 0.55, jitter: 0.08, worldX: wx });
        narratorEngine.play('friendly_fire');
        break;
      case 'miss_shot':
        this.playWav('voice_missed', { gain: 0.52, jitter: 0.08, worldX: wx });
        narratorEngine.play('miss');
        break;
      default:
        break;
    }
  }

  playEvolutionChime(): void {
    const ctx = this.unlock();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    const notes = [440, 554.37, 659.25, 880, 1108.73];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + i * 0.065);
      gain.gain.setValueAtTime(0.001, now + i * 0.065);
      gain.gain.linearRampToValueAtTime(0.2, now + i * 0.065 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.065 + 0.28);
      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(now + i * 0.065);
      osc.stop(now + i * 0.065 + 0.3);
    });
  }

  playComboSpark(): void {
    const ctx = this.unlock();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.045);
      gain.gain.setValueAtTime(0.001, now + i * 0.045);
      gain.gain.linearRampToValueAtTime(0.16, now + i * 0.045 + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.045 + 0.2);
      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(now + i * 0.045);
      osc.stop(now + i * 0.045 + 0.22);
    });
  }

  playWormVoice(charCount: number = 10): void {
    if (!this.canSpawnVoice('voice', 180)) return;
    const ctx = this.unlock();
    if (!ctx || !this.masterGain) return;
    if (this.playSample('voice', 0.48, 0.14, charCount > 24 ? 0.96 : 1.06)) {
      return;
    }
    const now = ctx.currentTime;
    // Worms-style high-pitched playful gibberish chirps!
    const syllables = Math.min(4, Math.max(2, Math.round(charCount / 6)));
    this.trackVoice(syllables * 0.09);
    for (let i = 0; i < syllables; i++) {
      const t0 = now + i * 0.075;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const baseHz = 520 + Math.random() * 340;
      osc.frequency.setValueAtTime(baseHz, t0);
      osc.frequency.exponentialRampToValueAtTime(baseHz * (0.85 + Math.random() * 0.45), t0 + 0.06);
      gain.gain.setValueAtTime(0.001, t0);
      gain.gain.linearRampToValueAtTime(0.18, t0 + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.068);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t0);
      osc.stop(t0 + 0.072);
    }
  }

  playWormThud(): void {
    if (!this.canSpawnVoice('thud', 75)) return;
    const ctx = this.unlock();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    this.trackVoice(0.14);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(this.pitchJitter(160, 0.15), now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.11);
    gain.gain.setValueAtTime(0.28, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  playKoFuse(): void {
    if (!this.canSpawnVoice('kofuse', 200)) return;
    const ctx = this.unlock();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    this.trackVoice(0.85);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.8);
    gain.gain.setValueAtTime(0.1, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.82);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.84);
  }

  playKillCamWhoosh(): void {
    if (!this.canSpawnVoice('killcam', 300)) return;
    const ctx = this.unlock();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    this.trackVoice(0.4);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(65, now + 0.36);
    gain.gain.setValueAtTime(0.32, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.39);
  }

  playExplosion(radius: number): void {
    if (!this.canSpawnVoice('explosion', 55)) return;
    const ctx = this.unlock();
    if (!ctx || !this.masterGain) return;
    const sampleKey: SampleKey = radius >= 52 ? 'explosion_big' : 'explosion_small';
    const gainScale = radius >= 75 ? 0.92 : radius >= 42 ? 0.76 : 0.58;
    if (this.playSample(sampleKey, gainScale, 0.09, radius >= 75 ? 0.92 : 1.04)) {
      return;
    }
    const noiseBuffer = this.getNoiseBuffer(ctx);
    const now = ctx.currentTime;
    const size = radius >= 75 ? 'massive' : radius >= 42 ? 'medium' : 'small';
    const dur = size === 'massive' ? 1.1 : size === 'medium' ? 0.65 : 0.38;
    this.trackVoice(dur);

    // 1. Low-pass filtered white noise burst
    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(
      size === 'massive' ? 950 : size === 'medium' ? 1300 : 1800,
      now,
    );
    filter.frequency.exponentialRampToValueAtTime(110, now + dur);

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(size === 'massive' ? 0.85 : 0.55, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.masterGain);
    noise.start(now);
    noise.stop(now + dur);

    // 2. Sub-bass sine drop
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(
      this.pitchJitter(size === 'massive' ? 120 : 150),
      now,
    );
    osc.frequency.exponentialRampToValueAtTime(28, now + dur * 0.85);

    const oGain = ctx.createGain();
    oGain.gain.setValueAtTime(size === 'massive' ? 0.9 : 0.6, now);
    oGain.gain.exponentialRampToValueAtTime(0.001, now + dur * 0.9);

    osc.connect(oGain);
    oGain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + dur);
  }

  playWeaponFire(weaponId: WeaponId): void {
    const ctx = this.unlock();
    if (!ctx || !this.masterGain) return;
    if (weaponId !== 'hydro_pump') {
      const rate = weaponId === 'shadow_ball' ? 1.18 : weaponId === 'draco_meteor' ? 0.88 : 1.0;
      if (this.playSample('fire', 0.68, 0.08, rate)) {
        return;
      }
    }
    const now = ctx.currentTime;

    if (weaponId === 'hydro_pump') {
      // Pressurized water jet whoosh
      if (!this.noiseBuffer) return;
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1400, now);
      bp.frequency.exponentialRampToValueAtTime(520, now + 0.35);
      bp.Q.value = 2.5;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.5, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
      src.connect(bp);
      bp.connect(g);
      g.connect(this.masterGain);
      src.start(now);
      src.stop(now + 0.35);
      return;
    }

    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = weaponId === 'shadow_ball' ? 'triangle' : 'sawtooth';
    const startF = weaponId === 'shadow_ball' ? 420 : 280;
    osc.frequency.setValueAtTime(this.pitchJitter(startF), now);
    osc.frequency.exponentialRampToValueAtTime(75, now + 0.24);
    g.gain.setValueAtTime(0.35, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.25);
  }

  playBounce(): void {
    const ctx = this.unlock();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(this.pitchJitter(680, 0.12), now);
    osc.frequency.exponentialRampToValueAtTime(340, now + 0.08);
    g.gain.setValueAtTime(0.28, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  playJump(): void {
    const ctx = this.unlock();
    if (!ctx || !this.masterGain) return;
    if (this.playSample('jump', 0.55, 0.1, 1.0)) {
      return;
    }
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(260, now);
    osc.frequency.exponentialRampToValueAtTime(640, now + 0.13);
    g.gain.setValueAtTime(0.24, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  playSplash(isLava: boolean, withScream: boolean): void {
    const ctx = this.unlock();
    if (!ctx || !this.masterGain) return;
    if (!isLava && this.playSample('splash', 0.72, 0.09, 1.0)) {
      if (withScream) {
        const now = ctx.currentTime;
        const osc = ctx.createOscillator();
        const sg = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(980, now);
        osc.frequency.exponentialRampToValueAtTime(420, now + 0.42);
        sg.gain.setValueAtTime(0.18, now);
        sg.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
        osc.connect(sg);
        sg.connect(this.masterGain);
        osc.start(now);
        osc.stop(now + 0.46);
      }
      return;
    }
    if (!this.noiseBuffer) return;
    const now = ctx.currentTime;

    // Splash / Sizzle noise
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const flt = ctx.createBiquadFilter();
    flt.type = isLava ? 'highpass' : 'bandpass';
    flt.frequency.setValueAtTime(isLava ? 1800 : 750, now);
    flt.frequency.exponentialRampToValueAtTime(isLava ? 600 : 280, now + 0.55);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.45, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
    src.connect(flt);
    flt.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.56);

    // Classic Worms comical high-pitched falling scream!
    if (withScream) {
      const osc = ctx.createOscillator();
      const sg = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(980, now);
      osc.frequency.exponentialRampToValueAtTime(420, now + 0.42);
      sg.gain.setValueAtTime(0.18, now);
      sg.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
      osc.connect(sg);
      sg.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.46);
    }
  }

  playHolyChoir(): void {
    const ctx = this.unlock();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    // Epic synthesized major choir chord ("Hallelujah!")
    const freqs = [261.63, 329.63, 392.0, 523.25, 659.25];
    for (const f of freqs) {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, now);
      const flt = ctx.createBiquadFilter();
      flt.type = 'lowpass';
      flt.frequency.value = 1600;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.13, now + 0.2);
      g.gain.setValueAtTime(0.13, now + 0.85);
      g.gain.exponentialRampToValueAtTime(0.001, now + 1.2);
      osc.connect(flt);
      flt.connect(g);
      g.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 1.22);
    }
  }

  playCountdownBeep(secondsLeft: number): void {
    const ctx = this.unlock();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(secondsLeft <= 1 ? 1040 : 780, now);
    g.gain.setValueAtTime(0.16, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  playPickup(): void {
    const ctx = this.unlock();
    if (!ctx || !this.masterGain) return;
    if (this.playSample('pickup', 0.65, 0.05, 1.0)) {
      return;
    }
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, now + idx * 0.065);
      g.gain.setValueAtTime(0.22, now + idx * 0.065);
      g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.065 + 0.16);
      osc.connect(g);
      g.connect(this.masterGain!);
      osc.start(now + idx * 0.065);
      osc.stop(now + idx * 0.065 + 0.17);
    });
  }

  playVictoryFanfare(): void {
    const ctx = this.unlock();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    const melody = [
      { f: 523.25, t: 0, d: 0.14 },
      { f: 659.25, t: 0.14, d: 0.14 },
      { f: 783.99, t: 0.28, d: 0.14 },
      { f: 1046.5, t: 0.44, d: 0.45 },
      { f: 783.99, t: 0.9, d: 0.14 },
      { f: 1046.5, t: 1.06, d: 0.65 },
    ];
    for (const n of melody) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(n.f, now + n.t);
      g.gain.setValueAtTime(0.26, now + n.t);
      g.gain.exponentialRampToValueAtTime(0.001, now + n.t + n.d);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now + n.t);
      osc.stop(now + n.t + n.d + 0.02);
    }
  }

  playTeleport(): void {
    const ctx = this.unlock();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(320, now);
    osc.frequency.exponentialRampToValueAtTime(1450, now + 0.28);
    g.gain.setValueAtTime(0.26, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.32);
  }

  playMeleeWhack(): void {
    const ctx = this.unlock();
    if (!ctx || !this.masterGain) return;
    if (this.playSample('hit', 0.8, 0.09, 1.0)) {
      return;
    }
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(65, now + 0.14);
    g.gain.setValueAtTime(0.4, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  playDigTick(): void {
    const ctx = this.unlock();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(this.pitchJitter(145, 0.15), now);
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  playLightningZap(): void {
    const ctx = this.unlock();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(1350, now);
    osc.frequency.exponentialRampToValueAtTime(240, now + 0.2);
    g.gain.setValueAtTime(0.25, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.24);
  }

  playChargeUp(duration: number): void {
    const ctx = this.unlock();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(180, now);
    osc.frequency.exponentialRampToValueAtTime(1180, now + duration);
    g.gain.setValueAtTime(0.18, now);
    g.gain.linearRampToValueAtTime(0.32, now + duration);
    g.gain.exponentialRampToValueAtTime(0.001, now + duration + 0.05);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + duration + 0.06);
  }

  playHyperBeamFire(): void {
    this.playExplosion(90);
    const ctx = this.unlock();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(90, now + 0.55);
    g.gain.setValueAtTime(0.35, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.58);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.6);
  }

  playVineSnap(): void {
    const ctx = this.unlock();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(860, now + 0.09);
    g.gain.setValueAtTime(0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  playMineBeep(): void {
    const ctx = this.unlock();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    for (let i = 0; i < 3; i++) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(1180, now + i * 0.18);
      g.gain.setValueAtTime(0.16, now + i * 0.18);
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.18 + 0.09);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now + i * 0.18);
      osc.stop(now + i * 0.18 + 0.1);
    }
  }

  playSuddenDeathAlarm(): void {
    const ctx = this.unlock();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    for (let i = 0; i < 2; i++) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(440, now + i * 0.36);
      osc.frequency.linearRampToValueAtTime(620, now + i * 0.36 + 0.25);
      g.gain.setValueAtTime(0.22, now + i * 0.36);
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.36 + 0.32);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now + i * 0.36);
      osc.stop(now + i * 0.36 + 0.34);
    }
  }
}

export const soundEngine = new SoundEngine();
