import type { StoryLevelDef } from './storyTypes';

/**
 * Capítulo 4 · Torre Lavanda · «Oscuridad». The room's rule: you only see around your own worms
 * and the candles you light; foes show up when they attack. Gloomworm lets the truth slip: the
 * guardians were prisoners, and so are you. See docs/modo-historia.md §8.
 */

const DANGER = '#F43F5E';
const GHOST = '#C084FC';

const SPECTRES = { shadow_ball: 4, flamethrower: Infinity, seed_bomb: Infinity, iron_tail: Infinity, teleport: 1 } as const;

export const LEVEL_4_1: StoryLevelDef = {
  id: '4-1',
  chapter: 4,
  code: '4-1',
  title: 'Velas y corte de luz',
  tagline: 'La eléctrica me ha cortado el contador por impago. Enciende tres velas con Fuego mientras acechan los fantasmas okupas.',
  biome: 'lavender_tower',
  timeOfDay: 'night',
  seed: 410101,
  turnTime: 45,
  darkness: 230,
  terrain: {
    islands: [
      {
        points: [
          [180, 640], [320, 620], [500, 630], [680, 660], [860, 640], [1040, 600], [1220, 620],
          [1400, 660], [1580, 640], [1760, 600], [1940, 610], [2120, 640], [2220, 660],
        ],
      },
    ],
    platforms: [
      { x: 900, y: 500, w: 170, h: 20 },
      { x: 1500, y: 480, w: 170, h: 20 },
    ],
  },
  playerSpawns: [320, 410, 500, 240, 580],
  enemies: {
    name: 'Espectros Okupas',
    color: '#7C3AED',
    controller: 'ai_lv2',
    ammo: SPECTRES,
    members: [
      { skinId: 'mimiworm', name: 'Mimi el Trapo', x: 1700 },
      { skinId: 'cerulworm', name: 'Cerul el Edgy', x: 1900 },
      { skinId: 'alakaworm', name: 'Alaka el Cabezón', x: 2080 },
    ],
  },
  props: [
    { id: 'vela_a', kind: 'candle', x: 900, fromY: 440 },
    { id: 'vela_b', kind: 'candle', x: 1220 },
    { id: 'vela_c', kind: 'candle', x: 1500, fromY: 420 },
  ],
  objectives: [{ kind: 'light_candles' }, { kind: 'eliminate' }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Iberdrola me ha cortado la luz por deber catorce recibos. Enciende tres velas con Fuego… los okupas ya te ven en lo oscuro.' }] },
    {
      trigger: { candlesLit: 2 },
      actions: [
        { kind: 'unlight', count: 1 },
        { kind: 'say', text: '¡Fuuu! Nada de derrochar cera, que las velas aromáticas están carísimas.' },
      ],
    },
    { trigger: { round: 5 }, actions: [{ kind: 'say', text: '¿Sabes por qué mis guardianes se piran contigo? Porque también los metí aquí engañados con contratos basura… ¡Hostia, cállate boca!' }] },
  ],
  stars: [{ kind: 'candles_by_round', round: 4 }, { kind: 'no_losses' }],
  reward: 'none',
  intro: [
    'Torre Lavanda: alquiler gratis pa los fantasmas okupas y cero vatios desde que la eléctrica me precintó el contador.',
    'Prende las tres velas con Lanzallamas si quieres ver un pimiento, y fíjate en los fogonazos cuando te disparen desde las sombras.',
  ],
  hint: 'Los enemigos se iluminan un instante al disparar. Enciende primero las velas de las repisas altas: alumbran media sala de golpe.',
  outro: 'Qué bien, ahora con luz se ven las humedades y las pelusas del siglo pasado. Subamos de planta, cotillas.',
};

export const LEVEL_4_2: StoryLevelDef = {
  id: '4-2',
  chapter: 4,
  code: '4-2',
  title: 'Pisos con aluminosis',
  tagline: 'Cuatro plantas de alquiler gratis y forjados podridos. Cada par de rondas se cae un piso, empezando por el tuyo.',
  biome: 'lavender_tower',
  timeOfDay: 'night',
  seed: 420202,
  turnTime: 45,
  darkness: 320,
  terrain: {
    islands: [{ points: [[300, 900], [500, 880], [800, 885], [1200, 890], [1600, 885], [1900, 880], [2100, 900]], shore: 100 }],
    platforms: [
      { x: 1200, y: 760, w: 1000, h: 26 },
      { x: 1200, y: 620, w: 800, h: 26 },
      { x: 1200, y: 480, w: 600, h: 26 },
      { x: 1200, y: 340, w: 380, h: 26 },
    ],
  },
  playerSpawns: [800, 860, 920, 740, 980],
  playerFromY: 700,
  enemies: {
    name: 'Vecinos Okupas',
    color: '#6D28D9',
    controller: 'ai_lv3',
    ammo: SPECTRES,
    members: [
      { skinId: 'cerulworm', name: 'Cerul del 2º', x: 1350, fromY: 560 },
      { skinId: 'mimiworm', name: 'Mimi del 3º', x: 1080, fromY: 420 },
      { skinId: 'alakaworm', name: 'Alaka del Ático', x: 1250, fromY: 280 },
    ],
  },
  objectives: [{ kind: 'eliminate' }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Bloque de okupas de Torre Lavanda: cero hipoteca, vecinos arrastrando muebles a las tres y vigas con aluminosis.' }] },
    {
      trigger: { round: 3 },
      actions: [
        { kind: 'collapse', points: [{ x: 730, y: 760, r: 32 }, { x: 800, y: 760, r: 32 }, { x: 870, y: 760, r: 32 }, { x: 940, y: 760, r: 32 }, { x: 1010, y: 760, r: 32 }], damage: 8 },
        { kind: 'banner', text: '¡TU SUELO SE HUNDE AL FINAL DE LA RONDA!', color: DANGER },
        { kind: 'say', text: '¡Mira qué mala suerte, el forjado que revienta primero es el tuyo! Llámate al seguro del hogar.' },
      ],
    },
    {
      trigger: { round: 5 },
      actions: [
        { kind: 'collapse', points: [{ x: 900, y: 620, r: 30 }, { x: 1000, y: 620, r: 30 }, { x: 1400, y: 620, r: 30 }, { x: 1500, y: 620, r: 30 }], damage: 8 },
        { kind: 'banner', text: '¡SE HUNDE EL SEGUNDO PISO!', color: DANGER },
      ],
    },
    {
      trigger: { round: 7 },
      actions: [
        { kind: 'collapse', points: [{ x: 1000, y: 480, r: 30 }, { x: 1200, y: 480, r: 30 }, { x: 1400, y: 480, r: 30 }], damage: 8 },
        { kind: 'banner', text: '¡SE HUNDE EL TERCER PISO!', color: DANGER },
        { kind: 'say', text: 'Se cae el tercero también. Normal, aquí nadie pagó una reforma desde 1998.' },
      ],
    },
  ],
  stars: [{ kind: 'win_by_round', round: 9 }, { kind: 'no_losses' }],
  reward: 'none',
  intro: [
    'Cuatro plantas de edificio okupa donde ni el casero se atreve a entrar. Tú arrancas abajo; mis inquilinos, cómodos arriba.',
    'Los suelos se desploman por rondas porque están hechos de cartón piedra. Te aviso con un cartelito… a veces.',
  ],
  hint: 'En la ronda 3 cede tu planta: antes de que acabe, trepa con Látigo Cepa o bájate al suelo inferior por el borde. Desde abajo también se acierta hacia arriba.',
  outro: 'Me habéis desahuciado el bloque entero a cañonazos. ¿Y ahora quién coño me paga el IBI?',
};

export const LEVEL_4_3A: StoryLevelDef = {
  id: '4-3A',
  chapter: 4,
  code: '4-3A',
  title: 'Cazafantasmas a ciegas',
  tagline: 'Oscuridad total y niebla de Cuarto Milenio. Los fantasmas solo se ven al disparar… y se multiplican como pisos turísticos.',
  branch: 'hard',
  biome: 'lavender_tower',
  timeOfDay: 'night',
  weather: 'fog',
  seed: 430303,
  turnTime: 45,
  darkness: 170,
  terrain: {
    islands: [
      {
        points: [
          [180, 640], [340, 600], [520, 620], [700, 660], [880, 640], [1060, 600], [1240, 620],
          [1420, 660], [1600, 640], [1780, 600], [1960, 620], [2140, 660],
        ],
      },
    ],
    hollows: [{ x: 1240, y: 600, r: 40 }],
  },
  playerSpawns: [320, 410, 500, 240, 580],
  enemies: {
    name: 'Okupas del Más Allá',
    color: '#A855F7',
    controller: 'ai_lv3',
    ammo: SPECTRES,
    members: [
      { skinId: 'mimiworm', name: 'Mimi Descosío', x: 1500 },
      { skinId: 'cerulworm', name: 'Cerul Dramas', x: 1800 },
      { skinId: 'mimiworm', name: 'Clon Mimi', x: 1300, hpMul: 0.6, dormant: 'clones' },
      { skinId: 'cerulworm', name: 'Clon Cerul', x: 2000, hpMul: 0.6, dormant: 'clones' },
    ],
  },
  objectives: [{ kind: 'eliminate' }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Ni un triste flexo y niebla de programa de misterio de madrugada. Dispara al fogonazo y cruza los dedos.' }] },
    {
      trigger: { round: 3 },
      actions: [
        { kind: 'wake', group: 'clones' },
        { kind: 'banner', text: '¡SE CLONAN!', color: GHOST },
        { kind: 'say', text: '¡Sorpresa! Se empadronaron dos primos suyos en el mismo pasillo. Cuatro fantasmas por el precio de dos.' },
      ],
    },
  ],
  stars: [{ kind: 'no_losses' }, { kind: 'win_by_round', round: 10 }],
  reward: { item: 'assault_vest', label: 'Chaleco Asalto de saldo para tu equipo' },
  intro: [
    'Niebla, cero luz y fantasmas con más cara que espalda: el pack completo de Cuarto Milenio con presupuesto de tele local.',
    'Solo se dejan ver un instante cuando atacan. Memoriza dónde saltó el chispazo o gasta pólvora al aire.',
  ],
  hint: 'Tras cada disparo enemigo el atacante queda iluminado unos segundos: apúntale ahí en tu turno. Reparte o agrupa a tu equipo para ampliar el campo de visión.',
  outro: 'Ni en la nave del misterio se vio semejante paliza. Toma un Chaleco Asalto de saldo, todavía huele a naftalina.',
};

export const LEVEL_4_3B: StoryLevelDef = {
  id: '4-3B',
  chapter: 4,
  code: '4-3B',
  title: 'Capilla del silencio',
  tagline: 'Cuatro campanas numeradas y siete tiros. Como desafines, te toca repetir el concierto entero.',
  branch: 'easy',
  biome: 'lavender_tower',
  timeOfDay: 'night',
  seed: 430404,
  turnTime: 60,
  untimed: true,
  terrain: {
    islands: [{ points: [[200, 660], [400, 650], [700, 655], [1000, 650], [1300, 655], [1600, 650], [1900, 655], [2150, 660]] }],
    platforms: [{ x: 1700, y: 520, w: 150, h: 20 }],
    rocks: [{ x: 1300, y: 600, r: 54 }],
  },
  playerSpawns: [420, 500, 580, 340, 660],
  playerAmmo: { seed_bomb: 3, hydro_pump: 2, shadow_ball: 2 },
  defeatOnNoAmmo: true,
  initialWind: 0,
  props: [
    { id: 'campana_1', kind: 'bell', x: 1100, order: 1 },
    { id: 'campana_2', kind: 'bell', x: 1700, fromY: 460, order: 2 },
    { id: 'campana_3', kind: 'bell', x: 820, order: 3 },
    { id: 'campana_4', kind: 'bell', x: 1460, order: 4 },
  ],
  objectives: [{ kind: 'ring_bells' }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Uno, dos, tres, cuatro. Si te equivocas de campana, vuelta a empezar y te pongo la musiquita de Lavanda 10 horas en bucle.' }] },
  ],
  stars: [{ kind: 'no_wrong_bell' }, { kind: 'max_shots', shots: 4 }],
  reward: 'heal_team',
  intro: [
    'Un descansito en la capilla del cementerio Pokémon. Cuatro campanas con número y ni un fantasma dando la brasa.',
    'Tócalas en orden con siete disparos contados. La cuarta está escondida detrás del pilar pa comprobar si sabes hacer parábolas.',
  ],
  hint: 'Cada explosión hace sonar solo la campana más cercana. Para alcanzar la 4 detrás del pilar, tira un arco alto con paciencia.',
  outro: 'Qué concierto más majo, pareces el campanero del pueblo. Tu equipo se cura… y ahora prepárate pa verte tu propia cara.',
};

export const LEVEL_4_4: StoryLevelDef = {
  id: '4-4',
  chapter: 4,
  code: '4-4',
  title: 'Sala de espejos rotos',
  tagline: 'Copias de marca blanca de tu propio equipo. Y en la ronda 3 os barajo de sitio pa provocar fuego amigo.',
  biome: 'lavender_tower',
  timeOfDay: 'night',
  seed: 440505,
  turnTime: 45,
  terrain: {
    islands: [
      {
        points: [
          [180, 600], [340, 580], [520, 600], [700, 640], [880, 660], [1060, 630], [1200, 600],
          [1340, 630], [1520, 660], [1700, 640], [1880, 600], [2060, 580], [2220, 600],
        ],
      },
    ],
  },
  playerSpawns: [340, 440, 540, 260, 620],
  enemies: {
    name: 'Copias de Hacendado',
    color: '#C084FC',
    controller: 'ai_lv3',
    mirror: true,
    members: [
      { skinId: 'eeveeworm', x: 2060 },
      { skinId: 'eeveeworm', x: 1960 },
      { skinId: 'eeveeworm', x: 1860 },
      { skinId: 'eeveeworm', x: 2140 },
      { skinId: 'eeveeworm', x: 1780 },
    ],
  },
  objectives: [{ kind: 'eliminate' }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Os he fotocopiado en una copistería de barrio: mismas caras, mismas armas y la misma pinta de pringaos.' }] },
    {
      trigger: { round: 3 },
      actions: [
        { kind: 'swap_mirror' },
        { kind: 'banner', text: '¡CAMBIO DE LUGAR!', color: GHOST },
        { kind: 'say', text: '¡Baraja y reparte! Os cambio de sitio a todos. Como le dispares a tu propio colega me voy a mear de risa.' },
      ],
    },
  ],
  stars: [{ kind: 'no_friendly_fire' }, { kind: 'no_losses' }],
  reward: 'none',
  intro: [
    'La sala de espejos: peleáis contra vuestras copias de marca blanca. Por fin vais a sufrir lo pesaos que sois en persona.',
    'Mira el color del equipo antes de apretar el gatillo, porque en la ronda 3 os cambio las sillas.',
  ],
  hint: 'Tras el intercambio, comprueba siempre el color del nombre antes de disparar (rojo es tu equipo). Como tienen tus mismos tipos, explota las ventajas cruzadas.',
  outro: 'Todos mis espejos hechos añicos. Siete años de mala suerte… o hasta que te toque pagar la próxima declaración. Te espera El Doble.',
};

export const LEVEL_4_5: StoryLevelDef = {
  id: '4-5',
  chapter: 4,
  code: '4-5',
  title: 'El Doble',
  tagline: 'El fantasma okupa que te manga calcetines y botiquines de tu sombra: clones bomba, trueques de sitio y apagón total.',
  biome: 'lavender_tower',
  timeOfDay: 'night',
  seed: 450606,
  turnTime: 45,
  darkness: 260,
  terrain: {
    islands: [
      {
        points: [
          [180, 620], [340, 590], [520, 600], [700, 640], [880, 620], [1060, 580], [1240, 600],
          [1420, 640], [1600, 620], [1780, 580], [1960, 590], [2140, 620],
        ],
      },
    ],
    platforms: [{ x: 1240, y: 460, w: 190, h: 20 }],
  },
  playerSpawns: [320, 410, 500, 240, 580],
  enemies: {
    name: 'El Doble',
    color: '#581C87',
    controller: 'ai_lv3',
    ammo: { shadow_ball: 6, flamethrower: Infinity, iron_tail: Infinity, teleport: 2 },
    members: [
      { skinId: 'gengworm', name: 'Gengworm', x: 1800, hpMul: 2.2, boss: true },
      { skinId: 'gengworm', name: 'Sombra Okupa', x: 1600, hpMul: 0.3 },
      { skinId: 'gengworm', name: 'Sombra Okupa', x: 2000, hpMul: 0.3 },
      { skinId: 'gengworm', name: 'Sombra Okupa', x: 1240, fromY: 400, hpMul: 0.3, dormant: 'sombras' },
      { skinId: 'gengworm', name: 'Sombra Okupa', x: 1420, hpMul: 0.3, dormant: 'sombras' },
    ],
  },
  boss: {
    name: 'El Doble',
    phase2At: 0.6,
    phase3At: 0.3,
    shieldLabel: 'Solo el Gengworm auténtico brilla en la oscuridad',
    sproutHeal: 0,
  },
  objectives: [{ kind: 'defeat_boss' }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Lo cambiaron por un cable cutre y ahora okupa tu sombra pa mangarte calcetines y botiquines. Solo el real brilla; las sombras revientan.' }] },
    {
      trigger: { bossPhase: 2 },
      actions: [
        { kind: 'boss_swap' },
        { kind: 'banner', text: '¡INTERCAMBIO!', color: GHOST },
        { kind: 'say', text: '¡Ahora te cambia el sitio con uno de los tuyos en cada ronda! Más lío que una cena de Nochebuena con el cuñado.' },
      ],
    },
    {
      trigger: { bossPhase: 3 },
      actions: [
        { kind: 'darkness', radius: 120 },
        { kind: 'wake', group: 'sombras' },
        { kind: 'banner', text: '¡APAGÓN!', color: DANGER },
        { kind: 'say', text: '¡Saltaron los plomos del todo! Apagón total y más sombras okupas. Si brilla, dale duro; si no, corre.' },
      ],
    },
  ],
  stars: [{ kind: 'no_losses' }, { kind: 'win_by_round', round: 12 }],
  reward: 'recruit_boss',
  intro: [
    'El rey okupa de Torre Lavanda: vive sin pagar alquiler, te birla el botiquín de tu propia sombra y deja señuelos explosivos.',
    'Solo el auténtico brilla en la oscuridad. Las demás sombras son bombas con sonrisa cabrona.',
  ],
  hint: 'Las Sombras tienen poca vida pero explotan al caer: bájalas siempre de lejos. En fase 2 el jefe aparece donde estaba uno de tus gusanos, ten tiro listo.',
  outro: '¿¡Gengworm también se cambia de bando!? ¡Ni los muertos respetan mi contrato basura! Nos vemos en las Ruinas Viridian, pesados.',
};

export const CHAPTER_4_LEVELS: readonly StoryLevelDef[] = [LEVEL_4_1, LEVEL_4_2, LEVEL_4_3A, LEVEL_4_3B, LEVEL_4_4, LEVEL_4_5];
