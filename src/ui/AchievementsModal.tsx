import { memo } from 'react';
import { Award, CheckCircle2, Lock, Sparkles } from 'lucide-react';
import { POKEMON_SKINS } from '../data/pokemonSkins';
import {
  ACHIEVEMENTS,
  computeLevelFromXp,
  getUnlockedOfflineSkins,
  TIERED_ACHIEVEMENTS,
} from '../data/progression';
import { useGameStore } from '../store/useGameStore';
import { ModalDialog } from './ModalDialog';

interface AchievementsModalProps {
  open: boolean;
  onClose: () => void;
}

export const AchievementsModal = memo(function AchievementsModal({
  open,
  onClose,
}: AchievementsModalProps) {
  const profile = useGameStore((s) => s.trainerProfile);
  const language = useGameStore((s) => s.language);
  const setUnlockAllOfflineOverride = useGameStore((s) => s.setUnlockAllOfflineOverride);

  if (!open) return null;

  const unlocked = new Set(profile.unlockedAchievements);
  const lvInfo = computeLevelFromXp(profile.xp);
  const unlockedSkinsCount = getUnlockedOfflineSkins(profile).size;

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title="Logros y Progresión de Entrenador"
      subtitle={`Nivel ${lvInfo.level} · ${unlocked.size}/${ACHIEVEMENTS.length} logros completados · ${unlockedSkinsCount}/${POKEMON_SKINS.length} Poké-Worms offline`}
      maxWidthClass="max-w-3xl"
    >
      <div className="space-y-4">
        {/* Trainer XP Progress Banner */}
        <div className="bg-slate-800/80 border border-slate-700 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1.5 flex-1 min-w-[200px]">
            <div className="flex items-center justify-between text-xs font-black">
              <span className="inline-flex items-center gap-1.5 text-amber-300">
                <Sparkles className="w-4 h-4" aria-hidden="true" />
                Entrenador Nivel {lvInfo.level}
              </span>
              <span className="text-slate-300 tabular-nums">
                {lvInfo.currentLevelXp} / {lvInfo.nextLevelXp} XP
              </span>
            </div>
            <div className="h-3 rounded-full bg-slate-950 border border-slate-700 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-amber-400 to-emerald-400 transition-all"
                style={{ width: `${Math.round(lvInfo.progressRatio * 100)}%` }}
              />
            </div>
            <p className="text-[0.6875rem] text-slate-400">
              Cada nivel desbloquea 2 nuevos Poké-Worms en offline. En Online siempre están todos los {POKEMON_SKINS.length} disponibles.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setUnlockAllOfflineOverride(!profile.unlockAllOfflineOverride)}
            className={`px-3 py-1.5 rounded-xl text-xs font-black cursor-pointer ${
              profile.unlockAllOfflineOverride
                ? 'bg-emerald-500 text-slate-950'
                : 'bg-slate-700 hover:bg-slate-600 text-slate-200'
            }`}
          >
            {profile.unlockAllOfflineOverride
              ? `Modo Sandbox: Todos ${POKEMON_SKINS.length} desbloqueados`
              : `Activar Sandbox (${POKEMON_SKINS.length} offline)`}
          </button>
        </div>

        {/* Tiered Career Achievements (Bronze / Silver / Gold) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {TIERED_ACHIEVEMENTS.map((tier) => {
            const val = profile[tier.metric] ?? 0;
            const rank =
              val >= tier.gold
                ? { label: 'ORO', cls: 'text-amber-300 border-amber-400/70 bg-amber-500/15', target: tier.gold }
                : val >= tier.silver
                  ? { label: 'PLATA', cls: 'text-slate-200 border-slate-300/60 bg-slate-400/15', target: tier.gold }
                  : val >= tier.bronze
                    ? { label: 'BRONCE', cls: 'text-orange-300 border-orange-400/60 bg-orange-500/15', target: tier.silver }
                    : { label: '—', cls: 'text-slate-400 border-slate-700 bg-slate-900/70', target: tier.bronze };
            const pct = Math.min(100, Math.round((val / Math.max(1, rank.target)) * 100));
            return (
              <div key={tier.id} className={`p-3 rounded-2xl border space-y-1.5 ${rank.cls}`}>
                <div className="flex items-center justify-between text-xs font-black">
                  <span>{language === 'en' ? tier.titleEn : tier.titleEs}</span>
                  <span className="px-2 py-0.5 rounded bg-slate-950/70 text-[0.625rem]">
                    {rank.label} · {val}/{rank.target}
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-slate-950/80 overflow-hidden">
                  <div className="h-full bg-amber-400 transition-all" style={{ width: `${pct}%` }} />
                </div>
              </div>
            );
          })}
        </div>

        {/* 30 Achievements Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {ACHIEVEMENTS.map((ach) => {
            const done = unlocked.has(ach.id);
            return (
              <div
                key={ach.id}
                className={`flex items-start gap-3 p-3 rounded-2xl border ${
                  done
                    ? 'bg-emerald-950/35 border-emerald-500/60'
                    : 'bg-slate-900/75 border-slate-800 opacity-80'
                }`}
              >
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                    done ? 'bg-emerald-500 text-slate-950' : 'bg-slate-800 text-slate-500'
                  }`}
                >
                  {done ? (
                    <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
                  ) : (
                    <Lock className="w-4 h-4" aria-hidden="true" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className={`text-xs font-black truncate ${done ? 'text-white' : 'text-slate-300'}`}>
                      {ach.title}
                    </p>
                    <span className="inline-flex items-center gap-0.5 text-[0.625rem] font-black text-amber-300 shrink-0">
                      <Award className="w-3 h-3" aria-hidden="true" />+{ach.xpReward} XP
                    </span>
                  </div>
                  <p className="text-[0.6875rem] text-slate-400 mt-0.5 leading-snug">
                    {ach.description}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </ModalDialog>
  );
});
