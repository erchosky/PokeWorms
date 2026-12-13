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
  title: 'El Notario y el acta',
  tagline: 'Escolta al Notario hasta la salida antes de que el gas tóxico se coma el expediente.',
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
  captives: [{ skinId: 'eeveeworm', name: 'El Notario', x: 420, hpMul: 0.6, vip: true, joinsRoster: false }],
  enemies: {
    name: 'Cobradores del Frac',
    color: '#7E22CE',
    controller: 'ai_lv3',
    ammo: COLLECTORS,
    members: [
      { skinId: 'sylveworm', name: 'Sylve la Embargadora', x: 1100, fromY: 400 },
      { skinId: 'lucaworm', name: 'Luca el Moroso', x: 1600 },
      { skinId: 'snorworm', name: 'Snor el Portero', x: 1900 },
    ],
  },
  props: [{ id: 'salida', kind: 'flag', x: 2080, label: 'Salida segura' }],
  objectives: [{ kind: 'escort' }],
  twists: [
    {
      trigger: { round: 1 },
      actions: [
        { kind: 'gas_rise', perRound: 26, maxLevel: 420, damage: 9 },
        { kind: 'say', text: 'Sí, chaval, he cambiao de bando: el Coleccionista me tenía de falso autónomo sin Seguridad Social. Saca al Notario antes de que el gas lo deje tieso.' },
      ],
    },
    { trigger: { round: 4 }, actions: [{ kind: 'say', text: 'El gas sube que da gusto. La pradera ya no huele a campo, huele a vertedero ilegal y a factura sin IVA del Coleccionista.' }] },
  ],
  stars: [{ kind: 'vip_hp', hp: 40 }, { kind: 'no_gas_damage' }],
  reward: 'none',
  intro: [
    'Soy Gloomworm, ahora en tu bando y con carné sindical: mi ex-jefe me explotaba en B y toca venganza.',
    'Escolta a este Notario hasta la salida para levantar acta contra el Coleccionista antes de que suba el gas.',
  ],
  hint: 'El Notario aguanta menos que un autónomo en enero: muévelo en su turno sin disparar y que el resto limpie la ruta. El gas sube desde abajo, así que tira por lo alto.',
  outro: 'Acta notarial firmada y sellada. Dice el Notario que el Coleccionista nos guarda en vitrinas como cromos de lujo. Qué puto enfermo.',
};

export const LEVEL_7_2: StoryLevelDef = {
  id: '7-2',
  chapter: 7,
  code: '7-2',
  title: 'Niebla de vertedero',
  tagline: 'Fumigación ilegal, gas morado y cajas en el fondo con trampa de gestoría.',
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
    name: 'Fumigadores en B',
    color: '#86198F',
    controller: 'ai_lv3',
    ammo: COLLECTORS,
    members: [
      { skinId: 'gardeworm', name: 'Garde la Fina', x: 1600 },
      { skinId: 'scizoworm', name: 'Scizo el Recortes', x: 1800 },
      { skinId: 'snorworm', name: 'Snor el Siestas', x: 2000 },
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
        { kind: 'say', text: '¡Ala, a fumigar sin mascarilla ni permiso de Sanidad! Abajo hay cuatro cajas: dos curan y dos son sobres bomba del departamento de morosos.' },
      ],
    },
  ],
  stars: [{ kind: 'no_gas_damage' }, { kind: 'win_by_round', round: 9 }],
  reward: 'none',
  intro: [
    'El Coleccionista ha soltado gas de garrafón para echarnos de la pradera como si fuéramos okupas sin contrato.',
    'El valle se va a llenar de niebla tóxica en dos rondas: pelea desde las laderas o acabarás tosiendo píxeles.',
  ],
  hint: 'Baja a por los botiquines solo en las rondas 1 y 2 antes de que suba el gas. Ojo con el timo: de izquierda a derecha van alternando, bueno, trampa, bueno y trampa.',
  outro: 'Fumigadores despejados. Mis pulmones te lo agradecen… bueno, los que me dejó el humo de diez años currando para ese cabrón.',
};

export const LEVEL_7_3A: StoryLevelDef = {
  id: '7-3A',
  chapter: 7,
  code: '7-3A',
  title: 'Asedio de cobradores',
  tagline: 'Seis rondas en lo alto de la colina mientras te llueven embargos por los dos flancos.',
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
    name: 'Desokupas del Jefe',
    color: '#6B21A8',
    controller: 'ai_lv3',
    ammo: COLLECTORS,
    members: [
      { skinId: 'lucaworm', name: 'Luca el Chulo', x: 300 },
      { skinId: 'scizoworm', name: 'Scizo el ERE', x: 2000 },
      { skinId: 'snorworm', name: 'Snor el Tapón', x: 2100 },
      { skinId: 'blaziworm', name: 'Blazi el Cobrador', x: 250, dormant: 'w2' },
      { skinId: 'machworm', name: 'Macho el Portero', x: 2150, dormant: 'w2' },
      { skinId: 'sylveworm', name: 'Sylve la Psicópata', x: 400, dormant: 'w3' },
      { skinId: 'gardeworm', name: 'Garde la Letrada', x: 1900, dormant: 'w3' },
    ],
  },
  objectives: [{ kind: 'survive', rounds: 6 }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Nos han rodeado como si debiéramos seis meses de comunidad. Aguanta seis rondas en la colina y se piran a fichar.' }] },
    { trigger: { round: 3 }, actions: [{ kind: 'wake', group: 'w2' }, { kind: 'say', text: 'Segunda oleada por los dos lados. Mira qué puntualidad: para pagar nóminas no corren tanto.' }] },
    { trigger: { round: 5 }, actions: [{ kind: 'wake', group: 'w3' }, { kind: 'say', text: 'Última oleada de matones con corbata. Aguanta un suspiro más, que ya casi suena la campana.' }] },
  ],
  stars: [{ kind: 'no_losses' }, { kind: 'min_hp', hp: 30 }],
  reward: { item: 'focus_sash', label: 'Banda Focus para tu equipo' },
  intro: [
    'Estáis arriba del cerro y vienen los cobradores del Coleccionista por izquierda y derecha con ganas de desahucio.',
    'No hace falta barrerlos a todos: con seguir respirando seis rondas se quedan sin horas extra y se largan.',
  ],
  hint: 'Atrinchérate detrás de la roca dura del centro como Randy Marsh en un parking. En vez de ir a matar, empuja al agua a los que intenten trepar por las laderas.',
  outro: 'Seis rondas aguantando el chaparrón sin ceder un metro. Toma esta Banda Focus: aguanta hostias mejor que mi antiguo convenio.',
};

export const LEVEL_7_3B: StoryLevelDef = {
  id: '7-3B',
  chapter: 7,
  code: '7-3B',
  title: 'Invernadero ilegal',
  tagline: 'Cuatro estatuas del ego del Coleccionista, cinco tiros contados y gas subiendo.',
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
        { kind: 'say', text: 'Se ha roto una tubería de gas tóxico en su invernadero ilegal. No es mortal al segundo, pero tampoco te pongas a echar la siesta.' },
      ],
    },
  ],
  stars: [{ kind: 'max_shots', shots: 4 }, { kind: 'multi_break' }],
  reward: 'heal_team',
  intro: [
    'El invernadero privado del Coleccionista: cuatro efigies horteras de su jeta calva sin licencia de obra.',
    'Tienes cinco tiros contados para reventarlas. Las dos primeras están pegadas, como en mis buenos tiempos de jefe.',
  ],
  hint: 'Una Bomba Germen entre las dos primeras efigies las destroza a la vez y ahorra munición. El Trueno cae del cielo: úsalo para la efigie de la repisa más alta.',
  outro: 'Cuatro estatuas hechas escombro y el invernadero os cura el cuerpo entero. Qué gusto da destrozar patrimonio del ex-jefe.',
};

export const LEVEL_7_4: StoryLevelDef = {
  id: '7-4',
  chapter: 7,
  code: '7-4',
  title: 'La colina del gas',
  tagline: 'El gas tóxico sube a lo bestia y empuja a todos hacia la cima. Solo cabe un equipo.',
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
    name: 'Escuadra Buitre',
    color: '#7E22CE',
    controller: 'ai_lv3',
    ammo: COLLECTORS,
    members: [
      { skinId: 'lucaworm', name: 'Luca el Trepas', x: 1800 },
      { skinId: 'scizoworm', name: 'Scizo el Recorte', x: 1950 },
      { skinId: 'gardeworm', name: 'Garde la Buitre', x: 2100 },
    ],
  },
  props: [{ id: 'cima', kind: 'zone', x: 1200 }],
  objectives: [{ kind: 'hold_zone', rounds: 3 }],
  twists: [
    {
      trigger: { round: 1 },
      actions: [
        { kind: 'gas_rise', perRound: 50, maxLevel: 520, damage: 12 },
        { kind: 'say', text: 'El gas sube más rápido que el alquiler en el centro. Todos vamos a acabar apretados en la cima: échales a patadas.' },
      ],
    },
  ],
  stars: [{ kind: 'no_gas_damage' }, { kind: 'win_by_round', round: 7 }],
  reward: 'none',
  intro: [
    'Una sola colina, una nube de gas morado subiendo a toda leche y un círculo arriba del todo.',
    'Quien controle esa cima al final de tres rondas se queda la pradera y manda a los buitres a tragar humo.',
  ],
  hint: 'No te duermas abajo: en la ronda 4 el gas ya cubre media ladera. Sube zumbando y empuja a los rivales cuesta abajo para que se ahoguen en el gas.',
  outro: 'Rey de la colina marchita. Un título precioso para poner en LinkedIn. Ahora prepárate, que llega la que lleva las cuentas.',
};

export const LEVEL_7_5: StoryLevelDef = {
  id: '7-5',
  chapter: 7,
  code: '7-5',
  title: 'La Recaudadora',
  tagline: 'Sonrisa de anuncio, paz y amor de boquilla, y embargo exprés. Solo la Lucha rompe su escudo.',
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
      { skinId: 'togeworm', name: 'La Recaudadora', x: 1800, hpMul: 2.4, boss: true },
      { skinId: 'snorworm', name: 'Cobrador Snor', x: 1600, hpMul: 0.6 },
      { skinId: 'sylveworm', name: 'Cobrador Sylve', x: 2050, hpMul: 0.6 },
    ],
  },
  boss: {
    name: 'La Recaudadora',
    phase2At: 0.6,
    phase3At: 0.3,
    shield: true,
    shieldLabel: 'Escudo fiscal: solo golpes de Lucha (Cola Férrea) lo atraviesan',
    sproutHeal: 0,
  },
  objectives: [{ kind: 'defeat_boss' }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Ahí la tienes: La Recaudadora, sonrisa de dentífrico y corazón de fondo buitre. Su escudo solo cede a Lucha: acércate y atízale con Cola Férrea.' }] },
    {
      trigger: { bossPhase: 2 },
      actions: [
        { kind: 'gas_rise', perRound: 36, maxLevel: 480, damage: 10 },
        { kind: 'mines_near_player', count: 3 },
        { kind: 'banner', text: '¡RECARGO DE APREMIO! GAS Y MINAS', color: GAS },
        { kind: 'say', text: '¡Le has roto el blindaje fiscal y se le ha caído la careta zen! Gas tóxico y minas por el suelo: cobra con intereses de demora.' },
      ],
    },
    {
      trigger: { bossPhase: 3 },
      actions: [
        { kind: 'boss_swap' },
        { kind: 'wild_wind' },
        { kind: 'banner', text: '¡EMBARGO DE POSICIÓN Y VIENTO!', color: DANGER },
        { kind: 'say', text: '¡Qué hija de puta, te cambia el sitio con los tuyos y suelta viento loco! Te acaba de embargar hasta el metro cuadrado.' },
      ],
    },
  ],
  stars: [{ kind: 'no_losses' }, { kind: 'win_by_round', round: 12 }],
  reward: 'recruit_boss',
  intro: [
    'La Recaudadora cobra las deudas del Coleccionista con cara de hada buenrollera y recargo del 20 %.',
    'Su escudo fiscal se ríe de tus proyectiles: solo entra un buen golpe cuerpo a cuerpo de Lucha.',
  ],
  hint: 'Fase 1: solo la Cola Férrea atraviesa su escudo; acércate andando o con Látigo Cepa y dale en toda la sonrisa. Cuando caiga el escudo, dale con todo.',
  outro: 'La Recaudadora rompe el talonario de embargos y se pasa a nuestro sindicato. Siguiente parada: las Islas a la Deriva.',
};

export const CHAPTER_7_LEVELS: readonly StoryLevelDef[] = [LEVEL_7_1, LEVEL_7_2, LEVEL_7_3A, LEVEL_7_3B, LEVEL_7_4, LEVEL_7_5];
