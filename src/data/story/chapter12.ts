import type { StoryLevelDef } from './storyTypes';

/**
 * Capítulo 12 · Fragmento Glitch · «Error de lectura». A broken fragment: every few rounds every
 * worm is shuffled to a random spot, and the roulette swaps your arsenal each round.
 * See docs/modo-historia.md §16.
 */

const GLITCH = '#22D3EE';
const DANGER = '#F43F5E';

const BUGS = { flamethrower: Infinity, seed_bomb: Infinity, iron_tail: Infinity, shadow_ball: 2, thunder: 2, teleport: 1 } as const;

export const LEVEL_12_1: StoryLevelDef = {
  id: '12-1',
  chapter: 12,
  code: '12-1',
  title: 'Barajados',
  tagline: 'Cada dos rondas el lagazo del servidor os reparte al azar. A ellos también.',
  biome: 'cerulean_caverns',
  timeOfDay: 'night',
  seed: 1210101,
  turnTime: 45,
  terrain: {
    islands: [
      {
        points: [
          [180, 640], [340, 610], [520, 620], [700, 660], [880, 630], [1060, 590], [1240, 610],
          [1420, 650], [1600, 620], [1780, 590], [1960, 600], [2140, 640],
        ],
      },
    ],
  },
  playerSpawns: [300, 390, 480, 220, 560, 620],
  enemies: {
    name: 'Bugs en Producción',
    color: '#0891B2',
    controller: 'ai_lv3',
    ammo: BUGS,
    members: [
      { skinId: 'mimiworm', name: 'Mimi el Bug', x: 1700 },
      { skinId: 'alakaworm', name: 'Alaka 404', x: 1900 },
      { skinId: 'zapworm', name: 'Error 500', x: 2080 },
    ],
  },
  objectives: [{ kind: 'eliminate' }],
  twists: [
    {
      trigger: { round: 1 },
      actions: [
        { kind: 'glitch', every: 2 },
        { kind: 'say', text: 'Este fragmento va peor que el Wi-Fi de Renfe: cada dos rondas nos teletransporta a todos al tuntún. Mira dónde has caído antes de apretar.' },
      ],
    },
  ],
  stars: [{ kind: 'no_losses' }, { kind: 'win_by_round', round: 9 }],
  reward: 'none',
  intro: [
    'La Arquitecta subió este trozo a producción un viernes a las siete de la tarde sin probar nada.',
    'El aviso te chiva cuándo toca el próximo glitch. No hagas planes a largo plazo.',
  ],
  hint: 'Justo antes del glitch ni te escondas: pega fuerte y ya está. Después del barajado, busca al pringao que te haya caído más cerca.',
  outro: 'Bugs aplastados a zapatillazo limpio. El fragmento sigue yendo a pedales, pero al menos ya no pica.',
};

export const LEVEL_12_2: StoryLevelDef = {
  id: '12-2',
  chapter: 12,
  code: '12-2',
  title: 'Tragaperras',
  tagline: 'Cada ronda tu arsenal son tres armas al azar y la Cola Férrea. Como un bar de barrio.',
  biome: 'cerulean_caverns',
  timeOfDay: 'night',
  seed: 1220202,
  turnTime: 45,
  terrain: {
    islands: [
      { points: [[180, 620], [320, 590], [480, 600], [640, 640], [760, 720]], shore: 80 },
      { points: [[900, 780], [1040, 740], [1200, 730], [1360, 740], [1500, 780]], shore: 70 },
      { points: [[1640, 720], [1760, 620], [1920, 590], [2080, 600], [2200, 630]], shore: 80 },
    ],
  },
  playerSpawns: [300, 380, 460, 220, 540, 600],
  enemies: {
    name: 'Crupieres de Chiringuito',
    color: '#155E75',
    controller: 'ai_lv3',
    ammo: BUGS,
    members: [
      { skinId: 'metaworm', name: 'Crupier Meta', x: 1200 },
      { skinId: 'mimiworm', name: 'Crupier Trapo', x: 1920 },
      { skinId: 'blaziworm', name: 'Pollo Ludópata', x: 2080 },
    ],
  },
  objectives: [{ kind: 'eliminate' }],
  twists: [
    {
      trigger: { round: 1 },
      actions: [
        { kind: 'roulette', count: 3 },
        { kind: 'say', text: 'La Arquitecta te ha enchufado una tragaperras en la mochila: cada ronda tres armas al azar y la Cola Férrea. Búscate la vida.' },
      ],
    },
  ],
  stars: [{ kind: 'combo', }, { kind: 'no_losses' }],
  reward: 'none',
  intro: [
    'Bienvenidos al salón de apuestas ilegal de la Arquitecta: aquí ni los premios están homologados.',
    'Olvídate de tu arma favorita y sácale jugo a la morralla que te escupa la ruleta.',
  ],
  hint: 'Revisa las tres armas del aviso al empezar turno. Cuando salga algo gordo (Voltorb o Súper Pokéball), barre el islote central.',
  outro: 'Le has vaciado el cajetín a la tragaperras. A llorar a la llorería, crupieres.',
};

export const LEVEL_12_3A: StoryLevelDef = {
  id: '12-3A',
  chapter: 12,
  code: '12-3A',
  title: 'Pantallazo azul',
  tagline: 'A oscuras y con glitch cada ronda. Ni Windows 95 se colgaba tan a gusto.',
  branch: 'hard',
  biome: 'cerulean_caverns',
  timeOfDay: 'night',
  seed: 1230303,
  turnTime: 45,
  darkness: 230,
  terrain: {
    islands: [
      {
        points: [
          [180, 650], [340, 620], [520, 630], [700, 660], [880, 640], [1060, 600], [1240, 620],
          [1420, 650], [1600, 630], [1780, 600], [1960, 610], [2140, 650],
        ],
      },
    ],
  },
  playerSpawns: [300, 390, 480, 220, 560, 620],
  enemies: {
    name: 'Pantallazos Azules',
    color: '#1D4ED8',
    controller: 'ai_lv3',
    ammo: BUGS,
    members: [
      { skinId: 'mimiworm', name: 'Error Crítico', x: 1600 },
      { skinId: 'cerulworm', name: 'Pantalla Azul', x: 1820 },
      { skinId: 'alakaworm', name: 'Kernel Panic', x: 2040 },
    ],
  },
  objectives: [{ kind: 'eliminate' }],
  twists: [
    {
      trigger: { round: 1 },
      actions: [
        { kind: 'glitch', every: 1 },
        { kind: 'say', text: 'Pantallazo azul en toda la cara: apagón total y glitch en cada ronda. Si ves algo moverse en lo oscuro, dispara y pregunta luego.' },
      ],
    },
  ],
  stars: [{ kind: 'no_losses' }, { kind: 'win_by_round', round: 10 }],
  reward: { item: 'focus_sash', label: 'Banda Focus para tu equipo' },
  intro: [
    'La pesadilla de cualquier informático de guardia: sin luz y con el servidor reseteando posiciones cada turno.',
    'Aquí solo te salva tu ojo y un poco de fe en Arceus.',
  ],
  hint: 'Después de cada glitch fíjate en los destellos enemigos al disparar. Las armas de radio grande te perdonan tirar a ojímetro.',
  outro: 'Reiniciado a base de hostias. Toma una Banda Focus: aguanta un error fatal, justo como este bodrio de código.',
};

export const LEVEL_12_3B: StoryLevelDef = {
  id: '12-3B',
  chapter: 12,
  code: '12-3B',
  title: 'Depuración',
  tagline: 'Cuatro bugs con la jeta de la Arquitecta. Portales chapuceros y cinco disparos.',
  branch: 'easy',
  biome: 'cerulean_caverns',
  timeOfDay: 'night',
  seed: 1230404,
  turnTime: 60,
  untimed: true,
  initialWind: 0,
  terrain: {
    islands: [
      { points: [[180, 640], [320, 620], [480, 630], [640, 660]], shore: 70 },
      { points: [[900, 620], [1020, 590], [1140, 600], [1260, 640]], shore: 70 },
      { points: [[1520, 600], [1640, 560], [1780, 560], [1900, 600]], shore: 70 },
    ],
  },
  playerSpawns: [320, 400, 480, 240, 560, 600],
  playerAmmo: { seed_bomb: 2, hydro_pump: 1, shadow_ball: 1, thunder: 1 },
  defeatOnNoAmmo: true,
  props: [
    { id: 'p1', kind: 'portal', x: 580, pair: 'p2' },
    { id: 'p2', kind: 'portal', x: 1540, pair: 'p1' },
    { id: 'bug_1', kind: 'effigy', x: 1020 },
    { id: 'bug_2', kind: 'effigy', x: 1080 },
    { id: 'bug_3', kind: 'effigy', x: 1700 },
    { id: 'bug_4', kind: 'effigy', x: 1860 },
  ],
  objectives: [{ kind: 'destroy_effigies' }],
  twists: [{ trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Toca hacer de informático sin cobrar guardias: revienta cuatro bugs con el careto de la Arquitecta. El portal te lleva al fondo.' }] }],
  stars: [{ kind: 'max_shots', shots: 4 }, { kind: 'multi_break' }],
  reward: 'heal_team',
  intro: [
    'Sin enemigos, solo cuatro fallos del sistema y cinco disparos contados.',
    'Dos bugs están más pegados que el metro en hora punta: aprovéchalo.',
  ],
  hint: 'Manda una Bomba Germen entre los dos bugs del islote central para cargártelos a la vez, y cruza el portal pa rematar los otros dos.',
  outro: 'Código parcheado con celo y equipo curado a tope. El fragmento sigue petando, pero eso ya lo llamaremos «feature».',
};

export const LEVEL_12_4: StoryLevelDef = {
  id: '12-4',
  chapter: 12,
  code: '12-4',
  title: 'Partida guardada',
  tagline: 'Aguanta seis rondas con glitch, ruleta y oleadas. No apagues la consola.',
  biome: 'cerulean_caverns',
  timeOfDay: 'night',
  seed: 1240505,
  turnTime: 45,
  terrain: {
    islands: [
      {
        points: [
          [180, 660], [340, 640], [520, 600], [700, 560], [880, 530], [1060, 520], [1240, 530],
          [1420, 560], [1600, 600], [1780, 640], [1960, 660], [2140, 670],
        ],
      },
    ],
  },
  playerSpawns: [880, 960, 1040, 820, 1120, 1180],
  enemies: {
    name: 'Archivo Corrupto',
    color: '#0E7490',
    controller: 'ai_lv3',
    ammo: BUGS,
    members: [
      { skinId: 'mimiworm', name: 'Dato Corrupto', x: 300 },
      { skinId: 'alakaworm', name: 'Spam Psíquico', x: 2100 },
      { skinId: 'zapworm', name: 'Cortocircuito', x: 250, dormant: 'w2' },
      { skinId: 'cerulworm', name: 'Virus Edgy', x: 2050, dormant: 'w2' },
      { skinId: 'metaworm', name: 'Troyano Meta', x: 2150, dormant: 'w3' },
    ],
  },
  objectives: [{ kind: 'survive', rounds: 6 }],
  twists: [
    {
      trigger: { round: 1 },
      actions: [
        { kind: 'glitch', every: 3 },
        { kind: 'roulette', count: 3 },
        { kind: 'say', text: 'Aguanta seis rondas y el fragmento guarda partida sin corromper la tarjeta de memoria. Glitch cada tres rondas y tragaperras en todas.' },
      ],
    },
    { trigger: { round: 3 }, actions: [{ kind: 'wake', group: 'w2' }] },
    { trigger: { round: 5 }, actions: [{ kind: 'wake', group: 'w3' }, { kind: 'say', text: 'Una ronda más. «Guardando… no apagues la consola ni toques el cable», como en la Play 2.' }] },
  ],
  stars: [{ kind: 'no_losses' }, { kind: 'min_hp', hp: 30 }],
  reward: 'none',
  intro: [
    'El guardado automático está al 99 % y estos bichos quieren desenchufarnos el router.',
    'No hace falta matarlos a todos: solo no palmar como Kenny durante seis rondas.',
  ],
  hint: 'Tras cada glitch aparta a los tuyos de los enemigos. La Cola Férrea siempre sale en la ruleta: úsala pa mandar al agua al que se pegue.',
  outro: '¡Partida guardada! Ahora vamos a desinstalar a hostias a El Error que está liando todo esto.',
};

export const LEVEL_12_5: StoryLevelDef = {
  id: '12-5',
  chapter: 12,
  code: '12-5',
  title: 'El Error',
  tagline: 'Mimiworm cosido con celo del chino, copias explosivas y pantallazo final.',
  biome: 'cerulean_caverns',
  timeOfDay: 'night',
  seed: 1250606,
  turnTime: 45,
  terrain: {
    islands: [
      {
        points: [
          [180, 640], [340, 610], [520, 620], [700, 650], [880, 620], [1060, 590], [1240, 610],
          [1420, 640], [1600, 620], [1780, 590], [1960, 600], [2140, 630],
        ],
      },
    ],
  },
  playerSpawns: [300, 390, 480, 220, 560, 620],
  enemies: {
    name: 'El Error',
    color: '#164E63',
    controller: 'ai_lv4',
    ammo: { shadow_ball: 6, flamethrower: Infinity, iron_tail: Infinity, teleport: 2, thunder: 2 },
    members: [
      { skinId: 'mimiworm', name: 'El Error', x: 1800, hpMul: 2.6, boss: true },
      { skinId: 'mimiworm', name: 'Copia corrupta', x: 1600, hpMul: 0.3 },
      { skinId: 'mimiworm', name: 'Copia corrupta', x: 2000, hpMul: 0.3 },
      { skinId: 'mimiworm', name: 'Copia corrupta', x: 1240, hpMul: 0.3, dormant: 'copias' },
      { skinId: 'mimiworm', name: 'Copia corrupta', x: 2100, hpMul: 0.3, dormant: 'copias' },
    ],
  },
  boss: {
    name: 'El Error',
    phase2At: 0.6,
    phase3At: 0.3,
    shield: true,
    shieldLabel: 'Excepción no controlada: solo el Fantasma (Bola Sombra) le afecta',
    sproutHeal: 0,
  },
  objectives: [{ kind: 'defeat_boss' }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Mimiworm, El Error: un disfraz cosido con celo y odio a Pikaworm. Al principio solo la Bola Sombra atraviesa su código espagueti.' }] },
    {
      trigger: { bossPhase: 2 },
      actions: [
        { kind: 'glitch', every: 1 },
        { kind: 'wake', group: 'copias' },
        { kind: 'banner', text: '¡ERROR FATAL!', color: GLITCH },
        { kind: 'say', text: '¡Error 404 en toda la cara! Glitch en cada ronda y más trapos explosivos. Esto peta más que la web del SEPE.' },
      ],
    },
    {
      trigger: { bossPhase: 3 },
      actions: [
        { kind: 'roulette', count: 3 },
        { kind: 'darkness', radius: 220 },
        { kind: 'banner', text: '¡PANTALLA NEGRA!', color: DANGER },
        { kind: 'say', text: 'Pantalla en negro y ruleta loca. Como te salga algo gordo no lo desperdicies, que está temblando.' },
      ],
    },
  ],
  stars: [{ kind: 'no_losses' }, { kind: 'win_by_round', round: 12 }],
  reward: 'recruit_boss',
  intro: [
    'El Error es un Mimiworm con el trapo remendao y el ego herido por no ser la mascota oficial.',
    'Al principio solo la Bola Sombra le hace pupa: no las malgastes tirando a las nubes.',
  ],
  hint: 'Guarda las Bolas Sombra para el jefe y barre sus copias de lejos antes de que te estallen en la jeta. En fase 3 exprime lo mejor que suelte la ruleta.',
  outro: 'El Error se parchea solo y se apunta a nuestra banda. Siguiente marrón: el búnker-fortaleza de la Arquitecta.',
};

export const CHAPTER_12_LEVELS: readonly StoryLevelDef[] = [LEVEL_12_1, LEVEL_12_2, LEVEL_12_3A, LEVEL_12_3B, LEVEL_12_4, LEVEL_12_5];
