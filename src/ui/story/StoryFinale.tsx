import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Award, Flame, Map, Radio, Sparkles, Star, Swords } from 'lucide-react';
import { getSkinById, PokemonSkinId } from '../../data/pokemonSkins';
import { chapterBossSkin, chapterLevelIds, getStoryChapter, getStoryLevel } from '../../data/story/storyCampaign';
import { CHAPTER_1_FINISHED, CHAPTER_LINES, chapterIntroLine, MAJOR_TWISTS, SEASON_2_TEASER } from '../../data/story/storyLines';
import { storyOverview } from '../../data/story/storyProgress';
import { getPublicAssetUrl, panoramaPath } from '../../renderer/AssetLoader';
import { useGameStore } from '../../store/useGameStore';
import { GloomwormPortrait, moodForText } from '../GloomwormPortrait';

/**
 * End of a chapter: the beaten guardian steps into the spotlight and joins the band, then a
 * "coming next" teaser of the following chapter with Gloomworm's hook. The suspense is the reward.
 */
export function ChapterFinale({
  chapterId,
  guardians,
  onClose,
}: {
  chapterId: number;
  guardians: readonly PokemonSkinId[];
  onClose: () => void;
}) {
  const setStoryChapter = useGameStore((s) => s.setStoryChapter);
  const primaryRef = useRef<HTMLButtonElement | null>(null);
  const chapter = getStoryChapter(chapterId);
  const next = getStoryChapter(chapterId + 1);
  const guardian = guardians[0] ?? chapterBossSkin(chapterId);
  const nextArt = next ? getPublicAssetUrl(panoramaPath(getStoryLevel(chapterLevelIds(next)[0]).biome)) : '';
  const farewell = CHAPTER_LINES[chapterId]?.finished ?? (chapterId === 1 ? CHAPTER_1_FINISHED : '');
  const twist = MAJOR_TWISTS[chapterId];

  useEffect(() => {
    primaryRef.current?.focus();
  }, []);

  return (
    <div className="fixed inset-0 z-50 grid place-items-center p-3 bg-black/80 backdrop-blur-[2px]" role="dialog" aria-modal="true" aria-labelledby="story-finale-title">
      <div className="story-panel story-finale w-[min(48rem,96vw)] max-h-[96vh] overflow-y-auto custom-scroll p-5 short:p-3 flex flex-col gap-3 short:gap-2">
        <p className="text-center text-xs short:text-[0.6rem] font-black uppercase tracking-[0.3em] text-lime-300">
          Capítulo {chapterId} · {chapter?.title} · superado
        </p>

        {guardian && (
          <div className="story-join">
            <div className="story-join-stage" aria-hidden="true">
              <span className="story-join-rays" />
              <img alt="" src={getPublicAssetUrl(`sprites/worms/${guardian}.webp`)} className="story-join-sprite" />
            </div>
            <h2 id="story-finale-title" className="story-title text-3xl short:text-xl text-center story-join-name">
              ¡{getSkinById(guardian).name} se une a tu banda!
            </h2>
          </div>
        )}

        {twist && (
          <section
            className="story-twist-card"
            style={{ '--twist-accent': twist.accent } as React.CSSProperties}
          >
            <p className="flex items-center gap-1.5 text-[0.65rem] font-black uppercase tracking-[0.26em]" style={{ color: twist.accent }}>
              <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" /> {twist.kicker}
            </p>
            <h3 className="story-title text-xl short:text-base mt-0.5">{twist.headline}</h3>
            <p className="text-xs sm:text-sm short:text-xs font-bold text-slate-100 leading-snug mt-1">{twist.body}</p>
            <p className="mt-1.5 text-[0.7rem] font-black text-amber-200/95">▸ {twist.mechanicHook}</p>
          </section>
        )}

        {farewell && (
          <div className="story-gloom">
            <span className="story-gloom-face">
              <GloomwormPortrait mood={moodForText(farewell, chapterId >= 7 ? 'tipsy' : 'shocked')} size={44} />
            </span>
            <p className="text-sm short:text-xs font-bold italic text-lime-50">«{farewell}»</p>
          </div>
        )}

        {next && (
          <div className="story-teaser" style={{ '--teaser-art': `url("${nextArt}")` } as React.CSSProperties}>
            <p className="story-teaser-kicker">{twist ? 'Siguiente acto desbloqueado…' : 'Próximamente…'}</p>
            <p className="story-title text-2xl short:text-lg">Capítulo {next.id} · {next.title}</p>
            <p className="text-xs font-bold text-lime-200/90">{next.biomeLabel} · {next.subtitle}</p>
            <p className="mt-1 text-sm short:text-xs font-bold italic text-slate-100">«{chapterIntroLine(next.id)}»</p>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          <button type="button" className="story-btn story-btn-ghost" onClick={onClose}>
            <Map className="w-4 h-4" aria-hidden="true" /> Mapa
          </button>
          {next && (
            <button
              ref={primaryRef}
              type="button"
              className="story-btn story-btn-primary px-6"
              onClick={() => {
                setStoryChapter(next.id);
                onClose();
              }}
            >
              Ir al capítulo {next.id} <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

const CONFETTI_COLORS = ['#a3e635', '#facc15', '#f43f5e', '#38bdf8', '#c084fc', '#fb923c'];

/** The season is over: confetti, permanent medal, guardian parade, stats, Boss Rush and Season 2 cliffhanger! */
export function SeasonFinale({
  onClose,
  onOpenBossRush,
}: {
  onClose: () => void;
  onOpenBossRush?: () => void;
}) {
  const progress = useGameStore((s) => s.storyProgress);
  const primaryRef = useRef<HTMLButtonElement | null>(null);
  const [postCreditsOpen, setPostCreditsOpen] = useState(false);
  const overview = storyOverview(progress);
  const band = useMemo(
    () => [...new Set(progress.recruits)].filter((id) => getSkinById(id)),
    [progress.recruits],
  );
  const confetti = useMemo(
    () =>
      Array.from({ length: 44 }, (_, i) => ({
        left: `${(i * 37) % 100}%`,
        delay: `${(i % 11) * 0.27}s`,
        duration: `${3.2 + (i % 5) * 0.45}s`,
        color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
        rot: `${(i * 53) % 360}deg`,
      })),
    [],
  );

  useEffect(() => {
    primaryRef.current?.focus();
  }, []);

  return (
    <div className="story-season fixed inset-0 z-50 grid place-items-center p-3" role="dialog" aria-modal="true" aria-labelledby="story-season-title">
      <div className="story-confetti" aria-hidden="true">
        {confetti.map((c, i) => (
          <span
            key={i}
            style={{ left: c.left, animationDelay: c.delay, animationDuration: c.duration, background: c.color, rotate: c.rot }}
          />
        ))}
      </div>
      <div className="story-panel relative w-[min(54rem,96vw)] max-h-[96vh] overflow-y-auto custom-scroll p-6 short:p-3 flex flex-col items-center gap-3 short:gap-2 text-center">
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-400/20 border-2 border-amber-300/80 text-[0.7rem] font-black uppercase tracking-[0.22em] text-amber-200 shadow-[0_0_20px_rgba(250,204,21,0.35)]">
          <Award className="w-4 h-4 text-amber-300" aria-hidden="true" /> Medalla Permanente · Leyenda de Temporada 1
        </span>
        <h2 id="story-season-title" className="story-title story-season-title">¡Fin de temporada!</h2>
        <p className="max-w-xl text-sm short:text-xs font-bold text-lime-100">
          Gloomworm redimido, el Coleccionista embargado, la Arquitecta sin licencia y el Gran Plató cancelado en directo. Todos los jefes se han apuntado a las cañas en Benidorm.
        </p>

        {band.length > 0 && (
          <ul className="story-parade" aria-label="Tu banda de guardianes">
            {band.map((id, i) => (
              <li key={id} style={{ animationDelay: `${0.15 + i * 0.07}s` }} title={getSkinById(id).name}>
                <img alt={getSkinById(id).name} src={getPublicAssetUrl(`sprites/worms/${id}.webp`)} />
              </li>
            ))}
          </ul>
        )}

        <ul className="flex flex-wrap justify-center gap-2 text-xs font-black">
          <li className="story-chip"><Star className="w-4 h-4 text-amber-300 fill-amber-300" aria-hidden="true" /> {overview.stars}/{overview.maxStars} estrellas</li>
          <li className="story-chip">{overview.percentLabel} % campaña</li>
          <li className="story-chip">{band.length} jefes reclutados</li>
          <li className="story-chip">{overview.chaptersMastered} capítulos dominados</li>
          <li className="story-chip">{progress.tokens} fichas en B</li>
        </ul>

        <div className="story-gloom text-left w-full">
          <span className="story-gloom-face">
            <GloomwormPortrait
              mood={postCreditsOpen ? 'shocked' : overview.stars >= overview.maxStars ? 'psychedelic' : 'tipsy'}
              size={48}
            />
          </span>
          <p className="text-sm short:text-xs font-bold italic text-lime-50">
            «Ha sido la hostia partir caras contigo, cabrón.{' '}
            {overview.stars < overview.maxStars
              ? `Si te aburres en la hamaca, aún te quedan ${overview.maxStars - overview.stars} estrellas por rapiñar y todos los jefes listos pa revancha.»`
              : 'Y encima con todas las estrellas: eres oficialmente el puto amo del tablero.»'}
          </p>
        </div>

        {/* Post-credits Season 2 cliffhanger */}
        {!postCreditsOpen ? (
          <button
            type="button"
            onClick={() => setPostCreditsOpen(true)}
            className="story-postcredits-trigger w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl cursor-pointer"
          >
            <Radio className="w-4 h-4 text-rose-400 animate-pulse shrink-0" aria-hidden="true" />
            <span className="text-xs sm:text-sm font-black uppercase tracking-[0.16em] text-rose-200">
              ¡Espera! Suena un teléfono enterrado en la arena… (Ver escena post-créditos · Temporada 2)
            </span>
          </button>
        ) : (
          <section className="story-postcredits w-full text-left" aria-label="Escena post-créditos de Temporada 2">
            <p className="flex items-center gap-1.5 text-[0.65rem] font-black uppercase tracking-[0.28em] text-rose-400">
              <Radio className="w-3.5 h-3.5 animate-pulse" aria-hidden="true" /> {SEASON_2_TEASER.kicker}
            </p>
            <h3 className="story-title text-2xl short:text-lg text-rose-200 mt-0.5">{SEASON_2_TEASER.title}</h3>
            <div className="space-y-1.5 mt-1.5 text-xs sm:text-sm short:text-xs font-bold text-slate-200 leading-snug">
              {SEASON_2_TEASER.scene.map((p) => (
                <p key={p}>{p}</p>
              ))}
            </div>
            <div className="mt-2 p-2 rounded-lg bg-lime-950/60 border border-lime-500/40 flex items-center gap-2.5">
              <span className="story-gloom-face"><GloomwormPortrait mood="wired" size={40} /></span>
              <p className="text-xs font-bold italic text-lime-100">
                {SEASON_2_TEASER.gloomReaction}
              </p>
            </div>
            <ul className="mt-2 grid sm:grid-cols-2 gap-1 text-[0.7rem] font-black text-amber-200">
              {SEASON_2_TEASER.features.map((f) => (
                <li key={f} className="flex items-center gap-1.5">
                  <Flame className="w-3.5 h-3.5 text-rose-400 shrink-0" aria-hidden="true" /> {f}
                </li>
              ))}
            </ul>
          </section>
        )}

        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
          {onOpenBossRush && (
            <button type="button" className="story-btn story-btn-danger" onClick={onOpenBossRush}>
              <Swords className="w-4 h-4" aria-hidden="true" /> Revancha de Jefes
            </button>
          )}
          <button ref={primaryRef} type="button" className="story-btn story-btn-primary px-6" onClick={onClose}>
            Seguir sacando estrellas <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
