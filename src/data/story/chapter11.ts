import type { StoryLevelDef } from './storyTypes';

/**
 * Capítulo 11 · Fragmento Ingrávido · «Sin peso». The broken board scattered into fragments and
 * the Architect who built it wants it back. The room's rule: worms feel a fraction of gravity:
 * huge jumps and knockbacks that send you off the map (shots fly as usual).
 * See docs/modo-historia.md §15.
 */

const DANGER = '#F43F5E';
const SKY = '#A5B4FC';

const DRIFTERS = { flamethrower: Infinity, seed_bomb: Infinity, iron_tail: Infinity, hydro_pump: 3, thunder: 2, rolling_voltorb: 1 } as const;

export const LEVEL_11_1: StoryLevelDef = {
  id: '11-1',
  chapter: 11,
  code: '11-1',
  title: 'Primer salto',
  tagline: 'Islas flotando sin gravedad y gusanos peso pluma. Llegad todos al islote firme.',
  biome: 'kanto_meadow',
  timeOfDay: 'day',
  seed: 1110101,
  turnTime: 45,
  gravity: 0.45,
  terrain: {
    islands: [{ points: [[180, 640], [320, 610], [460, 620], [580, 660]], shore: 70 }],
    platforms: [
      { x: 800, y: 560, w: 180, h: 34 },
      { x: 1080, y: 470, w: 160, h: 34 },
      { x: 1360, y: 520, w: 170, h: 34 },
      { x: 1640, y: 430, w: 160, h: 34 },
      { x: 1980, y: 470, w: 280, h: 40 },
    ],
  },
  playerSpawns: [300, 380, 460, 240, 520, 560],
  enemies: {
    name: 'Flotadores en B',
    color: '#6366F1',
    controller: 'ai_lv2',
    ammo: DRIFTERS,
    members: [
      { skinId: 'flygaworm', name: 'Flyga el Aviador', x: 1360, fromY: 470 },
      { skinId: 'zapworm', name: 'Zap el Calambres', x: 2040, fromY: 420 },
    ],
  },
  props: [{ id: 'meta', kind: 'flag', x: 2060, fromY: 420, label: 'Isla firme' }],
  objectives: [{ kind: 'reach_flag', count: 'all' }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Reventaste el tablero del Coleccionista y ahora flota a cachos. Aquí no pesas ni un suspiro: saltas media pantalla… y los hostiones también te mandan a Cuenca.' }] },
  ],
  stars: [{ kind: 'no_losses' }, { kind: 'win_by_round', round: 6 }],
  reward: 'none',
  intro: [
    '¿Qué pasa, chaval? Sigo en tu bando y ahora hay marrón nuevo: la Arquitecta que diseñó esta estafa quiere juntar los cachos pa montar un Tablero 2.0.',
    'Primero aprende a no salir volando en órbita. Ni los de la NASA se fían de estas plataformas.',
  ],
  hint: 'Con media gravedad un salto normal te planta en la isla siguiente. Ojo con los bordes: cualquier petardazo te manda a saludar a los satélites.',
  outro: 'Ya flotáis como astronautas sin casco. La Arquitecta os ha visto por las cámaras y está echando humo por los cuatro cerebros.',
};

export const LEVEL_11_2: StoryLevelDef = {
  id: '11-2',
  chapter: 11,
  code: '11-2',
  title: 'Fuera del mapa',
  tagline: 'Gravedad bajo mínimos: un sopapo bien dao y los mandas a Albacete.',
  biome: 'kanto_meadow',
  timeOfDay: 'day',
  seed: 1120202,
  turnTime: 45,
  gravity: 0.4,
  terrain: {
    islands: [
      { points: [[260, 640], [380, 610], [520, 620], [640, 660]], shore: 60 },
      { points: [[1760, 640], [1880, 610], [2020, 620], [2140, 660]], shore: 60 },
    ],
    platforms: [
      { x: 960, y: 560, w: 200, h: 36 },
      { x: 1440, y: 560, w: 200, h: 36 },
      { x: 1200, y: 430, w: 160, h: 30 },
    ],
  },
  playerSpawns: [360, 440, 520, 300, 580, 600],
  enemies: {
    name: 'Acróbatas sin Seguro',
    color: '#4F46E5',
    controller: 'ai_lv3',
    ammo: DRIFTERS,
    members: [
      { skinId: 'flygaworm', name: 'Flyga el Flipao', x: 1880 },
      { skinId: 'blaziworm', name: 'Pollo Volador', x: 2000 },
      { skinId: 'zapworm', name: 'Zap el Calambres', x: 1440, fromY: 500 },
    ],
  },
  objectives: [{ kind: 'eliminate' }],
  twists: [
    {
      trigger: { round: 1 },
      actions: [
        { kind: 'wind_cycle', values: [40, -40] },
        { kind: 'say', text: 'Aquí ganar es de risa: un soplido en los pies y vuelan fuera del mapa. Como te descuides, el que hace el Equipo Rocket eres tú.' },
      ],
    },
  ],
  stars: [{ kind: 'drown_enemies', count: 2 }, { kind: 'no_losses' }],
  reward: 'none',
  intro: [
    'Islas más pequeñas que un balcón en el centro y cero gravedad.',
    'Ni te molestes en bajarles toda la vida: mándalos al mar de un guantazo y ahorra pólvora.',
  ],
  hint: 'Apunta a sus pies desde un lado o por debajo: sin peso salen disparados al agua. No dejes a los tuyos haciendo el tonto en el bordillo.',
  outro: 'Has mandado a sus acróbatas a hacer turismo espacial sin billete de vuelta. Qué maravilla.',
};

export const LEVEL_11_3A: StoryLevelDef = {
  id: '11-3A',
  chapter: 11,
  code: '11-3A',
  title: 'Viento solar',
  tagline: 'Gravedad de chiste, vendaval borrachuzo y oleadas de pirados voladores.',
  branch: 'hard',
  biome: 'kanto_meadow',
  timeOfDay: 'dawn',
  weather: 'gale',
  seed: 1130303,
  turnTime: 45,
  gravity: 0.35,
  terrain: {
    islands: [{ points: [[180, 640], [340, 610], [520, 620], [700, 650], [880, 620], [1060, 600], [1240, 620], [1420, 650], [1600, 620], [1780, 600], [1960, 610], [2140, 640]] }],
    platforms: [{ x: 1060, y: 440, w: 160, h: 30 }, { x: 1600, y: 450, w: 160, h: 30 }],
  },
  playerSpawns: [320, 400, 480, 240, 560, 620],
  enemies: {
    name: 'Banda del Vendaval',
    color: '#4338CA',
    controller: 'ai_lv3',
    ammo: DRIFTERS,
    members: [
      { skinId: 'flygaworm', name: 'Flyga el Chulo', x: 1780 },
      { skinId: 'gompworm', name: 'Tiburón Aéreo', x: 1960 },
      { skinId: 'zapworm', name: 'Zap el Calambres', x: 1600, fromY: 390, dormant: 'rafaga' },
      { skinId: 'amphaworm', name: 'Ampha el Faro', x: 2100, dormant: 'rafaga' },
    ],
  },
  objectives: [{ kind: 'eliminate' }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'wild_wind' }, { kind: 'say', text: 'Viento solar de Tarifa en modo turbo. Con este peso cada ráfaga te manda a Marruecos: amárrate con el Látigo Cepa.' }] },
    { trigger: { round: 4 }, actions: [{ kind: 'wake', group: 'rafaga' }, { kind: 'say', text: 'Vienen más flotando por la cara. Ni pagan billete de Ryanair, los cabrones.' }] },
  ],
  stars: [{ kind: 'drown_enemies', count: 2 }, { kind: 'no_losses' }],
  reward: { item: 'air_balloon', label: 'Globo para tu equipo (lujo sin peso)' },
  intro: [
    'Vendaval descontrolao y gravedad de juguete: ni en las fiestas de mi pueblo volaban así las sillas.',
    'Como te rocen un pelo, apareces en la provincia de al lado.',
  ],
  hint: 'Nunca acabes el turno pegado a un borde: con viento loco y poco peso un suspiro te tira al agua. Usa el Látigo Cepa para anclarte.',
  outro: 'Sobreviviste al viento solar y encima pillas un Globo. Aquí ya flotas solo, pero farda un montón.',
};

export const LEVEL_11_3B: StoryLevelDef = {
  id: '11-3B',
  chapter: 11,
  code: '11-3B',
  title: 'Lluvia de estrellas',
  tagline: 'Cajas caídas de un camión espacial. Sin tiros, pero con seis rondas de margen.',
  branch: 'easy',
  biome: 'kanto_meadow',
  timeOfDay: 'night',
  seed: 1130404,
  turnTime: 60,
  untimed: true,
  gravity: 0.4,
  initialWind: 0,
  roundLimit: 6,
  terrain: {
    islands: [{ points: [[180, 660], [340, 640], [500, 650], [640, 690]], shore: 70 }],
    platforms: [
      { x: 880, y: 560, w: 150, h: 30 },
      { x: 1180, y: 450, w: 150, h: 30 },
      { x: 1500, y: 380, w: 150, h: 30 },
      { x: 1840, y: 470, w: 160, h: 30 },
    ],
  },
  playerSpawns: [320, 400, 480, 240, 540, 580],
  playerAmmo: { vine_whip: 3, rock_girder: 1 },
  crates: [
    { x: 880, kind: 'berry' },
    { x: 1500, kind: 'medkit' },
    { x: 1840, kind: 'ammo', weaponId: 'super_pokeball' },
  ],
  objectives: [{ kind: 'collect_crates', count: 2 }],
  twists: [{ trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Lluvia de estrellas… bueno, cajas de Wallapop flotando. Sin peso saltar entre islas es un paseo de domingo.' }] }],
  stars: [{ kind: 'collect_all' }, { kind: 'win_by_round', round: 3 }],
  reward: 'heal_team',
  intro: [
    'Cajas gratis en el cielo y por una vez nadie nos está pegando tiros.',
    'Trinca al menos dos en seis rondas y aprovechamos pa echarnos una siesta curativa.',
  ],
  hint: 'Las cajas descansan en las islas flotantes. Con tan poca gravedad, un salto largo hacia delante cruza el hueco entero sin gastar cuerda.',
  outro: 'Botín espacial a la saca y equipo curado sin pasar por la Seguridad Social. A seguir dando guerra.',
};

export const LEVEL_11_4: StoryLevelDef = {
  id: '11-4',
  chapter: 11,
  code: '11-4',
  title: 'Gravedad intermitente',
  tagline: 'Los becarios tocan el interruptor de gravedad cada dos rondas. Okupa la isla central.',
  biome: 'kanto_meadow',
  timeOfDay: 'day',
  seed: 1140505,
  turnTime: 45,
  gravity: 0.4,
  terrain: {
    islands: [
      { points: [[180, 660], [320, 630], [480, 640], [620, 680]], shore: 60 },
      { points: [[1780, 680], [1920, 640], [2060, 630], [2200, 660]], shore: 60 },
    ],
    platforms: [
      { x: 1200, y: 520, w: 300, h: 44 },
      { x: 880, y: 620, w: 140, h: 28 },
      { x: 1520, y: 620, w: 140, h: 28 },
    ],
  },
  playerSpawns: [320, 400, 480, 240, 560, 600],
  enemies: {
    name: 'Consultores de Obra',
    color: '#4F46E5',
    controller: 'ai_lv3',
    ammo: DRIFTERS,
    members: [
      { skinId: 'metaworm', name: 'Consultor Junior', x: 1920 },
      { skinId: 'flygaworm', name: 'Flyga el Técnico', x: 2060 },
      { skinId: 'zapworm', name: 'Chispas de Obra', x: 2140 },
    ],
  },
  props: [{ id: 'centro', kind: 'zone', x: 1200, fromY: 460 }],
  objectives: [{ kind: 'hold_zone', rounds: 3 }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Los consultores de la Arquitecta toquetean la gravedad como si fuera la luz de la escalera. Ahora flotas; en dos rondas, a saber.' }] },
    { trigger: { round: 3 }, actions: [{ kind: 'gravity', scale: 1 }, { kind: 'banner', text: '¡VUELVE LA GRAVEDAD!', color: DANGER }, { kind: 'say', text: '¡Clac! Gravedad normal. El que estuviera haciendo el pájaro que prepare los dientes.' }] },
    { trigger: { round: 5 }, actions: [{ kind: 'gravity', scale: 0.35 }, { kind: 'banner', text: '¡SIN PESO OTRA VEZ!', color: SKY }] },
    { trigger: { round: 7 }, actions: [{ kind: 'gravity', scale: 1.4 }, { kind: 'banner', text: '¡GRAVEDAD DOBLE!', color: DANGER }, { kind: 'say', text: 'Ahora pesas como después de un cocido madrileño con repetición. Saltitos cortos.' }] },
  ],
  stars: [{ kind: 'no_losses' }, { kind: 'win_by_round', round: 7 }],
  reward: 'none',
  intro: [
    'La isla central es el trono y estos frikis juegan al interruptor con la gravedad cada dos rondas.',
    'Salta cuando flotes y atrinchérate cuando vuelvas a pesar como un Snorlax.',
  ],
  hint: 'Usa las rondas sin peso (1-2 y 5-6) para colarte en la isla central desde las repisas. Cuando vuelve la gravedad normal, aguanta dentro.',
  outro: 'Isla central tomada. La Arquitecta ha mandado a su Equilibrista: un lagarto con gafas de piloto y mucho trauma.',
};

export const LEVEL_11_5: StoryLevelDef = {
  id: '11-5',
  chapter: 11,
  code: '11-5',
  title: 'El Equilibrista',
  tagline: 'Sin Mega Evolución, con gafas de piloto y cambiando la gravedad por rabia.',
  biome: 'kanto_meadow',
  timeOfDay: 'dawn',
  seed: 1150606,
  turnTime: 45,
  gravity: 0.5,
  terrain: {
    islands: [{ points: [[180, 650], [320, 620], [480, 630], [640, 670]], shore: 60 }],
    platforms: [
      { x: 960, y: 560, w: 200, h: 40 },
      { x: 1300, y: 460, w: 200, h: 40 },
      { x: 1640, y: 540, w: 200, h: 40 },
      { x: 1980, y: 450, w: 240, h: 40 },
    ],
  },
  playerSpawns: [300, 380, 460, 220, 540, 600],
  enemies: {
    name: 'El Equilibrista',
    color: '#3730A3',
    controller: 'ai_lv4',
    ammo: { flamethrower: Infinity, iron_tail: Infinity, draco_meteor: 2, thunder: 2, seed_bomb: Infinity },
    members: [
      { skinId: 'flygaworm', name: 'El Equilibrista', x: 1980, fromY: 400, hpMul: 2.5, boss: true },
      { skinId: 'zapworm', name: 'Acróbata Zap', x: 1640, fromY: 490, hpMul: 0.6 },
      { skinId: 'gompworm', name: 'Acróbata Gomp', x: 1300, fromY: 410, hpMul: 0.6 },
    ],
  },
  boss: {
    name: 'El Equilibrista',
    phase2At: 0.66,
    phase3At: 0.33,
    shieldLabel: 'Salta entre islas flotantes: la próxima está marcada',
    sproutHeal: 0,
  },
  objectives: [{ kind: 'defeat_boss' }],
  twists: [
    { trigger: { round: 1 }, actions: [{ kind: 'say', text: 'Flygaworm, el Equilibrista: le dejaron sin Mega Evolución y se metió a piloto pirao. Dragón contra Dragón le duele en el alma.' }] },
    {
      trigger: { bossPhase: 2 },
      actions: [
        { kind: 'boss_hop', spots: [1300, 1980, 960, 1640] },
        { kind: 'gravity', scale: 0.3 },
        { kind: 'banner', text: '¡CASI SIN PESO!', color: SKY },
        { kind: 'say', text: 'Se ha puesto histérico: salta de isla en isla y quita casi todo el peso. Como te asomes al borde, vuelas a Marte.' },
      ],
    },
    {
      trigger: { bossPhase: 3 },
      actions: [
        { kind: 'gravity', scale: 1.5 },
        { kind: 'mines_near_player', count: 3 },
        { kind: 'banner', text: '¡GRAVEDAD APLASTANTE!', color: DANGER },
        { kind: 'say', text: '¡Gravedad de plomo y minas de regalo! Se le acabó el postureo de acróbata, remátalo ya.' },
      ],
    },
  ],
  stars: [{ kind: 'no_losses' }, { kind: 'win_by_round', round: 12 }],
  reward: 'recruit_boss',
  intro: [
    'El Equilibrista vive rebotado porque Game Freak no le dio Mega Evolución y la Arquitecta le prometió horas extras.',
    'Dale con Cometa Draco y no te asomes al bordillo, que no tenemos seguro de accidentes.',
  ],
  hint: 'Mira la marca de la isla adonde salta. En fase 2 apenas pesas: quédate en el centro. En fase 3 pesas un quintal: ni saltes, fríelo a tiros.',
  outro: 'El Equilibrista aterriza de morros y se cambia a nuestra banda. Siguiente parada: un fragmento más bugeado que la web de cita previa del SEPE.',
};

export const CHAPTER_11_LEVELS: readonly StoryLevelDef[] = [LEVEL_11_1, LEVEL_11_2, LEVEL_11_3A, LEVEL_11_3B, LEVEL_11_4, LEVEL_11_5];
