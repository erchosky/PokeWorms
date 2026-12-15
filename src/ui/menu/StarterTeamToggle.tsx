import { memo } from 'react';
import { Star } from 'lucide-react';
import { getUnlockedOfflineSkins } from '../../data/progression';
import { useGameStore } from '../../store/useGameStore';
import type { AppLanguage } from '../../i18n';

/**
 * «Mi Equipo Titular» under the Play button: Quick Match with one of your saved teams (its own
 * items included) instead of a random squad. Saved teams come from the custom setup and travel
 * with the account.
 */
export const StarterTeamToggle = memo(function StarterTeamToggle({ language }: { language: AppLanguage }) {
  const profile = useGameStore((s) => s.trainerProfile);
  const setStarterPreset = useGameStore((s) => s.setStarterPreset);
  const presets = profile.savedTeamPresets ?? [];
  const unlocked = getUnlockedOfflineSkins(profile);
  const usable = presets.filter((p) => p.members.some((m) => unlocked.has(m.skinId)));
  const current = usable.find((p) => p.id === profile.starterPresetId);
  const en = language === 'en';

  if (usable.length === 0) {
    return (
      <p className="self-center text-center text-[0.5625rem] font-bold text-slate-200 -mt-1 px-2 py-0.5 rounded-md bg-slate-950/80 border border-white/10">
        <Star className="inline w-2.5 h-2.5 -mt-0.5 mr-0.5" aria-hidden="true" />
        {en
          ? 'Random team with held items. Save a team in Custom to play it here.'
          : 'Equipo al azar con objetos. Guarda un equipo en Personalizada para jugarlo aquí.'}
      </p>
    );
  }

  return (
    <label className="self-center flex items-center justify-center gap-1.5 -mt-1 px-2 py-0.5 rounded-lg bg-slate-950/80 border border-white/10 text-[0.625rem] font-black text-slate-200">
      <Star className={`w-3 h-3 ${current ? 'text-amber-300 fill-amber-300' : 'text-slate-400'}`} aria-hidden="true" />
      <span>{en ? 'My Starting Team' : 'Mi Equipo Titular'}:</span>
      <select
        value={current?.id ?? ''}
        onChange={(e) => setStarterPreset(e.target.value || null)}
        className="max-w-[11rem] truncate rounded-md bg-slate-950/90 border border-white/15 px-1.5 py-0.5 text-[0.625rem] font-black text-white cursor-pointer"
        aria-label={en ? 'Team for Quick Match' : 'Equipo para Partida Rápida'}
      >
        <option value="">{en ? 'Random (with items)' : 'Al azar (con objetos)'}</option>
        {usable.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </select>
    </label>
  );
});
