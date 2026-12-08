import { getPublicAssetUrl } from '../../renderer/AssetLoader';
import {
  SampleKey,
  SAMPLE_FILES,
  CORE_PRELOAD_WAVS,
  SFX_CACHE_BUDGET_BYTES,
  PLAY_WHEN_READY_WINDOW_MS,
  SFX_RETRY_DELAYS_MS,
  SFX_LOAD_CONCURRENCY,
  MATCH_GAMEPLAY_SFX,
  trimTrailingSilence,
} from './soundConfig';
import type { SoundEngine } from '../SoundEngine';

export function bufferBytes(buf: AudioBuffer): number {
  return buf.length * buf.numberOfChannels * 4;
}

export function preloadSamples(audioEngine: SoundEngine, ctx: AudioContext): void {
  if (audioEngine.samplesRequested || typeof fetch === 'undefined') return;
  audioEngine.samplesRequested = true;
  for (const [key, relPath] of Object.entries(SAMPLE_FILES) as [SampleKey, string][]) {
    const url = getPublicAssetUrl(relPath);
    fetch(url)
      .then((res) => (res.ok ? res.arrayBuffer() : null))
      .then((buf) => (buf ? ctx.decodeAudioData(buf.slice(0)) : null))
      .then((decoded) => {
        if (decoded) {
          audioEngine.sampleBuffers.set(key, decoded);
        }
      })
      .catch(() => {
        // Graceful fallback to procedural synth if sample fails to load
      });
  }
  for (const wavName of CORE_PRELOAD_WAVS) {
    ensureWavLoaded(audioEngine, wavName);
  }
  // A match may have requested its sound set before the first user gesture created the context
  for (const wavName of audioEngine.pinnedWavs) {
    ensureWavLoaded(audioEngine, wavName);
  }
  if (typeof window !== 'undefined') {
    // Coming back online: retry anything that failed during the outage immediately
    window.addEventListener('online', () => resetFailedSounds(audioEngine));
  }
}

export function storeWavBuffer(audioEngine: SoundEngine, name: string, decoded: AudioBuffer): void {
  const prev = audioEngine.wavBuffers.get(name);
  if (prev) audioEngine.wavBytes -= bufferBytes(prev);
  audioEngine.wavBuffers.delete(name);
  audioEngine.wavBuffers.set(name, decoded);
  audioEngine.wavBytes += bufferBytes(decoded);
  // Evict least-recently-used sounds (never the ones pinned for the current match) until under budget
  if (audioEngine.wavBytes > SFX_CACHE_BUDGET_BYTES) {
    for (const key of Array.from(audioEngine.wavBuffers.keys())) {
      if (audioEngine.wavBytes <= SFX_CACHE_BUDGET_BYTES) break;
      if (key === name || audioEngine.pinnedWavs.has(key)) continue;
      const buf = audioEngine.wavBuffers.get(key);
      if (buf) audioEngine.wavBytes -= bufferBytes(buf);
      audioEngine.wavBuffers.delete(key);
    }
  }
}

export function pumpWavQueue(audioEngine: SoundEngine): void {
  while (audioEngine.wavActiveLoads < SFX_LOAD_CONCURRENCY && audioEngine.wavQueue.length > 0) {
    const name = audioEngine.wavQueue.shift()!;
    if (audioEngine.wavBuffers.has(name)) continue;
    startWavFetch(audioEngine, name);
  }
}

export function startWavFetch(audioEngine: SoundEngine, name: string): void {
  const ctx = audioEngine.ctx;
  if (!ctx) {
    audioEngine.wavLoading.delete(name);
    return;
  }
  audioEngine.wavActiveLoads++;
  const url = getPublicAssetUrl(`audio/sfx/${name}.mp3`);
  const finish = () => {
    audioEngine.wavActiveLoads = Math.max(0, audioEngine.wavActiveLoads - 1);
    audioEngine.wavLoading.delete(name);
    pumpWavQueue(audioEngine);
  };
  fetch(url)
    .then((res) => (res.ok ? res.arrayBuffer() : Promise.reject(new Error(`HTTP ${res.status}`))))
    .then((buf) => ctx.decodeAudioData(buf.slice(0)))
    .then((decodedRaw) => {
      audioEngine.wavFailCount.delete(name);
      audioEngine.wavRetryAt.delete(name);
      // Ambients loop seamlessly over their full length; one-shots drop their padded silent tail
      const decoded = name.startsWith('ambient_') ? decodedRaw : trimTrailingSilence(ctx, decodedRaw);
      storeWavBuffer(audioEngine, name, decoded);
      const pending = audioEngine.wavOnReady.get(name);
      audioEngine.wavOnReady.delete(name);
      finish();
      if (pending && audioEngine.nowMs() - pending.requestedAt <= PLAY_WHEN_READY_WINDOW_MS) {
        pending.play();
      }
    })
    .catch(() => {
      const fails = (audioEngine.wavFailCount.get(name) ?? 0) + 1;
      audioEngine.wavFailCount.set(name, fails);
      const delay = SFX_RETRY_DELAYS_MS[Math.min(fails - 1, SFX_RETRY_DELAYS_MS.length - 1)];
      audioEngine.wavRetryAt.set(name, audioEngine.nowMs() + delay);
      audioEngine.wavOnReady.delete(name);
      finish();
    });
}

/** Clears failure back-off so sounds that failed during a network blip are retried right away. */
export function resetFailedSounds(audioEngine: SoundEngine): void {
  audioEngine.wavFailCount.clear();
  audioEngine.wavRetryAt.clear();
}

export function ensureWavLoaded(
  audioEngine: SoundEngine,
  name: string,
  onReady?: () => void,
  priority: boolean = false,
): void {
  if (!audioEngine.ctx || typeof fetch === 'undefined') return;
  if (audioEngine.wavBuffers.has(name)) {
    onReady?.();
    return;
  }
  if (onReady) {
    audioEngine.wavOnReady.set(name, { requestedAt: audioEngine.nowMs(), play: onReady });
  }
  if (audioEngine.wavLoading.has(name)) {
    if (priority) {
      // Bump an already-queued sound to the front so a sound the game needs NOW isn't stuck behind preloads
      const idx = audioEngine.wavQueue.indexOf(name);
      if (idx > 0) {
        audioEngine.wavQueue.splice(idx, 1);
        audioEngine.wavQueue.unshift(name);
      }
    }
    return;
  }
  const retryAt = audioEngine.wavRetryAt.get(name);
  if (retryAt !== undefined && audioEngine.nowMs() < retryAt) return;
  audioEngine.wavLoading.add(name);
  if (priority) audioEngine.wavQueue.unshift(name);
  else audioEngine.wavQueue.push(name);
  pumpWavQueue(audioEngine);
}

/**
 * Preloads (and pins against eviction) every sound a match can need: core SFX, weapons, items,
 * the participating Poké-Worms' cries and the biome ambient, so first uses are never silent.
 */
export function preloadMatchSounds(audioEngine: SoundEngine, names: readonly string[]): void {
  audioEngine.pinnedWavs = new Set([...CORE_PRELOAD_WAVS, ...names]);
  // Each new match gets a fresh chance for sounds that failed earlier in the session
  resetFailedSounds(audioEngine);
  if (!audioEngine.ctx) return;
  for (const name of audioEngine.pinnedWavs) ensureWavLoaded(audioEngine, name);
}

/** Preloads & pins every gameplay sound plus the cries of all Poké-Worms in the current match. */
export function preloadCries(audioEngine: SoundEngine, skinIds: readonly string[]): void {
  preloadMatchSounds(audioEngine, [...MATCH_GAMEPLAY_SFX, ...skinIds.map((id) => `cry_${id}`)]);
}
