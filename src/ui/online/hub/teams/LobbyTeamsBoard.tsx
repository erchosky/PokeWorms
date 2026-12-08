import { memo } from 'react';
import { CustomTeamsBoard } from './CustomTeamsBoard';
import { TwoSidedTeamsBoard } from './TwoSidedTeamsBoard';
import { TeamsBoardProps } from './types';

export type { TeamsBoardProps as LobbyTeamsBoardProps } from './types';

/** Picks the team layout for the room mode: Red vs Blue, or the custom room's colored teams. */
export const LobbyTeamsBoard = memo(function LobbyTeamsBoard(props: TeamsBoardProps) {
  return props.lobby.settings.mode === 'custom' ? <CustomTeamsBoard {...props} /> : <TwoSidedTeamsBoard {...props} />;
});
