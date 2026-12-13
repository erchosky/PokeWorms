import type { StoryLevelDef } from './storyTypes';

/**
 * Capítulo 2 · Islas Espuma · «La marea». The room's rule: the tide goes up and down every round
 * and the wind is strong. Gloomworm is intrigued and starts betting against you.
 * See docs/modo-historia.md §6.
 */

const DANGER = '#F43F5E';
const SEA = '#38BDF8';

export const LEVEL_2_1: StoryLevelDef = {
  id: '2-1',
  chapter: 2,
  code: '2-1',
  title: 'Bajamar de estraperlo',
  tagline: 'Mi parque acuático ilegal sin licencia de Costas: baja la marea y corre a por el botiquín antes de tragar sal.',
  biome: 'seafoam_islands',
  timeOfDay: 'dawn',
  weather: 'rain',
  seed: 210101,
  turnTime: 45,
  terrain: {
    islands: [
      { points: [[180, 560], [260, 600], [380, 610], [520, 600], [640, 640], [700, 700]], shore: 90 },
      { points: [[780, 948], [860, 944], [920, 950]], shore: 50 },
      { points: [[1000, 700], [1080, 650], [1200, 630], [1320, 650], [1400, 700]], shore: 90 },
      { points: [[1490, 950], [1570, 944], [1640, 950]], shore: 50 },
      { points: [[1730, 690], [1820, 600], [1960, 580], [2100, 600], [2200, 560]], shore: 90 },
    ],
  },
  playerSpawns: [300, 400, 520, 240, 600],
  enemies: {
    name: 'Chiringuiteros del Arrecife',
    color: '#0EA5E9',
    controller: 'ai_lv2',
    ammo: { flamethrower: Infinity, seed_bomb: Infinity, iron_tail: Infinity, hydro_pump: 6, thunder: 2 },
    members: [
      { skinId: 'psyduworm', name: 'Psydu el Insolao', x: 1200 },
      { skinId: 'greniworm', name: 'Greni el Surfista', x: 1860 },
      { skinId: 'zapworm', name: 'Zap el Calambrazo', x: 2060 },
    ],
  },
  crates: [
    { x: 860, kind: 'medkit' },
    { x: 1570, kind: 'medkit' },
  ],
  objectives: [{ kind: 'eliminate' }],
  twists: [
    {
      trigger: { round: 1 },
      actions: [
        { kind: 'tide', amplitude: 60 },
        { kind: 'say', text: 'Bienvenidos a mi parque acuático sin permiso de Costas ni socorrista. Hay botiquines en la arena… si no os ahogáis antes.' },
      ],
    },
    {
      trigger: { round: 3 },
      actions: [
        { kind: 'tide', amplitude: 95, startHigh: true },
        { kind: 'banner', text: '¡LA MAREA VUELVE ANTES!', color: SEA },
        { kind: 'say', text: 'Uy, la marea vuelve antes de lo que decía mi AEMET pirata. Culpa del cambio climático… o de este botoncito.' },
      ],
    },
  ],
  stars: [{ kind: 'collect_all' }, { kind: 'win_by_round', round: 9 }],
  reward: 'none',
  intro: [
    '¿Os mola mi chiringuito clandestino en Islas Espuma? Cero socorristas, tumbonas a 40 pavos y marea trucada a dedo.',
    'Hay dos botiquines en los bancos de arena: con bajamar llegas en chanclas; con pleamar aprendes a respirar agua salada.',
  ],
  hint: 'Mira el aviso de marea arriba a la derecha antes de hacer el dominguero: cruza a por los botiquines solo cuando vaya a tocar bajamar.',
  outro: 'Ni un calambre ni un ahogamiento. Qué aburrimiento de bañistas, a ver si os despejáis en el faro.',
};

export const LEVEL_2_2: StoryLevelDef = {
  id: '2-2',
  chapter: 2,
  code: '2-2',
  title: 'El faro sin licencia',
  tagline: 'Sube a encender mi faro pirata… y prepárate para la redada de pesados que vienen del mar.',
  biome: 'seafoam_islands',
  timeOfDay: 'night',
  seed: 220202,
  turnTime: 45,
  terrain: {
    islands: [
      {
        points: [
          [200, 640], [320, 600], [480, 610], [640, 640], [800, 660], [960, 650], [1080, 620],
          [1130, 520], [1160, 400], [1185, 322], [1215, 322], [1240, 400], [1270, 520], [1320, 620],
          [1440, 650], [1600, 660], [1760, 640], [1900, 610], [2060, 600], [2200, 640],
        ],
      },
    ],
    platforms: [
      { x: 1070, y: 470, w: 90, h: 16 },
      { x: 1330, y: 470, w: 90, h: 16 },
    ],
    rocks: [{ x: 1200, y: 430, r: 26 }],
  },
  playerSpawns: [380, 470, 560, 300, 640],
  enemies: {
    name: 'Fareros sin Contrato',
    color: '#0369A1',
    controller: 'ai_lv2',
    ammo: { flamethrower: Infinity, seed_bomb: Infinity, iron_tail: Infinity, hydro_pump: 4, thunder: 1 },
    members: [
      { skinId: 'psyduworm', name: 'Psydu el Vigía', x: 1600 },
      { skinId: 'blaziworm', name: 'Blazi el Mechero', x: 1760 },
      { skinId: 'amphaworm', name: 'Ampha el Bombilla', x: 1900 },
      { skinId: 'greniworm', name: 'Greni de Asalto', x: 2120, dormant: 'mar' },
      { skinId: 'psyduworm', name: 'Psydu de Asalto', x: 250, dormant: 'mar' },
    ],
  },
  props: [{ id: 'faro', kind: 'flag', x: 1200, fromY: 250, label: 'Faro pirata' }],
  objectives: [{ kind: 'reach_flag', count: 1 }, { kind: 'eliminate' }],
  twists: [
    {
      trigger: { round: 1 },
      actions: [
        { kind: 'tide', amplitude: 40 },
        { kind: 'say', text: 'El faro está apagado pa no llamar a la Guardia Civil del mar. Como lo enciendas, te cae media costa encima.' },
      ],
    },
    {
      trigger: { flagsReached: 1 },
      actions: [
        { kind: 'banner', text: '¡OLEADA DEL MAR!', color: DANGER },
        { kind: 'say', text: '¡Chivato de mierda, ya me has encendido el faro! Ahora vienen mis chicos desde las dos orillas a darte las gracias.' },
        { kind: 'wake', group: 'mar' },
      ],
    },
    {
      trigger: { round: 6 },
      actions: [
        { kind: 'say', text: 'Oye, que mis colegas del mar ya se cansaron de hacer botellón en la barca. ¡Al abordaje, pandilla!' },
        { kind: 'wake', group: 'mar' },
      ],
    },
  ],
  stars: [{ kind: 'no_losses' }, { kind: 'win_by_round', round: 10 }],
  reward: 'none',
  intro: [
    'Este faro lleva sin mantenimiento desde que Ampha curraba aquí en negro. La escalera está rota: tira de Látigo Cepa o vigas.',
    'Enciéndelo si tienes narices, que en cuanto salte el foco te llegan los seguratas del embarcadero por ambos lados.',
  ],
  hint: 'Limpia la orilla antes de tocar el faro o te harán un bocadillo: la oleada sale por los dos extremos del mapa. Usa las repisas intermedias de escalón.',
  outro: 'Muy bonito el faro, parece la feria de Benidorm. Ya te bajaré el plomo en cuanto te des la vuelta.',
};

export const LEVEL_2_3A: StoryLevelDef = {
  id: '2-3A',
  chapter: 2,
  code: '2-3A',
  title: 'Témpanos de garrafón',
  tagline: 'Cruza los bloques de hielo hasta la isla con TODO el equipo. El viento cambia y no hay seguro médico.',
  branch: 'hard',
  biome: 'seafoam_islands',
  timeOfDay: 'day',
  weather: 'hail',
  seed: 230303,
  turnTime: 45,
  terrain: {
    islands: [
      { points: [[180, 600], [300, 580], [460, 600], [600, 640]], shore: 80 },
      { points: [[1760, 640], [1880, 600], [2020, 590], [2180, 620]], shore: 80 },
    ],
    platforms: [
      { x: 770, y: 905, w: 130, h: 24, ice: true },
      { x: 960, y: 890, w: 120, h: 24, ice: true },
      { x: 1160, y: 900, w: 120, h: 24, ice: true },
      { x: 1360, y: 885, w: 120, h: 24, ice: true },
      { x: 1560, y: 900, w: 130, h: 24, ice: true },
    ],
  },
  playerSpawns: [300, 380, 460, 230, 530],
  enemies: {
    name: 'Francotiradores del Frío',
    color: '#1D4ED8',
    controller: 'ai_lv2',
    ammo: { flamethrower: Infinity, seed_bomb: Infinity, hydro_pump: 3, thunder: 2 },
    members: [
      { skinId: 'zapworm', name: 'Zap el Calambres', x: 1900 },
      { skinId: 'psyduworm', name: 'Psydu el Enantyum', x: 2100 },
    ],
  },
  props: [{ id: 'isla', kind: 'flag', x: 1990, label: 'Isla seca' }],
  objectives: [{ kind: 'reach_flag', count: 'all' }],
  twists: [
    {
      trigger: { round: 1 },
      actions: [
        { kind: 'wind_cycle', values: [70, -70] },
        { kind: 'tide', amplitude: 40 },
        { kind: 'say', text: 'Mi circuito de Humor Amarillo sin seguro de accidentes: hielo de garrafón, viento loco y dos tiradores al fondo.' },
      ],
    },
    { trigger: { round: 4 }, actions: [{ kind: 'say', text: '¿Oyes ese crujido? No son tus rodillas, son los témpanos. Cada pepinazo los deja más finos que un billete de cinco.' }] },
  ],
  stars: [{ kind: 'no_losses' }, { kind: 'win_by_round', round: 6 }],
  reward: { item: 'air_balloon', label: 'Globo de feria para tu equipo (salva de ahogarse una vez)' },
  intro: [
    'Cruza los témpanos hasta la isla lejana con todo el escuadrón. Como te dejes a uno atrás, que lo recoja Salvamento Marítimo.',
    'El hielo resbala que da gusto y el viento vira cada ronda. Yo aquí apostando cubatas a quién se abre la crisma primero.',
  ],
  hint: 'El viento de la ronda siguiente sale anunciado arriba a la derecha: salta cuando sople a favor y tiende Vigas entre témpanos para no patinar al agua.',
  outro: 'Habéis llegado enteros, qué decepción pa mis apuestas. Toma un Globo de feria, a ver cuánto tardáis en pincharlo.',
};

export const LEVEL_2_3B: StoryLevelDef = {
  id: '2-3B',
  chapter: 2,
  code: '2-3B',
  title: 'Pesca furtiva',
  tagline: 'Tres cajas caídas de un pesquero y cero licencia de pesca. Pilla al menos dos antes de que se las trague el mar.',
  branch: 'easy',
  biome: 'seafoam_islands',
  timeOfDay: 'day',
  seed: 230404,
  turnTime: 60,
  untimed: true,
  terrain: {
    islands: [
      { points: [[200, 620], [340, 600], [500, 615], [640, 650]], shore: 90 },
      { points: [[900, 930], [960, 924], [1020, 930]], shore: 40 },
      { points: [[1300, 925], [1360, 918], [1420, 925]], shore: 40 },
      { points: [[1700, 930], [1760, 922], [1820, 930]], shore: 40 },
      { points: [[2000, 680], [2120, 640], [2250, 660]], shore: 80 },
    ],
  },
  playerSpawns: [340, 420, 500, 260, 560],
  playerAmmo: { vine_whip: Infinity, rock_girder: 3, teleport: 1 },
  initialWind: 0,
  roundLimit: 6,
  crates: [
    { x: 960, kind: 'berry' },
    { x: 1360, kind: 'ammo', weaponId: 'super_pokeball' },
    { x: 1760, kind: 'medkit' },
  ],
  objectives: [{ kind: 'collect_crates', count: 2 }],
  twists: [
    {
      trigger: { round: 1 },
      actions: [
        { kind: 'water_rise', perRound: 16, maxLevel: 860 },
        { kind: 'say', text: 'Tres cajas sin declarar encima de las rocas y la marea subiendo. Coge dos sin hacer el ridículo y os dejo echar la siesta.' },
      ],
    },
  ],
  stars: [{ kind: 'collect_all' }, { kind: 'win_by_round', round: 4 }],
  reward: 'heal_team',
  intro: [
    'Tarde de pesca furtiva sin licencia de la cofradía: nada de cañas, aquí se tira de Látigo Cepa, vigas y fe en Dios.',
    'Saca dos cajas de las rocas antes de que el Atlántico se las trague y tu equipo recupera vida en la toalla.',
  ],
  hint: 'Engancha el Látigo Cepa en los islotes y balancéate como Tarzán de pueblo. Las Vigas te sirven de pasarela entre roca y roca antes de que suba el agua.',
  outro: 'Buen botín, marineros de agua dulce. Pegaros una siesta rápida, que en el Vendaval os voy a despeinar las ideas.',
};

export const LEVEL_2_4: StoryLevelDef = {
  id: '2-4',
  chapter: 2,
  code: '2-4',
  title: 'Vendaval trucado',
  tagline: 'Levante de Tarifa a 100 por hora cambiando cada ronda. Mi parte del tiempo es casi igual de fiable que un político.',
  biome: 'seafoam_islands',
  timeOfDay: 'day',
  weather: 'gale',
  seed: 240505,
  turnTime: 45,
  terrain: {
    islands: [
      { points: [[180, 560], [300, 530], [460, 540], [600, 580], [700, 700]], shore: 80 },
      { points: [[820, 860], [950, 900], [1200, 910], [1450, 900], [1580, 860]], shore: 60 },
      { points: [[1700, 700], [1800, 560], [1960, 530], [2120, 540], [2220, 580]], shore: 80 },
    ],
  },
  playerSpawns: [320, 420, 520, 250, 580],
  enemies: {
    name: 'Cazavientos del Levante',
    color: '#6366F1',
    controller: 'ai_lv3',
    ammo: { flamethrower: Infinity, seed_bomb: Infinity, iron_tail: Infinity, hydro_pump: 4, thunder: 2, draco_meteor: 1 },
    members: [
      { skinId: 'flygaworm', name: 'Flyga el Sin-Mega', x: 1850 },
      { skinId: 'zapworm', name: 'Zap Hora-Punta', x: 1990 },
      { skinId: 'amphaworm', name: 'Ampha el Pelao', x: 2110 },
    ],
  },
  objectives: [{ kind: 'eliminate' }],
  twists: [
    {
      trigger: { round: 1 },
      actions: [
        { kind: 'wind_cycle', values: [100, -100], lieAtRound: 4 },
        { kind: 'say', text: 'Levante a 100 a tope de power. Te canto el viento de la ronda siguiente porque soy un cielo. Fíate de mí, chaval.' },
      ],
    },
    { trigger: { round: 6 }, actions: [{ kind: 'say', text: 'Última hora: me inventé el parte meteorológico como en la tele. ¿De verdad te creías a un tío con bandana sucia?' }] },
  ],
  stars: [{ kind: 'win_by_round', round: 10 }, { kind: 'drown_enemies', count: 2 }],
  reward: 'none',
  intro: [
    'Hoy sopla un vendaval que te vuela hasta la peluca: cien de viento dando bandazos de un lado al otro del acantilado.',
    'Te voy a chivar la previsión de cada ronda. Palabra de hombre del tiempo con el título sacado en una tómbola.',
  ],
  hint: 'Aprovecha el viento a 100 a favor para mandar a los rivales al mar de un guantazo. Y no pongas la mano en el fuego por el parte en la ronda 4.',
  outro: 'Has aguantado el vendaval sin salir volando a Baleares. A ver si aguantas a mi bicho marino cabreado.',
};

export const LEVEL_2_5: StoryLevelDef = {
  id: '2-5',
  chapter: 2,
  code: '2-5',
  title: 'La Serpiente de la Marea',
  tagline: 'Seis años haciendo Salpicadura de Magikarp le dejaron un trauma serio: salta islas, monta remolinos y suelta un tsunami.',
  biome: 'seafoam_islands',
  timeOfDay: 'dawn',
  weather: 'rain',
  seed: 250606,
  turnTime: 45,
  terrain: {
    islands: [
      { points: [[180, 600], [300, 580], [460, 590], [620, 630]], shore: 90 },
      { points: [[900, 700], [1000, 640], [1150, 620], [1300, 640], [1400, 700]], shore: 90 },
      { points: [[1680, 690], [1780, 620], [1900, 600], [2040, 610], [2160, 650]], shore: 90 },
    ],
  },
  playerSpawns: [300, 380, 460, 220, 540],
  enemies: {
    name: 'La Serpiente de la Marea',
    color: '#1E40AF',
    controller: 'ai_lv3',
    ammo: { hydro_pump: Infinity, flamethrower: Infinity, iron_tail: Infinity, thunder: 2 },
    members: [
      { skinId: 'gyaraworm', name: 'Gyaraworm', x: 1900, hpMul: 2.3, boss: true },
      { skinId: 'greniworm', name: 'Greni Rémora', x: 1150, hpMul: 0.6, dormant: 'remoras' },
      { skinId: 'psyduworm', name: 'Psydu Rémora', x: 1780, hpMul: 0.6, dormant: 'remoras' },
    ],
  },
  boss: {
    name: 'Serpiente de la Marea',
    phase2At: 0.66,
    phase3At: 0.33,
    shieldLabel: 'Salta de isla en isla: las burbujas marcan su destino',
    sproutHeal: 0,
  },
  objectives: [{ kind: 'defeat_boss' }],
  twists: [
    {
      trigger: { round: 1 },
      actions: [
        { kind: 'boss_hop', spots: [1150, 1900, 1000, 2040] },
        { kind: 'tide', amplitude: 40 },
        { kind: 'say', text: 'Seis años tragando burlas de Magikarp y ahora lleva bazooka. Las burbujas marcan a qué isla salta. Planta y Eléctrico le pican.' },
      ],
    },
    {
      trigger: { bossPhase: 2 },
      actions: [
        { kind: 'tide', amplitude: 85 },
        { kind: 'wake', group: 'remoras' },
        { kind: 'banner', text: '¡REMOLINOS Y RÉMORAS!', color: SEA },
        { kind: 'say', text: '¡Le habéis pisado la toalla! Se ha puesto en modo bañista cabreado de agosto: marea loca y rémoras al ataque.' },
      ],
    },
    {
      trigger: { bossPhase: 3 },
      actions: [
        { kind: 'water_rise', perRound: 28, maxLevel: 560 },
        { kind: 'wild_wind' },
        { kind: 'banner', text: '¡TSUNAMI!', color: DANGER },
        { kind: 'say', text: '¡¿YA NO SE PUEDE AHOGAR A NADIE EN PAZ?! ¡CREÍA QUE ESTO ERA UN MAR LIBRE! ¡Tsunami y viento loco pa todos!' },
      ],
    },
  ],
  stars: [{ kind: 'no_losses' }, { kind: 'win_by_round', round: 12 }],
  reward: 'recruit_boss',
  intro: [
    'Os presento a la Serpiente: seis años haciendo Salpicadura de Magikarp y cero sesiones de terapia. Tiene una mala hostia oceánica.',
    'Salta de isla en isla cada ronda sin parar quieto. Apunta a donde salen las burbujas, no a donde estaba hace un segundo.',
  ],
  hint: 'Las burbujas avisan de la isla a la que saltará en la próxima ronda: prepara el ángulo o colócate cerca. Trueno y Bomba Germen le dejan frito.',
  outro: '¿¡Otra vez me levantas al jefe!? ¡Si le tenía pagao un año de psicólogo en vales de chiringuito! Vais a arder en el Volcán Canela.',
};

export const CHAPTER_2_LEVELS: readonly StoryLevelDef[] = [LEVEL_2_1, LEVEL_2_2, LEVEL_2_3A, LEVEL_2_3B, LEVEL_2_4, LEVEL_2_5];
