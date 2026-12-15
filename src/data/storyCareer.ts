import type { MatchSummary } from '../engine/types';
import type { PokemonSkinId } from './pokemonSkins';
import { getMasteryTier, MasteryTier, TrainerProfile } from './progression';
import { STORY_PLAYER_TEAM_ID } from './story/storyCampaign';

/**
 * Story levels feed the same career as normal matches: creature mastery (matches, KOs, damage,
 * wins, best shot) and the career damage total. A lost level also pays a little XP so a failed
 * attempt is never worth nothing.
 */

/** Flat XP for a lost story level, plus a share of the damage dealt (capped). */
export const STORY_DEFEAT_XP = 20;
export const STORY_DEFEAT_DAMAGE_XP_CAP = 30;
const STORY_DEFEAT_DAMAGE_XP_RATE = 0.1;

/** Cumulative XP paid when a creature reaches each mastery rank (same scale as normal matches). */
const MASTERY_TIER_XP: Record<MasteryTier, number> = { none: 0, bronze: 20, silver: 60, gold: 140 };

export interface StoryCareerResult {
  profile: TrainerProfile;
  /** Damage the player's worms dealt in the level. */
  damage: number;
  /** XP for the creatures that climbed a mastery rank. */
  masteryXp: number;
  masteryUps: { skinId: PokemonSkinId; tier: MasteryTier }[];
}

export function storyDefeatXp(damage: number): number {
  return STORY_DEFEAT_XP + Math.min(STORY_DEFEAT_DAMAGE_XP_CAP, Math.round(Math.max(0, damage) * STORY_DEFEAT_DAMAGE_XP_RATE));
}

/** Returns a new profile with the level's mastery and damage added (the input is not modified). */
export function applyStoryCareer(profile: TrainerProfile, summary: MatchSummary, won: boolean): StoryCareerResult {
  const mine = (summary.wormStats ?? []).filter((w) => w.teamId === STORY_PLAYER_TEAM_ID);
  const damage = Math.round(mine.reduce((sum, w) => sum + Math.max(0, w.damageDealt), 0));
  const mastery = { ...(profile.creatureMastery ?? {}) };
  const masteryUps: StoryCareerResult['masteryUps'] = [];
  let masteryXp = 0;

  for (const skinId of new Set(mine.map((w) => w.skinId))) {
    const members = mine.filter((w) => w.skinId === skinId);
    const prev = mastery[skinId] ?? { matches: 0, kos: 0, damage: 0 };
    const before = getMasteryTier(prev).tier;
    const next = {
      matches: prev.matches + 1,
      kos: prev.kos + members.reduce((sum, w) => sum + w.kos, 0),
      damage: prev.damage + members.reduce((sum, w) => sum + Math.round(Math.max(0, w.damageDealt)), 0),
      wins: (prev.wins ?? 0) + (won ? 1 : 0),
      bestShot: Math.max(prev.bestShot ?? 0, ...members.map((w) => Math.round(w.bestShot))),
    };
    mastery[skinId] = next;
    const after = getMasteryTier(next).tier;
    if (MASTERY_TIER_XP[after] > MASTERY_TIER_XP[before]) {
      masteryUps.push({ skinId, tier: after });
      masteryXp += MASTERY_TIER_XP[after] - MASTERY_TIER_XP[before];
    }
  }

  return {
    profile: {
      ...profile,
      creatureMastery: mastery,
      totalDamage: (profile.totalDamage ?? 0) + damage,
    },
    damage,
    masteryXp,
    masteryUps,
  };
}
