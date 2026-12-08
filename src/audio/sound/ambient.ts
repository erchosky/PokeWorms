import type { SoundEngine } from '../SoundEngine';
import * as loadSys from './sampleLoading';

export function setBiomeAmbient(
  audioEngine: SoundEngine,
  biomeId: string | null,
  weather?: string,
  timeOfDay?: string,
): void {
  if (typeof window === 'undefined') return;
  if (!biomeId) {
    stopAmbient(audioEngine);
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
  audioEngine.ambientWanted = target;
  if (audioEngine.ambientName === target && audioEngine.ambientSource) {
    applyAmbientGain(audioEngine);
    return;
  }
  stopAmbientNodes(audioEngine);
  const ctx = audioEngine.unlock();
  if (!ctx || !audioEngine.masterGain) return;
  const startIfStillWanted = () => {
    if (audioEngine.ambientWanted !== target || audioEngine.ambientName === target) return;
    const buffer = audioEngine.wavBuffers.get(target);
    if (!buffer || !audioEngine.ctx || !audioEngine.masterGain) return;
    stopAmbientNodes(audioEngine);
    // Web Audio loop routed through masterGain: the SFX slider (and mute) works on iPhone too,
    // and the decoded buffer is reused instead of creating a new <audio> per match.
    const src = audioEngine.ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const gain = audioEngine.ctx.createGain();
    gain.gain.value = 0;
    src.connect(gain);
    gain.connect(audioEngine.masterGain);
    src.start();
    gain.gain.setTargetAtTime(0.14, audioEngine.ctx.currentTime, 0.6);
    audioEngine.ambientSource = src;
    audioEngine.ambientGain = gain;
    audioEngine.ambientName = target;
  };
  if (audioEngine.wavBuffers.has(target)) {
    startIfStillWanted();
  } else {
    audioEngine.pinnedWavs.add(target);
    loadSys.ensureWavLoaded(audioEngine, target, undefined, true);
    awaitAmbient(audioEngine, target, startIfStillWanted);
  }
}

/** Polls briefly for a just-requested ambient buffer (ambients may start late without harm). */
export function awaitAmbient(
  audioEngine: SoundEngine,
  target: string,
  start: () => void,
  tries: number = 0,
): void {
  if (typeof window === 'undefined') return;
  window.setTimeout(() => {
    if (audioEngine.ambientWanted !== target) return;
    if (audioEngine.wavBuffers.has(target)) start();
    else if (tries < 60) awaitAmbient(audioEngine, target, start, tries + 1);
  }, 250);
}

export function applyAmbientGain(audioEngine: SoundEngine): void {
  if (audioEngine.ambientGain && audioEngine.ctx) {
    audioEngine.ambientGain.gain.setTargetAtTime(0.14, audioEngine.ctx.currentTime, 0.2);
  }
}

export function stopAmbientNodes(audioEngine: SoundEngine): void {
  if (audioEngine.ambientSource) {
    try {
      audioEngine.ambientSource.stop();
    } catch {
      // Already stopped
    }
    audioEngine.ambientSource.disconnect();
  }
  audioEngine.ambientGain?.disconnect();
  audioEngine.ambientSource = null;
  audioEngine.ambientGain = null;
  audioEngine.ambientName = null;
}

export function stopAmbient(audioEngine: SoundEngine): void {
  audioEngine.ambientWanted = null;
  stopAmbientNodes(audioEngine);
}

export function stopBiomeAmbient(audioEngine: SoundEngine): void {
  stopAmbient(audioEngine);
}
