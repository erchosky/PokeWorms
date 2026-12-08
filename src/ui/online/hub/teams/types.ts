import { LobbyPlayerInfo, LobbySnapshot, OnlineTeamIndex } from '../../../../net/protocol';

/** Props shared by every lobby team layout. */
export interface TeamsBoardProps {
  lobby: LobbySnapshot;
  myPlayerId: string;
  playerPings: Record<string, number>;
  /** Kick handler, only passed when the viewer may kick (host, lobby phase). */
  onKick?: (player: LobbyPlayerInfo) => void;
  onSwitchTeam: (teamIndex: OnlineTeamIndex | 'solo') => void;
  /** Custom rooms, host only: replaces the per-team bot layout. */
  onSetBots?: (bots: number[]) => void;
}

/** The kick handler for one row (never on your own row). */
export function kickFor(props: Pick<TeamsBoardProps, 'onKick' | 'myPlayerId'>, player: LobbyPlayerInfo) {
  return props.onKick && player.playerId !== props.myPlayerId ? props.onKick : undefined;
}
