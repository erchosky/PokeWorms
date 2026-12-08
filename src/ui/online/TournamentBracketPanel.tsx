import React from 'react';
import { TournamentBracketState } from '../../net/protocol';

interface TournamentBracketPanelProps {
  tournament: TournamentBracketState | null | undefined;
  isHost: boolean;
  connectedPlayersCount: number;
  onStartTournament: () => void;
  onCancelTournament: () => void;
}

export const TournamentBracketPanel: React.FC<TournamentBracketPanelProps> = ({
  tournament,
  isHost,
  connectedPlayersCount,
  onStartTournament,
  onCancelTournament,
}) => {
  if (!tournament) {
    if (!isHost) return null;
    const canStart = connectedPlayersCount >= 3 && connectedPlayersCount <= 8;
    const bracketSize = connectedPlayersCount <= 4 ? 4 : 8;
    const byes = canStart ? bracketSize - connectedPlayersCount : 0;
    return (
      <div className="bg-amber-950/35 border border-amber-400/35 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-xs font-black text-amber-300 uppercase tracking-wider">
            🏆 Modo Torneo en Cuadro (3 a 8 jugadores · Casual)
          </div>
          <div className="text-[0.6875rem] text-amber-100/75">
            Eliminatorias automáticas 1v1 en sala privada (sin ELO). Los demás jugadores espectan cada cruce.
            {byes > 0 ? ` Con ${connectedPlayersCount} jugadores habrá ${byes} pase(s) directo(s) BYE para los cabezas de serie.` : ''}
          </div>
        </div>
        <button
          type="button"
          disabled={!canStart}
          onClick={onStartTournament}
          className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-slate-950 font-black text-xs transition"
        >
          {canStart
            ? `Iniciar Torneo (${bracketSize})`
            : `Faltan jugadores (${connectedPlayersCount}/3 mín.)`}
        </button>
      </div>
    );
  }

  const rounds = Array.from(new Set(tournament.matches.map((m) => m.roundIndex))).sort(
    (a, b) => a - b,
  );
  const roundLabel = (idx: number) => {
    const remaining = rounds.length - idx;
    if (remaining === 1) return 'Final';
    if (remaining === 2) return 'Semifinales';
    return 'Cuartos';
  };

  return (
    <div className="bg-amber-950/35 border border-amber-400/45 rounded-xl p-3 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-xs font-black text-amber-300 uppercase tracking-wider">
            🏆 Torneo Eliminatorio ({tournament.size} plazas)
          </div>
          {tournament.championName ? (
            <div className="text-sm font-black text-emerald-300">
              👑 ¡Campeón: {tournament.championName}!
            </div>
          ) : (
            <div className="text-[0.6875rem] text-amber-100/80">
              Pulsa &quot;Iniciar Partida&quot; para lanzar el cruce activo del cuadro.
            </div>
          )}
        </div>
        {isHost && (
          <button
            type="button"
            onClick={onCancelTournament}
            className="px-2.5 py-1 rounded-lg bg-rose-900/70 hover:bg-rose-800 border border-rose-500/40 text-rose-100 text-[0.6875rem] font-bold transition"
          >
            Cerrar Torneo
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
        {rounds.map((r) => (
          <div key={r} className="bg-slate-950/60 border border-white/10 rounded-lg p-2 space-y-1.5">
            <div className="text-[0.625rem] font-black uppercase tracking-wider text-slate-400">
              {roundLabel(r)}
            </div>
            {tournament.matches
              .filter((m) => m.roundIndex === r)
              .map((m) => {
                const isActive = m.status === 'active';
                return (
                  <div
                    key={m.matchId}
                    className={`rounded-md p-1.5 border text-xs ${
                      isActive
                        ? 'bg-amber-500/15 border-amber-400 text-amber-100'
                        : m.status === 'done'
                          ? 'bg-slate-900/80 border-emerald-500/30 text-slate-300'
                          : 'bg-slate-900/50 border-white/10 text-slate-400'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span
                        className={`truncate ${
                          m.winnerId && m.winnerId === m.playerAId
                            ? 'font-black text-emerald-300'
                            : ''
                        }`}
                      >
                        {m.playerAName ?? 'BYE / Pendiente'}
                      </span>
                      {m.winnerId && m.winnerId === m.playerAId && <span>🏆</span>}
                    </div>
                    <div className="text-[0.5625rem] text-slate-500 font-bold">vs</div>
                    <div className="flex items-center justify-between">
                      <span
                        className={`truncate ${
                          m.winnerId && m.winnerId === m.playerBId
                            ? 'font-black text-emerald-300'
                            : ''
                        }`}
                      >
                        {m.playerBName ?? 'BYE / Pendiente'}
                      </span>
                      {m.winnerId && m.winnerId === m.playerBId && <span>🏆</span>}
                    </div>
                  </div>
                );
              })}
          </div>
        ))}
      </div>
    </div>
  );
};
