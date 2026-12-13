import { describe, expect, it } from 'vitest';
import { teamBudget, teamCost, PokemonSkinId } from '../../src/data/pokemonSkins';
import { STARTER_UNLOCKED_SKINS } from '../../src/data/progression';
import {
  buildRandomMembers,
  createDefaultSetup,
  createQuickMatchConfig,
  getSetupIssues,
  replaceLockedMembers,
} from '../../src/store/game/matchConfigFactory';

const starters = new Set<PokemonSkinId>(STARTER_UNLOCKED_SKINS);

describe('Team rules: unlocked Poké-Worms and the team budget', () => {
  it('the budget grows with the team size (14 for 4, as before; 11 for 3)', () => {
    expect(teamBudget(4)).toBe(14);
    expect(teamBudget(3)).toBe(11);
    expect(teamBudget(5)).toBe(18);
  });

  it('quick match only deals unlocked Poké-Worms, within budget, to both sides', () => {
    for (let i = 0; i < 200; i++) {
      const cfg = createQuickMatchConfig(0, starters);
      for (const team of cfg.teams) {
        expect(team.members.every((m) => starters.has(m.skinId))).toBe(true);
        expect(teamCost(team.members)).toBeLessThanOrEqual(teamBudget(team.members.length));
      }
      const ids = cfg.teams.flatMap((t) => t.members.map((m) => m.skinId));
      expect(new Set(ids).size).toBe(6);
    }
  });

  it('random teams respect the unlocked set and the budget', () => {
    for (let i = 0; i < 100; i++) {
      const members = buildRandomMembers(4, starters);
      expect(members.every((m) => starters.has(m.skinId))).toBe(true);
      expect(teamCost(members)).toBeLessThanOrEqual(teamBudget(4));
    }
  });

  it('the default setup is playable by a brand-new profile', () => {
    expect(getSetupIssues(createDefaultSetup(), starters)).toEqual([]);
  });

  it('flags a team over budget or with a locked Poké-Worm', () => {
    const cfg = createDefaultSetup();
    cfg.teams[0].members = [
      { name: 'Mewtworm', skinId: 'mewtworm' },
      { name: 'Rayquaworm', skinId: 'rayquaworm' },
      { name: 'Zapworm', skinId: 'zapworm' },
    ];
    const kinds = getSetupIssues(cfg, new Set([...starters, 'mewtworm', 'rayquaworm', 'zapworm'])).map((i) => i.kind);
    expect(kinds).toEqual(['over_budget']);
    expect(getSetupIssues(cfg, starters).map((i) => i.kind)).toEqual(['over_budget', 'locked']);
  });

  it('swaps locked Poké-Worms of an old saved setup for unlocked ones', () => {
    const cfg = createDefaultSetup();
    cfg.teams[1].members[1] = { name: 'Tyranworm', skinId: 'tyranworm' };
    const fixed = replaceLockedMembers(cfg, starters);
    expect(fixed.teams.flatMap((t) => t.members).every((m) => starters.has(m.skinId))).toBe(true);
    expect(fixed.teams[1].members[1].name).not.toBe('Tyranworm');
    expect(getSetupIssues(fixed, starters)).toEqual([]);
    // Nothing locked: same object back
    expect(replaceLockedMembers(fixed, starters)).toBe(fixed);
  });
});
