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

/** Gloomworm's map lines for chapters 2–20 (villain in 2–6, bitter ex-employee ally in 7–15, TV commentator in 16–20). */
const CHAPTER_LINES: Record<number, { start: string; branch: string; boss: string; finished: string; mid: string }> = {
  2: {
    start: 'Bienvenidos a mi parque acuático sin licencia de Costas. Mira el aviso de marea o acabas comiendo arena.',
    branch: 'Témpanos con vendaval por un Globo, o pesca jubilada pa curarte. Elige… si te da la neurona.',
    boss: 'Gyaraworm lleva seis años de trauma por ser Magikarp y salta de isla en isla. Apunta adonde va, no adonde estaba.',
    finished: 'Me has mangado hasta la Serpiente. Pasa al Volcán Canela, que ya verás la factura de calefacción.',
    mid: 'Aquí el viento sopla fuerte y el parte de la AEMET miente más que yo.',
  },
  3: {
    start: 'Mi volcán ilegal. Las grietas avisan una ronda antes de petar: las grietas no mienten, yo sí.',
    branch: 'Pelea sin Fuego por una Vidasfera, o balneario termal sin pasar por la Seguridad Social. Tú sabrás.',
    boss: 'El Herrero viene en modo Pressing Catch con armadura de magma. Guárdale la Hidrobomba, listo.',
    finished: 'Te llevas al luchador pirómano. En Torre Lavanda me han cortado la luz por impago, buena suerte a ciegas.',
    mid: 'Tres fuelles, una caldera sin ITV y cuenta atrás. Reviéntalos o salimos todos asados.',
  },
  4: {
    start: 'Me ha cortado la luz la eléctrica y ahora esto está lleno de okupas fantasma. Solo ves lo que alumbras.',
    branch: 'Cazar espectros a ciegas o tocar campanas de misa en la capilla. ¿Susto o catequesis?',
    boss: 'Gengworm el Okupa te espera: solo el auténtico brilla, las copias revientan en tu cara.',
    finished: 'Hasta el fantasma me hace un ERE y se va contigo. Me quedan las Ruinas Viridian y ya estoy de los nervios.',
    mid: 'En la sala de espejos te pegas contra tus clones. Por fin alguien igual de manco que tú.',
  },
  5: {
    start: 'Mis ruinas sin ITE: palancas trucadas, abismos y un carterista con mucho estilo. O sea, yo.',
    branch: 'Derrumbe a contrarreloj por botín, o el archivo con mis trapos sucios. ¿Miedo o salseo?',
    boss: 'Tyranworm excava túneles pa dejar esto como un descampao de polígono. Y luego… hablamos tú y yo.',
    finished: 'No me queda ni un becario en nómina. Sube a la Cueva Celeste, que nos vamos a pegar a mano abierta.',
    mid: 'Toda mi plantilla de las cinco salas en oleadas contra ti. ¡Respetad mi autoridad!',
  },
  6: {
    start: 'Mi cueva de cristal: aquí mezclo todas las trampas más portales y bombas con mecha. Se acabó el cachondeo.',
    branch: 'Bombas de relojería por un Casco Dentado, o un lago zen pa curarte. Decide antes de que explote algo.',
    boss: 'Por fin cara a cara, pringao. Mi coraza de mugre de Ruta 5 solo arde con Fuego. Ven si tienes huevos.',
    finished: 'Vale, confieso: yo era un falso autónomo del Coleccionista sin vacaciones ni Seguridad Social. ¡Me uno a ti, vamos a por ese cabrón!',
    mid: 'Mi trono está vacío: okúpalo tres rondas mientras mis últimos enchufaos intentan echarte.',
  },
  7: {
    start: 'Soy yo, Gloomworm, ahora en tu bando y con ganas de sindicato. La pradera apesta a gas tóxico: a por el Notario.',
    branch: 'Asedio de cobradores por una Banda Focus, o un invernadero pa curarse. Corre, que el tufo sube.',
    boss: 'La Recaudadora de Hacienda: sonrisa de anuncio y embargo en mano. Su escudo solo cede a Lucha (Cola Férrea).',
    finished: 'La Recaudadora dimite y se viene con nosotros. Rumbo a las islas a la deriva que dejó tiradas el Coleccionista.',
    mid: 'El gas nos empuja a todos a la cima de la colina. Quédate arriba y que traguen humo ellos.',
  },
  8: {
    start: 'Islas soltadas a la deriva con portales de chichinabo. Mi ex-jefe es más chapucero que yo, y ya es decir.',
    branch: 'Tormenta de contrabandistas por Botas Pesadas, o campanas de faro pa curarte. ¿Fardos o música?',
    boss: 'Greniworm el Almirante salta entre islas soltando bombas. Vigila las burbujas antes del tsunami.',
    finished: 'El Almirante arría la bandera y se apunta. Ahora al Volcán Helado… sí, congelado, cosas de nuevo rico.',
    mid: 'Bombas a la deriva pegadas a sus artilleros: un tiro listo y montas una mascletà.',
  },
  9: {
    start: 'El muy hortera ha congelado mi viejo volcán y lo ha llenado de minas. Menudo atentado estético.',
    branch: 'Escoltar al Cartógrafo sobre hielo por unos Restos, o termas heladas pa curarte el resfriado.',
    boss: 'Dragoworm de Escarcha: el de Correos Exprés con mala leche. Fuego pa la escarcha y Dragón pa rematar.',
    finished: 'El Dragón ficha por nuestra banda. Ya se ve la Cumbre del Tablero: hoy le pasamos la factura al Coleccionista.',
    mid: 'Seis rondas aguantando oleadas y grietas sobre el cráter. Quien sobreviva tiene barra libre.',
  },
  10: {
    start: 'La Cumbre del Tablero: nos tiene a los colegas en vitrinas PSA 10 como cartas especuladas. A romper cristales.',
    branch: 'Última oleada por Pañuelo Elección, o su archivo secreto con papeles de Panamá y cura gratis.',
    boss: 'Mewtworm, El Coleccionista: el criptobro calvo detrás de todo. Solo el Fantasma (Bola Sombra) parte su vitrina.',
    finished: '¡Tablero reventado en mil cachos! Mierda… ha salido La Arquitecta a recoger los trozos. Se jodió la siesta.',
    mid: 'Cuatro rondas okupando el centro del tablero entre gas y bombas. Que sude el jefe.',
  },
  11: {
    start: 'Los fragmentos del tablero flotan y no pesas ni un pimiento. Saltos de diez metros y hostiones que te mandan a Cuenca.',
    branch: 'Viento solar de Tarifa por un Globo, o lluvia de cajas gratis pa curarse sin estrés.',
    boss: 'Flygaworm el Equilibrista sigue picado por no tener Mega Evolución y toquetea la gravedad. Dale con Dragón.',
    finished: 'El Equilibrista se apunta a nuestra banda. Siguiente cacho: un fragmento más bugeado que la web del SEPE.',
    mid: 'Aquí sus becarios tocan el interruptor de gravedad cada dos rondas. Salta ligero, pelea pesado.',
  },
  12: {
    start: 'Este fragmento va peor que el Wi-Fi de Renfe: nos baraja al azar cada dos rondas. Mira dónde caes antes de tirar.',
    branch: 'Pantallazo azul por una Banda Focus, o depuración de bugs de chill pa curar al equipo.',
    boss: 'Mimiworm, El Error: código espagueti y celo del chino. Guarda las Bolas Sombra para atravesarlo.',
    finished: 'El Error se parchea solo y se une a la fiesta. Ahora toca asaltar el búnker-fortaleza de la Arquitecta.',
    mid: 'Aguanta seis rondas de lagazos y tragaperras para guardar partida. Y no toques el enchufe.',
  },
  13: {
    start: 'El búnker de la Arquitecta: torretas-radar de la DGT que te multan al final de la ronda. Sal de la marca roja.',
    branch: 'Asalto a la muralla por un Casco Dentado, o paseo por el patio con spa gratis.',
    boss: 'Snorworm el Alcaide: dice que es de hueso ancho, duerme junto al spa y su coraza solo cede a Lucha y Roca.',
    finished: 'El Alcaide tira las llaves y pide un buffet libre. El siguiente fragmento se cae a cachos sin ITE.',
    mid: 'El jacuzzi del patio cura a cualquiera que esté dentro. ¡A empujones por la tumbona!',
  },
  14: {
    start: 'Este bloque no pasa la ITE desde 1998 y pierde los bordes cada ronda. Quédate en el centro y no mires abajo.',
    branch: 'Colapso total por unas Botas Pesadas, o refugio a oscuras con velas y cura gratis.',
    boss: 'Cerulworm, La Grieta: puro drama adolescente rajando el mapa. Fríela a Bolas Sombra.',
    finished: 'La Grieta deja el drama y se une al equipo. Solo queda La Arquitecta en su taller del volcán.',
    mid: 'La isla mengua como un zulo de alquiler en Madrid. Quédate el círculo central a toda costa.',
  },
  15: {
    start: 'El taller de la Arquitecta: sobrecostes de obra, torretas y baja gravedad. Vamos a fusilarle los planos.',
    branch: 'Prueba de carga aplastante por Pañuelo Elección, o pasar la ITV de campanas pa curarse antes del final.',
    boss: 'Metaworm, La Arquitecta: Agua y Eléctrico pa oxidarle el andamio y luego todas sus chapuzas a la vez. ¡A por ella!',
    finished: '¡Sin Coleccionista, sin Arquitecta y sin tablero nunca más! Ha sido la hostia jugar contigo, gusano. ¡A Benidorm!',
    mid: 'Cuatro rondas okupando el núcleo del Tablero 2.0 y le paralizamos la obra para siempre.',
  },
  16: {
    start: 'Íbamos rumbo a Benidorm y nos secuestra un concurso de telebasura. Yo comento con cubata y tú llenas el aplausómetro.',
    branch: 'Un jurado enchufao y pasao de café por una Vidasfera, o un ensayo a puerta cerrada pa curarte.',
    boss: 'Alakaworm, El Jurado: inmune hasta 150 de aplausos. Primero reparte estopa a sus becarios.',
    finished: 'El Jurado rompe el botón dorado y se apunta a tu banda. Siguiente locura: el Grand Prix del plató.',
    mid: 'Gala de nominaciones con tongo telefónico: en la ronda 4, guionazo y todos a 40 PV.',
  },
  17: {
    start: '¡Grand Prix sin antidoping ni vaquilla! Puntos de control en orden y relojes que ahogan.',
    branch: 'Pirotecnia ilegal por Botas Pesadas, o vuelta de chill con portales pa curarte.',
    boss: 'Zapworm, La Campeona: 14 bebidas energéticas prohibidas y saltando de isla en isla. Apunta a su marca.',
    finished: 'La Campeona derrapa y se une al equipo. Ahora al plató de duelos clandestinos.',
    mid: 'Relevos: el técnico de luces va fino y mueve la zona cada dos rondas. Corre.',
  },
  18: {
    start: 'Duelos de madrugada: uno contra uno, dos contra dos… sin banquillo que te salve el culo.',
    branch: 'Duelo a ciegas en inferioridad por un Chaleco Asalto, o combate homenaje al abuelo pa curarte.',
    boss: 'Lucaworm, El Duelista: hasta las cejas de suplementos del gym, turnos de 15 s y apagón.',
    finished: 'El Duelista muerde el polvo y ficha por ti. Ahora nos metemos en el prime time de madrugada.',
    mid: 'Todo o nada: todos a 30 PV desde el minuto uno. Como falles haces un Kenny en directo.',
  },
  19: {
    start: 'Prime time a las dos de la mañana: focos nerviosos, sponsors de Caramelos Raros dudosos y cámaras-torreta.',
    branch: 'Directo sin red por un Casco Dentado, o pausa de siete minutos de anuncios pa curarte.',
    boss: 'Jigglyworm, La Estrella: tres días de empalmada en el camerino VIP. Róbale el público (180) antes de pegarle.',
    finished: 'La Estrella suelta el micro y se apunta al reparto. Solo queda La Presentadora en la Gran Final.',
    mid: 'Realización cambia de plano cada tres rondas y os baraja como cartas de mus.',
  },
  20: {
    start: '¡La Gran Final! Primero saca a Ludico y Psydu de las jaulas tras saquear el minibar del camerino.',
    branch: 'Siete rondas de desmontaje por Pañuelo Elección, o parada en el camerino VIP pa curarte antes de salir.',
    boss: 'Sylveworm, La Presentadora: sonrisa falsa de gala, 200 de aplausos para tocarla y final a 50 PV.',
    finished: '¡Programa cancelado en directo y cierre de temporada! Ahora SÍ que nos vamos a Benidorm, cabrones.',
    mid: 'Semifinal tres contra tres bajo un foco que no se está quieto ni dos turnos.',
  },
};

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
