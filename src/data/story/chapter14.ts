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
  title: 'Sin ITE',
  tagline: 'El mapa se cae a cachos por los lados cada ronda. Ellos empiezan en el precipicio.',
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
    name: 'Demoliciones en B',
    color: '#6B21A8',
    controller: 'ai_lv3',
    ammo: HOLLOW,
    members: [
      { skinId: 'cerulworm', name: 'Cerul el Edgy', x: 260 },
      { skinId: 'mimiworm', name: 'Mimi el Trapo', x: 2140 },
      { skinId: 'alakaworm', name: 'Alaka el Listo', x: 2000 },
    ],
  },
  objectives: [{ kind: 'eliminate' }],
  twists: [
    {
      trigger: { round: 1 },
      actions: [
        { kind: 'erode', perRound: 90 },
        { kind: 'say', text: 'Este bloque no pasa la ITE desde 1998: cada ronda se cae un cacho de cada extremo. Ellos salen en los bordes y nosotros en medio. Qué gozada.' },
      ],
    },
  ],
  stars: [{ kind: 'drown_enemies', count: 2 }, { kind: 'no_losses' }],
  reward: 'none',
  intro: [
    'Cemento barato de constructora chanchullera: los extremos del mapa se desploman cada ronda.',
    'Quédate en el centro tomando el fresco y deja que la gravedad haga el despido improcedente.',
  ],
  hint: 'Los bordes caen al acabar cada ronda. Empuja a los rivales hacia fuera y ni se te ocurra irte a los extremos a hacer el héroe.',
  outro: 'El edificio se los ha tragado solos. Ahorrar munición es muy de español.',
};

export const LEVEL_14_2: StoryLevelDef = {
  id: '14-2',
  chapter: 14,
  code: '14-2',
  title: 'Torre a la deriva',
  tagline: 'A oscuras y perdiendo fachada. Sube al ático del centro antes del derrumbe.',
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
    name: 'Porteros del Ático',
    color: '#581C87',
    controller: 'ai_lv3',
    ammo: HOLLOW,
    members: [
      { skinId: 'cerulworm', name: 'Cerul el Portero', x: 1200, fromY: 300 },
      { skinId: 'mimiworm', name: 'Mimi el Vigía', x: 1900 },
      { skinId: 'alakaworm', name: 'Alaka el Mirón', x: 2100 },
    ],
  },
  props: [{ id: 'cima', kind: 'flag', x: 1200, fromY: 300, label: 'Ático' }],
  objectives: [{ kind: 'reach_flag', count: 2 }],
  twists: [
    {
      trigger: { round: 1 },
      actions: [
        { kind: 'erode', perRound: 100 },
        { kind: 'say', text: 'Sin luz en la escalera y cayéndose las paredes. Subid al ático del centro dos gusanos al menos antes de quedarnos sin edificio.' },
      ],
    },
  ],
  stars: [{ kind: 'all_reach' }, { kind: 'win_by_round', round: 7 }],
  reward: 'none',
  intro: [
    'Un sexto sin ascensor, a oscuras y con los bordes deshaciéndose como galleta en colacao.',
    'Planta a dos gusanos en el ático antes de que no quede ni el portal.',
  ],
  hint: 'Usa las repisas laterales de escalón. El portero del ático te ve primero: en cuanto suelte el primer destello, devuélvele el saludo.',
  outro: 'Arriba del todo viendo caer los escombros. Ni un alquiler de 1.800 pavos tiene estas vistas.',
};

export const LEVEL_14_3A: StoryLevelDef = {
  id: '14-3A',
  chapter: 14,
  code: '14-3A',
  title: 'Colapso',
  tagline: 'Aguanta seis rondas mientras el suelo encoge, sube el tufo y llueven oleadas.',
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
    name: 'Escombros Cabreaos',
    color: '#4C1D95',
    controller: 'ai_lv3',
    ammo: HOLLOW,
    members: [
      { skinId: 'mimiworm', name: 'Escombro Mimi', x: 300 },
      { skinId: 'cerulworm', name: 'Escombro Edgy', x: 2100 },
      { skinId: 'alakaworm', name: 'Escombro IQ', x: 400, dormant: 'w2' },
      { skinId: 'gardeworm', name: 'Garde la Fina', x: 2000, dormant: 'w2' },
      { skinId: 'metaworm', name: 'Hormigón Meta', x: 2150, dormant: 'w3' },
    ],
  },
  objectives: [{ kind: 'survive', rounds: 6 }],
  twists: [
    {
      trigger: { round: 1 },
      actions: [
        { kind: 'erode', perRound: 120 },
        { kind: 'gas_rise', perRound: 30, maxLevel: 560, damage: 8 },
        { kind: 'say', text: 'Colapso total: encoge el mapa, sube un gas que huele peor que mi sobaco y entran por los dos lados. Aguanta seis rondas, crack.' },
      ],
    },
    { trigger: { round: 3 }, actions: [{ kind: 'wake', group: 'w2' }] },
    { trigger: { round: 5 }, actions: [{ kind: 'wake', group: 'w3' }, { kind: 'say', text: 'Una ronda más y salimos por patas antes de que esto parezca un solar.' }] },
  ],
  stars: [{ kind: 'no_losses' }, { kind: 'no_gas_damage' }],
  reward: { item: 'heavy_boots', label: 'Botas Pesadas para tu equipo' },
  intro: [
    'El fragmento se hunde en directo y vosotros sois los últimos en el tejado.',
    'Aguanta seis rondas en pie y nos piramos con el botín.',
  ],
  hint: 'Clávate en la cresta central: el gas sube por abajo y los bordes vuelan. Manda a los que suban de vuelta al tufo de un empujón.',
  outro: 'Se cae todo alrededor y ni te despeinas. Toma unas Botas Pesadas pa que no te mueva ni una grúa.',
};

export const LEVEL_14_3B: StoryLevelDef = {
  id: '14-3B',
  chapter: 14,
  code: '14-3B',
  title: 'Último refugio',
  tagline: 'Prende tres velas a oscuras antes del derribo. Hay manantial pa curarse.',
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
    { trigger: { round: 1 }, actions: [{ kind: 'erode', perRound: 60 }, { kind: 'say', text: 'Han cortado la luz por impago y se caen los tabiques. Prende las tres velas con el Lanzallamas y nos echamos un respiro.' }] },
  ],
  stars: [{ kind: 'win_by_round', round: 3 }, { kind: 'max_shots', shots: 3 }],
  reward: 'heal_team',
  intro: [
    'Tres velas del chino, cuatro llamaradas y un manantial pa lamerse las heridas.',
    'Enciende el chiringuito antes de que el derrumbe se coma las paredes.',
  ],
  hint: 'Cada vela prende con un tiro de Fuego cerca. La del medio está en una repisa: tírala en arco desde abajo sin complicarte.',
  outro: 'Velas encendidas, ambiente romántico y equipo curado a tope. Ahora a repartir estopa.',
};

export const LEVEL_14_4: StoryLevelDef = {
  id: '14-4',
  chapter: 14,
  code: '14-4',
  title: 'Zulo menguante',
  tagline: 'El mapa encoge hacia el centro como un piso de alquiler en Madrid. Quédate el círculo.',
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
    name: 'Okupas del Centro',
    color: '#5B21B6',
    controller: 'ai_lv3',
    ammo: HOLLOW,
    members: [
      { skinId: 'cerulworm', name: 'Okupa Edgy', x: 1900 },
      { skinId: 'mimiworm', name: 'Okupa Trapo', x: 2050 },
      { skinId: 'gardeworm', name: 'Garde la Pija', x: 2180 },
    ],
  },
  props: [{ id: 'centro', kind: 'zone', x: 1200 }],
  objectives: [{ kind: 'hold_zone', rounds: 3 }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'erode', perRound: 110 }, { kind: 'say', text: 'La isla encoge cada ronda hasta quedar de 18 metros cuadrados: un estudio con encanto en el centro. Y toca quedárselo.' }] },
  ],
  stars: [{ kind: 'drown_enemies', count: 1 }, { kind: 'win_by_round', round: 7 }],
  reward: 'none',
  intro: [
    'Los bordes se esfuman y en tres rondas vamos a estar todos apretados en el círculo central.',
    'Llega tú primero y manda a los okupas por la ventana.',
  ],
  hint: 'Coge el centro cuanto antes: los bordes caen y tendrán que venir hacia ti sí o sí. Recíbelos con empujones hacia el precipicio.',
  outro: 'El último metro cuadrado es tuyo. La Grieta se ha pillado un berrinche adolescente monumental.',
};

export const LEVEL_14_5: StoryLevelDef = {
  id: '14-5',
  chapter: 14,
  code: '14-5',
  title: 'La Grieta',
  tagline: 'Cerulworm en modo adolescente edgy: raja bordes, apaga la luz y te baraja.',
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
      { skinId: 'mimiworm', name: 'Fisura Mimi', x: 1500, fromY: 400, hpMul: 0.6 },
      { skinId: 'alakaworm', name: 'Fisura Alaka', x: 1900, hpMul: 0.6 },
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
    { trigger: { round: 1 }, actions: [{ kind: 'erode', perRound: 80 }, { kind: 'say', text: 'Cerulworm, La Grieta: grita «¡NO ES UNA FASE, MAMÁ!» mientras parte el mapa como Hacienda parte una nómina. Bola Sombra a saco.' }] },
    {
      trigger: { bossPhase: 2 },
      actions: [
        { kind: 'darkness', radius: 230 },
        { kind: 'boss_swap' },
        { kind: 'banner', text: '¡OSCURIDAD E INTERCAMBIOS!', color: DANGER },
        { kind: 'say', text: 'Baja los plomos y se cambia de sitio con los tuyos cada ronda. Mira bien a quién le sueltas el pepinazo, no hagas un Cartman.' },
      ],
    },
    {
      trigger: { bossPhase: 3 },
      actions: [
        { kind: 'glitch', every: 2 },
        { kind: 'gas_rise', perRound: 34, maxLevel: 480, damage: 10 },
        { kind: 'erode', perRound: 130 },
        { kind: 'banner', text: '¡EL FRAGMENTO SE ROMPE!', color: DANGER },
        { kind: 'say', text: 'Gas, glitch y el suelo cayendo a plomo. ¡Trepad a las repisas de roca y cerradle el drama ya!' },
      ],
    },
  ],
  stars: [{ kind: 'no_losses' }, { kind: 'win_by_round', round: 12 }],
  reward: 'recruit_boss',
  intro: [
    'La Grieta trocea fragmentos para la Arquitecta porque dice que nadie entiende su dolor interior.',
    'Dale un par de Bolas Sombra antes de que nos deje flotando en la nada.',
  ],
  hint: 'La Bola Sombra es súper eficaz contra ella. Aléjate de los bordes y en fase 3 súbete a las repisas de roca para esquivar gas y derrumbes.',
  outro: 'La Grieta deja el drama, se pasa al bando bueno y solo queda la jefa final: La Arquitecta en su estudio ilegal del volcán.',
};

export const CHAPTER_14_LEVELS: readonly StoryLevelDef[] = [LEVEL_14_1, LEVEL_14_2, LEVEL_14_3A, LEVEL_14_3B, LEVEL_14_4, LEVEL_14_5];
