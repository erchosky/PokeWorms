import type { StoryLevelDef } from './storyTypes';

/**
 * Capítulo 8 · Islas a la Deriva · «El archipiélago». The Collector has cut the islands loose.
 * The room's rule: portals between islands and a restless tide. See docs/modo-historia.md §12.
 */

const DANGER = '#F43F5E';
const SEA = '#38BDF8';

const CREW = { flamethrower: Infinity, seed_bomb: Infinity, iron_tail: Infinity, hydro_pump: 4, thunder: 2 } as const;

export const LEVEL_8_1: StoryLevelDef = {
  id: '8-1',
  chapter: 8,
  code: '8-1',
  title: 'Portales del chino',
  tagline: 'Islotes sueltos unidos por portales chapuceros. Cruza con todo el equipo sin ahogar a nadie.',
  biome: 'seafoam_islands',
  timeOfDay: 'night',
  weather: 'hail',
  seed: 810101,
  turnTime: 45,
  terrain: {
    islands: [
      { points: [[180, 620], [300, 600], [440, 610], [560, 650]], shore: 70 },
      { points: [[800, 720], [900, 690], [1000, 700]], shore: 60 },
      { points: [[1250, 700], [1350, 670], [1450, 690]], shore: 60 },
      { points: [[1750, 640], [1880, 600], [2020, 600], [2160, 630]], shore: 70 },
    ],
  },
  playerSpawns: [300, 360, 420, 240, 480, 520],
  enemies: {
    name: 'Grumetes sin Papeles',
    color: '#0369A1',
    controller: 'ai_lv2',
    ammo: CREW,
    members: [
      { skinId: 'psyduworm', name: 'Psydu el Mareao', x: 1900 },
      { skinId: 'zapworm', name: 'Zap el Polizón', x: 2080 },
    ],
  },
  props: [
    { id: 'p1', kind: 'portal', x: 520, pair: 'p2' },
    { id: 'p2', kind: 'portal', x: 860, pair: 'p1' },
    { id: 'p3', kind: 'portal', x: 960, pair: 'p4' },
    { id: 'p4', kind: 'portal', x: 1300, pair: 'p3' },
    { id: 'p5', kind: 'portal', x: 1420, pair: 'p6' },
    { id: 'p6', kind: 'portal', x: 1800, pair: 'p5' },
    { id: 'meta', kind: 'flag', x: 2000, label: 'Última isla' },
  ],
  objectives: [{ kind: 'reach_flag', count: 'all' }],
  twists: [
    {
      trigger: { round: 1 },
      actions: [
        { kind: 'tide', amplitude: 50 },
        { kind: 'say', text: 'El Coleccionista ha soltado las amarras del archipiélago y ha puesto portales de AliExpress. Encima sus grumetes cobran por tirarte al agua.' },
      ],
    },
  ],
  stars: [{ kind: 'no_losses' }, { kind: 'win_by_round', round: 6 }],
  reward: 'none',
  intro: [
    'Mi ex-jefe ha cortado las islas para especular con suelo marítimo. Por suerte, los portales chapuceros siguen en pie.',
    'Cruza con todo el equipo hasta la última isla sin dejarte a nadie atrás… que yo de abandonos laborales sé un rato.',
  ],
  hint: 'Cada islote tiene portal de llegada y de salida. Mueve un gusano por turno y no los apelotones en la misma roca o un petardazo los manda a hacer un Kenny.',
  outro: 'Todos sanos y salvos en la última isla sin pagar peaje. Ahora dime a la cara que no echabas de menos mis jaulas cutres.',
};

export const LEVEL_8_2: StoryLevelDef = {
  id: '8-2',
  chapter: 8,
  code: '8-2',
  title: 'Fardos a la deriva',
  tagline: 'Tres fardos de contrabando y dos cajas trampa flotando entre planeadoras y marea alta.',
  biome: 'seafoam_islands',
  timeOfDay: 'night',
  seed: 820202,
  turnTime: 45,
  terrain: {
    islands: [
      { points: [[180, 620], [320, 600], [480, 615], [600, 660]], shore: 70 },
      { points: [[780, 760], [880, 720], [1000, 730], [1100, 770]], shore: 60 },
      { points: [[1300, 760], [1400, 720], [1520, 730], [1620, 770]], shore: 60 },
      { points: [[1820, 650], [1940, 610], [2080, 620], [2200, 660]], shore: 70 },
    ],
  },
  playerSpawns: [320, 400, 480, 240, 540, 580],
  enemies: {
    name: 'Clan de la Ría',
    color: '#075985',
    controller: 'ai_lv3',
    ammo: CREW,
    members: [
      { skinId: 'greniworm', name: 'Greni el Fardos', x: 1460 },
      { skinId: 'amphaworm', name: 'Ampha el Vigía', x: 1960 },
      { skinId: 'blaziworm', name: 'Blazi el Lancha', x: 2100 },
    ],
  },
  props: [
    { id: 'p1', kind: 'portal', x: 560, pair: 'p2' },
    { id: 'p2', kind: 'portal', x: 1040, pair: 'p1' },
    { id: 'p3', kind: 'portal', x: 820, pair: 'p4' },
    { id: 'p4', kind: 'portal', x: 1880, pair: 'p3' },
  ],
  crates: [
    { x: 920, kind: 'ammo', weaponId: 'super_pokeball' },
    { x: 980, kind: 'trap' },
    { x: 1380, kind: 'medkit' },
    { x: 1560, kind: 'trap' },
    { x: 2160, kind: 'berry' },
  ],
  objectives: [{ kind: 'collect_crates', count: 3 }],
  twists: [
    {
      trigger: { round: 1 },
      actions: [
        { kind: 'tide', amplitude: 70 },
        { kind: 'say', text: 'Mercancía sin declarar del Coleccionista repartida por la ría. Tres cajas buenas y dos rellenas de pólvora pa los chivatos.' },
      ],
    },
  ],
  stars: [{ kind: 'collect_all' }, { kind: 'no_losses' }],
  reward: 'none',
  intro: [
    'El Coleccionista mueve contrabando por las islas como si esto fueran las rías bajas en los noventa.',
    'Recoge tres cajas buenas antes de que la marea se las trague, pero ojo: hay dos trampas y narcos vigilando.',
  ],
  hint: 'Las cajas trampa están pegadas a las buenas: entra siempre por el lado opuesto para no volar por los aires. Y corre, que la marea alta engulle los islotes bajos.',
  outro: 'Mercancía requisada sin Guardia Civil de por medio. ¿Ves? Ya parecemos los buenos de la peli… más o menos.',
};

export const LEVEL_8_3A: StoryLevelDef = {
  id: '8-3A',
  chapter: 8,
  code: '8-3A',
  title: 'Temporal pirata',
  tagline: 'Viento de cien con parte meteorológico amañado, marejada bestial y abordaje pirata.',
  branch: 'hard',
  biome: 'seafoam_islands',
  timeOfDay: 'night',
  weather: 'gale',
  seed: 830303,
  turnTime: 45,
  terrain: {
    islands: [
      { points: [[180, 580], [320, 550], [480, 560], [640, 600], [740, 700]], shore: 80 },
      { points: [[900, 820], [1050, 800], [1200, 790], [1350, 800], [1500, 820]], shore: 70 },
      { points: [[1660, 700], [1760, 600], [1920, 560], [2080, 570], [2200, 600]], shore: 80 },
    ],
  },
  playerSpawns: [320, 400, 480, 240, 560, 620],
  enemies: {
    name: 'Piratas de Lancha',
    color: '#1E3A8A',
    controller: 'ai_lv3',
    ammo: CREW,
    members: [
      { skinId: 'flygaworm', name: 'Flyga el Corsario', x: 1900 },
      { skinId: 'gompworm', name: 'Gomp el Tiburón', x: 2060 },
      { skinId: 'psyduworm', name: 'Psydu el Abordaje', x: 1200, dormant: 'abordaje' },
      { skinId: 'greniworm', name: 'Greni el Buzo', x: 1050, dormant: 'abordaje' },
    ],
  },
  objectives: [{ kind: 'eliminate' }],
  twists: [
    {
      trigger: { round: 1 },
      actions: [
        { kind: 'wind_cycle', values: [100, -100, 100, -100], lieAtRound: 3 },
        { kind: 'tide', amplitude: 80 },
        { kind: 'say', text: 'Temporal del copón. Encima el parte del viento lo redacta el Coleccionista, así que a partir de la ronda 3 te miente en toda la cara.' },
      ],
    },
    { trigger: { round: 4 }, actions: [{ kind: 'wake', group: 'abordaje' }, { kind: 'say', text: '¡Abordaje por el islote del centro! Salen del agua con más hambre que un estudiante a fin de mes.' }] },
  ],
  stars: [{ kind: 'drown_enemies', count: 2 }, { kind: 'no_losses' }],
  reward: { item: 'heavy_boots', label: 'Botas Pesadas para tu equipo' },
  intro: [
    'Se ha levantado la peor galerna del archipiélago y el hombre del tiempo está a sueldo del Coleccionista.',
    'Aprovecha las rachas de cien para mandarlos al fondo del mar antes de que te barran a ti como un toldo.',
  ],
  hint: 'Con viento de 100 a favor, cualquier golpe los manda a Canarias: dispara cuando sople hacia el mar a sus espaldas. Y recuerda que en la ronda 3 el indicador miente.',
  outro: 'Piratas a criar malvas con los Magikarp. Toma unas Botas Pesadas para que no salgas volando ni con poniente.',
};

export const LEVEL_8_3B: StoryLevelDef = {
  id: '8-3B',
  chapter: 8,
  code: '8-3B',
  title: 'El faro roto',
  tagline: 'Tres campanas en islas distintas y siete tiros contados. Los portales te ahorran el nado.',
  branch: 'easy',
  biome: 'seafoam_islands',
  timeOfDay: 'dawn',
  seed: 830404,
  turnTime: 60,
  untimed: true,
  terrain: {
    islands: [
      { points: [[180, 620], [320, 600], [480, 615], [620, 650]], shore: 70 },
      { points: [[860, 760], [960, 730], [1060, 760]], shore: 60 },
      { points: [[1300, 740], [1400, 710], [1500, 740]], shore: 60 },
      { points: [[1760, 680], [1880, 650], [2000, 660], [2120, 690]], shore: 70 },
    ],
  },
  playerSpawns: [320, 400, 480, 240, 540, 580],
  playerAmmo: { seed_bomb: 3, hydro_pump: 2, shadow_ball: 2, vine_whip: 2 },
  defeatOnNoAmmo: true,
  initialWind: 0,
  props: [
    { id: 'p1', kind: 'portal', x: 580, pair: 'p2' },
    { id: 'p2', kind: 'portal', x: 900, pair: 'p1' },
    { id: 'c1', kind: 'bell', x: 1400, order: 1 },
    { id: 'c2', kind: 'bell', x: 960, order: 2 },
    { id: 'c3', kind: 'bell', x: 1940, order: 3 },
  ],
  objectives: [{ kind: 'ring_bells' }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Las campanas del viejo faro avisaban de galerna antes de que mi ex-jefe lo privatizara. Tócalas en orden y nos dan un respiro.' }] },
  ],
  stars: [{ kind: 'no_wrong_bell' }, { kind: 'max_shots', shots: 5 }],
  reward: 'heal_team',
  intro: [
    'Tres campanas oxidadas en tres islas distintas; la segunda está pegadita a la salida de un portal.',
    'Tienes siete disparos y dos látigos. Afina el pulso, que si fallas el orden toca empezar de cero.',
  ],
  hint: 'La campana 1 cae en el segundo islote con un arco largo desde tu orilla. Luego cruza el portal para darle de cerca a la 2 y remata la 3 desde allí.',
  outro: 'El faro vuelve a sonar y tu equipo se cura con el meneíto de las olas. A mí me sigue pitando la cabeza.',
};

export const LEVEL_8_4: StoryLevelDef = {
  id: '8-4',
  chapter: 8,
  code: '8-4',
  title: 'Bombas en la bahía',
  tagline: 'Cuatro bombas con cuenta atrás repartidas por los islotes. Una duerme en tu propia playa.',
  biome: 'seafoam_islands',
  timeOfDay: 'night',
  seed: 840505,
  turnTime: 45,
  terrain: {
    islands: [
      { points: [[180, 620], [320, 590], [480, 600], [640, 640]], shore: 70 },
      { points: [[880, 760], [980, 730], [1080, 760]], shore: 50 },
      { points: [[1300, 700], [1420, 660], [1540, 680], [1640, 720]], shore: 60 },
      { points: [[1820, 640], [1940, 600], [2080, 610], [2200, 650]], shore: 70 },
    ],
  },
  playerSpawns: [320, 400, 480, 240, 560, 600],
  enemies: {
    name: 'Artilleros de Contrabando',
    color: '#1D4ED8',
    controller: 'ai_lv3',
    ammo: CREW,
    members: [
      { skinId: 'greniworm', name: 'Greni el Mecha', x: 1440 },
      { skinId: 'zapworm', name: 'Zap el Chispas', x: 1960 },
      { skinId: 'flygaworm', name: 'Flyga el Mortero', x: 2100 },
    ],
  },
  props: [
    { id: 'b1', kind: 'bomb', x: 980, timer: 4 },
    { id: 'b2', kind: 'bomb', x: 1520, timer: 3 },
    { id: 'b3', kind: 'bomb', x: 2020, timer: 5 },
    { id: 'b4', kind: 'bomb', x: 560, timer: 6 },
  ],
  objectives: [{ kind: 'eliminate' }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'tide', amplitude: 40 }, { kind: 'say', text: 'Bombas flotantes con temporizador por toda la bahía. Ojo, que hay una en tu isla: en seis rondas te despierta sin café.' }] },
  ],
  stars: [{ kind: 'bomb_kos', count: 2 }, { kind: 'win_by_round', round: 9 }],
  reward: 'none',
  intro: [
    'El Coleccionista ha sembrado la bahía de bombas marinas caducadas compradas al peso en un desguace.',
    'Cada una tiene su cuenta atrás: si le pegas un tiro a la que tiene un rival al lado, ahorras pólvora y turnos.',
  ],
  hint: 'Disparar a una bomba junto a un enemigo la detona al instante con un radio bestial. Y saca a tu equipo de la bomba de tu isla antes de que expire la ronda 6.',
  outro: 'Menuda mascletà marítima has montado. El Almirante se acaba de enterar y viene echando espuma por la lengua.',
};

export const LEVEL_8_5: StoryLevelDef = {
  id: '8-5',
  chapter: 8,
  code: '8-5',
  title: 'El Almirante',
  tagline: 'Rana ninja de narcolancha, bufanda de lengua asquerosa, bombas y tsunami final.',
  biome: 'seafoam_islands',
  timeOfDay: 'night',
  weather: 'rain',
  seed: 850606,
  turnTime: 45,
  terrain: {
    islands: [
      { points: [[180, 610], [320, 590], [480, 600], [620, 640]], shore: 80 },
      { points: [[860, 700], [980, 650], [1120, 640], [1260, 670]], shore: 70 },
      { points: [[1480, 690], [1580, 640], [1700, 630], [1800, 660]], shore: 70 },
      { points: [[1960, 640], [2060, 600], [2160, 610], [2240, 640]], shore: 60 },
    ],
  },
  playerSpawns: [300, 380, 460, 220, 540, 600],
  enemies: {
    name: 'El Almirante',
    color: '#1E40AF',
    controller: 'ai_lv4',
    ammo: { hydro_pump: Infinity, flamethrower: Infinity, iron_tail: Infinity, thunder: 2, rolling_voltorb: 1 },
    members: [
      { skinId: 'greniworm', name: 'El Almirante', x: 1700, hpMul: 2.5, boss: true },
      { skinId: 'psyduworm', name: 'Grumete Psydu', x: 1120, hpMul: 0.6 },
      { skinId: 'amphaworm', name: 'Vigía Ampha', x: 2100, hpMul: 0.6 },
    ],
  },
  props: [
    { id: 'b1', kind: 'bomb', x: 980, timer: 2, hidden: true },
    { id: 'b2', kind: 'bomb', x: 1580, timer: 2, hidden: true },
    { id: 'b3', kind: 'bomb', x: 460, timer: 3, hidden: true },
  ],
  boss: {
    name: 'El Almirante',
    phase2At: 0.66,
    phase3At: 0.33,
    shieldLabel: 'Salta entre islas cada turno: las burbujas marcan su destino',
    sproutHeal: 0,
  },
  objectives: [{ kind: 'defeat_boss' }],
  twists: [
    {
      trigger: { round: 1 },
      actions: [
        { kind: 'boss_hop', spots: [1120, 1700, 2060, 980] },
        { kind: 'tide', amplitude: 40 },
        { kind: 'say', text: 'El Almirante, el capo de las planeadoras del Coleccionista. Va saltando de isla en isla con esa lengua-bufanda mugrienta; Planta y Eléctrico le fríen.' },
      ],
    },
    {
      trigger: { bossPhase: 2 },
      actions: [
        { kind: 'activate_props', ids: ['b1', 'b2', 'b3'] },
        { kind: 'banner', text: '¡MASCLETÀ DE BOMBAS EN EL ARCHIPIÉLAGO!', color: DANGER },
        { kind: 'say', text: '¡El cabrón ha tirado fardos-bomba por todas las islas, incluida la tuya! Revienta la tuya antes de que te haga puré.' },
      ],
    },
    {
      trigger: { bossPhase: 3 },
      actions: [
        { kind: 'water_rise', perRound: 30, maxLevel: 540 },
        { kind: 'wild_wind' },
        { kind: 'banner', text: '¡TSUNAMI Y VIENTO LOCO!', color: SEA },
        { kind: 'say', text: '¡Puta rana, ha soltado un tsunami y viento huracanado porque no sabe perder! Bueno… la verdad es que me recuerda un poco a mí.' },
      ],
    },
  ],
  stars: [{ kind: 'no_losses' }, { kind: 'win_by_round', round: 12 }],
  reward: 'recruit_boss',
  intro: [
    'El Almirante controla el contrabando del archipiélago a lomos de lancha rápida y chulería ninja.',
    'Salta de isla en isla, pero las burbujas en el agua delatan dónde va a caer el muy flipao.',
  ],
  hint: 'Fíjate en las burbujas para predecir su próxima isla y dale con Planta o Eléctrico. En la fase 2, despeja o huye de la bomba en tu isla antes de que reviente.',
  outro: 'El Almirante hunde su narcolancha y se apunta a nuestra revuelta. Rumbo al Volcán Helado: ponte rebeca, que mi ex-jefe se ha venido arriba.',
};

export const CHAPTER_8_LEVELS: readonly StoryLevelDef[] = [LEVEL_8_1, LEVEL_8_2, LEVEL_8_3A, LEVEL_8_3B, LEVEL_8_4, LEVEL_8_5];
