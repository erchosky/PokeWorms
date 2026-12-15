import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Gift, Lightbulb, Map, RotateCcw, Sparkles, Trophy } from 'lucide-react';
import { getSkinById } from '../../data/pokemonSkins';
import { getTrainerTitle } from '../../data/progression';
import { FINAL_CHAPTER, getStoryChapter, getStoryLevel } from '../../data/story/storyCampaign';
import { levelStarLabels } from '../../data/story/storyText';
import type { StoryLevelId } from '../../data/story/storyTypes';
import { getPublicAssetUrl } from '../../renderer/AssetLoader';
import { useGameStore } from '../../store/useGameStore';
import { GloomwormPortrait, moodForText } from '../GloomwormPortrait';
import { ChapterFinale, SeasonFinale } from './StoryFinale';

const DEFEAT_TAUNTS = [
  'Ay, madre mía qué hostión. Eso no te lo cubre ni la Seguridad Social ni la enfermera Joy.',
  '¡OH DIOS MÍO, HAN MATADO A TU EQUIPO! …Qué drama. Venga, echa otra moneda, pringao.',
  'Has durado menos que un contrato indefinido en hostelería. Dale a reintentar, máquina.',
  'Con esa puntería de madera no pasas ni del primer cazabichos de Ruta 2. Qué cuadro.',
  'Te estás convirtiendo en mi juguete favorito del bazar. Y ya sabes cómo acaban los juguetes aquí.',
  '¿Eso era una estrategia o se te ha dormido el gato encima del teclado? Inténtalo otra vez, tronco.',
  'Si esto lo ve el Profesor Oak te cambia por un Magikarp cojo y aún sale ganando.',
];

const TIER_LABEL = { bronze: 'Bronce', silver: 'Plata', gold: 'Oro', none: 'Novato' } as const;

const ALLY_DEFEAT_TAUNTS = [
  '¡Joder, tronco, que ahora voy en tu equipo y me haces pasar esta vergüenza! Dale a reintentar.',
  '¡OH DIOS MÍO, NOS HAN REVENTADO EL EQUIPO! Venga, levántate que no hemos cobrado el finiquito.',
  'Menudo cuadro acabamos de montar. Si esto lo ve mi ex-jefe se mea de risa, vamos otra vez.',
  'Ni con mi asesoría sindical de élite pasas esto a la primera. Venga, respira y vuelve a tirar.',
  'Nos han dado la del pulpo, colega. Píllate un ibuprofeno y dale a reintentar antes de que enfríe.',
];
export function StoryResultPanel({
  onShowHint,
  onOpenBossRush,
}: {
  onShowHint: (id: StoryLevelId) => void;
  onOpenBossRush?: () => void;
}) {
  const view = useGameStore((s) => s.storyResult);
  const streak = useGameStore((s) => (view ? s.storyProgress.defeatStreak[view.result.levelId] ?? 0 : 0));
  const retryStoryLevel = useGameStore((s) => s.retryStoryLevel);
  const closeStoryResult = useGameStore((s) => s.closeStoryResult);
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const primaryRef = useRef<HTMLButtonElement | null>(null);
  // A finished chapter gets its own scene after the level card: the guardian joins, then a teaser
  const [finaleFor, setFinaleFor] = useState<typeof view>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    primaryRef.current?.focus({ preventScroll: true });
  }, [view]);

  if (!view) return null;
  if (finaleFor === view && view.chapterFinished) {
    const lvl = getStoryLevel(view.result.levelId);
    return lvl.chapter >= FINAL_CHAPTER ? (
      <SeasonFinale
        onClose={closeStoryResult}
        onOpenBossRush={
          onOpenBossRush
            ? () => {
                closeStoryResult();
                onOpenBossRush();
              }
            : undefined
        }
      />
    ) : (
      <ChapterFinale chapterId={lvl.chapter} guardians={view.newRecruits} onClose={closeStoryResult} />
    );
  }
  const { result } = view;
  const level = getStoryLevel(result.levelId);
  const won = result.outcome === 'victory';
  const labels = levelStarLabels(level);
  const joined = view.asRunStep
    ? result.playerWorms.filter((w) => w.joinsRoster && w.freed && w.alive)
    : [];
  const taunts = level.chapter >= 7 ? ALLY_DEFEAT_TAUNTS : DEFEAT_TAUNTS;
  const gloom = won ? level.outro : taunts[(streak - 1 + taunts.length) % taunts.length];
  const starCount = result.stars.filter(Boolean).length;
  const masteryChips = (view.masteryUps ?? []).map((m) => (
    <li key={`mastery-${m.skinId}`} className="story-chip text-orange-200">
      Maestría: {getSkinById(m.skinId).name} → {TIER_LABEL[m.tier]}
    </li>
  ));
  const defeatMoods = ['cackle', 'laugh', 'skeptical', 'tired', 'smug'] as const;
  const resultMood = won
    ? starCount === 3
      ? 'psychedelic'
      : moodForText(gloom, level.chapter >= 7 ? 'tipsy' : 'angry')
    : moodForText(gloom, defeatMoods[(Math.max(1, streak) - 1) % defeatMoods.length]);

  const advance = () => view.chapterFinished ? setFinaleFor(view) : closeStoryResult();
  return (
    <dialog
      ref={dialogRef}
      className="story-result story-panel animate-pop-in"
      aria-labelledby="story-result-title"
      onClose={advance}
    >
      <div className="story-recap overflow-y-auto overscroll-contain custom-scroll p-5 short:p-3 grid gap-3 short:gap-2">
        <div className="text-center">
          <p className="text-xs short:text-[0.6rem] font-black uppercase tracking-[0.25em] text-lime-300">{level.code} · {level.title}</p>
          <h2 id="story-result-title" className={`story-title text-4xl short:text-2xl ${won ? '' : '!text-rose-300'}`}>
            {won ? '¡Nivel superado!' : 'Derrota'}
          </h2>
          {!won && result.defeatReason && <p className="text-sm font-bold text-rose-200">{result.defeatReason}</p>}
        </div>

        <div className="story-result-stars" aria-label={`${result.stars.filter(Boolean).length} de 3 estrellas`}>
          {result.stars.map((on, i) => (
            <span key={i} className="story-result-star" data-on={on} style={{ animationDelay: `${0.25 + i * 0.22}s` }} aria-hidden="true">★</span>
          ))}
        </div>
        <ul className="grid gap-1 text-sm short:text-xs font-bold">
          {labels.map((label, i) => (
            <li key={label} className={`flex items-center gap-2 ${result.stars[i] ? 'text-amber-200' : 'text-slate-300'}`}>
              <span aria-hidden="true">{result.stars[i] ? '★' : '☆'}</span>
              <span className={view.relaxed && i === 2 ? 'line-through' : ''}>{label}</span>
              {view.relaxed && i === 2 && <span className="text-[0.65rem] text-sky-300 no-underline">(modo relajado)</span>}
            </li>
          ))}
        </ul>

        <div className="story-gloom">
          <span className="story-gloom-face"><GloomwormPortrait mood={resultMood} size={48} /></span>
          <p className="text-sm short:text-xs font-bold italic text-lime-50">«{gloom}»</p>
        </div>

        {won && (
          <ul className="flex flex-wrap gap-2 text-xs font-black">
            <li className="story-chip">+{view.xpGained} XP</li>
            {view.tokensWon > 0 && <li className="story-chip text-lime-300">+{view.tokensWon} fichas</li>}
            {view.firstClear && <li className="story-chip text-amber-300">¡Primera vez!</li>}
            {view.leveledUp && (
              <li className="story-chip text-amber-300">
                ¡Nivel {view.newLevel} de Entrenador! · {getTrainerTitle(view.newLevel)}
              </li>
            )}
            {view.levelRewards.map((r) => (
              <li key={r} className="story-chip text-violet-200"><Gift className="w-3.5 h-3.5" aria-hidden="true" /> {r}</li>
            ))}
            {view.starMilestones.map((m) => (
              <li key={m.stars} className="story-chip text-amber-200">★ {m.stars} estrellas: {m.label} (+{m.xp} XP)</li>
            ))}
            {view.asRunStep && level.reward === 'heal_team' && <li className="story-chip text-emerald-300">Equipo curado</li>}
            {!view.asRunStep && <li className="story-chip text-sky-300">Repetición: solo cuentan las estrellas</li>}
            {masteryChips}
          </ul>
        )}

        {!won && view.xpGained > 0 && (
          <ul className="flex flex-wrap gap-2 text-xs font-black">
            <li className="story-chip">+{view.xpGained} XP por el intento</li>
            {view.leveledUp && (
              <li className="story-chip text-amber-300">
                ¡Nivel {view.newLevel} de Entrenador! · {getTrainerTitle(view.newLevel)}
              </li>
            )}
            {view.levelRewards.map((r) => (
              <li key={r} className="story-chip text-violet-200"><Gift className="w-3.5 h-3.5" aria-hidden="true" /> {r}</li>
            ))}
            {masteryChips}
          </ul>
        )}

        {view.newlyUnlockedSkins.length > 0 && (
          <div className="story-unlock" role="status">
            <p className="flex items-center gap-1.5 text-[0.65rem] font-black uppercase tracking-[0.2em] text-sky-300">
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" /> ¡Nuevo Poké-Worm desbloqueado!
            </p>
            <div className="flex flex-wrap gap-2">
              {view.newlyUnlockedSkins.map((id, i) => (
                <span key={id} className="story-unlock-card" style={{ animationDelay: `${0.2 + i * 0.15}s` }}>
                  <img alt="" src={getPublicAssetUrl(`sprites/worms/${id}.webp`)} />
                  <span className="text-sm font-black">{getSkinById(id).name}</span>
                </span>
              ))}
            </div>
            <p className="text-[0.65rem] font-bold text-slate-300">Ya puedes llevarlo en partidas rápidas, personalizadas y retos.</p>
          </div>
        )}

        {(view.newAchievements.length > 0 || view.completedMissions.length > 0) && (
          <ul className="grid gap-1 text-xs font-bold">
            {view.newAchievements.map((a) => (
              <li key={a.id} className="flex items-center gap-2 px-2 py-1 rounded-lg bg-amber-400/10 border border-amber-300/40 text-amber-100">
                <Trophy className="w-3.5 h-3.5 text-amber-300 shrink-0" aria-hidden="true" />
                <span className="font-black">{a.title}</span>
                <span className="text-amber-200/70 truncate">{a.description}</span>
                <span className="ml-auto shrink-0 text-amber-300">+{a.xpReward} XP</span>
              </li>
            ))}
            {view.completedMissions.map((m) => (
              <li key={m.id} className="flex items-center gap-2 px-2 py-1 rounded-lg bg-emerald-400/10 border border-emerald-300/40 text-emerald-100">
                <Gift className="w-3.5 h-3.5 text-emerald-300 shrink-0" aria-hidden="true" />
                <span className="font-black">Misión: {m.title}</span>
                <span className="ml-auto shrink-0 text-emerald-300">Reclámala en el menú ({m.rewardLabel})</span>
              </li>
            ))}
          </ul>
        )}

        {joined.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {joined.map((w) => w.skinId).map((id) => (
              <span key={id} className="inline-flex items-center gap-2 pl-1 pr-3 py-1 rounded-xl bg-lime-400/15 border border-lime-400/50">
                <img alt="" src={getPublicAssetUrl(`sprites/worms/${id}.webp`)} className="w-9 h-9 object-contain -scale-x-100" />
                <span className="text-sm font-black">{getSkinById(id).name} se une a tu equipo</span>
              </span>
            ))}
          </div>
        )}

        {view.chapterFinished && (
          <p className="p-2 rounded-xl bg-amber-400/15 border border-amber-300/40 text-sm font-bold text-amber-100">
            {level.chapter >= FINAL_CHAPTER
              ? '¡Último guardián vencido! Dale a continuar…'
              : `¡Capítulo ${level.chapter} ventilado! Rumbo a ${getStoryChapter(level.chapter + 1)?.biomeLabel ?? 'lo que viene'}.`}
          </p>
        )}

      </div>
      <footer className="flex flex-wrap items-center justify-end gap-2">
          {won ? (
            <>
              <button type="button" className="story-btn story-btn-ghost" onClick={retryStoryLevel}>
                <RotateCcw className="w-4 h-4" aria-hidden="true" /> Repetir
              </button>
              <button
                ref={primaryRef}
                type="button"
                className="story-btn story-btn-primary px-6"
                onClick={advance}
              >
                Continuar <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </>
          ) : (
            <>
              <button type="button" className="story-btn story-btn-ghost" onClick={closeStoryResult}>
                <Map className="w-4 h-4" aria-hidden="true" /> Mapa
              </button>
              {streak >= 2 && (
                <button
                  type="button"
                  className="story-btn story-btn-ghost text-amber-200"
                  onClick={() => {
                    closeStoryResult();
                    onShowHint(result.levelId);
                  }}
                >
                  <Lightbulb className="w-4 h-4" aria-hidden="true" /> Pista y modo relajado
                </button>
              )}
              <button ref={primaryRef} type="button" className="story-btn story-btn-primary px-6" onClick={retryStoryLevel}>
                <RotateCcw className="w-4 h-4" aria-hidden="true" /> Reintentar
              </button>
            </>
          )}
      </footer>
    </dialog>
  );
}
