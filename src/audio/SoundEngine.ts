import { PokemonSkinId } from '../data/pokemonSkins';
import { WeaponId } from '../data/weapons';
import { EngineEvent } from '../engine/types';
import { narratorEngine } from './NarratorEngine';
import { SampleKey } from './sound/soundConfig';
import * as loadSys from './sound/sampleLoading';
import * as ambientSys from './sound/ambient';
import * as eventSys from './sound/engineEvents';
import * as synthSys from './sound/synthEffects';
export { MATCH_GAMEPLAY_SFX } from './sound/soundConfig';

/**
 * Hybrid Web Audio sound engine with positional stereo panning:
 * - Loads compressed mono `.mp3` SFX from `public/audio/sfx/` (preloaded per match, memory-budgeted LRU, retried on failure).
 * - Routes spatial game events through `StereoPannerNode` based on camera X and viewport width.
 * - Supports terrain-aware footsteps, elemental abilities, UI/online audio, low-HP heartbeat, and biome ambients.
 */
export class SoundEngine {
  ctx: AudioContext | null = null;
  masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  noiseBuffer: AudioBuffer | null = null;
  sampleBuffers = new Map<SampleKey, AudioBuffer>();
  wavBuffers = new Map<string, AudioBuffer>();
  wavBytes: number = 0;
  wavLoading = new Set<string>();
  wavFailCount = new Map<string, number>();
  wavRetryAt = new Map<string, number>();
  wavOnReady = new Map<string, { requestedAt: number; play: () => void }>();
  wavQueue: string[] = [];
  wavActiveLoads: number = 0;
  pinnedWavs = new Set<string>();
  samplesRequested: boolean = false;
  sfxVolume: number = 0.72;
  private unlocked: boolean = false;
  private voiceEndTimes: number[] = [];
  private readonly maxVoices: number = 14;
  private lastPlayedAt = new Map<string, number>();
  private listenerCameraX: number = 1200;
  private listenerViewportW: number = 1280;
  ambientSource: AudioBufferSourceNode | null = null;
  ambientGain: GainNode | null = null;
  ambientName: string | null = null;
  ambientWanted: string | null = null;

  private pruneExpiredVoices(nowMs: number): void {
    let write = 0;
    for (let i = 0; i < this.voiceEndTimes.length; i++) {
      if (this.voiceEndTimes[i] > nowMs) {
        this.voiceEndTimes[write++] = this.voiceEndTimes[i];
      }
    }
    this.voiceEndTimes.length = write;
  }

  canSpawnVoice(tag: string, minGapMs: number = 35): boolean {
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this.pruneExpiredVoices(nowMs);
    if (this.voiceEndTimes.length >= this.maxVoices) return false;
    const prev = this.lastPlayedAt.get(tag) ?? 0;
    if (nowMs - prev < minGapMs) return false;
    this.lastPlayedAt.set(tag, nowMs);
    return true;
  }

  trackVoice(durationSec: number): void {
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
    loadSys.preloadSamples(this, this.ctx);
    return this.ctx;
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

  nowMs(): number {
    return typeof performance !== 'undefined' ? performance.now() : Date.now();
  }

  /** Clears failure back-off so sounds that failed during a network blip are retried right away. */
  resetFailedSounds(): void {
    return loadSys.resetFailedSounds(this);
  }

  /**
   * Preloads (and pins against eviction) every sound a match can need: core SFX, weapons, items,
   * the participating Poké-Worms' cries and the biome ambient, so first uses are never silent.
   */
  preloadMatchSounds(names: readonly string[]): void {
    return loadSys.preloadMatchSounds(this, names);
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
      loadSys.ensureWavLoaded(this,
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
      for (const v of variants) if (!this.wavBuffers.has(v)) loadSys.ensureWavLoaded(this, v);
      const picked = loaded[Math.floor(Math.random() * loaded.length)];
      return this.playWav(picked, opts);
    }
    // Nothing decoded yet: request the primary variant (played late only if the caller has no fallback)
    for (const v of variants.slice(1)) loadSys.ensureWavLoaded(this, v);
    return this.playWav(variants[0], opts);
  }

  tryPlayWav(name: string, opts: Parameters<SoundEngine['playWav']>[1]): boolean {
    return this.playWav(name, { ...opts, noDefer: true });
  }

  tryPlayVariantWav(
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
    return loadSys.preloadCries(this, skinIds);
  }

  playSample(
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
        synthSys.playVictoryFanfare(this);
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

  // UI feedback is only useful in the same instant as the tap: never play it late (noDefer)
  playUiHover(): void {
    this.playWav('ui_hover', { gain: 0.22, jitter: 0.03, minGapMs: 55, noDefer: true });
  }

  playUiClick(): void {
    if (this.playVariantWav(['ui_click', 'ui_click_b'], { gain: 0.42, jitter: 0.02, minGapMs: 45, noDefer: true })) return;
    synthSys.playUiClickFallback(this);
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
    return ambientSys.setBiomeAmbient(this, biomeId, weather, timeOfDay);
  }

  stopAmbient(): void {
    return ambientSys.stopAmbient(this);
  }

  stopBiomeAmbient(): void {
    return ambientSys.stopBiomeAmbient(this);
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

  getNoiseBuffer(ctx: AudioContext): AudioBuffer {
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

  pitchJitter(base: number, pct: number = 0.08): number {
    return base * (1 + (Math.random() * 2 - 1) * pct);
  }

  handleEngineEvent(event: EngineEvent): void {
    return eventSys.handleEngineEvent(this, event);
  }

  playEvolutionChime(): void {
    return synthSys.playEvolutionChime(this);
  }

  playComboSpark(): void {
    return synthSys.playComboSpark(this);
  }

  playWormVoice(charCount: number = 10): void {
    return synthSys.playWormVoice(this, charCount);
  }

  playWormThud(): void {
    return synthSys.playWormThud(this);
  }

  playKoFuse(): void {
    return synthSys.playKoFuse(this);
  }

  playKillCamWhoosh(): void {
    return synthSys.playKillCamWhoosh(this);
  }

  playExplosion(radius: number): void {
    return synthSys.playExplosion(this, radius);
  }

  playWeaponFire(weaponId: WeaponId): void {
    return synthSys.playWeaponFire(this, weaponId);
  }

  playBounce(): void {
    return synthSys.playBounce(this);
  }

  playJump(): void {
    return synthSys.playJump(this);
  }

  playSplash(isLava: boolean, withScream: boolean): void {
    return synthSys.playSplash(this, isLava, withScream);
  }

  playHolyChoir(): void {
    return synthSys.playHolyChoir(this);
  }

  playCountdownBeep(secondsLeft: number): void {
    return synthSys.playCountdownBeep(this, secondsLeft);
  }

  playPickup(): void {
    return synthSys.playPickup(this);
  }

  playVictoryFanfare(): void {
    return synthSys.playVictoryFanfare(this);
  }

  playTeleport(): void {
    return synthSys.playTeleport(this);
  }

  playMeleeWhack(): void {
    return synthSys.playMeleeWhack(this);
  }

  playDigTick(): void {
    return synthSys.playDigTick(this);
  }

  playLightningZap(): void {
    return synthSys.playLightningZap(this);
  }

  playChargeUp(duration: number): void {
    return synthSys.playChargeUp(this, duration);
  }

  playHyperBeamFire(): void {
    return synthSys.playHyperBeamFire(this);
  }

  playVineSnap(): void {
    return synthSys.playVineSnap(this);
  }

  playMineBeep(): void {
    return synthSys.playMineBeep(this);
  }

  playSuddenDeathAlarm(): void {
    return synthSys.playSuddenDeathAlarm(this);
  }
}

export const soundEngine = new SoundEngine();
