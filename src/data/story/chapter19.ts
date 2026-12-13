import type { StoryLevelDef } from './storyTypes';

/**
 * Capítulo 19 · Plató de Prime Time · «En directo». The room's rule: spotlights that move (zones),
 * sponsors that drop crates when the audience cheers, and camera turrets. Every round is live.
 * See docs/modo-historia.md §23.
 */

const DANGER = '#F43F5E';
const SHOW = '#FACC15';

const CREW = { flamethrower: Infinity, seed_bomb: Infinity, iron_tail: Infinity, hydro_pump: 3, thunder: 2, shadow_ball: 2, teleport: 1 } as const;

export const LEVEL_19_1: StoryLevelDef = {
  id: '19-1',
  chapter: 19,
  code: '19-1',
  title: 'Foco móvil',
  tagline: 'Chupar cámara en prime time: el foco se mueve cada dos rondas como el técnico.',
  biome: 'cerulean_caverns',
  timeOfDay: 'night',
  seed: 1910101,
  turnTime: 45,
  terrain: {
    islands: [{ points: [[180, 640], [340, 610], [520, 620], [700, 650], [880, 620], [1060, 590], [1240, 600], [1420, 630], [1600, 610], [1780, 580], [1960, 590], [2140, 620]] }],
    platforms: [{ x: 1240, y: 460, w: 200, h: 26 }],
  },
  playerSpawns: [300, 390, 480, 220, 560, 620],
  enemies: {
    name: 'Técnicos de Empalmada',
    color: '#0E7490',
    controller: 'ai_lv3',
    ammo: CREW,
    members: [
      { skinId: 'metaworm', name: 'Técnico Meta', x: 1600 },
      { skinId: 'jigglyworm', name: 'Figurante Rosa', x: 1800 },
      { skinId: 'alakaworm', name: 'Regidor Alaka', x: 2000 },
    ],
  },
  props: [{ id: 'foco', kind: 'zone', x: 700 }],
  objectives: [{ kind: 'hold_zone', rounds: 3 }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: '¡Prime time a las dos de la mañana! Acaba la ronda bajo el foco pa salir en primer plano; el técnico lleva 48 horas sin dormir y lo mueve cada dos rondas.' }] },
    { trigger: { round: 3 }, actions: [{ kind: 'move_prop', id: 'foco', x: 1240, fromY: 400 }, { kind: 'banner', text: '¡EL FOCO SUBE A LA PLATAFORMA!', color: SHOW }] },
    { trigger: { round: 5 }, actions: [{ kind: 'move_prop', id: 'foco', x: 1700 }, { kind: 'banner', text: '¡EL FOCO SE VA A SU LADO!', color: DANGER }] },
    { trigger: { round: 7 }, actions: [{ kind: 'move_prop', id: 'foco', x: 1060 }, { kind: 'banner', text: '¡EL FOCO VUELVE AL CENTRO!', color: SHOW }] },
  ],
  stars: [{ kind: 'no_losses' }, { kind: 'win_by_round', round: 7 }],
  reward: 'none',
  intro: [
    'En la tele española si no chupas cámara no existes: el foco se pasea por todo el plató.',
    'Rondas 1-2 a tu lado, 3-4 arriba en la plataforma y 5-6 en el suyo.',
  ],
  hint: 'Puntúa las dos primeras rondas cerca de tu salida y sube a un gusano a la plataforma con Látigo Cepa antes de la ronda 3.',
  outro: '¡Tres minutazos de fama! Ya te salen hasta memes en redes.',
};

export const LEVEL_19_2: StoryLevelDef = {
  id: '19-2',
  chapter: 19,
  code: '19-2',
  title: 'Patrocinadores',
  tagline: 'Trescientos de share y marcas turbias tirándote bayas sin registro sanitario.',
  biome: 'cerulean_caverns',
  timeOfDay: 'night',
  seed: 1920202,
  turnTime: 45,
  terrain: {
    islands: [
      { points: [[180, 620], [340, 590], [500, 600], [660, 640], [760, 720]], shore: 70 },
      { points: [[900, 780], [1040, 740], [1200, 730], [1360, 740], [1500, 780]], shore: 70 },
      { points: [[1640, 720], [1760, 620], [1920, 590], [2080, 600], [2200, 630]], shore: 70 },
    ],
  },
  playerSpawns: [300, 380, 460, 220, 540, 600],
  enemies: {
    name: 'Influencers Pagados',
    color: '#155E75',
    controller: 'ai_lv3',
    ammo: CREW,
    members: [
      { skinId: 'gardeworm', name: 'Garde Promo', x: 1200 },
      { skinId: 'blaziworm', name: 'Pollo Sponsor', x: 1920 },
      { skinId: 'zapworm', name: 'Zap Ad', x: 2080 },
    ],
  },
  props: [{ id: 'camara', kind: 'turret', x: 2160 }],
  objectives: [{ kind: 'hype', amount: 300 }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Espacio patrocinado por «Caramelos Raros El Primo»: cada cien de audiencia te tiran mercancía. Ojo con la cámara del fondo.' }] },
    { trigger: { hype: 100 }, actions: [{ kind: 'gift_crate', crate: 'berry' }, { kind: 'say', text: 'Patrocinador uno: bayas «ultravitaminadas» del invernadero de Ruta 5. Te dejan los ojos como platos.' }] },
    { trigger: { hype: 200 }, actions: [{ kind: 'gift_crate', crate: 'ammo', weaponId: 'rolling_voltorb' }, { kind: 'say', text: 'Patrocinador dos: un Voltorb rodante sin homologar. Pura audiencia en vena.' }] },
  ],
  stars: [{ kind: 'drown_enemies', count: 1 }, { kind: 'no_losses' }],
  reward: 'none',
  intro: [
    'Los patrocinadores de madrugada no preguntan de dónde viene el dinero mientras suba el share.',
    'Llega a 300 en el aplausómetro y llévate sus regalitos dudosos.',
  ],
  hint: 'El islote central está a huevo para tirar rivales al agua (55 puntos por caída). Si la cámara del fondo molesta, cárgatela.',
  outro: '¡Patrocinadores encantados! Yo ya he pasado mi factura en B de comisión.',
};

export const LEVEL_19_3A: StoryLevelDef = {
  id: '19-3A',
  chapter: 19,
  code: '19-3A',
  title: 'Directo sin red',
  tagline: 'Todos a 40 PV y seis rondas aguantando a los figurantes con resaca de camerino.',
  branch: 'hard',
  biome: 'cerulean_caverns',
  timeOfDay: 'night',
  seed: 1930303,
  turnTime: 45,
  terrain: {
    islands: [{ points: [[180, 700], [340, 680], [520, 640], [700, 590], [880, 550], [1060, 530], [1200, 520], [1340, 530], [1520, 550], [1700, 590], [1880, 640], [2060, 680], [2220, 700]] }],
  },
  playerSpawns: [1060, 1140, 1220, 1000, 1300, 1360],
  enemies: {
    name: 'Figurantes de Empalmada',
    color: '#164E63',
    controller: 'ai_lv3',
    ammo: CREW,
    members: [
      { skinId: 'jigglyworm', name: 'Jiggly la Chunga', x: 300 },
      { skinId: 'eeveeworm', name: 'Eevee el Extra', x: 2100 },
      { skinId: 'psyduworm', name: 'Psydu sin Dormir', x: 400, dormant: 'w2' },
      { skinId: 'snorworm', name: 'Snor el Catering', x: 2000, dormant: 'w2' },
      { skinId: 'togeworm', name: 'Toge la Falsa', x: 2150, dormant: 'w3' },
    ],
  },
  objectives: [{ kind: 'survive', rounds: 6 }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'set_hp_all', hp: 40 }, { kind: 'banner', text: '¡DIRECTO SIN RED: TODOS A 40 PV!', color: DANGER }, { kind: 'say', text: 'Directo sin red ni seguro médico: todos a 40 PV y figurantes entrando por los dos flancos durante seis rondas.' }] },
    { trigger: { round: 3 }, actions: [{ kind: 'wake', group: 'w2' }] },
    { trigger: { round: 5 }, actions: [{ kind: 'wake', group: 'w3' }] },
  ],
  stars: [{ kind: 'no_losses' }, { kind: 'min_hp', hp: 20 }],
  reward: { item: 'rocky_helmet', label: 'Casco Dentado para tu equipo' },
  intro: [
    'Televisión de riesgo extremo: todos con 40 PV y oleadas de figurantes que cobran en bocatas.',
    'Aguanta seis rondas sin caer y nos llevamos un Casco Dentado de atrezo.',
  ],
  hint: 'Con 40 PV un súper eficaz te fulmina: mantente en lo alto del centro y empuja a los figurantes ladera abajo en vez de intercambiar golpes.',
  outro: '¡Seis rondas en pie en pleno caos! Casco Dentado mangado de utilería.',
};

export const LEVEL_19_3B: StoryLevelDef = {
  id: '19-3B',
  chapter: 19,
  code: '19-3B',
  title: 'Pausa publicitaria',
  tagline: 'Siete minutos de anuncios y cajas de estraperlo por el suelo. Una explota.',
  branch: 'easy',
  biome: 'cerulean_caverns',
  timeOfDay: 'night',
  seed: 1930404,
  turnTime: 60,
  untimed: true,
  initialWind: 0,
  roundLimit: 6,
  terrain: {
    islands: [{ points: [[180, 640], [340, 620], [520, 630], [700, 600], [880, 570], [1060, 580], [1240, 610], [1420, 590], [1600, 560], [1780, 570], [1960, 600], [2140, 620]] }],
    platforms: [{ x: 1060, y: 440, w: 150, h: 20 }],
  },
  playerSpawns: [320, 400, 480, 240, 560, 600],
  playerAmmo: { vine_whip: 2, rock_girder: 1 },
  crates: [
    { x: 880, kind: 'berry' },
    { x: 1060, kind: 'medkit' },
    { x: 1600, kind: 'ammo', weaponId: 'super_pokeball' },
    { x: 1960, kind: 'trap' },
  ],
  objectives: [{ kind: 'collect_crates', count: 3 }],
  twists: [{ trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Volvemos en siete minutos de anuncios de colchones. Pilla tres cajas buenas y ni toques la del fondo, que viene adulterada.' }] }],
  stars: [{ kind: 'collect_all' }, { kind: 'win_by_round', round: 3 }],
  reward: 'heal_team',
  intro: [
    'Pausa publicitaria: nadie dispara porque todo el mundo está en el baño del camerino VIP.',
    'Recoge las tres cajas buenas y pasa de la trampa del fondo para curar al equipo.',
  ],
  hint: 'La caja del extremo derecho es la trampa. Usa el Látigo Cepa para subir a la plataforma a por el botiquín.',
  outro: 'Se acabaron los anuncios y tu equipo vuelve fresquísimo del descanso.',
};

export const LEVEL_19_4: StoryLevelDef = {
  id: '19-4',
  chapter: 19,
  code: '19-4',
  title: 'Cambio de plano',
  tagline: 'El realizador va pasadísimo y os baraja cada tres rondas bajo dos cámaras-torreta.',
  biome: 'cerulean_caverns',
  timeOfDay: 'night',
  seed: 1940505,
  turnTime: 45,
  terrain: {
    islands: [{ points: [[180, 620], [340, 590], [520, 600], [700, 640], [880, 620], [1060, 590], [1240, 600], [1420, 630], [1600, 610], [1780, 580], [1960, 590], [2140, 620]] }],
  },
  playerSpawns: [300, 390, 480, 220, 560, 620],
  enemies: {
    name: 'Realizadores Pasados',
    color: '#0E7490',
    controller: 'ai_lv3',
    ammo: CREW,
    members: [
      { skinId: 'metaworm', name: 'Realizador Meta', x: 1600 },
      { skinId: 'gardeworm', name: 'Guionista Garde', x: 1800 },
      { skinId: 'zapworm', name: 'Cámara Zap', x: 2000 },
    ],
  },
  props: [{ id: 'cam_1', kind: 'turret', x: 260 }, { id: 'cam_2', kind: 'turret', x: 2140 }],
  objectives: [{ kind: 'eliminate' }],
  twists: [{ trigger: { round: 1 }, actions: [{ kind: 'glitch', every: 3 }, { kind: 'say', text: 'El realizador le está dando a todos los botones a la vez: cambia de plano cada tres rondas y dos cámaras disparan. ¡A tumbarlos!' }] }],
  stars: [{ kind: 'hype', amount: 260 }, { kind: 'no_losses' }],
  reward: 'none',
  intro: [
    'Realización se ha bebido hasta el agua de los floreros y os cambia de sitio cada tres rondas.',
    'Limpia el plató y, si puedes, llega a 260 de aplausómetro para fardar.',
  ],
  hint: 'Tras cada cambio de plano busca el súper eficaz más cercano. Caídas al agua y ventaja de tipo disparan los 260 puntos.',
  outro: '¡Plano secuencia de Oscar! La Estrella del programa está rabiando en su camerino.',
};

export const LEVEL_19_5: StoryLevelDef = {
  id: '19-5',
  chapter: 19,
  code: '19-5',
  title: 'La Estrella',
  tagline: 'Jigglyworm de empalmada en el camerino VIP, focos locos y humo sospechoso.',
  biome: 'cerulean_caverns',
  timeOfDay: 'night',
  seed: 1950606,
  turnTime: 45,
  terrain: {
    islands: [{ points: [[180, 640], [340, 610], [520, 620], [700, 650], [880, 620], [1060, 590], [1240, 610], [1420, 640], [1600, 610], [1780, 580], [1960, 590], [2140, 620]] }],
    platforms: [{ x: 1060, y: 450, w: 160, h: 22, rock: true }, { x: 1780, y: 430, w: 160, h: 22, rock: true }],
  },
  playerSpawns: [300, 390, 480, 220, 560, 620],
  enemies: {
    name: 'La Estrella',
    color: '#9D174D',
    controller: 'ai_lv4',
    ammo: { flamethrower: Infinity, iron_tail: Infinity, shadow_ball: 3, thunder: 2, heal_pulse: 2 },
    members: [
      { skinId: 'jigglyworm', name: 'La Estrella', x: 1800, hpMul: 2.6, boss: true },
      { skinId: 'eeveeworm', name: 'Fan Pelota', x: 1600, hpMul: 0.6 },
      { skinId: 'togeworm', name: 'Fan Histérico', x: 2000, hpMul: 0.6 },
    ],
  },
  props: [{ id: 'cam_1', kind: 'turret', x: 1240, hidden: true }, { id: 'cam_2', kind: 'turret', x: 2140, hidden: true }],
  boss: {
    name: 'La Estrella',
    phase2At: 0.6,
    phase3At: 0.3,
    shieldLabel: 'Intocable hasta que el aplausómetro llegue a 180',
    hypeGate: 180,
    sproutHeal: 0,
  },
  objectives: [{ kind: 'defeat_boss' }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Jigglyworm, La Estrella: tres días de empalmada en el camerino VIP y un contrato de diva. Hasta 180 de aplausos es intocable: zurra primero a sus fans.' }] },
    {
      trigger: { bossPhase: 2 },
      actions: [
        { kind: 'boss_hop', spots: [1060, 1780, 1240, 2000] },
        { kind: 'activate_props', ids: ['cam_1', 'cam_2'] },
        { kind: 'banner', text: '¡CÁMARAS EN DIRECTO!', color: SHOW },
        { kind: 'say', text: '¡Brotes de diva! Salta de foco en foco y enciende sus cámaras-torreta. Sal de las marcas rojas o sales en los zappings.' },
      ],
    },
    {
      trigger: { bossPhase: 3 },
      actions: [
        { kind: 'roulette', count: 3 },
        { kind: 'gas_rise', perRound: 34, maxLevel: 480, damage: 10 },
        { kind: 'banner', text: '¡ÚLTIMO BLOQUE!', color: DANGER },
        { kind: 'say', text: '¡Máquina de humo ilegal de Ruta 5 y ruleta de armas! Sube a las repisas de roca y bájala del pedestal.' },
      ],
    },
  ],
  stars: [{ kind: 'no_losses' }, { kind: 'hype', amount: 400 }],
  reward: 'recruit_boss',
  intro: [
    'La Estrella del karaoke televisivo: micro en una mano, granada en la otra y el camerino lleno de «polvos mágicos».',
    'Róbale el favor del público (180 de aplausómetro) zurrando a sus fans antes de dispararle.',
  ],
  hint: 'Sube a 180 de aplausómetro con sus fans (Normal: Cola Férrea súper eficaz). En fase 2 apunta a su próximo foco y en fase 3 refúgiate en las repisas.',
  outro: '¡La Estrella tira el micro, pide un vaso de agua y se apunta a tu reparto! Solo queda La Presentadora en la Gran Final.',
};

export const CHAPTER_19_LEVELS: readonly StoryLevelDef[] = [LEVEL_19_1, LEVEL_19_2, LEVEL_19_3A, LEVEL_19_3B, LEVEL_19_4, LEVEL_19_5];
