import { memo } from 'react';
import { Lock, Ticket } from 'lucide-react';
import { getSkinById, PokemonSkinId, ROLE_META } from '../../data/pokemonSkins';
import { TYPE_META } from '../../data/typeChart';
import {
  ACHIEVEMENT_SKIN_REWARDS,
  ACHIEVEMENTS,
  getCaptureTickets,
  getTicketCost,
  getUnlockedOfflineSkins,
  LEVEL_UNLOCK_SKINS,
  TrainerProfile,
} from '../../data/progression';
import { getSignatureForSkin } from '../../data/signatureMoves';
import { useGameStore } from '../../store/useGameStore';
import { WormPreviewCanvas } from '../WormPreviewCanvas';

/**
 * Capture Catalogue: the player picks which Poké-Worm to unlock next with Capture Tickets (1 for
 * the catalogue ones, 2 to buy an achievement Poké-Worm early). Each card shows its role and
 * signature move, so the choice is about how you want to play, not only about looks.
 */
export const CaptureCatalog = memo(function CaptureCatalog({ profile, compact = false }: { profile: TrainerProfile; compact?: boolean }) {
  const redeem = useGameStore((s) => s.redeemCaptureTicket);
  const tickets = getCaptureTickets(profile);
  const unlocked = getUnlockedOfflineSkins(profile);
  const achBySkin = new Map(Object.entries(ACHIEVEMENT_SKIN_REWARDS).map(([a, sk]) => [sk, a]));
  const pool: PokemonSkinId[] = [
    ...LEVEL_UNLOCK_SKINS,
    ...Object.values(ACHIEVEMENT_SKIN_REWARDS),
  ];

  return (
    <section className="space-y-2" aria-label="Catálogo de Captura">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-xs font-black text-amber-300 inline-flex items-center gap-1.5">
          <Ticket className="w-4 h-4" aria-hidden="true" /> Catálogo de Captura
        </h3>
        <span
          className={`px-2 py-0.5 rounded-lg text-[0.6875rem] font-black tabular-nums border ${
            tickets.available > 0 ? 'bg-amber-400 text-slate-950 border-black animate-pulse' : 'bg-slate-900 text-slate-300 border-slate-700'
          }`}
        >
          🎟️ {tickets.available} {tickets.available === 1 ? 'ticket' : 'tickets'}
        </span>
      </div>
      {!compact && (
        <p className="text-[0.6875rem] text-slate-400 leading-snug">
          Tú eliges el orden. Ganas 1 ticket por nivel de Entrenador hasta el 16 (luego 1 cada 3 niveles), con
          las misiones semanales y con las rachas del Reto Diario.
          {tickets.nextTicketLevel ? ` Próximo ticket por nivel: Nv ${tickets.nextTicketLevel}.` : ''}
        </p>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
        {pool.map((id) => {
          const skin = getSkinById(id);
          const has = unlocked.has(id);
          const cost = getTicketCost(id) ?? 1;
          const afford = tickets.available >= cost;
          const sig = getSignatureForSkin(id);
          const achId = achBySkin.get(id);
          const ach = achId ? ACHIEVEMENTS.find((a) => a.id === achId) : undefined;
          return (
            <div
              key={id}
              className={`flex items-center gap-2 p-1.5 rounded-xl border ${
                has ? 'bg-emerald-950/30 border-emerald-600/50' : 'bg-slate-950/60 border-slate-800'
              }`}
            >
              <span className={has ? '' : 'grayscale-[0.6] opacity-80'}>
                <WormPreviewCanvas skinId={id} size={34} animate={false} />
              </span>
              <span className="min-w-0 flex-1 text-[0.6875rem] leading-tight">
                <span className="block font-black text-white truncate">
                  {skin.name}{' '}
                  <span className="font-bold text-slate-400">
                    · {ROLE_META[skin.role].emoji} {ROLE_META[skin.role].label} · {TYPE_META[skin.type].label}
                  </span>
                </span>
                <span className="block text-sky-300 truncate" title={sig.description}>
                  ✦ {sig.name}
                </span>
                {ach && !has && <span className="block text-slate-500 truncate">o logro «{ach.title}»</span>}
              </span>
              {has ? (
                <span className="text-[0.625rem] font-black text-emerald-300 shrink-0">Tuyo</span>
              ) : (
                <button
                  type="button"
                  disabled={!afford}
                  onClick={() => redeem(id)}
                  title={afford ? `Canjear por ${cost} ticket${cost > 1 ? 's' : ''}` : `Necesitas ${cost} ticket${cost > 1 ? 's' : ''}`}
                  className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[0.625rem] font-black border border-black bg-amber-400 hover:bg-amber-300 text-slate-950 cursor-pointer disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500 disabled:border-slate-700"
                >
                  {afford ? '🎟️' : <Lock className="w-3 h-3" aria-hidden="true" />} {cost}
                </button>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
});
