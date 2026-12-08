/**
 * Custom room: one team per occupied slot (humans and/or host-placed bots), following exactly the
 * plan the lobby showed (planCustomTeams). A slot with only bots is a CPU team.
 */
import { TeamConfig } from '../../../../src/engine/types';
import {
  CustomPlanSettings,
  onlineTeamColor,
  onlineTeamId,
  onlineTeamName,
  planCustomTeams,
  withBotsAt,
} from '../../../../src/net/teams';
import { buildTeamMembers, makeTeam, TeamBuildPlayer, TeamBuildResult } from './members';
import { SkinPicker } from './skinPicker';

export function buildCustomTeams(
  players: readonly TeamBuildPlayer[],
  settings: CustomPlanSettings,
): TeamBuildResult {
  const teamIndexes = players.map((p) => p.teamIndex);
  let plan = planCustomTeams(teamIndexes, settings);
  if (plan.teams.length < 2 && plan.freeSlot !== null) {
    // Never hand the engine a single team (the lobby blocks this; keep the builder total)
    const rivalSize = Math.max(1, ...plan.teams.map((t) => t.size));
    plan = planCustomTeams(teamIndexes, { ...settings, customBots: withBotsAt(plan.botsBySlot, plan.freeSlot, rivalSize) });
  }

  const picker = new SkinPicker();
  for (const p of players) picker.claim(p.skinId);
  const teams: TeamConfig[] = plan.teams.map(({ teamIndex, bots, worms }) => {
    const humans = players.filter((p) => p.teamIndex === teamIndex);
    const members = buildTeamMembers(humans, worms, picker, teamIndex * 5, bots);
    const name = humans.length === 1 && bots === 0 ? `Equipo ${humans[0].name}` : onlineTeamName(teamIndex);
    return makeTeam(onlineTeamId(teamIndex), name, onlineTeamColor(teamIndex), humans, members);
  });
  return { teams, hadBots: plan.totalBots > 0 };
}
