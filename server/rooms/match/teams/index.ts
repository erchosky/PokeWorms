/**
 * Turns the lobby (who is connected, on which team slot, with which Poké-Worm) into the engine's
 * TeamConfig list. Pure functions: no room state is touched, so every mode is unit-testable.
 *
 *   skinPicker.ts    — skins without repeats across the match
 *   members.ts       — a team's worms (humans + bots interleaved) and the TeamConfig wrapper
 *   twoSidedTeams.ts — 1v1 / 4v4 / tournament duels
 *   customTeams.ts   — custom rooms (from the shared planCustomTeams)
 */
import { LobbySettings, OnlineRoomMode } from '../../../../src/net/protocol';
import { buildCustomTeams } from './customTeams';
import { TeamBuildPlayer, TeamBuildResult } from './members';
import { buildTwoSidedTeams } from './twoSidedTeams';

export { buildCustomTeams } from './customTeams';
export { buildTwoSidedTeams } from './twoSidedTeams';
export { buildBotMembers, buildTeamMembers, makeTeam } from './members';
export type { TeamBuildPlayer, TeamBuildResult } from './members';
export { SkinPicker } from './skinPicker';

export interface MatchTeamsInput {
  mode: OnlineRoomMode;
  /** Connected players only. */
  players: readonly TeamBuildPlayer[];
  settings: Pick<LobbySettings, 'fillWithBots' | 'wormsPerPlayer' | 'balanceTeams' | 'customBots'>;
  /** Tournament duel: exactly these two players face off, whatever their lobby team slot. */
  duel?: { playerAId: string | null; playerBId: string | null } | null;
}

/** Single entry point used when a match launches. */
export function buildMatchTeams({ mode, players, settings, duel }: MatchTeamsInput): TeamBuildResult {
  if (duel) {
    return buildTwoSidedTeams(
      '1v1',
      [players.filter((p) => p.playerId === duel.playerAId), players.filter((p) => p.playerId === duel.playerBId)],
      settings.fillWithBots,
    );
  }
  if (mode === 'custom') return buildCustomTeams(players, settings);
  return buildTwoSidedTeams(
    mode,
    [players.filter((p) => p.teamIndex === 0), players.filter((p) => p.teamIndex === 1)],
    settings.fillWithBots,
  );
}
