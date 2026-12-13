import type { StoryLevelDef } from './storyTypes';

/**
 * Capítulo 20 · Gran Final del Plató · «La Gran Final». The Presenter's last show: every rule of the
 * arc (applause, races, duels, moving spotlights, script twists) and the Presenter herself, who
 * cannot be hurt until the audience is on your side. See docs/modo-historia.md §24.
 */

const DANGER = '#F43F5E';
const SHOW = '#FACC15';

const FINALISTS = { flamethrower: Infinity, seed_bomb: Infinity, iron_tail: Infinity, hydro_pump: 3, thunder: 2, shadow_ball: 2, rolling_voltorb: 1 } as const;

export const LEVEL_20_1: StoryLevelDef = {
  id: '20-1',
  chapter: 20,
  code: '20-1',
  title: 'Repesca',
  tagline: 'Ludico y Psydu enjaulados de atrezo tras saquear el camerino. Sácalos a lo grande.',
  biome: 'cinnabar_volcano',
  timeOfDay: 'night',
  seed: 2010101,
  turnTime: 45,
  terrain: {
    islands: [{ points: [[180, 640], [340, 610], [520, 620], [700, 660], [880, 640], [1060, 610], [1240, 620], [1420, 650], [1600, 620], [1780, 590], [1960, 600], [2140, 630]] }],
  },
  playerSpawns: [300, 390, 480, 220, 560, 620],
  captives: [
    { skinId: 'ludicoworm', name: 'Ludico Repescao', x: 880, cageId: 'jaula_1', joinsRoster: false },
    { skinId: 'psyduworm', name: 'Psydu de Resaca', x: 1420, cageId: 'jaula_2', joinsRoster: false },
  ],
  enemies: {
    name: 'Porteros de Gala',
    color: '#BE123C',
    controller: 'ai_lv3',
    ammo: FINALISTS,
    members: [
      { skinId: 'snorworm', name: 'Portero Snor', x: 1700 },
      { skinId: 'machworm', name: 'Macho de Puerta', x: 1900 },
      { skinId: 'lucaworm', name: 'Segurata Luca', x: 2080 },
    ],
  },
  props: [
    { id: 'jaula_1', kind: 'cage', x: 880 },
    { id: 'jaula_2', kind: 'cage', x: 1420 },
  ],
  objectives: [{ kind: 'free_captives' }, { kind: 'eliminate' }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: '¡Arranca la Gran Final! La Presentadora ha metido en jaulas a Ludico y Psydu por vaciarle el minibar del camerino VIP. Sácalos y reparte estopa.' }] },
    { trigger: { cagesBroken: 2 }, actions: [{ kind: 'gift_crate', crate: 'medkit' }, { kind: 'say', text: '¡Ovación de gala por la repesca! La grada te tira un botiquín de ibuprofeno del bueno.' }] },
  ],
  stars: [{ kind: 'free_all_by_round', round: 3 }, { kind: 'hype', amount: 250 }],
  reward: 'none',
  intro: [
    'Gala de repesca: nuestros dos colegas más pasados de rosca cuelgan en jaulas de atrezo.',
    'Ábrelas a explosiones y manda a los porteros de discoteca a la calle.',
  ],
  hint: 'Cualquier explosión cerca abre las jaulas. Los porteros son Normal y Lucha: Lucha y Psíquico los dejan secos.',
  outro: '¡Repesca épica! Ludico ya está liando algo en la grada y Psydu pide un Enantyum doble.',
};

export const LEVEL_20_2: StoryLevelDef = {
  id: '20-2',
  chapter: 20,
  code: '20-2',
  title: 'Eliminación exprés',
  tagline: 'Carrera entre petardos de traca con veinte segundos por turno. El lento, fuera.',
  biome: 'cinnabar_volcano',
  timeOfDay: 'night',
  seed: 2020202,
  turnTime: 45,
  turnTimeCap: 20,
  terrain: {
    islands: [{ points: [[180, 660], [340, 640], [520, 640], [700, 610], [880, 580], [1060, 560], [1240, 560], [1420, 580], [1600, 600], [1780, 580], [1960, 560], [2140, 570]] }],
  },
  playerSpawns: [260, 330, 400, 200, 460, 520],
  enemies: {
    name: 'Finalistas Aceleraos',
    color: '#9F1239',
    controller: 'ai_lv3',
    ammo: FINALISTS,
    members: [
      { skinId: 'zapworm', name: 'Zap el Finalista', x: 1500 },
      { skinId: 'blaziworm', name: 'Pollo Finalista', x: 2000 },
    ],
  },
  props: [
    { id: 'pc_1', kind: 'flag', x: 700, order: 1, label: 'Punto 1' },
    { id: 'pc_2', kind: 'flag', x: 1240, order: 2, label: 'Punto 2' },
    { id: 'pc_3', kind: 'flag', x: 1780, order: 3, label: 'Punto 3' },
    { id: 'pc_4', kind: 'flag', x: 2100, order: 4, label: 'Meta' },
    { id: 'b1', kind: 'bomb', x: 900, timer: 2 },
    { id: 'b2', kind: 'bomb', x: 1420, timer: 3 },
    { id: 'b3', kind: 'bomb', x: 1960, timer: 4 },
  ],
  objectives: [{ kind: 'visit_flags' }],
  twists: [{ trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Prueba de eliminación a 20 segundos por turno y bombas en cada esquina. Ni en las Fallas se pasan tanto con la pólvora.' }] }],
  stars: [{ kind: 'win_by_round', round: 6 }, { kind: 'bomb_kos', count: 1 }],
  reward: 'none',
  intro: [
    'Cuatro puntos en orden, tres bombas y dos finalistas con sobredosis de cafeína de camerino.',
    'Reviéntales las bombas en los morros y no te quedes parado al lado.',
  ],
  hint: 'La primera bomba peta en ronda 2 junto al punto 1: tócalo en ronda 1 o espera a que estalle. Vuela una bomba con un rival pegado para la estrella.',
  outro: '¡A semifinales! Los finalistas salen del plató en camilla y sin indemnización.',
};

export const LEVEL_20_3A: StoryLevelDef = {
  id: '20-3A',
  chapter: 20,
  code: '20-3A',
  title: 'Resistencia VIP',
  tagline: 'Siete rondas a quince segundos mientras desmontan el plató sin avisar.',
  branch: 'hard',
  biome: 'cinnabar_volcano',
  timeOfDay: 'night',
  seed: 2030303,
  turnTime: 45,
  turnTimeCap: 15,
  terrain: {
    islands: [{ points: [[160, 700], [320, 680], [500, 640], [680, 590], [860, 550], [1040, 530], [1200, 520], [1360, 530], [1540, 550], [1720, 590], [1900, 640], [2080, 680], [2240, 700]] }],
  },
  playerSpawns: [1040, 1120, 1200, 980, 1280, 1340],
  enemies: {
    name: 'Cuadrilla de Desmontaje',
    color: '#881337',
    controller: 'ai_lv4',
    ammo: FINALISTS,
    members: [
      { skinId: 'scizoworm', name: 'Scizo el Martillo', x: 300 },
      { skinId: 'onixworm', name: 'Onix la Grúa', x: 2100 },
      { skinId: 'metaworm', name: 'Técnico Meta', x: 400, dormant: 'w2' },
      { skinId: 'gardeworm', name: 'Regidora Garde', x: 2000, dormant: 'w2' },
      { skinId: 'rayquaworm', name: 'Capataz Ozono', x: 2150, dormant: 'w3' },
    ],
  },
  objectives: [{ kind: 'survive', rounds: 7 }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'erode', perRound: 100 }, { kind: 'say', text: 'Los de mantenimiento quieren cerrar el plató pa irse al after: te tiran los bordes, quince segundos por turno y siete rondas.' }] },
    { trigger: { round: 3 }, actions: [{ kind: 'wake', group: 'w2' }] },
    { trigger: { round: 5 }, actions: [{ kind: 'wake', group: 'w3' }, { kind: 'say', text: 'Ha bajado hasta Rayquaworm con la radial. Dos rondas más y aguantamos.' }] },
  ],
  stars: [{ kind: 'no_losses' }, { kind: 'min_hp', hp: 25 }],
  reward: { item: 'choice_scarf', label: 'Pañuelo Elección para tu equipo' },
  intro: [
    'La prueba más bestia del programa: desmontan el decorado contigo encima y a 15 segundos por turno.',
    'Clávate en la cima del centro y no te dejes barrer durante siete rondas.',
  ],
  hint: 'Quédate arriba en el centro porque los bordes se desploman cada ronda. Ten decidida el arma antes de que arranque tu reloj.',
  outro: '¡Siete rondas aguantadas como un campeón! Pañuelo Elección pa la gran final.',
};

export const LEVEL_20_3B: StoryLevelDef = {
  id: '20-3B',
  chapter: 20,
  code: '20-3B',
  title: 'Camerino VIP',
  tagline: 'Tres timbres de salida en orden y barra libre de «azúcar glas» de Ruta 5.',
  branch: 'easy',
  biome: 'cinnabar_volcano',
  timeOfDay: 'night',
  seed: 2030404,
  turnTime: 60,
  untimed: true,
  initialWind: 0,
  terrain: {
    islands: [{ points: [[180, 640], [340, 620], [520, 630], [700, 610], [880, 590], [1060, 600], [1240, 620], [1420, 600], [1600, 580], [1780, 590], [1960, 610], [2140, 630]] }],
    platforms: [{ x: 1240, y: 480, w: 150, h: 20 }],
    rocks: [{ x: 1600, y: 560, r: 44 }],
  },
  playerSpawns: [320, 400, 480, 240, 560, 600],
  playerAmmo: { seed_bomb: 3, hydro_pump: 2, shadow_ball: 1 },
  defeatOnNoAmmo: true,
  props: [
    { id: 'c1', kind: 'bell', x: 1240, fromY: 420, order: 1 },
    { id: 'c2', kind: 'bell', x: 880, order: 2 },
    { id: 'c3', kind: 'bell', x: 1780, order: 3 },
  ],
  objectives: [{ kind: 'ring_bells' }],
  twists: [{ trigger: { round: 1 }, actions: [{ kind: 'say', text: 'El famoso camerino VIP de la tele: espejos con polvillo sospechoso de Ruta 5 y tres timbres de aviso. Tócalos en orden pa curarte.' }] }],
  stars: [{ kind: 'no_wrong_bell' }, { kind: 'max_shots', shots: 3 }],
  reward: 'heal_team',
  intro: [
    'Último respiro en el camerino VIP antes de la final: ni preguntes qué hay en esa bandeja de plata.',
    'Tienes seis disparos para tocar los tres timbres en orden y salir nuevo.',
  ],
  hint: 'El timbre 1 está en la repisa: tíralo en arco desde abajo. El 3 se esconde detrás de una roca dura: dale ángulo alto.',
  outro: 'Retoque de maquillaje, dos ibuprofenos y al plató. Tu equipo está a reventar de vida.',
};

export const LEVEL_20_4: StoryLevelDef = {
  id: '20-4',
  chapter: 20,
  code: '20-4',
  title: 'Semifinal',
  tagline: 'Tres contra tres bajo un foco nervioso y guionazo en la ronda 6.',
  biome: 'cinnabar_volcano',
  timeOfDay: 'night',
  seed: 2040505,
  turnTime: 45,
  squadLimit: 3,
  terrain: {
    islands: [{ points: [[180, 620], [340, 590], [520, 600], [700, 640], [880, 620], [1060, 590], [1240, 600], [1420, 630], [1600, 610], [1780, 580], [1960, 590], [2140, 620]] }],
    platforms: [{ x: 1240, y: 460, w: 200, h: 24 }],
  },
  playerSpawns: [400, 500, 600],
  enemies: {
    name: 'Semifinalistas VIP',
    color: '#BE123C',
    controller: 'ai_lv4',
    ammo: FINALISTS,
    members: [
      { skinId: 'gardeworm', name: 'Garde la Diva', x: 1800 },
      { skinId: 'scizoworm', name: 'Scizo el Chulo', x: 1960 },
      { skinId: 'zapworm', name: 'Zap el Eléctrico', x: 2100 },
    ],
  },
  props: [{ id: 'foco', kind: 'zone', x: 1060 }],
  objectives: [{ kind: 'hold_zone', rounds: 3 }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Semifinal tres contra tres bajo el foco móvil. El que chupe cámara tres rondas pasa a enfrentarse a La Presentadora.' }] },
    { trigger: { round: 3 }, actions: [{ kind: 'move_prop', id: 'foco', x: 1240, fromY: 400 }, { kind: 'banner', text: '¡EL FOCO SUBE!', color: SHOW }] },
    { trigger: { round: 5 }, actions: [{ kind: 'move_prop', id: 'foco', x: 1600 }, { kind: 'banner', text: '¡EL FOCO CAMBIA DE LADO!', color: DANGER }] },
    { trigger: { round: 6 }, actions: [{ kind: 'set_hp_all', hp: 60 }, { kind: 'say', text: '¡Otro guionazo cutre! Todos a 60 PV porque a realización le pica el mando.' }] },
  ],
  stars: [{ kind: 'no_losses' }, { kind: 'win_by_round', round: 7 }],
  reward: 'none',
  intro: [
    'La semifinal: solo caben tres de los tuyos en el plano y el foco se va de paseo cada dos rondas.',
    'Empieza en el centro y luego sube a la plataforma: anticípate o te quitan la silla.',
  ],
  hint: 'Puntúa las dos primeras rondas en el centro y cuela un gusano en la plataforma con Látigo Cepa antes de la ronda 3.',
  outro: '¡A LA GRAN FINAL! La Presentadora acaba de salir del camerino VIP con una sonrisa que da pánico.',
};

export const LEVEL_20_5: StoryLevelDef = {
  id: '20-5',
  chapter: 20,
  code: '20-5',
  title: 'La Presentadora',
  tagline: 'Sylveworm psicópata de gala, guionazos en directo y cierre definitivo del programa.',
  biome: 'cinnabar_volcano',
  timeOfDay: 'night',
  seed: 2050606,
  turnTime: 45,
  terrain: {
    islands: [{ points: [[180, 640], [340, 610], [520, 620], [700, 650], [880, 620], [1060, 590], [1240, 610], [1420, 640], [1600, 610], [1780, 580], [1960, 590], [2140, 620]] }],
    platforms: [{ x: 880, y: 450, w: 160, h: 22, rock: true }, { x: 1600, y: 450, w: 160, h: 22, rock: true }],
  },
  playerSpawns: [300, 390, 480, 220, 560, 620],
  enemies: {
    name: 'La Presentadora',
    color: '#4C0519',
    controller: 'ai_lv5',
    ammo: { flamethrower: Infinity, iron_tail: Infinity, shadow_ball: 3, thunder: 2, teleport: 2, hyper_beam: 1, heal_pulse: 1 },
    members: [
      { skinId: 'sylveworm', name: 'La Presentadora', x: 1800, hpMul: 3, boss: true },
      { skinId: 'eeveeworm', name: 'Azafata Eevee', x: 1600, hpMul: 0.7 },
      { skinId: 'togeworm', name: 'Azafata Toge', x: 2000, hpMul: 0.7 },
      { skinId: 'alakaworm', name: 'Doble del Jurado', x: 1240, hpMul: 0.5, dormant: 'estrellas' },
      { skinId: 'zapworm', name: 'Doble Campeona', x: 1960, hpMul: 0.5, dormant: 'estrellas' },
      { skinId: 'lucaworm', name: 'Doble Duelista', x: 2100, hpMul: 0.5, dormant: 'estrellas' },
    ],
  },
  props: [{ id: 'cam_1', kind: 'turret', x: 1060, hidden: true }, { id: 'cam_2', kind: 'turret', x: 2140, hidden: true }],
  boss: {
    name: 'La Presentadora',
    phase2At: 0.66,
    phase3At: 0.33,
    shieldLabel: 'Intocable hasta que el aplausómetro llegue a 200',
    hypeGate: 200,
    sproutHeal: 0,
  },
  objectives: [{ kind: 'defeat_boss' }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Sylveworm, La Presentadora: lacitos rosas, sonrisa falsa de gala y psicópata de manual. Hasta 200 de aplausos es intocable: empieza por sus azafatas.' }] },
    {
      trigger: { bossPhase: 2 },
      actions: [
        { kind: 'wake', group: 'estrellas' },
        { kind: 'activate_props', ids: ['cam_1', 'cam_2'] },
        { kind: 'turn_time', seconds: 20 },
        { kind: 'glitch', every: 2 },
        { kind: 'banner', text: '¡GALA DE ESTRELLAS!', color: SHOW },
        { kind: 'say', text: '¡Se ha vuelto loca por el share! Saca dobles baratos, enciende cámaras, recorta el turno a 20 s y cambia de plano cada dos rondas.' },
      ],
    },
    {
      trigger: { bossPhase: 3 },
      actions: [
        { kind: 'set_hp_all', hp: 50 },
        { kind: 'erode', perRound: 110 },
        { kind: 'roulette', count: 3 },
        { kind: 'banner', text: '¡FINAL DE INFARTO: TODOS A 50 PV!', color: DANGER },
        { kind: 'say', text: '¡ESPECIAL DE MADRUGADA! Todos a 50 PV, se hunde el plató y gira la tragaperras. ¡Apágale la tele de un hostión!' },
      ],
    },
  ],
  stars: [{ kind: 'no_losses' }, { kind: 'hype', amount: 500 }],
  reward: 'recruit_boss',
  intro: [
    'La Presentadora: reina de la telebasura, dueña del guion y capaz de vender a su madre por un punto de audiencia.',
    'Róbale al público (200 de aplausómetro) y cancélale el chiringuito en directo.',
  ],
  hint: 'Llega a 200 de aplausómetro con sus azafatas (Normal: Lucha súper eficaz). En fase 3 quedáis todos a 50 PV: el primero que acierta gana, y las repisas de roca aguantan.',
  outro: '¡PROGRAMA CANCELADO EN DIRECTO! La Presentadora apaga los focos, se ríe como una loca y se apunta a las cañas. ¡Fin de temporada, cabrones… ahora SÍ que nos vamos a Benidorm!',
};

export const CHAPTER_20_LEVELS: readonly StoryLevelDef[] = [LEVEL_20_1, LEVEL_20_2, LEVEL_20_3A, LEVEL_20_3B, LEVEL_20_4, LEVEL_20_5];
