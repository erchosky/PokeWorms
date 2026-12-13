import { useMemo, useState } from 'react';
import { ArrowLeft, Coins, Crown, Lock, RotateCcw, Skull, Star } from 'lucide-react';
import { getSkinById } from '../../data/pokemonSkins';
import {
  chapterLevelIds,
  getStoryLevel,
  STORY_CHAPTERS,
  StoryChapterDef,
} from '../../data/story/storyCampaign';
import {
  chapterNodeStates,
  chapterStarTotal,
  getChapterRun,
  StoryChapterRun,
  StoryNodeState,
} from '../../data/story/storyProgress';
import type { StoryLevelId } from '../../data/story/storyTypes';
import { GAMEMASTER_SKIN } from '../../data/gamemasterLines';
import { getPublicAssetUrl, panoramaPath } from '../../renderer/AssetLoader';
import { useGameStore } from '../../store/useGameStore';
import { ConfirmDialog } from '../ModalDialog';
import { useMenuGamepadNav } from '../useMenuGamepadNav';
import { WormPreviewCanvas } from '../WormPreviewCanvas';
import { StoryBriefing } from './StoryBriefing';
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

function gloomLine(chapter: StoryChapterDef, run: StoryChapterRun, states: Record<string, StoryNodeState>): string {
  if (!chapter.playable) return 'Esa sala aún la estoy decorando. Con trampas, claro. Vuelve más tarde.';
  if (run.finished) return 'Has ganado esta sala. Las Islas Espuma te esperan… en cuanto termine de inundarlas.';
  const ids = chapterLevelIds(chapter);
  const next = ids.find((id) => states[id] === 'available');
  if (!next) return 'Bienvenido a mi tablero.';
  const level = getStoryLevel(next);
  if (run.completed.length === 0) return 'Bienvenido a mi tablero, gusanito. Empieza por despertar.';
  if (level.branch) return 'Dos caminos: uno duele, el otro cura. Elige… si sabes.';
  if (level.reward === 'recruit_boss') return 'El Guardián te espera. Tráete fuego. Y suerte con el viento.';
  return `Vas por ${run.completed.length} de ${chapter.steps.length}. No te emociones.`;
}

export function StoryScreen() {
  const progress = useGameStore((s) => s.storyProgress);
  const chapterId = useGameStore((s) => s.storyChapter);
  const storyResult = useGameStore((s) => s.storyResult);
  const setStoryChapter = useGameStore((s) => s.setStoryChapter);
  const setScreen = useGameStore((s) => s.setScreen);
  const resetStoryChapter = useGameStore((s) => s.resetStoryChapter);
  const [briefingId, setBriefingId] = useState<StoryLevelId | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const chapter = STORY_CHAPTERS.find((c) => c.id === chapterId) ?? STORY_CHAPTERS[0];
  const run = getChapterRun(progress, chapter.id);
  const states = useMemo(() => chapterNodeStates(chapter.steps, run), [chapter, run]);
  const layout = useMemo(() => layoutChapter(chapter), [chapter]);
  const stars = chapterStarTotal(progress, chapter.id);
  const firstLevel = chapter.playable ? getStoryLevel(chapterLevelIds(chapter)[0]) : null;
  const art = getPublicAssetUrl(panoramaPath(firstLevel?.biome ?? 'kanto_meadow'));

  useMenuGamepadNav(!briefingId && !storyResult, () => setScreen('menu'));

  const openNode = (id: StoryLevelId) => {
    const state = states[id];
    if (state === 'locked' || (state === 'skipped' && !run.finished)) return;
    setBriefingId(id);
  };

  return (
    <div className="story-screen" style={{ '--story-art': `url("${art}")` } as React.CSSProperties}>
      <div className="story-shell">
        {/* Header */}
        <header className="flex items-center gap-3 flex-wrap">
          <button type="button" onClick={() => setScreen('menu')} className="story-btn story-btn-ghost !px-2.5" aria-label="Volver al menú">
            <ArrowLeft className="w-5 h-5" aria-hidden="true" />
          </button>
          <div className="min-w-0">
            <h1 className="story-title text-2xl sm:text-3xl short:text-xl">Modo Historia</h1>
            <p className="text-[0.7rem] short:text-[0.6rem] font-black uppercase tracking-[0.2em] text-lime-400">El Juego de Gloomworm</p>
          </div>
          <div className="ml-auto flex items-center gap-2">
            <span className="story-chip" title="Estrellas del capítulo">
              <Star className="w-4 h-4 text-amber-300 fill-amber-300" aria-hidden="true" /> {stars.got}/{stars.max}
            </span>
            <span className="story-chip" title="Fichas de Gloomworm ganadas con apuestas">
              <Coins className="w-4 h-4 text-lime-300" aria-hidden="true" /> {progress.tokens}
              <span className="hidden sm:inline text-lime-200/70 text-[0.65rem]">fichas</span>
            </span>
          </div>
        </header>

        {/* Chapters */}
        <nav className="story-tabs" aria-label="Capítulos">
          {STORY_CHAPTERS.map((c) => (
            <button
              key={c.id}
              type="button"
              className="story-tab"
              aria-current={c.id === chapter.id}
              data-locked={!c.playable}
              onClick={() => setStoryChapter(c.id)}
            >
              <span className="flex items-center gap-1 text-[0.6rem] font-black uppercase tracking-widest text-lime-300/80">
                {!c.playable && <Lock className="w-3 h-3" aria-hidden="true" />} Capítulo {c.id}
              </span>
              <span className="font-black text-sm short:text-xs leading-tight">{c.title}</span>
              <span className="text-[0.6rem] text-slate-300/80 leading-tight">{c.playable ? c.biomeLabel : `Próximamente · ${c.biomeLabel}`}</span>
            </button>
          ))}
        </nav>

        <div className="story-body">
          {/* Map */}
          <section className="story-panel flex flex-col p-3 short:p-2 min-h-0" aria-label={`Mapa del capítulo ${chapter.id}`}>
            <div className="flex items-baseline gap-2 flex-wrap">
              <h2 className="story-title text-xl short:text-base">{chapter.id} · {chapter.title}</h2>
              <span className="text-xs short:text-[0.65rem] font-bold text-lime-200/80">
                {chapter.biomeLabel} · Regla de la sala: {chapter.subtitle}
              </span>
            </div>
            {chapter.playable ? (
              <div className="flex-1 min-h-0 flex items-center">
                <div className="story-map">
                  <svg viewBox={`0 0 ${MAP_W} ${MAP_H}`} aria-hidden="true">
                    {layout.edges.map(([a, b]) => {
                      const lit = states[a.id] === 'done' && states[b.id] !== 'skipped' && states[b.id] !== 'locked';
                      const dead = states[a.id] === 'skipped' || states[b.id] === 'skipped';
                      return (
                        <path
                          key={`${a.id}-${b.id}`}
                          d={edgePath(a, b)}
                          fill="none"
                          stroke={lit ? '#a3e635' : dead ? '#ffffff14' : '#ffffff40'}
                          strokeWidth={lit ? 9 : 6}
                          strokeDasharray={lit ? undefined : '14 12'}
                          strokeLinecap="round"
                        />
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
                        aria-disabled={state === 'locked' || (state === 'skipped' && !run.finished)}
                        onClick={() => openNode(node.id)}
                      >
                        <span className="story-medal">
                          {state === 'locked' ? (
                            <Lock className="w-[40%] h-[40%]" aria-hidden="true" />
                          ) : node.boss ? (
                            state === 'done' ? <Crown className="w-[46%] h-[46%]" aria-hidden="true" /> : <Skull className="w-[46%] h-[46%]" aria-hidden="true" />
                          ) : (
                            level.code
                          )}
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
                <div className="max-w-md space-y-2">
                  <Lock className="w-10 h-10 mx-auto text-lime-300/70" aria-hidden="true" />
                  <p className="story-title text-xl">Sala en construcción</p>
                  <p className="text-sm text-slate-300">
                    {chapter.biomeLabel}: «{chapter.subtitle}». El diseño completo de este capítulo ya está escrito y se construirá después del capítulo 1.
                  </p>
                </div>
              </div>
            )}
          </section>

          {/* Team */}
          <aside className="story-panel flex flex-col gap-2 p-3 short:p-2 min-h-0 overflow-y-auto custom-scroll" aria-label="Tu equipo">
            <h2 className="story-title text-lg short:text-sm">Tu equipo</h2>
            <p className="text-[0.68rem] short:hidden leading-snug text-slate-300">
              La vida se mantiene entre niveles. Quien cae vuelve <b className="text-rose-300">herido</b> al siguiente.
            </p>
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
        <footer className="story-gloom" role="status">
          <span className="story-gloom-face">
            <span className="block short:hidden"><WormPreviewCanvas skinId={GAMEMASTER_SKIN} size={48} /></span>
            <span className="hidden short:block"><WormPreviewCanvas skinId={GAMEMASTER_SKIN} size={32} /></span>
          </span>
          <p className="text-sm short:text-xs font-bold italic leading-snug text-lime-50">«{gloomLine(chapter, run, states)}»</p>
        </footer>
      </div>

      {briefingId && (
        <StoryBriefing levelId={briefingId} onClose={() => setBriefingId(null)} />
      )}
      {storyResult && <StoryResultPanel onShowHint={(id) => setBriefingId(id)} />}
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
