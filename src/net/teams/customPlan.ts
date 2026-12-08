/**
 * The one place that turns a custom lobby (who sits in which slot + the host's rules) into the
 * teams the match will have. The server builds the real match from it and validates "can we
 * start?" with it; the lobby UI renders worm counts, bot rows and warnings from it. Same input,
 * same answer on both sides.
 */
import type { LobbySettings, OnlineTeamIndex } from '../protocol';
import { humanCountsBySlot, occupiedCustomSlots, sanitizeCustomBots } from './customBots';
import { customWormsPerTeam, requestedCustomWorms, sanitizeWormsPerPlayer } from './customRules';
import { firstEmptyTeamSlot } from './roomModes';

export type CustomPlanSettings = Pick<LobbySettings, 'wormsPerPlayer' | 'balanceTeams' | 'customBots'>;

export interface CustomTeamPlanEntry {
  teamIndex: OnlineTeamIndex;
  humans: number;
  bots: number;
  /** Players in the team (humans + bots). */
  size: number;
  worms: number;
}

export interface CustomTeamPlan {
  /** Teams that will play, in slot order. */
  teams: CustomTeamPlanEntry[];
  humansBySlot: number[];
  /** Sanitized bot layout (never exceeds a team's free places). */
  botsBySlot: number[];
  totalBots: number;
  totalWorms: number;
  wormsPerPlayer: number;
  balanceTeams: boolean;
  /** True when CUSTOM_MAX_TOTAL_WORMS (customRules) scaled the host's request down. */
  wormCapApplied: boolean;
  /** First slot with neither humans nor bots ("Ir solo", "Añadir equipo CPU"), or null. */
  freeSlot: number | null;
  /** Null when the match can start, otherwise the reason shown to players. */
  startError: string | null;
}

export const CUSTOM_NEEDS_TWO_TEAMS = 'Hacen falta al menos 2 equipos: que alguien vaya solo o añade bots.';

export function planCustomTeams(teamIndexes: Iterable<number>, settings: CustomPlanSettings): CustomTeamPlan {
  const humansBySlot = humanCountsBySlot(teamIndexes);
  const botsBySlot = sanitizeCustomBots(settings.customBots, humansBySlot);
  const slots = occupiedCustomSlots(humansBySlot, botsBySlot);
  const sizes = slots.map((i) => humansBySlot[i] + botsBySlot[i]);
  const wormsPerPlayer = sanitizeWormsPerPlayer(settings.wormsPerPlayer);
  const balanceTeams = settings.balanceTeams !== false;
  const worms = customWormsPerTeam(sizes, wormsPerPlayer, balanceTeams);
  const totalWorms = worms.reduce((n, k) => n + k, 0);

  return {
    teams: slots.map((teamIndex, i) => ({
      teamIndex,
      humans: humansBySlot[teamIndex],
      bots: botsBySlot[teamIndex],
      size: sizes[i],
      worms: worms[i],
    })),
    humansBySlot,
    botsBySlot,
    totalBots: botsBySlot.reduce((n, b) => n + b, 0),
    totalWorms,
    wormsPerPlayer,
    balanceTeams,
    // Only the global cap ever lowers the request, so any shortfall means it kicked in
    wormCapApplied: totalWorms < requestedCustomWorms(sizes, wormsPerPlayer, balanceTeams),
    freeSlot: firstEmptyTeamSlot('custom', slots),
    startError: slots.length < 2 ? CUSTOM_NEEDS_TWO_TEAMS : null,
  };
}
