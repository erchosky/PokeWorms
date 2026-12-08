/**
 * Classic Red vs Blue (1v1 / 4v4 and tournament duels).
 * - 1v1: each side is one player with 3 worms, or a 3-worm CPU side.
 * - 4v4: one worm per player; CPU worms fill each side up to 4 when bots are on.
 */
import { TeamConfigMember } from '../../../../src/engine/types';
import { onlineTeamColor, onlineTeamId, onlineTeamName } from '../../../../src/net/teams';
import { buildBotMembers, buildTeamMembers, makeTeam, TeamBuildPlayer, TeamBuildResult } from './members';
import { SkinPicker } from './skinPicker';

export function buildTwoSidedTeams(
  mode: '1v1' | '4v4',
  sides: readonly [readonly TeamBuildPlayer[], readonly TeamBuildPlayer[]],
  fillWithBots: boolean,
): TeamBuildResult {
  const picker = new SkinPicker();
  // Chosen skins are claimed first so CPU/extra worms avoid them on both sides
  for (const side of sides) for (const p of side) picker.claim(p.skinId);
  let hadBots = false;
  const teams = sides.map((humans, idx) => {
    const seedOffset = idx === 0 ? 0 : 5;
    let members: TeamConfigMember[];
    if (mode === '1v1') {
      if (humans.length > 0) {
        members = buildTeamMembers(humans.slice(0, 1), 3, picker, seedOffset);
      } else {
        hadBots = true;
        members = buildBotMembers(3, picker, seedOffset);
      }
    } else {
      members = buildTeamMembers(humans, humans.length, picker, seedOffset);
      const target = fillWithBots ? 4 : Math.max(1, humans.length);
      if (members.length < target) {
        hadBots = true;
        members.push(...buildBotMembers(target - members.length, picker, seedOffset));
      }
    }
    const name = mode === '1v1' && humans[0] ? `Equipo ${humans[0].name}` : onlineTeamName(idx);
    return makeTeam(onlineTeamId(idx), name, onlineTeamColor(idx), humans, members);
  });
  return { teams, hadBots };
}
