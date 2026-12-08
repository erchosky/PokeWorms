import { memo } from 'react';
import { Bot, Minus, Plus, Sparkles, UserRound, Users, X } from 'lucide-react';
import { LobbyPlayerInfo, LobbySnapshot, OnlineTeamIndex } from '../../../net/protocol';
import {
  CUSTOM_MAX_PER_TEAM,
  CUSTOM_MAX_PLAYERS,
  CUSTOM_MAX_TOTAL_WORMS,
  customWormsPerTeam,
  evenOutWithBots,
  firstEmptyTeamSlot,
  humanCountsBySlot,
  occupiedCustomSlots,
  onlineTeamName,
  onlineTeamStyle,
  sanitizeCustomBots,
  sanitizeWormsPerPlayer,
} from '../../../net/onlineTeams';
import { LobbyPlayerRow } from './LobbyPlayerRow';

export interface CustomTeamsBoardProps {
  lobby: LobbySnapshot;
  myPlayerId: string;
  playerPings: Record<string, number>;
  onKick?: (player: LobbyPlayerInfo) => void;
  onSwitchTeam: (teamIndex: OnlineTeamIndex | 'solo') => void;
  /** Host only: replaces the bot layout (one count per team slot). */
  onSetBots?: (bots: number[]) => void;
}

const smallBtn =
  'min-h-9 inline-flex items-center justify-center gap-1 px-2.5 rounded-lg text-xs font-black border cursor-pointer disabled:opacity-40 disabled:cursor-default';

/**
 * Custom room teams: any number of colored teams with humans and host-placed CPU players.
 * Everyone starts alone; "Unirme" teams up; the host adds/removes bots per team, adds CPU teams,
 * or fills every team with bots up to the largest one.
 */
export const CustomTeamsBoard = memo(function CustomTeamsBoard({
  lobby,
  myPlayerId,
  playerPings,
  onKick,
  onSwitchTeam,
  onSetBots,
}: CustomTeamsBoardProps) {
  const inLobby = lobby.phase === 'lobby';
  const canEditBots = Boolean(onSetBots) && inLobby;
  const me = lobby.players.find((p) => p.playerId === myPlayerId);

  const humanCounts = humanCountsBySlot(lobby.players.map((p) => p.teamIndex));
  const bots = sanitizeCustomBots(lobby.settings.customBots, humanCounts);
  const slots = occupiedCustomSlots(humanCounts, bots);
  const sizes = slots.map((i) => humanCounts[i] + bots[i]);
  const totalBots = bots.reduce((n, b) => n + b, 0);
  const freeSlot = firstEmptyTeamSlot('custom', slots);

  // Same worm math as the server, so everyone sees what each team will field
  const wpp = sanitizeWormsPerPlayer(lobby.settings.wormsPerPlayer);
  const balanced = lobby.settings.balanceTeams !== false;
  const worms = customWormsPerTeam(sizes, wpp, balanced);
  const requested = balanced
    ? Math.max(0, ...sizes) * wpp * sizes.length
    : sizes.reduce((n, k) => n + k * wpp, 0);
  const capped = worms.reduce((n, k) => n + k, 0) < requested;

  const mySlotSize = me ? humanCounts[me.teamIndex] + bots[me.teamIndex] : 0;
  const canGoSolo = inLobby && me && mySlotSize > 1 && freeSlot !== null;
  const isFreeForAll = sizes.every((n) => n === 1);
  const evened = evenOutWithBots(humanCounts, bots);
  const fillWouldChange = evened.some((n, i) => n !== bots[i]);

  const setBotsAt = (slot: number, count: number) => {
    const next = [...bots];
    next[slot] = count;
    onSetBots?.(next);
  };

  return (
    <section aria-labelledby="custom-teams-title" className="space-y-2.5 short:space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-900/90 rounded-2xl comic-border px-3 py-2.5 short:py-2">
        <div className="min-w-0">
          <h2 id="custom-teams-title" className="font-black text-base text-white flex flex-wrap items-center gap-x-1.5">
            <Users className="w-4 h-4 text-amber-300" aria-hidden="true" />
            {isFreeForAll ? 'Todos contra todos' : 'Equipos libres'}
            <span className="text-xs font-extrabold text-slate-300">
              · {lobby.players.length}/{CUSTOM_MAX_PLAYERS} jugadores
              {totalBots > 0 ? ` · ${totalBots} bot${totalBots === 1 ? '' : 's'}` : ''} · {slots.length} equipos
            </span>
          </h2>
          <p className="text-[0.6875rem] font-bold text-slate-300 short:hidden">
            Cada uno empieza en su propio equipo. «Unirme» para ir con un colega (máx. {CUSTOM_MAX_PER_TEAM} por
            equipo, bots incluidos).
          </p>
          {capped && (
            <p className="text-[0.6875rem] font-black text-amber-300">
              Tope de {CUSTOM_MAX_TOTAL_WORMS} gusanos en el mapa: se reparten a partes iguales.
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {canGoSolo && (
            <button
              type="button"
              onClick={() => onSwitchTeam('solo')}
              className={`${smallBtn} bg-slate-800 hover:bg-slate-700 text-amber-300 border-slate-600`}
            >
              <UserRound className="w-4 h-4" aria-hidden="true" /> Ir solo
            </button>
          )}
          {canEditBots && (
            <>
              <button
                type="button"
                disabled={!fillWouldChange}
                onClick={() => onSetBots?.(evened)}
                title="Cada equipo se completa con bots hasta igualar al más grande (si solo hay un equipo, se añade un rival CPU)"
                className={`${smallBtn} bg-sky-500 hover:bg-sky-400 text-slate-950 border-sky-300`}
              >
                <Sparkles className="w-4 h-4" aria-hidden="true" /> Rellenar con bots
              </button>
              <button
                type="button"
                disabled={totalBots === 0}
                onClick={() => onSetBots?.(bots.map(() => 0))}
                title="Jugar solo entre personas"
                className={`${smallBtn} bg-slate-800 hover:bg-slate-700 text-slate-100 border-slate-600`}
              >
                <X className="w-4 h-4" aria-hidden="true" /> Sin bots
              </button>
            </>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 short:gap-2">
        {slots.map((teamIdx, i) => {
          const style = onlineTeamStyle(teamIdx);
          const humans = lobby.players.filter((p) => p.teamIndex === teamIdx);
          const botCount = bots[teamIdx];
          const isMine = me?.teamIndex === teamIdx;
          const size = humans.length + botCount;
          // Bots never block a human: joining a team full of bots replaces one of them
          const canJoin = inLobby && me && !isMine && humans.length < CUSTOM_MAX_PER_TEAM;
          return (
            <div
              key={teamIdx}
              className={`bg-slate-900/90 rounded-2xl comic-border border-l-4 ${style.borderClass} p-3 short:p-2 flex flex-col gap-2 short:gap-1.5`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className={`w-3.5 h-3.5 rounded-full ${style.dotClass} border-2 border-slate-950 shrink-0`} />
                  <h3 className={`font-black text-sm uppercase tracking-wide truncate ${style.textClass}`}>
                    {onlineTeamName(teamIdx)}
                    {humans.length === 0 ? ' · CPU' : ''}
                  </h3>
                  <span className="text-[0.6875rem] font-extrabold text-slate-300 shrink-0">
                    {size}/{CUSTOM_MAX_PER_TEAM} · {worms[i]} gusano{worms[i] === 1 ? '' : 's'}
                  </span>
                </div>
                {canJoin && (
                  <button
                    type="button"
                    onClick={() => onSwitchTeam(teamIdx)}
                    aria-label={`Unirme al ${onlineTeamName(teamIdx)}`}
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
                    onKick={onKick && p.playerId !== myPlayerId ? onKick : undefined}
                  />
                ))}
                {Array.from({ length: botCount }, (_, b) => (
                  <div
                    key={`bot_${teamIdx}_${b}`}
                    className="flex items-center justify-between gap-2 p-2 short:p-1.5 rounded-xl border border-sky-500/40 bg-sky-950/40"
                  >
                    <span className="inline-flex items-center gap-2 text-xs font-black text-sky-200">
                      <Bot className="w-5 h-5 text-sky-400 shrink-0" aria-hidden="true" /> Bot CPU
                    </span>
                    {canEditBots && (
                      <button
                        type="button"
                        onClick={() => setBotsAt(teamIdx, botCount - 1)}
                        aria-label={`Quitar un bot del ${onlineTeamName(teamIdx)}`}
                        title="Quitar bot"
                        className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-600 text-slate-200 hover:text-white border border-slate-600 cursor-pointer"
                      >
                        <Minus className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
              {canEditBots && size < CUSTOM_MAX_PER_TEAM && (
                <button
                  type="button"
                  onClick={() => setBotsAt(teamIdx, botCount + 1)}
                  aria-label={`Añadir un bot al ${onlineTeamName(teamIdx)}`}
                  className={`${smallBtn} self-start bg-slate-800 hover:bg-slate-700 text-sky-300 border-dashed border-slate-600`}
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" /> Bot
                </button>
              )}
            </div>
          );
        })}

        {canEditBots && freeSlot !== null && (
          <button
            type="button"
            onClick={() => setBotsAt(freeSlot, 1)}
            className={`rounded-2xl border-2 border-dashed ${onlineTeamStyle(freeSlot).borderClass} bg-slate-900/60 hover:bg-slate-800/80 p-3 short:p-2 flex items-center justify-center gap-2 text-sm font-black text-sky-200 cursor-pointer min-h-14`}
          >
            <Bot className="w-5 h-5 text-sky-400" aria-hidden="true" /> Añadir equipo CPU
          </button>
        )}

        {slots.length < 2 && (
          <div className="rounded-2xl border-2 border-dashed border-amber-400/60 bg-slate-900/70 p-3 short:p-2 flex items-center gap-2 text-xs font-bold text-amber-200">
            <Users className="w-5 h-5 text-amber-300 shrink-0" aria-hidden="true" />
            <span>
              Hace falta un rival: que alguien vaya solo
              {onSetBots ? ' o añade bots' : ' o que el anfitrión añada bots'}.
            </span>
          </div>
        )}
      </div>
    </section>
  );
});
