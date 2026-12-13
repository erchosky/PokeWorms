import type { StoryLevelDef } from './storyTypes';

/**
 * Capítulo 7 · Pradera Marchita · «La huida». The board has a real owner: the Collector. Gloomworm
 * now guides you (still sarcastic, now against his old boss). The room's rule: toxic gas that rises
 * every round and hurts whoever stays under it. See docs/modo-historia.md §11.
 */

const DANGER = '#F43F5E';
const GAS = '#C084FC';

const COLLECTORS = { flamethrower: Infinity, seed_bomb: Infinity, iron_tail: Infinity, sludge_bomb: 3, hydro_pump: 2, thunder: 1 } as const;

export const LEVEL_7_1: StoryLevelDef = {
  id: '7-1',
  chapter: 7,
  code: '7-1',
  title: 'El Notario',
  tagline: 'Escolta al Notario hasta la salida. Él puede declarar contra el Coleccionista.',
  biome: 'kanto_meadow',
  timeOfDay: 'night',
  weather: 'fog',
  seed: 710101,
  turnTime: 45,
  terrain: {
    islands: [
      {
        points: [
          [160, 640], [300, 620], [460, 630], [620, 600], [780, 560], [940, 580], [1100, 620],
          [1260, 600], [1420, 560], [1580, 520], [1740, 500], [1900, 480], [2060, 470], [2200, 500],
        ],
      },
    ],
    platforms: [{ x: 1100, y: 470, w: 160, h: 20 }],
  },
  playerSpawns: [300, 380, 460, 220, 540, 600],
  captives: [{ skinId: 'eeveeworm', name: 'Notario', x: 420, hpMul: 0.6, vip: true, joinsRoster: false }],
  enemies: {
    name: 'Recaudadores',
    color: '#7E22CE',
    controller: 'ai_lv3',
    ammo: COLLECTORS,
    members: [
      { skinId: 'sylveworm', name: 'Recaudador', x: 1100, fromY: 400 },
      { skinId: 'lucaworm', name: 'Recaudador', x: 1600 },
      { skinId: 'snorworm', name: 'Recaudador', x: 1900 },
    ],
  },
  props: [{ id: 'salida', kind: 'flag', x: 2080, label: 'Salida' }],
  objectives: [{ kind: 'escort' }],
  twists: [
    {
      trigger: { round: 1 },
      actions: [
        { kind: 'gas_rise', perRound: 26, maxLevel: 420, damage: 9 },
        { kind: 'say', text: 'Ahora estoy de tu lado, que conste. Ese Notario sabe cosas del Coleccionista. Llévalo a la salida antes de que el gas lo marchite.' },
      ],
    },
    { trigger: { round: 4 }, actions: [{ kind: 'say', text: 'El gas sube. La pradera ya no huele a hierba. Huele a Coleccionista.' }] },
  ],
  stars: [{ kind: 'vip_hp', hp: 40 }, { kind: 'no_gas_damage' }],
  reward: 'none',
  intro: ['Soy yo, Gloomworm. Sí, el mismo. Ahora trabajo para ti. Gratis. No te acostumbres.', 'Protege al Notario y llévalo a la salida. Si cae, no hay juicio.'],
  hint: 'El Notario tiene poca vida: muévelo en su turno sin disparar y usa a los demás para despejar el camino. El gas sube desde abajo: avanza por lo alto.',
  outro: 'El Notario está a salvo. Dice que el Coleccionista tiene una colección de… nosotros. Encantador.',
};

export const LEVEL_7_2: StoryLevelDef = {
  id: '7-2',
  chapter: 7,
  code: '7-2',
  title: 'Niebla tóxica',
  tagline: 'Gas, niebla y cajas que no son lo que parecen.',
  biome: 'kanto_meadow',
  timeOfDay: 'night',
  weather: 'fog',
  seed: 720202,
  turnTime: 45,
  terrain: {
    islands: [
      {
        points: [
          [180, 600], [340, 570], [520, 590], [700, 640], [880, 700], [1060, 720], [1240, 700],
          [1420, 640], [1600, 590], [1780, 560], [1960, 570], [2140, 600],
        ],
      },
    ],
  },
  playerSpawns: [320, 410, 500, 240, 580, 640],
  enemies: {
    name: 'Fumigadores',
    color: '#86198F',
    controller: 'ai_lv3',
    ammo: COLLECTORS,
    members: [
      { skinId: 'gardeworm', name: 'Fumigador', x: 1600 },
      { skinId: 'scizoworm', name: 'Fumigador', x: 1800 },
      { skinId: 'snorworm', name: 'Fumigador', x: 2000 },
    ],
  },
  crates: [
    { x: 980, kind: 'medkit' },
    { x: 1080, kind: 'trap' },
    { x: 1180, kind: 'medkit' },
    { x: 1280, kind: 'trap' },
  ],
  objectives: [{ kind: 'eliminate' }],
  twists: [
    {
      trigger: { round: 2 },
      actions: [
        { kind: 'gas_rise', perRound: 34, maxLevel: 450, damage: 10 },
        { kind: 'say', text: 'El valle se llena de gas. Las cajas del fondo… dos curan, dos son de su colección de bromas.' },
      ],
    },
  ],
  stars: [{ kind: 'no_gas_damage' }, { kind: 'win_by_round', round: 9 }],
  reward: 'none',
  intro: ['El Coleccionista fumiga la pradera para echarnos.', 'El valle se inunda de gas. Pelea desde las laderas.'],
  hint: 'Baja a por los botiquines solo en las rondas 1 y 2, antes de que suba el gas. Los botiquines buenos son los de los extremos del valle.',
  outro: 'Niebla despejada. Mis pulmones lo agradecen. Ah, que no tengo.',
};

export const LEVEL_7_3A: StoryLevelDef = {
  id: '7-3A',
  chapter: 7,
  code: '7-3A',
  title: 'Asedio',
  tagline: 'Aguanta seis rondas contra oleadas de recaudadores.',
  branch: 'hard',
  biome: 'kanto_meadow',
  timeOfDay: 'night',
  seed: 730303,
  turnTime: 45,
  terrain: {
    islands: [
      {
        points: [
          [180, 700], [340, 680], [520, 640], [700, 560], [860, 500], [1000, 480], [1140, 500],
          [1300, 560], [1480, 640], [1660, 680], [1840, 690], [2020, 680], [2200, 700],
        ],
      },
    ],
    rocks: [{ x: 1000, y: 540, r: 40 }],
  },
  playerSpawns: [900, 980, 1060, 840, 1120, 1180],
  enemies: {
    name: 'Asaltantes',
    color: '#6B21A8',
    controller: 'ai_lv3',
    ammo: COLLECTORS,
    members: [
      { skinId: 'lucaworm', name: 'Asaltante', x: 300 },
      { skinId: 'scizoworm', name: 'Asaltante', x: 2000 },
      { skinId: 'snorworm', name: 'Asaltante', x: 2100 },
      { skinId: 'blaziworm', name: 'Segunda oleada', x: 250, dormant: 'w2' },
      { skinId: 'machworm', name: 'Segunda oleada', x: 2150, dormant: 'w2' },
      { skinId: 'sylveworm', name: 'Tercera oleada', x: 400, dormant: 'w3' },
      { skinId: 'gardeworm', name: 'Tercera oleada', x: 1900, dormant: 'w3' },
    ],
  },
  objectives: [{ kind: 'survive', rounds: 6 }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Nos tienen rodeados en la colina. Aguanta seis rondas y nos dejarán en paz. O eso dicen.' }] },
    { trigger: { round: 3 }, actions: [{ kind: 'wake', group: 'w2' }, { kind: 'say', text: 'Segunda oleada por los dos lados.' }] },
    { trigger: { round: 5 }, actions: [{ kind: 'wake', group: 'w3' }, { kind: 'say', text: 'Última oleada. Aguanta, que ya casi está.' }] },
  ],
  stars: [{ kind: 'no_losses' }, { kind: 'min_hp', hp: 30 }],
  reward: { item: 'focus_sash', label: 'Banda Focus para tu equipo' },
  intro: ['Estáis en lo alto de la colina. Vienen por los dos lados.', 'No hace falta vencerlos: basta con seguir vivos seis rondas.'],
  hint: 'Quédate en lo alto, detrás de la roca dura del centro. Empuja a los que suban por las laderas hacia el mar en vez de ir a por todos.',
  outro: 'Seis rondas de asedio. Toma una Banda Focus: aguanta lo que no aguantas tú.',
};

export const LEVEL_7_3B: StoryLevelDef = {
  id: '7-3B',
  chapter: 7,
  code: '7-3B',
  title: 'Invernadero',
  tagline: 'Rompe las efigies del Coleccionista con disparos contados antes de que suba el gas.',
  branch: 'easy',
  biome: 'kanto_meadow',
  timeOfDay: 'night',
  seed: 730404,
  turnTime: 60,
  untimed: true,
  terrain: {
    islands: [
      {
        points: [
          [180, 620], [340, 600], [500, 610], [700, 650], [900, 690], [1100, 700], [1300, 690],
          [1500, 640], [1700, 600], [1900, 590], [2100, 610],
        ],
      },
    ],
    platforms: [{ x: 1300, y: 540, w: 160, h: 20 }, { x: 1800, y: 470, w: 140, h: 20 }],
  },
  playerSpawns: [320, 400, 480, 240, 560, 620],
  playerAmmo: { seed_bomb: 2, hydro_pump: 1, shadow_ball: 1, thunder: 1 },
  defeatOnNoAmmo: true,
  initialWind: 0,
  props: [
    { id: 'ef_1', kind: 'effigy', x: 1000 },
    { id: 'ef_2', kind: 'effigy', x: 1060 },
    { id: 'ef_3', kind: 'effigy', x: 1300, fromY: 480 },
    { id: 'ef_4', kind: 'effigy', x: 1800, fromY: 410 },
  ],
  objectives: [{ kind: 'destroy_effigies' }],
  twists: [
    {
      trigger: { round: 2 },
      actions: [
        { kind: 'gas_rise', perRound: 20, maxLevel: 560, damage: 6 },
        { kind: 'say', text: 'El invernadero se llena de gas. No mucho. Lo justo para que no te relajes.' },
      ],
    },
  ],
  stars: [{ kind: 'max_shots', shots: 4 }, { kind: 'multi_break' }],
  reward: 'heal_team',
  intro: ['El invernadero del Coleccionista. Cuatro efigies suyas, y qué feas.', 'Cinco disparos. Las dos primeras están pegadas, como en mis viejos tiempos.'],
  hint: 'Una Bomba Germen entre las dos primeras efigies las rompe a la vez. El Trueno cae desde arriba: úsalo con la efigie de la repisa alta.',
  outro: 'Efigies rotas. El invernadero cura a tu equipo. Y huele mejor sin esas caras.',
};

export const LEVEL_7_4: StoryLevelDef = {
  id: '7-4',
  chapter: 7,
  code: '7-4',
  title: 'La colina marchita',
  tagline: 'El gas empuja a todos hacia la cima. La cima es la zona que hay que controlar.',
  biome: 'kanto_meadow',
  timeOfDay: 'night',
  seed: 740505,
  turnTime: 45,
  terrain: {
    islands: [
      {
        points: [
          [180, 760], [340, 740], [520, 700], [700, 640], [880, 560], [1060, 480], [1200, 450],
          [1340, 480], [1520, 560], [1700, 640], [1880, 700], [2060, 740], [2200, 760],
        ],
      },
    ],
  },
  playerSpawns: [300, 380, 460, 220, 540, 600],
  enemies: {
    name: 'Escaladores',
    color: '#7E22CE',
    controller: 'ai_lv3',
    ammo: COLLECTORS,
    members: [
      { skinId: 'lucaworm', name: 'Escalador', x: 1800 },
      { skinId: 'scizoworm', name: 'Escalador', x: 1950 },
      { skinId: 'gardeworm', name: 'Escalador', x: 2100 },
    ],
  },
  props: [{ id: 'cima', kind: 'zone', x: 1200 }],
  objectives: [{ kind: 'hold_zone', rounds: 3 }],
  twists: [
    {
      trigger: { round: 1 },
      actions: [
        { kind: 'gas_rise', perRound: 50, maxLevel: 520, damage: 12 },
        { kind: 'say', text: 'El gas sube rápido. Todos acabaremos en la cima. La cuestión es quién se queda.' },
      ],
    },
  ],
  stars: [{ kind: 'no_gas_damage' }, { kind: 'win_by_round', round: 7 }],
  reward: 'none',
  intro: ['Una colina, un gas que sube y un círculo en la cima.', 'Quien controle la cima al final de tres rondas, gana.'],
  hint: 'Sube pronto: en la ronda 4 el gas cubre media ladera. Desde la cima, empuja a los escaladores ladera abajo, hacia el gas.',
  outro: 'Rey de la colina marchita. Un título precioso para una lápida. Es broma. Más o menos.',
};

export const LEVEL_7_5: StoryLevelDef = {
  id: '7-5',
  chapter: 7,
  code: '7-5',
  title: 'La Recaudadora',
  tagline: 'Solo los golpes de Lucha atraviesan su escudo: hay que pegarle de cerca.',
  biome: 'kanto_meadow',
  timeOfDay: 'night',
  weather: 'fog',
  seed: 750606,
  turnTime: 45,
  terrain: {
    islands: [
      {
        points: [
          [180, 640], [340, 610], [520, 620], [700, 650], [880, 630], [1060, 600], [1240, 620],
          [1420, 650], [1600, 630], [1780, 600], [1960, 610], [2140, 640],
        ],
      },
    ],
  },
  playerSpawns: [300, 390, 480, 220, 560, 620],
  enemies: {
    name: 'La Recaudadora',
    color: '#A21CAF',
    controller: 'ai_lv3',
    ammo: { flamethrower: Infinity, seed_bomb: Infinity, iron_tail: Infinity, sludge_bomb: 3, heal_pulse: 2 },
    members: [
      { skinId: 'togeworm', name: 'Recaudadora', x: 1800, hpMul: 2.4, boss: true },
      { skinId: 'snorworm', name: 'Cobrador', x: 1600, hpMul: 0.6 },
      { skinId: 'sylveworm', name: 'Cobrador', x: 2050, hpMul: 0.6 },
    ],
  },
  boss: {
    name: 'La Recaudadora',
    phase2At: 0.6,
    phase3At: 0.3,
    shield: true,
    shieldLabel: 'Escudo fiscal: solo los golpes de Lucha (Cola Férrea) lo atraviesan',
    sproutHeal: 0,
  },
  objectives: [{ kind: 'defeat_boss' }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'La Recaudadora del Coleccionista. Su escudo solo cede a la Lucha. Hay que acercarse y darle con la Cola Férrea.' }] },
    {
      trigger: { bossPhase: 2 },
      actions: [
        { kind: 'gas_rise', perRound: 36, maxLevel: 480, damage: 10 },
        { kind: 'mines_near_player', count: 3 },
        { kind: 'banner', text: '¡IMPUESTO TÓXICO!', color: GAS },
        { kind: 'say', text: 'Sin escudo se pone nerviosa: gas y minas. Cobra en especie.' },
      ],
    },
    {
      trigger: { bossPhase: 3 },
      actions: [
        { kind: 'boss_swap' },
        { kind: 'wild_wind' },
        { kind: 'banner', text: '¡EMBARGO!', color: DANGER },
        { kind: 'say', text: 'Ahora se cambia de sitio con los tuyos. Te está embargando la posición. Literalmente.' },
      ],
    },
  ],
  stars: [{ kind: 'no_losses' }, { kind: 'win_by_round', round: 12 }],
  reward: 'recruit_boss',
  intro: ['La Recaudadora cobra las deudas del Coleccionista. Nosotros somos la deuda.', 'Su escudo no cede a nada… salvo a un buen coletazo de Lucha.'],
  hint: 'En la fase 1 solo la Cola Férrea le hace daño: acércate andando o con el Látigo Cepa y pégale cuerpo a cuerpo. Después, cualquier arma vale.',
  outro: 'La Recaudadora rompe su libreta y se une a nosotros. Me cae bien. Cobra fatal.',
};

export const CHAPTER_7_LEVELS: readonly StoryLevelDef[] = [LEVEL_7_1, LEVEL_7_2, LEVEL_7_3A, LEVEL_7_3B, LEVEL_7_4, LEVEL_7_5];
