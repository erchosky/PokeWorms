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
  isChapterUnlocked,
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

const LOCKED_CHAPTER_EXCUSES: Record<number, string> = {
  2: 'Islas Espuma aún está en obras: el albañil me pidió factura con IVA y le tiré al mar. Vuelve pronto.',
  3: 'Volcán Canela está precintado por los bomberos. Un par de sobres en B y abrimos la semana que viene.',
  4: 'En Torre Lavanda se ha ido la luz y los fantasmas me exigen convenio colectivo. Qué pesaos son los muertos.',
  5: 'Las Ruinas Viridian no tienen ni cédula de habitabilidad. Dame dos días y tres rollos de cinta americana.',
};

/** Gloomworm's map lines for the chapters after the first (start, fork, boss, finished, midway). */
const CHAPTER_LINES: Record<number, { start: string; branch: string; boss: string; finished: string; mid: string }> = {
  2: {
    start: 'Mis islas. Aquí la marea va y viene. Mira siempre el aviso de marea antes de cruzar.',
    branch: 'Témpanos con viento loco o pesca tranquila. Uno da un Globo, el otro te cura. Elige.',
    boss: 'La Serpiente de la Marea salta de isla en isla. Apunta adonde va, no adonde está.',
    finished: 'Te llevas a mi Serpiente. El volcán te espera. Tráete agua.',
    mid: 'El viento sopla fuerte en estas islas. Y miente. Como yo.',
  },
  3: {
    start: 'Mi volcán. Las grietas avisan una ronda antes. Las grietas no mienten. Yo sí.',
    branch: 'Pelea sin Fuego por una Vidasfera, o termas calentitas. Tú sabrás cuánto te quieres.',
    boss: 'El Herrero lleva armadura de magma. Guarda la Hidrobomba para él.',
    finished: 'El Herrero se va contigo. A la Torre Lavanda no llega la luz. Ni la esperanza.',
    mid: 'Tres fuelles, una forja y una cuenta atrás. Rómpelos pronto.',
  },
  4: {
    start: 'Mi torre está a oscuras. Solo ves lo que alumbras. Y ellos te ven a ti.',
    branch: 'Cazar fantasmas a ciegas o tocar campanas en una capilla. ¿Miedo o música?',
    boss: 'El Doble te espera. Solo el auténtico brilla. Las sombras explotan.',
    finished: 'Hasta el Doble se pasa a tu bando. Mis ruinas son lo último que me queda.',
    mid: 'En la sala de espejos lucharás contra ti. Por fin un rival a tu altura.',
  },
  5: {
    start: 'Mis ruinas. Palancas, abismos y un ladrón muy guapo. Yo.',
    branch: 'Un derrumbe con prisa o un archivo con mis secretos. ¿Botín o verdad?',
    boss: 'El Coloso cava bajo tus pies. Sigue los temblores. Y después… hablaremos tú y yo.',
    finished: 'No me queda nadie. Ven a la Cueva Celeste. Te espero. Solo.',
    mid: 'Todos mis secuaces de todas las salas. Contra ti. Por oleadas.',
  },
  6: {
    start: 'Mi cueva de cristal. Aquí resuenan todas mis reglas. Y algunas nuevas: portales y bombas.',
    branch: 'Bombas de relojería por un Casco Dentado, o un lago tranquilo que cura. Tú decides cuánto te quieres.',
    boss: 'Por fin, tú y yo. Mi coraza solo la quema el Fuego.',
    finished: 'No era el dueño del tablero. Es el Coleccionista. Ahora voy contigo. Te guío yo.',
    mid: 'Mi trono está vacío. Ocúpalo tres rondas, si te dejan.',
  },
  7: {
    start: 'Soy yo, Gloomworm. Ahora de tu lado. La pradera está marchita y el gas sube. Huyamos con estilo.',
    branch: 'Un asedio por una Banda Focus, o un invernadero que cura. Elige rápido, que el gas no espera.',
    boss: 'La Recaudadora. Su escudo solo cede a la Lucha: hay que pegarle de cerca con la Cola Férrea.',
    finished: 'La Recaudadora se viene con nosotros. Siguiente parada: el archipiélago que el Coleccionista soltó a la deriva.',
    mid: 'La colina marchita: el gas nos empuja a todos a la cima. La cima es lo que hay que controlar.',
  },
  8: {
    start: 'Islas a la deriva y portales entre ellas. El Coleccionista no sabe tener las cosas en su sitio.',
    branch: 'Tormenta con piratas por unas Botas Pesadas, o campanas de faro que curan. ¿Agua o música?',
    boss: 'El Almirante salta de isla en isla y siembra bombas. Mira las burbujas.',
    finished: 'El Almirante arría bandera. Ahora el Volcán Helado. Sí, helado. No preguntes.',
    mid: 'Bombas flotando junto a sus artilleros. Una bien disparada vale por tres.',
  },
  9: {
    start: 'Mi viejo volcán, congelado y minado. El Coleccionista tiene un gusto horrible.',
    branch: 'Escoltar al Cartógrafo sobre hielo por unos Restos, o termas heladas que curan.',
    boss: 'El Dragón de Escarcha. Fuego para su escarcha, Dragón para el dragón.',
    finished: 'El Dragón se une. La Cumbre del Tablero está ahí arriba. El Coleccionista nos espera.',
    mid: 'Un asedio sobre el volcán. Seis rondas de pie y nos vamos.',
  },
  10: {
    start: 'La Cumbre del Tablero. Su galería tiene a nuestros amigos en vitrinas. Primero, a por ellos.',
    branch: 'La última oleada por un Pañuelo Elección, o su archivo secreto, que cura y cuenta cómo romper el tablero.',
    boss: 'El Coleccionista. Solo el Fantasma atraviesa su vitrina. Coge las cajas de Bola Sombra.',
    finished: 'El tablero está roto… en pedazos. Y alguien quiere recogerlos: la Arquitecta. Se acabaron las vacaciones.',
    mid: 'El centro del tablero. Cuatro rondas dentro y es nuestro. Gas y bombas incluidos.',
  },
  11: {
    start: 'Los fragmentos del tablero flotan. En este casi no pesas: saltos enormes y empujones mortales.',
    branch: 'Viento solar por un Globo, o una lluvia de cajas tranquila que cura. Sin peso, todo es más divertido.',
    boss: 'El Equilibrista cambia la gravedad cuando se pone nervioso. Dragón contra Dragón.',
    finished: 'El Equilibrista se une. El siguiente fragmento está roto de verdad: glitch y ruleta.',
    mid: 'Aquí la gravedad va y viene cada dos rondas. Salta sin peso, pelea con peso.',
  },
  12: {
    start: 'Un fragmento con fallos. Cada pocas rondas nos baraja a todos. Mira el mapa antes de disparar.',
    branch: 'Pantallazo azul por una Banda Focus, o una depuración tranquila que cura.',
    boss: 'El Error. Al principio, solo la Bola Sombra le afecta. Guárdalas.',
    finished: 'El Error se corrige solo y viene con nosotros. Ahora, la fortaleza de la Arquitecta.',
    mid: 'Partida guardada… si aguantas seis rondas de glitch y ruleta.',
  },
  13: {
    start: 'Su fortaleza. Las torretas marcan a tu gusano más cercano y disparan al final de la ronda. Muévete.',
    branch: 'Asaltar la muralla por un Casco Dentado, o un patio tranquilo con manantial.',
    boss: 'El Alcaide: armadura que solo agrietan Lucha y Roca, y un manantial a su lado.',
    finished: 'El Alcaide suelta las llaves. El siguiente fragmento se deshace mientras hablamos.',
    mid: 'El manantial del patio cura a quien esté dentro. A ellos también. Disputa ese charco.',
  },
  14: {
    start: 'Este fragmento se desmorona por los bordes cada ronda. Quédate cerca del centro.',
    branch: 'Un colapso total por unas Botas Pesadas, o un refugio con velas que cura.',
    boss: 'La Grieta rompe fragmentos para la Arquitecta. Es Fantasma: Bola Sombra.',
    finished: 'La Grieta se cierra y se une. Solo queda la Arquitecta, en su taller del volcán.',
    mid: 'La isla mengua hacia el círculo del centro. Que acaben dentro los tuyos.',
  },
  15: {
    start: 'El taller de la Arquitecta. Planos, torretas y poco peso. Vamos a leer sus secretos.',
    branch: 'Una prueba de carga aplastante por un Pañuelo Elección, o una revisión con campanas que cura.',
    boss: 'La Arquitecta. Agua y Eléctrico contra su andamiaje. Y luego, todas sus reglas a la vez.',
    finished: 'Sin dueño y sin arquitecta, el tablero no volverá jamás. Gracias por jugar conmigo, gusano.',
    mid: 'El núcleo del tablero nuevo. Cuatro rondas dentro y no podrá terminarlo.',
  },
};

function gloomLine(chapter: StoryChapterDef, run: StoryChapterRun, states: Record<string, StoryNodeState>, unlocked: boolean): string {
  if (chapter.playable && !unlocked) {
    return `Esta sala sigue cerrada. Vence al guardián del capítulo ${chapter.id - 1} y te abro la puerta. Con una trampa, claro.`;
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
  if (!chapter.playable) {
    return LOCKED_CHAPTER_EXCUSES[chapter.id] ?? 'Esa sala aún la estoy montando con cinta americana y trampas en B. Vuelve luego.';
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
  const [briefingId, setBriefingId] = useState<StoryLevelId | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const chapter = STORY_CHAPTERS.find((c) => c.id === chapterId) ?? STORY_CHAPTERS[0];
  const run = getChapterRun(progress, chapter.id);
  const states = useMemo(() => chapterNodeStates(chapter.steps, run), [chapter, run]);
  const layout = useMemo(() => layoutChapter(chapter), [chapter]);
  const stars = chapterStarTotal(progress, chapter.id);
  const unlocked = chapter.playable && isChapterUnlocked(progress, chapter.id);
  const firstLevel = chapter.playable ? getStoryLevel(chapterLevelIds(chapter)[0]) : null;
  const art = getPublicAssetUrl(panoramaPath(firstLevel?.biome ?? 'kanto_meadow'));

  useMenuGamepadNav(!briefingId && !storyResult, () => setScreen('menu'));

  const openNode = (id: StoryLevelId) => {
    const state = states[id];
    if (!unlocked || state === 'locked' || (state === 'skipped' && !run.finished)) return;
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
              data-locked={!c.playable || !isChapterUnlocked(progress, c.id)}
              onClick={() => setStoryChapter(c.id)}
            >
              <span className="flex items-center gap-1 text-[0.6rem] font-black uppercase tracking-widest text-lime-300/80">
                {(!c.playable || !isChapterUnlocked(progress, c.id)) && <Lock className="w-3 h-3" aria-hidden="true" />} Capítulo {c.id}
              </span>
              <span className="font-black text-sm short:text-xs leading-tight">{c.title}</span>
              <span className="text-[0.6rem] text-slate-300/80 leading-tight">{!c.playable ? `Próximamente · ${c.biomeLabel}` : isChapterUnlocked(progress, c.id) ? c.biomeLabel : `Vence al guardián ${c.id - 1}`}</span>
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
            {unlocked ? (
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
          <p className="text-sm short:text-xs font-bold italic leading-snug text-lime-50">«{gloomLine(chapter, run, states, unlocked)}»</p>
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
