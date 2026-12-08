import { memo } from 'react';
import { Bot, UserPlus, UserRound, Users } from 'lucide-react';
import { LobbyPlayerInfo, LobbySnapshot, OnlineTeamIndex } from '../../../net/protocol';
import {
  CUSTOM_MAX_PER_TEAM,
  CUSTOM_MAX_PLAYERS,
  CUSTOM_MAX_TOTAL_WORMS,
  customWormsPerTeam,
  sanitizeWormsPerPlayer,
  firstEmptyTeamSlot,
  maxPerTeamFor,
  onlineTeamName,
  onlineTeamStyle,
} from '../../../net/onlineTeams';
import { LobbyPlayerRow } from './LobbyPlayerRow';

export interface LobbyTeamsBoardProps {
  lobby: LobbySnapshot;
  myPlayerId: string;
  playerPings: Record<string, number>;
  /** Kick handler, only passed when the viewer may kick (host, lobby phase). */
  onKick?: (player: LobbyPlayerInfo) => void;
  onSwitchTeam: (teamIndex: OnlineTeamIndex | 'solo') => void;
}

/** Picks the right team layout for the room mode. */
export const LobbyTeamsBoard = memo(function LobbyTeamsBoard(props: LobbyTeamsBoardProps) {
  return props.lobby.settings.mode === 'custom' ? <CustomTeamsBoard {...props} /> : <TwoSidedTeamsBoard {...props} />;
});

function canKick(props: LobbyTeamsBoardProps, p: LobbyPlayerInfo) {
  return props.onKick && p.playerId !== props.myPlayerId ? props.onKick : undefined;
}

// ==================== 1v1 / 4v4: RED vs BLUE ====================

function TwoSidedTeamsBoard(props: LobbyTeamsBoardProps) {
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
                    onKick={canKick(props, slot)}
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
}

// ==================== CUSTOM: ANY NUMBER OF COLORED TEAMS ====================

function CustomTeamsBoard(props: LobbyTeamsBoardProps) {
  const { lobby, myPlayerId, playerPings, onSwitchTeam } = props;
  const inLobby = lobby.phase === 'lobby';
  const me = lobby.players.find((p) => p.playerId === myPlayerId);

  const byTeam = new Map<OnlineTeamIndex, LobbyPlayerInfo[]>();
  for (const p of lobby.players) {
    const list = byTeam.get(p.teamIndex);
    if (list) list.push(p);
    else byTeam.set(p.teamIndex, [p]);
  }
  const teams = Array.from(byTeam.entries()).sort((a, b) => a[0] - b[0]);
  const freeSlot = firstEmptyTeamSlot('custom', byTeam.keys());
  const showCpu = lobby.settings.fillWithBots || teams.length < 2;
  const cpuSlot = showCpu ? freeSlot : null;

  // Same worm math as the server, so everyone sees what each team will field
  const sizes = teams.map(([, ps]) => ps.length);
  if (cpuSlot !== null) sizes.push(1);
  const wpp = sanitizeWormsPerPlayer(lobby.settings.wormsPerPlayer);
  const balanced = lobby.settings.balanceTeams !== false;
  const worms = customWormsPerTeam(sizes, wpp, balanced);
  const requested = balanced ? Math.max(...sizes) * wpp * sizes.length : sizes.reduce((n, k) => n + k * wpp, 0);
  const capped = worms.reduce((n, k) => n + k, 0) < requested;
  const imSharing = Boolean(me && (byTeam.get(me.teamIndex)?.length ?? 0) > 1);
  const isFreeForAll = teams.every(([, ps]) => ps.length === 1);

  return (
    <section aria-labelledby="custom-teams-title" className="space-y-2.5 short:space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-900/90 rounded-2xl comic-border px-3 py-2.5 short:py-2">
        <div className="min-w-0">
          <h2 id="custom-teams-title" className="font-black text-base text-white flex items-center gap-1.5">
            <Users className="w-4 h-4 text-amber-300" aria-hidden="true" />
            {isFreeForAll ? 'Todos contra todos' : 'Equipos libres'}
            <span className="text-xs font-extrabold text-slate-300">
              · {lobby.players.length}/{CUSTOM_MAX_PLAYERS} jugadores · {teams.length + (cpuSlot !== null ? 1 : 0)} equipos
            </span>
          </h2>
          <p className="text-[0.6875rem] font-bold text-slate-300 short:hidden">
            Cada uno empieza en su propio equipo. Pulsa «Unirme» en el equipo de un colega para ir juntos
            (máx. {CUSTOM_MAX_PER_TEAM} por equipo).
          </p>
          {capped && (
            <p className="text-[0.6875rem] font-black text-amber-300">
              Tope de {CUSTOM_MAX_TOTAL_WORMS} gusanos en el mapa: se reparten a partes iguales.
            </p>
          )}
        </div>
        {inLobby && imSharing && freeSlot !== null && (
          <button
            type="button"
            onClick={() => onSwitchTeam('solo')}
            className="min-h-10 inline-flex items-center gap-1.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-black text-amber-300 border border-slate-600 cursor-pointer"
          >
            <UserRound className="w-4 h-4" aria-hidden="true" /> Ir solo
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 short:gap-2">
        {teams.map(([teamIdx, players], i) => {
          const style = onlineTeamStyle(teamIdx);
          const isMine = me?.teamIndex === teamIdx;
          const isFull = players.length >= CUSTOM_MAX_PER_TEAM;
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
                  </h3>
                  <span className="text-[0.6875rem] font-extrabold text-slate-300 shrink-0">
                    {players.length}/{CUSTOM_MAX_PER_TEAM} · {worms[i]} gusano{worms[i] === 1 ? '' : 's'}
                  </span>
                </div>
                {inLobby && me && !isMine && !isFull && (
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
                {players.map((p) => (
                  <LobbyPlayerRow
                    key={p.playerId}
                    player={p}
                    isMe={p.playerId === myPlayerId}
                    pingMs={playerPings[p.playerId]}
                    onKick={canKick(props, p)}
                  />
                ))}
              </div>
            </div>
          );
        })}

        {cpuSlot !== null && (
          <div
            className={`bg-slate-900/70 rounded-2xl border-2 border-dashed ${onlineTeamStyle(cpuSlot).borderClass} p-3 short:p-2 flex items-center gap-2 text-xs font-bold text-sky-200`}
          >
            <Bot className="w-5 h-5 text-sky-400 shrink-0" aria-hidden="true" />
            <span>
              {lobby.settings.fillWithBots
                ? `Equipo CPU · ${worms[worms.length - 1]} gusanos`
                : 'Estáis todos en el mismo equipo: separaos o activa «Equipo CPU».'}
            </span>
          </div>
        )}
      </div>
    </section>
  );
}
