import { memo, useMemo, useState } from 'react';
import { Award, CheckCircle2, ChevronDown, Lock, Medal, Sparkles, Trophy, Unlock } from 'lucide-react';
import { getSkinById, POKEMON_SKINS, PokemonSkinId } from '../data/pokemonSkins';
import {
  ACHIEVEMENT_CATEGORIES,
  ACHIEVEMENT_SKIN_REWARDS,
  AchievementCategory,
  AchievementDef,
  ACHIEVEMENTS,
  computeLevelFromXp,
  getLevelRewardLabels,
  getRewardLevels,
  getTrainerTitle,
  getUnlockedOfflineSkins,
  LAST_SKIN_LEVEL,
  LEVEL_UNLOCK_SKINS,
  STARTER_UNLOCKED_SKINS,
  TIERED_ACHIEVEMENTS,
  TrainerProfile,
} from '../data/progression';
import { useGameStore } from '../store/useGameStore';
import { ModalDialog } from './ModalDialog';
import { CaptureCatalog } from './profile/CaptureCatalog';
import { WormPreviewCanvas } from './WormPreviewCanvas';

export interface AchievementsModalProps {
  open: boolean;
  onClose: () => void;
}

type Tab = 'achievements' | 'unlocks' | 'medals';
type Filter = 'progress' | 'done' | 'all';

/** Locked achievements shown per category before the "show more" toggle. */
const PREVIEW_PER_CATEGORY = 3;

function progressRatio(def: AchievementDef, profile: TrainerProfile): number {
  if (!def.progress) return 0;
  const { current, target } = def.progress(profile);
  return target > 0 ? Math.min(1, current / target) : 0;
}

export const AchievementsModal = memo(function AchievementsModal({
  open,
  onClose,
}: AchievementsModalProps) {
  const profile = useGameStore((s) => s.trainerProfile);
  const [tab, setTab] = useState<Tab>('achievements');
  const [visited, setVisited] = useState<{ achievements: boolean; unlocks: boolean; medals: boolean }>({
    achievements: true,
    unlocks: false,
    medals: false,
  });

  const unlocked = useMemo(() => new Set(profile.unlockedAchievements), [profile.unlockedAchievements]);
  const doneCount = useMemo(() => {
    let n = 0;
    for (const a of ACHIEVEMENTS) if (unlocked.has(a.id)) n++;
    return n;
  }, [unlocked]);
  const lvInfo = useMemo(() => computeLevelFromXp(profile.xp), [profile.xp]);
  const unlockedSkinsCount = useMemo(() => getUnlockedOfflineSkins(profile).size, [profile]);

  if (!open) return null;

  const selectTab = (next: Tab) => {
    setTab(next);
    setVisited((prev) => (prev[next] ? prev : { ...prev, [next]: true }));
  };

  return (
    <ModalDialog
      panorama="cinnabar_volcano"
      open={open}
      onClose={onClose}
      title="Logros y Progresión"
      subtitle={`Nivel ${lvInfo.level} · ${doneCount}/${ACHIEVEMENTS.length} logros · ${unlockedSkinsCount}/${POKEMON_SKINS.length} Poké-Worms`}
      maxWidthClass="max-w-3xl"
    >
      <div className="space-y-3">
        {/* Trainer XP banner */}
        <div className="bg-slate-800/80 border border-slate-700 rounded-2xl p-3 space-y-1.5">
          <div className="flex items-center justify-between text-xs font-black">
            <span className="inline-flex items-center gap-1.5 text-amber-300">
              <Sparkles className="w-4 h-4" aria-hidden="true" />
              Entrenador Nivel {lvInfo.level} · {getTrainerTitle(lvInfo.level)}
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
            Ganas XP jugando partidas, completando logros y reclamando misiones. Los niveles dan Tickets de
            Captura (canjéalos por el Poké-Worm que tú elijas), títulos y estilos; algunos logros regalan un Poké-Worm concreto.
          </p>
        </div>

        {/* Tabs */}
        <div role="tablist" className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-slate-950/70 border border-slate-800">
          {(
            [
              { id: 'achievements', label: 'Logros', icon: <Trophy className="w-4 h-4" aria-hidden="true" />, sub: `${doneCount}/${ACHIEVEMENTS.length}` },
              { id: 'unlocks', label: 'Recompensas', icon: <Unlock className="w-4 h-4" aria-hidden="true" />, sub: `${unlockedSkinsCount}/${POKEMON_SKINS.length}` },
              { id: 'medals', label: 'Medallas', icon: <Medal className="w-4 h-4" aria-hidden="true" />, sub: `${TIERED_ACHIEVEMENTS.length}` },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => selectTab(t.id)}
              className={`flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-black cursor-pointer transition-colors ${
                tab === t.id ? 'bg-amber-400 text-slate-950' : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              {t.icon} {t.label}
              <span className={`text-[0.625rem] tabular-nums ${tab === t.id ? 'text-slate-900/70' : 'text-slate-500'}`}>{t.sub}</span>
            </button>
          ))}
        </div>

        {visited.achievements && (
          <div aria-hidden={tab !== 'achievements'} className={tab === 'achievements' ? '' : 'tab-panel-hidden'}>
            <AchievementsTab profile={profile} unlocked={unlocked} />
          </div>
        )}
        {visited.unlocks && (
          <div aria-hidden={tab !== 'unlocks'} className={tab === 'unlocks' ? '' : 'tab-panel-hidden'}>
            <UnlocksTab profile={profile} />
          </div>
        )}
        {visited.medals && (
          <div aria-hidden={tab !== 'medals'} className={tab === 'medals' ? '' : 'tab-panel-hidden'}>
            <MedalsTab profile={profile} />
          </div>
        )}
      </div>
    </ModalDialog>
  );
});

const AchievementsTab = memo(function AchievementsTab({ profile, unlocked }: { profile: TrainerProfile; unlocked: Set<string> }) {
  const [filter, setFilter] = useState<Filter>('progress');
  const [openCats, setOpenCats] = useState<Partial<Record<AchievementCategory, boolean>>>({});
  const [expanded, setExpanded] = useState<Partial<Record<AchievementCategory, boolean>>>({});

  const groups = useMemo(
    () =>
      ACHIEVEMENT_CATEGORIES.map((cat) => {
        const all = ACHIEVEMENTS.filter((a) => a.category === cat.id);
        const done = all.filter((a) => unlocked.has(a.id));
        // Easiest first (XP reward reflects difficulty); progress made pulls an achievement forward
        const effort = (a: AchievementDef) => a.xpReward * (1 - 0.6 * progressRatio(a, profile));
        const pending = all.filter((a) => !unlocked.has(a.id)).sort((a, b) => effort(a) - effort(b));
        return { cat, all, done, pending };
      }),
    [profile, unlocked],
  );

  return (
    <div className="space-y-2.5">
      <div className="flex items-center gap-1.5 flex-wrap">
        {(
          [
            { id: 'progress', label: 'Siguientes' },
            { id: 'done', label: 'Completados' },
            { id: 'all', label: 'Todos' },
          ] as const
        ).map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setFilter(f.id)}
            className={`px-3 py-1.5 rounded-full text-[0.6875rem] font-black border cursor-pointer ${
              filter === f.id
                ? 'bg-sky-500 border-sky-300 text-slate-950'
                : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-slate-500'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {groups.map(({ cat, all, done, pending }) => {
        const isOpen = openCats[cat.id] ?? true;
        const showAllPending = expanded[cat.id] ?? false;
        let items: AchievementDef[];
        let hiddenCount = 0;
        if (filter === 'done') {
          items = done;
        } else if (filter === 'all') {
          items = [...done, ...pending];
        } else {
          items = showAllPending ? pending : pending.slice(0, PREVIEW_PER_CATEGORY);
          hiddenCount = pending.length - items.length;
        }
        const pct = Math.round((done.length / Math.max(1, all.length)) * 100);

        return (
          <section key={cat.id} className="rounded-2xl border border-slate-800 bg-slate-950/50 overflow-hidden">
            <button
              type="button"
              onClick={() => setOpenCats((s) => ({ ...s, [cat.id]: !isOpen }))}
              aria-expanded={isOpen}
              className="w-full flex items-center gap-3 px-3 py-2.5 cursor-pointer hover:bg-slate-900/70"
            >
              <span className="text-base" aria-hidden="true">{cat.emoji}</span>
              <span className="text-xs font-black text-white flex-1 text-left">{cat.label}</span>
              <span className="w-16 sm:w-24 h-1.5 rounded-full bg-slate-800 overflow-hidden">
                <span className="block h-full bg-emerald-400" style={{ width: `${pct}%` }} />
              </span>
              <span className="text-[0.6875rem] font-black text-slate-400 tabular-nums w-10 text-right">
                {done.length}/{all.length}
              </span>
              <ChevronDown
                className={`w-4 h-4 text-slate-400 transition-transform ${isOpen ? 'rotate-180' : ''}`}
                aria-hidden="true"
              />
            </button>

            {isOpen && (
              <div className="px-2.5 pb-2.5 space-y-1.5">
                {items.length === 0 ? (
                  <p className="text-[0.6875rem] text-slate-500 px-1 py-1">
                    {filter === 'done' ? 'Aún ninguno. ¡A por ellos!' : '¡Categoría completada! 🎉'}
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {items.map((ach) => (
                      <AchievementRow key={ach.id} def={ach} done={unlocked.has(ach.id)} profile={profile} />
                    ))}
                  </div>
                )}
                {filter === 'progress' && (hiddenCount > 0 || showAllPending) && pending.length > PREVIEW_PER_CATEGORY && (
                  <button
                    type="button"
                    onClick={() => setExpanded((s) => ({ ...s, [cat.id]: !showAllPending }))}
                    className="w-full py-1.5 rounded-xl text-[0.6875rem] font-black text-sky-300 hover:bg-slate-900 cursor-pointer"
                  >
                    {showAllPending ? 'Ver menos' : `Ver ${hiddenCount} más`}
                  </button>
                )}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
});

const AchievementRow = memo(function AchievementRow({ def, done, profile }: { def: AchievementDef; done: boolean; profile: TrainerProfile }) {
  const prog = !done && def.progress ? def.progress(profile) : null;
  const giftSkin = ACHIEVEMENT_SKIN_REWARDS[def.id];
  return (
    <div
      className={`ach-row flex items-start gap-2.5 p-2.5 rounded-xl border ${
        done ? 'bg-emerald-950/35 border-emerald-500/50' : 'bg-slate-900/75 border-slate-800'
      }`}
    >
      <div
        className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
          done ? 'bg-emerald-500 text-slate-950' : 'bg-slate-800 text-slate-500'
        }`}
      >
        {done ? <CheckCircle2 className="w-4 h-4" aria-hidden="true" /> : <Lock className="w-3.5 h-3.5" aria-hidden="true" />}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <p className={`text-xs font-black truncate ${done ? 'text-white' : 'text-slate-200'}`}>{def.title}</p>
          <span className="inline-flex items-center gap-0.5 text-[0.625rem] font-black text-amber-300 shrink-0">
            <Award className="w-3 h-3" aria-hidden="true" />+{def.xpReward}
          </span>
        </div>
        <p className="text-[0.6875rem] text-slate-400 mt-0.5 leading-snug">{def.description}</p>
        {giftSkin && (
          <div
            className={`mt-1 inline-flex items-center gap-1 pr-2 rounded-lg border text-[0.6875rem] font-black ${
              done ? 'bg-sky-500/15 border-sky-400/50 text-sky-200' : 'bg-slate-950/70 border-slate-700 text-slate-300'
            }`}
          >
            <span className={done ? '' : 'grayscale opacity-60'}>
              <WormPreviewCanvas skinId={giftSkin} size={24} animate={false} />
            </span>
            🎁 {done ? 'Te regaló a' : 'Regala a'} {getSkinById(giftSkin).name}
          </div>
        )}
        {prog && (
          <div className="mt-1 flex items-center gap-2">
            <div className="flex-1 h-1.5 rounded-full bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-sky-400"
                style={{ width: `${Math.round((prog.current / Math.max(1, prog.target)) * 100)}%` }}
              />
            </div>
            <span className="text-[0.625rem] font-black text-slate-400 tabular-nums">
              {prog.current.toLocaleString('es-ES')}/{prog.target.toLocaleString('es-ES')}
            </span>
          </div>
        )}
      </div>
    </div>
  );
});

const SkinChip = memo(function SkinChip({ id, has }: { id: PokemonSkinId; has: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-1 pr-2 rounded-lg border text-[0.6875rem] font-black ${
        has ? 'bg-slate-800 border-slate-600 text-white' : 'bg-slate-900 border-slate-800 text-slate-500'
      }`}
    >
      <span className={has ? '' : 'grayscale opacity-50'}>
        <WormPreviewCanvas skinId={id} size={26} animate={false} />
      </span>
      {getSkinById(id).name}
      {!has && <Lock className="w-3 h-3" aria-hidden="true" />}
    </span>
  );
});

const UnlocksTab = memo(function UnlocksTab({ profile }: { profile: TrainerProfile }) {
  const unlockedSet = getUnlockedOfflineSkins(profile);
  const doneAch = new Set(profile.unlockedAchievements);
  const rewardLevels = getRewardLevels();
  const nextRewardLevel = rewardLevels.find((lv) => lv > profile.level) ?? null;

  return (
    <div className="space-y-3">
      <p className="text-[0.6875rem] text-slate-400">
        Empiezas con {STARTER_UNLOCKED_SKINS.length} Poké-Worms. Del Nivel 2 al {LAST_SKIN_LEVEL} ganas un Ticket de Captura por
        nivel para elegir entre {LEVEL_UNLOCK_SKINS.length} más, en el orden que quieras; otros {Object.keys(ACHIEVEMENT_SKIN_REWARDS).length} te
        los regalan logros concretos (o los canjeas antes por 2 tickets). En Online siempre están todos disponibles.
      </p>

      <CaptureCatalog profile={profile} compact />

      <section className="space-y-1.5">
        <h3 className="text-xs font-black text-amber-300">🏆 Poké-Worms que regalan los logros</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
          {Object.entries(ACHIEVEMENT_SKIN_REWARDS).map(([achId, skinId]) => {
            const ach = ACHIEVEMENTS.find((a) => a.id === achId);
            const has = unlockedSet.has(skinId);
            return (
              <div
                key={achId}
                className={`flex items-center gap-2 p-1.5 rounded-xl border ${
                  has ? 'bg-emerald-950/30 border-emerald-600/50' : 'bg-slate-950/60 border-slate-800'
                }`}
              >
                <SkinChip id={skinId} has={has} />
                <span className="min-w-0 text-[0.6875rem] leading-tight">
                  <span className={`block font-black truncate ${doneAch.has(achId) ? 'text-emerald-300' : 'text-slate-200'}`}>
                    {ach?.title ?? achId}
                  </span>
                  <span className="block text-slate-500 truncate">{ach?.description}</span>
                </span>
              </div>
            );
          })}
        </div>
      </section>

      <section className="space-y-1.5">
        <h3 className="text-xs font-black text-amber-300">⭐ Camino del Entrenador</h3>
        <div className="space-y-1.5">
          <div className="flex items-center gap-3 p-2 rounded-xl border bg-slate-900/70 border-slate-800">
            <span className="w-14 shrink-0 text-center px-1.5 py-1 rounded-lg text-[0.6875rem] font-black bg-emerald-500 text-slate-950">
              Inicio
            </span>
            <div className="flex flex-wrap gap-1.5 min-w-0">
              {STARTER_UNLOCKED_SKINS.map((id) => (
                <SkinChip key={id} id={id} has />
              ))}
            </div>
          </div>
          {rewardLevels.map((lv) => {
            const skins: PokemonSkinId[] = [];
            const others = getLevelRewardLabels(lv);
            const reached = profile.level >= lv || profile.unlockAllOfflineOverride;
            const isNext = nextRewardLevel === lv;
            return (
              <div
                key={lv}
                className={`flex items-center gap-3 p-2 rounded-xl border ${
                  isNext
                    ? 'bg-amber-500/10 border-amber-400/70'
                    : reached
                      ? 'bg-slate-900/70 border-slate-800'
                      : 'bg-slate-950/60 border-slate-800/70'
                }`}
              >
                <span
                  className={`w-14 shrink-0 text-center px-1.5 py-1 rounded-lg text-[0.6875rem] font-black ${
                    reached ? 'bg-emerald-500 text-slate-950' : isNext ? 'bg-amber-400 text-slate-950' : 'bg-slate-800 text-slate-400'
                  }`}
                >
                  Nv {lv}
                </span>
                <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                  {skins.map((id) => (
                    <SkinChip key={id} id={id} has={unlockedSet.has(id)} />
                  ))}
                  {others.map((label) => (
                    <span
                      key={label}
                      className={`px-2 py-1 rounded-lg border text-[0.6875rem] font-black ${
                        reached ? 'bg-slate-800 border-slate-600 text-amber-200' : 'bg-slate-900 border-slate-800 text-slate-500'
                      }`}
                    >
                      {label}
                    </span>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
});

const MedalsTab = memo(function MedalsTab({ profile }: { profile: TrainerProfile }) {
  const language = useGameStore((s) => s.language);
  return (
    <div className="space-y-2">
      <p className="text-[0.6875rem] text-slate-400">Medallas de carrera: suben de Bronce a Plata y Oro según tus totales.</p>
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
                  : { label: 'Sin medalla', cls: 'text-slate-400 border-slate-700 bg-slate-900/70', target: tier.bronze };
          const pct = Math.min(100, Math.round((val / Math.max(1, rank.target)) * 100));
          return (
            <div key={tier.id} className={`p-3 rounded-2xl border space-y-1.5 ${rank.cls}`}>
              <div className="flex items-center justify-between text-xs font-black">
                <span>{language === 'en' ? tier.titleEn : tier.titleEs}</span>
                <span className="px-2 py-0.5 rounded bg-slate-950/70 text-[0.625rem]">{rank.label}</span>
              </div>
              <div className="h-2 w-full rounded-full bg-slate-950/80 overflow-hidden">
                <div className="h-full bg-amber-400 transition-all" style={{ width: `${pct}%` }} />
              </div>
              <div className="text-[0.625rem] font-bold text-slate-400 tabular-nums">
                {val}/{rank.target} · Bronce {tier.bronze} · Plata {tier.silver} · Oro {tier.gold}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
});
