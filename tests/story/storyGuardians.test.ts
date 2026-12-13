import { describe, expect, it } from 'vitest';
import { chapterBossSkin, loadStoryLevels, STORY_CHAPTERS } from '../../src/data/story/storyCampaign';
import { emptyStoryProgress } from '../../src/data/story/storyProgress';
import { STORY_EXCLUSIVE_SKINS, STORY_FINALE_SHINY, STORY_GUARDIANS } from '../../src/data/storyGuardians';
import { isShinyUnlocked, loadTrainerProfile } from '../../src/data/progression';
import { guardiansBeaten, withStoryGuardians } from '../../src/store/storyGuardianSync';

describe('story guardians', () => {
  it('match the boss each chapter recruits', async () => {
    await loadStoryLevels();
    expect(STORY_GUARDIANS.map((g) => g.chapter)).toEqual(STORY_CHAPTERS.map((c) => c.id));
    for (const g of STORY_GUARDIANS) expect(chapterBossSkin(g.chapter)).toBe(g.skinId);
    for (const id of STORY_EXCLUSIVE_SKINS) expect(STORY_GUARDIANS.some((g) => g.skinId === id)).toBe(true);
  });

  it('beaten guardians are mirrored into the trainer profile once', () => {
    const progress = { ...emptyStoryProgress(), recruits: ['torterworm', 'gloomworm', 'pikaworm'] } as ReturnType<
      typeof emptyStoryProgress
    >;
    expect(guardiansBeaten(progress)).toEqual(['torterworm', 'gloomworm']);
    const profile = loadTrainerProfile();
    const next = withStoryGuardians(profile, progress);
    expect(next?.storyGuardians).toEqual(['torterworm', 'gloomworm']);
    expect(withStoryGuardians(next!, progress)).toBeNull();
  });

  it("Gloomworm's shiny is only the campaign finale's prize", () => {
    const profile = loadTrainerProfile();
    const mastered = { ...profile, level: 50, creatureMastery: { [STORY_FINALE_SHINY]: { matches: 99, kos: 99, damage: 99999 } } };
    expect(isShinyUnlocked(mastered, STORY_FINALE_SHINY)).toBe(false);
    expect(isShinyUnlocked({ ...profile, storyChapters: 20 }, STORY_FINALE_SHINY)).toBe(true);
  });
});
