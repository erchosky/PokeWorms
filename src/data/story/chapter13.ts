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
  tagline: 'Tres torretas protegen la muralla. Destrúyelas. Las marcas avisan de dónde dispararán.',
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
    name: 'Guarnición',
    color: '#78350F',
    controller: 'ai_lv2',
    ammo: GARRISON,
    members: [{ skinId: 'snorworm', name: 'Centinela', x: 2000 }],
  },
  props: [
    { id: 't1', kind: 'turret', x: 1240 },
    { id: 't2', kind: 'turret', x: 1600 },
    { id: 't3', kind: 'turret', x: 1900 },
    { id: 'm1', kind: 'spring', x: 520 },
  ],
  objectives: [{ kind: 'destroy_kind', prop: 'turret', label: 'Destruye las torretas' }],
  twists: [{ trigger: { round: 1 }, actions: [{ kind: 'say', text: 'La fortaleza de la Arquitecta. Cada torreta marca a tu gusano más cercano y dispara allí al final de la ronda. Muévete fuera de la marca.' }] }],
  stars: [{ kind: 'no_losses' }, { kind: 'win_by_round', round: 6 }],
  reward: 'none',
  intro: ['Una muralla con tres torretas y un manantial a tu espalda.', 'Las marcas rojas son un aviso. Hazles caso.'],
  hint: 'Al empezar tu turno verás las marcas de las torretas: dispara y termina el turno fuera de ellas. El manantial cura a quien acabe la ronda dentro.',
  outro: 'Torretas fuera. La puerta de la fortaleza está abierta. Demasiado fácil… para ti.',
};

export const LEVEL_13_2: StoryLevelDef = {
  id: '13-2',
  chapter: 13,
  code: '13-2',
  title: 'Fuego cruzado',
  tagline: 'Torretas en los dos flancos y un manantial en medio que cura a todos.',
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
    name: 'Arqueros de la Arquitecta',
    color: '#92400E',
    controller: 'ai_lv3',
    ammo: GARRISON,
    members: [
      { skinId: 'corvikworm', name: 'Arquero', x: 1880 },
      { skinId: 'scizoworm', name: 'Arquero', x: 2020 },
      { skinId: 'snorworm', name: 'Arquero', x: 2140 },
    ],
  },
  props: [
    { id: 't1', kind: 'turret', x: 240 },
    { id: 't2', kind: 'turret', x: 2160 },
    { id: 'fuente', kind: 'spring', x: 1200 },
  ],
  objectives: [{ kind: 'eliminate' }],
  twists: [{ trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Una torreta a cada lado y un manantial en medio. El manantial cura a quien esté dentro, sea de quien sea. Disputa ese charco.' }] }],
  stars: [{ kind: 'no_losses' }, { kind: 'win_by_round', round: 9 }],
  reward: 'none',
  intro: ['Fuego cruzado: una torreta detrás de ti y otra detrás de ellos.', 'El manantial del centro es oro. Para ellos también.'],
  hint: 'Destruye primero la torreta de tu lado (la de la izquierda). Echa a los arqueros del manantial con empujones: si terminan la ronda dentro, se curan.',
  outro: 'Fuego cruzado superado. La sandía estaba en el centro, como siempre.',
};

export const LEVEL_13_3A: StoryLevelDef = {
  id: '13-3A',
  chapter: 13,
  code: '13-3A',
  title: 'Muralla',
  tagline: 'Torretas, bombas al pie de la muralla y la guarnición entera.',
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
    name: 'Guarnición',
    color: '#7C2D12',
    controller: 'ai_lv3',
    ammo: GARRISON,
    members: [
      { skinId: 'snorworm', name: 'Defensor', x: 1300 },
      { skinId: 'corvikworm', name: 'Defensor', x: 1600 },
      { skinId: 'lucaworm', name: 'Defensor', x: 1900 },
      { skinId: 'onixworm', name: 'Reserva', x: 2100, dormant: 'reserva' },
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
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'La muralla. Torretas arriba, bombas abajo. La de la muralla estalla en la ronda 3: úsala.' }] },
    { trigger: { round: 4 }, actions: [{ kind: 'wake', group: 'reserva' }, { kind: 'say', text: 'Llega la reserva. Esta gente no se acaba nunca.' }] },
  ],
  stars: [{ kind: 'bomb_kos', count: 1 }, { kind: 'no_losses' }],
  reward: { item: 'rocky_helmet', label: 'Casco Dentado para tu equipo' },
  intro: ['Subir una muralla bajo fuego de torretas. Clásico.', 'Dos bombas: una junto a sus defensores, otra a tus pies.'],
  hint: 'Detona la bomba de la muralla (1360) cuando haya defensores cerca. La de abajo (780) estalla en la ronda 5: no termines la ronda a su lado.',
  outro: 'Muralla tomada. Un Casco Dentado para quien suba primero la próxima vez.',
};

export const LEVEL_13_3B: StoryLevelDef = {
  id: '13-3B',
  chapter: 13,
  code: '13-3B',
  title: 'El patio',
  tagline: 'Lee tres estandartes del patio mientras una torreta te sigue. Hay un manantial.',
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
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'El patio de armas. Tres estandartes y una torreta vieja que todavía apunta. Hay un manantial para las heridas.' }] },
    { trigger: { flagsReached: 3 }, actions: [{ kind: 'say', text: 'Los estandartes dicen: «La Arquitecta no pierde: rediseña.» Qué miedo. Qué tontería.' }] },
  ],
  stars: [{ kind: 'win_by_round', round: 3 }, { kind: 'min_hp', hp: 60 }],
  reward: 'heal_team',
  intro: ['Un patio tranquilo. Bueno, con una torreta.', 'Toca los tres estandartes en seis rondas.'],
  hint: 'La torreta marca al gusano más cercano: avanza con varios a la vez para repartir su atención. El manantial cura 20 al final de la ronda.',
  outro: 'Estandartes leídos. Tu equipo descansa en el patio. La torreta, también: la hemos apagado.',
};

export const LEVEL_13_4: StoryLevelDef = {
  id: '13-4',
  chapter: 13,
  code: '13-4',
  title: 'Patio de armas',
  tagline: 'Controla el manantial del patio tres rondas bajo fuego de torretas.',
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
    name: 'Guardia del Patio',
    color: '#9A3412',
    controller: 'ai_lv3',
    ammo: GARRISON,
    members: [
      { skinId: 'snorworm', name: 'Guardia', x: 1880 },
      { skinId: 'scizoworm', name: 'Guardia', x: 2020 },
      { skinId: 'lucaworm', name: 'Guardia', x: 2150 },
    ],
  },
  props: [
    { id: 'patio', kind: 'zone', x: 1200 },
    { id: 'fuente', kind: 'spring', x: 1200 },
    { id: 't1', kind: 'turret', x: 900 },
    { id: 't2', kind: 'turret', x: 1500 },
  ],
  objectives: [{ kind: 'hold_zone', rounds: 3 }],
  twists: [{ trigger: { round: 1 }, actions: [{ kind: 'say', text: 'El manantial del patio es la zona. Quien esté dentro se cura… y recibe los disparos de las torretas. Precioso.' }] }],
  stars: [{ kind: 'no_losses' }, { kind: 'win_by_round', round: 7 }],
  reward: 'none',
  intro: ['Una zona que cura y dos torretas que la vigilan.', 'Rompe las torretas o aguanta curándote.'],
  hint: 'Romper una torreta deja un lado seguro. Dentro de la zona os curáis 20 por ronda: con dos gusanos dentro aguantáis el fuego.',
  outro: 'El patio es tuyo. El Alcaide de la fortaleza ya está harto.',
};

export const LEVEL_13_5: StoryLevelDef = {
  id: '13-5',
  chapter: 13,
  code: '13-5',
  title: 'El Alcaide',
  tagline: 'Armadura de muralla, torretas que se reactivan y un manantial a su lado.',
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
      { skinId: 'corvikworm', name: 'Carcelero', x: 1600, hpMul: 0.6 },
      { skinId: 'onixworm', name: 'Carcelero', x: 2080, hpMul: 0.6 },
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
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'El Alcaide. Armadura de muralla: solo la Lucha y la Roca la agrietan. Cola Férrea y Excavar. Y tiene un manantial al lado: sácalo de ahí.' }] },
    { trigger: { armorBroken: true }, actions: [{ kind: 'banner', text: '¡MURALLA AGRIETADA!', color: '#FDE68A' }, { kind: 'say', text: 'Armadura rota. Ahora cualquier arma le duele.' }] },
    {
      trigger: { bossPhase: 2 },
      actions: [
        { kind: 'activate_props', ids: ['t1', 't2'] },
        { kind: 'banner', text: '¡TORRETAS ACTIVADAS!', color: DANGER },
        { kind: 'say', text: 'Ha encendido las torretas de reserva. Marcas rojas por todas partes.' },
      ],
    },
    {
      trigger: { bossPhase: 3 },
      actions: [
        { kind: 'gas_rise', perRound: 36, maxLevel: 480, damage: 10 },
        { kind: 'mines_near_player', count: 3 },
        { kind: 'banner', text: '¡CIERRE DE EMERGENCIA!', color: DANGER },
        { kind: 'say', text: 'Cierre de emergencia: gas y minas. Típico de alcaide.' },
      ],
    },
  ],
  stars: [{ kind: 'no_losses' }, { kind: 'win_by_round', round: 12 }],
  reward: 'recruit_boss',
  intro: ['El Alcaide manda en la fortaleza. Tiene llaves de todo.', 'Su armadura solo cede a Lucha y Roca. Y se cura en su manantial.'],
  hint: 'Empújalo fuera del manantial y agrieta su armadura con Cola Férrea o Excavar. En la fase 2, destruye una torreta para tener un flanco seguro.',
  outro: 'El Alcaide tira las llaves y se une a nosotros. El siguiente fragmento… se está deshaciendo.',
};

export const CHAPTER_13_LEVELS: readonly StoryLevelDef[] = [LEVEL_13_1, LEVEL_13_2, LEVEL_13_3A, LEVEL_13_3B, LEVEL_13_4, LEVEL_13_5];
