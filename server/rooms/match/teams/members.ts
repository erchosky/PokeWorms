/**
 * Building blocks shared by every mode: a team's worms (humans + bots, interleaved) and the
 * TeamConfig wrapper the engine expects.
 */
import { TeamConfig, TeamConfigMember } from '../../../../src/engine/types';
import { LobbyPlayerInfo, RANK_TIERS } from '../../../../src/net/protocol';
import { SkinPicker, skinIndex, skinName } from './skinPicker';

/** What the builders need to know about a lobby player. */
export type TeamBuildPlayer = Pick<LobbyPlayerInfo, 'playerId' | 'name' | 'skinId' | 'heldItem' | 'teamIndex'> &
  Partial<Pick<LobbyPlayerInfo, 'tier' | 'isAccount'>>;

/** Rank shown on the owner's worms: accounts at Silver or above (everyone starts at Bronze). */
export function displayedRankTierId(player: TeamBuildPlayer): string | undefined {
  if (!player.isAccount || !player.tier) return undefined;
  return player.tier.id === RANK_TIERS[0].id ? undefined : player.tier.id;
}

export interface TeamBuildResult {
  teams: TeamConfig[];
  /** Any CPU worm in the match (such matches are never ranked). */
  hadBots: boolean;
}

/**
 * `wormCount` worms shared round-robin by the team's controllers: its humans, then `botCount` CPU
 * players (A1, B1, CPU1, A2, B2, CPU2, ...). The engine cycles a team's worms in order, so
 * teammates (and their bots) alternate turns. Each human's first worm is their chosen Poké-Worm
 * named after them; extras get other species.
 */
export function buildTeamMembers(
  humans: readonly TeamBuildPlayer[],
  wormCount: number,
  picker: SkinPicker,
  seedOffset: number,
  botCount: number = 0,
): TeamConfigMember[] {
  const members: TeamConfigMember[] = [];
  const controllers = humans.length + botCount;
  if (controllers === 0) return members;
  const ownedSoFar = new Map<string, number>();
  let botWorms = 0;
  for (let k = 0; k < wormCount; k++) {
    const c = k % controllers;
    if (c >= humans.length) {
      members.push(...buildBotMembers(1, picker, seedOffset + 17 + botWorms * 2));
      botWorms++;
      continue;
    }
    const owner = humans[c];
    const nth = ownedSoFar.get(owner.playerId) ?? 0;
    ownedSoFar.set(owner.playerId, nth + 1);
    const skinId =
      nth === 0 ? picker.claim(owner.skinId) : picker.pickFrom(skinIndex(owner.skinId) + nth * 3 + seedOffset);
    members.push({
      name: nth === 0 ? owner.name : (skinName(skinId) ?? owner.name),
      skinId,
      heldItem: owner.heldItem ?? 'none',
      ownerPlayerId: owner.playerId,
      ownerName: owner.name,
      botControlled: false,
      rankTierId: displayedRankTierId(owner),
    });
  }
  return members;
}

export function buildBotMembers(count: number, picker: SkinPicker, seedOffset: number): TeamConfigMember[] {
  const members: TeamConfigMember[] = [];
  for (let i = 0; i < count; i++) {
    const skinId = picker.pickFrom(seedOffset + i * 2);
    members.push({ name: `[CPU] ${skinName(skinId) ?? 'Poké-Worm'}`, skinId, botControlled: true });
  }
  return members;
}

/** Wraps members into a team; a team without humans is CPU-controlled and labelled "(CPU)". */
export function makeTeam(
  id: string,
  name: string,
  color: string,
  humans: readonly TeamBuildPlayer[],
  members: TeamConfigMember[],
): TeamConfig {
  const isHuman = humans.length > 0;
  return {
    id,
    name: isHuman ? name : `${name} (CPU)`,
    color,
    controller: isHuman ? 'human' : 'ai_trainer',
    members,
  };
}
