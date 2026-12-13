import type { StoryLevelDef } from './storyTypes';

/**
 * Capítulo 13 · Fragmento Fortaleza · «Asedio». The Architect's fortress. The room's rule: turrets
 * that mark your nearest worm and fire there at the end of the round, and healing springs that
 * heal whoever stands in them, friend or foe. See docs/modo-historia.md §17.
 */

const DANGER = '#F43F5E';

const GARRISON = { flamethrower: Infinity, seed_bomb: Infinity, iron_tail: Infinity, hydro_pump: 3, dig: 2, rolling_voltorb: 1 } as const;

export const LEVEL_13_1: StoryLevelDef = {
  id: '13-1',
  chapter: 13,
  code: '13-1',
  title: 'Asalto',
  tagline: 'Tres torretas con más puntería que un radar de la DGT. Revienta el chiringuito.',
  biome: 'viridian_ruins',
  timeOfDay: 'day',
  seed: 1310101,
  turnTime: 45,
  terrain: {
    islands: [
      {
        points: [
          [180, 660], [340, 640], [520, 650], [700, 640], [880, 600], [1060, 560], [1240, 520],
          [1420, 500], [1600, 480], [1780, 470], [1960, 480], [2140, 500],
        ],
      },
    ],
    rocks: [{ x: 700, y: 640, r: 36 }],
  },
  playerSpawns: [300, 380, 460, 220, 540, 600],
  enemies: {
    name: 'Seguratas de Obra',
    color: '#78350F',
    controller: 'ai_lv2',
    ammo: GARRISON,
    members: [{ skinId: 'snorworm', name: 'Snor el Portero', x: 2000 }],
  },
  props: [
    { id: 't1', kind: 'turret', x: 1240 },
    { id: 't2', kind: 'turret', x: 1600 },
    { id: 't3', kind: 'turret', x: 1900 },
    { id: 'm1', kind: 'spring', x: 520 },
  ],
  objectives: [{ kind: 'destroy_kind', prop: 'turret', label: 'Destruye las torretas' }],
  twists: [{ trigger: { round: 1 }, actions: [{ kind: 'say', text: 'El búnker de la Arquitecta. Sus torretas son como radares de la DGT: te sacan la foto roja y al final de la ronda te llega el recetazo. Muévete.' }] }],
  stars: [{ kind: 'no_losses' }, { kind: 'win_by_round', round: 6 }],
  reward: 'none',
  intro: [
    'Tres torretas ilegales en la fachada y un manantial detrás pa curarte los moratones.',
    'Las marcas rojas no son decoración de Navidad: sal de ahí antes de acabar el turno.',
  ],
  hint: 'Al empezar turno salen las marcas rojas de las torretas: dispara y apártate de ellas. Si acabas la ronda dentro del manantial te curas gratis.',
  outro: 'Torretas hechas chatarra. La puerta del búnker está abierta de par en par y el portero ni se ha despertado.',
};

export const LEVEL_13_2: StoryLevelDef = {
  id: '13-2',
  chapter: 13,
  code: '13-2',
  title: 'Fuego cruzado',
  tagline: 'Torretas en los dos lados y un spa en medio que cura hasta a los gorrones.',
  biome: 'viridian_ruins',
  timeOfDay: 'day',
  weather: 'sandstorm',
  seed: 1320202,
  turnTime: 45,
  terrain: {
    islands: [
      {
        points: [
          [180, 600], [340, 570], [520, 590], [700, 640], [880, 680], [1060, 700], [1200, 705],
          [1340, 700], [1520, 680], [1700, 640], [1880, 590], [2060, 570], [2200, 600],
        ],
      },
    ],
  },
  playerSpawns: [300, 380, 460, 220, 540, 600],
  enemies: {
    name: 'Gorrones del Spa',
    color: '#92400E',
    controller: 'ai_lv3',
    ammo: GARRISON,
    members: [
      { skinId: 'corvikworm', name: 'Corvik el Taxista', x: 1880 },
      { skinId: 'scizoworm', name: 'Scizo el Pinzas', x: 2020 },
      { skinId: 'snorworm', name: 'Snor el Siestas', x: 2140 },
    ],
  },
  props: [
    { id: 't1', kind: 'turret', x: 240 },
    { id: 't2', kind: 'turret', x: 2160 },
    { id: 'fuente', kind: 'spring', x: 1200 },
  ],
  objectives: [{ kind: 'eliminate' }],
  twists: [{ trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Torreta detrás de ti, torreta detrás de ellos y un jacuzzi en el centro que cura al que pille dentro. ¡A hostias por la tumbona!' }] }],
  stars: [{ kind: 'no_losses' }, { kind: 'win_by_round', round: 9 }],
  reward: 'none',
  intro: [
    'Fuego cruzado por los dos lados y una piscina termal en medio como hotel todo incluido en agosto.',
    'El manantial no pide el DNI: si se meten los rivales, también salen nuevos.',
  ],
  hint: 'Revienta primero la torreta de tu espalda (izquierda). Empuja a los rivales fuera del manantial pa que no se curen cada ronda.',
  outro: 'Fuego cruzado ventilado y toalla puesta en la mejor tumbona del spa. Como buenos españoles.',
};

export const LEVEL_13_3A: StoryLevelDef = {
  id: '13-3A',
  chapter: 13,
  code: '13-3A',
  title: 'Muralla',
  tagline: 'Torretas arriba, petardos abajo y toda la plantilla de seguratas haciendo horas extra.',
  branch: 'hard',
  biome: 'viridian_ruins',
  timeOfDay: 'dawn',
  seed: 1330303,
  turnTime: 45,
  terrain: {
    islands: [
      {
        points: [
          [180, 660], [340, 640], [520, 650], [700, 640], [860, 560], [960, 460], [1040, 450],
          [1120, 460], [1300, 470], [1500, 470], [1700, 480], [1900, 490], [2100, 500],
        ],
      },
    ],
    rocks: [{ x: 1000, y: 520, r: 44 }],
  },
  playerSpawns: [300, 380, 460, 220, 540, 600],
  enemies: {
    name: 'Guarnición de Obra',
    color: '#7C2D12',
    controller: 'ai_lv3',
    ammo: GARRISON,
    members: [
      { skinId: 'snorworm', name: 'Snor el Muro', x: 1300 },
      { skinId: 'corvikworm', name: 'Corvik el Blindao', x: 1600 },
      { skinId: 'lucaworm', name: 'Luca el Flipao', x: 1900 },
      { skinId: 'onixworm', name: 'Onix el Escombro', x: 2100, dormant: 'reserva' },
    ],
  },
  props: [
    { id: 't1', kind: 'turret', x: 1040 },
    { id: 't2', kind: 'turret', x: 1500 },
    { id: 'b1', kind: 'bomb', x: 780, timer: 5 },
    { id: 'b2', kind: 'bomb', x: 1360, timer: 3 },
  ],
  objectives: [{ kind: 'eliminate' }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'La muralla del búnker: torretas arriba y bombas con mecha abajo. La de arriba peta en la ronda 3, así que hazles una mascletà.' }] },
    { trigger: { round: 4 }, actions: [{ kind: 'wake', group: 'reserva' }, { kind: 'say', text: 'Llega la reserva de obra. ¿Pero cuántos becarios tiene contratados esta tía?' }] },
  ],
  stars: [{ kind: 'bomb_kos', count: 1 }, { kind: 'no_losses' }],
  reward: { item: 'rocky_helmet', label: 'Casco Dentado para tu equipo' },
  intro: [
    'Subir una muralla bajo fuego de torretas y sin casco de prevención de riesgos laborales.',
    'Hay dos bombas: una pegada a sus defensores y otra a tus pies pa meterte prisa.',
  ],
  hint: 'Aprovecha la bomba de la muralla (1360) cuando estén cerca en ronda 3. La de abajo (780) peta en ronda 5: no te quedes ahí mirando.',
  outro: 'Muralla reventada y Casco Dentado pa la saca. Por fin cumplimos algo de normativa de obra.',
};

export const LEVEL_13_3B: StoryLevelDef = {
  id: '13-3B',
  chapter: 13,
  code: '13-3B',
  title: 'El patio',
  tagline: 'Cotillea tres pancartas corporativas mientras una torreta te persigue. Hay spa.',
  branch: 'easy',
  biome: 'viridian_ruins',
  timeOfDay: 'day',
  seed: 1330404,
  turnTime: 60,
  untimed: true,
  initialWind: 0,
  roundLimit: 6,
  terrain: {
    islands: [
      {
        points: [
          [180, 640], [340, 620], [520, 630], [700, 600], [880, 580], [1060, 590], [1240, 620],
          [1420, 600], [1600, 570], [1780, 560], [1960, 580], [2140, 610],
        ],
      },
    ],
  },
  playerSpawns: [320, 400, 480, 240, 560, 600],
  playerAmmo: { vine_whip: 2, rock_girder: 1 },
  props: [
    { id: 'est_1', kind: 'flag', x: 880, label: 'Estandarte I' },
    { id: 'est_2', kind: 'flag', x: 1420, label: 'Estandarte II' },
    { id: 'est_3', kind: 'flag', x: 1960, label: 'Estandarte III' },
    { id: 't1', kind: 'turret', x: 1240 },
    { id: 'fuente', kind: 'spring', x: 1600 },
  ],
  objectives: [{ kind: 'visit_flags' }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'El patio interior: tres carteles de coaching corporativo y una torreta oxidada que sigue fichando. Al menos hay manantial.' }] },
    { trigger: { flagsReached: 3 }, actions: [{ kind: 'say', text: 'Dice el cartel: «La Arquitecta no pierde: pivota y rediseña.» Qué puto asco da LinkedIn, macho.' }] },
  ],
  stars: [{ kind: 'win_by_round', round: 3 }, { kind: 'min_hp', hp: 60 }],
  reward: 'heal_team',
  intro: [
    'Un paseo cultural por el patio de la fortaleza… con una torreta tocando las narices.',
    'Toca los tres estandartes en seis rondas y date un remojón curativo.',
  ],
  hint: 'La torreta apunta al gusano más cercano: mueve a varios a la vez para repartir el marronazo. El manantial cura 20 PV al acabar la ronda.',
  outro: 'Pancartas leídas, equipo curado y torreta desconectada de un patadón. A seguir.',
};

export const LEVEL_13_4: StoryLevelDef = {
  id: '13-4',
  chapter: 13,
  code: '13-4',
  title: 'Patio de armas',
  tagline: 'Aguanta tres rondas en el jacuzzi del patio bajo dos radares de la DGT.',
  biome: 'viridian_ruins',
  timeOfDay: 'day',
  seed: 1340505,
  turnTime: 45,
  terrain: {
    islands: [
      {
        points: [
          [180, 620], [340, 590], [520, 600], [700, 640], [880, 660], [1060, 670], [1200, 672],
          [1340, 670], [1520, 660], [1700, 640], [1880, 600], [2060, 590], [2200, 620],
        ],
      },
    ],
  },
  playerSpawns: [300, 380, 460, 220, 540, 600],
  enemies: {
    name: 'Matones del Patio',
    color: '#9A3412',
    controller: 'ai_lv3',
    ammo: GARRISON,
    members: [
      { skinId: 'snorworm', name: 'Snor el Gordote', x: 1880 },
      { skinId: 'scizoworm', name: 'Scizo el Tijeras', x: 2020 },
      { skinId: 'lucaworm', name: 'Luca el Karateka', x: 2150 },
    ],
  },
  props: [
    { id: 'patio', kind: 'zone', x: 1200 },
    { id: 'fuente', kind: 'spring', x: 1200 },
    { id: 't1', kind: 'turret', x: 900 },
    { id: 't2', kind: 'turret', x: 1500 },
  ],
  objectives: [{ kind: 'hold_zone', rounds: 3 }],
  twists: [{ trigger: { round: 1 }, actions: [{ kind: 'say', text: 'El manantial es la zona a controlar: te curas 20 por ronda… justo antes de que te frían dos torretas. Diseño español de calidad.' }] }],
  stars: [{ kind: 'no_losses' }, { kind: 'win_by_round', round: 7 }],
  reward: 'none',
  intro: [
    'Un spa en medio del patio vigilado por dos torretas y tres porteros de discoteca con mala leche.',
    'O revientas las torretas o aguantas el chaparrón curándote en el charco.',
  ],
  hint: 'Reventar una torreta te deja un flanco limpio. Con dos gusanos dentro del manantial os curáis 20 cada ronda y aguantáis de sobra.',
  outro: 'El patio es nuestro. Se acabó la siesta: baja El Alcaide y viene de muy mala hostia.',
};

export const LEVEL_13_5: StoryLevelDef = {
  id: '13-5',
  chapter: 13,
  code: '13-5',
  title: 'El Alcaide',
  tagline: 'Snorworm de hueso ancho, armadura de hormigón, torretas y un spa a su ladito.',
  biome: 'viridian_ruins',
  timeOfDay: 'dawn',
  seed: 1350606,
  turnTime: 45,
  terrain: {
    islands: [
      {
        points: [
          [180, 640], [340, 610], [520, 620], [700, 650], [880, 620], [1060, 590], [1240, 610],
          [1420, 640], [1600, 610], [1780, 570], [1960, 580], [2140, 620],
        ],
      },
    ],
  },
  playerSpawns: [300, 390, 480, 220, 560, 620],
  enemies: {
    name: 'El Alcaide',
    color: '#431407',
    controller: 'ai_lv4',
    ammo: { flamethrower: Infinity, iron_tail: Infinity, rolling_voltorb: 2, dig: 2, seed_bomb: Infinity },
    members: [
      { skinId: 'snorworm', name: 'El Alcaide', x: 1860, hpMul: 2.6, boss: true },
      { skinId: 'corvikworm', name: 'Carcelero Corvik', x: 1600, hpMul: 0.6 },
      { skinId: 'onixworm', name: 'Carcelero Onix', x: 2080, hpMul: 0.6 },
    ],
  },
  props: [
    { id: 'fuente', kind: 'spring', x: 1960 },
    { id: 't1', kind: 'turret', x: 1240, hidden: true },
    { id: 't2', kind: 'turret', x: 2100, hidden: true },
  ],
  boss: {
    name: 'El Alcaide',
    phase2At: 0.6,
    phase3At: 0.3,
    shieldLabel: 'Armadura de muralla: solo la Lucha y la Roca la agrietan',
    armor: { hp: 100, types: ['fighting', 'rock'] },
    sproutHeal: 0,
  },
  objectives: [{ kind: 'defeat_boss' }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Snorworm, El Alcaide: dice que no está gordo, que es de hueso ancho. Su armadura solo cede a Lucha y Roca, y encima duerme pegado a un spa.' }] },
    { trigger: { armorBroken: true }, actions: [{ kind: 'banner', text: '¡MURALLA AGRIETADA!', color: '#FDE68A' }, { kind: 'say', text: '¡Armadura hecha escombros! Ahora le duele hasta una mirada fea, a por él.' }] },
    {
      trigger: { bossPhase: 2 },
      actions: [
        { kind: 'activate_props', ids: ['t1', 't2'] },
        { kind: 'banner', text: '¡TORRETAS ACTIVADAS!', color: DANGER },
        { kind: 'say', text: 'Le habéis jodido la siesta de seis meses y ha encendido las torretas de reserva. ¡Apartaos de las marcas rojas!' },
      ],
    },
    {
      trigger: { bossPhase: 3 },
      actions: [
        { kind: 'gas_rise', perRound: 36, maxLevel: 480, damage: 10 },
        { kind: 'mines_near_player', count: 3 },
        { kind: 'banner', text: '¡CIERRE DE EMERGENCIA!', color: DANGER },
        { kind: 'say', text: '¡Cierre perimetral, gas y minas! Parece el último metro de la noche, remátalo antes de asfixiarnos.' },
      ],
    },
  ],
  stars: [{ kind: 'no_losses' }, { kind: 'win_by_round', round: 12 }],
  reward: 'recruit_boss',
  intro: [
    'El Alcaide lleva 18 horas sobando junto al manantial y te va a meter un puro por hacer ruido.',
    'Su coraza de hormigón solo se agrieta con Lucha (Cola Férrea) y Roca (Excavar). Sácalo del spa.',
  ],
  hint: 'Empújalo lejos del manantial pa que no se cure y rómpelo con Cola Férrea o Excavar. En fase 2 tumba una torreta para respirar.',
  outro: 'El Alcaide tira las llaves, pide un buffet libre y se une a la banda. El siguiente fragmento se está cayendo a cachos sin ITE.',
};

export const CHAPTER_13_LEVELS: readonly StoryLevelDef[] = [LEVEL_13_1, LEVEL_13_2, LEVEL_13_3A, LEVEL_13_3B, LEVEL_13_4, LEVEL_13_5];
