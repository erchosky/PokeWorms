import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { SoundEngine } from '../../src/audio/SoundEngine';
import {
  ALL_MUSIC_TRACK_PATHS,
  getBattleTrackForBiome,
} from '../../src/audio/MusicSequencer';
import {
  ALL_NARRATOR_CUES,
  NarratorEngine,
} from '../../src/audio/NarratorEngine';
import { BIOMES } from '../../src/data/biomes';
import { HELD_ITEMS } from '../../src/data/heldItems';
import { POKEMON_SKINS } from '../../src/data/pokemonSkins';
import { SFX_MANIFEST } from '../../src/audio/sfxManifest';

const PUBLIC_DIR = resolve(process.cwd(), 'public');
const SFX_DIR = resolve(PUBLIC_DIR, 'audio', 'sfx');

function assertNonEmptyFile(absPath: string): void {
  expect(existsSync(absPath), `Missing audio asset: ${absPath}`).toBe(true);
  const st = statSync(absPath);
  expect(st.size, `Empty audio asset: ${absPath}`).toBeGreaterThan(0);
}

describe('Audio assets & routing integrity', () => {
  it('plays one immediate click if samples are missing and stays silent when muted', () => {
    const sound = new SoundEngine();
    const param = { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() };
    const oscillator = { frequency: param, connect: vi.fn(), start: vi.fn(), stop: vi.fn() };
    sound.ctx = {
      currentTime: 0,
      createOscillator: () => oscillator,
      createGain: () => ({ gain: param, connect: vi.fn() }),
    } as unknown as AudioContext;
    sound.masterGain = {} as GainNode;
    const playSample = vi.spyOn(sound, 'playVariantWav').mockReturnValue(false);
    vi.spyOn(sound, 'canSpawnVoice').mockReturnValue(true);

    sound.playUiClick();
    expect(oscillator.start).toHaveBeenCalledTimes(1);
    expect(playSample).toHaveBeenCalledWith(expect.any(Array), expect.objectContaining({ noDefer: true }));

    playSample.mockReturnValueOnce(true);
    sound.playUiClick();
    sound.sfxVolume = 0;
    sound.playUiClick();
    expect(oscillator.start).toHaveBeenCalledTimes(1);
  });

  it('has all 12 music MP3 tracks on disk and non-empty', () => {
    expect(ALL_MUSIC_TRACK_PATHS).toHaveLength(12);
    for (const relPath of ALL_MUSIC_TRACK_PATHS) {
      assertNonEmptyFile(resolve(PUBLIC_DIR, relPath));
    }
  });

  it('maps every biome to a distinct biome battle music track', () => {
    const mapped = new Set<string>();
    for (const biome of BIOMES) {
      const trackId = getBattleTrackForBiome(biome.id);
      expect(trackId).toBe(`battle_${biome.id}`);
      expect(ALL_MUSIC_TRACK_PATHS).toContain(`audio/music/${trackId}.mp3`);
      mapped.add(trackId);
    }
    expect(mapped.size).toBe(BIOMES.length);
    expect(getBattleTrackForBiome(null)).toBe('battle_default');
  });

  it('has all 45 Spanish stadium narrator voice MP3s on disk', () => {
    expect(ALL_NARRATOR_CUES).toHaveLength(45);
    for (const cue of ALL_NARRATOR_CUES) {
      assertNonEmptyFile(resolve(PUBLIC_DIR, 'audio', 'voice', 'es', `narr_${cue}.mp3`));
    }
  });

  it('has a unique cry MP3 for every Poké-Worm skin (42 creatures)', () => {
    expect(POKEMON_SKINS.length).toBeGreaterThanOrEqual(42);
    for (const skin of POKEMON_SKINS) {
      assertNonEmptyFile(resolve(SFX_DIR, `cry_${skin.id}.mp3`));
    }
  });

  it('has a dedicated item trigger MP3 for every equippable held item', () => {
    for (const item of HELD_ITEMS) {
      if (item.id === 'none') continue;
      assertNonEmptyFile(resolve(SFX_DIR, `item_${item.id}.mp3`));
    }
  });

  it('every static SFX filename referenced in SoundEngine.ts exists on disk', () => {
    // SoundEngine delegates to its modules in src/audio/sound/, so scan them all.
    const soundDir = resolve(process.cwd(), 'src/audio/sound');
    const src = [
      resolve(process.cwd(), 'src/audio/SoundEngine.ts'),
      ...readdirSync(soundDir)
        .filter((f) => f.endsWith('.ts'))
        .map((f) => resolve(soundDir, f)),
    ]
      .map((f) => readFileSync(f, 'utf8'))
      .join('\n');
    // Match string literals passed to playWav('name', ...) and inside playVariantWav(['name', ...])
    const referenced = new Set<string>();
    const singleRegex = /[pP]layWav\(\s*'([a-z0-9_]+)'/g;
    let m: RegExpExecArray | null;
    while ((m = singleRegex.exec(src)) !== null) {
      referenced.add(m[1]);
    }
    const arrayRegex = /[pP]layVariantWav\(\s*\[([^\]]+)\]/g;
    while ((m = arrayRegex.exec(src)) !== null) {
      const items = m[1].match(/'([a-z0-9_]+)'/g) ?? [];
      for (const item of items) {
        referenced.add(item.slice(1, -1));
      }
    }
    // Also verify dynamically constructed ambient, status, weather, UI, and online families
    const dynamicExpected = [
      'ambient_forest',
      'ambient_volcano',
      'ambient_snow',
      'ambient_lavender_tower',
      'ambient_cerulean_cave',
      'ambient_ruins',
      'ambient_rain',
      'ambient_hail',
      'ambient_fog',
      'ambient_wind',
      'ambient_night',
      'ambient_sun',
      'status_burn_apply',
      'status_burn_tick',
      'status_poison_apply',
      'status_poison_tick',
      'status_paralyze_apply',
      'status_paralyze_tick',
      'status_cure',
      'weather_clear',
      'weather_rain_start',
      'weather_sun_start',
      'weather_hail_start',
      'weather_fog_start',
      'weather_gale_start',
      'weather_sandstorm_start',
      'online_match_found',
      'online_player_join',
      'online_player_leave',
      'online_ready',
      'online_all_ready',
      'online_message',
      'online_invitation',
      'online_disconnect',
      'online_reconnect',
      'online_kick',
      'ui_hover',
      'ui_click',
      'ui_click_b',
      'ui_open',
      'ui_close',
      'ui_back',
      'ui_confirm',
      'ui_locked',
      'ui_error',
      'ui_tab',
      'ui_toggle_on',
      'ui_toggle_off',
      'ui_slider',
      'ui_popup',
      'ui_purchase',
      'ui_page_flip',
      'ui_pick_worm',
      'ui_team_select',
      'ui_pause',
      'ui_resume',
      'ui_surrender',
      'ui_photo_shutter',
      'ui_countdown',
      'ui_countdown_go',
    ];
    for (const name of dynamicExpected) {
      referenced.add(name);
    }

    expect(referenced.size).toBeGreaterThan(80);
    const missing: string[] = [];
    for (const wavName of referenced) {
      const fullPath = resolve(SFX_DIR, `${wavName}.mp3`);
      if (!existsSync(fullPath) || statSync(fullPath).size === 0) {
        missing.push(wavName);
      }
    }
    expect(missing, `Missing SFX MP3s referenced by SoundEngine: ${missing.join(', ')}`).toEqual([]);
  });

  it('ships compressed SFX only (no WAV) and SFX_MANIFEST matches the files on disk', () => {
    const onDisk = readdirSync(SFX_DIR)
      .filter((f) => f.endsWith('.mp3') || f.endsWith('.wav'))
      .sort();
    expect(onDisk.filter((f) => f.endsWith('.wav'))).toEqual([]);
    expect([...SFX_MANIFEST].sort()).toEqual(onDisk.map((f) => f.replace(/\.mp3$/, '')));
  });

  it('NarratorEngine handles enable/volume/play safely in headless environments', () => {
    const narrator = new NarratorEngine();
    expect(narrator.isEnabled()).toBe(true);
    narrator.setEnabled(false);
    expect(narrator.isEnabled()).toBe(false);
    narrator.setVolume(0.75);
    expect(() => narrator.play('battle_start')).not.toThrow();
    expect(() => narrator.playWeather('sandstorm')).not.toThrow();
    expect(() => narrator.stop()).not.toThrow();
  });
});
