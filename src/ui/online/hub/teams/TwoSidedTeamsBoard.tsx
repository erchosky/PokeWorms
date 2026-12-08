import { memo } from 'react';
import { Bot, UserPlus } from 'lucide-react';
import { maxPerTeamFor, onlineTeamName, onlineTeamStyle } from '../../../../net/teams';
import { LobbyPlayerRow } from './LobbyPlayerRow';
import { kickFor, TeamsBoardProps } from './types';

/** 1v1 / 4v4: Red vs Blue side by side, empty places shown as free slots or auto bots. */
export const TwoSidedTeamsBoard = memo(function TwoSidedTeamsBoard(props: TeamsBoardProps) {
  const { lobby, myPlayerId, playerPings, onSwitchTeam } = props;
  const maxPerTeam = maxPerTeamFor(lobby.settings.mode);
  const me = lobby.players.find((p) => p.playerId === myPlayerId);

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 short:gap-2">
      {([0, 1] as const).map((teamIdx) => {
        const style = onlineTeamStyle(teamIdx);
        const players = lobby.players.filter((p) => p.teamIndex === teamIdx);
        const slots = Array.from({ length: maxPerTeam }, (_, idx) => players[idx] ?? null);
        const canJoin = me && me.teamIndex !== teamIdx && players.length < maxPerTeam && lobby.phase === 'lobby';
        return (
          <div
            key={teamIdx}
            className="bg-slate-900/90 rounded-2xl comic-border p-3 sm:p-4 short:p-2.5 flex flex-col gap-2.5 short:gap-2"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className={`w-3.5 h-3.5 rounded-full ${style.dotClass} border-2 border-slate-950`} />
                <h2 className={`font-black text-base uppercase tracking-wide ${style.textClass}`}>
                  {onlineTeamName(teamIdx)}
                </h2>
                <span className="text-xs font-extrabold text-slate-300">
                  ({players.length}/{maxPerTeam})
                </span>
              </div>
              {canJoin && (
                <button
                  type="button"
                  onClick={() => onSwitchTeam(teamIdx)}
                  className="min-h-9 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-black text-amber-300 border border-slate-600 cursor-pointer"
                >
                  Unirme aquí
                </button>
              )}
            </div>
            <div className="space-y-2 short:space-y-1.5">
              {slots.map((slot, idx) =>
                slot ? (
                  <LobbyPlayerRow
                    key={slot.playerId}
                    player={slot}
                    isMe={slot.playerId === myPlayerId}
                    pingMs={playerPings[slot.playerId]}
                    onKick={kickFor(props, slot)}
                  />
                ) : (
                  <div
                    key={`empty_${teamIdx}_${idx}`}
                    className="flex items-center gap-2 p-3 short:p-2 rounded-xl border border-dashed border-slate-700/80 bg-slate-950/40 text-xs font-bold text-slate-300"
                  >
                    {lobby.settings.fillWithBots ? (
                      <>
                        <Bot className="w-4 h-4 text-sky-400 shrink-0" aria-hidden="true" />
                        <span className="text-sky-300">Bot CPU (auto)</span>
                      </>
                    ) : (
                      <>
                        <UserPlus className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
                        <span>Hueco libre...</span>
                      </>
                    )}
                  </div>
                ),
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
});
