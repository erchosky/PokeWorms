import { memo } from 'react';
import { Scale, Worm } from 'lucide-react';
import { ClientUpdateSettingsMessage } from '../../../../net/protocol';
import { CUSTOM_MAX_WORMS_PER_PLAYER } from '../../../../net/teams';

export interface CustomRulesFieldsProps {
  wormsPerPlayer: number;
  balanceTeams: boolean;
  disabled: boolean;
  onChange: (patch: ClientUpdateSettingsMessage) => void;
}

/** Host controls specific to custom rooms: worms per player and team balancing. */
export const CustomRulesFields = memo(function CustomRulesFields({
  wormsPerPlayer,
  balanceTeams,
  disabled,
  onChange,
}: CustomRulesFieldsProps) {
  const options = Array.from({ length: CUSTOM_MAX_WORMS_PER_PLAYER }, (_, i) => i + 1);
  return (
    <div className="space-y-2">
      <div
        role="radiogroup"
        aria-label="Gusanos por jugador"
        className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 min-h-11 px-2.5 py-1 rounded-xl bg-slate-800/70 border border-slate-700"
      >
        <span className="text-xs font-bold text-slate-200 inline-flex items-center gap-1.5">
          <Worm className="w-4 h-4 text-emerald-400" aria-hidden="true" /> Gusanos por jugador
        </span>
        <div className="flex gap-1">
          {options.map((n) => (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={wormsPerPlayer === n}
              disabled={disabled}
              onClick={() => onChange({ wormsPerPlayer: n })}
              className={`w-8 h-8 rounded-lg font-black text-sm cursor-pointer disabled:cursor-default disabled:opacity-60 ${
                wormsPerPlayer === n
                  ? 'bg-emerald-400 text-slate-950'
                  : 'bg-slate-900 text-slate-200 hover:bg-slate-700'
              }`}
            >
              {n}
            </button>
          ))}
        </div>
      </div>
      <label
        className="flex items-center justify-between gap-2 min-h-11 px-2.5 rounded-xl bg-slate-800/70 border border-slate-700 cursor-pointer"
        title="Si un equipo tiene menos jugadores, cada uno controla más gusanos para igualar"
      >
        <span className="text-xs font-bold text-slate-200 inline-flex items-center gap-1.5">
          <Scale className="w-4 h-4 text-amber-300" aria-hidden="true" /> Igualar gusanos entre equipos
        </span>
        <input
          type="checkbox"
          disabled={disabled}
          checked={balanceTeams}
          onChange={(e) => onChange({ balanceTeams: e.target.checked })}
          className="w-5 h-5 accent-amber-400"
        />
      </label>
    </div>
  );
});
