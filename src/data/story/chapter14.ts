import type { StoryLevelDef } from './storyTypes';

/**
 * Capítulo 14 · Fragmento que se Deshace · «Desmoronamiento». A fragment falling apart. The room's
 * rule: its edges crumble inward every round (a trench is blasted on each side), so the map
 * shrinks; darkness and gas join in. See docs/modo-historia.md §18.
 */

const DANGER = '#F43F5E';

const HOLLOW = { shadow_ball: 4, flamethrower: Infinity, seed_bomb: Infinity, iron_tail: Infinity, teleport: 1, thunder: 1 } as const;

export const LEVEL_14_1: StoryLevelDef = {
  id: '14-1',
  chapter: 14,
  code: '14-1',
  title: 'Bordes',
  tagline: 'El mapa se deshace por los dos lados cada ronda. Ellos empiezan en los bordes.',
  biome: 'lavender_tower',
  timeOfDay: 'night',
  seed: 1410101,
  turnTime: 45,
  terrain: {
    islands: [
      {
        points: [
          [160, 620], [320, 600], [500, 610], [680, 640], [860, 620], [1040, 590], [1200, 580],
          [1360, 590], [1540, 620], [1720, 640], [1900, 610], [2080, 600], [2240, 620],
        ],
      },
    ],
  },
  playerSpawns: [900, 980, 1060, 840, 1120, 1180],
  enemies: {
    name: 'Desmoronadores',
    color: '#6B21A8',
    controller: 'ai_lv3',
    ammo: HOLLOW,
    members: [
      { skinId: 'cerulworm', name: 'Desmoronador', x: 260 },
      { skinId: 'mimiworm', name: 'Desmoronador', x: 2140 },
      { skinId: 'alakaworm', name: 'Desmoronador', x: 2000 },
    ],
  },
  objectives: [{ kind: 'eliminate' }],
  twists: [
    {
      trigger: { round: 1 },
      actions: [
        { kind: 'erode', perRound: 90 },
        { kind: 'say', text: 'Este fragmento se está deshaciendo. Cada ronda se pierde un trozo de cada borde. Ellos están en los bordes. Nosotros, en el centro. Qué suerte.' },
      ],
    },
  ],
  stars: [{ kind: 'drown_enemies', count: 2 }, { kind: 'no_losses' }],
  reward: 'none',
  intro: ['El suelo se desmorona por los extremos.', 'Aguanta en el centro y deja que el fragmento trabaje por ti.'],
  hint: 'Los bordes caen al final de cada ronda. Empuja a los enemigos hacia fuera y no persigas a nadie hasta los extremos.',
  outro: 'Has dejado que el mapa hiciera el trabajo sucio. Me gusta tu estilo.',
};

export const LEVEL_14_2: StoryLevelDef = {
  id: '14-2',
  chapter: 14,
  code: '14-2',
  title: 'Torre a la deriva',
  tagline: 'A oscuras y con los bordes cayendo. Sube a lo más alto de la torre central.',
  biome: 'lavender_tower',
  timeOfDay: 'night',
  seed: 1420202,
  turnTime: 45,
  darkness: 260,
  terrain: {
    islands: [
      {
        points: [
          [160, 680], [320, 660], [500, 670], [680, 700], [860, 660], [980, 560], [1080, 440],
          [1160, 380], [1240, 380], [1320, 440], [1420, 560], [1540, 660], [1720, 700], [1900, 670], [2080, 660], [2240, 680],
        ],
      },
    ],
    platforms: [{ x: 1000, y: 480, w: 90, h: 16 }, { x: 1400, y: 480, w: 90, h: 16 }],
  },
  playerSpawns: [300, 380, 460, 220, 540, 600],
  enemies: {
    name: 'Vigías',
    color: '#581C87',
    controller: 'ai_lv3',
    ammo: HOLLOW,
    members: [
      { skinId: 'cerulworm', name: 'Vigía', x: 1200, fromY: 300 },
      { skinId: 'mimiworm', name: 'Vigía', x: 1900 },
      { skinId: 'alakaworm', name: 'Vigía', x: 2100 },
    ],
  },
  props: [{ id: 'cima', kind: 'flag', x: 1200, fromY: 300, label: 'Cima' }],
  objectives: [{ kind: 'reach_flag', count: 2 }],
  twists: [
    {
      trigger: { round: 1 },
      actions: [
        { kind: 'erode', perRound: 100 },
        { kind: 'say', text: 'La torre del centro aguanta más que los bordes. Subid allí arriba. Dos, por lo menos.' },
      ],
    },
  ],
  stars: [{ kind: 'all_reach' }, { kind: 'win_by_round', round: 7 }],
  reward: 'none',
  intro: ['Una torre en el centro de un fragmento que se cae.', 'Sube a la cima con dos gusanos antes de que no quede nada.'],
  hint: 'Las repisas laterales son el escalón para subir. El vigía de la cima te ve antes que tú a él: dispárale al primer destello.',
  outro: 'En lo alto de la torre, mirando cómo se cae todo. Poético. Y peligroso.',
};

export const LEVEL_14_3A: StoryLevelDef = {
  id: '14-3A',
  chapter: 14,
  code: '14-3A',
  title: 'Colapso',
  tagline: 'Aguanta seis rondas mientras el mapa se encoge, sube el gas y llegan oleadas.',
  branch: 'hard',
  biome: 'lavender_tower',
  timeOfDay: 'night',
  seed: 1430303,
  turnTime: 45,
  terrain: {
    islands: [
      {
        points: [
          [160, 700], [320, 680], [500, 640], [680, 590], [860, 550], [1040, 520], [1200, 510],
          [1360, 520], [1540, 550], [1720, 590], [1900, 640], [2080, 680], [2240, 700],
        ],
      },
    ],
  },
  playerSpawns: [1040, 1120, 1200, 980, 1280, 1340],
  enemies: {
    name: 'Escombros vivientes',
    color: '#4C1D95',
    controller: 'ai_lv3',
    ammo: HOLLOW,
    members: [
      { skinId: 'mimiworm', name: 'Escombro', x: 300 },
      { skinId: 'cerulworm', name: 'Escombro', x: 2100 },
      { skinId: 'alakaworm', name: 'Escombro', x: 400, dormant: 'w2' },
      { skinId: 'gardeworm', name: 'Escombro', x: 2000, dormant: 'w2' },
      { skinId: 'metaworm', name: 'Escombro', x: 2150, dormant: 'w3' },
    ],
  },
  objectives: [{ kind: 'survive', rounds: 6 }],
  twists: [
    {
      trigger: { round: 1 },
      actions: [
        { kind: 'erode', perRound: 120 },
        { kind: 'gas_rise', perRound: 30, maxLevel: 560, damage: 8 },
        { kind: 'say', text: 'Colapso total. El mapa encoge, el gas sube y vienen por los dos lados. Seis rondas.' },
      ],
    },
    { trigger: { round: 3 }, actions: [{ kind: 'wake', group: 'w2' }] },
    { trigger: { round: 5 }, actions: [{ kind: 'wake', group: 'w3' }, { kind: 'say', text: 'Ya casi. El fragmento tampoco aguanta mucho más.' }] },
  ],
  stars: [{ kind: 'no_losses' }, { kind: 'no_gas_damage' }],
  reward: { item: 'heavy_boots', label: 'Botas Pesadas para tu equipo' },
  intro: ['El fragmento colapsa. Tú, en la cima del centro.', 'Seis rondas de pie. Lo demás no importa.'],
  hint: 'Quédate en lo alto del centro: el gas sube desde abajo y los bordes caen. Usa a los enemigos que suben como escudo contra el gas: empújalos abajo.',
  outro: 'El fragmento colapsa a tu alrededor y sigues de pie. Toma unas Botas Pesadas: que no te mueva nadie.',
};

export const LEVEL_14_3B: StoryLevelDef = {
  id: '14-3B',
  chapter: 14,
  code: '14-3B',
  title: 'Último refugio',
  tagline: 'Enciende las velas de un refugio oscuro antes de que se desmorone. Hay un manantial.',
  branch: 'easy',
  biome: 'lavender_tower',
  timeOfDay: 'night',
  seed: 1430404,
  turnTime: 60,
  untimed: true,
  initialWind: 0,
  roundLimit: 6,
  darkness: 240,
  terrain: {
    islands: [
      {
        points: [
          [180, 640], [340, 620], [520, 630], [700, 610], [880, 590], [1060, 600], [1240, 620],
          [1420, 600], [1600, 580], [1780, 590], [1960, 610], [2140, 630],
        ],
      },
    ],
    platforms: [{ x: 1240, y: 480, w: 150, h: 20 }],
  },
  playerSpawns: [320, 400, 480, 240, 560, 600],
  playerAmmo: { flamethrower: 4, vine_whip: 2 },
  props: [
    { id: 'v1', kind: 'candle', x: 880 },
    { id: 'v2', kind: 'candle', x: 1240, fromY: 420 },
    { id: 'v3', kind: 'candle', x: 1780 },
    { id: 'fuente', kind: 'spring', x: 1600 },
  ],
  objectives: [{ kind: 'light_candles' }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'erode', perRound: 60 }, { kind: 'say', text: 'Un refugio oscuro que se desmorona despacio. Enciende las tres velas con el Lanzallamas y descansaremos.' }] },
  ],
  stars: [{ kind: 'win_by_round', round: 3 }, { kind: 'max_shots', shots: 3 }],
  reward: 'heal_team',
  intro: ['Tres velas, cuatro llamaradas y un manantial.', 'Ilumina el refugio antes de que los bordes lleguen hasta aquí.'],
  hint: 'Cada vela necesita un disparo de Fuego cerca. La del centro está en una repisa: dispárale desde abajo en arco.',
  outro: 'Refugio iluminado. Tu equipo descansa junto al manantial. Los bordes pueden esperar.',
};

export const LEVEL_14_4: StoryLevelDef = {
  id: '14-4',
  chapter: 14,
  code: '14-4',
  title: 'Isla menguante',
  tagline: 'Controla el centro mientras el mapa se reduce a su alrededor.',
  biome: 'lavender_tower',
  timeOfDay: 'night',
  seed: 1440505,
  turnTime: 45,
  terrain: {
    islands: [
      {
        points: [
          [160, 640], [320, 620], [500, 630], [680, 610], [860, 590], [1040, 580], [1200, 575],
          [1360, 580], [1540, 590], [1720, 610], [1900, 630], [2080, 620], [2240, 640],
        ],
      },
    ],
  },
  playerSpawns: [300, 380, 460, 220, 540, 600],
  enemies: {
    name: 'Ocupas',
    color: '#5B21B6',
    controller: 'ai_lv3',
    ammo: HOLLOW,
    members: [
      { skinId: 'cerulworm', name: 'Ocupa', x: 1900 },
      { skinId: 'mimiworm', name: 'Ocupa', x: 2050 },
      { skinId: 'gardeworm', name: 'Ocupa', x: 2180 },
    ],
  },
  props: [{ id: 'centro', kind: 'zone', x: 1200 }],
  objectives: [{ kind: 'hold_zone', rounds: 3 }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'erode', perRound: 110 }, { kind: 'say', text: 'La isla mengua cada ronda. Pronto solo quedará el centro. Y el centro es la zona.' }] },
  ],
  stars: [{ kind: 'drown_enemies', count: 1 }, { kind: 'win_by_round', round: 7 }],
  reward: 'none',
  intro: ['El mapa encoge hacia el círculo del centro.', 'Al final, todos estaremos en el círculo. Que sean los tuyos.'],
  hint: 'Llega pronto al centro: cada ronda los extremos se hunden y los ocupas tienen que acercarse por fuerza. Recíbelos con empujones hacia los bordes.',
  outro: 'La isla quedó en nada… y la nada es tuya. La Grieta se ha enfadado.',
};

export const LEVEL_14_5: StoryLevelDef = {
  id: '14-5',
  chapter: 14,
  code: '14-5',
  title: 'La Grieta',
  tagline: 'Deshace el fragmento a su paso, apaga la luz y te baraja a ti.',
  biome: 'lavender_tower',
  timeOfDay: 'night',
  seed: 1450606,
  turnTime: 45,
  terrain: {
    islands: [
      {
        points: [
          [160, 640], [320, 610], [500, 620], [680, 650], [860, 620], [1040, 590], [1200, 580],
          [1360, 590], [1540, 620], [1720, 650], [1900, 620], [2080, 610], [2240, 640],
        ],
      },
    ],
    platforms: [{ x: 900, y: 460, w: 150, h: 20, rock: true }, { x: 1500, y: 460, w: 150, h: 20, rock: true }],
  },
  playerSpawns: [600, 680, 760, 540, 820, 880],
  enemies: {
    name: 'La Grieta',
    color: '#3B0764',
    controller: 'ai_lv4',
    ammo: { shadow_ball: 6, flamethrower: Infinity, iron_tail: Infinity, teleport: 2, thunder: 2 },
    members: [
      { skinId: 'cerulworm', name: 'La Grieta', x: 1700, hpMul: 2.6, boss: true },
      { skinId: 'mimiworm', name: 'Fisura', x: 1500, fromY: 400, hpMul: 0.6 },
      { skinId: 'alakaworm', name: 'Fisura', x: 1900, hpMul: 0.6 },
    ],
  },
  boss: {
    name: 'La Grieta',
    phase2At: 0.6,
    phase3At: 0.3,
    shieldLabel: 'Deshace el fragmento: los bordes caen cada ronda',
    sproutHeal: 0,
  },
  objectives: [{ kind: 'defeat_boss' }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'erode', perRound: 80 }, { kind: 'say', text: 'La Grieta deshace el fragmento a su paso. Es Fantasma: la Bola Sombra le duele de verdad.' }] },
    {
      trigger: { bossPhase: 2 },
      actions: [
        { kind: 'darkness', radius: 230 },
        { kind: 'boss_swap' },
        { kind: 'banner', text: '¡OSCURIDAD E INTERCAMBIOS!', color: DANGER },
        { kind: 'say', text: 'Apaga la luz y cambia de sitio con los tuyos cada ronda. Ojo con dónde apuntas.' },
      ],
    },
    {
      trigger: { bossPhase: 3 },
      actions: [
        { kind: 'glitch', every: 2 },
        { kind: 'gas_rise', perRound: 34, maxLevel: 480, damage: 10 },
        { kind: 'erode', perRound: 130 },
        { kind: 'banner', text: '¡EL FRAGMENTO SE ROMPE!', color: DANGER },
        { kind: 'say', text: 'Gas, glitch y bordes cayendo deprisa. ¡A las repisas de roca y a por ella!' },
      ],
    },
  ],
  stars: [{ kind: 'no_losses' }, { kind: 'win_by_round', round: 12 }],
  reward: 'recruit_boss',
  intro: ['La Grieta es la que rompe los fragmentos para que la Arquitecta los recoja.', 'Acaba con ella antes de que no quede suelo.'],
  hint: 'Bola Sombra para la jefa: es súper eficaz. Mantente lejos de los bordes. En la fase 3, las repisas de roca aguantan el gas y la erosión.',
  outro: 'La Grieta se cierra… y se une a nosotros. Solo queda una. La Arquitecta nos espera en su taller.',
};

export const CHAPTER_14_LEVELS: readonly StoryLevelDef[] = [LEVEL_14_1, LEVEL_14_2, LEVEL_14_3A, LEVEL_14_3B, LEVEL_14_4, LEVEL_14_5];
