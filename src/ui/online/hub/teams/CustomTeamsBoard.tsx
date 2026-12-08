import { memo } from 'react';
import { Bot, Sparkles, UserRound, Users, X } from 'lucide-react';
import {
  CUSTOM_MAX_PER_TEAM,
  CUSTOM_MAX_PLAYERS,
  CUSTOM_MAX_TOTAL_WORMS,
  evenOutWithBots,
  noBots,
  onlineTeamStyle,
  planCustomTeams,
  withBotsAt,
} from '../../../../net/teams';
import { CustomTeamCard } from './CustomTeamCard';
import { smallButtonClass } from './customBoardStyles';
import { kickFor, TeamsBoardProps } from './types';

/**
 * Custom room teams: any number of colored teams with humans and host-placed CPU players.
 * Everyone starts alone; "Unirme" teams up; the host adds/removes bots per team, adds CPU teams,
 * fills every team with bots up to the largest one, or removes them all.
 * Everything shown comes from planCustomTeams: the exact teams the server will build.
 */
export const CustomTeamsBoard = memo(function CustomTeamsBoard(props: TeamsBoardProps) {
  const { lobby, myPlayerId, playerPings, onSwitchTeam, onSetBots } = props;
  const inLobby = lobby.phase === 'lobby';
  const setBots = inLobby ? onSetBots : undefined;
  const me = lobby.players.find((p) => p.playerId === myPlayerId);

  const plan = planCustomTeams(
    lobby.players.map((p) => p.teamIndex),
    lobby.settings,
  );
  const { teams, botsBySlot, humansBySlot, totalBots, freeSlot } = plan;
  const myTeam = me ? teams.find((t) => t.teamIndex === me.teamIndex) : undefined;
  const canGoSolo = inLobby && Boolean(myTeam && myTeam.size > 1) && freeSlot !== null;
  const evened = evenOutWithBots(humansBySlot, botsBySlot);
  const fillWouldChange = evened.some((n, i) => n !== botsBySlot[i]);
  const isFreeForAll = teams.every((t) => t.size === 1);

  return (
    <section aria-labelledby="custom-teams-title" className="space-y-2.5 short:space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-900/90 rounded-2xl comic-border px-3 py-2.5 short:py-2">
        <div className="min-w-0">
          <h2 id="custom-teams-title" className="font-black text-base text-white flex flex-wrap items-center gap-x-1.5">
            <Users className="w-4 h-4 text-amber-300" aria-hidden="true" />
            {isFreeForAll ? 'Todos contra todos' : 'Equipos libres'}
            <span className="text-xs font-extrabold text-slate-300">
              · {lobby.players.length}/{CUSTOM_MAX_PLAYERS} jugadores
              {totalBots > 0 ? ` · ${totalBots} bot${totalBots === 1 ? '' : 's'}` : ''} · {teams.length} equipos
            </span>
          </h2>
          <p className="text-[0.6875rem] font-bold text-slate-300 short:hidden">
            Cada uno empieza en su propio equipo. «Unirme» para ir con un colega (máx. {CUSTOM_MAX_PER_TEAM} por
            equipo, bots incluidos).
          </p>
          {plan.wormCapApplied && (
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
              className={`${smallButtonClass} bg-slate-800 hover:bg-slate-700 text-amber-300 border-slate-600`}
            >
              <UserRound className="w-4 h-4" aria-hidden="true" /> Ir solo
            </button>
          )}
          {setBots && (
            <>
              <button
                type="button"
                disabled={!fillWouldChange}
                onClick={() => setBots(evened)}
                title="Cada equipo se completa con bots hasta igualar al más grande (si solo hay un equipo, se añade un rival CPU)"
                className={`${smallButtonClass} bg-sky-500 hover:bg-sky-400 text-slate-950 border-sky-300`}
              >
                <Sparkles className="w-4 h-4" aria-hidden="true" /> Rellenar con bots
              </button>
              <button
                type="button"
                disabled={totalBots === 0}
                onClick={() => setBots(noBots())}
                title="Jugar solo entre personas"
                className={`${smallButtonClass} bg-slate-800 hover:bg-slate-700 text-slate-100 border-slate-600`}
              >
                <X className="w-4 h-4" aria-hidden="true" /> Sin bots
              </button>
            </>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 short:gap-2">
        {teams.map((team) => {
          const humans = lobby.players.filter((p) => p.teamIndex === team.teamIndex);
          // Bots never block a human: joining a team full of bots replaces one of them
          const canJoin = inLobby && me && me.teamIndex !== team.teamIndex && team.humans < CUSTOM_MAX_PER_TEAM;
          return (
            <CustomTeamCard
              key={team.teamIndex}
              team={team}
              humans={humans}
              myPlayerId={myPlayerId}
              playerPings={playerPings}
              onJoin={canJoin ? onSwitchTeam : undefined}
              onSetBots={setBots ? (count) => setBots(withBotsAt(botsBySlot, team.teamIndex, count)) : undefined}
              kickFor={(p) => kickFor(props, p)}
            />
          );
        })}

        {setBots && freeSlot !== null && (
          <button
            type="button"
            onClick={() => setBots(withBotsAt(botsBySlot, freeSlot, 1))}
            className={`rounded-2xl border-2 border-dashed ${onlineTeamStyle(freeSlot).borderClass} bg-slate-900/60 hover:bg-slate-800/80 p-3 short:p-2 flex items-center justify-center gap-2 text-sm font-black text-sky-200 cursor-pointer min-h-14`}
          >
            <Bot className="w-5 h-5 text-sky-400" aria-hidden="true" /> Añadir equipo CPU
          </button>
        )}

        {plan.startError && (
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
