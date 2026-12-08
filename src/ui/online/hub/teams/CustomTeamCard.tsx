import { memo } from 'react';
import { Bot, Minus, Plus } from 'lucide-react';
import { LobbyPlayerInfo, OnlineTeamIndex } from '../../../../net/protocol';
import { CUSTOM_MAX_PER_TEAM, CustomTeamPlanEntry, onlineTeamName, onlineTeamStyle } from '../../../../net/teams';
import { LobbyPlayerRow } from './LobbyPlayerRow';
import { smallButtonClass } from './customBoardStyles';

export interface CustomTeamCardProps {
  team: CustomTeamPlanEntry;
  humans: readonly LobbyPlayerInfo[];
  myPlayerId: string;
  playerPings: Record<string, number>;
  /** Shown when the viewer may join (not their team, a human place is left). */
  onJoin?: (teamIndex: OnlineTeamIndex) => void;
  /** Host only: new bot count for this team. */
  onSetBots?: (count: number) => void;
  kickFor: (player: LobbyPlayerInfo) => ((player: LobbyPlayerInfo) => void) | undefined;
}

/** One custom team: its trainers, its CPU players and the join / +bot / −bot controls. */
export const CustomTeamCard = memo(function CustomTeamCard({
  team,
  humans,
  myPlayerId,
  playerPings,
  onJoin,
  onSetBots,
  kickFor,
}: CustomTeamCardProps) {
  const { teamIndex, bots, size, worms } = team;
  const style = onlineTeamStyle(teamIndex);
  const name = onlineTeamName(teamIndex);

  return (
    <div
      className={`bg-slate-900/90 rounded-2xl comic-border border-l-4 ${style.borderClass} p-3 short:p-2 flex flex-col gap-2 short:gap-1.5`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className={`w-3.5 h-3.5 rounded-full ${style.dotClass} border-2 border-slate-950 shrink-0`} />
          <h3 className={`font-black text-sm uppercase tracking-wide truncate ${style.textClass}`}>
            {name}
            {humans.length === 0 ? ' · CPU' : ''}
          </h3>
          <span className="text-[0.6875rem] font-extrabold text-slate-300 shrink-0">
            {size}/{CUSTOM_MAX_PER_TEAM} · {worms} gusano{worms === 1 ? '' : 's'}
          </span>
        </div>
        {onJoin && (
          <button
            type="button"
            onClick={() => onJoin(teamIndex)}
            aria-label={`Unirme al ${name}`}
            className="min-h-9 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-black text-amber-300 border border-slate-600 cursor-pointer shrink-0"
          >
            Unirme
          </button>
        )}
      </div>

      <div className="space-y-1.5">
        {humans.map((p) => (
          <LobbyPlayerRow
            key={p.playerId}
            player={p}
            isMe={p.playerId === myPlayerId}
            pingMs={playerPings[p.playerId]}
            onKick={kickFor(p)}
          />
        ))}
        {Array.from({ length: bots }, (_, b) => (
          <div
            key={`bot_${teamIndex}_${b}`}
            className="flex items-center justify-between gap-2 p-2 short:p-1.5 rounded-xl border border-sky-500/40 bg-sky-950/40"
          >
            <span className="inline-flex items-center gap-2 text-xs font-black text-sky-200">
              <Bot className="w-5 h-5 text-sky-400 shrink-0" aria-hidden="true" /> Bot CPU
            </span>
            {onSetBots && (
              <button
                type="button"
                onClick={() => onSetBots(bots - 1)}
                aria-label={`Quitar un bot del ${name}`}
                title="Quitar bot"
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-600 text-slate-200 hover:text-white border border-slate-600 cursor-pointer"
              >
                <Minus className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        ))}
      </div>

      {onSetBots && size < CUSTOM_MAX_PER_TEAM && (
        <button
          type="button"
          onClick={() => onSetBots(bots + 1)}
          aria-label={`Añadir un bot al ${name}`}
          className={`${smallButtonClass} self-start bg-slate-800 hover:bg-slate-700 text-sky-300 border-dashed border-slate-600`}
        >
          <Plus className="w-3.5 h-3.5" aria-hidden="true" /> Bot
        </button>
      )}
    </div>
  );
});
