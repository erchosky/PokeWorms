/**
 * Lobby team layouts:
 *   LobbyTeamsBoard     — picks the layout for the room mode
 *   TwoSidedTeamsBoard  — 1v1 / 4v4 (Red vs Blue)
 *   CustomTeamsBoard    — custom rooms: colored teams, solo/teaming, host bot controls
 *   CustomTeamCard      — one custom team (humans, bots, join / +bot / −bot)
 *   CustomRulesFields   — host rules of custom rooms (worms per player, balancing)
 *   LobbyPlayerRow      — one trainer row
 */
export { LobbyTeamsBoard } from './LobbyTeamsBoard';
export { CustomRulesFields } from './CustomRulesFields';
export type { TeamsBoardProps } from './types';
