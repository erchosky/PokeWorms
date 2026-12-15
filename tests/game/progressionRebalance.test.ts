import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { POKEDEX_ENTRIES } from '../../src/data/pokedexEntries';
import { POKEMON_SKINS } from '../../src/data/pokemonSkins';
import {
  ACHIEVEMENT_SKIN_REWARDS,
  ACHIEVEMENTS,
  getCaptureTickets,
  getEffectiveCosmetics,
  getTicketCost,
  grantBonusTickets,
  redeemCaptureTicket,
  ticketsFromLevels,
  getLevelRewardLabels,
  getRewardLevels,
  getSkinUnlockHint,
  getSkinUnlockLabel,
  getUnlockedOfflineSkins,
  isShinyActive,
  isShinyUnlocked,
  LAST_SKIN_LEVEL,
  LEVEL_UNLOCK_SKINS,
  loadTrainerProfile,
  SHINY_CHARM_LEVEL,
  STARTER_UNLOCKED_SKINS,
  TrainerProfile,
  xpRequiredForLevel,
} from '../../src/data/progression';
import { STORY_EXCLUSIVE_SKINS } from '../../src/data/storyGuardians';
import { Camera } from '../../src/engine/Camera';
import { recolorShiny } from '../../src/renderer/SpriteLoader';

function installMemoryStorage(): Map<string, string> {
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, String(v)),
    removeItem: (k: string) => void store.delete(k),
    clear: () => store.clear(),
  });
  return store;
}

function profileAt(level: number, extra: Partial<TrainerProfile> = {}): TrainerProfile {
  return { ...loadTrainerProfile(), xp: xpRequiredForLevel(level), level, legacyUnlockedSkins: [], ...extra };
}

describe('offline unlock rebalance', () => {
  beforeEach(() => {
    installMemoryStorage();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('every Poké-Worm has exactly one non-story way to be unlocked (or is a story exclusive)', () => {
    const sources = [
      ...STARTER_UNLOCKED_SKINS,
      ...LEVEL_UNLOCK_SKINS,
      ...Object.values(ACHIEVEMENT_SKIN_REWARDS),
      ...STORY_EXCLUSIVE_SKINS,
    ];
    expect(new Set(sources).size).toBe(sources.length);
    expect(new Set(sources)).toEqual(new Set(POKEMON_SKINS.map((s) => s.id)));
  });

  it('achievement rewards point at real achievements', () => {
    const ids = new Set(ACHIEVEMENTS.map((a) => a.id));
    for (const achId of Object.keys(ACHIEVEMENT_SKIN_REWARDS)) expect(ids.has(achId)).toBe(true);
    // Collection achievements must not gift a skin (they depend on the collection itself)
    expect(ACHIEVEMENT_SKIN_REWARDS.collector_all).toBeUndefined();
    expect(ACHIEVEMENT_SKIN_REWARDS.collector_20).toBeUndefined();
  });

  it('levels pay Capture Tickets and the player picks the Poké-Worms, in any order', () => {
    // Levels alone unlock nothing: they pay tickets
    expect(getUnlockedOfflineSkins(profileAt(1)).size).toBe(STARTER_UNLOCKED_SKINS.length);
    expect(getUnlockedOfflineSkins(profileAt(LAST_SKIN_LEVEL)).size).toBe(STARTER_UNLOCKED_SKINS.length);
    expect(getCaptureTickets(profileAt(1)).available).toBe(0);
    expect(getCaptureTickets(profileAt(2)).available).toBe(1);
    // One ticket per catalogue Poké-Worm by the end of the level track, then one every 3 levels
    expect(ticketsFromLevels(LAST_SKIN_LEVEL)).toBe(LEVEL_UNLOCK_SKINS.length);
    expect(ticketsFromLevels(LAST_SKIN_LEVEL + 3)).toBe(LEVEL_UNLOCK_SKINS.length + 1);
    expect(ticketsFromLevels(50)).toBeGreaterThan(LEVEL_UNLOCK_SKINS.length + 10);

    // The last catalogue Poké-Worm can be the first one picked
    const last = LEVEL_UNLOCK_SKINS[LEVEL_UNLOCK_SKINS.length - 1];
    const picked = redeemCaptureTicket(profileAt(2), last)!;
    expect(getUnlockedOfflineSkins(picked).has(last)).toBe(true);
    expect(getCaptureTickets(picked).available).toBe(0);
    // No ticket left, no second pick; owned or story ones can never be bought
    expect(redeemCaptureTicket(picked, LEVEL_UNLOCK_SKINS[0])).toBeNull();
    expect(redeemCaptureTicket(profileAt(30), last, )).not.toBeNull();
    expect(redeemCaptureTicket(profileAt(30), 'charizorm')).toBeNull();
    expect(getTicketCost(STORY_EXCLUSIVE_SKINS[0])).toBeNull();
    // Achievement Poké-Worms can be bought early for 2 tickets (bonus tickets count)
    const rich = grantBonusTickets(profileAt(1), 2);
    expect(redeemCaptureTicket(rich, 'rayquaworm')).not.toBeNull();
    expect(redeemCaptureTicket(grantBonusTickets(profileAt(1), 1), 'rayquaworm')).toBeNull();
  });

  it('a pre-ticket save keeps its level Poké-Worms and does not get them paid twice', () => {
    localStorage.setItem(
      'pokeworms_trainer_profile_v2',
      JSON.stringify({ schemaVersion: 3, data: { xp: xpRequiredForLevel(5), level: 5, unlockedAchievements: [] } }),
    );
    const migrated = loadTrainerProfile();
    // Old rule: 2 per level from level 2 → 8 by level 5
    for (const id of LEVEL_UNLOCK_SKINS.slice(0, 8)) expect(getUnlockedOfflineSkins(migrated).has(id)).toBe(true);
    // Level 5 pays 4 tickets, all considered spent on those 8 Poké-Worms
    expect(getCaptureTickets(migrated).available).toBe(0);
    // The next level pays a fresh ticket
    expect(getCaptureTickets({ ...migrated, level: 6, xp: xpRequiredForLevel(6) }).available).toBe(1);
  });

  it('an achievement unlocks its Poké-Worm', () => {
    const p = profileAt(1, { unlockedAchievements: ['wins_30'] });
    expect(getUnlockedOfflineSkins(p).has('rayquaworm')).toBe(true);
    expect(getSkinUnlockLabel('rayquaworm')).toContain('Logro');
  });

  it('story guardians unlock everywhere; Gloomworm and Mewtworm only through the story', () => {
    for (const id of STORY_EXCLUSIVE_SKINS) {
      expect(getUnlockedOfflineSkins(profileAt(50, { unlockedAchievements: ACHIEVEMENTS.map((a) => a.id) })).has(id)).toBe(false);
      expect(getSkinUnlockLabel(id)).toContain('Historia');
    }
    const p = profileAt(1, { storyGuardians: ['gloomworm', 'gyaraworm', 'not_a_guardian'] });
    const unlocked = getUnlockedOfflineSkins(p);
    expect(unlocked.has('gloomworm')).toBe(true);
    expect(unlocked.has('gyaraworm')).toBe(true);
    expect(getSkinUnlockHint('gyaraworm')).toContain('capítulo 2');
  });

  it('old saves keep every Poké-Worm the previous rule had given them', () => {
    // v2 envelope at Trainer Level 15 (the old rule had the whole original roster unlocked by then)
    localStorage.setItem(
      'pokeworms_trainer_profile_v2',
      JSON.stringify({ schemaVersion: 2, data: { xp: xpRequiredForLevel(15), level: 15, unlockedAchievements: [] } }),
    );
    const migrated = loadTrainerProfile();
    expect(migrated.legacyUnlockedSkins?.length).toBeGreaterThanOrEqual(40);
    expect(getUnlockedOfflineSkins(migrated).size).toBeGreaterThanOrEqual(40);
    // A fresh v3 save does not invent legacy unlocks
    localStorage.clear();
    expect(loadTrainerProfile().legacyUnlockedSkins).toEqual([]);
  });

  it('levels past the creature track still give rewards up to 50', () => {
    const levels = getRewardLevels(50);
    expect(levels.some((lv) => lv > LAST_SKIN_LEVEL + 15)).toBe(true);
    expect(getLevelRewardLabels(50).join(' ')).toContain('Leyenda');
    expect(getLevelRewardLabels(SHINY_CHARM_LEVEL).join(' ')).toContain('Amuleto Iris');
  });

  it('locked cosmetics fall back to the free default', () => {
    const low = profileAt(1, { cosmetics: { tombstoneStyle: 'skull', shotTrailStyle: 'rainbow', trainerBanner: 'ghost' } });
    expect(getEffectiveCosmetics(low)).toEqual({ tombstoneStyle: 'pokeball', shotTrailStyle: 'classic', trainerBanner: 'kanto' });
    const high = { ...low, level: 40 };
    expect(getEffectiveCosmetics(high).tombstoneStyle).toBe('skull');
  });

  it('shinies come from mastery (Gold, or Silver after the Iris Charm) and can be switched off', () => {
    const silver = { matches: 6, kos: 2, damage: 0 }; // score 190
    const gold = { matches: 15, kos: 5, damage: 0 }; // score 475
    expect(isShinyUnlocked(profileAt(10, { creatureMastery: { pikaworm: silver } }), 'pikaworm')).toBe(false);
    expect(isShinyUnlocked(profileAt(10, { creatureMastery: { pikaworm: gold } }), 'pikaworm')).toBe(true);
    expect(isShinyUnlocked(profileAt(SHINY_CHARM_LEVEL, { creatureMastery: { pikaworm: silver } }), 'pikaworm')).toBe(true);
    const off = profileAt(10, { creatureMastery: { pikaworm: gold }, shinyDisabled: ['pikaworm'] });
    expect(isShinyActive(off, 'pikaworm')).toBe(false);
  });

  it('every Poké-Worm has a comic Pokédex entry in both languages', () => {
    for (const skin of POKEMON_SKINS) {
      const e = POKEDEX_ENTRIES[skin.id];
      expect(e.entry.es.length).toBeGreaterThan(20);
      expect(e.entry.en.length).toBeGreaterThan(20);
      expect(e.likes.es && e.hates.es && e.likes.en && e.hates.en).toBeTruthy();
    }
  });
});

describe('shiny recolour', () => {
  it('rotates coloured pixels but keeps outline, greys and transparency', () => {
    const px = new Uint8ClampedArray([
      230, 40, 40, 255, // saturated red -> recoloured
      20, 20, 22, 255, // outline ink -> untouched
      200, 200, 200, 255, // grey -> untouched
      230, 40, 40, 0, // transparent -> untouched
    ]);
    recolorShiny(px, 180);
    expect([px[0], px[1], px[2]]).not.toEqual([230, 40, 40]);
    expect([px[4], px[5], px[6]]).toEqual([20, 20, 22]);
    expect([px[8], px[9], px[10]]).toEqual([200, 200, 200]);
    expect([px[12], px[13], px[14]]).toEqual([230, 40, 40]);
  });
});

describe('cinematic camera', () => {
  const settle = (cam: Camera, seconds: number) => {
    for (let t = 0; t < seconds; t += 1 / 60) cam.update(1 / 60);
  };

  it('zooms in for the turn close-up and returns when told', () => {
    const cam = new Camera();
    cam.setViewport(1280, 720);
    const base = cam.targetZoom;
    cam.setAutoZoom(cam.cinematicFactors().intro);
    settle(cam, 3);
    expect(cam.zoom).toBeGreaterThan(base * 1.25);
    cam.setAutoZoom(1);
    settle(cam, 4);
    expect(Math.abs(cam.zoom - base)).toBeLessThan(0.01);
  });

  it('never exceeds the zoom limits on any screen', () => {
    for (const [w, h] of [
      [740, 360],
      [1280, 720],
      [2560, 1305],
      [3840, 2160],
      [5120, 1440],
    ]) {
      const cam = new Camera();
      cam.setViewport(w, h);
      cam.targetZoom = cam.maxZoom;
      cam.setAutoZoom(cam.cinematicFactors().intro);
      settle(cam, 3);
      expect(cam.zoom).toBeLessThanOrEqual(cam.maxZoom + 1e-6);
    }
  });

  it('manual zoom suspends the cinematic factor until the next turn', () => {
    const cam = new Camera();
    cam.setViewport(1280, 720);
    cam.setAutoZoom(1.3);
    settle(cam, 2);
    cam.adjustZoom(-0.1);
    cam.setAutoZoom(1.3);
    expect(cam.autoZoomTarget).toBe(1);
    cam.resetTurnZoomOverride();
    cam.setAutoZoom(1.3);
    expect(cam.autoZoomTarget).toBe(1.3);
  });

  it('does nothing when the setting is off', () => {
    const cam = new Camera();
    cam.setViewport(1280, 720);
    cam.autoZoomEnabled = false;
    const base = cam.targetZoom;
    cam.setAutoZoom(1.4);
    settle(cam, 3);
    expect(Math.abs(cam.zoom - base)).toBeLessThan(0.01);
  });
});

describe('Gloomworm, the Game Master', () => {
  it('has a line in both languages for every narrator cue and never repeats one twice in a row', async () => {
    const { ALL_NARRATOR_CUES } = await import('../../src/audio/NarratorEngine');
    const { GAMEMASTER_LINES, pickGamemasterLine } = await import('../../src/data/gamemasterLines');
    for (const cue of ALL_NARRATOR_CUES) {
      expect(GAMEMASTER_LINES[cue].es.length).toBeGreaterThan(0);
      expect(GAMEMASTER_LINES[cue].en.length).toBeGreaterThan(0);
    }
    const seq = [0, 0, 0, 0].map(() => pickGamemasterLine('battle_start', 'es', () => 0));
    for (let i = 1; i < seq.length; i++) expect(seq[i]).not.toBe(seq[i - 1]);
  });

  it('announces each intervention to listeners even without audio', async () => {
    const { NarratorEngine } = await import('../../src/audio/NarratorEngine');
    vi.stubGlobal('window', {});
    vi.stubGlobal('performance', { now: () => 100000 });
    const narrator = new NarratorEngine();
    const heard: string[] = [];
    const off = narrator.onLine((ev) => heard.push(ev.cue));
    expect(narrator.play('first_blood')).toBe(true);
    narrator.setEnabled(false);
    expect(narrator.play('victory', { force: true })).toBe(false);
    off();
    expect(heard).toEqual(['first_blood']);
    vi.unstubAllGlobals();
  });

  it('does not resume a pending voice download after narrator suppression', async () => {
    const { NarratorEngine } = await import('../../src/audio/NarratorEngine');
    vi.stubGlobal('window', {});
    try {
      const narrator = new NarratorEngine();
      const createBufferSource = vi.fn();
      const context = {
        createGain: () => ({ gain: { value: 0 }, connect: vi.fn() }),
        createBufferSource,
      } as unknown as AudioContext;
      narrator.attachContext(context, {} as AudioNode);

      let finishDownload!: (buffer: AudioBuffer) => void;
      const audio = new Promise<AudioBuffer>((resolve) => { finishDownload = resolve; });
      const loadCue = vi.spyOn(narrator as unknown as { loadCue(): Promise<AudioBuffer> }, 'loadCue');
      loadCue.mockReturnValue(audio);

      expect(narrator.play('battle_start', { force: true })).toBe(true);
      narrator.setSuppressed(true);
      narrator.setSuppressed(false);
      finishDownload({} as AudioBuffer);
      await audio;

      expect(createBufferSource).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
