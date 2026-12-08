import { WeaponId } from '../../data/weapons';
import { SampleKey } from './soundConfig';
import type { SoundEngine } from '../SoundEngine';

/** Immediate feedback while the first UI samples are still downloading. */
export function playUiClickFallback(audioEngine: SoundEngine): void {
  const { ctx, masterGain, sfxVolume } = audioEngine;
  if (!ctx || !masterGain || sfxVolume <= 0.01 || !audioEngine.canSpawnVoice('ui_click_fallback', 45)) return;

  const now = ctx.currentTime;
  const oscillator = ctx.createOscillator();
  const gain = ctx.createGain();
  oscillator.type = 'triangle';
  oscillator.frequency.setValueAtTime(740, now);
  oscillator.frequency.exponentialRampToValueAtTime(350, now + 0.04);
  gain.gain.setValueAtTime(0.13, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
  oscillator.connect(gain);
  gain.connect(masterGain);
  oscillator.start(now);
  oscillator.stop(now + 0.04);
  audioEngine.trackVoice(0.04);
}

export function playEvolutionChime(audioEngine: SoundEngine): void {
  const ctx = audioEngine.unlock();
  if (!ctx || !audioEngine.masterGain) return;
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
    gain.connect(audioEngine.masterGain!);
    osc.start(now + i * 0.065);
    osc.stop(now + i * 0.065 + 0.3);
  });
}

export function playComboSpark(audioEngine: SoundEngine): void {
  const ctx = audioEngine.unlock();
  if (!ctx || !audioEngine.masterGain) return;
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
    gain.connect(audioEngine.masterGain!);
    osc.start(now + i * 0.045);
    osc.stop(now + i * 0.045 + 0.22);
  });
}

export function playWormVoice(audioEngine: SoundEngine, charCount: number = 10): void {
  if (!audioEngine.canSpawnVoice('voice', 180)) return;
  const ctx = audioEngine.unlock();
  if (!ctx || !audioEngine.masterGain) return;
  if (audioEngine.playSample('voice', 0.48, 0.14, charCount > 24 ? 0.96 : 1.06)) {
    return;
  }
  const now = ctx.currentTime;
  // Worms-style high-pitched playful gibberish chirps!
  const syllables = Math.min(4, Math.max(2, Math.round(charCount / 6)));
  audioEngine.trackVoice(syllables * 0.09);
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
    gain.connect(audioEngine.masterGain);
    osc.start(t0);
    osc.stop(t0 + 0.072);
  }
}

export function playWormThud(audioEngine: SoundEngine): void {
  if (!audioEngine.canSpawnVoice('thud', 75)) return;
  const ctx = audioEngine.unlock();
  if (!ctx || !audioEngine.masterGain) return;
  const now = ctx.currentTime;
  audioEngine.trackVoice(0.14);
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(audioEngine.pitchJitter(160, 0.15), now);
  osc.frequency.exponentialRampToValueAtTime(52, now + 0.11);
  gain.gain.setValueAtTime(0.28, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
  osc.connect(gain);
  gain.connect(audioEngine.masterGain);
  osc.start(now);
  osc.stop(now + 0.13);
}

export function playKoFuse(audioEngine: SoundEngine): void {
  if (!audioEngine.canSpawnVoice('kofuse', 200)) return;
  const ctx = audioEngine.unlock();
  if (!ctx || !audioEngine.masterGain) return;
  const now = ctx.currentTime;
  audioEngine.trackVoice(0.85);
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(340, now);
  osc.frequency.exponentialRampToValueAtTime(880, now + 0.8);
  gain.gain.setValueAtTime(0.1, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.82);
  osc.connect(gain);
  gain.connect(audioEngine.masterGain);
  osc.start(now);
  osc.stop(now + 0.84);
}

export function playKillCamWhoosh(audioEngine: SoundEngine): void {
  if (!audioEngine.canSpawnVoice('killcam', 300)) return;
  const ctx = audioEngine.unlock();
  if (!ctx || !audioEngine.masterGain) return;
  const now = ctx.currentTime;
  audioEngine.trackVoice(0.4);
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(220, now);
  osc.frequency.exponentialRampToValueAtTime(65, now + 0.36);
  gain.gain.setValueAtTime(0.32, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
  osc.connect(gain);
  gain.connect(audioEngine.masterGain);
  osc.start(now);
  osc.stop(now + 0.39);
}

export function playExplosion(audioEngine: SoundEngine, radius: number): void {
  if (!audioEngine.canSpawnVoice('explosion', 55)) return;
  const ctx = audioEngine.unlock();
  if (!ctx || !audioEngine.masterGain) return;
  const sampleKey: SampleKey = radius >= 52 ? 'explosion_big' : 'explosion_small';
  const gainScale = radius >= 75 ? 0.92 : radius >= 42 ? 0.76 : 0.58;
  if (audioEngine.playSample(sampleKey, gainScale, 0.09, radius >= 75 ? 0.92 : 1.04)) {
    return;
  }
  const noiseBuffer = audioEngine.getNoiseBuffer(ctx);
  const now = ctx.currentTime;
  const size = radius >= 75 ? 'massive' : radius >= 42 ? 'medium' : 'small';
  const dur = size === 'massive' ? 1.1 : size === 'medium' ? 0.65 : 0.38;
  audioEngine.trackVoice(dur);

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
  nGain.connect(audioEngine.masterGain);
  noise.start(now);
  noise.stop(now + dur);

  // 2. Sub-bass sine drop
  const osc = ctx.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(
    audioEngine.pitchJitter(size === 'massive' ? 120 : 150),
    now,
  );
  osc.frequency.exponentialRampToValueAtTime(28, now + dur * 0.85);

  const oGain = ctx.createGain();
  oGain.gain.setValueAtTime(size === 'massive' ? 0.9 : 0.6, now);
  oGain.gain.exponentialRampToValueAtTime(0.001, now + dur * 0.9);

  osc.connect(oGain);
  oGain.connect(audioEngine.masterGain);
  osc.start(now);
  osc.stop(now + dur);
}

export function playWeaponFire(audioEngine: SoundEngine, weaponId: WeaponId): void {
  const ctx = audioEngine.unlock();
  if (!ctx || !audioEngine.masterGain) return;
  if (weaponId !== 'hydro_pump') {
    const rate = weaponId === 'shadow_ball' ? 1.18 : weaponId === 'draco_meteor' ? 0.88 : 1.0;
    if (audioEngine.playSample('fire', 0.68, 0.08, rate)) {
      return;
    }
  }
  const now = ctx.currentTime;

  if (weaponId === 'hydro_pump') {
    // Pressurized water jet whoosh
    if (!audioEngine.noiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = audioEngine.noiseBuffer;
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
    g.connect(audioEngine.masterGain);
    src.start(now);
    src.stop(now + 0.35);
    return;
  }

  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = weaponId === 'shadow_ball' ? 'triangle' : 'sawtooth';
  const startF = weaponId === 'shadow_ball' ? 420 : 280;
  osc.frequency.setValueAtTime(audioEngine.pitchJitter(startF), now);
  osc.frequency.exponentialRampToValueAtTime(75, now + 0.24);
  g.gain.setValueAtTime(0.35, now);
  g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
  osc.connect(g);
  g.connect(audioEngine.masterGain);
  osc.start(now);
  osc.stop(now + 0.25);
}

export function playBounce(audioEngine: SoundEngine): void {
  const ctx = audioEngine.unlock();
  if (!ctx || !audioEngine.masterGain) return;
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(audioEngine.pitchJitter(680, 0.12), now);
  osc.frequency.exponentialRampToValueAtTime(340, now + 0.08);
  g.gain.setValueAtTime(0.28, now);
  g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
  osc.connect(g);
  g.connect(audioEngine.masterGain);
  osc.start(now);
  osc.stop(now + 0.1);
}

export function playJump(audioEngine: SoundEngine): void {
  const ctx = audioEngine.unlock();
  if (!ctx || !audioEngine.masterGain) return;
  if (audioEngine.playSample('jump', 0.55, 0.1, 1.0)) {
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
  g.connect(audioEngine.masterGain);
  osc.start(now);
  osc.stop(now + 0.15);
}

export function playSplash(audioEngine: SoundEngine, isLava: boolean, withScream: boolean): void {
  const ctx = audioEngine.unlock();
  if (!ctx || !audioEngine.masterGain) return;
  if (!isLava && audioEngine.playSample('splash', 0.72, 0.09, 1.0)) {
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
      sg.connect(audioEngine.masterGain);
      osc.start(now);
      osc.stop(now + 0.46);
    }
    return;
  }
  if (!audioEngine.noiseBuffer) return;
  const now = ctx.currentTime;

  // Splash / Sizzle noise
  const src = ctx.createBufferSource();
  src.buffer = audioEngine.noiseBuffer;
  const flt = ctx.createBiquadFilter();
  flt.type = isLava ? 'highpass' : 'bandpass';
  flt.frequency.setValueAtTime(isLava ? 1800 : 750, now);
  flt.frequency.exponentialRampToValueAtTime(isLava ? 600 : 280, now + 0.55);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.45, now);
  g.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
  src.connect(flt);
  flt.connect(g);
  g.connect(audioEngine.masterGain);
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
    sg.connect(audioEngine.masterGain);
    osc.start(now);
    osc.stop(now + 0.46);
  }
}

export function playHolyChoir(audioEngine: SoundEngine): void {
  const ctx = audioEngine.unlock();
  if (!ctx || !audioEngine.masterGain) return;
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
    g.connect(audioEngine.masterGain);
    osc.start(now);
    osc.stop(now + 1.22);
  }
}

export function playCountdownBeep(audioEngine: SoundEngine, secondsLeft: number): void {
  const ctx = audioEngine.unlock();
  if (!ctx || !audioEngine.masterGain) return;
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = 'square';
  osc.frequency.setValueAtTime(secondsLeft <= 1 ? 1040 : 780, now);
  g.gain.setValueAtTime(0.16, now);
  g.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
  osc.connect(g);
  g.connect(audioEngine.masterGain);
  osc.start(now);
  osc.stop(now + 0.12);
}

export function playPickup(audioEngine: SoundEngine): void {
  const ctx = audioEngine.unlock();
  if (!ctx || !audioEngine.masterGain) return;
  if (audioEngine.playSample('pickup', 0.65, 0.05, 1.0)) {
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
    g.connect(audioEngine.masterGain!);
    osc.start(now + idx * 0.065);
    osc.stop(now + idx * 0.065 + 0.17);
  });
}

export function playVictoryFanfare(audioEngine: SoundEngine): void {
  const ctx = audioEngine.unlock();
  if (!ctx || !audioEngine.masterGain) return;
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
    g.connect(audioEngine.masterGain);
    osc.start(now + n.t);
    osc.stop(now + n.t + n.d + 0.02);
  }
}

export function playTeleport(audioEngine: SoundEngine): void {
  const ctx = audioEngine.unlock();
  if (!ctx || !audioEngine.masterGain) return;
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(320, now);
  osc.frequency.exponentialRampToValueAtTime(1450, now + 0.28);
  g.gain.setValueAtTime(0.26, now);
  g.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
  osc.connect(g);
  g.connect(audioEngine.masterGain);
  osc.start(now);
  osc.stop(now + 0.32);
}

export function playMeleeWhack(audioEngine: SoundEngine): void {
  const ctx = audioEngine.unlock();
  if (!ctx || !audioEngine.masterGain) return;
  if (audioEngine.playSample('hit', 0.8, 0.09, 1.0)) {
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
  g.connect(audioEngine.masterGain);
  osc.start(now);
  osc.stop(now + 0.17);
}

export function playDigTick(audioEngine: SoundEngine): void {
  const ctx = audioEngine.unlock();
  if (!ctx || !audioEngine.masterGain) return;
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(audioEngine.pitchJitter(145, 0.15), now);
  g.gain.setValueAtTime(0.14, now);
  g.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
  osc.connect(g);
  g.connect(audioEngine.masterGain);
  osc.start(now);
  osc.stop(now + 0.07);
}

export function playLightningZap(audioEngine: SoundEngine): void {
  const ctx = audioEngine.unlock();
  if (!ctx || !audioEngine.masterGain) return;
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(1350, now);
  osc.frequency.exponentialRampToValueAtTime(240, now + 0.2);
  g.gain.setValueAtTime(0.25, now);
  g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
  osc.connect(g);
  g.connect(audioEngine.masterGain);
  osc.start(now);
  osc.stop(now + 0.24);
}

export function playChargeUp(audioEngine: SoundEngine, duration: number): void {
  const ctx = audioEngine.unlock();
  if (!ctx || !audioEngine.masterGain) return;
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
  g.connect(audioEngine.masterGain);
  osc.start(now);
  osc.stop(now + duration + 0.06);
}

export function playHyperBeamFire(audioEngine: SoundEngine): void {
  playExplosion(audioEngine, 90);
  const ctx = audioEngine.unlock();
  if (!ctx || !audioEngine.masterGain) return;
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(520, now);
  osc.frequency.exponentialRampToValueAtTime(90, now + 0.55);
  g.gain.setValueAtTime(0.35, now);
  g.gain.exponentialRampToValueAtTime(0.001, now + 0.58);
  osc.connect(g);
  g.connect(audioEngine.masterGain);
  osc.start(now);
  osc.stop(now + 0.6);
}

export function playVineSnap(audioEngine: SoundEngine): void {
  const ctx = audioEngine.unlock();
  if (!ctx || !audioEngine.masterGain) return;
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(420, now);
  osc.frequency.exponentialRampToValueAtTime(860, now + 0.09);
  g.gain.setValueAtTime(0.22, now);
  g.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
  osc.connect(g);
  g.connect(audioEngine.masterGain);
  osc.start(now);
  osc.stop(now + 0.11);
}

export function playMineBeep(audioEngine: SoundEngine): void {
  const ctx = audioEngine.unlock();
  if (!ctx || !audioEngine.masterGain) return;
  const now = ctx.currentTime;
  for (let i = 0; i < 3; i++) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(1180, now + i * 0.18);
    g.gain.setValueAtTime(0.16, now + i * 0.18);
    g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.18 + 0.09);
    osc.connect(g);
    g.connect(audioEngine.masterGain);
    osc.start(now + i * 0.18);
    osc.stop(now + i * 0.18 + 0.1);
  }
}

export function playSuddenDeathAlarm(audioEngine: SoundEngine): void {
  const ctx = audioEngine.unlock();
  if (!ctx || !audioEngine.masterGain) return;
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
    g.connect(audioEngine.masterGain);
    osc.start(now + i * 0.36);
    osc.stop(now + i * 0.36 + 0.34);
  }
}
