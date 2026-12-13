import type { StoryLevelDef } from './storyTypes';

/**
 * Capítulo 6 · Cueva Celeste · «Fin del juego». Gloomworm in person, in his crystal cave: crystal
 * portals, time bombs and the rules of every earlier room. Beating him does not break the board:
 * he was never its owner. See docs/modo-historia.md §10.
 */

const DANGER = '#F43F5E';

const LOYALS = { flamethrower: Infinity, seed_bomb: Infinity, iron_tail: Infinity, hydro_pump: 3, thunder: 2, shadow_ball: 2 } as const;

export const LEVEL_6_1: StoryLevelDef = {
  id: '6-1',
  chapter: 6,
  code: '6-1',
  title: 'Ecos',
  tagline: 'Marea y viento anunciado a la vez. Dos botiquines… y dos cajas trampa iguales.',
  biome: 'cerulean_caverns',
  timeOfDay: 'night',
  seed: 610101,
  turnTime: 45,
  terrain: {
    islands: [
      { points: [[180, 620], [300, 590], [460, 600], [620, 650], [720, 760]], shore: 80 },
      { points: [[860, 900], [960, 880], [1080, 870], [1200, 880], [1320, 900]], shore: 60 },
      { points: [[1460, 760], [1560, 650], [1720, 600], [1880, 590], [2040, 610], [2200, 640]], shore: 80 },
    ],
    platforms: [{ x: 1090, y: 700, w: 160, h: 20, rock: true }],
  },
  playerSpawns: [300, 380, 460, 220, 540, 600],
  enemies: {
    name: 'Leales de Gloomworm',
    color: '#0E7490',
    controller: 'ai_lv3',
    ammo: LOYALS,
    members: [
      { skinId: 'alakaworm', name: 'Leal Alakaworm', x: 1700 },
      { skinId: 'metaworm', name: 'Leal Metaworm', x: 1880 },
      { skinId: 'zapworm', name: 'Leal Zapworm', x: 2060 },
    ],
  },
  crates: [
    { x: 960, kind: 'medkit' },
    { x: 1200, kind: 'trap' },
    { x: 1090, kind: 'trap' },
    { x: 1260, kind: 'medkit' },
  ],
  objectives: [{ kind: 'eliminate' }],
  twists: [
    {
      trigger: { round: 1 },
      actions: [
        { kind: 'tide', amplitude: 60 },
        { kind: 'wind_cycle', values: [60, -80, 40, -60], lieAtRound: 5 },
        { kind: 'say', text: 'Mi cueva. Aquí resuenan todas las reglas que has sufrido. A la vez. Y dos de esas cajas muerden.' },
      ],
    },
    { trigger: { round: 4 }, actions: [{ kind: 'say', text: 'Llevas cinco capítulos fastidiándome. Esta vez juego en casa.' }] },
  ],
  stars: [{ kind: 'drown_enemies', count: 1 }, { kind: 'no_losses' }],
  reward: 'none',
  intro: ['Bienvenido a mi casa. Cristal, eco y marea.', 'Hay cuatro cajas en el banco de arena. Dos curan. Dos explotan. Son idénticas. Suerte.'],
  hint: 'Cruza al banco de arena con marea baja (mira el aviso). Las cajas trampa están junto a la repisa del centro: coge las de los extremos.',
  outro: 'Has vencido a mis leales. Mi trono te espera. Y yo, también.',
};

export const LEVEL_6_2: StoryLevelDef = {
  id: '6-2',
  chapter: 6,
  code: '6-2',
  title: 'Cristales',
  tagline: 'Portales de cristal unen la cueva. Lleva a dos gusanos a la salida alta.',
  biome: 'cerulean_caverns',
  timeOfDay: 'night',
  seed: 620202,
  turnTime: 45,
  terrain: {
    islands: [
      { points: [[180, 640], [320, 620], [480, 630], [640, 680]], shore: 70 },
      { points: [[880, 760], [1000, 720], [1140, 710], [1280, 740]], shore: 70 },
      { points: [[1500, 640], [1620, 520], [1760, 420], [1900, 380], [2060, 400], [2200, 460]], shore: 80 },
    ],
  },
  playerSpawns: [300, 380, 460, 230, 540, 600],
  enemies: {
    name: 'Centinelas de Cristal',
    color: '#0891B2',
    controller: 'ai_lv3',
    ammo: LOYALS,
    members: [
      { skinId: 'gardeworm', name: 'Centinela', x: 1080 },
      { skinId: 'metaworm', name: 'Centinela', x: 1760 },
      { skinId: 'alakaworm', name: 'Centinela', x: 2080 },
    ],
  },
  props: [
    { id: 'portal_a', kind: 'portal', x: 560, pair: 'portal_b' },
    { id: 'portal_b', kind: 'portal', x: 1200, pair: 'portal_a' },
    { id: 'portal_c', kind: 'portal', x: 960, pair: 'portal_d' },
    { id: 'portal_d', kind: 'portal', x: 1920, pair: 'portal_c' },
    { id: 'salida', kind: 'flag', x: 2000, label: 'Salida de cristal' },
  ],
  objectives: [{ kind: 'reach_flag', count: 2 }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Mis portales llevan de un cristal a su gemelo. Mis centinelas también los usan. Que no se te olvide.' }] },
    {
      trigger: { flagsReached: 1 },
      actions: [
        { kind: 'collapse', points: [{ x: 1140, y: 712, r: 50 }], damage: 12 },
        { kind: 'banner', text: '¡EL ISLOTE CENTRAL SE AGRIETA!', color: DANGER },
        { kind: 'say', text: 'Uno ya ha llegado. Rompo el islote del centro al final de la ronda. Date prisa con el segundo.' },
      ],
    },
  ],
  stars: [{ kind: 'all_reach' }, { kind: 'win_by_round', round: 7 }],
  reward: 'none',
  intro: ['Una cueva de cristal. Ningún camino a pie lleva a la salida.', 'Dos portales, dos parejas. Descubre cuál te lleva arriba.'],
  hint: 'El portal de la izquierda te deja en el islote central; desde allí, el otro portal te sube junto a la salida.',
  outro: 'Has encontrado la salida de mis cristales. Lástima que lleve a mi trono.',
};

export const LEVEL_6_3A: StoryLevelDef = {
  id: '6-3A',
  chapter: 6,
  code: '6-3A',
  title: 'Bombas de relojería',
  tagline: 'Bombas con cuenta atrás por toda la galería. Hazlas estallar donde te convenga.',
  branch: 'hard',
  biome: 'cerulean_caverns',
  timeOfDay: 'night',
  seed: 630303,
  turnTime: 45,
  terrain: {
    islands: [
      {
        points: [
          [180, 640], [340, 610], [520, 620], [700, 660], [880, 640], [1060, 600], [1240, 620],
          [1420, 660], [1600, 640], [1780, 600], [1960, 610], [2140, 650],
        ],
      },
    ],
  },
  playerSpawns: [300, 390, 480, 220, 560, 620],
  enemies: {
    name: 'Artificieros',
    color: '#155E75',
    controller: 'ai_lv3',
    ammo: LOYALS,
    members: [
      { skinId: 'zapworm', name: 'Artificiero', x: 1600 },
      { skinId: 'amphaworm', name: 'Artificiero', x: 1820 },
      { skinId: 'blaziworm', name: 'Artificiero', x: 2040 },
    ],
  },
  props: [
    { id: 'bomba_1', kind: 'bomb', x: 640, timer: 3 },
    { id: 'bomba_2', kind: 'bomb', x: 1060, timer: 4 },
    { id: 'bomba_3', kind: 'bomb', x: 1560, timer: 2 },
    { id: 'bomba_4', kind: 'bomb', x: 1900, timer: 5 },
  ],
  objectives: [{ kind: 'eliminate' }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Cuatro bombas con su cuenta atrás. Si las golpeas, estallan al momento. Si no, cuando quieran ellas.' }] },
  ],
  stars: [{ kind: 'bomb_kos', count: 1 }, { kind: 'no_losses' }],
  reward: { item: 'rocky_helmet', label: 'Casco Dentado para tu equipo' },
  intro: ['Mi galería de fuegos artificiales. Cada bomba lleva su número.', 'Úsalas contra los míos… antes de que estallen a tu lado.'],
  hint: 'Las bombas estallan al recibir cualquier golpe: dispara a la que esté junto a un artificiero. La de la izquierda cae cerca de ti en la ronda 3.',
  outro: 'Has sobrevivido a mis fuegos artificiales. Toma un Casco Dentado. Pincha, como tú.',
};

export const LEVEL_6_3B: StoryLevelDef = {
  id: '6-3B',
  chapter: 6,
  code: '6-3B',
  title: 'Lago subterráneo',
  tagline: 'Islotes en un lago, portales y cajas. Una de ellas es trampa.',
  branch: 'easy',
  biome: 'cerulean_caverns',
  timeOfDay: 'night',
  seed: 630404,
  turnTime: 60,
  untimed: true,
  terrain: {
    islands: [
      { points: [[180, 620], [320, 600], [480, 615], [620, 660]], shore: 80 },
      { points: [[880, 900], [960, 888], [1040, 900]], shore: 40 },
      { points: [[1300, 890], [1380, 880], [1460, 890]], shore: 40 },
      { points: [[1720, 900], [1800, 886], [1880, 900]], shore: 40 },
    ],
  },
  playerSpawns: [320, 400, 480, 240, 560, 600],
  playerAmmo: { vine_whip: Infinity, rock_girder: 2 },
  initialWind: 0,
  roundLimit: 6,
  props: [
    { id: 'p1', kind: 'portal', x: 540, pair: 'p2' },
    { id: 'p2', kind: 'portal', x: 980, pair: 'p1' },
    { id: 'p3', kind: 'portal', x: 1400, pair: 'p4' },
    { id: 'p4', kind: 'portal', x: 1840, pair: 'p3' },
  ],
  crates: [
    { x: 940, kind: 'berry' },
    { x: 1360, kind: 'trap' },
    { x: 1780, kind: 'medkit' },
  ],
  objectives: [{ kind: 'collect_crates', count: 2 }],
  twists: [
    {
      trigger: { round: 1 },
      actions: [
        { kind: 'water_rise', perRound: 14, maxLevel: 860 },
        { kind: 'say', text: 'Un lago tranquilo, portales y cajas. Una es mía, de las que muerden. El agua sube despacito.' },
      ],
    },
  ],
  stars: [{ kind: 'collect_all' }, { kind: 'win_by_round', round: 4 }],
  reward: 'heal_team',
  intro: ['El lago de mi cueva. Tranquilo, salvo por mí.', 'Coge dos cajas buenas. Los portales unen los islotes.'],
  hint: 'La caja del islote central es la trampa. Usa los portales y el Látigo Cepa para llegar a los islotes de los extremos.',
  outro: 'Te has bañado en mi lago. Tu equipo descansa. El mío, no tanto.',
};

export const LEVEL_6_4: StoryLevelDef = {
  id: '6-4',
  chapter: 6,
  code: '6-4',
  title: 'El trono vacío',
  tagline: 'Ocupa el trono de Gloomworm al final de tres rondas. Sus leales llegan por oleadas.',
  biome: 'cerulean_caverns',
  timeOfDay: 'night',
  seed: 640505,
  turnTime: 45,
  terrain: {
    islands: [
      {
        points: [
          [180, 660], [340, 640], [520, 650], [700, 620], [880, 560], [1060, 500], [1200, 480],
          [1340, 500], [1520, 560], [1700, 620], [1880, 650], [2060, 640], [2200, 660],
        ],
      },
    ],
  },
  playerSpawns: [300, 390, 480, 220, 560, 620],
  enemies: {
    name: 'Guardia del Trono',
    color: '#0E7490',
    controller: 'ai_lv3',
    ammo: LOYALS,
    members: [
      { skinId: 'gardeworm', name: 'Guardia', x: 1700 },
      { skinId: 'metaworm', name: 'Guardia', x: 1900 },
      { skinId: 'alakaworm', name: 'Refuerzo', x: 2100, dormant: 'oleada' },
      { skinId: 'sylveworm', name: 'Refuerzo', x: 1880, dormant: 'oleada' },
    ],
  },
  props: [{ id: 'trono', kind: 'zone', x: 1200 }],
  objectives: [{ kind: 'hold_zone', rounds: 3 }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Mi trono está vacío. Siéntate, si te atreves. Tres rondas y es tuyo.' }] },
    {
      trigger: { round: 3 },
      actions: [
        { kind: 'wake', group: 'oleada' },
        { kind: 'say', text: '¿Te gusta mi trono? A mis leales no les gusta verte en él.' },
      ],
    },
  ],
  stars: [{ kind: 'no_losses' }, { kind: 'win_by_round', round: 8 }],
  reward: 'none',
  intro: ['El trono. Controla el círculo al final de la ronda.', 'Si solo hay gusanos tuyos dentro, sumas. Si solo hay de los míos, restas.'],
  hint: 'Mete a dos gusanos resistentes en el círculo y usa a los demás para echar a los guardias. La oleada llega en la ronda 3 por la derecha.',
  outro: 'Te has sentado en mi trono. Está calentito, ¿eh? Ahora levántate y pelea.',
};

export const LEVEL_6_5: StoryLevelDef = {
  id: '6-5',
  chapter: 6,
  code: '6-5',
  title: 'Gloomworm',
  tagline: 'El Maestro del Juego en persona. Coraza de mugre, apagón y gas.',
  biome: 'cerulean_caverns',
  timeOfDay: 'night',
  seed: 650606,
  turnTime: 45,
  terrain: {
    islands: [
      {
        points: [
          [180, 620], [340, 590], [520, 600], [700, 640], [880, 620], [1060, 580], [1240, 600],
          [1420, 640], [1600, 620], [1780, 580], [1960, 590], [2140, 620],
        ],
      },
    ],
    platforms: [
      { x: 1060, y: 440, w: 160, h: 20, rock: true },
      { x: 1780, y: 430, w: 160, h: 20, rock: true },
    ],
  },
  playerSpawns: [300, 390, 480, 220, 560, 620],
  enemies: {
    name: 'Gloomworm',
    color: '#4D7C0F',
    controller: 'ai_lv4',
    ammo: { flamethrower: Infinity, seed_bomb: Infinity, sludge_bomb: 4, iron_tail: Infinity, shadow_ball: 2 },
    members: [
      { skinId: 'gloomworm', name: 'Gloomworm', x: 1900, hpMul: 2.4, boss: true },
      { skinId: 'alakaworm', name: 'Leal', x: 1700, hpMul: 0.6 },
      { skinId: 'metaworm', name: 'Leal', x: 1240, hpMul: 0.6, dormant: 'leales' },
      { skinId: 'zapworm', name: 'Leal', x: 2100, hpMul: 0.6, dormant: 'leales' },
    ],
  },
  props: [
    { id: 'bomba_a', kind: 'bomb', x: 700, timer: 3, hidden: true },
    { id: 'bomba_b', kind: 'bomb', x: 1420, timer: 3, hidden: true },
  ],
  boss: {
    name: 'Gloomworm',
    phase2At: 0.6,
    phase3At: 0.3,
    shieldLabel: 'Coraza de mugre: solo el Fuego la quema',
    armor: { hp: 80, types: ['fire'] },
    sproutHeal: 0,
  },
  objectives: [{ kind: 'defeat_boss' }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Por fin, tú y yo. Mi coraza de mugre solo la quema el Fuego. Y tengo trucos de todas mis salas.' }] },
    {
      trigger: { armorBroken: true },
      actions: [
        { kind: 'banner', text: '¡CORAZA QUEMADA!', color: '#FB923C' },
        { kind: 'say', text: '¡Mi coraza! Llevaba tres años sin lavarla. Era mi tesoro.' },
      ],
    },
    {
      trigger: { bossPhase: 2 },
      actions: [
        { kind: 'darkness', radius: 240 },
        { kind: 'boss_hop', spots: [1060, 1780, 1240, 1960] },
        { kind: 'wake', group: 'leales' },
        { kind: 'banner', text: '¡APAGÓN EN LA CUEVA!', color: DANGER },
        { kind: 'say', text: 'Apago las luces y salto de cristal en cristal. ¿Me ves? Yo a ti sí.' },
      ],
    },
    {
      trigger: { bossPhase: 3 },
      actions: [
        { kind: 'gas_rise', perRound: 40, maxLevel: 520, damage: 10 },
        { kind: 'activate_props', ids: ['bomba_a', 'bomba_b'] },
        { kind: 'banner', text: '¡GAS Y BOMBAS!', color: DANGER },
        { kind: 'say', text: '¡Todo o nada! Gas tóxico y mis dos últimas bombas. Si caigo, caemos todos.' },
      ],
    },
  ],
  stars: [{ kind: 'no_losses' }, { kind: 'win_by_round', round: 12 }],
  reward: 'recruit_boss',
  intro: ['Has llegado hasta mí. Nadie había llegado nunca.', 'Si me vences, el tablero se rompe. Eso dice el mural. ¿Verdad?'],
  hint: 'Quema su coraza con el Lanzallamas (barra azul). En la fase 2 salta entre cristales: mira la marca. En la fase 3 sube a las repisas de roca para librarte del gas.',
  outro: '…El tablero no se rompe. No era el dueño. NUNCA lo fui. El dueño es EL COLECCIONISTA. Llévame contigo: conozco la salida.',
};

export const CHAPTER_6_LEVELS: readonly StoryLevelDef[] = [LEVEL_6_1, LEVEL_6_2, LEVEL_6_3A, LEVEL_6_3B, LEVEL_6_4, LEVEL_6_5];
