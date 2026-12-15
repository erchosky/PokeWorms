import { memo, useState } from 'react';
import { Map as MapIcon, Undo2, X } from 'lucide-react';
import { getSignatureForSkin } from '../../data/signatureMoves';
import { getWeatherById, WeatherId } from '../../data/weather';
import { recommendWeapons } from '../../data/weaponAdvice';
import { TYPE_META } from '../../data/typeChart';
import type { HudSnapshot } from '../../engine/types';
import { useGameStore } from '../../store/useGameStore';
import { useOnlineStore } from '../../store/useOnlineStore';

/** What a forecast means for the next shot, in one short line. */
const FORECAST_HINT: Partial<Record<WeatherId, string>> = {
  rain: 'Agua +20% · Fuego -20% · apaga fuego',
  sun: 'Fuego +20% · Agua -20% · Planta +3 HP',
  fog: 'Sin guía de tiro (Fantasma inmune)',
  sandstorm: '-4 HP/turno (Roca inmune) · mira tiembla',
  hail: 'Suelo resbaladizo · congela charcos',
  gale: 'Viento ×1,5 · arrastra a los ligeros',
  clear: 'Sin efectos de clima',
};

/**
 * Weather forecast you can act on: what comes next and when, so you keep a Water attack for the
 * rain or spend the Fire one before it starts. Loud on the turn before the change.
 */
export const ForecastChip = memo(function ForecastChip({ hud }: { hud: HudSnapshot }) {
  if (hud.nextWeather === hud.weather || hud.weatherTurnsLeft <= 0) return null;
  const next = getWeatherById(hud.nextWeather);
  const soon = hud.weatherTurnsLeft <= 1;
  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-xl border text-[0.625rem] font-black ${
        soon ? 'bg-amber-400/95 text-slate-950 border-black motion-safe:animate-pulse' : 'bg-slate-950/92 text-sky-100 border-slate-700'
      }`}
      title={`${next.name}: ${next.description}`}
    >
      <span className="short:hidden">{soon ? 'Siguiente turno' : `En ${hud.weatherTurnsLeft} turnos`}: {next.emoji} {next.name}</span>
      <span className="hidden short:inline">{next.emoji} {soon ? 'Próximo' : `en ${hud.weatherTurnsLeft}t`}</span>
      <span className={`short:hidden ${soon ? 'font-extrabold' : 'font-bold text-slate-300'}`}>
        ({FORECAST_HINT[next.id] ?? next.shortEffect})
      </span>
    </span>
  );
});

/**
 * The active worm's signature move: one charge per match. Shows its own name, glows while ready,
 * reads "Activa" while armed this turn, then greys out for the rest of the match.
 */
export const SignatureButton = memo(function SignatureButton({ hud, canUse, touch }: { hud: HudSnapshot; canUse: boolean; touch: boolean }) {
  const state = hud.activeWormSignature;
  if (!state) return null;
  const sig = getSignatureForSkin(hud.activeWormSkinId);
  const ready = state === 'ready';
  const live = state === 'armed' || state === 'guard';
  const usable = ready && canUse && hud.phase === 'PLAYER_CONTROL';
  return (
    <button
      type="button"
      disabled={!usable}
      onClick={() => window.dispatchEvent(new CustomEvent('pokeworms:use-signature'))}
      title={`${sig.name} (${sig.verb}) — ${sig.description}${touch ? '' : ' · Tecla F / LT'} · 1 uso por partida`}
      aria-label={`Movimiento firma: ${sig.name}`}
      className={`shrink-0 inline-flex items-center justify-center gap-1 px-2 py-1.5 pointer-coarse:min-h-[2.75rem] short:pointer-coarse:min-w-[2.75rem] rounded-lg border-2 text-[0.6875rem] font-black cursor-pointer disabled:cursor-default max-w-[9rem] ${
        live
          ? 'bg-white text-slate-950 border-black'
          : ready
            ? 'text-slate-950 border-black hover:brightness-110 disabled:opacity-60'
            : 'bg-slate-800 text-slate-500 border-slate-700'
      }`}
      style={ready ? { background: sig.color, boxShadow: usable ? `0 0 12px ${sig.color}` : undefined } : undefined}
    >
      <span aria-hidden="true">{sig.emoji}</span>
      <span className="truncate short:hidden">{live ? '¡Activa!' : state === 'used' ? 'Usada' : sig.name}</span>
      {!touch && ready && <kbd className="text-[0.5625rem] opacity-70">F</kbd>}
    </button>
  );
});

/** Whole-map tactical view toggle (also M, Select on a pad, or pinch out past the minimum). */
export const TacticalViewButton = memo(function TacticalViewButton({ touch, active }: { touch: boolean; active: boolean }) {
  const title = active ? 'Volver al combate' : 'Vista táctica del mapa';
  const Icon = active ? Undo2 : MapIcon;
  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new CustomEvent('pokeworms:toggle-tactical'))}
      title={touch ? title : title + ' (M)'}
      aria-label={title}
      aria-pressed={active}
      className={`inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-xl comic-border-sm text-xs font-black cursor-pointer ${active
        ? 'bg-amber-300 text-slate-950 hover:bg-amber-200'
        : 'bg-slate-950/92 text-sky-300 hover:bg-slate-800'}`}
    >
      <Icon aria-hidden="true" />
      <span className="hidden lg:inline short:hidden">{active ? 'Volver' : 'Mapa'}{!touch && ' (M)'}</span>
    </button>
  );
});

/**
 * Soft tips for the first two quick matches of a new player: one short line per own turn (the
 * elemental edge vs the nearest rival, the held item, the signature move, the tactical view).
 * Never blocks anything and closes for good with ×.
 */
export const NewcomerTip = memo(function NewcomerTip({ hud, humanTurn, touch }: { hud: HudSnapshot; humanTurn: boolean; touch: boolean }) {
  const cfg = useGameStore((s) => s.activeMatchConfig);
  const matchesPlayed = useGameStore((s) => s.trainerProfile.matchesPlayed);
  const online = useOnlineStore((s) => s.inOnlineMatch);
  const [closed, setClosed] = useState(false);
  const eligible =
    !closed && !online && matchesPlayed < 2 && cfg && !cfg.tutorial && !cfg.story && !cfg.isDailyChallenge && !cfg.practice;
  if (!eligible || !humanTurn || hud.phase !== 'PLAYER_CONTROL') return null;
  const ownTurn = Math.max(1, hud.activeTeamTurnNumber);
  if (ownTurn > 5) return null;

  let tip: string;
  const recs = recommendWeapons(hud.activeTeamAmmo, hud.nearestEnemyType, hud.activeTeamTurnNumber, false, 1);
  if (ownTurn === 1) {
    tip = touch
      ? 'Mantén Fuego para cargar y suelta para lanzar.'
      : 'Mantén Espacio para cargar y suelta para disparar. W/S apuntan, A/D mueven.';
  } else if (ownTurn === 2 && recs[0] && hud.nearestEnemyType) {
    tip = `Ventaja de tipo: ${recs[0].weapon.name} hace ×${recs[0].multiplier} contra ${TYPE_META[hud.nearestEnemyType].label} (${hud.nearestEnemyName ?? 'el rival'}). Búscalo con ↑ en el Arsenal.`;
  } else if (ownTurn === 3 && hud.activeWormHeldItem !== 'none') {
    tip = 'Tu Poké-Worm lleva un objeto equipado: mira su icono junto a la vida. La Banda Focus te salva de un golpe mortal.';
  } else if (ownTurn === 4) {
    tip = `✦ Movimiento firma: ${getSignatureForSkin(hud.activeWormSkinId).name}. 1 uso por Poké-Worm${touch ? '' : ' (tecla F)'}.`;
  } else {
    tip = `Vista táctica: ${touch ? 'toca el mapa de arriba' : 'pulsa M'} para ver todo el mapa y planear tiros largos.`;
  }
  return (
    <div
      role="status"
      className="pointer-events-auto max-w-[min(30rem,92vw)] flex items-start gap-2 px-3 py-1.5 rounded-xl bg-emerald-950/92 border border-emerald-400/60 text-emerald-50 text-[0.6875rem] font-bold shadow-lg animate-fade-in-up"
    >
      <span aria-hidden="true">💡</span>
      <span className="leading-snug">{tip}</span>
      <button type="button" onClick={() => setClosed(true)} aria-label="Ocultar consejos" className="shrink-0 text-emerald-300 hover:text-white cursor-pointer">
        <X className="w-3.5 h-3.5" aria-hidden="true" />
      </button>
    </div>
  );
});
