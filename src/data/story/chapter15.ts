import type { StoryLevelDef } from './storyTypes';

/**
 * Capítulo 15 · Taller de la Arquitecta · «Planos». The Architect rebuilds the board in her
 * workshop inside the volcano. Every new rule of chapters 11-14 comes back, and the final fight
 * mixes weightlessness, glitches, turrets, erosion, gas and the roulette.
 * See docs/modo-historia.md §19.
 */

const DANGER = '#F43F5E';
const SKY = '#A5B4FC';

const WORKSHOP = { flamethrower: Infinity, seed_bomb: Infinity, iron_tail: Infinity, hydro_pump: 3, thunder: 2, shadow_ball: 2, rolling_voltorb: 1 } as const;

export const LEVEL_15_1: StoryLevelDef = {
  id: '15-1',
  chapter: 15,
  code: '15-1',
  title: 'Los planos',
  tagline: 'Tres planos del tablero en un taller sin peso, vigilado por torretas.',
  biome: 'cinnabar_volcano',
  timeOfDay: 'night',
  seed: 1510101,
  turnTime: 45,
  gravity: 0.55,
  terrain: {
    islands: [
      {
        points: [
          [180, 660], [340, 640], [520, 650], [700, 620], [880, 580], [1060, 560], [1240, 580],
          [1420, 620], [1600, 600], [1780, 560], [1960, 540], [2140, 560],
        ],
      },
    ],
    platforms: [{ x: 1060, y: 400, w: 160, h: 24, rock: true }, { x: 1780, y: 380, w: 160, h: 24, rock: true }],
  },
  playerSpawns: [300, 380, 460, 220, 540, 600],
  enemies: {
    name: 'Delineantes',
    color: '#B91C1C',
    controller: 'ai_lv3',
    ammo: WORKSHOP,
    members: [
      { skinId: 'metaworm', name: 'Delineante', x: 1600 },
      { skinId: 'blaziworm', name: 'Delineante', x: 2100 },
    ],
  },
  props: [
    { id: 'plano_1', kind: 'flag', x: 880, label: 'Plano: salas' },
    { id: 'plano_2', kind: 'flag', x: 1060, fromY: 340, label: 'Plano: reglas' },
    { id: 'plano_3', kind: 'flag', x: 1780, fromY: 320, label: 'Plano: dueño' },
    { id: 't1', kind: 'turret', x: 1420 },
    { id: 't2', kind: 'turret', x: 1960 },
  ],
  objectives: [{ kind: 'visit_flags' }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'El taller de la Arquitecta. Sus planos explican cómo rehacer el tablero. Si los leemos, sabremos cómo impedirlo. Y aquí casi no se pesa.' }] },
    { trigger: { flagsReached: 3 }, actions: [{ kind: 'say', text: 'Plano del dueño: «Quien termine el tablero será su dueño.» Ella quiere terminarlo. Nosotros, romperlo para siempre.' }] },
  ],
  stars: [{ kind: 'win_by_round', round: 5 }, { kind: 'no_losses' }],
  reward: 'none',
  intro: ['Bienvenido al taller. Huele a azufre y a ambición.', 'Tres planos. Dos en lo alto. Aquí pesas poco: aprovéchalo.'],
  hint: 'Con poca gravedad, un salto desde la ladera llega a las repisas de roca. Rompe una torreta antes de subir para que no te marque en lo alto.',
  outro: 'Planos leídos. Ahora sabemos qué piezas necesita. Vamos a romperlas.',
};

export const LEVEL_15_2: StoryLevelDef = {
  id: '15-2',
  chapter: 15,
  code: '15-2',
  title: 'Piezas del tablero',
  tagline: 'Revienta las piezas que la Arquitecta está montando. Tu arsenal, en ruleta.',
  biome: 'cinnabar_volcano',
  timeOfDay: 'night',
  seed: 1520202,
  turnTime: 45,
  terrain: {
    islands: [
      {
        points: [
          [180, 620], [340, 590], [520, 600], [700, 640], [880, 660], [1060, 640], [1240, 610],
          [1420, 630], [1600, 660], [1780, 630], [1960, 600], [2140, 620],
        ],
      },
    ],
  },
  playerSpawns: [300, 380, 460, 220, 540, 600],
  enemies: {
    name: 'Montadores',
    color: '#991B1B',
    controller: 'ai_lv3',
    ammo: WORKSHOP,
    members: [
      { skinId: 'metaworm', name: 'Montador', x: 1600 },
      { skinId: 'scizoworm', name: 'Montador', x: 1820 },
      { skinId: 'blaziworm', name: 'Montador', x: 2060 },
    ],
  },
  props: [
    { id: 'pieza_1', kind: 'bellows', x: 1060, hp: 40 },
    { id: 'pieza_2', kind: 'bellows', x: 1420, hp: 40 },
    { id: 'pieza_3', kind: 'bellows', x: 1960, hp: 40 },
  ],
  objectives: [{ kind: 'destroy_kind', prop: 'bellows', label: 'Revienta las piezas del tablero' }],
  twists: [
    {
      trigger: { round: 1 },
      actions: [
        { kind: 'roulette', count: 3 },
        { kind: 'say', text: 'Esas máquinas montan el tablero. Revienta las tres. Tu arsenal sale de una ruleta: lo que toque, se usa.' },
      ],
    },
    {
      trigger: { round: 5 },
      onlyIfAlive: 'bellows',
      actions: [
        { kind: 'damage_all', amount: 25, text: 'Montaje' },
        { kind: 'banner', text: '¡LAS PIEZAS ENCAJAN AL FINAL DE LA RONDA!', color: DANGER },
        { kind: 'say', text: 'Si quedan piezas al final de esta ronda, el tablero da una sacudida. Para todos.' },
      ],
    },
  ],
  stars: [{ kind: 'props_before_round', prop: 'bellows', round: 4 }, { kind: 'no_losses' }],
  reward: 'none',
  intro: ['Tres máquinas montan el tablero nuevo.', 'Rompe las tres. Con lo que te toque en la ruleta.'],
  hint: 'Las piezas aguantan unos 40 de daño. Las armas de mucho radio de la ruleta (Voltorb, Súper Pokéball) pueden dañar dos a la vez si los montadores están cerca.',
  outro: 'Piezas rotas. La Arquitecta tendrá que empezar de cero. Odio empezar de cero. Ella también.',
};

export const LEVEL_15_3A: StoryLevelDef = {
  id: '15-3A',
  chapter: 15,
  code: '15-3A',
  title: 'Prueba de carga',
  tagline: 'Aguanta siete rondas con gravedad aplastante, grietas y oleadas.',
  branch: 'hard',
  biome: 'cinnabar_volcano',
  timeOfDay: 'night',
  seed: 1530303,
  turnTime: 45,
  gravity: 1.5,
  terrain: {
    islands: [
      {
        points: [
          [180, 700], [340, 680], [520, 640], [700, 590], [880, 550], [1060, 530], [1200, 520],
          [1340, 530], [1520, 550], [1700, 590], [1880, 640], [2060, 680], [2220, 700],
        ],
      },
    ],
  },
  playerSpawns: [1060, 1140, 1220, 1000, 1300, 1360],
  enemies: {
    name: 'Probadores',
    color: '#7F1D1D',
    controller: 'ai_lv4',
    ammo: WORKSHOP,
    members: [
      { skinId: 'snorworm', name: 'Probador', x: 300 },
      { skinId: 'onixworm', name: 'Probador', x: 2100 },
      { skinId: 'metaworm', name: 'Probador', x: 400, dormant: 'w2' },
      { skinId: 'scizoworm', name: 'Probador', x: 2000, dormant: 'w2' },
      { skinId: 'rayquaworm', name: 'Probador jefe', x: 2150, dormant: 'w3' },
    ],
  },
  objectives: [{ kind: 'survive', rounds: 7 }],
  twists: [
    {
      trigger: { round: 1 },
      actions: [
        { kind: 'eruptions', count: 2, radius: 55, damage: 24, style: 'lava', nearPlayer: true },
        { kind: 'say', text: 'Prueba de carga: gravedad aplastante, grietas bajo tus pies y probadores. Siete rondas.' },
      ],
    },
    { trigger: { round: 3 }, actions: [{ kind: 'wake', group: 'w2' }] },
    { trigger: { round: 6 }, actions: [{ kind: 'wake', group: 'w3' }, { kind: 'say', text: 'Su probador jefe. Aguanta, que esto se acaba.' }] },
  ],
  stars: [{ kind: 'no_losses' }, { kind: 'eruption_kos', count: 1 }],
  reward: { item: 'choice_scarf', label: 'Pañuelo Elección para tu equipo' },
  intro: ['La Arquitecta prueba sus suelos contigo encima.', 'Pesas mucho: los saltos son cortos y los empujones, también.'],
  hint: 'Con gravedad alta casi nadie sale volando: es una pelea de desgaste. Apártate de las grietas al final de cada turno y deja que caigan sobre los probadores.',
  outro: 'Has superado la prueba de carga. La Arquitecta toma nota. Mala señal.',
};

export const LEVEL_15_3B: StoryLevelDef = {
  id: '15-3B',
  chapter: 15,
  code: '15-3B',
  title: 'Revisión',
  tagline: 'Campanas de control repartidas entre portales y sin peso. Tócalas en orden.',
  branch: 'easy',
  biome: 'cinnabar_volcano',
  timeOfDay: 'night',
  seed: 1530404,
  turnTime: 60,
  untimed: true,
  initialWind: 0,
  gravity: 0.5,
  terrain: {
    islands: [
      { points: [[180, 640], [320, 620], [480, 630], [620, 660]], shore: 70 },
      { points: [[900, 600], [1020, 570], [1140, 580], [1260, 610]], shore: 70 },
      { points: [[1560, 560], [1680, 520], [1820, 520], [1940, 560]], shore: 70 },
    ],
  },
  playerSpawns: [320, 400, 480, 240, 540, 580],
  playerAmmo: { seed_bomb: 3, hydro_pump: 2, shadow_ball: 1 },
  defeatOnNoAmmo: true,
  props: [
    { id: 'p1', kind: 'portal', x: 560, pair: 'p2' },
    { id: 'p2', kind: 'portal', x: 1200, pair: 'p1' },
    { id: 'c1', kind: 'bell', x: 1760, order: 1 },
    { id: 'c2', kind: 'bell', x: 1020, order: 2 },
    { id: 'c3', kind: 'bell', x: 400, order: 3 },
  ],
  objectives: [{ kind: 'ring_bells' }],
  twists: [{ trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Campanas de revisión del taller. Tócalas en orden. La primera está en la isla del fondo; la última, a tus espaldas.' }] }],
  stars: [{ kind: 'no_wrong_bell' }, { kind: 'max_shots', shots: 4 }],
  reward: 'heal_team',
  intro: ['Una revisión técnica. Tres campanas, seis disparos.', 'El orden importa. La gravedad, poco.'],
  hint: 'Cruza el portal para acercarte a la 1 del fondo. Desde la isla del medio, la 2 está a tiro y la 3 queda atrás, en tu isla de salida.',
  outro: 'Revisión superada. Tu equipo descansa antes del final. Lo va a necesitar.',
};

export const LEVEL_15_4: StoryLevelDef = {
  id: '15-4',
  chapter: 15,
  code: '15-4',
  title: 'El tablero se recompone',
  tagline: 'Controla el núcleo cuatro rondas mientras el tablero intenta rehacerse.',
  biome: 'cinnabar_volcano',
  timeOfDay: 'night',
  seed: 1540505,
  turnTime: 45,
  terrain: {
    islands: [
      {
        points: [
          [180, 720], [340, 690], [520, 640], [700, 590], [880, 550], [1060, 520], [1200, 510],
          [1340, 520], [1520, 550], [1700, 590], [1880, 640], [2060, 690], [2220, 720],
        ],
      },
    ],
  },
  playerSpawns: [300, 380, 460, 220, 540, 600],
  enemies: {
    name: 'Guardianes del núcleo',
    color: '#7F1D1D',
    controller: 'ai_lv4',
    ammo: WORKSHOP,
    members: [
      { skinId: 'metaworm', name: 'Guardián del núcleo', x: 1800 },
      { skinId: 'rayquaworm', name: 'Guardián del núcleo', x: 1960 },
      { skinId: 'snorworm', name: 'Guardián del núcleo', x: 2100 },
    ],
  },
  props: [
    { id: 'nucleo', kind: 'zone', x: 1200 },
    { id: 't1', kind: 'turret', x: 900 },
    { id: 't2', kind: 'turret', x: 1500 },
  ],
  objectives: [{ kind: 'hold_zone', rounds: 4 }],
  twists: [
    {
      trigger: { round: 1 },
      actions: [
        { kind: 'gas_rise', perRound: 36, maxLevel: 560, damage: 10 },
        { kind: 'glitch', every: 3 },
        { kind: 'say', text: 'El núcleo del tablero nuevo. Si lo controlamos cuatro rondas, no podrá terminarlo. Gas desde abajo, torretas y glitch cada tres rondas.' },
      ],
    },
  ],
  stars: [{ kind: 'no_gas_damage' }, { kind: 'win_by_round', round: 8 }],
  reward: 'none',
  intro: ['El núcleo del tablero. El corazón de su obra.', 'Cuatro rondas dentro. Y el glitch puede sacarte en cualquier momento.'],
  hint: 'El glitch te baraja cada tres rondas: ten gusanos repartidos cerca del núcleo para volver rápido. Rompe una torreta para respirar.',
  outro: 'El núcleo es nuestro. El tablero no se recompondrá. La Arquitecta baja en persona.',
};

export const LEVEL_15_5: StoryLevelDef = {
  id: '15-5',
  chapter: 15,
  code: '15-5',
  title: 'La Arquitecta',
  tagline: 'Andamiaje que solo oxidan el Agua y el Eléctrico. Después, todas sus reglas a la vez.',
  biome: 'cinnabar_volcano',
  timeOfDay: 'night',
  seed: 1550606,
  turnTime: 45,
  terrain: {
    islands: [
      {
        points: [
          [180, 640], [340, 610], [520, 620], [700, 650], [880, 620], [1060, 580], [1240, 600],
          [1420, 640], [1600, 610], [1780, 570], [1960, 580], [2140, 620],
        ],
      },
    ],
    platforms: [
      { x: 880, y: 450, w: 160, h: 22, rock: true },
      { x: 1420, y: 450, w: 160, h: 22, rock: true },
      { x: 1960, y: 420, w: 160, h: 22, rock: true },
    ],
  },
  playerSpawns: [300, 390, 480, 220, 560, 620],
  enemies: {
    name: 'La Arquitecta',
    color: '#450A0A',
    controller: 'ai_lv5',
    ammo: { flamethrower: Infinity, iron_tail: Infinity, thunder: 2, shadow_ball: 3, rolling_voltorb: 2, hyper_beam: 1, teleport: 2 },
    members: [
      { skinId: 'metaworm', name: 'La Arquitecta', x: 1780, hpMul: 3, boss: true },
      { skinId: 'rayquaworm', name: 'Capataz', x: 2080, hpMul: 0.6 },
      { skinId: 'flygaworm', name: 'Copia del Equilibrista', x: 1240, hpMul: 0.5, dormant: 'copias' },
      { skinId: 'mimiworm', name: 'Copia del Error', x: 1600, hpMul: 0.5, dormant: 'copias' },
      { skinId: 'cerulworm', name: 'Copia de la Grieta', x: 2000, hpMul: 0.5, dormant: 'copias' },
    ],
  },
  props: [
    { id: 't1', kind: 'turret', x: 1240 },
    { id: 't2', kind: 'turret', x: 2140 },
  ],
  crates: [
    { x: 700, kind: 'ammo', weaponId: 'hydro_pump' },
    { x: 1420, kind: 'ammo', weaponId: 'thunder' },
  ],
  boss: {
    name: 'La Arquitecta',
    phase2At: 0.66,
    phase3At: 0.33,
    shieldLabel: 'Andamiaje metálico: solo el Agua y el Eléctrico lo oxidan',
    armor: { hp: 120, types: ['water', 'electric'] },
    sproutHeal: 0,
  },
  objectives: [{ kind: 'defeat_boss' }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'La Arquitecta. Su andamiaje solo lo oxidan el Agua y el Eléctrico. Hay cajas de Hidrobomba y Trueno en el taller. Y dos torretas.' }] },
    { trigger: { armorBroken: true }, actions: [{ kind: 'banner', text: '¡ANDAMIAJE OXIDADO!', color: '#7DD3FC' }, { kind: 'say', text: 'Sin andamios. Ahora es solo una gusana con planos y mucho genio.' }] },
    {
      trigger: { bossPhase: 2 },
      actions: [
        { kind: 'gravity', scale: 0.4 },
        { kind: 'boss_hop', spots: [880, 1960, 1420, 1240] },
        { kind: 'glitch', every: 2 },
        { kind: 'wake', group: 'copias' },
        { kind: 'banner', text: '¡REDISEÑO!', color: SKY },
        { kind: 'say', text: '«No pierdo: rediseño», dice. Quita el peso, salta de repisa en repisa, baraja el taller y saca copias de nuestros amigos.' },
      ],
    },
    {
      trigger: { bossPhase: 3 },
      actions: [
        { kind: 'gravity', scale: 1 },
        { kind: 'erode', perRound: 110 },
        { kind: 'gas_rise', perRound: 34, maxLevel: 470, damage: 10 },
        { kind: 'roulette', count: 3 },
        { kind: 'banner', text: '¡DEMOLICIÓN!', color: DANGER },
        { kind: 'say', text: '¡Demolición! Los bordes caen, sube el gas y tu arsenal es una ruleta. Es su último plano. Rómpelo.' },
      ],
    },
  ],
  stars: [{ kind: 'no_losses' }, { kind: 'win_by_round', round: 14 }],
  reward: 'recruit_boss',
  intro: ['La Arquitecta. Construyó el tablero, las salas y cada trampa que has sufrido.', 'Si cae, nadie podrá volver a montarlo. Nunca.'],
  hint: 'Fase 1: Agua y Eléctrico contra el andamiaje (coge las cajas). Fase 2: sin peso y con glitch, dispara a su próxima repisa marcada. Fase 3: aguanta en las repisas de roca y gasta bien la ruleta.',
  outro: 'La Arquitecta rompe sus planos y se une a nosotros. Sin dueño y sin arquitecta, el tablero ya no volverá. Ha sido un viaje precioso, gusano. Ahora… ¿vacaciones?',
};

export const CHAPTER_15_LEVELS: readonly StoryLevelDef[] = [LEVEL_15_1, LEVEL_15_2, LEVEL_15_3A, LEVEL_15_3B, LEVEL_15_4, LEVEL_15_5];
