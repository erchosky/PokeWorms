import { memo } from 'react';
import { Crown, UserMinus } from 'lucide-react';
import { POKEMON_SKINS } from '../../../../data/pokemonSkins';
import { LobbyPlayerInfo } from '../../../../net/protocol';
import { PingBars } from '../../../OnlineMatchOverlay';
import { WormPreviewCanvas } from '../../../WormPreviewCanvas';

export interface LobbyPlayerRowProps {
  player: LobbyPlayerInfo;
  isMe: boolean;
  pingMs?: number;
  /** Shows the kick button (host, lobby phase, not yourself). */
  onKick?: (player: LobbyPlayerInfo) => void;
}

/** One trainer in a lobby team: Poké-Worm, name, badges, rank, ping and ready state. */
export const LobbyPlayerRow = memo(function LobbyPlayerRow({ player, isMe, pingMs, onKick }: LobbyPlayerRowProps) {
  return (
    <div
      className={`flex items-center gap-2 sm:gap-3 p-2 sm:p-2.5 short:p-1.5 rounded-xl border ${
        isMe ? 'bg-slate-800/95 border-amber-400/80' : 'bg-slate-800/65 border-slate-700'
      }`}
    >
      <div className="flex items-center gap-2 min-w-0 flex-1">
        <WormPreviewCanvas
          skinId={player.skinId}
          size={42}
          celebrating={player.ready}
          animate={player.ready}
          className="shrink-0"
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="font-black text-xs sm:text-sm text-white truncate">{player.name}</span>
            {player.isHost && (
              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-400/20 text-amber-300 text-[0.625rem] font-black">
                <Crown className="w-3 h-3" aria-hidden="true" /> HOST
              </span>
            )}
            {player.partyCode && (
              <span className="px-1.5 py-0.5 rounded bg-fuchsia-500/20 text-fuchsia-300 text-[0.625rem] font-black">
                GRUPO {player.partyCode}
              </span>
            )}
            {isMe && <span className="text-[0.625rem] font-black text-sky-300">(TÚ)</span>}
          </div>
          <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
            {player.tier && (
              <span
                className="px-1.5 py-0.5 rounded bg-slate-950 border text-[0.5625rem] font-black"
                style={{ borderColor: player.tier.color, color: player.tier.color }}
              >
                {player.tier.label} · {player.elo ?? 1000}
              </span>
            )}
            <span className="text-[0.625rem] font-bold text-slate-300">
              {POKEMON_SKINS.find((s) => s.id === player.skinId)?.name}
            </span>
            <PingBars ms={pingMs ?? player.pingMs} compact />
          </div>
        </div>
      </div>
      <div className="flex items-center gap-1.5 shrink-0">
        <span
          className={`px-2 py-1 rounded-lg text-[0.625rem] sm:text-[0.6875rem] font-black text-center ${
            player.ready ? 'bg-emerald-500 text-slate-950' : 'bg-slate-700 text-slate-200'
          }`}
        >
          {player.ready ? 'LISTO' : 'ESPERANDO'}
        </span>
        {onKick && (
          <button
            type="button"
            onClick={() => onKick(player)}
            title={`Expulsar a ${player.name}`}
            aria-label={`Expulsar a ${player.name}`}
            className="p-1.5 rounded-lg bg-rose-900/70 hover:bg-rose-600 text-rose-200 hover:text-white border border-rose-500/60 cursor-pointer"
          >
            <UserMinus className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
});
