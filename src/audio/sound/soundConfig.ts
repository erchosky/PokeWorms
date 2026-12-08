import { SFX_MANIFEST } from '../sfxManifest';

export type SampleKey =
  | 'fire'
  | 'explosion_big'
  | 'explosion_small'
  | 'jump'
  | 'hit'
  | 'splash'
  | 'voice'
  | 'pickup';

export const SAMPLE_FILES: Record<SampleKey, string> = {
  fire: 'audio/sfx/core/fire.mp3',
  explosion_big: 'audio/sfx/core/explosion_big.mp3',
  explosion_small: 'audio/sfx/core/explosion_small.mp3',
  jump: 'audio/sfx/core/jump.mp3',
  hit: 'audio/sfx/core/hit.mp3',
  splash: 'audio/sfx/core/splash.mp3',
  voice: 'audio/sfx/core/voice.mp3',
  pickup: 'audio/sfx/core/pickup.mp3',
};

export const CORE_PRELOAD_WAVS: readonly string[] = [
  // UI feedback first: the very first tap creates the audio context and queues all of these
  'ui_click',
  'ui_click_b',
  'ui_hover',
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
  'turn_player',
  'turn_enemy',
  'final_seconds',
  'health_low',
  'match_start',
];

/** Decoded-PCM memory budget for the SFX cache (mono float32 ≈ 172 KB per second of audio). */
export const SFX_CACHE_BUDGET_BYTES = 40 * 1024 * 1024;

/** A sound requested before it finished loading still plays if it arrives within this window. */
export const PLAY_WHEN_READY_WINDOW_MS = 450;

/** Retry delays after a failed download/decode (network blips on mobile must not mute a sound forever). */
export const SFX_RETRY_DELAYS_MS = [1500, 5000, 15000] as const;

export const SFX_LOAD_CONCURRENCY = 4;

/** Out-of-match sounds (menus, progression, online lobby): loaded on demand, never pinned during a match. */
export const MENU_ONLY_SFX_PREFIXES = [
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
export function trimTrailingSilence(ctx: BaseAudioContext, buf: AudioBuffer, threshold: number = 0.0009): AudioBuffer {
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
