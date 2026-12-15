import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Award, Coins, Crown, Flame, Lock, RotateCcw, Star, Swords, Trophy } from 'lucide-react';
import { getSkinById } from '../../data/pokemonSkins';
import {
  chapterBossSkin,
  chapterLevelIds,
  getStoryLevel,
  STORY_ACTS,
  STORY_CHAPTERS,
  storyActForChapter,
  StoryChapterDef,
} from '../../data/story/storyCampaign';
import {
  chapterNodeStates,
  chapterStarTotal,
  getChapterRun,
  hasSeasonMedal,
  isActRevealed,
  isChapterBeaten,
  isChapterUnlocked,
  STORY_STAR_MILESTONES,
  StoryChapterRun,
  StoryNodeState,
  storyOverview,
} from '../../data/story/storyProgress';
import { objectiveLabel } from '../../data/story/storyText';
import { CHAPTER_LINES } from '../../data/story/storyLines';
import type { StoryLevelDef, StoryLevelId } from '../../data/story/storyTypes';
import { getPublicAssetUrl, type GloomwormMood, panoramaPath } from '../../renderer/AssetLoader';
import { useGameStore } from '../../store/useGameStore';
import { GloomwormPortrait, moodForText } from '../GloomwormPortrait';
import { ConfirmDialog, ModalDialog } from '../ModalDialog';
import { useMenuGamepadNav } from '../useMenuGamepadNav';
import { WormPreviewCanvas } from '../WormPreviewCanvas';
import { StoryBriefing } from './StoryBriefing';
import { SeasonFinale } from './StoryFinale';
import { StoryResultPanel } from './StoryResultPanel';
import './story.css';

const MAP_W = 1000;
const MAP_H = 360;

interface MapNode {
  id: StoryLevelId;
  x: number;
  y: number;
  branch?: 'hard' | 'easy';
  boss: boolean;
}

/** Lays the chapter steps out as a winding path; a fork splits into an upper and a lower node. */
function layoutChapter(chapter: StoryChapterDef): { nodes: MapNode[]; edges: [MapNode, MapNode][] } {
  const n = chapter.steps.length;
  const columns: MapNode[][] = chapter.steps.map((step, i) => {
    const x = 95 + (i * (MAP_W - 190)) / Math.max(1, n - 1);
    const y = i % 2 === 0 ? 215 : 160;
    if ('level' in step) {
      const level = getStoryLevel(step.level);
      return [{ id: step.level, x, y, boss: level.reward === 'recruit_boss' }];
    }
    return step.fork.map((id, k) => ({
      id,
      x,
      y: k === 0 ? 88 : 282,
      branch: getStoryLevel(id).branch,
      boss: false,
    }));
  });
  const edges: [MapNode, MapNode][] = [];
  for (let i = 0; i < columns.length - 1; i++) {
    for (const a of columns[i]) for (const b of columns[i + 1]) edges.push([a, b]);
  }
  return { nodes: columns.flat(), edges };
}

function edgePath(a: MapNode, b: MapNode): string {
  const mx = (a.x + b.x) / 2;
  return `M ${a.x} ${a.y} C ${mx} ${a.y}, ${mx} ${b.y}, ${b.x} ${b.y}`;
}

// Preview the encounter using its authored cast and props. Keep unrevealed
// guardians in silhouette until the player reaches their room.
function RoomArtwork({ level }: { level: StoryLevelDef }) {
  const boss = level.enemies?.members.find(m => m.boss);
  const guest = level.captives?.[0];
  const actor = boss ?? guest ?? level.enemies?.members[0];
  const crate = level.goldCrate || level.objectives.some(o => o.kind === 'collect_crates');
  const item = crate ? 'crates/rare_weapon' : level.reward === 'heal_team' ? 'crates/medkit' : null;
  const sprite = !boss && item ? item : actor ? `worms/${actor.skinId}` : 'ui/crosshair';
  return (
    <span className="story-scene" aria-hidden="true">
      <img alt="" src={getPublicAssetUrl(`sprites/${sprite}.webp`)} />
      {guest?.cageId && !boss && !item &&
        <img className="story-cage" alt="" src={getPublicAssetUrl('sprites/story/cage.webp')} />}
    </span>
  );
}

function gloomLine(chapter: StoryChapterDef, run: StoryChapterRun, states: Record<string, StoryNodeState>, unlocked: boolean): string {
  if (chapter.playable && !unlocked) {
    return chapter.id >= 7
      ? `Esa zona sigue precintada, tronco. Tumba primero al jefe del capítulo ${chapter.id - 1} y reventamos la puerta juntos.`
      : `Esta sala sigue cerrada sin licencia. Vence al guardián del capítulo ${chapter.id - 1} y te abro la puerta… con trampa incluida.`;
  }
  const lines = CHAPTER_LINES[chapter.id];
  if (chapter.playable && lines) {
    if (run.finished) return lines.finished;
    const nextId = chapterLevelIds(chapter).find((id) => states[id] === 'available');
    if (!nextId || run.completed.length === 0) return lines.start;
    const nextLevel = getStoryLevel(nextId);
    if (nextLevel.branch) return lines.branch;
    if (nextLevel.reward === 'recruit_boss') return lines.boss;
    return lines.mid;
  }
  if (run.finished) return 'Me habéis reventado la Pradera Kanto y encima os lleváis a Torterworm. Las Islas Espuma os esperan… en cuanto arregle las goteras.';
  const ids = chapterLevelIds(chapter);
  const next = ids.find((id) => states[id] === 'available');
  if (!next) return 'Bienvenido a mi chiringuito clandestino, gusanito.';
  if (next === '1-1') return 'Bienvenido a mi tablero ilegal, gusanito. Sacúdete la resaca de garrafón y empieza por abrir las jaulas.';
  if (next === '1-2') return 'Dos jaulas abiertas y ya te crees el rey del mambo. A ver si tienes huevos de bajar a por la caja dorada.';
  const level = getStoryLevel(next);
  if (level.branch) return 'Dos caminos, chaval: o te mojas salvando a la rata con abogados, o te vas de balneario del IMSERSO a curarte.';
  if (next === '1-4') return 'Ya pasaste el ecuador y sigues respirando. Pasa a la siguiente sala, te juro por Hacienda que no hay trampa.';
  if (level.reward === 'recruit_boss') return 'El Guardián te espera con el césped recién cortao. Tráete Fuego, rezos y un par de ibuprofenos.';
  return `Llevas ${run.completed.length} de ${chapter.steps.length} salas. No te flipes, que esto acaba de empezar.`;
}

export function StoryScreen() {
  const progress = useGameStore((s) => s.storyProgress);
  const chapterId = useGameStore((s) => s.storyChapter);
  const storyResult = useGameStore((s) => s.storyResult);
  const setStoryChapter = useGameStore((s) => s.setStoryChapter);
  const setScreen = useGameStore((s) => s.setScreen);
  const resetStoryChapter = useGameStore((s) => s.resetStoryChapter);
  const pendingBriefing = useGameStore((s) => s.storyBriefing);
  const clearStoryBriefing = useGameStore((s) => s.clearStoryBriefing);
  const [pickedBriefing, setBriefingId] = useState<StoryLevelId | null>(null);
  // The menu's "Continue" shortcut lands straight on the next level's rules card
  const briefingId = pickedBriefing ?? pendingBriefing;
  const [confirmReset, setConfirmReset] = useState(false);
  const [bossRushOpen, setBossRushOpen] = useState(false);
  const [showMedalFinale, setShowMedalFinale] = useState(false);
  const overview = useMemo(() => storyOverview(progress), [progress]);
  const nextMilestone = STORY_STAR_MILESTONES.find((m) => overview.stars < m.stars);
  const seasonMedal = hasSeasonMedal(progress);

  const chapter = useMemo(
    () => STORY_CHAPTERS.find((c) => c.id === chapterId) ?? STORY_CHAPTERS[0],
    [chapterId],
  );
  const activeAct = useMemo(() => storyActForChapter(chapter.id), [chapter.id]);
  const actChapters = useMemo(
    () => STORY_CHAPTERS.filter((c) => c.id >= activeAct.from && c.id <= activeAct.to),
    [activeAct.from, activeAct.to],
  );
  const beatenBossChapters = useMemo(
    () => STORY_CHAPTERS.filter((c) => c.playable && isChapterBeaten(progress, c.id)),
    [progress],
  );
  const run = useMemo(() => getChapterRun(progress, chapter.id), [progress, chapter.id]);
  const states = useMemo(() => chapterNodeStates(chapter.steps, run), [chapter.steps, run]);
  const layout = useMemo(() => layoutChapter(chapter), [chapter]);
  const stars = useMemo(() => chapterStarTotal(progress, chapter.id), [progress, chapter.id]);
  const unlocked = chapter.playable && isChapterUnlocked(progress, chapter.id);
  const available = useMemo(
    () => (unlocked ? layout.nodes.filter(({ id }) => states[id] === 'available').map(({ id }) => getStoryLevel(id)) : []),
    [unlocked, layout.nodes, states],
  );
  const firstLevel = chapter.playable ? getStoryLevel(chapterLevelIds(chapter)[0]) : null;
  const art = getPublicAssetUrl(panoramaPath(firstLevel?.biome ?? 'kanto_meadow'));

  // Native dialogs scope the D-pad and handle Back. Keep navigation alive
  // through the briefing and results so a controller can start the next room.
  useMenuGamepadNav(true, storyResult || showMedalFinale ? undefined : () => setScreen('menu'));

  const chapterTabs = useRef<HTMLElement>(null);
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      const row = chapterTabs.current;
      const active = row?.querySelector<HTMLElement>('[aria-current="true"]');
      if (!row || !active) return;
      row.scrollLeft += active.getBoundingClientRect().left - row.getBoundingClientRect().left
        - (row.clientWidth - active.offsetWidth) / 2;
    });
    return () => cancelAnimationFrame(id);
  }, [chapter.id]);

  const selectAct = (actId: (typeof STORY_ACTS)[number]['id']) => {
    if (!isActRevealed(progress, actId)) return;
    const act = STORY_ACTS.find((a) => a.id === actId);
    if (!act) return;
    if (chapter.id >= act.from && chapter.id <= act.to) return;
    const chaptersInAct = STORY_CHAPTERS.filter((c) => c.id >= act.from && c.id <= act.to);
    const latestUnlocked =
      [...chaptersInAct].reverse().find((c) => isChapterUnlocked(progress, c.id)) ?? chaptersInAct[0];
    if (latestUnlocked) setStoryChapter(latestUnlocked.id);
  };

  const openNode = (id: StoryLevelId) => {
    const state = states[id];
    if (!unlocked || state === 'locked' || (state === 'skipped' && !run.finished)) return;
    setBriefingId(id);
  };

  return (
    <div
      className="story-screen"
      data-act={activeAct.id}
      style={{ '--story-art': `url("${art}")`, '--act-accent': activeAct.accent } as React.CSSProperties}
    >
      <div className="story-shell">
        {/* Header */}
        <header className="flex items-center gap-3 flex-wrap">
          <button type="button" onClick={() => setScreen('menu')} className="story-btn story-btn-ghost !px-2.5" aria-label="Volver al menú">
            <ArrowLeft className="w-5 h-5" aria-hidden="true" />
          </button>
          <div className="min-w-0">
            <h1 className="story-title text-2xl sm:text-3xl short:text-xl">Modo Historia</h1>
            <p className="text-[0.7rem] short:text-[0.6rem] font-black uppercase tracking-[0.2em]" style={{ color: activeAct.accent }}>
              Acto {activeAct.roman} · {activeAct.title}
            </p>
          </div>
          <div className="story-overview" aria-label="Progreso de la campaña">
            <div className="flex items-center justify-between gap-2 text-[0.65rem] short:text-[0.6rem] font-black">
              <span className="text-lime-300">{overview.percentLabel} % de la campaña</span>
              <span className="text-slate-300" title="Capítulos con todas las estrellas">
                <Trophy className="inline w-3 h-3 -mt-0.5 text-amber-300" aria-hidden="true" /> {overview.chaptersMastered} dominados
              </span>
            </div>
            <div className="story-overview-bar" role="img" aria-label={`${overview.stars} de ${overview.maxStars} estrellas`}>
              <span style={{ width: `${(overview.stars / Math.max(1, overview.maxStars)) * 100}%` }} />
              {STORY_STAR_MILESTONES.map((m) => (
                <i
                  key={m.stars}
                  data-got={overview.stars >= m.stars}
                  style={{ left: `${(m.stars / Math.max(1, overview.maxStars)) * 100}%` }}
                  title={`${m.stars} ★ · ${m.label} (+${m.xp} XP)`}
                />
              ))}
            </div>
            <p className="text-[0.6rem] short:hidden font-bold text-slate-300 truncate">
              <Star className="inline w-3 h-3 -mt-0.5 text-amber-300 fill-amber-300" aria-hidden="true" /> {overview.stars}/{overview.maxStars}
              {nextMilestone ? ` · Próximo premio a las ${nextMilestone.stars} ★: ${nextMilestone.label} (+${nextMilestone.xp} XP)` : ' · ¡Todos los premios conseguidos!'}
            </p>
          </div>
          <div className="ml-auto flex items-center gap-2">
            {seasonMedal && (
              <button
                type="button"
                className="story-chip story-medal-chip cursor-pointer hover:brightness-110"
                title="Medalla Permanente de Temporada 1 · Ver final y avance de Temporada 2"
                onClick={() => setShowMedalFinale(true)}
              >
                <Award className="w-4 h-4 text-amber-300" aria-hidden="true" />
                <span className="hidden sm:inline">Medalla T1</span>
              </button>
            )}
            {beatenBossChapters.length > 0 && (
              <button
                type="button"
                className="story-chip story-rush-chip cursor-pointer hover:brightness-110"
                title="Revancha directa contra los jefes vencidos"
                onClick={() => setBossRushOpen(true)}
              >
                <Swords className="w-4 h-4 text-rose-300" aria-hidden="true" />
                <span className="hidden md:inline">Revancha de Jefes</span>
                <span className="tabular-nums text-rose-200">{beatenBossChapters.length}</span>
              </button>
            )}
            <span className="story-chip" title="Estrellas del capítulo">
              <Star className="w-4 h-4 text-amber-300 fill-amber-300" aria-hidden="true" /> {stars.got}/{stars.max}
            </span>
            <span className="story-chip" title="Fichas de Gloomworm ganadas con apuestas">
              <Coins className="w-4 h-4 text-lime-300" aria-hidden="true" /> {progress.tokens}
              <span className="hidden sm:inline text-lime-200/70 text-[0.65rem]">fichas</span>
            </span>
          </div>
        </header>

        {/* Acts (II–IV stay in mystery until unlocked so plot twists actually surprise!) */}
        <nav className="story-acts" aria-label="Actos de la historia">
          {STORY_ACTS.map((act) => {
            const revealed = isActRevealed(progress, act.id);
            const totalInAct = act.to - act.from + 1;
            const beatenInAct = STORY_CHAPTERS.filter(
              (c) => c.id >= act.from && c.id <= act.to && isChapterBeaten(progress, c.id),
            ).length;
            return (
              <button
                key={act.id}
                type="button"
                className="story-act-pill"
                aria-current={act.id === activeAct.id}
                data-locked={!revealed}
                disabled={!revealed}
                style={{ '--pill-accent': act.accent } as React.CSSProperties}
                title={revealed ? `Acto ${act.roman}: ${act.title} (${act.subtitle})` : `Completa el capítulo ${act.from - 1} para desvelar este acto`}
                onClick={() => selectAct(act.id)}
              >
                <span className="flex items-center gap-1 text-[0.6rem] font-black uppercase tracking-widest">
                  {!revealed && <Lock className="w-3 h-3" aria-hidden="true" />} Acto {act.roman}
                </span>
                <span className="max-w-full font-black text-xs sm:text-sm short:text-[0.7rem] leading-tight truncate">
                  {revealed ? act.title : '??? · Misterio'}
                </span>
                <span className="text-[0.58rem] text-slate-300/80 leading-tight">
                  {revealed ? `${beatenInAct}/${totalInAct} caps · Caps. ${act.from}-${act.to}` : `Supera el Cap. ${act.from - 1}`}
                </span>
              </button>
            );
          })}
        </nav>

        {/* Chapters of the active Act (4–6 tabs: all visible at 1280×720 with zero spoilers) */}
        <nav ref={chapterTabs} className="story-tabs" aria-label={`Capítulos del Acto ${activeAct.roman}`}>
          {actChapters.map((c) => {
            const chUnlocked = isChapterUnlocked(progress, c.id);
            const chStars = chapterStarTotal(progress, c.id);
            const chBeaten = isChapterBeaten(progress, c.id);
            return (
              <button
                key={c.id}
                type="button"
                className="story-tab"
                aria-current={c.id === chapter.id}
                data-locked={!c.playable || !chUnlocked}
                onClick={() => setStoryChapter(c.id)}
              >
                <span className="flex items-center justify-between gap-1 w-full text-[0.6rem] font-black uppercase tracking-widest text-lime-300/80">
                  <span className="flex items-center gap-1">
                    {(!c.playable || !chUnlocked) && <Lock className="w-3 h-3" aria-hidden="true" />}
                    {chBeaten && <Crown className="w-3 h-3 text-amber-300" aria-hidden="true" />}
                    Cap. {c.id}
                  </span>
                  {chUnlocked && (
                    <span className="text-amber-300/90 tabular-nums">{chStars.got}/{chStars.max}★</span>
                  )}
                </span>
                <span className="font-black text-sm short:text-xs leading-tight truncate w-full">{c.title}</span>
                <span className="text-[0.6rem] text-slate-300/80 leading-tight truncate w-full">
                  {!c.playable ? `Próximamente · ${c.biomeLabel}` : chUnlocked ? c.biomeLabel : `Vence al guardián ${c.id - 1}`}
                </span>
              </button>
            );
          })}
        </nav>

        <div className="story-body">
          {/* Map */}
          <section className="story-panel story-board flex flex-col p-3 short:p-2 min-h-0" aria-label={`Mapa del capítulo ${chapter.id}`}>
            <div className="flex items-baseline gap-2 flex-wrap">
              <h2 className="story-title text-xl short:text-base">{chapter.id} · {chapter.title}</h2>
              <span className="text-xs short:text-[0.65rem] font-bold text-lime-200/80">
                {chapter.biomeLabel} · Regla de la sala: {chapter.subtitle}
              </span>
            </div>
            {unlocked ? (
              <div className="story-track flex-1 min-h-0 flex items-center custom-scroll">
                <div className="story-map">
                  <svg preserveAspectRatio="none" viewBox={`0 0 ${MAP_W} ${MAP_H}`} aria-hidden="true">
                    {layout.edges.map(([a, b]) => {
                      const lit = states[a.id] === 'done' && states[b.id] !== 'skipped' && states[b.id] !== 'locked';
                      const dead = states[a.id] === 'skipped' || states[b.id] === 'skipped';
                      return (
                        <g key={`${a.id}-${b.id}`} fill="none" strokeLinecap="round" opacity={dead ? .3 : 1}>
                          <path d={edgePath(a, b)} stroke="#06153199" strokeWidth="13" />
                          <path d={edgePath(a, b)} stroke={lit ? 'var(--lime)' : '#fff4bd'}
                            strokeWidth={lit ? 7 : 5} strokeDasharray={lit ? undefined : '10 13'} />
                        </g>
                      );
                    })}
                  </svg>
                  {layout.nodes.map((node) => {
                    const level = getStoryLevel(node.id);
                    const state = states[node.id];
                    const best = progress.bestStars[node.id] ?? [false, false, false];
                    const label = `${level.code} · ${level.title}${state === 'locked' ? ' (bloqueado)' : state === 'skipped' ? ' (camino no elegido)' : ''}`;
                    return (
                      <button
                        key={node.id}
                        type="button"
                        className="story-node"
                        style={{ left: `${(node.x / MAP_W) * 100}%`, top: `${(node.y / MAP_H) * 100}%` }}
                        data-state={state}
                        data-boss={node.boss}
                        aria-label={label}
                        title={label}
                        tabIndex={state === 'locked' || (state === 'skipped' && !run.finished) ? -1 : 0}
                        aria-disabled={state === 'locked' || (state === 'skipped' && !run.finished)}
                        onClick={() => openNode(node.id)}
                      >
                        <span className="story-medal">
                          <RoomArtwork level={level} />
                          <span className="story-seal">
                            {state === 'locked' ? <Lock aria-hidden /> :
                              state === 'done' ? <Crown aria-hidden /> : level.code}
                          </span>
                          {node.branch && (
                            <span
                              className="story-tag"
                              style={{ background: node.branch === 'hard' ? '#e11d48' : '#22c55e', color: node.branch === 'hard' ? '#fff' : '#052e16' }}
                            >
                              {node.branch === 'hard' ? 'DIFÍCIL' : 'FÁCIL'}
                            </span>
                          )}
                        </span>
                        <span className="story-node-title">{level.title}</span>
                        <span className="story-stars" aria-hidden="true">
                          {best.map((on, i) => (
                            <span key={i} className={on ? 'story-star-on' : 'story-star-off'}>★</span>
                          ))}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="flex-1 grid place-items-center text-center p-4">
                <div className="story-closed max-w-md space-y-2">
                  <Lock className="w-10 h-10 mx-auto text-lime-300/70" aria-hidden="true" />
                  <p className="story-title text-xl">{chapter.playable ? 'Sala cerrada' : 'Sala en obras (sin licencia)'}</p>
                  <p className="text-sm text-slate-300">
                    {chapter.playable
                      ? `${chapter.biomeLabel}: «${chapter.subtitle}». Se abre al vencer al guardián del capítulo ${chapter.id - 1}.`
                      : `${chapter.biomeLabel}: «${chapter.subtitle}». Gloomworm aún está montando las trampas de este capítulo.`}
                  </p>
                </div>
              </div>
            )}
          </section>

          {/* Team */}
          <aside className="story-panel story-party flex flex-col gap-2 p-3 short:p-2 min-h-0 overflow-y-auto custom-scroll" aria-label="Tu equipo">
            <h2 className="story-title text-lg short:text-sm">{unlocked ? 'Tu equipo' : 'Equipo inicial'}</h2>
            <p className="text-[0.68rem] short:hidden leading-snug text-slate-300">
              La vida se mantiene entre niveles. Quien cae vuelve <b className="text-rose-300">herido</b> al siguiente.
            </p>
            {unlocked && run.roster.length === 1 && (
              <div className="story-leader" aria-hidden>
                <WormPreviewCanvas skinId={run.roster[0].skinId} size={142} animate />
              </div>
            )}
            {chapter.playable ? (
              <ul className="flex flex-col gap-1.5">
                {run.roster.map((m) => {
                  const pct = Math.round((m.wounded ? 0.35 : m.hpFrac) * 100);
                  const color = pct > 60 ? '#4ade80' : pct > 30 ? '#facc15' : '#f43f5e';
                  return (
                    <li key={m.skinId} className="story-member">
                      <img alt="" src={getPublicAssetUrl(`sprites/worms/${m.skinId}.webp`)} />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-black text-sm short:text-xs truncate">{m.name}</span>
                          {m.wounded && (
                            <span className="px-1 rounded bg-rose-600 text-[0.55rem] font-black uppercase">Herido</span>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5">
                          <div className="story-hp flex-1" role="img" aria-label={`Vida ${pct} %`}>
                            <span style={{ width: `${pct}%`, background: color }} />
                          </div>
                          <span className="text-[0.6rem] font-black tabular-nums text-slate-300">{pct}%</span>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : null}
            {available.length > 0 && (
              <div className="mt-auto space-y-2 border-t border-sky-200/20 pt-2">
                <h3 className="text-xs font-black uppercase tracking-wide text-amber-300">
                  {available.length > 1 ? 'Elige una ruta' : 'Siguiente sala'}
                </h3>
                {available.map((level) => (
                  <button
                    key={level.id}
                    type="button"
                    className="story-entry"
                    onClick={() => openNode(level.id)}
                  >
                    <strong>{level.code} · {level.title}</strong>
                    <span className="short:hidden">
                      {level.objectives.map((o) => objectiveLabel(o, level)).join(' · ')}
                    </span>
                  </button>
                ))}
              </div>
            )}
            {progress.recruits.length > 0 && (
              <div className="mt-1 p-2 rounded-xl bg-amber-400/10 border border-amber-300/30">
                <p className="text-[0.6rem] font-black uppercase tracking-widest text-amber-300">Guardianes reclutados</p>
                <p className="text-xs font-bold">{progress.recruits.map((id) => getSkinById(id).name).join(', ')}</p>
              </div>
            )}
            {chapter.playable && run.completed.length > 0 && (
              <button type="button" className="story-btn story-btn-ghost mt-auto !py-1.5 text-xs" onClick={() => setConfirmReset(true)}>
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" /> Reiniciar capítulo
              </button>
            )}
          </aside>
        </div>

        {/* Gloomworm */}
        {(() => {
          const line = gloomLine(chapter, run, states, unlocked);
          let fallback: GloomwormMood = 'smug';
          if (chapter.playable && !unlocked) fallback = 'sleeping';
          else if (run.finished) fallback = chapter.id >= 7 ? 'tipsy' : 'chill';
          else {
            const nextId = chapterLevelIds(chapter).find((id) => states[id] === 'available');
            const nextLevel = nextId ? getStoryLevel(nextId) : null;
            if (nextLevel?.reward === 'recruit_boss') fallback = 'wired';
            else if (nextLevel?.branch) fallback = 'skeptical';
            else if (run.completed.length > 0) fallback = 'snack';
          }
          const mood = moodForText(line, fallback);
          return (
            <footer className="story-gloom" role="status">
              <span className="story-gloom-face">
                <span className="block short:hidden"><GloomwormPortrait mood={mood} size={52} /></span>
                <span className="hidden short:block"><GloomwormPortrait mood={mood} size={36} /></span>
              </span>
              <p className="text-sm short:text-xs font-bold italic leading-snug text-lime-50">«{line}»</p>
            </footer>
          );
        })()}
      </div>

      {briefingId && (
        <StoryBriefing
          levelId={briefingId}
          onClose={() => {
            setBriefingId(null);
            clearStoryBriefing();
          }}
        />
      )}
      {storyResult && (
        <StoryResultPanel
          onShowHint={(id) => setBriefingId(id)}
          onOpenBossRush={() => setBossRushOpen(true)}
        />
      )}
      {showMedalFinale && (
        <SeasonFinale
          onClose={() => setShowMedalFinale(false)}
          onOpenBossRush={() => {
            setShowMedalFinale(false);
            setBossRushOpen(true);
          }}
        />
      )}
      <ModalDialog
        open={bossRushOpen}
        onClose={() => setBossRushOpen(false)}
        title="Revancha de Jefes"
        subtitle="Vuelve a partirte la cara contra cualquier guardián vencido con tu equipo al 100 % y apuestas en B."
        maxWidthClass="max-w-3xl"
      >
        <div className="space-y-3 text-slate-100">
          <div className="flex items-center gap-2 p-2.5 rounded-xl bg-rose-950/50 border border-rose-500/40 text-xs font-bold text-rose-100">
            <Flame className="w-4 h-4 text-rose-400 shrink-0" aria-hidden="true" />
            <span>
              Jefes vencidos: <b>{beatenBossChapters.length}/{STORY_CHAPTERS.length}</b>. Elige uno para abrir su tarjeta de combate (vida completa y apuestas opcionales para farmear fichas).
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-[55vh] overflow-y-auto custom-scroll pr-1">
            {beatenBossChapters.map((c) => {
              const bossLevelId = `${c.id}-5`;
              const bossLevel = getStoryLevel(bossLevelId);
              const skin = chapterBossSkin(c.id);
              const best = progress.bestStars[bossLevelId] ?? [false, false, false];
              const act = storyActForChapter(c.id);
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    setStoryChapter(c.id);
                    setBossRushOpen(false);
                    setBriefingId(bossLevelId);
                  }}
                  className="story-boss-card text-left cursor-pointer"
                  style={{ '--card-accent': act.accent } as React.CSSProperties}
                >
                  {skin && (
                    <img
                      alt=""
                      src={getPublicAssetUrl(`sprites/worms/${skin}.webp`)}
                      className="w-11 h-11 object-contain -scale-x-100 shrink-0 drop-shadow-[0_2px_0_#000]"
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    <span className="block text-[0.58rem] font-black uppercase tracking-widest" style={{ color: act.accent }}>
                      Acto {act.roman} · {bossLevel.code}
                    </span>
                    <span className="block text-xs font-black truncate text-lime-50">{bossLevel.boss?.name ?? bossLevel.title}</span>
                    <span className="flex gap-0.5 text-xs leading-none mt-0.5" aria-label={`${best.filter(Boolean).length} de 3 estrellas`}>
                      {best.map((on, i) => (
                        <span key={i} className={on ? 'text-amber-300' : 'text-slate-600'}>★</span>
                      ))}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </ModalDialog>
      <ConfirmDialog
        open={confirmReset}
        title="Reiniciar capítulo"
        message="El equipo vuelve al primer nivel del capítulo con toda su vida. Tus estrellas y fichas se conservan."
        confirmLabel="Reiniciar"
        cancelLabel="Cancelar"
        danger
        onConfirm={() => {
          setConfirmReset(false);
          resetStoryChapter(chapter.id);
        }}
        onCancel={() => setConfirmReset(false)}
      />
    </div>
  );
}
