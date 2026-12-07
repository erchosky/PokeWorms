import { WeaponId } from '../data/weapons';
import { EngineEvent } from '../engine/types';
import { getPublicAssetUrl } from '../renderer/AssetLoader';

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
  fire: 'audio/sfx/fire.mp3',
  explosion_big: 'audio/sfx/explosion_big.mp3',
  explosion_small: 'audio/sfx/explosion_small.mp3',
  jump: 'audio/sfx/jump.mp3',
  hit: 'audio/sfx/hit.mp3',
  splash: 'audio/sfx/splash.mp3',
  voice: 'audio/sfx/voice.mp3',
  pickup: 'audio/sfx/pickup.mp3',
};

/**
 * Hybrid Web Audio sound engine:
 * - Loads real mastered Foley/SFX MP3 buffers for the core combat sounds (fire, explosion, jump, hit, splash, voice, pickup).
 * - Falls back seamlessly to procedural synthesis when offline, headless, or before buffers finish decoding.
 * - Uses a master DynamicsCompressorNode to avoid clipping during multi-meteor explosions.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private sampleBuffers = new Map<SampleKey, AudioBuffer>();
  private samplesRequested: boolean = false;
  private sfxVolume: number = 0.72;
  private unlocked: boolean = false;
  private voiceEndTimes: number[] = [];
  private readonly maxVoices: number = 10;
  private lastPlayedAt = new Map<string, number>();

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
  }

  private playSample(key: SampleKey, gainVal: number = 0.75, rateJitter: number = 0.08, baseRate: number = 1.0): boolean {
    if (!this.ctx || !this.masterGain) return false;
    const buffer = this.sampleBuffers.get(key);
    if (!buffer) return false;
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = Math.max(0.5, Math.min(2.0, this.pitchJitter(baseRate, rateJitter)));
    const g = this.ctx.createGain();
    g.gain.value = gainVal;
    src.connect(g);
    g.connect(this.masterGain);
    src.start(this.ctx.currentTime);
    this.trackVoice(buffer.duration / src.playbackRate.value);
    return true;
  }

  suspend(): void {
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
    switch (event.type) {
      case 'explosion':
        this.playExplosion(event.radius ?? 45);
        break;
      case 'fire_weapon':
        this.playWeaponFire(event.weaponId ?? 'flamethrower');
        break;
      case 'bounce':
        this.playBounce();
        break;
      case 'jump':
        this.playJump();
        break;
      case 'splash':
        this.playSplash(Boolean(event.isLava), (event.intensity ?? 1) > 1.1);
        break;
      case 'holy_choir':
        this.playHolyChoir();
        break;
      case 'countdown_tick':
        this.playCountdownBeep(event.value ?? 3);
        break;
      case 'crate_pickup':
        this.playPickup();
        break;
      case 'victory':
        this.playVictoryFanfare();
        break;
      case 'teleport':
        this.playTeleport();
        break;
      case 'melee_hit':
        this.playMeleeWhack();
        break;
      case 'dig_tick':
        this.playDigTick();
        break;
      case 'lightning_strike':
        this.playLightningZap();
        break;
      case 'hyper_beam_charge':
        this.playChargeUp(0.8);
        break;
      case 'hyper_beam_fire':
        this.playHyperBeamFire();
        break;
      case 'vine_attach':
        this.playVineSnap();
        break;
      case 'mine_beep':
        this.playMineBeep();
        break;
      case 'sudden_death':
        this.playSuddenDeathAlarm();
        break;
      case 'speech_bubble':
        this.playWormVoice(event.text?.length ?? 8);
        break;
      case 'worm_bounce':
        this.playWormThud();
        break;
      case 'ko_countdown':
        this.playKoFuse();
        break;
      case 'kill_cam':
        this.playKillCamWhoosh();
        break;
      case 'evolution':
        this.playEvolutionChime();
        break;
      case 'combo':
        this.playComboSpark();
        break;
      case 'weather_change':
      case 'biome_event':
        this.playTeleport();
        break;
      case 'grudge':
      case 'item_trigger':
        this.playPickup();
        break;
      case 'legendary_event':
        this.playHolyChoir();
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
